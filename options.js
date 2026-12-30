// 設定画面。設定は chrome.storage.local の "config" に保存し、background と content script が読む
// （判定関数・既定値は common.js）

const $ = (id) => document.getElementById(id);
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key; // _locales のメッセージ

// data-i18n / data-i18n-html / data-i18n-placeholder の要素に、表示言語のメッセージを入れる
function localize() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-html]")) el.innerHTML = t(el.dataset.i18nHtml); // 自前のメッセージのみ
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);
}

let displays = [];       // 接続中のモニタ（chrome.system.display.getInfo の順）
let base = withDefaults(null); // 読み込んだ設定（画面に無い項目を保存時に引き継ぐ）
let targetId = null;     // 開く先のモニタID
let sourceIds = new Set(); // クリック元のモニタID
let dirty = false;

// ---- 読み込み ----

async function loadDefaultSettings() {
  const res = await fetch(chrome.runtime.getURL("config.json"));
  return withDefaults(await res.json());
}

function fillForm(cfg) {
  base = withDefaults(cfg);
  $("targets").value = (base.targets || []).join("\n");
  $("sourcePages").value = (base.sourcePages || []).join("\n");
  $("ignore").value = (base.ignoreOnSites || []).join("\n");
  $("fallback").checked = base.fallback !== false;
  $("contextMenu").checked = base.contextMenu !== false;
  $("maximizeNewWindow").checked = base.maximizeNewWindow === true;
  setRolesFrom(base);
  validate();
}

// 設定から（モニタが外れていれば自動の割り当てで）役割を決める
function setRolesFrom(cfg) {
  const roles = resolveRoles(displays, cfg);
  targetId = roles ? roles.target.id : null;
  sourceIds = new Set(roles ? roles.sources.map((d) => d.id) : []);
  renderDisplays();
}

// ---- モニタ ----

function renderDisplays() {
  const tbody = $("displays").tBodies[0];
  tbody.textContent = "";
  displays.forEach((d, i) => {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = i + 1;

    const name = tr.insertCell();
    name.textContent = d.name || t("noName");
    if (d.isPrimary) {
      const s = document.createElement("div");
      s.className = "sub";
      s.textContent = t("windowsPrimary");
      name.append(s);
    }

    const b = d.bounds;
    const geo = tr.insertCell();
    geo.textContent = `${b.width}×${b.height}`;
    const pos = document.createElement("div");
    pos.className = "sub";
    pos.textContent = t("position", b.left, b.top) + (d.dpiX ? ` · ${Math.round(d.dpiX)} DPI` : "");
    geo.append(pos);

    const src = document.createElement("input");
    src.type = "checkbox";
    src.checked = sourceIds.has(d.id);
    src.disabled = d.id === targetId; // 開く先はクリック元にできない
    src.setAttribute("aria-label", t("ariaSource", i + 1));
    src.addEventListener("change", () => {
      src.checked ? sourceIds.add(d.id) : sourceIds.delete(d.id);
      changed();
      renderDisplays();
    });
    const c1 = tr.insertCell();
    c1.className = "c";
    c1.append(src);

    const tgt = document.createElement("input");
    tgt.type = "radio";
    tgt.name = "target";
    tgt.checked = d.id === targetId;
    tgt.setAttribute("aria-label", t("ariaTarget", i + 1));
    tgt.addEventListener("change", () => {
      targetId = d.id;
      sourceIds.delete(d.id);
      changed();
      renderDisplays();
    });
    const c2 = tr.insertCell();
    c2.className = "c";
    c2.append(tgt);
  });

  const note = $("displayNote");
  note.hidden = displays.length >= 2;
  note.textContent = t("singleDisplay");
  renderLayout();
  validate();
}

// モニタの配置図（Windows の配置を縮小して描く）
function renderLayout() {
  const box = $("layout");
  box.textContent = "";
  if (!displays.length) return;
  const minX = Math.min(...displays.map((d) => d.bounds.left));
  const minY = Math.min(...displays.map((d) => d.bounds.top));
  const maxX = Math.max(...displays.map((d) => d.bounds.left + d.bounds.width));
  const maxY = Math.max(...displays.map((d) => d.bounds.top + d.bounds.height));
  const maxW = Math.min(box.parentElement.clientWidth - 40, 700);
  const scale = Math.min(maxW / (maxX - minX), 200 / (maxY - minY));
  box.style.width = `${(maxX - minX) * scale}px`;
  box.style.height = `${(maxY - minY) * scale}px`;

  displays.forEach((d, i) => {
    const el = document.createElement("div");
    el.className = "mon";
    const isTarget = d.id === targetId;
    const isSource = sourceIds.has(d.id);
    if (isTarget) el.classList.add("target");
    else if (isSource) el.classList.add("source");
    Object.assign(el.style, {
      left: `${(d.bounds.left - minX) * scale + 2}px`,
      top: `${(d.bounds.top - minY) * scale + 2}px`,
      width: `${d.bounds.width * scale - 4}px`,
      height: `${d.bounds.height * scale - 4}px`,
    });
    const num = document.createElement("div");
    num.className = "num";
    num.textContent = i + 1;
    const role = document.createElement("div");
    role.className = "role";
    role.textContent = isTarget ? t("roleTarget") : isSource ? t("roleSource") : "—";
    el.append(num, role);
    box.append(el);
  });
}

