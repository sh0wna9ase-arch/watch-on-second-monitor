<p align="center"><img src="icons/icon128.png" width="96" height="96" alt=""></p>

<h1 align="center">Watch on Second Monitor</h1>

<p align="center">
A Chrome extension that opens video links clicked on your main monitor on your second monitor —
in a background tab of the Chrome window that is already there, or in a new window.
</p>

<p align="center"><a href="#日本語">日本語</a></p>

---

## Features

- **Click a video link on your main monitor → it opens on your second monitor.**
  - If a Chrome window is already on the second monitor, the video opens there as a **background tab**.
  - If not, a **new window** is created on the second monitor. The window you are working in keeps focus.
- **Configurable target URLs.** YouTube (`youtube.com/watch?…`) and Niconico (`nicovideo.jp/watch/…`) by default; add any site you like.
- **Source pages.** Send every link to another site from pages you choose (e.g. a news aggregator) to the second monitor, even if it is not a video link.
- **3 or more monitors.** Choose which monitors are "sources" (where you click) and which one is the "destination".
- **Right-click menu:** "Open on second monitor" works on any link.
- **Catches more than clicks:** links opened with `window.open`, from other apps, or through redirects can also be moved (optional).
- Leaves browsing *inside* YouTube alone — clicking a video on youtube.com opens normally.
- Works in Incognito windows (if you allow the extension there).
- English and Japanese UI.

![Settings page](docs/options.png)

## Installation

This extension is not on the Chrome Web Store yet. Install it as an unpacked extension:

1. Download the latest ZIP from [Releases](../../releases) and extract it to a folder you will keep
   (for example `C:\tools\watch-on-second-monitor`). Chrome loads the extension from this folder, so do not delete it.
   You can also `git clone` this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the folder.
5. Click the extension's icon in the toolbar (it may be inside the puzzle-piece menu) to open the settings, and check the monitor assignment.

To update, replace the folder's contents with the new version and click the reload button (↻) on the extension's card. Then reload any pages that were already open; until you do, links on them open normally.

## Settings

Open the settings by clicking the toolbar icon, or via **Details → Extension options** on `chrome://extensions`.
Changes apply immediately after **Save** (no reload needed).

### Monitors

| Role | Meaning |
|---|---|
| **Source** (one or more) | Clicking a target link in a Chrome window on this monitor sends it to the destination. |
| **Destination** (one) | Where target links are opened. |

- By default, the source is the Windows main display and the destination is the first other monitor.
- **Identify monitors** shows each monitor's number in its center for 3 seconds. (The numbers are assigned by this extension and may differ from Windows settings.)
- If a configured monitor is disconnected, the default assignment is used.
- Clicks in windows on other monitors behave normally.

### Target URLs

One pattern per line, in the form `<scheme>://<host><path>` (similar to Chrome match patterns):

| Part | Syntax |
|---|---|
| scheme | `http`, `https`, or `*` (both) |
| host | `www.example.com` (exact), `*.example.com` (example.com **and** its subdomains), or `*` (any) |
| path | Matched against the whole `/path?query`. `*` matches any text. |

Examples:

```
*://*.youtube.com/watch?*
*://*.nicovideo.jp/watch/*
*://youtu.be/*
```

**Regular expressions:** a line written as `/regex/flags` is a JavaScript regular expression matched against the **full URL**.
Allowed flags are `i`, `m`, `s`, `u` (`g` and `y` are not allowed). The match is not anchored, so use `^` / `$` as needed —
for example, start with `^https?:\/\/` so that a URL merely *containing* the address in its query string does not match.

```
/^https:\/\/www\.example\.com\/(video|live)\//i
```

The settings page has a box where you can enter a URL and check whether it matches. Invalid lines (including regex syntax errors) are shown with the reason, and cannot be saved.

### Source pages

One pattern per line, in the same format as Target URLs (regular expressions included), matched against the URL of the **page that contains the link**.
On these pages, every link to **another site** (a different host name) is opened on the destination monitor, whether or not it is a target URL. Links within the same site (same host name) open normally, except target URLs. Note that `www.example.com` and `example.com` count as different hosts. Default: none.

