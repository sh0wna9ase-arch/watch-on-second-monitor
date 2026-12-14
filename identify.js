// 設定画面の「モニタを識別」で開く小窓。番号を表示して3秒後に閉じる
const q = new URLSearchParams(location.search);
document.getElementById("n").textContent = q.get("n") || "?";
document.getElementById("name").textContent = q.get("name") || "";
document.title = chrome.i18n.getMessage("identifyTitle", [q.get("n") || ""]);
setTimeout(() => {
  chrome.windows.getCurrent((w) => chrome.windows.remove(w.id));
}, 3000);
