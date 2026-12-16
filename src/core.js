// Scriptwright core: the script model, element rules, names, suggestions, page counting and numbers.
// Pure: no DOM, no clock. Runs in node (tests) and in the app.
(function (SW) {
  'use strict';

  // Every element a block can be. "Printed" ones go on the page; notes, sections and synopses never do.
  var TYPES = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'note', 'section', 'synopsis'];
  var LABEL = { scene: 'Scene', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue',
    transition: 'Transition', note: 'Note', section: 'Section', synopsis: 'Synopsis' };
  var SHORT = { scene: 'Scene', action: 'Action', character: 'Char', paren: 'Paren', dialogue: 'Dial',
    transition: 'Trans', note: 'Note', section: 'Section', synopsis: 'Synopsis' };
  var PRINTED = { scene: 1, action: 1, character: 1, paren: 1, dialogue: 1, transition: 1 };
  var UPPER = { scene: 1, character: 1, transition: 1 };

  // Enter at the end of a block makes this kind of block next (the Final Draft habits).
  var ENTER = { scene: 'action', action: 'action', character: 'dialogue', paren: 'dialogue', dialogue: 'action',
    transition: 'scene', note: 'action', section: 'scene', synopsis: 'action' };
  // Enter on an empty block changes it instead of adding another empty one.
  var EMPTY_ENTER = { dialogue: 'action', paren: 'dialogue', character: 'action', transition: 'action' };
  // Swiping the pill or ribbon walks this ring.
  var CYCLE = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition'];

  /** What Tab does in a block. Answers { set: type } to change this block, or { add: type } to add a block after it. */
  function tab(t, empty, back) {
    if (back) {
      return { set: { action: 'scene', scene: 'transition', character: 'action', transition: 'character',
        paren: 'character', dialogue: 'character', note: 'action', section: 'action', synopsis: 'action' }[t] || 'action' };
    }
    switch (t) {
      case 'action': return { set: 'character' };
      case 'character': return empty ? { set: 'transition' } : { add: 'paren' };
      case 'paren': return empty ? { set: 'dialogue' } : { add: 'dialogue' };
      case 'dialogue': return empty ? { set: 'paren' } : { add: 'paren' };
      case 'transition': return { set: 'scene' };
      case 'scene': return { set: 'action' };
      default: return { set: 'action' };
    }
  }

  function cycle(t, dir) {
    var i = CYCLE.indexOf(t);
    if (i < 0) return dir > 0 ? CYCLE[0] : CYCLE[CYCLE.length - 1];
    return CYCLE[(i + (dir > 0 ? 1 : CYCLE.length - 1)) % CYCLE.length];
  }

  // ---------- ids ----------
  var idn = 0;
  /** A block or project id. Uses a counter and, in the app, the time: ids only need to be unique, never repeatable. */
  function uid(p) {
    idn = (idn + 1) % 1679616;
    var t = (typeof Date !== 'undefined' ? Date.now() : 0).toString(36);
    return (p || 'b') + t + idn.toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }

  function block(t, x, extra) {
    var b = { id: uid('b'), t: t, x: x || '' };
    if (extra) for (var k in extra) b[k] = extra[k];
    return b;
  }

  function newProject(title, blocks) {
    return {
      v: 1, id: uid('p'), title: title || 'Untitled',
      tp: { title: title || 'Untitled', credit: 'Written by', author: '', source: '', draft: '', contact: '' },
      blocks: blocks && blocks.length ? blocks : [block('scene', '')],
      chars: {}, pins: [], scratch: [], made: 0, saved: 0
    };
  }

  /** Repairs anything missing in a project read from a file or an older version. Safe to run twice. */
  function tidy(p) {
    if (!p || typeof p !== 'object') p = {};
    p.v = 1;
    if (!p.id) p.id = uid('p');
    if (typeof p.title !== 'string' || !p.title) p.title = 'Untitled';
    if (!p.tp || typeof p.tp !== 'object') p.tp = {};
    ['title', 'credit', 'author', 'source', 'draft', 'contact'].forEach(function (k) { if (typeof p.tp[k] !== 'string') p.tp[k] = k === 'title' ? p.title : ''; });
    if (!Array.isArray(p.blocks)) p.blocks = [];
    var seen = {};
    p.blocks = p.blocks.filter(function (b) { return b && typeof b === 'object'; }).map(function (b) {
      var n = { id: typeof b.id === 'string' && b.id && !seen[b.id] ? b.id : uid('b'), t: TYPES.indexOf(b.t) >= 0 ? b.t : 'action', x: typeof b.x === 'string' ? b.x : '' };
      if (b.d && n.t === 'character') n.d = 1;
      if (typeof b.n === 'string' && b.n) n.n = b.n;
      if (typeof b.rv === 'number' && b.rv > 0) n.rv = Math.floor(b.rv);
      if (typeof b.fx === 'string' && b.fx) n.fx = b.fx;
      if (typeof b.fr === 'string' && b.fr && typeof b.fo === 'string') { n.fr = b.fr; n.fo = b.fo; }
      seen[n.id] = 1;
      return n;
    });
    if (!p.blocks.length) p.blocks = [block('scene', '')];
    if (!p.chars || typeof p.chars !== 'object') p.chars = {};
    if (!Array.isArray(p.pins)) p.pins = [];
    if (!Array.isArray(p.scratch)) p.scratch = [];
    if (typeof p.made !== 'number') p.made = 0;
    if (typeof p.saved !== 'number') p.saved = 0;
    if (typeof p.fdxKeep !== 'string') delete p.fdxKeep;
    if (!p.fdxAttrs || typeof p.fdxAttrs !== 'object') delete p.fdxAttrs;
    return p;
  }

  // ---------- names ----------
  var EXT_RE = /\s*\((V\.?\s?O\.?|O\.?\s?S\.?|O\.?\s?C\.?|CONT'?D|CONT\.?|CONTINUING|FILTERED|PRE-?LAP|ON PHONE|INTO PHONE|SUBTITLED|WHISPERING|SINGING)\)\s*/gi;
  /** A character cue's plain name: upper case, without (V.O.) and the like, without a dual-dialogue caret. */
  function name(x) {
    return String(x || '').replace(/\^\s*$/, '').replace(EXT_RE, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  }
  /** The extensions on a cue, e.g. ["(V.O.)"]. */
  function exts(x) {
    var m = String(x || '').match(/\([^)]*\)/g);
    return m ? m.map(function (s) { return s.toUpperCase(); }) : [];
  }

  // ---------- scenes ----------
  var SCENE_RE = /^(INT\.?\/EXT|INT\/EXT|I\/E|INT|EXT|EST)[\.\s]/i;
  var PREFIXES = ['INT. ', 'EXT. ', 'INT./EXT. ', 'EST. '];
  var TIMES = ['DAY', 'NIGHT', 'MORNING', 'AFTERNOON', 'EVENING', 'DAWN', 'DUSK', 'CONTINUOUS', 'LATER', 'MOMENTS LATER', 'SAME TIME'];
  var TRANSITIONS = ['CUT TO:', 'FADE IN:', 'FADE OUT.', 'FADE TO BLACK.', 'DISSOLVE TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'JUMP CUT TO:', 'INTERCUT WITH:', 'BACK TO:', 'TIME CUT:'];

  /** Splits a heading into its prefix, place and time: "INT. DINER - NIGHT" gives INT., DINER, NIGHT. */
  function heading(x) {
    var s = String(x || '').trim().toUpperCase();
    var m = s.match(/^(INT\.?\/EXT\.?|INT\/EXT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s*/);
    var pre = m ? m[1] : '', rest = m ? s.slice(m[0].length) : s;
    var dash = rest.lastIndexOf(' - ');
    return { pre: pre, place: (dash >= 0 ? rest.slice(0, dash) : rest).trim(), time: dash >= 0 ? rest.slice(dash + 3).trim() : '' };
  }

  /** Every scene: its block index, number, heading, a one-line synopsis, and the blocks it spans. */
  function scenes(blocks) {
    var out = [], cur = null, n = 0;
    // Locked numbers: a scene keeps the number it was given (b.n); a new one takes the number before it and a letter
    // (after 4 comes 4A, 4B), and new scenes before the first numbered one are A1, B1.
    var locked = false, base = '', extra = 0;
    for (var q = 0; q < blocks.length; q++) if (blocks[q].t === 'scene' && blocks[q].n) { locked = true; break; }
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.t === 'scene') {
        if (cur) cur.end = i;
        n++;
        var no;
        if (!locked) no = String(n);
        else if (b.n) { no = b.n; base = b.n; extra = 0; }
        else { extra++; no = base ? base + letters(extra) : letters(extra) + '1'; }
        cur = { i: i, n: no, id: b.id, head: b.x.trim().toUpperCase(), syn: '', end: blocks.length, who: [] };
        out.push(cur);
      } else if (cur) {
        if (!cur.syn && (b.t === 'synopsis' || b.t === 'action') && b.x.trim()) cur.syn = b.x.trim().replace(/\s+/g, ' ');
        if (b.t === 'character') { var nm = name(b.x); if (nm && cur.who.indexOf(nm) < 0) cur.who.push(nm); }
      }
    }
    return out;
  }

  /** 1 A, 2 B ... 26 Z, 27 AA. */
  function letters(k) { var s = ''; while (k > 0) { k--; s = String.fromCharCode(65 + (k % 26)) + s; k = Math.floor(k / 26); } return s; }

  /** Which scene a block is in (index into scenes()), or -1 before the first heading. */
  function sceneOf(list, i) {
    var r = -1;
    for (var k = 0; k < list.length; k++) { if (list[k].i <= i) r = k; else break; }
    return r;
  }

  // ---------- suggestions ----------
  /** Names to offer in a character cue at block i, best first: who spoke recently in this scene (the one before the
   *  last speaker first, as talk goes back and forth), then everyone by how often they speak. */
  function suggestNames(blocks, i, typed, known) {
    var q = name(typed), count = {}, order = [];
    for (var k = 0; k < blocks.length; k++) {
      if (k === i || blocks[k].t !== 'character') continue;
      var nm = name(blocks[k].x);
      if (!nm) continue;
      if (!count[nm]) { count[nm] = 0; order.push(nm); }
      count[nm]++;
    }
    if (known) Object.keys(known).forEach(function (nm) { nm = name(nm); if (nm && !count[nm]) { count[nm] = 0.5; order.push(nm); } });
    var score = {};
    order.forEach(function (nm) { score[nm] = count[nm]; });
    // Speakers before this point in the same scene, nearest first.
    var recent = [];
    for (var j = i - 1; j >= 0 && blocks[j].t !== 'scene'; j--) {
      if (blocks[j].t === 'character') { var r = name(blocks[j].x); if (r && recent.indexOf(r) < 0) recent.push(r); }
    }
    if (recent[1]) score[recent[1]] += 10000;
    if (recent[0]) score[recent[0]] += 5000;
    for (var z = 2; z < recent.length; z++) score[recent[z]] += 2000 - z;
    return order.filter(function (nm) { return !q || (nm.indexOf(q) === 0 && nm !== q); })
      .sort(function (a, b) { return score[b] - score[a] || (a < b ? -1 : 1); }).slice(0, 8);
  }

  /** What to offer in a scene heading: a prefix, then places already used, then times of day. */
  function suggestScene(blocks, i, typed) {
    var s = String(typed || '').toUpperCase();
    var h = heading(s);
    if (!h.pre) return PREFIXES.filter(function (p) { return !s.trim() || p.indexOf(s.trim()) === 0; }).map(function (p) { return { x: p, label: p.trim() }; });
    var hasDash = / - /.test(s.slice(h.pre.length)) || /\s-\s*$/.test(s);
    if (hasDash) {
      var tq = s.slice(s.lastIndexOf('-') + 1).trim();
      var base = s.slice(0, s.lastIndexOf('-')).trim();
      return TIMES.filter(function (t) { return !tq || (t.indexOf(tq) === 0 && t !== tq); }).map(function (t) { return { x: base + ' - ' + t, label: t }; });
    }
    var places = {}, list = [];
    for (var k = 0; k < blocks.length; k++) {
      if (k === i || blocks[k].t !== 'scene') continue;
      var p = heading(blocks[k].x).place;
      if (p && !places[p]) { places[p] = 1; list.push(p); }
    }
    var pq = h.place;
    var out = list.filter(function (p) { return !pq || (p.indexOf(pq) === 0 && p !== pq); }).slice(0, 8)
      .map(function (p) { return { x: h.pre + ' ' + p + ' - ', label: p }; });
    if (pq && list.indexOf(pq) >= 0) out.unshift({ x: h.pre + ' ' + pq + ' - ', label: '– time' });
    return out;
  }

  function suggestTransition(typed) {
    var s = String(typed || '').toUpperCase().trim();
    return TRANSITIONS.filter(function (t) { return !s || (t.indexOf(s) === 0 && t !== s); }).map(function (t) { return { x: t, label: t }; });
  }

  // ---------- auto (CONT'D) ----------
  /** For each block index of a cue, true when the same person spoke last in this scene with only action between. */
  function contd(blocks) {
    var out = {}, last = null;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.t === 'scene') last = null;
      else if (b.t === 'character') {
        var nm = name(b.x);
        if (nm && nm === last && !/CONT/i.test(b.x)) out[i] = true;
        last = nm;
      } else if (b.t === 'transition') last = null;
    }
    return out;
  }

  // ---------- page counting ----------
  // Courier 12 pt: 10 letters an inch, 6 lines an inch. US Letter leaves 9 inches of text (54 lines); A4 a little more.
  var PAGE = { letter: 54, a4: 58 };
  var WIDTH = { scene: 60, action: 60, character: 38, paren: 24, dialogue: 35, transition: 60 };
  var SPACE = { scene: 1, action: 1, character: 1, paren: 0, dialogue: 0, transition: 1 };

  /** Breaks text into lines of at most w letters, at spaces where it can. Keeps line breaks the writer typed. */
  function wrap(text, w) {
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var words = para.split(/ +/), line = '';
      if (!para.trim()) { out.push(''); return; }
      words.forEach(function (wd) {
        if (!wd) return;
        while (wd.length > w) {
          if (line) { out.push(line); line = ''; }
          out.push(wd.slice(0, w)); wd = wd.slice(w);
        }
        if (!line) line = wd;
        else if (line.length + 1 + wd.length <= w) line += ' ' + wd;
        else { out.push(line); line = wd; }
      });
      if (line) out.push(line);
    });
    return out.length ? out : [''];
  }

  /** The printed text of a block: upper case where the page wants it, a paren wrapped in brackets, (CONT'D) added. */
  function printed(b, cont) {
    var x = b.x.replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, '$1').replace(/\s+$/, '');
    if (b.t === 'character') { x = x.replace(/\^\s*$/, '').toUpperCase(); if (cont) x += " (CONT'D)"; }
    else if (UPPER[b.t]) x = x.toUpperCase();
    if (b.t === 'paren') { x = x.trim(); if (x && x[0] !== '(') x = '(' + x; if (x && x[x.length - 1] !== ')') x += ')'; }
    return x;
  }

  // Dual dialogue: two narrower columns. Each column is a list of lines { t, s, i }.
  var DUALW = { character: 24, paren: 22, dialogue: 28 };
  function dualCol(u, cont) {
    var out = [];
    u.parts.forEach(function (p) {
      var src = p.t === 'character' ? p.cue + (cont[p.i] ? " (CONT'D)" : '') : p.lines.join(' ');
      wrap(src, DUALW[p.t] || 28).forEach(function (s) { out.push({ t: p.t, s: s, i: p.i }); });
    });
    return out;
  }

  /** Where each element sits on a printed page, in inches from the left edge (US Letter and A4 alike). */
  var LAYOUT = { scene: 1.5, action: 1.5, character: 3.7, paren: 3.1, dialogue: 2.5, transition: 'right', more: 3.7,
    right: 7.5, dual: [{ character: 2.5, paren: 2.0, dialogue: 1.5 }, { character: 5.6, paren: 5.1, dialogue: 4.6 }] };

  /** Where a block may be split: the last line index (exclusive end) ≤ max that ends a sentence, or max itself. */
  function bestSplit(lines, min, max) {
    for (var k = max; k >= min; k--) if (/[.?!]["')\]]?$/.test(lines[k - 1])) return k;
    return max;
  }

  /**
   * Lays the script out on pages the way a printed screenplay does. Answers
   *   pages: [{ n, lines: [{ t, s, i (block index) }] }]  (blank lines are { t: 'blank' })
   *   start: block index -> page it starts on;  split: block index -> page its second part starts on
   *   lines: block index -> lines it uses (with its space above)
   * Rules: a heading never ends a page (it keeps at least two lines of what follows); a cue never ends a page; a speech
   * or action splits only with two lines on each side, at a sentence end if it can, with (MORE) under the first part
   * and NAME (CONT'D) over the second.
   */
  /**
   * The printed pages. With opts.lock (the first line of each page when the pages were locked: block ids, null where a
   * page began inside a line) every locked page starts where it did; what no longer fits goes on A-pages (12A, 12B),
   * and a page whose first line was cut is left out of the numbering. Each page has n (1, 2, 3 in order) and lb (its label).
   */
  function paginate(blocks, opts) {
    opts = opts || {};
    var cont = opts.contd !== false ? contd(blocks) : {};
    if (!opts.lock || opts.lock.length < 2) {
      var r = paginate1(blocks, opts, cont);
      r.pages.forEach(function (p) { p.lb = String(p.n); });
      return r;
    }
    var at = {};
    blocks.forEach(function (b, i) { at[b.id] = i; });
    var starts = [0], labels = [1];
    opts.lock.forEach(function (id, k) {
      if (!k || !id) return;
      var i = at[id];
      if (i !== undefined && i > starts[starts.length - 1]) { starts.push(i); labels.push(k + 1); }
    });
    var out = { pages: [], start: {}, split: {}, used: {}, perPage: 0, cont: cont, locked: true };
    starts.forEach(function (a, s) {
      var b = s + 1 < starts.length ? starts[s + 1] : blocks.length;
      var sub = blocks.slice(a, b), sc = {};
      Object.keys(cont).forEach(function (x) { if (+x >= a && +x < b) sc[+x - a] = cont[x]; });
      var r = paginate1(sub, opts, sc), base = out.pages.length;
      out.perPage = r.perPage;
      r.pages.forEach(function (pg, k) {
        out.pages.push({ n: base + k + 1, lb: labels[s] + (k ? letters(k) : ''), lines: pg.lines.map(function (l) { return l.i >= 0 ? Object.assign({}, l, { i: l.i + a }) : l; }) });
      });
      ['start', 'split'].forEach(function (key) { Object.keys(r[key]).forEach(function (x) { out[key][+x + a] = r[key][x] + base; }); });
      Object.keys(r.used).forEach(function (x) { out.used[+x + a] = r.used[x]; });
    });
    return out;
  }
  /** Where each page begins, to lock the pages: an id per page (null where a page begins inside a line). */
  function pageStarts(blocks, lay) {
    return lay.pages.map(function (pg) {
      for (var k = 0; k < pg.lines.length; k++) { var i = pg.lines[k].i; if (i >= 0 && lay.start[i] === pg.n) return blocks[i].id; if (i >= 0) return null; }
      return null;
    });
  }

  function paginate1(blocks, opts, cont) {
    var H = PAGE[opts.size] || PAGE.letter;
    var pages = [{ n: 1, lines: [] }], pg = pages[0], start = {}, split = {}, used = {};
    function room() { return H - pg.lines.length; }
    function newPage() { pg = { n: pages.length + 1, lines: [] }; pages.push(pg); }
    function gap(t) { return pg.lines.length ? SPACE[t] : 0; }
    function put(t, s, i) { pg.lines.push({ t: t, s: s, i: i }); }
    function space(n) { for (var k = 0; k < n; k++) put('blank', '', -1); }

    // Printed blocks in order, with speeches kept together as one unit.
    var units = [], i = 0;
    while (i < blocks.length) {
      var b = blocks[i];
      if (!PRINTED[b.t]) { i++; continue; }
      if (b.t === 'character') {
        var u = { kind: 'talk', parts: [{ i: i, t: 'character', lines: wrap(printed(b, cont[i]), WIDTH.character), cue: printed(b, false) }] };
        i++;
        while (i < blocks.length && (blocks[i].t === 'paren' || blocks[i].t === 'dialogue' || !PRINTED[blocks[i].t] && blocks[i].t === 'note')) {
          if (blocks[i].t !== 'note') u.parts.push({ i: i, t: blocks[i].t, lines: wrap(printed(blocks[i]), WIDTH[blocks[i].t]) });
          i++;
        }
        // A cue marked dual speaks beside the speech just before it: the two become one unit, side by side.
        var prevU = units[units.length - 1];
        if (b.d && prevU && prevU.kind === 'talk') {
          units[units.length - 1] = { kind: 'dual', parts: prevU.parts.concat(u.parts), cols: [dualCol(prevU, cont), dualCol(u, cont)] };
        } else units.push(u);
      } else {
        units.push({ kind: b.t, parts: [{ i: i, t: b.t, lines: wrap(printed(b), WIDTH[b.t] || 60) }] });
        i++;
      }
    }

    function need(unit) {
      if (unit.kind === 'dual') return Math.max(unit.cols[0].length, unit.cols[1].length);
      var n = 0; unit.parts.forEach(function (p) { n += p.lines.length; }); return n; }
    function placeWhole(unit) {
      space(gap(unit.parts[0].t));
      if (unit.kind === 'dual') {
        unit.parts.forEach(function (p) { if (start[p.i] === undefined) start[p.i] = pg.n; });
        for (var r = 0; r < need(unit); r++) {
          var L0 = unit.cols[0][r] || null, R0 = unit.cols[1][r] || null;
          pg.lines.push({ t: 'dual', s: '', i: L0 ? L0.i : R0.i, l: L0, r: R0 });
        }
        return;
      }
      unit.parts.forEach(function (p) {
        if (start[p.i] === undefined) start[p.i] = pg.n;
        p.lines.forEach(function (s) { put(p.t, s, p.i); });
      });
    }

    for (var ui = 0; ui < units.length; ui++) {
      var un = units[ui], first = un.parts[0], total = need(un), g = gap(first.t);
      if (un.kind === 'scene') {
        // Keep the heading with at least two lines of what comes next.
        var nx = units[ui + 1], follow = 0;
        if (nx) { follow = SPACE[nx.parts[0].t] + Math.min(2, need(nx)); }
        if (g + total + follow > room() && pg.lines.length) newPage();
        placeWhole(un);
        continue;
      }
      if (g + total <= room()) { placeWhole(un); continue; }
      if (!pg.lines.length) { placeWhole(un); continue; } // taller than a page: let it run
      if (un.kind === 'action') {
        var L = first.lines, avail = room() - g;
        if (L.length >= 4 && avail >= 2) {
          var k = bestSplit(L, 2, Math.min(avail, L.length - 2));
          if (k >= 2 && L.length - k >= 2) {
            space(g);
            start[first.i] = pg.n;
            L.slice(0, k).forEach(function (s) { put('action', s, first.i); });
            newPage();
            split[first.i] = pg.n;
            L.slice(k).forEach(function (s) { put('action', s, first.i); });
            continue;
          }
        }
        newPage(); placeWhole(un); continue;
      }
      if (un.kind === 'talk') {
        // Try to break inside the speech: cue + at least two lines here, (MORE) below, at least two lines over the page.
        var avail2 = room() - g - 1; // one line for (MORE)
        var flat = [];
        un.parts.forEach(function (p) { p.lines.forEach(function (s, li) { flat.push({ p: p, s: s, li: li }); }); });
        var best = -1;
        if (avail2 >= 3) {
          for (var cut = Math.min(avail2, flat.length - 2); cut >= 3; cut--) {
            var before = flat[cut - 1], after = flat[cut];
            // Only between dialogue lines (or after a whole dialogue block), never right after a paren or the cue.
            if (before.p.t !== 'dialogue') continue;
            if (after.p.t === 'paren' && after.li === 0) { /* a paren may start the next page */ }
            else if (after.p.t !== 'dialogue') continue;
            if (best < 0) best = cut;
            if (/[.?!]["')\]]?$/.test(before.s)) { best = cut; break; }
          }
        }
        if (best < 0) { newPage(); placeWhole(un); continue; }
        space(g);
        flat.slice(0, best).forEach(function (f) { if (start[f.p.i] === undefined) start[f.p.i] = pg.n; put(f.p.t, f.s, f.p.i); });
        put('more', '(MORE)', -1);
        newPage();
        put('character', first.cue.replace(/\s*\(CONT'D\)\s*$/i, '') + " (CONT'D)", first.i);
        flat.slice(best).forEach(function (f) {
          if (start[f.p.i] === undefined) start[f.p.i] = pg.n;
          else if (split[f.p.i] === undefined && f.li > 0) split[f.p.i] = pg.n;
          put(f.p.t, f.s, f.p.i);
        });
        continue;
      }
      // Transitions and anything else: to the next page whole.
      newPage(); placeWhole(un);
    }
    // Lines each block uses, for scene lengths.
    pages.forEach(function (p) {
      var lastI = -1;
      p.lines.forEach(function (l) {
        if (l.i >= 0) { used[l.i] = (used[l.i] || 0) + 1; lastI = l.i; }
        else if (lastI >= 0) used[lastI] = (used[lastI] || 0) + 1;
      });
    });
    return { pages: pages, start: start, split: split, used: used, perPage: H, cont: cont };
  }

  /** A length in eighths of a page, the way schedules write it: "1 3/8", "4/8", "2". At least 1/8. */
  function eighths(lines, perPage) {
    var e = Math.max(1, Math.round(lines / (perPage || 54) * 8));
    var whole = Math.floor(e / 8), rest = e % 8;
    if (!rest) return String(whole);
    return (whole ? whole + ' ' : '') + rest + '/8';
  }

  /** The counts for the drawer and the scenes list. */
  function stats(blocks, opts) {
    var pg = paginate(blocks, opts), sc = scenes(blocks), words = 0, talk = {}, dlg = 0, act = 0;
    var cur = null;
    blocks.forEach(function (b, i) {
      var w = b.x.trim() ? b.x.trim().split(/\s+/).length : 0;
      if (PRINTED[b.t]) words += w;
      if (b.t === 'character') cur = name(b.x);
      else if (b.t === 'dialogue') { dlg += w; if (cur) talk[cur] = (talk[cur] || 0) + w; }
      else if (b.t === 'action') act += w;
      if (b.t !== 'paren' && b.t !== 'dialogue' && b.t !== 'character') cur = null;
    });
    sc.forEach(function (s) {
      var n = 0;
      for (var k = s.i; k < s.end; k++) n += pg.used[k] || 0;
      s.len = n;
      s.eighths = eighths(n, pg.perPage);
      s.page = pg.start[s.i] || 1;
      s.pl = (pg.pages[s.page - 1] || pg.pages[0]).lb;
    });
    var pages = pg.pages.length;
    var lastFill = pg.pages[pages - 1].lines.length / pg.perPage;
    return { pages: pages, exact: pages - 1 + lastFill, words: words, scenes: sc, talk: talk, dialogueWords: dlg, actionWords: act, layout: pg };
  }

  // ---------- quick capture lines ----------
  /** Turns a jotted line into blocks: "Scene: Interior diner night", "MAYA: We aren't going back", or plain action. */
  function fromJot(text) {
    var s = String(text || '').trim();
    if (!s) return [];
    var m = s.match(/^scene\s*[:\-]\s*(.+)$/i);
    if (m) {
      var h = m[1].trim().replace(/^interior\s+/i, 'INT. ').replace(/^exterior\s+/i, 'EXT. ')
        .replace(/\s+(day|night|morning|evening|dawn|dusk|later|continuous)$/i, ' - $1');
      if (!SCENE_RE.test(h + ' ')) h = 'INT. ' + h;
      return [block('scene', h.toUpperCase())];
    }
    m = s.match(/^([A-Za-z][A-Za-z .'\-]{0,30}?)\s*:\s*(.+)$/);
    if (m && !/^(note|idea|todo)$/i.test(m[1])) return [block('character', m[1].toUpperCase()), block('dialogue', m[2].trim())];
    return [block('action', s)];
  }

  SW.C = {
    TYPES: TYPES, LABEL: LABEL, SHORT: SHORT, PRINTED: PRINTED, UPPER: UPPER, ENTER: ENTER, EMPTY_ENTER: EMPTY_ENTER, CYCLE: CYCLE,
    TIMES: TIMES, LAYOUT: LAYOUT, TRANSITIONS: TRANSITIONS, PREFIXES: PREFIXES, SCENE_RE: SCENE_RE, PAGE: PAGE,
    tab: tab, cycle: cycle, uid: uid, block: block, newProject: newProject, tidy: tidy, name: name, exts: exts, heading: heading,
    scenes: scenes, sceneOf: sceneOf, suggestNames: suggestNames, suggestScene: suggestScene, suggestTransition: suggestTransition,
    contd: contd, wrap: wrap, printed: printed, paginate: paginate, pageStarts: pageStarts, letters: letters, eighths: eighths, stats: stats, fromJot: fromJot
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
