// Ad-hoc: dump app state over CDP without touching anything.
'use strict';
async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  const st = await page.evaluate(() => window.vpn.getState());
  console.log(JSON.stringify({
    version: st.version,
    status: st.status,
    profiles: st.profiles.map((p) => ({ id: p.id, type: p.type, name: p.name, isWarp: !!p.isWarp })),
    selectedId: st.selectedId,
    warp: st.warp,
    settings: st.settings
  }, null, 2));
  await browser.close();
}
main().catch((e) => { console.error('dump failed:', e.message); process.exit(1); });
