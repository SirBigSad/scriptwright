// Fountain: the plain-text screenplay format (fountain.io). Reading it into blocks and writing blocks back out.
(function (SW) {
  'use strict';
  var C = SW.C;

  var TP_KEYS = { 'title': 'title', 'credit': 'credit', 'author': 'author', 'authors': 'author', 'source': 'source',
    'draft date': 'draft', 'date': 'draft', 'contact': 'contact' };

  function isUpperLine(s) { return /[A-Z]/.test(s) && s === s.toUpperCase(); }

  /** Reads Fountain text. Answers { tp (title page, only keys found), blocks }. */
  function parse(text) {
    var src = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    var blocks = [], tp = {};
    // Boneyard (/* ... */) is kept as notes so nothing the writer had is lost.
    var bone = [];
    src = src.replace(/\/\*([\s\S]*?)\*\//g, function (m, inner) { bone.push(inner.trim()); return '\n[[' + '\u0000' + (bone.length - 1) + ']]\n'; });
    var lines = src.split('\n');
    var i = 0;
    // Title page: "Key: value" lines at the very top, up to the first blank line.
    if (lines.length && /^[A-Za-z][A-Za-z ]*:/.test(lines[0]) && !C.SCENE_RE.test(lines[0] + ' ')) {
      var key = null;
      while (i < lines.length && lines[i].trim() !== '') {
        var ln = lines[i], m = ln.match(/^([A-Za-z][A-Za-z ]*):\s*(.*)$/);
        if (m && !/^\s/.test(ln)) {
          key = TP_KEYS[m[1].trim().toLowerCase()] || null;
          if (key) tp[key] = m[2].trim();
        } else if (key) {
          tp[key] = (tp[key] ? tp[key] + '\n' : '') + ln.trim();
        }
        i++;
      }
    }
    function blankBefore(k) { return k === 0 || lines[k - 1].trim() === ''; }
    function blankAfter(k) { return k + 1 >= lines.length || lines[k + 1].trim() === ''; }
    function cleanNote(s) {
      return s.replace(/\[\[\u0000(\d+)\]\]/, function (m, n) { return bone[+n]; });
    }

    for (; i < lines.length; i++) {
      var raw = lines[i], s = raw.trim();
      if (!s) continue;
      if (/^={3,}$/.test(s)) continue; // forced page break: pages are worked out by the app
      if (/^\[\[[\s\S]*\]\]$/.test(s)) {
        blocks.push(C.block('note', cleanNote(s).replace(/^\[\[|\]\]$/g, '').trim()));
        continue;
      }
      if (s[0] === '#') { blocks.push(C.block('section', s.replace(/^#+\s*/, ''))); continue; }
      if (s[0] === '=' ) { blocks.push(C.block('synopsis', s.replace(/^=\s*/, ''))); continue; }
      // Scene headings: forced with "." or starting INT/EXT, with a blank line before.
      if ((s[0] === '.' && s[1] !== '.' && s.length > 1) || (C.SCENE_RE.test(s + ' ') && blankBefore(i))) {
        var h = s[0] === '.' ? s.slice(1) : s;
        h = h.replace(/\s*#[^#]*#\s*$/, ''); // scene numbers are the app's own
        blocks.push(C.block('scene', h.trim()));
        continue;
      }
      if (s[0] === '!') { i = action(i, s.slice(1)); continue; }
      if (/^>.*<$/.test(s)) { blocks.push(C.block('action', s.slice(1, -1).trim())); continue; }
      if (s[0] === '>') { blocks.push(C.block('transition', s.slice(1).trim())); continue; }
      if (isUpperLine(s) && /(TO:|FADE OUT\.|FADE TO BLACK\.|FADE IN:)$/.test(s) && blankBefore(i) && blankAfter(i)) {
        blocks.push(C.block('transition', s)); continue;
      }
      // A character cue: "@Name", or an upper-case line with a blank before and words right under it.
      var forced = s[0] === '@';
      var cue = forced ? s.slice(1).trim() : s;
      var bare = cue.replace(/\^\s*$/, '').replace(/\([^)]*\)/g, '').trim();
      if ((forced || (isUpperLine(bare) && /[A-Z]/.test(bare) && blankBefore(i))) && !blankAfter(i)) {
        var dual = /\^\s*$/.test(cue);
        var cb = C.block('character', cue.replace(/\s*\^\s*$/, ''));
        if (dual) cb.d = 1;
        blocks.push(cb);
        var said = [];
        var flush = function () { if (said.length) { blocks.push(C.block('dialogue', said.join('\n'))); said = []; } };
        for (i = i + 1; i < lines.length && lines[i].trim() !== ''; i++) {
          var d = lines[i].trim();
          if (/^\(.*\)$/.test(d)) { flush(); blocks.push(C.block('paren', d)); }
          else said.push(d.replace(/^~\s*/, ''));
        }
        flush();
        continue;
      }
      i = action(i, raw);
    }

    // Action: this line and the ones straight under it.
    function action(k, first) {
      var out = [first.replace(/^~\s*/, '').replace(/\s+$/, '')];
      while (k + 1 < lines.length && lines[k + 1].trim() !== '') {
        var nx = lines[k + 1].trim();
        if (/^\[\[.*\]\]$/.test(nx) || nx[0] === '#' || /^={3,}$/.test(nx)) break;
        out.push(lines[k + 1].replace(/^~\s*/, '').replace(/\s+$/, ''));
        k++;
      }
      blocks.push(C.block('action', out.join('\n').replace(/^\s+/, '')));
      return k;
    }
    blocks.forEach(function (b) {
      if (b.t !== 'note') b.x = b.x.replace(/\[\[\u0000(\d+)\]\]/g, function (m, n) { return '[[' + bone[+n] + ']]'; });
    });
    return { tp: tp, blocks: blocks };
  }

  /** Writes a project as Fountain text. */
  function write(p) {
    var out = [], tp = p.tp || {};
    var tpl = [['Title', tp.title], ['Credit', tp.credit], ['Author', tp.author], ['Source', tp.source], ['Draft date', tp.draft], ['Contact', tp.contact]];
    var any = false;
    tpl.forEach(function (kv) {
      var v = String(kv[1] || '').trim();
      if (!v) return;
      any = true;
      var parts = v.split('\n');
      if (parts.length === 1) out.push(kv[0] + ': ' + v);
      else { out.push(kv[0] + ':'); parts.forEach(function (x) { out.push('    ' + x.trim()); }); }
    });
    if (any) out.push('');
    var prev = null;
    p.blocks.forEach(function (b) {
      var x = b.x.replace(/\s+$/, '');
      var blank = prev && !(b.t === 'paren' || b.t === 'dialogue') || (prev && (prev.t === 'note'));
      if (b.t === 'paren' || b.t === 'dialogue') { if (prev && prev.t !== 'character' && prev.t !== 'paren' && prev.t !== 'dialogue') blank = true; }
      if (blank && out.length && out[out.length - 1] !== '') out.push('');
      switch (b.t) {
        case 'scene': {
          var u = x.toUpperCase();
          out.push(C.SCENE_RE.test(u + ' ') ? u : '.' + u);
          break;
        }
        case 'action': {
          var lines = x.split('\n');
          // Lines that would read as something else are forced to stay action.
          var first = lines[0].trim();
          var looks = C.SCENE_RE.test(first + ' ') || (isUpperLine(first) && lines.length === 1) || /^[.!@#=>~\[]/.test(first);
          out.push((looks ? '!' : '') + lines.join('\n'));
          break;
        }
        case 'character': {
          var n = x.toUpperCase();
          var plain = n.replace(/\([^)]*\)/g, '').trim();
          var needAt = !/[A-Z]/.test(plain) || x.replace(/\([^)]*\)/g, '') !== x.replace(/\([^)]*\)/g, '').toUpperCase();
          out.push((needAt ? '@' + x : n) + (b.d ? ' ^' : ''));
          break;
        }
        case 'paren': {
          var t = x.trim();
          if (t[0] !== '(') t = '(' + t;
          if (t[t.length - 1] !== ')') t += ')';
          out.push(t);
          break;
        }
        case 'dialogue': out.push(x.split('\n').map(function (l) { return l.trim() ? l : '  '; }).join('\n')); break;
        case 'transition': {
          var tu = x.toUpperCase().trim();
          out.push(/TO:$/.test(tu) ? tu : '> ' + tu);
          break;
        }
        case 'note': out.push('[[' + x + ']]'); break;
        case 'section': out.push('# ' + x); break;
        case 'synopsis': out.push('= ' + x); break;
      }
      prev = b;
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  SW.F = { parse: parse, write: write };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
