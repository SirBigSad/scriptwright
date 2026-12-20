// PDF export: real 12 pt Courier Prime pages, laid out by SW.C.paginate (the same layout the page view shows).
// Written by hand (no library): fonts embedded, text as vector type, nothing compressed so it stays simple.
(function (SW) {
  'use strict';
  var C = SW.C;

  // Windows-1252 (WinAnsi): the font's codes for characters outside Latin-1.
  var WIN = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89,
    0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95,
    0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };

  /** Text as a PDF string literal in WinAnsi, kept to plain ASCII in the file (other bytes as \ooo). */
  function str(s) {
    var out = '(';
    for (var i = 0; i < s.length; i++) {
      var u = s.charCodeAt(i), c;
      if (u === 0x09) c = 32;
      else if (u >= 32 && u < 127) c = u;
      else if (u >= 0xA0 && u <= 0xFF) c = u;
      else if (WIN[u]) c = WIN[u];
      else c = 63; // "?" for what the font cannot show
      if (c === 40 || c === 41 || c === 92) out += '\\' + String.fromCharCode(c);
      else if (c < 127) out += String.fromCharCode(c);
      else out += '\\' + ('00' + c.toString(8)).slice(-3);
    }
    return out + ')';
  }

  function u16(b, o) { return (b[o] << 8) | b[o + 1]; }
  function i16(b, o) { var v = u16(b, o); return v > 32767 ? v - 65536 : v; }
  /** The few numbers a PDF reader wants about an embedded TrueType font. */
  function metrics(b) {
    var n = u16(b, 4), t = {};
    for (var k = 0; k < n; k++) {
      var r = 12 + k * 16, tag = String.fromCharCode(b[r], b[r + 1], b[r + 2], b[r + 3]);
      t[tag] = (b[r + 8] << 24 >>> 0) + (b[r + 9] << 16) + (b[r + 10] << 8) + b[r + 11];
    }
    var h = t.head, upem = u16(b, h + 18), sc = 1000 / upem;
    var m = { bbox: [i16(b, h + 36), i16(b, h + 38), i16(b, h + 40), i16(b, h + 42)].map(function (v) { return Math.round(v * sc); }),
      ascent: Math.round(i16(b, t.hhea + 4) * sc), descent: Math.round(i16(b, t.hhea + 6) * sc), cap: 600 };
    if (t['OS/2'] && u16(b, t['OS/2']) >= 2) m.cap = Math.round(i16(b, t['OS/2'] + 88) * sc);
    return m;
  }

  var SIZE = { letter: [612, 792], a4: [595.28, 841.89] };
  var IN = 72, LINE = 12, CH = 7.2; // points per inch, per line, per Courier letter at 12 pt

  /**
   * Makes the PDF. opts: { size, contd, titlePage, sceneNumbers, boldHeadings, watermark: { text, mode: 'diagonal'|'footer' },
   * title, lock: page starts, rev: { marks: { i: lv }, date }, only: 'revised' }. fonts: { regular, bold } as Uint8Array (bold may be missing). Answers a Uint8Array.
   */
  function make(project, opts, fonts) {
    opts = opts || {};
    var size = SIZE[opts.size] || SIZE.letter, W = size[0], H = size[1];
    var lay = C.paginate(project.blocks, { size: opts.size, contd: opts.contd, lock: opts.lock });
    var L = C.LAYOUT, sn = {};
    C.scenes(project.blocks).forEach(function (s) { sn[s.i] = s.n; });
    var rv = (opts.rev && opts.rev.marks) || {}, PR = SW.PR;
    /** The highest revision on a page (0 when none). */
    function pageRev(pg) {
      var lv = 0;
      pg.lines.forEach(function (l) {
        if (l.t === 'dual') { [l.l, l.r].forEach(function (x) { if (x && rv[x.i] > lv) lv = rv[x.i]; }); }
        else if (l.i >= 0 && rv[l.i] > lv) lv = rv[l.i];
      });
      return lv;
    }

    function y(row) { return H - IN - row * LINE - 9; }
    function txt(font, x, yy, s, sz) { return 'BT /' + font + ' ' + (sz || 12) + ' Tf 1 0 0 1 ' + x.toFixed(2) + ' ' + yy.toFixed(2) + ' Tm ' + str(s) + ' Tj ET\n'; }
    var hasBold = !!fonts.bold;

    function mark(wm) {
      if (!wm || !wm.text) return '';
      var t = String(wm.text).slice(0, 60);
      if (wm.mode === 'footer') return 'q 0.45 g ' + txt('F1', (W - t.length * 5.4) / 2, 30, t, 9) + 'Q\n';
      var sz = Math.min(60, Math.max(24, 760 / Math.max(1, t.length))), w = t.length * sz * 0.6, c = Math.SQRT1_2;
      var x0 = W / 2 - (w / 2) * c + (sz * 0.35) * c, y0 = H / 2 - (w / 2) * c - (sz * 0.35) * c;
      return 'q /GS1 gs 0.5 g BT /' + (hasBold ? 'F2' : 'F1') + ' ' + sz.toFixed(1) + ' Tf ' + c.toFixed(4) + ' ' + c.toFixed(4) + ' ' + (-c).toFixed(4) + ' ' + c.toFixed(4) + ' ' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' Tm ' + str(t) + ' Tj ET Q\n';
    }

    var pages = [];
    // Title page: title, credit and author centred a third of the way down; contact lower left, draft date lower right.
    var tp = project.tp || {};
    if (opts.titlePage !== false && opts.only !== 'revised' && (tp.title || tp.author)) {
      var s = '', row = 18;
      var centre = function (line, r, f) { s += txt(f || 'F1', (W - line.length * CH) / 2, y(r), line); };
      String(tp.title || '').split('\n').forEach(function (l) { centre(l.toUpperCase(), row++, hasBold ? 'F2' : 'F1'); });
      row++;
      if (tp.credit) { String(tp.credit).split('\n').forEach(function (l) { centre(l, row++); }); row++; }
      if (tp.author) String(tp.author).split('\n').forEach(function (l) { centre(l, row++); });
      if (tp.source) { row += 2; String(tp.source).split('\n').forEach(function (l) { centre(l, row++); }); }
      var contact = String(tp.contact || '').split('\n').filter(Boolean);
      contact.forEach(function (l, k) { s += txt('F1', L.scene * IN, y(54 - contact.length + k), l); });
      if (tp.draft) s += txt('F1', L.right * IN - tp.draft.length * CH, y(53), tp.draft);
      pages.push(s + mark(opts.watermark));
    }
    lay.pages.forEach(function (pg) {
      var s = '', plv = pageRev(pg);
      if (opts.only === 'revised' && !plv) return;
      if (pg.n > 1 || pg.lb !== '1') { var no = pg.lb + '.'; s += txt('F1', L.right * IN - no.length * CH, H - 36 - 9, no); }
      if (plv && PR) { var hd = PR.colorName(plv) + ' Revision' + (opts.rev.date ? ' (' + opts.rev.date + ')' : ''); s += txt('F1', L.scene * IN, H - 36 - 9, hd); }
      pg.lines.forEach(function (l, row) {
        if (l.t === 'blank' || (!l.s && l.t !== 'dual')) return;
        var yy = y(row);
        var marked = l.t === 'dual' ? [l.l, l.r].some(function (x) { return x && rv[x.i]; }) : rv[l.i];
        if (marked) s += txt('F1', W - 0.55 * IN, yy, '*');
        if (l.t === 'dual') {
          [l.l, l.r].forEach(function (part, col) {
            if (!part || !part.s) return;
            s += txt('F1', L.dual[col][part.t] * IN, yy, part.s);
          });
          return;
        }
        var x = l.t === 'transition' ? L.right * IN - l.s.length * CH : (L[l.t] || L.action) * IN;
        var bold = l.t === 'scene' && opts.boldHeadings !== false && hasBold;
        s += txt(bold ? 'F2' : 'F1', x, yy, l.s);
        if (l.t === 'scene' && opts.sceneNumbers && sn[l.i] && lay.start[l.i] === pg.n && (row === 0 || pg.lines[row - 1].i !== l.i)) {
          var n = sn[l.i];
          s += txt('F1', 1.35 * IN - n.length * CH, yy, n) + txt('F1', 7.65 * IN, yy, n);
        }
      });
      pages.push(s + mark(opts.watermark));
    });

    // ---------- the file ----------
    var chunks = [], len = 0, offs = [];
    function add(x) { var b = typeof x === 'string' ? ascii(x) : x; chunks.push(b); len += b.length; }
    function ascii(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
    var nObj = 0;
    function obj(body, stream) {
      var id = ++nObj;
      offs[id] = len;
      add(id + ' 0 obj\n' + body + '\n');
      if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); }
      add('endobj\n');
      return id;
    }
    add('%PDF-1.4\n%âãÏÓ\n');
    // Object numbers are fixed in advance so the page tree can point at pages written later.
    var CAT = 1, PAGES = 2;
    nObj = 2;
    function fontObjs(bytes, name) {
      var m = metrics(bytes);
      var ff = obj('<< /Length ' + bytes.length + ' /Length1 ' + bytes.length + ' >>', bytes);
      var fd = obj('<< /Type /FontDescriptor /FontName /' + name + ' /Flags 33 /FontBBox [' + m.bbox.join(' ') + '] /ItalicAngle 0 /Ascent ' + m.ascent +
        ' /Descent ' + m.descent + ' /CapHeight ' + m.cap + ' /StemV ' + (name.indexOf('Bold') > 0 ? 120 : 80) + ' /FontFile2 ' + ff + ' 0 R >>');
      var widths = []; for (var c = 32; c <= 255; c++) widths.push(600);
      return obj('<< /Type /Font /Subtype /TrueType /BaseFont /' + name + ' /FirstChar 32 /LastChar 255 /Widths [' + widths.join(' ') +
        '] /Encoding /WinAnsiEncoding /FontDescriptor ' + fd + ' 0 R >>');
    }
    var f1 = fontObjs(fonts.regular, 'CourierPrime');
    var f2 = hasBold ? fontObjs(fonts.bold, 'CourierPrime-Bold') : f1;
    var gs = obj('<< /Type /ExtGState /ca 0.12 /CA 0.12 >>');
    var res = '<< /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> /ExtGState << /GS1 ' + gs + ' 0 R >> >>';
    var kids = pages.map(function (content) {
      var c = obj('<< /Length ' + content.length + ' >>', ascii(content));
      return obj('<< /Type /Page /Parent ' + PAGES + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources ' + res + ' /Contents ' + c + ' 0 R >>');
    });
    var info = obj('<< /Title ' + str(String(project.title || 'Script')) + ' /Creator (Scriptwright) /Producer (Scriptwright) >>');
    // Catalog and page tree last, at their reserved numbers.
    offs[CAT] = len; add(CAT + ' 0 obj\n<< /Type /Catalog /Pages ' + PAGES + ' 0 R >>\nendobj\n');
    offs[PAGES] = len; add(PAGES + ' 0 obj\n<< /Type /Pages /Kids [' + kids.map(function (k) { return k + ' 0 R'; }).join(' ') + '] /Count ' + kids.length + ' >>\nendobj\n');
    var xref = len;
    var x = 'xref\n0 ' + (nObj + 1) + '\n0000000000 65535 f \n';
    for (var i = 1; i <= nObj; i++) x += ('0000000000' + offs[i]).slice(-10) + ' 00000 n \n';
    add(x + 'trailer\n<< /Size ' + (nObj + 1) + ' /Root ' + CAT + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(len), o = 0;
    chunks.forEach(function (c) { out.set(c, o); o += c.length; });
    return { bytes: out, pages: pages.length, scriptPages: lay.pages.length };
  }

  function b64(bytes) {
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(bytes).toString('base64');
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  SW.PDF = { make: make, b64: b64, str: str };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
