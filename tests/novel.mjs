// A book in a browser, by keyboard on a PC and by touch on a phone: prose typed as in a word processor,
// chapters cut, joined and moved, the target, the pages, every file, a book brought in, and the words
// the screens use. Part of tests/ui.mjs, which calls it at every size.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

export async function checkNovel({ browser, W, H, wide, PORT, DIR, ok, eq, errors }) {
  console.log('The book');
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: wide ? 1 : 2, hasTouch: !wide, acceptDownloads: true });
  const p = await ctx.newPage(), asked = [];
  p.on('request', (r) => asked.push(r.url()));
  p.on('pageerror', (e) => errors.push(`novel: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`novel: ${c.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b');
  await p.waitForTimeout(500);
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const menu = async () => { if (!wide) { await p.click('[data-act=menu]'); await p.waitForSelector('[data-testid=drawer]'); } };
  const tab = async (sel) => { const t = await p.$eval(sel, (e) => { const q = e.closest('[role=tabpanel]'); return q?.hidden ? q.id.replace('nav-', '') : null; }).catch(() => null); if (t) await p.click(`[data-rail=${t}]`); };
  const row = async (act) => { await menu(); await tab(`${scope} [data-act=${act}]`); await p.click(`${scope} [data-act=${act}]`); };
  const named = async (name) => { await menu(); await tab(`${scope} .row:has-text("${name}")`); await p.click(`${scope} .row:has-text("${name}")`); };
  const sheet = async () => { await p.waitForSelector('[data-testid=sheet]'); await p.waitForTimeout(250); };
  const close = async () => { await p.click('[data-testid=sheet] [aria-label=Close]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' }); };
  const shot = async (n) => { await p.waitForTimeout(250); await p.screenshot({ path: `${DIR}/${n}.png` }); };
  const saved = async () => { await p.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent)); await p.waitForTimeout(400); };
  const lines = () => p.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}|${e.textContent}`));
  /** The line being written. It is marked once the page has caught up with the typing. */
  const cur = async () => { await p.waitForTimeout(300); await p.waitForSelector('[data-testid=script] > .b.cur', { state: 'attached' }); return p.$eval('[data-testid=script] > .b.cur', (e) => `${e.dataset.t}|${e.textContent}`); };
  const kind = (k) => p.click(`[data-testid=pill] [data-el=${k}]`);
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const caretAt = (text, o) => p.evaluate(([t, n]) => {
    const el = [...document.querySelectorAll('[data-testid=script] > .b')].find((e) => e.textContent === t), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = n, node = w.nextNode();
    while (node && left > node.data.length) { left -= node.data.length; node = w.nextNode(); }
    el.closest('[contenteditable]').focus(); getSelection().collapse(node ?? el, node ? left : 0);
  }, [text, o]).then(() => p.waitForTimeout(80));
  /** What a sheet says, to look for the words of a script in. */
  const film = (t) => [...new Set(t.match(/\b(?:scripts?|scenes?(?! break)|screenplays?|INT\.)\b/gi) ?? [])];

  ok(!asked.some((u) => /\/(Pages|Out|en-us|laid|exports|BookPicture)-|EBGaramond|Literata|Tinos/.test(u)), 'a screenplay fetches nothing of the book: no letters, no pages, no hyphens');
  await row('new');
  await p.fill('[data-testid=new-title]', 'Salt'); await p.selectOption('[data-testid=new-format]', 'book'); await shot('n01-new'); await p.click('[data-testid=sheet] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Salt');
  await p.waitForSelector('[data-act=coach-no]'); await p.click('[data-act=coach-no]');
  ok(!(await p.$('[data-act=story], [data-act=planner], [data-act=breakdown], [data-act=desk]')), 'nothing of a film set is offered in a book');

  // ----- typing -----
  await p.click('[data-testid=script] > .b');
  await kind('scene'); await p.keyboard.type('The Pier'); await p.keyboard.press('Enter');
  await p.keyboard.type('"Oh," she said. "It\'s you."'); await p.keyboard.press('Enter');
  await p.keyboard.type('He waited--not long--and sat down.');
  eq(await lines(), ['scene|The Pier', 'action|“Oh,” she said. “It’s you.”', 'action|He waited—not long—and sat down.'], 'quotes curl and two hyphens become a dash as they are typed');
  await p.keyboard.type(' "');
  await p.keyboard.press('Control+z');
  ok((await cur()).endsWith('down. "'), `one undo gives back what was typed (${await cur()})`);
  await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
  const look = await p.evaluate(() => { const b = [...document.querySelectorAll('[data-testid=script] > .b')], s = b.map((e) => getComputedStyle(e)); return { face: s[1].fontFamily, first: parseFloat(s[1].textIndent), next: parseFloat(s[2].textIndent), up: s[0].textTransform, gap: b[2].getBoundingClientRect().top - b[1].getBoundingClientRect().bottom, line: b[1].getBoundingClientRect().width / parseFloat(s[1].fontSize) }; });
  ok(/Literata/.test(look.face) && look.first === 0 && look.next > 15 && look.up === 'none' && Math.abs(look.gap) < 1 && look.line < 42, `it reads like a page of a book (${JSON.stringify(look)})`);
  await p.keyboard.press('Enter'); await kind('transition'); await p.keyboard.press('Enter');
  eq(await cur(), 'action|', 'after a break comes the next paragraph');
  await p.keyboard.type('Morning came late.'); await p.keyboard.press('Enter'); await p.keyboard.type('# The Boat'); 
  eq(await cur(), 'scene|The Boat', 'a # on a new line begins a chapter');
  await p.keyboard.press('Enter'); await p.keyboard.type('There was no boat. There was a rope.');
  eq(await p.$$eval('[data-testid=script] > .b[data-t=scene]', (e) => e.map((x) => x.dataset.pre)), ['Chapter 1', 'Chapter 2'], 'chapters number themselves');
  // Slanted words, by the button, with nothing chosen.
  await caretAt('There was no boat. There was a rope.', 15); await p.click('[data-testid=pill] [data-act=italic]');
  eq([await cur(), await p.$eval('[data-testid=script] .em-i', (e) => getComputedStyle(e).fontStyle)], ['action|There was no *boat*. There was a rope.', 'italic'], 'the I button slants the word the caret is in, and it is shown slanted');
  await p.keyboard.press('Control+z'); eq(await cur(), 'action|There was no boat. There was a rope.', 'and one undo makes it straight');
  // Enter and Backspace, in the middle and at the edges.
  await caretAt('There was no boat. There was a rope.', 19); await p.keyboard.press('Enter');
  eq((await lines()).slice(-2), ['action|There was no boat. ', 'action|There was a rope.'], 'Enter cuts a paragraph in two');
  await p.keyboard.press('Backspace');
  eq((await lines()).at(-1), 'action|There was no boat. There was a rope.', 'Backspace at its start gives back exactly what was there');
  if (!wide) {
    const cdp = await ctx.newCDPSession(p), all = (await lines()).at(-1).slice(7);
    await caretAt(all, all.length);
    for (const t of [' And', ' Andth', ' And then']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
    await cdp.send('Input.insertText', { text: ' And then' }); await p.waitForTimeout(150); await cdp.send('Input.insertText', { text: ' "rain."' }); await p.waitForTimeout(250);
    eq(await cur(), `action|${all} And then “rain.”`, 'words from a phone keyboard or the S Pen land once, with their quotes curled');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  }
  await saved(); await shot('n02-writing'); ok(await fits(), 'nothing is wider than the screen');

  // ----- chapters -----
  const heads = () => p.$$eval('[data-testid=script] > .b[data-t=scene]', (e) => e.map((x) => `${x.dataset.pre}: ${x.textContent}`)), wordsNow = async () => (await lines()).filter((l) => !l.startsWith('scene')).map((l) => l.replace(/^\w+\|/, '')).join(' ').split(/[^\p{L}’]+/u).filter(Boolean).length;
  const before = await wordsNow();
  await caretAt('He waited—not long—and sat down.', 19);
  if (wide) await p.keyboard.press('Alt+Shift+Enter'); else await kind('scene');
  await p.waitForTimeout(150);
  eq([await heads(), (await lines()).slice(2, 5)], [['Chapter 1: The Pier', 'Chapter 2: ', 'Chapter 3: The Boat'], ['action|He waited—not long—', 'scene|', 'action|and sat down.']], 'a chapter can be cut anywhere: what follows is in the new one');
  eq(await wordsNow(), before, 'and no word is lost');
  await p.waitForTimeout(400);
  await menu(); await tab(`${scope} [data-testid=scene-list]`); 
  const list = await p.$eval(`${scope}`, (e) => e.textContent); ok(/Chapter 2/.test(list), 'the list names a chapter with no title by its number');
  await shot('n03-chapters');
  if (!wide) await p.keyboard.press('Escape');
  if (!wide && await p.$('[data-testid=drawer]')) await p.mouse.click(W - 8, H / 2);
  await p.click(wide ? '.topbar [data-act=board], [data-act=board]' : '[data-act=board]'); await p.waitForSelector('.card'); await p.waitForTimeout(300); await shot('n04-board');
  eq(film(await p.$eval('.app', (e) => { const c = e.cloneNode(true); c.querySelectorAll('.side, [data-testid=drawer]').forEach((x) => x.remove()); return c.innerText ?? c.textContent; })), [], 'the board speaks of chapters, not of scenes');
  if (wide) await p.dblclick('.card >> nth=1'); else await p.click('.card >> nth=1 >> button >> nth=0');
  await p.waitForSelector('[data-testid=sheet] [data-act=scene-join]');
  await shot('n05-card');
  await p.click('[data-testid=sheet] [data-act=scene-join]');
  await p.waitForTimeout(250); if (await p.$('[data-testid=sheet]')) await close();
  await p.click('[data-act=write]'); await p.waitForSelector('[data-testid=script] > .b'); await p.waitForTimeout(250);
  eq([await heads(), await wordsNow()], [['Chapter 1: The Pier', 'Chapter 2: The Boat'], before], 'joining it with the one before puts it back');
  // Moved: dragged in the list on a PC, with the button on its card on a phone. Undo takes it back.
  const order = await lines();
  if (wide) {
    await tab('[data-testid=scene-list]'); const a = await (await p.$('.nv-row:has-text("The Boat")')).boundingBox(), t = await (await p.$('.nv-row:has-text("The Pier")')).boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(t.x + t.width / 2, t.y + 12, { steps: 8 }); await p.mouse.move(t.x + t.width / 2, t.y + 3, { steps: 3 }); await p.mouse.up();
  } else { await p.click('[data-act=board]'); await p.waitForSelector('.card'); await p.click('.card >> nth=1 >> button >> nth=0'); await p.click('[data-testid=sheet] button:has-text("Move earlier")'); await p.waitForTimeout(150); if (await p.$('[data-testid=sheet]')) await close(); await p.click('[data-act=write]'); await p.waitForSelector('[data-testid=script] > .b'); }
  await p.waitForTimeout(300);
  eq([await heads(), await wordsNow()], [['Chapter 1: The Boat', 'Chapter 2: The Pier'], before], 'a chapter moves with everything in it, and the numbers follow');
  await p.click('[data-act=undo]'); await p.waitForTimeout(300); eq(await lines(), order, 'one undo puts it where it was');

  // ----- before and after the story, the target -----
  await row('matter'); await sheet(); await shot('n06-matter'); await p.click('[data-matter="Dedication"]'); await p.waitForTimeout(300);
  await p.keyboard.type('Ada'); eq((await lines()).slice(0, 2).map((l) => l.replace(/^\w+\|/, '')), ['Dedication', 'For Ada'], 'a dedication goes to the front, ready to write');
  eq(await heads(), ['undefined: Dedication', 'Chapter 1: The Pier', 'Chapter 2: The Boat'], 'and takes no number');
  await row('target'); await sheet(); await p.fill('[data-testid=goal-words]', '6000'); await p.press('[data-testid=goal-words]', 'Tab');
  const day = new Date(Date.now() + 9 * 864e5), iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  await p.fill('[data-testid=goal-due]', iso); await p.press('[data-testid=goal-due]', 'Tab'); await p.waitForTimeout(200);
  const pace = await p.textContent('[data-testid=book-pace]'); ok(/\b59\d\b/.test(pace), `the target says how much that is a day (${pace})`);
  await shot('n07-target'); await close();
  ok(/of 6,000/.test(await p.textContent('[data-testid=status]')), 'and the status says how far it is');

  // ----- the words on the screens -----
  for (const a of ['target', 'matter', 'reports', 'check', 'cast', 'plots', 'find', 'marks', 'snapshots', 'compare', 'read', 'dictate', 'goals', 'takes-none']) {
    if (a === 'takes-none') continue;
    await row(a); await sheet();
    const said = film(await p.$eval('[data-testid=sheet]', (e) => e.innerText + [...e.querySelectorAll('[placeholder],[aria-label]')].map((x) => ` ${x.getAttribute('placeholder') ?? ''} ${x.getAttribute('aria-label') ?? ''}`).join('')));
    eq(said, [], `${a}: said in the words of a book`); ok(await fits(), `${a} fits`); await close();
  }
  await named('Title page'); await sheet(); await p.fill('[data-testid=sheet] label:has-text("Author") input, [data-testid=sheet] label:has-text("Written by") input, [data-testid=sheet] label:has-text("Name") input', 'Ada Quill').catch(() => {}); await shot('n08-title'); await close();

  // ----- the pages -----
  await p.click('[data-act=pages]'); await p.waitForSelector('.bk-page'); await p.waitForTimeout(400);
  const count = async () => Number(await p.getAttribute('[data-testid=book-pages]', 'data-pages'));
  await p.click('[data-act=pages-print]'); const printed = await count(); ok(printed > 8 && printed % 2 === 0, `the book is set as pages (${printed})`); await shot('n09-pages');
  const base = await p.$eval('.bk-ln[data-id]', (e) => { const r = document.createRange(); r.selectNodeContents(e); return e.getBoundingClientRect().width > 0 && getComputedStyle(e).fontFamily; }); ok(/Garamond/.test(base), 'in the letters of a book');
  await p.click('[data-act=pages-typed]'); await p.waitForSelector('[data-way=typed] .bk-page'); await p.waitForTimeout(300); const typed = await count(); await shot('n10-manuscript');
  await p.click('.bk-ln:has-text("Morning came late.")'); await p.waitForSelector('[data-testid=script] > .b.cur'); await p.waitForTimeout(200);
  eq(await cur(), 'action|Morning came late.', 'a line pressed on the page is where the writing goes on');

  // ----- the files -----
  const files = async () => { await named('Export'); await sheet(); };
  const grab = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); const f = join(tmpdir(), `sw-novel-${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); return { name: d.suggestedFilename(), bytes: new Uint8Array(readFileSync(f)), path: f }; };
  await files(); eq(film((await p.innerText('[data-testid=sheet]')).replace(/For a screenwriting app[\s\S]*/i, '')), [], 'Export speaks of a book'); await shot('n11-files');
  await p.click('[data-act=out-typed]'); await p.waitForSelector('.bk-look .bk-page'); await p.waitForTimeout(300); await shot('n12-out-manuscript');
  const word = await grab('[data-act=book-word]'), z = unzipSync(word.bytes), doc = strFromU8(z['word/document.xml']);
  ok(/\.docx$/.test(word.name) && /<w:pStyle w:val="Heading2"\/>/.test(doc) && /w:pageBreakBefore/.test(strFromU8(z['word/styles.xml'])) && !/<w:tab\/>/.test(doc) && doc.includes('“Oh,” she said.'), 'the manuscript for Word has real headings and no tabs');
  await p.waitForTimeout(300); if (!(await p.$('[data-act=book-typed]'))) { await files(); await p.click('[data-act=out-typed]'); await p.waitForSelector('[data-act=book-typed]'); }
  eq((await PDFDocument.load((await grab('[data-act=book-typed]')).bytes)).getPageCount(), typed, 'the manuscript as a PDF has the pages of the page view');
  await p.waitForTimeout(300); if (await p.$('[data-testid=sheet]')) await close();
  await files(); await p.click('[data-act=out-print]'); await p.waitForSelector('.bk-look .bk-page'); await p.waitForTimeout(300); await shot('n13-out-print');
  const pdf = await PDFDocument.load((await grab('[data-act=book-print]')).bytes);
  eq([pdf.getPageCount(), pdf.getPage(0).getSize()], [printed, { width: 396, height: 612 }], 'the printed book has the pages of the page view, in their real size');
  await p.waitForTimeout(300); if (await p.$('[data-testid=sheet]')) await close();
  await files(); await p.click('[data-act=out-epub]'); await p.waitForSelector('[data-act=book-epub]'); await shot('n14-out-ebook');
  const ebook = await grab('[data-act=book-epub]'), e = unzipSync(ebook.bytes);
  ok(/\.epub$/.test(ebook.name) && strFromU8(e.mimetype) === 'application/epub+zip' && Object.values(e).some((x) => strFromU8(x).includes('Morning came late.')), 'the e-book is an EPUB with the text in it');
  await p.waitForTimeout(300); if (await p.$('[data-testid=sheet]')) await close();
  for (const [k, re] of [['rtf', /^\{\\rtf1/], ['html', /<!doctype html>/i], ['md', /^# Salt/], ['txt', /^SALT/], ['fdx', /<FinalDraft/], ['fountain', /The Pier/]]) { await files(); const f = await grab(`[data-act=export-${k}]`); ok(re.test(strFromU8(f.bytes)) && strFromU8(f.bytes).includes('Morning came late.'), `${k}: every word is in the file`); await p.waitForTimeout(250); if (await p.$('[data-testid=sheet]')) await close(); }

  // ----- a book brought in -----
  const src = join(tmpdir(), `sw-old-novel-${Date.now()}.txt`), para = 'It had rained for a week, and the road to the ford was gone; so they went by the hill, which took longer, and nobody spoke of it afterwards.';
  writeFileSync(src, `CHAPTER ONE\n\nThe Hill\n\n${para}\n\n${para}\n\n* * *\n\n${para}\n\nCHAPTER TWO\n\nThe Ford\n\n${para}\n`);
  for (const [path, title] of [[src, 'From a text file'], [word.path, 'From Word']]) {
    await row('new'); await p.selectOption('[data-testid=new-format]', 'book'); await p.waitForTimeout(80);
    const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act=new-book-file]')]); await ch.setFiles(path);
    await p.waitForSelector('[data-testid=read-chapters]'); await p.waitForTimeout(200);
    const n = (await p.$$('[data-testid=read-chapters] .bk-ch')).length, was = await p.textContent('[data-testid=title]');
    ok(n >= 2 && was !== title, `${title}: its chapters are shown before anything is made (${n})`); if (path === src) await shot('n15-brought');
    await p.fill('[data-testid=read-title]', title); await p.click('[data-act=read-make]');
    await p.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent === t, title); await p.waitForTimeout(300);
    const got = await lines();
    if (path === src) eq(got.map((l) => l.split('|')[0]), ['scene', 'action', 'action', 'transition', 'action', 'scene', 'action'], 'a text file becomes chapters, paragraphs and breaks');
    else ok(got.includes('action|Morning came late.') && got.includes('scene|The Boat'), 'our own Word file comes back with its chapters');
    if (await p.$('[data-act=coach-no]')) await p.click('[data-act=coach-no]');
  }
  // Into another format and back: not a letter is lost.
  const was = await lines(); await named('Look'); await sheet(); await p.selectOption('[data-testid=look-format]', 'screenplay'); await p.waitForTimeout(200); await p.selectOption('[data-testid=look-format]', 'book'); await p.waitForTimeout(200); await close();
  eq(await lines(), was, 'made into a screenplay and back, every line is as it was');
  await ctx.close();
}
