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
const { appCatalog } = require('./src/apps');
const { normalizeAppVpn, routeOptions, resolveRoute, buildAppVpnRuntime } = require('./src/approutes');
const { elevateSpec, isElevatedOutput } = require('./src/elevate');
const { shouldRelaunchWithoutSandbox } = require('./src/startup');
const proxy = require('./src/proxy');
const { fetchLatestRelease, httpsDownload, semverCompare } = require('./src/updates');
const { registerWarp, nodeTransport, profileFromAccount, publicWarp, WARP_PROFILE_ID } = require('./src/warp');
const { TUN_ENGINES, engineCore, coreFor, normalizeEngine, normalizeSelection } = require('./src/modes');
const { groups, groupKey, runnable, choose } = require('./src/groups');
const { buildXrayConfig, tun2proxyArgs } = require('./src/xray');
const { XrayCore } = require('./src/xraycore');
const { sampleAll } = require('./src/probe');
const { runSpeedtest } = require('./src/speedtest');

const THEMES = ['blue', 'red', 'purple', 'green', 'cyan', 'amber', 'rose'];
// how the renderer labels speeds: megabits/s or kilobytes/megabytes/gigabytes per second
const SPEED_UNITS = ['mbps', 'kbs', 'mbs', 'gbs'];
// The title bar is fully in-app (frame: false): the topbar is the window
// chrome — draggable and tinted by the token layer, so it follows every theme
// and both languages by construction (no reliance on the native overlay,
// which had caption-button/theme quirks on Windows).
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
  pins: {},
  warp: { registered: false, enabled: false },
  settings: {
    lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: true, theme: 'blue',
    closeToTray: true,
    animations: true,
    speedUnit: 'mbps',
    rpcEnabled: false,
    rpcClientId: '1563298278198480906',
    warpMode: 'wireguard',
    psiphonCountry: 'AT',
    appVpn: { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' },
    tun: false,
    tunEngine: 'singbox',
    useLocalDns: true,
    selection: 'manual'
  }
};

// app logo (user-provided) used for window, tray and build icons
const LOGO_PATH = path.join(__dirname, 'renderer', 'assets', 'logo.png');

let win = null;
let store = null;
let core = null;
let xrayCore = null;
let tun2proxy = null;
let warpplus = null;
let rpc = null;
let tray = null;
let status = 'disconnected'; // disconnected | connecting | connected | error
let trafficAbort = null;
let sessionUsage = null;
let trafficSession = 0;
let lifecycle = Promise.resolve();

// Every connect/disconnect goes through these: a tray Disconnect during an
// in-flight connect must not stop the core underneath it, and a double
// Connect must not run two connections at once. A failed run never poisons
// the queue.
function runConnect() {
  const run = lifecycle.then(() => connect());
  lifecycle = run.catch(() => {});
  return run;
}
function runDisconnect() {
  const run = lifecycle.then(() => disconnect());
  lifecycle = run.catch(() => {});
  return run;
}
let proxyActive = false;
let activeProxyPort = null; // port currently set in the Windows system proxy
let connectedProxyPort = null; // local proxy port of the live connection
let speedtestActive = null; // AbortController of the in-flight speed test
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
  send('core:status', { status, trafficSupported: status === 'connected' && !!core?.running, sessionUsage });
  if (tray) updateTray();
  if (status === 'connected' && !connectedAt) connectedAt = Date.now();
  if (status !== 'connected') connectedAt = null;
  updateRpcPresence();
}

function pushState() {
  send('app:state-changed', publicState());
}

function publicState() {
  const profiles = store.get('profiles') || [];
  const pins = store.get('pins') || {};
  return {
    profiles,
    selectedId: store.get('selectedId'),
    pins,
    subscriptions: store.get('subscriptions'),
    settings: store.get('settings'),
    warp: publicWarp(store.get('warp')),
    version: app.getVersion(),
    status,
    trafficSupported: status === 'connected' && !!core?.running,
    sessionUsage,
    elevated: isElevated(),
    pings: Object.fromEntries(pings),
    appCatalog: appCatalog(),
    appRoutes: routeOptions({ profiles, subscriptions: store.get('subscriptions'), pins })
  };
}

function addLog(line) {
  send('core:log', { line: String(line), ts: Date.now() });
}

// Electron 45's Chromium sandbox can fail to launch the GPU or renderer
// process on some machines (elevated tokens, AppLocker policies, Indirect
// Display Driver adapters). Those failures end in a silent exit with no
// window, so retry once with --no-sandbox (the switch that survives them).
let compatRelaunch = false;
function relaunchInCompatibilityMode(info) {
  if (compatRelaunch) return false;
  const alreadyNoSandbox = app.commandLine.hasSwitch('no-sandbox')
    || process.argv.includes('--no-sandbox');
  if (!shouldRelaunchWithoutSandbox(info, alreadyNoSandbox)) return false;
  compatRelaunch = true;
  const summary = `${info.type || 'process'} ${info.reason || 'failed'}`
    + `${info.exitCode != null ? ` (exit ${info.exitCode})` : ''}`;
  const line = `startup: ${summary}; restarting in compatibility mode`;
  addLog(line);
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'startup-fallback.log'),
      `${new Date().toISOString()} ${line}\n`,
      'utf8'
    );
  } catch { /* best effort */ }
  try {
    app.relaunch({ args: process.argv.slice(1).concat(['--no-sandbox']) });
  } catch { /* exit below either way */ }
  app.exit(0);
  return true;
}

app.on('child-process-gone', (_event, details) => {
  relaunchInCompatibilityMode(details);
});

// old stores predate the new settings keys; fill them in so switches and
// toggles always read a boolean
function pickFreeClashPort(mixed, preferred) {
  const candidates = [preferred, 9090, 9091, 9092, 19090, 19091];
  for (const c of candidates) {
    if (Number.isInteger(c) && c > 0 && c < 65536 && c !== mixed && c !== mixed + 1) return c;
  }
  return mixed >= 65534 ? 1 : mixed + 2;
}

