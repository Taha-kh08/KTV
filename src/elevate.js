'use strict';

// Helpers for running KTG elevated only when a TUN mode needs it:
// - isElevatedOutput: locale-independent elevation check from `whoami /groups`
// - elevateSpec: PowerShell Start-Process command behind the "Run as
//   administrator" button. Pure Node (no Electron) so quoting and the working
//   directory can be unit-tested.

const path = require('path');

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

// `whoami /groups` prints a locale-independent SID for the mandatory integrity
// level: High (S-1-16-12288) or System (S-1-16-16384) means the process token
// is elevated; Medium (S-1-16-8192) is a normal user token. Unlike
// `net session` this does not depend on the Server (LanmanServer) service
// being enabled, which is commonly disabled on tweaked Windows 10 installs.
function isElevatedOutput(text) {
  return /S-1-16-(?:12288|16384)\b/i.test(String(text || ''));
}

// execPath: process.execPath
// isPackaged: app.isPackaged
// dirname: __dirname (the app dir in dev, ...\resources\app.asar when packaged)
// userData: profile dir that the elevated instance must keep using
function elevateSpec({ execPath, isPackaged, dirname, userData }) {
  // In a packaged build __dirname lives inside app.asar, which is a FILE, not
  // a directory: Start-Process rejects it as -WorkingDirectory ("directory
  // name is invalid") and the button failed silently. Use the install folder.
  const workDir = isPackaged ? path.dirname(execPath) : dirname;
  // Elevated Electron 45 instances hit a known Chromium sandbox startup
  // failure on some Windows configurations (renderer/GPU "launch-failed",
  // electron#49167). --no-sandbox is the documented workaround; the UI only
  // loads local app files, and this mode is opt-in for TUN / per-app VPN.
  // --tahavpn-userdata is parsed by main.js before app ready; keep the same
  // store for isolated/dev launches (the default userData path is a no-op).
  const argParts = ['--no-sandbox', `--tahavpn-userdata="${userData}"`];
  // a packaged exe needs no app-path argument; dev electron.exe gets the app dir
  if (!isPackaged) argParts.push(`"${dirname}"`);
  const argLine = argParts.join(' ');
  const ps = `try { Start-Process -FilePath ${psQuote(execPath)} -ArgumentList ${psQuote(argLine)}`
    + ` -WorkingDirectory ${psQuote(workDir)} -Verb RunAs -ErrorAction Stop; exit 0 } catch { exit 1 }`;
  return { workDir, argLine, ps };
}

module.exports = { elevateSpec, psQuote, isElevatedOutput };
