// ページ内の対象リンク（対象URL、またはリンク元ページから他サイトへのリンク）のクリックを横取りしてバックグラウンドに渡す
// （判定関数は common.js、設定は background が config.json から storage に保存したもの）
(() => {
  let compiled = null; // 設定を読み込むまでは何もしない

  const apply = (cfg) => { compiled = cfg ? compileConfig(cfg) : null; };
  chrome.storage.local.get("config").then(({ config }) => apply(config));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.config) apply(changes.config.newValue);
  });

  function handler(e) {
    if (!compiled) return;
    // 左クリック(0)と中クリック(1)のみ
    if (e.button !== 0 && e.button !== 1) return;
    if (e.defaultPrevented) return;
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    // 対象URLへのリンク、またはリンク元ページから他サイトへのリンク（対象外サイトのページ内の遷移は通常どおり）
    if (!a || !shouldOpenOnTarget(compiled, a.href, location.href)) return;

    const newTab =
      e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey ||
      (a.target && a.target !== "_self");

    // 拡張が更新・無効化されると、開いたままのページに残ったこのスクリプトからは送信できない（chrome.runtime が無い、または例外）
    // そのときは横取りをやめて、リンクを通常どおり開かせる（新しいスクリプトはページの再読み込みで入る）
    try {
      chrome.runtime.sendMessage({ type: "open-youtube", url: a.href, newTab });
    } catch {
      window.removeEventListener("click", handler, true);
      window.removeEventListener("auxclick", handler, true);
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  window.addEventListener("click", handler, true);
  window.addEventListener("auxclick", handler, true);
})();
