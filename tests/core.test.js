/* 记一笔 · core.js 单元测试（零依赖）
 * 运行：node tests/core.test.js
 */
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'core.js'));

const NOW = new Date(2026, 11, 12, 20, 30, 0); // 2026-12-12 20:30（周六）

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function eq(name, actual, expected) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected });
}
function section(t) { console.log('\n' + t); }

/* ---------------- 解析：金额 / 分类 / 日期 ---------------- */
section('1. 自然语言解析');
let r = C.parseSegment('午饭18', NOW);
eq('午饭18 → 金额 1800 分', r.cents, 1800);
eq('午饭18 → 餐饮', r.category, '餐饮');
eq('午饭18 → 今天', r.date, '2026-12-12');
eq('午饭18 → 备注', r.note, '午饭');

r = C.parseSegment('昨天 奶茶12.5', NOW);
eq('昨天奶茶 → 日期', r.date, '2026-12-11');
eq('昨天奶茶 → 金额', r.cents, 1250);
eq('昨天奶茶 → 餐饮', r.category, '餐饮');
eq('昨天奶茶 → 备注', r.note, '奶茶');

r = C.parseSegment('打车 24', NOW);
eq('打车 → 交通', r.category, '交通');

r = C.parseSegment('12月3日 打印资料3.5', NOW);
eq('12月3日 → 日期', r.date, '2026-12-03');
eq('打印 → 学习', r.category, '学习');
eq('打印 → 金额', r.cents, 350);
eq('打印 → 备注', r.note, '打印资料');

r = C.parseSegment('3号 话费50', NOW);
eq('3号 → 日期', r.date, '2026-12-03');
eq('话费 → 通讯', r.category, '通讯');

r = C.parseSegment('兼职300', NOW);
eq('兼职 → 收入', r.type, 'income');
eq('兼职 → 分类', r.category, '兼职');

r = C.parseSegment('+200 红包', NOW);
eq('+200 → 收入', r.type, 'income');
eq('红包 → 红包类', r.category, '红包');

r = C.parseSegment('收红包88', NOW);
eq('收红包 → 收入', r.type, 'income');

r = C.parseSegment('发红包200', NOW);
eq('发红包 → 支出', r.type, 'expense');
eq('发红包 → 人情', r.category, '人情');

r = C.parseSegment('#学习 买书 58', NOW);
eq('#学习 → 强制分类', r.category, '学习');

r = C.parseSegment('和室友吃火锅 128', NOW);
eq('火锅 → 餐饮', r.category, '餐饮');
eq('火锅 → 备注保留', r.note, '和室友吃火锅');

r = C.parseSegment('上周五 电影45', NOW);
eq('上周五 → 2026-12-04', r.date, '2026-12-04');
eq('电影 → 娱乐', r.category, '娱乐');

r = C.parseSegment('¥1,200 房租', NOW); // 千分位不支持，但应取到 200
ok('千分位容错不崩溃', r && r.cents > 0, r);

r = C.parseSegment('今天啥也没买', NOW);
ok('无金额 → 报错', !!r.error, r);

/* ---------------- 多笔解析 ---------------- */
section('2. 一句话多笔');
const multi = C.parseInput('早饭6，地铁3，奶茶13', NOW);
eq('拆成 3 笔', multi.items.length, 3);
eq('合计', multi.items.reduce((a, x) => a + x.cents, 0), 2200);

const bad = C.parseInput('午饭', NOW);
eq('无金额时返回错误', bad.errors.length, 1);
eq('无金额时 items 为空', bad.items.length, 0);

/* ---------------- 统计 ---------------- */
section('3. 月度统计');
const records = [
  { id: '1', cents: 1500, type: 'expense', category: '餐饮', note: '午饭', date: '2026-12-12', ts: 1 },
  { id: '2', cents: 2500, type: 'expense', category: '交通', note: '打车', date: '2026-12-11', ts: 2 },
  { id: '3', cents: 1000, type: 'expense', category: '餐饮', note: '早饭', date: '2026-11-20', ts: 3 },
  { id: '4', cents: 300000, type: 'income', category: '兼职', note: '家教', date: '2026-12-05', ts: 4 }
];
const st = C.statsForMonth(records, '2026-12');
eq('本月支出', st.expense, 4000);
eq('本月收入', st.income, 300000);
eq('笔数', st.count, 3);
eq('分类数', st.byCategory.length, 2);
eq('分类按金额倒序（交通第一）', st.byCategory[0].id, '交通');
const food = st.byCategory.find((c) => c.id === '餐饮');
eq('餐饮占比 37.5%', Math.round(food.pct * 10) / 10, 37.5);
eq('最大单笔', st.maxRecord.id, '2');

/* ---------------- 问答 ---------------- */
section('4. 账本问答');
let a = C.answer('这个月吃饭花了多少', records, { now: NOW });
ok('问餐饮 → 提到 ¥15.00', a.text.includes('15.00'), a.text);
ok('问餐饮 → 提到占比', a.text.includes('%'), a.text);

a = C.answer('我最大的一笔是什么', records, { now: NOW });
ok('问最大 → 提到打车', a.text.includes('打车'), a.text);

a = C.answer('这个月一共几笔', records, { now: NOW });
ok('问笔数 → 2 笔', a.text.includes('2 笔'), a.text);

a = C.answer('还能花多少', records, { now: NOW, budget: 100000 });
ok('问预算 → 提示剩余', a.text.includes('还能花'), a.text);

a = C.answer('上个月吃饭多少', records, { now: NOW });
ok('问上月 → 命中 10.00', a.text.includes('10.00'), a.text);

a = C.answer('这个月收入多少', records, { now: NOW });
ok('问收入 → 3000.00', a.text.includes('3,000.00'), a.text);

const teaRecords = records.concat([
  { id: '5', cents: 1250, type: 'expense', category: '餐饮', note: '奶茶', date: '2026-12-12', ts: 5 },
  { id: '6', cents: 800, type: 'expense', category: '餐饮', note: '吃饭', date: '2026-12-10', ts: 6 }
]);
a = C.answer('这个月奶茶花了多少', teaRecords, { now: NOW });
ok('按备注精确回答 12.50', a.text.includes('12.50'), a.text);
a = C.answer('这个月吃饭花了多少', teaRecords, { now: NOW });
ok('泛化问法仍按分类汇总', a.text.includes('35.50'), a.text);

/* ---------------- 示例数据 ---------------- */
section('5. 示例数据');
const demo = C.demoRecords(NOW);
ok('示例数据不少于 20 条', demo.length >= 20, demo.length);
const demoStats = C.statsForMonth(demo, '2026-12');
ok('示例数据本月有支出', demoStats.expense > 0, demoStats.expense);
ok('示例数据本月有收入', demoStats.income > 0, demoStats.income);
ok('示例数据按日期倒序', demo[0].date >= demo[demo.length - 1].date, demo[0].date);

console.log('\n通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail ? 1 : 0);
