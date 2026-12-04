'use strict';

// Debug helper: list elements wider than the viewport at a given width/scale.
//   node tests/overflow-debug.js [width] [scale]

async function main() {
  const width = parseInt(process.argv[2] || '280', 10);
  const scale = Number(process.argv[3] || '1.25');
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.goto('file:///D:/code%20app%20taha/vpn/renderer/index.html', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: `html{font-size:${16 * scale}px}` });
  const rows = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    for (const el of document.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.width > vw + 1) {
        out.push({
          tag: el.tagName.toLowerCase(),
          cls: String(el.className).slice(0, 40),
          id: el.id || '',
          text: (el.textContent || '').trim().slice(0, 30),
          w: Math.round(r.width),
          right: Math.round(r.right),
          vw
        });
      }
    }
    return out.slice(0, 25);
  });
  for (const r of rows) {
    console.log(`${r.tag}.${r.cls}#${r.id} w=${r.w} right=${r.right} vw=${r.vw} text="${r.text}"`);
  }
  await browser.close();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
