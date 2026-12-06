/* module-cards.js - Kharcha "Cards" module. Plain script, no libraries, works offline, ASCII only.
   Needs window.Kharcha (core) and window.CARD_KB (card-kb.js, loaded first).
   Core contract: see docs/MODULE-API.md  (getModuleData / setModuleData, optional rerender).
   The maths is copied from card-compass/engine.js under the CardsCore namespace so it cannot clash with the core.
   Everything shown is DRAFT: unverified knowledge, never treat as final. */
(function () {
  'use strict';

  /* ======================= CardsCore: copied/simplified engine ======================= */
  var SYS = { statementDay: 1, pvPoints: 0.25, renewalMonth: 1 };
  var g = function (U, k) { return U[k] || 0; };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var parseIso = function (s) { return new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))); };
  var daysIn = function (y, m) { return new Date(y, m + 1, 0).getDate(); };
  var addDays = function (s, n) { var d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
  var quarterKey = function (s) { return s.slice(0, 4) + '-Q' + (Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1); };

  function cycleStartFor(dateIso, sd) {
    var d = parseIso(dateIso), y = d.getFullYear(), m = d.getMonth(), start = Math.min(sd + 1, daysIn(y, m));
    if (d.getDate() < start) { m -= 1; if (m < 0) { m = 11; y -= 1; } start = Math.min(sd + 1, daysIn(y, m)); }
    return iso(new Date(y, m, start));
  }
  function cycleEndFor(startIso, sd) {
    var d = parseIso(startIso), y = d.getFullYear(), m = d.getMonth() + 1;
    if (m > 11) { m = 0; y += 1; }
    return addDays(iso(new Date(y, m, Math.min(sd + 1, daysIn(y, m)))), -1);
  }
  function eff(card, f) { var v = card[f]; return (v == null || v === '') ? SYS[f] : v; }
  function cycleStartCard(card, date) { var sd = eff(card, 'statementDay'); return sd >= 28 ? cycleStartFor(date, 0) : cycleStartFor(date, sd); }
  function periodKey(card, p, date) {
    if (p === 'cycle') return cycleStartCard(card, date);
    if (p === 'month') return date.slice(0, 7);
    if (p === 'quarter') return quarterKey(date);
    var rm = eff(card, 'renewalMonth'), y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
    return (m >= rm ? y : y - 1) + '-m' + rm;
  }
  function inrs(n) { // "Rs 1,50,000" in Indian grouping, ASCII only
    n = Math.round(n); var neg = n < 0; n = Math.abs(n); var s = String(n), last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + 'Rs ' + last;
  }
  function nf(n, d) { return Number(n).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 0 : d }); }

  // Kharcha category name -> engine category id
  var CATMAP = { 'Groceries': 'groceries', 'Vegetables & fruits': 'groceries', 'Dining & delivery': 'dining', 'Fuel': 'fuel', 'Transport': 'general',
    'Utilities & bills': 'utilities', 'Rent & society': 'rent', 'Household help': 'general', 'Medical': 'general', 'Education': 'education',
    'Shopping': 'online', 'Travel': 'travel', 'Entertainment': 'general', 'Insurance': 'insurance', 'Gifts & donations': 'general',
    'Repairs & home': 'general', 'Personal care': 'general', 'Tax & government': 'tax', 'Other': 'general' };
  function catId(name) { return CATMAP[name] || 'general'; }

  /* evaluate one payment against a card's state U. card = engine card (see toEngine). Returns a result object. */
  function evaluate(card, U, date, amount, cat) {
    var pv = card.pointValue, base = card.baseRate;
    var out = { cardId: card.id, amount: amount, points: 0, basePts: 0, bonusPts: 0, value: 0, baseVal: 0, bonusVal: 0, msVal: 0, net: 0, yieldPct: 0,
      excluded: false, capHit: false, used: [], ms: [], notes: [], unlock: null, ccKey: null, ccPts: 0 };
    if ((card.excludedCats || []).indexOf(cat) >= 0) { out.excluded = true; return out; }
    var ck = periodKey(card, 'cycle', date), cs = g(U, 'cs|' + ck), remaining = amount, basePts = base * amount / 100, bonusPts = 0;
    var cands = (card.rules || []).filter(function (r) { return r.rate > base && (r.cats.indexOf('*') >= 0 || r.cats.indexOf(cat) >= 0); }).map(function (r) {
      var extra = (r.rate - base) / 100, lo = Math.max(cs, num(r.minCycle)), hi = Math.min(cs + amount, num(r.maxCycle) > 0 ? num(r.maxCycle) : Infinity);
      var slab = Math.max(0, hi - lo), capSpend = Infinity, capKey = null;
      if (r.cap && num(r.cap.amount) > 0) {
        capKey = 'cap|' + r.id + '|' + r.cap.period + '|' + periodKey(card, r.cap.period, date);
        var used = g(U, capKey); capSpend = r.cap.kind === 'spend' ? Math.max(0, r.cap.amount - used) : Math.max(0, r.cap.amount - used) / extra;
      }
      if (num(r.minCycle) > cs && capSpend > 0 && !out.unlock) out.unlock = { need: num(r.minCycle) - cs, rule: r };
      return { r: r, extra: extra, take: Math.min(slab, capSpend), slab: slab, capSpend: capSpend, capKey: capKey };
    }).sort(function (a, b) { return b.r.rate - a.r.rate; });
    cands.forEach(function (c) {
      var take = Math.min(remaining, c.take);
      if (take > 0) { var p = take * c.extra; bonusPts += p; remaining -= take; out.used.push({ rule: c.r, take: take, pts: p, capKey: c.capKey, kind: c.r.cap && c.r.cap.kind }); }
      if (c.capSpend < c.slab && c.capSpend < amount) out.capHit = true;
    });
    var total = basePts + bonusPts;
    // per-category monthly caps on total points (not in the original engine; needed for the draft cards)
    (card.catCaps || []).forEach(function (cc) {
      if (cc.cats.indexOf(cat) < 0) return;
      var key = 'cc|' + cc.field + '|' + cc.period + '|' + periodKey(card, cc.period, date), room = Math.max(0, cc.points - g(U, key));
      if (total > room) { var cut = total - room, fb = Math.min(bonusPts, cut); bonusPts -= fb; total = room; out.capHit = true; out.notes.push('capcat'); }
      out.ccKey = key; out.ccPts = total;
    });
    if (num(card.cycleCapPoints) > 0) {
      var rem = Math.max(0, card.cycleCapPoints - g(U, 'pts|' + ck));
      if (total > rem) { var cut2 = total - rem, fb2 = Math.min(bonusPts, cut2); bonusPts -= fb2; total = rem; out.capHit = true; out.notes.push('cyclecap'); if (out.ccKey) out.ccPts = total; }
    }
    out.basePts = total - bonusPts; out.bonusPts = bonusPts; out.points = total; out.baseVal = out.basePts * pv; out.bonusVal = bonusPts * pv;
    (card.milestones || []).forEach(function (m) {
      if (!(m.target > 0 && m.value > 0)) return;
      var spent = g(U, 'sp|' + m.period + '|' + periodKey(card, m.period, date)), left = Math.max(0, m.target - spent), part = Math.min(amount, left);
      if (part > 0) { var v = part / m.target * m.value; out.msVal += v; out.ms.push({ name: m.name, part: part, value: v, left: left - part, target: m.target, fullValue: m.value }); }
    });
    out.value = out.baseVal + out.bonusVal + out.msVal; out.net = out.value; out.yieldPct = amount > 0 ? out.net / amount * 100 : 0;
    return out;
  }
  function applySpend(card, U, date, amount, cat, res) {
    var ck = periodKey(card, 'cycle', date);
    U['all|' + ck] = g(U, 'all|' + ck) + amount; U['pts|' + ck] = g(U, 'pts|' + ck) + res.points;
    if (res.excluded) return;
    U['cs|' + ck] = g(U, 'cs|' + ck) + amount;
    ['cycle', 'month', 'quarter', 'year'].forEach(function (p) { var k = 'sp|' + p + '|' + periodKey(card, p, date); U[k] = g(U, k) + amount; });
    res.used.forEach(function (u) { if (u.capKey) U[u.capKey] = g(U, u.capKey) + (u.kind === 'spend' ? u.take : u.pts); });
    if (res.ccKey) U[res.ccKey] = g(U, res.ccKey) + res.points;
  }
  /* plain-language reasons, ASCII only */
  function explain(res, card) {
    var L = [], cb = card.earnType === 'cashback';
    if (res.excluded) { L.push('This category earns nothing on this card.'); return L; }
    if (cb) L.push('Earns about ' + inrs(res.value) + ' cashback (' + nf(res.yieldPct, 2) + '%).');
    else L.push('Earns ' + nf(res.points) + ' points, worth about ' + inrs(res.value) + ' (' + nf(res.yieldPct, 2) + '%).');
    res.used.forEach(function (u) { L.push('"' + u.rule.name + '" adds ' + nf(u.pts) + ' bonus points on ' + inrs(u.take) + '.'); });
    res.ms.forEach(function (m) { L.push('Counts ' + inrs(m.part) + ' towards "' + m.name + '", worth about ' + inrs(m.value) + ' pro rata. It is real only if you reach ' + inrs(m.target) + ' in the period.'); });
    if (res.unlock) L.push('Spend ' + inrs(res.unlock.need) + ' more on this card this cycle to unlock "' + res.unlock.rule.name + '".');
    if (res.capHit) L.push('A cap limits the reward on part of this payment.');
    return L;
  }
  /* turn an adapted KB card plus the user's settings into an engine card. ctx = {merchant, prime} drops merchant-only rules that do not apply. */
  function toEngine(ad, cfg, ctx) {
    var c = ad.card, pvSet = cfg && cfg.pointValue != null && cfg.pointValue !== '', pv = pvSet ? num(cfg.pointValue) : (c.pointValue != null ? c.pointValue : SYS.pvPoints);
    ctx = ctx || {};
    var e = { id: c.id, name: c.name, earnType: c.earnType, baseRate: c.baseRate, pointValue: pv, excludedCats: c.excludedCats || [], catCaps: c.catCaps || [],
      cycleCapPoints: c.cycleCapPoints, annualFee: c.annualFee, waiverSpend: c.waiverSpend, statementDay: cfg && cfg.statementDay ? num(cfg.statementDay) : null,
      renewalMonth: cfg && cfg.renewalMonth ? num(cfg.renewalMonth) : null };
    e.rules = (c.rules || []).filter(function (r) { return !r.req || (r.req.merchant === ctx.merchant && (r.req.prime == null || r.req.prime === !!ctx.prime)); });
    e.milestones = (c.milestones || []).map(function (m) { return { id: m.id, name: m.name, target: m.target, period: m.period, value: (m.points || 0) * pv, points: m.points }; });
    return e;
  }
  /* replay entries (already filtered to this card) into a fresh state */
  function replay(card, rows) {
    var U = {};
    rows.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0); }).forEach(function (r) {
      var cat = catId(r.category), res = evaluate(card, U, r.date, r.amount, cat); applySpend(card, U, r.date, r.amount, cat, res);
    });
    return U;
  }
  function progress(card, U, today) {
    var ck = periodKey(card, 'cycle', today), sd = eff(card, 'statementDay'), cs = cycleStartCard(card, today);
    var ys = periodKey(card, 'year', today), yr = ys.split('-m');
    return { cycleStart: cs, cycleEnd: cycleEndFor(cs, sd >= 28 ? 0 : sd), cycleSpend: g(U, 'cs|' + ck), cycleAll: g(U, 'all|' + ck), cyclePts: g(U, 'pts|' + ck),
      quarterSpend: g(U, 'sp|quarter|' + periodKey(card, 'quarter', today)), yearSpend: g(U, 'sp|year|' + ys), quarterKey: periodKey(card, 'quarter', today), yearKey: ys,
      yearStart: yr[0] + '-' + pad(num(yr[1])) + '-01', ck: ck };
  }
  function rank(items, amount, today, cat, ctx) { // items: [{ad, cfg, U}]
    var rows = items.map(function (it) {
      var card = toEngine(it.ad, it.cfg, ctx), res = evaluate(card, it.U, today, amount, cat);
      return { ad: it.ad, card: card, res: res, lines: explain(res, card) };
    });
    rows.sort(function (a, b) { return (b.res.net - a.res.net) || (b.res.points - a.res.points); });
    return rows;
  }
  window.CardsCore = { evaluate: evaluate, applySpend: applySpend, explain: explain, toEngine: toEngine, replay: replay, progress: progress, rank: rank, periodKey: periodKey, catId: catId, inrs: inrs, cycleStartFor: cycleStartFor, cycleEndFor: cycleEndFor, CATMAP: CATMAP, SYS: SYS };

  /* ======================= data and matching ======================= */
  var K = null, mem = null;
  var UI = { adv: { amount: '', cat: 'Shopping', merchant: '' }, advOut: null, open: {}, err: '' };
  var todayIso = function () { return window.__cardsToday || iso(new Date()); };
  function load() {
    var d = null;
    try { d = K && K.getModuleData ? K.getModuleData('cards') : mem; } catch (e) { d = null; }
    d = d && typeof d === 'object' ? d : { v: 1, held: {}, prime: true };
    d.held = d.held || {}; if (d.prime == null) d.prime = true; return d;
  }
  function save(d) {
    try { if (K && K.setModuleData) { K.setModuleData('cards', d); UI.err = ''; } else { mem = d; UI.err = 'Settings are not saved: the core has no setModuleData yet.'; } } catch (e) { mem = d; UI.err = 'Could not save: ' + e.message; }
  }
  function methodsList() { try { return (K.state.lists.value.methods || []).filter(function (m) { return m.t === 'card'; }); } catch (e) { return []; } }
  function categoriesList() { try { return K.state.lists.value.categories.map(function (c) { return c.n; }); } catch (e) { return Object.keys(CATMAP); } }
  function guessMethod(ad) {
    var ms = methodsList(), best = '';
    ms.forEach(function (m) {
      if (best) return;
      var names = [m.n].concat(String(m.a || '').split(',')).map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) { return x.length >= 3; });
      names.forEach(function (nm) { ad.aliases.concat([ad.name.toLowerCase()]).forEach(function (al) { if (!best && (nm.indexOf(al) >= 0 || (nm.length >= 4 && al.indexOf(nm) >= 0))) best = m.n; }); });
    });
    return best;
  }
  function chosenMethod(ad, cfg) { return cfg && cfg.method != null ? cfg.method : guessMethod(ad); }
  function entriesFor(ad, cfg) {
    var ch = String(chosenMethod(ad, cfg) || '').toLowerCase(), ex = [ad.name.toLowerCase()].concat(ad.aliases);
    return K.liveEntries().filter(function (e) {
      var m = String(e.method || '').toLowerCase(); if (!m) return false;
      return (ch && m === ch) || ex.indexOf(m) >= 0;
    }).map(function (e) { return { date: e.date, amount: num(e.amount), category: e.category, created: e.created }; }).filter(function (r) { return r.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(r.date); });
  }
  function stateOf(ad, cfg) {
    var card = toEngine(ad, cfg, {}), rows = entriesFor(ad, cfg), U = replay(card, rows);
    return { card: card, rows: rows, U: U, prog: progress(card, U, todayIso()) };
  }
  function assumptionsFor(ad, cfg, st) {
    var a = ad.assumptions.slice(), m = ad.missing.slice();
    if (!cfg.statementDay) a.push('Statement date not set: assuming the statement is on day 1 of the month.');
    if (!cfg.renewalMonth) a.push('Card renewal month not set: assuming the card year starts in January.');
    if (cfg.pointValue == null || cfg.pointValue === '') { if (ad.card.pointValue == null) a.push('Point value not set: assuming Rs ' + SYS.pvPoints + ' per point (edit it above).'); }
    if (!chosenMethod(ad, cfg) && st.rows.length === 0) m.push('No Kharcha payment method is linked to this card yet, so progress shows zero. Pick one above.');
    if (ad.card.earnType === 'points' && ad.card.milestones.length) a.push('Milestone value counts pro rata and is real only if the target is reached.');
    a.push('Fee platform charges (for example on rent or tax payments) are ignored.');
    return { assumptions: a, missing: m };
  }

  /* ======================= UI ======================= */
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function css() {
    if (document.getElementById('kcCss')) return;
    var s = document.createElement('style'); s.id = 'kcCss';
    s.textContent = '.kc{padding:4px 0 24px}.kc h2{font-size:20px;margin:6px 0}.kc h3{font-size:16px;margin:14px 0 6px}.kc .box{background:#fff;border:1px solid var(--line,#ddd);border-radius:14px;padding:12px;margin:10px 0}' +
      '.kc .draft{display:inline-block;background:#fff3cd;color:#7a5200;border:1px solid #e6c36a;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700}' +
      '.kc .chip{display:inline-block;border-radius:8px;padding:1px 7px;font-size:12px;font-weight:700;margin-left:4px;background:#eee;color:#444}.kc .chip.high{background:#dff3e3;color:#17642b}.kc .chip.medium{background:#fff3cd;color:#7a5200}.kc .chip.low{background:#fde0de;color:#9a1b12}' +
      '.kc .bar{height:10px;background:#eceff3;border-radius:6px;overflow:hidden;margin:3px 0 2px}.kc .bar i{display:block;height:100%;background:var(--brand,#2a6f4f)}.kc .bar i.done{background:#17802f}' +
      '.kc .small{font-size:13px;color:#555}.kc ul{margin:4px 0 4px 18px;padding:0}.kc li{margin:3px 0}.kc .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}' +
      '.kc input,.kc select{font:inherit;padding:8px;border:1px solid var(--line,#ccc);border-radius:9px;max-width:100%;min-width:0}.kc input.s{width:84px}.kc label{font-size:13px;color:#444;display:flex;flex-direction:column;gap:2px}' +
      '.kc .hold{display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid #eee}.kc .rk{border-left:4px solid var(--brand,#2a6f4f);padding-left:10px;margin:10px 0}.kc .warn{color:#8a4b00}.kc .err{color:#b3261e}.kc details summary{cursor:pointer;font-weight:600;margin:6px 0}';
    document.head.appendChild(s);
  }
  function bar(label, have, goal, right) {
    var p = goal > 0 ? Math.min(100, have / goal * 100) : 0, done = goal > 0 && have >= goal;
    return '<div><div class="small"><b>' + esc(label) + '</b></div><div class="bar" role="progressbar" aria-valuenow="' + Math.round(p) + '" aria-valuemin="0" aria-valuemax="100"><i class="' + (done ? 'done' : '') + '" style="width:' + p.toFixed(1) + '%"></i></div>' +
      '<div class="small">' + esc(inrs(have)) + ' of ' + esc(inrs(goal)) + ' (' + Math.round(p) + '%)' + (right ? ' - ' + esc(right) : '') + '</div></div>';
  }
  function confChip(c) { return '<span class="chip ' + esc(c) + '">' + esc(c) + ' confidence</span>'; }
  function srcLinks(srcs) { return srcs.map(function (s) { return s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a>' + (s.docDate ? ' (' + esc(s.docDate) + ')' : '') : esc(s.title); }).join('; ') || 'no source recorded'; }
  function ruleLine(card, ad) {
    var r = ad.rules, h = '';
    r.forEach(function (p) {
      h += '<li><b>' + esc(p.label) + '</b>' + confChip(p.confidence) + '<div class="small">Source: ' + srcLinks(p.sources) + '</div></li>';
    });
    return '<ul>' + h + '</ul>';
  }
  function cardPanel(ad, cfg) {
    var st = stateOf(ad, cfg), p = st.prog, c = st.card, today = todayIso(), now = assumptionsFor(ad, cfg, st), h = '', id = ad.id;
    var ms = methodsList(), chosen = chosenMethod(ad, cfg);
    h += '<div class="box" data-card="' + esc(id) + '"><div><b>' + esc(ad.name) + '</b> <span class="draft">DRAFT - not verified</span></div><div class="small">' + esc(ad.issuer) + ' - ' + (c.earnType === 'cashback' ? 'cashback' : 'reward points') + ' - ' + st.rows.length + ' Kharcha entries matched</div>';
    h += '<div class="row"><label>Kharcha payment method<select onchange="CardsUI.set(\'' + esc(id) + '\',\'method\',this.value)"><option value=""' + (chosen ? '' : ' selected') + '>(none)</option>' +
      ms.map(function (m) { return '<option value="' + esc(m.n) + '"' + (m.n === chosen ? ' selected' : '') + '>' + esc(m.n) + '</option>'; }).join('') + '</select></label>' +
      '<label>Statement day<input class="s" type="number" min="1" max="31" inputmode="numeric" value="' + esc(cfg.statementDay || '') + '" placeholder="1" onchange="CardsUI.set(\'' + esc(id) + '\',\'statementDay\',this.value)"></label>' +
      '<label>Card year starts<select onchange="CardsUI.set(\'' + esc(id) + '\',\'renewalMonth\',this.value)"><option value="">(Jan assumed)</option>' + MONTHS.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (Number(cfg.renewalMonth) === i + 1 ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
      '<label>' + (c.earnType === 'cashback' ? 'Value of 1 reward' : 'Rs per point') + '<input class="s" type="number" step="0.05" min="0" inputmode="decimal" value="' + esc(cfg.pointValue != null ? cfg.pointValue : '') + '" placeholder="' + esc(ad.card.pointValue != null ? ad.card.pointValue : SYS.pvPoints) + '" onchange="CardsUI.set(\'' + esc(id) + '\',\'pointValue\',this.value)"></label></div>';
    h += '<h3>Progress</h3>';
    h += '<div class="small">This statement cycle: ' + esc(p.cycleStart) + ' to ' + esc(p.cycleEnd) + '</div>';
    h += '<ul><li>Spend that earns this cycle: <b data-k="cycle">' + esc(inrs(p.cycleSpend)) + '</b></li><li>' + (c.earnType === 'cashback' ? 'Cashback' : 'Points') + ' this cycle: <b data-k="pts">' + esc(c.earnType === 'cashback' ? inrs(p.cyclePts) : nf(p.cyclePts)) + '</b></li>' +
      '<li>This quarter (' + esc(p.quarterKey) + '): <b data-k="quarter">' + esc(inrs(p.quarterSpend)) + '</b></li><li>This card year (from ' + esc(p.yearStart) + '): <b data-k="year">' + esc(inrs(p.yearSpend)) + '</b></li></ul>';
    if (c.waiverSpend > 0 && c.annualFee > 0) h += bar('Fee waiver (fee ' + inrs(c.annualFee) + ') - spend this card year', p.yearSpend, c.waiverSpend, p.yearSpend >= c.waiverSpend ? 'waiver target reached' : inrs(c.waiverSpend - p.yearSpend) + ' to go') + (ad.card.waiverNote ? '<div class="small">Bank wording: ' + esc(ad.card.waiverNote) + '</div>' : '');
    else if (c.annualFee > 0) h += '<div class="small">Annual fee ' + esc(inrs(c.annualFee)) + '. ' + esc(ad.card.waiverNote || 'No spend-based waiver is recorded.') + '</div>';
    else if (c.annualFee === 0) h += '<div class="small">No annual fee.</div>';
    c.milestones.forEach(function (m) {
      var sp = m.period === 'quarter' ? p.quarterSpend : m.period === 'year' ? p.yearSpend : p.cycleSpend;
      h += bar(m.name + ' (' + m.period + ')', sp, m.target, sp >= m.target ? 'reached' : inrs(m.target - sp) + ' to go') +
        '<div class="small">Pro rata: each rupee counts a little towards ' + esc(nf(m.points)) + ' points (about ' + esc(inrs(m.value)) + '). It is real only if you reach ' + esc(inrs(m.target)) + ' in the ' + esc(m.period) + '. Today it is worth ' + esc(inrs(Math.min(sp, m.target) / m.target * m.value)) + ' pro rata.</div>';
    });
    c.rules.forEach(function (r) {
      if (!(num(r.minCycle) > 0) && !(r.cap && r.cap.amount > 0)) return;
      if (r.req) return;
      if (num(r.minCycle) > 0) h += bar('"' + r.name + '" threshold this cycle', p.cycleSpend, r.minCycle, p.cycleSpend >= r.minCycle ? 'unlocked' : inrs(r.minCycle - p.cycleSpend) + ' to unlock');
      if (r.cap && r.cap.amount > 0) { var used = st.U['cap|' + r.id + '|' + r.cap.period + '|' + periodKey(st.card, r.cap.period, today)] || 0; h += '<div class="small">Cap for "' + esc(r.name) + '": ' + esc(nf(used)) + ' of ' + esc(nf(r.cap.amount)) + (r.cap.kind === 'bonus' ? ' bonus points' : ' rupees') + ' used this ' + esc(r.cap.period) + '.</div>'; }
    });
    if (c.cycleCapPoints > 0) h += bar('Points ceiling this cycle', p.cyclePts, c.cycleCapPoints, '');
    h += '<h3>What is missing, and what we assumed</h3>';
    h += '<ul>' + now.missing.map(function (m) { return '<li class="warn"><b>Missing:</b> ' + esc(m) + '</li>'; }).join('') + now.assumptions.map(function (m) { return '<li><b>Assumed:</b> ' + esc(m) + '</li>'; }).join('') +
      ad.notModelled.map(function (m) { return '<li><b>Not modelled:</b> ' + esc(m) + '</li>'; }).join('') + '</ul>';
    h += '<details' + (UI.open[id] ? ' open' : '') + ' ontoggle="CardsUI.tog(\'' + esc(id) + '\',this.open)"><summary>Rules, sources and confidence</summary>' + ruleLine(c, ad) +
      '<div class="small"><b>All recorded facts</b></div><ul>' + ad.facts.map(function (f) {
        return '<li><b>' + esc(f.field) + ':</b> ' + esc(f.value) + confChip(f.confidence) + (f.needsHuman ? '<span class="chip low">needs human check</span>' : '') + (f.effectiveFrom ? '<span class="chip">from ' + esc(f.effectiveFrom) + '</span>' : '') + '<div class="small">Source: ' + srcLinks(f.sources) + (f.note ? ' - ' + esc(f.note) : '') + '</div></li>';
      }).join('') + '</ul>' + (ad.openQuestions.length ? '<div class="small"><b>Open questions</b></div><ul>' + ad.openQuestions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') + '</details></div>';
    return h;
  }
  function advisorHtml(data, held) {
    var a = UI.adv, cats = categoriesList(), hasMerch = held.some(function (ad) { return ad.card.rules.some(function (r) { return r.req; }); });
    var h = '<div class="box" id="kcAdvisor"><h3 style="margin-top:0">Which card for this payment?</h3><div class="row">' +
      '<label>Amount (Rs)<input id="kcAmt" type="number" inputmode="decimal" min="0" value="' + esc(a.amount) + '" onchange="CardsUI.adv(\'amount\',this.value)" style="width:120px"></label>' +
      '<label>Category<select id="kcCat" onchange="CardsUI.adv(\'cat\',this.value)">' + cats.map(function (c) { return '<option' + (c === a.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      (hasMerch ? '<label>Special merchant<select id="kcMerch" onchange="CardsUI.adv(\'merchant\',this.value)"><option value="">None</option><option value="amazon"' + (a.merchant === 'amazon' ? ' selected' : '') + '>Amazon.in</option><option value="partner"' + (a.merchant === 'partner' ? ' selected' : '') + '>Amazon Pay partner brand</option></select></label>' : '') +
      '</div>' + (hasMerch ? '<div class="row"><label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" ' + (data.prime ? 'checked' : '') + ' onchange="CardsUI.prime(this.checked)"> I am an Amazon Prime member (assumed yes)</label></div>' : '') +
      '<button class="btn primary" id="kcGo" onclick="CardsUI.rank()">Compare cards</button>';
    if (!held.length) h += '<p class="small">Pick at least one card above first.</p>';
    if (UI.advOut) {
      var o = UI.advOut;
      if (o.error) h += '<p class="err">' + esc(o.error) + '</p>';
      else {
        h += '<p class="small">For ' + esc(inrs(o.amount)) + ' on ' + esc(o.catName) + ' (counted as "' + esc(o.cat) + '"). Based on your spend so far this cycle. DRAFT rules.</p><div id="kcRank">';
        o.rows.forEach(function (r, i) {
          h += '<div class="rk" data-rank="' + (i + 1) + '" data-card="' + esc(r.ad.id) + '"><div><b>' + (i + 1) + '. ' + esc(r.ad.name) + '</b> <span class="draft">DRAFT</span></div>' +
            '<div><b>' + (r.res.excluded ? 'No reward' : '~' + esc(inrs(r.res.net)) + ' (' + esc(nf(r.res.yieldPct, 2)) + '%)') + '</b></div><ul>' + r.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
            '<div class="small">Rules used: ' + (r.res.used.length ? r.res.used.map(function (u) { var p = r.ad.rules.filter(function (x) { return x.ruleId === u.rule.id; })[0]; return esc(u.rule.name) + (p ? ' [' + esc(p.confidence) + ' confidence]' : ''); }).join('; ') : 'base earn only') + '</div></div>';
        });
        h += '</div>';
      }
    }
    return h + '</div>';
  }
  function renderHTML() {
    css();
    var data = load(), kb = window.CARD_KB || [], held = kb.filter(function (ad) { return data.held[ad.id]; });
    var h = '<div class="kc"><h2>Cards <span class="draft">DRAFT - not verified</span></h2>' +
      '<p class="small">Card rules come from public bank pages and may be out of date or wrong. Every rule shows its source and confidence. Check with your bank before relying on a number.</p>' + (UI.err ? '<p class="err">' + esc(UI.err) + '</p>' : '');
    h += '<div class="box"><h3 style="margin-top:0">Cards you hold</h3>' + kb.map(function (ad) {
      return '<div class="hold"><input type="checkbox" id="hold_' + esc(ad.id) + '" ' + (data.held[ad.id] ? 'checked' : '') + ' onchange="CardsUI.hold(\'' + esc(ad.id) + '\',this.checked)"><label for="hold_' + esc(ad.id) + '" style="flex:1"><b>' + esc(ad.name) + '</b><span class="small">' + esc(ad.issuer) + '</span></label></div>';
    }).join('') + '</div>';
    h += advisorHtml(data, held);
    held.forEach(function (ad) { h += cardPanel(ad, data.held[ad.id]); });
    return h + '</div>';
  }
  function redraw() {
    if (K && K.rerender) { K.rerender(); return; }
    var v = document.getElementById('view'); if (v) v.innerHTML = renderHTML();
  }
  window.CardsUI = {
    hold: function (id, on) { var d = load(); if (on) d.held[id] = d.held[id] || {}; else delete d.held[id]; save(d); UI.advOut = null; redraw(); },
    set: function (id, f, v) { var d = load(), c = d.held[id] || (d.held[id] = {}); if (v === '' && f !== 'method') delete c[f]; else c[f] = f === 'method' ? v : num(v); save(d); UI.advOut = null; redraw(); },
    prime: function (on) { var d = load(); d.prime = !!on; save(d); UI.advOut = null; },
    adv: function (f, v) { UI.adv[f] = v; },
    tog: function (id, open) { UI.open[id] = open; },
    rank: function () {
      var d = load(), amt = num(UI.adv.amount), kb = window.CARD_KB || [], held = kb.filter(function (ad) { return d.held[ad.id]; });
      if (!(amt > 0)) { UI.advOut = { error: 'Enter an amount above zero.' }; redraw(); return; }
      if (!held.length) { UI.advOut = { error: 'Pick the cards you hold first.' }; redraw(); return; }
      var items = held.map(function (ad) { var st = stateOf(ad, d.held[ad.id]); return { ad: ad, cfg: d.held[ad.id], U: st.U }; });
      var cat = catId(UI.adv.cat), rows = rank(items, amt, todayIso(), cat, { merchant: UI.adv.merchant, prime: d.prime });
      UI.advOut = { amount: amt, catName: UI.adv.cat, cat: cat, rows: rows }; redraw();
    }
  };
  window.CardsModule = { render: renderHTML, stateOf: stateOf, load: load, adapt: function (id, today) { var r = window.CardKB.raw.cards.filter(function (c) { return c.id === id; })[0]; return window.CardKB.adapt(r, today); } };

  /* ======================= register ======================= */
  var mod = { id: 'cards', label: 'Cards', icon: '\uD83D\uDCB3', render: function (k) { K = k; return renderHTML(); } };
  if (window.Kharcha && window.Kharcha.registerModule) { K = window.Kharcha; window.Kharcha.registerModule(mod); }
  else if (window.console) console.warn('module-cards.js: window.Kharcha is not ready; load this script after the core script.');
})();
