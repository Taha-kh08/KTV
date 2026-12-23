# KTG

یک اپ ساده دسکتاپ ویندوزی برای اجرای VPN با هسته [sing-box](https://github.com/SagerNet/sing-box). A simple Windows desktop app to run a VPN with the sing-box core.

A simple, bilingual (Persian/English) Windows desktop VPN client built on [Electron](https://www.electronjs.org/) and the [sing-box](https://sing-box.sagernet.org/) core (v1.14.7, bundled in `bin/`).

## What it does

- Sidebar navigation (Home / Servers / Import / Apps / Settings / Logs) with view transitions and micro-animations (RTL + LTR).
- **Launch splash**: on startup the logo pops in and the brand name types out underneath (Riot games-style), then the app fades in — skipped visually for reduced-motion users.
- One big connect button: starts sing-box with the selected server and (optionally) switches the Windows system proxy on, and releases it on disconnect.
- Live upload/download speed and latency through the core's clash API (streams over a plain-HTTP reconnecting reader, so counters keep working behind system proxies).
- **Cloudflare Warp** with three transports in its own panel:
  - *Standard*: a WireGuard endpoint registered with the Cloudflare client API (registration goes through Node https first — its TLS handshake survives DPI filters that reset Chromium's — with an Electron/proxy fallback).
  - *warp-plus*: the bundled [warp-plus](https://github.com/bepass-org/warp-plus) sidecar scans alternate Cloudflare UDP ports when 2408 is blocked.
  - *Psiphon (CFON)*: the same sidecar tunnels Warp through the Psiphon network; a country selector picks the exit region.
- **Per-app VPN (Apps view)**: a searchable picker of 26 apps and games (Discord, Spotify, Telegram, WhatsApp, YouTube, Twitch, Steam, Riot, Epic, Counter-Strike 2, Dota 2, League of Legends, Valorant, World of Warcraft, Path of Exile, Battlefield, Apex Legends, PUBG, GTA V, Fortnite, Roblox, Rust, Xbox, EA App, ARC Raiders, Ubisoft Connect) with brand glyphs from [Simple Icons](https://simpleicons.org) (CC0). After picking apps, the routing screen lets you choose the VPN entry, a separate exit (server, group, subscription, or direct) per app, and whether every other app goes direct or through the VPN. "Connect to the best" pings the servers in the chosen entry, picks the fastest one and connects. Implemented with a sing-box TUN interface plus per-process (`process_name`) and per-domain (YouTube/Twitch, any browser) route rules; creating the TUN interface needs one UAC elevation ("Run as administrator") and the system proxy is kept off in this mode so unselected apps are untouched.
- **System tray**: tray icon reflects connection state (green dot when connected), menu with Show / Connect-Disconnect / Warp toggle / Quit; closing the window minimizes to the tray (toggle in Settings).
- **Discord Rich Presence**: always on; the app's own Discord Application ID is embedded in code (no UI toggle, nothing to configure). A short status line appears on your Discord profile while the app runs.
- Fixed 1024×640 window (not resizable).
- Application themes in Settings: blue/black (default), red/black, purple/black.
- Backup buttons in Settings: download a JSON backup of servers + subscriptions, or upload one back (validated, de-duplicated).
- App version shown at the bottom of Settings.
- Import configs three ways:
  - Paste share links, one per line: `vless://`, `vmess://`, `trojan://`, `ss://`, `hysteria2://`
  - Subscription URL (base64 or plain text lists; Clash-format is rejected with a clear message)
  - Manual entry (address, port, secret, TLS/Reality, transport: ws / grpc / http / h2, flow)
- Per-server TCP ping badges in the server list (measured directly, works before connecting; auto-run on import, manual refresh button in the Servers header), and the active server's ping refreshes every 10s while connected.
- Server list with selection; switching a server while connected reconnects automatically.
- Two-step delete on rows; Persian RTL and English LTR layouts; bundled Vazirmatn font; dark "precise" theme with selectable accent (blue/red/black, purple/black).

## Run

```powershell
pnpm install        # once; electron 45 is the only runtime dependency
pnpm start          # launches the desktop app
```

Requirements: Windows 10 (x64, 22H2 recommended) or Windows 11 x64. Windows 10 32-bit, Windows 10 on ARM (no x64 emulation), and Windows 7/8 are not supported by the x64 Electron/Chromium runtime. Node/pnpm only for development; the app itself runs from Electron.

The app starts as a normal user now: proxy mode needs no administrator rights. System-wide TUN and per-app VPN ask for elevation only when you press "Run as administrator" in Settings (or in the Apps view). If the GPU or renderer process fails to start on a machine with virtual display adapters or strict sandbox policy, the app automatically relaunches once in compatibility mode and writes the reason to `%APPDATA%\tahavpn\startup-fallback.log`.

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

- `KTG-Setup-<version>.exe` — one-click NSIS installer, per-user (no admin needed), installs to `%LOCALAPPDATA%\Programs\KTG`
- `KTG-Portable-<version>.exe` — single-file portable, runs from anywhere

The binaries are unsigned, so Windows SmartScreen shows a warning on first run on other machines ("More info" > "Run anyway"); signing removes that.

An isolated instance for tests can be launched with `TAHAVPN_USERDATA=<dir> electron.exe . --remote-debugging-port=9222` (or the equivalent `--tahavpn-userdata=<dir>` flag), which also keeps its single-instance lock separate from a running real app.

## Architecture

```
main.js            Electron main process: state, IPC, connect/disconnect flow, tray, RPC
preload.js         contextBridge API (window.vpn)
src/parse.js       share-link + subscription parsers -> normalized profiles
src/configgen.js   normalized profile -> sing-box config object; manual form -> profile
src/apps.js        per-app VPN registry (26 apps/games: process names, domains, search aliases)
src/approutes.js   per-app route model: normalization, options, resolution, runtime + multi-exit rules
src/warp.js        Cloudflare Warp registration + Warp wireguard profile builder
src/warpplus.js    warp-plus sidecar manager (scanning / Psiphon modes, local SOCKS5)
src/rpc.js         Discord Rich Presence client over the local Discord pipe
src/core.js        sing-box child process manager + clash API (traffic, latency)
src/ping.js        TCP handshake ping with bounded concurrency
src/proxy.js       Windows user proxy control (calls scripts/winproxy.ps1, HKCU only)
src/store.js       durable JSON store (userData/store.json)
renderer/          UI: index.html, styles.css (token layer), app.js (state + i18n), assets/logo.png
scripts/winproxy.ps1  sets/unsets WinINET proxy and broadcasts WM_SETTINGCHANGE
bin/sing-box.exe   sing-box 1.14.7 (windows-amd64)
bin/warp-plus.exe  warp-plus 1.2.6 (warp scanning + Psiphon sidecar; see bin/warp-plus-LICENSE)
build/icon.ico     multi-size app icon generated from renderer/assets/logo.png
tools/make-icon.py regenerates icon assets from the user logo
tools/fetch-warpplus.ps1 re-downloads the pinned warp-plus release
tests/test-core.js parses links, builds configs, validates each with `sing-box check`
tests/test-ping.js unit tests for the TCP ping module
tests/test-run.js  runtime smoke test: start, clash API, stop
tests/test-rpc.js  Discord RPC framing against a fake named-pipe server
tests/test-psiphon-live.js psiphon config validity + live warp-plus tunnel check
tests/e2e.js       end-to-end drive of the real app over CDP
```

Connection profile generated per connect:

- `mixed` inbound on `127.0.0.1:2080` (SOCKS + HTTP)
- DNS: DoH `1.1.1.1` through the proxy; local resolver for bootstrap
- Route: sniff + hijack-dns, final `proxy`, auto-detect interface
- clash API on `127.0.0.1:9090` for speed/latency

System proxy mode covers browsers and most apps (no admin rights needed). System-wide TUN and per-app VPN require administrator rights and are opt-in from the UI (the app restarts elevated when you press "Run as administrator").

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
node tests\test-core.js    # parsers + sing-box check on every link type + Warp endpoint config
node tests\test-ping.js    # TCP ping module
node tests\test-run.js     # runtime smoke test: start, clash API, stop
node tests\test-rpc.js     # Discord RPC framing (fake pipe server)
node tests\test-psiphon-live.js  # psiphon config + LIVE warp-plus tunnel check (network dependent)
node tests\test-warp-live.js  # LIVE: registers with Cloudflare and pushes traffic through the Warp tunnel (needs unrestricted internet)
node tests\screenshot.js   # layout QA + screenshots of every view at 1024x640
node tests\e2e.js          # end-to-end drive of the real app over CDP
node tests\e2e-new.js      # 0.2.0 features: fixed size, themes, version, Warp switch, backup buttons
node tests\e2e-warp-store.js  # Warp success path driven from a seeded store (no Cloudflare call)
node tests\probe-e2e.js    # traffic-stream + backup IPC regression probe over CDP
```

## Notes

- Profiles, subscriptions and settings persist in `%APPDATA%\tahavpn\store.json` (kept under the legacy dir across the KTG rebrand so existing data survives).
- The bundled sing-box is pinned to 1.14.7; config format follows that version's schema (typed DNS servers, route actions).
