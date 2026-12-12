/*!
 * 记一笔 · app.js
 * 视图渲染与交互（原生 DOM，无框架）
 */
(function () {
  'use strict';

  var C = window.YBCore;
  var KEY = 'yibiji.v1';
  var DEFAULT_BUDGET = 0; // 0 = 还没设置预算（金额统一以「分」存储）
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var uid = function () { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var params = new URLSearchParams(location.search);

  var els = {
    greet: $('#greet'), helloSub: $('#helloSub'),
    heroExpense: $('#heroExpense'), heroIncome: $('#heroIncome'), heroBalance: $('#heroBalance'),
    heroMonth: $('#heroMonth'), heroCount: $('#heroCount'),
    budgetBox: $('#budgetBox'), budgetLeft: $('#budgetLeft'), budgetPct: $('#budgetPct'), budgetBar: $('#budgetBar'),
    composer: $('#composer'), entry: $('#entry'), preview: $('#preview'),
    todayList: $('#todayList'), todaySum: $('#todaySum'), homeCats: $('#homeCats'),
    listMonth: $('#listMonth'), listSummary: $('#listSummary'), listPrev: $('#listPrev'), listNext: $('#listNext'),
    listSearch: $('#listSearch'), listCat: $('#listCat'), listType: $('#listType'), listBody: $('#listBody'),
    statsMonth: $('#statsMonth'), statsCaption: $('#statsCaption'), statsPrev: $('#statsPrev'), statsNext: $('#statsNext'),
    statsBody: $('#statsBody'),
    qaAnswer: $('#qaAnswer'), qaForm: $('#qaForm'), qaInput: $('#qaInput'), qaChips: $('#qaChips'),
    budgetInput: $('#budgetInput'), saveBudget: $('#saveBudget'), budgetHint: $('#budgetHint'),
    dataCount: $('#dataCount'), storageNote: $('#storageNote'),
    exportCsv: $('#exportCsv'), exportJson: $('#exportJson'), importJson: $('#importJson'),
    importFile: $('#importFile'), seedDemo: $('#seedDemo'), clearAll: $('#clearAll'),
    toast: $('#toast'), modal: $('#modal')
  };

  var state = {
    records: [],
    budget: DEFAULT_BUDGET,
    ym: C.monthKey(new Date()),
    view: 'home',
    type: 'all',
    cat: 'all',
    q: '',
    lastBatch: null,
    shownExpense: 0,
    storageOK: true,
    editingId: null,
    toastTimer: 0
  };

  /* ================================================================== *
   * 数据读写
   * ================================================================== */
  function normalizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var cents = Math.round(Number(r.cents));
    if (!isFinite(cents) || cents <= 0) return null;
    var type = r.type === 'income' ? 'income' : 'expense';
    var cat = C.META[r.category] ? r.category : (type === 'income' ? '其他收入' : '其他');
    var date = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) ? String(r.date) : C.dateKey(new Date());
    return {
      id: String(r.id || uid()),
      cents: cents,
      type: type,
      category: cat,
      note: String(r.note || cat).slice(0, 40),
      date: date,
      ts: Number(r.ts) || new Date(date + 'T12:00:00').getTime()
    };
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { state.storageOK = false; return false; }
    if (!raw) return false;
    try {
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.records)) return false;
      state.records = d.records.map(normalizeRecord).filter(Boolean);
      state.budget = typeof d.budget === 'number' && d.budget >= 0 ? Math.round(d.budget) : 0;
      return true;
    } catch (e) {
      return false;
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        version: 1,
        budget: state.budget,
        records: state.records
      }));
      state.storageOK = true;
    } catch (e) {
      state.storageOK = false;
    }
  }

  /* ================================================================== *
   * 工具
   * ================================================================== */
  function sortRec(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.ts || 0) - (a.ts || 0);
  }
  function sumCents(list, type) {
    return list.reduce(function (a, r) { return a + (r.type === type ? r.cents : 0); }, 0);
  }
  function metaOf(cat) { return C.META[cat] || { emoji: '✨', color: '#94a3b8' }; }
  function money(v) { return C.money(v); }
  function signed(v) { return (v < 0 ? '−¥' : '¥') + C.money(Math.abs(v)); }

  function greeting(d) {
    var h = d.getHours();
    if (h < 5) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 23) return '晚上好';
    return '夜深了';
  }

  function recordRow(r) {
    var m = metaOf(r.category);
    var isIncome = r.type === 'income';
    return '<button type="button" class="rec" data-record="' + esc(r.id) + '">' +
      '<span class="rec-icon" style="--c:' + m.color + '">' + m.emoji + '</span>' +
      '<span class="rec-main">' +
        '<span class="rec-note">' + esc(r.note) + '</span>' +
        '<span class="rec-meta">' + esc(r.category) + (isIncome ? ' · 收入' : '') + '</span>' +
      '</span>' +
      '<span class="rec-amt' + (isIncome ? ' income' : '') + '">' + (isIncome ? '+¥' : '−¥') + money(r.cents) + '</span>' +
      '</button>';
  }

  function emptyBox(emoji, title, desc, fill) {
    return '<div class="empty"><span class="empty-emoji">' + emoji + '</span>' +
      '<b>' + esc(title) + '</b><br>' + desc +
      (fill ? '<br><button type="button" class="link-btn" data-fill="1">点我填一句试试</button>' : '') +
      '</div>';
  }

  /* ================================================================== *
   * 首页
   * ================================================================== */
  function renderHome() {
    var now = new Date();
    var ym = C.monthKey(now);
    var st = C.statsForMonth(state.records, ym);
    var today = C.dateKey(now);
    var todays = state.records.filter(function (r) { return r.date === today; }).sort(sortRec);

    els.greet.textContent = greeting(now);
    els.helloSub.textContent = C.todayLabel(now) + ' · 本月已过 ' + now.getDate() + ' 天';
    els.heroMonth.textContent = (now.getMonth() + 1) + ' 月';
    els.heroCount.textContent = st.count + ' 笔';
    animateAmount(els.heroExpense, st.expense);
    els.heroIncome.textContent = '¥' + money(st.income);
    els.heroBalance.textContent = signed(st.balance);

    // 预算
    if (state.budget > 0) {
      var pct = st.expense / state.budget * 100;
      var left = state.budget - st.expense;
      els.budgetLeft.textContent = left >= 0
        ? '剩余 ¥' + money(left) + ' / 预算 ¥' + money(state.budget)
        : '已超支 ¥' + money(-left) + ' / 预算 ¥' + money(state.budget);
      els.budgetPct.textContent = Math.round(pct) + '%';
      els.budgetBar.style.width = Math.min(100, pct) + '%';
      els.budgetBox.classList.toggle('warn', pct >= 75 && pct < 100);
      els.budgetBox.classList.toggle('over', pct >= 100);
    } else {
      els.budgetLeft.textContent = '还没有设置预算，去「我的」设一个';
      els.budgetPct.textContent = '—';
      els.budgetBar.style.width = '0%';
      els.budgetBox.classList.remove('warn', 'over');
    }

    // 今天
    if (todays.length) {
      var ex = sumCents(todays, 'expense'), inc = sumCents(todays, 'income');
      els.todaySum.textContent = '支出 ¥' + money(ex) + (inc ? ' · 收入 ¥' + money(inc) : '');
      els.todayList.innerHTML = '<div class="records">' + todays.map(recordRow).join('') + '</div>';
    } else {
      els.todaySum.textContent = '';
      els.todayList.innerHTML = emptyBox('🫧', '今天还没有记账', '在上面的输入框写一句话，比如<b>「午饭 18」</b>', true);
    }

    // 本月分类
    if (st.byCategory.length) {
      els.homeCats.innerHTML = st.byCategory.slice(0, 6).map(function (c) {
        return '<div class="cat-tile" style="--c:' + c.color + '">' +
          '<span class="ct-emoji">' + c.emoji + '</span>' +
          '<span class="ct-name">' + esc(c.id) + '</span>' +
          '<span class="ct-amt">¥' + C.moneyShort(c.amount) + '</span>' +
          '<span class="ct-bar"><i style="width:' + c.pct.toFixed(1) + '%"></i></span>' +
          '</div>';
      }).join('');
    } else {
      els.homeCats.innerHTML = '<p class="muted small" style="padding:2px 4px">记几笔之后，这里会出现分类占比</p>';
    }
  }

  function animateAmount(el, to) {
    var from = state.shownExpense || 0;
    state.shownExpense = to;
    if (reduceMotion || from === to) {
      el.textContent = '¥' + money(to);
      return;
    }
    var start = performance.now(), dur = 520;
    function frame(t) {
      var p = Math.min(1, (t - start) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = '¥' + money(Math.round(from + (to - from) * e));
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ================================================================== *
   * 明细
   * ================================================================== */
  function fillCatSelect(select, keep) {
    var current = keep || select.value || 'all';
    var options = ['<option value="all">全部分类</option>'];
    C.EXPENSE_CATS.forEach(function (c) {
      options.push('<option value="' + esc(c.id) + '">' + c.emoji + ' ' + esc(c.id) + '</option>');
    });
    C.INCOME_CATS.forEach(function (c) {
      options.push('<option value="' + esc(c.id) + '">' + c.emoji + ' ' + esc(c.id) + '（收入）</option>');
    });
    select.innerHTML = options.join('');
    select.value = (C.META[current] || current === 'all') ? current : 'all';
  }

  function filteredRecords() {
    var list = state.records.filter(function (r) { return r.date.slice(0, 7) === state.ym; });
    if (state.type !== 'all') list = list.filter(function (r) { return r.type === state.type; });
    if (state.cat !== 'all') list = list.filter(function (r) { return r.category === state.cat; });
    if (state.q) {
      var q = state.q.toLowerCase();
      list = list.filter(function (r) {
        return (r.note + ' ' + r.category).toLowerCase().indexOf(q) !== -1;
      });
    }
    return list.sort(sortRec);
  }

  function renderList() {
    var st = C.statsForMonth(state.records, state.ym);
    var now = new Date();
    els.listMonth.textContent = C.monthLabel(state.ym);
    els.listSummary.textContent = '支出 ¥' + money(st.expense) + ' · 收入 ¥' + money(st.income);
    els.listNext.disabled = state.ym >= C.monthKey(now);

    var list = filteredRecords();
    var monthTotal = state.records.filter(function (r) { return r.date.slice(0, 7) === state.ym; }).length;

    if (!list.length) {
      if (!monthTotal) {
        els.listBody.innerHTML = emptyBox('🗓️', '这个月还没有记录', '回到首页，用一句话记下第一笔', false);
      } else {
        els.listBody.innerHTML = emptyBox('🔍', '没有符合条件的记录', '换个关键词或分类试试', false);
      }
      return;
    }

    var groups = {}, order = [];
    list.forEach(function (r) {
      if (!groups[r.date]) { groups[r.date] = []; order.push(r.date); }
      groups[r.date].push(r);
    });
    order.sort().reverse();

    els.listBody.innerHTML = '<div class="muted small" style="padding:0 4px 6px">共 ' + list.length + ' 笔</div>' +
      order.map(function (date) {
        var rows = groups[date];
        var ex = sumCents(rows, 'expense'), inc = sumCents(rows, 'income');
        var right = [];
        if (ex) right.push('支出 ¥' + money(ex));
        if (inc) right.push('收入 +¥' + money(inc));
        return '<div class="day">' +
          '<div class="day-head"><span>' + C.dayLabel(date) + ' ' + C.weekdayLabel(date) + '</span><span>' + right.join(' · ') + '</span></div>' +
          '<div class="records">' + rows.map(recordRow).join('') + '</div>' +
          '</div>';
      }).join('');
  }

  /* ================================================================== *
   * 统计
   * ================================================================== */
  function monthDays(ym) {
    var p = ym.split('-').map(Number);
    return new Date(p[0], p[1], 0).getDate();
  }

  function renderStats() {
    var st = C.statsForMonth(state.records, state.ym);
    var prev = C.statsForMonth(state.records, C.shiftMonth(state.ym, -1));
    var now = new Date();
    els.statsMonth.textContent = C.monthLabel(state.ym);
    els.statsCaption.textContent = st.count + ' 笔 · ' + st.activeDays + ' 天有记录';
    els.statsNext.disabled = state.ym >= C.monthKey(now);

    var html = '';

    // 概览
    var days = (state.ym === C.monthKey(now)) ? now.getDate() : monthDays(state.ym);
    var bits = [];
    if (st.expense) {
      bits.push('本月日均支出 <b>¥' + money(Math.round(st.expense / Math.max(1, days))) + '</b>');
      if (st.maxRecord) {
        bits.push('最大一笔是 <b>' + C.dayLabel(st.maxRecord.date) + '</b> 的「' + esc(st.maxRecord.note) + '」<b>¥' + money(st.maxRecord.cents) + '</b>');
      }
      if (prev.expense) {
        var diff = st.expense - prev.expense;
        bits.push(diff >= 0 ? '比上月多花 <b>¥' + money(diff) + '</b>' : '比上月少花 <b>¥' + money(-diff) + '</b>');
      }
      if (st.byCategory[0]) {
        bits.push('<b>' + esc(st.byCategory[0].id) + '</b> 占了 ' + Math.round(st.byCategory[0].pct) + '%');
      }
    } else {
      bits.push('这个月还没有支出记录');
    }

    html += '<section class="card">' +
      '<div class="stat-grid">' +
        '<div class="stat"><span>支出</span><b>¥' + money(st.expense) + '</b></div>' +
        '<div class="stat"><span>收入</span><b class="income">+¥' + money(st.income) + '</b></div>' +
        '<div class="stat"><span>结余</span><b class="' + (st.balance < 0 ? 'negative' : '') + '">' + signed(st.balance) + '</b></div>' +
      '</div>' +
      '<p class="insight">' + bits.join(' · ') + '</p>' +
    '</section>';

    // 分类占比
    if (st.byCategory.length) {
      var shown = st.byCategory.slice(0, 5);
      var restAmt = st.byCategory.slice(5).reduce(function (a, c) { return a + c.amount; }, 0);
      if (restAmt) {
        shown = shown.concat([{ id: '其他分类', amount: restAmt, color: '#64748b', emoji: '…', pct: restAmt / st.expense * 100 }]);
      }
      var offset = 0;
      var slices = shown.map(function (c) {
        var len = Math.max(0, Math.min(100, c.pct) - (c.pct > 1.5 ? 0.7 : 0));
        var s = '<circle class="slice" cx="60" cy="60" r="46" pathLength="100" stroke="' + c.color + '"' +
          ' stroke-dasharray="' + len.toFixed(2) + ' ' + (100 - len).toFixed(2) + '"' +
          ' stroke-dashoffset="' + (-offset).toFixed(2) + '"></circle>';
        offset += c.pct;
        return s;
      }).join('');

      html += '<section class="card" style="margin-top:12px">' +
        '<div class="card-head"><h2>分类占比</h2><span class="muted small">共 ¥' + money(st.expense) + '</span></div>' +
        '<div class="donut-row">' +
          '<div class="donut-wrap">' +
            '<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="分类占比图">' +
              '<circle class="donut-bg" cx="60" cy="60" r="46"></circle>' + slices +
            '</svg>' +
            '<div class="donut-center"><b>¥' + C.moneyShort(st.expense) + '</b><span>本月支出</span></div>' +
          '</div>' +
          '<div class="legend">' + shown.map(function (c) {
            return '<div class="legend-row">' +
              '<i class="legend-dot" style="--c:' + c.color + '"></i>' +
              '<span class="legend-name">' + esc(c.id) + ' · ' + Math.round(c.pct) + '%</span>' +
              '<span class="legend-amt">¥' + C.moneyShort(c.amount) + '</span>' +
              '</div>';
          }).join('') + '</div>' +
        '</div>' +
      '</section>';
    } else {
      html += '<section class="card" style="margin-top:12px">' + emptyBox('📊', '还没有数据可以画图', '记几笔之后，这里会出现分类占比', false) + '</section>';
    }

    // 近 7 天
    var end = (state.ym === C.monthKey(now)) ? now : new Date(Number(state.ym.slice(0, 4)), Number(state.ym.slice(5, 7)), 0);
    var days7 = C.lastNDays(state.records, 7, end);
    var max = Math.max.apply(null, days7.map(function (d) { return d.amount; }).concat([1]));
    var todayKey = C.dateKey(now);
    var rangeText = days7[0].md + '–' + days7[6].md;
    var weekSum = days7.reduce(function (a, d) { return a + d.amount; }, 0);

    html += '<section class="card" style="margin-top:12px">' +
      '<div class="card-head"><h2>近 7 天</h2><span class="muted small">' + rangeText + ' · ¥' + C.moneyShort(weekSum) + '</span></div>' +
      '<div class="bars">' + days7.map(function (d) {
        var h = d.amount ? Math.max(4, d.amount / max * 100) : 2;
        return '<div class="bar' + (d.key === todayKey ? ' is-today' : '') + '">' +
          '<b>' + (d.amount ? Math.round(d.amount / 100) : '') + '</b>' +
          '<i style="height:' + h.toFixed(1) + '%"></i>' +
          '<span>' + d.wd + '</span>' +
          '</div>';
      }).join('') + '</div>' +
    '</section>';

    els.statsBody.innerHTML = html;
  }

  /* ================================================================== *
   * 我的
   * ================================================================== */
  function renderMe() {
    els.budgetInput.value = state.budget > 0 ? String(state.budget / 100) : '';
    var st = C.statsForMonth(state.records, C.monthKey(new Date()));
    if (state.budget > 0) {
      els.budgetHint.textContent = '已用 ' + Math.round(st.expense / state.budget * 100) + '%';
    } else {
      els.budgetHint.textContent = '未设置';
    }
    els.dataCount.textContent = state.records.length + ' 笔记录';
    els.storageNote.textContent = state.storageOK
      ? '检测到浏览器本地存储可用，数据会自动保存。'
      : '⚠️ 当前环境限制了 localStorage，这次的数据不会被保存。建议用本地服务器打开，或换一个浏览器。';
  }

  /* ================================================================== *
   * 视图切换
   * ================================================================== */
  function setView(name) {
    state.view = name;
    $$('.view').forEach(function (v) {
      v.classList.toggle('is-active', v.id === 'view-' + name);
    });
    $$('.tab').forEach(function (t) {
      var on = t.dataset.tab === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function renderAll() {
    renderHome();
    renderList();
    renderStats();
    renderMe();
  }

  /* ================================================================== *
   * 输入预览与提交
   * ================================================================== */
  function updatePreview() {
    var text = els.entry.value.trim();
    if (!text) {
      els.preview.innerHTML = '';
      els.preview.classList.remove('show');
      return;
    }
    var res = C.parseInput(text, new Date());
    var html = '';
    var total = 0;
    res.items.forEach(function (it) {
      total += it.cents;
      var m = metaOf(it.category);
      html += '<span class="pv' + (it.type === 'income' ? ' income' : '') + '">' +
        m.emoji + ' ' + esc(it.category) +
        ' <em>' + (it.type === 'income' ? '+' : '') + '¥' + C.trimMoney(it.cents) + '</em> ' +
        esc(it.dateLabel) + '</span>';
    });
    if (res.errors.length) {
      html += '<span class="pv warn">⚠️ ' + res.errors.length + ' 段没找到金额</span>';
    }
    if (res.items.length > 1) {
      html += '<span class="pv-total">共 ¥' + money(total) + '</span>';
    }
    els.preview.innerHTML = html;
    els.preview.classList.toggle('show', !!html);
  }

  function shake() {
    els.composer.classList.remove('shake');
    void els.composer.offsetWidth;
    els.composer.classList.add('shake');
    setTimeout(function () { els.composer.classList.remove('shake'); }, 420);
    if (navigator.vibrate) navigator.vibrate([12, 40, 12]);
  }

  function addEntry(e) {
    if (e) e.preventDefault();
    var text = els.entry.value.trim();
    if (!text) { shake(); toast('先写一句，比如「午饭 18」'); return; }
    var res = C.parseInput(text, new Date());
    if (!res.items.length) {
      toast(res.errors.length ? '没找到金额，试试「午饭 18」' : '没听懂，试试「午饭 18」');
      shake();
      return;
    }
    var base = Date.now();
    var added = res.items.map(function (it, i) {
      return {
        id: uid(), cents: it.cents, type: it.type, category: it.category,
        note: it.note.slice(0, 40), date: it.date, ts: base + i
      };
    });
    state.records = added.concat(state.records).sort(sortRec);
    state.lastBatch = added.map(function (r) { return r.id; });
    save();

    els.entry.value = '';
    els.preview.innerHTML = '';
    els.preview.classList.remove('show');
    renderAll();
    setView('home');

    var sum = added.reduce(function (a, r) { return a + r.cents; }, 0);
    toast('已记 ' + added.length + ' 笔 · ¥' + money(sum), {
      action: '撤销',
      onAction: undoBatch
    });
    if (navigator.vibrate) navigator.vibrate(8);
  }

  function undoBatch() {
    if (!state.lastBatch || !state.lastBatch.length) return;
    state.records = state.records.filter(function (r) { return state.lastBatch.indexOf(r.id) === -1; });
    state.lastBatch = null;
    save();
    renderAll();
    toast('已撤销');
  }

  /* ================================================================== *
   * 编辑弹层
   * ================================================================== */
  function openModal(html) {
    els.modal.innerHTML = html;
    els.modal.classList.add('show');
    els.modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    if (!els.modal.classList.contains('show')) return;
    els.modal.classList.remove('show');
    els.modal.setAttribute('aria-hidden', 'true');
    els.modal.innerHTML = '';
    document.body.style.overflow = '';
    state.editingId = null;
  }

  function openEditor(id) {
    var r = state.records.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    state.editingId = id;
    var cats = r.type === 'income' ? C.INCOME_CATS : C.EXPENSE_CATS;
    var catOptions = cats.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === r.category ? ' selected' : '') + '>' + c.emoji + ' ' + esc(c.id) + '</option>';
    }).join('');

    openModal(
      '<div class="modal-bg" data-close></div>' +
      '<form class="sheet" id="editForm">' +
        '<div class="grabber"></div>' +
        '<div class="sheet-head"><h2>编辑记录</h2><button type="button" class="sheet-close" data-close aria-label="关闭">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>' +
        '</button></div>' +
        '<div class="field"><label for="eAmount">金额（元）</label>' +
          '<input id="eAmount" type="number" min="0.01" step="0.01" inputmode="decimal" value="' + (r.cents / 100).toFixed(2) + '" required>' +
        '</div>' +
        '<div class="field"><label>类型</label>' +
          '<div class="seg" id="eType">' +
            '<button type="button" data-t="expense" class="' + (r.type === 'expense' ? 'active' : '') + '">支出</button>' +
            '<button type="button" data-t="income" class="' + (r.type === 'income' ? 'active' : '') + '">收入</button>' +
          '</div>' +
        '</div>' +
        '<div class="field"><label for="eCat">分类</label><select id="eCat">' + catOptions + '</select></div>' +
        '<div class="field"><label for="eNote">备注</label><input id="eNote" type="text" maxlength="40" value="' + esc(r.note) + '"></div>' +
        '<div class="field"><label for="eDate">日期</label><input id="eDate" type="date" value="' + r.date + '" max="' + C.dateKey(new Date()) + '"></div>' +
        '<div class="sheet-actions">' +
          '<button type="button" class="btn-danger" id="eDelete">删除</button>' +
          '<button type="button" class="btn-ghost" data-close>取消</button>' +
          '<button type="submit" class="btn-save">保存</button>' +
        '</div>' +
      '</form>'
    );

    $('#eType').addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]');
      if (!b) return;
      $$('#eType button').forEach(function (x) { x.classList.toggle('active', x === b); });
      var type = b.dataset.t;
      var list = type === 'income' ? C.INCOME_CATS : C.EXPENSE_CATS;
      $('#eCat').innerHTML = list.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + c.emoji + ' ' + esc(c.id) + '</option>';
      }).join('');
    });

    $('#eDelete').addEventListener('click', function () { deleteRecord(r.id); });

    $('#editForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var amount = parseFloat($('#eAmount').value);
      if (!isFinite(amount) || amount <= 0) { toast('金额要大于 0'); return; }
      var type = $('#eType .active').dataset.t;
      var cat = $('#eCat').value;
      var note = $('#eNote').value.trim();
      var date = $('#eDate').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('日期格式不对'); return; }
      var idx = state.records.findIndex(function (x) { return x.id === r.id; });
      if (idx < 0) { closeModal(); return; }
      state.records[idx] = {
        id: r.id, cents: Math.round(amount * 100), type: type, category: cat,
        note: note || cat, date: date, ts: state.records[idx].ts
      };
      state.records.sort(sortRec);
      save();
      closeModal();
      renderAll();
      toast('已保存');
    });
  }

  function deleteRecord(id) {
    var idx = state.records.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    var removed = state.records[idx];
    state.records.splice(idx, 1);
    save();
    closeModal();
    renderAll();
    toast('已删除「' + removed.note + '」', {
      action: '撤销',
      onAction: function () {
        state.records.splice(Math.min(idx, state.records.length), 0, removed);
        state.records.sort(sortRec);
        save();
        renderAll();
      }
    });
  }

  /* ================================================================== *
   * 问答
   * ================================================================== */
  function paintAnswer(q, text) {
    var safe = esc(text).replace(/¥\s?[\d,]+(?:\.\d+)?/g, function (m) { return '<b>' + m + '</b>'; });
    els.qaAnswer.innerHTML = '<span class="q">' + esc(q) + '</span>' + safe;
  }

  function ask(q) {
    q = String(q || '').trim();
    if (!q) { els.qaInput.focus(); return; }
    var res = C.answer(q, state.records, { now: new Date(), budget: state.budget });
    paintAnswer(q, res.text);
    els.qaInput.value = '';
  }

  /* ================================================================== *
   * 导出 / 导入 / 演示数据
   * ================================================================== */
  function download(name, content, mime) {
    var blob = new Blob([content], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  function exportCsv() {
    if (!state.records.length) { toast('还没有记录可以导出'); return; }
    var rows = [['日期', '类型', '分类', '备注', '金额(元)']];
    state.records.slice().sort(sortRec).forEach(function (r) {
      rows.push([r.date, r.type === 'income' ? '收入' : '支出', r.category, r.note, (r.cents / 100).toFixed(2)]);
    });
    var csv = '\ufeff' + rows.map(function (row) {
      return row.map(function (cell) {
        return '"' + String(cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
    download('记一笔-账单-' + C.dateKey(new Date()) + '.csv', csv, 'text/csv;charset=utf-8');
    toast('CSV 已导出');
  }

  function exportJson() {
    var data = {
      app: '记一笔', version: 1, exportedAt: new Date().toISOString(),
      budget: state.budget, records: state.records
    };
    download('记一笔-备份-' + C.dateKey(new Date()) + '.json', JSON.stringify(data, null, 2), 'application/json');
    toast('备份已导出');
  }

  function importJsonFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var list = Array.isArray(data) ? data : data.records;
        if (!Array.isArray(list)) throw new Error('格式不正确');
        var existing = {};
        state.records.forEach(function (r) { existing[r.id] = true; });
        var added = 0;
        list.forEach(function (raw) {
          var r = normalizeRecord(raw);
          if (!r || existing[r.id]) return;
          existing[r.id] = true;
          state.records.push(r);
          added++;
        });
        state.records.sort(sortRec);
        save();
        renderAll();
        toast(added ? '已导入 ' + added + ' 笔' : '没有新的记录可导入');
      } catch (err) {
        toast('导入失败：文件不是有效的备份');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function confirmSheet(opts) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey);
        els.modal.removeEventListener('click', onClick);
        closeModal();
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') finish(false); }
      function onClick(e) {
        var b = e.target.closest('[data-confirm]');
        if (b) finish(b.dataset.confirm === '1');
      }
      openModal(
        '<div class="modal-bg" data-confirm="0"></div>' +
        '<div class="sheet" role="dialog" aria-modal="true">' +
          '<div class="grabber"></div>' +
          '<div class="sheet-head"><h2>' + esc(opts.title) + '</h2></div>' +
          '<p class="sheet-desc">' + esc(opts.body) + '</p>' +
          '<div class="sheet-actions">' +
            '<button type="button" class="btn-ghost" data-confirm="0">取消</button>' +
            '<button type="button" class="btn-save" data-confirm="1"' +
              (opts.danger ? ' style="background:linear-gradient(155deg,#fda4af,#f43f5e);color:#2b0408"' : '') + '>' + esc(opts.ok || '确定') + '</button>' +
          '</div>' +
        '</div>'
      );
      els.modal.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
    });
  }

  function seedDemo() {
    var has = state.records.length > 0;
    var p = has
      ? confirmSheet({ title: '载入示例账单？', body: '当前的 ' + state.records.length + ' 笔记录会被示例数据替换。', ok: '载入', danger: true })
      : Promise.resolve(true);
    p.then(function (ok) {
      if (!ok) return;
      state.records = C.demoRecords(new Date());
      state.budget = 150000;
      save();
      renderAll();
      setView('home');
      toast('已载入示例账单，随便点开看看');
    });
  }

  function clearAll() {
    if (!state.records.length) { toast('本来就是空的'); return; }
    confirmSheet({
      title: '清空全部记录？',
      body: '共 ' + state.records.length + ' 笔记录，清空后不可恢复。建议先导出 JSON 备份。',
      ok: '清空', danger: true
    }).then(function (ok) {
      if (!ok) return;
      state.records = [];
      save();
      renderAll();
      toast('已清空');
    });
  }

  /* ================================================================== *
   * 轻提示
   * ================================================================== */
  function toast(msg, opts) {
    opts = opts || {};
    els.toast.innerHTML = '<span>' + esc(msg) + '</span>' +
      (opts.action ? '<button type="button" class="toast-act">' + esc(opts.action) + '</button>' : '');
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, opts.action ? 6000 : 2400);
    if (opts.action) {
      $('.toast-act', els.toast).addEventListener('click', function () {
        els.toast.classList.remove('show');
        if (opts.onAction) opts.onAction();
      });
    }
  }

  /* ================================================================== *
   * 事件绑定
   * ================================================================== */
  function bind() {
    els.composer.addEventListener('submit', addEntry);
    els.entry.addEventListener('input', updatePreview);

    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-tab]');
      if (tab) { setView(tab.dataset.tab); return; }

      var rec = e.target.closest('[data-record]');
      if (rec) { openEditor(rec.dataset.record); return; }

      var fill = e.target.closest('[data-fill]');
      if (fill) {
        els.entry.value = '午饭 18，奶茶 12';
        updatePreview();
        els.entry.focus();
        els.entry.setSelectionRange(els.entry.value.length, els.entry.value.length);
        return;
      }

      var qa = e.target.closest('[data-qa]');
      if (qa) {
        setView('stats');
        els.qaInput.value = qa.dataset.qa;
        ask(qa.dataset.qa);
      }
    });

    els.listPrev.addEventListener('click', function () { state.ym = C.shiftMonth(state.ym, -1); renderList(); renderStats(); });
    els.listNext.addEventListener('click', function () {
      if (state.ym >= C.monthKey(new Date())) return;
      state.ym = C.shiftMonth(state.ym, 1); renderList(); renderStats();
    });
    els.statsPrev.addEventListener('click', function () { state.ym = C.shiftMonth(state.ym, -1); renderList(); renderStats(); });
    els.statsNext.addEventListener('click', function () {
      if (state.ym >= C.monthKey(new Date())) return;
      state.ym = C.shiftMonth(state.ym, 1); renderList(); renderStats();
    });

    els.listSearch.addEventListener('input', function () {
      state.q = els.listSearch.value.trim();
      renderList();
    });
    els.listCat.addEventListener('change', function () {
      state.cat = els.listCat.value;
      renderList();
    });
    els.listType.addEventListener('click', function (e) {
      var b = e.target.closest('[data-type]');
      if (!b) return;
      state.type = b.dataset.type;
      $$('button', els.listType).forEach(function (x) { x.classList.toggle('active', x === b); });
      renderList();
    });

    els.saveBudget.addEventListener('click', function () {
      var v = parseFloat(els.budgetInput.value);
      if (!isFinite(v) || v < 0) { toast('请输入一个有效的预算金额'); return; }
      state.budget = Math.round(v * 100);
      save();
      renderHome();
      renderMe();
      toast('预算已更新');
    });

    els.exportCsv.addEventListener('click', exportCsv);
    els.exportJson.addEventListener('click', exportJson);
    els.importJson.addEventListener('click', function () { els.importFile.click(); });
    els.importFile.addEventListener('change', function () {
      importJsonFile(els.importFile.files[0]);
      els.importFile.value = '';
    });
    els.seedDemo.addEventListener('click', seedDemo);
    els.clearAll.addEventListener('click', clearAll);

    els.qaForm.addEventListener('submit', function (e) {
      e.preventDefault();
      ask(els.qaInput.value);
    });

    els.modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.modal.classList.contains('show')) closeModal();
    });

    // 桌面端：点底栏「记一笔」时聚焦输入框
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        if (t.dataset.tab === 'home') {
          setTimeout(function () {
            if (window.innerWidth > 720) els.entry.focus({ preventScroll: true });
          }, 120);
        }
      });
    });
  }

  /* ================================================================== *
   * 启动
   * ================================================================== */
  function init() {
    load();
    if (params.get('seed') === '1' || params.get('demo') === '1') {
      state.records = C.demoRecords(new Date());
      state.budget = 150000;
      save();
    }

    fillCatSelect(els.listCat, 'all');
    bind();
    renderAll();

    var view = params.get('view');
    if (view && ['home', 'list', 'stats', 'me'].indexOf(view) !== -1) setView(view);

    if (!state.storageOK) {
      setTimeout(function () { toast('当前环境无法本地保存，数据只在本次有效'); }, 600);
    }

    // 部署到 HTTPS 时注册 Service Worker，可安装到主屏幕并离线打开
    var canSW = 'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
    if (canSW) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
