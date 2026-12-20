'use strict';

// Real renderer checks; networking and IPC are covered by the local app harness.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1024, height: 720,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', ({ message }) => {
    if (/Uncaught|ReferenceError/.test(message)) errors.push(message);
  });
  try {
    await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    const checks = await win.webContents.executeJavaScript(`(async () => {
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('#splash')?.remove();
      const results = [];
      const check = (name, ok, detail = {}) => results.push({ name, ok, detail });
      state.settings.lang = 'en'; applyLang();
      const stats = document.querySelector('#stats');
      const rate = () => document.querySelector('#stat-up').textContent;
      state.status = 'connected'; state.trafficSupported = true; renderStatus();
      check('no sample is waiting, not live zero', stats.dataset.feed === 'waiting' && rate() === '—');
      check('sample handler exists', typeof receiveTraffic === 'function');
      if (typeof receiveTraffic === 'function') {
        receiveTraffic({ up: 65536, down: 2097152, sessionUsage: { up: 3145728, down: 5242880 } });
        check('actual rates are prominent and live', stats.dataset.feed === 'live' && rate() === '64.0 KB/s'
          && document.querySelector('#stat-down').textContent === '2.0 MB/s'
          && parseFloat(getComputedStyle(document.querySelector('#stat-down')).fontSize) >= 22);
        const usageText = direction => document.querySelector('#session-' + direction)?.textContent.trim();
        const firstUsage = { up: usageText('up'), down: usageText('down') };
        check('authoritative usage is shown separately from live rates',
          /^3(?:\\.0+)? MB$/.test(firstUsage.up || '') && /^5(?:\\.0+)? MB$/.test(firstUsage.down || ''), firstUsage);
        for (const direction of ['up', 'down']) {
          const usage = document.querySelector('#session-' + direction);
          const live = document.querySelector('#stat-' + direction);
          check(direction + ' cumulative usage sits beneath its matching rate', !!usage
            && usage.closest('[data-direction]') === live.closest('[data-direction]')
            && usage.getBoundingClientRect().top >= live.getBoundingClientRect().bottom - 1
            && getComputedStyle(usage).direction === 'ltr');
        }
        receiveTraffic({ up: 65536, down: 2097152, sessionUsage: { up: 3145728, down: 5242880 } });
        check('constant rates do not collapse to zero', rate() === '64.0 KB/s');
        check('repeated cumulative samples never double count', usageText('up') === firstUsage.up
          && usageText('down') === firstUsage.down);
        await new Promise(resolve => setTimeout(resolve, 1100));
        renderTraffic();
        check('renderer clock does not integrate live rates into usage', usageText('up') === firstUsage.up
          && usageText('down') === firstUsage.down);
        receiveTraffic({ up: 0, down: 0 });
        check('rate-only idle sample preserves authoritative usage', usageText('up') === firstUsage.up
          && usageText('down') === firstUsage.down);
        receiveTraffic({ up: 0, down: 0, sessionUsage: { up: -1, down: Infinity } });
        check('invalid cumulative usage never reaches readouts', usageText('up') === firstUsage.up
          && usageText('down') === firstUsage.down);
        check('received zero stays live and idle', stats.dataset.feed === 'idle' && rate() === '0 B/s');
        receiveTraffic({ up: Infinity, down: NaN });
        check('nonfinite samples never reach the readout', rate() === '0 B/s' && stats.dataset.feed === 'idle');
        state.trafficUpdatedAt = performance.now() - 7000; renderTraffic();
        check('stale feed clears stale rates', stats.dataset.feed === 'stale' && rate() === '—');
        receiveTraffic({ up: 1024, down: 1024 });
        check('resumed stream recovers', stats.dataset.feed === 'live' && rate() === '1.0 KB/s');
        const traceNodes = ['up', 'down'].map(direction => [...document.querySelector('#trace-' + direction).children]);
        for (let i = 0; i < 45; i++) receiveTraffic({ up: i * 1024, down: i * 2048 });
        check('trace nodes retain DOM identity across samples', ['up', 'down'].every((direction, index) => {
          const current = [...document.querySelector('#trace-' + direction).children];
          return current.length === traceNodes[index].length && current.every((node, i) => node === traceNodes[index][i]);
        }));
        const trace = document.querySelector('#trace-up');
        check('history stays bounded and reflects data', trace && trace.children.length <= 24 && trace.children.length > 1);
        state.status = 'disconnected'; renderStatus();
        check('disconnect preserves session usage', usageText('up') === firstUsage.up && usageText('down') === firstUsage.down);
        check('disconnect clears values and history', stats.dataset.feed === 'disconnected' && rate() === '—'
          && !document.querySelector('#trace-up')?.children.length);
        receiveTraffic({ up: 999999, down: 999999, sessionUsage: { up: 99999999, down: 99999999 } });
        check('late disconnected sample cannot alter usage', usageText('up') === firstUsage.up && usageText('down') === firstUsage.down);
        check('late disconnected sample is ignored', rate() === '—');
        state.status = 'connecting'; renderStatus();
        check('new Connect clears usage before any traffic arrives', usageText('up') === '0 B' && usageText('down') === '0 B');
        check('connecting has its own feed state', stats.dataset.feed === 'connecting');
        state.status = 'connected'; renderStatus();
        for (const [bytes, unit] of [[0, 'B'], [1023, 'B'], [1024, 'KB'], [1048576, 'MB'], [1073741824, 'GB'], [1099511627776, 'TB']]) {
          receiveTraffic({ up: 0, down: 0, sessionUsage: { up: bytes, down: bytes } });
          check('cumulative bytes format boundary ' + bytes, ['up', 'down'].every(direction => {
            const text = usageText(direction) || '';
            return text.endsWith(' ' + unit) && !text.includes('/s') && Number.isFinite(parseFloat(text))
              && parseFloat(text) === (bytes < 1024 ? bytes : 1);
          }), { up: usageText('up'), down: usageText('down') });
        }
        state.status = 'connecting'; renderStatus(); state.status = 'connected'; renderStatus();
        check('reconnect waits for a fresh sample', stats.dataset.feed === 'waiting');
        state.trafficSupported = false; renderStatus();
        check('unsupported engine is explicit', stats.dataset.feed === 'unavailable' && rate() === '—');
        state.settings.tunEngine = 'xray'; state.trafficSupported = true; renderStatus();
        check('feed capability follows running core, not saved engine preference', stats.dataset.feed === 'waiting');
      }
      state.settings.tunEngine = 'singbox';
      state.profiles = [{ id: 'long', name: 'Frankfurt · Fast connection for streaming and everyday browsing',
        server: 'long-hostname.example.com', server_port: 443 }];
      state.selectedId = 'long';
      for (const lang of ['en', 'fa']) {
        state.settings.lang = lang; applyLang();
        const meta = document.querySelector('#profile-meta');
        const box = meta.getBoundingClientRect();
        const dial = document.querySelector('#connect-btn').getBoundingClientRect();
        check(lang + ' server block has room', box.height >= 82 && box.width >= 250, { width: box.width, height: box.height });
        check(lang + ' server avoids dial', box.right <= dial.left || box.left >= dial.right || box.bottom <= dial.top);
        check(lang + ' server fits', meta.scrollWidth <= meta.clientWidth + 1);
        check(lang + ' traffic guidance is translated', !!document.querySelector('#traffic-hint')?.textContent
          && !document.querySelector('#traffic-hint').textContent.startsWith('stats.'));
      }
      state.settings.lang = 'en'; applyLang();
      state.trafficSupported = true; state.status = 'connected'; renderStatus();
      if (typeof receiveTraffic === 'function') {
        for (const down of [0, 4000, 10000, 100000, 90000, 50000, 800000, 2097152]) receiveTraffic({ up: 65536, down });
      }
      return results;
    })()`);
    await win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
    });
    const reduced = await win.webContents.executeJavaScript(`(() => {
      state.settings.animations = true; renderSettings();
      const elements = [...document.querySelectorAll('.traffic-trace > span, #stats .stat-icon svg')];
      return { name: 'explicit Animations on overrides OS reduced motion without hiding rates',
        ok: document.documentElement.dataset.motion === 'force'
          && elements.some(el => getComputedStyle(el).animationName !== 'none'
            && parseFloat(getComputedStyle(el).animationDuration) >= 0.02)
          && document.querySelector('#stat-up').getBoundingClientRect().height > 0 };
    })()`);
    checks.push(reduced);
    await win.webContents.executeJavaScript(`state.settings.animations = false; renderSettings()`);
    const motionOff = await win.webContents.executeJavaScript(`(() => ({
      name: 'app motion switch stops traffic animation and transitions',
      ok: document.documentElement.dataset.motion === 'off'
        && [...document.querySelectorAll('.traffic-trace > span, #stats .stat-icon svg')].every(el => {
          const style = getComputedStyle(el);
          return (style.animationName === 'none' || parseFloat(style.animationDuration) < 0.02)
            && style.transitionDuration.split(',').every(duration => parseFloat(duration) < 0.02);
        })
    }))()`);
    checks.push(motionOff);
    for (const check of checks) process.stdout.write(JSON.stringify(check) + '\n');
    for (const [width, height] of [[480, 600], [640, 600], [800, 640], [1024, 720], [1440, 900]]) {
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: false
      });
      for (const lang of ['en', 'fa']) {
        for (const view of ['home', 'import', 'apps', 'settings', 'logs']) {
          const fit = await win.webContents.executeJavaScript(`(async () => {
            state.settings.lang = '${lang}'; applyLang(); selectView('${view}');
            await new Promise(resolve => setTimeout(resolve, 40));
            const visible = el => !!el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
            const containers = [...document.querySelectorAll('#content, #main, .view:not([hidden]), .view:not([hidden]) .panel, #stats, .segmented, .tabs, .setting-row, .server-list')].filter(visible);
            const overflow = containers.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => ({
              element: el.id || el.className, client: el.clientWidth, scroll: el.scrollWidth
            }));
            // Hero backgrounds intentionally extend past the clipped card. Measure its real content,
            // since scrollWidth includes those decorative pseudo-elements even when content fits.
            const clippedHeroContent = [...document.querySelectorAll('.hero > *')].filter(visible).filter(el => {
              const child = el.getBoundingClientRect();
              const card = el.closest('.hero').getBoundingClientRect();
              return child.left < card.left - 1 || child.right > card.right + 1;
            }).map(el => el.className);
            const usageFits = '${view}' !== 'home' || ['up', 'down'].every(direction => {
              const usage = document.querySelector('#session-' + direction);
              const live = document.querySelector('#stat-' + direction);
              return !!usage && getComputedStyle(usage).direction === 'ltr'
                && usage.getBoundingClientRect().top >= live.getBoundingClientRect().bottom - 1
                && usage.scrollWidth <= usage.clientWidth + 1;
            });
            const traffic = document.querySelector('#stats');
            const trafficFitsVertically = '${view}' !== 'home' || traffic.scrollHeight <= traffic.clientHeight + 1;
            const cardsDoNotOverlap = '${view}' !== 'home' || (() => {
              const box = selector => document.querySelector(selector).getBoundingClientRect();
              return box('.hero').bottom <= box('#stats').top + 1
                && box('#stats').bottom <= box('.home-servers').top + 1
                && box('#stats').bottom <= box('.warp-panel').top + 1;
            })();
            const missingIcons = [...document.querySelectorAll('[data-icon]')].filter(visible).filter(el => {
              const svg = el.querySelector('svg');
              return !svg || !svg.querySelector('path, line, polyline, polygon, rect, circle, ellipse')
                || svg.getBoundingClientRect().width < 8 || svg.getBoundingClientRect().height < 8;
            }).map(el => el.dataset.icon);
            const controls = [...document.querySelectorAll('.titlebar-controls button')];
            return { name: 'responsive ${lang} ${view} ${width}x${height}',
              ok: innerWidth === ${width} && innerHeight === ${height}
                && document.documentElement.scrollWidth <= innerWidth + 1
                && overflow.length === 0 && clippedHeroContent.length === 0 && missingIcons.length === 0 && usageFits && trafficFitsVertically && cardsDoNotOverlap
                && controls.every(el => el.querySelector('svg') && !el.textContent.trim()),
              detail: { width: innerWidth, height: innerHeight, overflow, clippedHeroContent, missingIcons, usageFits, trafficFitsVertically, cardsDoNotOverlap } };
          })()`);
          checks.push(fit);
          process.stdout.write(JSON.stringify(fit) + '\n');
        }
      }
    }
    await win.webContents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
    win.webContents.debugger.detach();
    win.setContentSize(1024, 720);
    await win.webContents.executeJavaScript(`selectView('home')`);
    if (process.env.KTG_SCREENSHOT_DIR) {
      for (const lang of ['en', 'fa']) {
        await win.webContents.executeJavaScript(`state.settings.lang = '${lang}'; applyLang();
          receiveTraffic({ up: 65536, down: 2097152, sessionUsage: { up: 3145728, down: 5242880 } }); new Promise(r => setTimeout(r, 150));`);
        fs.writeFileSync(path.join(process.env.KTG_SCREENSHOT_DIR, 'ktg-home-' + lang + '.png'), (await win.webContents.capturePage()).toPNG());
      }
    }
    assert.deepEqual(errors, [], 'renderer errors');
    assert.ok(checks.every(r => r.ok), 'traffic UI regressions failed');
    win.destroy(); app.exit(0);
  } catch (error) {
    process.stderr.write(error.stack + '\n');
    win.destroy(); app.exit(1);
  }
});
