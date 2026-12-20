'use strict';

// Windows user-level system proxy control (WinINET, HKCU - no admin needed).

const { spawn } = require('child_process');
const path = require('path');

const script = path
  .join(__dirname, '..', 'scripts', 'winproxy.ps1')
  .replace('app.asar', 'app.asar.unpacked');

function runPs(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let out = '';
    let err = '';
    let settled = false;
    let timer = null;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(value);
    };
    // Windows PowerShell startup can take a couple of seconds on older or
    // cold Windows 10 machines; never let a stuck helper hang connect forever.
    timer = setTimeout(() => {
      try { child.kill(); } catch { /* noop */ }
      finish(reject, new Error('winproxy-timeout'));
    }, 20000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => finish(reject, e));
    child.on('exit', (code) => {
      if (code === 0) finish(resolve, out.trim());
      else finish(reject, new Error(err.trim() || `winproxy exit ${code}`));
    });
  });
}

module.exports = {
  set: (port) => runPs(['-Enable', '-Port', String(port)]),
  unset: () => runPs(['-Disable'])
};
