// content.js と background.js で共有する URL 判定（config.json の内容を使う）
//
// targets の書式は Chrome 拡張の match pattern とほぼ同じ:  <スキーム>://<ホスト><パス>
//   スキーム: http / https / *（http と https の両方）
//   ホスト  : 完全一致、または *.example.com（example.com 自身とそのサブドメイン）、* は全ホスト
//   パス    : 「/パス?クエリ」全体と照合。* は任意の文字列
// ignoreOnSites はホストだけを書く（書式は上のホストと同じ）
// 大文字小文字は区別しない

// 設定の既定値（config.json に無いキーはこれで補う）
// sourceDisplays / targetDisplay は { id, name } で、null は自動（クリック元=Windowsのメイン、開く先=それ以外の最初のモニタ）
const DEFAULT_SETTINGS = {
  targets: [],
  ignoreOnSites: [],
  sourceDisplays: null,
  targetDisplay: null,
  fallback: true,
  contextMenu: true,
};

function withDefaults(cfg) {
  return { ...DEFAULT_SETTINGS, ...(cfg || {}) };
}

const TARGET_PATTERN_RE = /^(\*|https?):\/\/([^/]+)(\/.*)$/i;
const HOST_PATTERN_RE = /^(\*|(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*)$/i;

function isValidTargetPattern(p) {
  const m = TARGET_PATTERN_RE.exec(String(p));
  return !!m && HOST_PATTERN_RE.test(m[2]);
}

function isValidHostPattern(p) {
  return HOST_PATTERN_RE.test(String(p));
}

function globToRegExp(glob) {
  const src = String(glob).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + src + "$", "i");
}

function compileHost(host) {
  host = String(host).toLowerCase();
  if (host === "*") return () => true;
  if (host.startsWith("*.")) {
    const base = host.slice(2);
    return (h) => h === base || h.endsWith("." + base);
  }
  return (h) => h === host;
}

function compileTarget(pattern) {
  const m = TARGET_PATTERN_RE.exec(String(pattern));
  if (!m) {
    console.warn("[Watch on Second Monitor] Invalid target pattern:", pattern);
    return null;
  }
  const scheme = m[1].toLowerCase();
  const host = compileHost(m[2]);
  const path = globToRegExp(m[3]);
  return (u) =>
    (scheme === "*" || u.protocol === scheme + ":") &&
    host(u.hostname) &&
    path.test(u.pathname + u.search);
}

// config.json の内容を判定関数に変換
function compileConfig(cfg) {
  return {
    targets: (cfg?.targets || []).map(compileTarget).filter(Boolean),
    ignoreSites: (cfg?.ignoreOnSites || []).map(compileHost),
  };
}

function parseHttpUrl(url, base) {
  try {
    const u = new URL(url, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

// サブモニタで開く対象のURLか
function isTargetUrl(compiled, url, base) {
  const u = parseHttpUrl(url, base);
  return !!u && compiled.targets.some((match) => match(u));
}

// 何もしないサイト（このサイト上のクリック・このサイトから開いたタブは対象外）か
function isIgnoredSite(compiled, url) {
  const u = parseHttpUrl(url);
  return !!u && compiled.ignoreSites.some((match) => match(u.hostname));
}

// ---- モニタの役割（クリック元 / 開く先） ----

// 保存済みの { id, name } から接続中のモニタを探す（id が変わった場合は、名前が一意なら名前で一致させる）
function findDisplay(displays, ref) {
  if (!ref) return null;
  const byId = displays.find((d) => d.id === ref.id);
  if (byId) return byId;
  const byName = displays.filter((d) => ref.name && d.name === ref.name);
  return byName.length === 1 ? byName[0] : null;
}

// 設定と接続中のモニタから { target, sources } を決める。モニタが1台なら null（何もしない）
function resolveRoles(displays, cfg) {
  if (!displays || displays.length < 2) return null;
  const primary = displays.find((d) => d.isPrimary) || displays[0];
  const target = findDisplay(displays, cfg?.targetDisplay) || displays.find((d) => d !== primary);
  let sources = [primary];
  if (Array.isArray(cfg?.sourceDisplays)) {
    const found = cfg.sourceDisplays.map((r) => findDisplay(displays, r)).filter(Boolean);
    if (found.length) sources = found; // 設定したモニタが1台も接続されていなければ自動に戻す
  }
  return { target, sources: sources.filter((d) => d.id !== target.id) };
}

function displayRef(d) {
  return { id: d.id, name: d.name };
}
