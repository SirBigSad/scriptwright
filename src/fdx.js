// Final Draft (.fdx): reading it into blocks and writing blocks back out. Anything in the file this app does not use
// (page layout, SmartType lists, element settings, revisions, unknown tags) is kept word for word and written back.
(function (SW) {
  'use strict';
  var C = SW.C;

  // ---------- a small XML reader (no DOM needed, so it runs in node too) ----------
  function unent(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (m, e) {
      var l = e.toLowerCase();
      if (l === 'amp') return '&'; if (l === 'lt') return '<'; if (l === 'gt') return '>'; if (l === 'quot') return '"'; if (l === 'apos') return "'";
      var n = l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
      try { return String.fromCodePoint(n); } catch (x) { return ''; }
    });
  }
  function ent(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /** Parses XML into { name, attrs, kids, raw } nodes; text nodes are strings. raw is the node's exact source. */
  function parseXML(src) {
    var root = { name: '#root', attrs: {}, kids: [] }, stack = [root], i = 0, n = src.length;
    var tagRe = /<\s*([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
    while (i < n) {
      var lt = src.indexOf('<', i);
      if (lt < 0) lt = n;
      if (lt > i) { var t = src.slice(i, lt); stack[stack.length - 1].kids.push(unent(t)); }
      if (lt >= n) break;
      if (src.startsWith('<!--', lt)) { var e1 = src.indexOf('-->', lt); i = e1 < 0 ? n : e1 + 3; continue; }
      if (src.startsWith('<![CDATA[', lt)) { var e2 = src.indexOf(']]>', lt); stack[stack.length - 1].kids.push(src.slice(lt + 9, e2 < 0 ? n : e2)); i = e2 < 0 ? n : e2 + 3; continue; }
      if (src[lt + 1] === '?' || src[lt + 1] === '!') { var e3 = src.indexOf('>', lt); i = e3 < 0 ? n : e3 + 1; continue; }
      if (src[lt + 1] === '/') {
        var e4 = src.indexOf('>', lt), nm = src.slice(lt + 2, e4).trim();
        // Close up to the matching open tag (forgiving of small mistakes).
        for (var k = stack.length - 1; k > 0; k--) {
          if (stack[k].name === nm) {
            while (stack.length > k) { var done = stack.pop(); done.end = e4 + 1; done.raw = src.slice(done.start, done.end); }
            break;
          }
        }
        i = e4 < 0 ? n : e4 + 1;
        continue;
      }
      tagRe.lastIndex = lt;
      var m = tagRe.exec(src);
      if (!m) { stack[stack.length - 1].kids.push('<'); i = lt + 1; continue; }
      var attrs = {}, ar = /([\w.:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, am;
      while ((am = ar.exec(m[2]))) attrs[am[1]] = unent(am[3] !== undefined ? am[3] : am[4]);
      var node = { name: m[1], attrs: attrs, kids: [], start: lt, attrSrc: m[2] };
      stack[stack.length - 1].kids.push(node);
      i = tagRe.lastIndex;
      if (m[3] === '/') { node.end = i; node.raw = src.slice(lt, i); } else stack.push(node);
    }
    while (stack.length > 1) { var d = stack.pop(); d.end = n; d.raw = src.slice(d.start, n); }
    return root;
  }
  function kids(node, name) { return node.kids.filter(function (k) { return typeof k === 'object' && (!name || k.name === name); }); }
  function first(node, name) { return kids(node, name)[0] || null; }
  /** The text of a Paragraph: its <Text> runs joined (tabs become spaces). */
  function textOf(p) {
    var s = '';
    kids(p, 'Text').forEach(function (t) { s += t.kids.filter(function (k) { return typeof k === 'string'; }).join(''); });
    return s.replace(/\t/g, ' ').replace(/\r\n?/g, '\n');
  }
  function noteText(sn) {
    var out = [];
    kids(sn, 'Paragraph').forEach(function (p) { var t = textOf(p).trim(); if (t) out.push(t); });
    return out.join('\n');
  }

  var IN = { 'Scene Heading': 'scene', 'Action': 'action', 'Character': 'character', 'Parenthetical': 'paren', 'Dialogue': 'dialogue',
    'Transition': 'transition', 'Shot': 'scene', 'General': 'action', 'Cast List': 'action', 'New Act': 'section', 'End of Act': 'section',
    'Lyrics': 'dialogue', 'Outline 1': 'section', 'Outline 2': 'section', 'Outline 3': 'section', 'Outline 4': 'section', 'Outline Body': 'synopsis' };
  var OUT = { scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition' };

  /** Attributes of a Paragraph other than Type, as written in the file, so they go back out unchanged. */
  function extraAttrs(p) {
    return (p.attrSrc || '').replace(/\s*\bType\s*=\s*("[^"]*"|'[^']*')/, '').trim();
  }

  /** Reads a .fdx file. Answers { tp, blocks, keep } (keep: the parts of the file kept as they were). */
  function parse(src) {
    src = String(src || '').replace(/^﻿/, '');
    var doc = parseXML(src), fd = first(doc, 'FinalDraft');
    if (!fd) throw new Error('This is not a Final Draft file.');
    var content = first(fd, 'Content'), blocks = [];
    function para(p, dualSecond) {
      var type = p.attrs.Type || 'Action', t = IN[type] || 'action';
      var dd = first(p, 'DualDialogue');
      if (dd) {
        // Two speeches side by side: the second speaker's cue gets the dual mark.
        var cues = 0;
        kids(dd, 'Paragraph').forEach(function (q) {
          if ((q.attrs.Type || '') === 'Character') cues++;
          para(q, cues >= 2);
        });
        return;
      }
      kids(p, 'ScriptNote').forEach(function (sn) { var nt = noteText(sn); if (nt) blocks.push(C.block('note', nt)); });
      var x = textOf(p);
      if (t === 'scene' && type === 'Shot') x = x.toUpperCase();
      var b = C.block(t, t === 'paren' ? x.trim() : x);
      if (dualSecond && t === 'character') b.d = 1;
      if (p.attrs.Number && t === 'scene') b.n = p.attrs.Number;
      var fx = extraAttrs(p);
      if (fx) b.fx = fx;
      if (!IN[type]) b.fx = (b.fx ? b.fx + ' ' : '') + 'data-sw-type="' + ent(type) + '"';
      // The paragraph exactly as written, used again on export while its text and kind are unchanged.
      if (p.raw && !first(p, 'ScriptNote') && p.raw.length < 20000) { b.fr = p.raw; b.fo = b.t + '|' + b.x; }
      blocks.push(b);
    }
    if (content) kids(content, 'Paragraph').forEach(function (p) { para(p, false); });
    // Drop empty paragraphs Final Draft leaves at the end.
    while (blocks.length > 1 && !blocks[blocks.length - 1].x.trim() && blocks[blocks.length - 1].t !== 'scene') blocks.pop();

    // Title page: centred lines give title, credit, author, source; lines lower down give the contact and date.
    var tp = {}, tpn = first(fd, 'TitlePage');
    if (tpn) {
      var tc = first(tpn, 'Content'), lines = [];
      if (tc) kids(tc, 'Paragraph').forEach(function (p) { lines.push({ s: textOf(p).trim(), al: p.attrs.Alignment || 'Left' }); });
      var centred = lines.filter(function (l) { return l.s && l.al === 'Center'; }).map(function (l) { return l.s; });
      var rest = lines.filter(function (l) { return l.s && l.al !== 'Center'; }).map(function (l) { return l.s; });
      var k = 0;
      if (centred[k]) tp.title = centred[k++];
      if (centred[k] && /^(written\s+by|screenplay\s+by|teleplay\s+by|story\s+by|by)$/i.test(centred[k])) tp.credit = centred[k++];
      if (centred[k]) tp.author = centred[k++];
      if (centred.length > k) tp.source = centred.slice(k).join('\n');
      if (rest.length) {
        var dateLike = rest.filter(function (s) { return /draft|\b(19|20)\d\d\b|\d+\/\d+/i.test(s); });
        if (dateLike.length) tp.draft = dateLike[dateLike.length - 1];
        var contact = rest.filter(function (s) { return dateLike.indexOf(s) < 0; });
        if (contact.length) tp.contact = contact.join('\n');
      }
    }
    // Everything else at the top level (layout, SmartType, settings...) is kept whole.
    var keep = kids(fd).filter(function (k) { return k.name !== 'Content' && k.name !== 'TitlePage'; }).map(function (k) { return k.raw; }).join('\n');
    var fdAttrs = {};
    Object.keys(fd.attrs).forEach(function (k) { fdAttrs[k] = fd.attrs[k]; });
    return { tp: tp, blocks: blocks.length ? blocks : [C.block('scene', '')], keep: keep, attrs: fdAttrs };
  }

  // ---------- writing ----------
  function paraXML(b, cont) {
    if (b.fr && b.fo === b.t + '|' + b.x && !(cont && cont.length)) return '    ' + b.fr + '\n';
    var type = OUT[b.t] || 'Action';
    var fx = b.fx || '';
    var m = fx.match(/data-sw-type="([^"]*)"/);
    if (m && b.t === 'action') type = unent(m[1]);
    fx = fx.replace(/\s*data-sw-type="[^"]*"/, '').trim();
    var attrs = ' Type="' + ent(type) + '"';
    if (b.t === 'scene' && b.n && !/\bNumber\s*=/.test(fx)) attrs += ' Number="' + ent(b.n) + '"';
    if (fx) attrs += ' ' + fx;
    var x = b.x;
    if (b.t === 'paren') { x = x.trim(); if (x && x[0] !== '(') x = '(' + x; if (x && x[x.length - 1] !== ')') x += ')'; }
    var notes = (cont || []).map(function (n) { return '      <ScriptNote><Paragraph><Text>' + ent(n) + '</Text></Paragraph></ScriptNote>\n'; }).join('');
    return '    <Paragraph' + attrs + '>\n' + notes + '      <Text>' + ent(x) + '</Text>\n    </Paragraph>\n';
  }

  /** Writes a project as a .fdx file. */
  function write(p) {
    var out = [], bl = p.blocks, notes = [];
    for (var i = 0; i < bl.length; i++) {
      var b = bl[i];
      if (b.t === 'note' || b.t === 'section' || b.t === 'synopsis') {
        // Final Draft keeps notes on a paragraph: these ride on the next printed one.
        notes.push((b.t === 'section' ? '# ' : b.t === 'synopsis' ? '= ' : '') + b.x);
        continue;
      }
      // A speech followed by one marked dual: both go inside one DualDialogue.
      if (b.t === 'character') {
        var end = i + 1;
        while (end < bl.length && (bl[end].t === 'paren' || bl[end].t === 'dialogue')) end++;
        if (bl[end] && bl[end].t === 'character' && bl[end].d) {
          var end2 = end + 1;
          while (end2 < bl.length && (bl[end2].t === 'paren' || bl[end2].t === 'dialogue')) end2++;
          var inner = '';
          for (var k = i; k < end2; k++) { inner += paraXML(bl[k], k === i ? notes : null); }
          notes = [];
          out.push('    <Paragraph>\n      <DualDialogue>\n' + inner + '      </DualDialogue>\n    </Paragraph>\n');
          i = end2 - 1;
          continue;
        }
      }
      out.push(paraXML(b, notes));
      notes = [];
    }
    if (notes.length) out.push(paraXML(C.block('action', ''), notes));
    var tp = p.tp || {}, tpx = [];
    function tl(s, al) { tpx.push('      <Paragraph Alignment="' + al + '" Type="Action"><Text>' + ent(s) + '</Text></Paragraph>\n'); }
    if (tp.title || tp.author) {
      for (var e = 0; e < 16; e++) tl('', 'Center');
      if (tp.title) tp.title.split('\n').forEach(function (s) { tl(s, 'Center'); });
      tl('', 'Center');
      if (tp.credit) tl(tp.credit, 'Center');
      tl('', 'Center');
      if (tp.author) tp.author.split('\n').forEach(function (s) { tl(s, 'Center'); });
      if (tp.source) { tl('', 'Center'); tp.source.split('\n').forEach(function (s) { tl(s, 'Center'); }); }
      for (var e2 = 0; e2 < 18; e2++) tl('', 'Left');
      if (tp.contact) tp.contact.split('\n').forEach(function (s) { tl(s, 'Left'); });
      if (tp.draft) { tl('', 'Left'); tl(tp.draft, 'Left'); }
    }
    var attrs = Object.assign({ DocumentType: 'Script', Template: 'No', Version: '5' }, p.fdxAttrs || {});
    var head = '<FinalDraft' + Object.keys(attrs).map(function (k) { return ' ' + k + '="' + ent(attrs[k]) + '"'; }).join('') + '>\n';
    return '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n' + head +
      '  <Content>\n' + out.join('') + '  </Content>\n' +
      (tpx.length ? '  <TitlePage>\n    <Content>\n' + tpx.join('') + '    </Content>\n  </TitlePage>\n' : '') +
      (p.fdxKeep ? '  ' + p.fdxKeep.trim() + '\n' : '') + '</FinalDraft>\n';
  }

  SW.FDX = { parse: parse, write: write, parseXML: parseXML };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
