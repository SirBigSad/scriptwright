// The Windows app's own part, in a browser: the page talks to a stand-in for the shell (what
// src-tauri/src/shell.rs answers), so files handed over, the lock, the title, F11, questions and
// closing are gone through as on a PC. The window itself and Windows' own dialogs are not here.
// Then printing, by the browser's own print. Part of tests/ui.mjs, which calls it at PC width.
import { readFileSync } from 'node:fs';

function standIn() {
  const kept = JSON.parse(sessionStorage.getItem('shell') ?? '{"secrets":{},"files":[]}'), keep = () => sessionStorage.setItem('shell', JSON.stringify(kept));
  const calls = {}, heard = {};
  let n = 0;
  const said = { title: '', full: false, asked: [], answer: 'Cancel', closed: [] };
  window.shell = { said, hand: (...files) => { kept.files.push(...files); keep(); for (const f of heard['file-waiting'] ?? []) calls[f]({ event: 'file-waiting', payload: null }); }, hold: (...files) => { kept.files.push(...files); keep(); }, close: () => { for (const f of heard.closing ?? []) calls[f]({ event: 'closing', payload: null }); }, left: () => kept.files.length };
  const does = {
    file_name: () => kept.files[0]?.name ?? null,
    file_take: () => { const f = kept.files.shift(); keep(); if (f.gone) throw 'not there'; return new TextEncoder().encode(f.text).buffer; },
    secret_get: ({ name }) => kept.secrets[name] ?? null,
    secret_set: ({ name, value }) => { kept.secrets[name] = value; keep(); },
    saved_for_close: ({ saved }) => { said.closed.push(saved); },
    'plugin:event|listen': ({ event, handler }) => { (heard[event] ??= []).push(handler); return ++n; },
    'plugin:window|set_title': ({ value }) => { said.title = value; },
    'plugin:window|set_fullscreen': ({ value }) => { said.full = value; },
    'plugin:dialog|message': ({ message }) => { said.asked.push(message); return said.answer; },
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback: (f) => { calls[++n] = f; return n; },
    invoke: async (cmd, args) => { if (!does[cmd]) throw new Error(`the stand-in has no ${cmd}`); return does[cmd](args); },
  };
  // What the dialog plugin does to this one: it answers before the writer does.
  window.confirm = async () => false;
}

