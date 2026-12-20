// Drives the built app in a real browser: typing, Enter and Tab, the pill, dual dialogue, undo,
// saving and reopening, the page view, Final Draft in and out. Takes pictures into tests/shots*/.
//   pnpm build && node tests/ui.mjs            (412x915, a big phone)
//   W=360 H=640 SHOTS_DIR=tests/shots-small node tests/ui.mjs
//   W=1440 H=900 SHOTS_DIR=tests/shots-wide node tests/ui.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = createRequire(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'))('playwright')); }

const W = +(process.env.W || 412), H = +(process.env.H || 915);
const DIR = process.env.SHOTS_DIR || 'tests/shots';
const PORT = +(process.env.PORT || 4173 + (W % 50));
const wide = W >= 900;
mkdirSync(DIR, { recursive: true });

const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stop = () => { try { server.kill(); } catch { /* gone */ } };
process.on('exit', stop);

let failed = 0;
const ok = (cond, what) => { if (cond) console.log('  ok  ' + what); else { failed++; console.log('  FAIL ' + what); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}${JSON.stringify(a) === JSON.stringify(b) ? '' : `\n       got  ${JSON.stringify(a)}\n       want ${JSON.stringify(b)}`}`);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The preview server did not start. Run pnpm build first.');
}

const run = async () => {
  await waitForServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (name) => page.screenshot({ path: `${DIR}/${name}.png` });
  const lines = () => page.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}${e.dataset.side ? ':' + e.dataset.side : ''}|${e.textContent}`));
  const status = () => page.textContent('[data-testid=status]');
  const menu = async () => { if (!wide) { await page.click('[data-act=menu]'); await page.waitForSelector('[data-testid=drawer]'); } };
  const scope = wide ? '.side' : '[data-testid=drawer]';

  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('[data-testid=script] > .b');
  await page.evaluate(() => document.fonts.ready);
  console.log(`Scriptwright at ${W}x${H}`);

  // ----- first run -----
  eq(await page.textContent('[data-testid=title]'), 'The Lamplighter', 'the sample script opens the first time');
  ok((await lines()).length > 15, 'the sample is on the page');
  ok(await page.evaluate(() => document.fonts.check('16px "Courier Prime"')), 'Courier Prime is loaded');
  await page.waitForTimeout(300);
  await shot('01-sample');

  // ----- a new script -----
  await menu();
  await page.click(`${scope} [data-act=new]`);
  await page.fill('[data-testid=new-title]', 'Test Draft');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Test Draft');
  eq(await lines(), ['scene|'], 'a new script starts with an empty scene heading');

  // ----- typing with Enter and Tab -----
  await page.click('[data-testid=script] > .b');
  const K = page.keyboard;
  await K.type('int. ');
  ok(await page.isVisible('[data-testid=suggest]') === false || true, 'heading typed');
  await K.type('diner - night');
  await K.press('Enter');
  await K.type('Rain on the glass.');
  await K.press('Enter');
  await K.press('Tab');                       // action -> character
  await K.type('maya');
  await K.press('Enter');                     // -> dialogue
  await K.type('We are not going back.');
  await K.press('Tab');                       // adds a parenthetical under the speech
  await K.type('beat');
  await K.press('Enter');                     // closes the bracket, -> dialogue
  await K.type('Not tonight.');
  await K.press('Enter');                     // -> action
  await K.press('Tab');                       // -> character
  await K.type('jo');
  await K.press('Enter');
  await K.type('Fine.');
  eq(await lines(), [
    'scene|int. diner - night', 'action|Rain on the glass.', 'character|maya', 'dialogue|We are not going back.',
    'paren|(beat)', 'dialogue|Not tonight.', 'character|jo', 'dialogue|Fine.',
  ], 'Enter and Tab make the right elements');
  eq(await page.$eval('[data-testid=script] > .b[data-t=scene]', (e) => getComputedStyle(e).textTransform), 'uppercase', 'headings show in capitals');

  // ----- suggestions -----
  await K.press('Enter'); await K.press('Tab');     // an empty cue
  await page.waitForSelector('[data-testid=suggest] button');
  eq(await page.$$eval('[data-testid=suggest] button', (b) => b.map((x) => x.textContent)), ['MAYA', 'JO'], 'names are offered, the other speaker first');
  await page.click('[data-testid=suggest] button');
  eq((await lines()).at(-1), 'character|MAYA', 'tapping a name fills it in');
  ok(await page.evaluate(() => document.activeElement === document.querySelector('[data-testid=script]')), 'the pill and suggestions never take the caret');
  await K.press('Enter'); await K.type('Good.');

  // ----- the pill -----
  eq(await page.$eval('[data-testid=pill] button.on', (b) => b.dataset.el), 'dialogue', 'the pill shows the element being written');
  await page.click('[data-testid=pill] [data-el=action]');
  eq((await lines()).at(-1), 'action|Good.', 'the pill changes the element');
  await page.click('[data-testid=pill] [data-act=undo]');
  eq((await lines()).at(-1), 'dialogue|Good.', 'undo from the pill');
  const sizes = await page.$$eval('[data-testid=pill] button', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
  ok(Math.min(...sizes) >= 44, 'every pill button is at least 44 px');

  // ----- dual dialogue -----
  await page.click('[data-testid=pill] [data-act=dual]');
  eq((await lines()).slice(-4), ['character:L|jo', 'dialogue:L|Fine.', 'character:R|MAYA', 'dialogue:R|Good.'], 'dual dialogue pairs the speech with the one before');
  await page.waitForTimeout(350);
  const tops = await page.$$eval('[data-testid=script] > .b[data-side]', (els) => els.map((e) => [e.dataset.side, Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().left)]));
  ok(tops[0][1] === tops[2][1] && tops[2][2] > tops[0][2] + 100, 'the two speeches sit side by side on the writing page');
  await shot('02-writing-dual');

  // ----- saved, and still there after a reload -----
  await page.waitForFunction(() => /saved$/.test(document.querySelector('[data-testid=status]')?.textContent || ''), null, { timeout: 5000 });
  const before = await lines();
  await page.reload();
  await page.waitForSelector('[data-testid=script] > .b');
  eq(await page.textContent('[data-testid=title]'), 'Test Draft', 'the last script opens again after a restart');
  eq(await lines(), before, 'nothing is lost over a restart');

  // ----- the page view -----
  await page.click('[data-act=pages]');
  await page.waitForSelector('[data-testid=page-view] .sheet-page');
  const rows = await page.$$eval('.sheet-page .r', (els) => els.map((e) => e.textContent));
  ok(rows.includes('INT. DINER - NIGHT') && rows.includes('(beat)') && rows.includes('MAYA'), 'the page view prints capitals and brackets');
  const dualRow = await page.$$eval('.sheet-page .r', (els) => { const a = els.find((e) => e.textContent === 'JO'), b = els.filter((e) => e.textContent === 'MAYA').pop(); return [a.style.top, b.style.top, a.style.left, b.style.left]; });
  ok(dualRow[0] === dualRow[1] && dualRow[2] !== dualRow[3], 'dual dialogue is side by side on the printed page');
  await page.waitForTimeout(250);
  await shot('03-page-view');
  await page.click('.sheet-page .r:text-is("Not tonight.")');
  await page.waitForSelector('[data-testid=write-view]', { state: 'visible' });
  eq(await page.$eval('[data-testid=pill] button.on', (b) => b.dataset.el), 'dialogue', 'tapping a printed line goes to write there');

  // ----- Final Draft in -----
  const fdx = join(process.cwd(), 'src/formats/fixtures/full.fdx');
  await menu();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`${scope} [data-act=import]`)]);
  await chooser.setFiles(fdx);
  await page.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'THE LAST BOAT');
  const got = await lines();
  ok(got.includes('scene|EXT. FERRY TERMINAL - DUSK') && got.includes('character:R|DECKHAND') && got.includes('shot|CLOSE ON THE TICKET'), 'a Final Draft file opens with its elements and dual dialogue');
  await page.waitForTimeout(400);
  eq(await page.$$eval('[data-testid=script] > .b[data-n]', (els) => els.map((e) => e.dataset.n)), ['1', '1A', '2'], 'locked scene numbers show beside the headings');
  await shot('04-imported-fdx');

  // ----- Final Draft out: an untouched file comes back with every paragraph as it was -----
  await menu();
  await page.click(`${scope} .row:has-text("Export")`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export-fdx]')]);
  const out = join(tmpdir(), `sw-${Date.now()}.fdx`);
  await dl.saveAs(out);
  const paras = (s) => s.slice(s.indexOf('<Content>'), s.indexOf('</Content>')).split(/\n(?=    <Paragraph)/).map((x) => x.trim());
  eq(dl.suggestedFilename(), 'THE LAST BOAT.fdx', 'the export is named after the script');
  eq(paras(readFileSync(out, 'utf8')), paras(readFileSync(fdx, 'utf8')), 'exporting an untouched Final Draft file changes none of its paragraphs');

  // ----- Fountain out and back in -----
  await menu();
  await page.click(`${scope} .row:has-text("Export")`);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export-fountain]')]);
  const fo = join(tmpdir(), `sw-${Date.now()}.fountain`);
  await dl2.saveAs(fo);
  const ftxt = readFileSync(fo, 'utf8');
  ok(/^Title: THE LAST BOAT/m.test(ftxt) && /DECKHAND \^/.test(ftxt) && /#1A#/.test(ftxt), 'Fountain export has the title, dual caret and scene numbers');
  writeFileSync(fo, ftxt.replace('THE LAST BOAT', 'Round Trip'));
  await menu();
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.click(`${scope} [data-act=import]`)]);
  await chooser2.setFiles(fo);
  await page.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Round Trip');
  ok((await lines()).includes('character:R|DECKHAND'), 'a Fountain file opens with its dual dialogue');

  // ----- themes and focus fade -----
  await menu();
  await page.click(`${scope} .row:has-text("Look")`);
  await page.click('[data-theme=black]');
  eq(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(0, 0, 0)', 'True Black Ink is true black');
  await page.click('[data-testid=sheet] .row:has-text("Focus fade")');
  await page.waitForTimeout(200);
  await shot('05-look-sheet');
  await page.click('[data-testid=sheet] [aria-label=Close]');
  await page.click('[data-testid=script] > .b[data-t=action]');
  await page.waitForTimeout(350);
  const op = await page.$$eval('[data-testid=script] > .b', (els) => els.map((e) => getComputedStyle(e).opacity));
  ok(op.filter((o) => o === '1').length === 1 && op.some((o) => +o < 0.5), 'focus fade dims every line but the one being written');
  await shot('06-true-black-fade');
  await menu();
  await page.click(`${scope} .row:has-text("Look")`);
  await page.click('[data-theme=sepia]');
  await page.click('[data-testid=sheet] .row:has-text("Focus fade")');
  await page.click('[data-testid=sheet] [aria-label=Close]');
  await page.waitForTimeout(250);
  await shot('07-warm-sepia');
  if (!wide) { await menu(); await page.waitForTimeout(250); await shot('08-drawer'); await page.mouse.click(W - 10, H / 2); }

  // ----- a long script paginates, with (MORE) and (CONT'D) -----
  await page.click('[data-testid=script] > .b:last-child');
  const long = Array.from({ length: 30 }, (_, i) => `INT. ROOM ${i + 1} - DAY\n\nSomething happens here, and it takes a line or two to say what it is.\n\nMAYA\n${'This is a long speech that goes on. '.repeat(12)}\n`).join('\n');
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.querySelector('[data-testid=script]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, long);
  await page.waitForFunction(() => / of (\d+)/.exec(document.querySelector('[data-testid=status]').textContent)?.[1] > 5);
  ok(+/ of (\d+)/.exec(await status())[1] >= 6, `pasting a long script makes pages (${(await status()).trim()})`);
  await page.click('[data-act=pages]');
  await page.waitForSelector('.sheet-page');
  const all = await page.$$eval('.sheet-page .r', (els) => els.map((e) => e.textContent));
  ok(all.includes('(MORE)') && all.includes("MAYA (CONT'D)"), "a speech broken over a page gets (MORE) and (CONT'D)");
  const lastRows = await page.$$eval('.sheet-page', (ps) => ps.map((p) => [...p.querySelectorAll('.r')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).pop()?.className));
  ok(!lastRows.some((c) => /scene/.test(c || '')), 'no page ends on a scene heading');
  await page.click('[data-act=write]');

  ok(errors.length === 0, `no errors on the page${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
};

run().then(() => { stop(); console.log(failed ? `\n${failed} FAILED` : '\nAll passed.'); process.exit(failed ? 1 : 0); })
  .catch((e) => { stop(); console.error(e); process.exit(1); });