function normalizeSettings() {
  const d = DEFAULTS.settings;
  const s = store.get('settings') || {};
  const merged = { ...d, ...s };
  // never let a saved partial object hide new keys
  if (merged.lang !== 'fa' && merged.lang !== 'en') merged.lang = d.lang;
  if (!THEMES.includes(merged.theme)) merged.theme = d.theme;
  if (!Number.isInteger(merged.mixedPort) || merged.mixedPort < 1 || merged.mixedPort > 65535) {
    merged.mixedPort = d.mixedPort;
  }
  if (!Number.isInteger(merged.clashPort) || merged.clashPort < 1 || merged.clashPort > 65535
    || merged.clashPort === merged.mixedPort || merged.clashPort === merged.mixedPort + 1) {
    merged.clashPort = pickFreeClashPort(merged.mixedPort, d.clashPort);
  }
  if (typeof merged.autoProxy !== 'boolean') merged.autoProxy = d.autoProxy;
  if (typeof merged.closeToTray !== 'boolean') merged.closeToTray = d.closeToTray;
  if (typeof merged.animations !== 'boolean') merged.animations = d.animations;
  if (!SPEED_UNITS.includes(merged.speedUnit)) merged.speedUnit = d.speedUnit;
  if (typeof merged.rpcEnabled !== 'boolean') merged.rpcEnabled = d.rpcEnabled;
  if (typeof merged.rpcClientId !== 'string' || !merged.rpcClientId.trim()) {
    merged.rpcClientId = d.rpcClientId; // default: user's own Discord application
  }
  if (!WARP_MODES.includes(merged.warpMode)) merged.warpMode = d.warpMode;
  if (!PSIPHON_COUNTRIES.includes(merged.psiphonCountry)) merged.psiphonCountry = d.psiphonCountry;
  if (typeof merged.tun !== 'boolean') merged.tun = false;
  merged.tunEngine = normalizeEngine(merged.tunEngine);
  if (typeof merged.useLocalDns !== 'boolean') merged.useLocalDns = true;
  merged.selection = normalizeSelection(merged.selection);
  merged.appVpn = normalizeAppVpn(merged.appVpn);
  store.set('settings', merged);
}

