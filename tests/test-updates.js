'use strict';
const assert = require('assert');
const { semverCompare, parseLatestYml, fetchLatestRelease } = require('../src/updates');

(async () => {
  // --- semverCompare ---
  assert.strictEqual(semverCompare('0.1.2', '0.1.1'), 1);
  assert.strictEqual(semverCompare('0.1.1', '0.1.1'), 0);
  assert.strictEqual(semverCompare('0.1.0', '0.1.2'), -1);
  assert.strictEqual(semverCompare('v0.1.2', '0.1.1'), 1);

  // --- parseLatestYml ---
  const yml = `version: 0.1.2
files:
  - url: TahaVPN-Setup-0.1.2.exe
    sha512: filehash
    size: 141990272
path: TahaVPN-Setup-0.1.2.exe
sha512: tophash
releaseDate: '2026-12-07T09:59:42.938Z'
`;
  const parsed = parseLatestYml(yml);
  assert.strictEqual(parsed.version, '0.1.2');
  assert.strictEqual(parsed.sha512, 'tophash');

  // --- live feed (network) ---
  const info = await fetchLatestRelease({ owner: 'Taha-kh08', repo: 'KTV' });
  console.log('LIVE FEED:', JSON.stringify(info, null, 2));
  assert.ok(semverCompare(info.version, '0.1.0') > 0, 'feed version should be newer than 0.1.0');
  assert.ok(/^https:\/\/.*TahaVPN-Setup-.*\.exe$/.test(info.setupUrl), 'setupUrl is a setup exe URL');
  assert.ok(info.releaseUrl.startsWith('https://'), 'releaseUrl present');

  console.log('ALL UPDATE TESTS PASSED');
  process.exit(0);
})().catch((e) => { console.error('TEST FAILED', e && e.stack || e); process.exit(1); });
