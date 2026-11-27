import puppeteer from 'puppeteer-core';

const edge =
  process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const url = process.env.APP_URL ?? 'http://localhost:5173/?lab=remote';

const browser = await puppeteer.launch({
  executablePath: edge,
  headless: true,
  args: ['--disable-gpu', '--hide-scrollbars'],
});
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 160));
});
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));

await page.setViewport({ width: 1440, height: 3000, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise((r) => setTimeout(r, 600));

const clickText = async (selector, text) => {
  const handles = await page.$$(selector);
  for (const handle of handles) {
    const content = await handle.evaluate((n) =>
      (n.getAttribute('aria-label') ?? n.textContent ?? '').trim(),
    );
    if (content === text) {
      await handle.click();
      return;
    }
  }
  throw new Error('not found: ' + text);
};

await page.click('.lab__toggle');
await new Promise((r) => setTimeout(r, 250));
const status = await page.$eval('.lab__status', (n) => n.textContent.replace(/\s+/g, ' ').trim());

await clickText('.lab .link-btn', '载入模板');
await new Promise((r) => setTimeout(r, 150));
await clickText('.lab .btn', '编译');
await page.waitForFunction(
  () => {
    const diag = document.querySelector('.lab__diag');
    return diag !== null && /通过|失败/.test(diag.textContent ?? '');
  },
  { timeout: 30000 },
);
const compiled = await page.$eval('.lab__diag', (n) => ({
  text: n.textContent.replace(/\s+/g, ' ').trim(),
  bad: n.className.includes('--bad'),
}));

await clickText('.lab__actions .btn', '用当前串跑');
await page.waitForFunction(() => document.querySelector('.lab__summary') !== null, {
  timeout: 30000,
});
const compare = await page.evaluate(() => ({
  badge: document.querySelector('.lab__badge')?.textContent?.trim(),
  summary: document.querySelector('.lab__summary')?.textContent?.replace(/\s+/g, ' ').trim(),
  stats: [...document.querySelectorAll('.lab__stats dd')].map((n) => n.textContent.trim()),
}));

// 先验「按我的轨迹演示」，再跑 22 例批量：批量跑完对比区会切到最近一次结果。
await page.waitForFunction(
  () => document.querySelectorAll('.lab__compare-actions .btn').length > 0,
  { timeout: 30000 },
);
await clickText('.lab__compare-actions .btn', '用我的路径演示');
await new Promise((r) => setTimeout(r, 400));
const demo = await page.evaluate(() =>
  document.querySelector('.demo__switch-state')?.textContent?.trim(),
);

await clickText('.lab__actions .btn', '跑官方 22 例');
await page.waitForFunction(
  () => document.querySelectorAll('.lab__results tbody tr .badge').length >= 22,
  { timeout: 240000 },
);
const official = await page.$eval('.lab__results-head', (n) =>
  n.textContent.replace(/\s+/g, ' ').trim(),
);

const y = await page.evaluate(() => {
  const r = document.querySelector('.lab').getBoundingClientRect();
  return Math.round(r.top + window.scrollY);
});
await page.screenshot({
  path: '.shots/remote-lab.png',
  clip: { x: 120, y, width: 1220, height: 900 },
});

console.log(JSON.stringify({ status, compiled, compare, official, demo, errors }, null, 2));
await browser.close();
