// Structure: the script seen as acts and scenes, and the story templates. Pure (runs in node).
// The script stays the single source: acts are section blocks ("# Act One"), a scene's synopsis is the synopsis block
// right under its heading, and moving a card moves the scene's own blocks. Plotlines, status, beats and shots live in
// the project (p.sm, keyed by the heading block's id; p.plots; p.beats).
(function (SW) {
  'use strict';
  var C = SW.C;
  var ST = SW.ST = {};

  /** The script in pieces: 'pre' (anything before the first act or scene), 'section' (one act heading) and 'scene'
   *  (a heading and everything up to the next heading or act). Each { kind, i, end, id }. */
  ST.units = function (blocks) {
    var out = [], cur = null;
    for (var i = 0; i < blocks.length; i++) {
      var t = blocks[i].t;
      if (t === 'scene' || t === 'section') {
        if (cur) cur.end = i;
        cur = { kind: t, i: i, end: blocks.length, id: blocks[i].id };
        out.push(cur);
        if (t === 'section') { cur.end = i + 1; cur = null; }
      } else if (!cur) {
        cur = { kind: 'pre', i: i, end: blocks.length, id: 'pre' };
        out.push(cur);
      }
    }
    if (cur) cur.end = blocks.length;
    // A run of plain blocks after an act heading (before its first scene) belongs with nothing: keep it as 'pre'.
    return out;
  };

  /** Moves unit `from` so it sits just before unit `before` (an index in the same list; units.length = the end).
   *  Answers a new block array; the blocks themselves are the same objects. */
  ST.move = function (blocks, from, before) {
    var u = ST.units(blocks);
    if (from < 0 || from >= u.length || before === from || before === from + 1) return blocks;
    var piece = blocks.slice(u[from].i, u[from].end);
    var at = before >= u.length ? blocks.length : u[before].i;
    var rest = blocks.slice(0, u[from].i).concat(blocks.slice(u[from].end));
    if (at > u[from].i) at -= piece.length;
    return rest.slice(0, at).concat(piece, rest.slice(at));
  };

  /** The synopsis of the scene whose heading is at i: the synopsis block directly under it. { k (index or -1), x } */
  ST.synopsis = function (blocks, i) {
    var k = i + 1;
    if (blocks[k] && blocks[k].t === 'synopsis') return { k: k, x: blocks[k].x };
    return { k: -1, x: '' };
  };

  /** Sets (or with empty text removes) a scene's synopsis. Answers a new block array. */
  ST.setSynopsis = function (blocks, i, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    var s = ST.synopsis(blocks, i), out = blocks.slice();
    if (s.k >= 0) {
      if (!text) out.splice(s.k, 1);
      else out[s.k] = { id: blocks[s.k].id, t: 'synopsis', x: text };
    } else if (text) out.splice(i + 1, 0, C.block('synopsis', text));
    return out;
  };

  /** Adds a scene heading (and its synopsis) before unit `before` (or at the end). Answers { blocks, id }. */
  ST.addScene = function (blocks, before, heading, syn) {
    var u = ST.units(blocks), at = before === undefined || before >= u.length ? blocks.length : u[before].i;
    var h = C.block('scene', heading || ''), add = [h];
    if (syn) add.push(C.block('synopsis', syn));
    // A new scene at the very end of an empty script replaces the lone empty heading.
    if (blocks.length === 1 && !blocks[0].x.trim() && blocks[0].t === 'scene') return { blocks: add, id: h.id };
    return { blocks: blocks.slice(0, at).concat(add, blocks.slice(at)), id: h.id };
  };

  ST.addSection = function (blocks, before, title) {
    var u = ST.units(blocks), at = before === undefined || before >= u.length ? blocks.length : u[before].i;
    var b = C.block('section', title || 'New act');
    return { blocks: blocks.slice(0, at).concat([b], blocks.slice(at)), id: b.id };
  };

  /** Removes a unit (a scene with everything in it, or an act heading). */
  ST.remove = function (blocks, k) {
    var u = ST.units(blocks)[k];
    if (!u) return blocks;
    var out = blocks.slice(0, u.i).concat(blocks.slice(u.end));
    return out.length ? out : [C.block('scene', '')];
  };

  // ---------- project data beside the script ----------
  var PLOT_COLORS = ['terra', 'sage', 'slate', 'ochre', 'plum', 'teal'];
  ST.PLOT_COLORS = PLOT_COLORS;
  ST.STATUS = [['idea', 'Idea'], ['draft', 'Draft'], ['polish', 'Polish'], ['done', 'Done']];
  ST.SHOTS = ['Wide', 'Medium', 'Close-Up', 'OTS', 'Insert', 'POV', 'Tracking', 'Aerial'];
  ST.SOUNDS = ['SFX', 'Music', 'Ambient'];

  /** Fills in the structure fields of a project (safe to run twice). */
  ST.tidy = function (p) {
    if (!p.sm || typeof p.sm !== 'object') p.sm = {};
    if (!Array.isArray(p.plots)) p.plots = [];
    if (!Array.isArray(p.beats)) p.beats = [];
    p.plots = p.plots.filter(function (x) { return x && x.id; });
    p.beats = p.beats.filter(function (x) { return x && x.id; });
    Object.keys(p.sm).forEach(function (k) {
      var m = p.sm[k];
      if (!m || typeof m !== 'object') { delete p.sm[k]; return; }
      if (!Array.isArray(m.pl)) m.pl = [];
      if (!Array.isArray(m.shots)) m.shots = [];
    });
    return p;
  };
  /** The structure data of a scene (made when first asked for). */
  ST.meta = function (p, id) {
    ST.tidy(p);
    if (!p.sm[id]) p.sm[id] = { pl: [], st: '', beat: '', shots: [] };
    return p.sm[id];
  };
  ST.peekMeta = function (p, id) { return (p.sm && p.sm[id]) || null; };
  ST.addPlot = function (p, name) {
    ST.tidy(p);
    var used = p.plots.map(function (x) { return x.c; });
    var c = PLOT_COLORS.filter(function (x) { return used.indexOf(x) < 0; })[0] || PLOT_COLORS[p.plots.length % PLOT_COLORS.length];
    var pl = { id: C.uid('l'), name: name || String.fromCharCode(65 + p.plots.length) + ' story', c: c };
    p.plots.push(pl);
    return pl;
  };
  /** The A, B and C stories every script starts with when plotlines are first used. */
  ST.ensurePlots = function (p) {
    ST.tidy(p);
    if (!p.plots.length) ['A story', 'B story', 'C story'].forEach(function (n) { ST.addPlot(p, n); });
    return p.plots;
  };

  // ---------- templates ----------
  // pos: where the beat usually lands, as a share of the running time.
  ST.TEMPLATES = {
    cat: { name: 'Save the Cat', about: '15 beats, for a feature of about 110 pages.', beats: [
      ['Opening Image', 'A snapshot of the hero\'s world before anything changes.', 1, 0],
      ['Theme Stated', 'Someone says what the story is really about, usually to the hero.', 1, 0.045],
      ['Set-Up', 'The hero, their world and what is missing from it.', 1, 0.01],
      ['Catalyst', 'The thing that happens and changes everything.', 1, 0.11],
      ['Debate', 'Should they go? Doubt, fear, one last chance to say no.', 1, 0.13],
      ['Break into Two', 'The hero chooses and steps into a new world.', 2, 0.23],
      ['B Story', 'A new relationship that carries the theme.', 2, 0.27],
      ['Fun and Games', 'The promise of the premise: what the poster shows.', 2, 0.30],
      ['Midpoint', 'A false victory or a false defeat; the stakes rise.', 2, 0.50],
      ['Bad Guys Close In', 'Doubt and enemies, inside and out, press harder.', 2, 0.55],
      ['All Is Lost', 'The worst moment; something or someone dies.', 2, 0.68],
      ['Dark Night of the Soul', 'The hero at the bottom, before the answer comes.', 2, 0.70],
      ['Break into Three', 'The answer, often from the B story.', 3, 0.77],
      ['Finale', 'The hero puts it all together and wins, changed.', 3, 0.80],
      ['Final Image', 'The opposite of the opening image: proof of change.', 3, 0.99]
    ] },
    circle: { name: 'Story Circle', about: 'Dan Harmon\'s eight steps, for any length.', beats: [
      ['You', 'A character in a zone of comfort.', 1, 0],
      ['Need', 'But they want something.', 1, 0.125],
      ['Go', 'They enter an unfamiliar situation.', 2, 0.25],
      ['Search', 'They adapt to it.', 2, 0.375],
      ['Find', 'They get what they wanted.', 2, 0.5],
      ['Take', 'They pay a heavy price for it.', 2, 0.625],
      ['Return', 'They go back to where they started.', 3, 0.75],
      ['Change', 'Having changed.', 3, 0.875]
    ] },
    three: { name: 'Classic 3-Act', about: 'Set-up, confrontation, resolution.', beats: [
      ['Set-Up', 'Who, where, and what they want.', 1, 0],
      ['Inciting Incident', 'The event that starts the story.', 1, 0.1],
      ['First Plot Point', 'The hero commits; no going back.', 1, 0.25],
      ['Rising Action', 'Obstacles grow; the hero tries and fails.', 2, 0.3],
      ['Midpoint', 'A turn that changes the goal or the stakes.', 2, 0.5],
      ['Second Plot Point', 'The crisis: everything seems lost.', 2, 0.75],
      ['Climax', 'The final confrontation.', 3, 0.88],
      ['Resolution', 'The new normal.', 3, 0.97]
    ] },
    sitcom: { name: 'Half-Hour Comedy', about: 'Cold open, three acts and a tag: about 30 pages.', beats: [
      ['Cold Open', 'A quick, funny scene that sets the tone (and maybe the problem).', 0, 0],
      ['A Story Set-Up', 'The main character wants something this week.', 1, 0.1],
      ['B Story Set-Up', 'A smaller story for the rest of the cast.', 1, 0.17],
      ['Act One Out', 'A turn that makes the problem worse: the act-break button.', 1, 0.3],
      ['Complications', 'Plans go wrong; the stories start to cross.', 2, 0.35],
      ['Act Two Out', 'The lowest, funniest moment.', 2, 0.62],
      ['Resolution', 'Things are fixed, or nearly; someone learns something, or doesn\'t.', 3, 0.68],
      ['Tag', 'One last joke after it\'s all over.', 4, 0.95]
    ] }
  };
  var ACTS = ['Cold open', 'Act One', 'Act Two', 'Act Three', 'Tag'];
  ST.actName = function (n) { return ACTS[n] || 'Act ' + n; };

  /** Beat cards for a template, laid out on the board in a column per act. */
  ST.beatsFrom = function (key) {
    var tpl = ST.TEMPLATES[key];
    if (!tpl) return [];
    var col = {}, out = [];
    tpl.beats.forEach(function (b) {
      var a = b[2];
      col[a] = (col[a] || 0) + 1;
      out.push({ id: C.uid('t'), t: b[0], d: b[1], act: a, pos: b[3], x: 16 + Object.keys(ACTS).indexOf(String(a)) * 250, y: 50 + (col[a] - 1) * 150, c: ['slate', 'terra', 'sage', 'ochre', 'plum'][a] || 'slate' });
    });
    // Columns only for the acts the template uses.
    var acts = Object.keys(col).map(Number).sort(function (a, b) { return a - b; });
    out.forEach(function (b) { b.x = 16 + acts.indexOf(b.act) * 250; });
    return out;
  };

  /** A script skeleton from beats: an act heading per act, a scene per beat with the beat as its synopsis.
   *  Answers { blocks, links: [[sceneId, beatId]] }. */
  ST.scaffold = function (beats, keep) {
    var blocks = (keep || []).slice(), links = [], act = null;
    beats.forEach(function (b) {
      if (b.act !== act) { act = b.act; blocks.push(C.block('section', ST.actName(act))); }
      var h = C.block('scene', '');
      blocks.push(h, C.block('synopsis', b.t + ': ' + b.d));
      links.push([h.id, b.id]);
    });
    return { blocks: blocks, links: links };
  };

  /** True when the script has nothing written yet (so a template may build its skeleton). */
  ST.isEmpty = function (blocks) {
    return !blocks.some(function (b) { return b.x.trim() && !(b.t === 'transition' && /^FADE IN:?$/i.test(b.x.trim())); });
  };

  /** Scenes with their acts, numbers, lengths, synopsis and data, for the cards, outline and map. */
  ST.scenes = function (p, st) {
    var bl = p.blocks, u = ST.units(bl), act = null, n = 0, out = [], len = st && st.scenes ? {} : null;
    if (len) st.scenes.forEach(function (s) { len[s.i] = s; });
    u.forEach(function (x, k) {
      if (x.kind === 'section') { act = { k: k, i: x.i, id: x.id, title: bl[x.i].x }; out.push({ kind: 'act', k: k, act: act }); return; }
      if (x.kind !== 'scene') return;
      n++;
      var syn = ST.synopsis(bl, x.i).x, first = '';
      if (!syn) for (var j = x.i + 1; j < x.end; j++) if (bl[j].t === 'action' && bl[j].x.trim()) { first = bl[j].x.trim().replace(/\s+/g, ' '); break; }
      var m = ST.peekMeta(p, x.id) || { pl: [], st: '', beat: '', shots: [] };
      var s = len && len[x.i];
      out.push({ kind: 'scene', k: k, i: x.i, id: x.id, n: bl[x.i].n || String(n), head: bl[x.i].x.trim().toUpperCase(), syn: syn, first: first,
        act: act, m: m, eighths: s ? s.eighths : '', page: s ? s.page : 1, lines: s ? s.len : 0, who: s ? s.who : [] });
    });
    return out;
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
