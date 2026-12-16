// The Structure screen: scene cards (corkboard), beat board, outline and story map, and their sheets (a scene's card,
// a beat, templates, plotlines, the shot list). Every change goes into the script or the project at once, so the
// four views and the page always agree.
(function (SW) {
  'use strict';
  var C = SW.C, ST = SW.ST, UI = SW.UI, ED = SW.ED;
  var BD = SW.BOARD = {};
  var esc = UI.esc;
  var tab = 'cards', open = false, filter = '', closedActs = {};

  function A() { return SW.APP; }
  function P() { return A().project; }
  function colorVar(c) { return 'var(--' + (c || 'slate') + ')'; }
  function plot(id) { return P().plots.filter(function (x) { return x.id === id; })[0]; }
  function beat(id) { return P().beats.filter(function (x) { return x.id === id; })[0]; }
  function scenesNow() { return ST.scenes({ blocks: ED.blocks(), sm: P().sm }, A().stats()); }
  function setBlocks(list, kind) { ED.setAll(list, kind || 'structure'); A().touch(); }

  BD.isOpen = function () { return open; };
  BD.tab = function () { return tab; };
  BD.open = function (t) {
    ST.tidy(P());
    if (t) tab = t;
    open = true;
    A().typingOff();
    document.documentElement.classList.add('structOn');
    BD.draw();
    A().buzz('lift');
  };
  BD.close = function () {
    if (!open) return false;
    open = false;
    document.documentElement.classList.remove('structOn');
    return true;
  };
  BD.setTab = function (t) { tab = t; BD.draw(); A().buzz('seg'); document.getElementById('stBody').scrollTop = 0; };

  var drawT = 0;
  /** Redraw soon (after the script changed while the screen is open). */
  BD.soon = function () { if (!open) return; clearTimeout(drawT); drawT = setTimeout(BD.draw, 250); };

  BD.draw = function () {
    if (!open) return;
    var tabs = [['cards', 'Cards'], ['beats', 'Beats'], ['outline', 'Outline'], ['map', 'Map']];
    document.getElementById('stTabs').innerHTML = tabs.map(function (x) { return '<button data-act="sttab" data-v="' + x[0] + '" class="' + (tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('');
    var body = document.getElementById('stBody'), st = body.scrollTop, sl = body.scrollLeft;
    body.className = 'st-' + tab;
    body.innerHTML = tab === 'cards' ? cards() : tab === 'beats' ? beats() : tab === 'outline' ? outline() : map();
    body.scrollTop = st; body.scrollLeft = sl;
    var add = document.getElementById('stAdd');
    add.hidden = tab === 'map';
    add.setAttribute('aria-label', tab === 'beats' ? 'New beat' : tab === 'outline' ? 'New act' : 'New scene');
  };

  // ---------- pieces ----------
  function plotDots(m) {
    return (m.pl || []).map(function (id) { var x = plot(id); return x ? '<span class="pdot" style="background:' + colorVar(x.c) + '" title="' + esc(x.name) + '"></span>' : ''; }).join('');
  }
  function statusTag(m) {
    var s = ST.STATUS.filter(function (x) { return x[0] === m.st; })[0];
    return s ? '<span class="stag st-' + s[0] + '">' + s[1] + '</span>' : '';
  }
  function edgeOf(m) {
    var x = m.pl && m.pl.length ? plot(m.pl[0]) : null;
    return x ? colorVar(x.c) : 'var(--line)';
  }
  function filterBar() {
    var p = P();
    if (!p.plots.length) return '<div class="stBar"><button class="chip" data-act="plots">+ Plotlines</button><button class="chip" data-act="templates">Templates</button></div>';
    return '<div class="stBar"><button class="chip' + (!filter ? ' on' : '') + '" data-act="stfilter" data-v="">All</button>' +
      p.plots.map(function (x) { return '<button class="chip' + (filter === x.id ? ' on' : '') + '" data-act="stfilter" data-v="' + x.id + '"><span class="pdot" style="background:' + colorVar(x.c) + '"></span>' + esc(x.name) + '</button>'; }).join('') +
      '<button class="chip" data-act="plots">Edit</button></div>';
  }

  // ---------- cards (the corkboard) ----------
  function cards() {
    var list = scenesNow(), out = [filterBar()], grid = [], any = false;
    list.forEach(function (s) {
      if (s.kind === 'act') { grid.push('<div class="actDiv" data-act="actedit" data-k="' + s.k + '">' + esc(s.act.title || 'Act') + '</div>'); return; }
      if (filter && s.m.pl.indexOf(filter) < 0) return;
      any = true;
      var b = s.m.beat ? beat(s.m.beat) : null;
      grid.push('<div class="ccard" data-k="' + s.k + '" data-act="scard" data-id="' + s.id + '" style="--edge:' + edgeOf(s.m) + '">' +
        '<div class="cTop"><span class="cNo">' + esc(s.n) + '</span><span class="cLen">' + (s.eighths ? s.eighths + (s.eighths === '1' ? ' pg' : ' pgs') : '') + '</span><span class="grip" data-grip aria-label="Drag to move">' + UI.icon('grip') + '</span></div>' +
        '<div class="cHead">' + esc(s.head || 'Untitled scene') + '</div>' +
        (s.syn ? '<div class="cSyn">' + esc(s.syn) + '</div>' : s.first ? '<div class="cSyn dim">' + esc(s.first) + '</div>' : '<div class="cSyn dim">No synopsis yet.</div>') +
        (s.m.sk && s.m.sk.length && SW.INK ? '<div class="cSk">' + SW.INK.sketchSVG(s.m.sk[0]) + (s.m.sk.length > 1 ? '<span>' + s.m.sk.length + '</span>' : '') + '</div>' : '') +
        '<div class="cFoot">' + plotDots(s.m) + (b ? '<span class="cBeat">' + esc(b.t) + '</span>' : '') + statusTag(s.m) + (s.m.shots.length ? '<span class="cShots">' + s.m.shots.length + ' shot' + (s.m.shots.length === 1 ? '' : 's') + '</span>' : '') + '</div></div>');
    });
    if (!any && !filter) return out.join('') + '<div class="empty"><p>No scenes yet.</p><p class="muted">Write a scene heading, tap + for a new card, or start from a template.</p><button class="btn" data-act="templates">Templates</button></div>';
    if (!any) return out.join('') + '<p class="muted" style="padding:16px">No scenes in this plotline yet. Open a card and tap the plotline to add it.</p>';
    return out.join('') + '<div class="grid" data-drag="grid">' + grid.join('') + '</div><p class="muted hint">Tap a card to open it. Drag the dots in its corner to move the scene; the script moves with it.</p>';
  }

  // ---------- outline ----------
  function outline() {
    var list = scenesNow(), out = [], hasAct = list.some(function (s) { return s.kind === 'act'; });
    var groups = [], g = { act: null, scenes: [] };
    list.forEach(function (s) {
      if (s.kind === 'act') { if (g.act || g.scenes.length) groups.push(g); g = { act: s, scenes: [] }; }
      else g.scenes.push(s);
    });
    groups.push(g);
    groups.forEach(function (gr) {
      if (!gr.act && !gr.scenes.length) return;
      var lines = 0; gr.scenes.forEach(function (s) { lines += s.lines; });
      var key = gr.act ? gr.act.act.id : 'none', shut = closedActs[key];
      out.push('<div class="oAct">' +
        '<button class="oTw" data-act="acttoggle" data-id="' + key + '" aria-label="Open or close">' + UI.icon(shut ? 'chev' : 'down') + '</button>' +
        (gr.act ? '<button class="oT" data-act="actedit" data-k="' + gr.act.k + '">' + esc(gr.act.act.title || 'Act') + '</button>' : '<span class="oT">' + (hasAct ? 'Before the first act' : 'Scenes') + '</span>') +
        '<span class="oN">' + gr.scenes.length + (gr.scenes.length === 1 ? ' scene' : ' scenes') + ' · ' + C.eighths(lines || 0, A().stats().layout.perPage) + ' pg</span></div>');
      if (shut) return;
      out.push('<div class="oList" data-drag="list">');
      gr.scenes.forEach(function (s) {
        var b = s.m.beat ? beat(s.m.beat) : null;
        out.push('<div class="oScene" data-k="' + s.k + '" data-act="scard" data-id="' + s.id + '" style="--edge:' + edgeOf(s.m) + '"><span class="grip" data-grip>' + UI.icon('grip') + '</span><span class="oNo">' + esc(s.n) + '</span>' +
          '<div class="grow"><div class="oHead">' + esc(s.head || 'Untitled scene') + '</div><div class="oSyn">' + esc(s.syn || s.first || '') + '</div>' +
          '<div class="cFoot">' + plotDots(s.m) + (b ? '<span class="cBeat">' + esc(b.t) + '</span>' : '') + statusTag(s.m) + '</div></div><span class="oLen">' + esc(s.eighths) + '</span></div>');
      });
      out.push('</div>');
      if (gr.act) out.push('<button class="oAdd" data-act="sceneadd" data-after="' + (gr.scenes.length ? gr.scenes[gr.scenes.length - 1].k : gr.act.k) + '">+ Scene in ' + esc(gr.act.act.title || 'this act') + '</button>');
    });
    if (!list.length) out.push('<div class="empty"><p>Nothing to outline yet.</p><button class="btn" data-act="templates">Start from a template</button></div>');
    return '<div class="outline">' + out.join('') + '</div><p class="muted hint">Acts are "Section" lines in the script. Tap + to add one; drag the dots beside a scene to move it.</p>';
  }

  // ---------- beats ----------
  function beats() {
    var p = P();
    var bar = '<div class="stBar"><button class="chip" data-act="templates">Templates</button><button class="chip" data-act="beatadd">+ Beat</button>' +
      (p.beats.length ? '<span class="muted" style="align-self:center;margin-left:4px">' + p.beats.length + ' beats</span>' : '') + '</div>';
    if (!p.beats.length) return bar + '<div class="empty"><p>The beat board is empty.</p><p class="muted">Beats are the turns of your story. Start from a template, or add your own with +.</p>' +
      Object.keys(ST.TEMPLATES).map(function (k) { return '<button class="btn" data-act="tplapply" data-v="' + k + '" style="margin:4px">' + esc(ST.TEMPLATES[k].name) + '</button>'; }).join('') + '</div>';
    var counts = {}, sl = scenesNow();
    sl.forEach(function (s) { if (s.kind === 'scene' && s.m.beat) counts[s.m.beat] = (counts[s.m.beat] || 0) + 1; });
    var W = 0, H = 0;
    p.beats.forEach(function (b) { W = Math.max(W, b.x + 250); H = Math.max(H, b.y + 160); });
    // Act names over each column a template made.
    var heads = {}, hh = '';
    p.beats.forEach(function (b) { if (b.act !== undefined && heads[b.act] === undefined) heads[b.act] = b.x; });
    Object.keys(heads).forEach(function (a) { hh += '<div class="bAct" style="left:' + heads[a] + 'px">' + esc(ST.actName(+a)) + '</div>'; });
    return bar + '<div class="board" style="width:' + W + 'px;height:' + H + 'px">' + hh + p.beats.map(function (b) {
      var n = counts[b.id] || 0;
      return '<div class="bcard" data-beat="' + b.id + '" style="left:' + b.x + 'px;top:' + b.y + 'px;--edge:' + colorVar(b.c) + '">' +
        '<div class="bT">' + esc(b.t) + '</div><div class="bD">' + esc(b.d) + '</div>' +
        '<div class="bF">' + (n ? n + (n === 1 ? ' scene' : ' scenes') : '<span class="dim">No scenes yet</span>') + (b.pos !== undefined && b.pos !== null ? '<span>· p. ' + Math.max(1, Math.round(b.pos * Math.max(A().stats().pages, targetPages()))) + '</span>' : '') + '</div></div>';
    }).join('') + '</div><p class="muted hint">Drag cards anywhere. Tap one to edit it and link scenes to it.</p>';
  }
  function targetPages() { var k = P().beatTpl; return k === 'sitcom' ? 30 : k === 'cat' ? 110 : 100; }

  // ---------- the story map ----------
  function map() {
    var p = P(), list = scenesNow().filter(function (s) { return s.kind === 'scene'; }), acts = scenesNow().filter(function (s) { return s.kind === 'act'; });
    if (!list.length) return '<div class="empty"><p>The story map shows every scene along the running time, one row per plotline. Write some scenes first.</p></div>';
    var per = A().stats().layout.perPage, total = 0, at = {};
    list.forEach(function (s) { at[s.id] = total; total += Math.max(s.lines, 4); });
    var pages = Math.max(1, total / per);
    var vw = (document.getElementById('stBody').clientWidth || 380) - 24;
    var minLen = 1e9; list.forEach(function (s) { minLen = Math.min(minLen, Math.max(s.lines, 4)); });
    // Fill the width, but give the shortest scene at least 30 px (a skeleton of empty scenes still reads), up to 5,000 px in all.
    var sc = Math.max(28, (vw - 70) / pages, Math.min(30 * per / minLen, 5000 / pages)), X0 = 70;
    var W = Math.ceil(X0 + pages * sc + 20);
    var lanes = p.plots.map(function (x) { return { id: x.id, name: x.name, c: colorVar(x.c) }; });
    lanes.push({ id: '', name: lanes.length ? 'Other' : 'Scenes', c: 'var(--ink3)' });
    var beatsRow = p.beats.length ? 84 : 0, top = 30 + beatsRow, LH = 46, H = top + lanes.length * LH + 40;
    var x = function (lines) { return X0 + (lines / per) * sc; };
    var svg = '<svg class="smap" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">';
    // Acts as soft bands.
    var actStart = list.length ? [] : [];
    acts.forEach(function (a, k) {
      var first = list.filter(function (s) { return s.k > a.k; })[0];
      if (!first) return;
      var nextAct = acts[k + 1], lastScene = list.filter(function (s) { return s.k > a.k && (!nextAct || s.k < nextAct.k); }).pop();
      var x1 = x(at[first.id]), x2 = x(at[lastScene.id] + Math.max(lastScene.lines, 4));
      svg += '<rect x="' + x1 + '" y="20" width="' + (x2 - x1) + '" height="' + (H - 40) + '" class="band' + (k % 2) + '"/><text x="' + (x1 + 4) + '" y="14" class="actT">' + esc(a.act.title) + '</text>';
    });
    // Beats: where they usually fall (a tick) and the scenes linked to them (a dot on the scene).
    if (p.beats.length) {
      // Labels go in the first of four rows where they fit; where none has room, the dot alone (tap the block for more).
      var rowEnd = [0, 0, 0, 0], marks = [];
      p.beats.forEach(function (b) {
        var linked = list.filter(function (s) { return s.m.beat === b.id; });
        var bx = linked.length ? x(at[linked[0].id]) + 4 : b.pos !== undefined && b.pos !== null ? X0 + b.pos * pages * sc : null;
        if (bx !== null) marks.push({ b: b, x: bx, on: linked.length > 0 });
      });
      marks.sort(function (a, b2) { return a.x - b2.x; });
      marks.forEach(function (mk) {
        var w = 12 + mk.b.t.length * 5.6, r = -1;
        for (var q = 0; q < 4; q++) if (rowEnd[q] <= mk.x) { r = q; break; }
        var row = 32 + (r < 0 ? 3 : r) * 17;
        if (r >= 0) rowEnd[r] = mk.x + w + 6;
        svg += '<line x1="' + mk.x + '" x2="' + mk.x + '" y1="' + (row + 4) + '" y2="' + (H - 30) + '" class="bLine' + (mk.on ? ' on' : '') + '"/>' +
          '<circle cx="' + mk.x + '" cy="' + row + '" r="4" class="bDot' + (mk.on ? ' on' : '') + '"/>' + (r >= 0 ? '<text x="' + (mk.x + 7) + '" y="' + (row + 4) + '" class="bTxt">' + esc(mk.b.t) + '</text>' : '');
      });
    }
    lanes.forEach(function (ln, k) {
      var y = top + k * LH;
      svg += '<line x1="0" x2="' + W + '" y1="' + (y + LH - 4) + '" y2="' + (y + LH - 4) + '" class="laneL"/><text x="6" y="' + (y + 26) + '" class="laneT">' + esc(ln.name.length > 9 ? ln.name.slice(0, 8) + '…' : ln.name) + '</text>';
      list.forEach(function (s) {
        var inLane = ln.id ? s.m.pl.indexOf(ln.id) >= 0 : !s.m.pl.length;
        if (!inLane) return;
        var x1 = x(at[s.id]), w = Math.max(6, (Math.max(s.lines, 4) / per) * sc - 2);
        svg += '<g data-act="stgo" data-i="' + s.i + '" class="sRect"><rect x="' + x1 + '" y="' + (y + 8) + '" width="' + w + '" height="' + (LH - 18) + '" rx="5" style="fill:' + ln.c + '"/>' +
          (w > 18 ? '<text x="' + (x1 + 5) + '" y="' + (y + 28) + '" class="sNo">' + esc(s.n) + '</text>' : '') + '</g>';
      });
    });
    // Page ruler.
    var step = pages > 60 ? 10 : pages > 20 ? 5 : 1;
    for (var pg = 0; pg <= pages; pg += step) {
      var px = X0 + pg * sc;
      svg += '<line x1="' + px + '" x2="' + px + '" y1="' + (H - 30) + '" y2="' + (H - 24) + '" class="laneL"/><text x="' + px + '" y="' + (H - 10) + '" class="ruler">' + (pg + 1) + '</text>';
    }
    svg += '</svg>';
    return '<div class="mapWrap">' + svg + '</div><p class="muted hint">Each block is a scene, as long as its pages, in the row of each plotline it belongs to. Tap one to go there.' + (p.beats.length ? ' Dots along the top are beats: filled where a scene is linked, hollow where the beat usually falls.' : '') + '</p>';
  }

  // ---------- sheets ----------
  BD.sceneSheet = function (id) {
    var bl = ED.blocks(), i = -1;
    for (var k = 0; k < bl.length; k++) if (bl[k].id === id) { i = k; break; }
    if (i < 0) return UI.head('Scene', 'That scene is gone.');
    var p = P(), m = ST.meta(p, id), syn = ST.synopsis(bl, i).x;
    var list = scenesNow().filter(function (s) { return s.kind === 'scene'; }), me = list.filter(function (s) { return s.id === id; })[0] || {};
    var pos = list.indexOf(me);
    return UI.head('Scene ' + (me.n || ''), (me.eighths ? me.eighths + ' pg · p. ' + me.page : '') + (me.who && me.who.length ? ' · ' + me.who.map(esc).join(', ') : '')) +
      '<label class="field"><span>Heading</span><input id="scHead" value="' + esc(bl[i].x) + '" autocapitalize="characters" placeholder="INT. PLACE - DAY"></label>' +
      '<label class="field"><span>Synopsis (shows on the card; never printed)</span><textarea id="scSyn" rows="3" placeholder="What happens, in a line or two">' + esc(syn) + '</textarea></label>' +
      '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="scsave" data-id="' + id + '">Save</button><button class="btn" data-act="scgo" data-id="' + id + '">Go to scene</button></div>' +
      '<div class="sect"><span class="lbl">Plotlines</span><div class="chipRow">' + ST.ensurePlots(p).map(function (x) {
        return '<button class="chip' + (m.pl.indexOf(x.id) >= 0 ? ' on' : '') + '" data-act="scplot" data-id="' + id + '" data-v="' + x.id + '"><span class="pdot" style="background:' + colorVar(x.c) + '"></span>' + esc(x.name) + '</button>';
      }).join('') + '<button class="chip" data-act="plots">Edit</button></div></div>' +
      '<div class="sect"><span class="lbl">Status</span><div class="seg">' + [['', 'None']].concat(ST.STATUS).map(function (x) {
        return '<button data-act="scstat" data-id="' + id + '" data-v="' + x[0] + '" class="' + (m.st === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div></div>' +
      (p.beats.length ? '<div class="sect"><span class="lbl">Beat</span><div class="chipRow">' + [{ id: '', t: 'None' }].concat(p.beats).map(function (b) {
        return '<button class="chip' + ((m.beat || '') === b.id ? ' on' : '') + '" data-act="scbeat" data-id="' + id + '" data-v="' + b.id + '">' + esc(b.t) + '</button>';
      }).join('') + '</div></div>' : '') +
      '<div class="sect"><span class="lbl">Shots and doodles</span><div class="actions" style="margin-top:0"><button class="btn" data-act="shots" data-id="' + id + '">' + UI.icon('camera') + 'Shot list · ' + m.shots.length + '</button>' +
      '<button class="btn" data-act="doodle" data-id="' + id + '" data-f="' + ((m.sk || []).length ? 0 : 'new') + '">' + UI.icon('doodle') + 'Doodles · ' + (m.sk || []).length + '</button>' +
      '<button class="btn" data-act="clock" data-id="' + id + '">' + UI.icon('clock') + 'Stopwatch' + (m.tm && m.tm.length ? ' · ' + SW.PR.clock(m.tm[m.tm.length - 1].ms) : '') + '</button></div></div>' +
      '<div class="sect"><span class="lbl">Move</span><div class="actions" style="margin-top:0">' +
      '<button class="btn small" data-act="scmove" data-id="' + id + '" data-v="-1"' + (pos <= 0 ? ' disabled' : '') + '>Earlier</button>' +
      '<button class="btn small" data-act="scmove" data-id="' + id + '" data-v="1"' + (pos >= list.length - 1 ? ' disabled' : '') + '>Later</button>' +
      (p.lock && p.lock.sc ? '<button class="btn small" data-act="omit" data-id="' + id + '">Omit (keeps its number)</button>' : '') +
      '<button class="btn small danger" data-act="scdel" data-id="' + id + '">' + UI.icon('trash') + 'Delete scene</button></div></div>';
  };

  BD.beatSheet = function (id) {
    var b = beat(id);
    if (!b) return UI.head('Beat', 'That beat is gone.');
    var list = scenesNow().filter(function (s) { return s.kind === 'scene'; });
    return UI.head(b.t || 'Beat', b.act !== undefined ? esc(ST.actName(b.act)) : '') +
      '<label class="field"><span>Name</span><input id="btT" value="' + esc(b.t) + '" maxlength="60"></label>' +
      '<label class="field"><span>What happens</span><textarea id="btD" rows="3">' + esc(b.d) + '</textarea></label>' +
      '<div class="sect"><span class="lbl">Colour</span><div class="chipRow">' + ST.PLOT_COLORS.map(function (c) {
        return '<button class="swatch' + (b.c === c ? ' on' : '') + '" data-act="btcol" data-id="' + id + '" data-v="' + c + '" style="background:' + colorVar(c) + '" aria-label="' + c + '"></button>';
      }).join('') + '</div></div>' +
      '<div class="sect"><span class="lbl">Scenes in this beat</span>' + (list.length ? '<div class="chipRow">' + list.map(function (s) {
        return '<button class="chip' + (s.m.beat === id ? ' on' : '') + '" data-act="btlink" data-id="' + id + '" data-v="' + s.id + '">' + esc(s.n) + ' · ' + esc((s.head || 'Untitled').slice(0, 26)) + '</button>';
      }).join('') + '</div>' : '<p class="muted">No scenes yet.</p>') + '</div>' +
      '<div class="actions"><button class="btn primary" data-act="btsave" data-id="' + id + '">Save</button><button class="btn danger" data-act="btdel" data-id="' + id + '">' + UI.icon('trash') + 'Delete</button></div>';
  };

  BD.templates = function () {
    var p = P(), empty = ST.isEmpty(ED.blocks());
    return UI.head('Story templates', empty ? 'Your script is empty, so a template also writes its skeleton: an act heading for each act and a scene card for each beat.' : 'Adds the beats to the beat board. Your script stays as it is; link scenes to beats from each card.') +
      Object.keys(ST.TEMPLATES).map(function (k) {
        var t = ST.TEMPLATES[k];
        return '<button class="row" data-act="tplapply" data-v="' + k + '"><div class="grow"><div class="t1">' + esc(t.name) + (p.beatTpl === k ? ' <span class="chip" style="height:22px;font-size:11px">In use</span>' : '') + '</div><div class="t2" style="white-space:normal">' + esc(t.about) + ' ' + t.beats.map(function (b) { return b[0]; }).join(' · ') + '</div></div></button>';
      }).join('') + (p.beats.length ? '<p class="muted" style="margin-top:10px">Choosing a template replaces the beats on the board. Scenes linked to old beats lose the link; nothing in the script changes.</p>' : '');
  };

  BD.plotSheet = function () {
    var p = P();
    ST.ensurePlots(p);
    return UI.head('Plotlines', 'The stories running through the script. Their colours mark the edges of the cards.') +
      p.plots.map(function (x) {
        return '<div class="row"><span class="pdot big" style="background:' + colorVar(x.c) + '"></span><input class="search" style="margin:0;flex:1" data-plot="' + x.id + '" value="' + esc(x.name) + '" maxlength="30">' +
          '<button class="ib" data-act="plotcol" data-id="' + x.id + '" aria-label="Colour">' + UI.icon('look') + '</button><button class="ib" data-act="plotdel" data-id="' + x.id + '" aria-label="Delete">' + UI.icon('trash') + '</button></div>';
      }).join('') + '<div class="actions"><button class="btn primary" data-act="plotsave">Save</button><button class="btn" data-act="plotadd">' + UI.icon('plus') + 'Plotline</button></div>';
  };

  BD.actSheet = function (k) {
    var bl = ED.blocks(), u = ST.units(bl)[k];
    if (!u || u.kind !== 'section') return UI.head('Act', '');
    return UI.head('Act', 'An act is a Section line in the script. It is never printed.') +
      '<label class="field"><span>Name</span><input id="actT" value="' + esc(bl[u.i].x) + '" maxlength="60"></label>' +
      '<div class="actions"><button class="btn primary" data-act="actsave" data-k="' + k + '">Save</button><button class="btn danger" data-act="actdel" data-k="' + k + '">Remove the act heading</button></div>' +
      '<p class="muted">Removing the heading keeps every scene under it.</p>';
  };

  BD.shotSheet = function (id) {
    var bl = ED.blocks(), i = -1;
    for (var k = 0; k < bl.length; k++) if (bl[k].id === id) { i = k; break; }
    var m = ST.meta(P(), id), s = scenesNow().filter(function (x) { return x.id === id; })[0] || {};
    return UI.head('Shot list', 'Scene ' + esc(s.n || '') + ' · ' + esc((bl[i] && bl[i].x.toUpperCase()) || 'Untitled scene')) +
      (m.shots.length ? m.shots.map(function (sh, n) {
        return '<div class="shot" data-shot="' + sh.id + '"><div class="shTop2"><span class="cNo">' + (n + 1) + '</span><div class="chipRow">' + ST.SHOTS.map(function (k2) {
          return '<button class="chip' + (sh.k === k2 ? ' on' : '') + '" data-act="shkind" data-id="' + id + '" data-s="' + sh.id + '" data-v="' + k2 + '">' + k2 + '</button>';
        }).join('') + '</div></div>' +
          '<input class="search" data-shx="' + sh.id + '" value="' + esc(sh.x) + '" placeholder="What we see">' +
          '<div class="chipRow" style="margin:4px 0 6px">' + [''].concat(ST.SOUNDS).map(function (k3) {
            return '<button class="chip' + ((sh.snd || '') === k3 ? ' on' : '') + '" data-act="shsnd" data-id="' + id + '" data-s="' + sh.id + '" data-v="' + k3 + '">' + (k3 || 'No sound cue') + '</button>';
          }).join('') + '</div>' +
          (sh.snd ? '<input class="search" data-shs="' + sh.id + '" value="' + esc(sh.sx || '') + '" placeholder="' + (sh.snd === 'Music' ? 'Which music' : sh.snd === 'SFX' ? 'Which sound' : 'The room or place') + '">' : '') +
          '<div class="actions" style="margin:2px 0 0"><button class="btn small" data-act="shup" data-id="' + id + '" data-s="' + sh.id + '"' + (n ? '' : ' disabled') + '>Earlier</button><button class="btn small danger" data-act="shdel" data-id="' + id + '" data-s="' + sh.id + '">Remove</button></div></div>';
      }).join('') : '<p class="muted">No shots yet. Add one for each set-up: the kind of shot, what we see, and any sound cue.</p>') +
      '<div class="actions"><button class="btn primary" data-act="shadd" data-id="' + id + '">' + UI.icon('plus') + 'Shot</button><button class="btn" data-act="shshare">' + UI.icon('share') + 'Share every shot list</button><button class="btn" data-act="scard" data-id="' + id + '">Back to the card</button></div>';
  };

  /** Every scene's shots as plain text (for the share button). */
  BD.shotText = function () {
    var out = [A().project.title.toUpperCase() + ': SHOT LIST', ''];
    scenesNow().forEach(function (s) {
      if (s.kind !== 'scene' || !s.m.shots.length) return;
      out.push(s.n + '. ' + (s.head || 'UNTITLED SCENE'));
      s.m.shots.forEach(function (sh, k) { out.push('  ' + s.n + String.fromCharCode(65 + (k % 26)) + '  ' + (sh.k || 'Shot').toUpperCase() + (sh.x ? ': ' + sh.x : '') + (sh.snd ? '   [' + sh.snd + (sh.sx ? ': ' + sh.sx : '') + ']' : '')); });
      out.push('');
    });
    return out.length > 2 ? out.join('\n') : '';
  };

  // ---------- dragging: cards and outline rows (by their dots), and beat cards (anywhere) ----------
  BD.initDrag = function () {
    var body = document.getElementById('stBody');
    var drag = null;
    body.addEventListener('pointerdown', function (e) {
      var g = e.target.closest('[data-grip]'), bc = e.target.closest('.bcard');
      if (g) {
        var item = g.closest('[data-k]');
        if (!item) return;
        e.preventDefault();
        var r = item.getBoundingClientRect();
        drag = { kind: 'list', el: item, k: +item.getAttribute('data-k'), dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
        g.setPointerCapture(e.pointerId);
        item.classList.add('lifted');
        A().buzz('lift');
      } else if (bc) {
        var b = beat(bc.getAttribute('data-beat'));
        if (!b) return;
        // A finger drags a beat after a short hold (so the board still scrolls); a mouse or pen drags at once.
        drag = { kind: 'beat', el: bc, b: b, x0: e.clientX, y0: e.clientY, bx: b.x, by: b.y, moved: false, id: e.pointerId, live: e.pointerType !== 'touch' };
        var me = drag;
        if (!drag.live) me.t = setTimeout(function () { if (drag === me) { me.live = true; bc.classList.add('lifted'); A().buzz('lift'); } }, 260);
        try { bc.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      }
    });
    body.addEventListener('touchmove', function (e) { if (drag && (drag.kind === 'list' || drag.live)) e.preventDefault(); }, { passive: false });
    body.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      if (drag.kind === 'beat') {
        if (!drag.live) { clearTimeout(drag.t); drag = null; return; }
        if (!drag.moved) drag.el.classList.add('lifted');
        drag.moved = true;
        drag.el.style.left = Math.max(0, drag.bx + dx) + 'px';
        drag.el.style.top = Math.max(36, drag.by + dy) + 'px';
        return;
      }
      drag.moved = true;
      drag.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      // Where it would land: before or after the nearest other item.
      var items = Array.prototype.slice.call(body.querySelectorAll('[data-k].ccard, [data-k].oScene')).filter(function (x) { return x !== drag.el; });
      var best = null, bd = 1e9;
      items.forEach(function (x) {
        var r = x.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var d = Math.hypot(cx - e.clientX, (cy - e.clientY) * 1.4);
        if (d < bd) { bd = d; best = x; }
      });
      body.querySelectorAll('.dropB, .dropA').forEach(function (x) { x.classList.remove('dropB', 'dropA'); });
      if (best) {
        var r2 = best.getBoundingClientRect(), grid = best.classList.contains('ccard');
        var after = grid ? (e.clientX > r2.left + r2.width / 2) : (e.clientY > r2.top + r2.height / 2);
        best.classList.add(after ? 'dropA' : 'dropB');
        drag.target = { k: +best.getAttribute('data-k'), after: after };
      }
      // Scroll near the edges.
      var br = body.getBoundingClientRect();
      if (e.clientY < br.top + 50) body.scrollTop -= 12; else if (e.clientY > br.bottom - 70) body.scrollTop += 12;
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      clearTimeout(d.t);
      d.el.classList.remove('lifted');
      d.el.style.transform = '';
      body.querySelectorAll('.dropB, .dropA').forEach(function (x) { x.classList.remove('dropB', 'dropA'); });
      if (e.type === 'pointercancel') { BD.draw(); return; }
      if (d.kind === 'beat') {
        if (!d.moved) { BD.openBeat(d.b.id); return; }
        d.b.x = Math.max(0, Math.round((d.bx + (e.clientX - d.x0)) / 10) * 10);
        d.b.y = Math.max(36, Math.round((d.by + (e.clientY - d.y0)) / 10) * 10);
        A().touch();
        BD.draw();
        return;
      }
      noClick = Date.now();
      if (!d.moved || !d.target) return;
      var before = d.target.k + (d.target.after ? 1 : 0);
      BD.moveUnit(d.k, before);
    }
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', end);
  };
  var noClick = 0;

  /** Moves a scene (by unit index) to sit before unit `before`. */
  BD.moveUnit = function (k, before) {
    var bl = ED.blocks(), out = ST.move(bl, k, before);
    if (out === bl) return false;
    setBlocks(out, 'move');
    A().buzz('confirm');
    UI.toast('Scene moved. Undo on the ribbon puts it back.');
    BD.draw();
    return true;
  };
  BD.openBeat = function (id) { UI.openSheet('beat', BD.beatSheet(id)); };

  // ---------- actions ----------
  function sceneIndex(id) { var bl = ED.blocks(); for (var k = 0; k < bl.length; k++) if (bl[k].id === id) return k; return -1; }
  /** Redraws the open sheet, keeping whatever was typed in its boxes but not saved yet. */
  function keepRefresh(html) {
    var typed = {};
    document.querySelectorAll('#sheet input[id], #sheet textarea[id]').forEach(function (f) { typed[f.id] = f.value; });
    UI.refreshSheet(html);
    Object.keys(typed).forEach(function (k) { var f = document.getElementById(k); if (f) f.value = typed[k]; });
  }
  function refreshAll(sheetHtml) { if (sheetHtml) keepRefresh(sheetHtml); BD.draw(); A().touch(); }

  BD.ACT = {
    sttab: function (d) { BD.setTab(d.v); },
    structclose: function () { BD.close(); },
    structure: function () { UI.closeDrawer(); BD.open('cards'); },
    outline: function () { UI.closeDrawer(); BD.open('outline'); },
    stfilter: function (d) { filter = d.v; BD.draw(); },
    stadd: function () {
      if (tab === 'beats') return BD.ACT.beatadd();
      if (tab === 'outline') {
        var r = ST.addSection(ED.blocks(), undefined, 'Act ' + ['One', 'Two', 'Three', 'Four', 'Five', 'Six'][Math.min(5, scenesNow().filter(function (s) { return s.kind === 'act'; }).length)]);
        setBlocks(r.blocks, 'act'); BD.draw();
        var k = ST.units(ED.blocks()).map(function (u) { return u.id; }).indexOf(r.id);
        UI.openSheet('act', BD.actSheet(k));
        return;
      }
      var r2 = ST.addScene(ED.blocks(), undefined, '', '');
      setBlocks(r2.blocks, 'scene'); BD.draw();
      UI.openSheet('scard', BD.sceneSheet(r2.id));
    },
    sceneadd: function (d) {
      var r = ST.addScene(ED.blocks(), +d.after + 1, '', '');
      setBlocks(r.blocks, 'scene'); BD.draw();
      UI.openSheet('scard', BD.sceneSheet(r.id));
    },
    scard: function (d) { if (Date.now() - noClick < 450) return; UI.openSheet('scard', BD.sceneSheet(d.id)); },
    scsave: function (d) {
      var i = sceneIndex(d.id);
      if (i < 0) return;
      var bl = ED.blocks().slice(), h = document.getElementById('scHead').value.trim(), syn = document.getElementById('scSyn').value;
      if (h !== bl[i].x) bl[i] = Object.assign({}, bl[i], { x: h });
      if (bl[i].fr) { delete bl[i].fr; delete bl[i].fo; }
      bl = ST.setSynopsis(bl, i, syn);
      setBlocks(bl, 'card');
      UI.closeSheet(); BD.draw();
      UI.toast('Saved to the script.');
    },
    scgo: function (d) {
      var i = sceneIndex(d.id);
      UI.closeSheet(); BD.close();
      if (A().S.view === 'pages') A().setView('flow');
      if (i >= 0) A().goBlock(i);
    },
    stgo: function (d) { BD.close(); if (A().S.view === 'pages') A().setView('flow'); A().goBlock(+d.i); },
    scplot: function (d) {
      var m = ST.meta(P(), d.id), k = m.pl.indexOf(d.v);
      if (k >= 0) m.pl.splice(k, 1); else m.pl.push(d.v);
      refreshAll(BD.sceneSheet(d.id)); A().buzz('seg');
    },
    scstat: function (d) { ST.meta(P(), d.id).st = d.v; refreshAll(BD.sceneSheet(d.id)); A().buzz('seg'); },
    scbeat: function (d) { ST.meta(P(), d.id).beat = d.v; refreshAll(BD.sceneSheet(d.id)); A().buzz('seg'); },
    scmove: function (d) {
      var u = ST.units(ED.blocks()), k = u.map(function (x) { return x.id; }).indexOf(d.id);
      var scenesK = []; u.forEach(function (x, n) { if (x.kind === 'scene') scenesK.push(n); });
      var pos = scenesK.indexOf(k);
      if (pos < 0) return;
      if (+d.v < 0 && pos > 0) BD.moveUnit(k, scenesK[pos - 1]);
      else if (+d.v > 0 && pos < scenesK.length - 1) BD.moveUnit(k, scenesK[pos + 1] + 1);
      keepRefresh(BD.sceneSheet(d.id));
    },
    scdel: function (d) {
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Delete this scene?', 'The heading and everything written under it leave the script. Undo on the ribbon brings it back.', 'scdel', 'Delete scene', d.id)); return; }
      var u = ST.units(ED.blocks()), k = u.map(function (x) { return x.id; }).indexOf(d.id);
      if (k >= 0) setBlocks(ST.remove(ED.blocks(), k), 'delete');
      UI.closeSheet(); BD.draw();
      UI.toast('Scene deleted. Undo brings it back.');
    },
    plots: function () { UI.openSheet('plots', BD.plotSheet()); },
    plotsave: function () {
      document.querySelectorAll('#sheet [data-plot]').forEach(function (f) { var x = plot(f.getAttribute('data-plot')); if (x && f.value.trim()) x.name = f.value.trim(); });
      A().touch(); UI.closeSheet(); BD.draw();
    },
    plotadd: function () { BD.ACT.plotsave.call(null); ST.addPlot(P()); A().touch(); UI.openSheet('plots', BD.plotSheet()); },
    plotcol: function (d) {
      var x = plot(d.id); if (!x) return;
      x.c = ST.PLOT_COLORS[(ST.PLOT_COLORS.indexOf(x.c) + 1) % ST.PLOT_COLORS.length];
      A().touch(); UI.refreshSheet(BD.plotSheet()); BD.draw();
    },
    plotdel: function (d) {
      var p = P();
      p.plots = p.plots.filter(function (x) { return x.id !== d.id; });
      Object.keys(p.sm).forEach(function (k) { p.sm[k].pl = p.sm[k].pl.filter(function (x) { return x !== d.id; }); });
      if (filter === d.id) filter = '';
      A().touch(); UI.refreshSheet(BD.plotSheet()); BD.draw();
    },
    templates: function () { UI.openSheet('templates', BD.templates()); },
    tplapply: function (d) {
      var p = P(), tpl = ST.TEMPLATES[d.v];
      if (!tpl) return;
      var bt = ST.beatsFrom(d.v);
      p.beats = bt; p.beatTpl = d.v;
      Object.keys(p.sm).forEach(function (k) { p.sm[k].beat = ''; });
      var bl = ED.blocks();
      if (ST.isEmpty(bl)) {
        var keep = bl.filter(function (b) { return b.t === 'transition' && b.x.trim(); });
        var sc = ST.scaffold(bt, keep);
        sc.links.forEach(function (l) { ST.meta(p, l[0]).beat = l[1]; });
        setBlocks(sc.blocks, 'template');
        UI.toast(tpl.name + ': ' + bt.length + ' beats and a scene card for each.');
      } else UI.toast(tpl.name + ': ' + bt.length + ' beats on the board.');
      A().touch(); UI.closeSheet();
      if (!open) BD.open('beats'); else BD.setTab('beats');
    },
    beatadd: function () {
      var p = P(), body = document.getElementById('stBody');
      var b = { id: C.uid('t'), t: 'New beat', d: '', c: 'slate', x: Math.round((body.scrollLeft + 20) / 10) * 10, y: Math.round((body.scrollTop + 60) / 10) * 10 };
      p.beats.push(b);
      A().touch();
      if (tab !== 'beats') BD.setTab('beats'); else BD.draw();
      BD.openBeat(b.id);
    },
    btsave: function (d) {
      var b = beat(d.id); if (!b) return;
      b.t = document.getElementById('btT').value.trim() || 'Beat';
      b.d = document.getElementById('btD').value.trim();
      A().touch(); UI.closeSheet(); BD.draw();
    },
    btcol: function (d) { var b = beat(d.id); if (b) { b.c = d.v; refreshAll(BD.beatSheet(d.id)); } },
    btlink: function (d) {
      var m = ST.meta(P(), d.v);
      m.beat = m.beat === d.id ? '' : d.id;
      refreshAll(BD.beatSheet(d.id)); A().buzz('seg');
    },
    btdel: function (d) {
      var p = P();
      p.beats = p.beats.filter(function (b) { return b.id !== d.id; });
      Object.keys(p.sm).forEach(function (k) { if (p.sm[k].beat === d.id) p.sm[k].beat = ''; });
      A().touch(); UI.closeSheet(); BD.draw();
    },
    acttoggle: function (d) { closedActs[d.id] = !closedActs[d.id]; BD.draw(); },
    actedit: function (d) { UI.openSheet('act', BD.actSheet(+d.k)); },
    actsave: function (d) {
      var bl = ED.blocks().slice(), u = ST.units(bl)[+d.k];
      if (!u) return;
      bl[u.i] = { id: bl[u.i].id, t: 'section', x: document.getElementById('actT').value.trim() || 'Act' };
      setBlocks(bl, 'act'); UI.closeSheet(); BD.draw();
    },
    actdel: function (d) { setBlocks(ST.remove(ED.blocks(), +d.k), 'act'); UI.closeSheet(); BD.draw(); },
    shots: function (d) {
      var id = d.id;
      if (!id) { var st = A().stats(), k = C.sceneOf(st.scenes, ED.caret().i); if (k < 0) { UI.toast('Put the caret in a scene first.'); return; } id = st.scenes[k].id; }
      UI.openSheet('shots', BD.shotSheet(id));
      wireShots(id);
    },
    shadd: function (d) { ST.meta(P(), d.id).shots.push({ id: C.uid('s'), k: 'Wide', x: '', snd: '', sx: '' }); A().touch(); UI.refreshSheet(BD.shotSheet(d.id)); wireShots(d.id); BD.draw(); },
    shkind: function (d) { var s = shot(d.id, d.s); if (s) { s.k = d.v; A().touch(); UI.refreshSheet(BD.shotSheet(d.id)); wireShots(d.id); } },
    shsnd: function (d) { var s = shot(d.id, d.s); if (s) { s.snd = d.v; A().touch(); UI.refreshSheet(BD.shotSheet(d.id)); wireShots(d.id); } },
    shup: function (d) {
      var m = ST.meta(P(), d.id), k = m.shots.map(function (s) { return s.id; }).indexOf(d.s);
      if (k > 0) { var t = m.shots[k]; m.shots[k] = m.shots[k - 1]; m.shots[k - 1] = t; }
      A().touch(); UI.refreshSheet(BD.shotSheet(d.id)); wireShots(d.id);
    },
    shdel: function (d) { var m = ST.meta(P(), d.id); m.shots = m.shots.filter(function (s) { return s.id !== d.s; }); A().touch(); UI.refreshSheet(BD.shotSheet(d.id)); wireShots(d.id); BD.draw(); },
    shshare: function () {
      var t = BD.shotText();
      if (!t) { UI.toast('No shots yet.'); return; }
      var N = window.Native;
      if (N && N.share) N.share(t); else if (navigator.share) navigator.share({ text: t }).catch(function () {}); else UI.toast('Sharing needs the phone app.');
    }
  };
  function shot(id, sid) { return ST.meta(P(), id).shots.filter(function (s) { return s.id === sid; })[0]; }
  /** Typing in a shot's boxes saves as you go. */
  function wireShots(id) {
    document.querySelectorAll('#sheet [data-shx], #sheet [data-shs]').forEach(function (f) {
      f.addEventListener('input', function () {
        var s = shot(id, f.getAttribute('data-shx') || f.getAttribute('data-shs'));
        if (!s) return;
        if (f.hasAttribute('data-shx')) s.x = f.value; else s.sx = f.value;
        A().touch();
      });
    });
  }
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
