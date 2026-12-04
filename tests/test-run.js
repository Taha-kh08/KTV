'use strict';

// Runtime smoke test: spawn sing-box with a valid config, wait for readiness,
// probe the clash API, then stop. No network traffic is generated.
//   node tests/test-run.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const { SingBoxCore } = require(path.join(ROOT, 'src', 'core'));
const { buildConfig } = require(path.join(ROOT, 'src', 'configgen'));
const { parseLinks } = require(path.join(ROOT, 'src', 'parse'));

const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');

function clashVersion(port) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/version', timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve(JSON.parse(body)));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function main() {
  let failures = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-run-'));
  const core = new SingBoxCore(SINGBOX, tmp);
  const logs = [];
  core.on('log', (l) => logs.push(l));
  try {
    const link = 'ss://' + Buffer.from('aes-256-gcm:smoketest', 'utf8').toString('base64url') + '@127.0.0.1:8388#SmokeTest';
    const profile = parseLinks(link).profiles[0];
    const config = buildConfig(profile, { mixedPort: 2081, clashPort: 9091, cachePath: path.join(tmp, 'cache.db') });
    await core.start(config);
    console.log('PASS: core started and reported ready');
    const v = await clashVersion(9091);
    console.log(`PASS: clash API answers: ${JSON.stringify(v)}`);
    const lat = await core.latency('proxy');
    console.log(`PASS: latency probe returned ${JSON.stringify(lat)} (null expected for fake server)`);
  } catch (err) {
    failures += 1;
    console.error('FAIL: runtime smoke test:', err.message);
    console.error(logs.slice(-5).join('\n'));
  } finally {
    await core.stop();
    if (core.running) {
      failures += 1;
      console.error('FAIL: core still running after stop');
    } else {
      console.log('PASS: core stopped cleanly');
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(failures === 0 ? 'RUNTIME SMOKE PASSED' : `${failures} RUNTIME FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
