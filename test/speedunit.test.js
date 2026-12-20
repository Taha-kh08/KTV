'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SU = require('../src/speedunit.js');

test('normalize keeps known units and falls back to mbps', () => {
  assert.deepEqual(SU.UNITS, ['mbps', 'kbs', 'mbs', 'gbs']);
  for (const u of SU.UNITS) assert.equal(SU.normalize(u), u);
  assert.equal(SU.normalize('bits'), 'mbps');
  assert.equal(SU.normalize(undefined), 'mbps');
  assert.equal(SU.normalize(null), 'mbps');
});

test('converts megabits/s to KB/s, MB/s and GB/s using 1024 steps', () => {
  // 8 Mbps = 1,000,000 bytes/s
  assert.ok(Math.abs(SU.convert(8, 'kbs') - 1000000 / 1024) < 1e-9);
  assert.ok(Math.abs(SU.convert(8, 'mbs') - 1000000 / (1024 ** 2)) < 1e-12);
  assert.ok(Math.abs(SU.convert(1000, 'gbs') - 125000000 / (1024 ** 3)) < 1e-12);
  assert.equal(SU.convert(170.5, 'mbps'), 170.5);
  assert.equal(SU.convert(0, 'kbs'), 0);
  // 1 KB/s equals 8*1024/1e6 Mbps
  assert.ok(Math.abs(SU.convert((8 * 1024) / 1e6, 'kbs') - 1) < 1e-12);
});

test('missing or invalid speeds convert to null', () => {
  for (const bad of [null, undefined, NaN, Infinity, -1]) {
    assert.equal(SU.convert(bad, 'mbps'), null, `convert(${String(bad)})`);
    assert.equal(SU.format(bad, 'mbps'), '—', `format(${String(bad)})`);
  }
  assert.equal(SU.formatSpeed(null, 'kbs'), '—');
});

test('formats each unit with stable, shrinking precision', () => {
  assert.equal(SU.format(168.42, 'mbps'), '168.4');
  assert.equal(SU.format(93.47, 'mbps'), '93.47');
  assert.equal(SU.format(0.5, 'mbps'), '0.50');
  assert.equal(SU.format(21250.4, 'kbs'), '21250');
  assert.equal(SU.format(50.26, 'kbs'), '50.3');
  assert.equal(SU.format(20.314, 'mbs'), '20.31');
  assert.equal(SU.format(119.24, 'mbs'), '119.2');
  assert.equal(SU.format(0.0198, 'gbs'), '0.020');
  assert.equal(SU.format(1.5, 'gbs'), '1.50');
  assert.equal(SU.format(120, 'gbs'), '120.0');
});

test('formatSpeed composes conversion and formatting', () => {
  assert.equal(SU.formatSpeed(170, 'mbps'), '170.0');
  // 170 Mbps = 21,250,000 B/s = 20,752 KB/s
  assert.equal(SU.formatSpeed(170, 'kbs'), String(Math.round(170e6 / 8 / 1024)));
  // 170 Mbps = 20.27 MB/s
  assert.equal(SU.formatSpeed(170, 'mbs'), '20.27');
  // 170 Mbps is well under 1 GB/s and keeps 3 decimals
  assert.equal(SU.formatSpeed(170, 'gbs'), '0.020');
  // unknown units fall back to Mbps
  assert.equal(SU.formatSpeed(170, 'weird'), '170.0');
});
