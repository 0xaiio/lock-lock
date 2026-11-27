/**
 * 用真实浏览器（本机 Edge）跑一遍关键交互，截图并报告控制台错误。
 * 用法：先 npm run dev，再 npm run verify:ui
 * 产出：.shots/verify-*.png
 */
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = resolve(root, '.shots');
const url = process.env.APP_URL ?? 'http://localhost:5173/';
const edge =
  process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

await mkdir(shots, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: edge,
  headless: true,
  args: ['--disable-gpu', '--hide-scrollbars'],
});

const errors = [];
const page = await browser.newPage();
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(String(error)));

await page.setViewport({ width: 1440, height: 1200, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle0' });

const digits = () =>
  page.$$eval('.drum', (nodes) => nodes.map((node) => node.getAttribute('aria-valuenow')));
const answer = () => page.$eval('.io__code--answer', (node) => node.textContent?.trim());

const initial = await digits();
await page.screenshot({ path: resolve(shots, 'verify-1-initial.png') });

// 1) 向上拖动第 1 位，应当向前走 D 格（1 + 3 = 4）
const drum = await page.$('.drum');
const box = await drum.boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let step = 1; step <= 4; step += 1) {
  await page.mouse.move(cx, cy - step * 8);
  await new Promise((resolveStep) => setTimeout(resolveStep, 16));
}
await page.mouse.up();
await new Promise((resolveWait) => setTimeout(resolveWait, 120));
const afterDrag = await digits();

// 2) 点下半边应当向后拨一次（4 -> 1）
await page.mouse.click(cx, cy + box.height * 0.4);
await new Promise((resolveWait) => setTimeout(resolveWait, 120));
const afterClick = await digits();

// 3) 撤销两步，回到初始密码
for (let i = 0; i < 2; i += 1) {
  await page.click('button.btn:not(.btn--primary)');
  await new Promise((resolveWait) => setTimeout(resolveWait, 60));
}
const afterUndo = await digits();

// 4) 单步：切到单步模式，先确认轨道在位，再下一步 / 上一步各点一次
async function clickText(selector, text) {
  const handles = await page.$$(selector);
  for (const handle of handles) {
    const content = await handle.evaluate(
      (node) => node.getAttribute('aria-label')?.trim() ?? node.textContent?.trim() ?? '',
    );
    if (content === text) {
      await handle.click();
      return;
    }
  }
  throw new Error(`找不到按钮：${text}`);
}

await clickText('.seg__btn', '单步');
await new Promise((resolveWait) => setTimeout(resolveWait, 120));
const ringBefore = await page.$eval('.demo__orbit .ring', (el) => ({
  size: el.getAttribute('data-orbit-size'),
  source: el.querySelector('.ring__node.is-source')?.textContent ?? null,
  target: el.querySelector('.ring__node.is-target')?.textContent ?? null,
}));
await clickText('button', '下一步 →');
await new Promise((resolveWait) => setTimeout(resolveWait, 220));
const afterStep = await digits();
const orbitText = await page.$eval('.demo__orbit', (node) =>
  (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
);
const ringInfo = await page.evaluate(() => {
  const ring = document.querySelector('.demo__orbit .ring');
  return {
    size: ring?.getAttribute('data-orbit-size') ?? null,
    source: ring?.querySelector('.ring__node.is-source text')?.textContent ?? null,
    target: ring?.querySelector('.ring__node.is-target text')?.textContent ?? null,
    arcs: ring?.querySelectorAll('.ring__path').length ?? 0,
    arrows: ring?.querySelectorAll('.ring__arrow').length ?? 0,
  };
});
await page.screenshot({ path: resolve(shots, 'verify-4-step.png') });
await clickText('button', '上一步');
const afterStepBack = await digits();
await clickText('button', '退出演示');
await new Promise((resolveWait) => setTimeout(resolveWait, 120));

// 5) 自动演示：切回自动模式，把每步间隔改成 0.5 秒，中途和结束各截一张
await clickText('.seg__btn', '自动');
const rateInput = await page.$('input[aria-label="每步间隔（秒）"]');
await rateInput.click({ clickCount: 3 });
await page.keyboard.down('Control');
await page.keyboard.press('KeyA');
await page.keyboard.up('Control');
await rateInput.type('0.5');
await page.keyboard.press('Tab');
await new Promise((resolveWait) => setTimeout(resolveWait, 200));
const rateValue = await rateInput.evaluate((node) => node.value);
await clickText('button', '开始演示');
await new Promise((resolveWait) => setTimeout(resolveWait, 1000));
const midDemo = await digits();
await page.screenshot({ path: resolve(shots, 'verify-2-mid-demo.png') });
await page.waitForFunction(() => document.querySelectorAll('.lock.is-open').length > 0, {
  timeout: 15000,
});
const finalDigits = await digits();
const finalAnswer = await answer();
const verdict = await page.$eval('.lock__verdict', (node) => node.textContent?.trim());
await page.screenshot({ path: resolve(shots, 'verify-3-open.png') });

// 6) 整页
await page.screenshot({ path: resolve(shots, 'verify-5-full.png'), fullPage: true });

// 7) 用例台：粘贴输入载入
await clickText('.cases-area__bar .seg__btn', '粘贴输入');
await page.click('.cases-area__textarea');
await page.keyboard.down('Control');
await page.keyboard.press('KeyA');
await page.keyboard.up('Control');
await page.keyboard.type('2 4 2\n1 4', { delay: 5 });
await new Promise((resolveWait) => setTimeout(resolveWait, 150));
await clickText('button', '应用到锁上');
await new Promise((resolveWait) => setTimeout(resolveWait, 250));
const loadedDigits = await digits();
const loadedAnswer = await answer();
await page.screenshot({ path: resolve(shots, 'verify-6-loaded.png') });

// 8) 自定义程序：先回到题面样例（可解），再编译模板、跑当前串，并切到「我的程序」演示
await clickText('button', '样例一');
await new Promise((resolveWait) => setTimeout(resolveWait, 250));
const labReady = await page.evaluate(() => document.querySelector('.lab__status--ok') !== null);
let labCompile = null;
let labCompare = null;
let customSource = null;
if (labReady) {
  // 自定义程序默认收起，先点开
  await page.click('.lab__toggle');
  await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  await clickText('.lab .link-btn', '载入模板');
  await clickText('.lab .btn', '编译');
  await page.waitForFunction(
    () => document.querySelector('.lab__diag')?.textContent?.includes('编译通过') === true,
    { timeout: 30000 },
  );
  labCompile = await page.$eval(
    '.lab__diag',
    (node) => node.textContent?.trim().slice(0, 60) ?? '',
  );
  await clickText('.lab__actions .btn', '用当前串跑');
  await page.waitForFunction(() => document.querySelector('.lab__summary') !== null, {
    timeout: 30000,
  });
  labCompare = await page.evaluate(() => ({
    badge: document.querySelector('.lab__badge')?.textContent?.trim() ?? null,
    steps: document.querySelectorAll('.lab__steps tbody tr').length,
  }));
  await page.screenshot({ path: resolve(shots, 'verify-7-lab.png') });
  await clickText('.lab__compare-actions .btn', '用我的路径演示');
  await new Promise((resolveWait) => setTimeout(resolveWait, 300));
  customSource = await page.evaluate(
    () => document.querySelector('.demo__switch-state')?.textContent?.trim() ?? null,
  );
}

console.log(
  JSON.stringify(
    {
      initial,
      afterDrag,
      afterClick,
      afterUndo,
      midDemo,
      afterStep,
      orbitText,
      ringBefore,
      ringInfo,
      rateValue,
      afterStepBack,
      loadedDigits,
      loadedAnswer,
      finalDigits,
      finalAnswer,
      verdict,
      labReady,
      labCompile,
      labCompare,
      customSource,
      consoleErrors: errors,
    },
    null,
    2,
  ),
);

await browser.close();
