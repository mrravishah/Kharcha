/* module-close.js - Kharcha "Books" host module (v1.3 Phase 3 Step 2).
   Plain script, zero external dependencies (optional lazy-loaded local pdf.js in ./vendor/),
   works offline, ASCII only.
   Provides:
     1. Host "Books" tab with subtab registry (window.KharchaBooks) so module-budget.js plugs in cleanly.
     2. Statement Check: CSV, pasted text, and lazy-loaded password-protected PDF parser
        (with isEvalSupported: false for CVE-2024-4367 mitigation, 15 MB / 60-page caps,
        and page progress), bank profiles, printed-total self-check, greedy 1-to-1 matching,
        duplicate flags, bank-charge/bill-payment classification, refund support, and 1-tap add.
     3. Points Check: thin wrapper into window.CardsCore.checkCyclePoints (no duplicated card math).
     4. Finance Pack: Business card reimbursement grouped by card, invoice refs/links,
        missing-invoice flags, formula-safe CSV, and printable report.
     5. Month Close & Secretary Flags: single-writer per-month storage (close-index,
        close-prep-YYYY-MM for preparer + flags, close-own-YYYY-MM for owner edits + resolvedFlags,
        close-YYYY-MM for owner approval snapshot), Open -> Prepared -> Approved & Closed workflow,
        secretary preparation-only Close view, snapshot drift alert, and beforeEntrySave hook. */
