/**
 * 端到端冒烟测试(驱动系统 Chrome,软件渲染 WebGL2)
 * 运行:tsx e2e/e2e.ts
 * 验证:WebGL2 上下文、IndexedDB 五张种子琴、推演确定性、时间轴、截图、比对照片、报告自检。
 */
import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP_URL = 'http://localhost:4317/';
const OUT = new URL('./shots/', import.meta.url).pathname.slice(1).replace(/^\/([A-Za-z]:)/, '$1');
import { mkdirSync } from 'node:fs';
mkdirSync(OUT, { recursive: true });

const logs: string[] = [];
const errors: string[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function clickByText(page: puppeteer.Page, tag: string, text: string) {
  const handle = await page.evaluateHandle(
    ({ tag, text }) => Array.from(document.querySelectorAll(tag)).find((el) => (el.textContent || '').includes(text)),
    { tag, text },
  );
  const el = handle.asElement();
  if (!el) throw new Error(`找不到 <${tag}> 文本含「${text}」`);
  await el.click();
  return el;
}

async function selectByText(page: puppeteer.Page, text: string) {
  await page.evaluate((text) => {
    const sel = document.querySelector('header select') as HTMLSelectElement;
    const opt = Array.from(sel.options).find((o) => o.textContent!.includes(text));
    if (!opt) throw new Error('下拉无选项 ' + text);
    sel.value = opt.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, text);
}

async function canvasInfo(page: puppeteer.Page) {
  return page.evaluate(() => {
    const c = document.querySelector('.canvas-wrap canvas') as HTMLCanvasElement | null;
    if (!c) return null;
    const gl = c.getContext('webgl2');
    const url = c.toDataURL('image/png');
    // 采样像素多样性,确认不是纯清屏色
    const probe = document.createElement('canvas');
    probe.width = 64; probe.height = 64;
    const p = probe.getContext('2d')!;
    p.drawImage(c, 0, 0, 64, 64);
    const d = p.getImageData(0, 0, 64, 64).data;
    const colors = new Set<string>();
    for (let i = 0; i < d.length; i += 4) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return { webgl2: !!gl, w: c.width, h: c.height, dataUrlBytes: url.length, uniqueColors: colors.size };
  });
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,1000'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 1000 });
  page.on('console', (m) => { logs.push(`[${m.type()}] ${m.text()}`); if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

  await page.goto(APP_URL, { waitUntil: 'networkidle0' });
  await sleep(800);

  // 1. 基础环境
  const title = await page.title();
  assert(title.includes('古琴'), '标题含古琴: ' + title);
  const webgl2 = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  assert(webgl2, '浏览器支持 WebGL2');
  const navCount = await page.$$eval('.nav button', (els) => els.length);
  assert(navCount === 6, `6 个导航,实际 ${navCount}`);

  // 2. IndexedDB 五张种子琴
  await sleep(500);
  const rowCount = await page.$$eval('table tbody tr', (els) => els.length);
  assert(rowCount === 5, `五张种子琴,实际 ${rowCount}`);
  log(`✓ 种子琴 ${rowCount} 张已入 IndexedDB`);

  // 3. 琴体建模页:WebGL 真实渲染
  await clickByText(page, 'button', '琴体建模');
  await sleep(1000);
  const bodyInfo = await canvasInfo(page);
  assert(bodyInfo && bodyInfo.webgl2 && bodyInfo.uniqueColors > 15, `琴体渲染有内容: ${JSON.stringify(bodyInfo)}`);
  await page.screenshot({ path: `${OUT}01-body.png` });
  log('✓ 琴体 WebGL2 渲染正常,色彩数 ' + bodyInfo!.uniqueColors);

  // 4. 老化推演:跑 100 年
  await clickByText(page, 'button', '老化推演');
  await sleep(400);
  await clickByText(page, 'button', '运行');
  await page.waitForFunction(() => document.body.textContent!.includes('上次推演耗时'), { timeout: 20000 });
  const perfText = await page.evaluate(() => {
    const m = document.body.textContent!.match(/上次推演耗时\s*([\d.]+)\s*ms/);
    return m ? Number(m[1]) : -1;
  });
  assert(perfText >= 0 && perfText < 10000, `推演 <10s,实际 ${perfText}ms`);
  log(`✓ 100 年推演耗时 ${perfText} ms`);

  // 时间轴拖到第 100 年
  await page.evaluate(() => {
    const r = document.querySelector('.timeline input[type=range]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(r, r.max);
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(400);
  const crackInfo = await canvasInfo(page);
  assert(crackInfo && crackInfo.uniqueColors > 100, `裂纹渲染色彩丰富: ${crackInfo?.uniqueColors}`);
  await page.screenshot({ path: `${OUT}02-aging-year100.png` });

  // 一致性自检
  await clickByText(page, 'button', '一致性自检');
  await page.waitForFunction(() => document.body.textContent!.includes('一致性通过'), { timeout: 10000 });
  log('✓ 页面内一致性自检通过');

  // 5. 切换到老琴,比对页应有照片
  await selectByText(page, '松石间意');
  await sleep(600);
  await clickByText(page, 'button', '断纹比对');
  await sleep(1200);
  const imgInfo = await page.evaluate(() => {
    const img = document.querySelector('.compare-cell img') as HTMLImageElement | null;
    return img ? { ok: img.complete && img.naturalWidth > 0, w: img.naturalWidth } : null;
  });
  assert(imgInfo && imgInfo.ok, `老琴照片已加载: ${JSON.stringify(imgInfo)}`);
  await page.screenshot({ path: `${OUT}03-compare.png` });
  log('✓ 老琴照片与推演并排比对正常');

  // 6. 报告页:分布图 + 自检
  await clickByText(page, 'button', '报告导出');
  await sleep(800);
  const heatOk = await page.evaluate(() => {
    const img = Array.from(document.querySelectorAll('img')).find((i) => (i as HTMLImageElement).naturalWidth === 256) as HTMLImageElement | undefined;
    return !!(img && img.complete);
  });
  assert(heatOk, '断纹分布热力图渲染');
  await clickByText(page, 'button', '运行自检');
  await page.waitForFunction(() => document.body.textContent!.includes('逐点完全一致'), { timeout: 15000 });
  await page.screenshot({ path: `${OUT}04-report.png` });
  log('✓ 报告页分布图与确定性自检正常');

  // 7. 漆灰页可打开
  await clickByText(page, 'button', '漆灰配方');
  await sleep(500);
  const layerInputs = await page.$$eval('input[type=number]', (els) => els.length);
  assert(layerInputs >= 4, `漆灰层输入项存在:${layerInputs}`);

  if (errors.length) {
    console.log('--- 控制台错误 ---');
    console.log(errors.join('\n'));
    process.exit(1);
  }
  console.log('\n全部 E2E 断言通过 ✓');
  console.log('截图输出目录:', OUT);
} catch (e) {
  console.error('E2E 失败:', e);
  console.log('\n控制台日志:\n' + logs.slice(-20).join('\n'));
  process.exit(1);
} finally {
  await browser.close();
}

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error('断言失败: ' + msg);
  console.log('  - ' + msg);
}
function log(m: string) { console.log(m); }
