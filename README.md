# TahaVPN

یک اپ ساده دسکتاپ ویندوزی برای اجرای VPN با هسته [sing-box](https://github.com/SagerNet/sing-box). A simple Windows desktop app to run a VPN with the sing-box core.

A simple, bilingual (Persian/English) Windows desktop VPN client built on [Electron](https://www.electronjs.org/) and the [sing-box](https://sing-box.sagernet.org/) core (v1.14.7, bundled in `bin/`).

## What it does

- One big connect button: starts sing-box with the selected server and (optionally) switches the Windows system proxy on, and releases it on disconnect.
- Import configs three ways:
  - Paste share links, one per line: `vless://`, `vmess://`, `trojan://`, `ss://`, `hysteria2://`
  - Subscription URL (base64 or plain text lists; Clash-format is rejected with a clear message)
  - Manual entry (address, port, secret, TLS/Reality, transport: ws / grpc / http / h2, flow)
- Live upload/download speed and latency through the core's clash API.
- Per-server TCP ping badges in the server list (measured directly, works before connecting; auto-run on import, manual refresh button in the Servers header), and the active server's ping refreshes every 10s while connected.
- Server list with selection; switching a server while connected reconnects automatically.
- Two-step delete on rows; Persian RTL and English LTR layouts; bundled Vazirmatn font; dark "precise" theme.

## Run

```powershell
pnpm install        # once; electron 45 is the only runtime dependency
pnpm start          # launches the desktop app
```

Requirements: Windows 10/11 x64. Node/pnpm only for development; the app itself runs from Electron.

Building from source needs the core in `bin/` (published installers already bundle it):

```powershell
powershell -File tools\fetch-singbox.ps1    # downloads sing-box 1.14.7 into bin\
```

## Distribute (installer)

Live release feed: https://github.com/Taha-kh08/KTV/releases/latest

```powershell
pnpm dist           # electron-builder --win
```

Produces in `dist/`:

- `TahaVPN-Setup-<version>.exe` — one-click NSIS installer, per-user (no admin needed), installs to `%LOCALAPPDATA%\Programs\TahaVPN`
- `TahaVPN-Portable-<version>.exe` — single-file portable, runs from anywhere

The binaries are unsigned, so Windows SmartScreen shows a warning on first run on other machines ("More info" > "Run anyway"); signing removes that.

An isolated instance for tests can be launched with `TAHAVPN_USERDATA=<dir> electron.exe . --remote-debugging-port=9222`, which also keeps its single-instance lock separate from a running real app.

## Architecture

```
main.js            Electron main process: state, IPC, connect/disconnect flow
preload.js         contextBridge API (window.vpn)
src/parse.js       share-link + subscription parsers -> normalized profiles
src/configgen.js   normalized profile -> sing-box config object; manual form -> profile
src/core.js        sing-box child process manager + clash API (traffic, latency)
src/ping.js        TCP handshake ping with bounded concurrency
src/proxy.js       Windows user proxy control (calls scripts/winproxy.ps1, HKCU only)
src/store.js       durable JSON store (userData/store.json)
renderer/          UI: index.html, styles.css (token layer), app.js (state + i18n)
scripts/winproxy.ps1  sets/unsets WinINET proxy and broadcasts WM_SETTINGCHANGE
bin/sing-box.exe   sing-box 1.14.7 (windows-amd64)
tests/test-core.js parses links, builds configs, validates each with `sing-box check`
tests/test-ping.js unit tests for the TCP ping module
tests/test-run.js  runtime smoke test: start, clash API, stop
tests/e2e.js       end-to-end drive of the real app over CDP
```

Connection profile generated per connect:

- `mixed` inbound on `127.0.0.1:2080` (SOCKS + HTTP)
- DNS: DoH `1.1.1.1` through the proxy; local resolver for bootstrap
- Route: sniff + hijack-dns, final `proxy`, auto-detect interface
- clash API on `127.0.0.1:9090` for speed/latency

System proxy mode covers browsers and most apps (no admin rights needed). TUN mode would require running elevated; not included in v1.

## Auto-update (GitHub Releases)

Installed apps check the GitHub release feed on startup and every 6h, download in the background, and install on quit; a banner in the top bar offers immediate install. Setup:

1. Put the GitHub username in `package.json` → `build.publish.owner` (or let the publish script fix it).
2. Run the one-shot publisher (creates the public repo, uploads source, creates the release with `latest.yml` + binaries):
   ```powershell
   powershell -File tools\publish-github.ps1 -Owner <github-username> -Token <ghp_...> -Repo KTV
   ```
3. Future releases: bump `version` in package.json, rerun the same command - installed apps update automatically.

Portable builds do not self-update; portable users re-download from the releases page.

## Tests

```powershell
node tests\test-core.js    # parsers + sing-box check on every link type
node tests\test-ping.js    # TCP ping module
node tests\test-run.js     # runtime smoke: start, clash API, stop
node tests\e2e.js          # against an isolated instance (see command in the file)
```

## Notes

- Profiles, subscriptions and settings persist in `%APPDATA%\tahavpn\store.json`.
- The bundled sing-box is pinned to 1.14.7; config format follows that version's schema (typed DNS servers, route actions).
