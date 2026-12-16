// Production, pure (runs in node): revisions (colours and asterisks), locked scene numbers and pages, snapshots and
// comparing them, takes, spoken commands for voice typing, scene times, and the numbers behind the analytics.
//
// Project fields (filled in by PR.tidy):
//   p.rev   = { lv, on, base: { o: [ids in order], h: { id: hash } } | null, at, hist: [{ lv, at }] }
//             lv is the revision colour in use (COLORS index); while on, every line that differs from base is marked.
//             Finishing (or starting the next colour) writes the marks into the lines as b.rv, which stays.
//   p.lock  = { sc: scene numbers locked (they live in b.n), pages: [first id of each page] | null, at }
//   p.takes = { blockId: [{ x, at }] }      other versions of a line
//   p.log   = { 'YYYY-MM-DD': words }        the script's word count at the end of each day it was saved
//   p.cast  = { NAME: { v, pitch, rate } , '': narrator }   voices for the table read
//   scene times live with the scene: p.sm[id].tm = [{ ms, at, how: 'watch' | 'read' }]
(function (SW) {
  'use strict';
  var C = SW.C;
  var PR = SW.PR = {};

  // The industry order of revision colours: [key, name, paper colour, mark colour].
  PR.COLORS = [
    ['white', 'White', '#FFFFFF', '#6B7B8C'], ['blue', 'Blue', '#BFD7F2', '#3D6FB0'], ['pink', 'Pink', '#F6C9D6', '#C2507A'],
    ['yellow', 'Yellow', '#F7EAA0', '#A88A12'], ['green', 'Green', '#C6E3B4', '#4E8F3A'], ['goldenrod', 'Goldenrod', '#E9C77A', '#A9761A'],
    ['buff', 'Buff', '#EFDFBE', '#9A7B45'], ['salmon', 'Salmon', '#F5BCA6', '#C25E3C'], ['cherry', 'Cherry', '#E99AA5', '#B0283E'],
    ['tan', 'Tan', '#DCC3A0', '#8A6A3C'], ['white2', 'Second White', '#FFFFFF', '#55606D'], ['blue2', 'Second Blue', '#BFD7F2', '#2F5A94'],
    ['pink2', 'Second Pink', '#F6C9D6', '#A8406A'], ['yellow2', 'Second Yellow', '#F7EAA0', '#8E740D']
  ];
  PR.colorName = function (lv) { return (PR.COLORS[lv] || PR.COLORS[0])[1]; };

  function hash(b) { return b.t + '|' + b.x + (b.d ? '^' : ''); }
  PR.hash = hash;

  PR.tidy = function (p) {
    if (!p.rev || typeof p.rev !== 'object') p.rev = {};
    var r = p.rev;
    r.lv = Math.max(0, Math.min(PR.COLORS.length - 1, Math.floor(+r.lv || 0)));
    r.on = !!r.on && !!r.base;
    if (!r.base || typeof r.base !== 'object' || !Array.isArray(r.base.o) || !r.base.h) { r.base = null; r.on = false; }
    if (!Array.isArray(r.hist)) r.hist = [];
    if (!p.lock || typeof p.lock !== 'object') p.lock = {};
    p.lock.sc = !!p.lock.sc;
    if (!Array.isArray(p.lock.pages) || p.lock.pages.length < 2) p.lock.pages = null;
    if (!p.takes || typeof p.takes !== 'object') p.takes = {};
    Object.keys(p.takes).forEach(function (k) {
      if (!Array.isArray(p.takes[k])) { delete p.takes[k]; return; }
      p.takes[k] = p.takes[k].filter(function (t) { return t && typeof t.x === 'string'; });
      if (!p.takes[k].length) delete p.takes[k];
    });
    if (!p.log || typeof p.log !== 'object') p.log = {};
    if (!p.cast || typeof p.cast !== 'object') p.cast = {};
    if (p.sm) Object.keys(p.sm).forEach(function (k) {
      var m = p.sm[k];
      if (m && m.tm !== undefined) { if (!Array.isArray(m.tm)) delete m.tm; else m.tm = m.tm.filter(function (t) { return t && isFinite(t.ms) && t.ms > 0; }); }
    });
    return p;
  };

  // ---------- revisions ----------
  function snapshotBase(blocks) {
    var o = [], h = {};
    blocks.forEach(function (b) { o.push(b.id); h[b.id] = hash(b); });
    return { o: o, h: h };
  }
  /** The lines changed in the revision now going: { id: true }. A cut line marks the line that now stands in its place. */
  PR.changed = function (p, blocks) {
    var r = p.rev, out = {};
    if (!r || !r.on || !r.base) return out;
    var now = {};
    blocks.forEach(function (b) { now[b.id] = 1; if (!(b.id in r.base.h) || r.base.h[b.id] !== hash(b)) out[b.id] = true; });
    var o = r.base.o;
    for (var k = 0; k < o.length; k++) {
      if (now[o[k]]) continue;
      var j = k + 1;
      while (j < o.length && !now[o[j]]) j++;
      if (j < o.length) out[o[j]] = true;
      else { j = k - 1; while (j >= 0 && !now[o[j]]) j--; if (j >= 0) out[o[j]] = true; }
    }
    // A printed line only: marks on notes and synopses mean nothing on paper, so they go to the next printed line.
    return out;
  };
  /** The revision mark of every marked line by index: { i: lv }. */
  PR.marks = function (p, blocks) {
    var ch = PR.changed(p, blocks), out = {}, lv = p.rev ? p.rev.lv : 0;
    blocks.forEach(function (b, i) {
      if (ch[b.id] && lv > 0) out[i] = lv;
      else if (b.rv > 0) out[i] = b.rv;
    });
    return out;
  };
  /** The lines with this revision's marks written into them (new objects for the ones that change). */
  PR.commit = function (p, blocks) {
    var ch = PR.changed(p, blocks), lv = p.rev.lv;
    if (!lv) return blocks;
    return blocks.map(function (b) { return ch[b.id] && b.rv !== lv ? Object.assign({}, b, { rv: lv }) : b; });
  };
  /** Starts marking changes in colour lv. Answers the lines (with any marks so far written in). */
  PR.start = function (p, blocks, lv, now) {
    var out = p.rev.on ? PR.commit(p, blocks) : blocks;
    p.rev.lv = lv; p.rev.on = true; p.rev.base = snapshotBase(out); p.rev.at = now || 0;
    p.rev.hist.push({ lv: lv, at: now || 0 });
    return out;
  };
  PR.finish = function (p, blocks) {
    var out = p.rev.on ? PR.commit(p, blocks) : blocks;
    p.rev.on = false; p.rev.base = null;
    return out;
  };
  /** A clean draft: every mark gone (the text stays). */
  PR.clearMarks = function (p, blocks) {
    p.rev.on = false; p.rev.base = null;
    return blocks.map(function (b) { if (!b.rv) return b; var c = Object.assign({}, b); delete c.rv; return c; });
  };
  /** The next colour after the last one used. */
  PR.nextLevel = function (p) { var h = p.rev.hist; var last = h.length ? h[h.length - 1].lv : 0; return Math.min(PR.COLORS.length - 1, Math.max(p.rev.lv, last) + 1); };

  // ---------- locks ----------
  /** Every scene heading given its number now, to keep. */
  PR.lockScenes = function (blocks) {
    var sc = C.scenes(blocks), at = {};
    sc.forEach(function (s) { at[s.i] = s.n; });
    return blocks.map(function (b, i) { return at[i] !== undefined && b.n !== at[i] ? Object.assign({}, b, { n: at[i] }) : b; });
  };
  PR.unlockScenes = function (blocks) {
    return blocks.map(function (b) { if (b.t !== 'scene' || !b.n) return b; var c = Object.assign({}, b); delete c.n; return c; });
  };
  /** A scene taken out but kept in the numbering: its heading says OMITTED and everything under it goes. */
  PR.omit = function (blocks, i) {
    var end = i + 1;
    while (end < blocks.length && blocks[end].t !== 'scene' && blocks[end].t !== 'section') end++;
    var h = Object.assign({}, blocks[i], { x: 'OMITTED' });
    delete h.fr; delete h.fo;
    return blocks.slice(0, i).concat([h], blocks.slice(end));
  };

  // ---------- snapshots: comparing two versions ----------
  /** The lines of b compared with a, in order: [{ op: 'same' | 'add' | 'del' | 'edit', a, b }]. A line whose id is the
   *  same in both but whose words changed is an edit. */
  PR.diff = function (A, B) {
    var n = A.length, m = B.length, ka = A.map(key), kb = B.map(key);
    function key(b) { return b.id + '\u0001' + hash(b); }
    // Same id: line up by id first (cheap and right for edits); fall back to text for lines that were retyped.
    var ida = A.map(function (b) { return b.id; }), idb = B.map(function (b) { return b.id; });
    var lcs = lcsTable(ida, idb), out = [], i = 0, j = 0;
    while (i < n && j < m) {
      if (ida[i] === idb[j]) { out.push({ op: ka[i] === kb[j] ? 'same' : 'edit', a: A[i], b: B[j] }); i++; j++; }
      else if (lcs(i + 1, j) >= lcs(i, j + 1)) { out.push({ op: 'del', a: A[i] }); i++; }
      else { out.push({ op: 'add', b: B[j] }); j++; }
    }
    while (i < n) out.push({ op: 'del', a: A[i++] });
    while (j < m) out.push({ op: 'add', b: B[j++] });
    // A deleted line and an added one with the same words are the same line, moved or retyped.
    return out.filter(function (d, k) {
      if (d.op !== 'add') return true;
      for (var q = Math.max(0, k - 3); q < Math.min(out.length, k + 4); q++) {
        var e = out[q];
        if (e.op === 'del' && !e.gone && hash(e.a) === hash(d.b)) { e.gone = true; d.op = 'same'; d.a = e.a; return true; }
      }
      return true;
    }).filter(function (d) { return !d.gone; });
  };
  function lcsTable(a, b) {
    var n = a.length, m = b.length, W = m + 1;
    var t = new Uint16Array((n + 1) * W > 0 ? (n + 1) * W : 1);
    if ((n + 1) * W > 9e6) {
      // Very long scripts: an id map is enough (ids are unique).
      var pos = {}; b.forEach(function (x, k) { pos[x] = k; });
      return function (i, j) { return a[i] !== undefined && pos[a[i]] !== undefined && pos[a[i]] >= j ? 1 : 0; };
    }
    for (var i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) t[i * W + j] = a[i] === b[j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
    return function (i, j) { return t[i * W + j]; };
  }
  /** Counts for a diff: lines added, cut and changed, and words more or fewer. */
  PR.diffSummary = function (d) {
    var s = { add: 0, del: 0, edit: 0, words: 0 };
    var w = function (b) { return b && b.x.trim() ? b.x.trim().split(/\s+/).length : 0; };
    d.forEach(function (x) {
      if (x.op === 'add') { s.add++; s.words += w(x.b); }
      else if (x.op === 'del') { s.del++; s.words -= w(x.a); }
      else if (x.op === 'edit') { s.edit++; s.words += w(x.b) - w(x.a); }
    });
    return s;
  };

  // ---------- voice typing: spoken commands into lines Write by hand understands ----------
  var TIMES = 'day|night|morning|evening|dawn|dusk|later|continuous|afternoon|sunset|sunrise';
  /** "new scene interior kitchen night", "Helena says we go now period", "parenthetical quietly", "cut to",
   *  "action she runs", "new line": into the handwriting form (INT. KITCHEN - NIGHT, HELENA / We go now., ...). */
  PR.spoken = function (text) {
    var s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
    var P = [[/ (full stop|period) /gi, '. '], [/ comma /gi, ', '], [/ question mark /gi, '? '], [/ exclamation (mark|point) /gi, '! '],
      [/ colon /gi, ': '], [/ (dash|hyphen) /gi, ' - '], [/ (ellipsis|dot dot dot) /gi, '... '], [/ open (bracket|parenthesis) /gi, ' ('], [/ close (bracket|parenthesis) /gi, ') ']];
    P.forEach(function (r) { s = s.replace(r[0], r[1]); s = s.replace(r[0], r[1]); });
    s = s.replace(/ (new|next) (line|paragraph) /gi, '\n');
    s = s.replace(/ (?:new )?scene(?: heading)? (interior|exterior|inside|outside|int|ext)\.? (.+?)(?: (?:-|,|\.)?\s*(day|night|morning|evening|dawn|dusk|later|continuous|afternoon|sunset|sunrise))?(?=[.,]? *(?:\n| (?:new|next) (?:line|paragraph)| new action | cut to| [A-Za-z']+(?: [A-Za-z']+)? says |$))/gi,
      function (m, io, place, time) {
        var pre = /^(int|interior|inside)$/i.test(io) ? 'INT.' : 'EXT.';
        place = place.replace(/[.,]+$/, '').trim();
        return '\n' + pre + ' ' + place.toUpperCase() + (time ? ' - ' + time.toUpperCase() : '') + '\n';
      });
    s = s.replace(/ (smash cut to|cut to|dissolve to|fade out|fade in)[.:]? /gi, function (m, t) { t = t.toUpperCase(); return '\n\n' + (/^FADE IN/.test(t) ? 'FADE IN:' : /^FADE OUT/.test(t) ? 'FADE OUT.' : t + ':') + '\n\n'; });
    s = s.replace(/ new action /gi, '\n\n');
    s = s.replace(/(^|\n| )([A-Za-z']+(?: [A-Za-z']+)?) says,? /g, function (m, a, who) {
      if (/^(she|he|it|they|this|that|which|who|and|but|then)$/i.test(who.split(' ').pop())) return m;
      return a.replace(/ $/, '') + '\n\n' + who.toUpperCase() + '\n';
    });
    // A parenthetical is a word or two ("quietly", "to herself"), or everything up to "end parenthetical".
    s = s.replace(/[ \n]parenthetical (.+?) (?:end|close) parenthetical /gi, function (m, x) { return '\n(' + x.trim() + ')\n'; });
    s = s.replace(/[ \n]parenthetical ((?:to|at|into|under|over|beat|off|on|re) [^\s.,]+|[^\s.,]+)[.,]? */gi, function (m, x) { return '\n(' + x.trim() + ')\n'; });
    return s.split('\n').map(function (l) {
      l = l.trim().replace(/ ([.,?!:])/g, '$1');
      return l.length && !/^[A-Z]/.test(l) && !/^\(/.test(l) ? l.charAt(0).toUpperCase() + l.slice(1) : l;
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };

  // ---------- time ----------
  /** 83500 ms as "1:23". */
  PR.clock = function (ms) {
    var t = Math.max(0, Math.round(ms / 1000)), m = Math.floor(t / 60), s = t % 60;
    return m >= 60 ? Math.floor(m / 60) + ':' + pad(m % 60) + ':' + pad(s) : m + ':' + pad(s);
  };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /** A page is about a minute on screen. */
  PR.estimate = function (lines, perPage) { return Math.round(lines / perPage * 60000); };
  PR.day = function (t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  /** Today's word count into the log (the last 400 days are kept). */
  PR.logWords = function (p, words, t) {
    var k = PR.day(t);
    if (p.log[k] === words) return false;
    p.log[k] = words;
    var keys = Object.keys(p.log).sort();
    while (keys.length > 400) delete p.log[keys.shift()];
    return true;
  };
  /** Words written on each of the last n days (a day's total less the day before it that has one). */
  PR.daily = function (p, n, t) {
    var keys = Object.keys(p.log).sort(), out = [];
    for (var k = n - 1; k >= 0; k--) {
      var d = PR.day(t - k * 86400000), prev = null;
      for (var q = keys.length - 1; q >= 0; q--) if (keys[q] < d) { prev = p.log[keys[q]]; break; }
      out.push({ d: d, w: p.log[d] === undefined ? 0 : p.log[d] - (prev === null ? p.log[d] : prev) });
    }
    return out;
  };

  // ---------- the numbers behind the analytics ----------
  var TIME_RE = new RegExp('(?:-|–|—)\\s*(' + TIMES + '|[A-Z ]+)\\s*$', 'i');
  PR.report = function (p, blocks, st) {
    var L = st.layout, per = L.perPage, sc = st.scenes;
    var R = { pages: st.pages, exact: st.exact, scenes: sc.length, words: st.words, dlg: st.dialogueWords, act: st.actionWords,
      intExt: { INT: 0, EXT: 0, 'INT/EXT': 0, other: 0 }, dayNight: {}, places: {}, chars: {}, pace: [], longest: [], speeches: [] };
    sc.forEach(function (s, k) {
      var h = C.heading(blocks[s.i].x), pre = h.pre.replace(/\.$/, '');
      var ie = /INT.*EXT|I\/E|EXT.*INT/.test(pre) ? 'INT/EXT' : /^INT/.test(pre) ? 'INT' : /^EXT/.test(pre) ? 'EXT' : 'other';
      R.intExt[ie] += s.len;
      var tm = (blocks[s.i].x.toUpperCase().match(TIME_RE) || [])[1];
      tm = tm ? tm.trim() : 'NOT SAID';
      R.dayNight[tm] = (R.dayNight[tm] || 0) + 1;
      var place = (h.place || blocks[s.i].x.replace(/^(INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]+/i, '').replace(TIME_RE, '')).trim().toUpperCase() || 'NO PLACE';
      place = place.replace(/\s*-\s*$/, '');
      if (!R.places[place]) R.places[place] = { n: 0, lines: 0 };
      R.places[place].n++; R.places[place].lines += s.len;
      var dl = 0, ac = 0, cur = null;
      for (var i = s.i; i < s.end; i++) {
        var b = blocks[i], w = b.x.trim() ? b.x.trim().split(/\s+/).length : 0;
        if (b.t === 'character') cur = C.name(b.x);
        else if (b.t === 'dialogue') {
          dl += w;
          if (cur) {
            var c = R.chars[cur] || (R.chars[cur] = { words: 0, speeches: 0, scenes: {}, first: 0 });
            c.words += w; c.scenes[s.id] = 1;
            if (!c.first) c.first = (L.start[i] || s.page);
            R.speeches.push({ who: cur, words: w, i: i, n: s.n });
          }
        } else if (b.t === 'action') ac += w;
        if (b.t === 'character' && cur) { var c2 = R.chars[cur] || (R.chars[cur] = { words: 0, speeches: 0, scenes: {}, first: 0 }); c2.speeches++; c2.scenes[s.id] = 1; if (!c2.first) c2.first = L.start[i] || s.page; }
      }
      R.pace.push({ n: s.n, i: s.i, dl: dl, ac: ac, len: s.len });
      var m = p.sm && p.sm[s.id], tms = m && m.tm ? m.tm : [];
      R.longest.push({ n: s.n, i: s.i, id: s.id, head: s.head, len: s.len, eighths: s.eighths, timed: tms.length ? tms[tms.length - 1].ms : 0, est: PR.estimate(s.len, per) });
    });
    R.chars = Object.keys(R.chars).map(function (n) { var c = R.chars[n]; return { name: n, words: c.words, speeches: c.speeches, scenes: Object.keys(c.scenes).length, sceneIds: c.scenes, first: c.first }; })
      .sort(function (a, b) { return b.words - a.words || b.speeches - a.speeches || (a.name < b.name ? -1 : 1); });
    R.places = Object.keys(R.places).map(function (k) { return { name: k, n: R.places[k].n, lines: R.places[k].lines }; }).sort(function (a, b) { return b.lines - a.lines || b.n - a.n; });
    R.timed = R.longest.filter(function (x) { return x.timed; });
    R.longest = R.longest.slice().sort(function (a, b) { return b.len - a.len; });
    R.speeches.sort(function (a, b) { return b.words - a.words; });
    R.speeches = R.speeches.slice(0, 5);
    R.perPage = per;
    return R;
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
