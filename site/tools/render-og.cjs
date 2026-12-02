// Renders tools/og.html to img/og-image.png (1200x630). Needs Playwright + Chromium.
// Run from site/: node tools/render-og.cjs
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'og.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(__dirname, '..', 'img', 'og-image.png') });
  await browser.close();
  console.log('Wrote img/og-image.png');
})();
