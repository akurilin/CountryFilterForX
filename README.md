<div align="center">

<img src="icons/icon128.png" alt="Country Filter for X logo" width="96" height="96">

# Country Filter for X

**Hide or blur X posts and replies from the countries and regions you choose, using X's own "Account based in" info.**

[![Latest release](https://img.shields.io/github/v/release/akurilin/CountryFilterForX?label=release&color=4c9bff)](https://github.com/akurilin/CountryFilterForX/releases/latest)
[![Platform](https://img.shields.io/badge/browser-Chrome%20%7C%20Edge%20%7C%20Firefox-0078d4)](#%EF%B8%8F-download--install)
[![License](https://img.shields.io/badge/license-GPL--3.0-3fb950)](LICENSE)

[Download](#%EF%B8%8F-download--install) · [Features](#-what-it-does) · [Privacy](#-privacy) · [Origin](#-origin) · [License](#-license)

</div>

A standalone fork of [Country Filter for X](https://github.com/techygeekshome/CountryFilterForX) by TechyGeeksHome. See [Origin](#-origin).

---

## 🎬 See it in action

Demo of the original extension. This fork looks and works the same way.

[![Country Filter for X demo video](https://img.youtube.com/vi/Eq6_1ePb6TY/maxresdefault.jpg)](https://www.youtube.com/watch?v=Eq6_1ePb6TY)

---

Hide X posts and replies from the countries or regions you choose. X shows where every account is based on its "About this account" page, and Country Filter for X uses that right on your feed.

## 📸 Screenshots

<p float="left">
  <img src="screenshots/screenshot-1-feed.png" width="49%" />
  <img src="screenshots/screenshot-2-popup.png" width="49%" />
</p>
<p float="left">
  <img src="screenshots/screenshot-3-counts.png" width="49%" />
  <img src="screenshots/screenshot-4-list.png" width="49%" />
</p>

## ✨ What it does

- **Hides posts and replies** from accounts based in the countries or regions you tick. Or **blurs** them instead, with a Show button.
- **Location tags** show where accounts are based. An icon shows when a check is pending, fails, or returns no location.
- **Seen on your feed** lists locations the extension has found, with counts. Select a place to hide or blur posts from it.
- **Hidden or blurred posts** shows counts by location for today and all time.
- **Regions as well as countries.** Select a region to hide or blur posts from that region and its countries.
- **"Connected via" match** can also hide or blur posts based on the account's app store location.
- **Never hide list** for accounts you always want to see.
- **Collected accounts page** (optional): every account it has checked, by location, with a one-click **Block** button. Blocks go on your X account, so they also apply in the X phone app.

## 🚫 What it won't do

- It isn't 100% accurate. It uses the location X shows, which can be wrong (for example, because of VPNs).
- Hiding and blurring apply in your browser. Blocks also apply in the X phone app.
- It doesn't block anyone on its own. Blocking is one click per account, on purpose.

## 💡 Good to know

X allows about 50 account lookups every 15 minutes. Country Filter for X only looks up posts that are on your screen, stops just before the limit and remembers every account for 30 days, so after a day or so most of your feed is already known. It can still hide or blur posts from accounts it has checked while lookups are paused.

## ⬇️ Download & install

| Browser | Download |
|---|---|
| Chrome, Edge, Brave, Opera, Vivaldi | [**CountryFilterForX-chrome.zip**](https://github.com/akurilin/CountryFilterForX/releases/latest/download/CountryFilterForX-chrome.zip) |
| Firefox (128 or newer) | [**CountryFilterForX-firefox.zip**](https://github.com/akurilin/CountryFilterForX/releases/latest/download/CountryFilterForX-firefox.zip) |

These links always download the newest version. Older versions are on the [Releases page](https://github.com/akurilin/CountryFilterForX/releases).

### Chrome, Edge, Brave, Opera and Vivaldi

1. Download **CountryFilterForX-chrome.zip** from the table above.
2. Unzip it. On Windows, right-click the file, choose **Extract All**, then click **Extract**. On a Mac, double-click it. You now have a folder called `CountryFilterForX-chrome`.
3. Move that folder somewhere you'll keep it, such as your Documents folder. Don't delete it later: the browser loads the extension from this folder every time it starts.
4. Open a new tab and go to `chrome://extensions` (in Edge, `edge://extensions`).
5. Turn on **Developer mode**. In Chrome the switch is in the top-right corner. In Edge it's in the left-hand menu.
6. Click **Load unpacked** and select the `CountryFilterForX-chrome` folder.
7. Refresh any open x.com tabs.

The browser may warn you about developer mode extensions. That's expected for extensions installed from outside the Chrome Web Store.

#### Updating to a new version

The browser won't update this extension by itself. To update and keep your settings:

1. Download and unzip the new **CountryFilterForX-chrome.zip**.
2. Open the new folder, select everything inside it, and copy it into your existing `CountryFilterForX-chrome` folder. Choose **Replace** when asked.
3. Go to `chrome://extensions` and click the circular reload arrow on Country Filter for X.

Don't remove the extension and load a different folder instead. That starts it fresh, without your settings or checked accounts.

### Firefox

1. Download **CountryFilterForX-firefox.zip** from the table above. Don't unzip it.
2. Open a new tab and go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select the zip.

Firefox removes temporary add-ons when it closes, so repeat these steps after restarting Firefox.

### Build it yourself

For developers. The code in this repo is the Chromium version, and `manifest.firefox.json` is the Firefox manifest. Run `./build.sh` to make both packages in `dist/`.

To publish a new version, raise `version` in both `manifest.json` and `manifest.firefox.json` and push to `main`. The [Release workflow](.github/workflows/release.yml) builds both packages and publishes them as a GitHub release.

## 🧭 How to use

1. Sign in to x.com and scroll your feed for a minute. Location tags appear next to names.
2. Click the Country Filter for X icon. Select a region, a place under **Seen on your feed**, or search for a country and select it.
3. Select **Hide** or **Blur**. The extension applies that choice to posts from the selected places.
4. Click **Collected accounts** to see every account it has checked, and block any you want.

## ⚙️ How it works

- `page.js` runs inside x.com, so lookups use your own signed-in session, the same way x.com does. It asks X for the "About this account" details (Account based in, Connected via) of accounts whose posts are on your screen.
- `content.js` watches the feed, adds the location tags and hides or blurs posts that match your choices.
- `regions.js` maps countries to regions, so ticking a region also matches its countries.
- The Collected accounts page (`list.html`) asks your open x.com tab to block an account only when you click Block.

### Diagnose slow account checks

Open the developer console in the X tab and enable **Verbose** messages. Search for `Country Filter for X`. Each check records its time in the queue, request time, result, and any rate-limit pause. The logs stay in the tab and omit account handles and credentials.

## 🔒 Privacy

Country Filter for X has no account, no analytics and no servers. It only talks to x.com, using your own session. Your browser stores your settings, checked accounts and counts of hidden or blurred posts. See [PRIVACY.md](PRIVACY.md).

## 🐛 Issues & contributing

Found a bug or have a request? [Open an issue](https://github.com/akurilin/CountryFilterForX/issues). Pull requests are welcome.

## 🌱 Origin

This project started as [Country Filter for X](https://github.com/techygeekshome/CountryFilterForX), made by [TechyGeeksHome](https://techygeekshome.info). The original's full guide is on [TechyGeeksHome](https://techygeekshome.info/browser-extensions/country-filter-for-x/).

This fork was split off in November 2026 and is maintained separately. Changes since then include location-check status icons, better retries, clearer Hide and Blur controls, and highlighting filter matches on opened posts. Report problems with this fork here, not upstream.

## 📄 License

GPL-3.0, the same as the original. See [LICENSE](LICENSE).

Original work © 2026 TechyGeeksHome. Modifications © 2026 Alexandr Kurilin.

Country Filter for X is an independent tool. It isn't made by or connected to X Corp.
