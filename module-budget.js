/* module-budget.js - Kharcha Household & Business Budgets (v1.3 Phase 2.1).
   Plain script, zero dependencies, offline-first, ASCII only.
   Plugs into window.KharchaBooks (from module-close.js) as the "Budget" subtab
   and exposes window.BudgetModule.closeSection(ym) for Month Close carry-forward.
   Storage (unchanged in Phase 2.1 - all view switches/filters live only in UI):
     - module:budget          -> { v: 2, typical: { Household, Business } }
     - module:budget-YYYY-MM  -> { v: 2, overrides: { Household, Business }, decisions: { Household, Business } }
   Carry-forward amounts are recomputed live on read from stored 'carry'/'drop' decisions. */
(function () {
  'use strict';

  var MAX_MOD_CHARS = 44000;
  var MAX_CARRY_DEPTH = 36;
  var K = window.Kharcha || null;
  var UI = {
    scope: 'Household',     // 'Household' | 'Business'
    view: 'month',          // 'month' | 'annual' | 'plan'
    rollupMode: 'cal',      // 'cal' (Jan-Dec) | 'fy' (Apr-Mar)
    annualTab: 'cat',       // 'cat' (By category) | 'month' (By month)
    spendFilter: 'budgeted',// 'budgeted' (Budgeted only) | 'all' (All spend)
    drillCat: '',           // selected category name in 12-month drill-down
    ovModal: null,          // { scope, cat, typical, curOv }
    msg: ''
  };

  /* ======================= Helpers (ASCII only) ======================= */
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var r2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  var num = function (v) {
    var n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  var ymOf = function (s) { return String(s || '').slice(0, 7); };
  var normScope = function (v) { return String(v || '').trim() === 'Business' ? 'Business' : 'Household'; };
  var shiftYm = function (ym, delta) {
    var d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + delta, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  };
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var ymShort = function (ym) { return (MONTHS_SHORT[Number(ym.slice(5)) - 1] || ym.slice(5)) + ' ' + ym.slice(0, 4); };
  var inrs = function (n) {
    var v = r2(n), neg = v < 0;
    v = Math.abs(v);
    var parts = v.toFixed(v % 1 === 0 ? 0 : 2).split('.');
    var s = parts[0], last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + 'Rs ' + last + (parts[1] ? '.' + parts[1] : '');
  };
  var kApi = function () { return K || window.Kharcha || null; };
  var isSecretary = function () {
    var api = kApi();
    return !!(api && api.state && api.state.role === 'secretary');
  };
  var isClosed = function (ym) {
    return !!(window.CloseCore && typeof window.CloseCore.monthStatus === 'function' && window.CloseCore.monthStatus(ym) === 'closed');
  };

  /* ======================= Split Storage (module:budget + module:budget-YYYY-MM) ======================= */
  function emptyScopes() { return { Household: {}, Business: {} }; }
  function normScopes(obj) {
    var o = obj && typeof obj === 'object' ? obj : {};
    return {
      Household: (o.Household && typeof o.Household === 'object') ? Object.assign({}, o.Household) : {},
      Business: (o.Business && typeof o.Business === 'object') ? Object.assign({}, o.Business) : {}
    };
  }
  function emptyMonthRow() { return { v: 2, overrides: emptyScopes(), decisions: emptyScopes() }; }
  function normMonthRow(raw) {
    if (!raw || typeof raw !== 'object') return emptyMonthRow();
    return {
      v: 2,
      overrides: normScopes(raw.overrides),
      decisions: normScopes(raw.decisions)
    };
  }
  function monthRowEmpty(m) {
    return !Object.keys(m.overrides.Household).length && !Object.keys(m.overrides.Business).length &&
      !Object.keys(m.decisions.Household).length && !Object.keys(m.decisions.Business).length;
  }

  function getMod(id) {
    var api = kApi();
    try {
      var raw = api && api.getModuleData ? api.getModuleData(id) : null;
      return raw && typeof raw === 'object' ? raw : null;
    } catch (e) { return null; }
  }

  function writeMod(id, payload, label) {
    var api = kApi();
    var serialized = JSON.stringify(payload);
    if (serialized.length > MAX_MOD_CHARS) {
      UI.msg = (label || 'Budget data') + ' exceeds the 45,000-character Sheet limit (' + serialized.length + ' chars) and was not saved. Remove unused categories or clear old overrides.';
      return false;
    }
    try {
      if (api && api.setModuleData) api.setModuleData(id, payload);
      return true;
    } catch (e) {
      UI.msg = 'Could not save ' + (label || 'budget data') + ': ' + e.message;
      return false;
    }
  }

  function loadRawBase() {
    var raw = getMod('budget');
    return raw && typeof raw === 'object' ? raw : { v: 2, typical: emptyScopes() };
  }

  function loadBase() {
    var raw = loadRawBase();
    return { v: 2, typical: normScopes(raw.typical) };
  }

  function hasMonthRow(ym) {
    return !!getMod('budget-' + ym);
  }

  /* Reads per-month budget-YYYY-MM row, falling back once to legacy v1 module:budget if needed */
  function loadMonth(ym) {
    var raw = getMod('budget-' + ym);
    if (raw) return normMonthRow(raw);
    var leg = loadRawBase();
    var m = emptyMonthRow();
    if (leg.overrides && leg.overrides[ym]) m.overrides = normScopes(leg.overrides[ym]);
    if (leg.decisions && leg.decisions[ym]) m.decisions = normScopes(leg.decisions[ym]);
    return m;
  }

  function saveMonth(ym, mRow) {
    var clean = normMonthRow(mRow);
    return writeMod('budget-' + ym, clean, ymShort(ym) + ' budget');
  }

  /* Migrates any un-migrated v1 legacy months before writing clean v2 module:budget */
  function saveBase(baseObj) {
    var leg = loadRawBase();
    var legMonths = {};
    if (leg.overrides && typeof leg.overrides === 'object') {
      Object.keys(leg.overrides).forEach(function (ym) { if (/^\d{4}-\d{2}$/.test(ym)) legMonths[ym] = 1; });
    }
    if (leg.decisions && typeof leg.decisions === 'object') {
      Object.keys(leg.decisions).forEach(function (ym) { if (/^\d{4}-\d{2}$/.test(ym)) legMonths[ym] = 1; });
    }
    var mKeys = Object.keys(legMonths);
    for (var i = 0; i < mKeys.length; i++) {
      var ym = mKeys[i];
      if (!hasMonthRow(ym)) {
        var mRow = emptyMonthRow();
        if (leg.overrides && leg.overrides[ym]) mRow.overrides = normScopes(leg.overrides[ym]);
        if (leg.decisions && leg.decisions[ym]) mRow.decisions = normScopes(leg.decisions[ym]);
        if (!monthRowEmpty(mRow)) {
          if (!saveMonth(ym, mRow)) return false;
        }
      }
    }
    var payload = { v: 2, typical: normScopes(baseObj && baseObj.typical) };
    return writeMod('budget', payload, 'Typical budgets');
  }

  function knownMonthKeys() {
    var seen = {}, api = kApi();
    if (api && api.state && api.state.modules) {
      Object.keys(api.state.modules).forEach(function (mid) {
        if (/^budget-\d{4}-\d{2}$/.test(mid)) seen[mid.slice(7)] = 1;
      });
    }
    var leg = loadRawBase();
    if (leg.overrides && typeof leg.overrides === 'object') {
      Object.keys(leg.overrides).forEach(function (ym) { if (/^\d{4}-\d{2}$/.test(ym)) seen[ym] = 1; });
    }
    if (leg.decisions && typeof leg.decisions === 'object') {
      Object.keys(leg.decisions).forEach(function (ym) { if (/^\d{4}-\d{2}$/.test(ym)) seen[ym] = 1; });
    }
    if (leg.carry && typeof leg.carry === 'object') {
      Object.keys(leg.carry).forEach(function (ym) { if (/^\d{4}-\d{2}$/.test(ym)) seen[ym] = 1; });
    }
    return Object.keys(seen).sort();
  }

  function loadStore() {
    var leg = loadRawBase();
    var store = {
      v: 2,
      typical: normScopes(leg.typical),
      months: {},
      legacyCarry: (leg.carry && typeof leg.carry === 'object') ? leg.carry : {}
    };
    knownMonthKeys().forEach(function (ym) {
      store.months[ym] = loadMonth(ym);
    });
    return store;
  }

  function normStore(raw) {
    if (!raw || typeof raw !== 'object') return { v: 2, typical: emptyScopes(), months: {}, legacyCarry: {} };
    var out = {
      v: 2,
      typical: normScopes(raw.typical),
      months: {},
      legacyCarry: (raw.legacyCarry && typeof raw.legacyCarry === 'object') ? raw.legacyCarry :
        ((raw.carry && typeof raw.carry === 'object') ? raw.carry : {})
    };
    var seen = {};
    if (raw.overrides && typeof raw.overrides === 'object') Object.keys(raw.overrides).forEach(function (ym) { seen[ym] = 1; });
    if (raw.decisions && typeof raw.decisions === 'object') Object.keys(raw.decisions).forEach(function (ym) { seen[ym] = 1; });
    if (raw.months && typeof raw.months === 'object') Object.keys(raw.months).forEach(function (ym) { seen[ym] = 1; });
    Object.keys(seen).forEach(function (ym) {
      var m = emptyMonthRow();
      if (raw.overrides && raw.overrides[ym]) m.overrides = normScopes(raw.overrides[ym]);
      if (raw.decisions && raw.decisions[ym]) m.decisions = normScopes(raw.decisions[ym]);
      if (raw.months && raw.months[ym]) m = normMonthRow(raw.months[ym]);
      out.months[ym] = m;
    });
    return out;
  }

  function settingsCategoriesSet() {
    var api = kApi(), set = {};
    var list = (api && api.state && api.state.lists && api.state.lists.value && api.state.lists.value.categories) || [];
    list.forEach(function (c) { if (c && c.n) set[c.n] = 1; });
    return set;
  }

  function allCategories(extraMap) {
    var api = kApi();
    var seen = {}, out = [];
    var list = (api && api.state && api.state.lists && api.state.lists.value && api.state.lists.value.categories) || [];
    list.forEach(function (c) {
      if (c && c.n && !seen[c.n]) { seen[c.n] = 1; out.push(c.n); }
    });
    Object.keys(extraMap || {}).forEach(function (c) {
      if (c && !seen[c]) { seen[c] = 1; out.push(c); }
    });
    return out;
  }

  /* ======================= Pure Budget Math (Live Carry Recomputation) ======================= */
  function buildActualIndex(entries) {
    var idx = {};
    (entries || []).forEach(function (e) {
      if (!e || e.deleted) return;
      var ym = ymOf(e.date);
      if (!ym) return;
      var sc = normScope(e.scope), cat = e.category || 'Other';
      var k = ym + '\x00' + sc;
      if (!idx[k]) idx[k] = {};
      idx[k][cat] = r2((idx[k][cat] || 0) + Number(e.amount || 0));
    });
    return idx;
  }

  function actualFromIdx(idx, ym, scope, cat) {
    var m = idx[ym + '\x00' + normScope(scope)];
    return m ? r2(m[cat] || 0) : 0;
  }

  /* Sums signed entry amounts so negative refunds reduce net spend vs budget */
  function actualFor(entries, ym, scope, cat) {
    var sc = normScope(scope), sum = 0;
    (entries || []).forEach(function (e) {
      if (!e || e.deleted) return;
      if (ymOf(e.date) !== ym) return;
      if (normScope(e.scope) !== sc) return;
      if (e.category !== cat) return;
      sum += Number(e.amount || 0);
    });
    return r2(sum);
  }

  function decisionOf(store, ym, scope, cat) {
    var sc = normScope(scope);
    var m = store.months[ym];
    return (m && m.decisions && m.decisions[sc] && m.decisions[sc][cat]) || '';
  }

  function baseOf(store, ym, scope, cat) {
    var sc = normScope(scope);
    var typ = Math.max(0, r2((store.typical[sc] && store.typical[sc][cat]) || 0));
    var m = store.months[ym];
    var ovMap = m && m.overrides && m.overrides[sc];
    var hasOv = !!(ovMap && Object.prototype.hasOwnProperty.call(ovMap, cat));
    var base = hasOv ? Math.max(0, r2(ovMap[cat])) : typ;
    return { typical: typ, base: base, isOverride: hasOv };
  }

  /* Recomputes carry-in live from prior month's 'carry' decision chain (zero stale cached carry) */
  function carryInFor(store, actIdx, ym, scope, cat, depth) {
    var d = depth || 0;
    if (d >= MAX_CARRY_DEPTH) return 0;
    var sc = normScope(scope), prevYm = shiftYm(ym, -1);
    var dec = decisionOf(store, prevYm, sc, cat);
    if (dec === 'carry') {
      var prevBase = baseOf(store, prevYm, sc, cat).base;
      var prevCarry = carryInFor(store, actIdx, prevYm, sc, cat, d + 1);
      var prevActual = actualFromIdx(actIdx, prevYm, sc, cat);
      return r2(prevBase + prevCarry - prevActual);
    }
    if (dec === 'drop') return 0;
    var lc = store.legacyCarry && store.legacyCarry[ym] && store.legacyCarry[ym][sc];
    if (lc && Object.prototype.hasOwnProperty.call(lc, cat)) return r2(lc[cat]);
    return 0;
  }

  /* Supports both plannedFor(store, entries, ym, scope, cat) and plannedFor(store, ym, scope, cat) */
  function plannedFor(rawStore, entriesOrYm, ymOrScope, scopeOrCat, maybeCat, _actIdx) {
    var entries, ym, scope, cat;
    if (typeof entriesOrYm === 'string') {
      entries = [];
      ym = entriesOrYm;
      scope = ymOrScope;
      cat = scopeOrCat;
    } else {
      entries = entriesOrYm || [];
      ym = ymOrScope;
      scope = scopeOrCat;
      cat = maybeCat;
    }
    var store = normStore(rawStore);
    var actIdx = _actIdx || buildActualIndex(entries);
    var b = baseOf(store, ym, scope, cat);
    var carryIn = carryInFor(store, actIdx, ym, scope, cat, 0);
    return {
      typical: b.typical,
      base: b.base,
      carryIn: carryIn,
      planned: r2(b.base + carryIn),
      isOverride: b.isOverride
    };
  }

  function monthReport(rawStore, entries, ym, scope, _actIdx) {
    var store = normStore(rawStore);
    var sc = normScope(scope);
    var actIdx = _actIdx || buildActualIndex(entries);
    var actMap = actIdx[ym + '\x00' + sc] || {};
    var prevYm = shiftYm(ym, -1);
    var curM = store.months[ym];
    var prevM = store.months[prevYm];

    var extra = {};
    Object.keys(actMap).forEach(function (k) { extra[k] = 1; });
    Object.keys(store.typical[sc] || {}).forEach(function (k) { extra[k] = 1; });
    if (curM && curM.overrides && curM.overrides[sc]) Object.keys(curM.overrides[sc]).forEach(function (k) { extra[k] = 1; });
    if (prevM && prevM.decisions && prevM.decisions[sc]) Object.keys(prevM.decisions[sc]).forEach(function (k) { extra[k] = 1; });
    if (store.legacyCarry && store.legacyCarry[ym] && store.legacyCarry[ym][sc]) {
      Object.keys(store.legacyCarry[ym][sc]).forEach(function (k) { extra[k] = 1; });
    }

    var cats = allCategories(extra);
    var budgeted = [], unbudgeted = [];
    var totBase = 0, totCarry = 0, totPlanned = 0, totActualBudgeted = 0, totActualAll = 0;

    cats.forEach(function (cat) {
      var p = plannedFor(store, entries, ym, sc, cat, actIdx);
      var act = r2(actMap[cat] || 0);
      totActualAll = r2(totActualAll + act);
      var hasPlan = p.base > 0 || p.carryIn !== 0 || p.isOverride;
      if (hasPlan) {
        var left = r2(p.planned - act);
        var pct = p.planned > 0 ? Math.max(0, Math.round((act / p.planned) * 100)) : (act > 0 ? 100 : 0);
        var state = act > p.planned ? 'over' : (pct >= 85 ? 'warn' : 'ok');
        budgeted.push({
          cat: cat,
          typical: p.typical,
          base: p.base,
          carryIn: p.carryIn,
          planned: p.planned,
          isOverride: p.isOverride,
          actual: act,
          left: left,
          pct: pct,
          barPct: Math.max(0, Math.min(100, pct)),
          state: state
        });
        totBase = r2(totBase + p.base);
        totCarry = r2(totCarry + p.carryIn);
        totPlanned = r2(totPlanned + p.planned);
        totActualBudgeted = r2(totActualBudgeted + act);
      } else if (act !== 0) {
        unbudgeted.push({ cat: cat, actual: act });
      }
    });

    budgeted.sort(function (a, b) {
      var ao = a.state === 'over' ? 1 : 0, bo = b.state === 'over' ? 1 : 0;
      return (bo - ao) || (b.pct - a.pct) || (b.actual - a.actual) || a.cat.localeCompare(b.cat);
    });
    unbudgeted.sort(function (a, b) { return b.actual - a.actual; });

    var unbudgetedTotal = r2(totActualAll - totActualBudgeted);
    var leftBudgeted = r2(totPlanned - totActualBudgeted);
    var leftAfterAll = r2(totPlanned - totActualAll);
    var pctTotal = totPlanned > 0 ? Math.max(0, Math.round((totActualBudgeted / totPlanned) * 100)) : (totActualBudgeted > 0 ? 100 : 0);

    return {
      ym: ym,
      scope: sc,
      budgeted: budgeted,
      unbudgeted: unbudgeted,
      totals: {
        base: totBase,
        carryIn: totCarry,
        planned: totPlanned,
        actualBudgeted: totActualBudgeted,
        unbudgeted: unbudgetedTotal,
        actualAll: totActualAll,
        left: leftBudgeted,
        leftAfterAll: leftAfterAll,
        pct: pctTotal,
        barPct: Math.max(0, Math.min(100, pctTotal)),
        state: totActualBudgeted > totPlanned && totPlanned > 0 ? 'over' : (pctTotal >= 85 ? 'warn' : 'ok')
      }
    };
  }

  function calMonths(ym) {
    var y = ym.slice(0, 4), out = [];
    for (var m = 1; m <= 12; m++) out.push(y + '-' + pad(m));
    return out;
  }

  function fyMonths(ym) {
    var y = Number(ym.slice(0, 4)), mo = Number(ym.slice(5, 7));
    var startY = mo >= 4 ? y : (y - 1);
    var out = [];
    for (var i = 0; i < 12; i++) {
      var m = ((3 + i) % 12) + 1;
      var yr = startY + (m < 4 ? 1 : 0);
      out.push(yr + '-' + pad(m));
    }
    return out;
  }

  /* 12-month roll-up supporting filter = 'budgeted' (default) | 'all'.
     Guarantees sum(byCat) === sum(byMonth) === totals in both filter modes, and
     (all.actual - budgeted.actual) === unbudgetedTotal. */
  function annualRollup(rawStore, entries, ym, scope, mode, filter) {
    var store = normStore(rawStore);
    var sc = normScope(scope);
    var flt = filter === 'all' ? 'all' : 'budgeted';
    var actIdx = buildActualIndex(entries);
    var months = mode === 'fy' ? fyMonths(ym) : calMonths(ym);
    var label = mode === 'fy' ? ('FY ' + months[0].slice(0, 4) + '-' + months[11].slice(2, 4)) : ('Year ' + ym.slice(0, 4));

    var reps = months.map(function (m) { return monthReport(store, entries, m, sc, actIdx); });
    var catAgg = {};

    reps.forEach(function (rep) {
      rep.budgeted.forEach(function (r) {
        if (!catAgg[r.cat]) catAgg[r.cat] = { cat: r.cat, planned: 0, actual: 0, hasPlan: false };
        catAgg[r.cat].planned = r2(catAgg[r.cat].planned + r.base);
        catAgg[r.cat].actual = r2(catAgg[r.cat].actual + r.actual);
        catAgg[r.cat].hasPlan = true;
      });
      rep.unbudgeted.forEach(function (u) {
        if (!catAgg[u.cat]) catAgg[u.cat] = { cat: u.cat, planned: 0, actual: 0, hasPlan: false };
        catAgg[u.cat].actual = r2(catAgg[u.cat].actual + u.actual);
      });
    });

    var unbudgetedTotal = 0, unbudgetedCount = 0, includedSet = {};
    var byCat = [];
    Object.keys(catAgg).forEach(function (k) {
      var c = catAgg[k];
      if (!c.hasPlan) {
        if (c.actual !== 0) {
          unbudgetedTotal = r2(unbudgetedTotal + c.actual);
          unbudgetedCount++;
        }
      }
      if (flt === 'budgeted' && !c.hasPlan) return;
      if (c.planned === 0 && c.actual === 0) return;
      includedSet[c.cat] = 1;
      byCat.push({
        cat: c.cat,
        planned: c.planned,
        actual: c.actual,
        left: r2(c.planned - c.actual),
        hasPlan: c.hasPlan
      });
    });

    byCat.sort(function (a, b) {
      return (b.actual - a.actual) || (b.planned - a.planned) || a.cat.localeCompare(b.cat);
    });

    var byMonth = [], totBasePlan = 0, totActual = 0;
    months.forEach(function (m, idx) {
      var rep = reps[idx];
      var mPlan = 0, mAct = 0;
      rep.budgeted.forEach(function (r) {
        if (!includedSet[r.cat]) return;
        mPlan = r2(mPlan + r.base);
        mAct = r2(mAct + r.actual);
      });
      rep.unbudgeted.forEach(function (u) {
        if (!includedSet[u.cat]) return;
        mAct = r2(mAct + u.actual);
      });
      byMonth.push({ ym: m, planned: mPlan, actual: mAct, left: r2(mPlan - mAct) });
      totBasePlan = r2(totBasePlan + mPlan);
      totActual = r2(totActual + mAct);
    });

    return {
      mode: mode,
      filter: flt,
      label: label,
      scope: sc,
      months: months,
      byMonth: byMonth,
      byCat: byCat,
      totals: {
        planned: totBasePlan,
        actual: totActual,
        left: r2(totBasePlan - totActual),
        unbudgeted: unbudgetedTotal,
        unbudgetedCount: unbudgetedCount
      }
    };
  }

  /* Single-category 12-month drill-down: 12 month rows + total row matching byCat row.
     Carry-in is returned separately and NOT added into row.planned (Base plan excl. carry). */
  function categoryDrilldown(rawStore, entries, ym, scope, mode, cat) {
    var store = normStore(rawStore);
    var sc = normScope(scope);
    var actIdx = buildActualIndex(entries);
    var months = mode === 'fy' ? fyMonths(ym) : calMonths(ym);
    var label = mode === 'fy' ? ('FY ' + months[0].slice(0, 4) + '-' + months[11].slice(2, 4)) : ('Year ' + ym.slice(0, 4));

    var byMonth = [], totPlan = 0, totAct = 0;
    months.forEach(function (m) {
      var p = plannedFor(store, entries, m, sc, cat, actIdx);
      var act = actualFromIdx(actIdx, m, sc, cat);
      var basePlan = p.base;
      byMonth.push({
        ym: m,
        planned: basePlan,
        carryIn: p.carryIn,
        actual: act,
        left: r2(basePlan - act),
        isOverride: p.isOverride
      });
      totPlan = r2(totPlan + basePlan);
      totAct = r2(totAct + act);
    });

    return {
      mode: mode,
      label: label,
      scope: sc,
      cat: String(cat || ''),
      months: months,
      byMonth: byMonth,
      totals: {
        planned: totPlan,
        actual: totAct,
        left: r2(totPlan - totAct)
      }
    };
  }

  function setDecisionInMonth(mRow, scope, cat, action) {
    var m = normMonthRow(mRow), sc = normScope(scope);
    m.decisions[sc][cat] = action === 'carry' ? 'carry' : 'drop';
    return m;
  }

  /* Keep budget keys synced across module:budget and all budget-YYYY-MM rows on category rename */
  function onListRename(kind, ren) {
    if (kind !== 'categories' || !ren || !Object.keys(ren).length) return;
    function renameNumMap(obj) {
      var changed = false;
      Object.keys(obj || {}).forEach(function (oldK) {
        var newK = ren[oldK];
        if (!newK || newK === oldK) return;
        obj[newK] = r2((Number(obj[newK]) || 0) + (Number(obj[oldK]) || 0));
        delete obj[oldK];
        changed = true;
      });
      return changed;
    }
    function renameDecMap(obj) {
      var changed = false;
      Object.keys(obj || {}).forEach(function (oldK) {
        var newK = ren[oldK];
        if (!newK || newK === oldK) return;
        if (obj[newK] !== 'carry') obj[newK] = obj[oldK];
        delete obj[oldK];
        changed = true;
      });
      return changed;
    }

    var base = loadBase();
    var bCh = renameNumMap(base.typical.Household) | renameNumMap(base.typical.Business);
    if (bCh) saveBase(base);

    knownMonthKeys().forEach(function (ym) {
      var m = loadMonth(ym);
      var mCh = renameNumMap(m.overrides.Household) | renameNumMap(m.overrides.Business) |
        renameDecMap(m.decisions.Household) | renameDecMap(m.decisions.Business);
      if (mCh) saveMonth(ym, m);
    });
  }

  /* ======================= CSV Export ======================= */
  function csvCell(v) {
    if (typeof v === 'number') return String(v);
    var t = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  }
  function downloadFile(name, mime, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ======================= CSS & UI Rendering (390 px Safe) ======================= */
  function css() {
    if (document.getElementById('bgCss')) return;
    var s = document.createElement('style');
    s.id = 'bgCss';
    s.textContent =
      '.bg-bar{height:8px;background:#e6eeeb;border-radius:999px;overflow:hidden;margin-top:6px}' +
      '.bg-fill{height:100%;background:var(--brand,#0f6b53);border-radius:999px;transition:width .2s}' +
      '.bg-fill.warn{background:#c97a00}.bg-fill.over{background:#b3261e}' +
      '.bg-row{padding:10px 0;border-bottom:1px solid var(--line,#dbe4e0)}' +
      '.bg-row:last-child{border-bottom:0}' +
      '.bg-top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}' +
      '.bg-sub{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--mute,#5b6a65);margin-top:3px;flex-wrap:wrap}' +
      '.bg-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0 4px}' +
      '.bg-kpi{background:#f5f9f7;border-radius:10px;padding:8px 6px;text-align:center;min-width:0}' +
      '.bg-kpi span{display:block;font-size:11px;color:var(--mute,#5b6a65)}' +
      '.bg-kpi b{font-size:13.5px;word-break:break-word}' +
      '.bg-plan-row{display:grid;grid-template-columns:minmax(0,1fr) 86px 86px;gap:6px;align-items:center;padding:6px 0;border-bottom:1px solid #eef2f0}' +
      '.bg-plan-row:last-child{border-bottom:0}' +
      '.bg-plan-row input{padding:7px 6px;font-size:14px;text-align:right;min-width:0;width:100%}' +
      '.bg-cat-btn{display:block;width:100%;text-align:left;background:transparent;border:0;padding:8px 0;margin:0;font:inherit;color:inherit;cursor:pointer;border-bottom:1px solid #eef2f0}' +
      '.bg-cat-btn:last-child{border-bottom:0}' +
      '.bg-drill-row{padding:8px 0;border-bottom:1px solid #eef2f0}' +
      '.bg-drill-row:last-child{border-bottom:0}' +
      '.bg-drill-meta{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:6px;font-size:12px;color:var(--mute,#5b6a65);margin-top:3px}' +
      '.bg-drill-tot{background:#f5f9f7;border-radius:10px;padding:9px 10px;margin-top:8px}' +
      '.bg-csec{margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#dbe4e0)}';
    document.head.appendChild(s);
  }

  function renderBudget(ctx) {
    if ((ctx && ctx.isSecretary) || isSecretary()) return '';
    css();
    K = (ctx && ctx.K) || K || window.Kharcha;
    var ym = ctx.ym;
    var entries = K && K.liveEntries ? K.liveEntries() : [];
    var store = loadStore();
    var sc = UI.scope;

    var h = '<div id="bgRoot">';
    h += '<div class="box no-print" style="padding:10px 12px">' +
      '<div class="seg sm" style="margin-bottom:8px">' +
      '<button type="button" class="' + (sc === 'Household' ? 'on' : '') + '" onclick="BudgetUI.setScope(\'Household\')">Household</button>' +
      '<button type="button" class="' + (sc === 'Business' ? 'on' : '') + '" onclick="BudgetUI.setScope(\'Business\')">Business</button>' +
      '</div>' +
      '<div class="seg sm">' +
      '<button type="button" class="' + (UI.view === 'month' ? 'on' : '') + '" onclick="BudgetUI.setView(\'month\')">This month</button>' +
      '<button type="button" class="' + (UI.view === 'annual' ? 'on' : '') + '" onclick="BudgetUI.setView(\'annual\')">12-month</button>' +
      '<button type="button" class="' + (UI.view === 'plan' ? 'on' : '') + '" onclick="BudgetUI.setView(\'plan\')">Edit plan</button>' +
      '</div></div>';

    if (UI.msg) {
      h += '<div class="note no-print" id="bgMsg"><div class="row between"><span>' + esc(UI.msg) + '</span>' +
        '<button type="button" class="lnk" onclick="BudgetUI.clearMsg()">Dismiss</button></div></div>';
    }

    if (UI.view === 'month') h += renderMonthView(store, entries, ym, sc);
    else if (UI.view === 'annual') h += renderAnnualView(store, entries, ym, sc);
    else h += renderPlanView(store, entries, ym, sc);

    h += '</div>';
    return h;
  }

  function renderMonthView(store, entries, ym, sc) {
    var rep = monthReport(store, entries, ym, sc);
    var t = rep.totals, closed = isClosed(ym);
    var h = '<div class="box" id="bgMonthSummary"><h2>' + esc(sc) + ' budget - ' + esc(ymShort(ym)) + '</h2>';

    if (!rep.budgeted.length) {
      h += '<p class="small">No ' + esc(sc.toLowerCase()) + ' category budgets set yet. Set typical monthly limits once and override any unusual month.</p>';
      if (t.actualAll !== 0) {
        h += '<div class="chkline"><span>Spent so far in ' + esc(ymShort(ym)) + '</span><b>' + esc(inrs(t.actualAll)) + '</b></div>';
      }
      h += '<button type="button" class="btn primary block" style="margin-top:8px" onclick="BudgetUI.setView(\'plan\')">Set monthly budgets</button></div>';
      return h;
    }

    var leftLbl = t.left >= 0 ? 'Left this month' : 'Over budget';
    var leftCol = t.left >= 0 ? '#17803d' : '#b3261e';
    h += '<div class="bg-kpis">' +
      '<div class="bg-kpi"><span>Planned</span><b data-k="planned">' + esc(inrs(t.planned)) + '</b></div>' +
      '<div class="bg-kpi"><span>Budgeted spent</span><b data-k="spent">' + esc(inrs(t.actualBudgeted)) + '</b></div>' +
      '<div class="bg-kpi"><span>' + leftLbl + '</span><b data-k="left" style="color:' + leftCol + '">' + esc(inrs(Math.abs(t.left))) + '</b></div>' +
      '</div>';
    h += '<div class="bg-bar"><div class="bg-fill ' + t.state + '" style="width:' + t.barPct + '%"></div></div>';
    h += '<div class="bg-sub"><span>' + t.pct + '% of monthly plan used</span>' +
      (t.carryIn !== 0 ? '<span>Includes ' + (t.carryIn > 0 ? '+' : '') + esc(inrs(t.carryIn)) + ' carry-in</span>' : '') + '</div>';
    if (t.unbudgeted !== 0) {
      h += '<div class="note warn" id="bgUnbWarn" style="margin-top:8px;margin-bottom:0">' + esc(inrs(t.unbudgeted)) + ' spent in unbudgeted categories (shown separately from Left above; total all spend: ' + esc(inrs(t.actualAll)) + ').</div>';
    }
    if (closed) {
      h += '<div class="small" style="margin-top:6px">This month is closed. Reopen it in Close to change monthly budget overrides.</div>';
    }
    h += '</div>';

    if (UI.ovModal && !closed) {
      var om = UI.ovModal;
      h += '<div class="inline-dlg no-print" id="bgOvDlg"><b>Adjust ' + esc(om.cat) + ' for ' + esc(ymShort(ym)) + '</b>' +
        '<p class="small">Typical monthly budget: ' + esc(inrs(om.typical)) + '. Leave blank to use the typical amount.</p>' +
        '<div class="row"><input class="in" id="bgOvIn" type="number" min="0" step="100" value="' + esc(om.curOv) + '" placeholder="' + esc(om.typical) + '">' +
        '<button type="button" class="btn primary small" onclick="BudgetUI.saveOverride()">Save</button>' +
        '<button type="button" class="btn small" onclick="BudgetUI.cancelOverride()">Cancel</button></div></div>';
    }

    h += '<div class="box" id="bgCatList"><h3>By category</h3>';
    rep.budgeted.forEach(function (r) {
      var ltxt = r.left >= 0 ? (inrs(r.left) + ' left') : ('Over by ' + inrs(Math.abs(r.left)));
      var lcol = r.left >= 0 ? '#17803d' : '#b3261e';
      var carryPill = r.carryIn > 0
        ? ' <span class="pill open">Carry +' + esc(inrs(r.carryIn)) + '</span>'
        : (r.carryIn < 0 ? ' <span class="pill bad">Carry ' + esc(inrs(r.carryIn)) + '</span>' : '');
      h += '<div class="bg-row" data-cat="' + esc(r.cat) + '">' +
        '<div class="bg-top"><div><b>' + esc(r.cat) + '</b>' +
        (r.isOverride ? ' <span class="pill prep">Override</span>' : '') + carryPill +
        '</div><span class="amt" style="color:' + lcol + '">' + esc(ltxt) + '</span></div>' +
        '<div class="bg-bar"><div class="bg-fill ' + r.state + '" style="width:' + r.barPct + '%"></div></div>' +
        '<div class="bg-sub"><span>' + esc(inrs(r.actual)) + ' of ' + esc(inrs(r.planned)) + ' (' + r.pct + '%)</span>' +
        (closed ? '' : '<button type="button" class="lnk no-print" data-scope="' + esc(sc) + '" data-cat="' + esc(r.cat) + '" onclick="BudgetUI.openOverride(this)">Adjust month</button>') + '</div>' +
        '</div>';
    });
    h += '</div>';

    if (rep.unbudgeted.length) {
      h += '<div class="box" id="bgUnbudgeted"><h3>Unbudgeted spend (' + rep.unbudgeted.length + ')</h3>';
      rep.unbudgeted.forEach(function (u) {
        h += '<div class="srow"><div><b>' + esc(u.cat) + '</b><div class="small">No monthly limit set</div></div>' +
          '<div class="row"><span class="amt">' + esc(inrs(u.actual)) + '</span>' +
          (closed ? '' : '<button type="button" class="btn small no-print" data-scope="' + esc(sc) + '" data-cat="' + esc(u.cat) + '" onclick="BudgetUI.openOverride(this)">Set</button>') + '</div></div>';
      });
      h += '</div>';
    }
    return h;
  }

  function renderAnnualView(store, entries, ym, sc) {
    if (UI.drillCat) return renderDrillView(store, entries, ym, sc, UI.drillCat);

    var ro = annualRollup(store, entries, ym, sc, UI.rollupMode, UI.spendFilter);
    var t = ro.totals;
    var leftCol = t.left >= 0 ? '#17803d' : '#b3261e';
    var h = '<div class="box" id="bgAnnualBox">' +
      '<div class="row between" style="flex-wrap:wrap;gap:6px"><h2>' + esc(ro.label) + ' (' + esc(sc) + ')</h2>' +
      '<div class="row no-print">' +
      '<button type="button" class="btn small ' + (UI.rollupMode === 'cal' ? 'primary' : '') + '" onclick="BudgetUI.setRollup(\'cal\')">Jan-Dec</button>' +
      '<button type="button" class="btn small ' + (UI.rollupMode === 'fy' ? 'primary' : '') + '" onclick="BudgetUI.setRollup(\'fy\')">FY Apr-Mar</button>' +
      '</div></div>';

    h += '<div class="seg sm no-print" style="margin-top:8px" id="bgAnnualSwitch">' +
      '<button type="button" class="' + (UI.annualTab === 'cat' ? 'on' : '') + '" onclick="BudgetUI.setAnnualTab(\'cat\')">By category</button>' +
      '<button type="button" class="' + (UI.annualTab === 'month' ? 'on' : '') + '" onclick="BudgetUI.setAnnualTab(\'month\')">By month</button>' +
      '</div>';

    h += '<div class="seg sm no-print" style="margin-top:6px" id="bgFilterSwitch">' +
      '<button type="button" class="' + (UI.spendFilter === 'budgeted' ? 'on' : '') + '" onclick="BudgetUI.setSpendFilter(\'budgeted\')">Budgeted only</button>' +
      '<button type="button" class="' + (UI.spendFilter === 'all' ? 'on' : '') + '" onclick="BudgetUI.setSpendFilter(\'all\')">All spend</button>' +
      '</div>';

    h += '<div class="bg-kpis">' +
      '<div class="bg-kpi"><span>Base plan (excl. carry)</span><b data-k="ann-planned">' + esc(inrs(t.planned)) + '</b></div>' +
      '<div class="bg-kpi"><span>' + (UI.spendFilter === 'all' ? '12m All spend' : '12m Spent') + '</span><b data-k="ann-spent">' + esc(inrs(t.actual)) + '</b></div>' +
      '<div class="bg-kpi"><span>' + (t.left >= 0 ? 'Left' : 'Over') + '</span><b data-k="ann-left" style="color:' + leftCol + '">' + esc(inrs(Math.abs(t.left))) + '</b></div>' +
      '</div>' +
      '<p class="small" style="margin:6px 0 0">Shows monthly base plans without carry-ins so unspent amounts are not double-counted across months.</p>';

    if (UI.spendFilter === 'budgeted' && t.unbudgeted !== 0) {
      h += '<div class="note warn" id="bgAnnUnb" style="margin-top:8px;margin-bottom:0">' + esc(inrs(t.unbudgeted)) + ' in unbudgeted categories not included in Budgeted only (switch to All spend to include).</div>';
    }
    h += '<div class="row no-print" style="margin-top:8px"><button type="button" class="btn small" id="bgExportCsv" onclick="BudgetUI.exportAnnualCsv()">Download CSV</button></div></div>';

    if (UI.annualTab === 'cat') {
      h += '<div class="box" id="bgAnnualList"><h3>12-month by category (tap for monthly view)</h3>';
      if (!ro.byCat.length) {
        h += '<p class="small">No budgets or expenses in this 12-month period.</p>';
      } else {
        ro.byCat.forEach(function (c) {
          var col = c.left >= 0 ? '#17803d' : '#b3261e';
          h += '<button type="button" class="bg-cat-btn" data-cat="' + esc(c.cat) + '" onclick="BudgetUI.openDrill(this)">' +
            '<div class="bg-top"><div><b>' + esc(c.cat) + '</b>' + (!c.hasPlan ? ' <span class="pill prep">Unbudgeted</span>' : '') + ' &rsaquo;</div>' +
            '<b style="color:' + col + '">' + (c.left >= 0 ? '+' : '') + esc(inrs(c.left)) + '</b></div>' +
            '<div class="bg-sub"><span>Base plan: ' + esc(inrs(c.planned)) + '</span><span>Spent: ' + esc(inrs(c.actual)) + '</span></div>' +
            '</button>';
        });
      }
      h += '</div>';
    } else {
      h += '<div class="box" id="bgAnnualList"><h3>12-month by month</h3>';
      ro.byMonth.forEach(function (m) {
        var col = m.left >= 0 ? '#17803d' : '#b3261e';
        h += '<div class="chkline" data-month-row="' + esc(m.ym) + '"><div>' +
          '<button type="button" class="lnk" data-ym="' + esc(m.ym) + '" onclick="BudgetUI.jumpMonth(this)"><b>' + esc(ymShort(m.ym)) + '</b></button>' +
          '<div class="small">Base plan: ' + esc(inrs(m.planned)) + ' - Spent: ' + esc(inrs(m.actual)) + '</div></div>' +
          '<b style="color:' + col + '">' + (m.left >= 0 ? '+' : '') + esc(inrs(m.left)) + '</b></div>';
      });
      h += '</div>';
    }
    return h;
  }

  function renderDrillView(store, entries, ym, sc, cat) {
    var dd = categoryDrilldown(store, entries, ym, sc, UI.rollupMode, cat);
    var t = dd.totals;
    var leftCol = t.left >= 0 ? '#17803d' : '#b3261e';

    var h = '<div class="box" id="bgDrillBox">' +
      '<div class="row between no-print" style="margin-bottom:8px;flex-wrap:wrap;gap:6px">' +
      '<button type="button" class="btn small" id="bgDrillBack" onclick="BudgetUI.closeDrill()">&lsaquo; Back</button>' +
      '<div class="row">' +
      '<button type="button" class="btn small ' + (UI.rollupMode === 'cal' ? 'primary' : '') + '" onclick="BudgetUI.setRollup(\'cal\')">Jan-Dec</button>' +
      '<button type="button" class="btn small ' + (UI.rollupMode === 'fy' ? 'primary' : '') + '" onclick="BudgetUI.setRollup(\'fy\')">FY Apr-Mar</button>' +
      '</div></div>' +
      '<h2>' + esc(dd.cat) + '</h2>' +
      '<div class="small">' + esc(dd.label) + ' (' + esc(sc) + ') - Base plan (excl. carry). Carry-in is shown separately below and not added to Planned.</div>' +
      '<div class="bg-kpis">' +
      '<div class="bg-kpi"><span>Base plan (excl. carry)</span><b data-k="drill-planned">' + esc(inrs(t.planned)) + '</b></div>' +
      '<div class="bg-kpi"><span>12m Spent</span><b data-k="drill-spent">' + esc(inrs(t.actual)) + '</b></div>' +
      '<div class="bg-kpi"><span>' + (t.left >= 0 ? 'Left' : 'Over') + '</span><b data-k="drill-left" style="color:' + leftCol + '">' + esc(inrs(Math.abs(t.left))) + '</b></div>' +
      '</div>' +
      '<div class="row no-print" style="margin-top:8px"><button type="button" class="btn small" id="bgExportCsv" onclick="BudgetUI.exportAnnualCsv()">Download CSV</button></div></div>';

    h += '<div class="box" id="bgDrillList"><h3>Monthly breakdown (12 months)</h3>';
    dd.byMonth.forEach(function (m) {
      var col = m.left >= 0 ? '#17803d' : '#b3261e';
      var carryTxt = m.carryIn > 0 ? ('+' + inrs(m.carryIn)) : (m.carryIn < 0 ? inrs(m.carryIn) : 'Rs 0');
      h += '<div class="bg-drill-row" data-drill-ym="' + esc(m.ym) + '">' +
        '<div class="bg-top"><div>' +
        '<button type="button" class="lnk" data-ym="' + esc(m.ym) + '" onclick="BudgetUI.jumpMonth(this)"><b>' + esc(ymShort(m.ym)) + '</b></button>' +
        (m.isOverride ? ' <span class="pill prep">Override</span>' : '') +
        '</div><b style="color:' + col + '">' + (m.left >= 0 ? '+' : '') + esc(inrs(m.left)) + '</b></div>' +
        '<div class="bg-drill-meta">' +
        '<span>Plan: ' + esc(inrs(m.planned)) + '</span>' +
        '<span>Spent: ' + esc(inrs(m.actual)) + '</span>' +
        '<span data-k="carry-col">Carry: ' + esc(carryTxt) + '</span>' +
        '</div></div>';
    });

    h += '<div class="bg-drill-tot" id="bgDrillTotal">' +
      '<div class="bg-top"><b>Total (' + esc(dd.label) + ')</b><b data-k="tot-left" style="color:' + leftCol + '">' + (t.left >= 0 ? '+' : '') + esc(inrs(t.left)) + '</b></div>' +
      '<div class="bg-sub"><span data-k="tot-planned">Base plan: ' + esc(inrs(t.planned)) + '</span><span data-k="tot-spent">Spent: ' + esc(inrs(t.actual)) + '</span></div>' +
      '</div></div>';
    return h;
  }

  function renderPlanView(store, entries, ym, sc) {
    var closed = isClosed(ym);
    var curM = store.months[ym];
    var extra = {};
    Object.keys(store.typical[sc] || {}).forEach(function (k) { extra[k] = 1; });
    if (curM && curM.overrides && curM.overrides[sc]) Object.keys(curM.overrides[sc]).forEach(function (k) { extra[k] = 1; });
    var activeSet = settingsCategoriesSet();
    var cats = allCategories(extra);

    var h = '<div class="box" id="bgPlanForm"><h2>Edit ' + esc(sc) + ' budgets</h2>' +
      '<p class="small">Enter your typical monthly limit (Rs). Use the right column only if ' + esc(ymShort(ym)) + ' is an unusual month (leave blank to follow Typical).</p>';
    if (closed) {
      h += '<div class="note warn">' + esc(ymShort(ym)) + ' is closed, so its monthly overrides are locked (reopen in Close to edit). You can still edit Typical budgets for open months.</div>';
    }
    h += '<div class="bg-plan-row"><b>Category</b><b style="text-align:right">Typical</b><b style="text-align:right">' + esc(ymShort(ym)) + '</b></div>';

    cats.forEach(function (cat, i) {
      var p = plannedFor(store, entries, ym, sc, cat);
      var typVal = p.typical > 0 ? String(p.typical) : '';
      var ovVal = p.isOverride ? String(p.base) : '';
      var removedTag = !activeSet[cat] ? ' <span class="small">(removed)</span>' : '';
      h += '<div class="bg-plan-row" data-plan-cat="' + esc(cat) + '">' +
        '<span>' + esc(cat) + removedTag + '</span>' +
        '<input class="in" id="bgTyp_' + i + '" data-kind="typ" data-cat="' + esc(cat) + '" type="number" min="0" step="100" placeholder="0" value="' + esc(typVal) + '">' +
        '<input class="in" id="bgOv_' + i + '" data-kind="ov" data-cat="' + esc(cat) + '" type="number" min="0" step="100" placeholder="' + esc(typVal || 'same') + '" value="' + esc(ovVal) + '"' + (closed ? ' disabled' : '') + '>' +
        '</div>';
    });

    h += '<div class="row" style="margin-top:12px;flex-wrap:wrap">' +
      '<button type="button" class="btn primary" id="bgSavePlan" onclick="BudgetUI.savePlan()">Save ' + esc(sc) + ' budgets</button>' +
      '<button type="button" class="btn" onclick="BudgetUI.setView(\'month\')">Back</button>' +
      '<button type="button" class="btn small" id="bgClearOld" onclick="BudgetUI.clearOldOverrides()">Clear overrides &gt;12 mo</button>' +
      '</div></div>';
    return h;
  }

  /* ======================= Month-Close Variance & Carry-Forward Section ======================= */
  function renderCloseSection(ym) {
    if (isSecretary()) return '';
    css();
    var api = kApi();
    if (!api) return '';
    var store = loadStore();
    var entries = api.liveEntries ? api.liveEntries() : [];
    var closed = isClosed(ym);
    var nextYm = shiftYm(ym, 1);

    var scopes = ['Household', 'Business'];
    var reports = scopes.map(function (sc) { return monthReport(store, entries, ym, sc); });
    var hasAny = reports.some(function (r) { return r.budgeted.length > 0; });
    if (!hasAny) return '';

    var h = '<div class="bg-csec" id="bgCloseSec"><h3>Budget variance &amp; carry-forward</h3>';
    reports.forEach(function (rep) {
      if (!rep.budgeted.length) return;
      var t = rep.totals;
      var col = t.left >= 0 ? '#17803d' : '#b3261e';
      h += '<div class="chkline"><span><b>' + esc(rep.scope) + '</b> (' + esc(inrs(t.actualBudgeted)) + ' / ' + esc(inrs(t.planned)) + ')</span>' +
        '<b style="color:' + col + '">' + (t.left >= 0 ? (inrs(t.left) + ' left') : ('Over ' + inrs(Math.abs(t.left)))) + '</b></div>';

      var openRows = rep.budgeted.filter(function (r) { return r.left !== 0; });
      if (openRows.length) {
        if (!closed) {
          h += '<div class="acts no-print" style="margin-bottom:6px">' +
            '<button type="button" class="btn small" data-ym="' + esc(ym) + '" data-scope="' + esc(rep.scope) + '" onclick="BudgetUI.batchCarry(this,\'carry_unspent\')">Carry all unspent to ' + esc(ymShort(nextYm)) + '</button>' +
            '<button type="button" class="btn small" data-ym="' + esc(ym) + '" data-scope="' + esc(rep.scope) + '" onclick="BudgetUI.batchCarry(this,\'drop_all\')">Drop all</button>' +
            '</div>';
        }
        openRows.forEach(function (r) {
          var dec = decisionOf(store, ym, rep.scope, r.cat);
          var pill = dec === 'carry'
            ? (r.left < 0
              ? '<span class="pill bad">Carried ' + esc(inrs(r.left)) + ' to ' + esc(ymShort(nextYm)) + '</span>'
              : '<span class="pill open">Carried +' + esc(inrs(r.left)) + ' to ' + esc(ymShort(nextYm)) + '</span>')
            : (dec === 'drop' ? '<span class="pill">Dropped</span>' : '<span class="pill prep">Undecided</span>');
          h += '<div class="chkline" data-carry-row="' + esc(rep.scope + '|' + r.cat) + '">' +
            '<div><span class="small"><b>' + esc(r.cat) + '</b>: ' + (r.left > 0 ? ('+' + esc(inrs(r.left)) + ' unspent') : (esc(inrs(r.left)) + ' over')) + '</span> ' + pill + '</div>' +
            (closed ? '' : '<div class="row no-print">' +
              '<button type="button" class="btn small ' + (dec === 'carry' ? 'primary' : '') + '" data-ym="' + esc(ym) + '" data-scope="' + esc(rep.scope) + '" data-cat="' + esc(r.cat) + '" onclick="BudgetUI.decideCarry(this,\'carry\')">Carry</button>' +
              '<button type="button" class="btn small ' + (dec === 'drop' ? 'primary' : '') + '" data-ym="' + esc(ym) + '" data-scope="' + esc(rep.scope) + '" data-cat="' + esc(r.cat) + '" onclick="BudgetUI.decideCarry(this,\'drop\')">Drop</button>' +
            '</div>') + '</div>';
        });
      }
    });
    h += '</div>';
    return h;
  }

  /* ======================= Actions (BudgetUI) ======================= */
  function redraw() {
    var api = kApi();
    if (api && api.rerender) api.rerender();
  }
  function activeYm() {
    return (window.KharchaBooks && typeof window.KharchaBooks.month === 'function') ? window.KharchaBooks.month() : '';
  }

  window.BudgetUI = {
    setScope: function (sc) { UI.scope = normScope(sc); UI.drillCat = ''; UI.ovModal = null; UI.msg = ''; redraw(); },
    setView: function (v) { UI.view = v; UI.drillCat = ''; UI.ovModal = null; UI.msg = ''; redraw(); },
    setRollup: function (m) { UI.rollupMode = m === 'fy' ? 'fy' : 'cal'; redraw(); },
    setAnnualTab: function (t) { UI.annualTab = t === 'month' ? 'month' : 'cat'; UI.drillCat = ''; redraw(); },
    setSpendFilter: function (f) { UI.spendFilter = f === 'all' ? 'all' : 'budgeted'; redraw(); },
    openDrill: function (btn) {
      var cat = btn ? btn.getAttribute('data-cat') : '';
      if (!cat) return;
      UI.drillCat = cat;
      redraw();
    },
    closeDrill: function () { UI.drillCat = ''; redraw(); },
    clearMsg: function () { UI.msg = ''; redraw(); },
    jumpMonth: function (btn) {
      var ym = typeof btn === 'string' ? btn : (btn && btn.getAttribute('data-ym'));
      if (!ym) return;
      if (window.KharchaBooks && window.KharchaBooks.setMonth) window.KharchaBooks.setMonth(ym);
      UI.drillCat = '';
      UI.view = 'month';
      redraw();
    },
    openOverride: function (btn) {
      var ym = activeYm();
      if (isClosed(ym)) {
        UI.msg = ymShort(ym) + ' is closed. Reopen the month in Close to change its budget override.';
        redraw();
        return;
      }
      var sc = normScope(btn.getAttribute('data-scope'));
      var cat = btn.getAttribute('data-cat') || '';
      var api = kApi(), entries = api && api.liveEntries ? api.liveEntries() : [];
      var p = plannedFor(loadStore(), entries, ym, sc, cat);
      UI.ovModal = { scope: sc, cat: cat, typical: p.typical, curOv: p.isOverride ? String(p.base) : '' };
      redraw();
    },
    cancelOverride: function () { UI.ovModal = null; redraw(); },
    saveOverride: function () {
      var om = UI.ovModal; if (!om) return;
      var ym = activeYm();
      if (isClosed(ym)) {
        UI.ovModal = null;
        UI.msg = ymShort(ym) + ' is closed. Reopen the month in Close to change its budget override.';
        redraw();
        return;
      }
      var inp = document.getElementById('bgOvIn');
      var raw = inp ? String(inp.value || '').trim() : '';
      var m = loadMonth(ym);
      var okMsg = '';
      if (raw === '') {
        delete m.overrides[om.scope][om.cat];
        okMsg = 'Reverted ' + om.cat + ' (' + ymShort(ym) + ') to typical budget.';
      } else {
        m.overrides[om.scope][om.cat] = Math.max(0, r2(num(raw)));
        okMsg = 'Saved ' + ymShort(ym) + ' budget for ' + om.cat + '.';
      }
      if (saveMonth(ym, m)) {
        UI.ovModal = null;
        UI.msg = okMsg;
      }
      redraw();
    },
    savePlan: function () {
      var form = document.getElementById('bgPlanForm');
      if (!form) return;
      var ym = activeYm(), sc = UI.scope, closed = isClosed(ym);
      var base = loadBase();
      var m = loadMonth(ym);
      var ovTouched = false;

      var inputs = form.querySelectorAll('input[data-cat]');
      for (var i = 0; i < inputs.length; i++) {
        var el = inputs[i], cat = el.getAttribute('data-cat'), kind = el.getAttribute('data-kind');
        var raw = String(el.value || '').trim();
        if (kind === 'typ') {
          var v = Math.max(0, r2(num(raw)));
          if (v > 0) base.typical[sc][cat] = v;
          else delete base.typical[sc][cat];
        } else if (kind === 'ov' && !closed) {
          var hadOv = Object.prototype.hasOwnProperty.call(m.overrides[sc], cat);
          if (raw === '') {
            if (hadOv) { delete m.overrides[sc][cat]; ovTouched = true; }
          } else {
            var ov = Math.max(0, r2(num(raw)));
            if (!hadOv || m.overrides[sc][cat] !== ov) { m.overrides[sc][cat] = ov; ovTouched = true; }
          }
        }
      }
      if (!saveBase(base)) { redraw(); return; }
      if (!closed && ovTouched) {
        if (!saveMonth(ym, m)) { redraw(); return; }
      }
      UI.msg = closed
        ? 'Saved ' + sc + ' typical budgets (' + ymShort(ym) + ' is closed, so its overrides were not changed).'
        : 'Saved ' + sc + ' budgets.';
      UI.view = 'month';
      redraw();
    },
    clearOldOverrides: function () {
      var ym = activeYm();
      if (!ym) return;
      var cutoff = shiftYm(ym, -12), cleared = 0;
      var keys = knownMonthKeys();
      for (var i = 0; i < keys.length; i++) {
        var mYm = keys[i];
        if (mYm >= cutoff || isClosed(mYm)) continue;
        var m = loadMonth(mYm);
        var hasOv = Object.keys(m.overrides.Household).length || Object.keys(m.overrides.Business).length;
        if (!hasOv) continue;
        m.overrides = emptyScopes();
        if (!saveMonth(mYm, m)) { redraw(); return; }
        cleared++;
      }
      UI.msg = cleared
        ? 'Cleared open monthly overrides older than 12 months (' + cleared + ' month(s)).'
        : 'No open monthly overrides older than 12 months to clear.';
      redraw();
    },
    decideCarry: function (btn, action) {
      var ym = btn.getAttribute('data-ym') || activeYm();
      if (isClosed(ym)) {
        UI.msg = ymShort(ym) + ' is closed. Reopen it in Close to change carry-forward decisions.';
        redraw();
        return;
      }
      var sc = normScope(btn.getAttribute('data-scope'));
      var cat = btn.getAttribute('data-cat') || '';
      var m = setDecisionInMonth(loadMonth(ym), sc, cat, action);
      if (saveMonth(ym, m)) UI.msg = '';
      redraw();
    },
    batchCarry: function (btn, mode) {
      var ym = btn.getAttribute('data-ym') || activeYm();
      if (isClosed(ym)) {
        UI.msg = ymShort(ym) + ' is closed. Reopen it in Close to change carry-forward decisions.';
        redraw();
        return;
      }
      var sc = normScope(btn.getAttribute('data-scope'));
      var api = kApi(), entries = api && api.liveEntries ? api.liveEntries() : [];
      var rep = monthReport(loadStore(), entries, ym, sc);
      var m = loadMonth(ym);
      var skippedOver = 0;
      rep.budgeted.forEach(function (r) {
        if (r.left === 0) return;
        if (mode === 'carry_unspent') {
          if (r.left > 0) m = setDecisionInMonth(m, sc, r.cat, 'carry');
          else skippedOver++;
        } else {
          m = setDecisionInMonth(m, sc, r.cat, 'drop');
        }
      });
      if (saveMonth(ym, m)) {
        UI.msg = (mode === 'carry_unspent' && skippedOver > 0)
          ? 'Carried unspent categories. ' + skippedOver + ' overspent categor' + (skippedOver === 1 ? 'y was' : 'ies were') + ' left for you to Carry or Drop individually.'
          : '';
      }
      redraw();
    },
    exportAnnualCsv: function () {
      var api = kApi(), entries = api && api.liveEntries ? api.liveEntries() : [];
      var ym = activeYm(), store = loadStore(), rows, fname;
      if (UI.drillCat) {
        var dd = categoryDrilldown(store, entries, ym, UI.scope, UI.rollupMode, UI.drillCat);
        rows = [['Period', 'Scope', 'Category', 'Month', 'Base_Plan_Excl_Carry_Rs', 'Carry_In_Rs', 'Spent_Rs', 'Left_or_Over_Rs']];
        dd.byMonth.forEach(function (m) {
          rows.push([dd.label, dd.scope, dd.cat, m.ym, m.planned, m.carryIn, m.actual, m.left]);
        });
        rows.push([dd.label, dd.scope, dd.cat, 'TOTAL', dd.totals.planned, '', dd.totals.actual, dd.totals.left]);
        fname = 'kharcha-budget-drill-' + dd.scope.toLowerCase() + '-' + dd.label.replace(/\s+/g, '-') + '.csv';
      } else {
        var ro = annualRollup(store, entries, ym, UI.scope, UI.rollupMode, UI.spendFilter);
        if (UI.annualTab === 'month') {
          rows = [['Period', 'Scope', 'Month', 'Base_Plan_Excl_Carry_Rs', 'Spent_Rs', 'Left_or_Over_Rs']];
          ro.byMonth.forEach(function (m) {
            rows.push([ro.label, ro.scope, m.ym, m.planned, m.actual, m.left]);
          });
          rows.push([ro.label, ro.scope, 'TOTAL', ro.totals.planned, ro.totals.actual, ro.totals.left]);
          fname = 'kharcha-budget-months-' + ro.scope.toLowerCase() + '-' + ro.label.replace(/\s+/g, '-') + '.csv';
        } else {
          rows = [['Period', 'Scope', 'Category', 'Base_Plan_Excl_Carry_Rs', 'Spent_Rs', 'Left_or_Over_Rs']];
          ro.byCat.forEach(function (c) {
            rows.push([ro.label, ro.scope, c.cat, c.planned, c.actual, c.left]);
          });
          rows.push([ro.label, ro.scope, 'TOTAL', ro.totals.planned, ro.totals.actual, ro.totals.left]);
          fname = 'kharcha-budget-categories-' + ro.scope.toLowerCase() + '-' + ro.label.replace(/\s+/g, '-') + '.csv';
        }
      }
      downloadFile(fname, 'text/csv', '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'));
    }
  };

  /* ======================= Public Exports & Registration ======================= */
  window.BudgetCore = {
    load: loadStore,
    loadBase: loadBase,
    saveBase: saveBase,
    loadMonth: loadMonth,
    saveMonth: saveMonth,
    plannedFor: plannedFor,
    actualFor: actualFor,
    monthReport: monthReport,
    annualRollup: annualRollup,
    categoryDrilldown: categoryDrilldown,
    setDecisionInMonth: setDecisionInMonth,
    onListRename: onListRename,
    calMonths: calMonths,
    fyMonths: fyMonths
  };

  window.BudgetModule = {
    closeSection: renderCloseSection,
    onListRename: onListRename
  };

  function registerWithBooks() {
    if (window.KharchaBooks && typeof window.KharchaBooks.registerSubtab === 'function') {
      window.KharchaBooks.registerSubtab({
        id: 'budget',
        label: 'Budget',
        order: 1,
        render: renderBudget
      });
      return true;
    }
    return false;
  }

  if (!registerWithBooks()) {
    document.addEventListener('DOMContentLoaded', registerWithBooks);
  }
})();