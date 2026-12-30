// Watch on Second Monitor - background service worker

importScripts("common.js");

const MENU_ID = "open-on-sub"; // 右クリックメニューのID

// ---- 設定 ----
// 設定は chrome.storage.local の "config"（設定画面で編集）。無ければ config.json を既定値として保存する
// content script も同じ "config" を読む
let settings = withDefaults(null);
let compiled = compileConfig(settings);

async function loadDefaultSettings() {
  const res = await fetch(chrome.runtime.getURL("config.json"));
  return withDefaults(await res.json());
}

function applySettings(cfg) {
  settings = withDefaults(cfg);
  compiled = compileConfig(settings);
  chrome.contextMenus.update(MENU_ID, { visible: settings.contextMenu !== false }, () => void chrome.runtime.lastError);
}

const configReady = (async () => {
  let { config } = await chrome.storage.local.get("config");
  if (!config) {
    try {
      config = await loadDefaultSettings();
      await chrome.storage.local.set({ config });
    } catch (e) {
      console.error("Failed to load config.json", e);
    }
  }
  applySettings(config);
})();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.config) applySettings(changes.config.newValue);
});

// ---- モニタ判定 ----

// { target: 開く先, sources: クリック元[] }。モニタが1台なら null
async function getRoles() {
  await configReady;
  const displays = await chrome.system.display.getInfo();
  return resolveRoles(displays, settings);
}

function contains(bounds, x, y) {
  return x >= bounds.left && x < bounds.left + bounds.width &&
         y >= bounds.top && y < bounds.top + bounds.height;
}

// ウィンドウの中心点がどのディスプレイにあるかで判定
function isWindowOn(win, display) {
  if (!display || win.state === "minimized") return false;
  const cx = win.left + win.width / 2;
  const cy = win.top + win.height / 2;
  return contains(display.bounds, cx, cy);
}

async function findWindowOn(display, incognito) {
  const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
  return wins.find((w) => w.incognito === incognito && isWindowOn(w, display)) || null;
}

// ウィンドウが「クリック元」のモニタにあるか
async function isOnSource(windowId, roles) {
  if (!roles) return false;
  const win = await chrome.windows.get(windowId);
  return roles.sources.some((d) => isWindowOn(win, d));
}

// 開く先のモニタに既存ウィンドウがあればバックグラウンドタブ、無ければ新規ウィンドウ
async function openOnTarget({ url, tabId, incognito }, roles) {
  const display = roles.target;
  const target = await findWindowOn(display, incognito);

  if (target) {
    if (tabId != null) {
      const [prevActive] = await chrome.tabs.query({ windowId: target.id, active: true });
      await chrome.tabs.move(tabId, { windowId: target.id, index: -1 });
      if (prevActive) await chrome.tabs.update(prevActive.id, { active: true }); // 移動したタブはバックグラウンドに
    } else {
      await chrome.tabs.create({ windowId: target.id, url, active: false });
    }
    return;
  }

  const wa = display.workArea;
  const opts = { left: wa.left, top: wa.top, width: wa.width, height: wa.height, focused: false, incognito };
  if (tabId != null) {
    opts.tabId = tabId; // incognitoは残す（省略すると通常ウィンドウになり、シークレットのタブを移せない）
  } else {
    opts.url = url;
  }
  if (!settings.maximizeNewWindow) {
    await chrome.windows.create(opts);
    return;
  }
  const prev = await chrome.windows.getLastFocused().catch(() => null);
  const win = await chrome.windows.create(opts);
  if (win) await maximizeInBackground(win.id, prev);
}

// ウィンドウを最大化し、フォーカスを元のウィンドウ（prev）に戻す
// state: "maximized" は focused: false と併用できないので、普通に作ったあとで最大化して戻す（フォーカスは一瞬移る）
// 失敗しても例外は投げない（リンクは既に開いているので、呼び出し元で二重に開かせない）
async function maximizeInBackground(windowId, prev) {
  try {
    await chrome.windows.update(windowId, { state: "maximized" });
  } catch (e) {
    console.warn("Failed to maximize the new window", e);
  }
  if (!prev?.focused) return; // Chrome 以外のアプリを使っていたときは、Chrome のウィンドウを前面に出さない
  try {
    await chrome.windows.update(prev.id, { focused: true });
  } catch (e) {
    console.warn("Failed to restore focus", e); // 移動したタブが最後の1枚で、元のウィンドウが閉じた場合など
  }
}

