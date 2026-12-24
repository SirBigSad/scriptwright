// The rough book of a graphic novel in a browser: reading it, which way it is read, how far each page
// has come, a picture of the drawn page, small panels, what is crowded, and its files. Part of
// tests/ui.mjs, which calls it at every size.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { asBackup, longComic } from './longscript.mjs';

export async function checkBook({ browser, W, H, wide, PORT, DIR, ok, eq, errors }) {
  console.log('The rough book');
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: wide ? 1 : 2, hasTouch: !wide, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`book: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`book: ${c.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b'); await p.waitForTimeout(500);
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const menu = async () => { if (!wide) { await p.click('[data-act=menu]'); await p.waitForSelector('[data-testid=drawer]'); } };
  const tab = async (sel) => { const t = await p.$eval(sel, (e) => { const q = e.closest('[role=tabpanel]'); return q?.hidden ? q.id.replace('nav-', '') : null; }).catch(() => null); if (t) await p.click(`[data-rail=${t}]`); };
  const row = async (sel) => { await menu(); await tab(`${scope} ${sel}`); await p.click(`${scope} ${sel}`); };
  const shot = async (n) => { await p.waitForTimeout(150); await p.screenshot({ path: `${DIR}/${n}.png` }); };
  const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; });
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const cdp = wide ? null : await ctx.newCDPSession(p);
  const undo = async () => { if (wide) await p.keyboard.press('Control+z'); else await p.click('[data-act=plan-undo]'); await p.waitForTimeout(200); };
  const book = async () => { await p.click('[data-act=plan-book]'); await p.waitForSelector('[data-testid=openings]'); await p.waitForTimeout(200); };
  const way = () => p.getAttribute('[data-testid=openings]', 'data-way');
  const nameless = () => p.$$eval('[data-testid=reader] button, [data-testid=reader] input, [data-testid=sheet] button, [data-testid=planner] button, [data-testid=planner] select', (els) => els.filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length)).length);

  await row('[data-act=new]');
  await p.fill('[data-testid=new-title]', 'Rain City'); await p.selectOption('[data-testid=new-format]', 'comic'); await p.click('[data-testid=sheet] button[type=submit]');
  await p.waitForSelector('[data-act=coach-no]'); await p.click('[data-act=coach-no]');
  await row('[data-act=guide]'); await p.waitForSelector('[data-guide=comic]'); await p.click('[data-act=guide-tour]'); await p.waitForTimeout(300);
  await p.click('[data-act=coach-stop]'); await p.click('[data-act=coach-keep]');

  // The page view shows the marks as they print.
  await p.click('[data-act=pages]'); await p.waitForSelector('.sheet-page');
  ok(await p.$$eval('.sheet-page .r', (els) => els.some((e) => e.querySelector('i, b, u')) && !els.some((e) => /\*/.test(e.textContent))), 'the page view shows bold and slanted words as they print');
  await p.click('[data-act=planner]'); await p.waitForSelector('[data-testid=stage]'); await p.waitForTimeout(300);

  // ----- reading -----
  await book();
  eq(await p.$eval('.pl-book', (e) => e.scrollTop), 0, 'the book opens at its first page, whole');
  ok(!/in print/.test(await p.textContent('[data-testid=book-count]')) && /^5 pages/.test(await p.textContent('[data-testid=book-count]')), 'and counts the pages as they are numbered');
  await p.click('[data-act=plan-read]'); await p.waitForSelector('[data-testid=read-stage]'); await p.waitForTimeout(300);
  const stage = () => p.$eval('[data-testid=read-stage]', (e) => ({ two: e.dataset.two === 'true', stop: +e.dataset.stop, stops: +e.dataset.stops, turning: e.dataset.turning }));
  const rest = async () => { await p.waitForFunction(() => { const e = document.querySelector('[data-testid=read-stage]'); return e && !e.dataset.turning; }); await p.waitForTimeout(120); };
  const where = () => p.textContent('[data-testid=read-where]');
  const sides = () => p.$$eval('[data-testid=read-stage] .rd-paper', (els) => els.map((e) => `${e.classList.contains('spread') ? 'spread' : e.classList.contains('left') ? 'left' : 'right'}`));
  eq([(await stage()).two, (await stage()).stops], wide ? [true, 3] : [false, 4], wide ? 'the reader shows facing pages' : 'the reader shows one page, or a spread, at a time');
  eq([await sides(), await where()], [['right'], 'Page 1 of 5'], 'page one is on the right');
  await shot('r01-read');
  // A leaf that turns, caught on its way.
  const on = await p.evaluate(() => { document.querySelector('[data-act=read-on]').click(); return new Promise((r) => setTimeout(() => r({ t: document.querySelector('[data-testid=read-stage]').dataset.turning, leaf: !!document.querySelector('.rd-leaf.right') }), 150)); });
  eq(on, { t: 'leaf', leaf: true }, 'going on lifts the right-hand page');
  await rest(); eq(await where(), 'Pages 2 and 3 of 5', 'and the spread is behind it');
  await shot('r02-spread');
  await p.keyboard.press('ArrowRight'); await rest();
  ok(/^Pages? 4/.test(await where()), 'the arrow to the right goes on');
  await p.keyboard.press('ArrowLeft'); await rest(); eq(await where(), 'Pages 2 and 3 of 5', 'the arrow to the left goes back');
  await p.keyboard.press('End'); await p.waitForTimeout(150); ok(/5/.test((await where()).split(' of')[0]), 'End is the last page');
  await p.keyboard.press('Home'); await p.waitForTimeout(150); eq(await where(), 'Page 1 of 5', 'Home the first');
  // Zones: the right goes on, the left goes back, the middle hides the buttons.
  const press = async (x) => { if (cdp) await p.touchscreen.tap(x * W, H * 0.42); else await p.mouse.click(x * W, H * 0.42); await rest(); };
  await press(0.85); eq(await where(), 'Pages 2 and 3 of 5', 'a press on the right goes on');
  await press(0.12); eq(await where(), 'Page 1 of 5', 'on the left, back');
  await press(0.5); ok(await p.$('.rd.bare'), 'in the middle it hides the buttons'); await press(0.5); ok(!(await p.$('.rd.bare')), 'and shows them again');
  /** `hold`: how long the finger rests before it lets go. A short, quick one is a flick, and turns the page. */
  const swipe = async (a, b, hold = 0) => {
    if (cdp) { const t = (x) => [{ x: x * W, y: H * 0.45, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: t(a) }); for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: t(a + ((b - a) * k) / 8) }); await p.waitForTimeout(hold); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else { await p.mouse.move(a * W, H * 0.45); await p.mouse.down(); await p.mouse.move(b * W, H * 0.45, { steps: 8 }); await p.waitForTimeout(hold); await p.mouse.up(); }
    await rest();
  };
  await swipe(0.85, 0.2); eq(await where(), 'Pages 2 and 3 of 5', 'the page follows a finger to the left and turns');
  await swipe(0.6, 0.54, 500); eq(await where(), 'Pages 2 and 3 of 5', 'let go too soon, it falls back');
  await swipe(0.2, 0.85); eq(await where(), 'Page 1 of 5', 'and to the right it turns back');
  // Panel by panel.
  await p.click('[data-act=read-panels]'); await rest();
  const all = (await stage()).stops; ok(all > 10 && /panel 1/.test(await where()), `panel by panel goes through all ${all}`);
  await p.keyboard.press('Space'); await rest(); ok(/panel 2/.test(await where()), 'Space goes to the next'); await shot('r03-panel');
  await p.click('[data-act=read-pages]'); await rest();
  await p.click('[data-act=read-words]'); await p.waitForTimeout(100); ok(!/TIDE/.test(await p.textContent('[data-testid=read-stage]')), 'the words can be hidden'); await p.click('[data-act=read-words]');
  eq([await nameless(), await fits()], [0, true], 'every control has a name and nothing sticks out');
  await p.keyboard.press('ArrowRight'); await rest(); await p.keyboard.press('ArrowRight'); await rest();
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-testid=reader]', { state: 'detached' }); await p.waitForTimeout(200);
  ok(/where you are/.test(await p.getAttribute('.pl-cell:nth-child(1) .pl-open[aria-current], .pl-open[aria-current]', 'aria-label')) && /^Page 4/.test(await p.getAttribute('.pl-open[aria-current]', 'aria-label')), 'closed, the planner is at the page that was read');

  // ----- which way it is read -----
  const plan = () => p.evaluate(() => new Promise((r) => { const o = indexedDB.open('scriptwright_v1'); o.onsuccess = () => { const q = o.result.transaction('scripts').objectStore('scripts').getAll(); q.onsuccess = () => { o.result.close(); r(JSON.stringify(q.result.map((x) => x.script ?? x).find((x) => /practice/.test(x.title))?.comic)); }; }; }));
  await p.waitForTimeout(900); const before = await plan();
  await p.click('[data-act=plan-way]'); await p.waitForSelector('[data-testid=sheet]'); await p.click('.way[data-way=rtl]');
  ok(/4 pages were/.test(await p.textContent('[data-testid=way-ask]')), 'pages the writer worked on are asked about before anything moves');
  await shot('r04-way');
  await p.click('[data-act=way-turn]'); await p.waitForTimeout(300);
  eq(await way(), 'rtl', 'the book reads from right to left');
  const first = async () => { const c = await box('.pl-open'), o = await box('.pl-opening'); return c.cx < o.cx ? 'left' : 'right'; };
  eq(await first(), 'left', 'page one is on the left'); await shot('r05-rtl');
  await undo(); await p.waitForTimeout(900);
  eq([await way(), await first(), (await plan()) === before], ['ltr', 'right', true], 'one undo puts the direction and every page back');
  await p.click('[data-act=plan-way]'); await p.click('.way[data-way=rtl]'); await p.click('[data-act=way-keep]'); await p.waitForTimeout(300);
  await p.click('.pl-open'); await p.waitForSelector('[data-testid=stage]'); await p.waitForTimeout(200);
  ok(/still laid out from left to right/.test(await p.textContent('[data-testid=own-way]')), 'left as it was, a page says so');
  await p.click('[data-act=follow-book]'); await p.waitForTimeout(200); ok(!(await p.$('[data-testid=own-way]')), 'and follows the book at a press');
  await book(); await p.click('[data-act=plan-read]'); await p.waitForSelector('[data-testid=read-stage]'); await p.keyboard.press('Home'); await p.waitForTimeout(200);
  eq(await sides(), ['left'], 'right to left, page one is read on the left');
  await p.keyboard.press('ArrowLeft'); await rest(); eq(await where(), 'Pages 2 and 3 of 5', 'the arrow to the left goes on');
  await swipe(0.85, 0.2); eq(await where(), 'Page 1 of 5', 'and a swipe to the left goes back'); await p.click('[data-act=read-close]');
  await p.click('[data-act=plan-way]'); await p.click('.way[data-way=down]'); if (await p.$('[data-act=way-turn]')) await p.click('[data-act=way-turn]'); await p.waitForTimeout(300);
  eq(await way(), 'down', 'the book is one long scroll'); await shot('r06-scroll');
  await p.click('[data-act=plan-read]'); await p.waitForSelector('[data-testid=read-flow]'); await p.waitForTimeout(300);
  const t0 = await p.$eval('[data-testid=read-flow]', (e) => e.scrollTop); await p.click('[data-act=read-on]'); await p.waitForTimeout(900);
  ok(await p.$eval('[data-testid=read-flow]', (e) => e.scrollTop) > t0 + 100 && !(await p.$('.rd-leaf')), 'it is scrolled, no page turns'); await shot('r07-flow');
  await p.click('[data-act=read-close]'); await undo(); await undo(); await undo(); eq(await way(), 'ltr', 'three undos, and it reads from left to right again');

  // ----- how far the pages have come -----
  await p.click('[data-act=plan-mark]'); const thumbs = await p.$$('[data-thumb]');
  await thumbs[0].click(); await thumbs[1].click(); await thumbs[2].click(); ok(/3 pages chosen/.test(await p.textContent('[data-testid=mark-bar]')), 'several pages are chosen');
  const steps = await p.$$eval('[data-testid=mark-bar] [data-mark]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })); eq(steps, Array(7).fill(true), 'all seven steps are in sight');
  await shot('r08-mark'); await p.click('[data-mark=inks]'); await p.click('[data-act=mark-done]'); await p.waitForTimeout(150);
  eq(await p.$$eval('[data-testid=progress] button[data-step]:not([data-step=full])', (els) => els.map((e) => e.textContent.trim())), ['1 script', '3 inks'], 'and marked together; the line counts them');
  await p.click('[data-step=inks]'); await p.waitForTimeout(150); eq((await p.$$('[data-thumb]')).length, 3, 'a part of the line shows only its pages'); await p.click('[data-step=inks]');
  await undo(); ok(!(await p.$('[data-testid=progress]')), 'one undo takes all three back');
  await p.$eval('.pl-open', (e) => e.scrollIntoView({ block: 'center' })); await p.click('.pl-open'); await p.waitForSelector('[data-testid=page-step]'); await p.selectOption('[data-testid=page-step]', 'pencils'); await p.waitForTimeout(150);
  await book(); ok(/pencils/.test(await p.getAttribute('.pl-open', 'aria-label')), 'one page is marked under it, and its thumbnail says so'); await p.click('[data-act=plan-page]');

  // ----- a small panel over the others -----
  const view = () => p.$$eval('[data-testid=stage] [data-panel]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.panel, x: r.x, y: r.y, w: r.width, h: r.height }; }));
  const third = (await view())[2]; await p.$eval('.pl-desk', (e) => { e.scrollTop = 0; });
  await p.click(`[data-panel="${third.id}"]`, { position: { x: 14, y: third.h / 2 } });
  if (wide) await p.click(`[data-panel="${third.id}"]`, { button: 'right', position: { x: 14, y: third.h / 2 } }); else await p.click('[data-act=plan-more]');
  await p.click(`${wide ? '[role=menu]' : '[data-testid=plan-menu]'} button:has-text("Small panel over the others")`); await p.waitForTimeout(250);
  const small = (await view()).find((x) => x.id === third.id), says = await p.$$eval('[data-testid=stage] [data-spot]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, in: e.closest('[data-panel]')?.dataset.panel ?? '' }; }));
  ok(small.w < third.w && small.h < third.h, 'a panel is set small, over the others'); await shot('r09-inset');
  const covered = says.filter((s) => { const w = Math.min(s.r, small.x + small.w) - Math.max(s.x, small.x), h = Math.min(s.b, small.y + small.h) - Math.max(s.y, small.y); return w > 4 && h > 4; });
  ok(covered.length <= 1, 'and the balloons of the others keep clear of it');
  const grip = await p.$$('[data-testid=stage] .cp-grip'); ok(grip.length === 2, 'it can be moved and sized by two handles');
  const g = await grip[0].boundingBox(), from = [g.x + g.width / 2, g.y + g.height / 2];
  if (cdp) { const t = (k) => [{ x: from[0] - 6 * k, y: from[1] - 4 * k, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: t(0) }); for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: t(k) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(from[0] - 48, from[1] - 32, { steps: 6 }); await p.mouse.up(); }
  await p.waitForTimeout(200); const moved = (await view()).find((x) => x.id === third.id);
  ok(Math.abs(small.x - moved.x - 48) < 8 && Math.abs(small.y - moved.y - 32) < 8, 'dragged, it goes along');
  await undo(); await undo(); ok(Math.abs((await view()).find((x) => x.id === third.id).w - third.w) < 2, 'two undos, and it is among the others again');

  // ----- a picture of the drawn page -----
  const photo = join(tmpdir(), `sw-page-${W}.jpg`);
  const jpeg = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 6188; const x = c.getContext('2d'); x.fillStyle = '#ead9bd'; x.fillRect(0, 0, 4000, 6188); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${200 + ((i * 37) % 50)} 30% ${35 + ((i * 13) % 45)}%)`; x.fillRect((i * 773) % 4000, (i * 1237) % 6188, 420, 260); } return c.toDataURL('image/jpeg', 0.92); });
  writeFileSync(photo, Buffer.from(jpeg.split(',')[1], 'base64'));
  ok(/sync does not carry them/i.test(await p.textContent('[data-testid=page-state]')), 'beside the button it says where pictures are kept');
  await p.setInputFiles('[data-testid=art-file]', photo); await p.waitForSelector('[data-act=art-drop]', { timeout: 20000 }); await p.waitForSelector('[data-testid=stage] image'); await p.waitForTimeout(300);
  ok((await p.$$('[data-testid=stage] [data-spot]')).length > 1, 'the picture is behind the balloons'); await shot('r10-art');
  const kept = await p.evaluate(() => new Promise((r) => { const o = indexedDB.open('scriptwright_v1'); o.onsuccess = () => { const q = o.result.transaction('pictures').objectStore('pictures').getAll(); q.onsuccess = async () => { o.result.close(); const x = q.result.at(-1), src = x.data, img = new Image(); img.src = typeof src === 'string' ? src : URL.createObjectURL(src); await img.decode(); r([img.naturalWidth, img.naturalHeight]); }; }; }));
  ok(Math.max(...kept) <= 1600 && Math.abs(kept[1] / kept[0] - 1.547) < 0.01, `a photo of 4000 by 6188 is kept as ${kept.join(' by ')}`);
  await p.click('[data-act=show-rough]'); await p.waitForTimeout(150); ok(!(await p.$('[data-testid=stage] image')), 'Rough shows the rough again'); await p.click('[data-act=show-art]');
  await p.click('[data-act=art-drop]'); await p.waitForTimeout(200); ok(!(await p.$('[data-testid=stage] image')), 'it can be taken off'); await undo(); await p.waitForSelector('[data-testid=stage] image'); ok(true, 'and undo brings it back');
  await book(); await p.waitForSelector('[data-testid=openings] image'); await p.click('[data-act=plan-read]'); await p.waitForSelector('[data-testid=reader] image'); await shot('r11-art-read');
  await p.click('[data-act=read-rough]'); await p.waitForTimeout(150); ok(!(await p.$('[data-testid=reader] image')), 'the reader has the same choice'); await p.click('[data-act=read-art]'); await p.click('[data-act=read-close]');

  // ----- what is crowded -----
  await p.click('[data-act=write]'); await p.waitForSelector('[data-testid=write-view]', { state: 'visible' });
  const say = await p.$$eval('[data-testid=script] > .b', (els) => els.findIndex((e) => e.dataset.t === 'dialogue') + 1);
  await p.click(`[data-testid=script] > .b:nth-child(${say})`); await p.keyboard.press('End'); await p.keyboard.type(' And then it came back, all of it, over the wall and the road and the little shops, and nobody in the whole town could say where it had been or what it had seen.'); await p.waitForTimeout(400);
  await p.click('[data-act=planner]'); await p.waitForSelector('[data-testid=planner]'); if (await p.$('[data-testid=openings]') === null) await book();
  ok(/crowded/.test(await p.getAttribute('.pl-open', 'aria-label')), 'a crowded page is marked in the book'); await p.click('.pl-open'); await p.waitForSelector('[data-testid=crowded]'); await shot('r12-crowded');
  await p.click('[data-testid=crowded] [data-habit]'); await p.waitForTimeout(150); ok(await p.$('[data-testid=stage] [data-spot].on, [data-testid=tail]'), 'its line leads to the balloon');
  await row('.row:has-text("Check the format")'); await p.waitForSelector('[data-testid=check-full] .entry'); await p.$eval('[data-testid=check-habits]', (e) => e.scrollIntoView({ block: 'center' })); await shot('r13-check');
  ok(/habits, not rules/.test(await p.textContent('[data-testid=check-habits]')), 'Check the format says it too, as a habit');
  await p.click('[data-act=check-habits-on]'); ok(!(await p.$('[data-testid=check-full] .entry')), 'and can be told to be quiet');
  await p.click('[data-testid=sheet] [aria-label=Close]'); await p.waitForTimeout(100); ok(!(await p.$('[data-testid=crowded]')), 'then the planner is quiet as well');
  await row('.row:has-text("Look")'); await p.click('[data-act=habits]'); await p.click('[data-testid=sheet] [aria-label=Close]');

  // ----- its files -----
  const files = async () => { if (wide) await p.keyboard.press('Control+e'); else await row('.row:has-text("Export")'); await p.waitForSelector('[data-act=export-pack]'); };
  const save = async (act) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(act)]); return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }; };
  await files(); const word = await save('[data-act=export-letters]'), parts = unzipSync(new Uint8Array(word.bytes)), part = (n) => new TextDecoder().decode(parts[`word/${n}.xml`]), xml = part('document');
  ok(/lettering script\.docx$/.test(word.name) && /TIDE|tide/.test(xml) && !/<w:tab\/>|\t/.test(xml) && /w:ind w:left/.test(part('styles') + xml), 'the lettering script is a Word file with real indents and no tabs');
  await files(); const rtf = (await save('[data-act=export-letters-rtf]')).bytes.toString('latin1'); ok(rtf.startsWith('{\\rtf') && !/\\tab\b/.test(rtf), 'and an RTF file');
  const pdf = async (open, kind) => { await files(); await p.click(open); await p.waitForSelector(`[data-kind=${kind}]`); await p.click(`[data-kind=${kind}]`); if (kind === 'facing') await shot('r14-paper'); const f = await save('[data-act=book-make]'); await p.waitForSelector('[data-act=book-make]', { state: 'detached' }); return PDFDocument.load(f.bytes); };
  const sizes = (d) => d.getPages().map((x) => Math.round((x.getWidth() / x.getHeight()) * 100) / 100);
  const facing = await pdf('[data-act=export-book]', 'facing'); eq([facing.getPageCount(), sizes(facing).every((x) => x > 1.2)], [3, true], 'the rough book is a PDF of three openings');
  const single = await pdf('[data-act=export-book]', 'single'); eq(sizes(single).map((x) => x > 1), [false, true, false, false], 'or of single pages, the spread twice as wide');
  eq((await pdf('[data-act=export-book]', 'sheet')).getPageCount(), 1, 'or the whole book on one sheet');
  ok((await pdf('[data-act=export-pack]', 'pack')).getPageCount() >= 4, 'the artist’s pack has every page');

  // ----- a long book -----
  const backup = join(tmpdir(), `sw-comic-${W}.scriptwright-backup.json`); writeFileSync(backup, asBackup([longComic(200)]));
  await menu(); await tab(`${scope} [data-act=import]`); const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click(`${scope} [data-act=import]`)]); await ch.setFiles(backup);
  await p.waitForTimeout(800); if (!(await p.$(`${scope} [data-testid=script-list]`))) await menu(); await tab(`${scope} [data-testid=script-list]`);
  await p.click(`${scope} [data-testid=script-list] :text("The Long Comic")`); await p.waitForFunction(() => /Long Comic/.test(document.querySelector('[data-testid=title]')?.textContent)); await p.waitForTimeout(500);
  await files(); await p.click('[data-act=export-pack]'); await p.waitForSelector('[data-kind=pack]');
  await p.evaluate(() => { window.__gap = 0; let t = performance.now(); const f = () => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; window.__go = requestAnimationFrame(f); }; f(); });
  await p.click('[data-act=book-make]'); await p.waitForFunction(() => /Page (\d{2,}) of 200/.test(document.querySelector('[data-testid=book-job]')?.textContent ?? ''), null, { timeout: 30000 }); await shot('r15-job');
  await p.click('[data-act=book-stop]'); await p.waitForSelector('[data-act=book-make]'); ok(/Stopped/.test(await p.textContent('.toast')), 'a long file says how far it is, and can be stopped');
  const t1 = Date.now(), [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-act=book-make]')]), took = Date.now() - t1, gap = await p.evaluate(() => { cancelAnimationFrame(window.__go); return Math.round(window.__gap); });
  const long = await PDFDocument.load(readFileSync(await d.path())); ok(long.getPageCount() >= 200, `an artist's pack of 200 pages is made (${took} ms, ${long.getPageCount()} sheets, the longest wait ${gap} ms)`);
  ok(gap < 2500, 'and the app answers while it works');
  eq(await fits(), true, 'nothing sticks out');
  await ctx.close();
}
