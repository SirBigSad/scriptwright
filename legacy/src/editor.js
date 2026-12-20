// The writing page: one editable area with a <div> per block. The browser handles typing inside a block; Enter, Tab,
// Backspace at an edge, paste, undo and element changes are handled here, and the page is read back into blocks.
(function (SW) {
  'use strict';
  var C = SW.C;
  var ED = SW.ED = {};

  var root = null, project = null;
  var blocks = [];          // the script; block objects are never changed in place, only replaced
  var undo = [], redo = [], lastPush = 0, lastKind = '';
  var caret = { i: 0, o: 0 }; // last known caret: block index and offset
  var composing = false;
  var listeners = { change: [], caret: [] };
  var syncTimer = 0;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function html(b) {
    return '<div class="b" data-t="' + b.t + '" data-id="' + b.id + '"' + (b.d ? ' data-d="1"' : '') + '>' + (b.x ? esc(b.x) : '<br>') + '</div>';
  }
  function emit(kind, a) { listeners[kind].forEach(function (f) { try { f(a); } catch (e) { SW.err && SW.err(e); } }); }
  ED.on = function (kind, f) { listeners[kind].push(f); };

  /** A new block object in place of an old one: keeps what the editor doesn't know about (a locked number, Final Draft
   *  attributes) but never the dual mark, which callers set themselves. */
  function mk(old, id, t, x) {
    var b = { id: id, t: t, x: x };
    if (old) { if (old.n) b.n = old.n; if (old.rv) b.rv = old.rv; if (old.fx) b.fx = old.fx; if (old.fr) { b.fr = old.fr; b.fo = old.fo; } }
    return b;
  }

  // ---------- reading the page back ----------
  function textOf(el) {
    // Only text counts; a lone <br> in an empty block is not a line break.
    var s = '';
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeName === 'BR') { if (c.nextSibling) s += '\n'; }
        else if (c.nodeType === 1) { if (c.nodeName === 'DIV' && s && !/\n$/.test(s)) s += '\n'; walk(c); }
      }
    })(el);
    return s.replace(/ /g, ' ').replace(/​/g, '');
  }

  /** Reads every block from the page, repairing anything the browser added (stray text, nested tags, copied ids). */
  function sync() {
    if (!root) return false;
    var byId = {};
    blocks.forEach(function (b) { byId[b.id] = b; });
    var seen = {}, out = [], changed = false, kids = Array.prototype.slice.call(root.childNodes);
    var sel = getCaret();
    kids.forEach(function (n) {
      if (n.nodeType === 3) {
        // Text typed straight into the page (outside any block): wrap it into an action block.
        if (!n.nodeValue.trim()) { root.removeChild(n); return; }
        var d = document.createElement('div');
        d.className = 'b'; d.setAttribute('data-t', 'action'); d.setAttribute('data-id', C.uid('b'));
        root.insertBefore(d, n); d.appendChild(n); n = d; changed = true;
      }
      if (n.nodeType !== 1) { root.removeChild(n); return; }
      if (n.nodeName === 'BR') { root.removeChild(n); return; }
      if (!n.classList.contains('b')) n.className = 'b';
      var id = n.getAttribute('data-id');
      if (!id || seen[id]) { id = C.uid('b'); n.setAttribute('data-id', id); }
      seen[id] = 1;
      var t = n.getAttribute('data-t');
      if (C.TYPES.indexOf(t) < 0) { t = 'action'; n.setAttribute('data-t', t); }
      // The browser sometimes wraps text in <span style>, <font> or <b>: flatten it, keeping the caret.
      var flat = true;
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 3 && !(c.nodeName === 'BR' && !c.nextSibling)) { flat = false; break; }
      }
      var x = textOf(n);
      if (!flat) {
        var here = sel && sel.el === n;
        n.textContent = x;
        if (!x) n.innerHTML = '<br>';
        if (here) setCaretIn(n, Math.min(sel.o, x.length));
      } else if (!n.firstChild) n.innerHTML = '<br>';
      var d1 = n.getAttribute('data-d') === '1' && t === 'character';
      var old = byId[id];
      if (old && old.t === t && old.x === x && !!old.d === d1) out.push(old);
      else {
        var nb = mk(old, id, t, x);
        if (d1) nb.d = 1;
        out.push(nb);
        changed = true;
      }
    });
    if (out.length !== blocks.length) changed = true;
    if (!out.length) {
      var b = C.block('action', '');
      root.innerHTML = html(b);
      out.push(b);
      changed = true;
    }
    blocks = out;
    return changed;
  }

  // ---------- the caret ----------
  function blockEl(node) {
    while (node && node !== root) {
      if (node.nodeType === 1 && node.parentNode === root) return node;
      node = node.parentNode;
    }
    return null;
  }
  /** The caret as { el, i, o } (block element, index, offset in its text), or null when it is not in the page. */
  function getCaret() {
    var s = window.getSelection();
    if (!s || !s.rangeCount || !root) return null;
    var r = s.getRangeAt(0), el = blockEl(r.startContainer);
    if (!el) {
      if (r.startContainer === root) {
        el = root.childNodes[Math.min(r.startOffset, root.childNodes.length - 1)];
        if (!el || el.nodeType !== 1) return null;
        return { el: el, i: Array.prototype.indexOf.call(root.childNodes, el), o: 0, collapsed: r.collapsed };
      }
      return null;
    }
    var pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    var o = pre.toString().length;
    return { el: el, i: Array.prototype.indexOf.call(root.childNodes, el), o: o, collapsed: r.collapsed };
  }
  function setCaretIn(el, o) {
    var s = window.getSelection(), r = document.createRange();
    var left = o, node = null, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while ((node = w.nextNode())) {
      if (left <= node.nodeValue.length) { r.setStart(node, left); r.collapse(true); s.removeAllRanges(); s.addRange(r); return; }
      left -= node.nodeValue.length;
    }
    r.selectNodeContents(el); r.collapse(false);
    s.removeAllRanges(); s.addRange(r);
  }
  function setCaret(i, o) {
    var el = root.childNodes[i];
    if (!el) return;
    setCaretIn(el, o);
    caret = { i: i, o: o };
  }

  // ---------- undo ----------
  function state() { return { blocks: blocks.slice(), caret: { i: caret.i, o: caret.o } }; }
  var cur = null;
  /** Marks a change: the state before it goes on the undo list, joined with the last one while typing continues. */
  function changed(kind) {
    var now = Date.now();
    if (cur && (kind !== 'type' || lastKind !== 'type' || now - lastPush > 1200)) {
      undo.push(cur);
      if (undo.length > 300) undo.shift();
      lastPush = now;
    }
    lastKind = kind;
    redo = [];
    cur = state();
    emit('change', kind);
  }
  function restore(st) {
    blocks = st.blocks.slice();
    render();
    var i = Math.min(st.caret.i, blocks.length - 1);
    setCaret(i, Math.min(st.caret.o, blocks[i].x.length));
    cur = state();
    lastKind = '';
    emit('change', 'undo');
    emit('caret', caret);
    ED.reveal();
  }
  ED.undo = function () { flush(); if (!undo.length) return false; redo.push(state()); restore(undo.pop()); return true; };
  ED.redo = function () { flush(); if (!redo.length) return false; undo.push(state()); restore(redo.pop()); return true; };
  ED.canUndo = function () { return undo.length > 0; };
  ED.canRedo = function () { return redo.length > 0; };

  // ---------- drawing ----------
  function render() {
    root.innerHTML = blocks.map(html).join('');
  }
  function replaceEl(i) { var el = root.childNodes[i]; var t = document.createElement('div'); t.innerHTML = html(blocks[i]); root.replaceChild(t.firstChild, el); }
  function insertEl(i) { var t = document.createElement('div'); t.innerHTML = html(blocks[i]); root.insertBefore(t.firstChild, root.childNodes[i] || null); }

  /** Reads the page now if a read is waiting. */
  function flush() {
    clearTimeout(syncTimer); syncTimer = 0;
    if (sync()) changed('type');
  }

  // ---------- editing actions ----------
  function at() {
    flush();
    var c = getCaret();
    if (c) caret = { i: c.i, o: c.o };
    caret.i = Math.max(0, Math.min(caret.i, blocks.length - 1));
    return c || { el: root.childNodes[caret.i], i: caret.i, o: caret.o, collapsed: true };
  }

  function enter() {
    var c = at(), i = c.i, b = blocks[i], o = Math.min(c.o, b.x.length);
    var x = b.x;
    if (!x.trim() && C.EMPTY_ENTER[b.t]) { setType(C.EMPTY_ENTER[b.t]); return; }
    if (o === 0 && x) {
      // Enter at the start: an empty block of the same kind above.
      blocks.splice(i, 0, C.block(b.t, ''));
      insertEl(i);
      setCaret(i + 1, 0);
      changed('enter');
      emit('caret', caret);
      return;
    }
    var left = x.slice(0, o).replace(/[  ]+$/, ''), right = x.slice(o).replace(/^[  ]+/, '');
    // Enter just before a parenthetical's closing bracket ends the parenthetical, bracket and all.
    if (b.t === 'paren' && /^\)?\s*$/.test(right)) { left = x.replace(/\s+$/, ''); right = ''; }
    var nt = right ? b.t : C.ENTER[b.t] || 'action';
    var nb = mk(b, b.id, b.t, left);
    if (b.d) nb.d = 1;
    blocks[i] = nb;
    blocks.splice(i + 1, 0, C.block(nt, right));
    replaceEl(i);
    insertEl(i + 1);
    setCaret(i + 1, 0);
    changed('enter');
    emit('caret', caret);
    ED.reveal();
  }

  function joinBack(c) {
    var i = c.i;
    if (i <= 0) return false;
    var a = blocks[i - 1], b = blocks[i], o = a.x.length;
    var nb = mk(a, a.id, a.t, a.x + b.x);
    if (a.d) nb.d = 1;
    // An empty block of a kind the writer did not want just goes away; the one above keeps its kind.
    blocks.splice(i - 1, 2, nb);
    root.removeChild(root.childNodes[i]);
    replaceEl(i - 1);
    setCaret(i - 1, o);
    changed('join');
    emit('caret', caret);
    return true;
  }
  function joinForward(c) {
    var i = c.i;
    if (i >= blocks.length - 1) return false;
    var a = blocks[i], b = blocks[i + 1], o = a.x.length;
    var nb = mk(a, a.id, a.t, a.x + b.x);
    if (a.d) nb.d = 1;
    blocks.splice(i, 2, nb);
    root.removeChild(root.childNodes[i + 1]);
    replaceEl(i);
    setCaret(i, o);
    changed('join');
    emit('caret', caret);
    return true;
  }

  function setType(t, i) {
    var c = i === undefined ? at() : null;
    if (i === undefined) i = c.i;
    var b = blocks[i];
    if (!b || b.t === t) { emit('caret', caret); return; }
    var x = b.x;
    if (t === 'paren') { var tx = x.trim(); if (tx && !/^\(/.test(tx)) x = '(' + tx + ')'; }
    else if (b.t === 'paren') x = x.replace(/^\s*\(\s*/, '').replace(/\s*\)\s*$/, '');
    blocks[i] = mk(b, b.id, t, x);
    var el = root.childNodes[i];
    el.setAttribute('data-t', t);
    el.removeAttribute('data-d');
    if (x !== b.x) { el.textContent = x; if (!x) el.innerHTML = '<br>'; }
    var o = x !== b.x ? (t === 'paren' && x ? x.length - 1 : x.length) : Math.min(caret.o, x.length);
    if (document.activeElement === root || c) setCaret(i, o);
    changed('type-set');
    emit('caret', caret);
  }
  ED.setType = function (t) { setType(t); };
  ED.cycle = function (dir) { var c = at(); setType(C.cycle(blocks[c.i].t, dir)); };

  ED.tab = function (back) {
    var c = at(), b = blocks[c.i];
    var r = C.tab(b.t, !b.x.trim(), back);
    if (r.set) setType(r.set);
    else {
      var nb = C.block(r.add, r.add === 'paren' ? '()' : '');
      blocks.splice(c.i + 1, 0, nb);
      insertEl(c.i + 1);
      setCaret(c.i + 1, r.add === 'paren' ? 1 : 0);
      changed('enter');
      emit('caret', caret);
    }
  };

  ED.toggleDual = function () {
    var c = at(), i = c.i;
    // Dual is set on a cue: the one the caret is in, or the speech's own cue.
    while (i > 0 && (blocks[i].t === 'dialogue' || blocks[i].t === 'paren')) i--;
    var b = blocks[i];
    if (b.t !== 'character') return false;
    var nb = mk(b, b.id, b.t, b.x);
    if (!b.d) nb.d = 1;
    blocks[i] = nb;
    var el = root.childNodes[i];
    if (nb.d) el.setAttribute('data-d', '1'); else el.removeAttribute('data-d');
    changed('dual');
    emit('caret', caret);
    return !!nb.d;
  };

  /** Replaces the text of the block the caret is in (a picked suggestion). */
  ED.replace = function (x) {
    var c = at(), b = blocks[c.i];
    var nb = mk(b, b.id, b.t, x);
    if (b.d) nb.d = 1;
    blocks[c.i] = nb;
    replaceEl(c.i);
    setCaret(c.i, x.length);
    changed('replace');
    emit('caret', caret);
  };

  /** Replaces the whole script (a structure change: moved scenes, a new act, a synopsis), as one step of undo.
   *  The caret stays with its block when that block still exists. */
  ED.setAll = function (list, kind) {
    flush();
    var keepId = blocks[caret.i] && blocks[caret.i].id;
    blocks = list.slice();
    if (!blocks.length) blocks = [C.block('scene', '')];
    render();
    var i = 0;
    for (var k = 0; k < blocks.length; k++) if (blocks[k].id === keepId) { i = k; break; }
    caret = { i: i, o: Math.min(caret.o, blocks[i].x.length) };
    if (document.activeElement === root) setCaret(caret.i, caret.o);
    changed(kind || 'structure');
    emit('caret', caret);
  };

  /** Puts blocks after the caret's block (or replaces it when it is empty). */
  ED.insert = function (list, focus) {
    if (!list.length) return;
    var c = at(), i = c.i;
    var empty = !blocks[i].x.trim();
    if (empty) { blocks.splice(i, 1); root.removeChild(root.childNodes[i]); i--; }
    list.forEach(function (b, k) { blocks.splice(i + 1 + k, 0, b); insertEl(i + 1 + k); });
    var last = i + list.length;
    caret = { i: last, o: blocks[last].x.length };
    if (focus !== false) setCaret(last, blocks[last].x.length);
    changed('insert');
    emit('caret', caret);
  };

  function paste(text) {
    text = String(text || '').replace(/\r\n?/g, '\n');
    if (!/\n/.test(text.trim())) { document.execCommand('insertText', false, text.replace(/\n/g, ' ')); return; }
    var got = SW.F.parse(text).blocks;
    if (!got.length) return;
    var c = at(), i = c.i, b = blocks[i], o = Math.min(c.o, b.x.length);
    var left = b.x.slice(0, o), right = b.x.slice(o);
    var head = mk(b, b.id, b.t, left);
    var list = [head].concat(got);
    if (right) list.push(C.block(b.t, right));
    if (!left) list.shift();
    blocks.splice.apply(blocks, [i, 1].concat(list));
    render();
    var end = i + list.length - (right ? 2 : 1);
    setCaret(end, blocks[end].x.length);
    changed('paste');
    emit('caret', caret);
    ED.reveal();
  }

  // ---------- events ----------
  function onBeforeInput(e) {
    var tp = e.inputType;
    if (tp === 'historyUndo') { e.preventDefault(); ED.undo(); return; }
    if (tp === 'historyRedo') { e.preventDefault(); ED.redo(); return; }
    if (tp === 'insertParagraph' || tp === 'insertLineBreak') {
      if (e.cancelable) { e.preventDefault(); enter(); }
      else ED._afterEnter = true; // the browser split the block itself: fixed up in onInput
      return;
    }
    if ((tp === 'deleteContentBackward' || tp === 'deleteContentForward') && e.cancelable) {
      var c = getCaret();
      if (!c || !c.collapsed) return;
      flush();
      c = getCaret();
      if (!c) return;
      if (tp === 'deleteContentBackward' && c.o === 0 && c.i > 0) { e.preventDefault(); joinBack(c); }
      else if (tp === 'deleteContentForward' && c.o >= blocks[c.i].x.length && c.i < blocks.length - 1) { e.preventDefault(); joinForward(c); }
    }
  }

  function onInput(e) {
    var n = blocks.length;
    if (sync()) {
      // The browser made a new block on its own (Enter it would not let us handle): give it the next kind.
      if (ED._afterEnter || blocks.length === n + 1) {
        ED._afterEnter = false;
        var c = getCaret();
        if (c && c.i > 0 && blocks.length === n + 1) {
          var prev = blocks[c.i - 1], me = blocks[c.i];
          if (me.t === prev.t && !me.x) {
            var t = C.ENTER[prev.t] || 'action';
            blocks[c.i] = mk(me, me.id, t, '');
            c.el.setAttribute('data-t', t);
            c.el.removeAttribute('data-d');
          }
        }
        changed('enter');
      } else {
        autoKind();
        changed('type');
      }
    }
    var cc = getCaret();
    if (cc) caret = { i: cc.i, o: cc.o };
    emit('caret', caret);
  }

  /** Typing "INT. " at the start of an action block makes it a scene heading. */
  function autoKind() {
    var c = getCaret();
    if (!c) return;
    var b = blocks[c.i];
    if (b && b.t === 'action' && b.x.length <= 12 && /^(INT|EXT|EST|I\/E|INT\.?\/EXT)\.\s$/i.test(b.x)) {
      blocks[c.i] = mk(b, b.id, 'scene', b.x);
      c.el.setAttribute('data-t', 'scene');
    }
  }

  function onKey(e) {
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Tab') { e.preventDefault(); ED.tab(e.shiftKey); return; }
    if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); ED.undo(); return; }
    if (mod && ((e.shiftKey && (e.key === 'z' || e.key === 'Z')) || e.key === 'y' || e.key === 'Y')) { e.preventDefault(); ED.redo(); return; }
    if (mod && e.shiftKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); ED.toggleDual(); emit('change', 'dual'); return; }
    if (mod && /^[1-8]$/.test(e.key)) {
      e.preventDefault();
      var t = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'note', 'note'][+e.key - 1];
      if (e.key === '7') { ED.toggleDual(); return; }
      setType(t);
      return;
    }
    // Enter from a hardware keyboard, for browsers that don't send beforeinput for it.
    if (e.key === 'Enter' && !mod && !e.isComposing && e.keyCode !== 229 && !('onbeforeinput' in root)) { e.preventDefault(); enter(); }
  }

  function onSelection() {
    if (!root || document.activeElement !== root) return;
    var c = getCaret();
    if (!c) return;
    if (c.i !== caret.i || c.o !== caret.o) {
      caret = { i: c.i, o: c.o };
      if (cur) cur.caret = { i: caret.i, o: caret.o };
      emit('caret', caret);
    }
  }

  // ---------- public ----------
  ED.mount = function (el) {
    root = el;
    root.setAttribute('contenteditable', 'true');
    root.setAttribute('spellcheck', 'true');
    root.setAttribute('autocapitalize', 'sentences');
    root.setAttribute('translate', 'no');
    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (e) { /* older engines */ }
    root.addEventListener('beforeinput', onBeforeInput);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);
    root.addEventListener('compositionstart', function () { composing = true; });
    root.addEventListener('compositionend', function () { composing = false; });
    root.addEventListener('paste', function (e) {
      var t = e.clipboardData && e.clipboardData.getData('text/plain');
      e.preventDefault();
      if (t) paste(t);
    });
    root.addEventListener('drop', function (e) { e.preventDefault(); });
    root.addEventListener('copy', function (e) {
      var s = window.getSelection();
      if (!s || s.isCollapsed) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', s.toString());
    });
    document.addEventListener('selectionchange', onSelection);
  };

  ED.load = function (p) {
    project = p;
    blocks = p.blocks.slice();
    undo = []; redo = []; lastKind = '';
    render();
    caret = { i: 0, o: 0 };
    cur = state();
  };

  /** The script as it is now (reads any typing first). */
  ED.blocks = function () { flush(); return blocks; };
  ED.peek = function () { return blocks; };
  ED.caret = function () { return { i: caret.i, o: caret.o }; };
  ED.current = function () { return blocks[Math.min(caret.i, blocks.length - 1)]; };
  ED.composing = function () { return composing; };
  ED.el = function (i) { return root && root.childNodes[i]; };
  ED.root = function () { return root; };

  /** Puts the caret in block i (at its end unless o is given) and brings it into view. */
  ED.go = function (i, o, noFocus) {
    flush();
    i = Math.max(0, Math.min(i, blocks.length - 1));
    if (!noFocus) root.focus({ preventScroll: true });
    setCaret(i, o === undefined ? blocks[i].x.length : o);
    emit('caret', caret);
    ED.reveal(true);
  };
  ED.focus = function () {
    root.focus({ preventScroll: true });
    var i = Math.min(caret.i, blocks.length - 1);
    setCaret(i, Math.min(caret.o, blocks[i].x.length));
    emit('caret', caret);
  };
  ED.blur = function () { if (root) root.blur(); };

  /** Keeps the caret in sight, above the ribbon. ED.revealer is set by the app (it knows the bars and typewriter mode). */
  ED.reveal = function (jump) { if (ED.revealer) ED.revealer(jump); };

  /** The caret's place on screen (for typewriter scrolling). */
  ED.caretRect = function () {
    var s = window.getSelection();
    if (s && s.rangeCount && root && root.contains(s.anchorNode)) {
      var r = s.getRangeAt(0).cloneRange();
      var rects = r.getClientRects();
      if (rects.length) return rects[rects.length - 1];
      var el = blockEl(s.anchorNode);
      if (el) return el.getBoundingClientRect();
    }
    var e2 = root && root.childNodes[caret.i];
    return e2 ? e2.getBoundingClientRect() : null;
  };

  // A pending read of the page after typing settles (keeps the model current without a read on every key).
  ED.later = function () { clearTimeout(syncTimer); syncTimer = setTimeout(flush, 400); };
  ED._sync = sync;
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