export async function checkShell({ browser, PORT, ok, eq, errors }) {
  console.log('The Windows app’s own part');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(standIn);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`shell: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`shell: ${c.text()}`); });
  const titled = (t) => p.waitForFunction((x) => document.querySelector('[data-testid=title]')?.textContent === x, t);
  const said = () => p.evaluate(() => window.shell.said);
  const lines = () => p.$$eval('[data-testid=script] > .b', (els) => els.map((e) => e.textContent));
  const scripts = () => p.$$eval('.nv-script b', (els) => els.map((e) => e.textContent));
  const play = (title, line) => `Title: ${title}\n\nINT. HALL - DAY\n\n${line}\n`;
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b');
  ok(/default-src 'self'/.test((await p.request.get(`http://localhost:${PORT}/`)).headers()['content-security-policy'] ?? ''), 'the page runs under the Windows app’s own content policy');
  await p.waitForFunction(() => window.shell.said.title === 'The Lamplighter - Scriptwright');
  ok(true, 'the window is called after the script');

  // A file while something is being written.
  await p.click('[data-testid=script] > .b >> nth=-1'); await p.keyboard.press('End'); await p.keyboard.type(' Words not saved yet');
  await p.evaluate((t) => window.shell.hand({ name: 'Harbour.fountain', text: t }), play('Harbour', 'Boats knock together.'));
  await titled('Harbour');
  ok((await lines()).includes('Boats knock together.') && (await said()).title === 'Harbour - Scriptwright', 'a file opened from Windows opens in the running window');
  await p.click('[data-rail=scripts]');
  await p.click('.nv-script:has-text("The Lamplighter") .row'); await titled('The Lamplighter');
  ok((await lines()).at(-1).endsWith('Words not saved yet'), 'and what was being written is saved first');
  await p.evaluate((t) => window.shell.hand({ name: 'Harbour.fountain', text: t }), play('Harbour', 'Boats knock together.'));
  await titled('Harbour');
  eq((await scripts()).filter((t) => t === 'Harbour').length, 1, 'the same file again opens the script it became, not a second copy');
  await p.evaluate(([a, b]) => window.shell.hand({ name: 'One.fountain', text: a }, { name: 'gone.fdx', gone: true }, { name: 'Two.fountain', text: b }), [play('One', 'First.'), play('Two', 'Second.')]);
  await titled('Two');
  ok((await scripts()).includes('One'), 'several at once all come in, and one that cannot be read does not stop the rest');

  // Questions wait for their answer.
  await p.click('.nv-script:has-text("One") .tiny'); await p.waitForTimeout(200);
  ok((await said()).asked.length === 1 && (await scripts()).includes('One'), 'a question answered with Cancel changes nothing');
  await p.evaluate(() => { window.shell.said.answer = 'Ok'; });
  await p.click('.nv-script:has-text("One") .tiny');
  await p.waitForFunction(() => ![...document.querySelectorAll('.nv-script b')].some((e) => e.textContent === 'One'));
  ok(true, 'and with OK does what it asked about');

  await p.keyboard.press('F11'); await p.waitForFunction(() => window.shell.said.full === true);
  await p.keyboard.press('Escape'); await p.waitForFunction(() => window.shell.said.full === false);
  ok(true, 'F11 has the window fill the screen, and Escape gives it back');

  // Closing.
  await p.click('[data-testid=script] > .b >> nth=-1'); await p.keyboard.press('End'); await p.keyboard.type(' Last words.');
  await p.evaluate(() => window.shell.close());
  await p.waitForFunction(() => window.shell.said.closed.length === 1);
  eq((await said()).closed, [true], 'closing saves, and says when it is done');
  await p.reload(); await titled('Two');
  ok((await lines()).at(-1).endsWith('Last words.'), 'with the last words typed');

  // The lock: a file waits behind it, and the title gives nothing away.
  await p.click('[data-rail=tools]'); await p.click('.side [data-act=settings]'); await p.click('[data-act=set-lock]');
  await p.fill('[data-testid=pin-new]', '4821'); await p.fill('[data-testid=pin-again]', '4821'); await p.click('[data-act=pin-set]');
  await p.waitForSelector('[data-testid=lock-on]');
  await p.evaluate((t) => window.shell.hold({ name: 'Secret.fountain', text: t }), play('Secret', 'Behind the door.'));
  await p.reload(); await p.waitForSelector('[data-testid=lockscreen]'); await p.waitForTimeout(500);
  await p.evaluate((t) => window.shell.hand({ name: 'Later.fountain', text: t }), play('Later', 'Still behind it.'));
  await p.waitForTimeout(500);
  eq([await p.textContent('[data-testid=title]'), (await said()).title.includes('Two'), !!(await p.$('[data-testid=lockscreen]'))], ['Two', false, true], 'while locked, a file does not open and the title names no script');
  await p.evaluate(() => window.shell.close()); await p.waitForFunction(() => window.shell.said.closed.length === 1);
  ok(true, 'and the window still closes');
  await p.fill('[data-testid=lock-pin]', '4821'); await p.keyboard.press('Enter');
  await titled('Later');
  await p.click('[data-rail=scripts]');
  ok((await scripts()).includes('Secret') && (await said()).title === 'Later - Scriptwright', 'unlocked, the files that waited open');

  // A script that cannot be saved is not left for another, and closing says so.
  await p.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
  const expected = errors.length;
  await p.click('[data-testid=script] > .b >> nth=-1'); await p.keyboard.press('End'); await p.keyboard.type(' No room.');
  await p.evaluate(() => { window.shell.said.closed = []; window.shell.close(); });
  await p.waitForFunction(() => window.shell.said.closed.length === 1);
  await p.click('.nv-script:has-text("Two") .row'); await p.waitForTimeout(400);
  ok((await said()).closed[0] === false && (await p.textContent('[data-testid=title]')) === 'Later' && (await lines()).at(-1).endsWith('No room.'), 'what could not be saved is not left, and closing hears that it was not');
  errors.length = expected; // the failed saves above say so in the console
  await ctx.close();
}

