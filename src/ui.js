// Scriptwright screens: icons, the sheet, the drawer, the toast, and every sheet's contents.
(function (SW) {
  'use strict';
  var C = SW.C;
  var UI = SW.UI = {};

  var P = {
    menu: 'M4 7h16M4 12h16M4 17h11',
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    pin: 'M12 16v6M8.5 3h7l-1 6 3.5 3.5V15h-12v-2.5L9.5 9z',
    look: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18',
    down: 'M6 9l6 6 6-6',
    close: 'M6 6l12 12M18 6 6 18',
    plus: 'M12 5v14M5 12h14',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
    share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
    io: 'M7 10l5 5 5-5M12 15V3M5 21h14',
    help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    pen: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    note: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
    title: 'M6 4h12M12 4v16M9 20h6',
    spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    chev: 'M9 6l6 6-6 6',
    page: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    board: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
    beat: 'M3 12h4l2-6 4 12 2-6h6',
    marker: 'M15 4l5 5-8 8H7v-5zM7 17l-3 3h6M12.5 6.5l5 5',
    redline: 'M4 20h4L19 9l-4-4L4 16zM3 12h18',
    eraser: 'M8 20h12M5 15l9-9 5 5-8 8H8zM9.5 10.5l5 5',
    hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.5A6 6 0 0 1 5 16l-1.6-3a1.5 1.5 0 0 1 2.6-1.5L8 14',
    doodle: 'M4 17c3-6 5-9 7-9s0 8 2 8 3-5 4-7 2 0 3 1M4 21h16',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    play: 'M7 4.5v15l12-7.5z',
    pause: 'M8 5v14M16 5v14',
    prev: 'M18 5 9 12l9 7zM6 5v14',
    next: 'M6 5l9 7-9 7zM18 5v14',
    star: 'M12 4v16M5 8l14 8M19 8 5 16',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 1h4',
    chart: 'M4 20V10M10 20V4M16 20v-7M2 20h20',
    layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
    tv: 'M3 7h18v13H3zM8 3l4 4 4-4',
    web: 'M10 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M3 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M11 6.8 6 16.3M13 6.8l5 9.5M7 18h10',
    check: 'M4 12l5 5L20 6',
    key: 'M11.5 11.5a4.5 4.5 0 1 1 1-1L21 19M16 15l2-2M18.5 17.5l2-2'
  };
  UI.icon = function (n) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (P[n] || '') + '"/></svg>';
  };
  var esc = UI.esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

  // ---------- toast ----------
  var toastT = 0;
  UI.toast = function (msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('on'); }, 2400);
  };

  // ---------- the sheet ----------
  var sheetName = '';
  UI.sheetName = function () { return document.documentElement.classList.contains('sheetOn') ? sheetName : ''; };
  UI.openSheet = function (name, htmlStr) {
    var sh = document.getElementById('sheet');
    sheetName = name;
    sh.setAttribute('data-name', name);
    sh.querySelector('.body').innerHTML = htmlStr;
    sh.querySelector('.body').scrollTop = 0;
    UI.closeDrawer();
    if (SW.APP && SW.APP.typingOff) SW.APP.typingOff();
    document.documentElement.classList.add('sheetOn');
    SW.APP && SW.APP.buzz('lift');
  };
  UI.refreshSheet = function (htmlStr) {
    var b = document.querySelector('#sheet .body'), st = b.scrollTop;
    b.innerHTML = htmlStr;
    b.scrollTop = st;
  };
  UI.closeSheet = function () {
    if (!document.documentElement.classList.contains('sheetOn')) return false;
    if (SW.STUDIO && (sheetName === 'voice')) SW.STUDIO.closing();
    document.documentElement.classList.remove('sheetOn');
    var a = document.activeElement;
    if (a && document.getElementById('sheet').contains(a)) a.blur();
    sheetName = '';
    return true;
  };
  UI.openDrawer = function (htmlStr) {
    document.getElementById('drawer').innerHTML = htmlStr;
    document.documentElement.classList.add('drawerOn');
    SW.APP && SW.APP.buzz('lift');
  };
  UI.closeDrawer = function () {
    if (!document.documentElement.classList.contains('drawerOn')) return false;
    document.documentElement.classList.remove('drawerOn');
    return true;
  };

  /** Drag the sheet's grab bar (or the tray's handle) down/up to close it. */
  UI.dragClose = function () {
    var sh = document.getElementById('sheet'), y0 = null, dy = 0;
    sh.querySelector('.grab').addEventListener('pointerdown', function (e) { y0 = e.clientY; dy = 0; sh.classList.add('drag'); e.target.setPointerCapture(e.pointerId); });
    sh.querySelector('.grab').addEventListener('pointermove', function (e) {
      if (y0 === null) return;
      dy = Math.max(0, e.clientY - y0);
      sh.style.transform = 'translateY(' + dy + 'px)';
    });
    function end() {
      if (y0 === null) return;
      y0 = null;
      sh.classList.remove('drag');
      sh.style.transform = '';
      if (dy > 80) UI.closeSheet();
      dy = 0;
    }
    sh.querySelector('.grab').addEventListener('pointerup', end);
    sh.querySelector('.grab').addEventListener('pointercancel', end);
  };

  function head(title, sub, right) {
    return '<div class="shTop"><div><h2>' + esc(title) + '</h2>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>' + (right || '') + '</div>';
  }
  function tog(act, on, t1, t2) {
    return '<button class="tog" data-act="' + act + '"><div class="grow"><div class="t1">' + t1 + '</div>' + (t2 ? '<div class="t2">' + t2 + '</div>' : '') + '</div><span class="sw' + (on ? ' on' : '') + '"></span></button>';
  }
  function seg(act, cur, opts) {
    return '<div class="seg">' + opts.map(function (o) { return '<button data-act="' + act + '" data-v="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  UI.head = head;

  function when(t) {
    if (!t) return '';
    var d = new Date(t), now = new Date();
    var same = d.toDateString() === now.toDateString();
    var hm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return same ? 'Today ' + hm : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + hm;
  }
  UI.when = when;

  // ---------- the drawer ----------
  UI.drawer = function () {
    var A = SW.APP, p = A.project, st = A.stats();
    var r = function (act, ic, t1, t2) { return '<button class="row" data-act="' + act + '">' + UI.icon(ic) + '<div class="grow"><div class="t1">' + t1 + '</div>' + (t2 ? '<div class="t2">' + t2 + '</div>' : '') + '</div></button>'; };
    var mins = Math.max(1, Math.round(st.exact));
    return '<div class="lbl" style="margin-top:0">Scriptwright</div>' +
      '<div class="proj">' + esc(p.title) + '</div>' +
      '<div class="stat">' + st.pages + (st.pages === 1 ? ' page' : ' pages') + ' · about ' + mins + ' min · ' + st.scenes.length + (st.scenes.length === 1 ? ' scene' : ' scenes') + ' · ' + st.words.toLocaleString() + ' words</div>' +
      r('projects', 'book', 'Scripts', 'Open, start or rename a script') +
      '<span class="lbl">This script</span>' +
      r('scenes', 'list', 'Scenes', 'Jump to any scene') +
      r('chars', 'user', 'Characters', 'Cards you can pin above the page') +
      r('scratch', 'inbox', 'Scratchpad', p.scratch.length ? p.scratch.length + (p.scratch.length === 1 ? ' line waiting' : ' lines waiting') : 'Jot lines and ideas for later') +
      r('titlepage', 'title', 'Title page', '') +
      r('structure', 'board', 'Structure', 'Scene cards, beats, outline, story map') +
      r('templates', 'beat', 'Story templates', 'Save the Cat, Story Circle, 3-Act, Half-Hour') +
      r('shots', 'camera', 'Shot list', 'For the scene you are in') +
      r('ink', 'pen', SW.PEN && SW.PEN.on() ? 'Stop writing in ink' : 'Write in ink', 'Margin notes, marker and redlines with the S Pen') +
      r('inklist', 'doodle', 'Ink and doodles', 'Every scene with ink or doodles') +
      r('hand', 'note', 'Write by hand', 'Handwriting into the script') +
      r('pageview', 'page', SW.APP.S.view === 'pages' ? 'Back to writing' : 'Page view', 'The script as printed pages') +
      '<span class="lbl">Production</span>' +
      r('rev', 'star', 'Revisions', p.rev && p.rev.on ? SW.PR.colorName(p.rev.lv) + ' revision: marking changes' : 'Colours and asterisks for changed lines') +
      r('lock', 'lock', 'Locks and A-pages', p.lock && (p.lock.sc || p.lock.pages) ? [p.lock.sc ? 'Scene numbers locked' : '', p.lock.pages ? 'pages locked' : ''].filter(Boolean).join(', ') : 'Keep scene and page numbers') +
      r('snaps', 'copy', 'Snapshots', 'Keep a copy, compare, put back') +
      r('takes', 'layers', 'Takes for this line', 'Other versions of a line') +
      r('read', 'play', 'Table read', 'The script read aloud, a voice each') +
      r('voice', 'mic', 'Voice typing', 'Say it, then put it in') +
      r('clock', 'clock', 'Scene stopwatch', 'Time this scene') +
      r('report', 'chart', 'Analytics', 'Pages, places, who talks, pace, writing days') +
      '<span class="lbl">Showrunner</span>' +
      r('series', 'tv', 'Series and episodes', p.show && SW.SERIES && SW.SERIES.cur() ? esc(SW.SERIES.cur().name) + ' · ' + SW.SERIES.label(p.show) : 'Episodes, season map, series bible') +
      r('web', 'web', 'Character web', 'Who shares scenes, who talks to whom') +
      r('cont', 'check', 'Continuity', 'Checks, facts, setups and payoffs, echoes') +
      r('files', 'io', 'Export and import', 'PDF, Final Draft, Fountain, backups') +
      '<span class="lbl">The app</span>' +
      r('look', 'look', 'Look and focus', 'Themes, text size, focus fade, typewriter') +
      r('settings', 'gear', 'Settings', '') +
      r('help', 'help', 'How it works', '') +
      r('news', 'spark', "What's new", '');
  };

  // ---------- scenes ----------
  var EDGES = ['var(--terra)', 'var(--sage)', 'var(--slate)'];
  UI.edgeFor = function (head) {
    var h = C.heading(head);
    return h.pre.indexOf('EXT') === 0 ? EDGES[1] : h.pre.indexOf('INT') === 0 && h.pre.indexOf('EXT') > 0 ? EDGES[2] : EDGES[0];
  };
  UI.sceneList = function (q, here) {
    var st = SW.APP.stats(), list = st.scenes;
    q = String(q || '').trim().toUpperCase();
    if (q) list = list.filter(function (s) { return s.head.indexOf(q) >= 0 || s.syn.toUpperCase().indexOf(q) >= 0 || String(s.n) === q || s.who.join(' ').indexOf(q) >= 0; });
    if (!st.scenes.length) return '<p class="muted">No scenes yet. Tap Scene on the pill, or type INT. or EXT. at the start of a line.</p>';
    if (!list.length) return '<p class="muted">Nothing matches.</p>';
    return list.map(function (s) {
      return '<button class="sc' + (s.n === here ? ' here' : '') + '" data-act="jump" data-i="' + s.i + '"><span class="edge" style="background:' + UI.edgeFor(s.head) + '"></span><span class="no">' + s.n + '</span><div class="grow"><div class="hd">' + esc(s.head || 'Untitled scene') + '</div>' +
        (s.syn ? '<div class="sy">' + esc(s.syn) + '</div>' : '') + '</div><span class="len">' + s.eighths + (s.eighths === '1' ? ' pg' : ' pgs') + '<br>p. ' + s.page + '</span></button>';
    }).join('');
  };
  UI.scenes = function () {
    var A = SW.APP, st = A.stats();
    var mins = Math.max(1, Math.round(st.exact));
    return head('Scenes', st.scenes.length + (st.scenes.length === 1 ? ' scene · ' : ' scenes · ') + st.pages + (st.pages === 1 ? ' page' : ' pages') + ' · about ' + mins + ' min') +
      '<input class="search" id="sceneQ" placeholder="Find a scene, place or person" autocomplete="off">' +
      '<div id="sceneL">' + UI.sceneList('', A.sceneNo()) + '</div>';
  };

  // ---------- scripts ----------
  UI.projects = function () {
    var A = SW.APP, list = A.index(), SR = SW.SERIES, shows = SR ? SR.list() : [];
    var row = function (e, lab) {
      var here = e.id === A.project.id;
      return '<div class="row"><button class="grow" data-act="openproj" data-id="' + e.id + '" style="text-align:left"><div class="t1">' + (lab ? '<span class="epn">' + esc(lab) + '</span>' : '') + esc(e.title) + (here ? ' <span class="chip" style="height:22px;font-size:11px;margin-left:6px">Open</span>' : '') + '</div><div class="t2">' +
        (e.pages || 1) + (e.pages === 1 ? ' page' : ' pages') + ' · ' + when(e.saved) + '</div></button>' +
        '<button class="ib" data-act="projmenu" data-id="' + e.id + '" aria-label="More">' + UI.icon('more') + '</button></div>';
    };
    var inShow = {}, groups = '';
    shows.forEach(function (sh) {
      var eps = SW.SH.episodes(list, sh.id);
      if (!eps.length) return;
      var one = SW.SH.seasons(eps).length < 2;
      eps.forEach(function (e) { inShow[e.id] = 1; });
      groups += '<div class="sect"><span class="lbl">' + UI.icon('tv') + esc(sh.name) + '</span>' + eps.map(function (e) { return row(e, SW.SH.label(e.show, one)); }).join('') + '</div>';
    });
    var rest = list.filter(function (e) { return !inShow[e.id]; });
    return head('Scripts', 'Everything stays on this phone.') +
      '<div class="actions" style="margin:4px 0 12px"><button class="btn primary" data-act="newproj">' + UI.icon('plus') + 'New script</button><button class="btn" data-act="importf">Import Fountain</button></div>' +
      groups + (groups && rest.length ? '<div class="sect"><span class="lbl">Scripts</span>' : '') + rest.map(function (e) { return row(e, ''); }).join('') + (groups && rest.length ? '</div>' : '');
  };
  UI.projMenu = function (e) {
    return head(e.title, (e.pages || 1) + (e.pages === 1 ? ' page' : ' pages')) +
      '<label class="field"><span>Name</span><input id="projName" value="' + esc(e.title) + '" maxlength="80"></label>' +
      '<div class="actions"><button class="btn primary" data-act="projrename" data-id="' + e.id + '">Save name</button>' +
      '<button class="btn" data-act="projdup" data-id="' + e.id + '">' + UI.icon('copy') + 'Duplicate</button>' +
      '<button class="btn danger" data-act="projdel" data-id="' + e.id + '">' + UI.icon('trash') + 'Delete</button></div>';
  };

  // ---------- characters ----------
  UI.charList = function () {
    var A = SW.APP, p = A.project, st = A.stats(), names = {};
    p.blocks.forEach(function (b) { if (b.t === 'character') { var n = C.name(b.x); if (n) names[n] = (names[n] || 0) + 1; } });
    Object.keys(p.chars).forEach(function (n) { if (!(n in names)) names[n] = 0; });
    var list = Object.keys(names).sort(function (a, b) { return names[b] - names[a] || (a < b ? -1 : 1); });
    var out = head('Characters', 'Fill in a card, then pin it to keep it above the page while you write.') +
      '<div class="actions" style="margin:4px 0 8px"><button class="btn" data-act="charnew">' + UI.icon('plus') + 'Add a character</button></div>';
    if (!list.length) return out + '<p class="muted">Nobody has spoken yet. Names appear here as soon as you write a Character line.</p>';
    return out + list.map(function (n) {
      var c = p.chars[n] || {}, pinned = p.pins.indexOf(n) >= 0;
      var words = st.talk[n] || 0;
      return '<div class="row"><button class="grow" data-act="charopen" data-n="' + esc(n) + '" style="text-align:left"><div class="t1" style="font-family:var(--script);font-weight:700">' + esc(n) + '</div><div class="t2">' +
        (c.role ? esc(c.role) + ' · ' : '') + names[n] + (names[n] === 1 ? ' speech' : ' speeches') + ' · ' + words + ' words</div></button>' +
        '<button class="ib' + (pinned ? ' on' : '') + '" data-act="pin" data-n="' + esc(n) + '" aria-label="Pin">' + UI.icon('pin') + '</button></div>';
    }).join('');
  };
  var CF = [['role', 'Role', 'Protagonist, rival, comic relief…'], ['age', 'Age', ''], ['job', 'Job', ''], ['goal', 'Goal', 'What they want'], ['conflict', 'Key conflict', 'What stands in the way'], ['voice', 'Voice', 'How they talk'], ['notes', 'Notes', '']];
  UI.charEdit = function (n) {
    var c = SW.APP.project.chars[n] || {}, pinned = SW.APP.project.pins.indexOf(n) >= 0;
    return head(n || 'New character', '') +
      (n ? '' : '<label class="field"><span>Name</span><input data-cf="name" autocapitalize="characters" maxlength="40"></label>') +
      CF.map(function (f) {
        var big = f[0] === 'notes' || f[0] === 'conflict' || f[0] === 'goal';
        return '<label class="field"><span>' + f[1] + '</span>' + (big ? '<textarea data-cf="' + f[0] + '" placeholder="' + f[2] + '" rows="2">' + esc(c[f[0]] || '') + '</textarea>' : '<input data-cf="' + f[0] + '" placeholder="' + f[2] + '" value="' + esc(c[f[0]] || '') + '">') + '</label>';
      }).join('') +
      '<div class="actions"><button class="btn primary" data-act="charsave" data-n="' + esc(n) + '">Save</button>' +
      (n ? '<button class="btn" data-act="pin" data-n="' + esc(n) + '">' + UI.icon('pin') + (pinned ? 'Unpin' : 'Pin to the tray') + '</button>' : '') +
      '<button class="btn" data-act="chars">Back</button></div>';
  };
  UI.card = function (n) {
    var c = SW.APP.project.chars[n] || {};
    var kv = function (k, l) { return c[k] ? '<div class="kv"><b>' + l + ':</b> ' + esc(c[k]) + '</div>' : ''; };
    var line1 = [c.age ? 'Age ' + esc(c.age) : '', c.job ? esc(c.job) : ''].filter(Boolean).join(' · ');
    return '<div class="card ribbon" style="--edge:var(--terra)"><div class="ttl">' + esc(n) + (c.role ? ' <span class="role">· ' + esc(c.role) + '</span>' : '') + '</div>' +
      (line1 ? '<div class="kv">' + line1 + '</div>' : '') + kv('goal', 'Goal') + kv('conflict', 'Key conflict') + kv('voice', 'Voice') + kv('notes', 'Notes') +
      (SW.SERIES ? SW.SERIES.factsFor(n).map(function (f) { return '<div class="kv"><b>Fact:</b> ' + esc(f.x) + '</div>'; }).join('') : '') +
      (!line1 && !c.goal && !c.conflict && !c.voice && !c.notes ? '<div class="kv" style="color:var(--ink3)">An empty card. Open Characters to fill it in.</div>' : '') + '</div>';
  };
  UI.tray = function () {
    var p = SW.APP.project;
    var cards = p.pins.length ? p.pins.map(UI.card).join('') : '<div class="card" style="flex-basis:100%"><div class="kv">Nothing pinned yet. Open Characters and tap the pin beside a name.</div><div class="actions"><button class="btn small" data-act="chars">Characters</button></div></div>';
    return '<div class="head"><span class="lbl">Pinned</span><button class="ib" data-act="chars" aria-label="Characters">' + UI.icon('user') + '</button><button class="ib" data-act="tray" aria-label="Close the tray">' + UI.icon('close') + '</button></div>' +
      '<div class="cards">' + cards + '</div><div class="handle" data-act="tray"></div>';
  };

  // ---------- scratchpad ----------
  UI.scratch = function () {
    var p = SW.APP.project;
    return head('Scratchpad', 'Jot a line, a joke or a beat. Write "Scene: interior diner night" or "MAYA: We aren\'t going back" and it goes in formatted.') +
      '<label class="field"><textarea id="jot" rows="2" placeholder="A sudden line…"></textarea></label>' +
      '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="jotadd">Keep it</button></div>' +
      '<div class="sect"><span class="lbl">Waiting · ' + p.scratch.length + '</span>' +
      (p.scratch.length ? p.scratch.slice().reverse().map(function (j) {
        return '<div class="row"><div class="grow"><div class="t1" style="white-space:pre-wrap">' + esc(j.x) + '</div><div class="t2">' + when(j.at) + '</div></div>' +
          '<button class="btn small" data-act="jotuse" data-id="' + j.id + '">Into script</button><button class="ib" data-act="jotdel" data-id="' + j.id + '" aria-label="Delete">' + UI.icon('trash') + '</button></div>';
      }).join('') : '<p class="muted">Nothing waiting.</p>') + '</div>';
  };

  // ---------- title page ----------
  var TPF = [['title', 'Title'], ['credit', 'Credit'], ['author', 'Author'], ['source', 'Based on'], ['draft', 'Draft date'], ['contact', 'Contact']];
  UI.titlePage = function () {
    var tp = SW.APP.project.tp;
    return head('Title page', 'Goes at the front of exported scripts.') +
      TPF.map(function (f) {
        var big = f[0] === 'contact' || f[0] === 'source';
        return '<label class="field"><span>' + f[1] + '</span>' + (big ? '<textarea data-tp="' + f[0] + '" rows="2">' + esc(tp[f[0]]) + '</textarea>' : '<input data-tp="' + f[0] + '" value="' + esc(tp[f[0]]) + '">') + '</label>';
      }).join('') + '<div class="actions"><button class="btn primary" data-act="tpsave">Save</button></div>';
  };

  // ---------- files ----------
  UI.files = function () {
    var S = SW.APP.S;
    var r = function (act, ic, t1, t2) { return '<button class="row" data-act="' + act + '">' + UI.icon(ic) + '<div class="grow"><div class="t1">' + t1 + '</div><div class="t2">' + t2 + '</div></div></button>'; };
    var pair = function (a1, l1, a2, l2) { return '<div class="actions" style="margin-top:6px"><button class="btn primary" data-act="' + a1 + '">' + UI.icon('io') + l1 + '</button><button class="btn" data-act="' + a2 + '">' + UI.icon('share') + l2 + '</button></div>'; };
    return head('Export', 'Files go only where you send them.') +
      '<div class="sect"><span class="lbl">PDF · ' + (S.page === 'a4' ? 'A4' : 'US Letter') + ', 12 pt Courier Prime</span>' +
      pair('pdfsave', 'Save PDF', 'pdfshare', 'Share PDF') +
      tog('pdfTitle', S.pdfTitle, 'Title page', 'From Title page in the menu') +
      tog('pdfSn', S.pdfSn, 'Scene numbers', 'Both sides of each heading, for production drafts') +
      tog('pdfBold', S.pdfBold, 'Bold scene headings', '') +
      tog('pdfOnlyRev', S.pdfOnlyRev, 'Revised pages only', 'Just the pages with revision marks, to send round after a revision') +
      '<label class="field"><span>Watermark (optional): a reader\'s name, "Draft", a date</span><input id="wm" maxlength="60" value="' + esc(S.wm) + '" placeholder="Nothing"></label>' +
      seg('wmMode', S.wmMode, [['diagonal', 'Across each page'], ['footer', 'At the foot']]) + '</div>' +
      '<div class="sect"><span class="lbl">Final Draft · .fdx</span>' + pair('fdxsave', 'Save .fdx', 'fdxshare', 'Share') +
      '<p class="muted" style="margin:6px 2px 0">Opens in Final Draft, WriterDuet, Fade In and Highland. Settings from a Final Draft file you opened here go back out unchanged.</p></div>' +
      '<div class="sect"><span class="lbl">Fountain · plain text</span>' + pair('exportf', 'Save .fountain', 'fountshare', 'Share') +
      r('sharef', 'note', 'Share as text', 'Paste the script into a message or note') + '</div>' +
      '<div class="sect"><span class="lbl">Bring one in</span>' +
      r('importf', 'file', 'Open a file', 'Final Draft (.fdx), Fountain or a backup. It becomes a new script; nothing is replaced') + '</div>' +
      '<div class="sect"><span class="lbl">Every script</span>' +
      r('backup', 'copy', 'Back up everything', 'One .scriptwright file with all your scripts, series and snapshots') +
      r('backlock', 'key', 'Back up with a password', 'The same, locked: nobody can read it without the password') +
      r('restore', 'inbox', 'Restore a backup', 'Adds the scripts in it; yours stay. Asks for the password of a locked one') + '</div>';
  };

  // ---------- the page view ----------
  /** The script as printed pages (the same layout as the PDF): 96 px an inch, 16 px Courier lines, scaled to fit. */
  UI.pages = function (p, lay, o) {
    var L = C.LAYOUT, PX = 96, W = o.size === 'a4' ? 794 : 816, Hh = o.size === 'a4' ? 1123 : 1056;
    var sn = {}, rv = o.rev || {}, PR = SW.PR;
    C.scenes(p.blocks).forEach(function (s) { sn[s.i] = s.n; });
    var top = function (row) { return PX + row * 16; };
    var line = function (row, x, s, cls, i, right) {
      return '<div class="ln' + (cls ? ' ' + cls : '') + '"' + (i >= 0 ? ' data-act="pgline" data-i="' + i + '"' : '') + ' style="top:' + top(row) + 'px;' +
        (right ? 'right:' + (W - L.right * PX) + 'px' : 'left:' + Math.round(x * PX) + 'px') + '">' + esc(s) + '</div>';
    };
    var out = [];
    var tp = p.tp || {};
    if (o.titlePage !== false && (tp.title || tp.author)) {
      var h = '', row = 18;
      var centre = function (s, cls) { h += '<div class="ln c' + (cls ? ' ' + cls : '') + '" style="top:' + top(row++) + 'px">' + esc(s) + '</div>'; };
      String(tp.title || '').split('\n').forEach(function (l) { centre(l.toUpperCase(), o.boldHeadings !== false ? 'b' : ''); });
      row++;
      if (tp.credit) { String(tp.credit).split('\n').forEach(function (l) { centre(l); }); row++; }
      if (tp.author) String(tp.author).split('\n').forEach(function (l) { centre(l); });
      if (tp.source) { row += 2; String(tp.source).split('\n').forEach(function (l) { centre(l); }); }
      var contact = String(tp.contact || '').split('\n').filter(Boolean);
      contact.forEach(function (l, k) { h += line(54 - contact.length + k, L.scene, l, '', -1); });
      if (tp.draft) h += line(53, 0, tp.draft, '', -1, true);
      out.push('<div class="pg title" data-n="0" style="width:' + W + 'px;height:' + Hh + 'px">' + h + '</div>');
    }
    lay.pages.forEach(function (pg) {
      var h = '', plv = 0;
      if (pg.n > 1 || pg.lb !== '1') h += '<div class="ln" style="top:' + (PX / 2) + 'px;right:' + (W - L.right * PX) + 'px">' + pg.lb + '.</div>';
      pg.lines.forEach(function (l, row) {
        if (l.t === 'blank' || (!l.s && l.t !== 'dual')) return;
        var lv = l.t === 'dual' ? Math.max(rv[l.l && l.l.i] || 0, rv[l.r && l.r.i] || 0) : rv[l.i] || 0;
        if (lv) { plv = Math.max(plv, lv); h += '<div class="ln rvm" style="top:' + top(row) + 'px;left:' + (W - 0.55 * PX) + 'px;color:' + PR.COLORS[lv][3] + '">*</div>'; }
        if (l.t === 'dual') {
          [l.l, l.r].forEach(function (part, col) { if (part && part.s) h += line(row, L.dual[col][part.t], part.s, '', part.i); });
          return;
        }
        var cls = l.t === 'scene' && o.boldHeadings !== false ? 'b' : l.t === 'more' ? 'more' : '';
        h += line(row, L[l.t] || L.action, l.s, cls, l.i, l.t === 'transition');
        if (l.t === 'scene' && o.sceneNumbers && sn[l.i] && lay.start[l.i] === pg.n && (row === 0 || pg.lines[row - 1].i !== l.i)) {
          h += '<div class="ln sn" style="top:' + top(row) + 'px;right:' + (W - 1.35 * PX) + 'px">' + esc(sn[l.i]) + '</div>' + line(row, 7.65, sn[l.i], 'sn', -1);
        }
      });
      if (plv && PR) h += '<div class="ln rvh" style="top:' + (PX / 2) + 'px;left:' + L.scene * PX + 'px;color:' + PR.COLORS[plv][3] + '">' + PR.colorName(plv) + ' Revision</div>';
      out.push('<div class="pg" data-n="' + pg.n + '" data-lb="' + pg.lb + '" style="width:' + W + 'px;height:' + Hh + 'px' + (plv && o.paper ? ';background:' + PR.COLORS[plv][2] : '') + '">' + h + '<div class="pgno">' + pg.lb + '</div></div>');
    });
    return '<div class="pgs">' + out.join('') + '</div>';
  };

  // ---------- look and focus ----------
  UI.look = function () {
    var S = SW.APP.S;
    return head('Look and focus', '') +
      '<div class="sect"><span class="lbl">Theme</span>' + seg('theme', S.theme, [['auto', 'By time'], ['linen', 'Linen'], ['sepia', 'Sepia'], ['black', 'Black']]) +
      '<p class="muted" style="margin:8px 2px 0">' + (S.theme === 'auto' ? 'Soft Linen by day, Warm Sepia from 3 pm, True Black Ink after 7 pm.' : S.theme === 'black' ? 'True black: the screen\'s pixels are off behind the page, which saves battery.' : S.theme === 'sepia' ? 'Aged parchment, easier on the eyes as the light goes.' : 'Warm off-white paper for daylight.') + '</p></div>' +
      '<div class="sect"><span class="lbl">Text size</span>' + seg('size', S.size, [[14, 'S'], [16, 'M'], [18, 'L'], [20, 'XL']]) + '</div>' +
      '<div class="sect"><span class="lbl">Focus</span>' +
      tog('fade', S.fade, 'Focus fade', 'Dims everything but the beat or exchange you are in') +
      tog('typewriter', S.typewriter, 'Typewriter mode', 'Keeps your line steady near the top third and hides the top bar') + '</div>' +
      '<div class="sect"><span class="lbl">The page</span>' +
      tog('marks', S.marks, 'Page break markers', 'Shows where each printed page begins') +
      tog('sn', S.sn, 'Scene numbers', 'In the margin beside each heading') +
      tog('contd', S.contd, "Automatic (CONT'D)", 'When someone keeps talking after some action') + '</div>';
  };

  UI.settings = function () {
    var S = SW.APP.S;
    var errs = SW.APP.errors();
    return head('Settings', '') +
      '<div class="sect"><span class="lbl">Pages</span>' + seg('pagesize', S.page, [['letter', 'US Letter'], ['a4', 'A4']]) +
      '<p class="muted" style="margin:8px 2px 0">Courier Prime 12 pt, 1.5" left margin, 1" on the other sides: about one minute a page.</p></div>' +
      '<div class="sect"><span class="lbl">Feel</span>' + tog('buzz', S.buzz, 'Gentle buzzes', 'A small tap when you change an element or open a sheet') +
      tog('lefty', S.lefty, 'Left-handed', 'Swaps the menu and scenes buttons on the pill') + '</div>' +
      '<div class="sect"><span class="lbl">S Pen</span><div class="t1" style="font-size:14px;margin:0 2px 8px">The pen\'s button, pressed while you touch the page</div>' + seg('penbtn', S.penBtn, [['ink', 'Ink on'], ['cycle', 'Next element'], ['off', 'Nothing']]) +
      '<p class="muted" style="margin:8px 2px 0">In ink mode the button always erases. If the phone\'s Air command pops up instead, turn it off in the phone\'s S Pen settings.</p>' +
      tog('hover', S.hover !== false, 'Hover previews', 'Hold the pen just above a name or a scene heading to see its card') + '</div>' +
      '<div class="sect"><span class="lbl">Privacy</span><p class="muted">No accounts, no tracking, no internet. Your scripts are files in the app\'s own folder on this phone, and leave it only when you export or share them.</p></div>' +
      (errs.length ? '<div class="sect"><span class="lbl">Problems noticed · ' + errs.length + '</span><p class="muted">Things that went wrong inside the app. Sharing them helps fix them; they hold no script text.</p><div class="actions"><button class="btn small" data-act="errshare">Share</button><button class="btn small" data-act="errclear">Clear</button></div></div>' : '') +
      '<p class="muted" style="margin-top:22px;text-align:center">Scriptwright build ' + esc(SW.APP.BUILD) + '</p>';
  };

  UI.news = function () {
    var N = SW.NEWS;
    return head("What's new", N.title) + '<ul class="news help">' + N.items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<div class="actions"><button class="btn primary" data-act="close">Start writing</button></div>';
  };

  UI.help = function () {
    return head('How it works', '') + '<div class="help">' +
      '<h3>Writing</h3><p>The page is the script. Tap anywhere to write. Each line is an element: a scene heading, action, a character\'s name, a parenthetical, dialogue or a transition. Scene headings, names and transitions show in capitals by themselves.</p>' +
      '<h3>Changing the element</h3><ul><li>While typing, the ribbon above the keyboard has all eight: Scene, Action, Char, Paren, Dial, Trans, Dual and Note. Tap one to change the line you are on.</li>' +
      '<li>Swipe the ribbon (or the pill) left or right to step through them.</li><li>Typing <b>INT.</b> or <b>EXT.</b> and a space starts a scene heading.</li>' +
      '<li>Enter moves on the way Final Draft does: heading to action, name to dialogue, dialogue to action. Enter on an empty dialogue line turns it back into action.</li></ul>' +
      '<h3>Suggestions</h3><p>On a name line, the people in the scene are offered first, the one who spoke before last at the front. On a heading, INT. and EXT., then places you have used, then times of day. Tap one to use it. (V.O.), (O.S.) and (O.C.) switch on and off.</p>' +
      '<h3>Dual dialogue</h3><p>Two people talking at once: put the caret on the second speaker\'s name and tap Dual. A ⇆ shows beside it.</p>' +
      '<h3>Ink and the S Pen</h3><p>Tap the pen at the top of the page (or press the pen\'s button on the page) to write in ink. The pen writes, a finger scrolls. The tools take the pill\'s place: <b>pen</b> (tap it again for another colour), <b>marker</b>, <b>redline</b>, <b>eraser</b>, undo, and the hand, which lets a finger draw (then two fingers scroll). The pen\'s button, or its other end, erases. Ink belongs to the line it was written on and moves with it. Tap Done to go back to typing.</p>' +
      '<h3>Doodles</h3><p>While you write in ink, the doodle strip above the tools shows the doodles for the scene on screen; + opens the doodle pad. A scene\'s card in Structure has a Doodles button too, and shows the first one. Menu, Ink and doodles lists every scene with either, and can hide the ink while you type.</p>' +
      '<h3>Write by hand</h3><p>Menu, Write by hand: write with the S Pen in the box and the phone turns it into text (S Pen to text, in the phone\'s S Pen settings). INT. or EXT. starts a heading; a NAME alone on a line starts a speech; (quietly) under a name is a parenthetical; NAME: words works too; CUT TO: is a transition; the rest is action. It goes in after the line you were on.</p>' +
      '<h3>Hover</h3><p>Hold the pen just above a character\'s name or a scene heading (or a scene card) to see its card without tapping. Settings, S Pen turns it off, and sets what the pen\'s button does on the page.</p>' +
      '<h3>Revisions</h3><p>Menu, Revisions. Pick the next colour and start: from then on every line you change, add or cut gets an asterisk in the right margin (a cut line marks the line after it). Finish keeps the marks; the next revision marks its own changes in the next colour, and older marks stay in theirs. The switches show or hide the marks, and put each revised page on its colour of paper in page view. Clear all marks, for a clean draft, keeps a snapshot first. In Export, the PDF prints the asterisks and the revision\'s name and date on each revised page; Revised pages only prints just those.</p>' +
      '<h3>Locks and A-pages</h3><p>Menu, Locks and A-pages. <b>Lock scene numbers</b>: each scene keeps its number; a new scene after 4 is 4A, before scene 1 it is A1. <b>Lock pages</b>: each page starts where it did; text that no longer fits goes on 12A, 12B, and later pages keep their numbers. To take out a scene without renumbering, tap Omit on its card in Structure: the heading stays as OMITTED. Unlocking numbers everything in order again.</p>' +
      '<h3>Snapshots</h3><p>Menu, Snapshots. Name one and tap Keep. Compare shows what was added, cut and changed since, scene by scene. The … button puts it back (now is kept first, and Undo works), opens it as a new script, or deletes it. Up to 40 per script, on this phone.</p>' +
      '<h3>Takes</h3><p>The layers button beside the ribbon, or Menu, Takes for this line: Keep this as a take puts a copy of the line aside. Write the next version over it, then switch between them here with Use this one. A small number beside a line shows how many takes it has.</p>' +
      '<h3>Voice typing</h3><p>The microphone beside the ribbon, or Menu, Voice typing. Tap it and talk; what you say is written in the box as script, and shows how it will read. Say "new scene interior kitchen night", "Helena says we go now period", "parenthetical quietly" (or "parenthetical … end parenthetical"), "new action", "cut to", "new line", "comma", "period", "question mark". Put it in the script adds it after your line. The phone does the listening; install its offline speech pack and nothing leaves the phone.</p>' +
      '<h3>Table read</h3><p>Menu, Table read. Give each character a voice and a pitch (the play button tries it), and one to the narrator for headings and action. Read From this scene or From the top. The line being read is lit; the pill has back, pause, next and stop. Only voices on the phone are used. A scene read from its heading to its end is timed and the time kept.</p>' +
      '<h3>Scene stopwatch</h3><p>Menu, Scene stopwatch (the scene you are in), or the button on a scene\'s card. Start, stop, Keep this time. Each time shows against what the page says (about a minute a page).</p>' +
      '<h3>Analytics</h3><p>Menu, Analytics: the numbers of this script. Pages and running time; inside and outside; day and night; places; who talks most; every speaking part; who is in which scene; the pace chart (dialogue and action in each scene, tap a bar to read it); the longest scenes and speeches; scene times; and words written each day for the last 30 days (tap a day).</p>' +
      '<h3>Series and episodes</h3><p>Menu, Series and episodes. Start a series with the script you are in (it becomes episode 1), or add it to a series you have. In a series, the character cards, the plotlines (here they are the season\'s arcs), the facts and what people are to each other are shared by every episode. <b>Episodes</b>: open one, start a New episode (it comes with the series\' characters and arcs), add a script you already have, or tap … to set its season, number and logline. Share the outline sends every episode\'s logline and scenes as text. <b>Season map</b>: how many scenes each arc has in each episode; tap a number to see those scenes in Structure. <b>Series bible</b>: the characters, who is in which episode, the facts, and the series\' name. Ending a series keeps every script. In Scripts, episodes are listed under their series.</p>' +
      '<h3>Character web</h3><p>Menu, Character web. Everyone who speaks, as circles: a bigger circle speaks more, a thicker line means more scenes together and more back and forth. Tap a name to see their links and write what they are to each other (sister, boss, ex); it shows on the line. In a series, Whole series puts every episode together.</p>' +
      '<h3>Continuity</h3><p>Menu, Continuity. <b>Checks</b>: the same person given two ages, or not the age on their card; someone speaking before they are introduced in capitals; names a letter apart (MARC and MARK); the same place written two ways. Go takes you to the line. <b>Facts</b>: things that must stay true (a scar, a car), about a person or a thing, from the scene you are in; a person\'s facts show on their card in the tray. <b>Setups</b>: plant the line you are on as a setup; when it comes back, put the caret on that line and tap Paid off on this line. Setups and payoffs get a mark in the left margin, and waiting ones are listed until they pay off, across every episode of a series. <b>Echoes</b>: four or more words said or written again in another scene or episode; a callback if you meant it, a repeat to fix if not.</p>' +
      '<h3>Structure</h3><p>Menu, Structure. <b>Cards</b>: one card per scene. Drag the dots in a card\'s corner to move the scene; tap a card for its synopsis, plotlines, status, beat, shot list, and to move or delete it. <b>Beats</b>: the turns of your story; hold a card a moment and drag it anywhere, tap it to link scenes. <b>Outline</b>: acts and their scenes; + adds an act. Acts are Section lines in the script and are never printed. <b>Map</b>: every scene along the running time, one row per plotline; tap one to go there.</p>' +
      '<h3>Plotlines and templates</h3><p>Plotlines (A, B and C stories to start) colour the edge of each card; tap one above the cards to see only its scenes. Story templates (Save the Cat, Story Circle, 3-Act, Half-Hour) fill the beat board; on an empty script they also write an act heading for each act and a scene for each beat.</p>' +
      '<h3>Shot lists</h3><p>Menu, Shot list (or the button on a scene\'s card): each shot\'s kind, what we see and a sound cue. Share every shot list as text from there.</p>' +
      '<h3>Pages</h3><p>The page reflows to fit your phone. The "Page break · p. 2" markers show where a printed page would begin, using the real rules: 12 pt Courier, about 54 lines a page, no heading or name left at the bottom of a page, and speeches split with (MORE) and (CONT\'D).</p>' +
      '<h3>Scenes and characters</h3><p>Tap the scene name at the top, or the list button, to see every scene with its length in eighths of a page. Characters gives each person a card; pin cards and they wait in the tray above the page (the pin at the top opens and closes it).</p>' +
      '<h3>Scratchpad</h3><p>Lines kept for later. Send one into the script when you are ready; it lands after the line you were on.</p>' +
      '<h3>Page view</h3><p>The page button at the top (or Page view in the menu) shows the script as printed pages: US Letter or A4, 12 pt Courier Prime, 1.5" left margin, page numbers, (MORE) and (CONT\'D) where speeches cross a page, and dual dialogue side by side. Tap any line to go back to writing right there. Write on the pill takes you back too.</p>' +
      '<h3>Export</h3><p>Export in the menu (or on the pill in page view) makes a PDF, a Final Draft (.fdx) file or a Fountain file. Save puts it where you choose; Share hands it to email, messages or Drive. The PDF can have a title page, scene numbers, and a watermark with a reader\'s name, across each page or at the foot.</p>' +
      '<h3>Bringing scripts in</h3><p>Open a file takes Final Draft (.fdx), Fountain and backups; each becomes a new script. You can also open an .fdx or .fountain file from another app with Scriptwright. Final Draft settings in an opened file (page layout, SmartType and the like) are kept and go back out with it, and lines you have not changed go back out exactly as they came in.</p>' +
      '<h3>Backups</h3><p>Back up everything makes one file of all your scripts, series and snapshots; keep it somewhere safe. Back up with a password locks that file on the phone (AES-256) before it is saved: nobody can read it without the password, and there is no way to reset a forgotten one. Restore a backup asks for the password of a locked one.</p>' +
      '<h3>Keyboard</h3><ul><li><kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> step through elements</li><li><kbd>Ctrl</kbd>+<kbd>1</kbd> to <kbd>6</kbd>: Scene, Action, Character, Paren, Dialogue, Transition; <kbd>Ctrl</kbd>+<kbd>8</kbd> Note</li>' +
      '<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> dual dialogue; <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>Ctrl</kbd>+<kbd>Y</kbd> redo; <kbd>Ctrl</kbd>+<kbd>J</kbd> scenes</li></ul>' +
      '<h3>Saving</h3><p>Everything saves by itself a moment after you stop typing, and again when you leave the app.</p></div>';
  };

  UI.backLock = function () {
    return head('Back up with a password', 'Every script, series and snapshot in one locked file.') +
      '<label class="field"><span>Password</span><input id="bk1" type="password" autocomplete="new-password" maxlength="200"></label>' +
      '<label class="field"><span>The same again</span><input id="bk2" type="password" autocomplete="new-password" maxlength="200"></label>' +
      '<div class="card warn"><b>Write the password down somewhere safe.</b> Without it the backup cannot be opened, by you or by anyone. There is no way to reset it.</div>' +
      '<div class="actions"><button class="btn primary" data-act="backlockgo">Lock and save</button><button class="btn" data-act="close">Cancel</button></div>' +
      '<p class="muted">Locked on this phone with AES-256 before it is saved. Keep the file anywhere: a drive, an email to yourself. Restore a backup opens it with the password.</p>';
  };
  UI.unseal = function () {
    return head('A locked backup', 'Its password opens it.') +
      '<label class="field"><span>Password</span><input id="bkpw" type="password" autocomplete="current-password" maxlength="200"></label>' +
      '<div class="actions"><button class="btn primary" data-act="unsealgo">Open it</button><button class="btn" data-act="close">Cancel</button></div>' +
      '<p class="muted">The scripts in it are added; yours stay as they are.</p>';
  };
  UI.confirm = function (title, text, act, label, id) {
    return head(title, '') + '<p class="muted">' + text + '</p><div class="actions"><button class="btn danger" data-act="' + act + '" data-id="' + esc(id || '') + '" data-sure="1">' + label + '</button><button class="btn" data-act="close">Keep it</button></div>';
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
