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
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z'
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
      r('files', 'io', 'Import and export', 'Fountain files, sharing, backups') +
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
    var A = SW.APP, list = A.index();
    return head('Scripts', 'Everything stays on this phone.') +
      '<div class="actions" style="margin:4px 0 12px"><button class="btn primary" data-act="newproj">' + UI.icon('plus') + 'New script</button><button class="btn" data-act="importf">Import Fountain</button></div>' +
      list.map(function (e) {
        var here = e.id === A.project.id;
        return '<div class="row"><button class="grow" data-act="openproj" data-id="' + e.id + '" style="text-align:left"><div class="t1">' + esc(e.title) + (here ? ' <span class="chip" style="height:22px;font-size:11px;margin-left:6px">Open</span>' : '') + '</div><div class="t2">' +
          (e.pages || 1) + (e.pages === 1 ? ' page' : ' pages') + ' · ' + when(e.saved) + '</div></button>' +
          '<button class="ib" data-act="projmenu" data-id="' + e.id + '" aria-label="More">' + UI.icon('more') + '</button></div>';
      }).join('');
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
    var r = function (act, ic, t1, t2) { return '<button class="row" data-act="' + act + '">' + UI.icon(ic) + '<div class="grow"><div class="t1">' + t1 + '</div><div class="t2">' + t2 + '</div></div></button>'; };
    return head('Import and export', 'Files go only where you send them.') +
      '<div class="sect"><span class="lbl">This script</span>' +
      r('exportf', 'file', 'Save as a Fountain file', '.fountain, the plain-text screenplay format most apps open') +
      r('sharef', 'share', 'Share as text', 'Send the Fountain text to another app') + '</div>' +
      '<div class="sect"><span class="lbl">Bring one in</span>' +
      r('importf', 'io', 'Open a Fountain file', 'Becomes a new script; nothing is replaced') + '</div>' +
      '<div class="sect"><span class="lbl">Every script</span>' +
      r('backup', 'copy', 'Back up everything', 'One .scriptwright file with all your scripts') +
      r('restore', 'inbox', 'Restore a backup', 'Adds the scripts in it; yours stay') + '</div>' +
      '<p class="muted" style="margin-top:14px">PDF and Final Draft files arrive in the next stage.</p>';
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
      '<h3>Pages</h3><p>The page reflows to fit your phone. The "Page break · p. 2" markers show where a printed page would begin, using the real rules: 12 pt Courier, about 54 lines a page, no heading or name left at the bottom of a page, and speeches split with (MORE) and (CONT\'D).</p>' +
      '<h3>Scenes and characters</h3><p>Tap the scene name at the top, or the list button, to see every scene with its length in eighths of a page. Characters gives each person a card; pin cards and they wait in the tray above the page (the pin at the top opens and closes it).</p>' +
      '<h3>Scratchpad</h3><p>Lines kept for later. Send one into the script when you are ready; it lands after the line you were on.</p>' +
      '<h3>Files</h3><p>Fountain is the plain-text screenplay format that Highland, Slugline, WriterDuet and Final Draft can open. Back up everything makes one file of all your scripts; keep it somewhere safe.</p>' +
      '<h3>Keyboard</h3><ul><li><kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> step through elements</li><li><kbd>Ctrl</kbd>+<kbd>1</kbd> to <kbd>6</kbd>: Scene, Action, Character, Paren, Dialogue, Transition; <kbd>Ctrl</kbd>+<kbd>8</kbd> Note</li>' +
      '<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> dual dialogue; <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>Ctrl</kbd>+<kbd>Y</kbd> redo; <kbd>Ctrl</kbd>+<kbd>J</kbd> scenes</li></ul>' +
      '<h3>Saving</h3><p>Everything saves by itself a moment after you stop typing, and again when you leave the app.</p></div>';
  };

  UI.confirm = function (title, text, act, label, id) {
    return head(title, '') + '<p class="muted">' + text + '</p><div class="actions"><button class="btn danger" data-act="' + act + '" data-id="' + esc(id || '') + '" data-sure="1">' + label + '</button><button class="btn" data-act="close">Keep it</button></div>';
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
