'use strict';

const { app, BrowserWindow, ipcMain, shell, dialog, net, Tray, Menu, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Store } = require('./src/store');
const { parseLinks, parseSubscriptionText, newId } = require('./src/parse');
const { buildConfig, profileFromManual } = require('./src/configgen');
const { SingBoxCore } = require('./src/core');
const { WarpPlusCore, BIND_PORT } = require('./src/warpplus');
const { DiscordRpc } = require('./src/rpc');
const { tcpPing, pingProfiles } = require('./src/ping');
const { APP_VPN_IDS, processesForApps } = require('./src/apps');
const proxy = require('./src/proxy');
const { fetchLatestRelease, httpsDownload, semverCompare } = require('./src/updates');
const { registerWarp, nodeTransport, profileFromAccount, publicWarp, WARP_PROFILE_ID } = require('./src/warp');

const THEMES = ['blue', 'red', 'purple', 'green', 'cyan', 'amber', 'rose'];
// psiphon exit regions accepted by warp-plus (psiphon/p.go Countries list)
const PSIPHON_COUNTRIES = ['AT', 'AU', 'BE', 'BG', 'CA', 'CH', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'HR', 'HU', 'IE', 'IN', 'IT', 'JP', 'LV', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS', 'SE', 'SG', 'SK', 'US'];
// wireguard = direct sing-box endpoint; warpplus = warp via the warp-plus
// sidecar with endpoint scanning; psiphon = warp over psiphon-in-warp
// (CFON); warpserver = the wireguard handshake dialed THROUGH the user's own
// server (works when direct UDP to Cloudflare is fully blocked)
const WARP_MODES = ['wireguard', 'warpplus', 'psiphon', 'warpserver'];
// Cloudflare serves the warp endpoint on several UDP ports; when the default
// 2408 is throttled/blocked these still establish handshakes
const WARP_PORTS = [2408, 500, 1701, 4500, 8854, 8886];

const DEFAULTS = {
  profiles: [],
  selectedId: null,
  subscriptions: [],
  warp: { registered: false, enabled: false },
  settings: {
    lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: true, theme: 'blue',
    closeToTray: true,
    rpcEnabled: false,
    rpcClientId: '1563298278198480906',
    warpMode: 'wireguard',
    psiphonCountry: 'AT',
    appVpn: { enabled: false, apps: [] }
  }
};

// app logo (user-provided) used for window, tray and build icons
const LOGO_PATH = path.join(__dirname, 'renderer', 'assets', 'logo.png');

let win = null;
let store = null;
let core = null;
let warpplus = null;
let rpc = null;
let tray = null;
let status = 'disconnected'; // disconnected | connecting | connected | error
let trafficAbort = null;
let proxyActive = false;
let quitting = false;
let trayNotified = false;
let connectedAt = null;
let pings = new Map(); // profileId -> ms | null
let pinging = false;
let latencyTimer = null;

// isolated profile dir for tests: TAHAVPN_USERDATA env var or the explicit
// --tahavpn-userdata=<path> command-line flag (preferred: no env leakage
// between launches). Also lets a test instance run next to a real one
// without sharing state or the single-instance lock.
const userDataArg = process.argv.find((a) => String(a).startsWith('--tahavpn-userdata='));
let userDataSet = false;
if (userDataArg) {
  app.setPath('userData', String(userDataArg).split('=').slice(1).join('='));
  userDataSet = true;
} else if (process.env.TAHAVPN_USERDATA) {
  app.setPath('userData', process.env.TAHAVPN_USERDATA);
  userDataSet = true;
}
// The product was rebranded KTG, which would move the default userData dir
// to %APPDATA%\ktg and orphan every profile/setting saved under the old
// name. Keep reading/writing the legacy tahavpn dir (userData override wins).
if (!userDataSet) {
  app.setPath('userData', path.join(app.getPath('appData'), 'tahavpn'));
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function pushStatus() {
  send('core:status', { status });
  if (tray) updateTray();
  if (status === 'connected' && !connectedAt) connectedAt = Date.now();
  if (status !== 'connected') connectedAt = null;
  updateRpcPresence();
}

function pushState() {
  send('app:state-changed', publicState());
}

function publicState() {
  return {
    profiles: store.get('profiles'),
    selectedId: store.get('selectedId'),
    subscriptions: store.get('subscriptions'),
    settings: store.get('settings'),
    warp: publicWarp(store.get('warp')),
    version: app.getVersion(),
    status,
    elevated: isElevated(),
    pings: Object.fromEntries(pings)
  };
}

function addLog(line) {
  send('core:log', { line: String(line), ts: Date.now() });
}

// old stores predate the new settings keys; fill them in so switches and
// toggles always read a boolean
function normalizeSettings() {
  const d = DEFAULTS.settings;
  const s = store.get('settings') || {};
  const merged = { ...d, ...s };
  // never let a saved partial object hide new keys
  if (typeof merged.closeToTray !== 'boolean') merged.closeToTray = d.closeToTray;
  if (typeof merged.rpcEnabled !== 'boolean') merged.rpcEnabled = d.rpcEnabled;
  if (typeof merged.rpcClientId !== 'string' || !merged.rpcClientId.trim()) {
    merged.rpcClientId = d.rpcClientId; // default: user's own Discord application
  }
  if (!WARP_MODES.includes(merged.warpMode)) merged.warpMode = d.warpMode;
  if (!PSIPHON_COUNTRIES.includes(merged.psiphonCountry)) merged.psiphonCountry = d.psiphonCountry;
  if (!merged.appVpn || typeof merged.appVpn !== 'object') merged.appVpn = { enabled: false, apps: [] };
  merged.appVpn = {
    enabled: merged.appVpn.enabled === true,
    apps: Array.isArray(merged.appVpn.apps)
      ? [...new Set(merged.appVpn.apps)].filter((a) => APP_VPN_IDS.includes(a))
      : []
  };
  store.set('settings', merged);
}

// per-app VPN uses a TUN interface: creating one needs administrator rights.
// Elevation cannot change inside a running process, so cache the check.
let elevatedCache = null;
function isElevated() {
  if (elevatedCache === null) {
    try {
      const { spawnSync } = require('child_process');
      elevatedCache = spawnSync('net', ['session'], { windowsHide: true }).status === 0;
    } catch {
      elevatedCache = false;
    }
  }
  return elevatedCache;
}

// ---------- system tray ----------

function trayIconFor(statusNow) {
  const name = statusNow === 'connected' ? 'tray-on.png' : 'tray.png';
  const p = path.join(__dirname, 'renderer', 'assets', name);
  const img = nativeImage.createFromPath(p);
  return img.isEmpty() ? nativeImage.createFromPath(LOGO_PATH) : img;
}

function trayLabel(statusNow) {
  switch (statusNow) {
    case 'connected': return store && store.get('settings').lang === 'fa' ? 'متصل' : 'Connected';
    case 'connecting': return store && store.get('settings').lang === 'fa' ? 'در حال اتصال' : 'Connecting';
    case 'error': return store && store.get('settings').lang === 'fa' ? 'خطا' : 'Error';
    default: return store && store.get('settings').lang === 'fa' ? 'قطع' : 'Disconnected';
  }
}

function showMainWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function updateTray() {
  if (!tray) return;
  const fa = store.get('settings').lang === 'fa';
  const menu = Menu.buildFromTemplate([
    { label: fa ? 'نمایش پنجره' : 'Show window', click: () => showMainWindow() },
    { type: 'separator' },
    status === 'connected' || status === 'connecting'
      ? { label: fa ? 'قطع اتصال' : 'Disconnect', click: () => disconnect().catch(() => {}) }
      : { label: fa ? 'اتصال' : 'Connect', click: () => connect().catch((e) => addLog('tray connect failed: ' + (e && e.message))) },
    {
      label: fa ? 'Warp (Cloudflare)' : 'Warp (Cloudflare)',
      type: 'checkbox',
      checked: !!(store.get('warp') || {}).enabled,
      click: (item) => { setWarpEnabled(item.checked).catch((e) => addLog('tray warp failed: ' + (e && e.message))); }
    },
    { type: 'separator' },
    // do NOT set quitting here: before-quit owns the cleanup (core, sidecar,
    // proxy) and must run — quitting early skipped it and left the system
    // proxy stuck on a dead core
    { label: fa ? 'خروج' : 'Quit', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`KTG — ${trayLabel(status)}`);
  tray.setImage(trayIconFor(status));
}

function createTray() {
  try {
    tray = new Tray(trayIconFor(status));
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    updateTray();
  } catch (err) {
    addLog('tray: failed to create - ' + (err && err.message));
  }
}

// ---------- Discord rich presence ----------

// RPC is always on with the embedded client id (no UI toggle, nothing to leak).

function rpcEnabledNow() {
  return true;
}

function rpcServerName() {
  const profiles = store.get('profiles') || [];
  const selectedId = store.get('selectedId');
  const selected = profiles.find((p) => p.id === selectedId) || profiles[0] || null;
  return selected ? selected.name : null;
}

function updateRpcPresence() {
  if (!rpc) return;
  const s = store.get('settings');
  const fa = s.lang === 'fa';
  const server = rpcServerName();
  // minimal presence: no verbose description, just a short status line
  let state;
  switch (status) {
    case 'connected':
      state = server || (fa ? 'Warp' : 'Warp');
      break;
    case 'connecting':
      state = fa ? 'در حال اتصال…' : 'Connecting…';
      break;
    case 'error':
      state = fa ? 'خطا' : 'Error';
      break;
    default:
      state = fa ? 'قطع' : 'Disconnected';
  }
  rpc.setActivity({
    state,
    ...(status === 'connected' && connectedAt ? { startTimestamp: connectedAt } : {}),
    largeImageKey: 'tahavpn',
    largeImageText: 'KTG',
    instance: false
  });
}

function applyRpcSettings() {
  // the app's own Discord application id lives here, never in user-facing UI
  const id = DEFAULTS.settings.rpcClientId;
  if (rpc && rpc.clientId === id) return;
  if (rpc) rpc.disconnect();
  rpc = new DiscordRpc(String(id).trim());
  rpc.on('log', (m) => addLog(m));
  rpc.connect();
  if (status === 'connected' && connectedAt) updateRpcPresence();
}

// ---------- resilient update manager ----------
// Check & download use Node's https stack directly (src/updates), so they do
// not depend on Chromium's net stack / the Windows system proxy, which can be
// broken or filtered (common on Iranian networks / proxies). If auto-install is
// impossible (portable build, download error) a direct browser-download
// fallback is always exposed through the UI.

const UPDATE_REPO = { owner: 'Taha-kh08', repo: 'KTV' };
const UPDATE_PAGE = 'https://github.com/Taha-kh08/KTV/releases/latest';

let updateState = { status: 'unknown' };
let updateCheckInFlight = false;

function isPortableBuild() {
  return !!(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR);
}

function pushUpdateState() {
  const payload = { ...updateState, portable: isPortableBuild() };
  send('app:update-status', payload);
  return payload;
}

async function checkForUpdatesNow({ forceNotify } = {}) {
  if (!app.isPackaged) {
    updateState = { status: 'dev' };
    return { status: 'dev' };
  }
  // never clobber an in-progress download/install, and never run two checks
  if (updateCheckInFlight || ['downloading', 'installing'].includes(updateState.status)) {
    return pushUpdateState();
  }
  updateCheckInFlight = true;
  updateState = { status: 'checking' };
  pushUpdateState();
  addLog('update: checking');
  try {
    const info = await fetchLatestRelease(UPDATE_REPO);
    const current = app.getVersion();
    const newer = semverCompare(info.version, current) > 0;
    if (!newer) {
      updateState = { status: 'current', version: current };
      pushUpdateState();
      addLog('update: app is up to date');
      return { ...updateState };
    }
    updateState = {
      status: 'available',
      version: info.version,
      currentVersion: current,
      setupUrl: info.setupUrl,
      portableUrl: info.portableUrl,
      releaseUrl: info.releaseUrl || UPDATE_PAGE,
      sha512: info.sha512,
      notified: !!forceNotify
    };
    pushUpdateState();
    addLog(`update: version ${info.version} is available`);
    return { ...updateState };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    addLog('update: check failed - ' + message);
    updateState = { status: 'error', message, releaseUrl: UPDATE_PAGE };
    pushUpdateState();
    return { ...updateState };
  } finally {
    updateCheckInFlight = false;
  }
}

async function downloadAndInstall() {
  if (!app.isPackaged) return { ok: false, reason: 'dev' };
  const st = updateState;
  // allow (re)download from 'available' or a failed 'error' state
  if (!st || !st.setupUrl || !['available', 'error'].includes(st.status)) return { ok: false, reason: 'no-update' };
  // portable builds cannot self-install: send the user to the browser instead
  if (isPortableBuild()) {
    updateState = { ...st, status: 'available' };
    pushUpdateState();
    return openDirect();
  }
  updateState = { ...st, status: 'downloading', percent: 0 };
  pushUpdateState();
  try {
    const dir = path.join(app.getPath('userData'), 'update-cache');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `KTG-Setup-${st.version}.exe`);
    const partPath = `${filePath}.part`;
    let lastPct = -1;
    await httpsDownload(st.setupUrl, partPath, {
      timeoutMs: 120000, // idle-socket timeout; retries restart the transfer
      onProgress: (bytes, total) => {
        const pct = total ? Math.min(99, Math.round((bytes / total) * 100)) : 0;
        if (pct !== lastPct) {
          lastPct = pct;
          updateState = { ...updateState, status: 'downloading', percent: pct };
          pushUpdateState();
        }
      }
    });
    // verify BEFORE publishing the final file (base64 compare is exact —
    // lowercasing would weaken the checksum)
    if (st.sha512) {
      const hash = crypto.createHash('sha512').update(fs.readFileSync(partPath)).digest('base64');
      if (hash !== String(st.sha512)) {
        fs.unlinkSync(partPath);
        throw new Error('checksum-mismatch');
      }
    }
    fs.renameSync(partPath, filePath);
    addLog(`update: downloaded & verified v${st.version}`);
    // release the system proxy / core BEFORE the installer takes over,
    // otherwise the user is left with a dead proxy and no internet
    if (proxyActive || status !== 'disconnected') {
      try { await disconnect(); } catch { /* best effort */ }
    }
    updateState = { ...st, status: 'installing' };
    pushUpdateState();
    addLog('update: installing');
    const child = spawn(filePath, ['/S', '--updated', `/D=${path.dirname(process.execPath)}`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    const spawnedOk = await new Promise((resolve) => {
      const confirm = setTimeout(() => resolve(true), 5000); // assume running
      child.once('spawn', () => { clearTimeout(confirm); resolve(true); });
      child.once('error', (e) => {
        clearTimeout(confirm);
        addLog('update: installer spawn failed - ' + (e && e.message));
        updateState = { ...st, status: 'available' };
        pushUpdateState();
        resolve(false);
      });
    });
    if (!spawnedOk) return { ok: false, reason: 'spawn-failed' };
    setTimeout(() => { app.exit(0); }, 1200);
    return { ok: true };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    addLog('update: install failed - ' + message);
    updateState = { ...st, status: 'error', message, releaseUrl: st.releaseUrl || UPDATE_PAGE };
    pushUpdateState();
    return { ok: false, message };
  }
}

async function openDirect() {
  const st = updateState;
  const url = (st && (st.portableUrl || st.releaseUrl)) || UPDATE_PAGE;
  addLog(`update: opening ${url}`);
  if (url) shell.openExternal(url).catch(() => {});
  return { ok: true };
}

function initUpdateManager() {
  if (!app.isPackaged) return;
  setTimeout(() => { checkForUpdatesNow().catch(() => {}); }, 4000);
  setInterval(() => { checkForUpdatesNow().catch(() => {}); }, 60 * 60 * 1000);
}

function stopTrafficStream() {
  if (trafficAbort) {
    try { trafficAbort.abort(); } catch { /* already aborted */ }
    trafficAbort = null;
  }
}

function startTrafficStream() {
  stopTrafficStream();
  const ac = new AbortController();
  trafficAbort = ac;
  core.streamTraffic(
    (t) => send('core:traffic', t),
    () => { if (trafficAbort === ac) trafficAbort = null; },
    ac
  );
}

async function probeLatency() {
  const ms = await core.latency('proxy');
  send('core:latency', { ms });
}

function startLatencyLoop() {
  stopLatencyLoop();
  latencyTimer = setInterval(() => probeLatency(), 10000);
}

function stopLatencyLoop() {
  if (latencyTimer) {
    clearInterval(latencyTimer);
    latencyTimer = null;
  }
}

async function runPingAll() {
  if (pinging) return { running: true };
  pinging = true;
  try {
    const profiles = store.get('profiles') || [];
    await pingProfiles(
      profiles,
      (p) => tcpPing(p.server, p.server_port),
      (p, ms) => {
        pings.set(p.id, ms);
        send('pings:result', { id: p.id, ms });
      }
    );
    return { done: profiles.length };
  } finally {
    pinging = false;
  }
}

// appVpn for configgen: derive the process list from the picked app ids so the
// TUN process_name rule is never empty (settings only carries {enabled, apps})
function appVpnForConfig() {
  const av = store.get('settings').appVpn || { enabled: false, apps: [] };
  if (!av.enabled) return null;
  const processes = processesForApps(av.apps);
  return processes.length ? { enabled: true, apps: av.apps, processes } : null;
}

async function connect() {
  const profiles = store.get('profiles') || [];
  const settings = store.get('settings');
  const selectedId = store.get('selectedId');
  const selected = profiles.find((p) => p.id === selectedId) || profiles[0];
  if (!selected) throw new Error('no-profile');
  if (selected.id !== selectedId) store.set('selectedId', selected.id);

  // per-app mode preconditions (TUN + process rules): at least one app must
  // be picked and the process must run elevated to create the interface
  const av = settings.appVpn || { enabled: false, apps: [] };
  if (av.enabled) {
    if (!processesForApps(av.apps).length) throw new Error('appvpn-no-apps');
    if (!isElevated()) throw new Error('appvpn-elevation');
    addLog(`appvpn: tunneling only ${av.apps.join(', ')} (TUN)…`);
  }
  pushStatus();
  try {
    // Warp profile: pick the transport per settings. The direct WireGuard
    // endpoint cycles through Cloudflare's UDP ports (2408 is often
    // throttled); the sidecar modes run warp-plus; the warpserver mode
    // tunnels the handshake through the user's own server.
    const isWarpProfile = selected.type === 'wireguard';
    const warpMode = settings.warpMode || 'wireguard';
    if (isWarpProfile && warpMode === 'wireguard') {
      await connectWarpWireguard(selected, settings);
    } else if (isWarpProfile && warpMode === 'warpserver') {
      await connectWarpOverServer(selected, settings);
    } else {
      await connectStandard(selected, settings, isWarpProfile && warpMode !== 'wireguard' ? warpMode : null);
    }
  } catch (err) {
    status = 'error';
    pushStatus();
    addLog('connect failed: ' + (err && err.message ? err.message : String(err)));
    stopTrafficStream();
    stopLatencyLoop();
    if (warpplus && warpplus.running) {
      try { await warpplus.stop(); } catch { /* noop */ }
    }
    try { await core.stop(); } catch { /* noop */ }
    throw err;
  }
}

// regular profiles AND sidecar-backed warp: the sidecar is brought up first
// and sing-box dials its socks port as the proxy outbound.
async function connectStandard(selected, settings, sidecarMode) {
  let psiphonSocksPort = null;
  if (sidecarMode) {
    if (!warpplus) {
      warpplus = new WarpPlusCore(
        path.join(__dirname, 'bin', 'warp-plus.exe').replace('app.asar', 'app.asar.unpacked'),
        path.join(app.getPath('userData'), 'warp-plus')
      );
      warpplus.on('log', addLog);
      warpplus.on('exit', ({ code }) => {
        addLog(`warp-plus exited (code ${code})`);
        // a sidecar death while the tunnel is up silently kills ALL traffic
        // (sing-box keeps dialing a dead socks port): mirror the core-exit
        // handling so the UI flips to error and the proxy is released
        if (!warpplus.stopping && (status === 'connected' || status === 'connecting')) {
          (async () => {
            try { await disconnect(); } catch { /* best effort */ }
            status = 'error';
            pushStatus();
          })();
        }
      });
    }
    if (!warpplus.running) {
      if (sidecarMode === 'psiphon') {
        addLog(`warp: starting warp-plus in Psiphon mode (country ${settings.psiphonCountry})…`);
      } else {
        addLog('warp: starting warp-plus with endpoint scanning…');
      }
      await warpplus.start({
        mode: sidecarMode === 'psiphon' ? 'psiphon' : 'warp',
        country: settings.psiphonCountry
      });
      addLog('warp: warp-plus ready');
    }
    psiphonSocksPort = BIND_PORT;
  }
  const config = buildConfig(selected, {
    mixedPort: settings.mixedPort,
    clashPort: settings.clashPort,
    cachePath: path.join(app.getPath('userData'), 'core', 'cache.db'),
    psiphonSocksPort,
    appVpn: appVpnForConfig()
  });
  core.clashPort = settings.clashPort;
  await core.start(config);
  // prove the sidecar tunnel actually moves traffic (it reports "ready" as
  // soon as its socks port binds; a dead handshake would otherwise look
  // connected forever). Regular profiles keep the old instant behavior.
  if (psiphonSocksPort) {
    const probeMs = await probeLatencyValue();
    if (probeMs == null) {
      throw new Error('warp-plus-timeout');
    }
  }
  await finalizeConnect(settings);
}

// direct WireGuard endpoint with automatic endpoint-port fallback: remember
// the last port that produced real traffic and try it first.
async function connectWarpWireguard(selected, settings) {  const w = store.get('warp') || {};
  const lastGood = Number.isInteger(w.endpointPort) && WARP_PORTS.includes(w.endpointPort)
    ? w.endpointPort
    : null;
  const ports = lastGood ? [lastGood, ...WARP_PORTS.filter((p) => p !== lastGood)] : WARP_PORTS;
  let lastErr = null;
  for (const port of ports) {
    const candidate = { ...selected, server_port: port };
    const config = buildConfig(candidate, {
      mixedPort: settings.mixedPort,
      clashPort: settings.clashPort,
      cachePath: path.join(app.getPath('userData'), 'core', 'cache.db'),
      appVpn: appVpnForConfig()
    });
    core.clashPort = settings.clashPort;
    try {
      await core.start(config);
    } catch (e) {
      lastErr = e;
      try { await core.stop(); } catch { /* noop */ }
      continue;
    }
    const ms = await probeLatencyValue();
    if (ms != null) {
      addLog(`warp: endpoint ${candidate.server}:${port} is live (${ms} ms)`);
      if (port !== w.endpointPort) {
        store.patch('warp', { endpointPort: port, updatedAt: Date.now() });
      }
      await finalizeConnect(settings);
      return;
    }
    addLog(`warp: endpoint port ${port} dead, trying the next one…`);
    try { await core.stop(); } catch { /* noop */ }
  }
  throw lastErr || new Error('warp-no-endpoint');
}

// WireGuard handshake dialed THROUGH one of the user's own servers: the
// endpoint UDP packets travel inside the upstream server's TCP tunnel, so
// warp works even when direct UDP to Cloudflare is fully blocked.
async function connectWarpOverServer(selected, settings) {
  const upstream = (store.get('profiles') || []).find((p) => p.type !== 'wireguard');
  if (!upstream) throw new Error('warp-no-upstream');
  addLog(`warp: tunneling the handshake through ${upstream.name}…`);
  const config = buildConfig(selected, {
    mixedPort: settings.mixedPort,
    clashPort: settings.clashPort,
    cachePath: path.join(app.getPath('userData'), 'core', 'cache.db'),
    warpUpstreamProfile: upstream,
    appVpn: appVpnForConfig()
  });
  core.clashPort = settings.clashPort;
  await core.start(config);
  const ms = await probeLatencyValue();
  if (ms == null) throw new Error('warp-no-endpoint');
  addLog(`warp: live over ${upstream.name} (${ms} ms)`);
  await finalizeConnect(settings);
}

// one latency measurement through the freshly started core (null = no traffic)
async function probeLatencyValue() {
  const ms = await core.latency('proxy');
  if (ms == null) {
    // wireguard handshakes can take a beat after the API is up
    await new Promise((r) => setTimeout(r, 2000));
    return core.latency('proxy');
  }
  return ms;
}

async function finalizeConnect(settings) {
  const perApp = !!(settings.appVpn && settings.appVpn.enabled
    && Array.isArray(settings.appVpn.apps) && settings.appVpn.apps.length);
  if (perApp) {
    // the TUN routes per process: a system proxy would ALSO push every
    // proxy-aware app through the VPN, breaking the per-app promise
    if (proxyActive) {
      try { await proxy.unset(); } catch { /* noop */ }
      proxyActive = false;
      addLog('system proxy disabled for per-app mode');
    }
  } else if (settings.autoProxy) {
    const out = await proxy.set(settings.mixedPort);
    proxyActive = true;
    addLog(out || 'system proxy enabled');
  }
  status = 'connected';
  pushStatus();
  startTrafficStream();
  probeLatency();
  startLatencyLoop();
}

async function disconnect() {
  stopTrafficStream();
  stopLatencyLoop();
  if (proxyActive) {
    try { await proxy.unset(); } catch { /* noop */ }
    proxyActive = false;
  }
  try { await core.stop(); } catch { /* noop */ }
  if (warpplus && warpplus.running) {
    try { await warpplus.stop(); } catch { /* noop */ }
  }
  status = 'disconnected';
  pushStatus();
}

// drop ping results for profiles that no longer exist (removes, sub refreshes,
// backup imports) so the map and the renderer signature stay honest
function prunePings() {
  const ids = new Set((store.get('profiles') || []).map((p) => p.id));
  for (const id of [...pings.keys()]) {
    if (!ids.has(id)) pings.delete(id);
  }
}

// ---------- Cloudflare Warp ----------

// Registration order (src/warp.js): Node https direct first (its TLS
// handshake passes DPI filters that reset Chromium's to the Cloudflare
// API), then Electron net.fetch which honors the Windows system proxy —
// the fallback for networks where direct egress is blocked.
async function warpTransport(method, url, headers, body) {
  const res = await net.fetch(url, {
    method,
    headers,
    body: body || undefined,
    signal: AbortSignal.timeout(20000)
  });
  return { status: res.status, text: await res.text() };
}

// Registers with the Cloudflare API on first enable (cached afterwards),
// upserts the "Warp (Cloudflare)" wireguard profile, selects it and
// reconnects live if the VPN is currently on.
async function setWarpEnabled(enabled) {
  if (enabled) {
    let w = store.get('warp') || {};
    if (!w.registered || !w.privateKey || !w.peerPublicKey || !w.addressV4) {
      addLog('warp: registering device with Cloudflare…');
      w = await registerWarp({ transports: [nodeTransport, warpTransport] }); // throws WarpError codes on failure
      addLog(`warp: registered (${w.addressV4})`);
    }
    store.set('warp', { ...w, enabled: true, updatedAt: Date.now() });
    const profiles = (store.get('profiles') || []).filter((p) => p.id !== WARP_PROFILE_ID);
    profiles.unshift(profileFromAccount(store.get('warp')));
    store.set('profiles', profiles);
    store.set('selectedId', WARP_PROFILE_ID);
  } else {
    store.patch('warp', { enabled: false, updatedAt: Date.now() });
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.id !== WARP_PROFILE_ID));
    if (store.get('selectedId') === WARP_PROFILE_ID) {
      const first = (store.get('profiles') || [])[0];
      store.set('selectedId', first ? first.id : null);
    }
  }
  pushState();
  if (status === 'connected' || status === 'connecting') {
    await disconnect();
    if (store.get('selectedId')) await connect();
  }
  return publicState();
}

// If warp was left enabled but the profile is missing (restored store, crash),
// rebuild it on boot so the switch matches reality. A stored enabled flag
// without a completed registration is also reset (crash mid-registration).
function ensureWarpProfileOnBoot() {
  const w = store.get('warp') || {};
  if (w.enabled && (!w.registered || !w.privateKey || !w.addressV4)) {
    store.patch('warp', { enabled: false, updatedAt: Date.now() });
    return;
  }
  if (!w.enabled || !w.registered) return;
  const profiles = store.get('profiles') || [];
  if (!profiles.some((p) => p.id === WARP_PROFILE_ID)) {
    try {
      store.set('profiles', [profileFromAccount(w), ...profiles]);
    } catch { /* unregistered account; switch stays off next state push */ }
  }
  if (!store.get('selectedId')) store.set('selectedId', WARP_PROFILE_ID);
}

// ---------- backup export / import ----------

const EXPORTABLE_TYPES = ['vless', 'vmess', 'trojan', 'shadowsocks', 'hysteria2', 'wireguard'];

function strOrNull(v) {
  const s = String(v == null ? '' : v).trim();
  return s || null;
}

function sanitizeTls(t) {
  if (!t || typeof t !== 'object' || !t.enabled) return null;
  const tls = {
    enabled: true,
    server_name: strOrNull(t.server_name),
    insecure: !!t.insecure,
    alpn: Array.isArray(t.alpn) ? t.alpn.map((s) => String(s)).filter(Boolean).slice(0, 8) : null,
    utls_fingerprint: strOrNull(t.utls_fingerprint),
    reality: null
  };
  if (t.reality && typeof t.reality === 'object' && t.reality.public_key) {
    tls.reality = { public_key: String(t.reality.public_key), short_id: strOrNull(t.reality.short_id) };
  }
  return tls;
}

function sanitizeTransport(t) {
  if (!t || typeof t !== 'object' || !t.type) return null;
  const type = String(t.type);
  if (!['ws', 'grpc', 'http', 'httpupgrade', 'quic', 'splithttp'].includes(type)) return null;
  const out = { type };
  if (t.path) out.path = strOrNull(t.path);
  if (t.host) out.host = strOrNull(t.host);
  if (t.service_name) out.service_name = strOrNull(t.service_name);
  if (t.early_data_header_name) out.early_data_header_name = strOrNull(t.early_data_header_name);
  return out;
}

function sanitizeImportedProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.type || '').toLowerCase();
  if (!EXPORTABLE_TYPES.includes(type)) return null;
  const server = String(raw.server || '').trim();
  const port = parseInt(raw.server_port, 10);
  if (!server || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const p = {
    id: newId(),
    type,
    name: String(raw.name || '').trim().slice(0, 120) || server,
    server,
    server_port: port,
    subId: null,
    raw: typeof raw.raw === 'string' && raw.raw ? raw.raw : null,
    tls: sanitizeTls(raw.tls),
    transport: sanitizeTransport(raw.transport)
  };
  if (type === 'wireguard') {
    if (!raw.private_key || !raw.peer_public_key) return null;
    p.local_address = Array.isArray(raw.local_address)
      ? raw.local_address.map((s) => String(s)).filter(Boolean)
      : ['172.16.0.2/32'];
    p.private_key = String(raw.private_key);
    p.peer_public_key = String(raw.peer_public_key);
    p.mtu = Number.isInteger(raw.mtu) ? raw.mtu : 1280;
    return p;
  }
  if (type === 'vless' || type === 'vmess') {
    const uuid = String(raw.uuid || '').trim();
    if (!uuid) return null;
    p.uuid = uuid;
    if (type === 'vmess') {
      p.security = String(raw.security || 'auto');
      p.alter_id = Number.isInteger(raw.alter_id) ? raw.alter_id : 0;
    }
    if (type === 'vless' && raw.flow) p.flow = String(raw.flow);
    return p;
  }
  const password = typeof raw.password === 'string' ? raw.password : '';
  if (!password) return null;
  p.password = password;
  if (type === 'shadowsocks') {
    const method = String(raw.method || '').trim();
    if (!method) return null;
    p.method = method;
    if (raw.plugin) {
      p.plugin = String(raw.plugin);
      p.plugin_opts = String(raw.plugin_opts || '');
    }
  }
  if (type === 'hysteria2' && raw.obfs && raw.obfs.type) {
    p.obfs = { type: String(raw.obfs.type), password: raw.obfs.password ? String(raw.obfs.password) : null };
  }
  return p;
}

function profileKey(p) {
  const secret = p.uuid || p.password || (p.private_key ? `${p.private_key}:${p.peer_public_key}` : '');
  return `${p.type}|${p.server}|${p.server_port}|${secret}`;
}

async function exportBackup() {
  const r = await dialog.showSaveDialog(win, {
    title: 'KTG backup',
    defaultPath: `ktg-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  const data = {
    app: 'ktg',
    backupVersion: 1,
    appVersion: app.getVersion(),
    exportedAt: new Date().toISOString(),
    profiles: store.get('profiles') || [],
    subscriptions: store.get('subscriptions') || []
  };
  fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2), 'utf8');
  addLog(`backup: exported ${data.profiles.length} profiles -> ${r.filePath}`);
  return { ok: true, path: r.filePath, profiles: data.profiles.length, subscriptions: data.subscriptions.length };
}

async function importBackup() {
  const r = await dialog.showOpenDialog(win, {
    title: 'KTG backup',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
  } catch {
    throw new Error('bad-backup');
  }
  const incoming = Array.isArray(parsed)
    ? parsed
    : (parsed && Array.isArray(parsed.profiles) ? parsed.profiles : null);
  if (!incoming) throw new Error('bad-backup');
  const existing = store.get('profiles') || [];
  const seen = new Set(existing.map(profileKey));
  const fresh = [];
  let skipped = 0;
  for (const raw of incoming) {
    const p = sanitizeImportedProfile(raw);
    if (!p) { skipped += 1; continue; }
    const key = profileKey(p);
    if (seen.has(key)) { skipped += 1; continue; }
    seen.add(key);
    fresh.push(p);
  }
  const subIncoming = (!Array.isArray(parsed) && parsed && Array.isArray(parsed.subscriptions))
    ? parsed.subscriptions
    : [];
  const existingUrls = new Set((store.get('subscriptions') || []).map((s) => s.url));
  const newSubs = [];
  for (const s of subIncoming) {
    if (!s || typeof s.url !== 'string' || !/^https?:\/\//i.test(s.url)) continue;
    if (existingUrls.has(s.url)) continue;
    existingUrls.add(s.url);
    newSubs.push({ id: newId(), url: s.url, addedAt: Date.now(), count: 0 });
  }
  if (fresh.length) {
    store.set('profiles', [...existing, ...fresh]);
    if (!store.get('selectedId') && fresh[0]) store.set('selectedId', fresh[0].id);
  }
  if (newSubs.length) {
    store.set('subscriptions', [...(store.get('subscriptions') || []), ...newSubs]);
  }
  pushState();
  if (fresh.length) runPingAll().catch(() => {});
  addLog(`backup: imported ${fresh.length} profiles, ${newSubs.length} subscriptions (${skipped} skipped)`);
  return { ok: true, added: fresh.length, subs: newSubs.length, skipped };
}

async function fetchSubscription(url) {
  // While connected, the direct internet is often what the VPN is there to
  // bypass: route the fetch through the local mixed proxy (Electron net stack
  // honors the Windows system proxy). Disconnected, plain fetch is fine.
  if (proxyActive) {
    const res = await net.fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`http-${res.status}`);
    return res.text();
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`http-${res.status}`);
  return res.text();
}

function registerIpc() {
  ipcMain.handle('app:getState', () => publicState());

  ipcMain.handle('profiles:addLinks', (_e, text) => {
    const { profiles, failed } = parseLinks(text);
    if (profiles.length) {
      store.set('profiles', [...(store.get('profiles') || []), ...profiles]);
      if (!store.get('selectedId')) store.set('selectedId', profiles[0].id);
      pushState();
    }
    return { added: profiles.length, failed };
  });

  ipcMain.handle('profiles:addManual', (_e, form) => {
    const p = profileFromManual(form);
    p.id = newId();
    store.set('profiles', [...(store.get('profiles') || []), p]);
    store.set('selectedId', p.id);
    pushState();
    return { added: 1, failed: 0 };
  });

  ipcMain.handle('profiles:remove', (_e, id) => {
    // the built-in Warp row cannot be deleted directly; deleting it == turning Warp off
    if (id === WARP_PROFILE_ID) return setWarpEnabled(false);
    const wasSelected = store.get('selectedId') === id;
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.id !== id));
    pings.delete(id);
    if (wasSelected) {
      store.set('selectedId', null);
      if (status === 'connected' || status === 'connecting') {
        disconnect().catch(() => {});
      }
    }
    pushState();
    return { ok: true };
  });

  ipcMain.handle('profiles:select', async (_e, id) => {
    const exists = (store.get('profiles') || []).some((p) => p.id === id);
    if (!exists) return { ok: false };
    store.set('selectedId', id);
    pushState();
    if (status === 'connected' || status === 'connecting') {
      await disconnect();
      await connect();
    }
    return { ok: true };
  });

  ipcMain.handle('subscriptions:add', async (_e, url) => {
    const clean = String(url || '').trim();
    if (!/^https?:\/\//i.test(clean)) throw new Error('bad-url');
    const text = await fetchSubscription(clean);
    const { profiles, failed, error } = parseSubscriptionText(text);
    if (error) throw new Error(error);
    const subId = newId();
    const tagged = profiles.map((p) => ({ ...p, subId }));
    store.set('profiles', [...(store.get('profiles') || []), ...tagged]);
    store.set('subscriptions', [
      ...(store.get('subscriptions') || []),
      { id: subId, url: clean, addedAt: Date.now(), count: tagged.length }
    ]);
    if (!store.get('selectedId') && tagged.length) store.set('selectedId', tagged[0].id);
    pushState();
    return { added: tagged.length, failed };
  });

  ipcMain.handle('subscriptions:refresh', async (_e, id) => {
    const sub = (store.get('subscriptions') || []).find((s) => s.id === id);
    if (!sub) throw new Error('no-subscription');
    const text = await fetchSubscription(sub.url);
    const { profiles, failed, error } = parseSubscriptionText(text);
    if (error) throw new Error(error);
    const tagged = profiles.map((p) => ({ ...p, subId }));
    const selectedId = store.get('selectedId');
    // new profiles get fresh ids on every refresh; compare by raw link so an
    // unchanged selection does not trigger a pointless reconnect
    const selectedRaw = ((store.get('profiles') || []).find((p) => p.id === selectedId) || {}).raw || null;
    const selectedStillThere = !selectedRaw || tagged.some((p) => p.raw && p.raw === selectedRaw);
    const stillId = selectedStillThere ? tagged.find((p) => p.raw && p.raw === selectedRaw) : null;
    store.set('profiles', [
      ...(store.get('profiles') || []).filter((p) => p.subId !== id),
      ...tagged
    ]);
    if (selectedId && !selectedStillThere) {
      store.set('selectedId', tagged.length ? tagged[0].id : null);
      if (status === 'connected' || status === 'connecting') {
        await disconnect();
        if (tagged.length) await connect();
      }
    } else if (stillId && stillId.id !== selectedId) {
      // same server, fresh id: keep it selected without reconnecting
      store.set('selectedId', stillId.id);
    }
    store.set('subscriptions', (store.get('subscriptions') || []).map((s) => (
      s.id === id ? { ...s, count: tagged.length, refreshedAt: Date.now() } : s
    )));
    prunePings();
    pushState();
    return { added: tagged.length, failed };
  });

  ipcMain.handle('subscriptions:remove', (_e, id) => {
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.subId !== id));
    store.set('subscriptions', (store.get('subscriptions') || []).filter((s) => s.id !== id));
    prunePings();
    pushState();
    return { ok: true };
  });

  ipcMain.handle('core:connect', () => connect());

  ipcMain.handle('core:disconnect', () => disconnect());

  ipcMain.handle('core:testLatency', () => probeLatency());

  ipcMain.handle('warp:set', (_e, enabled) => setWarpEnabled(!!enabled));

  ipcMain.handle('backup:export', () => exportBackup());

  ipcMain.handle('backup:import', () => importBackup());

  ipcMain.handle('update:check', () => checkForUpdatesNow({ forceNotify: true }));

  // cached status only - no network round-trip (used on boot)
  ipcMain.handle('update:get-state', () => pushUpdateState());

  ipcMain.handle('update:download-install', () => downloadAndInstall());

  ipcMain.handle('update:open-direct', () => openDirect());

  ipcMain.handle('app:install-update', () => downloadAndInstall());

  ipcMain.handle('pings:testAll', () => runPingAll());

  ipcMain.handle('appvpn:relaunch-elevated', () => {
    if (isElevated()) return { ok: true, alreadyElevated: true };
    const exe = process.execPath;
    // PowerShell Start-Process with -Verb RunAs shows the UAC prompt; the
    // new instance starts elevated with the same userData (env preserved)
    const ps = `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList '.' -WorkingDirectory '${__dirname.replace(/'/g, "''")}' -Verb RunAs`;
    try {
      const child = spawn('powershell.exe', ['-NoProfile', '-Command', ps], {
        windowsHide: true, stdio: 'ignore', detached: true
      });
      child.unref();
    } catch (err) {
      addLog('appvpn: elevation failed: ' + (err && err.message));
      return { ok: false };
    }
    addLog('appvpn: restarting with administrator rights…');
    setTimeout(() => {
      quitting = true;
      app.quit(); // before-quit runs the full cleanup (proxy, core, tray, rpc)
    }, 600);
    return { ok: true };
  });

  ipcMain.handle('settings:set', (_e, patch) => {
    const clean = {};
    if (typeof patch.lang === 'string') clean.lang = patch.lang === 'fa' ? 'fa' : 'en';
    if (Number.isInteger(patch.mixedPort) && patch.mixedPort > 0 && patch.mixedPort < 65536) clean.mixedPort = patch.mixedPort;
    if (Number.isInteger(patch.clashPort) && patch.clashPort > 0 && patch.clashPort < 65536) clean.clashPort = patch.clashPort;
    if (typeof patch.autoProxy === 'boolean') clean.autoProxy = patch.autoProxy;
    if (THEMES.includes(patch.theme)) clean.theme = patch.theme;
    if (typeof patch.closeToTray === 'boolean') clean.closeToTray = patch.closeToTray;
    if (WARP_MODES.includes(patch.warpMode)) clean.warpMode = patch.warpMode;
    if (PSIPHON_COUNTRIES.includes(patch.psiphonCountry)) clean.psiphonCountry = patch.psiphonCountry;
    if (patch.appVpn && typeof patch.appVpn === 'object') {
      const cur = (store.get('settings').appVpn) || { enabled: false, apps: [] };
      const apps = Array.isArray(patch.appVpn.apps)
        ? [...new Set(patch.appVpn.apps)].filter((a) => APP_VPN_IDS.includes(a))
        : cur.apps;
      const enabled = typeof patch.appVpn.enabled === 'boolean' ? patch.appVpn.enabled : !!cur.enabled;
      clean.appVpn = { enabled, apps };
    }
    store.patch('settings', clean);
    if ('lang' in clean && tray) updateTray();
    if ('lang' in clean) updateRpcPresence(); // presence text follows the UI language
    pushState();
    // switching the Warp transport live: reconnect if the warp profile is in use
    const warpSelected = (store.get('selectedId') || '') === WARP_PROFILE_ID;
    if ('warpMode' in clean && warpSelected && (status === 'connected' || status === 'connecting')) {
      (async () => {
        try {
          await disconnect();
          await connect();
        } catch (err) {
          addLog('warp mode switch failed: ' + (err && err.message));
        }
      })();
    }
    // switching per-app mode (or its app set) live: reconnect with the new
    // tunnel shape; an elevation failure lands as the error state + toast
    if ('appVpn' in clean && (status === 'connected' || status === 'connecting')) {
      (async () => {
        try {
          await disconnect();
          await connect();
        } catch (err) {
          addLog('app vpn switch failed: ' + (err && err.message));
        }
      })();
    }
    return store.get('settings');
  });

  ipcMain.handle('app:show-window', () => {
    showMainWindow();
    return { ok: true };
  });

  // test hook: pressing X calls win.close() in main. Renderer window.close()
  // does NOT (it destroys the webContents), so e2e/tray tests use this to
  // exercise the exact same close path as the real X button.
  ipcMain.handle('debug:close-window', () => {
    if (win) win.close();
    return { ok: !!win };
  });

  ipcMain.handle('dialog:error', (_e, message) => {
    addLog(message);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1024,
    height: 640,
    useContentSize: true,   // 1024x640 is the exact content size
    resizable: false,       // fixed size
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#0a0d13',
    autoHideMenuBar: true,
    title: 'KTG',
    icon: LOGO_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  // close button minimizes to tray (unless quitting or the setting is off).
  // win.close() (the X button) lands here; renderer window.close() does NOT
  // (it tears down the webContents directly), so tests drive this via IPC.
  win.on('close', (e) => {
    if (quitting || !store || !store.get('settings').closeToTray) return;
    e.preventDefault();
    win.hide();
    if (!trayNotified) {
      trayNotified = true;
      try {
        const fa = store.get('settings').lang === 'fa';
        if (Notification.isSupported()) {
          new Notification({
            title: 'KTG',
            body: fa ? 'برنامه در system tray اجرا می‌شود؛ برای خروج از منوی آیکون استفاده کنید' : 'KTG keeps running in the tray; use its menu to quit'
          }).show();
        }
      } catch { /* notifications optional */ }
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    store = new Store(path.join(app.getPath('userData'), 'store.json'), DEFAULTS);
    normalizeSettings();
    ensureWarpProfileOnBoot();
    const singBoxPath = path
      .join(__dirname, 'bin', 'sing-box.exe')
      .replace('app.asar', 'app.asar.unpacked');
    core = new SingBoxCore(
      singBoxPath,
      path.join(app.getPath('userData'), 'core')
    );
    core.on('log', addLog);
    core.on('exit', ({ code }) => {
      addLog(`sing-box exited (code ${code})`);
      stopTrafficStream();
      stopLatencyLoop();
      if (proxyActive) {
        proxy.unset().catch(() => {});
        proxyActive = false;
      }
      // the warp-plus sidecar is useless without its consumer core; a manual
      // stop already handled it (stopping flag) — a crash exit needs one here
      if (warpplus && warpplus.running && !warpplus.stopping) {
        warpplus.stop().catch(() => {});
      }
      if (status === 'connected' || status === 'connecting') {
        status = 'error';
        pushStatus();
      }
    });
    registerIpc();
    createWindow();
    createTray();
    applyRpcSettings();
    initUpdateManager();
  });

  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    (async () => {
      stopTrafficStream();
      stopLatencyLoop();
      if (proxyActive) {
        try { await proxy.unset(); } catch { /* noop */ }
        proxyActive = false;
      }
      try { await core.stop(); } catch { /* noop */ }
      if (warpplus && warpplus.running) {
        try { await warpplus.stop(); } catch { /* noop */ }
      }
      if (rpc) {
        try { rpc.disconnect(); } catch { /* noop */ }
      }
      if (tray) {
        try { tray.destroy(); } catch { /* noop */ }
      }
      app.exit(0);
    })();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
