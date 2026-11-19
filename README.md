<div align="center">

<img src="https://raw.githubusercontent.com/techygeekshome/CountryFilterForX/main/icons/icon128.png" alt="Country Filter for X logo" width="96" height="96">

# Country Filter for X

**Hide or blur X posts and replies from the countries and regions you choose, using X's own "Account based in" info.**

[![Upstream release](https://img.shields.io/github/v/release/techygeekshome/CountryFilterForX?label=upstream%20release&color=4c9bff)](https://github.com/techygeekshome/CountryFilterForX/releases)
[![Platform](https://img.shields.io/badge/browser-Chrome%20%7C%20Edge%20%7C%20Firefox-0078d4)](#%EF%B8%8F-download--install)
[![License](https://img.shields.io/badge/license-GPL--3.0-3fb950)](LICENSE)
[![Made by TechyGeeksHome](https://img.shields.io/badge/made%20by-TechyGeeksHome-b191f2)](https://techygeekshome.info)
[![Support on Ko-fi](https://img.shields.io/badge/support-Ko--fi-ff5e5b)](https://ko-fi.com/techygeekshome)

[Download](#%EF%B8%8F-download--install) · [Features](#-what-it-does) · [Privacy](#-privacy) · [Full guide](https://techygeekshome.info/browser-extensions/country-filter-for-x/) · [License](#-license)

</div>

This is a fork of [Country Filter for X by TechyGeeksHome](https://github.com/techygeekshome/CountryFilterForX), released under [GPL-3.0](LICENSE). Modified on November 18, 2026 to show the status of location checks, improve retries, and clarify the Hide and Blur controls.

---

## 🎬 See it in action

[![Country Filter for X demo video](https://img.youtube.com/vi/Eq6_1ePb6TY/maxresdefault.jpg)](https://www.youtube.com/watch?v=Eq6_1ePb6TY)

---

Hide X posts and replies from the countries or regions you choose. X shows where every account is based on its "About this account" page, and Country Filter for X uses that right on your feed.

The full guide, with every step explained, is on [TechyGeeksHome](https://techygeekshome.info/browser-extensions/country-filter-for-x/).

## 📸 Screenshots

<p float="left">
  <img src="https://raw.githubusercontent.com/techygeekshome/CountryFilterForX/main/screenshots/screenshot-1-feed.png" width="49%" />
  <img src="https://raw.githubusercontent.com/techygeekshome/CountryFilterForX/main/screenshots/screenshot-2-popup.png" width="49%" />
</p>
<p float="left">
  <img src="https://raw.githubusercontent.com/techygeekshome/CountryFilterForX/main/screenshots/screenshot-3-counts.png" width="49%" />
  <img src="https://raw.githubusercontent.com/techygeekshome/CountryFilterForX/main/screenshots/screenshot-4-list.png" width="49%" />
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

To install this fork, follow [Build it yourself](#build-it-yourself) first. The [upstream release](https://github.com/techygeekshome/CountryFilterForX/releases/latest) contains the original project's packages.

| Browser | Download |
|---|---|
| Chrome, Brave, Opera, Vivaldi | `CountryFilterForX-chrome.zip` |
| Microsoft Edge | `CountryFilterForX-edge.zip` |
| Firefox (128 or newer) | `CountryFilterForX-firefox.zip` |

`CountryFilterForX.zip` is the same package as the Chrome and Edge downloads.

### Chrome, Edge, Brave, Opera and Vivaldi

1. Unzip the download somewhere you'll keep it.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the `country-filter-for-x` folder.
5. Refresh x.com.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and pick `CountryFilterForX-firefox.zip`.

Firefox removes temporary add-ons when it closes.

### Build it yourself

The code in this repo is the Chromium version. `manifest.firefox.json` is the Firefox manifest. Run `./build.sh` to make every package in `dist/`.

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

## ☕ Support

Country Filter for X is free and always will be. If it saved you some time, you can [buy us a coffee on Ko-fi](https://ko-fi.com/techygeekshome). Welcome, but never expected.

## 🐛 Support & contributing

Found a bug or have a request? [Open an issue](https://github.com/techygeekshome/CountryFilterForX/issues) or [get in touch](https://techygeekshome.info/contact/). Pull requests are welcome.

## 📄 License

GPL-3.0. Free for everyone, including commercial use.

Country Filter for X is an independent tool made by [TechyGeeksHome](https://techygeekshome.info). It isn't made by or connected to X Corp.

© 2026 TechyGeeksHome.

---

<div align="center">

Made with ❤️ by [**TechyGeeksHome**](https://techygeekshome.info)

[Website](https://techygeekshome.info) · [YouTube](https://www.youtube.com/channel/UCtEuFj1SMLiuRoucD1hv8dA) · [X](https://x.com/TechyGeeks1) · [Instagram](https://www.instagram.com/andrewarmstrongtgh/)

</div>
