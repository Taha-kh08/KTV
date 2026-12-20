'use strict';

// Native resize check using the real main process and an isolated profile.
const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ktg-window-'));
fs.writeFileSync(path.join(work, 'store.json'), JSON.stringify({
  settings: { autoProxy: false, rpcEnabled: false, closeToTray: false, animations: false }
}));
process.argv.push(`--tahavpn-userdata=${work}`);

const deadline = setTimeout(() => {
  process.stderr.write('Native window did not finish loading\n');
  app.exit(1);
}, 15000);
app.once('browser-window-created', (_event, win) => {
  win.hide();
  win.webContents.once('did-finish-load', async () => {
    try {
      assert.ok(win.isResizable(), 'real KTG window permits resizing');
      assert.deepEqual(win.getMinimumSize(), [480, 600]);
      for (const [width, height] of [[480, 600], [800, 640], [1024, 720]]) {
        win.setSize(width, height);
        assert.deepEqual(win.getSize(), [width, height]);
        process.stdout.write(JSON.stringify({ size: win.getSize(), content: win.getContentSize() }) + '\n');
      }
      win.setSize(320, 240);
      const [width, height] = win.getSize();
      assert.ok(width >= 480 && height >= 600, 'minimum is enforced');
      process.stdout.write('PASS native resizing and minimum window size\n');
      clearTimeout(deadline);
      app.exit(0);
    } catch (error) {
      process.stderr.write(error.stack + '\n');
      clearTimeout(deadline);
      app.exit(1);
    }
  });
});
require('../main');
