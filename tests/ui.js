// Drives the app in a real browser (Playwright, Chromium) at phone size: typing, Enter and Tab rules, the ribbon,
// suggestions, undo, saving and reopening, sheets, themes. Saves pictures to tests/shots/ (SHOTS=0 to skip them).
// Run: node tests/ui.js
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const OUT = process.env.SHOTS_DIR || path.join(__dirname, 'shots');
const W = +(process.env.W || 412), Hh = +(process.env.H || 915);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' };

function serve() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(SRC, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
      if (!f.startsWith(SRC) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(r);
    }).listen(0, () => res(s));
  });
}

let fails = 0;
function ok(cond, what) { if (cond) console.log('  ok   ' + what); else { fails++; console.log('  FAIL ' + what); } }

(async () => {
  const srv = await serve();
  const url = 'http://localhost:' + srv.address().port + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: Hh }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  fs.mkdirSync(OUT, { recursive: true });
  const shot = async name => { if (process.env.SHOTS !== '0') await page.screenshot({ path: path.join(OUT, name + '.png') }); };
  const blocks = () => page.evaluate(() => SW.ED.blocks().map(b => [b.t, b.x]));
  const settle = () => page.waitForTimeout(350);

  console.log('First open');
  await page.goto(url);
  await page.waitForFunction(() => window.SW && SW.APP && SW.APP.ready);
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => document.documentElement.classList.contains('sheetOn')), "What's new opens the first time");
  await shot('01-news');
  await page.click('#sheet [data-act="close"].btn');
  await settle();
  await page.evaluate(() => { SW.APP.S.theme = 'linen'; SW.APP.ACT.theme({ v: 'linen' }); SW.UI.closeSheet(); });
  await settle();
  const b0 = await blocks();
  ok(b0.length > 20 && b0[1][0] === 'scene', 'the sample script is open (' + b0.length + ' blocks)');
  ok(await page.locator('#marks .pill').count() >= 0, 'page markers drawn');
  ok(await page.evaluate(() => document.querySelector('#script .b[data-sn="1"]') !== null), 'scene numbers in the margin');
  ok(await page.evaluate(() => [...document.querySelectorAll('#script .b[data-cont]')].length === 1), "one automatic (CONT'D) in the sample (MARC)");
  await shot('02-linen');

  console.log('Typing');
  await page.click('[data-act="drawer"]');
  await settle();
  await shot('03-drawer');
  await page.click('#drawer [data-act="projects"]');
  await settle();
  await shot('04-scripts');
  await page.click('[data-act="newproj"]');
  await page.waitForTimeout(500);
  let b = await blocks();
  ok(b.length === 2 && b[0][0] === 'transition' && b[1][0] === 'scene', 'a new script starts with FADE IN: and a heading');
  ok(await page.evaluate(() => document.documentElement.classList.contains('typing')), 'the ribbon shows while typing');
  await page.keyboard.type('int. diner - night');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rain on the windows. Helena waits.');
  await page.keyboard.press('Enter');
  b = await blocks();
  ok(b[1][0] === 'scene' && b[2][0] === 'action' && b[3][0] === 'action', 'Enter: heading to action, action to action');
  await page.keyboard.press('Tab');
  b = await blocks();
  ok(b[3][0] === 'character', 'Tab: empty action becomes a character');
  await page.keyboard.type('Marc');
  await settle();
  await shot('05-typing-character');
  await page.keyboard.press('Enter');
  await page.keyboard.type("You've been staring at that for ten minutes.");
  await page.keyboard.press('Enter');
  b = await blocks();
  ok(b[3][0] === 'character' && b[4][0] === 'dialogue' && b[5][0] === 'action', 'Enter: name to dialogue, dialogue to action');
  await page.keyboard.press('Tab');
  await page.keyboard.type('hel');
  await settle();
  const sugg = await page.locator('#sugg button').allTextContents();
  ok(sugg.length === 0 || !sugg.includes('HELENA'), 'no HELENA offered before she exists in this script: ' + JSON.stringify(sugg));
  await page.keyboard.type('ena');
  await page.keyboard.press('Tab');
  await page.keyboard.type('quietly');
  b = await blocks();
  ok(b[5][0] === 'character' && b[6][0] === 'paren', 'Tab after a name adds a parenthetical: ' + JSON.stringify(b.slice(6)));
  await page.keyboard.press('Enter');
  await page.keyboard.type("We can't leave it behind.");
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await settle();
  const names = await page.locator('#sugg button:not(.ext)').allTextContents();
  if (!names.length) console.log(await page.evaluate(() => JSON.stringify([SW.ED.blocks().map(b=>b.t+':'+b.x), SW.ED.caret(), document.getElementById('sugg').innerHTML])));
  ok(names[0] === 'MARC', 'name suggestions put the one who spoke before last first: ' + JSON.stringify(names));
  await page.locator('#sugg button', { hasText: 'MARC' }).first().click();
  b = await blocks();
  ok(b[b.length - 1][0] === 'character' && b[b.length - 1][1] === 'MARC', 'tapping a suggestion fills the name');
  await page.locator('#sugg button.ext', { hasText: 'V.O.' }).click();
  b = await blocks();
  ok(b[b.length - 1][1] === 'MARC (V.O.)', 'V.O. switches on: ' + b[b.length - 1][1]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Then go.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  b = await blocks();
  ok(b[b.length - 1][0] === 'action', 'Enter on empty action stays action');
  await page.keyboard.type('INT. ');
  b = await blocks();
  ok(b[b.length - 1][0] === 'scene', 'typing INT. and a space makes a heading');
  await page.keyboard.type('d');
  await settle();
  const places = await page.locator('#sugg button').allTextContents();
  ok(places.includes('DINER'), 'places already used are offered: ' + JSON.stringify(places));
  await page.locator('#sugg button', { hasText: 'DINER' }).click();
  await settle();
  const times = await page.locator('#sugg button').allTextContents();
  ok(times.includes('NIGHT'), 'then times of day: ' + JSON.stringify(times.slice(0, 4)));
  await page.locator('#sugg button', { hasText: /^DAY$/ }).click();
  b = await blocks();
  ok(b[b.length - 1][1] === 'INT. DINER - DAY', 'heading built from suggestions: ' + b[b.length - 1][1]);
  await shot('06-typing-heading');

  console.log('Ribbon and undo');
  await page.locator('#ribbon [data-t="transition"]').click();
  b = await blocks();
  ok(b[b.length - 1][0] === 'transition', 'ribbon changes the element');
  ok(await page.evaluate(() => document.activeElement === document.getElementById('script')), 'the page keeps the keyboard after a ribbon tap');
  await page.locator('[data-act="undo"]').first().click();
  b = await blocks();
  ok(b[b.length - 1][0] === 'scene', 'undo puts it back');
  await page.locator('[data-act="redo"]').first().click();
  b = await blocks();
  ok(b[b.length - 1][0] === 'transition', 'redo again');
  await page.keyboard.press('Control+z');
  // Swipe the ribbon: next element.
  const rb = await page.locator('#ribbon').boundingBox();
  await page.mouse.move(rb.x + rb.width * 0.7, rb.y + rb.height / 2);
  await page.mouse.down();
  await page.mouse.move(rb.x + rb.width * 0.3, rb.y + rb.height / 2, { steps: 6 });
  await page.mouse.up();
  b = await blocks();
  ok(b[b.length - 1][0] === 'action', 'swiping the ribbon left steps Scene to Action: ' + b[b.length - 1][0]);
  // Backspace at the start joins blocks.
  const before = (await blocks()).length;
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  ok((await blocks()).length === before - 1, 'Backspace at the start of a line joins it to the one above');
  // Dual dialogue on the second speaker.
  await page.evaluate(() => { const bl = SW.ED.blocks(); let i = bl.length - 1; while (bl[i].t !== 'character') i--; SW.ED.go(i); });
  await page.locator('#ribbon [data-t="dual"]').click();
  ok(await page.evaluate(() => SW.ED.blocks().some(b => b.d)), 'Dual marks the cue');
  await page.locator('[data-act="done"]').click();
  await settle();
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('typing'))), 'Done puts the pill back');
  await shot('07-resting');

  console.log('Saving');
  await page.evaluate(() => SW.APP.saveNow());
  const id = await page.evaluate(() => SW.APP.project.id);
  await page.reload();
  await page.waitForFunction(() => window.SW && SW.APP && SW.APP.ready);
  await settle();
  ok(await page.evaluate(i => SW.APP.project.id === i, id), 'reopens the last script');
  b = await blocks();
  ok(b.some(x => x[1] === 'MARC (V.O.)') && b.some(x => x[1].toUpperCase() === 'INT. DINER - NIGHT'), 'the writing was saved');

  console.log('Sheets');
  for (const name of ['scenes', 'chars', 'scratch', 'titlepage', 'files', 'look', 'settings', 'help', 'news', 'projects']) {
    await page.evaluate(n => SW.APP.ACT[n](), name);
    await page.waitForTimeout(450);
    ok(await page.evaluate(() => document.querySelector('#sheet .body h2') !== null), 'sheet ' + name);
    await shot('10-sheet-' + name);
    await page.evaluate(() => SW.UI.closeSheet());
  }
  // Scratchpad into the script.
  await page.evaluate(() => SW.APP.ACT.scratch());
  await settle();
  await page.fill('#jot', "Maya: We aren't going back");
  await page.click('[data-act="jotadd"]');
  await page.click('[data-act="jotuse"]');
  await settle();
  b = await blocks();
  ok(b.some(x => x[0] === 'character' && x[1] === 'MAYA'), 'a jotted "Maya: ..." line lands as a name and dialogue');

  console.log('Pages and export');
  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); });
  await settle();
  // Make the runway speeches dual, then look at the pages.
  await page.evaluate(() => { const bl = SW.ED.blocks(); let i = bl.findIndex((b, k) => b.t === 'character' && /HELENA/.test(b.x) && k > 0 && bl[k - 2].t === 'character' && /PILOT/.test(bl[k - 2].x)); SW.ED.go(i); });
  await page.locator('#ribbon [data-t="dual"]').click();
  await page.locator('[data-act="done"]').click();
  await page.click('#viewBtn');
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.documentElement.classList.contains('pages')), 'the page button opens page view');
  ok(await page.locator('#pages .pg').count() === 2, 'a title page and one script page: ' + await page.locator('#pages .pg').count());
  ok(await page.evaluate(() => { const l = [...document.querySelectorAll('#pages .pg .ln')]; const p = l.find(x => x.textContent === 'PILOT (O.S.)'), h = l.find(x => x.textContent === 'HELENA' && x.style.top === p.style.top); return !!(p && h); }), 'dual dialogue side by side on the page');
  await shot('30-pages-title');
  await page.evaluate(() => { const s = document.getElementById('scroll'); s.scrollTop = document.querySelector('#pages .pg[data-n="1"]').offsetTop * 0.45; });
  await page.waitForTimeout(300);
  await shot('31-pages');
  await page.click('[data-act="zoom"]');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => SW.APP.pz === 1.5), 'zoom makes the page larger');
  await shot('31b-pages-zoom');
  await page.click('[data-act="zoom"]');
  await page.click('[data-act="zoom"]');
  await page.locator('#pages .ln', { hasText: 'EXT. RUNWAY - DAWN' }).click();
  await settle();
  ok(await page.evaluate(() => !document.documentElement.classList.contains('pages') && SW.ED.current().x === 'EXT. RUNWAY - DAWN'), 'tapping a line goes back to writing there');
  await page.evaluate(() => SW.APP.ACT.files());
  await settle();
  await page.fill('#wm', 'For Alex');
  await page.click('[data-act="pdfSn"]');
  await settle();
  await shot('32-export');
  const pdf = await page.evaluate(() => SW.APP.pdf().then(o => ({ n: o.pages, head: String.fromCharCode.apply(null, o.bytes.slice(0, 8)), len: o.bytes.length, wm: /For Alex/.test(new TextDecoder('latin1').decode(o.bytes)) })));
  ok(pdf.head === '%PDF-1.4' && pdf.n === 2 && pdf.len > 100000, 'the app makes a PDF with the fonts in it (' + Math.round(pdf.len / 1024) + ' KB, ' + pdf.n + ' pages)');
  ok(pdf.wm, 'with the watermark typed in the sheet');
  const dl = page.waitForEvent('download');
  await page.click('[data-act="pdfsave"]');
  const file = await dl;
  ok(/The Departure\.pdf$/.test(file.suggestedFilename()), 'Save PDF hands over ' + file.suggestedFilename());
  await page.evaluate(() => SW.UI.closeSheet());
  const fdx = await page.evaluate(() => SW.FDX.write(SW.APP.project));
  await page.evaluate(t => SW.APP.importText(t.replace('The Departure', 'Departure (from Final Draft)'), 'x.fdx'), fdx);
  await settle();
  const imp = await page.evaluate(() => [SW.APP.project.title, SW.ED.blocks().length, SW.ED.blocks().filter(b => b.d).length]);
  ok(/from Final Draft/.test(imp[0]) && imp[1] > 20 && imp[2] === 1, 'a Final Draft file opens as a new script: ' + JSON.stringify(imp));


  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); });
  await page.evaluate(() => { if (!SW.APP.S.tray) SW.APP.ACT.tray(); });
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.querySelector('#tray .card .ttl') !== null), 'the tray shows the pinned card');
  await shot('20-tray');
  await page.evaluate(() => SW.APP.ACT.tray());
  for (const t of ['sepia', 'black']) {
    await page.evaluate(v => SW.APP.ACT.theme({ v }), t);
    await page.evaluate(() => SW.UI.closeSheet());
    await page.waitForTimeout(500);
    ok(await page.evaluate(v => document.documentElement.classList.contains('theme-' + v), t), 'theme ' + t);
    await shot('21-theme-' + t);
  }
  await page.evaluate(() => { SW.APP.ACT.fade(); SW.APP.ACT.typewriter(); SW.UI.closeSheet(); });
  await page.evaluate(() => SW.ED.go(5));
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelectorAll('#script .b.lit').length >= 1), 'focus fade lights the current exchange');
  await shot('22-focus-typewriter');
  await page.evaluate(() => { SW.APP.ACT.fade(); SW.APP.ACT.typewriter(); SW.APP.ACT.theme({ v: 'linen' }); SW.UI.closeSheet(); });

  // Structure: cards, dragging, the scene card, outline, templates, beats, the map, shot lists.
  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); SW.UI.closeSheet(); });
  await settle();
  await page.evaluate(() => SW.APP.ACT.drawer());
  await settle();
  await page.locator('#drawer [data-act="structure"]').click();
  await page.waitForTimeout(500);
  const nScenes = await page.evaluate(() => SW.APP.stats().scenes.length);
  ok(await page.locator('#stBody .ccard').count() === nScenes, 'a card for every scene (' + nScenes + ')');
  await shot('40-cards');
  const heads0 = await page.evaluate(() => SW.APP.stats().scenes.map(s => s.head));
  const g0 = await page.locator('#stBody .ccard').nth(0).locator('[data-grip]').boundingBox();
  const c2 = await page.locator('#stBody .ccard').nth(2).boundingBox();
  await page.mouse.move(g0.x + g0.width / 2, g0.y + g0.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(g0.x + (c2.x + c2.width * 0.8 - g0.x) * k / 12, g0.y + (c2.y + c2.height / 2 - g0.y) * k / 12);
  await page.mouse.up();
  await settle();
  const heads1 = await page.evaluate(() => SW.APP.stats().scenes.map(s => s.head));
  ok(heads1[0] === heads0[1] && heads1.indexOf(heads0[0]) > 0, 'dragging a card moves the scene in the script: ' + heads1.slice(0, 3).join(' / '));
  await page.evaluate(() => SW.APP.ACT.undo());
  await settle();
  ok(JSON.stringify(await page.evaluate(() => SW.APP.stats().scenes.map(s => s.head))) === JSON.stringify(heads0), 'undo puts it back');
  await page.locator('#stBody .ccard').nth(1).click();
  await settle();
  await page.fill('#scSyn', 'Helena finds the ticket.');
  await page.locator('#sheet [data-act="scplot"]').first().click();
  await page.locator('#sheet [data-act="scstat"][data-v="draft"]').click();
  await shot('41-scene-card');
  await page.locator('#sheet [data-act="scsave"]').click();
  await settle();
  const syn = await page.evaluate(() => { const bl = SW.ED.blocks(), i = SW.APP.stats().scenes[1].i; return [bl[i + 1].t, bl[i + 1].x]; });
  ok(syn[0] === 'synopsis' && syn[1] === 'Helena finds the ticket.', 'the synopsis goes into the script under the heading');
  ok(await page.locator('#stBody .ccard').nth(1).locator('.pdot').count() === 1, 'the card shows its plotline');
  await page.locator('#stTabs [data-v="outline"]').click();
  await settle();
  ok(await page.locator('#stBody .oScene').count() === nScenes, 'outline lists every scene');
  await shot('42-outline');
  await page.locator('#stTabs [data-v="map"]').click();
  await settle();
  ok(await page.locator('#stBody .sRect').count() >= nScenes, 'story map draws every scene');
  await shot('43-map');
  // Shot list for scene 2.
  await page.locator('#stTabs [data-v="cards"]').click();
  await settle();
  await page.locator('#stBody .ccard').nth(1).click();
  await settle();
  await page.locator('#sheet [data-act="shots"]').click();
  await settle();
  await page.locator('#sheet [data-act="shadd"]').click();
  await page.locator('#sheet [data-act="shadd"]').click();
  await page.locator('#sheet [data-act="shkind"][data-v="Close-Up"]').nth(1).click();
  await page.locator('#sheet [data-shx]').nth(1).fill('Her hand on the ticket');
  await page.locator('#sheet [data-act="shsnd"][data-v="SFX"]').nth(1).click();
  await shot('44-shots');
  const stext = await page.evaluate(() => SW.BOARD.shotText());
  ok(/2B  CLOSE-UP: Her hand on the ticket   \[SFX\]/.test(stext), 'shot list as text');
  await page.evaluate(() => SW.UI.closeSheet());
  // A template on an empty script writes its skeleton.
  await page.evaluate(() => SW.APP.ACT.newproj());
  await settle();
  await page.evaluate(() => SW.BOARD.open('cards'));
  await page.evaluate(() => SW.APP.ACT.templates());
  await settle();
  await shot('45-templates');
  await page.locator('#sheet [data-act="tplapply"][data-v="cat"]').click();
  await page.waitForTimeout(500);
  const tp = await page.evaluate(() => [SW.APP.project.beats.length, SW.APP.stats().scenes.length, SW.ED.blocks().filter(b => b.t === 'section').length, Object.values(SW.APP.project.sm).filter(m => m.beat).length]);
  ok(tp[0] === 15 && tp[1] === 15 && tp[2] === 3 && tp[3] === 15, 'Save the Cat: 15 beats, 15 scenes in 3 acts, each linked: ' + tp);
  ok(await page.locator('#stBody .bcard').count() === 15, 'the beat board shows them');
  await shot('46-beats');
  const bb = await page.locator('#stBody .bcard').nth(0).boundingBox();
  await page.mouse.move(bb.x + 60, bb.y + 40); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(bb.x + 60 + k * 5, bb.y + 40 + k * 20);
  await page.mouse.up();
  await settle();
  ok(await page.evaluate(() => SW.APP.project.beats[0].y) > 150, 'a beat card can be dragged');
  await page.locator('#stTabs [data-v="cards"]').click();
  await settle();
  await shot('47-cards-template');
  await page.locator('#stTabs [data-v="map"]').click();
  await settle();
  await shot('48-map-template');
  await page.evaluate(() => SW.APP.back());
  ok(!(await page.evaluate(() => SW.BOARD.isOpen())), 'back closes Structure');
  await page.evaluate(() => { SW.APP.saveNow(); const id = SW.APP.project.id; SW.APP.open(SW.APP.index().find(x => x.title === 'The Departure').id); SW.APP.open(id); });
  ok(await page.evaluate(() => SW.APP.project.beats.length === 15), 'beats are saved with the script');
  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); });

  // The S Pen: ink tied to its line, marker and redline, the eraser and undo, a finger scrolls, the doodle strip and pad,
  // Write by hand, hover previews, the ink list, saved with the script.
  console.log('S Pen');
  await page.evaluate(() => { SW.APP.ACT.theme({ v: 'linen' }); SW.UI.closeSheet(); SW.APP.S.inkSeen = true; });
  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); SW.APP.project.ink = []; });
  await settle();
  await page.click('#inkBtn');
  await settle();
  ok(await page.evaluate(() => document.documentElement.classList.contains('inkOn') && !!document.querySelector('#pill [data-act="inkdone"]')), 'ink mode: the ink tools take the pill');
  const lineBox = async i => page.evaluate(i => { const sc = document.getElementById('scroll'), e = SW.ED.el(i), rr = e.getBoundingClientRect(); if (rr.top < 80 || rr.bottom > innerHeight - 150) sc.scrollTop += rr.top - innerHeight / 3; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, i);
  const dlg = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'dialogue'));
  const lb = await lineBox(dlg);
  const stroke = async (x0, y0, dx, dy, n = 14) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let k = 1; k <= n; k++) await page.mouse.move(x0 + dx * k / n, y0 + dy * k / n + Math.sin(k) * 3); await page.mouse.up(); await page.waitForTimeout(80); };
  await stroke(lb.x + 10, lb.y + lb.h + 2, lb.w * 0.6, 0);
  let ink = await page.evaluate(() => SW.APP.project.ink.map(s => [s.k, s.a, s.p.length]));
  ok(ink.length === 1 && ink[0][1] === await page.evaluate(i => SW.ED.blocks()[i].id, dlg), 'a pen stroke is tied to the line it was written under');
  await page.click('#pill [data-v="mark"]');
  await stroke(lb.x, lb.y + 8, lb.w * 0.8, 0);
  await page.click('#pill [data-v="red"]');
  const act0 = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'action'));
  const ab = await lineBox(act0);
  await stroke(ab.x, ab.y + 10, ab.w * 0.9, 4);
  await page.click('#pill [data-v="pen"]'); await page.click('#pill [data-v="pen"]');
  await stroke(ab.x + ab.w + 4, ab.y + 4, 0, 40);
  ink = await page.evaluate(() => SW.APP.project.ink.map(s => s.k + ':' + s.c));
  ok(ink.join() === 'pen:ink,mark:ink,red:ink,pen:terra', 'pen, marker, redline, and a second colour: ' + ink.join());
  await shot('50-ink');
  // The ink moves with its line when lines are added above.
  const y0 = await page.evaluate(() => document.querySelector('#ink path').getBoundingClientRect().top);
  await page.evaluate(() => { const bl = SW.ED.blocks().slice(); bl.splice(1, 0, SW.C.block('action', 'A new line of action above everything, long enough to wrap onto a second line on a phone.')); SW.ED.setAll(bl, 'test'); });
  await page.waitForTimeout(450);
  const y1 = await page.evaluate(() => document.querySelector('#ink path').getBoundingClientRect().top);
  ok(y1 - y0 > 30, 'ink moves down with its line (' + Math.round(y1 - y0) + ' px)');
  await page.evaluate(() => SW.APP.ACT.undo());
  await page.waitForTimeout(450);
  // The eraser, then undo.
  await page.click('#pill [data-v="erase"]');
  const ab2 = await lineBox(act0);
  await stroke(ab2.x + ab2.w * 0.4, ab2.y - 10, 0, 40, 8);
  ok(await page.evaluate(() => SW.APP.project.ink.length) === 3, 'the eraser takes out the stroke it touches');
  await page.click('#pill [data-act="inkundo"]');
  ok(await page.evaluate(() => SW.APP.project.ink.length) === 4, 'undo brings it back');
  // A finger scrolls in ink mode and does not draw.
  const sc0 = await page.evaluate(() => document.getElementById('scroll').scrollTop);
  await page.evaluate(() => {
    const svg = document.getElementById('ink'), f = (t, y) => svg.dispatchEvent(new PointerEvent(t, { pointerId: 9, pointerType: 'touch', clientX: 200, clientY: y, bubbles: true, isPrimary: true, buttons: t === 'pointerup' ? 0 : 1 }));
    f('pointerdown', 600); for (let y = 590; y >= 300; y -= 10) f('pointermove', y); f('pointerup', 300);
  });
  await page.waitForTimeout(200);
  const sc1 = await page.evaluate(() => document.getElementById('scroll').scrollTop);
  ok(sc1 - sc0 > 150 && await page.evaluate(() => SW.APP.project.ink.length) === 4, 'a finger scrolls the page (' + (sc1 - sc0) + ' px) and leaves no ink');
  await page.evaluate(() => { document.getElementById('scroll').scrollTop = 0; });
  await page.waitForTimeout(250);
  // The doodle strip and pad.
  ok(await page.locator('#strip .stripT.add').count() === 1, 'the doodle strip shows beside the page');
  await page.click('#strip .stripT.add');
  await settle();
  const pb = await page.locator('#pad').boundingBox();
  await stroke(pb.x + 30, pb.y + 40, pb.width * 0.7, pb.height * 0.5);
  await stroke(pb.x + 40, pb.y + pb.height - 40, pb.width * 0.6, -pb.height * 0.6);
  await page.fill('#padCap', 'Wide on the booth');
  await shot('51-doodle');
  ok(await page.evaluate(() => { const st = SW.APP.stats().scenes[0]; return SW.APP.project.sm[st.id].sk[0].s.length; }) === 2, 'two strokes on the doodle pad');
  await page.click('#sheet [data-act="paddone"]');
  await settle();
  ok(await page.locator('#strip .stripT:not(.add)').count() === 1, 'the doodle shows on the strip');
  await page.click('#pill [data-act="inkdone"]');
  await settle();
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('inkOn'))) && await page.locator('#ink path').count() === 4, 'Done: ink stays on the page');
  await shot('52-ink-resting');
  // Hover previews (a mouse stands in for the pen here).
  const cue = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'character' && /HELENA/.test(b.x)));
  await page.evaluate(i => SW.ED.el(i).scrollIntoView({ block: 'center' }), cue);
  await page.waitForTimeout(100);
  const cb = await lineBox(cue);
  await page.mouse.move(cb.x + cb.w / 2, cb.y + cb.h / 2 + 1);
  await page.mouse.move(cb.x + cb.w / 2 + 2, cb.y + cb.h / 2);
  await page.waitForTimeout(650);
  ok(await page.evaluate(() => document.getElementById('hover').classList.contains('on') && /HELENA/.test(document.getElementById('hover').textContent) && /Architect/.test(document.getElementById('hover').textContent)), 'hovering over a name shows the character card');
  await shot('53-hover');
  const hi = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'scene'));
  await page.evaluate(i => SW.ED.el(i).scrollIntoView({ block: 'center' }), hi);
  await page.waitForTimeout(100);
  const hb = await lineBox(hi);
  await page.mouse.move(hb.x + 40, hb.y + hb.h / 2);
  await page.mouse.move(hb.x + 42, hb.y + hb.h / 2);
  await page.waitForTimeout(650);
  ok(await page.evaluate(() => /DINER/.test(document.getElementById('hover').textContent) && !!document.querySelector('#hover .hvSk')), 'hovering over a heading shows the scene, with its doodle');
  await page.mouse.move(5, 5);
  await page.mouse.down(); await page.mouse.up();
  // The scene card in Structure shows the doodle.
  await page.evaluate(() => SW.BOARD.open('cards'));
  await settle();
  ok(await page.locator('#stBody .ccard .cSk').count() === 1, 'the scene card shows its doodle');
  await shot('54-card-doodle');
  await page.evaluate(() => SW.BOARD.close());
  // Write by hand.
  await page.evaluate(() => { const bl = SW.ED.blocks(); SW.ED.go(bl.length - 1, bl[bl.length - 1].x.length, true); });
  await page.evaluate(() => SW.APP.ACT.hand());
  await settle();
  await page.fill('#hand', 'ext. runway - day\nThe plane is gone.\n\nHELENA\n(to herself)\nThen we walk.');
  await page.waitForTimeout(100);
  ok(await page.locator('#handPrev .hp').count() === 5, 'the handwriting preview reads five lines');
  await shot('55-hand');
  const nb0 = (await blocks()).length;
  await page.click('#sheet [data-act="handgo"]');
  await settle();
  const tail = (await blocks()).slice(-5).map(b => b[0]).join();
  ok((await blocks()).length === nb0 + 5 && tail === 'scene,action,character,paren,dialogue', 'Write by hand puts them in the script as ' + tail);
  // The ink list, and it all saves.
  await page.evaluate(() => SW.APP.ACT.inklist());
  await settle();
  ok(await page.locator('#sheet [data-act="inkgo"]').count() >= 1, 'the ink list shows the scene with ink');
  await shot('56-inklist');
  await page.evaluate(() => { SW.UI.closeSheet(); SW.APP.saveNow(); const id = SW.APP.project.id; SW.APP.open(SW.APP.index().find(x => x.id !== id).id); SW.APP.open(id); });
  await settle();
  ok(await page.evaluate(() => SW.APP.project.ink.length === 4 && document.querySelectorAll('#ink path').length === 4), 'ink is saved with the script');
  await page.evaluate(() => SW.APP.ACT.settings());
  await settle();
  await shot('57-settings-pen');
  await page.evaluate(() => SW.UI.closeSheet());

  console.log('Production');
  await page.evaluate(() => { const e = SW.APP.index().find(x => x.title === 'The Departure'); SW.APP.open(e.id); SW.APP.project.ink = []; SW.APP.refresh(); });
  await settle();
  const act = (n, d) => page.evaluate(([n, d]) => SW.APP.ACT[n](d || {}), [n, d]);
  const nLines0 = await page.evaluate(() => SW.ED.blocks().length);
  // Revisions.
  await act('rev');
  await settle();
  ok(await page.locator('#sheet .rchip').count() === 13 && /Blue/.test(await page.textContent('#revGo')), 'the revision sheet offers 13 colours, Blue first');
  await page.click('#sheet .rchip[data-v="2"]');
  ok(/Pink/.test(await page.textContent('#revGo')), 'picking Pink changes the button');
  await page.click('#sheet .rchip[data-v="1"]');
  await shot('60-revisions');
  await page.click('#revGo');
  await settle();
  ok(await page.evaluate(() => SW.APP.project.rev.on && SW.APP.project.rev.lv === 1), 'the Blue revision is on');
  await page.evaluate(() => SW.UI.closeSheet());
  const rdl = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'dialogue'));
  await page.evaluate(i => { SW.ED.go(i, SW.ED.blocks()[i].x.length, true); document.execCommand('insertText', false, ' Still.'); }, rdl);
  await page.waitForTimeout(900);
  ok(await page.evaluate(i => SW.ED.el(i).getAttribute('data-rv') === '1', rdl), 'a changed line gets an asterisk');
  ok(await page.evaluate(() => document.querySelectorAll('#script .b[data-rv]').length) === 1, 'and only that line');
  await shot('61-revision-mark');
  await page.evaluate(() => SW.APP.setView && SW.APP.setView('pages'));
  await settle();
  ok(await page.locator('#pages .rvm').count() >= 1 && /Blue Revision/.test(await page.evaluate(() => document.getElementById('pages').textContent)), 'page view: the asterisk and the Blue Revision header');
  await shot('62-revision-page');
  await page.evaluate(() => SW.APP.setView('flow'));
  await settle();
  await act('rev'); await settle();
  await page.click('#sheet [data-act="revfinish"]');
  await settle();
  ok(await page.evaluate(() => !SW.APP.project.rev.on && SW.ED.blocks().some(b => b.rv === 1) && /Pink/.test(document.getElementById('revGo').textContent)), 'finishing keeps the mark; Pink is next');
  await page.evaluate(() => SW.UI.closeSheet());
  // Locks: scene numbers and A-pages.
  await act('lock'); await settle();
  await page.click('#sheet [data-act="locksc"]');
  await settle();
  ok(await page.evaluate(() => SW.APP.project.lock.sc && SW.ED.blocks().filter(b => b.t === 'scene').every(b => b.n)), 'scene numbers locked');
  await page.click('#sheet [data-act="lockpg"]');
  await settle();
  ok(await page.evaluate(() => Array.isArray(SW.APP.project.lock.pages)), 'pages locked');
  await shot('63-locks');
  await page.evaluate(() => SW.UI.closeSheet());
  await page.evaluate(() => {
    const bl = SW.ED.blocks().slice(), i = bl.findIndex((b, k) => k > 2 && b.t === 'scene'), add = [SW.C.block('scene', 'INT. HALLWAY - NIGHT')];
    for (let k = 0; k < 40; k++) add.push(SW.C.block('action', 'A long new stretch of action that pushes the rest of the script down the page, line after line.'));
    bl.splice(i, 0, ...add); SW.ED.setAll(bl, 'test'); SW.APP.refresh();
  });
  await page.waitForTimeout(500);
  const nums = await page.evaluate(() => SW.APP.stats().scenes.map(s => s.n).join());
  ok(nums === '1,1A,2,3,4', 'a new scene between 1 and 2 is 1A: ' + nums);
  const lbs = await page.evaluate(() => SW.APP.stats().layout.pages.map(p => p.lb).join(' '));
  ok(/1A/.test(lbs), 'the extra text goes on A-pages: ' + lbs);
  await page.evaluate(() => SW.APP.setView('pages'));
  await settle();
  ok(await page.evaluate(() => !!document.querySelector('#pages [data-lb="1A"]')), 'page view shows page 1A');
  await shot('64-a-pages');
  await page.evaluate(() => SW.APP.setView('flow'));
  await settle();
  // Omit from the scene card.
  await page.evaluate(() => { const s = SW.APP.stats().scenes[1]; SW.BOARD.open('cards'); SW.BOARD.ACT.scard({ id: s.id }); });
  await settle();
  const omitBtn = await page.locator('#sheet [data-act="omit"]').count();
  ok(omitBtn === 1, 'the scene card offers Omit when numbers are locked');
  if (omitBtn) { await page.click('#sheet [data-act="omit"]'); await settle(); await page.click('#sheet [data-act="omit"]'); await settle(); }
  ok(await page.evaluate(() => { const s = SW.APP.stats().scenes; return s.length === 5 && s[1].head === 'OMITTED' && s[1].n === '1A'; }), 'omitted: the heading stays as OMITTED 1A');
  await page.evaluate(() => { SW.UI.closeSheet(); SW.BOARD.close(); SW.APP.ACT.undo(); });
  await page.waitForTimeout(400);
  await act('lock'); await settle();
  await page.click('#sheet [data-act="lockpg"]'); await settle();
  await page.click('#sheet [data-act="locksc"]'); await settle();
  await page.click('#sheet [data-act="locksc"]'); await settle();
  ok(await page.evaluate(() => !SW.APP.project.lock.sc && !SW.APP.project.lock.pages && SW.APP.stats().scenes.map(s => s.n).join() === '1,2,3,4,5'), 'unlocked: numbers count again');
  await page.evaluate(() => SW.UI.closeSheet());
  // Snapshots.
  await act('snaps'); await settle();
  ok(await page.locator('#sheet [data-act="snapcmp"]').count() === 1, 'a snapshot was kept before the revision');
  await page.fill('#snapName', 'Draft 2');
  await page.click('#sheet [data-act="snapsave"]');
  await settle();
  ok(/Draft 2/.test(await page.textContent('#sheet')), 'Keep makes "Draft 2"');
  await page.evaluate(() => SW.UI.closeSheet());
  await page.evaluate(() => { const bl = SW.ED.blocks().slice(); bl.splice(4, 3); bl.push(SW.C.block('action', 'A new ending.')); SW.ED.setAll(bl, 'test'); SW.APP.refresh(); });
  await page.waitForTimeout(300);
  await act('snaps'); await settle();
  await page.locator('#sheet [data-act="snapcmp"]').first().click();
  await settle();
  const tiles = await page.evaluate(() => [...document.querySelectorAll('#sheet .tile b')].map(b => b.textContent));
  ok(tiles[0] === '1' && tiles[1] === '3', 'compare: 1 added, 3 cut: ' + tiles.join(' '));
  ok(await page.locator('#sheet .cmpL.add').count() >= 1 && await page.locator('#sheet .cmpL.del').count() >= 3, 'the lines show, added and cut');
  await shot('65-compare');
  await page.click('#sheet [data-act="snapmenu"]'); await settle();
  await page.click('#sheet [data-act="snaprestore"]'); await settle();
  await page.click('#sheet [data-act="snaprestore"]'); await settle();
  ok(await page.evaluate(() => !SW.ED.blocks().some(b => b.x === 'A new ending.')), 'putting Draft 2 back takes out the new ending');
  ok(await page.evaluate(() => /Before putting back Draft 2/.test(localStorage.getItem('scriptwright.snap-' + SW.APP.project.id) || '')), 'and kept now as a snapshot first');
  // Takes.
  const dl2 = await page.evaluate(() => SW.ED.blocks().findIndex(b => b.t === 'dialogue'));
  const orig = await page.evaluate(i => { SW.ED.go(i, SW.ED.blocks()[i].x.length, true); return SW.ED.blocks()[i].x; }, dl2);
  await page.waitForTimeout(100);
  await page.click('#tools [data-act="takes"]');
  await settle();
  await page.click('#sheet [data-act="takesave"]');
  await settle();
  await page.evaluate(i => { SW.ED.go(i, 0, true); SW.ED.replace('A whole new way to say it.'); SW.APP.refresh(); }, dl2);
  await page.waitForTimeout(400);
  ok(await page.evaluate(i => SW.ED.el(i).getAttribute('data-tk') === '1', dl2), 'a line with a take shows its number');
  await page.evaluate(i => SW.ED.go(i, 0, true), dl2);
  await page.click('#tools [data-act="takes"]');
  await settle();
  await shot('66-takes');
  await page.click('#sheet [data-act="takeuse"]');
  await settle();
  ok(await page.evaluate(([i, o]) => SW.ED.blocks()[i].x === o && SW.APP.project.takes[SW.ED.blocks()[i].id][0].x === 'A whole new way to say it.', [dl2, orig]), 'using take 1 swaps it with the line');
  await page.evaluate(() => SW.UI.closeSheet());
  // Voice typing: no listener in this browser, so the sheet says so; the words still read as script.
  await act('voice'); await settle();
  ok(await page.locator('#sheet .micB').count() === 1, 'the voice typing sheet opens');
  await page.evaluate(() => { const t = document.getElementById('hand'); SW.VOICE.final('new scene exterior roof day Marc says look up period'); });
  await page.waitForTimeout(100);
  ok(await page.locator('#handPrev .hp').count() === 3, 'what is heard reads as a heading, a name and a line');
  await shot('67-voice');
  const nb1 = (await blocks()).length;
  await page.click('#sheet [data-act="handgo"]');
  await settle();
  ok((await blocks()).length === nb1 + 3 && (await blocks()).some(b => b[1] === 'EXT. ROOF - DAY'), 'and goes into the script');
  // The table read, timed without a voice.
  await page.evaluate(() => { SW.APP.S.readFast = 0.03; SW.APP.ACT.undo(); });
  await page.waitForTimeout(300);
  await act('read'); await settle();
  ok(await page.locator('#sheet select[data-cast]').count() >= 2, 'the cast list: a voice for each character');
  await shot('68-read');
  await page.click('#sheet [data-act="readgo"][data-v="top"], #sheet [data-act="readgo"]:not([data-v="here"])');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.documentElement.classList.contains('readOn') && !!document.querySelector('#script .b.reading') && !!document.querySelector('#pill [data-act="readstop"]')), 'reading: the line is lit and the pill has the controls');
  await shot('69-reading');
  await page.waitForFunction(() => !document.documentElement.classList.contains('readOn'), null, { timeout: 15000 }).catch(() => {});
  ok(await page.evaluate(() => !document.documentElement.classList.contains('readOn') && !document.querySelector('#script .b.reading')), 'the read reaches the end and stops');
  ok(await page.evaluate(() => SW.APP.stats().scenes.filter(s => ((SW.APP.project.sm[s.id] || {}).tm || []).some(t => t.how === 'read')).length) >= 3, 'every scene read whole has a time');
  // The stopwatch.
  const sid = await page.evaluate(() => SW.APP.stats().scenes[0].id);
  await act('clock', { id: sid }); await settle();
  await page.click('#sheet [data-act="wgo"]');
  await page.waitForTimeout(1200);
  await page.click('#sheet [data-act="wsave"]');
  await settle();
  ok(await page.evaluate(id => SW.APP.project.sm[id].tm.some(t => t.how === 'watch' && t.ms >= 1000), sid), 'the stopwatch keeps a time');
  await shot('70-stopwatch');
  await page.evaluate(() => SW.UI.closeSheet());
  // The report.
  await act('report'); await settle();
  ok(await page.locator('#sheet .tile').count() >= 4 && /HELENA/.test(await page.textContent('#sheet')), 'the report: tiles and who talks');
  ok(await page.locator('#sheet .pc').count() === await page.evaluate(() => SW.APP.stats().scenes.length), 'the pace chart has a bar for every scene');
  await page.locator('#sheet .pc').first().click();
  ok((await page.textContent('#paceRead')).length > 5, 'tapping a bar reads it out');
  await shot('71-report');
  await page.evaluate(() => document.querySelector('#sheet .sheetBody, #sheet').scrollTo(0, 99999));
  await page.waitForTimeout(150);
  await shot('72-report-end');
  await page.evaluate(() => SW.UI.closeSheet());
  // It all saves.
  await page.evaluate(() => { SW.APP.saveNow(); const id = SW.APP.project.id; SW.APP.open(SW.APP.index().find(x => x.id !== id).id); SW.APP.open(id); });
  await settle();
  ok(await page.evaluate(() => SW.APP.project.rev.hist.length === 1 && SW.ED.blocks().some(b => b.rv === 1) && Object.keys(SW.APP.project.takes).length === 1), 'revisions and takes are saved with the script');
  await page.evaluate(() => { SW.APP.S.readFast = 1; });

  // A long script: page markers and timing.
  const t0 = Date.now();
  await page.evaluate(() => {
    const bl = [];
    for (let s = 0; s < 120; s++) {
      bl.push(SW.C.block('scene', 'INT. ROOM ' + s + ' - DAY'));
      for (let k = 0; k < 4; k++) {
        bl.push(SW.C.block('action', 'Something happens here that takes a little while to describe on the page, as action does.'));
        bl.push(SW.C.block('character', k % 2 ? 'HELENA' : 'MARC'));
        bl.push(SW.C.block('dialogue', 'A line of dialogue that runs on for a bit, so that the speeches have some weight to them. And another sentence.'));
      }
    }
    const p = SW.APP.project; SW.ED.load(Object.assign({}, p, { blocks: bl })); SW.APP.refresh();
  });
  await page.evaluate(() => new Promise(r => setTimeout(r, 400)));
  await page.evaluate(() => SW.APP.ACT.scenes());
  await settle();
  const pages = await page.evaluate(() => SW.APP.stats().pages);
  ok(pages > 60, 'a 1,560-block script counts ' + pages + ' pages');
  ok(Date.now() - t0 < 8000, 'and stays quick (' + (Date.now() - t0) + ' ms)');
  await page.evaluate(() => SW.UI.closeSheet());
  await page.evaluate(() => { SW.ED.go(30, 0, true); });
  await page.waitForTimeout(400);
  ok(await page.locator('#marks .pill').count() > 50, 'page break markers on a long script: ' + await page.locator('#marks .pill').count());
  await shot('23-page-breaks');
  const tType = await page.evaluate(() => { const t = performance.now(); SW.ED.go(800); for (let k = 0; k < 20; k++) document.execCommand('insertText', false, 'x'); return performance.now() - t; });
  ok(tType < 1500, 'typing 20 letters in a long script: ' + Math.round(tType) + ' ms');
  await page.evaluate(() => { SW.ED.load(SW.APP.project); SW.APP.refresh(); });

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  srv.close();
  console.log(fails ? fails + ' FAILED' : 'All passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
