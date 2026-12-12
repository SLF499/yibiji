/*!
 * 记一笔 · core.js
 * 纯逻辑层：自然语言记账解析 / 月度统计 / 账本问答
 * 无 DOM、无网络、无第三方依赖，可直接在 Node 中单测。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YBCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 分类表
   * ------------------------------------------------------------------ */
  var EXPENSE_CATS = [
    { id: '餐饮', emoji: '🍜', color: '#f5a524', words: ['早饭', '早餐', '午饭', '午餐', '晚饭', '晚餐', '夜宵', '外卖', '食堂', '奶茶', '咖啡', '饮料', '零食', '水果', '火锅', '烧烤', '麻辣烫', '面包', '蛋糕', '米线', '面条', '饺子', '汉堡', '炸鸡', '聚餐', '餐', '饭'] },
    { id: '交通', emoji: '🚇', color: '#38bdf8', words: ['打车', '地铁', '公交', '高铁', '火车', '机票', '共享单车', '单车', '加油', '停车', '车费', '交通'] },
    { id: '学习', emoji: '📚', color: '#a78bfa', words: ['打印', '教材', '课本', '书', '网课', '文具', '笔', '本子', '考试', '报名费', '资料', '课程', '学费', '培训', '作业'] },
    { id: '购物', emoji: '🛍️', color: '#f472b6', words: ['超市', '淘宝', '京东', '拼多多', '衣服', '裤子', '鞋', '数码', '耳机', '护肤', '化妆', '日用品', '洗发水', '洗衣液', '纸巾'] },
    { id: '娱乐', emoji: '🎮', color: '#fb7185', words: ['电影', '游戏', 'ktv', 'KTV', '唱歌', '演唱会', '桌游', '剧本杀', '视频会员', '会员', '旅游', '门票'] },
    { id: '居住', emoji: '🏠', color: '#34d399', words: ['房租', '住宿', '水费', '电费', '物业', '宿舍', '燃气'] },
    { id: '医疗', emoji: '💊', color: '#f87171', words: ['药', '医院', '挂号', '看病', '体检', '口罩'] },
    { id: '人情', emoji: '🎁', color: '#fbbf24', words: ['红包', '礼物', '生日', '随礼', '请客'] },
    { id: '通讯', emoji: '📱', color: '#60a5fa', words: ['话费', '流量', '网费', '宽带', '电话'] },
    { id: '其他', emoji: '✨', color: '#94a3b8', words: [] }
  ];

  var INCOME_CATS = [
    { id: '工资', emoji: '💼', color: '#34d399', words: ['工资', '薪水', '生活费', '奖学金'] },
    { id: '兼职', emoji: '🧑‍💻', color: '#4ade80', words: ['兼职', '实习', '外快', '稿费', '家教'] },
    { id: '红包', emoji: '🧧', color: '#f43f5e', words: ['红包', '压岁钱'] },
    { id: '退款', emoji: '↩️', color: '#38bdf8', words: ['退款', '报销', '退货'] },
    { id: '其他收入', emoji: '💰', color: '#94a3b8', words: [] }
  ];

  var META = {};
  EXPENSE_CATS.concat(INCOME_CATS).forEach(function (c) { META[c.id] = c; });
  EXPENSE_CATS.forEach(function (c) { META[c.id].type = 'expense'; });
  INCOME_CATS.forEach(function (c) { META[c.id].type = 'income'; });

  /* ------------------------------------------------------------------ *
   * 日期与金额工具
   * ------------------------------------------------------------------ */
  function pad(n) { return String(n).padStart(2, '0'); }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fromKey(k) { var p = String(k).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { var x = startOfDay(d); x.setDate(x.getDate() + n); return x; }
  function monthKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function shiftMonth(ym, n) {
    var p = String(ym).split('-').map(Number);
    var d = new Date(p[0], p[1] - 1 + n, 1);
    return monthKeyOf(d);
  }
  function monthLabel(ym) {
    var p = String(ym).split('-').map(Number);
    return p[0] + ' 年 ' + p[1] + ' 月';
  }
  function dayLabel(key) {
    var d = fromKey(key);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function weekdayLabel(key) { return '周' + '日一二三四五六'.charAt(fromKey(key).getDay()); }
  function todayLabel(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + weekdayLabel(dateKey(d)); }

  function money(cents) {
    var n = Math.abs(Number(cents) || 0) / 100;
    return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function moneyShort(cents) {
    var n = Math.abs(Number(cents) || 0) / 100;
    if (n >= 10000) return (n / 10000).toFixed(n >= 100000 ? 0 : 1) + ' 万';
    return n.toLocaleString('zh-CN', {
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2
    });
  }
  function trimMoney(cents) {
    var n = Math.abs(Number(cents) || 0) / 100;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
  }

  /* ------------------------------------------------------------------ *
   * 分类推断
   * ------------------------------------------------------------------ */
  function bestCategory(text, cats) {
    if (!text) return null;
    var best = null, bestScore = 0, bestIdx = 99;
    for (var i = 0; i < cats.length; i++) {
      var c = cats[i], score = 0;
      for (var j = 0; j < c.words.length; j++) {
        if (text.indexOf(c.words[j]) !== -1) score += c.words[j].length;
      }
      if (score > bestScore || (score === bestScore && score > 0 && i < bestIdx)) {
        best = c.id; bestScore = score; bestIdx = i;
      }
    }
    return best;
  }
  function inferExpenseCat(text) { return bestCategory(text, EXPENSE_CATS); }
  function inferIncomeCat(text) { return bestCategory(text, INCOME_CATS); }

  function normalizeCategory(name) {
    var s = String(name || '').replace(/[#\s]/g, '');
    if (META[s]) return s;
    var aliases = {
      '吃饭': '餐饮', '吃': '餐饮', '饭': '餐饮', '饮品': '餐饮',
      '出行': '交通', '路费': '交通',
      '书籍': '学习', '学业': '学习',
      '买东西': '购物', '消费': '购物',
      '玩': '娱乐',
      '住': '居住', '电费': '居住',
      '病': '医疗',
      '送礼': '人情',
      '手机费': '通讯',
      '收入': '其他收入', '进账': '其他收入'
    };
    return aliases[s] || (META[s] ? s : null);
  }

  /* ------------------------------------------------------------------ *
   * 日期解析
   * ------------------------------------------------------------------ */
  function weekdayFor(t, wd, mode) {
    var diff = (t.getDay() - wd + 7) % 7;
    if (mode === 'prev') return addDays(t, diff === 0 ? -7 : -(diff + 7));
    if (mode === 'this') return diff === 0 ? t : addDays(t, diff); // 本周内（必要时向后）
    return addDays(t, -diff); // 最近一次
  }

  function extractDate(text, now) {
    var t = startOfDay(now);
    var m, y, mo, d, date;

    if ((m = text.match(/大前天/))) {
      return { date: addDays(t, -3), label: '大前天', rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/前天/))) {
      return { date: addDays(t, -2), label: '前天', rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/(昨天|昨日|昨晚|昨儿)/))) {
      return { date: addDays(t, -1), label: '昨天', rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/(今天|今日|今早|今晚)/))) {
      return { date: t, label: '今天', rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/(上|本|这)(?:个)?(?:周|星期|礼拜)([一二三四五六日天])/))) {
      var wd = '日一二三四五六'.indexOf(m[2] === '天' ? '日' : m[2]);
      var mode = m[1] === '上' ? 'prev' : 'this';
      var dt = weekdayFor(t, wd, mode);
      var lab = (m[1] === '上' ? '上周' : '本周') + (m[2] === '天' ? '日' : m[2]);
      return { date: dt, label: lab, rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/(?:周|星期|礼拜)([一二三四五六日天])/))) {
      var wd2 = '日一二三四五六'.indexOf(m[1] === '天' ? '日' : m[1]);
      var dt2 = weekdayFor(t, wd2, 'last');
      return { date: dt2, label: (dt2.getTime() === t.getTime() ? '今天' : weekdayLabel(dateKey(dt2))), rest: text.replace(m[0], ' ') };
    }
    if ((m = text.match(/(\d{4})\s*[年\-\/\.]\s*(\d{1,2})\s*[月\-\/\.]\s*(\d{1,2})\s*[日号]?/))) {
      y = +m[1]; mo = +m[2]; d = +m[3];
      date = new Date(y, mo - 1, d);
      if (!isNaN(date) && date.getMonth() === mo - 1) {
        return { date: date, label: (mo) + '月' + d + '日', rest: text.replace(m[0], ' ') };
      }
    }
    if ((m = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/))) {
      mo = +m[1]; d = +m[2];
      date = new Date(t.getFullYear(), mo - 1, d);
      if (date > t) date = new Date(t.getFullYear() - 1, mo - 1, d);
      if (date.getMonth() === mo - 1) {
        return { date: date, label: mo + '月' + d + '日', rest: text.replace(m[0], ' ') };
      }
    }
    if ((m = text.match(/(\d{1,2})\s*[日号]/))) {
      d = +m[1];
      if (d >= 1 && d <= 31) {
        date = new Date(t.getFullYear(), t.getMonth(), d);
        if (date.getMonth() !== t.getMonth() || date > t) {
          date = new Date(t.getFullYear(), t.getMonth() - 1, d);
        }
        if (date.getDate() === d) {
          return { date: date, label: (date.getMonth() + 1) + '月' + d + '日', rest: text.replace(m[0], ' ') };
        }
      }
    }
    return { date: t, label: '今天', rest: text };
  }

  /* ------------------------------------------------------------------ *
   * 金额解析
   * ------------------------------------------------------------------ */
  function extractAmount(text) {
    var m = text.match(/(?:¥|￥|\$)\s*(\d+(?:\.\d{1,2})?)/);
    if (!m) m = text.match(/(\d+(?:\.\d{1,2})?)\s*(?:元|块钱|块|rmb|RMB)/);
    if (!m) {
      var nums = [];
      var re = /(?<![\d.])(\d+(?:\.\d{1,2})?)(?![\d.])/g, mm;
      while ((mm = re.exec(text)) !== null) nums.push(mm);
      if (!nums.length) return null;
      m = nums[nums.length - 1];
    }
    var cents = Math.round(parseFloat(m[1]) * 100);
    if (!isFinite(cents) || cents <= 0 || cents > 100000000) return null;
    var start = m.index, end = m.index + m[0].length;
    var rest = text.slice(0, start) + ' ' + text.slice(end);
    var before = text.slice(0, start);
    var plus = /[+＋]\s*$/.test(before);
    return { cents: cents, plus: plus, rest: rest };
  }

  function cleanNote(s) {
    return String(s || '')
      .replace(/[¥￥$]/g, ' ')
      .replace(/\d+(?:\.\d{1,2})?\s*(?:元|块钱|块)/g, ' ')
      .replace(/\brmb\b/gi, ' ')
      .replace(/[+＋]/g, ' ')
      .replace(/(花了|花费|付了|支付|一共|总共|收入|支出|进账|收到)/g, ' ')
      .replace(/^(花了|花费|付了|支付|一共|总共|用了)\s*/, ' ')
      .replace(/[（(].*?[)）]/g, ' ')
      .replace(/[，,。.、:：!！?？~～]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[-—\s]+|[-—\s]+$/g, '');
  }

  /* ------------------------------------------------------------------ *
   * 主解析器
   * ------------------------------------------------------------------ */
  function parseSegment(raw, now) {
    now = now || new Date();
    var src = String(raw == null ? '' : raw).trim();
    if (!src) return null;

    var text = src;

    // 1) 收支方向
    var type = 'expense';
    if (/^[+＋]/.test(text)) type = 'income';
    if (/(收入|进账|工资|薪水|生活费|奖学金|兼职|实习|稿费|家教|退款|报销|收到|卖了|赚了)/.test(text) &&
        !/(发红包|给.{0,4}红包|请客)/.test(text)) {
      type = 'income';
    }

    // 2) 显式分类 #学习
    var forced = null;
    text = text.replace(/#([^\s#]{1,6})/g, function (_, name) {
      var c = normalizeCategory(name);
      if (c) forced = c;
      return ' ';
    });

    // 3) 日期
    var dt = extractDate(text, now);
    text = dt.rest;

    // 4) 金额
    var am = extractAmount(text);
    if (!am) return { error: '没有找到金额', raw: src };
    if (am.plus) type = 'income';
    if (/(红包)/.test(src) && /(收|到账)/.test(src)) type = 'income';
    if (type === 'income' && /红包/.test(src) && !/(发|给)/.test(src)) type = 'income';
    text = am.rest;

    // 5) 备注与分类
    var note = cleanNote(text);
    var category;
    if (forced) category = forced;
    else if (type === 'income') category = inferIncomeCat(note + ' ' + src) || '其他收入';
    else category = inferExpenseCat(note + ' ' + src) || '其他';

    if (!note) note = type === 'income' ? category : (category === '其他' ? '未分类' : category);

    return {
      cents: am.cents,
      type: type,
      category: category,
      note: note,
      date: dateKey(dt.date),
      dateLabel: dt.label,
      raw: src
    };
  }

  function parseInput(input, now) {
    now = now || new Date();
    var text = String(input == null ? '' : input).trim();
    if (!text) return { items: [], errors: [], raw: '' };
    var parts = text.split(/[\n;；,，、]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) parts = [text];
    var items = [], errors = [];
    for (var i = 0; i < parts.length; i++) {
      var r = parseSegment(parts[i], now);
      if (!r) continue;
      if (r.error) errors.push({ raw: parts[i], error: r.error });
      else items.push(r);
    }
    return { items: items, errors: errors, raw: text };
  }

  /* ------------------------------------------------------------------ *
   * 统计
   * ------------------------------------------------------------------ */
  function statsForMonth(records, ym) {
    var list = (records || []).filter(function (r) { return String(r.date).slice(0, 7) === ym; });
    var expense = 0, income = 0, byCat = {}, maxRec = null, days = {};
    list.forEach(function (r) {
      var amt = Number(r.cents) || 0;
      if (r.type === 'income') { income += amt; return; }
      expense += amt;
      byCat[r.category] = (byCat[r.category] || 0) + amt;
      if (!maxRec || amt > maxRec.cents) maxRec = r;
      days[r.date] = true;
    });
    var byCategory = Object.keys(byCat).map(function (id) {
      var meta = META[id] || { emoji: '✨', color: '#94a3b8' };
      return {
        id: id, amount: byCat[id], emoji: meta.emoji, color: meta.color,
        pct: expense ? byCat[id] / expense * 100 : 0
      };
    }).sort(function (a, b) { return b.amount - a.amount; });

    return {
      ym: ym, label: monthLabel(ym),
      expense: expense, income: income, balance: income - expense,
      count: list.length,
      activeDays: Object.keys(days).length,
      byCategory: byCategory,
      maxRecord: maxRec
    };
  }

  function dayExpense(records) {
    var map = {};
    (records || []).forEach(function (r) {
      if (r.type === 'income') return;
      map[r.date] = (map[r.date] || 0) + (Number(r.cents) || 0);
    });
    return map;
  }

  function lastNDays(records, n, now) {
    var map = dayExpense(records), arr = [], t = startOfDay(now || new Date());
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(t, -i), k = dateKey(d);
      arr.push({
        key: k, amount: map[k] || 0,
        wd: '日一二三四五六'.charAt(d.getDay()),
        md: (d.getMonth() + 1) + '/' + d.getDate()
      });
    }
    return arr;
  }

  /* ------------------------------------------------------------------ *
   * 账本问答（本地规则引擎）
   * ------------------------------------------------------------------ */
  function mondayOf(d) {
    var x = startOfDay(d), w = (x.getDay() + 6) % 7;
    return addDays(x, -w);
  }

  function resolveRange(q, now) {
    var t = startOfDay(now), y = t.getFullYear(), m = t.getMonth();
    var monthStart = new Date(y, m, 1), monthEnd = new Date(y, m + 1, 0);
    if (/今天|今日|今早|今晚/.test(q)) return { from: dateKey(t), to: dateKey(t), label: '今天' };
    if (/昨天|昨日|昨晚/.test(q)) { var yd = addDays(t, -1); return { from: dateKey(yd), to: dateKey(yd), label: '昨天' }; }
    if (/前天/.test(q)) { var qd = addDays(t, -2); return { from: dateKey(qd), to: dateKey(qd), label: '前天' }; }
    if (/上周|上星期|上个?礼拜/.test(q)) {
      var mon = mondayOf(t);
      return { from: dateKey(addDays(mon, -7)), to: dateKey(addDays(mon, -1)), label: '上周' };
    }
    if (/本周|这周|这星期|这个?礼拜/.test(q)) {
      return { from: dateKey(mondayOf(t)), to: dateKey(t), label: '本周' };
    }
    if (/上个月|上月/.test(q)) {
      var ps = new Date(y, m - 1, 1), pe = new Date(y, m, 0);
      return { from: dateKey(ps), to: dateKey(pe), label: '上个月' };
    }
    if (/近7天|最近7天|这7天|一周内/.test(q)) return { from: dateKey(addDays(t, -6)), to: dateKey(t), label: '近 7 天' };
    if (/近30天|最近30天|这30天|一个月内/.test(q)) return { from: dateKey(addDays(t, -29)), to: dateKey(t), label: '近 30 天' };
    if (/今年|本年度/.test(q)) return { from: dateKey(new Date(y, 0, 1)), to: dateKey(new Date(y, 11, 31)), label: '今年' };
    return { from: dateKey(monthStart), to: dateKey(monthEnd), label: '本月' };
  }

  var QA_CAT_WORDS = {
    '餐饮': ['吃饭', '吃', '餐', '饭', '奶茶', '咖啡', '外卖', '食堂', '火锅', '零食'],
    '交通': ['打车', '交通', '地铁', '公交', '出行', '车费'],
    '学习': ['学习', '书', '教材', '打印', '网课', '文具', '作业'],
    '购物': ['购物', '买东西', '衣服', '淘宝', '超市', '鞋'],
    '娱乐': ['娱乐', '电影', '游戏', '唱歌', '玩'],
    '居住': ['房租', '住宿', '水费', '电费', '宿舍'],
    '医疗': ['医疗', '药', '医院', '看病'],
    '人情': ['人情', '红包', '礼物', '请客'],
    '通讯': ['通讯', '话费', '流量', '网费'],
    '兼职': ['兼职', '实习', '家教'],
    '工资': ['工资', '生活费', '奖学金']
  };

  function detectQaCategory(q) {
    var keys = Object.keys(QA_CAT_WORDS), best = null, bestLen = 0;
    keys.forEach(function (cat) {
      QA_CAT_WORDS[cat].forEach(function (w) {
        if (q.indexOf(w) !== -1 && w.length > bestLen) { best = cat; bestLen = w.length; }
      });
    });
    return best;
  }

  function inRange(key, range) { return key >= range.from && key <= range.to; }
  function fmtRec(r) { return '「' + (r.note || r.category) + '」¥' + money(r.cents); }
  function pct(a, b) { return b > 0 ? Math.round(a / b * 100) : 0; }

  function answer(q, records, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var budget = Number(opts.budget) || 0;
    q = String(q || '').trim();
    if (!q) return { text: '问我一句试试：这个月吃饭花了多少？', kind: 'empty' };

    if (/还能花|还剩多少|剩多少|预算够/.test(q)) {
      var ms = statsForMonth(records, monthKeyOf(now));
      var left = budget - ms.expense;
      if (!budget) return { text: '你还没有设置本月预算，去「我的 → 本月预算」填一个吧。', kind: 'budget' };
      return {
        text: '本月预算 ¥' + money(budget) + '，已花 ¥' + money(ms.expense) + '，' +
          (left >= 0 ? '还能花 ¥' + money(left) + '，平均每天可用 ¥' + money(Math.max(0, Math.round(left / Math.max(1, remainingDays(now))))) + '。'
                     : '已经超支 ¥' + money(-left) + '，接下来几天收着点。'),
        kind: 'budget'
      };
    }

    var range = resolveRange(q, now);
    var pool = (records || []).filter(function (r) { return inRange(r.date, range); });
    var wantsIncome = /收入|进账|赚|工资|生活费|兼职/.test(q);
    var cat = detectQaCategory(q);
    var type = wantsIncome ? 'income' : 'expense';
    if (cat === '工资' || cat === '兼职') type = 'income';

    var filtered = pool.filter(function (r) {
      if (r.type !== type) return false;
      if (cat && r.category !== cat) return false;
      return true;
    });

    // 问题里如果出现了某条记录的备注词（如「奶茶」），优先按备注精确回答
    var GENERIC_NOTE = ['吃饭', '买东西', '购物', '消费', '支出', '收入', '花销', '开销'];
    var noteKeyword = null;
    (records || []).some(function (r) {
      var n = r.note;
      if (!n || n.length < 2 || n.length > 8) return false;
      if (GENERIC_NOTE.indexOf(n) !== -1) return false;
      if (q.indexOf(n) !== -1) { noteKeyword = n; return true; }
      return false;
    });
    if (noteKeyword) {
      filtered = filtered.filter(function (r) { return r.note.indexOf(noteKeyword) !== -1; });
    }

    var subject = range.label + (noteKeyword ? '「' + noteKeyword + '」' : (cat || '')) + (type === 'income' ? '收入' : '支出');
    var sum = filtered.reduce(function (a, r) { return a + r.cents; }, 0);

    if (!filtered.length) {
      return {
        text: subject + '：一笔都没有。换个时间范围或说法试试（比如「上个月餐饮多少」）。',
        kind: 'empty'
      };
    }

    if (/最大|最贵|最多的一笔|最贵的一笔|最高的/.test(q)) {
      var top = filtered.reduce(function (a, r) { return r.cents > a.cents ? r : a; }, filtered[0]);
      return {
        text: subject + '里最大的一笔是 ' + dayLabel(top.date) + ' 的 ' + fmtRec(top) + '（' + top.category + '），占这段时间的 ' + pct(top.cents, sum) + '%。',
        kind: 'max'
      };
    }

    if (/几笔|多少笔|几单|几次|几顿|几件/.test(q)) {
      return {
        text: subject + '共 ' + filtered.length + ' 笔，合计 ¥' + money(sum) + '，平均每笔 ¥' + money(Math.round(sum / filtered.length)) + '。',
        kind: 'count'
      };
    }

    if (/平均|日均|每天/.test(q)) {
      var days = {};
      filtered.forEach(function (r) { days[r.date] = true; });
      var n = Object.keys(days).length || 1;
      return {
        text: subject + '合计 ¥' + money(sum) + '，分布在 ' + n + ' 天，日均 ¥' + money(Math.round(sum / n)) + '。',
        kind: 'avg'
      };
    }

    if (/最近|明细|哪几笔|列一下|列出来|看看/.test(q)) {
      var recent = filtered.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).slice(0, 3);
      return {
        text: subject + '最近 ' + recent.length + ' 笔：' + recent.map(function (r) {
          return dayLabel(r.date) + ' ' + fmtRec(r) + '（' + r.category + '）';
        }).join('；') + '。这段时间合计 ¥' + money(sum) + '。',
        kind: 'list'
      };
    }

    if (cat && !noteKeyword) {
      var monthPool = pool.filter(function (r) { return r.type === 'expense'; });
      var monthSum = monthPool.reduce(function (a, r) { return a + r.cents; }, 0);
      return {
        text: subject + '共 ¥' + money(sum) + '，占' + range.label + '支出的 ' + pct(sum, monthSum) + '%（' + filtered.length + ' 笔，平均每笔 ¥' + money(Math.round(sum / filtered.length)) + '）。',
        kind: 'total'
      };
    }

    if (type === 'income') {
      return { text: subject + '合计 ¥' + money(sum) + '（' + filtered.length + ' 笔）。', kind: 'total' };
    }

    return {
      text: subject + '合计 ¥' + money(sum) + '，共 ' + filtered.length + ' 笔，平均每天 ¥' + money(Math.round(sum / Math.max(1, rangeDays(range)))) + '。',
      kind: 'total'
    };
  }

  function rangeDays(range) {
    var a = fromKey(range.from), b = fromKey(range.to);
    return Math.round((b - a) / 86400000) + 1;
  }
  function remainingDays(now) {
    var d = startOfDay(now);
    var end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return Math.max(1, Math.round((end - d) / 86400000) + 1);
  }

  /* ------------------------------------------------------------------ *
   * 示例数据（用于演示与截图，不影响真实用户数据）
   * ------------------------------------------------------------------ */
  function demoRecords(now) {
    now = startOfDay(now || new Date());
    var plan = [
      [0, '早饭 包子豆浆', 650, '餐饮'],
      [0, '地铁', 300, '交通'],
      [0, '奶茶', 1300, '餐饮'],
      [-1, '食堂午饭', 1500, '餐饮'],
      [-1, '打印课程资料', 350, '学习'],
      [-2, '电影票', 4500, '娱乐'],
      [-2, '爆米花', 2200, '娱乐'],
      [-3, '超市采购', 6380, '购物'],
      [-4, '兼职（家教）', 30000, '兼职', 'income'],
      [-5, '教材一本', 5800, '学习'],
      [-6, '和室友吃火锅', 12800, '餐饮'],
      [-7, '打车回学校', 3200, '交通'],
      [-8, '话费充值', 5000, '通讯'],
      [-10, '感冒药', 2650, '医疗'],
      [-13, '室友生日礼物', 8900, '人情'],
      [-15, '网课（Python）', 9900, '学习'],
      [-18, '宿舍电费', 4500, '居住'],
      [-20, '洗衣液 + 纸巾', 1990, '购物'],
      [-23, '咖啡', 2200, '餐饮'],
      [-26, '校园卡充值', 10000, '餐饮'],
      [-31, '上月聚餐', 8800, '餐饮'],
      [-34, '上月电影', 4000, '娱乐'],
      [-38, '上月超市', 11200, '购物']
    ];
    var out = plan.map(function (p, i) {
      var d = addDays(now, p[0]);
      return {
        id: 'demo-' + i,
        cents: p[2],
        type: p[4] || 'expense',
        category: p[3] || '其他',
        note: p[1],
        date: dateKey(d),
        ts: d.getTime() + i * 1000
      };
    });
    // 本月 1 号生活费
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    out.push({
      id: 'demo-income-1', cents: 150000, type: 'income', category: '工资',
      note: '生活费', date: dateKey(first), ts: first.getTime() + 900000
    });
    return out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts; });
  }

  return {
    EXPENSE_CATS: EXPENSE_CATS,
    INCOME_CATS: INCOME_CATS,
    META: META,
    parseInput: parseInput,
    parseSegment: parseSegment,
    statsForMonth: statsForMonth,
    lastNDays: lastNDays,
    answer: answer,
    demoRecords: demoRecords,
    dateKey: dateKey,
    monthKey: monthKeyOf,
    monthLabel: monthLabel,
    shiftMonth: shiftMonth,
    dayLabel: dayLabel,
    weekdayLabel: weekdayLabel,
    todayLabel: todayLabel,
    addDays: addDays,
    money: money,
    moneyShort: moneyShort,
    trimMoney: trimMoney,
    remainingDays: remainingDays
  };
});
