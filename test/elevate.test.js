'use strict';

// "Run as administrator" command builder: the packaged build must not pass
// app.asar (a file) as Start-Process -WorkingDirectory, and every value must
// be single-quote escaped for PowerShell.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { elevateSpec, psQuote, isElevatedOutput } = require('../src/elevate');

test('packaged build uses the install folder, never app.asar, as working directory', () => {
  const execPath = 'C:\\Users\\taha\\AppData\\Local\\Programs\\KTG\\KTG.exe';
  const dirname = 'C:\\Users\\taha\\AppData\\Local\\Programs\\KTG\\resources\\app.asar';
  const userData = 'C:\\Users\\taha\\AppData\\Roaming\\tahavpn';
  const spec = elevateSpec({ execPath, isPackaged: true, dirname, userData });
  assert.strictEqual(spec.workDir, path.dirname(execPath));
  assert.ok(!spec.workDir.endsWith('app.asar'));
  assert.ok(!spec.argLine.includes('app.asar'), 'packaged exe gets no app-path argument');
  assert.ok(spec.argLine.includes(`--tahavpn-userdata="${userData}"`));
  // elevated Electron 45 needs --no-sandbox to avoid the sandbox launch bug
  assert.ok(spec.argLine.startsWith('--no-sandbox '));
  assert.ok(spec.ps.includes(`-WorkingDirectory '${path.dirname(execPath)}'`));
  assert.ok(spec.ps.includes("-Verb RunAs"));
  assert.ok(spec.ps.includes('-ErrorAction Stop'));
  assert.ok(spec.ps.includes('exit 0') && spec.ps.includes('exit 1'));
});

test('dev build launches electron.exe with the app directory and the same userData', () => {
  const execPath = 'D:\\code app taha\\vpn\\node_modules\\electron\\dist\\electron.exe';
  const dirname = 'D:\\code app taha\\vpn';
  const userData = 'C:\\Users\\taha\\AppData\\Local\\Temp\\opencode\\ktg-audit-iso3';
  const spec = elevateSpec({ execPath, isPackaged: false, dirname, userData });
  assert.strictEqual(spec.workDir, dirname);
  assert.ok(spec.argLine.includes(`--tahavpn-userdata="${userData}"`));
  assert.ok(spec.argLine.includes(`"${dirname}"`));
  assert.ok(spec.ps.includes(`-FilePath '${execPath}'`));
  assert.ok(spec.ps.includes(`-WorkingDirectory '${dirname}'`));
});

test('PowerShell single quotes are escaped in paths and arguments', () => {
  assert.strictEqual(psQuote("C:\\Users\\O'Brien\\app"), "'C:\\Users\\O''Brien\\app'");
  const spec = elevateSpec({
    execPath: "C:\\Users\\O'Brien\\KTG.exe",
    isPackaged: true,
    dirname: "C:\\Users\\O'Brien\\resources\\app.asar",
    userData: "C:\\Users\\O'Brien\\AppData\\Roaming\\tahavpn"
  });
  assert.ok(spec.ps.includes("'C:\\Users\\O''Brien\\KTG.exe'"));
  assert.ok(spec.ps.includes("-WorkingDirectory 'C:\\Users\\O''Brien'"));
  // no stray unescaped quote breaks the outer single-quoted PS literals
  const literals = spec.ps.match(/'(?:[^']|'')*'/g) || [];
  assert.ok(literals.length >= 3, 'all three arguments are single-quoted literals');
});

test('elevation check parses the locale-independent integrity level SID', () => {
  // real `whoami /groups` shape (elevated admin token -> High, SYSTEM -> System)
  assert.strictEqual(isElevatedOutput('Mandatory Label\\High Mandatory Level  Label  S-1-16-12288'), true);
  assert.strictEqual(isElevatedOutput('Mandatory Label\\System Mandatory Level  Label  S-1-16-16384'), true);
  // normal user token -> Medium
  assert.strictEqual(isElevatedOutput('Mandatory Label\\Medium Mandatory Level  Label  S-1-16-8192'), false);
  assert.strictEqual(isElevatedOutput(''), false);
  assert.strictEqual(isElevatedOutput(null), false);
  // must not match a longer SID prefix
  assert.strictEqual(isElevatedOutput('S-1-16-122880'), false);
});
