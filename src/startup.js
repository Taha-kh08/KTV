'use strict';

// Decides when a failed Chromium child process should trigger one automatic
// relaunch with --no-sandbox (compatibility mode). Covers two Electron 45
// startup failures that otherwise end in a silent exit with no window:
// - elevated instances where the sandbox broker cannot launch the GPU or
//   renderer process (reason "launch-failed" / exit code 18, electron#49167)
// - Windows machines with Indirect Display Driver adapters where the GPU
//   process crash-loops with STATUS_BREAKPOINT (-2147483645 / 0x80000003,
//   electron#54552)
const STATUS_BREAKPOINT = -2147483645;

function shouldRelaunchWithoutSandbox(info, alreadyNoSandbox) {
  if (alreadyNoSandbox || !info) return false;
  const type = String(info.type || '');
  const reason = String(info.reason || '');
  const code = Number(info.exitCode);
  if (type === 'GPU') {
    if (reason === 'launch-failed') return true;
    if (code === 18 || code === STATUS_BREAKPOINT) return true;
    return false;
  }
  return reason === 'launch-failed';
}

module.exports = { shouldRelaunchWithoutSandbox, STATUS_BREAKPOINT };
