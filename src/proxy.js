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
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      { windowsHide: true }
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `winproxy exit ${code}`));
    });
  });
}

module.exports = {
  set: (port) => runPs(['-Enable', '-Port', String(port)]),
  unset: () => runPs(['-Disable'])
};
