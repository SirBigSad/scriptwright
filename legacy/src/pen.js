// The S Pen: ink on the page (margin notes, marker, redlines) tied to the lines they were written on, the doodle strip
// and each scene's doodle pad, Write by hand, the ink list, hover previews, and the pen's side button.
// A pen (or a mouse) writes; a finger scrolls, unless "draw with a finger" is on (then two fingers scroll).
(function (SW) {
  'use strict';
  var C = SW.C, INK = SW.INK, UI = SW.UI, ED = SW.ED, ST = SW.ST;
  var PEN = SW.PEN = {};
  var esc = UI.esc;
  function A() { return SW.APP; }
  function S() { return SW.APP.S; }
  function P() { return SW.APP.project; }
  var H = document.documentElement;

  var on = false, tool = 'pen', color = 0, undo = [];
  var svg, paper, scroller, strip, hov;
  var cache = []; // [{ s, pts }] as last drawn, for the eraser

  PEN.on = function () { return on; };
  PEN.tool = function () { return tool; };

  PEN.mount = function () {
    paper = document.getElementById('paper');
    scroller = document.getElementById('scroll');
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'ink';
    svg.setAttribute('aria-hidden', 'true');
    paper.appendChild(svg);
    strip = document.getElementById('strip');
    hov = document.getElementById('hover');
    wirePage();
    ED.root().addEventListener('focus', function () { if (on) setTimeout(function () { A().typingOff(); A().redrawBars(); }, 0); });
    wirePad();
    wireHover();
    scroller.addEventListener('scroll', function () { if (on) stripSoon(); hide(); }, { passive: true });
    document.addEventListener('input', function (e) { if (e.target && e.target.id === 'hand') handPreview(); });
  };
  /** A script was opened: its own ink, a fresh undo. */
  PEN.opened = function () { undo = []; INK.tidy(P()); PEN.draw(); };

  // ---------- drawing the ink ----------
  var drawT = 0;
  PEN.soon = function () { clearTimeout(drawT); drawT = setTimeout(PEN.draw, 60); };
  PEN.draw = function () {
    if (!svg || !ED.root()) return;
    var p = P(), kids = ED.root().children, fs = parseFloat(getComputedStyle(ED.root()).fontSize) || 16, w = paper.clientWidth;
    H.classList.toggle('inkHide', S().inkShow === false);
    svg.setAttribute('width', w);
    svg.setAttribute('height', paper.scrollHeight);
    cache = [];
    var html = '';
    INK.place(p, ED.peek()).forEach(function (x) {
      var s = x[0], el = kids[x[1]];
      if (!el) return;
      var pts = INK.points(s, el.offsetTop, fs, w);
      cache.push({ s: s, pts: pts });
      html += '<path data-k="' + s.id + '" class="ik ik-' + s.k + ' ik-' + s.c + '" d="' + INK.path(pts) + '" style="stroke-width:' + (INK.KINDS[s.k].w * fs).toFixed(1) + 'px"/>';
    });
    svg.innerHTML = html;
    if (on) stripDraw();
  };

  // ---------- ink mode ----------
  PEN.toggle = function (v) {
    var want = v === undefined ? !on : !!v;
    if (want === on) return;
    if (want && S().view === 'pages') A().setView('flow');
    on = want;
    A().typingOff();
    H.classList.toggle('inkOn', on);
    A().redrawBars();
    PEN.draw();
    A().buzz(on ? 'lift' : 'tick');
    if (on && !S().inkSeen) { S().inkSeen = true; A().saveSettings(); UI.toast('Write anywhere with the S Pen. A finger scrolls. Press the pen\'s button to erase.'); }
  };
  /** The ink tools, in the pill's place. */
  PEN.bar = function () {
    var b = function (t, ic, label, extra) { return '<button data-act="inktool" data-v="' + t + '" class="' + (tool === t ? 'on' : '') + '" aria-label="' + label + '">' + UI.icon(ic) + (extra || '') + '</button>'; };
    var dot = '<span class="cdot ik-bg-' + INK.COLORS[color] + '"></span>';
    return b('pen', 'pen', 'Pen (tap again for another colour)', dot) + b('mark', 'marker', 'Marker') + b('red', 'redline', 'Redline') + b('erase', 'eraser', 'Eraser') +
      '<span class="sep"></span><button data-act="inkundo" aria-label="Undo ink"' + (undo.length ? '' : ' disabled') + '>' + UI.icon('undo') + '</button>' +
      '<button data-act="inkfinger" class="' + (S().inkFinger ? 'on' : '') + '" aria-label="Draw with a finger">' + UI.icon('hand') + '</button>' +
      '<button data-act="inkdone" class="done">Done</button>';
  };

  function pt(e) { var r = paper.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  /** The line under a height on the paper. */
  function lineAt(y) {
    var kids = ED.root().children, lo = 0, hi = kids.length - 1, best = 0;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (kids[m].offsetTop <= y) { best = m; lo = m + 1; } else hi = m - 1; }
    return best;
  }

  function wirePage() {
    var cur = null, fingers = {}, nF = 0, fling = 0;
    function eraseAt(x, y, list) {
      var r = 12, hit = cache.filter(function (c) { return INK.near(c.pts, x, y, r); });
      if (!hit.length) return;
      var ids = hit.map(function (c) { return c.s.id; });
      P().ink = P().ink.filter(function (s) { return ids.indexOf(s.id) < 0; });
      hit.forEach(function (c) { list.push(c.s); });
      PEN.draw();
    }
    function stopStroke() { if (cur && cur.el) cur.el.remove(); cur = null; }
    svg.addEventListener('pointerdown', function (e) {
      if (!on) return;
      e.preventDefault();
      cancelAnimationFrame(fling);
      if (e.pointerType === 'touch') {
        fingers[e.pointerId] = { y: e.clientY, t: e.timeStamp, v: 0 }; nF++;
        if (nF > 1) { stopStroke(); return; }
        if (!S().inkFinger) return;
      }
      var q = pt(e);
      var erase = tool === 'erase' || (e.buttons & 32) || (e.pointerType === 'pen' && (e.buttons & 2));
      try { svg.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      cur = { id: e.pointerId, erase: !!erase, pts: [q], gone: [] };
      if (erase) { eraseAt(q[0], q[1], cur.gone); return; }
      var fs = parseFloat(getComputedStyle(ED.root()).fontSize) || 16, k = tool === 'erase' ? 'pen' : tool;
      cur.el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      cur.el.setAttribute('class', 'ik ik-' + k + ' ik-' + INK.COLORS[color]);
      cur.el.style.strokeWidth = (INK.KINDS[k].w * fs).toFixed(1) + 'px';
      cur.k = k;
      svg.appendChild(cur.el);
    });
    svg.addEventListener('pointermove', function (e) {
      var f = fingers[e.pointerId];
      if (f && (!cur || cur.id !== e.pointerId)) {
        // A finger scrolls the page (and keeps its speed for a fling).
        var dy = e.clientY - f.y, dt = Math.max(1, e.timeStamp - f.t);
        scroller.scrollTop -= dy;
        f.v = Math.max(-4, Math.min(4, f.v * 0.6 + (dy / dt) * 0.4)); f.y = e.clientY; f.t = e.timeStamp;
        return;
      }
      if (!cur || cur.id !== e.pointerId) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (!evs.length) evs = [e];
      evs.forEach(function (ev) {
        var q = pt(ev);
        if (cur.erase) { eraseAt(q[0], q[1], cur.gone); return; }
        var l = cur.pts[cur.pts.length - 1];
        if (Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) >= 1) cur.pts.push(q);
      });
      if (!cur.erase) cur.el.setAttribute('d', INK.path(cur.pts));
      if (e.pointerType !== 'touch') {
        var r = scroller.getBoundingClientRect();
        if (e.clientY > r.bottom - 40) scroller.scrollTop += 6; else if (e.clientY < r.top + 60) scroller.scrollTop -= 6;
      }
    });
    function end(e) {
      var f = fingers[e.pointerId];
      if (f) {
        delete fingers[e.pointerId]; nF = Math.max(0, nF - 1);
        if (!cur || cur.id !== e.pointerId) {
          var v = f.v * 16;
          var step = function () { if (Math.abs(v) < 0.4) return; scroller.scrollTop -= v; v *= 0.94; fling = requestAnimationFrame(step); };
          if (e.type === 'pointerup' && e.timeStamp - f.t < 80) fling = requestAnimationFrame(step);
          return;
        }
      }
      if (!cur || cur.id !== e.pointerId) return;
      var c = cur; cur = null;
      if (c.erase) {
        if (c.gone.length) { undo.push({ del: c.gone }); A().touch(); A().redrawBars(); A().buzz('tick'); }
        return;
      }
      if (e.type === 'pointercancel' || !c.pts.length) { if (c.el) c.el.remove(); return; }
      var kids = ED.root().children, ai = lineAt(c.pts[0][1]), fs = parseFloat(getComputedStyle(ED.root()).fontSize) || 16;
      var s = INK.make(c.pts, { a: ED.peek()[ai].id, ai: ai, top: kids[ai].offsetTop, fs: fs, w: paper.clientWidth, k: c.k, c: INK.COLORS[color] });
      P().ink.push(s);
      undo.push({ add: s.id });
      if (undo.length > 200) undo.shift();
      A().touch();
      A().redrawBars();
      PEN.draw();
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    // The pen's side button while writing (not in ink mode): ink on, or the next element.
    document.addEventListener('pointerdown', function (e) {
      if (on || e.pointerType !== 'pen' || !(e.buttons & 2) || S().penBtn === 'off') return;
      if (!e.target.closest || !e.target.closest('#scroll')) return;
      e.preventDefault();
      if (S().penBtn === 'cycle') { ED.cycle(1); A().buzz('seg'); }
      else PEN.toggle(true);
    }, true);
  }

  PEN.undo = function () {
    var u = undo.pop();
    if (!u) return;
    if (u.add) P().ink = P().ink.filter(function (s) { return s.id !== u.add; });
    else if (u.del) u.del.forEach(function (s) { P().ink.push(s); });
    A().touch(); A().redrawBars(); PEN.draw(); A().buzz('tick');
  };

  // ---------- the doodle strip: this scene's doodles beside the page while inking ----------
  var stripT = 0, stripScene = '';
  function stripSoon() { clearTimeout(stripT); stripT = setTimeout(stripDraw, 120); }
  /** The scene a third of the way down the screen. */
  function sceneInView() {
    var st = A().stats(), r = paper.getBoundingClientRect(), y = scroller.clientHeight / 3 - r.top + scroller.getBoundingClientRect().top;
    var k = C.sceneOf(st.scenes, lineAt(Math.max(0, y)));
    return k >= 0 ? st.scenes[k] : null;
  }
  function stripDraw() {
    if (!strip) return;
    if (!on) { strip.innerHTML = ''; return; }
    var s = sceneInView();
    stripScene = s ? s.id : '';
    if (!s) { strip.innerHTML = '<div class="stripL">No scene here</div>'; return; }
    var sk = (P().sm[s.id] && P().sm[s.id].sk) || [];
    strip.innerHTML = '<div class="stripL">Doodles · Sc. ' + esc(s.n) + '</div>' +
      sk.slice(0, 3).map(function (f, k) { return '<button class="stripT" data-act="doodle" data-id="' + s.id + '" data-f="' + k + '" aria-label="Doodle ' + (k + 1) + '">' + INK.sketchSVG(f) + '</button>'; }).join('') +
      (sk.length > 3 ? '<div class="stripL">+' + (sk.length - 3) + '</div>' : '') +
      '<button class="stripT add" data-act="doodle" data-id="' + s.id + '" data-f="new" aria-label="New doodle">' + UI.icon('plus') + '</button>';
  }

  // ---------- the doodle pad ----------
  var pad = { id: '', f: 0, c: 0, w: 5, erase: false, undo: [] };
  function frames(id) { var m = ST.meta(P(), id); if (!Array.isArray(m.sk)) m.sk = []; return m.sk; }
  PEN.doodle = function (id, f) {
    var fr = frames(id);
    if (f === 'new' || !fr.length) { fr.push({ id: C.uid('f'), cap: '', s: [] }); f = fr.length - 1; A().touch(); }
    pad.id = id; pad.f = Math.max(0, Math.min(fr.length - 1, +f || 0)); pad.undo = [];
    UI.openSheet('doodle', PEN.padSheet());
  };
  PEN.padSheet = function () {
    var fr = frames(pad.id), cur = fr[pad.f], st = A().stats(), sc = st.scenes.filter(function (s) { return s.id === pad.id; })[0];
    if (!cur) return UI.head('Doodles', 'That scene is gone.');
    return UI.head('Doodles', sc ? 'Scene ' + esc(sc.n) + ' · ' + esc(sc.head || 'Untitled scene') : '') +
      '<div class="frames">' + fr.map(function (f, k) {
        return '<button class="fthumb' + (k === pad.f ? ' on' : '') + '" data-act="padframe" data-v="' + k + '" aria-label="Doodle ' + (k + 1) + '">' + INK.sketchSVG(f) + '</button>';
      }).join('') + '<button class="fthumb add" data-act="padnew" aria-label="New doodle">' + UI.icon('plus') + '</button></div>' +
      '<div class="padBox">' + INK.sketchSVG(cur, 'pad').replace('<svg class="pad"', '<svg class="pad" id="pad"') + '</div>' +
      '<div class="padTools"><div class="seg">' + INK.COLORS.map(function (c, k) {
        return '<button data-act="padcolor" data-v="' + k + '" class="' + (!pad.erase && pad.c === k ? 'on' : '') + '" aria-label="' + c + '"><span class="cdot ik-bg-' + c + '"></span></button>';
      }).join('') + '<button data-act="padthick" class="' + (pad.w > 6 ? 'on' : '') + '">' + (pad.w > 6 ? 'Thick' : 'Thin') + '</button>' +
      '<button data-act="paderase" class="' + (pad.erase ? 'on' : '') + '" aria-label="Eraser">' + UI.icon('eraser') + '</button>' +
      '<button data-act="padundo" aria-label="Undo"' + (pad.undo.length ? '' : ' disabled') + '>' + UI.icon('undo') + '</button></div></div>' +
      '<label class="field"><span>Caption</span><input id="padCap" value="' + esc(cur.cap) + '" placeholder="Wide on the runway, Helena running in" maxlength="120"></label>' +
      '<div class="actions"><button class="btn primary" data-act="paddone">Done</button><button class="btn" data-act="padclear">Clear</button><button class="btn danger" data-act="paddel">' + UI.icon('trash') + 'Delete this doodle</button></div>' +
      '<p class="muted">Draw with the pen or a finger. The pen\'s button, or its other end, erases.</p>';
  };
  function padRedraw() {
    var cap = document.getElementById('padCap');
    if (cap) frames(pad.id)[pad.f].cap = cap.value;
    UI.refreshSheet(PEN.padSheet());
  }
  function wirePad() {
    var cur = null;
    function q(e, el) { var r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * INK.SKETCH_W, (e.clientY - r.top) / r.height * INK.SKETCH_H]; }
    function eraseAt(x, y) {
      var f = frames(pad.id)[pad.f], gone = [];
      f.s = f.s.filter(function (st) { var hit = INK.near(INK.sketchPoints(st), x, y, 22); if (hit) gone.push(st); return !hit; });
      if (gone.length) { cur.gone = cur.gone.concat(gone); document.getElementById('pad').innerHTML = INK.sketchSVG(f).replace(/^<svg[^>]*>|<\/svg>$/g, ''); }
    }
    document.addEventListener('pointerdown', function (e) {
      var el = e.target.closest && e.target.closest('#pad');
      if (!el || cur) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      var p0 = q(e, el), erase = pad.erase || (e.buttons & 32) || (e.pointerType === 'pen' && (e.buttons & 2));
      cur = { id: e.pointerId, el: el, pts: [p0], erase: !!erase, gone: [] };
      if (erase) { eraseAt(p0[0], p0[1]); return; }
      cur.path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      cur.path.setAttribute('class', 'ik-' + INK.COLORS[pad.c]);
      cur.path.style.strokeWidth = pad.w;
      el.appendChild(cur.path);
    });
    document.addEventListener('pointermove', function (e) {
      if (!cur || e.pointerId !== cur.id) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (evs.length ? evs : [e]).forEach(function (ev) {
        var p1 = q(ev, cur.el);
        if (cur.erase) eraseAt(p1[0], p1[1]); else cur.pts.push(p1);
      });
      if (!cur.erase) cur.path.setAttribute('d', INK.path(cur.pts));
    });
    function end(e) {
      if (!cur || e.pointerId !== cur.id) return;
      var c = cur; cur = null;
      var f = frames(pad.id)[pad.f];
      if (!f) return;
      if (c.erase) { if (c.gone.length) { pad.undo.push({ del: c.gone }); A().touch(); padRedraw(); } return; }
      if (e.type === 'pointercancel') { c.path.remove(); return; }
      var st = INK.sketchStroke(c.pts, INK.COLORS[pad.c], pad.w);
      f.s.push(st);
      pad.undo.push({ add: st });
      A().touch();
      padRedraw();
    }
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }

  // ---------- write by hand ----------
  PEN.handSheet = function () {
    return UI.head('Write by hand', 'Write in the box with the S Pen; the phone turns your writing into text (Samsung calls it S Pen to text). Then put it in the script after the line you were on.') +
      '<textarea id="hand" class="hand" rows="8" placeholder="INT. DINER - NIGHT\nRain on the windows.\nHELENA\n(quietly)\nWe\'re not going back."></textarea>' +
      '<div id="handPrev" class="handPrev"></div>' +
      '<div class="actions"><button class="btn primary" data-act="handgo">Put it in the script</button><button class="btn" data-act="close">Cancel</button></div>' +
      '<div class="help" style="margin-top:12px"><p class="muted" style="margin:0">How lines are read: <b>INT.</b> or <b>EXT.</b> starts a scene heading (or write <i>scene: inside diner night</i>). A NAME in capitals on its own line, then what they say. <i>(quietly)</i> under a name is a parenthetical. <i>NAME: words</i> works too. <b>CUT TO:</b> is a transition. Anything else is action. Leave a blank line to end a speech.</p></div>';
  };
  function handPreview() {
    var box = document.getElementById('handPrev'), t = document.getElementById('hand');
    if (!box || !t) return;
    var bl = INK.fromHand(t.value);
    box.innerHTML = bl.length ? bl.map(function (b) { return '<div class="hp hp-' + b.t + '"><span>' + (C.SHORT[b.t] || C.LABEL[b.t]) + '</span><i>' + esc(C.UPPER[b.t] ? b.x.toUpperCase() : b.x) + '</i></div>'; }).join('') : '';
  }

  // ---------- the ink list ----------
  PEN.listSheet = function () {
    var rows = INK.byScene(P(), ED.peek()), n = P().ink.length;
    return UI.head('Ink and doodles', n + (n === 1 ? ' ink mark' : ' ink marks') + ' in this script') +
      '<button class="tog" data-act="inkshow"><div class="grow"><div class="t1">Show ink on the page</div><div class="t2">Off hides it while you write; ink mode always shows it</div></div><span class="sw' + (S().inkShow !== false ? ' on' : '') + '"></span></button>' +
      (rows.length ? rows.map(function (r) {
        return '<div class="row"><button class="grow" data-act="inkgo" data-i="' + r.i + '" style="text-align:left"><div class="t1" style="font-family:var(--script);font-weight:700;font-size:13.5px">' + (r.n ? esc(r.n) + '. ' : '') + esc(r.head || 'Untitled scene') + '</div>' +
          '<div class="t2">' + [r.ink ? r.ink + (r.ink === 1 ? ' ink mark' : ' ink marks') : '', r.sk ? r.sk + (r.sk === 1 ? ' doodle' : ' doodles') : ''].filter(Boolean).join(' · ') + '</div></button>' +
          (r.id ? '<button class="ib" data-act="doodle" data-id="' + r.id + '" data-f="0" aria-label="Doodles">' + UI.icon('doodle') + '</button>' : '') + '</div>';
      }).join('') : '<p class="muted">No ink yet. Tap the pen at the top of the page, then write anywhere with the S Pen.</p>') +
      '<div class="actions"><button class="btn primary" data-act="inkstart">' + UI.icon('pen') + 'Write in ink</button>' + (n ? '<button class="btn danger" data-act="inkclear">Clear all ink</button>' : '') + '</div>';
  };

  // ---------- hover previews ----------
  var hovEl = null, hovT = 0, hx = 0, hy = 0;
  function hide() { clearTimeout(hovT); hovEl = null; if (hov && hov.classList.contains('on')) hov.classList.remove('on'); }
  PEN.hide = hide;
  function wireHover() {
    document.addEventListener('pointermove', function (e) {
      if (S().hover === false || e.buttons || (e.pointerType !== 'pen' && e.pointerType !== 'mouse')) return;
      if (H.classList.contains('sheetOn') || H.classList.contains('drawerOn') || H.classList.contains('typing') || on) { hide(); return; }
      var t = e.target.closest && e.target.closest('#script .b[data-t="character"], #script .b[data-t="scene"], #stBody .ccard, #stBody .oScene');
      hx = e.clientX; hy = e.clientY;
      if (t === hovEl) { if (hov.classList.contains('on')) place(); return; }
      hide();
      if (!t) return;
      hovEl = t;
      hovT = setTimeout(show, 380);
    });
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('pointerleave', hide);
  }
  function place() {
    var w = hov.offsetWidth, h = hov.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    var x = Math.min(vw - w - 8, Math.max(8, hx - w / 2)), y = hy - h - 18;
    if (y < 8) y = hy + 24;
    hov.style.left = x + 'px'; hov.style.top = Math.min(vh - h - 8, y) + 'px';
  }
  function show() {
    if (!hovEl || !document.body.contains(hovEl)) return;
    var html = PEN.preview(hovEl);
    if (!html) return;
    hov.innerHTML = html;
    hov.classList.add('on');
    place();
  }
  /** What a hover shows for an element: a character's card, or a scene's summary. */
  PEN.preview = function (el) {
    var st = A().stats(), p = P();
    if (el.matches('#script .b[data-t="character"]')) {
      var n = C.name(el.textContent);
      if (!n) return '';
      var words = st.talk[n] || 0;
      return UI.card(n) + '<div class="hvF">' + words.toLocaleString() + (words === 1 ? ' word' : ' words') + ' of dialogue</div>';
    }
    var id = el.getAttribute('data-id');
    var s = st.scenes.filter(function (x) { return x.id === id; })[0];
    if (!s) return '';
    var bl = ED.peek(), syn = ST.synopsis(bl, s.i).x, m = (p.sm && p.sm[id]) || {}, sk = m.sk || [], shots = m.shots || [];
    var first = '';
    if (!syn) for (var j = s.i + 1; j < s.end && j < bl.length; j++) if (bl[j].t === 'action' && bl[j].x.trim()) { first = bl[j].x.trim(); break; }
    return '<div class="hvT">' + esc(s.n) + '. ' + esc(s.head || 'Untitled scene') + '</div>' +
      '<div class="hvM">' + esc(s.eighths) + ' pg · p. ' + s.page + (s.who.length ? ' · ' + s.who.map(esc).join(', ') : '') + '</div>' +
      (syn || first ? '<div class="hvS">' + esc((syn || first).slice(0, 260)) + '</div>' : '') +
      (shots.length ? '<div class="hvM">' + shots.slice(0, 4).map(function (x) { return esc(x.k) + (x.x ? ': ' + esc(x.x) : ''); }).join(' · ') + (shots.length > 4 ? ' …' : '') + '</div>' : '') +
      (sk.length ? '<div class="hvSk">' + INK.sketchSVG(sk[0]) + '</div>' : '');
  };

  // ---------- actions ----------
  PEN.ACT = {
    ink: function () { UI.closeDrawer(); PEN.toggle(); },
    inkstart: function () { UI.closeSheet(); PEN.toggle(true); },
    inkdone: function () { PEN.toggle(false); },
    inktool: function (d) {
      if (d.v === 'pen' && tool === 'pen') color = (color + 1) % INK.COLORS.length;
      tool = d.v;
      A().redrawBars(); A().buzz('seg');
    },
    inkundo: function () { PEN.undo(); },
    inkfinger: function () {
      S().inkFinger = !S().inkFinger; A().saveSettings(); A().redrawBars();
      UI.toast(S().inkFinger ? 'A finger draws now. Two fingers scroll.' : 'A finger scrolls again. The pen draws.');
    },
    inklist: function () { UI.closeDrawer(); UI.openSheet('inklist', PEN.listSheet()); },
    inkshow: function () { S().inkShow = S().inkShow === false; A().saveSettings(); PEN.draw(); UI.refreshSheet(PEN.listSheet()); },
    inkgo: function (d) { UI.closeSheet(); A().goBlock(+d.i); },
    inkclear: function (d) {
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Clear all ink?', 'Every ink mark in this script goes. Doodles stay.', 'inkclear', 'Clear it', '')); return; }
      undo.push({ del: P().ink.slice() });
      P().ink = [];
      A().touch(); PEN.draw(); UI.closeSheet(); A().redrawBars();
      UI.toast('Ink cleared. Undo in ink mode brings it back.');
    },
    hand: function () {
      UI.closeDrawer();
      UI.openSheet('hand', PEN.handSheet());
      setTimeout(function () { var t = document.getElementById('hand'); if (t) t.focus(); }, 320);
    },
    handgo: function () {
      var t = document.getElementById('hand'), bl = INK.fromHand(t ? t.value : '');
      if (!bl.length) { UI.toast('Nothing written yet.'); return; }
      UI.closeSheet();
      if (S().view === 'pages') A().setView('flow');
      ED.insert(bl, false);
      A().goBlock(ED.caret().i);
      UI.toast(bl.length + (bl.length === 1 ? ' line' : ' lines') + ' put in the script. Undo takes them out.');
    },
    doodle: function (d) { UI.closeDrawer(); PEN.doodle(d.id, d.f); },
    padframe: function (d) { padRedraw(); pad.f = +d.v; pad.undo = []; UI.refreshSheet(PEN.padSheet()); },
    padnew: function () { padRedraw(); frames(pad.id).push({ id: C.uid('f'), cap: '', s: [] }); pad.f = frames(pad.id).length - 1; pad.undo = []; A().touch(); UI.refreshSheet(PEN.padSheet()); },
    padcolor: function (d) { pad.c = +d.v; pad.erase = false; padRedraw(); },
    padthick: function () { pad.w = pad.w > 6 ? 5 : 12; padRedraw(); },
    paderase: function () { pad.erase = !pad.erase; padRedraw(); },
    padundo: function () {
      var u = pad.undo.pop(), f = frames(pad.id)[pad.f];
      if (!u || !f) return;
      if (u.add) f.s = f.s.filter(function (s) { return s !== u.add; }); else f.s = f.s.concat(u.del);
      A().touch(); padRedraw();
    },
    padclear: function () { var f = frames(pad.id)[pad.f]; if (!f || !f.s.length) return; pad.undo.push({ del: f.s }); f.s = []; A().touch(); padRedraw(); },
    paddel: function (d) {
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Delete this doodle?', 'It goes for good.', 'paddel', 'Delete it', '')); return; }
      var fr = frames(pad.id);
      fr.splice(pad.f, 1);
      A().touch();
      if (!fr.length) { UI.closeSheet(); stripDraw(); if (SW.BOARD) SW.BOARD.soon(); return; }
      pad.f = Math.min(pad.f, fr.length - 1); pad.undo = [];
      UI.openSheet('doodle', PEN.padSheet());
    },
    paddone: function () {
      var cap = document.getElementById('padCap');
      if (cap) frames(pad.id)[pad.f].cap = cap.value.trim();
      var fr = frames(pad.id);
      // An untouched new doodle is not kept.
      if (fr[pad.f] && !fr[pad.f].s.length && !fr[pad.f].cap) fr.splice(pad.f, 1);
      A().touch(); UI.closeSheet(); stripDraw();
      if (SW.BOARD) SW.BOARD.soon();
    },
    penbtn: function (d) { S().penBtn = d.v; A().saveSettings(); A().redrawSheet(); A().buzz('seg'); },
    hover: function () { S().hover = S().hover === false; A().saveSettings(); A().redrawSheet(); }
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
