// The guides, the short tour, the tips on empty lines, the choices about the page, the cast page and
// the clean copy, in a browser. Part of tests/ui.mjs, which calls it at every size.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FORMATS = ['screenplay', 'stage', 'sitcom', 'radio', 'comic', 'game', 'book'];

export async function checkGuides({ browser, W, H, wide, PORT, DIR, ok, eq, errors }) {
  console.log('The guides');
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: wide ? 1 : 2, hasTouch: !wide, acceptDownloads: true });
  const g = await ctx.newPage();
  g.on('pageerror', (e) => errors.push(`guides: ${e}`));
  g.on('console', (c) => { if (c.type() === 'error') errors.push(`guides: ${c.text()}`); });
  await g.goto(`http://localhost:${PORT}/`);
  await g.waitForSelector('[data-testid=script] > .b');
  await g.waitForTimeout(400);
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const menu = async () => { if (!wide) { await g.click('[data-act=menu]'); await g.waitForSelector('[data-testid=drawer]'); } };
  /** Presses a row of the menu (on a PC, in the tab of the left sidebar it is under). */
  const row = async (act) => { await menu(); await tab(`${scope} [data-act=${act}]`); await g.click(`${scope} [data-act=${act}]`); };
  const tab = async (sel) => { const t = await g.$eval(sel, (e) => { const p = e.closest('[role=tabpanel]'); return p?.hidden ? p.id.replace('nav-', '') : null; }).catch(() => null); if (t) await g.click(`[data-rail=${t}]`); };
  const close = async () => { await g.click('[data-testid=sheet] [aria-label=Close]'); await g.waitForSelector('[data-testid=sheet]', { state: 'detached' }); };
  const shut = async () => { if (!wide) { await g.click('.scrim', { position: { x: W - 10, y: 200 } }); await g.waitForSelector('[data-testid=drawer]', { state: 'detached' }); } };
  const shot = (n) => g.screenshot({ path: `${DIR}/${n}.png` });
  const lines = () => g.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}|${e.textContent}`));
  const saved = () => g.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent));
  const titleIs = (t) => g.waitForFunction((x) => document.querySelector('[data-testid=title]')?.textContent === x, t);
  const start = async (id, name) => {
    await row('new');
    await g.fill('[data-testid=new-title]', name);
    await g.selectOption('[data-testid=new-format]', id);
    await g.click('[data-testid=sheet] button[type=submit]');
    await titleIs(name);
  };
  const fits = () => g.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // ----- every chapter of every guide, and everything it names -----
  const named = { menu: new Set(), in: new Set(), top: new Set(), forms: [] };
  for (const id of FORMATS) {
    if (id === 'screenplay') { await row('guide'); }
    else { await row('new'); await g.selectOption('[data-testid=new-format]', id); await g.waitForTimeout(80); if (id === 'stage') await shot('g01-new-how'); await g.click('[data-act=new-guide]'); }
    await g.waitForSelector(`[data-testid=guide][data-guide=${id}]`);
    // A book has two pages to show, set as they would be printed.
    if (id === 'book') await g.waitForSelector('[data-testid=guide-print] [data-pin]');
    await g.waitForTimeout(300);
    await shot(`g02-${id}-page`);
    const pins = await g.$$eval('[data-pin]', (els) => els.map((e) => { const r = e.getBoundingClientRect(), p = e.parentElement.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, n: e.dataset.pin, in: r.left >= p.left - 1 && r.right <= p.right + 1 }; }));
    const parts = await g.$$('[data-part]');
    const near = pins.some((a, i) => pins.some((b, k) => k > i && Math.hypot(a.x - b.x, a.y - b.y) < 17));
    ok(pins.length >= 6 && parts.length === new Set(pins.map((p) => p.n)).size && (id === 'book' || parts.length === pins.length) && pins.every((p) => p.in) && !near, `the ${id} guide opens on a real page with ${pins.length} numbered parts, each explained, none on top of another`);
    await g.click('[data-pin="2"]');
    ok(await g.$eval('[data-part="2"]', (e) => e.getAttribute('aria-pressed') === 'true') && !!(await g.$('.g-band')), 'pressing a number lights the lines and their explanation');
    if (!wide) { await g.$eval('[data-part="4"]', (e) => e.scrollIntoView({ block: 'center' })); await g.waitForTimeout(400); await shot(`g03-${id}-parts`); }
    const chapters = await g.$$eval('[data-chapter]', (els) => els.map((e) => e.dataset.chapter));
    for (const [k, c] of chapters.entries()) {
      if (k) { if (k === 1) await g.click('[data-act=guide-next]'); else await g.click(`[data-chapter=${c}]`); }
      await g.waitForSelector(`[data-chapter=${c}][aria-current]`);
      const found = await g.evaluate(() => ({ menu: [...document.querySelectorAll('.guide [data-menu]')].map((e) => e.dataset.menu), in: [...document.querySelectorAll('.guide [data-in]')].map((e) => e.dataset.in), top: [...document.querySelectorAll('.guide [data-top]')].map((e) => e.dataset.top) }));
      for (const k2 of ['menu', 'top']) found[k2].forEach((x) => named[k2].add(x));
      found.in.forEach((x) => named.in.add(`${id} ${x}`));
      if (c !== 'page') { await g.waitForTimeout(120); await shot(`g04-${id}-${k}-${c}`); }
      if (!(await fits())) ok(false, `${id}, ${c}: nothing sticks out`);
    }
    if (id === 'screenplay') { await g.focus('[data-testid=guide-format]'); await g.selectOption('[data-testid=guide-format]', 'radio'); await g.waitForSelector('[data-guide=radio]'); ok(await g.$('[data-chapter=page][aria-current]') !== null, 'another format’s guide can be opened from this one'); }
    const nameless = await g.$$eval('[data-testid=sheet] button, [data-testid=sheet] select', (els) => els.filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length)).length);
    eq(nameless, 0, `every control in the ${id} guide has a name`);
    await close();
  }

  // ----- the offer, once -----
  await start('stage', 'Lamp Shop');
  await g.waitForSelector('[data-testid=coach]');
  await g.waitForTimeout(250);
  await shot('g10-offer');
  ok(/First time writing a stage play/.test(await g.textContent('[data-testid=coach]')) && !(await g.$('[data-testid=sheet]')), 'the first script in a format is offered its guide, in a strip that covers nothing');
  await g.click('[data-act=coach-no]');
  ok(!(await g.$('[data-testid=coach]')), 'and No thanks puts it away');
  await start('stage', 'Lamp Shop Two');
  await g.waitForTimeout(300);
  ok(!(await g.$('[data-testid=coach]')), 'the second one is not offered it again');

  // ----- the tour of a stage play, done by doing it -----
  await row('guide'); await g.waitForSelector('[data-guide=stage]'); await g.click('[data-act=guide-tour]');
  await titleIs('The Repair Shop (practice)');
  await g.waitForSelector('[data-testid=coach][data-step="0"]');
  await g.waitForTimeout(300);
  await shot('g11-tour-start');
  const at = (n) => g.waitForSelector(`[data-testid=coach][data-step="${n}"]`, { timeout: 8000 });
  await g.click('[data-act=coach-next]'); await at(1); await g.waitForTimeout(500);
  ok((await g.$$eval('[data-testid=script] > .b', (els) => els.findIndex((e) => e.classList.contains('cur')) === els.length - 1)), 'the tour puts the caret on the empty line at the end');
  const ring = await g.evaluate(() => { const r = document.querySelector('.coach-ring')?.getBoundingClientRect(), b = document.querySelector('[data-testid=pill] [data-el=scene]').getBoundingClientRect(); return !!r && Math.abs(r.left + r.width / 2 - b.left - b.width / 2) < 3 && Math.abs(r.top + r.height / 2 - b.top - b.height / 2) < 3; });
  ok(ring, 'and a ring stands round the real button it is talking about');
  await shot('g12-tour-scene');
  await g.click('[data-testid=pill] [data-el=scene]'); await g.keyboard.type('The next morning');
  await at(2);
  ok(true, 'writing the line moves the tour on by itself');
  await g.keyboard.press('Enter'); await g.keyboard.type('RUTH is asleep on the counter.');
  await at(3);
  await g.keyboard.press('Enter'); await g.waitForTimeout(120); await g.click('[data-testid=pill] [data-el=character]'); await g.keyboard.type('Ivo');
  await at(4);
  await g.keyboard.press('Enter'); await g.keyboard.type('It has stopped.');
  await at(5);
  await g.keyboard.press('Enter'); await g.keyboard.press('Enter'); await g.waitForTimeout(100);
  await g.click('[data-testid=pill] [data-el=dialogue]'); await g.keyboard.type('Wind it once for the evening');
  await g.waitForTimeout(200);
  await g.click('[data-act=lyric]');
  await g.keyboard.press('Enter'); await g.keyboard.type('wind it');
  eq((await lines()).slice(-2), ['dialogue|~Wind it once for the evening', 'dialogue|~wind it'], 'Sung makes a line of the speech part of a song, and Enter goes on to the next line of it');
  await g.waitForTimeout(150);
  await shot('g13-tour-song');
  await at(6);
  await g.keyboard.press('Enter'); await g.keyboard.press('Enter');
  eq((await lines()).at(-1), 'dialogue|', 'Enter on an empty line of a song goes back to talking');
  await g.click('[data-act=pages]'); await g.waitForSelector('[data-page=front]');
  await at(7); await g.waitForTimeout(400);
  await shot('g14-front');
  ok(/CAST OF CHARACTERS.*IVO:.*Mends clocks/s.test(await g.textContent('[data-page=front]')), 'the page view starts with the cast page');
  await g.click('.front-wrap');
  await g.waitForSelector('[data-testid=front-cast]');
  await g.waitForTimeout(250);
  await shot('g15-front-form');
  await g.fill('[data-testid=front-name]', 'The Clocks'); await g.click('[data-act=front-add]');
  await g.fill('[data-testid=front-place]', 'A shop by the sea.');
  await g.click('[data-testid=front-cast] [aria-label="Move The Clocks up"]');
  await close();
  await g.waitForFunction(() => document.querySelector('[data-page=front]')?.textContent.includes('A shop by the sea.'));
  const cast = await g.textContent('[data-page=front]');
  ok(cast.indexOf('IVO') < cast.indexOf('THE CLOCKS') && cast.indexOf('THE CLOCKS') < cast.indexOf('RUTH'), 'pressing it opens a form: someone added there, moved up, is on the page');
  await at(8); await g.waitForTimeout(150);
  await shot('g16-tour-end');
  await g.click('[data-act=coach-throw]');
  await titleIs('Lamp Shop Two');
  await tab(`${scope} [data-testid=script-list]`);
  await menu();
  ok(!(await g.textContent(`${scope} [data-testid=script-list]`)).includes('practice'), 'thrown away, the practice script is gone and the script from before is back');
  await shut();
  // Stopped at once, and kept.
  if (wide) { await g.keyboard.press('Control+k'); await g.keyboard.type('short tour'); await g.waitForTimeout(80); await shot('g17-palette'); await g.keyboard.press('Enter'); }
  else { await row('guide'); await g.waitForSelector('[data-act=guide-tour]'); await g.click('[data-act=guide-tour]'); }
  await titleIs('The Repair Shop (practice)'); await at(0);
  await g.click('[data-act=coach-stop]'); await at(8); await g.click('[data-act=coach-keep]');
  ok(!(await g.$('[data-testid=coach]')) && (await g.textContent('[data-testid=title]')) === 'The Repair Shop (practice)', 'the tour can be stopped at any time, and its script kept');

  // ----- the tour of a game script: a choice, a link, the map, and playing it -----
  await row('new'); await g.selectOption('[data-testid=new-format]', 'game'); await g.waitForTimeout(80); await g.click('[data-act=new-guide]'); await g.waitForSelector('[data-guide=game]');
  await g.waitForSelector('[data-testid=guide-drawn]');
  const twice = await g.$$eval('[data-art-pin]', (els) => els.map((e) => e.dataset.artPin));
  ok(twice.length >= 5 && (await g.$$eval('[data-pin]', (els) => els.map((e) => e.dataset.pin))).filter((x) => twice.includes(x)).length === twice.length, `the page and its little map share ${twice.length} numbers`);
  await g.click('[data-art-pin="8"]'); ok(await g.$eval('[data-part="8"]', (e) => e.getAttribute('aria-pressed') === 'true'), 'and pressing one on the map lights its explanation');
  await g.$eval('[data-testid=guide-drawn]', (e) => e.scrollIntoView({ block: 'center' })); await g.waitForTimeout(250); await shot('g05-game-map');
  await g.click('[data-act=guide-tour]'); await titleIs('The Lamp at Merrow Point (practice)'); await at(0);
  await g.click('[data-act=coach-next]'); await at(1); await g.waitForTimeout(400);
  await g.click('[data-testid=pill] [data-el=shot]'); await g.keyboard.type('Call down to the boat'); await at(2); await g.waitForTimeout(250); await shot('g18-tour-choice');
  await g.click('[data-act=story-to]'); await g.click('[data-testid=where] .row:has-text("The gallery")'); await at(3);
  ok(true, 'the tour goes on when the choice leads somewhere');
  await g.keyboard.press('Enter'); await g.click('[data-testid=pill] [data-el=action]'); await g.keyboard.type('The wind takes her voice.'); await at(4);
  await g.keyboard.press('Enter'); await g.click('[data-testid=pill] [data-el=character]'); await g.keyboard.type('Ines'); await at(5);
  await g.keyboard.press('Enter'); await g.keyboard.type('He cannot hear me.'); await at(6);
  await g.click('[data-act=story]'); await g.waitForSelector('[data-testid=story-map]'); await at(7); await g.waitForTimeout(300); await shot('g19-tour-map');
  ok(/Call down to the boat/.test(await g.textContent('[data-testid=story-map]')), 'the new choice is on the map');
  await g.click('[data-act=map-play]'); await g.waitForSelector('[data-testid=play]'); await at(8);
  for (const t of ['Look at the lamp', 'Take the key and run down', 'Call down to the boat']) await g.click(`.gp-choices button:has-text("${t}")`);
  ok(/The wind takes her voice/.test(await g.textContent('[data-testid=play]')) && /That little star|Swing the lantern/.test(await g.textContent('[data-testid=play]')), 'and it can be played: what was written under it, then the scene it leads to');
  await g.click('[data-act=coach-next]'); await at(9); await g.click('[data-act=coach-throw]'); await g.waitForFunction(() => !/Merrow/.test(document.querySelector('[data-testid=title]')?.textContent));
  await g.click('[data-act=write]');

  // ----- the tour of a book: a sentence, a break, a chapter, and the pages both ways -----
  await row('new'); await g.selectOption('[data-testid=new-format]', 'book'); await g.waitForTimeout(80); await g.click('[data-act=new-guide]'); await g.waitForSelector('[data-guide=book]'); await g.waitForSelector('[data-testid=guide-print]');
  const typedPins = await g.$$eval('[data-testid=guide-typed] [data-pin]', (els) => els.map((e) => e.dataset.pin)), printPins = await g.$$eval('[data-testid=guide-print] [data-pin]', (els) => els.map((e) => e.dataset.pin));
  ok(typedPins.length >= 5 && printPins.filter((x) => typedPins.includes(x)).length >= 4, `the manuscript page and the printed page of the same words share their numbers (${typedPins} and ${printPins})`);
  await g.click('[data-act=guide-tour]'); await g.waitForFunction(() => /The Last Ferry/.test(document.querySelector('[data-testid=title]')?.textContent)); await at(0);
  await g.click('[data-act=coach-next]'); await at(1); await g.waitForTimeout(400);
  await g.keyboard.type('In the morning the timetable said spring.'); await at(2);
  await g.keyboard.press('Enter'); await g.click('[data-testid=pill] [data-el=transition]'); await at(3);
  await g.keyboard.press('Enter'); await g.click('[data-testid=pill] [data-el=scene]'); await g.keyboard.type('Spring Service'); await at(4); await g.waitForTimeout(250); await shot('g18b-tour-chapter');
  await g.click('[data-act=coach-next]'); await at(5); await g.click('[data-act=pages]'); await g.waitForSelector('.bk-page'); await at(6); await g.waitForTimeout(400);
  ok(/spring service/i.test(await g.textContent('[data-testid=book-pages]')), 'the new chapter is on its printed page');
  await g.click('[data-act=pages-typed]'); await g.click('[data-act=coach-next]'); await at(7); await g.waitForTimeout(300); await shot('g19b-tour-pages');
  await g.click('[data-act=coach-throw]'); await g.waitForFunction(() => !/The Last Ferry/.test(document.querySelector('[data-testid=title]')?.textContent)); if (await g.$('[data-act=write]')) await g.click('[data-act=write]');

  // ----- everything the guides name is there (this script is a stage play; each choice is looked for in its own format) -----
  await menu();
  const rows = await g.$$eval(`${scope} button.row b`, (els) => els.map((e) => e.textContent));
  // Some rows are only there while a script of one kind is open: they are looked for below, in one.
  const games = ['What the game remembers', 'Check the story'];
  // And these belong to a book, which has words of its own for some of the others.
  const books = ['Book target', 'Before and after the story', 'The book in numbers', 'Check the manuscript'];
  eq([...named.menu].filter((m) => !rows.includes(m) && !games.includes(m) && !books.includes(m)), [], `every menu row the guides name is in the menu (${[...named.menu].join(', ')})`);
  await shut();
  const places = [...named.in].map((x) => { const [format, where] = x.split(' '), [sheet, act] = where.split('/'); return { format, sheet, act }; });
  const missing = [];
  for (const format of FORMATS) {
    await menu(); await tab(`${scope} .row:has-text("Look")`); await g.click(`${scope} .row:has-text("Look")`); await g.selectOption('[data-testid=look-format]', format); await g.waitForTimeout(100);
    if (format === 'sitcom') { await g.$eval('[data-testid=look-format]', (e) => e.scrollIntoView({ block: 'start' })); await shot('g20-look-sitcom'); }
    for (const p of places.filter((x) => x.format === format && x.sheet === 'look')) if (!(await g.$(`[data-testid=sheet] [data-act=${p.act}]`))) missing.push(p);
    await close();
    await menu(); await tab(`${scope} .row:has-text("Export")`); await g.click(`${scope} .row:has-text("Export")`); await g.waitForSelector(format === 'book' ? '[data-act=out-typed]' : '[data-act=export-pdf]');
    for (const p of places.filter((x) => x.format === format && x.sheet === 'files')) if (!(await g.$(`[data-testid=sheet] [data-act=${p.act}]`))) missing.push(p);
    if (format === 'stage') { await g.waitForTimeout(250); await shot('g21-export'); }
    await close();
    // The planner is a graphic novel's, and its own buttons are in it.
    if (format === 'comic') { await g.click('[data-act=planner]'); await g.waitForSelector('[data-testid=planner]'); if (await g.$('[data-act=plan-page]')) await g.click('[data-act=plan-page]'); if (await g.$('[data-start="2"]')) await g.click('[data-start="2"]'); await g.waitForTimeout(150); }
    // Some of the planner's buttons are at the page, some in the book, and the reader has its own.
    const seen = new Set(), look = async () => { for (const x of await g.$$eval('[data-act]', (els) => els.map((e) => e.dataset.act))) seen.add(x); };
    await look();
    if (format === 'comic') { await g.click('[data-act=plan-book]'); await look(); await g.click('[data-act=plan-read]'); await g.waitForSelector('[data-testid=reader]'); await look(); await g.click('[data-act=read-close]'); await g.click('[data-act=plan-page]'); }
    // A game script's are over the line buttons when the caret is in a choice, and on its map.
    if (format === 'game') {
      await menu(); const now = await g.$$eval(`${scope} button.row b`, (els) => els.map((e) => e.textContent)); await shut();
      eq(games.filter((m) => !now.includes(m)), [], 'and in a game script its own rows are there too');
      await g.click('[data-testid=script] > .b:last-child'); await g.keyboard.press('End');
      for (const t of ['Knock', 'Wait']) { await g.keyboard.press('Enter'); await g.click('[data-testid=pill] [data-el=shot]'); await g.keyboard.type(t); }
      await g.waitForSelector('[data-act=story-in]'); await look();
      await g.click('[data-act=story]'); await g.waitForSelector('[data-testid=story-map]'); await look(); await g.click('[data-act=write]');
    }
    // A book's are over the line buttons and in its page view.
    if (format === 'book') {
      await menu(); const now = await g.$$eval(`${scope} button.row b`, (els) => els.map((e) => e.textContent)); await shut();
      eq(books.filter((m) => !now.includes(m)), [], 'in a book its own rows are there, under the names its guide uses');
      await g.click('[data-act=pages]'); await g.waitForSelector('[data-act=pages-typed]'); await look(); await g.click('[data-act=write]');
    }
    for (const t of named.top) if (!(/^(italic|bold|pages-)/.test(t) && format !== 'book') && !(t === 'lyric' && format !== 'stage') && !(/^(plan|read)/.test(t) && format !== 'comic') && !(/^(story|map)/.test(t) && format !== 'game') && !seen.has(t)) missing.push({ format, t });
    if (format === 'comic') await g.click('[data-act=write]');
  }
  eq(missing, [], `every button the guides name is where they say (${places.length} places)`);

  // ----- the choices about the page -----
  const choose = async (act) => { await menu(); await tab(`${scope} .row:has-text("Look")`); await g.click(`${scope} .row:has-text("Look")`); await g.click(`[data-act=${act}]`); await close(); };
  await start('sitcom', 'Cake');
  await g.click('[data-act=coach-no]');
  await g.click('[data-testid=script] > .b');
  for (const k of ['INT. CAFE - DAY', '\n', 'Gus enters. He has a cake.', '\n', '\t', 'Gus', '\n', 'Who is Harold?']) { if (k === '\n') await g.keyboard.press('Enter'); else if (k === '\t') await g.keyboard.press('Tab'); else await g.keyboard.type(k); }
  await g.waitForTimeout(200);
  const who = () => g.$eval('[data-testid=script] > .b[data-t=scene]', (e) => e.dataset.who ?? '');
  eq(await who(), '(GUS)', 'a sitcom scene lists who is in it, as they are written in');
  eq((await lines())[0], 'scene|INT. CAFE - DAY', 'which is not part of the writing');
  await shot('g22-sitcom-write');
  await g.click('[data-act=pages]'); await g.waitForSelector('.sheet-page');
  const printed = () => g.$$eval('.sheet-page', (els) => els.map((e) => e.textContent).join('\n'));
  ok((await printed()).includes('(GUS)') && /Cake/.test(await printed()), 'it prints under the heading, and a new sitcom has its title in the header');
  await g.waitForTimeout(150); await shot('g23-sitcom-page');
  await choose('page-noWho');
  ok(!(await printed()).includes('(GUS)'), 'and can be switched off in Look');
  await g.click('[data-act=write]');

  // ----- tips on the empty line -----
  await g.click('[data-testid=script] > .b:last-child'); await g.keyboard.press('End'); await g.keyboard.press('Enter'); await g.waitForTimeout(150);
  const tips = () => g.$$eval('[data-tip][data-ph]', (els) => els.filter((e) => !e.textContent).map((e) => e.dataset.tip));
  ok((await tips()).length === 1 && (await tips())[0].length > 8, `the empty line says what belongs there (“${(await tips())[0]}”)`);
  await shot('g24-tip');
  await g.keyboard.type('x'); await g.waitForTimeout(150);
  eq(await tips(), [], 'and stops as soon as something is typed');
  await g.keyboard.press('Backspace');
  await choose('hints'); await g.waitForTimeout(100);
  eq(await tips(), [], 'Look turns the tips off');
  await choose('hints');

  // ----- before sending, and the clean copy -----
  await row('check'); await g.waitForSelector('[data-testid=check-send]'); await g.waitForTimeout(250);
  await shot('g25-check');
  ok(/no name on it/.test(await g.textContent('[data-send=author]')), 'Check the format says first what to put right before sending');
  const [d] = await Promise.all([g.waitForEvent('download'), g.click('[data-act=check-clean]')]);
  const file = join(tmpdir(), `sw-clean-${Date.now()}.pdf`); await d.saveAs(file);
  ok(readFileSync(file).subarray(0, 5).toString() === '%PDF-', 'and saves the clean copy');
  await saved();
  await ctx.close();
}

/** On a PC: the toolbar on one row at every width, messages that cover no writing, and one answer to "where am I". */
export async function checkDesk({ page: w, DIR, ok, eq }) {
  const said = async () => w.evaluate(() => ({
    foot: Number(/(\d+) of/.exec(document.querySelector('[data-testid=foot-scene]')?.textContent ?? '')?.[1]),
    list: Number(document.querySelector('[data-testid=scene-list] [aria-current=true] .n')?.textContent),
    card: Number(/ROOM (\d+)/.exec(document.querySelector('[data-testid=split-pane] .card.here')?.textContent ?? '')?.[1]),
  }));
  const agree = [];
  for (const n of [12, 41, 7]) {
    await w.click(`[data-testid=scene-list] .nv-row:has-text("ROOM ${n} -")`); await w.waitForTimeout(350); agree.push(await said());
    await w.keyboard.press('Alt+ArrowDown'); await w.waitForTimeout(350); agree.push(await said());
  }
  eq(agree, [12, 13, 41, 42, 7, 8].map((n) => ({ foot: n, list: n, card: n })), 'the list on the left, the foot and the split cards name the same scene');
  const cut = await w.evaluate(() => [...document.querySelectorAll('.pgmark:not(.in)')].map((m) => m.getBoundingClientRect().top).filter((y) => [...document.querySelectorAll('[data-testid=script] > .b')].some((b) => { const r = b.getBoundingClientRect(); return y > r.top + 1 && y < r.bottom - 1; })).length);
  eq(cut, 0, 'the lines that show where a page ends stand between lines, not through them');
  // One row, whatever the format and the width; what is left out is under the three dots and works from there.
  const row = () => w.evaluate(() => { const p = document.querySelector('[data-testid=pill]'), b = [...p.querySelectorAll('button')].map((e) => e.getBoundingClientRect()), box = p.getBoundingClientRect(); return { h: Math.round(p.parentElement.getBoundingClientRect().height), one: new Set(b.map((r) => Math.round(r.top + r.height / 2))).size === 1, inside: b.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1), kinds: p.querySelectorAll('[data-el]').length, w: document.querySelector('.stage').clientWidth }; });
  const size = w.viewportSize();
  for (const [x, format] of [[size.width, 'screenplay'], [size.width, 'stage'], [1280, 'stage'], [1920, 'radio'], [1024, 'sitcom'], [size.width, 'screenplay']]) {
    await w.setViewportSize({ width: x, height: x === 1920 ? 1080 : 800 });
    await w.keyboard.press('Control+k'); await w.keyboard.type('look: paper'); await w.keyboard.press('Enter'); await w.selectOption('[data-testid=look-format]', format); await w.click('[data-testid=sheet] [aria-label=Close]'); await w.waitForTimeout(250);
    const r = await row();
    ok(r.one && r.inside && r.h <= 48 && r.kinds >= 4, `split view at ${x}, ${format}: the buttons keep to one row (${r.kinds} kinds in ${r.w})`);
    await w.screenshot({ path: `${DIR}/w14-split-${x}-${format}.png` });
  }
  await w.setViewportSize(size); await w.waitForTimeout(200);
  if (await w.$('[data-act=more-tools]')) {
    await w.click('[data-testid=script] > .b:has-text("One line of action.")'); await w.keyboard.press('End'); await w.keyboard.type(' More.'); await w.waitForTimeout(100);
    await w.click('[data-act=more-tools]'); await w.waitForSelector('.more-tools');
    await w.screenshot({ path: `${DIR}/w15-more.png` });
    const names = await w.$$eval('.more-tools button', (els) => els.map((e) => e.textContent));
    ok(names.every((n) => n.length > 2), `More lists the rest by name (${names.join(', ')})`);
    if (await w.$('.more-tools [data-act=note]')) {
      await w.click('.more-tools [data-act=note]'); await w.waitForTimeout(100);
      ok(!(await w.$('.more-tools')) && (await w.$eval('[data-testid=script] > .b.cur', (e) => e.dataset.t)) === 'note', 'and one of them does its work');
      await w.keyboard.press('Control+z');
    } else await w.keyboard.press('Escape');
  }
  // A message stands in the foot bar.
  await w.keyboard.press('Control+s'); await w.waitForSelector('[data-testid=toast]');
  const t = await w.evaluate(() => { const r = document.querySelector('[data-testid=toast]').getBoundingClientRect(), f = document.querySelector('.foot').getBoundingClientRect(), s = document.querySelector('.stage').getBoundingClientRect(); return { over: s.bottom - r.top, inside: r.bottom <= innerHeight && r.top >= f.top - 2 }; });
  ok(t.over <= 2 && t.inside, 'a message stands in the bar at the foot, over none of the writing');
  await w.screenshot({ path: `${DIR}/w16-toast.png` });
}
