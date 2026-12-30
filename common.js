// content.js と background.js で共有する URL 判定（config.json の内容を使う）
//
// targets の書式は Chrome 拡張の match pattern とほぼ同じ:  <スキーム>://<ホスト><パス>
//   スキーム: http / https / *（http と https の両方）
//   ホスト  : 完全一致、または *.example.com（example.com 自身とそのサブドメイン）、* は全ホスト
//   パス    : 「/パス?クエリ」全体と照合。* は任意の文字列
// sourcePages（リンク元ページ）は targets と同じ書式で、リンクのあるページの URL と照合する
// ignoreOnSites はホストだけを書く（書式は上のホストと同じ）
// 大文字小文字は区別しない
//
// どれも「/パターン/フラグ」と書くと正規表現になる（targets / sourcePages は URL 全体、ignoreOnSites はホスト名と照合）
//   フラグは i / m / s / u のみ（g / y は test() が状態を持つので不可）。先頭・末尾の一致は ^ $ で自分で指定する

// 設定の既定値（config.json に無いキーはこれで補う）
// sourceDisplays / targetDisplay は { id, name } で、null は自動（クリック元=Windowsのメイン、開く先=それ以外の最初のモニタ）
const DEFAULT_SETTINGS = {
  targets: [],
  sourcePages: [],
  ignoreOnSites: [],
  sourceDisplays: null,
  targetDisplay: null,
  fallback: true,
  contextMenu: true,
  maximizeNewWindow: false,
};

function withDefaults(cfg) {
  return { ...DEFAULT_SETTINGS, ...(cfg || {}) };
}

const TARGET_PATTERN_RE = /^(\*|https?):\/\/([^/]+)(\/.*)$/i;
const HOST_PATTERN_RE = /^(\*|(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*)$/i;

const REGEX_PATTERN_RE = /^\/(.+)\/([a-z]*)$/;
const ALLOWED_REGEX_FLAGS = /^[imsu]*$/;

// 「/パターン/フラグ」なら RegExp を返す。正規表現の書式でなければ null。不正なら例外（フラグ不可は e.code = "flags"）
function compileRegexPattern(p) {
  const m = REGEX_PATTERN_RE.exec(String(p).trim());
  if (!m) return null;
  if (!ALLOWED_REGEX_FLAGS.test(m[2])) {
    const e = new Error("Unsupported regex flags: " + m[2]);
    e.code = "flags";
    e.flags = m[2];
    throw e;
  }
  return new RegExp(m[1], m[2]);
}

// 正規表現として不正ならその例外、そうでなければ null
function regexPatternError(p) {
  try {
    compileRegexPattern(p);
    return null;
  } catch (e) {
    return e;
  }
}

function isRegexPattern(p) {
  return REGEX_PATTERN_RE.test(String(p).trim());
}

function isValidTargetPattern(p) {
  if (isRegexPattern(p)) return !regexPatternError(p);
  const m = TARGET_PATTERN_RE.exec(String(p));
  return !!m && HOST_PATTERN_RE.test(m[2]);
}

function isValidHostPattern(p) {
  if (isRegexPattern(p)) return !regexPatternError(p);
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

// 対象外サイト（ホスト名と照合）。不正な正規表現は何にも一致させない
function compileIgnoreSite(pattern) {
  try {
    const re = compileRegexPattern(pattern);
    if (re) return (h) => re.test(h);
  } catch (e) {
    console.warn("[Watch on Second Monitor] Invalid regex in excluded sites:", pattern, e.message);
    return () => false;
  }
  return compileHost(pattern);
}

function compileTarget(pattern, label = "target URLs") {
  try {
    const re = compileRegexPattern(pattern);
    if (re) return (u) => re.test(u.href);
  } catch (e) {
    console.warn("[Watch on Second Monitor] Invalid regex in " + label + ":", pattern, e.message);
    return null;
  }
  const m = TARGET_PATTERN_RE.exec(String(pattern));
  if (!m) {
    console.warn("[Watch on Second Monitor] Invalid pattern in " + label + ":", pattern);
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
    targets: (cfg?.targets || []).map((p) => compileTarget(p)).filter(Boolean),
    sourcePages: (cfg?.sourcePages || []).map((p) => compileTarget(p, "source pages")).filter(Boolean),
    ignoreSites: (cfg?.ignoreOnSites || []).map(compileIgnoreSite),
  };
}

function parseHttpUrl(url, base) {
  try {
    const u = new URL(url, base || undefined); // base が空文字だと例外になるので undefined に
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

// リンク元ページ（このページから他サイトへのリンクはすべて開く先のモニタで開く）か
function isSourcePage(compiled, url) {
  const u = parseHttpUrl(url);
  return !!u && compiled.sourcePages.some((match) => match(u));
}

// pageUrl のページにある url へのリンクを、開く先のモニタで開くか
//   1. リンク元ページから別のホストへのリンク → 開く（対象外サイトより優先）
//   2. 対象外サイトのページ上 → 開かない
//   3. 対象URLへのリンク → 開く
function shouldOpenOnTarget(compiled, url, pageUrl) {
  const u = parseHttpUrl(url, pageUrl);
  if (!u) return false;
  const page = parseHttpUrl(pageUrl);
  if (page) {
    if (u.hostname !== page.hostname && compiled.sourcePages.some((match) => match(page))) return true;
    if (compiled.ignoreSites.some((match) => match(page.hostname))) return false;
  }
  return compiled.targets.some((match) => match(u));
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