// TUN modes (system-wide TUN and per-app VPN) need administrator rights.
// Elevation cannot change inside a running process, so cache the check.
// `whoami /groups` is used instead of `net session` because the latter fails
// for an elevated token whenever the Server (LanmanServer) service is
// disabled, a common tweak on Windows 10 gaming/optimized installs.
let elevatedCache = null;
function isElevated() {
  if (elevatedCache === null) {
    try {
      const { spawnSync } = require('child_process');
      const whoami = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
      const res = spawnSync(whoami, ['/groups'], {
        windowsHide: true, encoding: 'latin1', timeout: 5000
      });
      elevatedCache = res.status === 0 && isElevatedOutput(res.stdout || '');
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
  if (!win || win.isDestroyed()) return;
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
      ? { label: fa ? 'قطع اتصال' : 'Disconnect', click: () => runDisconnect().catch(() => {}) }
      : { label: fa ? 'اتصال' : 'Connect', click: () => runConnect().catch((e) => addLog('tray connect failed: ' + (e && e.message))) },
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

function updateRpcPresence() {
  if (!rpc) return;
  const s = store.get('settings');
  const fa = s.lang === 'fa';
  // minimal presence: A STATUS LINE ONLY — the selected config/server name is
  // deliberately NOT shown, so the user's server bookmarks stay private.
  let state;
  switch (status) {
    case 'connected':
      state = fa ? 'متصل' : 'Connected';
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
  // currentVersion is always present so the update view can show the installed
  // version even before the first check completes (or when checks are off)
  const payload = {
    currentVersion: app.getVersion(),
    ...updateState,
    portable: isPortableBuild()
  };
  send('app:update-status', payload);
  return payload;
}

function hashFileSha512(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    const rs = fs.createReadStream(file);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.once('error', (err) => { rs.destroy(); reject(err); });
    rs.once('end', () => resolve(hash.digest('base64')));
  });
}

async function checkForUpdatesNow({ forceNotify } = {}) {
  if (!app.isPackaged) {
    updateState = { status: 'dev' };
    return pushUpdateState();
  }
  // never clobber an in-progress download/install, and never run two checks
  if (updateCheckInFlight || ['downloading', 'installing'].includes(updateState.status)) {
    return pushUpdateState();
  }
  updateCheckInFlight = true;
  updateState = { status: 'checking', currentVersion: app.getVersion() };
  pushUpdateState();
  addLog('update: checking');
  try {
    const info = await fetchLatestRelease(UPDATE_REPO);
    const current = app.getVersion();
    const newer = semverCompare(info.version, current) > 0;
    if (!newer) {
      updateState = { status: 'current', version: current, currentVersion: current };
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
      setupSize: info.setupSize || 0,
      portableSize: info.portableSize || 0,
      releaseUrl: info.releaseUrl || UPDATE_PAGE,
      releaseName: info.releaseName || '',
      releaseNotes: info.releaseNotes || '',
      publishedAt: info.publishedAt || '',
      sha512: info.sha512,
      notified: !!forceNotify
    };
    pushUpdateState();
    addLog(`update: version ${info.version} is available`);
    return { ...updateState };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    addLog('update: check failed - ' + message);
    updateState = { status: 'error', message, releaseUrl: UPDATE_PAGE, currentVersion: app.getVersion() };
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
  const total = Number(st.setupSize) || 0;
  updateState = {
    ...st, status: 'downloading', percent: 0, downloaded: 0, total,
    speedBps: 0, etaSec: null, connections: 0
  };
  pushUpdateState();
  try {
    const dir = path.join(app.getPath('userData'), 'update-cache');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `KTG-Setup-${st.version}.exe`);
    const partPath = `${filePath}.part`;
    await httpsDownload(st.setupUrl, partPath, {
      timeoutMs: 60000, // idle-socket timeout per connection; chunks resume/retry
      onProgress: (bytes, bytesTotal, meta = {}) => {
        const sizeTotal = Number(bytesTotal) || total;
        const pct = sizeTotal ? Math.min(99, Math.round((bytes / sizeTotal) * 100)) : 0;
        updateState = {
          ...updateState,
          status: 'downloading',
          percent: pct,
          downloaded: bytes,
          total: sizeTotal,
          speedBps: Math.max(0, Math.round(Number(meta.speedBps) || 0)),
          etaSec: meta.etaSec == null ? null : Math.max(0, Math.round(Number(meta.etaSec) || 0)),
          connections: Number(meta.connections) || updateState.connections || 0
        };
        pushUpdateState();
      }
    });
    // verify BEFORE publishing the final file (base64 compare is exact —
    // lowercasing would weaken the checksum); streamed so the 150 MB file is
    // never held in memory twice
    if (st.sha512) {
      const digest = await hashFileSha512(partPath);
      if (digest !== String(st.sha512)) {
        fs.unlinkSync(partPath);
        throw new Error('checksum-mismatch');
      }
    }
    fs.renameSync(partPath, filePath);
    addLog(`update: downloaded & verified v${st.version}`);
    // release the system proxy / core BEFORE the installer takes over,
    // otherwise the user is left with a dead proxy and no internet
    if (proxyActive || status !== 'disconnected') {
      try { await runDisconnect(); } catch { /* best effort */ }
    }
    updateState = { ...updateState, status: 'installing', percent: 100, etaSec: 0 };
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
  // the hourly refresh only matters while a window is alive to show the result
  setInterval(() => {
    if (win && !win.isDestroyed()) checkForUpdatesNow().catch(() => {});
  }, 60 * 60 * 1000);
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
  let usagePending = false;
  core.streamTraffic(
    (t) => {
      send('core:traffic', { ...t, sessionUsage });
      if (usagePending) return;
      usagePending = true;
      refreshSessionUsage(ac.signal).finally(() => { usagePending = false; });
    },
    () => { if (trafficAbort === ac) trafficAbort = null; },
    ac.signal
  );
}

async function refreshSessionUsage(signal) {
  if (status !== 'connected' || !core?.running) return;
  const session = trafficSession;
  try {
    const totals = await core.trafficTotals(signal);
    if (signal?.aborted || session !== trafficSession || status !== 'connected') return;
    sessionUsage = {
      up: Math.max(sessionUsage?.up || 0, totals.up),
      down: Math.max(sessionUsage?.down || 0, totals.down)
    };
    send('core:usage', sessionUsage);
  } catch { /* keep the last measured totals while the local API recovers */ }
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

// appVpn runtime for configgen. The selected apps are resolved against the
// stored per-app routes (src/approutes.js) so each app can leave through the
// primary outbound ('proxy') or its own extra exit, and the default route for
// unpicked apps can be direct or proxy.
function rawAppVpnRuntime(selected) {
  const settings = store.get('settings') || {};
  const av = settings.appVpn;
  if (!av || !av.enabled || !selected) return null;
  return buildAppVpnRuntime(normalizeAppVpn(av), {
    selected,
    engine: normalizeEngine(settings.tunEngine),
    profiles: store.get('profiles') || [],
    pins: store.get('pins') || {},
    pings
  });
}

function appVpnForConfig(selected) {
  const runtime = rawAppVpnRuntime(selected);
  return runtime && runtime.rules.length ? runtime : null;
}

// The cloud node in the Apps screen picks which VPN entry the apps routed
// "via VPN" use. 'auto' keeps pickVariant's choice; a group/subscription/
// profile token resolves to the pinned (or fastest pinged) server in it.
function resolveAppVpnPrimary(av, selected, settings) {
  if (!av || !av.enabled || !selected) return selected;
  const token = normalizeAppVpn(av).primary;
  if (token === 'auto') return selected;
  const engine = normalizeEngine(settings.tunEngine);
  const resolved = resolveRoute(token, {
    profiles: store.get('profiles') || [],
    pins: store.get('pins') || {},
    pings,
    engine,
    primaryId: selected.id
  });
  const profile = resolved && resolved.profile;
  return profile && engineCore(profile, engine) !== null ? profile : selected;
}

// ---------- connection modes: Proxy / TUN with sing-box, Xray or tun2proxy ----------

function binPath(name) {
  return path.join(__dirname, 'bin', name).replace('app.asar', 'app.asar.unpacked');
}

function coreWorkDir() {
  return path.join(app.getPath('userData'), 'core');
}

async function pickVariant(profiles, settings) {
  const pins = store.get('pins') || {};
  const engine = normalizeEngine(settings.tunEngine);
  const selectedId = store.get('selectedId');
  const selected = profiles.find((p) => p.id === selectedId) || profiles[0];
  if (!selected) throw new Error('no-profile');
  if (selected.type === 'wireguard') return selected;
  const list = groups(profiles, pins);
  const group = list.find((g) => g.variants.some((variant) => variant.id === selected.id)) || list[0];
  if (!group) return selected;

  const pinnedId = choose(group, pins, engine, []);
  if (settings.selection !== 'auto') {
    const pinned = group.variants.find((variant) => variant.id === pinnedId) || selected;
    if (!engineCore(pinned, engine)) throw new Error('engine-unsupported');
    return pinned;
  }

  const allowed = runnable(group, engine);
  if (!allowed.length) throw new Error('engine-unsupported');
  addLog(`selection: testing ${allowed.length} link(s) for ${group.name}`);
  const samples = await sampleAll(allowed, {
    singboxBin: binPath('sing-box.exe'),
    xrayBin: binPath('xray.exe'),
    workDir: path.join(coreWorkDir(), 'probe')
  });
  const winner = choose(group, pins, engine, samples);
  if (!winner) throw new Error('no-reachable-link');
  return allowed.find((variant) => variant.id === winner) || selected;
}

function abortSpeedtest() {
  if (!speedtestActive) return;
  try { speedtestActive.abort(); } catch { /* noop */ }
}

async function applySystemProxy(port) {
  const out = await proxy.set(port);
  proxyActive = true;
  activeProxyPort = port;
  addLog(out || 'system proxy enabled');
}

async function clearSystemProxy() {
  if (!proxyActive && activeProxyPort == null) return;
  try { await proxy.unset(); } catch { /* noop */ }
  proxyActive = false;
  activeProxyPort = null;
}

async function stopXray() {
  if (xrayCore && xrayCore.running) {
    try { await xrayCore.stop(); } catch { /* noop */ }
  }
}

async function stopTun2proxy() {
  const child = tun2proxy;
  tun2proxy = null;
  if (!child) return;
  child.__ktgStopping = true;
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 3000);
    child.once('exit', finish);
    try {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } catch {
      try { child.kill(); } catch { finish(); }
    }
  });
}

async function stopTunEngines() {
  await stopXray();
  await stopTun2proxy();
}

async function connectTun(selected, settings) {
  const engine = normalizeEngine(settings.tunEngine);
  const kind = engineCore(selected, engine);
  if (!kind) throw new Error('engine-unsupported');
  if (!isElevated()) throw new Error('tun-elevation');
  const mixedPort = settings.mixedPort || 2080;
  const httpPort = mixedPort + 1;

  if (kind === 'xray') {
    if (!xrayCore) {
      xrayCore = new XrayCore(binPath('xray.exe'), coreWorkDir(), httpPort);
      xrayCore.on('log', (line) => addLog('xray: ' + line));
      xrayCore.on('exit', ({ code }) => {
        addLog(`xray exited (code ${code})`);
        if (xrayCore && xrayCore.stopping) return;
        // a crashed xray leaves the TUN interface / system proxy behind:
        // mirror the sing-box exit cleanup so traffic cannot be black-holed
        stopTrafficStream();
        stopLatencyLoop();
        abortSpeedtest();
        stopTun2proxy().catch(() => {});
        clearSystemProxy().catch(() => {});
        connectedProxyPort = null;
        if (status === 'connected' || status === 'connecting') {
          status = 'error';
          pushStatus();
        }
      });
    }
    xrayCore.httpPort = httpPort;
    const config = buildXrayConfig(selected, {
      proxyPort: mixedPort,
      httpPort,
      workDir: coreWorkDir(),
      useLocalDns: settings.useLocalDns,
      tun: { name: 'ktv-tun', mtu: 1500, address: '172.19.0.1/30' }
    });
    await xrayCore.start(config);
    addLog('tun: Xray engine ready');
    await finalizeConnect(settings, httpPort);
    return;
  }

  const config = buildConfig(selected, {
    mixedPort,
    clashPort: settings.clashPort,
    cachePath: path.join(coreWorkDir(), 'cache.db'),
    tun: engine !== 'tun2proxy',
    useLocalDns: settings.useLocalDns,
    appVpn: appVpnForConfig(selected)
  });
  core.clashPort = settings.clashPort;
  await core.start(config);

  if (engine === 'tun2proxy') {
    const args = tun2proxyArgs({ proxyPort: mixedPort, tunName: 'ktv-tun', mtu: 1500, useLocalDns: settings.useLocalDns });
    const child = spawn(binPath('tun2proxy-bin.exe'), args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    child.__ktgStopping = false;
    tun2proxy = child;
    const wire = (stream) => stream.setEncoding('utf8').on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) if (line.trim()) addLog('tun2proxy: ' + line.trim());
    });
    wire(child.stdout);
    wire(child.stderr);
    child.on('exit', (code) => {
      addLog(`tun2proxy exited (code ${code})`);
      if (tun2proxy === child) tun2proxy = null;
      if (child.__ktgStopping) return; // intentional stop from disconnect()
      if (status === 'connected' || status === 'connecting') {
        // the TUN interface vanished underneath the live connection: tear the
        // connection down instead of leaving the system proxy pointed at it
        (async () => {
          try { await runDisconnect(); } catch { /* best effort */ }
          status = 'error';
          pushStatus();
        })();
      }
    });
    // a missing/broken tun2proxy binary emits 'error' (no 'exit'); without a
    // listener that event crashes the whole main process, and without waiting
    // for spawn the connect would report success for a tunnel that never came up
    const spawned = await new Promise((resolve) => {
      child.once('spawn', () => resolve(true));
      child.once('error', (err) => {
        addLog('tun2proxy spawn error: ' + (err && err.message));
        child.__ktgStopping = true;
        if (tun2proxy === child) tun2proxy = null;
        resolve(false);
      });
    });
    if (!spawned) throw new Error('tun2proxy-failed');
    addLog('tun: tun2proxy started');
  } else {
    addLog('tun: sing-box engine ready');
  }
  await finalizeConnect(settings, mixedPort);
}

