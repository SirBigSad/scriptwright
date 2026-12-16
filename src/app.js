// Scriptwright app: settings, scripts on disk, the bars, page markers, focus modes, and every button.
(function (SW) {
  'use strict';
  var C = SW.C, UI = SW.UI, ED = SW.ED, store = SW.store;
  var N = window.Native || null;
  var A = SW.APP = {};
  var H = document.documentElement;
  A.BUILD = '__BUILD__';

  // ---------- problems, kept for Settings ----------
  var errs = [];
  SW.err = function (e) {
    var s = String(e && (e.stack || e.message) || e).slice(0, 600);
    errs.push({ at: Date.now(), s: s });
    if (errs.length > 30) errs.shift();
    try { store.put('errors', JSON.stringify(errs)); } catch (x) { /* nowhere to keep it */ }
  };
  window.addEventListener('error', function (e) { SW.err(e.error || e.message); });
  window.addEventListener('unhandledrejection', function (e) { SW.err(e.reason); });
  A.errors = function () { return errs; };

  // ---------- settings ----------
  var DEF = { theme: 'auto', size: 16, fade: false, typewriter: false, marks: true, sn: true, contd: true, page: 'letter', buzz: true, lefty: false, last: '', seen: '', tray: false,
    view: 'flow', pdfTitle: true, pdfSn: false, pdfBold: true, wm: '', wmMode: 'diagonal', inkShow: true, inkFinger: false, penBtn: 'ink', hover: true, inkSeen: false, revShow: true, revPaper: false, pdfOnlyRev: false, readParen: false, readHead: true, readRate: 1 };
  var S = A.S = Object.assign({}, DEF, store.json('settings', {}));
  function saveS() { store.put('settings', JSON.stringify(S)); }
  A.saveSettings = saveS;

  A.buzz = function (kind) {
    if (!S.buzz) return;
    try { if (N && N.haptic) N.haptic(kind || 'tick'); else if (navigator.vibrate) navigator.vibrate(kind === 'heavy' ? 18 : 6); } catch (e) { /* no buzz here */ }
  };

  // ---------- the look ----------
  function themeNow() {
    if (S.theme !== 'auto') return S.theme;
    var h = new Date().getHours();
    return h >= 7 && h < 15 ? 'linen' : h >= 15 && h < 19 ? 'sepia' : 'black';
  }
  var BG = { linen: '#FAF7F0', sepia: '#F4ECD8', black: '#000000' };
  function applyLook() {
    var t = themeNow();
    ['linen', 'sepia', 'black'].forEach(function (k) { H.classList.toggle('theme-' + k, k === t); });
    H.style.setProperty('--size', S.size + 'px');
    H.classList.toggle('fade', !!S.fade);
    H.classList.toggle('tw', !!S.typewriter);
    H.classList.toggle('marks', !!S.marks);
    H.classList.toggle('sn', !!S.sn);
    H.classList.toggle('lefty', !!S.lefty);
    try { if (N && N.bars) N.bars(BG[t], t === 'black' ? '0' : '1'); } catch (e) { /* older shell */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = BG[t];
  }
  setInterval(function () { if (S.theme === 'auto') applyLook(); }, 5 * 60 * 1000);

  // ---------- scripts on disk ----------
  var index = store.json('index', []);
  if (!Array.isArray(index)) index = [];
  A.index = function () { return index.slice().sort(function (a, b) { return (b.saved || 0) - (a.saved || 0); }); };
  function saveIndex() { store.put('index', JSON.stringify(index)); }
  function indexEntry(p, pages) {
    var e = index.filter(function (x) { return x.id === p.id; })[0];
    if (!e) { e = { id: p.id }; index.push(e); }
    e.title = p.title; e.saved = p.saved; e.pages = pages || e.pages || 1;
    e.show = p.show ? { id: p.show.id, s: p.show.s, e: p.show.e } : null;
    e.logline = p.logline || '';
  }
  function readProject(id) {
    var p = store.json('p-' + id, null);
    if (!p) return null;
    p = C.tidy(p);
    if (SW.ST) SW.ST.tidy(p);
    if (SW.SH) SW.SH.tidy(p);
    return p;
  }
  /** Another script, read fresh from disk (the open one is A.project). */
  A.read = function (id) { return readProject(id); };
  A.write = function (p) { return writeProject(p, 0); };
  function writeProject(p, pages) {
    p.saved = Date.now();
    var ok = store.put('p-' + p.id, JSON.stringify(p));
    indexEntry(p, pages);
    saveIndex();
    return ok;
  }

  var saveT = 0, dirty = false, saveWarned = false;
  A.saveNow = function () {
    clearTimeout(saveT);
    if (!A.project) return;
    A.project.blocks = ED.blocks();
    if (!dirty) return;
    dirty = false;
    if (SW.PR && statsCache) SW.PR.logWords(A.project, statsCache.words, Date.now());
    if (SW.SERIES) SW.SERIES.saving(A.project);
    var ok = writeProject(A.project, statsCache ? statsCache.pages : 0);
    if (!ok && !saveWarned) { saveWarned = true; UI.toast('The phone would not take the save. Free some space, then keep writing.'); }
    if (ok) saveWarned = false;
  };
  function saveSoon() { dirty = true; clearTimeout(saveT); saveT = setTimeout(A.saveNow, 700); }
  A.touch = saveSoon;

  function newId() { var id; do { id = C.uid('p').replace(/[^a-z0-9]/g, '').slice(0, 40); } while (store.get('p-' + id)); return id; }
  /** A new script from lines, opened. */
  A.newScript = function (title, blocks, tp) { A.saveNow(); var p = makeProject(title, blocks, tp); A.open(p.id); return p; };
  function makeProject(title, blocks, tp) {
    var p = C.newProject(title, blocks);
    p.id = newId();
    p.made = Date.now();
    if (tp) Object.keys(tp).forEach(function (k) { if (tp[k]) p.tp[k] = tp[k]; });
    if (tp && tp.title) p.title = tp.title.split('\n')[0].slice(0, 80);
    p.tp.title = p.tp.title || p.title;
    writeProject(p, 1);
    return p;
  }

  A.open = function (id) {
    if (A.project) A.saveNow();
    var p = readProject(id);
    if (!p) { UI.toast('That script could not be opened.'); return false; }
    A.project = p;
    if (SW.ST) SW.ST.tidy(p);
    if (SW.INK) SW.INK.tidy(p);
    if (SW.PR) SW.PR.tidy(p);
    if (SW.SH) SW.SH.tidy(p);
    if (SW.SERIES) SW.SERIES.opened(p);
    S.last = p.id; saveS();
    ED.load(p);
    if (SW.SERIES) SW.SERIES.remark();
    statsCache = null;
    decorate(true);
    onCaret();
    drawTray();
    if (SW.PEN) SW.PEN.opened();
    document.getElementById('scroll').scrollTop = 0;
    return true;
  };

  // ---------- counts, cached until the script changes ----------
  var statsCache = null;
  A.refresh = function () { decorate(true); };
  A.stats = function () {
    if (!statsCache) statsCache = C.stats(ED.peek(), { size: S.page, contd: S.contd, lock: A.project && A.project.lock ? A.project.lock.pages : null });
    return statsCache;
  };
  A.sceneNo = function () {
    var st = A.stats(), k = C.sceneOf(st.scenes, ED.caret().i);
    return k >= 0 ? st.scenes[k].n : 0;
  };

  // ---------- decorating the page: scene numbers, (CONT'D), page breaks ----------
  var decoT = 0;
  function decorateSoon() { clearTimeout(decoT); decoT = setTimeout(function () { decorate(false); }, 220); }
  function decorate(all) {
    var root = ED.root(), bl = ED.peek();
    if (!root) return;
    statsCache = null;
    var st = A.stats(), L = st.layout;
    var sn = {}; st.scenes.forEach(function (s) { sn[s.i] = s.n; });
    var cont = S.contd ? L.cont : {};
    // Where each page after the first begins: before a block, or inside one (then the marker goes under it).
    var before = {}, after = {};
    L.pages.forEach(function (pg) {
      if (pg.n === 1) return;
      var first = null;
      for (var k = 0; k < pg.lines.length; k++) if (pg.lines[k].i >= 0) { first = pg.lines[k]; break; }
      if (!first) return;
      var i = first.i;
      if (L.start[i] === pg.n) before[i] = pg.n;
      else {
        var j = -1;
        Object.keys(L.split).forEach(function (x) { if (L.split[x] === pg.n && (j < 0 || +x < j)) j = +x; });
        if (j >= 0) after[j] = pg.n; else after[i] = pg.n;
      }
    });
    var kids = root.childNodes;
    for (var i = 0; i < kids.length && i < bl.length; i++) {
      var el = kids[i];
      setA(el, 'data-sn', sn[i] ? String(sn[i]) : null);
      setA(el, 'data-cont', cont[i] ? '1' : null);
      var tk = A.project.takes && A.project.takes[bl[i].id];
      setA(el, 'data-tk', tk && tk.length ? String(tk.length) : null);
      setA(el, 'data-cb', SW.SERIES ? SW.SERIES.markFor(bl[i].id) : null);
      el.classList.toggle('pb', !!before[i]);
      el.classList.toggle('pba', !!after[i]);
      el.classList.toggle('empty', !bl[i].x);
    }
    // The markers themselves, beside the text.
    var marks = document.getElementById('marks'), html = '';
    var lb = function (n) { return L.pages[n - 1] ? L.pages[n - 1].lb : n; };
    Object.keys(before).forEach(function (i) { var e = kids[i]; if (e) html += '<div class="pill" style="top:' + (e.offsetTop - 2.4 * S.size) + 'px">Page break · p. ' + lb(before[i]) + '</div>'; });
    Object.keys(after).forEach(function (i) { var e = kids[i]; if (e) html += '<div class="pill" style="top:' + (e.offsetTop + e.offsetHeight + 0.9 * S.size) + 'px">Page break · p. ' + lb(after[i]) + '</div>'; });
    // Revision asterisks in the right margin, in the revision's colour.
    var rv = SW.PR && S.revShow !== false ? SW.PR.marks(A.project, bl) : {};
    for (var q = 0; q < kids.length && q < bl.length; q++) {
      var lv = rv[q] || 0;
      setA(kids[q], 'data-rv', lv ? String(lv) : null);
      if (lv) kids[q].style.setProperty('--rvc', SW.PR.COLORS[lv][3]);
    }
    // Setups and payoffs: a short bar just left of the line.
    if (SW.SERIES) for (var c = 0; c < kids.length && c < bl.length; c++) {
      var cm = SW.SERIES.markFor(bl[c].id), ce = kids[c];
      if (cm) html += '<div class="cbm cb-' + cm + '" title="' + (cm === 's' ? 'A setup' : cm === 'p' ? 'A payoff' : 'A setup and a payoff') + '" style="top:' + (ce.offsetTop + 3) + 'px;left:' + (ce.offsetLeft - 11) + 'px;height:' + Math.max(10, ce.offsetHeight - 6) + 'px"></div>';
    }
    marks.innerHTML = html;
    drawSide();
    if (SW.PEN) SW.PEN.soon();
    if (S.view === 'pages') drawPages();
    if (all) onCaret();
    else indicators();
  }
  function setA(el, k, v) {
    if (v === null) { if (el.hasAttribute(k)) el.removeAttribute(k); }
    else if (el.getAttribute(k) !== v) el.setAttribute(k, v);
  }

  // ---------- the caret: indicators, ribbon, suggestions, focus fade ----------
  var lastCur = null;
  var HINT = { scene: 'Scene heading: INT. or EXT.', action: 'Action', character: 'Character name', paren: '(how it is said)', dialogue: 'Dialogue', transition: 'Transition: CUT TO:', note: 'A note to yourself', section: 'Section', synopsis: 'Synopsis' };
  function onCaret() {
    var c = ED.caret(), bl = ED.peek(), root = ED.root();
    if (!root) return;
    var el = root.childNodes[c.i];
    if (lastCur && lastCur !== el) lastCur.classList.remove('cur');
    if (el) {
      el.classList.add('cur');
      el.classList.toggle('empty', !(bl[c.i] && bl[c.i].x));
      el.setAttribute('data-hint', HINT[bl[c.i] ? bl[c.i].t : 'action']);
    }
    lastCur = el;
    indicators();
    drawBars();
    suggestions();
    fade();
    if (S.typewriter && typing()) A.revealer();
  }
  function indicators() {
    var st = A.stats(), c = ED.caret(), k = C.sceneOf(st.scenes, c.i);
    var ind = document.getElementById('sceneInd');
    var s = k >= 0 ? st.scenes[k] : null;
    ind.querySelector('.n').textContent = s ? 'SC ' + s.n : 'START';
    ind.querySelector('.h').textContent = s ? (s.head || 'Untitled scene') : A.project.title;
    var pg = 1, L = st.layout;
    for (var i = c.i; i >= 0; i--) if (L.start[i] !== undefined) { pg = L.start[i]; break; }
    document.getElementById('pageInd').textContent = S.view === 'pages' ? st.pages + (st.pages === 1 ? ' page' : ' pages') : 'p. ' + pg + ' / ' + st.pages;
  }

  // Focus fade: the block the caret is in and, for talk, the whole exchange around it.
  var lit = [];
  function fade() {
    lit.forEach(function (e) { e.classList.remove('lit'); });
    lit = [];
    if (!S.fade) return;
    var c = ED.caret(), bl = ED.peek(), root = ED.root();
    var talk = function (t) { return t === 'character' || t === 'paren' || t === 'dialogue'; };
    var a = c.i, b = c.i;
    if (bl[c.i] && talk(bl[c.i].t)) {
      while (a > 0 && talk(bl[a - 1].t)) a--;
      while (b < bl.length - 1 && talk(bl[b + 1].t)) b++;
    } else if (bl[c.i] && bl[c.i].t === 'scene' && bl[c.i + 1]) b = c.i + 1;
    for (var i = a; i <= b; i++) { var e = root.childNodes[i]; if (e) { e.classList.add('lit'); lit.push(e); } }
  }

  // ---------- typing or resting ----------
  function typing() { return document.activeElement === ED.root(); }
  A.typingOff = function () { ED.blur(); H.classList.remove('typing'); };
  function setTyping() {
    var on = typing();
    H.classList.toggle('typing', on);
    drawBars();
  }

  var RIB = [['scene', 'Scene'], ['action', 'Action'], ['character', 'Char'], ['paren', 'Paren'], ['dialogue', 'Dial'], ['transition', 'Trans'], ['dual', 'Dual'], ['note', 'Note']];
  var PILL = [['scene', 'Scene'], ['character', 'Character'], ['action', 'Action']];
  function curType() { var b = ED.current(); return b ? b.t : 'action'; }
  function curDual() {
    var bl = ED.peek(), i = ED.caret().i;
    while (i > 0 && bl[i] && (bl[i].t === 'dialogue' || bl[i].t === 'paren')) i--;
    return !!(bl[i] && bl[i].t === 'character' && bl[i].d);
  }
  var barsKey = '';
  function drawBars() {
    var inking = SW.PEN && SW.PEN.on();
    var t = curType(), d = curDual(), key = t + d + typing() + ED.canUndo() + ED.canRedo() + S.view + A.pz + inking;
    if (key === barsKey) return;
    barsKey = key;
    document.getElementById('ribbon').innerHTML = RIB.map(function (r) {
      var on = r[0] === 'dual' ? d : r[0] === t;
      return '<button data-act="el" data-t="' + r[0] + '" data-keep class="' + (r[0] === 'dual' ? 'dual ' : '') + (on ? 'on' : '') + '">' + r[1] + '</button>';
    }).join('');
    var reading = SW.STUDIO && SW.STUDIO.reading();
    if (reading) document.getElementById('pill').innerHTML = SW.STUDIO.readBar();
    else if (inking) document.getElementById('pill').innerHTML = SW.PEN.bar();
    else if (S.view === 'pages') {
      document.getElementById('pill').innerHTML = '<button data-act="write">' + UI.icon('pen').replace('<svg', '<svg style="display:inline;width:16px;height:16px;vertical-align:-3px;margin-right:6px"') + 'Write</button><span class="sep"></span><button data-act="zoom">' + (A.pz === 2 ? 'Fit' : 'Zoom') + '</button><span class="sep"></span><button data-act="files">Export</button>';
    } else document.getElementById('pill').innerHTML = PILL.map(function (r, k) {
      var lbl = r[0] === 'character' && window.innerWidth < 390 ? 'Char' : r[1];
      return (k ? '<span class="sep"></span>' : '') + '<button data-act="el" data-t="' + r[0] + '" class="' + (r[0] === t ? 'on' : '') + '">' + lbl + '</button>';
    }).join('') + '<span class="sep"></span><button class="more" data-act="more" aria-label="All elements">⋯</button>';
    var tools = document.getElementById('tools').querySelectorAll('.ib');
    tools[0].disabled = !ED.canUndo();
    tools[1].disabled = !ED.canRedo();
  }

  // ---------- suggestions above the keyboard ----------
  var suggKey = '';
  function suggestions() {
    var box = document.getElementById('sugg');
    var c = ED.caret(), bl = ED.peek(), b = bl[c.i];
    if (!b || !typing()) { if (suggKey) { box.innerHTML = ''; suggKey = ''; } return; }
    var items = [], key = b.t + '|' + b.x + '|' + c.i;
    if (key === suggKey) return;
    suggKey = key;
    if (b.t === 'character') {
      var nm = C.name(b.x);
      var typed = b.x.replace(/\([^)]*\)/g, '').trim();
      C.suggestNames(bl, c.i, typed, A.project.chars).slice(0, 6).forEach(function (n) { items.push('<button data-act="sugg" data-x="' + UI.esc(n) + '" data-keep>' + UI.esc(n) + '</button>'); });
      if (nm) {
        var has = C.exts(b.x);
        ['(V.O.)', '(O.S.)', '(O.C.)'].forEach(function (x) {
          items.push('<button class="ext' + (has.indexOf(x) >= 0 ? ' on' : '') + '" data-act="ext" data-x="' + x + '" data-keep>' + x.replace(/[()]/g, '') + '</button>');
        });
      }
    } else if (b.t === 'scene') {
      C.suggestScene(bl, c.i, b.x).slice(0, 8).forEach(function (s) { items.push('<button data-act="sugg" data-x="' + UI.esc(s.x) + '" data-keep>' + UI.esc(s.label) + '</button>'); });
    } else if (b.t === 'transition') {
      C.suggestTransition(b.x).slice(0, 8).forEach(function (s) { items.push('<button data-act="sugg" data-x="' + UI.esc(s.x) + '" data-keep>' + UI.esc(s.label) + '</button>'); });
    }
    if (!items.length) {
      var st = A.stats(), k = C.sceneOf(st.scenes, c.i);
      items.push('<span class="quiet">' + (k >= 0 ? 'Scene ' + st.scenes[k].n + ' · ' + st.scenes[k].eighths + ' pg' : UI.esc(A.project.title)) + '</span>');
    }
    box.innerHTML = items.join('');
    box.scrollLeft = 0;
  }

  // ---------- keeping the caret in view ----------
  var scroller = document.getElementById('scroll');
  A.revealer = function (jump) {
    var r = ED.caretRect();
    if (!r) return;
    var sr = scroller.getBoundingClientRect();
    if (S.typewriter && typing()) {
      var want = sr.top + sr.height * 0.4;
      scroller.scrollTop += r.top - want;
      return;
    }
    var topLimit = sr.top + 56, bottomBar = document.getElementById('bottom').getBoundingClientRect().top;
    var bottomLimit = Math.min(sr.bottom, bottomBar) - 16;
    if (jump) { if (r.top < topLimit || r.bottom > bottomLimit) scroller.scrollTop += r.top - (sr.top + sr.height * 0.3); return; }
    if (r.bottom > bottomLimit) scroller.scrollTop += r.bottom - bottomLimit;
    else if (r.top < topLimit) scroller.scrollTop -= topLimit - r.top;
  };
  ED.revealer = A.revealer;

  // ---------- the side pane (wide screens) and the tray ----------
  function drawSide() {
    if (window.innerWidth < 840) return;
    document.getElementById('side').innerHTML = '<span class="lbl">Scenes</span>' + UI.sceneList('', A.sceneNo());
  }
  A.redrawTray = function () { drawTray(); };
  function drawTray() {
    document.getElementById('tray').innerHTML = UI.tray();
    H.classList.toggle('trayOn', !!S.tray);
    document.getElementById('trayBtn').classList.toggle('on', !!S.tray);
    requestAnimationFrame(function () {
      var h = S.tray ? document.getElementById('tray').offsetHeight : 0;
      H.style.setProperty('--trayH', h + 'px');
    });
  }

  // ---------- files ----------
  var fileCb = null;
  function safeName(s) { return String(s || 'Script').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Script'; }
  function saveFile(name, mime, text, cb) {
    fileCb = cb || null;
    if (N && N.saveFile) { N.saveFile(name, mime, text); return; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { A.fileDone('saved'); }, 50);
  }
  /** Saves bytes (a PDF) to a file the writer picks. */
  function saveBytes(name, mime, bytes) {
    fileCb = null;
    if (N && N.saveFileB64) { N.saveFileB64(name, mime, SW.PDF.b64(bytes)); return; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { A.fileDone('saved'); }, 50);
  }
  /** Shares a file through the phone's share sheet (email, messages, Drive...). */
  function shareBytes(name, mime, bytes) {
    if (N && N.shareFile) {
      var r = String(N.shareFile(name.replace(/[^A-Za-z0-9 ._()-]+/g, ' ').trim() || 'Script', mime, SW.PDF.b64(bytes)));
      if (r !== 'ok') UI.toast('That file could not be shared.');
      return;
    }
    try {
      var f = new File([bytes], name, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function () {}); return; }
    } catch (e) { /* no file sharing here */ }
    saveBytes(name, mime, bytes);
  }
  function utf8(s) { return new TextEncoder().encode(s); }

  // The script fonts as bytes, for PDFs (fetched once from the app's own files).
  var fontBytes = null;
  function fonts() {
    if (fontBytes) return Promise.resolve(fontBytes);
    var get = function (f) { return fetch('fonts/' + f).then(function (r) { if (!r.ok) throw new Error('font ' + f); return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); }); };
    return Promise.all([get('CourierPrime-Regular.ttf'), get('CourierPrime-Bold.ttf').catch(function () { return null; })])
      .then(function (a) { fontBytes = { regular: a[0], bold: a[1] }; return fontBytes; });
  }
  function pdfOpts() {
    var w = document.getElementById('wm');
    if (w) { S.wm = w.value.trim().slice(0, 60); saveS(); }
    var p = A.project, PR = SW.PR, marks = PR ? PR.marks(p, ED.blocks()) : {};
    return { size: S.page, contd: S.contd, titlePage: S.pdfTitle, sceneNumbers: S.pdfSn || !!(p.lock && p.lock.sc), boldHeadings: S.pdfBold,
      watermark: S.wm ? { text: S.wm, mode: S.wmMode } : null, lock: p.lock ? p.lock.pages : null,
      rev: { marks: marks, date: new Date().toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }) },
      only: S.pdfOnlyRev && Object.keys(marks).length ? 'revised' : '' };
  }
  /** Makes the PDF, then saves or shares it. */
  function pdf(share) {
    A.saveNow();
    UI.toast('Making the PDF…');
    var o = pdfOpts();
    return fonts().then(function (f) {
      var out = SW.PDF.make(A.project, o, f);
      var name = safeName(A.project.title) + '.pdf';
      if (share) shareBytes(name, 'application/pdf', out.bytes); else saveBytes(name, 'application/pdf', out.bytes);
      A.lastPdf = out;
      return out;
    }).catch(function (e) { SW.err(e); UI.toast('The PDF could not be made. It has been noted in Settings.'); });
  }
  A.pdf = function (opts) { return fonts().then(function (f) { return SW.PDF.make(A.project, opts || pdfOpts(), f); }); };

  var openCb = null;
  function openFile(cb) {
    openCb = cb;
    if (N && N.openFile) { N.openFile(); return; }
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.fountain,.txt,.fdx,.scriptwright,.json,text/plain';
    inp.onchange = function () {
      var f = inp.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { var k = openCb; openCb = null; k && k(String(r.result), f.name); };
      r.readAsText(f);
    };
    inp.click();
  }
  // Called by the Android shell.
  A.fileDone = function (how) {
    var k = fileCb; fileCb = null;
    if (how === 'saved') UI.toast('Saved.');
    else if (how === 'fail') UI.toast('That file could not be written or read.');
    else if (how === 'none') UI.toast('No app on this phone can pick files.');
    if (k) k(how);
  };
  A.fileIn = function () {
    var text = N ? String(N.takeFile() || '') : '';
    var nm = N && N.takeFileName ? String(N.takeFileName() || '') : '';
    var k = openCb; openCb = null;
    if (k && text) k(text, nm);
  };

  function importText(text, fname) {
    text = String(text || '');
    // A backup locked with a password: ask for it first.
    if (SW.VAULT && SW.VAULT.isSealed(text)) { sealed = text; UI.openSheet('unseal', UI.unseal()); return; }
    // A backup is JSON; anything else is read as Fountain.
    if (/^\s*\{/.test(text)) {
      try {
        var j = JSON.parse(text);
        if (j && j.scriptwright && Array.isArray(j.projects)) return restore(j);
        if (j && Array.isArray(j.blocks)) { j = C.tidy(j); var p0 = makeProject(j.title, j.blocks, j.tp); p0.chars = j.chars; p0.pins = j.pins; writeProject(p0); A.open(p0.id); UI.closeSheet(); UI.toast('Opened ' + p0.title + '.'); return; }
      } catch (e) { /* not JSON after all */ }
    }
    var r, fdx = /<FinalDraft[\s>]/.test(text.slice(0, 4000));
    if (fdx) {
      try { r = SW.FDX.parse(text); } catch (e) { UI.toast('That Final Draft file could not be read.'); SW.err(e); return; }
    } else r = SW.F.parse(text);
    if (!r.blocks.length) { UI.toast('There was no script in that file.'); return; }
    var title = (r.tp.title || '').split('\n')[0] || String(fname || '').replace(/\.(fountain|txt|fdx)$/i, '') || 'Imported script';
    r.tp.title = r.tp.title || title;
    var p = makeProject(title, r.blocks, r.tp);
    if (fdx) { if (r.keep) p.fdxKeep = r.keep; if (r.attrs) p.fdxAttrs = r.attrs; writeProject(p, 0); }
    A.open(p.id);
    UI.closeSheet();
    UI.toast('Opened ' + p.title + ' (' + r.blocks.length + ' lines).');
  }
  A.importText = function (t, n) { importText(t, n); };
  A.backupText = function () { return backupText(); };
  var sealed = null;
  function stamp() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function backupText() {
    A.saveNow();
    var all = index.map(function (e) { return readProject(e.id); }).filter(Boolean), snaps = {};
    all.forEach(function (p) { var s = store.json('snap-' + p.id, null); if (Array.isArray(s) && s.length) snaps[p.id] = s; });
    var shows = SW.SERIES ? SW.SERIES.list() : [];
    return JSON.stringify({ scriptwright: 1, made: Date.now(), projects: all, shows: shows, snaps: snaps });
  }
  function restore(j) {
    var n = 0, showIds = {}, shows = [];
    // A series already on this phone is kept as it is; the one in the backup comes in beside it.
    (Array.isArray(j.shows) ? j.shows : []).forEach(function (raw) {
      if (!SW.SERIES || !raw || typeof raw.id !== 'string') return;
      var sh = SW.SH.tidyShow(JSON.parse(JSON.stringify(raw))), old = sh.id;
      if (!/^[a-z0-9]{1,40}$/.test(sh.id) || SW.SERIES.get(sh.id)) { sh.id = SW.SERIES.newId(); if (!/ \(restored\)$/.test(sh.name)) sh.name = (sh.name + ' (restored)').slice(0, 80); }
      showIds[old] = sh.id;
      shows.push(sh);
    });
    // New ids first, so a setup paid off in another script of the backup still finds it.
    var qs = j.projects.map(function (raw) { var q = C.tidy(raw); if (SW.SH) SW.SH.tidy(q); return q; }), ids = {}, taken = {};
    qs.forEach(function (q) { var old = q.id; if (store.get('p-' + q.id) || taken[q.id]) q.id = newId(); taken[q.id] = 1; ids[old] = q.id; q._old = old; });
    qs.forEach(function (q) {
      var old = q._old;
      delete q._old;
      if (q.show) q.show.id = showIds[q.show.id] || (SW.SERIES && SW.SERIES.get(q.show.id) ? q.show.id : null);
      if (q.show && !q.show.id) q.show = null;
      (q.cb || []).forEach(function (c) { if (c.pay && ids[c.pay.pid]) c.pay.pid = ids[c.pay.pid]; });
      (q.facts || []).forEach(function (f) { if (f.from && ids[f.from.pid]) f.from.pid = ids[f.from.pid]; });
      writeProject(q, 0);
      var sn = j.snaps && Array.isArray(j.snaps[old]) ? j.snaps[old] : null;
      if (sn && !store.get('snap-' + q.id)) store.put('snap-' + q.id, JSON.stringify(sn.slice(0, 40)));
      n++;
    });
    shows.forEach(function (sh) { sh.facts.forEach(function (f) { if (f.from && ids[f.from.pid]) f.from.pid = ids[f.from.pid]; }); SW.SERIES.put(sh); });
    UI.closeSheet();
    UI.toast(n + (n === 1 ? ' script' : ' scripts') + ' restored. Open them from Scripts.');
  }

  // ---------- the page view: the script as printed pages ----------
  function drawPages() {
    var box = document.getElementById('pages');
    box.innerHTML = UI.pages(A.project, A.stats().layout, { titlePage: S.pdfTitle, sceneNumbers: S.pdfSn || !!(A.project.lock && A.project.lock.sc), boldHeadings: S.pdfBold, size: S.page,
      rev: SW.PR && S.revShow !== false ? SW.PR.marks(A.project, ED.peek()) : {}, paper: S.revPaper });
    fitPages();
  }
  function fitPages() {
    var box = document.getElementById('pages'), w = box.clientWidth || scroller.clientWidth;
    var pw = S.page === 'a4' ? 794 : 816;
    var z = Math.min(1.25, (w - 20) / pw) * (A.pz || 1);
    box.style.setProperty('--z', z.toFixed(4));
    var inner = box.firstChild;
    if (inner) inner.classList.toggle('wide', (A.pz || 1) > 1);
  }
  function setView(v) {
    var was = S.view;
    S.view = v; saveS();
    H.classList.toggle('pages', v === 'pages');
    barsKey = '';
    if (v === 'pages') {
      A.typingOff();
      ED.blocks();
      statsCache = null;
      drawPages();
      // Open at the page the caret was on.
      var st = A.stats(), c = ED.caret().i, pg = 1;
      for (var i = c; i >= 0; i--) if (st.layout.start[i] !== undefined) { pg = st.layout.start[i]; break; }
      var el = document.querySelector('#pages .pg[data-n="' + pg + '"]');
      scroller.scrollTop = el ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 60 : 0;
    } else {
      document.getElementById('pages').innerHTML = '';
      if (was === 'pages') setTimeout(function () { ED.reveal(true); }, 30);
    }
    document.getElementById('viewBtn').classList.toggle('on', v === 'pages');
    drawBars();
    indicators();
    A.buzz('seg');
  }
  A.setView = setView;
  A.pz = 1;

  // ---------- every button ----------
  function sheet(name) {
    var f = { scenes: UI.scenes, projects: UI.projects, chars: UI.charList, scratch: UI.scratch, titlepage: UI.titlePage, files: UI.files, look: UI.look, settings: UI.settings, help: UI.help, news: UI.news }[name];
    if (!f) return;
    A.saveNow();
    UI.openSheet(name, f());
    if (name === 'scenes') {
      var q = document.getElementById('sceneQ');
      q.addEventListener('input', function () { document.getElementById('sceneL').innerHTML = UI.sceneList(q.value, A.sceneNo()); });
    }
  }
  function keepWm() { var w = document.getElementById('wm'); if (w) { S.wm = w.value.trim().slice(0, 60); saveS(); } redrawSheet(); }
  A.redrawBars = function () { barsKey = ''; drawBars(); };
  A.redrawSheet = function () { redrawSheet(); };
  function redrawSheet() { var n = UI.sheetName(); if (n) { var f = { look: UI.look, settings: UI.settings, inklist: SW.PEN && SW.PEN.listSheet, chars: UI.charList, scratch: UI.scratch, projects: UI.projects, files: UI.files }[n]; if (f) UI.refreshSheet(f()); } }

  var ACT = {
    close: function () { UI.closeSheet(); UI.closeDrawer(); },
    drawer: function () { A.saveNow(); A.typingOff(); UI.openDrawer(UI.drawer()); },
    scenes: function () { sheet('scenes'); },
    projects: function () { sheet('projects'); },
    chars: function () { sheet('chars'); },
    scratch: function () { sheet('scratch'); },
    titlepage: function () { sheet('titlepage'); },
    files: function () { sheet('files'); },
    look: function () { sheet('look'); },
    settings: function () { sheet('settings'); },
    help: function () { sheet('help'); },
    news: function () { sheet('news'); },
    done: function () { A.typingOff(); },
    undo: function () { if (!ED.undo()) UI.toast('Nothing to undo.'); },
    redo: function () { if (!ED.redo()) UI.toast('Nothing to redo.'); },
    more: function () { ED.focus(); },
    el: function (d) {
      A.buzz('seg');
      if (!typing()) ED.focus();
      if (d.t === 'dual') { var on = ED.toggleDual(); UI.toast(on === false && !curDual() ? (ED.current().t === 'character' || ED.current().t === 'dialogue' || ED.current().t === 'paren' ? 'Dual dialogue off.' : 'Put the caret on the second speaker\'s name first.') : 'Dual dialogue: these two speak at once.'); }
      else ED.setType(d.t);
    },
    sugg: function (d) { ED.replace(d.x); A.buzz('tick'); },
    ext: function (d) {
      var b = ED.current(), x = b.x;
      var re = new RegExp('\\s*' + d.x.replace(/[.()]/g, '\\$&') + '\\s*', 'i');
      if (re.test(x)) x = x.replace(re, ' ').trim();
      else x = x.replace(/\s*\((V\.O\.|O\.S\.|O\.C\.)\)\s*/gi, ' ').trim() + ' ' + d.x;
      ED.replace(x);
      A.buzz('tick');
    },
    jump: function (d) {
      UI.closeSheet();
      if (S.view === 'pages') { var pl = document.querySelector('#pages [data-i="' + d.i + '"]'); if (pl) scroller.scrollTop += pl.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 80; return; }
      var i = Math.min(+d.i, ED.peek().length - 1); ED.go(i, undefined, true); scrollToBlock(i); },
    tray: function () { S.tray = !S.tray; saveS(); drawTray(); A.buzz('lift'); },
    pin: function (d) {
      var p = A.project, k = p.pins.indexOf(d.n);
      if (k >= 0) p.pins.splice(k, 1); else { p.pins.push(d.n); if (!S.tray) { S.tray = true; saveS(); } }
      saveSoon(); drawTray(); A.saveNow();
      if (UI.sheetName() === 'chars') redrawSheet(); else if (UI.sheetName() === 'char') UI.refreshSheet(UI.charEdit(d.n));
      UI.toast(k >= 0 ? 'Unpinned.' : 'Pinned to the tray.');
    },
    charopen: function (d) { UI.openSheet('char', UI.charEdit(d.n)); },
    charnew: function () { UI.openSheet('char', UI.charEdit('')); },
    charsave: function (d) {
      var p = A.project, n = d.n, vals = {};
      document.querySelectorAll('#sheet [data-cf]').forEach(function (f) { vals[f.getAttribute('data-cf')] = f.value.trim(); });
      if (!n) { n = C.name(vals.name || ''); if (!n) { UI.toast('Give them a name first.'); return; } }
      delete vals.name;
      p.chars[n] = vals;
      if (SW.SERIES) SW.SERIES.charSaved(n, vals);
      saveSoon(); A.saveNow(); drawTray();
      UI.toast('Saved ' + n + '.');
      sheet('chars');
    },
    jotadd: function () {
      var t = document.getElementById('jot'), x = t.value.trim();
      if (!x) { t.focus(); return; }
      A.project.scratch.push({ id: C.uid('j'), x: x, at: Date.now() });
      saveSoon(); A.saveNow();
      UI.refreshSheet(UI.scratch());
      A.buzz('confirm');
    },
    jotuse: function (d) {
      var p = A.project, j = p.scratch.filter(function (s) { return s.id === d.id; })[0];
      if (!j) return;
      UI.closeSheet();
      ED.insert(C.fromJot(j.x), false);
      p.scratch = p.scratch.filter(function (s) { return s.id !== d.id; });
      saveSoon();
      setTimeout(function () { ED.reveal(true); }, 50);
      UI.toast('Added to the script. Undo takes it back out.');
    },
    jotdel: function (d) { A.project.scratch = A.project.scratch.filter(function (s) { return s.id !== d.id; }); saveSoon(); UI.refreshSheet(UI.scratch()); },
    tpsave: function () {
      var p = A.project;
      document.querySelectorAll('#sheet [data-tp]').forEach(function (f) { p.tp[f.getAttribute('data-tp')] = f.value.trim(); });
      if (p.tp.title) p.title = p.tp.title.split('\n')[0].slice(0, 80);
      dirty = true; A.saveNow(); UI.closeSheet(); UI.toast('Title page saved.'); indicators();
    },
    pdfsave: function () { pdf(false); },
    pdfshare: function () { pdf(true); },
    fdxsave: function () { A.saveNow(); saveFile(safeName(A.project.title) + '.fdx', 'application/xml', SW.FDX.write(A.project)); },
    fdxshare: function () { A.saveNow(); shareBytes(safeName(A.project.title) + '.fdx', 'application/xml', utf8(SW.FDX.write(A.project))); },
    fountshare: function () { A.saveNow(); shareBytes(safeName(A.project.title) + '.fountain', 'text/plain', utf8(SW.F.write(A.project))); },
    pdfTitle: function () { S.pdfTitle = !S.pdfTitle; saveS(); keepWm(); },
    pdfSn: function () { S.pdfSn = !S.pdfSn; saveS(); keepWm(); },
    pdfBold: function () { S.pdfBold = !S.pdfBold; saveS(); keepWm(); },
    pdfOnlyRev: function () { S.pdfOnlyRev = !S.pdfOnlyRev; saveS(); keepWm(); },
    wmMode: function (d) { S.wmMode = d.v; saveS(); keepWm(); A.buzz('seg'); },
    pageview: function () { UI.closeDrawer(); setView(S.view === 'pages' ? 'flow' : 'pages'); },
    view: function () { setView(S.view === 'pages' ? 'flow' : 'pages'); },
    write: function () { setView('flow'); },
    zoom: function () {
      // Fit the width, then one and a half, then twice as large; the page keeps its place.
      var before = scroller.scrollTop / Math.max(1, scroller.scrollHeight);
      A.pz = A.pz === 1.5 ? 2 : A.pz === 2 ? 1 : 1.5;
      fitPages();
      scroller.scrollTop = before * scroller.scrollHeight;
      barsKey = ''; drawBars();
      A.buzz('seg');
    },
    pgline: function (d) { setView('flow'); var i = +d.i; ED.go(i, 0, true); scrollToBlock(i); },
    exportf: function () { A.saveNow(); saveFile(safeName(A.project.title) + '.fountain', 'text/plain', SW.F.write(A.project)); },
    sharef: function () {
      A.saveNow();
      var t = SW.F.write(A.project);
      if (N && N.share) N.share(t);
      else if (navigator.share) navigator.share({ text: t }).catch(function () {});
      else UI.toast('Sharing needs the phone app.');
    },
    importf: function () { openFile(importText); },
    backup: function () { saveFile('Scripts ' + stamp() + '.scriptwright', 'application/octet-stream', backupText()); },
    backlock: function () {
      if (!SW.VAULT || !SW.VAULT.can()) { UI.toast('This phone cannot lock files.'); return; }
      UI.openSheet('backlock', UI.backLock());
    },
    backlockgo: function (d, btn) {
      var a = (document.getElementById('bk1') || {}).value || '', b = (document.getElementById('bk2') || {}).value || '';
      if (a.length < 8) { UI.toast('Use at least 8 characters. A few words together is easy to remember and hard to guess.'); return; }
      if (a !== b) { UI.toast('The two passwords are not the same.'); return; }
      if (btn) { btn.disabled = true; btn.textContent = 'Locking…'; }
      SW.VAULT.seal(backupText(), a).then(function (t) {
        UI.closeSheet();
        saveFile('Scripts ' + stamp() + ' locked.scriptwright', 'application/octet-stream', t);
      }, function (e) { SW.err(e); UI.toast('This phone could not lock the backup.'); if (btn) { btn.disabled = false; btn.textContent = 'Lock and save'; } });
    },
    unsealgo: function (d, btn) {
      var pw = (document.getElementById('bkpw') || {}).value || '';
      if (!sealed || !pw) return;
      if (btn) { btn.disabled = true; btn.textContent = 'Opening…'; }
      SW.VAULT.open(sealed, pw).then(function (plain) { sealed = null; importText(plain); }, function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Open it'; }
        UI.toast(e && e.message === 'wrong' ? 'That password does not open it.' : 'That file could not be read.');
        A.buzz('reject');
      });
    },
    restore: function () { openFile(importText); },
    newproj: function () {
      A.saveNow();
      var n = index.length + 1, title = 'Untitled ' + n;
      var p = makeProject(title, [C.block('transition', 'FADE IN:'), C.block('scene', '')]);
      A.open(p.id);
      UI.closeSheet();
      setTimeout(function () { ED.go(1, 0); }, 60);
    },
    openproj: function (d) { if (A.open(d.id)) { UI.closeSheet(); UI.toast('Opened ' + A.project.title + '.'); } },
    projmenu: function (d) { var e = index.filter(function (x) { return x.id === d.id; })[0]; if (e) UI.openSheet('projmenu', UI.projMenu(e)); },
    projrename: function (d) {
      var v = document.getElementById('projName').value.trim().slice(0, 80);
      if (!v) return;
      var p = d.id === A.project.id ? A.project : readProject(d.id);
      if (!p) return;
      if (p.tp.title === p.title || !p.tp.title) p.tp.title = v;
      p.title = v;
      if (p === A.project) { dirty = true; A.saveNow(); indicators(); } else writeProject(p);
      sheet('projects');
    },
    projdup: function (d) {
      var p = d.id === A.project.id ? (A.saveNow(), A.project) : readProject(d.id);
      if (!p) return;
      var copy = JSON.parse(JSON.stringify(p));
      copy.id = newId(); copy.title = p.title + ' (copy)'; copy.made = Date.now(); copy.show = null;
      writeProject(copy, 0);
      sheet('projects');
      UI.toast('Made a copy.');
    },
    projdel: function (d, btn) {
      var e = index.filter(function (x) { return x.id === d.id; })[0];
      if (!e) return;
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Delete ' + e.title + '?', 'It goes from this phone for good. A backup or an exported file keeps a copy.', 'projdel', 'Delete it', e.id)); return; }
      store.del('p-' + e.id);
      index = index.filter(function (x) { return x.id !== e.id; });
      saveIndex();
      if (A.project.id === e.id) {
        A.project = null;
        if (index.length) A.open(A.index()[0].id);
        else { var p = makeProject('Untitled 1', [C.block('transition', 'FADE IN:'), C.block('scene', '')]); A.open(p.id); }
      }
      sheet('projects');
      UI.toast('Deleted.');
    },
    theme: function (d) { S.theme = d.v; saveS(); applyLook(); redrawSheet(); A.buzz('seg'); },
    size: function (d) { S.size = +d.v; saveS(); applyLook(); decorateSoon(); redrawSheet(); A.buzz('seg'); },
    pagesize: function (d) { S.page = d.v; saveS(); decorate(false); redrawSheet(); A.buzz('seg'); },
    fade: function () { S.fade = !S.fade; saveS(); applyLook(); fade(); redrawSheet(); },
    typewriter: function () { S.typewriter = !S.typewriter; saveS(); applyLook(); redrawSheet(); },
    marks: function () { S.marks = !S.marks; saveS(); applyLook(); decorateSoon(); redrawSheet(); },
    sn: function () { S.sn = !S.sn; saveS(); applyLook(); redrawSheet(); },
    contd: function () { S.contd = !S.contd; saveS(); decorate(false); redrawSheet(); },
    buzz: function () { S.buzz = !S.buzz; saveS(); redrawSheet(); A.buzz('confirm'); },
    lefty: function () { S.lefty = !S.lefty; saveS(); applyLook(); placePill(); redrawSheet(); },
    errshare: function () { var t = errs.map(function (e) { return new Date(e.at).toISOString() + ' ' + e.s; }).join('\n\n'); if (N && N.share) N.share('Scriptwright build ' + A.BUILD + ' problems\n\n' + t); else UI.toast(t.slice(0, 200)); },
    errclear: function () { errs = []; store.put('errors', '[]'); redrawSheet(); }
  };
  A.ACT = ACT;
  if (SW.SERIES) Object.keys(SW.SERIES.ACT).forEach(function (k) { if (!ACT[k]) ACT[k] = SW.SERIES.ACT[k]; });
  if (SW.STUDIO) Object.keys(SW.STUDIO.ACT).forEach(function (k) { if (!ACT[k]) ACT[k] = SW.STUDIO.ACT[k]; });
  if (SW.PEN) Object.keys(SW.PEN.ACT).forEach(function (k) { if (!ACT[k]) ACT[k] = SW.PEN.ACT[k]; });
  if (SW.BOARD) Object.keys(SW.BOARD.ACT).forEach(function (k) { if (!ACT[k]) ACT[k] = SW.BOARD.ACT[k]; });
  /** Puts the caret at block i in the flowing script and scrolls there (from the Structure screen). */
  A.goBlock = function (i) { i = Math.min(+i, ED.peek().length - 1); ED.go(i, undefined, true); setTimeout(function () { scrollToBlock(i); }, 30); };

  function scrollToBlock(i) {
    var el = ED.el(i);
    if (!el) return;
    var sr = scroller.getBoundingClientRect(), r = el.getBoundingClientRect();
    scroller.scrollTop += r.top - sr.top - 70;
  }

  function placePill() {
    var row = document.getElementById('pillRow'), fabs = row.querySelectorAll('.fab');
    fabs[0].setAttribute('data-act', S.lefty ? 'scenes' : 'drawer');
    fabs[0].innerHTML = UI.icon(S.lefty ? 'list' : 'menu');
    fabs[1].setAttribute('data-act', S.lefty ? 'drawer' : 'scenes');
    fabs[1].innerHTML = UI.icon(S.lefty ? 'menu' : 'list');
  }

  // Taps: one listener for every [data-act]. Buttons marked data-keep never take the focus from the page,
  // so the keyboard stays up while you change elements.
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('[data-keep]');
    if (b && typing()) e.preventDefault();
  });
  var swiped = false;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    if (swiped) { swiped = false; return; }
    var act = b.getAttribute('data-act'), f = ACT[act];
    if (!f) return;
    e.preventDefault();
    var d = {};
    Array.prototype.forEach.call(b.attributes, function (a) { if (a.name.indexOf('data-') === 0 && a.name !== 'data-act') d[a.name.slice(5)] = a.value; });
    try { f(d, b); } catch (err) { SW.err(err); UI.toast('Something went wrong there. It has been noted in Settings.'); }
  });

  // Swipe the pill or ribbon sideways to step through elements.
  function swipeable(el) {
    var x0 = null, y0 = 0, moved = false;
    el.addEventListener('pointerdown', function (e) { x0 = e.clientX; y0 = e.clientY; moved = false; });
    el.addEventListener('pointermove', function (e) {
      if (x0 === null || moved) return;
      var dx = e.clientX - x0;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(e.clientY - y0) * 1.5) {
        moved = true; swiped = true;
        setTimeout(function () { swiped = false; }, 400);
        if (!typing()) ED.focus();
        ED.cycle(dx < 0 ? 1 : -1);
        A.buzz('seg');
        el.style.setProperty('--nx', (dx < 0 ? 14 : -14) + 'px');
        el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge');
      }
    });
    el.addEventListener('pointerup', function () { x0 = null; });
    el.addEventListener('pointercancel', function () { x0 = null; });
  }

  // Back (the phone's back gesture): close what is open; answers 'true' when something was closed.
  A.back = function () {
    if (UI.closeSheet()) return 'true';
    if (UI.closeDrawer()) return 'true';
    if (SW.BOARD && SW.BOARD.close()) return 'true';
    if (SW.PEN && SW.PEN.on()) { SW.PEN.toggle(false); return 'true'; }
    if (SW.STUDIO && SW.STUDIO.reading()) { SW.STUDIO.readStop(); return 'true'; }
    if (S.tray) { ACT.tray(); return 'true'; }
    if (typing()) { A.typingOff(); return 'true'; }
    A.saveNow();
    return 'false';
  };
  SW.back = A.back;
  A.leaving = function () { A.saveNow(); if (SW.STUDIO) SW.STUDIO.closing(); };
  A.opened = function () {
    applyLook();
    var o = N && N.takeOpen ? String(N.takeOpen() || '') : '';
    if (o === 'capture') { sheet('scratch'); setTimeout(function () { var j = document.getElementById('jot'); if (j) j.focus(); }, 350); }
  };

  // ---------- start ----------
  function start() {
    errs = store.json('errors', []);
    if (!Array.isArray(errs)) errs = [];
    (window.__errs || []).forEach(function (m) { SW.err(m); });
    applyLook();
    placePill();
    document.querySelectorAll('[data-act="undo"]').forEach(function (b) { b.innerHTML = UI.icon('undo'); });
    document.querySelectorAll('[data-act="redo"]').forEach(function (b) { b.innerHTML = UI.icon('redo'); });
    document.querySelector('#tools [data-act="scenes"]').innerHTML = UI.icon('list');
    document.querySelector('#tools [data-act="done"]').innerHTML = UI.icon('down');
    document.getElementById('trayBtn').innerHTML = UI.icon('pin');
    document.getElementById('lookBtn').innerHTML = UI.icon('look');
    document.getElementById('viewBtn').innerHTML = UI.icon('page');
    document.getElementById('inkBtn').innerHTML = UI.icon('pen');
    document.querySelector('#tools [data-act="takes"]').innerHTML = UI.icon('layers');
    document.querySelector('#tools [data-act="voice"]').innerHTML = UI.icon('mic');
    UI.dragClose();
    if (SW.BOARD) SW.BOARD.initDrag();
    document.getElementById('stBack').innerHTML = UI.icon('close');
    document.getElementById('stAdd').innerHTML = UI.icon('plus');
    swipeable(document.getElementById('pill'));
    swipeable(document.getElementById('ribbon'));

    var root = document.getElementById('script');
    ED.mount(root);
    if (SW.PEN) SW.PEN.mount();
    ED.on('change', function () { statsCache = null; saveSoon(); decorateSoon(); barsKey = ''; if (SW.BOARD) SW.BOARD.soon(); });
    ED.on('caret', function () { onCaret(); });
    root.addEventListener('focus', function () { setTyping(); setTimeout(function () { A.revealer(); }, 260); });
    root.addEventListener('blur', function () { setTimeout(setTyping, 0); });
    window.addEventListener('resize', function () { barsKey = ''; setTimeout(function () { drawBars(); if (typing()) A.revealer(); decorateSoon(); drawTray(); if (S.view === 'pages') fitPages(); }, 120); });
    // Typewriter mode shows the top bar again when you stop typing for a moment.
    var idleT = 0;
    root.addEventListener('input', function () { H.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(function () { H.classList.add('idle'); }, 2500); });
    document.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'j' || e.key === 'J')) { e.preventDefault(); sheet('scenes'); }
      else if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); dirty = true; A.saveNow(); UI.toast('Saved.'); }
      else if (e.key === 'Escape') { A.back(); }
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) A.saveNow(); else applyLook(); });
    window.addEventListener('pagehide', A.saveNow);

    // The first time: a sample script to look at, and its title page.
    if (!index.length) {
      var r = SW.F.parse(SW.SAMPLE);
      var p = makeProject(r.tp.title || 'The Departure', r.blocks, r.tp);
      p.chars = {
        HELENA: { role: 'Protagonist', age: '32', job: 'Architect', goal: 'Find out what her father\'s numbers mean', conflict: 'Marc wants her to let it go', voice: 'Short, careful, never says the thing directly' },
        MARC: { role: 'Ally', age: '34', job: 'Pilot\'s mechanic', goal: 'Get Helena on that plane', conflict: 'He knows more than he says', voice: 'Jokes when nervous' }
      };
      p.pins = ['HELENA'];
      writeProject(p, 1);
      S.last = p.id;
    }
    var lastId = S.last && index.some(function (e) { return e.id === S.last; }) ? S.last : A.index()[0].id;
    if (!A.open(lastId)) {
      var q = makeProject('Untitled 1', [C.block('transition', 'FADE IN:'), C.block('scene', '')]);
      A.open(q.id);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { decorate(false); });
    if (S.seen !== SW.NEWS.id) {
      S.seen = SW.NEWS.id; saveS();
      setTimeout(function () { sheet('news'); }, 500);
    }
    if (S.view === 'pages') setView('pages');
    A.opened();
    A.ready = true;
  }
  start();
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
