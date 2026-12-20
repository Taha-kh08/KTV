'use strict';

// Run with electron tests/dial-ui.js. Uses an isolated renderer and no VPN.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1024, height: 640,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, offscreen: true } });
  win.webContents.setFrameRate(60);
  win.webContents.on('paint', () => {});
  try {
    await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    const results = await win.webContents.executeJavaScript(`(async () => {
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('#splash')?.remove();
      document.documentElement.dataset.motion = 'force';
      const results = [];
      const check = (name, ok, detail) => results.push({ name, ok, detail });
      for (const lang of ['en', 'fa']) {
        state.settings.lang = lang;
        state.profiles = [{ id: 'long', name: 'VeryLongServerName'.repeat(16), server: 'long-hostname.example.com', server_port: 443 }];
        state.selectedId = 'long';
        applyLang();
        const meta = document.querySelector('#profile-meta');
        const info = document.querySelector('.hero-info').getBoundingClientRect();
        const box = meta.getBoundingClientRect();
        const button = document.querySelector('#connect-btn').getBoundingClientRect();
        check(lang + ' long name fits', meta.scrollWidth <= meta.clientWidth + 1 && box.left >= info.left - 1 && box.right <= info.right + 1,
          { width: box.width, scrollWidth: meta.scrollWidth, clientWidth: meta.clientWidth });
        check(lang + ' name avoids dial', box.right <= button.left || box.left >= button.right, {});
      }
      const btn = document.querySelector('#connect-btn');
      state.status = 'connecting'; renderStatus();
      await new Promise(r => setTimeout(r, 800));
      const dial = btn.getAnimations().find(a => a.animationName === 'dial-turn');
      check('dial animation exists', !!dial, {});
      if (dial) {
        dial.pause(); dial.currentTime = 0;
        const start = parseFloat(getComputedStyle(btn).getPropertyValue('--dial-angle'));
        dial.currentTime = dial.effect.getTiming().duration * 0.999;
        const end = parseFloat(getComputedStyle(btn).getPropertyValue('--dial-angle'));
        check('rotation loops through a full turn', Math.abs(end - start - 359.64) < 0.1, { start, end });
        dial.play();
        const fast = dial.playbackRate;
        check('connecting reaches accelerated speed', Math.abs(fast - 4) < 0.01, { fast });
        await new Promise(r => setTimeout(r, 750));
        const before = dial.currentTime;
        state.status = 'connected'; renderStatus();
        const after = dial.currentTime;
        await new Promise(r => setTimeout(r, 850));
        const activeDials = btn.getAnimations({ subtree: true }).filter(a => a.animationName === 'dial-turn');
        const slow = activeDials.find(a => a.playState === 'running')?.playbackRate;
        check('connection slows within ramp duration', slow !== undefined && Math.abs(slow - 0.8) < 0.001,
          { fast, slow });
        check('connection preserves animation phase', Math.abs(after - before) < 100, { before, after });
        dial.pause(); dial.currentTime = 0;
        const bg1 = getComputedStyle(btn).backgroundImage;
        dial.currentTime = dial.effect.getTiming().duration / 4;
        const bg2 = getComputedStyle(btn).backgroundImage;
        check('connected dial continues animating', bg1 !== bg2, {});
        dial.play();
      }
      const pulse = btn.getAnimations({ subtree: true }).find(a => a.animationName === 'ring-pulse');
      if (pulse) {
        const frames = pulse.effect.getKeyframes();
        check('pulse loop has matching endpoints', frames[0].transform === frames.at(-1).transform && frames[0].opacity === frames.at(-1).opacity, frames);
      }
      return results;
    })()`);
    for (const result of results) {
      process.stdout.write(JSON.stringify(result) + '\n');
    }
    assert.ok(results.every((r) => r.ok), 'renderer regressions failed');
    win.destroy();
    app.exit(0);
  } catch (error) {
    process.stderr.write(error.stack + '\n');
    win.destroy();
    app.exit(1);
  }
});
