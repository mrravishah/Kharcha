/* module-cards.js - Kharcha "Cards" module (v1.2 draft). Plain script, no libraries, works offline, ASCII only.
   Needs window.Kharcha (core) and window.CARD_KB (card-kb.js, loaded first). Optional: window.MERCHANT_ROUTES.
   Core contract: see docs/MODULE-API.md (getModuleData / setModuleData / rerender / patchForm / registerAddHint).
   Supports multiple copies of the same card model (e.g. two separate HDFC BizBlack cards), fee-aware net yield,
   accrued points liquidity alerts, multi-card split-spend advice, and Dec 21, 2026 BizBlack non-tax unlock. */
(function () {
  'use strict';

  /* ======================= Defaults & Constants ======================= */
  var SYS = { statementDay: 1, pvPoints: 0.25, renewalMonth: 1 };
  var CARD_DEFAULTS = {
    'hdfc-bizblack-metal': { pv: 1.0, redeemCap: 75000, sbCap: 10000, voucherCap: 3000, ruleMode: 'unlock', nonTaxUnlockFrom: '2026-12-21', pvLabel: 'travel/SmartBuy (Rs 1.00)' },
    'hdfc-infinia-metal': { pv: 1.0, redeemCap: 150000, sbCap: 15000, voucherCap: 3000, pvLabel: 'travel/SmartBuy (Rs 1.00)' },
    'hdfc-diners-black-metal': { pv: 1.0, redeemCap: 75000, sbCap: 10000, voucherCap: 3000, pvLabel: 'travel/SmartBuy (Rs 1.00)' },
    'axis-magnus-burgundy': { pv: 0.8, redeemCap: 83333, sbCap: null, voucherCap: null, ruleMode: 'slab', pvLabel: 'partner miles (Rs 0.80)' },
    'icici-amazon-pay': { pv: 1.0, redeemCap: null, sbCap: null, voucherCap: null, pvLabel: 'cashback (Rs 1.00)' }
  };
  var DEFAULT_FEES = { tax: 0.85, rent: 1.18 };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var g = function (U, k) { return U[k] || 0; };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var parseIso = function (s) { return new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))); };
  var daysIn = function (y, m) { return new Date(y, m + 1, 0).getDate(); };
  var addDays = function (s, n) { var d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
  var quarterKey = function (s) { return s.slice(0, 4) + '-Q' + (Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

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
  function inrs(n) {
    n = Math.round(n); var neg = n < 0; n = Math.abs(n); var s = String(n), last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + 'Rs ' + last;
  }
  function nf(n, d) { return Number(n).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 0 : d }); }

  // Kharcha category name -> engine category id
  var CATMAP = {
    'Groceries': 'groceries', 'Vegetables & fruits': 'groceries', 'Dining & delivery': 'dining',
    'Fuel': 'fuel', 'Transport': 'general', 'Utilities & bills': 'utilities',
    'Rent & society': 'rent', 'Household help': 'general', 'Medical': 'general',
    'Education': 'education', 'Shopping': 'online', 'Travel': 'travel',
    'Entertainment': 'general', 'Insurance': 'insurance', 'Gifts & donations': 'general',
    'Repairs & home': 'general', 'Personal care': 'general', 'Tax & government': 'tax', 'Other': 'general'
  };
  function catId(name) { return CATMAP[name] || 'general'; }
  function defaultFeeForCat(cat) { return DEFAULT_FEES[cat] != null ? DEFAULT_FEES[cat] : 0; }

  /* Rules that change on a date. basis 'txn' = the payment date decides.
     HDFC's revised BizBlack terms (effective 21 Dec 2026) cut the core rate on Income Tax and GST from 5 points per
     Rs 150 to 4 points per Rs 200 (2.0%), by payment date, so 5X on tax is 20 points per Rs 200 (10.0%) and the 7,500-point
     bonus cap is reached at Rs 93,750 (worked example in the terms). The Rs 50,000 gate follows the billing cycle start. */
  var DATED_RATES = {
    'hdfc-bizblack-metal': [{ cats: ['tax'], from: '2026-12-21', base: 2.0, xRule: 5, basis: 'txn',
      note: 'From 21 Dec 2026 tax and GST earn 4 points per Rs 200 (2.0%), not 5 per Rs 150 (HDFC revised terms, by payment date).' }]
  };
  function datedRate(card, cat, date) {
    var l = DATED_RATES[card.kbId || card.id] || [];
    for (var i = 0; i < l.length; i++) if (l[i].cats.indexOf(cat) >= 0 && date >= l[i].from && (!l[i].till || date <= l[i].till)) return l[i];
    return null;
  }
  function routeValid(r, date) { return (!r.from || date >= r.from) && (!r.till || date <= r.till); }
  function pvRange(routes, date) {
    var lo = Infinity, hi = 0;
    (routes || []).forEach(function (r) { if (routeValid(r, date)) { lo = Math.min(lo, r.rs); hi = Math.max(hi, r.rs); } });
    return hi > 0 ? { lo: lo, hi: hi } : null;
  }
  function daysApart(a, b) { return Math.round((parseIso(b) - parseIso(a)) / 86400000); }
  /* Point value status of one held card: fixed (cashback), custom (typed by the person), approved,
     pending (never approved), stale (rules or routes changed, route expired, or approval older than 180 days). */
  function pvStatus(ad, cfg, today) {
    var c = ad.card; cfg = cfg || {};
    if (c.earnType === 'cashback') return { state: 'fixed' };
    if (cfg.pointValue != null && cfg.pointValue !== '') return { state: 'custom', value: num(cfg.pointValue) };
    if (!(c.redemptionRoutes || []).length) return { state: 'default' };
    var a = cfg.pvApproval;
    if (!a || a.status !== 'approved') return { state: 'pending' };
    var rt = (c.redemptionRoutes || []).filter(function (r) { return r.id === a.routeId; })[0];
    var age = /^\d{4}-\d\d-\d\d$/.test(String(a.approvedAt || '')) ? daysApart(a.approvedAt, today) : Infinity;
    if (a.kbHash !== c.kbHash || !(age >= 0 && age <= 180) || (rt && !routeValid(rt, today))) return { state: 'stale', value: a.value };
    return { state: 'approved', value: a.value, routeId: a.routeId, at: a.approvedAt };
  }

  /* ======================= CardsCore Engine ======================= */
  function ruleModeOf(card, r) {
    if (r.mode) return r.mode;
    var def = CARD_DEFAULTS[card.kbId || card.id];
    if (def && def.ruleMode) return def.ruleMode;
    return 'slab';
  }
  function nonTaxUnlockDateOf(card, r) {
    if (r.excludeTaxFromUnlockFrom) return r.excludeTaxFromUnlockFrom;
    var def = CARD_DEFAULTS[card.kbId || card.id];
    return def && def.nonTaxUnlockFrom ? def.nonTaxUnlockFrom : '';
  }

  /* evaluate one payment against a card's state U.
     opts = { feePct, discPct, discCap } (optional). */
  function evaluate(card, U, date, amount, cat, opts) {
    opts = opts || {};
    var pv = card.pointValue, base = card.baseRate, baseOrig = card.baseRate;
    var ov = datedRate(card, cat, date);
    if (ov) base = ov.base;
    var pvLo = null, pvHi = null;
    if (card.pvPending && card.routes && card.routes.length) {
      var rg = pvRange(card.routes, date);
      if (rg) { pv = rg.hi; pvLo = rg.lo; pvHi = rg.hi; }
    }
    var feePct = Math.max(0, num(opts.feePct));
    var discPct = Math.max(0, num(opts.discPct));
    var discCap = num(opts.discCap);
    var feeAmt = amount * feePct / 100;
    var discAmt = discPct > 0 ? Math.min(amount * discPct / 100, discCap > 0 ? discCap : Infinity) : 0;

    var out = {
      cardId: card.id, kbId: card.kbId || card.id, amount: amount,
      points: 0, basePts: 0, bonusPts: 0, value: 0, baseVal: 0, bonusVal: 0, msVal: 0,
      feePct: feePct, feeAmt: feeAmt, discAmt: discAmt, grossVal: discAmt, net: discAmt - feeAmt,
      yieldPct: amount > 0 ? (discAmt - feeAmt) / amount * 100 : 0,
      excluded: false, capHit: false, used: [], ms: [], notes: [], unlock: null,
      ccKey: null, ccPts: 0, runwayMonths: 0, liquidityWarn: false
    };
    if ((card.excludedCats || []).indexOf(cat) >= 0) { out.excluded = true; return out; }

    var ck = periodKey(card, 'cycle', date);
    var cs = g(U, 'cs|' + ck), csNonTax = g(U, 'csNonTax|' + ck);
    var remaining = amount, basePts = base * amount / 100, bonusPts = 0;

    var cands = (card.rules || []).map(function (r) {
      if (ov && ov.xRule && r.rate > baseOrig && r.cats.indexOf(cat) >= 0) { var c2 = {}; Object.keys(r).forEach(function (k) { c2[k] = r[k]; }); c2.rate = ov.base * ov.xRule; return c2; }
      return r;
    }).filter(function (r) {
      return r.rate > base && (r.cats.indexOf('*') >= 0 || r.cats.indexOf(cat) >= 0);
    }).map(function (r) {
      var extra = (r.rate - base) / 100;
      var minC = num(r.minCycle), maxC = num(r.maxCycle);
      var mode = ruleModeOf(card, r);
      var slab = 0, unlockNeed = 0, nonTaxOnly = false;

      if (mode === 'unlock' && minC > 0) {
        var cut = nonTaxUnlockDateOf(card, r);
        nonTaxOnly = !!(cut && ck >= cut); // the gate follows the billing cycle start date
        var qualBefore = nonTaxOnly ? csNonTax : cs;
        var qualAdd = (nonTaxOnly && cat === 'tax') ? 0 : amount;
        if (qualBefore + qualAdd >= minC) {
          slab = amount;
        } else {
          slab = 0;
          unlockNeed = Math.max(0, minC - qualBefore);
        }
      } else {
        var lo = Math.max(cs, minC);
        var hi = Math.min(cs + amount, maxC > 0 ? maxC : Infinity);
        slab = Math.max(0, hi - lo);
        if (minC > cs) unlockNeed = minC - cs;
      }

      var capSpend = Infinity, capKey = null;
      if (r.cap && num(r.cap.amount) > 0) {
        capKey = 'cap|' + r.id + '|' + r.cap.period + '|' + periodKey(card, r.cap.period, date);
        var used = g(U, capKey);
        capSpend = r.cap.kind === 'spend'
          ? Math.max(0, r.cap.amount - used)
          : Math.max(0, r.cap.amount - used) / extra;
      }
      if (unlockNeed > 0 && capSpend > 0 && !out.unlock) {
        out.unlock = { need: unlockNeed, rule: r, nonTaxOnly: nonTaxOnly };
      }
      return { r: r, extra: extra, take: Math.min(slab, capSpend), slab: slab, capSpend: capSpend, capKey: capKey };
    }).sort(function (a, b) { return b.r.rate - a.r.rate; });

    cands.forEach(function (c) {
      var take = Math.min(remaining, c.take);
      if (take > 0) {
        var p = take * c.extra;
        bonusPts += p;
        remaining -= take;
        out.used.push({ rule: c.r, take: take, pts: p, capKey: c.capKey, kind: c.r.cap && c.r.cap.kind });
      }
      if (c.capSpend < c.slab && c.capSpend < amount) out.capHit = true;
    });

    var total = basePts + bonusPts;
    (card.catCaps || []).forEach(function (cc) {
      if (cc.cats.indexOf(cat) < 0) return;
      var key = 'cc|' + cc.field + '|' + cc.period + '|' + periodKey(card, cc.period, date);
      var room = Math.max(0, cc.points - g(U, key));
      if (total > room) {
        var cut = total - room, fb = Math.min(bonusPts, cut);
        bonusPts -= fb; total = room; out.capHit = true; out.notes.push('capcat');
      }
      out.ccKey = key; out.ccPts = total;
    });
    if (num(card.cycleCapPoints) > 0) {
      var rem = Math.max(0, card.cycleCapPoints - g(U, 'pts|' + ck));
      if (total > rem) {
        var cut2 = total - rem, fb2 = Math.min(bonusPts, cut2);
        bonusPts -= fb2; total = rem; out.capHit = true; out.notes.push('cyclecap');
        if (out.ccKey) out.ccPts = total;
      }
    }

    out.basePts = total - bonusPts;
    out.bonusPts = bonusPts;
    out.points = total;
    out.baseVal = out.basePts * pv;
    out.bonusVal = bonusPts * pv;

    (card.milestones || []).forEach(function (m) {
      if (!(m.target > 0 && m.value > 0)) return;
      // From 2027-01-01 BizBlack milestones exclude tax/GST
      if ((card.kbId || card.id) === 'hdfc-bizblack-metal' && date >= '2027-01-01' && cat === 'tax') return;
      var spent = g(U, 'sp|' + m.period + '|' + periodKey(card, m.period, date));
      var left = Math.max(0, m.target - spent), part = Math.min(amount, left);
      if (part > 0) {
        var v = part / m.target * m.value;
        out.msVal += v;
        out.ms.push({ name: m.name, part: part, value: v, left: left - part, target: m.target, fullValue: m.value });
      }
    });

    out.value = out.baseVal + out.bonusVal + out.msVal;
    out.grossVal = out.value + discAmt;
    out.net = out.grossVal - feeAmt;
    out.yieldPct = amount > 0 ? out.net / amount * 100 : 0;
    if (ov) out.rateNote = ov.note;
    if (pvLo != null && pvHi > 0) {
      out.pvPending = true; out.pvLo = pvLo; out.pvHi = pvHi;
      out.valueLow = (out.baseVal + out.bonusVal + out.msVal) * (pvLo / pvHi) + discAmt;
      out.netLow = out.valueLow - feeAmt;
    }

    if (card.earnType !== 'cashback' && num(card.redeemCap) > 0) {
      var projPool = num(card.accruedPts) + out.points;
      out.runwayMonths = projPool / card.redeemCap;
      out.liquidityWarn = out.runwayMonths > 4.0;
    }
    return out;
  }

  function applySpend(card, U, date, amount, cat, res) {
    var ck = periodKey(card, 'cycle', date);
    U['all|' + ck] = g(U, 'all|' + ck) + amount;
    U['pts|' + ck] = g(U, 'pts|' + ck) + res.points;
    if (res.excluded) return;
    U['cs|' + ck] = g(U, 'cs|' + ck) + amount;
    if (cat !== 'tax') U['csNonTax|' + ck] = g(U, 'csNonTax|' + ck) + amount;
    ['cycle', 'month', 'quarter', 'year'].forEach(function (p) {
      var k = 'sp|' + p + '|' + periodKey(card, p, date);
      U[k] = g(U, k) + amount;
    });
    res.used.forEach(function (u) {
      if (u.capKey) U[u.capKey] = g(U, u.capKey) + (u.kind === 'spend' ? u.take : u.pts);
    });
    if (res.ccKey) U[res.ccKey] = g(U, res.ccKey) + res.points;
  }

  function explain(res, card) {
    var L = [], cb = card.earnType === 'cashback';
    if (res.excluded) {
      L.push('This category earns nothing on this card' + (res.feeAmt > 0 ? ' (net loss of ' + inrs(res.feeAmt) + ' after fee).' : '.'));
      return L;
    }
    if (cb) L.push('Earns about ' + inrs(res.value) + ' cashback' + (res.feeAmt > 0 ? ', net ' + inrs(res.net) + ' after ' + inrs(res.feeAmt) + ' fee' : '') + ' (' + nf(res.yieldPct, 2) + '%).');
    else L.push('Earns ' + nf(res.points) + ' points, worth about ' + inrs(res.value) + (res.feeAmt > 0 ? ', net ' + inrs(res.net) + ' after ' + inrs(res.feeAmt) + ' fee' : '') + ' (' + nf(res.yieldPct, 2) + '%).');
    if (res.pvPending) L.push('UNAPPROVED point value: ranked at the high end (Rs ' + nf(res.pvHi, 2) + ' per point). Worth about ' + inrs(res.netLow) + ' to ' + inrs(res.net) + ' net depending on how you redeem. Pick your redemption route on the card to approve it.');
    if (res.rateNote) L.push(res.rateNote);
    if (res.discAmt > 0) L.push('Includes ' + inrs(res.discAmt) + ' upfront discount.');
    res.used.forEach(function (u) { L.push('"' + u.rule.name + '" adds ' + nf(u.pts) + ' bonus points on ' + inrs(u.take) + '.'); });
    res.ms.forEach(function (m) { L.push('Counts ' + inrs(m.part) + ' towards "' + m.name + '", worth about ' + inrs(m.value) + ' pro rata. It is real only if you reach ' + inrs(m.target) + ' in the period.'); });
    if (res.unlock) L.push('Spend ' + inrs(res.unlock.need) + ' more' + (res.unlock.nonTaxOnly ? ' on non-tax retail' : '') + ' this cycle to unlock "' + res.unlock.rule.name + '".');
    if (res.capHit) L.push('A cap limits the reward on part of this payment.');
    if (res.liquidityWarn) L.push('Liquidity warning: points queue reaches ' + nf(res.runwayMonths, 1) + ' months at ' + nf(card.redeemCap) + ' pts/month.');
    return L;
  }

  function defaultPvFor(ad) {
    var c = ad.card, def = CARD_DEFAULTS[ad.id];
    if (c.earnType === 'cashback') return 1;
    if (c.pointValue != null && c.pointValue !== '') return num(c.pointValue);
    if (def && def.pv != null) return def.pv;
    return SYS.pvPoints;
  }
  function defaultRedeemCapFor(ad) {
    var c = ad.card, def = CARD_DEFAULTS[ad.id];
    if (c.earnType === 'cashback') return 0;
    if (num(c.redemptionCapMonthly) > 0) return num(c.redemptionCapMonthly);
    return def && def.redeemCap ? def.redeemCap : 0;
  }

  /* Turn an adapted KB card + instance config into an engine card. */
  function toEngine(ad, cfg, ctx, instId) {
    var c = ad.card;
    cfg = cfg || {}; ctx = ctx || {};
    var ps = pvStatus(ad, cfg, todayIso()), routes = c.redemptionRoutes || [];
    var pvPending = ps.state === 'pending' || ps.state === 'stale';
    var rgNow = pvPending ? pvRange(routes, todayIso()) : null;
    var pv = (ps.state === 'custom' || ps.state === 'approved') ? ps.value : (rgNow ? rgNow.hi : defaultPvFor(ad));
    var rcSet = cfg.redeemCap != null && cfg.redeemCap !== '';
    var redeemCap = rcSet ? num(cfg.redeemCap) : defaultRedeemCapFor(ad);
    var def = CARD_DEFAULTS[ad.id] || {};
    var e = {
      id: instId || c.id, kbId: c.id, name: cfg.label || c.name,
      earnType: c.earnType, baseRate: c.baseRate, pointValue: pv, pvPending: pvPending, pvState: ps.state, routes: routes,
      excludedCats: c.excludedCats || [], catCaps: c.catCaps || [],
      cycleCapPoints: c.cycleCapPoints, annualFee: c.annualFee, waiverSpend: c.waiverSpend,
      statementDay: cfg.statementDay ? num(cfg.statementDay) : null,
      renewalMonth: cfg.renewalMonth ? num(cfg.renewalMonth) : null,
      accruedPts: num(cfg.accruedPts), redeemCap: redeemCap,
      smartBuyBonusCap: num(c.smartBuyBonusCap || def.sbCap),
      voucherBonusCap: num(c.voucherBonusCap || def.voucherCap)
    };
    e.rules = (c.rules || []).filter(function (r) {
      return !r.req || (r.req.merchant === ctx.merchant && (r.req.prime == null || r.req.prime === !!ctx.prime));
    });
    e.milestones = (c.milestones || []).map(function (m) {
      return { id: m.id, name: m.name, target: m.target, period: m.period, value: (m.points || 0) * pv, points: m.points };
    });
    return e;
  }

  /* Infer merchant context from entry note during historical replay so Amazon.in 5% orders replay accurately. */
  function inferReplayCtx(note, prime) {
    var t = String(note || '');
    if (/amazon\s*(biz|business)|\bamz\s*biz\b/i.test(t)) return { merchant: '', prime: !!prime };
    if (/\bamazon(?:\.in)?\b/i.test(t)) return { merchant: 'amazon', prime: !!prime };
    if (/\b(swiggy|bookmyshow|yatra|zomato|uber)\b/i.test(t) && /amazon\s*pay/i.test(t)) return { merchant: 'partner', prime: !!prime };
    return { merchant: '', prime: !!prime };
  }

  function replay(ad, cfg, rows, prime, instId) {
    var U = {}, baseCard = toEngine(ad, cfg, { prime: prime }, instId);
    rows.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0);
    }).forEach(function (r) {
      var cat = catId(r.category);
      var ctx = inferReplayCtx(r.note, prime);
      var card = ctx.merchant ? toEngine(ad, cfg, ctx, instId) : baseCard;
      var res = evaluate(card, U, r.date, r.amount, cat, {});
      applySpend(card, U, r.date, r.amount, cat, res);
    });
    return U;
  }

  function progress(card, U, today) {
    var ck = periodKey(card, 'cycle', today), sd = eff(card, 'statementDay'), cs = cycleStartCard(card, today);
    var ys = periodKey(card, 'year', today), yr = ys.split('-m');
    return {
      cycleStart: cs, cycleEnd: cycleEndFor(cs, sd >= 28 ? 0 : sd),
      cycleSpend: g(U, 'cs|' + ck), cycleNonTax: g(U, 'csNonTax|' + ck),
      cycleAll: g(U, 'all|' + ck), cyclePts: g(U, 'pts|' + ck),
      quarterSpend: g(U, 'sp|quarter|' + periodKey(card, 'quarter', today)),
      yearSpend: g(U, 'sp|year|' + ys), quarterKey: periodKey(card, 'quarter', today),
      yearKey: ys, yearStart: yr[0] + '-' + pad(num(yr[1])) + '-01', ck: ck
    };
  }

  function rank(items, amount, today, cat, ctx, opts) {
    var rows = items.map(function (it) {
      var card = toEngine(it.ad, it.cfg, ctx, it.instId);
      var res = evaluate(card, it.U, today, amount, cat, opts);
      return { instId: it.instId || it.ad.id, label: (it.cfg && it.cfg.label) || it.ad.name, ad: it.ad, cfg: it.cfg || {}, card: card, res: res, lines: explain(res, card) };
    });
    rows.sort(function (a, b) { return (b.res.net - a.res.net) || (b.res.points - a.res.points); });
    return rows;
  }

  /* Multi-card split advisory: if top card hits a cap on part of `amount`, try routing overflow to next held cards. */
  function splitAdvice(items, rows, amount, today, cat, ctx, opts) {
    if (!rows.length || items.length < 2 || amount <= 0) return null;
    var best = rows[0];
    if (best.res.excluded || !best.res.capHit) return null;
    var legs = [], rem = amount, usedIds = {};
    // Greedy pass over cards with active accelerated headroom
    for (var step = 0; step < 3 && rem > 1; step++) {
      var pick = null;
      items.forEach(function (it) {
        if (usedIds[it.instId]) return;
        var card = toEngine(it.ad, it.cfg, ctx, it.instId);
        var r = evaluate(card, it.U, today, rem, cat, opts);
        if (r.excluded) return;
        var accelTake = r.used.reduce(function (s, u) { return s + u.take; }, 0);
        if (accelTake > 0 && (!pick || (r.bonusVal / accelTake) > (pick.bonusVal / pick.accelTake))) {
          pick = { it: it, card: card, accelTake: Math.min(rem, accelTake), bonusVal: r.bonusVal };
        }
      });
      if (!pick) break;
      var slice = Math.round(pick.accelTake);
      if (slice <= 0) break;
      var legRes = evaluate(pick.card, pick.it.U, today, slice, cat, opts);
      legs.push({ instId: pick.it.instId, label: pick.card.name, amount: slice, net: legRes.net, pts: legRes.points, yieldPct: legRes.yieldPct });
      usedIds[pick.it.instId] = true;
      rem -= slice;
    }
    if (legs.length < 1 || rem === amount) return null;
    if (rem > 1) {
      // Route overflow to best base-rate card (including already-used cards after their bonus cap)
      var ovBest = null;
      items.forEach(function (it) {
        var Ucopy = Object.assign({}, it.U);
        var card = toEngine(it.ad, it.cfg, ctx, it.instId);
        // Simulate prior leg on this card if it was already used
        legs.forEach(function (lg) {
          if (lg.instId === it.instId) {
            var lr = evaluate(card, Ucopy, today, lg.amount, cat, opts);
            applySpend(card, Ucopy, today, lg.amount, cat, lr);
          }
        });
        var r = evaluate(card, Ucopy, today, rem, cat, opts);
        if (!r.excluded && (!ovBest || r.net > ovBest.net)) ovBest = { instId: it.instId, label: card.name, amount: Math.round(rem), net: r.net, pts: r.points, yieldPct: r.yieldPct, overflow: true };
      });
      if (ovBest) legs.push(ovBest);
    }
    // Only recommend split if it uses >=2 distinct cards and meaningfully beats single-card best
    var distinctCards = {}; legs.forEach(function (l) { distinctCards[l.instId] = 1; });
    var splitNet = legs.reduce(function (s, l) { return s + l.net; }, 0);
    if (Object.keys(distinctCards).length < 2 || splitNet <= best.res.net + 25) return null;
    return { legs: legs, splitNet: splitNet, gain: splitNet - best.res.net };
  }

  window.CardsCore = {
    evaluate: evaluate, applySpend: applySpend, explain: explain, toEngine: toEngine,
    replay: function (card, rows) {
      // Legacy signature support: replay(engineCard, rows)
      var U = {};
      rows.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0); }).forEach(function (r) {
        var cat = catId(r.category), res = evaluate(card, U, r.date, r.amount, cat, {});
        applySpend(card, U, r.date, r.amount, cat, res);
      });
      return U;
    },
    progress: progress, rank: rank, splitAdvice: splitAdvice,
    periodKey: periodKey, catId: catId, inrs: inrs,
    cycleStartFor: cycleStartFor, cycleEndFor: cycleEndFor, CATMAP: CATMAP, SYS: SYS
  };

  /* ======================= Data, Multi-Instance & Memoized Replay ======================= */
  var K = null, mem = null;
  var UI = { adv: { amount: '', cat: 'Shopping', merchant: '', feePct: '' }, advOut: null, open: {}, openSet: {}, err: '' };
  var _cache = { key: '', map: {} };
  var todayIso = function () { return window.__cardsToday || iso(new Date()); };

  function load() {
    var d = null;
    try { d = K && K.getModuleData ? K.getModuleData('cards') : mem; } catch (e) { d = null; }
    d = d && typeof d === 'object' ? d : { v: 1, held: {}, prime: true };
    d.held = d.held || {};
    if (d.prime == null) d.prime = true;
    return d;
  }
  function save(d) {
    _cache.key = '';
    try {
      if (K && K.setModuleData) { K.setModuleData('cards', d); UI.err = ''; }
      else { mem = d; UI.err = 'Settings are not saved: the core has no setModuleData yet.'; }
    } catch (e) { mem = d; UI.err = 'Could not save: ' + e.message; }
  }
  function kbById(id) {
    var kb = window.CARD_KB || [];
    for (var i = 0; i < kb.length; i++) if (kb[i].id === id) return kb[i];
    return null;
  }
  function kbIdOf(instId, cfg) {
    if (cfg && cfg.kbId) return cfg.kbId;
    var i = String(instId).indexOf('__');
    return i >= 0 ? instId.slice(0, i) : instId;
  }
  /* Returns ordered list of held card instances: [{ instId, kbId, ad, cfg, label, copiesCount }] */
  function heldInstances(d) {
    var out = [], counts = {};
    Object.keys(d.held || {}).forEach(function (instId) {
      var cfg = d.held[instId], kid = kbIdOf(instId, cfg), ad = kbById(kid);
      if (!ad) return;
      counts[kid] = (counts[kid] || 0) + 1;
      out.push({ instId: instId, kbId: kid, ad: ad, cfg: cfg || {}, label: (cfg && cfg.label) || ad.name });
    });
    out.forEach(function (it) { it.copiesCount = counts[it.kbId] || 1; });
    return out;
  }
  function methodsList() { try { return (K.state.lists.value.methods || []).filter(function (m) { return m.t === 'card'; }); } catch (e) { return []; } }
  function categoriesList() { try { return K.state.lists.value.categories.map(function (c) { return c.n; }); } catch (e) { return Object.keys(CATMAP); } }

  function guessMethod(ad) {
    var ms = methodsList(), best = '';
    ms.forEach(function (m) {
      if (best) return;
      var names = [m.n].concat(String(m.a || '').split(',')).map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) { return x.length >= 3; });
      names.forEach(function (nm) {
        ad.aliases.concat([ad.name.toLowerCase()]).forEach(function (al) {
          if (!best && (nm.indexOf(al) >= 0 || (nm.length >= 4 && al.indexOf(nm) >= 0))) best = m.n;
        });
      });
    });
    return best;
  }
  function chosenMethod(ad, cfg, copiesCount) {
    if (cfg && cfg.method != null && cfg.method !== '') return cfg.method;
    if (copiesCount > 1) return ''; // never auto-guess when 2+ copies of same card exist
    return guessMethod(ad);
  }
  function entriesFor(ad, cfg, copiesCount) {
    var explicit = cfg && cfg.method != null && cfg.method !== '';
    var ch = String(chosenMethod(ad, cfg, copiesCount) || '').toLowerCase();
    var ex = [ad.name.toLowerCase()].concat(ad.aliases);
    if (copiesCount > 1 && !explicit) return []; // prevent mixing BizBlack #1 and #2 spends
    return K.liveEntries().filter(function (e) {
      var m = String(e.method || '').toLowerCase(); if (!m) return false;
      if (explicit) return m === ch;
      return (ch && m === ch) || ex.indexOf(m) >= 0;
    }).map(function (e) {
      return { date: e.date, amount: num(e.amount), category: e.category, note: e.note || '', created: e.created };
    }).filter(function (r) { return r.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(r.date); });
  }

  function cacheSig(d) {
    var es = K ? K.liveEntries() : [], mx = 0;
    for (var i = 0; i < es.length; i++) if ((es[i].updated || 0) > mx) mx = es[i].updated || 0;
    var mu = (K && K.state && K.state.modules && K.state.modules.cards) ? (K.state.modules.cards.updated || 0) : 0;
    return es.length + '|' + mx + '|' + mu + '|' + todayIso() + '|' + Object.keys(d.held || {}).length + '|' + (d.prime ? 1 : 0);
  }

  function stateOf(ad, cfg, instId, copiesCount) {
    var d = load(), key = cacheSig(d), ck = (instId || ad.id);
    if (_cache.key !== key) { _cache.key = key; _cache.map = {}; }
    if (_cache.map[ck]) return _cache.map[ck];
    var card = toEngine(ad, cfg, { prime: d.prime }, ck);
    var rows = entriesFor(ad, cfg, copiesCount || 1);
    var U = replay(ad, cfg, rows, d.prime, ck);
    var st = { card: card, rows: rows, U: U, prog: progress(card, U, todayIso()) };
    _cache.map[ck] = st;
    return st;
  }

  function assumptionsFor(ad, cfg, st, copiesCount) {
    var a = ad.assumptions.slice(), m = ad.missing.slice();
    var def = CARD_DEFAULTS[ad.id] || {};
    if (!cfg.statementDay) a.push('Statement date not set: assuming day 1 of the month.');
    if (!cfg.renewalMonth) a.push('Card renewal month not set: assuming card year starts in January.');
    var pvs = pvStatus(ad, cfg, todayIso());
    if (pvs.state === 'pending' || pvs.state === 'stale') {
      a.push('Point value is not approved: the card is ranked at the high end of its redemption routes and shows a range. The route values are proposed and unverified.');
    } else if (pvs.state === 'default') {
      a.push('Point value not set: using default Rs ' + nf(defaultPvFor(ad), 2) + ' per point (' + (def.pvLabel || 'editable') + '). Edit in Card settings.');
    }
    if ((ad.card.id || ad.id) === 'hdfc-bizblack-metal') a.push('The 21 Dec 2026 BizBlack changes follow your billing cycle start. Set the statement day for exact results.');
    if (copiesCount > 1 && !(cfg.method)) {
      m.push('You hold multiple copies of this card. Link this copy to its own Kharcha payment method in Card settings so spends do not mix.');
    } else if (!chosenMethod(ad, cfg, copiesCount) && st.rows.length === 0) {
      m.push('No Kharcha payment method is linked to this card yet, so progress shows zero. Pick one in Card settings.');
    }
    if (ad.card.earnType === 'points' && ad.card.milestones.length) {
      a.push('Milestone value counts pro rata and is real only if the target is reached.');
    }
    return { assumptions: a, missing: m };
  }

  /* ======================= UI Rendering ======================= */
  function css() {
    if (document.getElementById('kcCss')) return;
    var s = document.createElement('style'); s.id = 'kcCss';
    s.textContent = '.kc{padding:4px 0 24px}.kc h2{font-size:20px;margin:6px 0}.kc h3{font-size:15px;margin:12px 0 6px}.kc .box{background:#fff;border:1px solid var(--line,#ddd);border-radius:14px;padding:12px;margin:10px 0}' +
      '.kc .draft{display:inline-block;background:#fff3cd;color:#7a5200;border:1px solid #e6c36a;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700}' +
      '.kc .rev{display:inline-block;background:#dff3e3;color:#17642b;border:1px solid #a6d8b3;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700}' +
      '.kc .chip{display:inline-block;border-radius:8px;padding:1px 7px;font-size:12px;font-weight:700;margin-left:4px;background:#eee;color:#444}.kc .chip.high{background:#dff3e3;color:#17642b}.kc .chip.medium{background:#fff3cd;color:#7a5200}.kc .chip.low{background:#fde0de;color:#9a1b12}' +
      '.kc .bar{height:10px;background:#eceff3;border-radius:6px;overflow:hidden;margin:3px 0 2px}.kc .bar i{display:block;height:100%;background:var(--brand,#0f6b53)}.kc .bar i.done{background:#17802f}.kc .bar i.warnbar{background:#c97a00}' +
      '.kc .small{font-size:13px;color:#555}.kc ul{margin:4px 0 4px 18px;padding:0}.kc li{margin:3px 0}.kc .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}' +
      '.kc input,.kc select{font:inherit;padding:8px;border:1px solid var(--line,#ccc);border-radius:9px;max-width:100%;min-width:0}.kc input.s{width:90px}.kc label{font-size:13px;color:#444;display:flex;flex-direction:column;gap:2px}' +
      '.kc .hold{display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid #eee}.kc .rk{border-left:4px solid var(--brand,#0f6b53);padding-left:10px;margin:10px 0}.kc .rk.neg{border-left-color:#b3261e}' +
      '.kc .warn{color:#8a4b00}.kc .err{color:#b3261e}.kc .split{background:#e4f3ee;border:1px solid #b5ddd0;border-radius:10px;padding:9px 11px;margin:8px 0;font-size:13.5px}' +
      '.kc details summary{cursor:pointer;font-weight:600;margin:6px 0;color:var(--brand,#0f6b53)}';
    document.head.appendChild(s);
  }

  function bar(label, have, goal, right, warnStyle) {
    var p = goal > 0 ? Math.min(100, have / goal * 100) : 0, done = goal > 0 && have >= goal;
    var cls = warnStyle ? 'warnbar' : (done ? 'done' : '');
    return '<div><div class="small"><b>' + esc(label) + '</b></div><div class="bar" role="progressbar" aria-valuenow="' + Math.round(p) + '" aria-valuemin="0" aria-valuemax="100"><i class="' + cls + '" style="width:' + p.toFixed(1) + '%"></i></div>' +
      '<div class="small">' + esc(inrs(have)) + ' of ' + esc(inrs(goal)) + ' (' + Math.round(p) + '%)' + (right ? ' - ' + esc(right) : '') + '</div></div>';
  }
  function ptsBar(label, have, goal, right, warnStyle) {
    var p = goal > 0 ? Math.min(100, have / goal * 100) : 0, done = goal > 0 && have >= goal;
    var cls = warnStyle ? 'warnbar' : (done ? 'done' : '');
    return '<div><div class="small"><b>' + esc(label) + '</b></div><div class="bar"><i class="' + cls + '" style="width:' + p.toFixed(1) + '%"></i></div>' +
      '<div class="small">' + esc(nf(have)) + ' of ' + esc(nf(goal)) + ' pts (' + Math.round(p) + '%)' + (right ? ' - ' + esc(right) : '') + '</div></div>';
  }
  function confChip(c) { return '<span class="chip ' + esc(c) + '">' + esc(c) + ' confidence</span>'; }
  function srcLinks(srcs) { return srcs.map(function (s) { return s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a>' + (s.docDate ? ' (' + esc(s.docDate) + ')' : '') : esc(s.title); }).join('; ') || 'no source recorded'; }
  function ruleLine(ad) {
    return '<ul>' + ad.rules.map(function (p) {
      return '<li><b>' + esc(p.label) + '</b>' + confChip(p.confidence) + '<div class="small">Source: ' + srcLinks(p.sources) + '</div></li>';
    }).join('') + '</ul>';
  }

  /* Point value status line plus one-tap redemption routes. Tapping a route approves that value. */
  function pvPicker(inst, withTitle) {
    var ad = inst.ad, cfg = inst.cfg, id = inst.instId, today = todayIso(), st = pvStatus(ad, cfg, today);
    if (st.state === 'fixed') return '';
    var routes = (ad.card.redemptionRoutes || []).filter(function (r) { return routeValid(r, today); });
    var rg = pvRange(ad.card.redemptionRoutes, today), h = '';
    if (withTitle) h += '<div><b>' + esc(inst.label) + '</b></div>';
    if (st.state === 'approved') h += '<div class="small"><span class="rev">Point value approved</span> Rs ' + esc(nf(st.value, 2)) + ' per point (' + esc(((ad.card.redemptionRoutes || []).filter(function (r) { return r.id === st.routeId; })[0] || {}).label || 'route') + ', ' + esc(st.at) + ')</div>';
    else if (st.state === 'custom') h += '<div class="small"><span class="rev">Custom value</span> Rs ' + esc(nf(st.value, 2)) + ' per point, typed by you.</div>';
    else if (st.state === 'default') h += '<div class="small"><span class="draft">Default value</span> No redemption routes on file for this card.</div>';
    else h += '<div class="small"><span class="draft">' + (st.state === 'stale' ? 'RE-APPROVE point value' : 'UNAPPROVED point value') + '</span> Ranked at the high end' + (rg ? ' (Rs ' + esc(nf(rg.hi, 2)) + ' per point); range Rs ' + esc(nf(rg.lo, 2)) + ' to Rs ' + esc(nf(rg.hi, 2)) : '') + '. ' + (st.state === 'stale' ? 'Rules or routes changed, the route ended, or the approval is over 180 days old.' : 'Tap how you usually redeem to approve it.') + '</div>';
    if (routes.length) {
      h += '<div class="row">' + routes.map(function (r) {
        var on = st.state === 'approved' && st.routeId === r.id;
        return '<button class="btn small' + (on ? ' primary' : '') + '" type="button" data-route="' + esc(r.id) + '" onclick="CardsUI.approvePv(\'' + esc(id) + '\',\'' + esc(r.id) + '\')">' + esc(r.label) + ' Rs ' + esc(nf(r.rs, 2)) + '</button>';
      }).join('') + '</div><div class="small">Route values are proposed and not yet checked against the bank pages. Send the figures you find so they can be corrected.</div>';
    }
    return h;
  }

  function cardPanel(inst) {
    var ad = inst.ad, cfg = inst.cfg, id = inst.instId, copiesCount = inst.copiesCount;
    var st = stateOf(ad, cfg, id, copiesCount), p = st.prog, c = st.card, today = todayIso();
    var now = assumptionsFor(ad, cfg, st, copiesCount), ms = methodsList(), chosen = chosenMethod(ad, cfg, copiesCount);
    var isExtra = id !== ad.id;
    var badge = cfg.reviewed ? '<span class="rev">Reviewed ' + esc(cfg.reviewedAt || '') + '</span>' : '<span class="draft">DRAFT - not verified</span>';

    var h = '<div class="box" data-card="' + esc(id) + '" data-kb="' + esc(ad.id) + '">';
    h += '<div class="row" style="justify-content:space-between;margin:0"><div><b>' + esc(inst.label) + '</b> ' + badge + '</div>' +
      (isExtra ? '<button class="lnk" onclick="CardsUI.removeCopy(\'' + esc(id) + '\')">Remove copy</button>' : '<button class="lnk" onclick="CardsUI.addCopy(\'' + esc(ad.id) + '\')">+ Add 2nd copy</button>') + '</div>';
    h += '<div class="small">' + esc(ad.issuer) + ' - ' + (c.earnType === 'cashback' ? 'cashback' : 'reward points at Rs ' + nf(c.pointValue, 2) + '/pt' + (c.pvPending ? ' (unapproved, high end)' : c.pvState === 'approved' ? ' (approved)' : c.pvState === 'custom' ? ' (your value)' : '')) + ' - ' + st.rows.length + ' Kharcha entries matched' + (chosen ? ' (' + esc(chosen) + ')' : '') + '</div>';

    // Clean daily progress view first
    h += '<h3>Progress (' + esc(p.cycleStart) + ' to ' + esc(p.cycleEnd) + ')</h3>';
    if (ad.id === 'hdfc-bizblack-metal' && !cfg.statementDay) h += '<div class="small warn" data-k="stmtwarn">Set your statement day in Card settings: the 21 Dec 2026 BizBlack changes follow your billing cycle start.</div>';
    h += '<ul><li>Spend that earns this cycle: <b data-k="cycle">' + esc(inrs(p.cycleSpend)) + '</b></li>' +
      '<li>' + (c.earnType === 'cashback' ? 'Cashback' : 'Points') + ' this cycle: <b data-k="pts">' + esc(c.earnType === 'cashback' ? inrs(p.cyclePts) : nf(p.cyclePts)) + '</b></li>' +
      '<li>This quarter (' + esc(p.quarterKey) + '): <b data-k="quarter">' + esc(inrs(p.quarterSpend)) + '</b></li>' +
      '<li>This card year (from ' + esc(p.yearStart) + '): <b data-k="year">' + esc(inrs(p.yearSpend)) + '</b></li></ul>';

    if (c.waiverSpend > 0 && c.annualFee > 0) {
      h += bar('Fee waiver (fee ' + inrs(c.annualFee) + ') - spend this card year', p.yearSpend, c.waiverSpend, p.yearSpend >= c.waiverSpend ? 'waiver target reached' : inrs(c.waiverSpend - p.yearSpend) + ' to go');
    } else if (c.annualFee > 0) {
      h += '<div class="small">Annual fee ' + esc(inrs(c.annualFee)) + '. ' + esc(ad.card.waiverNote || 'No spend-based waiver is recorded.') + '</div>';
    } else if (c.annualFee === 0) {
      h += '<div class="small">No annual fee.</div>';
    }

    c.milestones.forEach(function (m) {
      var sp = m.period === 'quarter' ? p.quarterSpend : m.period === 'year' ? p.yearSpend : p.cycleSpend;
      h += bar(m.name + ' (' + m.period + ')', sp, m.target, sp >= m.target ? 'reached' : inrs(m.target - sp) + ' to go') +
        '<div class="small">Pro rata: each rupee counts towards ' + esc(nf(m.points)) + ' points (about ' + esc(inrs(m.value)) + '). Real only if you reach ' + esc(inrs(m.target)) + ' in the ' + esc(m.period) + '. Today: ' + esc(inrs(Math.min(sp, m.target) / m.target * m.value)) + ' pro rata.</div>';
    });

    c.rules.forEach(function (r) {
      if (r.req) return;
      if (num(r.minCycle) > 0) {
        var cut = nonTaxUnlockDateOf(c, r), nonTax = !!(cut && p.cycleStart >= cut);
        var qSp = nonTax ? p.cycleNonTax : p.cycleSpend;
        h += bar('"' + r.name + '" threshold' + (nonTax ? ' (non-tax retail only)' : ' this cycle'), qSp, r.minCycle, qSp >= r.minCycle ? 'unlocked' : inrs(r.minCycle - qSp) + ' to unlock');
      }
      if (r.cap && r.cap.amount > 0) {
        var used = st.U['cap|' + r.id + '|' + r.cap.period + '|' + periodKey(c, r.cap.period, today)] || 0;
        if (r.cap.kind === 'bonus') h += ptsBar('Cap for "' + r.name + '" (' + r.cap.period + ')', used, r.cap.amount, used >= r.cap.amount ? 'cap reached' : nf(r.cap.amount - used) + ' pts left', used >= r.cap.amount);
        else h += bar('Cap for "' + r.name + '" (' + r.cap.period + ')', used, r.cap.amount, '');
      }
    });
    if (c.cycleCapPoints > 0) h += ptsBar('Points ceiling this cycle', p.cyclePts, c.cycleCapPoints, '');

    // Redemption Liquidity Runway Meter
    if (c.earnType !== 'cashback' && c.redeemCap > 0) {
      var runway = c.accruedPts / c.redeemCap;
      var warnLiq = runway > 4.0;
      h += ptsBar('Redemption queue (balance ' + nf(c.accruedPts) + ' pts vs ' + nf(c.redeemCap) + '/mo cap)', c.accruedPts, c.redeemCap * 4,
        nf(runway, 1) + ' months to redeem' + (warnLiq ? ' - LIQUIDITY ALERT (>4 mos)' : ''), warnLiq);
    }

    // Collapsible setup drawer (stays open if card needs linking)
    var needLink = !chosen && (copiesCount > 1 || st.rows.length === 0);
    var setOpen = UI.openSet[id] != null ? UI.openSet[id] : needLink;
    h += '<details' + (setOpen ? ' open' : '') + ' ontoggle="CardsUI.togSet(\'' + esc(id) + '\',this.open)"><summary>Card settings &amp; balances</summary>';
    h += '<div class="row">' +
      '<label>Card name<input value="' + esc(inst.label) + '" onchange="CardsUI.set(\'' + esc(id) + '\',\'label\',this.value)" style="width:170px"></label>' +
      '<label>Kharcha payment method<select onchange="CardsUI.set(\'' + esc(id) + '\',\'method\',this.value)"><option value=""' + (chosen ? '' : ' selected') + '>(none)</option>' +
      ms.map(function (m) { return '<option value="' + esc(m.n) + '"' + (m.n === chosen ? ' selected' : '') + '>' + esc(m.n) + '</option>'; }).join('') + '</select></label>' +
      '<label>Statement day<input class="s" type="number" min="1" max="31" inputmode="numeric" value="' + esc(cfg.statementDay || '') + '" placeholder="1" onchange="CardsUI.set(\'' + esc(id) + '\',\'statementDay\',this.value)"></label>' +
      '<label>Card year starts<select onchange="CardsUI.set(\'' + esc(id) + '\',\'renewalMonth\',this.value)"><option value="">(Jan assumed)</option>' + MONTHS.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (Number(cfg.renewalMonth) === i + 1 ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
      '<label>' + (c.earnType === 'cashback' ? 'Value of 1 reward' : 'Rs per point') + '<input class="s" type="number" step="0.05" min="0" inputmode="decimal" value="' + esc(cfg.pointValue != null ? cfg.pointValue : '') + '" placeholder="' + esc(c.pointValue) + '" onchange="CardsUI.set(\'' + esc(id) + '\',\'pointValue\',this.value)"></label>';
    if (c.earnType !== 'cashback') {
      h += '<label>Accrued points pool<input class="s" type="number" min="0" step="1000" inputmode="numeric" value="' + esc(cfg.accruedPts || '') + '" placeholder="0" onchange="CardsUI.set(\'' + esc(id) + '\',\'accruedPts\',this.value)"></label>' +
        '<label>Monthly redeem cap<input class="s" type="number" min="0" step="5000" inputmode="numeric" value="' + esc(cfg.redeemCap != null ? cfg.redeemCap : '') + '" placeholder="' + esc(defaultRedeemCapFor(ad)) + '" onchange="CardsUI.set(\'' + esc(id) + '\',\'redeemCap\',this.value)"></label>';
    }
    h += '</div>';
    h += '<div data-pv="' + esc(id) + '">' + pvPicker(inst, false) + '</div>';
    h += '<div class="row"><button class="btn small" type="button" onclick="CardsUI.toggleReviewed(\'' + esc(id) + '\')">' + (cfg.reviewed ? 'Mark back as DRAFT' : 'Mark rules reviewed by me') + '</button></div>';
    h += '</details>';

    // Missing & assumed (collapsed once reviewed unless something is missing)
    var missBody = '<ul>' + now.missing.map(function (m) { return '<li class="warn"><b>Missing:</b> ' + esc(m) + '</li>'; }).join('') +
      now.assumptions.map(function (m) { return '<li><b>Assumed:</b> ' + esc(m) + '</li>'; }).join('') +
      ad.notModelled.map(function (m) { return '<li><b>Not modelled:</b> ' + esc(m) + '</li>'; }).join('') + '</ul>';
    if (cfg.reviewed && !now.missing.length) h += '<details><summary>Assumptions &amp; not modelled</summary>' + missBody + '</details>';
    else h += '<h3>What is missing, and what we assumed</h3>' + missBody;

    h += '<details' + (UI.open[id] ? ' open' : '') + ' ontoggle="CardsUI.tog(\'' + esc(id) + '\',this.open)"><summary>Rules, sources and confidence</summary>' + ruleLine(ad) +
      '<div class="small"><b>All recorded facts</b></div><ul>' + ad.facts.map(function (f) {
        return '<li><b>' + esc(f.field) + ':</b> ' + esc(f.value) + confChip(f.confidence) + (f.needsHuman ? '<span class="chip low">needs human check</span>' : '') + (f.effectiveFrom ? '<span class="chip">from ' + esc(f.effectiveFrom) + '</span>' : '') + '<div class="small">Source: ' + srcLinks(f.sources) + (f.note ? ' - ' + esc(f.note) : '') + '</div></li>';
      }).join('') + '</ul>' + (ad.openQuestions.length ? '<div class="small"><b>Open questions</b></div><ul>' + ad.openQuestions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') + '</details></div>';
    return h;
  }

  function advisorHtml(data, insts) {
    var a = UI.adv, cats = categoriesList(), hasMerch = insts.some(function (it) { return it.ad.card.rules.some(function (r) { return r.req; }); });
    var defFee = defaultFeeForCat(catId(a.cat));
    var feeVal = a.feePct !== '' ? a.feePct : String(defFee);
    var h = '<div class="box" id="kcAdvisor"><h3 style="margin-top:0">Which card for this payment?</h3><div class="row">' +
      '<label>Amount (Rs)<input id="kcAmt" type="number" inputmode="decimal" min="0" value="' + esc(a.amount) + '" onchange="CardsUI.adv(\'amount\',this.value)" style="width:115px"></label>' +
      '<label>Category<select id="kcCat" onchange="CardsUI.advCat(this.value)">' + cats.map(function (c) { return '<option' + (c === a.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Gateway fee (%)<input id="kcFee" type="number" inputmode="decimal" min="0" max="15" step="0.05" value="' + esc(feeVal) + '" onchange="CardsUI.adv(\'feePct\',this.value)" style="width:88px"></label>' +
      (hasMerch ? '<label>Special merchant<select id="kcMerch" onchange="CardsUI.adv(\'merchant\',this.value)"><option value="">None</option><option value="amazon"' + (a.merchant === 'amazon' ? ' selected' : '') + '>Amazon.in (personal)</option><option value="partner"' + (a.merchant === 'partner' ? ' selected' : '') + '>Amazon Pay partner brand</option></select></label>' : '') +
      '</div>' + (hasMerch ? '<div class="row"><label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" ' + (data.prime ? 'checked' : '') + ' onchange="CardsUI.prime(this.checked)"> I am an Amazon Prime member (assumed yes)</label></div>' : '') +
      '<button class="btn primary" id="kcGo" onclick="CardsUI.rank()">Compare cards</button>';

    if (!insts.length) h += '<p class="small">Pick at least one card above first.</p>';
    if (UI.advOut) {
      var o = UI.advOut;
      if (o.error) h += '<p class="err">' + esc(o.error) + '</p>';
      else {
        h += '<p class="small">For ' + esc(inrs(o.amount)) + ' on ' + esc(o.catName) + ' (counted as "' + esc(o.cat) + '"' + (o.feePct > 0 ? ', fee ' + nf(o.feePct, 2) + '%' : '') + '). Based on your spend so far this cycle.</p>';
        if (o.split) {
          h += '<div class="split" id="kcSplit"><b>Split to earn ~' + esc(inrs(o.split.gain)) + ' more (total net ' + esc(inrs(o.split.splitNet)) + '):</b><ul>' +
            o.split.legs.map(function (l) {
              return '<li><b>' + esc(l.label) + ':</b> ' + esc(inrs(l.amount)) + ' -> ~' + esc(inrs(l.net)) + ' (' + esc(nf(l.yieldPct, 2)) + '%' + (l.overflow ? ', overflow base' : '') + ')</li>';
            }).join('') + '</ul></div>';
        }
        h += '<div id="kcRank">';
        o.rows.forEach(function (r, i) {
          var neg = !r.res.excluded && r.res.net < 0;
          var badge = r.cfg.reviewed ? '<span class="rev">Reviewed</span>' : '<span class="draft">DRAFT</span>';
          h += '<div class="rk' + (neg ? ' neg' : '') + '" data-rank="' + (i + 1) + '" data-card="' + esc(r.instId) + '"><div><b>' + (i + 1) + '. ' + esc(r.label) + '</b> ' + badge + (r.res.pvPending ? ' <span class="draft">Unapproved value</span>' : '') + (r.res.liquidityWarn ? ' <span class="chip medium">' + nf(r.res.runwayMonths, 1) + ' mo queue</span>' : '') + '</div>' +
            '<div><b class="' + (neg ? 'err' : '') + '">' + (r.res.excluded ? 'No reward' + (r.res.feeAmt > 0 ? ' (-' + esc(inrs(r.res.feeAmt)) + ' fee)' : '') : (r.res.pvPending ? '~' + esc(inrs(r.res.netLow)) + ' to ' + esc(inrs(r.res.net)) + ' (high end ranked, ' + esc(nf(r.res.yieldPct, 2)) + '% at high)' : (r.res.net >= 0 ? '~' : '') + esc(inrs(r.res.net)) + ' (' + esc(nf(r.res.yieldPct, 2)) + '% net)')) + '</b></div>' +
            '<ul>' + r.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
            '<div class="small">Rules used: ' + (r.res.used.length ? r.res.used.map(function (u) { var p = r.ad.rules.filter(function (x) { return x.ruleId === u.rule.id; })[0]; return esc(u.rule.name) + (p ? ' [' + esc(p.confidence) + ' confidence]' : ''); }).join('; ') : 'base earn only') + '</div></div>';
        });
        h += '</div>';
      }
    }
    return h + '</div>';
  }

  function renderHTML() {
    css();
    var data = load(), kb = window.CARD_KB || [], insts = heldInstances(data);
    var allRev = insts.length > 0 && insts.every(function (it) { return !!it.cfg.reviewed; });
    var h = '<div class="kc"><h2>Cards ' + (allRev ? '<span class="rev">Reviewed</span>' : '<span class="draft">DRAFT - not verified</span>') + '</h2>' +
      '<p class="small">Card rules come from public bank pages and may change. Check each card\'s sources and mark it reviewed once confirmed.</p>' + (UI.err ? '<p class="err">' + esc(UI.err) + '</p>' : '');
    h += '<div class="box"><h3 style="margin-top:0">Cards you hold</h3>' + kb.map(function (ad) {
      var has = !!data.held[ad.id];
      var cnt = insts.filter(function (it) { return it.kbId === ad.id; }).length;
      return '<div class="hold"><input type="checkbox" id="hold_' + esc(ad.id) + '" ' + (has ? 'checked' : '') + ' onchange="CardsUI.hold(\'' + esc(ad.id) + '\',this.checked)"><label for="hold_' + esc(ad.id) + '" style="flex:1"><b>' + esc(ad.name) + '</b><span class="small">' + esc(ad.issuer) + (cnt > 1 ? ' (' + cnt + ' copies)' : '') + '</span></label>' +
        (has ? '<button class="btn small" type="button" onclick="CardsUI.addCopy(\'' + esc(ad.id) + '\')">+ 2nd</button>' : '') + '</div>';
    }).join('') + '</div>';
    var pend = insts.filter(function (it) { var s0 = pvStatus(it.ad, it.cfg, todayIso()).state; return s0 === 'pending' || s0 === 'stale'; });
    if (pend.length) {
      h += '<div class="box" id="kcPvBanner" style="border-color:#e6c36a;background:#fffaf0"><h3 style="margin-top:0">Approve point values (' + pend.length + ')</h3>' +
        '<p class="small">Until you approve, these cards are ranked at the high end of what a point can be worth, and every result shows a range. Tap how you redeem, once per card.</p>' +
        pend.map(function (it) { return '<div style="margin:8px 0" data-pvb="' + esc(it.instId) + '">' + pvPicker(it, true) + '</div>'; }).join('') + '</div>';
    }
    h += advisorHtml(data, insts);
    insts.forEach(function (it) { h += cardPanel(it); });
    return h + '</div>';
  }

  function redraw() {
    if (K && K.rerender) { K.rerender(); return; }
    var v = document.getElementById('view'); if (v) v.innerHTML = renderHTML();
  }

  window.CardsUI = {
    hold: function (id, on) {
      var d = load();
      if (on) d.held[id] = d.held[id] || { kbId: id };
      else {
        delete d.held[id];
        Object.keys(d.held).forEach(function (k) { if (kbIdOf(k, d.held[k]) === id) delete d.held[k]; });
      }
      save(d); UI.advOut = null; redraw();
    },
    addCopy: function (kbId) {
      var d = load(), ad = kbById(kbId); if (!ad) return;
      var n = 2; while (d.held[kbId + '__' + n]) n++;
      var id = kbId + '__' + n;
      d.held[id] = { kbId: kbId, label: ad.name + ' #' + n, method: '' };
      UI.openSet[id] = true;
      save(d); UI.advOut = null; redraw();
    },
    removeCopy: function (instId) {
      var d = load(); delete d.held[instId];
      save(d); UI.advOut = null; redraw();
    },
    set: function (id, f, v) {
      var d = load(), c = d.held[id] || (d.held[id] = { kbId: kbIdOf(id) });
      if (f === 'method' || f === 'label') c[f] = String(v || '').trim();
      else if (v === '' || v == null) delete c[f];
      else c[f] = num(v);
      save(d); UI.advOut = null; redraw();
    },
    approvePv: function (id, routeId) {
      var d = load(), c = d.held[id]; if (!c) return;
      var ad = kbById(kbIdOf(id, c)); if (!ad) return;
      var rt = (ad.card.redemptionRoutes || []).filter(function (r) { return r.id === routeId; })[0];
      if (!rt) return;
      c.pvApproval = { status: 'approved', routeId: routeId, value: rt.rs, approvedAt: todayIso(), kbHash: ad.card.kbHash };
      delete c.pointValue; // an approved route replaces any typed value
      save(d); UI.advOut = null; redraw();
    },
    toggleReviewed: function (id) {
      var d = load(), c = d.held[id]; if (!c) return;
      c.reviewed = !c.reviewed;
      c.reviewedAt = c.reviewed ? todayIso() : '';
      save(d); redraw();
    },
    prime: function (on) { var d = load(); d.prime = !!on; save(d); UI.advOut = null; },
    adv: function (f, v) { UI.adv[f] = v; },
    advCat: function (v) { UI.adv.cat = v; UI.adv.feePct = String(defaultFeeForCat(catId(v))); redraw(); },
    merchant: function (id) {
      var x = (window.MERCHANT_ROUTES || []).filter(function (r) { return r.id === id; })[0];
      if (!x || !K || !K.patchForm) return;
      // Preserve existing note text instead of overwriting what user already wrote
      var cur = String((K.getForm ? K.getForm().note : '') || '').trim();
      var all = window.MERCHANT_ROUTES || [], low = function (t) { return String(t).toLowerCase(); };
      // remove a merchant label this chip added earlier ("team lunch (Swiggy)" -> "team lunch") so switching never stacks labels
      all.forEach(function (r) { var tail = ' (' + r.label + ')'; if (low(cur).slice(-tail.length) === low(tail)) cur = cur.slice(0, cur.length - tail.length).trim(); });
      var onlyLabel = all.some(function (r) { return low(cur) === low(r.label); });
      var note = (!cur || onlyLabel) ? x.label : (low(cur).indexOf(low(x.label)) >= 0 ? cur : cur + ' (' + x.label + ')');
      K.patchForm({ note: note, category: x.cat });
    },
    tog: function (id, open) { UI.open[id] = open; },
    togSet: function (id, open) { UI.openSet[id] = open; },
    rank: function () {
      var d = load(), amt = num(UI.adv.amount), insts = heldInstances(d);
      if (!(amt > 0)) { UI.advOut = { error: 'Enter an amount above zero.' }; redraw(); return; }
      if (!insts.length) { UI.advOut = { error: 'Pick the cards you hold first.' }; redraw(); return; }
      var cat = catId(UI.adv.cat);
      var feePct = UI.adv.feePct !== '' ? Math.max(0, num(UI.adv.feePct)) : defaultFeeForCat(cat);
      var items = insts.map(function (it) {
        var st = stateOf(it.ad, it.cfg, it.instId, it.copiesCount);
        return { instId: it.instId, ad: it.ad, cfg: it.cfg, U: st.U };
      });
      var ctx = { merchant: UI.adv.merchant, prime: d.prime };
      var opts = { feePct: feePct };
      var rows = rank(items, amt, todayIso(), cat, ctx, opts);
      var split = splitAdvice(items, rows, amt, todayIso(), cat, ctx, opts);
      UI.advOut = { amount: amt, catName: UI.adv.cat, cat: cat, feePct: feePct, rows: rows, split: split };
      redraw();
    }
  };

  /* ======================= Merchant Routes & Live Add / Draft Hints ======================= */
  function isWeekend(iso0) { var d = new Date(iso0 + 'T12:00:00'); return d.getDay() === 0 || d.getDay() === 6; }
  function merchantFor(form) {
    var t = String((form && form.note) || ''), R = window.MERCHANT_ROUTES || [];
    for (var i = 0; i < R.length; i++) if (R[i].match.test(t)) return R[i];
    return null;
  }

  function routeValue(r, inst, st, amt, d, today) {
    var v = routeValue0(r, inst, st, amt, d, today);
    if (r.kind !== 'cashback' && toEngine(inst.ad, inst.cfg, { prime: d.prime }, inst.instId).pvPending) v.txt += ' [unapproved point value, high end]';
    return v;
  }
  function routeValue0(r, inst, st, amt, d, today) {
    var card = toEngine(inst.ad, inst.cfg, { prime: d.prime }, inst.instId);
    var feePct = num(r.feePct), feeAmt = amt * feePct / 100;
    var discPct = num(r.discPct), discCap = num(r.discCap);
    var capAmt = num(r.brandCap) > 0 ? Math.min(amt, num(r.brandCap)) : amt;
    var ovAmt = Math.max(0, amt - capAmt);
    var discAmt = discPct > 0 ? Math.min(capAmt * discPct / 100, discCap > 0 ? discCap : Infinity) : 0;

    if (r.kind === 'direct') {
      var res = evaluate(card, st.U, today, amt, 'online', { feePct: feePct });
      return { pts: res.points, val: res.net, pct: res.yieldPct, warn: res.liquidityWarn ? 'liquidity' : '', txt: '~' + nf(res.points) + ' pts (net ' + inrs(res.net) + ', ' + nf(res.yieldPct, 2) + '%)' };
    }
    if (r.kind === 'cashback') {
      var pct = (r.reqPrime && !d.prime) ? 3 : r.pct;
      var cb = amt * pct / 100 - feeAmt;
      return { pts: 0, val: cb, pct: amt ? cb / amt * 100 : 0, txt: pct + '% back (' + inrs(cb) + ')' };
    }
    if (r.kind === 'instadeals') {
      // 0% fee, upfront 1% discount + 1X base points on capped amount
      var charged = (capAmt - discAmt) + ovAmt;
      var basePts = card.baseRate * charged / 100;
      var val = basePts * card.pointValue + discAmt - feeAmt;
      var extraNote = ovAmt > 0 ? ' (only first ' + inrs(capAmt) + ' gets Insta Deals cap)' : '';
      return { pts: basePts, val: val, pct: amt ? val / amt * 100 : 0, txt: '~' + nf(basePts) + ' pts + ' + inrs(discAmt) + ' off (net ' + inrs(val) + ', ' + nf(amt ? val / amt * 100 : 0, 2) + '%)' + extraNote };
    }
    // kind === 'points': base + accelerated bonus, respecting brandCap, voucher sub-cap, or BizBlack shared 7,500 cap
    var billed = capAmt + (capAmt * feePct / 100);
    var basePts2 = card.baseRate * (amt + feeAmt) / 100;
    var extraMult = Math.max(0, (r.mult || 1) - 1);
    var rawBonus = card.baseRate * billed / 100 * extraMult;
    var capNote = '';
    if (r.usesVoucherSubCap && card.voucherBonusCap > 0 && rawBonus > card.voucherBonusCap) {
      rawBonus = card.voucherBonusCap;
      capNote = ' (capped at ' + nf(card.voucherBonusCap) + ' bonus pts/mo)';
    }
    if (r.sharesBizCap) {
      // Check actual remaining 7,500 bonus RP on this BizBlack instance!
      var bizRule = (card.rules || [])[0];
      if (bizRule && bizRule.cap && bizRule.cap.amount > 0) {
        var bKey = 'cap|' + bizRule.id + '|' + bizRule.cap.period + '|' + periodKey(card, bizRule.cap.period, today);
        var remBiz = Math.max(0, bizRule.cap.amount - g(st.U, bKey));
        if (rawBonus > remBiz) {
          rawBonus = remBiz;
          capNote = remBiz > 0 ? ' (only ' + nf(remBiz) + ' bonus pts left in 7,500 cap)' : ' (7,500 BizBlack bonus cap full - 1X base only)';
        }
      }
    }
    var pts = basePts2 + rawBonus;
    var netVal = pts * card.pointValue + discAmt - feeAmt;
    var pct2 = amt ? netVal / amt * 100 : 0;
    var txt = '~' + nf(pts) + ' points (net ' + inrs(netVal) + ', ' + nf(pct2, 2) + '%' + (feeAmt > 0 ? ' after ' + inrs(feeAmt) + ' fee' : '') + (discAmt > 0 ? ' incl ' + inrs(discAmt) + ' off' : '') + ' at Rs ' + nf(card.pointValue, 2) + '/pt)' + capNote;
    return { pts: pts, val: netVal, pct: pct2, txt: txt };
  }

  /* Value text for a ranked card: a range while the point value is unapproved. */
  function hintVal(res, feePct) {
    if (res.pvPending) return '~' + inrs(res.netLow) + ' to ' + inrs(res.net) + ', unapproved value, high end ranked';
    return '~' + inrs(res.net) + ', ' + nf(res.yieldPct, 2) + '%' + (feePct > 0 ? ' net after ' + nf(feePct, 2) + '% fee' : '');
  }
  function addHint(form) {
    var d = load(), insts = heldInstances(d);
    if (!insts.length) return '';
    var amt = num(form.amount), mer = merchantFor(form), h = '', today = form.date || todayIso();
    var R = window.MERCHANT_ROUTES || [];
    var quickCats = { 'Transport': 1, 'Dining & delivery': 1, 'Groceries': 1, 'Shopping': 1, 'Travel': 1 };
    if (quickCats[form.category]) {
      var mChips = R.filter(function (x) { return x.cat === form.category; });
      if (mChips.length) {
        h += '<div class="small" style="margin:6px 0">Where? ' + mChips.map(function (x) {
          return '<button class="chip" style="min-height:36px;padding:6px 11px;font-size:13px" type="button" onclick="CardsUI.merchant(\'' + esc(x.id) + '\')">' + esc(x.label) + '</button>';
        }).join(' ') + '</div>';
      }
    }
    if (!(amt > 0) || !form.category) return h;

    var cat = catId(form.category), feePct = defaultFeeForCat(cat);
    var items = insts.map(function (it) {
      var st = stateOf(it.ad, it.cfg, it.instId, it.copiesCount);
      return { instId: it.instId, ad: it.ad, cfg: it.cfg, U: st.U, st: st };
    });
    var rows = rank(items, amt, today, cat, { prime: d.prime }, { feePct: feePct });
    var best = rows[0];
    if (!best || rows.every(function (r) { return r.res.excluded; })) {
      return h + '<div class="note">No card earns rewards on this kind of spend (draft rules).</div>';
    }
    var mine = rows.filter(function (r) { return chosenMethod(r.ad, r.cfg, 1) === form.method || (r.cfg.method && r.cfg.method === form.method); })[0];
    var split = amt >= 20000 ? splitAdvice(items, rows, amt, today, cat, { prime: d.prime }, { feePct: feePct }) : null;

    h += '<div class="note" id="kcHint"><b>Best card for a direct card payment: ' + esc(best.label) + '</b> (' + esc(hintVal(best.res, feePct)) + ')' + (best.res.pvPending ? ' <span class="draft">Unapproved value</span>' : '');
    if (best.lines && best.lines[0]) h += '<br><span class="small">' + esc(best.lines[0]) + '</span>';
    if (mine && mine !== best && best.res.net > mine.res.net + 1) h += '<br><span class="small">You picked ' + esc(mine.label) + ': about ' + esc(inrs(best.res.net - mine.res.net)) + ' less.</span>';
    if (rows[1] && !rows[1].res.excluded) h += '<br><span class="small">Next: ' + esc(rows[1].label) + ' ' + esc(rows[1].res.pvPending ? '~' + inrs(rows[1].res.netLow) + ' to ' + inrs(rows[1].res.net) : '~' + inrs(rows[1].res.net)) + '</span>';
    if (split) h += '<br><span class="small"><b>Tip - split across cards for +' + esc(inrs(split.gain)) + ':</b> ' + split.legs.map(function (l) { return esc(l.label) + ' ' + esc(inrs(l.amount)); }).join(' + ') + '</span>';
    if (best.res.liquidityWarn) h += '<br><span class="small" style="color:#8a4b00">Liquidity alert: ' + esc(best.label) + ' has a ' + nf(best.res.runwayMonths, 1) + '-month redemption queue.</span>';
    h += ' <span class="small">- ' + (best.cfg.reviewed ? 'reviewed' : 'draft rules') + '</span></div>';

    if (mer) {
      var opts = [];
      mer.routes.forEach(function (r) {
        var matching = insts.filter(function (it) { return it.kbId === r.card; });
        matching.forEach(function (inst) {
          if (r.till && r.till < today) return;
          var st = stateOf(inst.ad, inst.cfg, inst.instId, inst.copiesCount);
          var v = routeValue(r, inst, st, amt, d, today);
          var direct = rows.filter(function (x) { return x.instId === inst.instId; })[0];
          opts.push({ r: r, inst: inst, v: v, gain: v.val - (direct ? direct.res.net : 0) });
        });
      });
      opts.sort(function (a, b) { return b.v.val - a.v.val; });
      h += '<div class="note" id="kcRoutes"><b>Ways to pay ' + esc(mer.label) + ' for more</b>';
      if (mer.warn) h += '<div class="small" style="color:#8a4b00;margin-top:4px"><b>Note:</b> ' + esc(mer.warn) + '</div>';
      if (!opts.length) h += '<br><span class="small">No better route confirmed for the cards you hold. A direct payment earns the normal rate shown above.</span>';
      opts.forEach(function (o) {
        h += '<div style="margin-top:6px"><b>' + esc(o.inst.label) + '</b>: ' + esc(o.v.txt) + (o.gain > 1 ? ', about ' + esc(inrs(o.gain)) + ' more than paying this card directly' : '') +
          '<br><span class="small">' + esc(o.r.via) + (o.r.till ? ' (offer valid till ' + esc(o.r.till) + ')' : '') + ' [' + esc(o.r.conf) + ' confidence]</span></div>';
      });
      if (opts.some(function (o) { return o.r.kind === 'points'; })) {
        h += '<div class="small" style="margin-top:6px">HDFC quotes bigger savings percentages because they count 1 point as Rs 1, which is only true for travel redemption. SmartBuy monthly caps and voucher limits apply.</div>';
      }
      if (mer.type === 'dining' && isWeekend(today) && insts.some(function (it) { return it.kbId === 'hdfc-diners-black-metal'; })) {
        var dit = insts.filter(function (it) { return it.kbId === 'hdfc-diners-black-metal'; })[0];
        var dc = toEngine(dit.ad, dit.cfg, { prime: d.prime }, dit.instId);
        var extra = Math.min(1000, dc.baseRate * amt / 100);
        h += '<div class="small" style="margin-top:6px">Weekend: Diners Black Metal gives 2X at standalone restaurants (up to 1,000 extra points a day), about ' + esc(nf(extra)) + ' extra points here (' + esc(inrs(extra * dc.pointValue)) + '). Applies only at standalone restaurants.</div>';
      }
      if (mer.unknown && mer.unknown.length) h += '<div class="small" style="margin-top:6px">Not confirmed: ' + mer.unknown.map(esc).join(' ') + '</div>';
      h += '</div>';
    }
    return h;
  }

  /* Compact 1-line card tip for "Type or say it" confirmation drafts (used by index.html Chunk 3). */
  function draftHint(draft) {
    var d = load(), insts = heldInstances(d), amt = num(draft && draft.amount);
    if (!insts.length || !(amt > 0) || !draft.category) return '';
    var cat = catId(draft.category), today = draft.date || todayIso(), feePct = defaultFeeForCat(cat);
    var items = insts.map(function (it) {
      var st = stateOf(it.ad, it.cfg, it.instId, it.copiesCount);
      return { instId: it.instId, ad: it.ad, cfg: it.cfg, U: st.U };
    });
    var rows = rank(items, amt, today, cat, { prime: d.prime }, { feePct: feePct });
    var best = rows[0];
    if (!best || best.res.excluded) return '';
    var mer = merchantFor(draft);
    var msg = 'Card tip: ' + best.label + ' earns ' + (best.res.pvPending ? '~' + inrs(best.res.netLow) + ' to ' + inrs(best.res.net) + ' (unapproved value)' : '~' + inrs(best.res.net) + ' (' + nf(best.res.yieldPct, 2) + '%)');
    if (mer && mer.warn) msg += ' | ' + mer.warn;
    return '<div class="note" style="margin-top:6px;padding:6px 9px;font-size:12.5px">' + esc(msg) + '</div>';
  }

  window.CardsModule = {
    render: renderHTML,
    stateOf: stateOf,
    pvStatus: pvStatus,
    load: load,
    hint: addHint,
    draftHint: draftHint,
    adapt: function (id, today) {
      var r = window.CardKB.raw.cards.filter(function (c) { return c.id === id; })[0];
      return window.CardKB.adapt(r, today);
    }
  };
  if (window.Kharcha && window.Kharcha.registerAddHint) window.Kharcha.registerAddHint(addHint);

  /* ======================= Register Module ======================= */
  var mod = { id: 'cards', label: 'Cards', icon: '\uD83D\uDCB3', render: function (k) { K = k; return renderHTML(); },
    // The core tells modules when a payment method is renamed, so each held card keeps pointing at it.
    onListRename: function (kind, ren) {
      if (kind !== 'methods' || !ren) return;
      var d = load(), changed = false;
      Object.keys(d.held).forEach(function (id) { var m = d.held[id] && d.held[id].method; if (m && ren[m]) { d.held[id].method = ren[m]; changed = true; } });
      if (changed) save(d);
    } };
  if (window.Kharcha && window.Kharcha.registerModule) { K = window.Kharcha; window.Kharcha.registerModule(mod); }
  else if (window.console) console.warn('module-cards.js: window.Kharcha is not ready; load this script after the core script.');
})();