/** What goes to the printer: the browser's own PDF of a print, read back page by page. */
export async function checkPrint({ browser, PORT, DIR, ok, eq, errors }) {
  console.log('Printing');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { window.printed = 0; window.print = () => { window.printed++; }; });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`print: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`print: ${c.text()}`); });
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const read = async (data) => {
    const d = await pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: false }).promise, out = [];
    for (let k = 1; k <= d.numPages; k++) {
      const pg = await d.getPage(k), v = pg.getViewport({ scale: 1 }), t = await pg.getTextContent(), rows = new Map();
      for (const i of t.items) if (i.str.trim()) { const y = Math.round(i.transform[5]); const at = [...rows.keys()].find((q) => Math.abs(q - y) < 3) ?? y; rows.set(at, [...(rows.get(at) ?? []), i]); }
      out.push({ w: Math.round(v.width), h: Math.round(v.height), rows: [...rows].sort((a, b) => b[0] - a[0]).map(([y, is]) => ({ y, x: Math.round(Math.min(...is.map((i) => i.transform[4]))), t: is.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join('').replace(/\s+/g, '') })) });
    }
    return out;
  };
  const print = async (go) => {
    const was = await p.evaluate(() => window.printed);
    await go();
    await p.waitForFunction((n) => window.printed > n, was, { timeout: 60000 });
    const bytes = await p.pdf({ preferCSSPageSize: true, printBackground: true });
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await p.waitForFunction(() => !document.querySelector('.print-root'));
    return read(bytes);
  };
  const saved = async (go) => { const [d] = await Promise.all([p.waitForEvent('download'), go()]); return read(readFileSync(await d.path())); };
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b');
  /** What was printed against the PDF of the same thing. */
  const same = (paper, file, what) => {
    eq(paper.map((x) => [x.w, x.h]), file.map((x) => [x.w, x.h]), `${what}: as many pages as the PDF has, of the same size (${paper.length})`);
    eq(paper.map((x) => x.rows.map((r) => r.t)), file.map((x) => x.rows.map((r) => r.t)), `${what}: the same words, line for line`);
    const off = Math.max(...paper.flatMap((x, k) => x.rows.map((r, i) => Math.max(Math.abs(r.x - (file[k]?.rows[i]?.x ?? 999)), Math.abs(r.y - (file[k]?.rows[i]?.y ?? 999))))));
    ok(off <= 3, `${what}: in the same places (at most ${off} points apart)`);
  };
  const paper = await print(() => p.keyboard.press('Control+p'));
  await p.keyboard.press('Control+e'); await p.waitForSelector('[data-act=export-paper]');
  await p.screenshot({ path: `${DIR}/s01-export-print.png` });
  same(paper, await saved(() => p.click('[data-act=export-pdf]')), 'Ctrl+P');
  // A title page with everything on it, and a play with its cast page.
  const bring = async (name, text) => { await p.click('[data-rail=scripts]'); const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act=import]')]); await c.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) }); };
  await bring('Salt.fountain', 'Title: Salt\nCredit: Written by\nAuthor: A. Writer\nSource: From a tale\nDraft date: Second draft\nContact:\n    1 Quay Street\n    writer@example.com\n\nINT. KITCHEN - DAY\n\nIt is *raining* **hard**.\n\nMARA\n(quietly)\nSalt.\n');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Salt');
  const salt = await print(() => p.keyboard.press('Control+p'));
  await p.keyboard.press('Control+e');
  same(salt, await saved(() => p.click('[data-act=export-pdf]')), 'A full title page');
  // A book: the manuscript and the printed book.
  await p.keyboard.press('Alt+n'); await p.fill('[data-testid=new-title]', 'Tidewater'); await p.selectOption('[data-testid=new-format]', 'book'); await p.press('[data-testid=new-title]', 'Enter');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Tidewater');
  await p.click('[data-testid=script] > .b'); await p.keyboard.type('The Quay'); await p.keyboard.press('Enter');
  for (let k = 0; k < 12; k++) { await p.keyboard.insertText('The water went out past the last of the posts, and nobody on the quay said that they had seen it go. '.repeat(5).trim()); await p.keyboard.press('Enter'); }
  await p.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent));
  for (const [cmd, way, pdf, what] of [['novel-manuscript', 'typed', 'book-typed', 'A manuscript'], ['novel-print', 'print', 'book-print', 'A printed book']]) {
    const sheet = async () => { await p.keyboard.press('Control+k'); await p.waitForSelector('[data-testid=palette] input'); await p.keyboard.type(cmd === 'novel-print' ? 'Printed book as a PDF' : 'Manuscript as a PDF'); await p.keyboard.press('Enter'); await p.waitForSelector(`[data-act=paper-${way}]`); };
    await sheet();
    const got = await print(() => p.click(`[data-act=paper-${way}]`));
    await sheet();
    same(got, await saved(() => p.click(`[data-act=${pdf}]`)), what);
    await p.keyboard.press('Escape');
  }
  await ctx.close();
}

/** The very first start on a PC, by keyboard alone, and the credits with their full terms. */
export async function checkStart({ browser, PORT, DIR, ok, eq, errors }) {
  console.log('The first start, and the credits');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`start: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`start: ${c.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=welcome]');
  await p.screenshot({ path: `${DIR}/s02-first-start.png` });
  eq(await p.$$eval('[data-welcome]', (els) => els.map((e) => e.dataset.welcome)), ['screenplay', 'stage', 'sitcom', 'radio', 'comic', 'game', 'book'], 'the first start offers everything that can be written here');
  eq(await p.$eval('[data-testid=welcome]', (e) => [...e.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.offsetHeight > 48).length), 0, 'and no name there is cut or broken');
  await p.reload(); await p.waitForSelector('[data-testid=welcome]');
  await p.focus('[data-welcome=stage]'); await p.keyboard.press('Enter');
  await p.waitForSelector('[data-testid=new-title]');
  eq(await p.inputValue('[data-testid=new-format]'), 'stage', 'one press leads to a new one of that kind');
  await p.keyboard.type('Low Water'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Low Water');
  ok(!(await p.$('[data-testid=welcome]')), 'the welcome has gone once something is made');
  await p.reload(); await p.waitForSelector('[data-testid=script] > .b');
  ok(!(await p.$('[data-testid=welcome]')), 'and does not come back');
  await p.click('[data-rail=help]'); await p.click('[data-act=credits]');
  await p.waitForSelector('[data-testid=credits-group]');
  await p.screenshot({ path: `${DIR}/s03-credits.png` });
  const words = (await p.$$eval('[data-testid=credits-group]', (els) => els.map((e) => e.textContent))).join(' ');
  ok(/Courier Prime/.test(words) && /Literata/.test(words) && /[Hh]yphen/.test(words), 'the credits name the fonts and the hyphenation lists');
  await ctx.close();
  // On the smallest phone Help has to fit between the edges.
  const small = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true }), q = await small.newPage();
  await q.goto(`http://localhost:${PORT}/`); await q.waitForSelector('[data-testid=script] > .b');
  ok(!(await q.$('[data-testid=welcome]')), 'on a phone the page is not covered by a welcome');
  await q.click('[data-act=menu]'); await q.click('[data-testid=drawer] .row:has-text("Help")'); await q.waitForSelector('.help table');
  eq(await q.$eval('.help', (e) => { const w = e.closest('[data-testid=sheet]').getBoundingClientRect().right - 8; return [...e.querySelectorAll('table, td, kbd')].filter((x) => x.getBoundingClientRect().right > w).length; }), 0, 'nothing in Help runs off a small phone');
  await small.close();
}