```
*://news.example.com/*
/^https:\/\/(www\.)?example\.org\/r\//
```

Source pages take priority over excluded sites for links to other sites: if a page matches both, links to other sites are opened on the destination monitor, and links within the site are left alone.
The settings page has a box where you can enter a page URL and check whether it is a source page.

### Excluded sites

One host per line (same host syntax as above). On these sites the extension does nothing, so browsing within the site is not disturbed. New tabs opened from these sites are also left alone. Default: `*.youtube.com`, `youtu.be`.

A line written as `/regex/flags` is a regular expression matched against the **host name**, e.g. `/^(.+\.)?example\.(com|net)$/`.

### Behavior

- **Also move new tabs opened in other ways than a click** — tabs created by `window.open`, links from other apps, redirects, etc. are moved to the destination if, within 10 seconds, they become a target URL (or a page on another site opened from a source page) and are on a source monitor. Tabs in popup windows (such as sign-in windows) are not moved.
- **Show "Open on second monitor" in the link context menu.**
- **Maximize new windows opened on the destination monitor** (off by default) — focus moves to the new window for a moment, then returns to the Chrome window you were using. Windows that are already open are not changed.

### Defaults (`config.json`)

`config.json` holds the default settings. It is used on first install and when you click **Load defaults from config.json**. After you have saved settings in the settings page, editing `config.json` has no effect until you load the defaults again.

## Permissions

| Permission | Why |
|---|---|
| `system.display` | Read the monitor layout to decide which monitor a window is on. |
| `tabs` | Open, move, and activate tabs and windows. |
| `storage` | Save your settings. |
| `contextMenus` | Add "Open on second monitor" to the link context menu. |
| Content script on all sites | Detect clicks on target links in any page. |

The extension does not collect or send any data. Everything runs locally in your browser.

## Notes

- Developed and tested on Windows 11 with Chrome.
- A window is considered to be on a monitor if its center is inside that monitor. Minimized windows are ignored.
- New windows are created with the size of the destination monitor's work area. They are not maximized by default, because Chrome cannot maximize a window without giving it focus.

## Development

No build step. Edit the files and click the reload button (↻) on `chrome://extensions`.

| File | Purpose |
|---|---|
| `manifest.json` | Manifest V3 |
| `background.js` | Service worker: monitor detection, opening/moving tabs and windows, context menu |
| `content.js` | Intercepts clicks on target links |
| `common.js` | Shared URL matching and monitor role logic |
| `options.html` / `options.js` / `options.css` | Settings page |
| `identify.html` / `identify.js` | Monitor number popup for "Identify monitors" |
| `_locales/{en,ja}/messages.json` | UI strings (add new strings to both) |
| `tools/make-icons.ps1` | Regenerates `icons/` (PowerShell + System.Drawing) |

## License

[MIT](LICENSE)

---

## 日本語

メインモニタの Chrome で開いた動画リンクを、サブモニタで開く Chrome 拡張機能です。

### 主な機能

- **メインモニタで動画リンクをクリックすると、サブモニタで開きます。**
  - サブモニタに Chrome ウィンドウがあれば、そのウィンドウに**バックグラウンドタブ**で開きます。
  - なければ、サブモニタに**新規ウィンドウ**を作って開きます（作業中のウィンドウのフォーカスはそのまま）。
- **対象URLを設定できます。** 既定は YouTube（`youtube.com/watch?…`）とニコニコ動画（`nicovideo.jp/watch/…`）。
- **リンク元ページを指定できます。** 指定したページ（ニュースサイトのまとめページなど）から他サイトへのリンクを、動画リンクでなくてもすべてサブモニタで開きます。
- **3台以上のモニタに対応。** 「クリック元」（複数可）と「開く先」（1台）をモニタごとに選べます。
- **右クリックメニュー**「サブモニタで開く」で、どのリンクでもサブモニタに開けます。
- `window.open`・他のアプリからのリンク・リダイレクトで開いたタブも移動できます（設定で ON/OFF）。
- YouTube のサイト内でのクリックには何もしません（サイト内の閲覧を妨げないため）。
- シークレットウィンドウにも対応（拡張の詳細で「シークレット モードでの実行を許可」を ON にした場合）。
- 日本語・英語の表示に対応（Chrome の表示言語に合わせて切り替わります）。

