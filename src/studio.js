// Production, on screen: revisions, locks, snapshots and comparing them, takes, voice typing, the table read, the
// scene stopwatch, and the analytics. The numbers come from prod.js; this file draws them and listens.
(function (SW) {
  'use strict';
  var C = SW.C, PR = SW.PR, UI = SW.UI, ED = SW.ED, ST = SW.ST, INK = SW.INK, store = SW.store;
  var STU = SW.STUDIO = {};
  var esc = UI.esc, H = document.documentElement;
  function A() { return SW.APP; }
  function S() { return SW.APP.S; }
  function P() { return SW.APP.project; }
  function N() { return window.Native; }
  function setAll(list, kind) { ED.setAll(list, kind); A().touch(); A().refresh(); }
  function when(t) { return UI.when(t); }
  function tog(act, on, t1, t2) { return '<button class="tog" data-act="' + act + '"><div class="grow"><div class="t1">' + t1 + '</div>' + (t2 ? '<div class="t2">' + t2 + '</div>' : '') + '</div><span class="sw' + (on ? ' on' : '') + '"></span></button>'; }
  function sceneHere() { var st = A().stats(), k = C.sceneOf(st.scenes, ED.caret().i); return k >= 0 ? st.scenes[k] : st.scenes[0] || null; }

  // ---------- revisions ----------
  STU.revSheet = function () {
    var p = P(), r = p.rev, bl = ED.peek(), marks = PR.marks(p, bl), n = Object.keys(PR.changed(p, bl)).length, all = Object.keys(marks).length;
    var sw = function (lv) { return '<span class="rsw" style="background:' + PR.COLORS[lv][2] + ';border-color:' + PR.COLORS[lv][3] + '"></span>'; };
    var next = PR.nextLevel(p);
    return UI.head('Revisions', r.on ? 'Marking every change in ' + PR.colorName(r.lv) : 'Not marking changes') +
      (r.on ? '<div class="card revCard">' + sw(r.lv) + '<div class="grow"><div class="t1">' + PR.colorName(r.lv) + ' revision</div><div class="t2">' + n + (n === 1 ? ' line' : ' lines') + ' changed since ' + esc(when(r.at)) + '. Each gets an asterisk in the margin and on the page.</div></div></div>' +
        '<div class="actions"><button class="btn primary" data-act="revfinish">Finish the ' + PR.colorName(r.lv) + ' revision</button></div>' +
        '<p class="muted">Finishing keeps the marks. The next revision marks its own changes in the next colour.</p>'
        : '<div class="sect"><span class="lbl">Next colour</span><div class="chipRow">' + PR.COLORS.slice(1).map(function (c, k) {
          return '<button class="chip rchip' + (k + 1 === next ? ' on' : '') + '" data-act="revpick" data-v="' + (k + 1) + '">' + sw(k + 1) + esc(c[1]) + '</button>';
        }).join('') + '</div></div>' +
        '<div class="actions"><button class="btn primary" data-act="revstart" data-v="' + next + '" id="revGo">Start the ' + PR.colorName(next) + ' revision</button></div>' +
        '<p class="muted">From then on every line you change, add or cut is marked with an asterisk. A snapshot of the script as it is now is kept first.</p>') +
      '<div class="sect"><span class="lbl">On screen</span>' +
      tog('revShow', S().revShow !== false, 'Show revision marks', all ? all + (all === 1 ? ' marked line' : ' marked lines') + ' in this script' : 'None yet') +
      tog('revPaper', !!S().revPaper, 'Revision colours in page view', 'Each revised page on its colour of paper') + '</div>' +
      (r.hist.length ? '<div class="sect"><span class="lbl">This script\'s revisions</span>' + r.hist.slice().reverse().map(function (h) {
        return '<div class="row">' + sw(h.lv) + '<div class="grow"><div class="t1">' + PR.colorName(h.lv) + '</div><div class="t2">Started ' + esc(when(h.at)) + '</div></div></div>';
      }).join('') + '</div>' : '') +
      '<div class="actions"><button class="btn" data-act="lock">Locks and A-pages</button>' + (all || r.hist.length ? '<button class="btn danger" data-act="revclear">Clear all marks</button>' : '') + '</div>';
  };

  // ---------- locks ----------
  STU.lockSheet = function () {
    var p = P(), st = A().stats(), aSc = st.scenes.filter(function (s) { return /[A-Z]/.test(s.n); }).length, aPg = st.layout.pages.filter(function (g) { return /[A-Z]$/.test(g.lb); }).length;
    return UI.head('Locks', 'For production drafts: numbers that never move.') +
      tog('locksc', p.lock.sc, 'Lock scene numbers', p.lock.sc ? 'New scenes get letters (4A between 4 and 5).' + (aSc ? ' ' + aSc + (aSc === 1 ? ' scene has' : ' scenes have') + ' one now.' : '') : 'Every scene keeps the number it has now, printed both sides of the heading') +
      tog('lockpg', !!p.lock.pages, 'Lock pages', p.lock.pages ? 'Each page starts where it did. What no longer fits goes on A-pages (12A).' + (aPg ? ' ' + aPg + (aPg === 1 ? ' A-page' : ' A-pages') + ' now.' : '') : 'Pages keep their numbers when you add or cut; extra pages become 12A, 12B') +
      '<p class="muted" style="margin-top:12px">To take a scene out without renumbering, open its card in Structure and tap Omit: the heading stays as OMITTED with its number.</p>';
  };

  // ---------- snapshots ----------
  function snaps() { var s = store.json('snap-' + P().id, []); return Array.isArray(s) ? s : []; }
  function saveSnaps(list) { store.put('snap-' + P().id, JSON.stringify(list.slice(0, 40))); }
  /** Keeps a copy of the script as it is now. */
  STU.snap = function (name) {
    var p = P(), bl = ED.blocks(), st = A().stats();
    var list = snaps();
    list.unshift({ id: C.uid('s'), name: name || 'Snapshot', at: Date.now(), blocks: bl, tp: p.tp, words: st.words, pages: st.pages });
    saveSnaps(list);
    return list[0];
  };
  STU.snapSheet = function () {
    var list = snaps();
    return UI.head('Snapshots', 'Copies of this script to come back to. Kept on this phone with the script.') +
      '<div class="row" style="border:0"><input class="search" id="snapName" style="margin:0;flex:1" placeholder="Name it: Draft 2, before notes" maxlength="60"><button class="btn primary" data-act="snapsave">Keep</button></div>' +
      (list.length ? list.map(function (s) {
        return '<div class="row"><div class="grow"><div class="t1">' + esc(s.name) + '</div><div class="t2">' + esc(when(s.at)) + ' · ' + s.pages + (s.pages === 1 ? ' page' : ' pages') + ' · ' + (s.words || 0).toLocaleString() + ' words</div></div>' +
          '<button class="btn small" data-act="snapcmp" data-id="' + s.id + '">Compare</button><button class="ib" data-act="snapmenu" data-id="' + s.id + '" aria-label="More">' + UI.icon('more') + '</button></div>';
      }).join('') : '<p class="muted">No snapshots yet. One is kept by itself before a revision starts and before a snapshot is put back.</p>');
  };
  function snapBy(id) { return snaps().filter(function (s) { return s.id === id; })[0]; }
  STU.snapMenu = function (id) {
    var s = snapBy(id);
    if (!s) return UI.head('Snapshot', 'It is gone.');
    return UI.head(s.name, esc(when(s.at))) +
      '<button class="row" data-act="snapcmp" data-id="' + id + '">' + UI.icon('copy') + '<div class="grow"><div class="t1">Compare with now</div><div class="t2">Lines added, cut and changed since</div></div></button>' +
      '<button class="row" data-act="snaprestore" data-id="' + id + '">' + UI.icon('undo') + '<div class="grow"><div class="t1">Put it back</div><div class="t2">The script becomes this snapshot. Now is kept as a snapshot first; Undo works too.</div></div></button>' +
      '<button class="row" data-act="snapnew" data-id="' + id + '">' + UI.icon('book') + '<div class="grow"><div class="t1">Open as a new script</div><div class="t2">A separate copy; this script stays as it is</div></div></button>' +
      '<button class="row" data-act="snapdel" data-id="' + id + '">' + UI.icon('trash') + '<div class="grow"><div class="t1">Delete</div></div></button>' +
      '<div class="actions"><button class="btn" data-act="snaps">Back</button></div>';
  };
  STU.cmpSheet = function (id) {
    var s = snapBy(id);
    if (!s) return UI.head('Compare', 'That snapshot is gone.');
    var d = PR.diff(s.blocks, ED.blocks()), sm = PR.diffSummary(d), out = [], scene = '', shown = 0, ctx = '';
    d.forEach(function (x) {
      var b = x.b || x.a;
      if (b.t === 'scene') { scene = b.x.toUpperCase() || 'UNTITLED SCENE'; ctx = ''; }
      if (x.op === 'same') return;
      if (shown > 400) return;
      if (scene !== ctx) { out.push('<div class="cmpH">' + esc(scene || 'Before the first scene') + '</div>'); ctx = scene; }
      shown++;
      var lbl = '<span class="cmpT">' + C.SHORT[b.t] + '</span>';
      if (x.op === 'edit') out.push('<div class="cmpL del">' + lbl + esc(x.a.x) + '</div><div class="cmpL add">' + lbl + esc(x.b.x) + '</div>');
      else out.push('<div class="cmpL ' + x.op + '">' + lbl + esc(b.x || '(empty line)') + '</div>');
    });
    var wd = sm.words;
    return UI.head('Compared with ' + s.name, esc(when(s.at)) + ' → now') +
      '<div class="tiles"><div class="tile"><b>' + sm.add + '</b><span>added</span></div><div class="tile"><b>' + sm.del + '</b><span>cut</span></div><div class="tile"><b>' + sm.edit + '</b><span>changed</span></div><div class="tile"><b>' + (wd > 0 ? '+' : '') + wd.toLocaleString() + '</b><span>words</span></div></div>' +
      (out.length ? '<div class="cmp">' + out.join('') + (shown > 400 ? '<p class="muted">And more.</p>' : '') + '</div>' : '<p class="muted">No differences.</p>') +
      '<div class="actions"><button class="btn" data-act="snapmenu" data-id="' + id + '">Back</button></div>';
  };

  // ---------- takes ----------
  STU.takesSheet = function () {
    var c = ED.caret(), b = ED.peek()[c.i];
    if (!b) return UI.head('Takes', '');
    var list = P().takes[b.id] || [];
    return UI.head('Takes for this line', C.LABEL[b.t] + '. Other versions of the line, to try one and keep the rest.') +
      '<div class="take now"><span class="lbl">In the script</span><div class="tx">' + esc(b.x || '(empty)') + '</div></div>' +
      list.map(function (t, k) {
        return '<div class="take"><span class="lbl">Take ' + (k + 1) + ' · ' + esc(when(t.at)) + '</span><div class="tx">' + esc(t.x) + '</div>' +
          '<div class="actions" style="margin-top:6px"><button class="btn small primary" data-act="takeuse" data-v="' + k + '">Use this one</button><button class="btn small danger" data-act="takedel" data-v="' + k + '">Remove</button></div></div>';
      }).join('') +
      '<div class="actions"><button class="btn primary" data-act="takesave">' + UI.icon('plus') + 'Keep this as a take</button><button class="btn" data-act="close">Done</button></div>' +
      '<p class="muted">Keep this as a take: the line stays as it is, with a copy put aside. Write the next version over it, and switch between them here. A small number beside a line shows it has takes.</p>';
  };

  // ---------- voice typing ----------
  var V = { on: false, rec: null, partial: '' };
  STU.voiceSheet = function () {
    var can = !!(N() && N().listen) || !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    return UI.head('Voice typing', can ? 'Tap the microphone and talk. Your words are written below; check them, then put them in the script.' : 'Voice typing needs the phone app. On a computer, use the keyboard\'s own dictation.') +
      '<div class="mic"><button class="micB' + (V.on ? ' on' : '') + '" data-act="voicego" aria-label="Listen"' + (can ? '' : ' disabled') + '>' + UI.icon('mic') + '</button><div id="vPart" class="vPart">' + (V.on ? 'Listening…' : can ? 'Tap to talk' : '') + '</div></div>' +
      '<textarea id="hand" class="hand" rows="6" placeholder="What you say appears here."></textarea>' +
      '<div id="handPrev" class="handPrev"></div>' +
      '<div class="actions"><button class="btn primary" data-act="handgo">Put it in the script</button><button class="btn" data-act="voiceclear">Clear</button></div>' +
      '<div class="help" style="margin-top:10px"><p class="muted" style="margin:0"><b>Say</b>: "new scene interior kitchen night" · "Helena says we go now period" · "parenthetical quietly" (or "parenthetical … end parenthetical") · "new action" · "cut to" · "new line" · "comma", "period", "question mark".' +
      ' The phone does the listening: with its offline speech pack installed (in the phone\'s settings, under Google voice typing or Samsung voice input), nothing leaves the phone.</p></div>';
  };
  function vAppend(text) {
    var t = document.getElementById('hand');
    if (!t || !text) return;
    var add = PR.spoken(text);
    t.value = (t.value ? t.value.replace(/\s+$/, '') + (/\n$/.test(t.value) ? '' : '\n') : '') + add;
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function vPart(s) { var e = document.getElementById('vPart'); if (e) e.textContent = s; }
  function vState(on) { V.on = on; var b = document.querySelector('#sheet .micB'); if (b) b.classList.toggle('on', on); if (!on) vPart('Tap to talk'); }
  /** Called by the phone app as it hears. */
  SW.VOICE = {
    partial: function (s) { vPart(s || 'Listening…'); },
    final: function (s) { vAppend(String(s || '')); vPart('Listening…'); },
    end: function () { vState(false); },
    err: function (msg) { vState(false); UI.toast(String(msg || 'The phone could not listen just now.')); },
    perm: function (ok) { if (ok) STU.ACT.voicego(); else UI.toast('Voice typing needs the microphone. You can allow it in the phone\'s settings for Scriptwright.'); }
  };
  function listen() {
    var n = N();
    if (n && n.listen) {
      if (n.micAllowed && n.micAllowed() !== 'yes') { n.askMic(); return; }
      var r = String(n.listen(navigator.language || 'en-US'));
      if (r !== 'ok') { UI.toast(r === 'none' ? 'This phone has no speech recognition set up. Install Google voice typing or Samsung voice input.' : 'The phone could not start listening.'); return; }
      vState(true); vPart('Listening…');
      return;
    }
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return;
    var rec = V.rec = new R();
    rec.lang = navigator.language || 'en-US'; rec.continuous = true; rec.interimResults = true;
    rec.onresult = function (e) {
      var part = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) SW.VOICE.final(e.results[i][0].transcript); else part += e.results[i][0].transcript; }
      if (part) SW.VOICE.partial(part);
    };
    rec.onend = function () { SW.VOICE.end(); };
    rec.onerror = function (e) { SW.VOICE.err(e.error === 'not-allowed' ? 'The microphone is not allowed.' : 'Listening stopped.'); };
    rec.start(); vState(true); vPart('Listening…');
  }
  function stopListen() { var n = N(); if (n && n.stopListen) n.stopListen(); if (V.rec) { try { V.rec.stop(); } catch (e) { /* done */ } V.rec = null; } vState(false); }
  STU.stopListen = stopListen;

  // ---------- the table read ----------
  var R = { on: false, playing: false, q: [], k: 0, id: 0, t: 0, scene: '', sceneT: 0, sceneWhole: false, voices: null, timer: 0 };
  STU.reading = function () { return R.on; };
  /** The voices the phone has: [{ id, name, lang }]. */
  function voices() {
    if (R.voices) return R.voices;
    var n = N(), out = [];
    try { if (n && n.voices) out = JSON.parse(n.voices() || '[]'); } catch (e) { out = []; }
    if (!out.length && window.speechSynthesis) out = speechSynthesis.getVoices().map(function (v) { return { id: v.voiceURI, name: v.name, lang: v.lang }; });
    var lang = (navigator.language || 'en').slice(0, 2);
    out.sort(function (a, b) { return (b.lang.indexOf(lang) === 0) - (a.lang.indexOf(lang) === 0) || (a.name < b.name ? -1 : 1); });
    if (out.length) R.voices = out;
    return out;
  }
  var PITCH = [1, 0.85, 1.15, 0.92, 1.08, 0.78, 1.22];
  /** Each speaking character's voice, made up the first time: voices in turn and a different pitch each. */
  function cast() {
    var p = P(), st = A().stats(), vs = voices(), names = Object.keys(st.talk).sort(function (a, b) { return st.talk[b] - st.talk[a]; });
    if (!p.cast['']) p.cast[''] = { v: vs[0] ? vs[0].id : '', pitch: 1, on: true };
    names.forEach(function (n, k) {
      if (!p.cast[n]) p.cast[n] = { v: vs.length ? vs[(k + 1) % vs.length].id : '', pitch: PITCH[(k + 1) % PITCH.length] };
    });
    return names;
  }
  STU.readSheet = function () {
    var p = P(), names = cast(), vs = voices();
    var sel = function (who) {
      var c = p.cast[who] || {};
      return '<select data-cast="' + esc(who) + '" class="vsel">' + (vs.length ? vs.map(function (v) { return '<option value="' + esc(v.id) + '"' + (v.id === c.v ? ' selected' : '') + '>' + esc(v.name) + (v.lang ? ' · ' + esc(v.lang) : '') + '</option>'; }).join('') : '<option>The phone\'s voice</option>') + '</select>';
    };
    var pitch = function (who) {
      var c = p.cast[who] || {}, v = c.pitch || 1;
      return '<div class="seg small">' + [[0.8, 'Low'], [1, 'Mid'], [1.2, 'High']].map(function (o) {
        return '<button data-act="castpitch" data-n="' + esc(who) + '" data-v="' + o[0] + '" class="' + (Math.abs(v - o[0]) < 0.11 ? 'on' : '') + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    };
    var row = function (who, label) {
      return '<div class="castR"><div class="castN">' + label + '<button class="ib" data-act="castplay" data-n="' + esc(who) + '" aria-label="Hear it">' + UI.icon('play') + '</button></div>' + sel(who) + pitch(who) + '</div>';
    };
    return UI.head('Table read', 'The phone reads the script aloud, a voice for each character. The line being read lights up.') +
      '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="readgo" data-v="here">' + UI.icon('play') + 'From this scene</button><button class="btn" data-act="readgo" data-v="top">From the top</button></div>' +
      '<div class="sect"><span class="lbl">Speed</span>' + '<div class="seg">' + [[0.8, 'Slow'], [1, 'Normal'], [1.25, 'Brisk'], [1.6, 'Fast']].map(function (o) {
        return '<button data-act="readrate" data-v="' + o[0] + '" class="' + (S().readRate == o[0] ? 'on' : '') + '">' + o[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="sect"><span class="lbl">Read aloud</span>' + tog('readHead', S().readHead !== false, 'Scene headings and action', 'By the narrator') + tog('readParen', !!S().readParen, 'Parentheticals', 'Also by the narrator') + '</div>' +
      '<div class="sect"><span class="lbl">The cast</span>' + row('', 'Narrator') + names.map(function (n) { return row(n, esc(n)); }).join('') +
      (names.length ? '' : '<p class="muted">Nobody speaks yet.</p>') + '</div>' +
      (vs.length ? '' : '<p class="muted">No voices found. On the phone, the voices come from its text-to-speech settings (Samsung or Google); the reading still runs here, silently, so you can time it.</p>') +
      '<p class="muted">Each scene read from its heading to the end is timed and kept with the scene (see the stopwatch).</p>';
  };
  function buildQueue(from) {
    var bl = ED.peek(), q = [], who = '', st = A().stats();
    for (var i = from; i < bl.length; i++) {
      var b = bl[i], x = C.printed(b, false).trim();
      if (!x || !C.PRINTED[b.t]) continue;
      if (b.t === 'character') { who = C.name(b.x); continue; }
      if (b.t === 'dialogue') q.push({ i: i, text: x, who: who });
      else if (b.t === 'paren') { if (S().readParen) q.push({ i: i, text: x.replace(/[()]/g, ''), who: '' }); }
      else if (S().readHead !== false) q.push({ i: i, text: b.t === 'scene' ? sceneWords(x) : x, who: '' });
      if (b.t !== 'dialogue' && b.t !== 'paren') who = '';
    }
    return q;
  }
  /** "INT. DINER - NIGHT" read as "Interior. Diner. Night." */
  function sceneWords(x) {
    return x.replace(/^INT\.?\s*\/\s*EXT\.?/i, 'Interior, exterior.').replace(/^INT\.?/i, 'Interior.').replace(/^EXT\.?/i, 'Exterior.').replace(/^EST\.?/i, 'Establishing.')
      .replace(/\s+-\s+/g, '. ').toLowerCase().replace(/(^|\.\s+)([a-z])/g, function (m, a, c) { return a + c.toUpperCase(); });
  }
  STU.readStart = function (from) {
    STU.readStop(true);
    if (SW.PEN && SW.PEN.on()) SW.PEN.toggle(false);
    cast();
    R.q = buildQueue(from); R.k = 0;
    if (!R.q.length) { UI.toast('Nothing to read from here.'); return; }
    R.on = true; H.classList.add('readOn');
    A().typingOff(); A().redrawBars();
    R.scene = ''; R.sceneT = 0;
    play();
  };
  function sceneOfI(i) { var st = A().stats(), k = C.sceneOf(st.scenes, i); return k >= 0 ? st.scenes[k] : null; }
  function play() {
    clearTimeout(R.timer);
    if (!R.on) return;
    if (R.k >= R.q.length) { closeScene(true); STU.readStop(); UI.toast('The end. Read through.'); return; }
    R.playing = true;
    var it = R.q[R.k], c = P().cast[it.who] || P().cast[''] || {}, rate = +S().readRate || 1;
    // Scene timing: a scene counts when it was read from its heading.
    var sc = sceneOfI(it.i);
    if (sc && sc.id !== R.scene) { closeScene(false); R.scene = sc.id; R.sceneT = Date.now(); R.sceneWhole = it.i === sc.i || (S().readHead === false && it.i <= sc.i + 2); }
    light(it.i);
    A().redrawBars();
    var id = ++R.id, n = N();
    if (n && n.speak) { if (String(n.speak(it.text, c.v || '', String(c.pitch || 1), String(rate), String(id))) === 'ok') return; }
    else if (window.speechSynthesis && voices().length) {
      var u = new SpeechSynthesisUtterance(it.text), v = speechSynthesis.getVoices().filter(function (x) { return x.voiceURI === c.v; })[0];
      if (v) u.voice = v;
      u.pitch = c.pitch || 1; u.rate = rate;
      u.onend = function () { STU.readDone(String(id)); };
      u.onerror = function () { STU.readDone(String(id)); };
      speechSynthesis.speak(u);
      return;
    }
    // No voice here: time it as if read, about 2.6 words a second.
    var words = it.text.split(/\s+/).length;
    R.timer = setTimeout(function () { STU.readDone(String(id)); }, Math.max(500, words / 2.6 / rate * 1000) * (S().readFast || 1));
  }
  function closeScene(end) {
    if (!R.scene || !R.sceneWhole) return;
    var ms = Date.now() - R.sceneT;
    if (ms > 800 * (S().readFast || 1)) {
      var m = ST.meta(P(), R.scene);
      if (!Array.isArray(m.tm)) m.tm = [];
      m.tm.push({ ms: ms, at: Date.now(), how: 'read' });
      if (m.tm.length > 20) m.tm.shift();
      A().touch();
    }
    R.scene = '';
  }
  /** The phone says a line has been read. */
  STU.readDone = function (id) {
    if (!R.on || String(R.id) !== String(id) || !R.playing) return;
    R.k++;
    play();
  };
  SW.READ = { done: function (id) { STU.readDone(id); } };
  function hush() { clearTimeout(R.timer); var n = N(); if (n && n.hush) n.hush(); if (window.speechSynthesis) speechSynthesis.cancel(); R.id++; }
  function light(i) {
    var old = document.querySelector('#script .b.reading');
    if (old) old.classList.remove('reading');
    var el = ED.el(i);
    if (!el) return;
    el.classList.add('reading');
    var sc = document.getElementById('scroll'), r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    if (r.top < sr.top + 80 || r.bottom > sr.bottom - 150) sc.scrollTo({ top: sc.scrollTop + r.top - sr.top - sc.clientHeight * 0.3, behavior: H.classList.contains('calm') ? 'auto' : 'smooth' });
  }
  STU.readStop = function (quiet) {
    if (!R.on) return;
    hush();
    R.on = false; R.playing = false; R.scene = '';
    H.classList.remove('readOn');
    var old = document.querySelector('#script .b.reading');
    if (old) old.classList.remove('reading');
    A().redrawBars();
    if (!quiet) A().buzz('tick');
  };
  STU.readBar = function () {
    var it = R.q[R.k] || {}, who = it.who || 'Narrator';
    return '<button data-act="readprev" aria-label="Back a line">' + UI.icon('prev') + '</button>' +
      '<button data-act="readpause" class="on" aria-label="' + (R.playing ? 'Pause' : 'Play') + '">' + UI.icon(R.playing ? 'pause' : 'play') + '</button>' +
      '<button data-act="readnext" aria-label="Next line">' + UI.icon('next') + '</button><span class="sep"></span>' +
      '<span class="who">' + esc(who) + '</span><span class="sep"></span><button data-act="readstop" class="done">Stop</button>';
  };

  // ---------- the scene stopwatch ----------
  var W = { run: false, t0: 0, acc: 0, id: '', tick: 0 };
  function wNow() { return W.acc + (W.run ? Date.now() - W.t0 : 0); }
  STU.clockSheet = function (id) {
    var st = A().stats(), s = st.scenes.filter(function (x) { return x.id === id; })[0];
    if (!s) return UI.head('Stopwatch', 'Put the caret in a scene first.');
    var m = (P().sm[id] || {}), tm = m.tm || [], est = PR.estimate(s.len, st.layout.perPage);
    var avg = tm.length ? tm.reduce(function (a, t) { return a + t.ms; }, 0) / tm.length : 0;
    return UI.head('Stopwatch', 'Scene ' + esc(s.n) + ' · ' + esc(s.head || 'Untitled scene')) +
      '<div class="watch"><div id="wNum" class="wNum">' + PR.clock(W.id === id ? wNow() : 0) + '</div><div class="t2">About ' + PR.clock(est) + ' on the page (' + esc(s.eighths) + ' pg)</div></div>' +
      '<div class="actions" style="justify-content:center"><button class="btn primary" data-act="wgo" data-id="' + id + '">' + (W.run && W.id === id ? 'Stop' : W.id === id && W.acc ? 'Go on' : 'Start') + '</button>' +
      '<button class="btn" data-act="wsave" data-id="' + id + '"' + (W.id === id && (W.run || wNow() > 500) ? '' : ' disabled') + '>Keep this time</button><button class="btn" data-act="wreset" data-id="' + id + '">Reset</button></div>' +
      '<div class="sect"><span class="lbl">Times for this scene' + (tm.length ? ' · average ' + PR.clock(avg) : '') + '</span>' +
      (tm.length ? tm.slice().reverse().map(function (t, k) {
        var j = tm.length - 1 - k, diff = t.ms - est;
        return '<div class="row"><div class="grow"><div class="t1 num">' + PR.clock(t.ms) + ' <span class="t2">' + (diff >= 0 ? '+' : '−') + PR.clock(Math.abs(diff)) + ' against the page</span></div><div class="t2">' + (t.how === 'read' ? 'Table read' : 'Stopwatch') + ' · ' + esc(when(t.at)) + '</div></div>' +
          '<button class="ib" data-act="wdel" data-id="' + id + '" data-v="' + j + '" aria-label="Remove">' + UI.icon('trash') + '</button></div>';
      }).join('') : '<p class="muted">None yet. Time a read-through or a rehearsal; a table read times each scene by itself.</p>') + '</div>';
  };
  function wTick() { var e = document.getElementById('wNum'); if (e) e.textContent = PR.clock(wNow()); else if (!W.run) clearInterval(W.tick); }

  // ---------- analytics ----------
  function bars(rows, fmt, opts) {
    opts = opts || {};
    var max = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
    return '<div class="bars">' + rows.map(function (r) {
      return '<div class="bar"' + (r.act ? ' data-act="' + r.act + '" data-i="' + r.i + '"' : '') + ' title="' + esc(r.label + ': ' + fmt(r.v)) + '"><span class="bl">' + esc(r.label) + '</span><span class="bt"><span class="bf" style="width:' + (r.v / max * 100).toFixed(1) + '%"></span></span><span class="bv">' + fmt(r.v) + '</span></div>';
    }).join('') + '</div>';
  }
  function split(parts, fmt) {
    var tot = parts.reduce(function (a, p) { return a + p[1]; }, 0) || 1;
    return '<div class="split">' + parts.filter(function (p) { return p[1] > 0; }).map(function (p, k) {
      return '<span class="sp sp' + k + '" style="flex:' + p[1] + '" title="' + esc(p[0] + ': ' + Math.round(p[1] / tot * 100) + '%') + '"></span>';
    }).join('') + '</div><div class="legend">' + parts.filter(function (p) { return p[1] > 0; }).map(function (p, k) {
      return '<span><i class="sp' + k + '"></i>' + esc(p[0]) + ' ' + Math.round(p[1] / tot * 100) + '%' + (fmt ? ' · ' + fmt(p[1]) : '') + '</span>';
    }).join('') + '</div>';
  }
  STU.reportSheet = function () {
    var p = P(), bl = ED.blocks(), st = A().stats(), Rp = PR.report(p, bl, st), per = Rp.perPage;
    var pg = function (lines) { return C.eighths(lines, per); };
    var tile = function (v, l) { return '<div class="tile"><b>' + v + '</b><span>' + l + '</span></div>'; };
    var dlgShare = Rp.dlg + Rp.act ? Math.round(Rp.dlg / (Rp.dlg + Rp.act) * 100) : 0;
    var html = UI.head('Analytics', esc(p.title)) +
      '<div class="tiles">' + tile(Rp.pages, Rp.pages === 1 ? 'page' : 'pages') + tile('~' + Math.max(1, Math.round(Rp.exact)) + ' min', 'running time') + tile(Rp.scenes, 'scenes') + tile(Rp.words.toLocaleString(), 'words') + tile(Rp.chars.length, 'speaking parts') + tile(dlgShare + '%', 'of words are dialogue') + '</div>';
    if (!Rp.scenes) return html + '<p class="muted">Write a few scenes and the numbers fill in.</p>';
    var ie = Rp.intExt;
    html += '<div class="sect"><span class="lbl">Inside or out (by length)</span>' + split([['Interior', ie.INT], ['Exterior', ie.EXT], ['Both', ie['INT/EXT']], ['Not said', ie.other]], pg) + '</div>';
    var dn = Rp.dayNight, dk = Object.keys(dn).sort(function (a, b) { return dn[b] - dn[a]; });
    html += '<div class="sect"><span class="lbl">Time of day (scenes)</span>' + bars(dk.slice(0, 8).map(function (k) { return { label: k.charAt(0) + k.slice(1).toLowerCase(), v: dn[k] }; }), String) + '</div>';
    html += '<div class="sect"><span class="lbl">Places (by pages)</span>' + bars(Rp.places.slice(0, 10).map(function (x) { return { label: x.name.charAt(0) + x.name.slice(1).toLowerCase(), v: x.lines }; }), pg) +
      (Rp.places.length > 10 ? '<p class="muted">And ' + (Rp.places.length - 10) + ' more.</p>' : '') + '</div>';
    if (Rp.chars.length) {
      html += '<div class="sect"><span class="lbl">Who talks (words of dialogue)</span>' + bars(Rp.chars.slice(0, 12).map(function (c) { return { label: c.name, v: c.words }; }), function (v) { return v.toLocaleString(); }) + '</div>';
      html += '<div class="sect"><span class="lbl">The speaking parts</span><div class="tbl"><div class="tr th"><span>Who</span><span>Speeches</span><span>Scenes</span><span>First seen</span></div>' +
        Rp.chars.slice(0, 20).map(function (c) { return '<div class="tr"><span>' + esc(c.name) + '</span><span>' + c.speeches + '</span><span>' + c.scenes + '</span><span>p. ' + ((st.layout.pages[c.first - 1] || {}).lb || c.first) + '</span></div>'; }).join('') + '</div></div>';
      var top = Rp.chars.slice(0, 8), scs = st.scenes;
      html += '<div class="sect"><span class="lbl">Who is in which scene</span><div class="grid2" style="--n:' + scs.length + '"><div class="g2r"><span class="g2n"></span>' +
        scs.map(function (s) { return '<span class="g2h">' + esc(s.n) + '</span>'; }).join('') + '</div>' +
        top.map(function (c) { return '<div class="g2r"><span class="g2n">' + esc(c.name) + '</span>' + scs.map(function (s) { return '<span class="g2c' + (c.sceneIds[s.id] ? ' on' : '') + '" title="' + esc(c.name + (c.sceneIds[s.id] ? ' is in ' : ' is not in ') + 'scene ' + s.n) + '"></span>'; }).join('') + '</div>'; }).join('') +
        '</div></div>';
    }
    // Pace: dialogue and action per scene, along the script.
    var maxW = Math.max.apply(null, Rp.pace.map(function (x) { return x.dl + x.ac; }).concat([1]));
    html += '<div class="sect"><span class="lbl">Pace: words per scene</span><div id="paceRead" class="readout">Tap a scene for its numbers.</div><div class="pace">' + Rp.pace.map(function (x) {
      var hd = (x.dl / maxW * 100).toFixed(1), ha = (x.ac / maxW * 100).toFixed(1);
      return '<button class="pc" data-act="pacetap" data-v="' + esc('Scene ' + x.n + ': ' + x.dl + ' words of dialogue, ' + x.ac + ' of action') + '" title="' + esc('Scene ' + x.n + ': ' + x.dl + ' dialogue, ' + x.ac + ' action') + '"><span class="pa" style="height:' + ha + '%"></span><span class="pd" style="height:' + hd + '%"></span></button>';
    }).join('') + '</div><div class="legend"><span><i class="sp1"></i>Action</span><span><i class="sp0"></i>Dialogue</span></div></div>';
    html += '<div class="sect"><span class="lbl">Longest scenes</span>' + bars(Rp.longest.slice(0, 6).map(function (s) { return { label: s.n + '. ' + (s.head || 'Untitled'), v: s.len, act: 'jump', i: s.i }; }), pg) + '</div>';
    if (Rp.speeches.length) html += '<div class="sect"><span class="lbl">Longest speeches</span>' + Rp.speeches.map(function (s) { return '<button class="row" data-act="jump" data-i="' + s.i + '"><div class="grow"><div class="t1">' + esc(s.who) + ' · scene ' + esc(s.n) + '</div><div class="t2">' + esc(bl[s.i].x.slice(0, 90)) + '</div></div><span class="num">' + s.words + ' words</span></button>'; }).join('') + '</div>';
    if (Rp.timed.length) {
      var tAll = Rp.timed.reduce(function (a, x) { return a + x.timed; }, 0), eAll = Rp.timed.reduce(function (a, x) { return a + x.est; }, 0);
      html += '<div class="sect"><span class="lbl">Timed scenes · ' + PR.clock(tAll) + ' against ' + PR.clock(eAll) + ' on the page</span><div class="tbl"><div class="tr th"><span>Scene</span><span>Timed</span><span>Page says</span><span></span></div>' +
        Rp.timed.map(function (x) { var d = x.timed - x.est; return '<div class="tr"><span>' + esc(x.n) + '</span><span>' + PR.clock(x.timed) + '</span><span>' + PR.clock(x.est) + '</span><span>' + (d >= 0 ? '+' : '−') + PR.clock(Math.abs(d)) + '</span></div>'; }).join('') + '</div></div>';
    }
    var days = PR.daily(p, 30, Date.now()), maxD = Math.max.apply(null, days.map(function (d) { return Math.abs(d.w); }).concat([1])), tot = days.reduce(function (a, d) { return a + Math.max(0, d.w); }, 0);
    html += '<div class="sect"><span class="lbl">Writing, the last 30 days · ' + tot.toLocaleString() + ' words</span><div id="dayRead" class="readout">Tap a day.</div><div class="days">' + days.map(function (d) {
      return '<button class="dy" data-act="daytap" data-v="' + esc(new Date(d.d + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' }) + ': ' + (d.w >= 0 ? d.w.toLocaleString() + ' words written' : (-d.w).toLocaleString() + ' words cut')) + '"><span class="' + (d.w < 0 ? 'neg' : '') + '" style="height:' + (Math.abs(d.w) / maxD * 100).toFixed(1) + '%"></span></button>';
    }).join('') + '</div><div class="axis"><span>30 days ago</span><span>Today</span></div></div>';
    return html;
  };

  // ---------- actions ----------
  STU.ACT = {
    rev: function () { UI.closeDrawer(); UI.openSheet('rev', STU.revSheet()); },
    revpick: function (d) {
      document.querySelectorAll('#sheet .rchip').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === d.v); });
      var g = document.getElementById('revGo'); if (g) { g.setAttribute('data-v', d.v); g.textContent = 'Start the ' + PR.colorName(+d.v) + ' revision'; }
      A().buzz('seg');
    },
    revstart: function (d) {
      STU.snap('Before the ' + PR.colorName(+d.v) + ' revision');
      setAll(PR.start(P(), ED.blocks(), +d.v, Date.now()), 'revision');
      UI.refreshSheet(STU.revSheet());
      UI.toast(PR.colorName(+d.v) + ' revision: changes are marked from now on.');
    },
    revfinish: function () { var lv = P().rev.lv; setAll(PR.finish(P(), ED.blocks()), 'revision'); UI.refreshSheet(STU.revSheet()); UI.toast(PR.colorName(lv) + ' revision finished. Its marks stay.'); },
    revclear: function (d) {
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Clear every revision mark?', 'For a clean draft: the asterisks go, the writing stays. A snapshot is kept first.', 'revclear', 'Clear them', '')); return; }
      STU.snap('Before clearing revision marks');
      P().rev.hist = [];
      setAll(PR.clearMarks(P(), ED.blocks()), 'revision');
      UI.openSheet('rev', STU.revSheet());
    },
    revShow: function () { S().revShow = S().revShow === false; A().saveSettings(); A().refresh(); UI.refreshSheet(STU.revSheet()); },
    revPaper: function () { S().revPaper = !S().revPaper; A().saveSettings(); A().refresh(); UI.refreshSheet(STU.revSheet()); },
    lock: function () { UI.closeDrawer(); UI.openSheet('lock', STU.lockSheet()); },
    locksc: function (d) {
      var p = P();
      if (!p.lock.sc) { setAll(PR.lockScenes(ED.blocks()), 'lock'); p.lock.sc = true; UI.toast('Scene numbers locked.'); }
      else {
        if (!d.sure) { UI.openSheet('confirm', UI.confirm('Unlock scene numbers?', 'Every scene is numbered again in order, and letters like 4A go.', 'locksc', 'Unlock', '')); return; }
        setAll(PR.unlockScenes(ED.blocks()), 'lock'); p.lock.sc = false;
      }
      A().touch(); A().refresh(); UI.openSheet('lock', STU.lockSheet());
    },
    lockpg: function () {
      var p = P();
      if (p.lock.pages) p.lock.pages = null;
      else { var lay = C.paginate(ED.blocks(), { size: S().page, contd: S().contd }); p.lock.pages = C.pageStarts(ED.blocks(), lay); p.lock.at = Date.now(); UI.toast('Pages locked at ' + lay.pages.length + '.'); }
      A().touch(); A().refresh(); UI.refreshSheet(STU.lockSheet());
    },
    omit: function (d) {
      var bl = ED.blocks(), i = -1;
      for (var k = 0; k < bl.length; k++) if (bl[k].id === d.id) i = k;
      if (i < 0) return;
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Omit this scene?', 'Everything in it goes; the heading stays as OMITTED with its number. Undo brings it back.', 'omit', 'Omit it', d.id)); return; }
      setAll(PR.omit(bl, i), 'omit');
      UI.closeSheet(); if (SW.BOARD) SW.BOARD.draw();
    },
    snaps: function () { UI.closeDrawer(); UI.openSheet('snaps', STU.snapSheet()); },
    snapsave: function () {
      var nm = (document.getElementById('snapName') || {}).value;
      var s = STU.snap((nm || '').trim() || 'Snapshot, ' + new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
      UI.refreshSheet(STU.snapSheet()); UI.toast('Kept: ' + s.name + '.'); A().buzz('confirm');
    },
    snapmenu: function (d) { UI.openSheet('snapmenu', STU.snapMenu(d.id)); },
    snapcmp: function (d) { UI.openSheet('cmp', STU.cmpSheet(d.id)); },
    snaprestore: function (d) {
      var s = snapBy(d.id); if (!s) return;
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Put back ' + s.name + '?', 'The script becomes the snapshot. What you have now is kept as a snapshot first.', 'snaprestore', 'Put it back', d.id)); return; }
      STU.snap('Before putting back ' + s.name);
      setAll(C.tidy({ blocks: s.blocks }).blocks, 'restore');
      UI.closeSheet(); UI.toast('Put back. Undo on the ribbon takes it back.');
    },
    snapnew: function (d) {
      var s = snapBy(d.id); if (!s) return;
      A().newScript(P().title + ' (' + s.name + ')', C.tidy({ blocks: s.blocks }).blocks, Object.assign({}, s.tp || P().tp));
      UI.closeSheet(); UI.toast('Opened as a new script.');
    },
    snapdel: function (d) {
      if (!d.sure) { UI.openSheet('confirm', UI.confirm('Delete this snapshot?', 'Only the snapshot goes; the script stays.', 'snapdel', 'Delete it', d.id)); return; }
      saveSnaps(snaps().filter(function (s) { return s.id !== d.id; })); UI.openSheet('snaps', STU.snapSheet());
    },
    takes: function () { UI.closeDrawer(); UI.openSheet('takes', STU.takesSheet()); },
    takesave: function () {
      var b = ED.peek()[ED.caret().i]; if (!b || !b.x.trim()) { UI.toast('Write the line first.'); return; }
      var t = P().takes[b.id] || (P().takes[b.id] = []);
      if (!t.some(function (x) { return x.x === b.x; })) t.push({ x: b.x, at: Date.now() });
      A().touch(); A().refresh(); UI.closeSheet();
      ED.go(ED.caret().i, b.x.length);
      UI.toast('Kept as take ' + t.length + '. Write the next version over it.');
    },
    takeuse: function (d) {
      var b = ED.peek()[ED.caret().i], t = P().takes[b.id]; if (!t || !t[+d.v]) return;
      var x = t[+d.v].x;
      if (b.x.trim()) t[+d.v] = { x: b.x, at: Date.now() }; else t.splice(+d.v, 1);
      ED.replace(x); A().touch(); A().refresh();
      UI.refreshSheet(STU.takesSheet()); A().buzz('seg');
    },
    takedel: function (d) {
      var b = ED.peek()[ED.caret().i], t = P().takes[b.id]; if (!t) return;
      t.splice(+d.v, 1); if (!t.length) delete P().takes[b.id];
      A().touch(); A().refresh(); UI.refreshSheet(STU.takesSheet());
    },
    voice: function () { UI.closeDrawer(); UI.openSheet('voice', STU.voiceSheet()); },
    voicego: function () { if (V.on) stopListen(); else listen(); A().buzz('lift'); },
    voiceclear: function () { var t = document.getElementById('hand'); if (t) { t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); } },
    read: function () { UI.closeDrawer(); UI.openSheet('read', STU.readSheet()); setTimeout(function () { if (!R.voices && voices().length) UI.refreshSheet(STU.readSheet()); }, 600); },
    readgo: function (d) {
      saveCast();
      UI.closeSheet();
      var from = 0;
      if (d.v === 'here') { var s = sceneHere(); from = s ? s.i : 0; }
      STU.readStart(from);
    },
    readrate: function (d) { S().readRate = +d.v; A().saveSettings(); saveCast(); UI.refreshSheet(STU.readSheet()); },
    readHead: function () { S().readHead = S().readHead === false; A().saveSettings(); saveCast(); UI.refreshSheet(STU.readSheet()); },
    readParen: function () { S().readParen = !S().readParen; A().saveSettings(); saveCast(); UI.refreshSheet(STU.readSheet()); },
    castpitch: function (d) { saveCast(); P().cast[d.n] = Object.assign(P().cast[d.n] || {}, { pitch: +d.v }); A().touch(); UI.refreshSheet(STU.readSheet()); },
    castplay: function (d) {
      saveCast();
      var c = P().cast[d.n] || {}, n = N(), line = d.n ? 'This is ' + d.n.charAt(0) + d.n.slice(1).toLowerCase() + '.' : 'Interior. Diner. Night.';
      if (n && n.speak) n.speak(line, c.v || '', String(c.pitch || 1), String(S().readRate || 1), 'sample');
      else if (window.speechSynthesis) { var u = new SpeechSynthesisUtterance(line); u.pitch = c.pitch || 1; var v = speechSynthesis.getVoices().filter(function (x) { return x.voiceURI === c.v; })[0]; if (v) u.voice = v; speechSynthesis.speak(u); }
    },
    readpause: function () {
      if (R.playing) { R.playing = false; hush(); }
      else play();
      A().redrawBars();
    },
    readnext: function () { if (!R.on) return; hush(); R.k = Math.min(R.q.length, R.k + 1); R.sceneWhole = false; play(); },
    readprev: function () { if (!R.on) return; hush(); R.k = Math.max(0, R.k - 1); R.sceneWhole = false; play(); },
    readstop: function () { STU.readStop(); },
    clock: function (d) {
      UI.closeDrawer();
      var id = d && d.id; if (!id) { var s = sceneHere(); if (!s) { UI.toast('Write a scene heading first.'); return; } id = s.id; }
      UI.openSheet('clock', STU.clockSheet(id));
    },
    wgo: function (d) {
      if (W.id !== d.id) { W.run = false; W.acc = 0; W.id = d.id; }
      if (W.run) { W.acc += Date.now() - W.t0; W.run = false; clearInterval(W.tick); }
      else { W.t0 = Date.now(); W.run = true; clearInterval(W.tick); W.tick = setInterval(wTick, 200); }
      A().buzz('confirm'); UI.refreshSheet(STU.clockSheet(d.id));
    },
    wsave: function (d) {
      var ms = wNow(); if (ms < 500) return;
      var m = ST.meta(P(), d.id); if (!Array.isArray(m.tm)) m.tm = [];
      m.tm.push({ ms: Math.round(ms), at: Date.now(), how: 'watch' }); if (m.tm.length > 20) m.tm.shift();
      W.run = false; W.acc = 0; clearInterval(W.tick);
      A().touch(); UI.refreshSheet(STU.clockSheet(d.id)); UI.toast('Kept: ' + PR.clock(ms) + '.');
    },
    wreset: function (d) { W.run = false; W.acc = 0; W.id = d.id; clearInterval(W.tick); UI.refreshSheet(STU.clockSheet(d.id)); },
    wdel: function (d) { var m = ST.meta(P(), d.id); if (Array.isArray(m.tm)) m.tm.splice(+d.v, 1); A().touch(); UI.refreshSheet(STU.clockSheet(d.id)); },
    report: function () { UI.closeDrawer(); A().saveNow(); UI.openSheet('report', STU.reportSheet()); },
    pacetap: function (d, b) { var r = document.getElementById('paceRead'); if (r) r.textContent = d.v; document.querySelectorAll('#sheet .pc.on').forEach(function (x) { x.classList.remove('on'); }); if (b) b.classList.add('on'); },
    daytap: function (d, b) { var r = document.getElementById('dayRead'); if (r) r.textContent = d.v; document.querySelectorAll('#sheet .dy.on').forEach(function (x) { x.classList.remove('on'); }); if (b) b.classList.add('on'); }
  };
  /** The voices picked in the cast list. */
  function saveCast() {
    document.querySelectorAll('#sheet [data-cast]').forEach(function (s) {
      var n = s.getAttribute('data-cast');
      P().cast[n] = Object.assign(P().cast[n] || {}, { v: s.value });
    });
    A().touch();
  }
  STU.closing = function () { stopListen(); };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
