// Ad-hoc: verify the published 0.1.4 feed the way old clients consume it.
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { fetchLatestRelease, semverCompare, parseLatestYml } = require('../src/updates');

const ROOT = path.join(__dirname, '..');

async function main() {
  const info = await fetchLatestRelease({ owner: 'Taha-kh08', repo: 'KTV' });
  console.log('feed version :', info.version);
  console.log('setupUrl     :', info.setupUrl ? info.setupUrl.split('/').pop() : '(none)');
  console.log('portableUrl  :', info.portableUrl ? info.portableUrl.split('/').pop() : '(none)');
  console.log('semver 0.1.4 vs 0.1.3:', semverCompare(info.version, '0.1.3'));
  console.log('semver 0.1.4 vs 0.1.2:', semverCompare(info.version, '0.1.2'));

  // local latest.yml vs feed
  const localYml = fs.readFileSync(path.join(ROOT, 'dist', 'latest.yml'), 'utf8');
  const local = parseLatestYml(localYml);
  console.log('local latest.yml version:', local.version);
  console.log('sha512 present in feed  :', !!info.sha512);

  // hash the built setup exe and compare with latest.yml sha512
  const exe = path.join(ROOT, 'dist', 'KTG-Setup-0.4.0.exe');
  const hash = crypto.createHash('sha512').update(fs.readFileSync(exe)).digest('base64');
  console.log('local setup sha512 == latest.yml sha512:', hash.toLowerCase() === String(local.sha512).toLowerCase());

  if (info.version === '0.1.4' && semverCompare(info.version, '0.1.3') > 0 && hash.toLowerCase() === String(local.sha512).toLowerCase()) {
    console.log('FEED VERIFIED');
  } else {
    console.error('FEED MISMATCH');
    process.exit(1);
  }
}

main().catch((e) => { console.error('verify failed:', e.message); process.exit(1); });
