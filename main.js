'use strict';

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Store } = require('./src/store');
const { parseLinks, parseSubscriptionText, newId } = require('./src/parse');
const { buildConfig, profileFromManual } = require('./src/configgen');
const { SingBoxCore } = require('./src/core');
const { tcpPing, pingProfiles } = require('./src/ping');
const proxy = require('./src/proxy');
const { fetchLatestRelease, httpsDownload, semverCompare } = require('./src/updates');

const DEFAULTS = {
  profiles: [],
  selectedId: null,
  subscriptions: [],
  settings: { lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: true }
};

let win = null;
let store = null;
let core = null;
let status = 'disconnected'; // disconnected | connecting | connected | error
let trafficAbort = null;
let proxyActive = false;
let quitting = false;
let pings = new Map(); // profileId -> ms | null
let pinging = false;
let latencyTimer = null;

// isolated profile dir for tests (TAHAVPN_USERDATA); also lets a test
// instance run next to a real one without sharing state or the single-instance lock
if (process.env.TAHAVPN_USERDATA) {
  app.setPath('userData', process.env.TAHAVPN_USERDATA);
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function pushStatus() {
  send('core:status', { status });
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
    status,
    pings: Object.fromEntries(pings)
  };
}

function addLog(line) {
  send('core:log', { line: String(line), ts: Date.now() });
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
    const filePath = path.join(dir, `TahaVPN-Setup-${st.version}.exe`);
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
    // verify BEFORE publishing the final file
    if (st.sha512) {
      const hash = crypto.createHash('sha512').update(fs.readFileSync(partPath)).digest('base64');
      if (hash.toLowerCase() !== String(st.sha512).toLowerCase()) {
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

async function connect() {
  const profiles = store.get('profiles') || [];
  const settings = store.get('settings');
  const selectedId = store.get('selectedId');
  const selected = profiles.find((p) => p.id === selectedId) || profiles[0];
  if (!selected) throw new Error('no-profile');
  if (selected.id !== selectedId) store.set('selectedId', selected.id);

  status = 'connecting';
  pushStatus();
  try {
    const config = buildConfig(selected, {
      mixedPort: settings.mixedPort,
      clashPort: settings.clashPort,
      cachePath: path.join(app.getPath('userData'), 'core', 'cache.db')
    });
    core.clashPort = settings.clashPort;
    await core.start(config);
    if (settings.autoProxy) {
      const out = await proxy.set(settings.mixedPort);
      proxyActive = true;
      addLog(out || 'system proxy enabled');
    }
    status = 'connected';
    pushStatus();
    startTrafficStream();
    probeLatency();
    startLatencyLoop();
  } catch (err) {
    status = 'error';
    pushStatus();
    addLog('connect failed: ' + (err && err.message ? err.message : String(err)));
    stopTrafficStream();
    stopLatencyLoop();
    try { await core.stop(); } catch { /* noop */ }
    throw err;
  }
}

async function disconnect() {
  stopTrafficStream();
  stopLatencyLoop();
  const settings = store.get('settings');
  if (proxyActive) {
    try { await proxy.unset(); } catch { /* noop */ }
    proxyActive = false;
  }
  try { await core.stop(); } catch { /* noop */ }
  status = 'disconnected';
  pushStatus();
}

async function fetchSubscription(url) {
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
    const wasSelected = store.get('selectedId') === id;
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.id !== id));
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
    pushState();
    return { added: tagged.length, failed };
  });

  ipcMain.handle('subscriptions:remove', (_e, id) => {
    store.set('profiles', (store.get('profiles') || []).filter((p) => p.subId !== id));
    store.set('subscriptions', (store.get('subscriptions') || []).filter((s) => s.id !== id));
    pushState();
    return { ok: true };
  });

  ipcMain.handle('core:connect', () => connect());

  ipcMain.handle('core:disconnect', () => disconnect());

  ipcMain.handle('core:testLatency', () => probeLatency());

  ipcMain.handle('update:check', () => checkForUpdatesNow({ forceNotify: true }));

  // cached status only - no network round-trip (used on boot)
  ipcMain.handle('update:get-state', () => pushUpdateState());

  ipcMain.handle('update:download-install', () => downloadAndInstall());

  ipcMain.handle('update:open-direct', () => openDirect());

  ipcMain.handle('app:install-update', () => downloadAndInstall());

  ipcMain.handle('pings:testAll', () => runPingAll());

  ipcMain.handle('settings:set', (_e, patch) => {
    const clean = {};
    if (typeof patch.lang === 'string') clean.lang = patch.lang === 'fa' ? 'fa' : 'en';
    if (Number.isInteger(patch.mixedPort) && patch.mixedPort > 0 && patch.mixedPort < 65536) clean.mixedPort = patch.mixedPort;
    if (Number.isInteger(patch.clashPort) && patch.clashPort > 0 && patch.clashPort < 65536) clean.clashPort = patch.clashPort;
    if (typeof patch.autoProxy === 'boolean') clean.autoProxy = patch.autoProxy;
    store.patch('settings', clean);
    pushState();
    return store.get('settings');
  });

  ipcMain.handle('dialog:error', (_e, message) => {
    addLog(message);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 440,
    height: 800,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#0a0d13',
    autoHideMenuBar: true,
    title: 'TahaVPN',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    store = new Store(path.join(app.getPath('userData'), 'store.json'), DEFAULTS);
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
      if (status === 'connected' || status === 'connecting') {
        status = 'error';
        pushStatus();
      }
    });
    registerIpc();
    createWindow();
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
      app.exit(0);
    })();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