(function () {
  'use strict';

  var MAX_PDF_BYTES = 15 * 1024 * 1024;
  var MAX_PDF_PAGES = 60;
  var MAX_FLAGS_PER_MONTH = 100;
  var MAX_FLAG_NOTE_LEN = 200;

  var K = null;
  var SUBTABS = [];
  var UI = {
    sub: 'statement',
    month: '',
    // Statement reconciliation ephemeral state (NEVER persisted to localStorage or Sheet)
    stmt: {
      method: '',
      profile: 'auto',
      tolDays: 3,
      rawText: '',
      lastParsedText: '',
      fileName: '',
      pdfBusy: false,
      pdfProgress: '',
      pdfErr: '',
      parsed: null,
      match: null,
      bankCharges: {},   // lineId -> true
      ignored: {},       // lineId -> true
      deferred: {},      // entryId -> true
      addedLines: {},    // lineId -> entryId
      bankPts: '',
      ptsOut: null,
      overrideSelfCheck: false
    },
    // Inline dialog state (no browser alert/confirm/prompt)
    pwModal: null,
    invModal: null,
    addModal: null,
    closeConfirm: false,
    msg: ''
  };

  /* ======================= Basic Helpers (ASCII only) ======================= */
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var num = function (v) {
    var n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  var todayIso = function () {
    if (window.__closeToday) return window.__closeToday;
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  var ymOf = function (s) { return String(s || '').slice(0, 7); };
  var parseIso = function (s) {
    var p = String(s || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  };
  var isoOf = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var daysDiff = function (a, b) { return Math.abs(Math.round((parseIso(a) - parseIso(b)) / 86400000)); };
  var shiftYm = function (ym, delta) {
    var d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + delta, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MON_MAP = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  var ymLabel = function (ym) { return (MONTHS[Number(ym.slice(5)) - 1] || ym.slice(5)) + ' ' + ym.slice(0, 4); };
  var normScope = function (v) { return String(v || '').trim() === 'Business' ? 'Business' : 'Household'; };
  var inrs = function (n) {
    var v = Math.round(Number(n || 0) * 100) / 100;
    var neg = v < 0;
    v = Math.abs(v);
    var parts = v.toFixed(v % 1 === 0 ? 0 : 2).split('.');
    var s = parts[0], last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + 'Rs ' + last + (parts[1] ? '.' + parts[1] : '');
  };
  var nf = function (n, d) { return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 0 : d }); };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  var isSecretary = function () { return !!(K && K.state && K.state.role === 'secretary'); };
  var readId = function (el) {
    if (!el) return '';
    if (el.dataset && typeof el.dataset.id === 'string') return el.dataset.id;
    return String(el.getAttribute('data-id') || '');
  };
  var cleanDesc = function (s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  };

  function resetStmtFlags() {
    UI.stmt.bankCharges = {};
    UI.stmt.ignored = {};
    UI.stmt.deferred = {};
    UI.stmt.addedLines = {};
    UI.stmt.ptsOut = null;
    UI.stmt.overrideSelfCheck = false;
    UI.addModal = null;
  }

  function setPdfProgress(msg) {
    UI.stmt.pdfProgress = msg || '';
    var el = document.getElementById('kbPdfProg');
    if (el) el.textContent = UI.stmt.pdfProgress || 'Reading PDF on this phone...';
  }

  /* ======================= Single-Writer Per-Month Storage ======================= */
  function getMod(id, defVal) {
    try {
      var d = K && K.getModuleData ? K.getModuleData(id) : null;
      return d && typeof d === 'object' ? d : defVal;
    } catch (e) { return defVal; }
  }
  function setMod(id, obj) {
    try {
      if (K && K.setModuleData) K.setModuleData(id, obj);
    } catch (e) { UI.msg = 'Could not save module data: ' + e.message; }
  }
  function loadIndex() {
    var d = getMod('close-index', { v: 1, months: {} });
    d.months = d.months || {};
    return d;
  }
  function saveIndex(d) { setMod('close-index', d); }

  function emptyWorkRow() {
    return { v: 1, submittedAt: 0, submittedBy: '', note: '', reconciled: {}, invoices: {}, flags: {}, resolvedFlags: {} };
  }
  function normWorkRow(d) {
    d = d && typeof d === 'object' ? d : emptyWorkRow();
    d.v = 1;
    d.reconciled = d.reconciled && typeof d.reconciled === 'object' ? d.reconciled : {};
    d.invoices = d.invoices && typeof d.invoices === 'object' ? d.invoices : {};
    d.flags = d.flags && typeof d.flags === 'object' ? d.flags : {};
    d.resolvedFlags = d.resolvedFlags && typeof d.resolvedFlags === 'object' ? d.resolvedFlags : {};
    return d;
  }
  function loadPrep(ym) { return normWorkRow(getMod('close-prep-' + ym, null)); }
  function loadOwn(ym) { return normWorkRow(getMod('close-own-' + ym, null)); }

  function saveWorkRow(key, d) {
    if (JSON.stringify(d).length > 44000) {
      UI.msg = 'This month record is near the 45,000-character Sheet cell limit. Shorten notes or invoice links.';
      return false;
    }
    setMod(key, d);
    return true;
  }
  function loadMyWork(ym) { return isSecretary() ? loadPrep(ym) : loadOwn(ym); }
  function saveMyWork(ym, d) { return saveWorkRow((isSecretary() ? 'close-prep-' : 'close-own-') + ym, d); }

  function loadMergedPrep(ym) {
    var prep = loadPrep(ym), own = loadOwn(ym);
    var rec = {};
    Object.keys(prep.reconciled).forEach(function (c) { rec[c] = prep.reconciled[c]; });
    Object.keys(own.reconciled).forEach(function (c) {
      if (!rec[c] || (own.reconciled[c].at || 0) >= (rec[c].at || 0)) rec[c] = own.reconciled[c];
    });
    var inv = {};
    Object.keys(prep.invoices).forEach(function (id) { inv[id] = prep.invoices[id]; });
    Object.keys(own.invoices).forEach(function (id) {
      if (own.invoices[id] && own.invoices[id].cleared) delete inv[id];
      else inv[id] = own.invoices[id];
    });
    var subAt = Math.max(prep.submittedAt || 0, own.submittedAt || 0);
    var subBy = (own.submittedAt || 0) >= (prep.submittedAt || 0) && own.submittedAt ? own.submittedBy : prep.submittedBy;
    return {
      v: 1,
      submittedAt: subAt,
      submittedBy: subBy || '',
      note: own.note || prep.note || '',
      reconciled: rec,
      invoices: inv,
      flags: prep.flags,
      resolvedFlags: own.resolvedFlags
    };
  }

  function loadClosed(ym) { return getMod('close-' + ym, null); }
  function saveClosed(ym, d) { setMod('close-' + ym, d); }

  function monthStatus(ym) {
    var idx = loadIndex(), m = idx.months[ym];
    if (m && m.status === 'closed') return 'closed';
    var merged = isSecretary() ? loadPrep(ym) : loadMergedPrep(ym);
    if (merged.submittedAt && merged.submittedAt > ((m && m.reopenedAt) || 0)) return 'prepared';
    return 'open';
  }

  /* ======================= Secretary Flags on Owner-Created Entries ======================= */
  function flagEntry(entryId, ym, note) {
    var id = String(entryId == null ? '' : entryId).trim();
    var mYm = String(ym == null ? '' : ym).trim();
    var txt = String(note == null ? '' : note).trim();
    if (!id) return { ok: false, error: 'Missing entry ID.' };
    if (!/^\d{4}-\d{2}$/.test(mYm)) return { ok: false, error: 'Invalid month.' };
    if (!txt) return { ok: false, error: 'Enter a review note (1 to 200 characters).' };
    if (txt.length > MAX_FLAG_NOTE_LEN) return { ok: false, error: 'Review note must be 200 characters or fewer.' };
    if (monthStatus(mYm) === 'closed') return { ok: false, error: ymLabel(mYm) + ' is closed.' };

    var prep = loadPrep(mYm);
    var already = Object.prototype.hasOwnProperty.call(prep.flags, id);
    if (!already && Object.keys(prep.flags).length >= MAX_FLAGS_PER_MONTH) {
      return { ok: false, error: 'Maximum of ' + MAX_FLAGS_PER_MONTH + ' flags per month reached.' };
    }
    var by = (K && K.state && K.state.me) || (isSecretary() ? 'Assistant' : 'Owner');
    prep.flags[id] = { note: txt, at: Date.now(), by: by };
    if (!saveWorkRow('close-prep-' + mYm, prep)) {
      return { ok: false, error: UI.msg || 'Could not save review flag.' };
    }
    redraw();
    return { ok: true };
  }

  function getEntryFlag(entryId, ym) {
    var id = String(entryId == null ? '' : entryId).trim();
    var mYm = String(ym == null ? '' : ym).trim();
    if (!id || !/^\d{4}-\d{2}$/.test(mYm)) return null;
    var prep = loadPrep(mYm);
    var f = prep.flags && prep.flags[id];
    if (!f) return null;
    var own = loadOwn(mYm);
    var res = own.resolvedFlags && own.resolvedFlags[id];
    var open = !res || (Number(res.at) || 0) < (Number(f.at) || 0);
    return { note: String(f.note || ''), at: Number(f.at) || 0, by: String(f.by || ''), open: open };
  }

  function flagsForMonth(ym, secOnly) {
    var prep = loadPrep(ym);
    var own = secOnly ? emptyWorkRow() : loadOwn(ym);
    var entriesMap = (K && K.state && K.state.entries) || {};
    return Object.keys(prep.flags || {}).map(function (id) {
      var f = prep.flags[id];
      var res = own.resolvedFlags && own.resolvedFlags[id];
      var open = !res || (Number(res.at) || 0) < (Number(f.at) || 0);
      var entry = entriesMap[id] || null;
      var deleted = !entry || !!entry.deleted;
      return {
        id: id,
        note: String(f.note || ''),
        at: Number(f.at) || 0,
        by: String(f.by || ''),
        open: open,
        entry: deleted ? null : entry,
        deleted: deleted
      };
    }).sort(function (a, b) {
      return (b.open ? 1 : 0) - (a.open ? 1 : 0) || b.at - a.at;
    });
  }

  /* ======================= Statement Parser & Bank Profiles ======================= */
  var BILL_PAY_RE = /\b(neft|rtgs|imps|bbps|autopay|auto\s*pay|cred\b|payment\s+received|bppy|billdesk|netbanking\s+payment|upi\s+payment\s+credit|infinity\s+payment|thank\s+you|cheque\s+payment|ach\s+credit)\b/i;
  var BANK_CHG_RE = /\b(igst|cgst|sgst|gst\s+on|convenience\s+fee|rent\s+pay\s+fee|finance\s+charge|interest\s+charge|late\s+payment\s+fee|annual\s+fee|renewal\s+fee|joining\s+fee|forex\s+markup|markup\s+fee|fuel\s+surcharge|surcharge|overlimit|cash\s+advance\s+fee|dcc\s+fee|processing\s+fee)\b/i;
  var TRAIL_PTS_RE = /(?:\s{2,}|\s+)(?:[+-]?\d{1,6}\s*(?:pts?|rps?|reward\s*points?)|[+-]\d{1,6}|--)\s*$/i;
  var BARE_SMALL_INT_RE = /^-?\d{1,3}$/;
  var LOOKS_NUMERIC_RE = /^\d+(?:\.\d{1,2})?(?:\s*(?:cr|dr|credit|debit))?$/i;

  function parseDateAny(raw, fallbackYear) {
    var s = String(raw || '').trim();
    if (!s) return '';
    var yDef = fallbackYear || Number(todayIso().slice(0, 4));
    var m;
    if ((m = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.exec(s))) {
      var d1 = new Date(+m[1], +m[2] - 1, +m[3]);
      return d1.getMonth() === +m[2] - 1 ? isoOf(d1) : '';
    }
    if ((m = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/.exec(s))) {
      var y2 = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      var d2 = new Date(y2, +m[2] - 1, +m[1]);
      return d2.getMonth() === +m[2] - 1 ? isoOf(d2) : '';
    }
    if ((m = /^(\d{1,2})[\s\-]+([A-Za-z]{3})[a-z]*\.?(?:[\s,\-]+(\d{2,4}))?$/.exec(s))) {
      var mo = MON_MAP[m[2].toLowerCase()];
      if (!mo) return '';
      var y3 = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : yDef;
      var d3 = new Date(y3, mo - 1, +m[1]);
      return d3.getMonth() === mo - 1 ? isoOf(d3) : '';
    }
    if ((m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{2,4}))?$/.exec(s))) {
      var mo4 = MON_MAP[m[1].toLowerCase()];
      if (!mo4) return '';
      var y4 = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : yDef;
      var d4 = new Date(y4, mo4 - 1, +m[2]);
      return d4.getMonth() === mo4 - 1 ? isoOf(d4) : '';
    }
    return '';
  }

  function parseSignedAmt(raw, crHint) {
    var s = String(raw || '').trim();
    if (!s) return NaN;
    var isCr = /(?:^|[\s\d\)])(cr|credit)\.?$/i.test(s) || /\b(cr|credit)\b/i.test(s) || /^\(.*\)$/.test(s) || /^-\s*/.test(s) || /\b(cr|credit)\b/i.test(String(crHint || ''));
    var noCur = s.replace(/(?:rs\.?|inr|\u20b9)/gi, '').replace(/,/g, '');
    var m = /(\d+(?:\.\d+)?)/.exec(noCur);
    if (!m) return NaN;
    var v = parseFloat(m[1]);
    if (!isFinite(v) || v === 0) return NaN;
    v = Math.round(v * 100) / 100;
    return isCr ? -v : v;
  }

  function classifyLine(desc, signedAmt) {
    var d = String(desc || '');
    if (signedAmt < 0) return BILL_PAY_RE.test(d) ? 'bill_payment' : 'refund';
    return BANK_CHG_RE.test(d) ? 'bank_charge' : 'debit';
  }

  function stripTrailingPointsCol(str, profile) {
    var s = String(str || '');
    if (profile === 'hdfc-biz' || profile === 'hdfc-retail' || profile === 'icici-amazon') {
      return s.replace(TRAIL_PTS_RE, '').trim();
    }
    return s.trim();
  }

  function splitCsvRows(text) {
    var rows = [], row = [], cur = '', inQ = false;
    var s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (s.charAt(i + 1) === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cur.trim()); cur = ''; }
        else if (ch === '\n') { row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); row = []; cur = ''; }
        else cur += ch;
      }
    }
    if (cur.length || row.length) { row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); }
    return rows;
  }

  function detectProfile(text) {
    var t = String(text || '');
    if (/biz\s*black/i.test(t)) return 'hdfc-biz';
    if (/infinia|diners\s+club\s+black|hdfc\s+bank/i.test(t)) return 'hdfc-retail';
    if (/magnus|burgundy|axis\s+bank/i.test(t)) return 'axis-magnus';
    if (/amazon\s+pay|icici\s+bank/i.test(t)) return 'icici-amazon';
    return 'generic';
  }

  function extractPrintedTotals(text) {
    var debits = null, credits = null;
    var lines = String(text || '').split(/\r?\n/);
    var debRe = /(?:total\s+(?:debits?|purchases?|spends?|retail\s+spends?|charges)|purchases?\s*(?:&|and|\/)\s*(?:other\s+charges|debits?))\s*[:\-]?\s*(?:rs\.?|inr|\u20b9)?\s*([\d,]+(?:\.\d{1,2})?)/i;
    var credRe = /(?:total\s+(?:credits?|payments?|refunds?)|payments?\s*(?:&|and|\/)\s*credits?)\s*[:\-]?\s*(?:rs\.?|inr|\u20b9)?\s*([\d,]+(?:\.\d{1,2})?)/i;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var m;
      if (debits == null && (m = debRe.exec(ln))) debits = Math.abs(parseSignedAmt(m[1]));
      if (credits == null && (m = credRe.exec(ln))) credits = Math.abs(parseSignedAmt(m[1]));
      if ((debits == null || credits == null) && /opening\s+balance/i.test(ln) && /purchase|debit/i.test(ln) && i + 1 < lines.length) {
        var hdrCols = ln.trim().split(/\s{2,}|\t/);
        var valCols = lines[i + 1].trim().split(/\s{2,}|\t/);
        if (valCols.length >= 2 && hdrCols.length === valCols.length) {
          for (var c = 0; c < hdrCols.length; c++) {
            if (debits == null && /purchase|debit/i.test(hdrCols[c])) {
              var dv = parseSignedAmt(valCols[c]); if (isFinite(dv)) debits = Math.abs(dv);
            }
            if (credits == null && /payment|credit/i.test(hdrCols[c])) {
              var cv = parseSignedAmt(valCols[c]); if (isFinite(cv)) credits = Math.abs(cv);
            }
          }
        }
      }
    }
    return { debits: debits, credits: credits, found: debits != null || credits != null };
  }

  function looksLikeCsv(text) {
    var lines = String(text || '').trim().split(/\r?\n/).slice(0, 20);
    var commaLines = 0;
    lines.forEach(function (l) { if ((l.match(/,/g) || []).length >= 2) commaLines++; });
    return commaLines >= 1;
  }

  function parseCsvStatement(text, profile) {
    var rows = splitCsvRows(text);
    var hdrIdx = -1, hdrLen = 0, colDate = -1, colDesc = -1, colAmt = -1, colDr = -1, colCr = -1, colType = -1;
    for (var i = 0; i < Math.min(rows.length, 25); i++) {
      var low = rows[i].map(function (c) { return c.toLowerCase(); });
      var di = -1, dsc = -1, ai = -1, dri = -1, cri = -1, ti = -1;
      low.forEach(function (h, idx) {
        if (di < 0 && /\bdate\b/.test(h)) di = idx;
        if (dsc < 0 && /(desc|narration|merchant|particular|detail|transaction)/.test(h) && !/\bdate\b|\btype\b|\bref/.test(h)) dsc = idx;
        if (dri < 0 && /\bdebit\b/.test(h)) dri = idx;
        if (cri < 0 && /\bcredit\b/.test(h)) cri = idx;
        if (ai < 0 && /(amount|amt|inr|value)/.test(h)) ai = idx;
        if (ti < 0 && /(dr\s*\/\s*cr|cr\s*\/\s*dr|type|indicator)/.test(h)) ti = idx;
      });
      if (di >= 0 && (ai >= 0 || dri >= 0 || cri >= 0)) {
        hdrIdx = i; hdrLen = rows[i].length; colDate = di; colDesc = dsc; colAmt = ai; colDr = dri; colCr = cri; colType = ti;
        break;
      }
    }

    var out = [], seq = 0, unparsed = [], rejectedCsv = 0;
    if (hdrIdx < 0) {
      var headerlessHits = 0;
      for (var r0 = 0; r0 < rows.length; r0++) {
        var c0 = rows[r0];
        var dt0 = parseDateAny(c0[0]);
        if (dt0) {
          var splitNum = c0.length >= 4 && BARE_SMALL_INT_RE.test(String(c0[2] || '').trim()) && LOOKS_NUMERIC_RE.test(String(c0[3] || '').trim());
          if (c0.length >= 5 || splitNum) {
            unparsed.push(c0.join(', '));
            rejectedCsv++;
            continue;
          }
          if (c0.length >= 3) {
            var amt0 = parseSignedAmt(c0[2], c0[3] || '');
            var desc0 = cleanDesc(c0[1]);
            if (isFinite(amt0) && desc0) {
              seq++;
              headerlessHits++;
              out.push({ id: 'sl_' + seq, date: dt0, desc: desc0, signedAmt: amt0, kind: classifyLine(desc0, amt0) });
              continue;
            }
          }
        }
        unparsed.push(c0.join(', '));
      }
      if (!headerlessHits && !rejectedCsv) return null;
      var res0 = buildParseResult(out, text, profile, 'csv', unparsed);
      res0.rejectedCsv = rejectedCsv;
      return res0;
    }

    for (var r = hdrIdx + 1; r < rows.length; r++) {
      var cols = rows[r];
      if (cols.length > hdrLen) {
        unparsed.push(cols.join(', '));
        rejectedCsv++;
        continue;
      }
      var dt = parseDateAny(cols[colDate]);
      if (!dt) continue;
      var desc = colDesc >= 0 ? cols[colDesc] : cols.filter(function (_, idx) { return idx !== colDate && idx !== colAmt && idx !== colDr && idx !== colCr && idx !== colType; }).join(' ');
      desc = cleanDesc(desc);
      var amt = NaN;
      if (colDr >= 0 || colCr >= 0) {
        var drV = colDr >= 0 ? parseSignedAmt(cols[colDr]) : NaN;
        var crV = colCr >= 0 ? parseSignedAmt(cols[colCr], 'cr') : NaN;
        if (isFinite(drV)) amt = Math.abs(drV);
        else if (isFinite(crV)) amt = -Math.abs(crV);
      }
      if (!isFinite(amt) && colAmt >= 0) {
        amt = parseSignedAmt(cols[colAmt], colType >= 0 ? cols[colType] : '');
      }
      if (!isFinite(amt)) { unparsed.push(cols.join(', ')); continue; }
      seq++;
      out.push({
        id: 'sl_' + seq,
        date: dt,
        desc: desc,
        signedAmt: amt,
        kind: classifyLine(desc, amt)
      });
    }
    var res = buildParseResult(out, text, profile, 'csv', unparsed);
    res.rejectedCsv = rejectedCsv;
    return res;
  }

  function parseTextStatement(text, profile) {
    var rawLines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var out = [], seq = 0, unparsed = [], pendingDate = '', pendingDesc = '';
    var dateStartRe = /^\s*(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\s\-]+[A-Za-z]{3}[a-z]*\.?(?:[\s,\-]+\d{2,4})?)\b\s*(.*)$/;
    var endAmtRe = /(?:(?:rs\.?|inr)\s*)?(\(?-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\)?|\(?-?\d+(?:\.\d{1,2})?\)?)\s*(cr|dr|credit|debit)?\s*$/i;
    var skipLineRe = /^(?:statement\s+summary|opening\s+balance|closing\s+balance|minimum\s+amount|total\s+amount\s+due|total\s+dues|total\s+debits|total\s+credits|credit\s+limit|available\s+credit|reward\s+points\s+summary|page\s+\d+|date\s+transaction|domestic\s+transactions|international\s+transactions|card\s+no)/i;

    for (var i = 0; i < rawLines.length; i++) {
      var ln = rawLines[i].replace(/\t+/g, '  ').trim();
      if (!ln || skipLineRe.test(ln)) { pendingDate = ''; pendingDesc = ''; continue; }

      var dm = dateStartRe.exec(ln);
      if (dm) {
        var dt = parseDateAny(dm[1]);
        if (dt) {
          var rest = dm[2].trim();
          rest = rest.replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/, '');
          if (profile === 'icici-amazon') rest = rest.replace(/^\d{8,14}\s+/, '');
          var cleanedRest = stripTrailingPointsCol(rest, profile);
          var am = endAmtRe.exec(cleanedRest);
          if (am) {
            var amt = parseSignedAmt(am[1], am[2]);
            var rawDesc = cleanedRest.slice(0, am.index).replace(/\s+(?:rs\.?|inr|\u20b9|\|)\s*$/i, '');
            var desc = cleanDesc(rawDesc);
            if (isFinite(amt) && desc.length >= 2) {
              seq++;
              out.push({ id: 'sl_' + seq, date: dt, desc: desc, signedAmt: amt, kind: classifyLine(desc, amt) });
              pendingDate = ''; pendingDesc = '';
              continue;
            }
          }
          pendingDate = dt; pendingDesc = rest;
          continue;
        }
      }

      if (pendingDate) {
        var cleanedLn = stripTrailingPointsCol(ln, profile);
        var am2 = endAmtRe.exec(cleanedLn);
        if (am2) {
          var amt2 = parseSignedAmt(am2[1], am2[2]);
          var extraDesc = cleanedLn.slice(0, am2.index).trim();
          var fullDesc = cleanDesc(pendingDesc + (extraDesc ? ' ' + extraDesc : ''));
          if (isFinite(amt2) && fullDesc.length >= 2) {
            seq++;
            out.push({ id: 'sl_' + seq, date: pendingDate, desc: fullDesc, signedAmt: amt2, kind: classifyLine(fullDesc, amt2) });
            pendingDate = ''; pendingDesc = '';
            continue;
          }
        }
        if (ln.length < 70 && !/\d{4}/.test(ln)) {
          pendingDesc = (pendingDesc + ' ' + ln).trim();
        } else {
          unparsed.push(pendingDate + ' ' + pendingDesc);
          pendingDate = ''; pendingDesc = '';
        }
      }
    }
    return buildParseResult(out, text, profile, 'text', unparsed);
  }

  function buildParseResult(lines, rawText, profile, mode, unparsed) {
    var printed = extractPrintedTotals(rawText);
    var parsedDebits = 0, parsedCredits = 0;
    lines.forEach(function (l) {
      if (l.signedAmt > 0) parsedDebits += l.signedAmt;
      else parsedCredits += Math.abs(l.signedAmt);
    });
    parsedDebits = Math.round(parsedDebits * 100) / 100;
    parsedCredits = Math.round(parsedCredits * 100) / 100;
    var selfCheck = { ok: true, checked: false, parsedDebits: parsedDebits, printedDebits: printed.debits, diff: 0, msg: '' };
    if (printed.debits != null) {
      selfCheck.checked = true;
      selfCheck.diff = Math.round((parsedDebits - printed.debits) * 100) / 100;
      if (Math.abs(selfCheck.diff) > 1) {
        selfCheck.ok = false;
        selfCheck.msg = 'Self-check mismatch: parsed debits ' + inrs(parsedDebits) + ' differ from printed statement total ' + inrs(printed.debits) + ' by ' + inrs(selfCheck.diff) + '. Review missed lines or paste CSV.';
      } else {
        selfCheck.msg = 'Self-check passed: parsed debits match printed statement total (' + inrs(printed.debits) + ').';
      }
    }
    var dates = lines.map(function (l) { return l.date; }).sort();
    return {
      profile: profile,
      mode: mode,
      lines: lines,
      unparsed: unparsed || [],
      printed: printed,
      selfCheck: selfCheck,
      startDate: dates.length ? dates[0] : '',
      endDate: dates.length ? dates[dates.length - 1] : ''
    };
  }

  function parseStatement(text, chosenProfile) {
    var prof = (!chosenProfile || chosenProfile === 'auto') ? detectProfile(text) : chosenProfile;
    if (looksLikeCsv(text)) {
      var csvRes = parseCsvStatement(text, prof);
      if (csvRes && (csvRes.lines.length || csvRes.rejectedCsv)) return csvRes;
    }
    return parseTextStatement(text, prof);
  }

  /* ======================= Lazy-Loaded Vendored PDF Reader ======================= */
  var pdfLoaderPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfLoaderPromise) return pdfLoaderPromise;
    pdfLoaderPromise = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = './vendor/pdf.min.js';
      sc.onload = function () {
        if (!window.pdfjsLib) { pdfLoaderPromise = null; reject(new Error('PDF reader failed to initialise.')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      sc.onerror = function () {
        pdfLoaderPromise = null;
        reject(new Error('Connect to the internet once to load the PDF reader, or paste the statement text below.'));
      };
      document.head.appendChild(sc);
    });
    return pdfLoaderPromise;
  }

  function itemsToLines(items) {
    var rows = [];
    (items || []).forEach(function (it) {
      var txt = String(it.str || '');
      if (!txt.trim()) return;
      var tr = it.transform || [1, 0, 0, 1, 0, 0];
      var x = tr[4], y = tr[5], w = Number(it.width) || 0;
      var found = null;
      for (var i = 0; i < rows.length; i++) {
        if (Math.abs(rows[i].y - y) <= 3.2) { found = rows[i]; break; }
      }
      if (!found) { found = { y: y, cells: [] }; rows.push(found); }
      found.cells.push({ x: x, w: w, s: txt });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (r) {
      r.cells.sort(function (a, b) { return a.x - b.x; });
      var line = '';
      for (var j = 0; j < r.cells.length; j++) {
        var cur = r.cells[j];
        if (j === 0) { line = cur.s.trim(); continue; }
        var prev = r.cells[j - 1];
        var gap = prev.w > 0 ? (cur.x - (prev.x + prev.w)) : (cur.x - prev.x);
        if (prev.w > 0 && gap < 1.8) line += cur.s;
        else if (gap < 10) line += ' ' + cur.s.trim();
        else line += '  ' + cur.s.trim();
      }
      return line.trim();
    });
  }

  function extractPdfText(arrayBuffer, askPasswordFn, onProgressFn) {
    if (arrayBuffer && arrayBuffer.byteLength > MAX_PDF_BYTES) {
      return Promise.reject(new Error('This PDF is too large (' + (arrayBuffer.byteLength / (1024 * 1024)).toFixed(1) + ' MB). Maximum supported size is 15 MB. Try a single-month statement or CSV instead.'));
    }
    return loadPdfJs().then(function (pdfjs) {
      return new Promise(function (resolve, reject) {
        var task = pdfjs.getDocument({ data: arrayBuffer, isEvalSupported: false });
        task.onPassword = function (updatePassword, reason) {
          var isRetry = (reason === 2);
          askPasswordFn(isRetry, function (pw) {
            if (pw == null) { try { task.destroy(); } catch (e) {} reject(new Error('Password entry cancelled.')); }
            else updatePassword(pw);
          });
        };
        task.promise.then(function (pdf) {
          var allLines = [], totalChars = 0, p = 1, numPages = pdf.numPages;
          if (numPages > MAX_PDF_PAGES) {
            try { pdf.destroy(); } catch (e) {}
            reject(new Error('This PDF has ' + numPages + ' pages. Maximum supported is ' + MAX_PDF_PAGES + ' pages. Try uploading a single-month statement or CSV instead.'));
            return;
          }
          function nextPage() {
            if (p > numPages) {
              try { pdf.destroy(); } catch (e) {}
              if (numPages > 0 && (totalChars / numPages) < 40) {
                reject(new Error('This PDF looks like a scanned image (no selectable text). Copy-paste the table or upload a CSV instead.'));
                return;
              }
              resolve(allLines.join('\n'));
              return;
            }
            if (typeof onProgressFn === 'function') onProgressFn(p, numPages);
            pdf.getPage(p).then(function (page) {
              return page.getTextContent().then(function (tc) {
                var ls = itemsToLines(tc.items);
                ls.forEach(function (l) { allLines.push(l); totalChars += l.replace(/\s+/g, '').length; });
                try { page.cleanup(); } catch (e) {}
                p++;
                nextPage();
              });
            }).catch(function (err) {
              try { pdf.destroy(); } catch (e) {}
              reject(err);
            });
          }
          nextPage();
        }).catch(function (err) {
          reject(err);
        });
      });
    });
  }

  /* ======================= 1-to-1 Statement Matching Engine ======================= */
  function guessCategoryForDesc(desc) {
    var cats = (K && K.state && K.state.lists && K.state.lists.value.categories) || [];
    var t = String(desc || '').toLowerCase();
    var best = '', score = 0;
    cats.forEach(function (c) {
      var s = 0;
      String(c.k || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean).forEach(function (kw) {
        if (t.indexOf(kw) >= 0) s += 2 + Math.min(kw.length, 10) / 10;
      });
      if (c.n && t.indexOf(c.n.toLowerCase()) >= 0) s += 2;
      if (s > score) { score = s; best = c.n; }
    });
    return best;
  }

  function guessScopeForLine(desc, cat, method) {
    if (cat === 'Tax & government') return 'Business';
    if (/biz\s*black/i.test(String(method || ''))) return 'Business';
    if (/\b(gst|income\s*tax|mybiz|amazon\s*biz|amazon\s*business|aws|google\s*cloud|zoho|microsoft|office)\b/i.test(String(desc || ''))) return 'Business';
    return 'Household';
  }

  function tokenOverlap(a, b) {
    var wa = String(a || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; });
    var tb = String(b || '').toLowerCase();
    var hits = 0;
    wa.forEach(function (w) { if (tb.indexOf(w) >= 0) hits++; });
    return hits;
  }

  function matchStatement(lines, entries, opts) {
    opts = opts || {};
    var tol = Math.max(0, Number(opts.tolDays != null ? opts.tolDays : 3));
    var method = String(opts.method || '');
    var bankChargesMap = opts.bankCharges || {};
    var ignoredMap = opts.ignored || {};
    var deferredMap = opts.deferred || {};

    var billPayments = [], activeLines = [];
    (lines || []).forEach(function (l) {
      if (l.kind === 'bill_payment') billPayments.push(l);
      else activeLines.push(l);
    });

    var seenKey = {}, dupLineIds = {};
    activeLines.forEach(function (l) {
      var k = l.date + '|' + l.signedAmt.toFixed(2);
      if (seenKey[k]) { dupLineIds[l.id] = true; dupLineIds[seenKey[k]] = true; }
      else seenKey[k] = l.id;
    });

    var dates = activeLines.map(function (l) { return l.date; }).sort();
    var minD = opts.startDate || (dates.length ? dates[0] : '');
    var maxD = opts.endDate || (dates.length ? dates[dates.length - 1] : '');
    var winStart = minD ? isoOf(new Date(parseIso(minD).getTime() - tol * 86400000)) : '';
    var winEnd = maxD ? isoOf(new Date(parseIso(maxD).getTime() + tol * 86400000)) : '';

    var scopedEntries = (entries || []).filter(function (e) {
      if (e.deleted) return false;
      if (method && String(e.method || '').toLowerCase() !== method.toLowerCase()) return false;
      if (winStart && e.date < winStart) return false;
      if (winEnd && e.date > winEnd) return false;
      return true;
    });

    var pairs = [];
    activeLines.forEach(function (l) {
      if (bankChargesMap[l.id] || ignoredMap[l.id]) return;
      scopedEntries.forEach(function (e) {
        if (Math.abs(Number(e.amount) - l.signedAmt) >= 0.01) return;
        var dd = daysDiff(l.date, e.date);
        if (dd > tol) return;
        var overlap = tokenOverlap(l.desc, (e.note || '') + ' ' + (e.category || ''));
        var score = (100 - dd * 15) + Math.min(20, overlap * 5);
        pairs.push({ l: l, e: e, dd: dd, score: score });
      });
    });
    pairs.sort(function (a, b) { return b.score - a.score || a.dd - b.dd; });

    var usedL = {}, usedE = {}, matched = [];
    pairs.forEach(function (p) {
      if (usedL[p.l.id] || usedE[p.e.id]) return;
      usedL[p.l.id] = true;
      usedE[p.e.id] = true;
      matched.push({ line: p.l, entry: p.e, dayDiff: p.dd, isDup: !!dupLineIds[p.l.id] });
    });

    var missingInKharcha = [], bankChargeLines = [], ignoredLines = [];
    activeLines.forEach(function (l) {
      if (usedL[l.id]) return;
      if (bankChargesMap[l.id]) { bankChargeLines.push(l); return; }
      if (ignoredMap[l.id]) { ignoredLines.push(l); return; }
      var cat = guessCategoryForDesc(l.desc);
      var dupEntry = null;
      for (var i = 0; i < matched.length; i++) {
        if (Math.abs(matched[i].entry.amount - l.signedAmt) < 0.01 && daysDiff(matched[i].entry.date, l.date) <= tol) {
          dupEntry = matched[i].entry; break;
        }
      }
      missingInKharcha.push({
        line: l,
        suggestedCat: cat,
        suggestedScope: guessScopeForLine(l.desc, cat, method),
        isBankChargeHint: l.kind === 'bank_charge',
        isRefund: l.signedAmt < 0,
        isDup: !!dupLineIds[l.id] || !!dupEntry,
        dupEntry: dupEntry
      });
    });

    var missingOnStmt = [], deferredEntries = [];
    scopedEntries.forEach(function (e) {
      if (usedE[e.id]) return;
      if (deferredMap[e.id]) deferredEntries.push(e);
      else missingOnStmt.push(e);
    });

    var stmtDebits = 0, stmtRefunds = 0, matchedNet = 0, bankChargeSum = 0, ignoredSum = 0, missingStmtNet = 0;
    activeLines.forEach(function (l) {
      if (l.signedAmt > 0) stmtDebits += l.signedAmt;
      else stmtRefunds += Math.abs(l.signedAmt);
    });
    matched.forEach(function (m) { matchedNet += m.line.signedAmt; });
    bankChargeLines.forEach(function (l) { bankChargeSum += l.signedAmt; });
    ignoredLines.forEach(function (l) { ignoredSum += l.signedAmt; });
    missingInKharcha.forEach(function (m) { missingStmtNet += m.line.signedAmt; });

    var stmtNet = Math.round((stmtDebits - stmtRefunds) * 100) / 100;
    var explained = Math.round((matchedNet + bankChargeSum + ignoredSum) * 100) / 100;
    var unexplainedDiff = Math.round((stmtNet - explained) * 100) / 100;

    return {
      matched: matched,
      missingInKharcha: missingInKharcha,
      missingOnStmt: missingOnStmt,
      deferredEntries: deferredEntries,
      bankChargeLines: bankChargeLines,
      ignoredLines: ignoredLines,
      billPayments: billPayments,
      dupCount: Object.keys(dupLineIds).length,
      window: { start: winStart, end: winEnd },
      totals: {
        activeLines: activeLines.length,
        stmtDebits: Math.round(stmtDebits * 100) / 100,
        stmtRefunds: Math.round(stmtRefunds * 100) / 100,
        stmtNet: stmtNet,
        matchedNet: Math.round(matchedNet * 100) / 100,
        bankCharges: Math.round(bankChargeSum * 100) / 100,
        ignored: Math.round(ignoredSum * 100) / 100,
        missingNet: Math.round(missingStmtNet * 100) / 100,
        unexplainedDiff: unexplainedDiff
      }
    };
  }

  /* ======================= Points Check (Delegates to CardsCore) ======================= */
  function findCardConfigForMethod(methodName) {
    var kb = window.CARD_KB || [];
    if (!kb.length || !methodName) return null;
    var mLow = String(methodName).toLowerCase();
    var modData = getMod('cards', null) || getMod('cards-public', null);
    var held = (modData && modData.held) || {};
    var prime = modData && modData.prime != null ? !!modData.prime : true;

    var ids = Object.keys(held);
    for (var i = 0; i < ids.length; i++) {
      var instId = ids[i], cfg = held[instId] || {};
      var kbId = cfg.kbId || (instId.indexOf('__') >= 0 ? instId.slice(0, instId.indexOf('__')) : instId);
      var ad = kb.filter(function (a) { return a.id === kbId; })[0];
      if (!ad) continue;
      if (cfg.method && String(cfg.method).toLowerCase() === mLow) {
        return { instId: instId, ad: ad, cfg: cfg, prime: prime };
      }
    }
    for (var j = 0; j < kb.length; j++) {
      var a = kb[j];
      if (a.name.toLowerCase() === mLow || (a.aliases || []).some(function (al) { return mLow.indexOf(al) >= 0; })) {
        return { instId: a.id, ad: a, cfg: held[a.id] || {}, prime: prime };
      }
    }
    return null;
  }

  function checkCyclePoints(methodName, cycleStart, cycleEnd, bankPts) {
    if (!window.CardsCore || typeof window.CardsCore.checkCyclePoints !== 'function') {
      return { error: 'Cards engine is not loaded.' };
    }
    var found = findCardConfigForMethod(methodName);
    if (!found) return { error: 'This payment method is not linked to a card in the Cards knowledge base.' };
    return window.CardsCore.checkCyclePoints(
      { ad: found.ad, cfg: found.cfg, prime: found.prime, instId: found.instId, method: methodName },
      K ? K.liveEntries() : [],
      cycleStart,
      cycleEnd,
      bankPts
    );
  }

  /* ======================= Finance Pack & Month Snapshot ======================= */
  function cardMethodsSet() {
    var s = {}, ms = (K && K.state && K.state.lists && K.state.lists.value.methods) || [];
    ms.forEach(function (m) { if (m.t === 'card') s[m.n] = true; });
    return s;
  }

  function buildFinancePack(ym) {
    var src = isSecretary() ? loadPrep(ym) : loadMergedPrep(ym), cm = cardMethodsSet();
    var rows = (K ? K.liveEntries() : []).filter(function (e) {
      return ymOf(e.date) === ym && normScope(e.scope) === 'Business' && cm[e.method];
    }).sort(function (a, b) { return a.method.localeCompare(b.method) || a.date.localeCompare(b.date); });

    var byCard = {}, grandTotal = 0, missingInvoices = 0;
    rows.forEach(function (e) {
      var inv = src.invoices[e.id] || {};
      var hasInv = !!(inv.ref || inv.link);
      if (!hasInv && e.amount > 0) missingInvoices++;
      if (!byCard[e.method]) byCard[e.method] = { card: e.method, entries: [], subtotal: 0, missing: 0 };
      byCard[e.method].entries.push({ entry: e, inv: inv, hasInv: hasInv });
      byCard[e.method].subtotal = Math.round((byCard[e.method].subtotal + Number(e.amount || 0)) * 100) / 100;
      if (!hasInv && e.amount > 0) byCard[e.method].missing++;
      grandTotal = Math.round((grandTotal + Number(e.amount || 0)) * 100) / 100;
    });
    return {
      ym: ym,
      groups: Object.keys(byCard).sort().map(function (k) { return byCard[k]; }),
      count: rows.length,
      missingInvoices: missingInvoices,
      grandTotal: grandTotal
    };
  }

  function buildMonthSnapshot(ym) {
    var es = (K ? K.liveEntries() : []).filter(function (e) { return ymOf(e.date) === ym; });
    var snap = { count: es.length, household: 0, business: 0, byCat: { Household: {}, Business: {} }, byMethod: {}, byWho: {} };
    es.forEach(function (e) {
      var sc = normScope(e.scope), a = Number(e.amount || 0);
      if (sc === 'Business') snap.business += a; else snap.household += a;
      snap.byCat[sc][e.category] = Math.round(((snap.byCat[sc][e.category] || 0) + a) * 100) / 100;
      snap.byMethod[e.method] = Math.round(((snap.byMethod[e.method] || 0) + a) * 100) / 100;
      snap.byWho[e.who || 'Unknown'] = Math.round(((snap.byWho[e.who || 'Unknown'] || 0) + a) * 100) / 100;
    });
    snap.household = Math.round(snap.household * 100) / 100;
    snap.business = Math.round(snap.business * 100) / 100;
    return snap;
  }

  /* ======================= Entry Creation & CSV Export ======================= */
  function saveNewEntry(draft) {
    var now = Date.now();
    var signedAmt = draft.isRefund ? -Math.abs(num(draft.amount)) : Math.abs(num(draft.amount));
    var entry = {
      id: uid(),
      date: draft.date,
      amount: Math.round(signedAmt * 100) / 100,
      category: draft.category || 'Other',
      method: draft.method,
      who: draft.who || (K && K.state && K.state.me) || '',
      note: String(draft.note || '').trim(),
      scope: normScope(draft.scope),
      created: now,
      updated: now,
      deleted: 0,
      dirty: true
    };
    if (K && typeof K.addEntry === 'function') K.addEntry(entry);
    return entry;
  }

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

  /* ======================= CSS & UI Rendering ======================= */
  function css() {
    if (document.getElementById('kbCss')) return;
    var s = document.createElement('style');
    s.id = 'kbCss';
    s.textContent =
      '.kb{padding:2px 0 24px}.kb .box{background:#fff;border:1px solid var(--line,#dbe4e0);border-radius:14px;padding:13px;margin-bottom:12px}' +
      '.kb h2{font-size:18px;margin:0 0 8px}.kb h3{font-size:13px;margin:12px 0 6px;color:var(--mute,#5b6a65);text-transform:uppercase;letter-spacing:.4px}' +
      '.kb .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700}' +
      '.kb .pill.open{background:#e4f3ee;color:#0f6b53}.kb .pill.prep{background:#fff3d9;color:#8a5300}.kb .pill.closed{background:#e7effb;color:#1b4d89}' +
      '.kb .pill.bad{background:#fde8e6;color:#9a1b12}.kb .pill.good{background:#dff3e3;color:#17642b}' +
      '.kb .srow{display:flex;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--line,#dbe4e0);align-items:flex-start}' +
      '.kb .srow:last-child{border-bottom:0}.kb .amt{font-weight:700;white-space:nowrap}' +
      '.kb .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}' +
      '.kb .inline-dlg{background:#f7faf9;border:2px solid var(--brand,#0f6b53);border-radius:12px;padding:12px;margin:10px 0}' +
      '.kb .chkline{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid #eef2f0;font-size:14px}' +
      '.kb .chkline:last-child{border-bottom:0}' +
      '.kb .print-only{display:none}' +
      '@media print{header,nav,.no-print{display:none!important}body{background:#fff;padding:0}.kb .box{border:1px solid #ccc;break-inside:avoid}.kb .print-only{display:block!important}}';
    document.head.appendChild(s);
  }

  function activeMonth() {
    if (!UI.month) UI.month = ymOf(todayIso());
    return UI.month;
  }

  function cardMethods() {
    var ms = (K && K.state && K.state.lists && K.state.lists.value.methods) || [];
    return ms.filter(function (m) { return m.t === 'card'; }).map(function (m) { return m.n; });
  }

  function allSubtabs() {
    var built = [
      { id: 'statement', label: 'Statement', order: 2, render: renderStatement },
      { id: 'finance', label: 'Finance', order: 3, render: renderFinance },
      { id: 'close', label: 'Close', order: 4, render: renderClose }
    ];
    var extra = isSecretary() ? [] : SUBTABS;
    return built.concat(extra).sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
  }

  function renderHost() {
    css();
    var tabs = allSubtabs();
    if (!tabs.some(function (t) { return t.id === UI.sub; })) UI.sub = tabs[0].id;
    var ym = activeMonth(), st = monthStatus(ym);
    var badge = st === 'closed' ? '<span class="pill closed">Closed</span>' : st === 'prepared' ? '<span class="pill prep">Prepared</span>' : '<span class="pill open">Open</span>';

    var h = '<div class="kb">';
    h += '<div class="seg sm no-print">' + tabs.map(function (t) {
      return '<button type="button" class="' + (t.id === UI.sub ? 'on' : '') + '" data-sub="' + esc(t.id) + '" onclick="BooksUI.sub(this)">' + esc(t.label) + '</button>';
    }).join('') + '</div>';

    h += '<div class="box no-print"><div class="row between">' +
      '<button type="button" class="btn small" data-delta="-1" onclick="BooksUI.shiftMonth(this)">&lsaquo;</button>' +
      '<div><b>' + esc(ymLabel(ym)) + '</b> ' + badge + '</div>' +
      '<button type="button" class="btn small" data-delta="1" onclick="BooksUI.shiftMonth(this)">&rsaquo;</button>' +
      '</div></div>';

    if (UI.msg) {
      h += '<div class="note no-print"><div class="row between"><span>' + esc(UI.msg) + '</span><button type="button" class="lnk" onclick="BooksUI.clearMsg()">Dismiss</button></div></div>';
    }

    var active = tabs.filter(function (t) { return t.id === UI.sub; })[0];
    if (active) h += active.render({ K: K, ym: ym, status: st, isSecretary: isSecretary() });
    h += '</div>';
    return h;
  }

  /* ----------------------- Subtab 1: Statement Check ----------------------- */
  function renderStatement(ctx) {
    var st = UI.stmt, cards = cardMethods();
    if (!st.method && cards.length) st.method = cards[0];
    var h = '<div class="box"><h2>Statement check</h2>' +
      '<p class="sub">Upload your card statement PDF or CSV, or paste the transaction table. Nothing is sent anywhere; statement text and passwords stay on this phone.</p>' +
      '<div class="grid2">' +
      '<label>Card<select class="in" id="kbCard" onchange="BooksUI.stmtField(\'method\',this.value)">' +
      (cards.length ? cards.map(function (c) { return '<option' + (c === st.method ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') : '<option value="">No cards in Settings</option>') +
      '</select></label>' +
      '<label>Date tolerance (days)<input class="in" id="kbTol" type="number" min="0" max="7" value="' + esc(st.tolDays) + '" onchange="BooksUI.stmtField(\'tolDays\',this.value)"></label>' +
      '<label style="grid-column:1/-1">Bank layout profile<select class="in" id="kbProf" onchange="BooksUI.stmtField(\'profile\',this.value)">' +
      [['auto', 'Auto-detect'], ['hdfc-biz', 'HDFC BizBlack'], ['hdfc-retail', 'HDFC Infinia / Diners'], ['axis-magnus', 'Axis Magnus Burgundy'], ['icici-amazon', 'ICICI Amazon Pay'], ['generic', 'Generic / CSV']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === st.profile ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>';

    h += '<div class="row" style="margin-top:10px;flex-wrap:wrap">' +
      '<label class="btn small" style="margin:0">Upload PDF or CSV<input type="file" id="kbFile" accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain,application/vnd.ms-excel" style="display:none" onchange="BooksUI.pickFile(this)"></label>' +
      (st.fileName ? '<span class="small">' + esc(st.fileName) + '</span>' : '') + '</div>';

    if (st.pdfBusy) h += '<div class="note" id="kbPdfProg">' + esc(st.pdfProgress || 'Reading PDF on this phone...') + '</div>';
    if (st.pdfErr) h += '<div class="note bad">' + esc(st.pdfErr) + '</div>';

    if (UI.pwModal) {
      h += '<div class="inline-dlg" id="kbPwDlg"><b>Statement password required</b>' +
        '<p class="small">' + (UI.pwModal.retry ? '<span style="color:#b3261e">Wrong password. Try again.</span>' : 'Use the password your bank emailed or documented for this statement. It is never stored.') + '</p>' +
        '<div class="row"><input class="in" id="kbPwIn" type="password" placeholder="PDF password" autocomplete="off">' +
        '<button type="button" class="btn primary small" onclick="BooksUI.submitPw()">Unlock</button>' +
        '<button type="button" class="btn small" onclick="BooksUI.cancelPw()">Cancel</button></div></div>';
    }

    h += '<label style="margin-top:8px">Or paste statement text / CSV<textarea class="in" id="kbPaste" placeholder="Paste table rows or CSV here..." oninput="BooksUI.stmtRaw(this.value)">' + esc(st.rawText) + '</textarea></label>' +
      '<div class="row" style="margin-top:8px"><button type="button" class="btn primary" id="kbRun" onclick="BooksUI.runMatchFromBox()">Parse and match</button>' +
      (st.parsed || st.rawText ? '<button type="button" class="btn" onclick="BooksUI.clearStmt()">Clear</button>' : '') + '</div></div>';

    if (st.parsed && st.match) {
      var pr = st.parsed, m = st.match, t = m.totals;
      var closedLock = ctx.status === 'closed' && ctx.isSecretary;
      if (pr.selfCheck.checked) {
        h += '<div class="note ' + (pr.selfCheck.ok ? '' : 'bad') + '" id="kbSelfCheck">' + esc(pr.selfCheck.msg) + '</div>';
      }
      if (pr.unparsed && pr.unparsed.length) {
        h += '<div class="box no-print"><details><summary class="small">Skipped / unparsed lines (' + pr.unparsed.length + ')</summary>' +
          '<ul class="small" style="margin:6px 0 0 18px">' + pr.unparsed.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></details></div>';
      }
      if (m.dupCount > 0) {
        h += '<div class="note warn">Possible duplicate lines detected on the statement (' + m.dupCount + ' line(s) share an exact date and amount). Review carefully; duplicates are never merged automatically.</div>';
      }

      var diffOk = Math.abs(t.unexplainedDiff) < 0.01;
      h += '<div class="box" id="kbMatchSummary"><h3>Reconciliation summary (' + esc(st.method) + ')</h3>' +
        '<div class="chkline"><span>Statement debits (' + t.activeLines + ' active lines)</span><b>' + esc(inrs(t.stmtDebits)) + '</b></div>' +
        (t.stmtRefunds > 0 ? '<div class="chkline"><span>Refunds / credits on statement</span><b style="color:#17803d">-' + esc(inrs(t.stmtRefunds)) + '</b></div>' : '') +
        '<div class="chkline"><span>Net statement spend</span><b>' + esc(inrs(t.stmtNet)) + '</b></div>' +
        '<div class="chkline"><span>Matched Kharcha entries (' + m.matched.length + ')</span><b>' + esc(inrs(t.matchedNet)) + '</b></div>' +
        (t.bankCharges !== 0 ? '<div class="chkline"><span>Confirmed bank charges (' + m.bankChargeLines.length + ')</span><b>' + esc(inrs(t.bankCharges)) + '</b></div>' : '') +
        (m.billPayments.length ? '<div class="chkline"><span>Card bill payments ignored (' + m.billPayments.length + ')</span><span class="small">Excluded</span></div>' : '') +
        '<div class="chkline"><span><b>Unexplained difference</b></span><b data-k="diff" style="color:' + (diffOk ? '#17803d' : '#b3261e') + '">' + esc(inrs(t.unexplainedDiff)) + '</b></div>' +
        '</div>';

      h += '<div class="box" id="kbMissingKharcha"><h3>On statement, missing in Kharcha (' + m.missingInKharcha.length + ')</h3>';
      if (!m.missingInKharcha.length) {
        h += '<p class="small">All statement lines are matched or classified.</p>';
      } else {
        m.missingInKharcha.forEach(function (item) {
          var l = item.line;
          h += '<div class="srow" data-sl="' + esc(l.id) + '"><div>' +
            '<div><b>' + esc(l.desc) + '</b>' + (item.isRefund ? ' <span class="pill good">Refund</span>' : '') + (item.isDup ? ' <span class="pill bad">Possible duplicate</span>' : '') + (item.isBankChargeHint ? ' <span class="pill prep">Bank charge?</span>' : '') + '</div>' +
            '<div class="small">' + esc(l.date) + (item.suggestedCat ? ' - suggested: ' + esc(item.suggestedCat) + ' (' + esc(item.suggestedScope) + ')' : '') + '</div>' +
            (item.dupEntry ? '<div class="small" style="color:#9a1b12">Matches already-matched entry: ' + esc(item.dupEntry.date) + ' ' + esc(item.dupEntry.category) + ' (' + esc(inrs(item.dupEntry.amount)) + '). Check before adding.</div>' : '') +
            (closedLock ? '' : '<div class="acts">' +
            '<button type="button" class="btn small primary" data-id="' + esc(l.id) + '" onclick="BooksUI.openAddMissing(this)">+ Add entry</button>' +
            '<button type="button" class="btn small" data-id="' + esc(l.id) + '" onclick="BooksUI.markCharge(this)">Bank charge</button>' +
            '<button type="button" class="btn small" data-id="' + esc(l.id) + '" onclick="BooksUI.markIgnore(this)">Ignore</button>' +
            '</div>') + '</div><div class="amt">' + esc(inrs(l.signedAmt)) + '</div></div>';
        });
      }
      if (UI.addModal) {
        var am = UI.addModal;
        var cats = ((K && K.state && K.state.lists && K.state.lists.value.categories) || []).map(function (c) { return c.n; });
        var ppl = ((K && K.state && K.state.lists && K.state.lists.value.people) || []).map(function (p) { return p.n; });
        h += '<div class="inline-dlg" id="kbAddDlg"><b>Add missing entry to Kharcha</b><div class="grid2" style="margin-top:8px">' +
          '<label>Category<select class="in" id="kbAddCat">' + cats.map(function (c) { return '<option' + (c === am.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
          '<label>Book<select class="in" id="kbAddScope"><option value="Household"' + (am.scope === 'Household' ? ' selected' : '') + '>Household</option><option value="Business"' + (am.scope === 'Business' ? ' selected' : '') + '>Business</option></select></label>' +
          '<label>Who<select class="in" id="kbAddWho">' + (ppl.length ? ppl : [am.who || 'Owner']).map(function (p) { return '<option' + (p === am.who ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select></label>' +
          '<label>Amount (Rs)<input class="in" value="' + esc(am.amount) + '" disabled></label>' +
          '<label style="grid-column:1/-1">Note<input class="in" id="kbAddNote" maxlength="500" value="' + esc(am.note) + '"></label></div>' +
          '<div class="row" style="margin-top:8px"><button type="button" class="btn primary small" onclick="BooksUI.commitAddMissing()">Save entry</button>' +
          '<button type="button" class="btn small" onclick="BooksUI.cancelAddMissing()">Cancel</button></div></div>';
      }
      h += '</div>';

      h += '<div class="box" id="kbMissingStmt"><h3>In Kharcha, not on this statement (' + m.missingOnStmt.length + ')</h3>';
      if (!m.missingOnStmt.length) {
        h += '<p class="small">Every Kharcha entry in this date window was found on the statement.</p>';
      } else {
        h += '<p class="small">May be logged to the wrong card or billed in the next cycle.</p>';
        m.missingOnStmt.forEach(function (e) {
          h += '<div class="srow"><div><div><b>' + esc(e.category) + '</b>' + (e.note ? ' - ' + esc(e.note) : '') + '</div>' +
            '<div class="small">' + esc(e.date) + ' - ' + esc(e.who) + ' - ' + esc(normScope(e.scope)) + '</div>' +
            '<div class="acts"><button type="button" class="btn small" data-id="' + esc(e.id) + '" onclick="BooksUI.deferEntry(this)">Billed next cycle</button></div></div>' +
            '<div class="amt">' + esc(inrs(e.amount)) + '</div></div>';
        });
      }
      h += '</div>';

      h += '<div class="box"><details><summary>Matched lines (' + m.matched.length + ')</summary>' +
        m.matched.map(function (x) {
          return '<div class="srow"><div><div><b>' + esc(x.line.desc) + '</b></div><div class="small">Stmt ' + esc(x.line.date) + ' &harr; ' + esc(x.entry.category) + ' (' + esc(x.entry.date) + ', ' + esc(normScope(x.entry.scope)) + ')</div></div><div class="amt">' + esc(inrs(x.line.signedAmt)) + '</div></div>';
        }).join('') + '</details></div>';

      var clsCount = m.bankChargeLines.length + m.ignoredLines.length + m.deferredEntries.length;
      if (clsCount > 0) {
        h += '<div class="box no-print" id="kbClassified"><details><summary>Classified &amp; deferred (' + clsCount + ')</summary>';
        m.bankChargeLines.forEach(function (l) {
          h += '<div class="srow"><div><b>' + esc(l.desc) + '</b> <span class="pill prep">Bank charge</span><div class="small">' + esc(l.date) + '</div></div><div class="row"><span class="amt">' + esc(inrs(l.signedAmt)) + '</span><button type="button" class="lnk" data-id="' + esc(l.id) + '" onclick="BooksUI.undoCharge(this)">Undo</button></div></div>';
        });
        m.ignoredLines.forEach(function (l) {
          h += '<div class="srow"><div><b>' + esc(l.desc) + '</b> <span class="pill">Ignored</span><div class="small">' + esc(l.date) + '</div></div><div class="row"><span class="amt">' + esc(inrs(l.signedAmt)) + '</span><button type="button" class="lnk" data-id="' + esc(l.id) + '" onclick="BooksUI.undoIgnore(this)">Undo</button></div></div>';
        });
        m.deferredEntries.forEach(function (e) {
          h += '<div class="srow"><div><b>' + esc(e.category) + '</b> <span class="pill">Next cycle</span><div class="small">' + esc(e.date) + '</div></div><div class="row"><span class="amt">' + esc(inrs(e.amount)) + '</span><button type="button" class="lnk" data-id="' + esc(e.id) + '" onclick="BooksUI.undoDefer(this)">Undo</button></div></div>';
        });
        h += '</details></div>';
      }

      h += '<div class="box" id="kbPtsBox"><h3>Points check (' + esc(st.method) + ')</h3>' +
        '<p class="small">Enter the points the bank credited on this statement to verify against the Cards engine.</p>' +
        '<div class="row"><input class="in" id="kbBankPts" type="number" inputmode="numeric" placeholder="Points credited by bank" value="' + esc(st.bankPts) + '" oninput="BooksUI.stmtField(\'bankPts\',this.value)" style="max-width:210px">' +
        '<button type="button" class="btn primary small" id="kbPtsGo" onclick="BooksUI.runPoints()">Check points</button></div>';
      if (st.ptsOut) {
        var po = st.ptsOut;
        if (po.error) h += '<p class="small" style="color:#b3261e">' + esc(po.error) + '</p>';
        else {
          h += '<div style="margin-top:8px">' +
            '<div class="chkline"><span>Expected by Cards engine (' + esc(po.cardName) + ')</span><b>' + esc(nf(po.expectedPts)) + ' pts</b></div>' +
            '<div class="chkline"><span>Credited by bank</span><b>' + esc(nf(po.bankPts)) + ' pts</b></div>' +
            '<div class="chkline"><span><b>Gap (bank - expected)</b></span><b data-k="ptsgap" style="color:' + (Math.abs(po.gap) <= 10 ? '#17803d' : '#9a5b00') + '">' + esc((po.gap >= 0 ? '+' : '') + nf(po.gap)) + ' pts</b></div>' +
            (po.reasons.length ? '<ul class="small" style="margin:6px 0 6px 18px">' + po.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '') +
            '<details><summary class="small">Line-by-line calculation (' + po.lines.length + ')</summary>' +
            po.lines.map(function (ln) {
              return '<div class="chkline"><span class="small">' + esc(ln.date) + ' - ' + esc(ln.note) + ' (' + esc(inrs(ln.amount)) + ')<br>' + esc(ln.reason) + '</span><b>' + esc(nf(ln.pts)) + '</b></div>';
            }).join('') + '</details></div>';
        }
      }
      h += '</div>';

      var selfCheckBlocked = pr.selfCheck.checked && !pr.selfCheck.ok && !st.overrideSelfCheck;
      h += '<div class="box">';
      if (pr.selfCheck.checked && !pr.selfCheck.ok) {
        h += '<label class="chk" style="margin-bottom:8px"><input type="checkbox" id="kbOverrideCheck" ' + (st.overrideSelfCheck ? 'checked' : '') + ' onchange="BooksUI.toggleSelfCheckOverride(this.checked)"> I reviewed the parsed-vs-printed total mismatch and want to save anyway</label>';
      }
      h += '<button type="button" class="btn primary block" id="kbSaveRec" ' + ((closedLock || selfCheckBlocked) ? 'disabled' : '') + ' onclick="BooksUI.saveReconcile()">Save reconciliation result for ' + esc(ymLabel(ctx.ym)) + '</button>' +
        '<p class="small">Saves only the summary counts, totals and points check (never the statement text or password).</p></div>';
    }
    return h;
  }

  /* ----------------------- Subtab 2: Finance Pack ----------------------- */
  function renderFinance(ctx) {
    var fp = buildFinancePack(ctx.ym);
    var closedLock = ctx.status === 'closed' && ctx.isSecretary;
    var h = '<div class="box"><h2>Finance pack - ' + esc(ymLabel(ctx.ym)) + '</h2>' +
      '<p class="sub">Business expenses paid on cards, grouped by card for reimbursement.</p>' +
      '<div class="chkline"><span>Grand reimbursement total (' + fp.count + ' entries)</span><b data-k="grand">' + esc(inrs(fp.grandTotal)) + '</b></div>' +
      '<div class="chkline"><span>Missing invoice references</span><b style="color:' + (fp.missingInvoices ? '#b3261e' : '#17803d') + '">' + fp.missingInvoices + '</b></div>' +
      '<div class="row no-print" style="margin-top:10px;flex-wrap:wrap">' +
      '<button type="button" class="btn primary small" onclick="BooksUI.exportFinanceCsv()">Download Finance CSV</button>' +
      '<button type="button" class="btn small" onclick="window.print()">Print / Save PDF</button>' +
      '</div></div>';

    if (UI.invModal) {
      var im = UI.invModal;
      h += '<div class="inline-dlg no-print" id="kbInvDlg"><b>Invoice reference for ' + esc(im.label) + '</b>' +
        '<div class="grid2" style="margin-top:8px">' +
        '<label>Invoice number / ref<input class="in" id="kbInvRef" maxlength="80" value="' + esc(im.ref || '') + '" placeholder="e.g. INV-2026-402"></label>' +
        '<label>Drive / file link (optional)<input class="in" id="kbInvLink" maxlength="300" value="' + esc(im.link || '') + '" placeholder="https://drive.google.com/..."></label>' +
        '</div><div class="row" style="margin-top:8px">' +
        '<button type="button" class="btn primary small" onclick="BooksUI.saveInv()">Save invoice</button>' +
        '<button type="button" class="btn small" onclick="BooksUI.cancelInv()">Cancel</button>' +
        '</div></div>';
    }

    if (!fp.groups.length) {
      h += '<div class="box"><p class="small">No Business card expenses recorded in ' + esc(ymLabel(ctx.ym)) + '.</p></div>';
    } else {
      fp.groups.forEach(function (grp) {
        h += '<div class="box"><h3>' + esc(grp.card) + ' - Subtotal ' + esc(inrs(grp.subtotal)) + '</h3>';
        grp.entries.forEach(function (item) {
          var e = item.entry, inv = item.inv;
          h += '<div class="srow"><div>' +
            '<div><b>' + esc(e.category) + '</b>' + (e.note ? ' - ' + esc(e.note) : '') + ' ' +
            (item.hasInv ? '<span class="pill good">' + esc(inv.ref || 'Link attached') + '</span>' : '<span class="pill bad">Missing invoice</span>') + '</div>' +
            '<div class="small">' + esc(e.date) + ' - ' + esc(e.who) +
            (inv.link && /^https:\/\//i.test(inv.link) ? ' - <a href="' + esc(inv.link) + '" target="_blank" rel="noopener">Open link</a>' : '') + '</div>' +
            (closedLock ? '' : '<div class="acts no-print"><button type="button" class="lnk" data-id="' + esc(e.id) + '" onclick="BooksUI.openInv(this)">' + (item.hasInv ? 'Edit invoice' : '+ Add invoice ref') + '</button></div>') +
            '</div><div class="amt">' + esc(inrs(e.amount)) + '</div></div>';
        });
        h += '</div>';
      });
    }
    return h;
  }

  /* ----------------------- Subtab 3: Month Close ----------------------- */
  function renderClose(ctx) {
    var ym = ctx.ym, st = ctx.status, sec = !!ctx.isSecretary;
    var prepOnly = loadPrep(ym);
    var merged = sec ? prepOnly : loadMergedPrep(ym);
    var closed = sec ? null : loadClosed(ym);
    var snap = buildMonthSnapshot(ym), fp = buildFinancePack(ym);
    var cm = cardMethodsSet();
    var activeCards = Object.keys(snap.byMethod).filter(function (m) { return cm[m]; });
    var uncatCount = (K ? K.liveEntries() : []).filter(function (e) {
      if (ymOf(e.date) !== ym) return false;
      if (sec && normScope(e.scope) !== 'Business' && !cm[e.method]) return false;
      return !e.category || !e.method;
    }).length;
    var allFlags = flagsForMonth(ym, sec);
    var openFlags = allFlags.filter(function (f) { return f.open; });

    var h = '';
    if (!sec && st === 'closed' && closed && closed.snapshot) {
      var cs = closed.snapshot;
      var drift = Math.abs(snap.household - cs.household) > 0.01 || Math.abs(snap.business - cs.business) > 0.01 || snap.count !== cs.count;
      if (drift) {
        h += '<div class="note warn" id="kbDrift"><b>Modified after close:</b> entries in ' + esc(ymLabel(ym)) + ' changed since approval (closed Household ' + esc(inrs(cs.household)) + ', Business ' + esc(inrs(cs.business)) + '; live Household ' + esc(inrs(snap.household)) + ', Business ' + esc(inrs(snap.business)) + '). Review and re-close.</div>';
      }
    }

    h += '<div class="box"><h2>' + (sec ? 'Month preparation - ' : 'Month close - ') + esc(ymLabel(ym)) + '</h2>';
    if (!sec) {
      h += '<div class="chkline"><span>Household total</span><b>' + esc(inrs(snap.household)) + '</b></div>';
    }
    h += '<div class="chkline"><span>Business total</span><b>' + esc(inrs(snap.business)) + '</b></div>' +
      '<div class="chkline"><span>Total entries</span><b>' + snap.count + '</b></div>';

    h += '<h3>' + (sec ? 'Preparation checklist' : 'Close checklist') + '</h3>';
    if (!activeCards.length) {
      h += '<div class="chkline"><span>Cards reconciled</span><span class="pill good">No card spend</span></div>';
    } else {
      activeCards.forEach(function (cn) {
        var r = merged.reconciled[cn];
        var pill = !r ? '<span class="pill bad">Not checked</span>' : (Math.abs(r.diff || 0) < 0.01 ? '<span class="pill good">Matched (diff Rs 0)</span>' : '<span class="pill prep">Diff ' + esc(inrs(r.diff)) + '</span>');
        var ptsNote = r && r.bankPts != null ? ' - pts gap ' + (r.ptsGap >= 0 ? '+' : '') + nf(r.ptsGap) : '';
        h += '<div class="chkline"><span>' + esc(cn) + '<span class="small">' + esc(ptsNote) + '</span></span>' + pill + '</div>';
      });
    }
    h += '<div class="chkline"><span>Uncategorised / blank-method entries</span>' + (uncatCount ? '<span class="pill bad">' + uncatCount + ' to fix</span>' : '<span class="pill good">None</span>') + '</div>';
    h += '<div class="chkline"><span>Finance pack invoices (' + fp.count + ' biz card entries)</span>' + (fp.missingInvoices ? '<span class="pill prep">' + fp.missingInvoices + ' missing</span>' : '<span class="pill good">All attached</span>') + '</div>';
    h += '<div class="chkline" id="kbFlagChk"><span>Flagged owner entries</span>' + (openFlags.length ? '<span class="pill bad">' + openFlags.length + ' to review</span>' : '<span class="pill good">None</span>') + '</div>';

    if (allFlags.length) {
      h += '<div id="kbFlagList"><h3>Flagged for owner review (' + openFlags.length + ' open)</h3>';
      allFlags.forEach(function (fl) {
        var hdr = fl.deleted
          ? '<span class="pill bad">entry deleted</span>'
          : ('<b>' + esc(fl.entry.date) + ' - ' + esc(fl.entry.category) + '</b> <span class="small">(' + esc(fl.entry.method) + ', ' + esc(inrs(fl.entry.amount)) + ')</span>');
        var stPill = fl.open ? '<span class="pill prep">Open</span>' : '<span class="pill good">Resolved</span>';
        h += '<div class="srow" data-flag-id="' + esc(fl.id) + '"><div>' +
          '<div>' + hdr + ' ' + stPill + '</div>' +
          '<div class="small">' + esc(fl.note) + (fl.by ? ' - flagged by ' + esc(fl.by) : '') + '</div>' +
          ((!sec && fl.open) ? '<div class="acts no-print"><button type="button" class="btn small" data-id="' + esc(fl.id) + '" data-ym="' + esc(ym) + '" onclick="BooksUI.resolveFlag(this)">Mark resolved</button></div>' : '') +
          '</div></div>';
      });
      h += '</div>';
    }

    if (!sec) {
      var secTouched = (K ? K.liveEntries() : []).filter(function (e) {
        if (ymOf(e.date) !== ym || !e.audit) return false;
        try {
          var au = typeof e.audit === 'string' ? JSON.parse(e.audit) : e.audit;
          return au && ((au.c && au.c !== 'Owner' && au.c !== K.state.me) || (au.u && au.u !== 'Owner' && au.u !== K.state.me));
        } catch (err) { return false; }
      });
      if (secTouched.length) {
        h += '<details style="margin-top:8px"><summary class="small">Entries logged or edited by staff (' + secTouched.length + ')</summary>' +
          secTouched.map(function (e) {
            return '<div class="chkline"><span class="small">' + esc(e.date) + ' - ' + esc(e.category) + ' (' + esc(normScope(e.scope)) + ', ' + esc(e.method) + ')</span><b>' + esc(inrs(e.amount)) + '</b></div>';
          }).join('') + '</details>';
      }
    }

    if (window.BudgetModule && typeof window.BudgetModule.closeSection === 'function' && !sec) {
      h += window.BudgetModule.closeSection(ym);
    }

    var noteVal = sec ? (prepOnly.note || '') : ((closed && closed.note) || merged.note || '');
    h += '<label style="margin-top:10px">' + (sec ? 'Preparation note' : 'Preparation / closing note') +
      '<input class="in" id="kbCloseNote" value="' + esc(noteVal) + '" placeholder="e.g. Checked all statements and finance invoices"' + (sec && st === 'closed' ? ' disabled' : '') + '></label>';

    if (st === 'prepared') {
      h += '<div class="note" style="margin-top:8px">Submitted as <b>Prepared</b> by ' + esc(merged.submittedBy || 'preparer') + '. Awaiting owner approval to close.</div>';
    }
    if (st === 'closed') {
      if (sec) {
        h += '<div class="note" style="margin-top:8px"><b>Closed</b> by owner. This month is read-only.</div>';
      } else if (closed) {
        h += '<div class="note" style="margin-top:8px"><b>Approved &amp; Closed</b> by ' + esc(closed.approvedBy || 'Owner') + ' on ' + esc(closed.approvedAt ? isoOf(new Date(closed.approvedAt)) : '') + '.</div>';
      }
    }

    if (!sec && UI.closeConfirm) {
      h += '<div class="inline-dlg no-print" id="kbCloseConfirm"><b>Checklist items still open</b>' +
        '<p class="small">Some cards are unreconciled, have a difference, Business entries are missing invoice references, or flagged owner entries are still unresolved. Approve and close anyway?</p>' +
        '<div class="row"><button type="button" class="btn primary small" id="kbConfirmCloseBtn" data-force="1" onclick="BooksUI.approveClose(this)">Yes, approve &amp; close</button>' +
        '<button type="button" class="btn small" onclick="BooksUI.cancelCloseConfirm()">Go back</button></div></div>';
    }

    h += '<div class="row no-print" style="margin-top:12px;flex-wrap:wrap">';
    if (st !== 'closed') {
      h += '<button type="button" class="btn" id="kbSubmitPrep" onclick="BooksUI.submitPrepared()">Submit as Prepared</button>';
      if (!sec) {
        h += '<button type="button" class="btn primary" id="kbApproveClose" data-force="0" onclick="BooksUI.approveClose(this)">Approve &amp; Close month</button>';
      }
    } else if (!sec) {
      h += '<button type="button" class="btn danger" id="kbReopen" onclick="BooksUI.reopenMonth()">Reopen month</button>';
    }
    if (!sec) {
      h += '<button type="button" class="btn small" onclick="BooksUI.exportCloseCsv()">Accountant CSV</button>';
      h += '<button type="button" class="btn small" onclick="window.print()">Print summary</button>';
    }
    h += '</div></div>';

    if (!sec) {
      var renderMap = function (obj) {
        var ks = Object.keys(obj || {}).sort(function (a, b) { return (obj[b] || 0) - (obj[a] || 0); });
        if (!ks.length) return '<p class="small">None</p>';
        return ks.map(function (k) { return '<div class="chkline"><span>' + esc(k) + '</span><b>' + esc(inrs(obj[k])) + '</b></div>'; }).join('');
      };
      var bdBody = '<h3>Business by category</h3>' + renderMap(snap.byCat.Business) +
        '<h3>Household by category</h3>' + renderMap(snap.byCat.Household) +
        '<h3>By card / payment method</h3>' + renderMap(snap.byMethod);
      h += '<div class="box no-print"><details><summary>Month breakdown (Business, Household &amp; Cards)</summary>' + bdBody + '</details></div>';
      h += '<div class="box print-only"><h2>Accountant summary - ' + esc(ymLabel(ym)) + '</h2>' + bdBody + '</div>';
    }
    return h;
  }

  /* ======================= Actions (BooksUI) ======================= */
  function redraw() {
    if (K && K.rerender) K.rerender();
  }

  window.BooksUI = {
    sub: function (btn) {
      UI.sub = (btn && btn.getAttribute('data-sub')) || 'statement';
      UI.closeConfirm = false;
      redraw();
    },
    shiftMonth: function (btn) {
      var d = Number((btn && btn.getAttribute('data-delta')) || 0);
      UI.month = shiftYm(activeMonth(), d);
      UI.invModal = null;
      UI.closeConfirm = false;
      redraw();
    },
    clearMsg: function () { UI.msg = ''; redraw(); },
    stmtField: function (k, v) {
      UI.stmt[k] = k === 'tolDays' ? Math.max(0, Math.min(7, Number(v) || 0)) : v;
      if ((k === 'method' || k === 'tolDays') && UI.stmt.parsed) {
        UI.stmt.match = matchStatement(UI.stmt.parsed.lines, K.liveEntries(), {
          method: UI.stmt.method, tolDays: UI.stmt.tolDays,
          bankCharges: UI.stmt.bankCharges, ignored: UI.stmt.ignored, deferred: UI.stmt.deferred
        });
        redraw();
      }
    },
    stmtRaw: function (v) {
      UI.stmt.rawText = v;
      UI.stmt.fileName = '';
    },
    clearStmt: function () {
      UI.stmt.rawText = '';
      UI.stmt.lastParsedText = '';
      UI.stmt.fileName = '';
      UI.stmt.parsed = null;
      UI.stmt.match = null;
      UI.stmt.pdfErr = '';
      UI.stmt.pdfProgress = '';
      resetStmtFlags();
      UI.msg = '';
      redraw();
    },
    pickFile: function (inp) {
      var f = inp && inp.files && inp.files[0];
      if (!f) return;
      UI.stmt.fileName = f.name;
      UI.stmt.pdfErr = '';
      UI.stmt.pdfProgress = '';
      UI.stmt.rawText = '';
      UI.stmt.lastParsedText = '';
      UI.stmt.parsed = null;
      UI.stmt.match = null;
      UI.msg = '';
      resetStmtFlags();

      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        if (f.size > MAX_PDF_BYTES) {
          UI.stmt.pdfBusy = false;
          UI.stmt.pdfErr = 'This PDF is too large (' + (f.size / (1024 * 1024)).toFixed(1) + ' MB). Maximum supported size is 15 MB. Try a single-month statement or CSV instead.';
          inp.value = '';
          redraw();
          return;
        }
        UI.stmt.pdfBusy = true;
        UI.stmt.pdfProgress = 'Reading PDF on this phone...';
        redraw();
        var r = new FileReader();
        r.onload = function () {
          extractPdfText(r.result, function (isRetry, cb) {
            UI.pwModal = { retry: isRetry, cb: cb };
            UI.stmt.pdfBusy = false;
            UI.stmt.pdfProgress = '';
            redraw();
          }, function (pageNo, totalPages) {
            setPdfProgress('Reading page ' + pageNo + ' of ' + totalPages + '...');
          }).then(function (txt) {
            UI.pwModal = null;
            UI.stmt.pdfBusy = false;
            UI.stmt.pdfProgress = '';
            UI.stmt.pdfErr = '';
            UI.stmt.rawText = txt;
            BooksUI.runMatch(txt);
          }).catch(function (err) {
            UI.pwModal = null;
            UI.stmt.pdfBusy = false;
            UI.stmt.pdfProgress = '';
            UI.stmt.pdfErr = (err && err.message) || 'Could not read PDF.';
            redraw();
          });
        };
        r.readAsArrayBuffer(f);
      } else {
        var r2 = new FileReader();
        r2.onload = function () {
          var txt = String(r2.result || '');
          UI.stmt.rawText = txt;
          BooksUI.runMatch(txt);
        };
        r2.readAsText(f);
      }
      inp.value = '';
    },
    submitPw: function () {
      var inp = document.getElementById('kbPwIn');
      var pw = inp ? inp.value : '';
      var cb = UI.pwModal && UI.pwModal.cb;
      UI.pwModal = null;
      UI.stmt.pdfBusy = true;
      UI.stmt.pdfProgress = 'Reading PDF on this phone...';
      redraw();
      if (cb) cb(pw);
    },
    cancelPw: function () {
      var cb = UI.pwModal && UI.pwModal.cb;
      UI.pwModal = null;
      UI.stmt.pdfBusy = false;
      UI.stmt.pdfProgress = '';
      redraw();
      if (cb) cb(null);
    },
    runMatchFromBox: function () {
      var el = document.getElementById('kbPaste');
      BooksUI.runMatch(el ? el.value : UI.stmt.rawText);
    },
    runMatch: function (explicitText) {
      var hasExplicit = arguments.length > 0 && explicitText !== undefined && explicitText !== null;
      var txt = hasExplicit ? String(explicitText) : String(UI.stmt.rawText || '');
      if (txt !== UI.stmt.lastParsedText) resetStmtFlags();
      UI.stmt.rawText = txt;

      if (!txt.trim()) {
        UI.stmt.parsed = null;
        UI.stmt.match = null;
        UI.stmt.lastParsedText = '';
        UI.msg = 'Paste a statement or upload a PDF/CSV first.';
        redraw();
        var emptyBox = document.getElementById('kbPaste');
        if (emptyBox && emptyBox.value !== txt) emptyBox.value = txt;
        return;
      }

      var parsed = parseStatement(txt, UI.stmt.profile);
      if (!parsed.lines.length) {
        UI.stmt.parsed = null;
        UI.stmt.match = null;
        UI.stmt.lastParsedText = '';
        UI.msg = parsed.unparsed && parsed.unparsed.length
          ? 'No valid transaction lines could be recognised (' + parsed.unparsed.length + ' line(s) skipped due to formatting). Check commas in amounts or try another profile.'
          : 'No transaction lines could be recognised. Try CSV or check the bank layout profile.';
        redraw();
        var rawBox = document.getElementById('kbPaste');
        if (rawBox && rawBox.value !== txt) rawBox.value = txt;
        return;
      }

      UI.stmt.lastParsedText = txt;
      UI.stmt.parsed = parsed;
      UI.stmt.match = matchStatement(parsed.lines, K.liveEntries(), {
        method: UI.stmt.method, tolDays: UI.stmt.tolDays,
        bankCharges: UI.stmt.bankCharges, ignored: UI.stmt.ignored, deferred: UI.stmt.deferred
      });
      UI.stmt.ptsOut = null;
      UI.msg = '';
      redraw();
      var box = document.getElementById('kbPaste');
      if (box && box.value !== txt) box.value = txt;
    },
    markCharge: function (btn) {
      var lineId = readId(btn);
      if (!lineId) return;
      UI.stmt.bankCharges[lineId] = true;
      BooksUI.runMatch(UI.stmt.rawText);
    },
    undoCharge: function (btn) {
      var lineId = readId(btn);
      if (!lineId) return;
      delete UI.stmt.bankCharges[lineId];
      BooksUI.runMatch(UI.stmt.rawText);
    },
    markIgnore: function (btn) {
      var lineId = readId(btn);
      if (!lineId) return;
      UI.stmt.ignored[lineId] = true;
      BooksUI.runMatch(UI.stmt.rawText);
    },
    undoIgnore: function (btn) {
      var lineId = readId(btn);
      if (!lineId) return;
      delete UI.stmt.ignored[lineId];
      BooksUI.runMatch(UI.stmt.rawText);
    },
    deferEntry: function (btn) {
      var entryId = readId(btn);
      if (!entryId) return;
      UI.stmt.deferred[entryId] = true;
      BooksUI.runMatch(UI.stmt.rawText);
    },
    undoDefer: function (btn) {
      var entryId = readId(btn);
      if (!entryId) return;
      delete UI.stmt.deferred[entryId];
      BooksUI.runMatch(UI.stmt.rawText);
    },
    toggleSelfCheckOverride: function (v) { UI.stmt.overrideSelfCheck = !!v; redraw(); },
    openAddMissing: function (btn) {
      var lineId = readId(btn);
      var m = UI.stmt.match; if (!m || !lineId) return;
      var item = m.missingInKharcha.filter(function (x) { return x.line.id === lineId; })[0];
      if (!item) return;
      UI.addModal = {
        lineId: lineId,
        date: item.line.date,
        amount: String(Math.abs(item.line.signedAmt)),
        isRefund: item.line.signedAmt < 0,
        category: item.suggestedCat || 'Other',
        scope: item.suggestedScope || 'Household',
        who: (K && K.state && K.state.me) || '',
        note: item.line.desc
      };
      redraw();
    },
    cancelAddMissing: function () { UI.addModal = null; redraw(); },
    commitAddMissing: function () {
      var am = UI.addModal; if (!am) return;
      var catEl = document.getElementById('kbAddCat'), scEl = document.getElementById('kbAddScope'),
        whoEl = document.getElementById('kbAddWho'), noteEl = document.getElementById('kbAddNote');
      var e = saveNewEntry({
        date: am.date,
        amount: am.amount,
        isRefund: am.isRefund,
        category: catEl ? catEl.value : am.category,
        method: UI.stmt.method,
        scope: scEl ? scEl.value : am.scope,
        who: whoEl ? whoEl.value : am.who,
        note: noteEl ? noteEl.value : am.note
      });
      UI.stmt.addedLines[am.lineId] = e.id;
      UI.addModal = null;
      UI.msg = 'Added ' + inrs(e.amount) + ' (' + e.category + ').';
      BooksUI.runMatch(UI.stmt.rawText);
    },
    runPoints: function () {
      var pr = UI.stmt.parsed; if (!pr) return;
      UI.stmt.ptsOut = checkCyclePoints(UI.stmt.method, pr.startDate, pr.endDate, num(UI.stmt.bankPts));
      redraw();
    },
    saveReconcile: function () {
      var ym = activeMonth(), st = UI.stmt;
      if (!st.parsed || !st.match || !st.method) return;
      var row = loadMyWork(ym), t = st.match.totals;
      row.reconciled[st.method] = {
        at: Date.now(),
        stmtStart: st.parsed.startDate,
        stmtEnd: st.parsed.endDate,
        lines: t.activeLines,
        matched: st.match.matched.length,
        bankCharges: t.bankCharges,
        refunds: t.stmtRefunds,
        diff: t.unexplainedDiff,
        bankPts: st.ptsOut && !st.ptsOut.error ? st.ptsOut.bankPts : null,
        expectedPts: st.ptsOut && !st.ptsOut.error ? st.ptsOut.expectedPts : null,
        ptsGap: st.ptsOut && !st.ptsOut.error ? st.ptsOut.gap : null
      };
      if (!saveMyWork(ym, row)) { redraw(); return; }
      UI.msg = 'Saved reconciliation summary for ' + st.method + ' (' + ymLabel(ym) + ').';
      redraw();
    },
    openInv: function (btn) {
      var entryId = readId(btn);
      if (!entryId) return;
      var ym = activeMonth(), src = isSecretary() ? loadPrep(ym) : loadMergedPrep(ym), inv = src.invoices[entryId] || {};
      var e = K && K.state && K.state.entries && K.state.entries[entryId];
      UI.invModal = { entryId: entryId, label: e ? (e.date + ' ' + inrs(e.amount)) : entryId, ref: inv.ref || '', link: inv.link || '' };
      redraw();
    },
    cancelInv: function () { UI.invModal = null; redraw(); },
    saveInv: function () {
      var im = UI.invModal; if (!im) return;
      var ref = String((document.getElementById('kbInvRef') || {}).value || '').trim().slice(0, 80);
      var link = String((document.getElementById('kbInvLink') || {}).value || '').trim().slice(0, 300);
      if (link && !/^https:\/\//i.test(link)) { UI.msg = 'Invoice link must start with https:// (or leave blank and enter an invoice number).'; redraw(); return; }
      var ym = activeMonth(), row = loadMyWork(ym);
      if (!ref && !link) {
        if (!isSecretary() && loadPrep(ym).invoices[im.entryId]) row.invoices[im.entryId] = { cleared: true };
        else delete row.invoices[im.entryId];
      } else {
        row.invoices[im.entryId] = { ref: ref, link: link };
      }
      saveMyWork(ym, row);
      UI.invModal = null;
      UI.msg = 'Invoice reference saved.';
      redraw();
    },
    resolveFlag: function (btn) {
      if (isSecretary()) return;
      var entryId = readId(btn);
      var ym = (btn && btn.getAttribute('data-ym')) || activeMonth();
      if (!entryId || !/^\d{4}-\d{2}$/.test(ym)) return;
      var own = loadOwn(ym);
      own.resolvedFlags[entryId] = { at: Date.now(), by: (K && K.state && K.state.me) || 'Owner' };
      if (!saveWorkRow('close-own-' + ym, own)) { redraw(); return; }
      UI.msg = 'Marked flagged entry as resolved.';
      redraw();
    },
    submitPrepared: function () {
      var ym = activeMonth();
      if (monthStatus(ym) === 'closed') {
        UI.msg = ymLabel(ym) + ' is already closed.';
        redraw();
        return;
      }
      var noteEl = document.getElementById('kbCloseNote');
      var note = noteEl ? String(noteEl.value || '').trim().slice(0, 300) : '';
      var row = loadMyWork(ym);
      row.submittedAt = Date.now();
      row.submittedBy = (K && K.state && K.state.me) || (isSecretary() ? 'Assistant' : 'Owner');
      row.note = note;
      if (!saveMyWork(ym, row)) { redraw(); return; }
      UI.msg = ymLabel(ym) + ' submitted as Prepared for approval.';
      redraw();
    },
    approveClose: function (btn) {
      if (isSecretary()) return;
      var force = !!(btn && btn.getAttribute('data-force') === '1');
      var ym = activeMonth(), merged = loadMergedPrep(ym), snap = buildMonthSnapshot(ym), fp = buildFinancePack(ym), cm = cardMethodsSet();
      var activeCards = Object.keys(snap.byMethod).filter(function (m) { return cm[m]; });
      var openFlags = flagsForMonth(ym, false).filter(function (f) { return f.open; });
      var openItems = openFlags.length > 0 || fp.missingInvoices > 0 || activeCards.some(function (c) { var r = merged.reconciled[c]; return !r || Math.abs(r.diff || 0) >= 0.01; });
      if (openItems && !force) {
        UI.closeConfirm = true;
        redraw();
        return;
      }
      UI.closeConfirm = false;
      var noteEl = document.getElementById('kbCloseNote');
      var note = noteEl ? String(noteEl.value || '').trim().slice(0, 300) : '';
      var now = Date.now(), me = (K && K.state && K.state.me) || 'Owner';
      saveClosed(ym, { v: 1, approvedAt: now, approvedBy: me, note: note, snapshot: snap });
      var idx = loadIndex();
      idx.months[ym] = { status: 'closed', closedAt: now, closedBy: me };
      saveIndex(idx);
      UI.msg = ymLabel(ym) + ' approved and closed.';
      redraw();
    },
    cancelCloseConfirm: function () { UI.closeConfirm = false; redraw(); },
    reopenMonth: function () {
      if (isSecretary()) return;
      var ym = activeMonth(), idx = loadIndex();
      idx.months[ym] = { status: 'open', reopenedAt: Date.now(), reopenedBy: (K && K.state && K.state.me) || 'Owner' };
      saveIndex(idx);
      UI.msg = ymLabel(ym) + ' reopened for edits.';
      redraw();
    },
    exportFinanceCsv: function () {
      var ym = activeMonth(), fp = buildFinancePack(ym);
      var rows = [['Card', 'Date', 'Amount', 'Category', 'Who', 'Note', 'Invoice_Ref', 'Invoice_Link']];
      fp.groups.forEach(function (g) {
        g.entries.forEach(function (it) {
          var e = it.entry, inv = it.inv;
          rows.push([g.card, e.date, Number(e.amount), e.category, e.who, e.note, inv.ref || 'MISSING', inv.link || '']);
        });
        rows.push([g.card + ' SUBTOTAL', '', g.subtotal, '', '', '', '', '']);
      });
      rows.push(['GRAND TOTAL', '', fp.grandTotal, '', '', '', '', '']);
      downloadFile('kharcha-finance-' + ym + '.csv', 'text/csv', '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'));
    },
    exportCloseCsv: function () {
      if (isSecretary()) return;
      var ym = activeMonth(), merged = loadMergedPrep(ym);
      var es = (K ? K.liveEntries() : []).filter(function (e) { return ymOf(e.date) === ym; });
      var rows = [['Scope', 'Date', 'Amount', 'Category', 'Paid by', 'Who', 'Note', 'Invoice_Ref']];
      es.sort(function (a, b) { return normScope(a.scope).localeCompare(normScope(b.scope)) || a.date.localeCompare(b.date); }).forEach(function (e) {
        var sc = normScope(e.scope);
        var inv = merged.invoices[e.id] || {};
        rows.push([sc, e.date, Number(e.amount), e.category, e.method, e.who, e.note, inv.ref || '']);
      });
      downloadFile('kharcha-close-' + ym + '.csv', 'text/csv', '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'));
    }
  };

  /* ======================= Public APIs & Module Registration ======================= */
  window.CloseCore = {
    parseDateAny: parseDateAny,
    parseSignedAmt: parseSignedAmt,
    classifyLine: classifyLine,
    parseStatement: parseStatement,
    itemsToLines: itemsToLines,
    extractPdfText: extractPdfText,
    matchStatement: matchStatement,
    checkCyclePoints: checkCyclePoints,
    buildFinancePack: buildFinancePack,
    buildMonthSnapshot: buildMonthSnapshot,
    monthStatus: monthStatus,
    loadIndex: loadIndex,
    loadPrep: loadPrep,
    loadOwn: loadOwn,
    loadMergedPrep: loadMergedPrep,
    loadClosed: loadClosed,
    flagEntry: flagEntry,
    getEntryFlag: getEntryFlag,
    flagsForMonth: flagsForMonth
  };

  window.KharchaBooks = {
    registerSubtab: function (def) {
      if (!def || !def.id || typeof def.render !== 'function') return;
      SUBTABS = SUBTABS.filter(function (t) { return t.id !== def.id; });
      SUBTABS.push(def);
      redraw();
    },
    setSubtab: function (id) { UI.sub = id; redraw(); },
    month: activeMonth,
    setMonth: function (ym) { UI.month = ym; redraw(); }
  };

  var mod = {
    id: 'books',
    label: 'Books',
    icon: '\uD83D\uDCD2',
    render: function (k) { K = k; return renderHost(); },
    // Contract: returns null (allow) or { warn: true, msg: string } only
    beforeEntrySave: function (entry) {
      if (!entry || !entry.date) return null;
      var ym = ymOf(entry.date);
      if (monthStatus(ym) === 'closed') {
        return { warn: true, msg: ymLabel(ym) + ' is closed.' };
      }
      return null;
    },
    onListRename: function (kind, ren) {
      if (kind === 'categories' && window.BudgetModule && typeof window.BudgetModule.onListRename === 'function') {
        window.BudgetModule.onListRename(kind, ren);
      }
      if (kind !== 'methods' || !ren || !K || !K.state || !K.state.modules) return;
      Object.keys(K.state.modules).forEach(function (mid) {
        if (mid.indexOf('close-prep-') !== 0 && mid.indexOf('close-own-') !== 0) return;
        var row = getMod(mid, null);
        if (!row || !row.reconciled) return;
        var changed = false;
        Object.keys(row.reconciled).forEach(function (oldM) {
          if (ren[oldM]) {
            row.reconciled[ren[oldM]] = row.reconciled[oldM];
            delete row.reconciled[oldM];
            changed = true;
          }
        });
        if (changed) setMod(mid, row);
      });
    }
  };

  if (window.Kharcha && window.Kharcha.registerModule) {
    K = window.Kharcha;
    window.Kharcha.registerModule(mod);
  } else if (window.console) {
    console.warn('module-close.js: window.Kharcha is not ready; load this script after the core script.');
  }
})();