async function connect() {
  // announce the connecting state up front so the UI immediately shows the
  // dial/spinner while pickVariant and any probing run. Previously the
  // 'connecting' status was never emitted, so the interface jumped straight
  // from disconnected to connected with no connecting animation at all.
  if (status === 'connecting' || status === 'connected') return;
  trafficSession += 1;
  sessionUsage = { up: 0, down: 0 };
  status = 'connecting';
  pushStatus();
  try {
    const profiles = store.get('profiles') || [];
    const settings = store.get('settings');
    let selected = await pickVariant(profiles, settings);
    const av = normalizeAppVpn(settings.appVpn);
    if (av.enabled) selected = resolveAppVpnPrimary(av, selected, settings);
    if (selected.id !== store.get('selectedId')) store.set('selectedId', selected.id);
    if (!engineCore(selected, normalizeEngine(settings.tunEngine))) throw new Error('engine-unsupported');

    // per-app mode preconditions (TUN + process/domain rules): at least one app
    // must be picked with a working route, sing-box is the only engine that can
    // route per process, and the process must run elevated to create the TUN
    if (av.enabled) {
      if (!av.apps.length) throw new Error('appvpn-no-apps');
      if (normalizeEngine(settings.tunEngine) !== 'singbox') throw new Error('engine-unsupported');
      const runtime = rawAppVpnRuntime(selected);
      if (!runtime || !runtime.rules.length) throw new Error('appvpn-no-route');
      if (!isElevated()) throw new Error('appvpn-elevation');
      addLog(`appvpn: routing ${runtime.rules.map((r) => `${r.app}→${r.tag}`).join(', ')} (TUN)…`);
    }

    // per-app mode always needs the TUN path (its config owns a tun inbound),
    // even when the whole-PC TUN switch is off
    if (settings.tun || av.enabled) {
      await connectTun(selected, settings);
      return;
    }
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
    abortSpeedtest();
    stopTrafficStream();
    stopLatencyLoop();
    // clean up EVERYTHING a partial connect may have started, including the
    // Xray TUN engine, the tun2proxy child and a system proxy already applied
    // by finalizeConnect (e.g. the warp-plus probe failing afterwards)
    await clearSystemProxy();
    await stopTunEngines();
    if (warpplus && warpplus.running) {
      try { await warpplus.stop(); } catch { /* noop */ }
    }
    try { await core.stop(); } catch { /* noop */ }
    connectedProxyPort = null;
    status = 'error';
    pushStatus();
    addLog('connect failed: ' + (err && err.message ? err.message : String(err)));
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
            try { await runDisconnect(); } catch { /* best effort */ }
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
    appVpn: appVpnForConfig(selected)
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
async function connectWarpWireguard(selected, settings) {
  const w = store.get('warp') || {};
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
      appVpn: appVpnForConfig(candidate)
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
    appVpn: appVpnForConfig(selected)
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

async function finalizeConnect(settings, proxyPort) {
  const perApp = !!(settings.appVpn && settings.appVpn.enabled
    && Array.isArray(settings.appVpn.apps) && settings.appVpn.apps.length);
  connectedProxyPort = proxyPort || settings.mixedPort;
  if (perApp) {
    // the TUN routes per process: a system proxy would ALSO push every
    // proxy-aware app through the VPN, breaking the per-app promise
    if (proxyActive) {
      await clearSystemProxy();
      addLog('system proxy disabled for per-app mode');
    }
  } else if (settings.autoProxy) {
    await applySystemProxy(connectedProxyPort);
  }
  status = 'connected';
  if (!core.running) sessionUsage = null;
  pushStatus();
  if (core.running) {
    startTrafficStream();
    probeLatency();
    startLatencyLoop();
  }
}

async function disconnect() {
  abortSpeedtest();
  await refreshSessionUsage(AbortSignal.timeout(1000));
  stopTrafficStream();
  stopLatencyLoop();
  await clearSystemProxy();
  await stopTunEngines();
  try { await core.stop(); } catch { /* noop */ }
  if (warpplus && warpplus.running) {
    try { await warpplus.stop(); } catch { /* noop */ }
  }
  connectedProxyPort = null;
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
    try {
      await runDisconnect();
      if (store.get('selectedId')) await runConnect();
    } catch (err) {
      addLog('warp switch reconnect failed: ' + (err && err.message));
    }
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
  let type = String(t.type);
  // older backups stored xhttp links as 'splithttp'; both cores expect 'xhttp'
  if (type === 'splithttp') type = 'xhttp';
  if (!['ws', 'grpc', 'http', 'httpupgrade', 'quic', 'xhttp'].includes(type)) return null;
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
    const remaining = (store.get('profiles') || []).filter((p) => p.id !== id);
    store.set('profiles', remaining);
    pings.delete(id);
    if (wasSelected) {
      // never leave selectedId dangling: fall back to the first remaining
      // profile (same rule as subscriptions:remove and turning Warp off)
      store.set('selectedId', remaining.length ? remaining[0].id : null);
      if (status === 'connected' || status === 'connecting') {
        runDisconnect().catch(() => {});
      }
    }
    pushState();
    return { ok: true };
  });

  ipcMain.handle('profiles:select', async (_e, id) => {
    const exists = (store.get('profiles') || []).some((p) => p.id === id);
    if (!exists) return { ok: false };
    if (store.get('selectedId') === id) return { ok: true };
    store.set('selectedId', id);
    pushState();
    if (status === 'connected' || status === 'connecting') {
      await runDisconnect();
      await runConnect().catch((err) => addLog('reselect connect failed: ' + (err && err.message)));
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
    const tagged = profiles.map((p) => ({ ...p, subId: id }));
    const selectedId = store.get('selectedId');
    const selectedProfile = (store.get('profiles') || []).find((p) => p.id === selectedId) || null;
    // only a selection that belongs to THIS subscription can be invalidated
    // by its refresh; a manual profile or a link from another subscription
    // must keep its selection and its live connection untouched
    const selectionInThisSub = !!(selectedProfile && selectedProfile.subId === id);
    const selectedRaw = selectedProfile ? selectedProfile.raw || null : null;
    // new profiles get fresh ids on every refresh; compare by raw link so an
    // unchanged selection does not trigger a pointless reconnect
    const stillId = selectionInThisSub && selectedRaw
      ? tagged.find((p) => p.raw && p.raw === selectedRaw) || null
      : null;
    // every profile of this subscription is replaced on refresh, so a selected
    // profile from it survives only when its link is present in the new list
    // (a raw-less legacy profile has no matching replacement, so it must not
    // be treated as still selected - that left selectedId dangling)
    const selectedStillThere = !selectionInThisSub || !!stillId;
    store.set('profiles', [
      ...(store.get('profiles') || []).filter((p) => p.subId !== id),
      ...tagged
    ]);
    if (selectionInThisSub && !selectedStillThere) {
      store.set('selectedId', tagged.length ? tagged[0].id : null);
      if (status === 'connected' || status === 'connecting') {
        await runDisconnect();
        if (tagged.length) await runConnect().catch((err) => addLog('refresh reconnect failed: ' + (err && err.message)));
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
    const selectedId = store.get('selectedId');
    const selectedProfile = (store.get('profiles') || []).find((p) => p.id === selectedId) || null;
    const selectedRemoved = !!(selectedProfile && selectedProfile.subId === id);
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.subId !== id));
    store.set('subscriptions', (store.get('subscriptions') || []).filter((s) => s.id !== id));
    if (selectedRemoved) {
      // never leave selectedId dangling at a deleted profile
      const first = (store.get('profiles') || [])[0];
      store.set('selectedId', first ? first.id : null);
      if (status === 'connected' || status === 'connecting') {
        runDisconnect().catch(() => {});
      }
    }
    prunePings();
    pushState();
    return { ok: true };
  });

  ipcMain.handle('core:connect', () => runConnect());

  ipcMain.handle('core:disconnect', () => runDisconnect());

  ipcMain.handle('core:testLatency', () => probeLatency());

  ipcMain.handle('warp:set', (_e, enabled) => setWarpEnabled(!!enabled));

  ipcMain.handle('backup:export', () => exportBackup());

  ipcMain.handle('backup:import', () => importBackup());

  ipcMain.handle('update:check', () => checkForUpdatesNow({ forceNotify: true }));

  // cached status only - no network round-trip (used on boot)
  ipcMain.handle('update:get-state', () => {
    if (!app.isPackaged && updateState.status === 'unknown') updateState = { status: 'dev' };
    return pushUpdateState();
  });

  ipcMain.handle('update:download-install', () => downloadAndInstall());

  ipcMain.handle('update:open-direct', () => openDirect());

  ipcMain.handle('app:install-update', () => downloadAndInstall());

  ipcMain.handle('pings:testAll', () => runPingAll());

  // Online speed test. Progress is streamed to the renderer as
  // 'speedtest:progress' events; the final result is the return value.
  // Only one test runs at a time; VPN-mode requires a live connection.
  ipcMain.handle('speedtest:run', async (_e, mode, testId) => {
    if (speedtestActive) return { error: 'busy' };
    const viaVpn = mode === 'vpn';
    if (viaVpn && status !== 'connected') throw new Error('not-connected');
    const ac = new global.AbortController();
    speedtestActive = ac;
    const tag = (payload) => send('speedtest:progress', testId ? { ...payload, id: testId } : payload);
    const settings = store.get('settings') || {};
    try {
      // the HTTP-CONNECT proxy port of the live tunnel: with the Xray TUN
      // engine mixedPort itself is the SOCKS port and HTTP listens on
      // mixedPort+1 (connectedProxyPort carries the right one)
      const proxyPort = viaVpn
        ? (connectedProxyPort || settings.mixedPort || 2080)
        : (settings.mixedPort || 2080);
      const result = await runSpeedtest({
        mode: viaVpn ? 'vpn' : 'direct',
        mixedPort: proxyPort,
        signal: ac.signal,
        onProgress: (p) => tag(p)
      });
      tag({ stage: 'done', result });
      addLog(`speedtest: ${result.downMbps}/${result.upMbps} Mbps, ${result.pingMs} ms (${result.mode})`);
      return result;
    } catch (err) {
      const message = (err && err.message) || String(err);
      addLog('speedtest failed: ' + message);
      tag({ stage: 'error', message });
      throw new Error(message);
    } finally {
      if (speedtestActive === ac) speedtestActive = null;
    }
  });

  ipcMain.handle('speedtest:cancel', () => {
    if (!speedtestActive) return { ok: false };
    try { speedtestActive.abort(); } catch { /* noop */ }
    return { ok: true };
  });

  // "Connect to the best" in the Apps routing diagram: measure the servers in
  // the selected VPN entry (primary group / subscription / profile) and make
  // the fastest reachable one the active profile before the renderer connects.
  ipcMain.handle('appvpn:pickBest', async () => {
    const settings = store.get('settings');
    const profiles = store.get('profiles') || [];
    const av = normalizeAppVpn(settings.appVpn);
    const engine = normalizeEngine(settings.tunEngine);
    const selectedId = store.get('selectedId');
    const selected = profiles.find((p) => p.id === selectedId) || profiles[0];
    if (!selected) throw new Error('no-profile');
    const token = av.primary;
    let candidates = [];
    if (token.startsWith('profile:')) {
      const p = profiles.find((x) => x.id === token.slice('profile:'.length));
      if (p) candidates = [p];
    } else if (token.startsWith('group:')) {
      const g = groups(profiles, store.get('pins') || {})
        .find((x) => x.key === token.slice('group:'.length));
      if (g) candidates = g.variants;
    } else if (token.startsWith('sub:')) {
      const id = token.slice('sub:'.length);
      candidates = profiles.filter((p) => p.subId === id);
    } else if (selected.subId) {
      candidates = profiles.filter((p) => p.subId === selected.subId);
    } else {
      const g = groups(profiles, store.get('pins') || {})
        .find((x) => x.variants.some((v) => v.id === selected.id));
      candidates = g ? g.variants : [selected];
    }
    candidates = candidates.filter((p) => engineCore(p, engine) !== null);
    if (!candidates.length) throw new Error('no-profile');
    const missing = candidates.filter((p) => {
      const ms = pings.get(p.id);
      return typeof ms !== 'number' || !Number.isFinite(ms);
    });
    if (missing.length) {
      await pingProfiles(
        missing,
        (p) => tcpPing(p.server, p.server_port),
        (p, ms) => {
          pings.set(p.id, ms);
          send('pings:result', { id: p.id, ms });
        },
        6
      );
    }
    let best = null;
    let bestMs = Infinity;
    for (const p of candidates) {
      const ms = pings.get(p.id);
      if (typeof ms === 'number' && Number.isFinite(ms) && ms < bestMs) {
        bestMs = ms;
        best = p;
      }
    }
    if (!best) {
      const pins = store.get('pins') || {};
      const g = groups(profiles, pins).find((x) => x.variants.some((v) => v.id === selected.id));
      const pinnedId = g ? choose(g, pins, engine, []) : null;
      best = candidates.find((p) => p.id === pinnedId)
        || candidates.find((p) => p.id === selected.id)
        || candidates[0];
    }
    store.set('selectedId', best.id);
    pushState();
    addLog(`appvpn: best server in entry is ${best.name} (${pings.get(best.id) ?? 'n/a'} ms)`);
    return { ok: true, id: best.id, ms: pings.get(best.id) ?? null };
  });

  ipcMain.handle('appvpn:relaunch-elevated', async () => {
    if (isElevated()) return { ok: true, alreadyElevated: true };
    // Start-Process -Verb RunAs shows the UAC prompt; the new instance starts
    // elevated with the same userData (and --no-sandbox, see src/elevate.js).
    // The packaged build's __dirname is inside app.asar (a file), so the spec
    // uses the install dir instead.
    const spec = elevateSpec({
      execPath: process.execPath,
      isPackaged: app.isPackaged,
      dirname: __dirname,
      userData: app.getPath('userData')
    });
    addLog('appvpn: requesting administrator rights…');
    // The elevated instance calls requestSingleInstanceLock() on startup and
    // would otherwise exit immediately while this process still holds the
    // lock. Release it first; if UAC is cancelled/fails, take it back so a
    // normal second launch focuses this window again.
    let heldLock = false;
    try {
      app.releaseSingleInstanceLock();
      heldLock = true;
    } catch { /* noop */ }
    const relaunchLock = () => {
      if (!heldLock) return;
      heldLock = false;
      try { app.requestSingleInstanceLock(); } catch { /* noop */ }
    };
    const started = await new Promise((resolve) => {
      let child;
      try {
        child = spawn('powershell.exe', ['-NoProfile', '-Command', spec.ps], {
          windowsHide: true, stdio: 'ignore'
        });
      } catch (err) {
        addLog('appvpn: elevation failed: ' + (err && err.message));
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok && err) addLog('appvpn: elevation failed: ' + err);
        resolve(ok);
      };
      // never leave the lock released because a UAC prompt was ignored
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* noop */ }
        finish(false, 'timed out waiting for the UAC prompt');
      }, 120000);
      child.once('error', (err) => finish(false, err && err.message));
      // exit 0 = Start-Process launched the elevated app; anything else means
      // the user cancelled UAC or the launch itself failed
      child.once('exit', (code) => finish(code === 0, code === 0 ? null : `exit ${code}`));
    });
    if (!started) {
      relaunchLock();
      addLog('appvpn: elevation cancelled or failed');
      return { ok: false };
    }
    heldLock = false; // the elevated instance now owns the lock
    addLog('appvpn: restarting with administrator rights…');
    // do NOT set quitting here: before-quit owns the cleanup (proxy, core,
    // sidecar, tray, rpc) and must run - setting it early skipped cleanup
    setTimeout(() => { app.quit(); }, 700);
    return { ok: true };
  });

  ipcMain.handle('settings:set', (_e, patch) => {
    const p = patch && typeof patch === 'object' ? patch : {};
    const cur = store.get('settings');
    const clean = {};
    if (typeof p.lang === 'string') clean.lang = p.lang === 'fa' ? 'fa' : 'en';
    if (Number.isInteger(p.mixedPort) && p.mixedPort > 0 && p.mixedPort < 65536) clean.mixedPort = p.mixedPort;
    if (Number.isInteger(p.clashPort) && p.clashPort > 0 && p.clashPort < 65536) clean.clashPort = p.clashPort;
    // local listeners must stay distinct: mixed proxy, xray's http port
    // (mixedPort + 1) and the sing-box clash API port
    if ('mixedPort' in clean && 'clashPort' in clean
      && (clean.clashPort === clean.mixedPort || clean.clashPort === clean.mixedPort + 1)) {
      delete clean.mixedPort;
      delete clean.clashPort;
    }
    if ('mixedPort' in clean && (clean.mixedPort === cur.clashPort || clean.mixedPort + 1 === cur.clashPort)) {
      delete clean.mixedPort;
    }
    if ('clashPort' in clean) {
      const m = 'mixedPort' in clean ? clean.mixedPort : cur.mixedPort;
      if (clean.clashPort === m || clean.clashPort === m + 1) delete clean.clashPort;
    }
    if (typeof p.autoProxy === 'boolean') clean.autoProxy = p.autoProxy;
    if (THEMES.includes(p.theme)) clean.theme = p.theme;
    if (typeof p.closeToTray === 'boolean') clean.closeToTray = p.closeToTray;
    if (typeof p.animations === 'boolean') clean.animations = p.animations;
    if (SPEED_UNITS.includes(p.speedUnit)) clean.speedUnit = p.speedUnit;
    if (WARP_MODES.includes(p.warpMode)) clean.warpMode = p.warpMode;
    if (PSIPHON_COUNTRIES.includes(p.psiphonCountry)) clean.psiphonCountry = p.psiphonCountry;
    if (typeof p.tun === 'boolean') clean.tun = p.tun;
    if (TUN_ENGINES.includes(p.tunEngine)) clean.tunEngine = p.tunEngine;
    if (typeof p.useLocalDns === 'boolean') clean.useLocalDns = p.useLocalDns;
    if (p.selection === 'manual' || p.selection === 'auto') clean.selection = p.selection;
    if (p.appVpn && typeof p.appVpn === 'object') {
      const curApp = normalizeAppVpn(cur.appVpn);
      const nextApp = {
        enabled: typeof p.appVpn.enabled === 'boolean' ? p.appVpn.enabled : curApp.enabled,
        apps: Array.isArray(p.appVpn.apps) ? p.appVpn.apps : curApp.apps,
        routes: p.appVpn.routes && typeof p.appVpn.routes === 'object'
          ? { ...curApp.routes, ...p.appVpn.routes }
          : curApp.routes,
        primary: 'primary' in p.appVpn ? p.appVpn.primary : curApp.primary,
        rest: 'rest' in p.appVpn ? p.appVpn.rest : curApp.rest
      };
      clean.appVpn = normalizeAppVpn(nextApp);
    }
    store.patch('settings', clean);
    if ('lang' in clean && tray) updateTray();
    if ('lang' in clean) updateRpcPresence(); // presence text follows the UI language
    pushState();

    const live = status === 'connected' || status === 'connecting';
    const settingsNow = store.get('settings');
    const perApp = !!(settingsNow.appVpn && settingsNow.appVpn.enabled
      && Array.isArray(settingsNow.appVpn.apps) && settingsNow.appVpn.apps.length);
    // only values that actually differ from the stored settings need a live
    // side effect; re-sending an unchanged value must not reconnect the tunnel
    const changed = (key) => key in clean && JSON.stringify(clean[key]) !== JSON.stringify(cur[key]);

    // toggling the system proxy while the tunnel is already up takes effect
    // immediately (per-app mode owns proxy state and stays untouched)
    if (changed('autoProxy') && live && !perApp) {
      (async () => {
        try {
          if (clean.autoProxy) await applySystemProxy(connectedProxyPort || settingsNow.mixedPort || 2080);
          else {
            await clearSystemProxy();
            addLog('system proxy disabled');
          }
        } catch (err) {
          addLog('system proxy switch failed: ' + (err && err.message));
        }
      })();
    }

    // any change that reshapes the running tunnel (warp transport, per-app
    // mode, TUN/DNS engine, local ports) reconnects through the serialized
    // lifecycle queue exactly once instead of overlapping bare connect() calls
    const warpSelected = (store.get('selectedId') || '') === WARP_PROFILE_ID;
    const reshape = (changed('warpMode') && warpSelected)
      || changed('appVpn')
      || changed('tun') || changed('tunEngine') || changed('useLocalDns')
      || changed('mixedPort') || changed('clashPort');
    if (reshape && live) {
      (async () => {
        try {
          await runDisconnect();
          if (store.get('selectedId')) await runConnect();
        } catch (err) {
          addLog('settings reconnect failed: ' + (err && err.message));
        }
      })();
    }
    return store.get('settings');
  });

  ipcMain.handle('selection:setPin', (_e, payload) => {
    const group = payload && typeof payload.group === 'string' ? payload.group : '';
    const signature = payload && typeof payload.signature === 'string' ? payload.signature : null;
    if (!group) return store.get('pins') || {};
    const pins = { ...(store.get('pins') || {}) };
    if (signature) pins[group] = signature;
    else delete pins[group];
    store.set('pins', pins);
    pushState();
    return pins;
  });

  ipcMain.handle('app:show-window', () => {
    showMainWindow();
    return { ok: true };
  });

  // custom title-bar controls (in-app chrome, frame: false)
  ipcMain.on('window:minimize', () => {
    if (win && !win.isDestroyed()) win.minimize();
  });
  ipcMain.on('window:toggle-max', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  // the close handler converts this to hide-to-tray when closeToTray is on,
  // so the real window-close semantics still apply
  ipcMain.on('window:close', () => {
    if (win && !win.isDestroyed()) win.close();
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
    minWidth: 480,
    minHeight: 600,
    resizable: true,
    maximizable: true,      // custom title bar has its own max/restore button
    fullscreenable: false,
    backgroundColor: '#0a0d13',
    autoHideMenuBar: true,
    title: 'KTG',
    icon: LOGO_PATH,
    // fully in-app title bar: no OS frame/caption strip. The topbar (draggable)
    // renders the window controls, so the chrome follows the theme and RTL with
    // the rest of the UI instead of fighting the native overlay.
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  // a sandbox launch failure at startup triggers the compatibility relaunch;
  // any other renderer crash is at least recorded in the Logs view
  win.webContents.on('render-process-gone', (_event, details) => {
    if (relaunchInCompatibilityMode({ ...details, type: 'Renderer' })) return;
    addLog(`renderer gone: ${details.reason || 'unknown'} (exit ${details.exitCode})`);
  });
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
  // tell the renderer whether the window is maximized so the custom max/restore
  // button can swap its glyph accordingly
  const sendMaxState = () => send('window:maximized', !!win && win.isMaximized());
  win.on('maximize', sendMaxState);
  win.on('unmaximize', sendMaxState);
  win.on('restore', sendMaxState);
  win.on('minimize', () => send('window:maximized', false));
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
      abortSpeedtest();
      clearSystemProxy().catch(() => {});
      connectedProxyPort = null;
      // tun2proxy / xray TUN children are useless without their core; a
      // manual stop already handled them (stopping flag), a crash needs it here
      stopTunEngines().catch(() => {});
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
      abortSpeedtest();
      stopTrafficStream();
      stopLatencyLoop();
      await clearSystemProxy();
      await stopTunEngines();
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
