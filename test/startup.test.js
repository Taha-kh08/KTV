'use strict';

// Compatibility-mode relaunch decision: only GPU/renderer launch failures and
// the STATUS_BREAKPOINT GPU crash loop (Indirect Display Driver adapters)
// should relaunch once with --no-sandbox.
const test = require('node:test');
const assert = require('node:assert');
const { shouldRelaunchWithoutSandbox, STATUS_BREAKPOINT } = require('../src/startup');

test('GPU launch-failed and exit code 18 trigger compatibility relaunch', () => {
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'launch-failed', exitCode: 18 }, false), true);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'crashed', exitCode: 18 }, false), true);
});

test('GPU STATUS_BREAKPOINT crash loop triggers compatibility relaunch', () => {
  assert.strictEqual(STATUS_BREAKPOINT, -2147483645);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'crashed', exitCode: -2147483645 }, false), true);
});

test('renderer launch-failed triggers compatibility relaunch', () => {
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'Renderer', reason: 'launch-failed', exitCode: 18 }, false), true);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ reason: 'launch-failed', exitCode: 18 }, false), true);
});

test('ordinary crashes and kills do not trigger compatibility relaunch', () => {
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'crashed', exitCode: -1073741819 }, false), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'killed', exitCode: 1 }, false), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'Renderer', reason: 'crashed', exitCode: 139 }, false), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'Utility', reason: 'clean-exit', exitCode: 0 }, false), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'Renderer', reason: 'oom', exitCode: 9 }, false), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox(null, false), false);
});

test('never relaunches again when --no-sandbox is already active', () => {
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'launch-failed', exitCode: 18 }, true), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'GPU', reason: 'crashed', exitCode: -2147483645 }, true), false);
  assert.strictEqual(shouldRelaunchWithoutSandbox({ type: 'Renderer', reason: 'launch-failed', exitCode: 18 }, true), false);
});
