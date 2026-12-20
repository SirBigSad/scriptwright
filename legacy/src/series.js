// Showrunner, on screen: a series and its episodes (with the season map and the series bible), the character web,
// and continuity (checks, facts, setups and payoffs, echoes). The numbers come from show.js.
(function (SW) {
  'use strict';
  var C = SW.C, SH = SW.SH, UI = SW.UI, ED = SW.ED, store = SW.store;
  var SR = SW.SERIES = {};
  var esc = UI.esc;
  function A() { return SW.APP; }
  function P() { return SW.APP.project; }
  function N() { return window.Native; }

  // ---------- series on disk ----------
  function ids() { var l = store.json('shows', []); return Array.isArray(l) ? l.filter(function (x) { return typeof x === 'string'; }) : []; }
  SR.get = function (id) { if (!id) return null; var j = store.json('show-' + id, null); return j ? SH.tidyShow(j) : null; };
  SR.list = function () { return ids().map(SR.get).filter(Boolean); };
  SR.put = function (sh) {
    store.put('show-' + sh.id, JSON.stringify(sh));
    var l = ids();
    if (l.indexOf(sh.id) < 0) { l.push(sh.id); store.put('shows', JSON.stringify(l)); }
  };
  SR.drop = function (id) { store.del('show-' + id); store.put('shows', JSON.stringify(ids().filter(function (x) { return x !== id; }))); };
  SR.newId = function () { var id; do { id = C.uid('h').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40); } while (store.get('show-' + id)); return id; };
  SR.cur = function () { return P() && P().show ? SR.get(P().show.id) : null; };
  function oneSeason(sid) { return SH.seasons(SH.episodes(A().index(), sid)).length < 2; }
  SR.label = function (show) { return show ? SH.label(show, oneSeason(show.id)) : ''; };

  /** The scripts a sheet looks across: the episodes of this series, or just this script. */
  function docOf(p, pid) {
    var live = p === P();
    return { pid: pid, title: p.title, show: p.show, logline: p.logline, blocks: live ? ED.peek() : p.blocks, sm: p.sm, cb: p.cb, chars: p.chars };
  }
  SR.docs = function (sid) {
    return SH.episodes(A().index(), sid).map(function (e) {
      var p = e.id === P().id ? P() : A().read(e.id);
      return p ? docOf(p, e.id) : null;
    }).filter(Boolean);
  };
  SR.group = function () { var p = P(); return p.show ? SR.docs(p.show.id) : [docOf(p, p.id)]; };
  function home() { return SR.cur() || P(); }
  /** Changes a script that may not be the one open, and saves it. */
  function withDoc(pid, fn) {
    if (pid === P().id) { fn(P()); A().touch(); A().saveNow(); return; }
    var q = A().read(pid);
    if (!q) return;
    fn(q);
    A().write(q);
  }

  // ---------- hooks from app.js ----------
  var marks = {};
  /** A script has just been opened. */
  SR.opened = function (p) {
    if (p.show) {
      var sh = SR.get(p.show.id);
      if (!sh) p.show = null;
      else if (SH.pull(p, sh)) SR.put(sh);
    }
  };
  /** Before a save: the series takes this episode's plotlines. */
  SR.saving = function (p) {
    if (!p.show) return;
    var sh = SR.get(p.show.id);
    if (sh && SH.push(p, sh)) SR.put(sh);
  };
  SR.charSaved = function (n, card) {
    var sh = SR.cur();
    if (!sh) return;
    sh.chars[n] = JSON.parse(JSON.stringify(card));
    SR.put(sh);
  };
  SR.remark = function () { try { marks = SH.cbMarks(P().id, SR.group()); } catch (e) { marks = {}; SW.err(e); } };
  SR.markFor = function (id) { return marks[id] || null; };
  /** Facts about a person or thing, for their card in the tray. */
  SR.factsFor = function (n) { var h = home(); return (h.facts || []).filter(function (f) { return f.who.toUpperCase() === String(n).toUpperCase(); }); };

  // ---------- where a line is, in words ----------
  /** "E2 · scene 4", or "Scene 4" (low: in the middle of a sentence). */
  function where(doc, i, many, low) {
    var sc = C.scenes(doc.blocks), k = C.sceneOf(sc, i), s = k >= 0 ? sc[k] : null;
    var ep = many && doc.show ? SR.label(doc.show) + ' · ' : '';
    var t = s ? 'scene ' + s.n : 'before the first scene';
    return ep + (ep || low ? t : t.charAt(0).toUpperCase() + t.slice(1));
  }
  function speaker(doc, i) {
    if (!doc.blocks[i] || doc.blocks[i].t !== 'dialogue') return '';
    for (var j = i - 1; j >= 0 && j > i - 4; j--) if (doc.blocks[j].t === 'character') return C.name(doc.blocks[j].x);
    return '';
  }
  function go(pid, i, id) { return '<button class="btn small" data-act="sgo" data-pid="' + esc(pid) + '"' + (id ? ' data-id="' + esc(id) + '"' : ' data-i="' + i + '"') + '>Go</button>'; }
  function tabs(act, cur, opts) {
    return '<div class="seg" style="margin:2px 0 12px">' + opts.map(function (o) { return '<button data-act="' + act + '" data-v="' + o[0] + '" class="' + (cur === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }

  // ---------- the series sheet ----------
  var stab = 'eps';
  SR.sheet = function () {
    var p = P(), sh = SR.cur();
    if (!sh) {
      var all = SR.list();
      return UI.head('Series', 'For a show: episodes that share their characters, plotlines and facts.') +
        '<div class="sect"><span class="lbl">Start a series with this script</span>' +
        '<label class="field"><span>The series\' name</span><input id="serName" maxlength="80" value="' + esc(p.title) + '"></label>' +
        '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="sernew">' + UI.icon('tv') + 'Start it, with this as episode 1</button></div></div>' +
        (all.length ? '<div class="sect"><span class="lbl">Or add this script to a series</span>' + all.map(function (s) {
          var eps = SH.episodes(A().index(), s.id);
          return '<div class="row"><div class="grow"><div class="t1">' + esc(s.name) + '</div><div class="t2">' + eps.length + (eps.length === 1 ? ' episode' : ' episodes') + '</div></div><button class="btn small" data-act="serjoin" data-id="' + s.id + '">Add as the next episode</button></div>';
        }).join('') + '</div>' : '') +
        '<p class="muted">In a series, character cards, plotlines (the arcs of the season), facts and relationships are shared by every episode. Continuity and the character web can look across the whole series.</p>';
    }
    var eps = SH.episodes(A().index(), sh.id), one = SH.seasons(eps).length < 2;
    return UI.head(sh.name, eps.length + (eps.length === 1 ? ' episode' : ' episodes') + ' · this is ' + SH.label(p.show, one)) +
      tabs('sertab', stab, [['eps', 'Episodes'], ['map', 'Season map'], ['bible', 'Series bible']]) +
      (stab === 'map' ? mapTab(sh) : stab === 'bible' ? bibleTab(sh) : epsTab(sh, eps, one));
  };
  function epsTab(sh, eps, one) {
    var p = P(), seasons = SH.seasons(eps), out = '';
    seasons.forEach(function (s) {
      if (!one) out += '<span class="lbl">Season ' + s + '</span>';
      out += eps.filter(function (e) { return e.show.s === s; }).map(function (e) {
        var here = e.id === p.id, q = here ? p : null, log = here ? p.logline : e.logline || '';
        return '<div class="row eprow' + (here ? ' here' : '') + '"><button class="grow" data-act="epgo" data-id="' + e.id + '" style="text-align:left"><div class="t1"><span class="epn">' + (e.show.e ? 'E' + e.show.e : 'Extra') + '</span>' + esc(e.title) + (here ? ' <span class="chip" style="height:22px;font-size:11px;margin-left:6px">Open</span>' : '') + '</div>' +
          '<div class="t2">' + (log ? esc(log) + ' · ' : '') + (e.pages || 1) + (e.pages === 1 ? ' page' : ' pages') + '</div></button>' +
          '<button class="ib" data-act="epmenu" data-id="' + e.id + '" aria-label="Episode settings">' + UI.icon('more') + '</button></div>';
      }).join('');
    });
    var outside = A().index().filter(function (e) { return !e.show; });
    return out +
      '<div class="actions"><button class="btn primary" data-act="epnew">' + UI.icon('plus') + 'New episode</button>' +
      (outside.length ? '<button class="btn" data-act="epadd">Add a script</button>' : '') +
      '<button class="btn" data-act="outshare">' + UI.icon('share') + 'Share the outline</button></div>';
  }
  function mapTab(sh) {
    SR.saving(P()); sh = SR.cur();
    var docs = SR.docs(sh.id), m = SH.seasonMap(sh, docs), one = SH.seasons(docs.map(function (d) { return { show: d.show }; })).length < 2;
    if (!sh.arcs.length) return '<p class="muted">No arcs yet. Arcs are the plotlines of the season (A story, B story and so on): tap Arcs to make them, then give scenes their plotlines on the scene cards in Structure.</p><div class="actions"><button class="btn primary" data-act="plots">Arcs</button></div>';
    var max = 1;
    m.rows.forEach(function (r) { r.n.forEach(function (v) { max = Math.max(max, v); }); });
    var head = '<tr><th></th>' + m.cols.map(function (c) { return '<th title="' + esc(c.title) + '">' + esc(SH.label(c.show, one)) + '</th>'; }).join('') + '</tr>';
    var rows = m.rows.map(function (r) {
      return '<tr><th><span class="pdot" style="background:var(--' + r.c + ')"></span>' + esc(r.name) + '</th>' + r.n.map(function (v, k) {
        var c = m.cols[k];
        return '<td><button class="mc' + (v ? '' : ' zero') + '" data-act="mapgo" data-id="' + c.pid + '" data-v="' + r.id + '" style="--a:' + (v ? (0.18 + 0.62 * v / max).toFixed(2) : 0) + ';--c:var(--' + r.c + ')" title="' + esc(r.name + ' in ' + c.title + ': ' + v + (v === 1 ? ' scene' : ' scenes')) + '">' + (v || '·') + '</button></td>';
      }).join('') + '</tr>';
    }).join('');
    var foot = '<tr class="ft"><th>No plotline</th>' + m.cols.map(function (c) { return '<td>' + (c.none || '·') + '</td>'; }).join('') + '</tr>' +
      '<tr class="ft"><th>Scenes</th>' + m.cols.map(function (c) { return '<td>' + c.scenes + '</td>'; }).join('') + '</tr>';
    return '<p class="muted" style="margin-top:0">Scenes each arc has in each episode. Tap a number to see those scenes.</p>' +
      '<div class="smap"><table>' + head + rows + foot + '</table></div>' +
      '<div class="actions"><button class="btn" data-act="plots">Arcs</button></div>';
  }
  function bibleTab(sh) {
    var docs = SR.docs(sh.id), seen = {};
    docs.forEach(function (d) {
      var mine = {};
      d.blocks.forEach(function (b) { if (b.t === 'character') { var n = C.name(b.x); if (n) mine[n] = 1; } });
      Object.keys(mine).forEach(function (n) { (seen[n] || (seen[n] = [])).push(SR.label(d.show)); });
    });
    Object.keys(sh.chars).forEach(function (n) { if (!seen[n]) seen[n] = []; });
    var names = Object.keys(seen).sort(function (a, b) { return seen[b].length - seen[a].length || (a < b ? -1 : 1); });
    return '<div class="sect" style="margin-top:0"><span class="lbl">Characters · shared by every episode</span>' +
      (names.length ? names.map(function (n) {
        var c = sh.chars[n] || {};
        return '<button class="row" data-act="charopen" data-n="' + esc(n) + '"><div class="grow"><div class="t1" style="font-family:var(--script);font-weight:700">' + esc(n) + '</div><div class="t2">' +
          (c.role ? esc(c.role) + ' · ' : '') + (seen[n].length ? 'In ' + seen[n].join(', ') : 'Not in an episode yet') + '</div></div>' + UI.icon('chev') + '</button>';
      }).join('') : '<p class="muted">Nobody yet.</p>') + '</div>' +
      '<div class="sect"><span class="lbl">Facts</span><p class="muted" style="margin:0 2px 6px">' + sh.facts.length + (sh.facts.length === 1 ? ' fact' : ' facts') + ' kept for the series (a scar, a car, who knows what).</p><div class="actions" style="margin-top:0"><button class="btn" data-act="cont" data-v="facts">Open facts</button><button class="btn" data-act="web" data-v="series">Character web</button></div></div>' +
      '<div class="sect"><span class="lbl">The series</span><label class="field"><span>Name</span><input id="serRename" maxlength="80" value="' + esc(sh.name) + '"></label>' +
      '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="serrename">Save name</button><button class="btn danger" data-act="serdel">' + UI.icon('trash') + 'End the series</button></div>' +
      '<p class="muted">Ending the series keeps every script; they just stop being episodes.</p></div>';
  }
  SR.epMenu = function (id) {
    var e = A().index().filter(function (x) { return x.id === id; })[0];
    var p = id === P().id ? P() : A().read(id);
    if (!e || !p || !p.show) return UI.head('Episode', 'It is gone.');
    return UI.head(p.title, SR.label(p.show)) +
      '<div class="two"><label class="field"><span>Season</span><input id="epS" type="number" inputmode="numeric" min="1" max="99" value="' + p.show.s + '"></label>' +
      '<label class="field"><span>Episode (0 for an extra)</span><input id="epE" type="number" inputmode="numeric" min="0" max="999" value="' + p.show.e + '"></label></div>' +
      '<label class="field"><span>Logline: the episode in a sentence</span><textarea id="epLog" rows="2" maxlength="400">' + esc(p.logline) + '</textarea></label>' +
      '<div class="actions"><button class="btn primary" data-act="epsave" data-id="' + id + '">Save</button><button class="btn" data-act="epgo" data-id="' + id + '">Open it</button><button class="btn danger" data-act="epleave" data-id="' + id + '">Take it out of the series</button></div>' +
      '<div class="actions"><button class="btn" data-act="series">Back</button></div>';
  };
  SR.addSheet = function () {
    var list = A().index().filter(function (e) { return !e.show; });
    return UI.head('Add a script', 'It becomes the next episode. Its characters and plotlines join the series.') +
      (list.length ? list.map(function (e) { return '<button class="row" data-act="epaddgo" data-id="' + e.id + '"><div class="grow"><div class="t1">' + esc(e.title) + '</div><div class="t2">' + (e.pages || 1) + (e.pages === 1 ? ' page' : ' pages') + '</div></div>' + UI.icon('plus') + '</button>'; }).join('') : '<p class="muted">Every script is in a series already.</p>') +
      '<div class="actions"><button class="btn" data-act="series">Back</button></div>';
  };
  function shareText(t) {
    if (N() && N().share) N().share(t);
    else if (navigator.share) navigator.share({ text: t }).catch(function () {});
    else UI.toast('Sharing needs the phone app.');
  }

  // ---------- the character web ----------
  var wscope = 'script', wsel = '';
  var WW = 360, WH = 300;
  SR.webSheet = function () {
    var p = P(), sh = SR.cur(), series = !!sh && wscope === 'series';
    var docs = series ? SR.docs(sh.id) : [docOf(p, p.id)];
    var web = SH.web(docs.map(function (d) { return d.blocks; }), 16);
    var rel = (sh || p).rel || {};
    var top = UI.head('Character web', series ? 'The whole series, ' + docs.length + (docs.length === 1 ? ' episode' : ' episodes') : 'This script') +
      (sh ? tabs('webscope', wscope, [['script', 'This episode'], ['series', 'Whole series']]) : '');
    if (web.nodes.length < 2) return top + '<p class="muted">The web needs two people who speak. It fills in as you write.</p>';
    if (wsel && !web.nodes.some(function (n) { return n.n === wsel; })) wsel = '';
    var pos = SH.layout(web, WW, WH), maxS = 1, maxW = 1;
    web.nodes.forEach(function (n) { maxS = Math.max(maxS, n.speeches); });
    web.edges.forEach(function (e) { maxW = Math.max(maxW, e.shared + e.talk); });
    var svg = '<svg class="web" viewBox="0 0 ' + WW + ' ' + WH + '" role="img" aria-label="Who is linked to whom">';
    web.edges.forEach(function (e) {
      var a = pos[e.a], b = pos[e.b], w = e.shared + e.talk, on = wsel && (e.a === wsel || e.b === wsel), dim = wsel && !on;
      svg += '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" class="we' + (on ? ' on' : '') + (dim ? ' dim' : '') + '" stroke-width="' + (1 + 5 * w / maxW).toFixed(1) + '"><title>' + esc(e.a + ' and ' + e.b + ': ' + e.shared + ' scenes together, ' + e.talk + ' exchanges') + '</title></line>';
      var lab = rel[e.k];
      if (lab && (on || !wsel)) svg += '<text class="wl" x="' + ((a.x + b.x) / 2).toFixed(1) + '" y="' + ((a.y + b.y) / 2 - 4).toFixed(1) + '">' + esc(lab.length > 18 ? lab.slice(0, 17) + '…' : lab) + '</text>';
    });
    web.nodes.forEach(function (n) {
      var q = pos[n.n], r = 7 + 11 * Math.sqrt(n.speeches / maxS), on = n.n === wsel, dim = wsel && !on && !web.edges.some(function (e) { return (e.a === wsel && e.b === n.n) || (e.b === wsel && e.a === n.n); });
      svg += '<g class="wn' + (on ? ' on' : '') + (dim ? ' dim' : '') + '" data-act="webpick" data-n="' + esc(n.n) + '"><circle class="hit" cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + Math.max(22, r + 6).toFixed(1) + '"></circle>' +
        '<circle cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + r.toFixed(1) + '"></circle><text x="' + q.x.toFixed(1) + '" y="' + (q.y + r + 12).toFixed(1) + '">' + esc(n.n.length > 14 ? n.n.slice(0, 13) + '…' : n.n) + '</text><title>' + esc(n.n + ': ' + n.speeches + ' speeches in ' + n.scenes + ' scenes') + '</title></g>';
    });
    svg += '</svg>';
    var key = '<p class="muted" style="margin:4px 2px 10px">A bigger circle speaks more. A thicker line: more scenes together and more back and forth. Tap a name.</p>';
    var list;
    if (wsel) {
      var me = web.nodes.filter(function (n) { return n.n === wsel; })[0];
      var mine = web.edges.filter(function (e) { return e.a === wsel || e.b === wsel; });
      list = '<div class="sect"><span class="lbl">' + esc(wsel) + ' · ' + me.speeches + (me.speeches === 1 ? ' speech' : ' speeches') + ' in ' + me.scenes + (me.scenes === 1 ? ' scene' : ' scenes') + '</span>' +
        (mine.length ? mine.map(function (e) {
          var other = e.a === wsel ? e.b : e.a;
          return '<div class="row wrow"><div class="grow"><div class="t1"><b>' + esc(other) + '</b></div><div class="t2">' + e.shared + (e.shared === 1 ? ' scene' : ' scenes') + ' together · ' + e.talk + (e.talk === 1 ? ' exchange' : ' exchanges') + '</div>' +
            '<input class="relIn" data-rel="' + esc(e.k) + '" maxlength="40" placeholder="What they are to each other: sister, boss, ex…" value="' + esc(rel[e.k] || '') + '"></div></div>';
        }).join('') + '<div class="actions"><button class="btn primary" data-act="relsave">Save what they are</button><button class="btn" data-act="webpick" data-n="">See everyone</button></div>' : '<p class="muted">Nobody shares a scene with ' + esc(wsel) + ' yet.</p>') + '</div>';
    } else {
      list = '<div class="sect"><span class="lbl">Strongest links</span>' + web.edges.slice(0, 8).map(function (e) {
        return '<button class="row" data-act="webpick" data-n="' + esc(e.a) + '"><div class="grow"><div class="t1">' + esc(e.a) + ' · ' + esc(e.b) + (rel[e.k] ? ' <span class="t2">(' + esc(rel[e.k]) + ')</span>' : '') + '</div><div class="t2">' + e.shared + (e.shared === 1 ? ' scene' : ' scenes') + ' together · ' + e.talk + (e.talk === 1 ? ' exchange' : ' exchanges') + '</div></div></button>';
      }).join('') + '</div>';
    }
    return top + svg + key + list;
  };

  // ---------- continuity ----------
  var ctab = 'checks';
  SR.contSheet = function () {
    var p = P(), sh = SR.cur(), docs = SR.group(), many = docs.length > 1;
    var head = UI.head('Continuity', sh ? 'Across ' + sh.name + ', ' + docs.length + (docs.length === 1 ? ' episode' : ' episodes') : 'This script');
    return head + tabs('ctab', ctab, [['checks', 'Checks'], ['facts', 'Facts'], ['setups', 'Setups'], ['echoes', 'Echoes']]) +
      (ctab === 'facts' ? factsTab(docs, many) : ctab === 'setups' ? setupsTab(docs, many) : ctab === 'echoes' ? echoTab(docs, many) : checksTab(docs, many, sh));
  };
  var KIND = { age: 'Age', intro: 'First appearance', name: 'Name', place: 'Place' };
  function checksTab(docs, many, sh) {
    var known = {}, rows = [], cards = sh ? sh.chars : P().chars;
    docs.forEach(function (d) {
      var f = SH.checks(d.blocks, { cards: cards, known: known });
      f.forEach(function (x) { rows.push({ d: d, f: x }); });
      d.blocks.forEach(function (b) { if (b.t === 'character') { var n = C.name(b.x); if (n) known[n] = 1; } });
    });
    if (!rows.length) return '<p class="muted">Nothing to ask about. The checks look for: the same person given two ages (or not the age on their card), someone speaking before they are introduced in capitals, names a letter apart, and the same place written two ways.</p>';
    return '<p class="muted" style="margin-top:0">' + rows.length + (rows.length === 1 ? ' thing' : ' things') + ' a script supervisor would ask about. Some may be on purpose.</p>' +
      rows.map(function (r) {
        return '<div class="row find"><div class="grow"><div class="t2"><span class="ftag">' + KIND[r.f.k] + '</span>' + esc(where(r.d, r.f.i, many)) + '</div><div class="t1">' + esc(r.f.t) + '</div></div>' + go(r.d.pid, r.f.i) + '</div>';
      }).join('');
  }
  function factsTab(docs, many) {
    var h = home(), names = {};
    docs.forEach(function (d) { d.blocks.forEach(function (b) { if (b.t === 'character') { var n = C.name(b.x); if (n) names[n] = 1; } }); });
    Object.keys(P().chars || {}).forEach(function (n) { names[n] = 1; });
    var here = sceneHere();
    var byWho = {};
    h.facts.forEach(function (f) { (byWho[f.who || 'Anything'] || (byWho[f.who || 'Anything'] = [])).push(f); });
    var whoList = Object.keys(byWho).sort();
    return '<div class="sect" style="margin-top:0"><span class="lbl">Keep a fact</span>' +
      '<label class="field"><span>About whom or what</span><input id="factWho" list="factNames" maxlength="60" autocapitalize="characters" placeholder="HELENA, the car, the house"></label>' +
      '<datalist id="factNames">' + Object.keys(names).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<label class="field"><span>The fact</span><textarea id="factX" rows="2" maxlength="600" placeholder="Left hand bandaged from the fight. Drives a green Volvo."></textarea></label>' +
      '<div class="actions" style="margin-top:0"><button class="btn primary" data-act="factadd">Keep it' + (here ? ', from scene ' + esc(here.n) : '') + '</button></div></div>' +
      (whoList.length ? whoList.map(function (w) {
        return '<div class="sect"><span class="lbl">' + esc(w) + '</span>' + byWho[w].map(function (f) {
          var d = f.from ? docs.filter(function (x) { return x.pid === f.from.pid; })[0] : null, i = -1;
          if (d) d.blocks.some(function (b, k) { if (b.id === f.from.id) { i = k; return true; } return false; });
          return '<div class="row"><div class="grow"><div class="t1">' + esc(f.x) + '</div><div class="t2">' + (i >= 0 ? 'From ' + esc(where(d, i, many, true)) : f.from ? 'Its scene is gone' : 'Throughout') + '</div></div>' +
            (i >= 0 ? go(d.pid, i) : '') + '<button class="ib" data-act="factdel" data-id="' + f.id + '" aria-label="Delete">' + UI.icon('trash') + '</button></div>';
        }).join('') + '</div>';
      }).join('') : '<p class="muted">No facts yet. Keep the things that must stay true: a scar, a car, a date, a name on a door. A person\'s facts also show on their card in the tray.</p>');
  }
  function sceneHere() { var st = A().stats(), k = C.sceneOf(st.scenes, ED.caret().i); return k >= 0 ? st.scenes[k] : null; }
  function setupsTab(docs, many) {
    var b = ED.peek()[ED.caret().i], list = SH.setups(docs);
    var open = list.filter(function (s) { return !s.paid; }), paid = list.filter(function (s) { return s.paid; });
    var cur = b && b.x.trim() ? '<div class="take now"><span class="lbl">The line you are on</span><div class="tx">' + esc(b.x.length > 160 ? b.x.slice(0, 159) + '…' : b.x) + '</div></div>' : '<p class="muted">Put the caret on a line in the script first.</p>';
    var row = function (s) {
      var d = docs[s.doc];
      return '<div class="cbrow"><div class="t2">' + (s.lost ? 'The line was cut' : esc(where(d, s.i, many))) + (s.c.note ? ' · ' + esc(s.c.note) : '') + '</div><div class="tx">' + esc(s.x.length > 200 ? s.x.slice(0, 199) + '…' : s.x) + '</div>';
    };
    return '<div class="sect" style="margin-top:0"><span class="lbl">Plant a setup</span>' + cur +
      (b && b.x.trim() ? '<label class="field"><input id="cbNote" maxlength="200" placeholder="A note, if you like: the gun in act one"></label><div class="actions" style="margin-top:0"><button class="btn primary" data-act="cbplant">Plant this line</button></div>' : '') + '</div>' +
      '<div class="sect"><span class="lbl">Waiting for a payoff · ' + open.length + '</span>' +
      (open.length ? open.map(function (s) {
        return row(s) + '<div class="actions" style="margin-top:6px">' + (b && b.x.trim() && !(s.pid === P().id && s.c.a === b.id) ? '<button class="btn small primary" data-act="cbpay" data-pid="' + s.pid + '" data-id="' + s.c.id + '">Paid off on this line</button>' : '') +
          (s.lost ? '' : go(s.pid, s.i)) + '<button class="btn small danger" data-act="cbdel" data-pid="' + s.pid + '" data-id="' + s.c.id + '">Remove</button></div></div>';
      }).join('') : '<p class="muted">Nothing waiting. Plant a line that has to come back: a promise, an object, a skill, a fear.</p>') + '</div>' +
      (paid.length ? '<div class="sect"><span class="lbl">Paid off · ' + paid.length + '</span>' + paid.map(function (s) {
        var pd = docs[s.payDoc];
        return row(s) + '<div class="t2 cbto">Pays off in ' + esc(where(pd, s.payI, many, true)) + '</div><div class="tx">' + esc(s.payX.length > 200 ? s.payX.slice(0, 199) + '…' : s.payX) + '</div>' +
          '<div class="actions" style="margin-top:6px">' + (s.lost ? '' : go(s.pid, s.i).replace('>Go<', '>The setup<')) + go(s.payPid, s.payI).replace('>Go<', '>The payoff<') + '<button class="btn small" data-act="cbunpay" data-pid="' + s.pid + '" data-id="' + s.c.id + '">Not paid off</button></div></div>';
      }).join('') + '</div>' : '') +
      '<p class="muted">A setup line has a mark in the left margin; its payoff has one too.</p>';
  }
  function echoTab(docs, many) {
    var e = SH.echoes(docs, 40);
    if (!e.length) return '<p class="muted">No words come back yet. Echoes are four or more words said or written in two different scenes' + (many ? ' or episodes' : '') + ': a callback if you meant it, a repeat to fix if not.</p>';
    return '<p class="muted" style="margin-top:0">Words that come back in another scene' + (many ? ' or episode' : '') + '. A callback if you meant it; a repeat to fix if not.</p>' +
      e.map(function (x) {
        var a = docs[x.a.doc], who = speaker(a, x.a.i);
        return '<div class="cbrow echo"><div class="tx">“' + esc(x.phrase) + '”</div><div class="t2">First ' + esc(where(a, x.a.i, many, true)) + (who ? ', ' + esc(who) : '') + ' · then ' + x.b.map(function (y) { var d = docs[y.doc], w = speaker(d, y.i); return esc(where(d, y.i, many, true)) + (w ? ', ' + esc(w) : ''); }).join('; ') + '</div>' +
          '<div class="actions" style="margin-top:6px">' + go(x.a.pid, x.a.i).replace('>Go<', '>First<') + x.b.slice(0, 3).map(function (y, k) { return go(y.pid, y.i).replace('>Go<', '>' + (k ? 'Again' : 'Then') + '<'); }).join('') + '</div></div>';
      }).join('');
  }

  // ---------- buttons ----------
  function reopen(name, html) { UI.openSheet(name, html); }
  function refresh(name) { var f = { series: SR.sheet, web: SR.webSheet, cont: SR.contSheet }[name]; if (f) UI.refreshSheet(f()); }
  SR.ACT = {
    series: function () { UI.closeDrawer(); A().saveNow(); reopen('series', SR.sheet()); },
    sertab: function (d) { stab = d.v; refresh('series'); A().buzz('seg'); },
    sernew: function () {
      var nm = ((document.getElementById('serName') || {}).value || '').trim() || P().title;
      var sh = SH.tidyShow({ id: SR.newId(), name: nm.slice(0, 80), made: Date.now() });
      P().show = { id: sh.id, s: 1, e: 1 };
      SH.pull(P(), sh); SR.put(sh);
      A().touch(); A().saveNow(); SR.remark();
      stab = 'eps'; reopen('series', SR.sheet());
      UI.toast(sh.name + ': a series, with this as episode 1.');
    },
    serjoin: function (d) {
      var sh = SR.get(d.id); if (!sh) return;
      var eps = SH.episodes(A().index(), sh.id), s = SH.seasons(eps).pop() || 1;
      P().show = { id: sh.id, s: s, e: SH.nextEp(eps, s) };
      SH.pull(P(), sh); SR.put(sh);
      A().touch(); A().saveNow(); A().refresh(); SR.remark();
      stab = 'eps'; reopen('series', SR.sheet());
      UI.toast('Now ' + SR.label(P().show) + ' of ' + sh.name + '.');
    },
    epgo: function (d) {
      if (d.id !== P().id && !A().open(d.id)) return;
      UI.closeSheet(); UI.toast('Opened ' + SR.label(P().show) + ', ' + P().title + '.');
    },
    epnew: function () {
      var sh = SR.cur(); if (!sh) return;
      var eps = SH.episodes(A().index(), sh.id), s = P().show.s, e = SH.nextEp(eps, s);
      var p = A().newScript('Episode ' + e, [C.block('transition', 'FADE IN:'), C.block('scene', '')], { title: 'Episode ' + e });
      A().project.show = { id: sh.id, s: s, e: e };
      SR.opened(A().project);
      SR.remark();
      A().touch(); A().saveNow(); A().refresh();
      UI.closeSheet();
      setTimeout(function () { ED.go(1, 0); }, 60);
      UI.toast(SR.label(A().project.show) + ' started. The series\' characters and arcs are here.');
      return p;
    },
    epadd: function () { reopen('epadd', SR.addSheet()); },
    epaddgo: function (d) {
      var sh = SR.cur(); if (!sh) return;
      var eps = SH.episodes(A().index(), sh.id), s = P().show.s;
      withDoc(d.id, function (q) { q.show = { id: sh.id, s: s, e: SH.nextEp(eps, s) }; });
      stab = 'eps'; reopen('series', SR.sheet());
      UI.toast('Added. Its characters and plotlines join the series when it is next opened.');
    },
    epmenu: function (d) { reopen('epmenu', SR.epMenu(d.id)); },
    epsave: function (d) {
      var s = +(document.getElementById('epS') || {}).value, e = +(document.getElementById('epE') || {}).value, log = ((document.getElementById('epLog') || {}).value || '').trim();
      withDoc(d.id, function (q) { if (!q.show) return; q.show.s = Math.max(1, Math.min(99, Math.floor(s) || 1)); q.show.e = Math.max(0, Math.min(999, Math.floor(e) || 0)); q.logline = log.slice(0, 400); });
      reopen('series', SR.sheet());
    },
    epleave: function (d) {
      if (!d.sure) { reopen('confirm', UI.confirm('Take it out of the series?', 'The script stays, with its own copy of the characters and plotlines.', 'epleave', 'Take it out', d.id)); return; }
      withDoc(d.id, function (q) { q.show = null; });
      SR.remark(); A().refresh();
      reopen('series', SR.sheet());
    },
    serrename: function () {
      var sh = SR.cur(), v = ((document.getElementById('serRename') || {}).value || '').trim();
      if (!sh || !v) return;
      sh.name = v.slice(0, 80); SR.put(sh); refresh('series'); UI.toast('Saved.');
    },
    serdel: function (d) {
      var sh = SR.cur(); if (!sh) return;
      if (!d.sure) { reopen('confirm', UI.confirm('End ' + sh.name + '?', 'Every script stays; they stop being episodes. Each keeps its copy of the characters and plotlines. The series\' facts and relationships go.', 'serdel', 'End the series', sh.id)); return; }
      SH.episodes(A().index(), sh.id).forEach(function (e) { withDoc(e.id, function (q) { q.show = null; }); });
      SR.drop(sh.id); SR.remark(); A().refresh();
      reopen('series', SR.sheet());
      UI.toast('The series has ended. The scripts are all still here.');
    },
    mapgo: function (d) {
      if (d.id !== P().id && !A().open(d.id)) return;
      UI.closeSheet();
      if (SW.BOARD) { SW.BOARD.open('cards'); if (SW.BOARD.ACT.stfilter) SW.BOARD.ACT.stfilter({ v: d.v }); }
    },
    outshare: function () { var sh = SR.cur(); if (sh) shareText(SH.outline(sh, SR.docs(sh.id))); },
    web: function (d) { UI.closeDrawer(); A().saveNow(); if (d && d.v) wscope = d.v; if (!SR.cur()) wscope = 'script'; wsel = ''; reopen('web', SR.webSheet()); },
    webscope: function (d) { wscope = d.v; wsel = ''; refresh('web'); A().buzz('seg'); },
    webpick: function (d) { wsel = wsel === d.n ? '' : d.n || ''; refresh('web'); A().buzz('tick'); },
    relsave: function () {
      var h = home();
      document.querySelectorAll('#sheet [data-rel]').forEach(function (f) { var k = f.getAttribute('data-rel'), v = f.value.trim().slice(0, 40); if (v) h.rel[k] = v; else delete h.rel[k]; });
      if (h === P()) A().touch(); else SR.put(h);
      refresh('web'); UI.toast('Saved.'); A().buzz('confirm');
    },
    cont: function (d) { UI.closeDrawer(); A().saveNow(); if (d && d.v) ctab = d.v; reopen('cont', SR.contSheet()); },
    ctab: function (d) { ctab = d.v; refresh('cont'); A().buzz('seg'); },
    sgo: function (d) {
      if (d.pid !== P().id && !A().open(d.pid)) return;
      var i = d.id ? ED.peek().map(function (b) { return b.id; }).indexOf(d.id) : +d.i;
      UI.closeSheet();
      if (A().S.view === 'pages') A().setView('flow');
      if (i >= 0) A().goBlock(i);
    },
    factadd: function () {
      var who = ((document.getElementById('factWho') || {}).value || '').trim(), x = ((document.getElementById('factX') || {}).value || '').trim();
      if (!x) { UI.toast('Write the fact first.'); return; }
      var h = home(), s = sceneHere();
      h.facts.push({ id: C.uid('f'), who: who.toUpperCase().slice(0, 60), x: x.slice(0, 600), at: Date.now(), from: s ? { pid: P().id, id: s.id } : null });
      if (h === P()) A().touch(); else SR.put(h);
      refresh('cont'); A().buzz('confirm'); A().redrawTray();
    },
    factdel: function (d) {
      var h = home();
      h.facts = h.facts.filter(function (f) { return f.id !== d.id; });
      if (h === P()) A().touch(); else SR.put(h);
      refresh('cont'); A().redrawTray();
    },
    cbplant: function () {
      var b = ED.peek()[ED.caret().i];
      if (!b || !b.x.trim()) return;
      SH.plant(P(), b, ((document.getElementById('cbNote') || {}).value || '').trim());
      A().touch(); SR.remark(); A().refresh(); refresh('cont'); A().buzz('confirm');
      UI.toast('Planted. Pay it off from here when it comes back.');
    },
    cbpay: function (d) {
      var b = ED.peek()[ED.caret().i]; if (!b) return;
      var me = P().id;
      withDoc(d.pid, function (q) { q.cb.forEach(function (c) { if (c.id === d.id) c.pay = { pid: me, id: b.id }; }); });
      SR.remark(); A().refresh(); refresh('cont'); A().buzz('confirm');
      UI.toast('Paid off.');
    },
    cbunpay: function (d) { withDoc(d.pid, function (q) { q.cb.forEach(function (c) { if (c.id === d.id) c.pay = null; }); }); SR.remark(); A().refresh(); refresh('cont'); },
    cbdel: function (d) { withDoc(d.pid, function (q) { q.cb = q.cb.filter(function (c) { return c.id !== d.id; }); }); SR.remark(); A().refresh(); refresh('cont'); }
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
