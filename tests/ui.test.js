/* 记一笔 · 浏览器端到端测试（Playwright + 本机 Edge）
 *
 * 运行：
 *   $env:PLAYWRIGHT_PATH = "C:\path\to\node_modules\playwright"
 *   node tests/ui.test.js
 *
 * 会把各页面截图写到 screenshots/，方便随 README 一起提交。
 * 说明：测试直接打开 file://，与本项目「双击即可用」的使用方式一致。
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const pwPath = process.env.PLAYWRIGHT_PATH || 'playwright';
const pw = require(pwPath);

const ROOT = path.join(__dirname, '..');
const BASE = pathToFileURL(path.join(ROOT, 'index.html')).href;
const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log('Playwright: ' + pwPath);
  const browser = await pw.chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN'
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  const txt = async (sel) => (await page.textContent(sel)) || '';
  const recCount = () => page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('yibiji.v1') || '{"records":[]}').records.length; }
    catch (e) { return -1; }
  });
  const addEntry = async (text) => {
    await page.fill('#entry', text);
    await page.press('#entry', 'Enter');
    await sleep(800);
  };
  const shot = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(250);
    await page.screenshot({ path: path.join(SHOTS, name) });
  };
  const tab = async (name) => {
    await page.click('.tabbar [data-tab="' + name + '"]');
    await sleep(450);
  };

  /* -------------------------------------------------- 空账本 ---------------- */
  await page.goto(BASE);
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload();
  await page.waitForSelector('#view-home.is-active');
  await sleep(800);

  console.log('\n[1] 空账本');
  ok('初始支出为 0', (await txt('#heroExpense')).includes('0.00'), await txt('#heroExpense'));
  ok('空状态可见', (await txt('#todayList')).includes('今天还没有记账'));
  ok('提示设置预算', (await txt('#budgetLeft')).includes('设置预算'), await txt('#budgetLeft'));

  /* -------------------------------------------------- 预览 ---------------- */
  console.log('\n[2] 输入即解析');
  await page.fill('#entry', '午饭18，打车24');
  await sleep(200);
  ok('预览出现 2 个标签', (await page.$$('#preview .pv')).length === 2);
  ok('预览含合计', (await txt('#preview')).includes('42.00'), await txt('#preview'));
  await page.screenshot({ path: path.join(SHOTS, 'preview.png') });

  /* -------------------------------------------------- 新增 + 撤销 ---------------- */
  console.log('\n[3] 新增与撤销');
  await page.press('#entry', 'Enter');
  await sleep(900);
  ok('写入 2 笔', (await recCount()) === 2, await recCount());
  ok('本月支出 42.00', (await txt('#heroExpense')).includes('42.00'), await txt('#heroExpense'));
  ok('今日列表 2 条', (await page.$$('#todayList .rec')).length === 2);
  ok('出现撤销按钮', (await page.$('.toast.show .toast-act')) !== null);
  await page.click('.toast.show .toast-act');
  await sleep(500);
  ok('撤销后回到 0', (await recCount()) === 0, await recCount());

  /* -------------------------------------------------- 多笔 + 日期 ---------------- */
  console.log('\n[4] 多笔与日期识别');
  await addEntry('午饭18');
  await addEntry('昨天 奶茶12.5');
  ok('共 2 笔', (await recCount()) === 2);
  await tab('list');
  ok('明细 2 个日期分组', (await page.$$('#listBody .day')).length === 2);
  ok('合计 30.50', (await txt('#listSummary')).includes('30.50'), await txt('#listSummary'));

  /* -------------------------------------------------- 编辑 ---------------- */
  console.log('\n[5] 编辑记录');
  await page.click('#listBody .rec');
  await page.waitForSelector('#editForm');
  await page.fill('#eAmount', '20');
  await page.click('#editForm .btn-save');
  await sleep(600);
  ok('金额已更新', (await txt('#listSummary')).includes('32.50'), await txt('#listSummary'));

  /* -------------------------------------------------- 删除 + 撤销 ---------------- */
  console.log('\n[6] 删除与撤销');
  await page.click('#listBody .rec');
  await page.waitForSelector('#eDelete');
  await page.click('#eDelete');
  await sleep(500);
  ok('删除后剩 1 笔', (await recCount()) === 1, await recCount());
  await page.click('.toast.show .toast-act');
  await sleep(500);
  ok('撤销后恢复 2 笔', (await recCount()) === 2, await recCount());

  /* -------------------------------------------------- 收入 + 预算 ---------------- */
  console.log('\n[7] 收入与预算');
  await tab('home');
  await addEntry('+200 兼职');
  ok('收入 200.00', (await txt('#heroIncome')).includes('200.00'), await txt('#heroIncome'));
  await tab('me');
  await page.fill('#budgetInput', '1000');
  await page.click('#saveBudget');
  await sleep(400);
  await tab('home');
  ok('显示预算 1,000.00', (await txt('#budgetLeft')).includes('1,000.00'), await txt('#budgetLeft'));

  /* -------------------------------------------------- 问答 ---------------- */
  console.log('\n[8] 账本问答');
  await tab('stats');
  await page.fill('#qaInput', '这个月奶茶花了多少');
  await page.press('#qaInput', 'Enter');
  await sleep(500);
  ok('命中奶茶 12.50', (await txt('#qaAnswer')).includes('12.50'), await txt('#qaAnswer'));
  await page.fill('#qaInput', '还能花多少');
  await page.press('#qaInput', 'Enter');
  await sleep(400);
  ok('预算问答', (await txt('#qaAnswer')).includes('还能花'), await txt('#qaAnswer'));

  /* -------------------------------------------------- 持久化 ---------------- */
  console.log('\n[9] 刷新持久化');
  await page.reload();
  await sleep(900);
  ok('刷新后仍有 3 笔', (await recCount()) === 3, await recCount());

  /* -------------------------------------------------- 示例数据 + 截图 ---------------- */
  console.log('\n[10] 示例数据与截图');
  await page.goto(BASE + '?seed=1');
  await sleep(1300);
  ok('示例数据 24 笔', (await recCount()) === 24, await recCount());
  await shot('home.png');

  await tab('list');
  await shot('list.png');

  await tab('stats');
  await page.click('[data-qa="这个月吃饭花了多少"]');
  await sleep(600);
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.qa').offsetTop - 90));
  await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, 'qa.png') });
  await shot('stats.png');

  await tab('me');
  await shot('me.png');

  console.log('\n[10.5] 明细筛选与月份切换');
  await tab('list');
  await page.fill('#listSearch', '奶茶');
  await sleep(350);
  ok('搜索「奶茶」命中 1 条', (await page.$$('#listBody .rec')).length === 1, (await page.$$('#listBody .rec')).length);
  await page.fill('#listSearch', '');
  await page.selectOption('#listCat', '餐饮');
  await sleep(350);
  const metas = await page.$$eval('#listBody .rec .rec-meta', (els) => els.map((e) => e.textContent));
  ok('分类筛选只剩餐饮', metas.length > 0 && metas.every((t) => t.indexOf('餐饮') !== -1), metas.slice(0, 3));
  await page.click('#listPrev');
  await sleep(400);
  ok('可切到上个月', (await txt('#listMonth')).indexOf('11 月') !== -1, await txt('#listMonth'));
  await page.click('#listNext');
  await sleep(300);
  ok('可切回本月', (await txt('#listMonth')).indexOf('12 月') !== -1, await txt('#listMonth'));
  await page.selectOption('#listCat', 'all');
  await sleep(300);

  await tab('list');
  await page.click('#listBody .rec');
  await page.waitForSelector('#editForm');
  await sleep(400);
  await page.screenshot({ path: path.join(SHOTS, 'editor.png') });
  await page.click('#editForm [data-close]');
  await sleep(300);

  /* -------------------------------------------------- 导出 / 导入 ---------------- */
  console.log('\n[11] 导出 CSV / JSON');
  await tab('me');
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('#exportCsv')]);
  const csvPath = path.join(os.tmpdir(), 'yibiji-export.csv');
  await csvDl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok('CSV 文件名带日期', /记一笔-账单-\d{4}-\d{2}-\d{2}\.csv/.test(csvDl.suggestedFilename()), csvDl.suggestedFilename());
  ok('CSV 行数 = 记录数 + 表头', csv.trim().split(/\r?\n/).length === 25, csv.trim().split(/\r?\n/).length);
  ok('CSV 含 BOM', csv.charCodeAt(0) === 0xFEFF);

  const [jsonDl] = await Promise.all([page.waitForEvent('download'), page.click('#exportJson')]);
  const jsonPath = path.join(os.tmpdir(), 'yibiji-backup.json');
  await jsonDl.saveAs(jsonPath);
  const backup = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  ok('JSON 备份 24 条', backup.records.length === 24, backup.records.length);

  console.log('\n[12] 清空、导入、示例按钮');
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE);
  await sleep(700);
  ok('清空后为 0', (await recCount()) === 0, await recCount());
  await page.setInputFiles('#importFile', jsonPath);
  await sleep(700);
  ok('导入恢复 24 条', (await recCount()) === 24, await recCount());

  await tab('me');
  await page.click('#clearAll');
  await sleep(400);
  ok('清空确认框出现', await page.isVisible('[data-confirm="1"]'));
  await page.click('[data-confirm="1"]');
  await sleep(600);
  ok('确认后清空', (await recCount()) === 0, await recCount());

  await page.click('#seedDemo');
  await sleep(800);
  ok('示例按钮载入 24 条', (await recCount()) === 24, await recCount());

  /* -------------------------------------------------- 桌面端 ---------------- */
  console.log('\n[13] 桌面视口');
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '?seed=1');
  await sleep(1200);
  const box = await p2.evaluate(() => {
    const a = document.querySelector('.app').getBoundingClientRect();
    return { appWidth: a.width, docW: document.documentElement.scrollWidth, innerW: innerWidth };
  });
  ok('页面居中且无横向溢出', box.appWidth === 480 && box.docW === box.innerW, box);
  await p2.screenshot({ path: path.join(SHOTS, 'desktop.png') });

  ok('全程无 JS 报错', errors.length === 0, errors.slice(0, 5));

  console.log('\n结果：通过 ' + pass + '，失败 ' + fail);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(2);
});
