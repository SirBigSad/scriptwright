// Ink, pure (runs in node): strokes written on the page with the S Pen, sketches for a scene, and handwritten lines
// turned into script elements. Nothing here touches the page; pen.js draws and listens.
//
// A page stroke is tied to the line (block) it was written on, so it moves with the text:
//   { id, a: block id, ai: block index when written (a fallback if the line is deleted), x: share of the paper's width
//     where it starts, y: ems below the top of the line, k: 'pen' | 'mark' | 'red', c: colour key, p: [dx, dy, ...] }
// p holds the points after the first, in hundredths of an em from the start, so the writing keeps its shape at any
// text size. A sketch stroke is { c, w, p: [x, y, x, y, ...] } in a 1000 x 750 frame.
(function (SW) {
  'use strict';
  var C = SW.C;
  var INK = SW.INK = {};

  INK.KINDS = { pen: { w: 0.11, o: 1 }, mark: { w: 0.95, o: 0.32 }, red: { w: 0.13, o: 1 } };
  INK.COLORS = ['ink', 'terra', 'slate'];
  INK.SKETCH_W = 1000; INK.SKETCH_H = 750;

  /** Fewer points, same line (Ramer-Douglas-Peucker on [[x, y], ...]). */
  INK.simplify = function (pts, tol) {
    if (pts.length < 3) return pts.slice();
    var keep = new Array(pts.length), stack = [[0, pts.length - 1]], t2 = tol * tol;
    keep[0] = keep[pts.length - 1] = true;
    while (stack.length) {
      var s = stack.pop(), a = s[0], b = s[1], best = -1, bd = t2;
      for (var i = a + 1; i < b; i++) { var d = segDist2(pts[i], pts[a], pts[b]); if (d > bd) { bd = d; best = i; } }
      if (best >= 0) { keep[best] = true; stack.push([a, best], [best, b]); }
    }
    return pts.filter(function (p, i) { return keep[i]; });
  };
  function segDist2(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    var t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    var x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
    return x * x + y * y;
  }
  INK.segDist2 = segDist2;

  /** A page stroke from points in paper pixels. top: the line's top; fs: the text size in px; w: the paper's width. */
  INK.make = function (pts, o) {
    var s = INK.simplify(pts, 0.5), x0 = s[0][0], y0 = s[0][1], p = [];
    for (var i = 1; i < s.length; i++) p.push(Math.round((s[i][0] - x0) / o.fs * 100), Math.round((s[i][1] - y0) / o.fs * 100));
    if (!p.length) p.push(0, 0); // a dot
    return { id: C.uid('k'), a: o.a, ai: o.ai, x: Math.round(x0 / o.w * 10000) / 10000, y: Math.round((y0 - o.top) / o.fs * 100) / 100, k: o.k || 'pen', c: o.c || 'ink', p: p };
  };
  /** A page stroke's points in paper pixels, given where its line is now. */
  INK.points = function (st, top, fs, w) {
    var x0 = st.x * w, y0 = top + st.y * fs, out = [[x0, y0]];
    for (var i = 0; i + 1 < st.p.length; i += 2) out.push([x0 + st.p[i] * fs / 100, y0 + st.p[i + 1] * fs / 100]);
    return out;
  };
  /** A smooth SVG path through points (quadratic curves through the midpoints). */
  INK.path = function (pts) {
    if (!pts.length) return '';
    var f = function (n) { return Math.round(n * 10) / 10; };
    if (pts.length === 1 || (pts.length === 2 && pts[0][0] === pts[1][0] && pts[0][1] === pts[1][1])) return 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]) + 'l0.1 0';
    var d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += 'Q' + f(pts[i][0]) + ' ' + f(pts[i][1]) + ' ' + f(mx) + ' ' + f(my);
    }
    var l = pts[pts.length - 1];
    return d + 'L' + f(l[0]) + ' ' + f(l[1]);
  };
  /** True when a point comes within r of a line through pts. */
  INK.near = function (pts, x, y, r) {
    var r2 = r * r, q = [x, y];
    if (pts.length === 1) return segDist2(q, pts[0], pts[0]) <= r2;
    for (var i = 1; i < pts.length; i++) if (segDist2(q, pts[i - 1], pts[i]) <= r2) return true;
    return false;
  };

  /** A sketch stroke from points in frame units. */
  INK.sketchStroke = function (pts, c, w) {
    var s = INK.simplify(pts, 1.2), p = [];
    s.forEach(function (q) { p.push(Math.round(q[0]), Math.round(q[1])); });
    return { c: c || 'ink', w: w || 5, p: p };
  };
  INK.sketchPoints = function (st) { var out = []; for (var i = 0; i + 1 < st.p.length; i += 2) out.push([st.p[i], st.p[i + 1]]); return out; };
  /** A whole sketch frame as SVG (for thumbnails and the pad). */
  INK.sketchSVG = function (fr, cls) {
    return '<svg class="' + (cls || 'skt') + '" viewBox="0 0 ' + INK.SKETCH_W + ' ' + INK.SKETCH_H + '" preserveAspectRatio="xMidYMid meet">' +
      (fr.s || []).map(function (st) { return '<path d="' + INK.path(INK.sketchPoints(st)) + '" class="ik-' + st.c + '" style="stroke-width:' + st.w + '"/>'; }).join('') + '</svg>';
  };

  /** Fills in and repairs a project's ink (safe to run twice). */
  INK.tidy = function (p) {
    if (!Array.isArray(p.ink)) p.ink = [];
    p.ink = p.ink.filter(function (s) {
      return s && typeof s === 'object' && typeof s.a === 'string' && isFinite(s.x) && isFinite(s.y) && Array.isArray(s.p) && s.p.length >= 2 && s.p.every(isFinite);
    });
    p.ink.forEach(function (s) {
      if (!s.id) s.id = C.uid('k');
      if (!INK.KINDS[s.k]) s.k = 'pen';
      if (INK.COLORS.indexOf(s.c) < 0) s.c = 'ink';
      if (typeof s.ai !== 'number') s.ai = 0;
    });
    if (p.sm && typeof p.sm === 'object') Object.keys(p.sm).forEach(function (k) {
      var m = p.sm[k];
      if (!m || typeof m !== 'object') return;
      if (!Array.isArray(m.sk)) { delete m.sk; return; }
      m.sk = m.sk.filter(function (f) { return f && Array.isArray(f.s); });
      m.sk.forEach(function (f) {
        if (!f.id) f.id = C.uid('f');
        if (typeof f.cap !== 'string') f.cap = '';
        f.s = f.s.filter(function (st) { return st && Array.isArray(st.p) && st.p.length >= 2 && st.p.every(isFinite); });
      });
    });
    return p;
  };

  /** Where each stroke sits now: the index of its line, or (when that line was deleted) the nearest line still there,
   *  which also becomes its new line. Answers [[stroke, index], ...]. */
  INK.place = function (p, blocks) {
    var at = {};
    blocks.forEach(function (b, i) { at[b.id] = i; });
    return (p.ink || []).map(function (s) {
      var i = at[s.a];
      if (i === undefined) {
        i = Math.max(0, Math.min(blocks.length - 1, s.ai));
        s.a = blocks[i].id;
      }
      s.ai = i;
      return [s, i];
    });
  };

  /** Ink and sketches per scene, for the list: [{ i, n, head, ink, sk }]. */
  INK.byScene = function (p, blocks) {
    var sc = C.scenes(blocks), out = sc.map(function (s) { var m = p.sm && p.sm[s.id]; return { i: s.i, id: s.id, n: s.n, head: s.head, ink: 0, sk: m && m.sk ? m.sk.length : 0 }; });
    var before = 0;
    INK.place(p, blocks).forEach(function (x) {
      var k = C.sceneOf(sc, x[1]);
      if (k >= 0) out[k].ink++; else before++;
    });
    if (before) out.unshift({ i: 0, id: '', n: '', head: 'Before the first scene', ink: before, sk: 0 });
    return out.filter(function (r) { return r.ink || r.sk; });
  };

  // ---------- handwriting to script ----------
  var TRANS_RE = /^(FADE (IN|OUT)[:.]?|CUT TO:|SMASH CUT TO:|MATCH CUT TO:|DISSOLVE TO:|FADE TO BLACK\.?|[A-Z ]+ TO:)$/;
  var SCENE_RE = /^(INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]/i;
  /** Lines written by hand (or by S Pen to text) as script blocks. Understands what a writer would jot:
   *  "INT. DINER - NIGHT" or "scene: interior diner night", a NAME alone then their line, "NAME: their line",
   *  "(quietly)" after a name, "CUT TO:", and anything else as action. A blank line ends a speech. */
  INK.fromHand = function (text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), out = [], talk = false;
    lines.forEach(function (raw) {
      var s = raw.trim();
      if (!s) { talk = false; return; }
      if (SCENE_RE.test(s)) { out.push(C.block('scene', s.toUpperCase())); talk = false; return; }
      if (TRANS_RE.test(s.toUpperCase()) && s === s.toUpperCase()) { out.push(C.block('transition', s.toUpperCase())); talk = false; return; }
      if (/^\(.*\)$/.test(s) && talk) { out.push(C.block('paren', s)); return; }
      var cap = s.replace(/\s*\((V\.O\.|O\.S\.|O\.C\.|CONT'D)\)\s*$/i, '');
      if (/^[A-Z][A-Z .'\-]{0,30}$/.test(cap) && /[A-Z]{2}/.test(cap) && s.split(/\s+/).length <= 4) { out.push(C.block('character', s.toUpperCase())); talk = true; return; }
      var jot = /^scene\s*[:\-]/i.test(s) || /^[A-Za-z][A-Za-z .'\-]{0,30}?\s*:\s*\S/.test(s);
      if (talk && !jot) { out.push(C.block('dialogue', s)); return; }
      var got = C.fromJot(s);
      got.forEach(function (b) { out.push(b); });
      talk = got.length > 1 && got[got.length - 1].t === 'dialogue';
    });
    return out;
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