async function refreshDisplays() {
  displays = await chrome.system.display.getInfo();
  // 編集中の選択を、まだ接続されているモニタについては保つ
  if (targetId && displays.some((d) => d.id === targetId)) {
    sourceIds = new Set([...sourceIds].filter((id) => displays.some((d) => d.id === id)));
    renderDisplays();
  } else {
    setRolesFrom(base);
  }
}

// 各モニタの中央に番号を表示する小さなウィンドウを開く（identify.html が3秒で自分を閉じる）
async function identify() {
  displays.forEach((d, i) => {
    const w = 320, h = 220;
    const q = new URLSearchParams({ n: i + 1, name: d.name || "" });
    chrome.windows.create({
      url: `identify.html?${q}`,
      type: "popup",
      focused: false,
      width: w,
      height: h,
      left: Math.round(d.bounds.left + (d.bounds.width - w) / 2),
      top: Math.round(d.bounds.top + (d.bounds.height - h) / 2),
    });
  });
}

// ---- 入力チェック ----

const lines = (id) => $(id).value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

// 不正な行の表示。正規表現の行は理由（構文エラー・使えないフラグ）も添える
function describeBad(p) {
  const e = isRegexPattern(p) && regexPatternError(p);
  if (!e) return p;
  return `${p}  — ${e.code === "flags" ? t("errRegexFlags", e.flags) : e.message}`;
}

function validate() {
  const errs = [];
  const badTargets = lines("targets").filter((p) => !isValidTargetPattern(p));
  $("targetsErr").textContent = badTargets.length ? t("errTargetFormat") + "\n" + badTargets.map(describeBad).join("\n") : "";
  if (badTargets.length) errs.push(t("errFieldTargets"));

  const badSources = lines("sourcePages").filter((p) => !isValidTargetPattern(p));
  $("sourcePagesErr").textContent = badSources.length ? t("errTargetFormat") + "\n" + badSources.map(describeBad).join("\n") : "";
  if (badSources.length) errs.push(t("errFieldSourcePages"));

  const badHosts = lines("ignore").filter((p) => !isValidHostPattern(p));
  $("ignoreErr").textContent = badHosts.length ? t("errHostFormat") + "\n" + badHosts.map(describeBad).join("\n") : "";
  if (badHosts.length) errs.push(t("errFieldIgnore"));

  if (displays.length >= 2 && !sourceIds.size) errs.push(t("errFieldSource"));

  $("save").disabled = errs.length > 0;
  if (errs.length) setStatus(t("needsFix", errs.join(t("listSeparator"))), "err");
  else if (dirty) setStatus(t("unsaved"));
  else setStatus("");
  testUrl();
  testPageUrl();
  return errs.length === 0;
}

function testUrl() {
  const url = $("testUrl").value.trim();
  const out = $("testResult");
  if (!url) { out.textContent = ""; return; }
  const c = compileConfig({ targets: lines("targets").filter(isValidTargetPattern) });
  const hit = isTargetUrl(c, url);
  out.textContent = hit ? t("testHit") : t("testMiss");
  out.className = hit ? "yes" : "no";
}

function testPageUrl() {
  const url = $("testPageUrl").value.trim();
  const out = $("testPageResult");
  if (!url) { out.textContent = ""; return; }
  const c = compileConfig({ sourcePages: lines("sourcePages").filter(isValidTargetPattern) });
  const hit = isSourcePage(c, url);
  out.textContent = hit ? t("testPageHit") : t("testPageMiss");
  out.className = hit ? "yes" : "no";
}

// ---- 保存 ----

function setStatus(text, kind = "") {
  $("status").textContent = text;
  $("status").className = kind;
}

function changed() {
  dirty = true;
  validate();
}

async function save() {
  if (!validate()) return;
  const cfg = {
    ...base,
    targets: lines("targets"),
    sourcePages: lines("sourcePages"),
    ignoreOnSites: lines("ignore"),
    fallback: $("fallback").checked,
    contextMenu: $("contextMenu").checked,
    maximizeNewWindow: $("maximizeNewWindow").checked,
  };
  if (displays.length >= 2) {
    const byId = new Map(displays.map((d) => [d.id, d]));
    cfg.targetDisplay = displayRef(byId.get(targetId));
    cfg.sourceDisplays = [...sourceIds].map((id) => displayRef(byId.get(id)));
  }
  await chrome.storage.local.set({ config: cfg });
  base = withDefaults(cfg);
  dirty = false;
  validate();
  setStatus(t("saved"), "ok");
}

async function resetToDefaults() {
  try {
    fillForm(await loadDefaultSettings());
    dirty = true;
    validate();
    setStatus(t("defaultsLoaded"));
  } catch (e) {
    setStatus(t("defaultsFailed", e.message), "err");
  }
}

// ---- 初期化 ----

async function init() {
  localize();
  displays = await chrome.system.display.getInfo();
  let { config } = await chrome.storage.local.get("config");
  if (!config) config = await loadDefaultSettings().catch(() => null);
  fillForm(config);

  for (const id of ["targets", "sourcePages", "ignore", "fallback", "contextMenu", "maximizeNewWindow"]) $(id).addEventListener("input", changed);
  $("testUrl").addEventListener("input", testUrl);
  $("testPageUrl").addEventListener("input", testPageUrl);
  $("save").addEventListener("click", save);
  $("reset").addEventListener("click", resetToDefaults);
  $("identify").addEventListener("click", identify);
  chrome.system.display.onDisplayChanged.addListener(refreshDisplays);
  window.addEventListener("resize", renderLayout);
  window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });
  // Ctrl+S で保存
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); if (!$("save").disabled) save(); }
  });
}

init();