// 1) ページ内リンクのクリック（content.jsから）
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "open-youtube" || !sender.tab) return;
  (async () => {
    const src = sender.tab;
    try {
      const roles = await getRoles();
      if (await isOnSource(src.windowId, roles)) {
        await openOnTarget({ url: msg.url, incognito: src.incognito }, roles);
        return;
      }
    } catch (e) {
      console.error(e);
    }
    // クリック元以外のモニタのウィンドウからのクリックは通常どおり開く
    if (msg.newTab) {
      await chrome.tabs.create({ url: msg.url, windowId: src.windowId, index: src.index + 1, active: false, openerTabId: src.id });
    } else {
      await chrome.tabs.update(src.id, { url: msg.url });
    }
  })();
});

// 2) 新しいタブで開かれた対象URL（target=_blank以外の window.open、他アプリからのリンク、リダイレクト経由など）
//    作成から10秒以内に対象URL（またはリンク元ページから開いた他サイト）になった新規タブだけを対象にする（設定の fallback で ON/OFF）
const freshTabs = new Map(); // tabId -> timer

async function maybeMoveNewTab(tab, url) {
  if (!freshTabs.has(tab.id)) return;
  await configReady;
  if (!settings.fallback || !freshTabs.has(tab.id)) return;
  // 開いた元のタブのURLで判定（対象外サイトから開いたタブは除外、リンク元ページから他サイトへ開いたタブは対象）
  const opener = tab.openerTabId != null ? await chrome.tabs.get(tab.openerTabId).catch(() => null) : null;
  if (!freshTabs.has(tab.id) || !shouldOpenOnTarget(compiled, url, opener?.url || "")) return;
  clearTimeout(freshTabs.get(tab.id));
  freshTabs.delete(tab.id);
  try {
    // ポップアップ（ログイン画面など）は動かさない
    const win = await chrome.windows.get(tab.windowId);
    if (win.type !== "normal") return;
    const roles = await getRoles();
    if (!(await isOnSource(tab.windowId, roles))) return;
    await openOnTarget({ tabId: tab.id, incognito: tab.incognito }, roles);
  } catch (e) {
    console.error(e);
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  freshTabs.set(tab.id, setTimeout(() => freshTabs.delete(tab.id), 10000));
  const url = tab.pendingUrl || tab.url;
  if (url) maybeMoveNewTab(tab, url);
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url) maybeMoveNewTab(tab, info.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  clearTimeout(freshTabs.get(tabId));
  freshTabs.delete(tabId);
});

// ツールバーのアイコンで設定画面を開く
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// 3) リンクの右クリックメニュー「サブモニタで開く」（対象URLかどうか・クリック元のモニタに関係なく使える）
chrome.runtime.onInstalled.addListener(async () => {
  await configReady;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: chrome.i18n.getMessage("contextMenuOpenOnSub"),
      contexts: ["link"],
      targetUrlPatterns: ["http://*/*", "https://*/*"],
      visible: settings.contextMenu !== false,
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.linkUrl) return;
  (async () => {
    try {
      const roles = await getRoles();
      if (roles) {
        await openOnTarget({ url: info.linkUrl, incognito: !!tab?.incognito }, roles);
        return;
      }
    } catch (e) {
      console.error(e);
    }
    // ディスプレイが1枚のとき・失敗したときは隣に非アクティブタブで開く
    const opts = { url: info.linkUrl, active: false };
    if (tab?.id != null && tab.id >= 0) Object.assign(opts, { windowId: tab.windowId, index: tab.index + 1, openerTabId: tab.id });
    await chrome.tabs.create(opts);
  })();
});
