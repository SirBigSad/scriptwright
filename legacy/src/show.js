// Showrunner, pure (runs in node): series and their episodes, story arcs across a season, the character web, the
// continuity checks, setups and payoffs, and echoes (words that come back).
//
// A series is kept on its own, as store 'show-<id>':
//   { id, name, made, arcs: [{ id, name, c }], gone: [arc ids taken out], chars: { NAME: card }, rel: { 'A|B': label },
//     facts: [{ id, who, x, at, from: { pid, id } | null }] }
// A script in a series:  p.show = { id, s: season, e: episode }, p.logline
// A script on its own keeps the same things itself: p.rel, p.facts.
// Setups planted in a script: p.cb = [{ id, a: block id, x: the line when planted, note, pay: { pid, id } | null }]
(function (SW) {
  'use strict';
  var C = SW.C;
  var SH = SW.SH = {};

  function obj(o) { return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  function str(s, n) { return typeof s === 'string' ? s.slice(0, n || 400) : ''; }

  // ---------- series and episodes ----------
  SH.tidyShow = function (sh) {
    sh = obj(sh);
    sh.id = str(sh.id, 64);
    sh.name = str(sh.name, 80) || 'Untitled series';
    sh.made = +sh.made || 0;
    sh.arcs = (Array.isArray(sh.arcs) ? sh.arcs : []).filter(function (a) { return a && typeof a.id === 'string'; }).map(function (a) { return { id: a.id, name: str(a.name, 60) || 'Story', c: str(a.c, 12) || 'terra' }; });
    sh.gone = (Array.isArray(sh.gone) ? sh.gone : []).filter(function (x) { return typeof x === 'string'; }).slice(-200);
    sh.chars = obj(sh.chars);
    Object.keys(sh.chars).forEach(function (k) { if (!sh.chars[k] || typeof sh.chars[k] !== 'object') delete sh.chars[k]; });
    sh.rel = obj(sh.rel);
    Object.keys(sh.rel).forEach(function (k) { if (typeof sh.rel[k] !== 'string' || !sh.rel[k]) delete sh.rel[k]; });
    sh.facts = tidyFacts(sh.facts);
    return sh;
  };
  function tidyFacts(f) {
    return (Array.isArray(f) ? f : []).filter(function (x) { return x && typeof x.x === 'string' && x.x.trim(); }).map(function (x) {
      return { id: str(x.id, 40) || C.uid('f'), who: str(x.who, 60), x: str(x.x, 600), at: +x.at || 0, from: x.from && typeof x.from.id === 'string' ? { pid: str(x.from.pid, 64), id: x.from.id } : null };
    });
  }
  /** Fills in the showrunner fields of a script (safe to run twice). */
  SH.tidy = function (p) {
    var s = p.show;
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id) p.show = null;
    else p.show = { id: s.id, s: Math.max(1, Math.min(99, Math.floor(+s.s || 1))), e: Math.max(0, Math.min(999, Math.floor(+s.e || 0))) };
    p.logline = str(p.logline, 400);
    p.rel = obj(p.rel);
    Object.keys(p.rel).forEach(function (k) { if (typeof p.rel[k] !== 'string' || !p.rel[k]) delete p.rel[k]; });
    p.facts = tidyFacts(p.facts);
    p.cb = (Array.isArray(p.cb) ? p.cb : []).filter(function (c) { return c && typeof c.a === 'string'; }).map(function (c) {
      return { id: str(c.id, 40) || C.uid('c'), a: c.a, x: str(c.x, 300), note: str(c.note, 300), at: +c.at || 0, pay: c.pay && typeof c.pay.id === 'string' ? { pid: str(c.pay.pid, 64), id: c.pay.id } : null };
    });
    return p;
  };
  /** "S1 E3", or "E3" in a one-season show. */
  SH.label = function (show, oneSeason) {
    if (!show) return '';
    return (oneSeason ? '' : 'S' + show.s + ' ') + (show.e ? 'E' + show.e : 'Extra');
  };
  /** The episodes of a series from the scripts index, in order. */
  SH.episodes = function (index, sid) {
    return index.filter(function (e) { return e.show && e.show.id === sid; }).sort(function (a, b) {
      return a.show.s - b.show.s || a.show.e - b.show.e || String(a.title).localeCompare(String(b.title));
    });
  };
  /** The number the next episode of a season takes. */
  SH.nextEp = function (eps, season) {
    var n = 0;
    eps.forEach(function (e) { if (e.show.s === season) n = Math.max(n, e.show.e); });
    return n + 1;
  };
  SH.seasons = function (eps) {
    var s = {};
    eps.forEach(function (e) { s[e.show.s] = 1; });
    return Object.keys(s).map(Number).sort(function (a, b) { return a - b; });
  };

  /** Opening an episode: arcs taken out elsewhere go, its own new arcs join the series, then it uses the series' arcs. */
  SH.pull = function (p, sh) {
    var changed = false;
    p.plots = (p.plots || []).filter(function (x) { return x && sh.gone.indexOf(x.id) < 0; });
    var byName = {};
    sh.arcs.forEach(function (a) { byName[a.name.toLowerCase()] = a.id; });
    var remap = {};
    p.plots.forEach(function (x) {
      if (sh.arcs.some(function (a) { return a.id === x.id; })) return;
      var same = byName[String(x.name).toLowerCase()];
      if (same) remap[x.id] = same;
      else { sh.arcs.push({ id: x.id, name: x.name, c: x.c }); byName[String(x.name).toLowerCase()] = x.id; changed = true; }
    });
    Object.keys(p.sm || {}).forEach(function (k) {
      var m = p.sm[k];
      if (!m || !Array.isArray(m.pl)) return;
      m.pl = m.pl.map(function (id) { return remap[id] || id; }).filter(function (id, j, all) { return sh.gone.indexOf(id) < 0 && all.indexOf(id) === j; });
    });
    p.plots = sh.arcs.map(function (a) { return { id: a.id, name: a.name, c: a.c }; });
    // Character cards: the series has the last word; cards only this script had join the series.
    p.chars = obj(p.chars);
    Object.keys(p.chars).forEach(function (n) { if (!sh.chars[n]) { sh.chars[n] = JSON.parse(JSON.stringify(p.chars[n])); changed = true; } });
    Object.keys(sh.chars).forEach(function (n) { p.chars[n] = JSON.parse(JSON.stringify(sh.chars[n])); });
    return changed;
  };
  /** After an episode's plotlines change: the series takes them (renamed, recoloured, added, taken out). */
  SH.push = function (p, sh) {
    var mine = (p.plots || []).map(function (x) { return { id: x.id, name: x.name, c: x.c }; });
    if (JSON.stringify(mine) === JSON.stringify(sh.arcs)) return false;
    sh.arcs.forEach(function (a) { if (!mine.some(function (x) { return x.id === a.id; }) && sh.gone.indexOf(a.id) < 0) sh.gone.push(a.id); });
    sh.arcs = mine;
    return true;
  };

  /** The season map: for each arc, how many scenes it has in each episode. docs: [{ pid, title, show, blocks, sm }]. */
  SH.seasonMap = function (sh, docs) {
    var cols = docs.map(function (d) {
      var sc = C.scenes(d.blocks), per = {}, none = 0;
      sc.forEach(function (s) {
        var m = d.sm && d.sm[s.id], pl = m && Array.isArray(m.pl) ? m.pl : [];
        if (!pl.length) none++;
        pl.forEach(function (id) { per[id] = (per[id] || 0) + 1; });
      });
      return { pid: d.pid, title: d.title, show: d.show, scenes: sc.length, per: per, none: none };
    });
    return { cols: cols, rows: sh.arcs.map(function (a) { return { id: a.id, name: a.name, c: a.c, n: cols.map(function (c) { return c.per[a.id] || 0; }) }; }) };
  };

  /** The season's outline as plain text, to share. */
  SH.outline = function (sh, docs) {
    var one = SH.seasons(docs.map(function (d) { return { show: d.show }; })).length < 2;
    var out = [sh.name.toUpperCase(), ''];
    docs.forEach(function (d) {
      out.push(SH.label(d.show, one) + ' · ' + d.title);
      if (d.logline) out.push(d.logline);
      C.scenes(d.blocks).forEach(function (s) { out.push('  ' + s.n + '. ' + (s.head || 'UNTITLED SCENE') + (s.syn ? ': ' + s.syn : '')); });
      out.push('');
    });
    return out.join('\n');
  };

  // ---------- the character web ----------
  /** Who shares scenes with whom, and who talks to whom (one speech answering another). lists: arrays of blocks. */
  SH.web = function (lists, max) {
    var nodes = {}, edges = {};
    function node(n) { return nodes[n] || (nodes[n] = { n: n, speeches: 0, words: 0, scenes: 0 }); }
    function edge(a, b) { var k = a < b ? a + '|' + b : b + '|' + a; return edges[k] || (edges[k] = { k: k, a: a < b ? a : b, b: a < b ? b : a, shared: 0, talk: 0 }); }
    lists.forEach(function (blocks) {
      var inScene = [], last = '', cur = '';
      function close() {
        inScene.forEach(function (n) { node(n).scenes++; });
        for (var x = 0; x < inScene.length; x++) for (var y = x + 1; y < inScene.length; y++) edge(inScene[x], inScene[y]).shared++;
        inScene = []; last = '';
      }
      blocks.forEach(function (b) {
        if (b.t === 'scene') { close(); return; }
        if (b.t === 'character') {
          cur = C.name(b.x);
          if (!cur) return;
          node(cur).speeches++;
          if (inScene.indexOf(cur) < 0) inScene.push(cur);
          if (last && last !== cur) edge(last, cur).talk++;
          last = cur;
        } else if (b.t === 'dialogue' && cur) node(cur).words += b.x.trim() ? b.x.trim().split(/\s+/).length : 0;
      });
      close();
    });
    var list = Object.keys(nodes).map(function (k) { return nodes[k]; }).sort(function (a, b) { return b.speeches - a.speeches || (a.n < b.n ? -1 : 1); }).slice(0, max || 16);
    var keep = {};
    list.forEach(function (n) { keep[n.n] = 1; });
    var es = Object.keys(edges).map(function (k) { return edges[k]; }).filter(function (e) { return keep[e.a] && keep[e.b]; })
      .sort(function (a, b) { return (b.shared + b.talk) - (a.shared + a.talk) || (a.k < b.k ? -1 : 1); });
    return { nodes: list, edges: es };
  };
  /** Places the web's people in a w by h box: a few hundred steps of push and pull, always the same for the same web. */
  SH.layout = function (web, w, h) {
    var n = web.nodes.length, pos = {}, cx = w / 2, cy = h / 2;
    if (!n) return pos;
    web.nodes.forEach(function (d, k) {
      if (k === 0) { pos[d.n] = { x: cx, y: cy }; return; }
      var a = (k - 1) / Math.max(3, n - 1) * Math.PI * 2 - Math.PI / 2 + 0.3, r = Math.min(w, h) * (k <= 6 ? 0.28 : 0.42);
      pos[d.n] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
    if (n < 3) { if (n === 2) { pos[web.nodes[0].n] = { x: w * 0.3, y: cy }; pos[web.nodes[1].n] = { x: w * 0.7, y: cy }; } return pos; }
    var k2 = (w * h) / n * 0.55, maxW = 1;
    web.edges.forEach(function (e) { maxW = Math.max(maxW, e.shared + e.talk); });
    for (var it = 0; it < 240; it++) {
      var f = {}, t = 1 - it / 240;
      web.nodes.forEach(function (d) { f[d.n] = { x: 0, y: 0 }; });
      for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
        var A = pos[web.nodes[i].n], B = pos[web.nodes[j].n], dx = A.x - B.x, dy = A.y - B.y, d2 = Math.max(dx * dx + dy * dy, 25), d = Math.sqrt(d2), rep = k2 / d2 * 2;
        f[web.nodes[i].n].x += dx / d * rep; f[web.nodes[i].n].y += dy / d * rep;
        f[web.nodes[j].n].x -= dx / d * rep; f[web.nodes[j].n].y -= dy / d * rep;
      }
      web.edges.forEach(function (e) {
        var A = pos[e.a], B = pos[e.b], dx = B.x - A.x, dy = B.y - A.y, d = Math.max(1, Math.sqrt(dx * dx + dy * dy)), s = (e.shared + e.talk) / maxW;
        var pull = (d - Math.min(w, h) * (0.42 - 0.22 * s)) * 0.05;
        f[e.a].x += dx / d * pull; f[e.a].y += dy / d * pull; f[e.b].x -= dx / d * pull; f[e.b].y -= dy / d * pull;
      });
      web.nodes.forEach(function (d) {
        var p = pos[d.n], m = f[d.n];
        m.x += (cx - p.x) * 0.012; m.y += (cy - p.y) * 0.012;
        var len = Math.sqrt(m.x * m.x + m.y * m.y), cap = 18 * t + 1;
        if (len > cap) { m.x *= cap / len; m.y *= cap / len; }
        p.x = Math.max(40, Math.min(w - 40, p.x + m.x)); p.y = Math.max(28, Math.min(h - 28, p.y + m.y));
      });
    }
    return pos;
  };
  SH.relKey = function (a, b) { return a < b ? a + '|' + b : b + '|' + a; };

  // ---------- continuity ----------
  /** How many single-letter changes (a swap of two letters side by side counts as one) turn a into b; 3 means "more". */
  function dist(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return Math.min(3, d[a.length][b.length]);
  }
  SH.dist = dist;
  var INTRO = /\b([A-Z][A-Z'\-]+(?:\s+[A-Z][A-Z'\-]+){0,2})\s*\((\d{1,3})(?:S)?\)/g;
  function plain(s) { return s.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim(); }
  /**
   * The things a script supervisor would ask about. Each finding: { k: kind, t: text, i: line, n: name }.
   * opts: { cards: { NAME: card }, known: { NAME: 1 } (met in earlier episodes) }
   */
  SH.checks = function (blocks, opts) {
    opts = opts || {};
    var out = [], cards = opts.cards || {}, known = opts.known || {};
    var cues = {}, firstCue = {}, intro = {}, introAt = {}, ages = {}, caps = {}, places = {}, scene = -1;
    blocks.forEach(function (b, i) {
      if (b.t === 'scene') {
        scene = i;
        var h = C.heading(b.x), pl = h.place;
        if (pl) { var k = plain(pl); if (!places[k]) places[k] = { raw: {}, n: 0, first: i }; places[k].n++; places[k].raw[pl] = (places[k].raw[pl] || 0) + 1; if (!places[k].at) places[k].at = {}; if (!(pl in places[k].at)) places[k].at[pl] = i; }
      } else if (b.t === 'character') {
        var n = C.name(b.x);
        if (!n) return;
        cues[n] = (cues[n] || 0) + 1;
        if (!(n in firstCue)) firstCue[n] = i;
      } else if (b.t === 'action') {
        var m, re = new RegExp(INTRO.source, 'g');
        while ((m = re.exec(b.x))) {
          var full = m[1].replace(/\s+/g, ' '), first = full.split(' ')[0], age = m[2];
          [full, first].forEach(function (nm) {
            if (!ages[nm]) ages[nm] = [];
            ages[nm].push({ age: age, i: i });
            if (!(nm in intro)) { intro[nm] = i; introAt[nm] = i; }
          });
        }
        var w = b.x.match(/\b[A-Z][A-Z'\-]{1,}(?:\s+[A-Z][A-Z'\-]+)*\b/g) || [];
        w.forEach(function (x) { x.split(/\s+/).concat([x]).forEach(function (y) { if (!(y in caps)) caps[y] = i; }); });
      }
    });
    var names = Object.keys(cues);
    // The same person given two ages, or an age that is not the one on their card.
    names.forEach(function (n) {
      var list = ages[n] || [];
      for (var k = 1; k < list.length; k++) if (list[k].age !== list[0].age) {
        out.push({ k: 'age', n: n, i: list[k].i, t: n + ' is ' + list[0].age + ' when first met and ' + list[k].age + ' here.' });
        break;
      }
      var card = cards[n];
      if (card && card.age && list.length && String(card.age).trim() !== list[0].age && /^\d+$/.test(String(card.age).trim()))
        out.push({ k: 'age', n: n, i: list[0].i, t: n + ' is ' + list[0].age + ' here, but ' + String(card.age).trim() + ' on their card.' });
    });
    // Speaking before being introduced in capitals (only when the script does introduce people that way).
    if (Object.keys(intro).length) names.forEach(function (n) {
      if (known[n]) return;
      var met = Math.min(n in caps ? caps[n] : Infinity, n in intro ? intro[n] : Infinity);
      if (met > firstCue[n]) out.push({ k: 'intro', n: n, i: firstCue[n], t: n + ' speaks here before being introduced in the action (a first appearance is usually in capitals, with an age).' });
    });
    // Names a letter apart: a typo, or two people too alike.
    names.sort(function (a, b) { return cues[b] - cues[a]; });
    for (var x = 0; x < names.length; x++) for (var y = x + 1; y < names.length; y++) {
      var a = names[x], b = names[y];
      if (a.length < 3 || b.length < 3) continue;
      var close = plain(a).replace(/ /g, '') === plain(b).replace(/ /g, '') || (Math.min(a.length, b.length) >= 4 && dist(a, b) === 1);
      if (close) out.push({ k: 'name', n: b, i: firstCue[b], t: b + ' (' + cues[b] + (cues[b] === 1 ? ' speech' : ' speeches') + ') and ' + a + ' (' + cues[a] + ') are a letter apart. A typo, or two people too alike?' });
    }
    // The same place written two ways.
    var pk = Object.keys(places);
    pk.forEach(function (k) {
      var raws = Object.keys(places[k].raw);
      if (raws.length > 1) {
        raws.sort(function (a, b) { return places[k].raw[b] - places[k].raw[a]; });
        out.push({ k: 'place', n: raws[1], i: places[k].at[raws[1]], t: 'The same place written two ways: ' + raws[0] + ' and ' + raws[1] + '.' });
      }
    });
    for (var p1 = 0; p1 < pk.length; p1++) for (var p2 = p1 + 1; p2 < pk.length; p2++) {
      var A = pk[p1], B = pk[p2];
      if (Math.min(A.length, B.length) >= 5 && dist(A, B) === 1) {
        var rare = places[A].n <= places[B].n ? A : B, often = rare === A ? B : A, rr = Object.keys(places[rare].raw)[0];
        out.push({ k: 'place', n: rr, i: places[rare].at[rr], t: rr + ' and ' + Object.keys(places[often].raw)[0] + ' are a letter apart. The same place?' });
      }
    }
    return out.sort(function (a, b) { return a.i - b.i; });
  };

  // ---------- setups and payoffs ----------
  SH.plant = function (p, b, note) {
    var c = { id: C.uid('c'), a: b.id, x: b.x.slice(0, 300), note: str(note, 300), at: Date.now(), pay: null };
    p.cb.push(c);
    return c;
  };
  /** Every setup in a group of scripts, where it is and where it pays off. docs: [{ pid, title, show, blocks, cb }] */
  SH.setups = function (docs) {
    var where = {};
    docs.forEach(function (d) { var m = {}; d.blocks.forEach(function (b, i) { m[b.id] = i; }); where[d.pid] = m; });
    var out = [];
    docs.forEach(function (d, k) {
      (d.cb || []).forEach(function (c) {
        var i = where[d.pid][c.a], pi = c.pay && where[c.pay.pid] ? where[c.pay.pid][c.pay.id] : undefined;
        var pd = c.pay ? docs.filter(function (x) { return x.pid === c.pay.pid; })[0] : null;
        out.push({ c: c, pid: d.pid, doc: k, i: i, lost: i === undefined, x: i === undefined ? c.x : d.blocks[i].x,
          paid: !!c.pay && pi !== undefined, payPid: c.pay ? c.pay.pid : '', payI: pi, payX: pi !== undefined ? pd.blocks[pi].x : '', payDoc: pd ? docs.indexOf(pd) : -1 });
      });
    });
    return out.sort(function (a, b) { return a.doc - b.doc || (a.i || 0) - (b.i || 0); });
  };
  /** Line marks for one script: { blockId: 's' (setup), 'p' (payoff) or 'sp' }. */
  SH.cbMarks = function (pid, docs) {
    var m = {};
    docs.forEach(function (d) {
      (d.cb || []).forEach(function (c) {
        if (d.pid === pid) m[c.a] = (m[c.a] || '').indexOf('s') < 0 ? 's' + (m[c.a] || '') : m[c.a];
        if (c.pay && c.pay.pid === pid) m[c.pay.id] = (m[c.pay.id] || '') + ((m[c.pay.id] || '').indexOf('p') < 0 ? 'p' : '');
      });
    });
    return m;
  };

  // ---------- echoes ----------
  var STOP = {};
  ('a an and are as at be but by do for from go got have he her him his how i if in is it its just know like me my no not now of oh ' +
   'on or our out so that the their them then there they this to up us was we well what when where who why will with yeah yes you your ' +
   'i\'m it\'s don\'t can\'t you\'re that\'s we\'re i\'ll i\'ve didn\'t isn\'t okay ok all one get can did been would could should about ' +
   'here back right').split(' ').forEach(function (w) { STOP[w] = 1; });
  function words(x) { return (String(x).toLowerCase().match(/[a-z0-9']+/g) || []).map(function (w) { return w.replace(/^'+|'+$/g, ''); }).filter(Boolean); }
  /** The longest run of words two lines share. */
  function common(a, b) {
    var best = 0, at = 0, i, j, row = [], prev = [];
    for (i = 1; i <= a.length; i++) {
      row = [0];
      for (j = 1; j <= b.length; j++) {
        row[j] = a[i - 1] === b[j - 1] ? (prev[j - 1] || 0) + 1 : 0;
        if (row[j] > best) { best = row[j]; at = i; }
      }
      prev = row;
    }
    return a.slice(at - best, at);
  }
  /**
   * Words that come back: runs of four or more words, not all small words, said in two different scenes (or episodes).
   * A callback if it was meant; a repeat to fix if not. docs: [{ pid, title, show, blocks }]
   */
  SH.echoes = function (docs, max) {
    var grams = {}, lines = [];
    docs.forEach(function (d, di) {
      var sc = -1;
      d.blocks.forEach(function (b, i) {
        if (b.t === 'scene') { sc = i; return; }
        if (b.t !== 'dialogue' && b.t !== 'action') return;
        var w = words(b.x);
        if (w.length < 4) return;
        var L = lines.length;
        lines.push({ doc: di, pid: d.pid, i: i, sc: sc, w: w, t: b.t });
        var seen = {};
        for (var k = 0; k + 4 <= w.length; k++) {
          var g = w.slice(k, k + 4), small = g.filter(function (x) { return STOP[x]; }).length;
          if (small >= 3) continue;
          var key = g.join(' ');
          if (seen[key]) continue;
          seen[key] = 1;
          (grams[key] || (grams[key] = [])).push(L);
        }
      });
    });
    var pairs = {};
    Object.keys(grams).forEach(function (g) {
      var ls = grams[g];
      if (ls.length < 2 || ls.length > 6) return;
      for (var x = 1; x < ls.length; x++) {
        var A = lines[ls[0]], B = lines[ls[x]];
        if (A.doc === B.doc && A.sc === B.sc) continue;
        pairs[ls[0] + ':' + ls[x]] = [ls[0], ls[x]];
      }
    });
    var out = [], byPhrase = {};
    Object.keys(pairs).forEach(function (k) {
      var A = lines[pairs[k][0]], B = lines[pairs[k][1]], c = common(A.w, B.w);
      if (c.length < 4 || c.filter(function (x) { return !STOP[x]; }).length < 2) return;
      var ph = c.join(' ');
      var e = byPhrase[ph];
      if (!e) { e = byPhrase[ph] = { phrase: ph, n: c.length, a: { pid: A.pid, doc: A.doc, i: A.i }, b: [] }; out.push(e); }
      if (!e.b.some(function (x) { return x.pid === B.pid && x.i === B.i; })) e.b.push({ pid: B.pid, doc: B.doc, i: B.i });
    });
    // A long phrase hides the shorter ones inside it.
    out = out.filter(function (e) { return !out.some(function (o) { return o !== e && o.n > e.n && (' ' + o.phrase + ' ').indexOf(' ' + e.phrase + ' ') >= 0 && o.a.pid === e.a.pid && o.a.i === e.a.i; }); });
    out.sort(function (x, y) { return y.n - x.n || x.a.doc - y.a.doc || x.a.i - y.a.i; });
    return out.slice(0, max || 40);
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