### インストール

Chrome ウェブストアには未公開のため、「パッケージ化されていない拡張機能」として読み込みます。

1. [Releases](../../releases) から最新の ZIP をダウンロードし、残しておくフォルダに展開します（例: `C:\tools\watch-on-second-monitor`）。Chrome はこのフォルダから拡張を読み込むので、削除しないでください。`git clone` でも構いません。
2. Chrome で `chrome://extensions` を開きます。
3. 右上の「**デベロッパー モード**」を ON にします。
4. 「**パッケージ化されていない拡張機能を読み込む**」で、展開したフォルダを選びます。
5. ツールバーの拡張アイコン（パズルのアイコンの中にある場合もあります）をクリックして設定画面を開き、モニタの割り当てを確認します。

更新するときは、フォルダの中身を新しいバージョンで置き換え、拡張カードの更新ボタン（↻）を押します。そのあと、開いたままのページは再読み込みしてください（再読み込みするまで、そのページのリンクは通常どおり開きます）。

### 設定

- **モニタ**: 各モニタを「クリック元」（複数可）／「開く先」（1台）に設定します。未設定のときは、クリック元 = Windows のメインディスプレイ、開く先 = それ以外の最初のモニタです。「モニタを識別」で各モニタに番号を表示できます（番号はこの拡張での番号で、Windows の番号とは違うことがあります）。
- **対象URL**: 1行に1つ、`<スキーム>://<ホスト><パス>` の形式で書きます（例: `*://*.youtube.com/watch?*`）。ホストの `*.example.com` は example.com とそのサブドメインに一致し、パスの `*` は任意の文字列に一致します。`youtu.be` の短縮リンクも対象にするなら `*://youtu.be/*` を追加します。
  - `/正規表現/フラグ` と書いた行は正規表現として **URL 全体**と照合します（例: `/^https:\/\/www\.example\.com\/(video|live)\//i`）。フラグは `i` `m` `s` `u` が使えます（`g` `y` は不可）。部分一致なので、必要に応じて `^` `$` を付けてください。
- **リンク元ページ**: 書式は対象URLと同じ（正規表現も可）で、**リンクがあるページの URL** と照合します。このページ上の**他サイト（ホスト名が違うサイト）へのリンク**は、対象URLでなくてもすべて開く先のモニタで開きます。同じサイト内のリンクは、対象URLを除き通常どおり開きます（`www.example.com` と `example.com` は別のホスト扱い）。対象外サイトより優先されます（他サイトへのリンクのみ）。既定は空です。
- **対象外サイト**: 1行に1つ、ホストだけを書きます。このサイトのページ上では何もしません。`/正規表現/フラグ` と書いた行は**ホスト名**と照合します（例: `/^(.+\.)?example\.(com|net)$/`）。
- 書式の誤り（正規表現の構文エラーを含む）は理由とともに表示され、直すまで保存できません。
- **動作**: クリック以外で開いた新規タブの移動、右クリックメニューの表示、新規ウィンドウの最大化（既定は OFF）を ON/OFF できます。最大化を ON にすると、一瞬だけ新しいウィンドウにフォーカスが移り、すぐに元の Chrome ウィンドウへ戻ります。既に開いているウィンドウの状態は変えません。
- 「保存」で、開いているページにもすぐ反映されます。
- `config.json` は既定値です。初回インストール時と「config.json の既定値を読み込む」で使われます。

### プライバシー

データの収集・送信は一切行いません。すべてブラウザ内で動作します。

### ライセンス

[MIT](LICENSE)
