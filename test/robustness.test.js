'use strict';

// Spawn-failure robustness: a missing/broken core binary must fail fast and
// must never surface as an unhandled 'error' event in the main process.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SingBoxCore } = require('../src/core');
const { XrayCore } = require('../src/xraycore');
const { WarpPlusCore } = require('../src/warpplus');
const { sampleProfile } = require('../src/probe');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ktg-robust-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* noop */ } });
const MISSING = path.join(TMP, 'no-such-dir', 'missing-core.exe');

test('SingBoxCore.start fails fast when the binary cannot be spawned', async () => {
  const core = new SingBoxCore(MISSING, path.join(TMP, 'core'));
  const exits = [];
  core.on('exit', (info) => exits.push(info));
  const t0 = Date.now();
  // explicit unused clash port so an unrelated local service cannot answer the probe
  const config = { experimental: { clash_api: { external_controller: '127.0.0.1:45991' } } };
  await assert.rejects(() => core.start(config), /start-timeout/);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 2500, `start() should not burn the 10s readiness timeout (took ${elapsed} ms)`);
  assert.strictEqual(core.running, false, 'child handle is cleared after a spawn error');
  assert.strictEqual(exits.length, 1, 'the spawn failure is reported as one exit');
  await core.stop(); // must be a no-op, not a 3s wait
});

test('XrayCore.start fails fast when the binary cannot be spawned', async () => {
  const core = new XrayCore(MISSING, path.join(TMP, 'xray'), 34567);
  const exits = [];
  core.on('exit', (info) => exits.push(info));
  const t0 = Date.now();
  await assert.rejects(() => core.start({}), /start-timeout/);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 2500, `start() should not burn the 15s readiness timeout (took ${elapsed} ms)`);
  assert.strictEqual(core.running, false);
  assert.strictEqual(exits.length, 1);
});

test('WarpPlusCore.start fails fast when the binary cannot be spawned', async () => {
  // an existing directory passes the existsSync guard and then fails to spawn
  const core = new WarpPlusCore(TMP, path.join(TMP, 'warp-plus'));
  const exits = [];
  core.on('exit', (info) => exits.push(info));
  const t0 = Date.now();
  await assert.rejects(() => core.start({ mode: 'warp' }), /warp-plus-timeout/);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 2500, `start() should not burn the 90s readiness timeout (took ${elapsed} ms)`);
  assert.strictEqual(core.running, false);
  assert.strictEqual(exits.length, 1);
});

test('probe.sampleProfile survives a missing core binary (no unhandled error event)', async () => {
  const profile = {
    id: 'probe-1', type: 'vless', server: 'example.com', server_port: 443,
    uuid: 'uuid-1', tls: null, transport: { type: 'ws', path: '/ws', host: null }
  };
  const t0 = Date.now();
  const res = await sampleProfile(profile, {
    singboxBin: MISSING,
    xrayBin: MISSING,
    workDir: path.join(TMP, 'probe')
  });
  const elapsed = Date.now() - t0;
  assert.strictEqual(res.profileId, 'probe-1');
  assert.strictEqual(res.loss, 5);
  assert.strictEqual(res.medianMs, null);
  assert.ok(elapsed < 2500, `probe should give up as soon as spawn fails (took ${elapsed} ms)`);
  const leftovers = fs.readdirSync(path.join(TMP, 'probe')).filter((f) => f.endsWith('.json'));
  assert.deepEqual(leftovers, [], 'the temporary probe config is removed on the spawn-failure path');
});
