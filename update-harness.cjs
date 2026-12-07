'use strict';
// Diagnostic harness v2: mirror the REAL app exactly (default autoUpdater,
// real app-update.yml from the packaged build) but pretend we are 0.1.1.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');
const semver = require('semver');

process.resourcesPath = 'D:/code app taha/vpn/dist/win-unpacked/resources';

const logger = {
  info: (...a) => console.log('[updater:info]', ...a),
  warn: (...a) => console.log('[updater:warn]', ...a),
  error: (...a) => console.log('[updater:error]', ...a),
  debug: (...a) => console.log('[updater:debug]', ...a)
};

const timeout = setTimeout(() => { console.log('RESULT_TIMEOUT'); process.exit(0); }, 90000);

app.whenReady().then(() => {
  // pretend installed app is 0.1.1 so the feed's 0.1.2 must be offered
  autoUpdater.currentVersion = semver.parse('0.1.1');
  autoUpdater.autoDownload = false;
  autoUpdater.logger = logger;
  autoUpdater.on('update-available', (info) => { clearTimeout(timeout); console.log('RESULT_UPDATE_AVAILABLE', JSON.stringify(info)); process.exit(0); });
  autoUpdater.on('update-not-available', (info) => { clearTimeout(timeout); console.log('RESULT_NO_UPDATE', JSON.stringify(info)); process.exit(0); });
  autoUpdater.on('error', (e) => { clearTimeout(timeout); console.log('RESULT_ERROR', e && e.message || String(e)); process.exit(0); });
  autoUpdater.checkForUpdates().then((r) => {
    clearTimeout(timeout);
    console.log('RESULT_OK', r && r.updateInfo && r.updateInfo.version);
    process.exit(0);
  }).catch((e) => {
    clearTimeout(timeout);
    console.log('RESULT_THROW', e && (e.message || e.code || String(e)) || String(e));
    process.exit(0);
  });
}).catch((e) => { clearTimeout(timeout); console.log('RESULT_INIT_ERROR', String(e)); process.exit(0); });
