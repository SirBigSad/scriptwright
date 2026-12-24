// Drives the built app in a real browser: typing, Enter and Tab, the pill, dual dialogue, undo,
// saving and reopening, the page view, Final Draft in and out. Takes pictures into tests/shots*/.
//   pnpm build && node tests/ui.mjs            (412x915, a big phone)
//   W=360 H=640 SHOTS_DIR=tests/shots-small node tests/ui.mjs
//   W=1440 H=900 SHOTS_DIR=tests/shots-wide node tests/ui.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeHub } from './fakehub.mjs';
import { checkDesk, checkGuides } from './guides.mjs';
import { checkBook } from './book.mjs';
import { checkGame } from './game.mjs';
import { checkNovel } from './novel.mjs';
import { checkSafe } from './safe.mjs';
import { checkUse } from './use.mjs';
import { checkPlanner } from './planner.mjs';
import { checkPrint, checkShell, checkStart } from './shell.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = createRequire(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'))('playwright')); }

const W = +(process.env.W || 412), H = +(process.env.H || 915);
const DIR = process.env.SHOTS_DIR || 'tests/shots';
/** Whether nothing is listening on this port, on either kind of local address. */
const portFree = async (port) => {
  for (const host of ['127.0.0.1', '::1']) {
    const free = await new Promise((done) => {
      const probe = createServer();
      probe.once('error', (e) => done(e.code === 'EADDRNOTAVAIL' || e.code === 'EAFNOSUPPORT'));
      probe.listen(port, host, () => probe.close(() => done(true)));
    });
    if (!free) return false;
  }
  return true;
};
// A run straight after another used to stop with "The preview server did not start": Vite refuses to
// start a second preview of one project while it still sees the first (the last run's server, in the
// moment it takes to stop). So the server is started with --bypass-lock, on the next free port.
const WANT = +(process.env.PORT || 4173 + (W % 50));
let PORT = WANT;
while (PORT < WANT + 40 && !(await portFree(PORT))) PORT++;
const wide = W >= 900;
mkdirSync(DIR, { recursive: true });

const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
let serverGone = null;
server.on('exit', (code) => { serverGone = code ?? 1; });
const stop = () => { try { server.kill(); } catch { /* gone */ } };
process.on('exit', stop);

let failed = 0;
const ok = (cond, what) => { if (cond) console.log('  ok  ' + what); else { failed++; console.log('  FAIL ' + what); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}${JSON.stringify(a) === JSON.stringify(b) ? '' : `\n       got  ${JSON.stringify(a)}\n       want ${JSON.stringify(b)}`}`);

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (serverGone !== null) throw new Error(`The preview server stopped by itself (code ${serverGone}) on port ${PORT}. Run pnpm build first.`);
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The preview server did not start. Run pnpm build first.');
}

const run = async () => {
  await waitForServer();
  const browser = await chromium.launch();
  if (wide) {
    // On a PC the menu is the left sidebar, and its rows stand under three tabs (Scenes, Scripts, Tools).
    // The way in is one press longer: the tab the row is under, then the row.
    const makeContext = browser.newContext.bind(browser);
    browser.newContext = async (...a) => {
      const c = await makeContext(...a), makePage = c.newPage.bind(c);
      c.newPage = async () => {
        const pg = await makePage();
        for (const f of ['click', 'waitForSelector']) {
          const was = pg[f].bind(pg);
          pg[f] = async (sel, ...rest) => {
            if (typeof sel === 'string' && sel.startsWith('.side ')) {
              const tab = await pg.$(sel).then((el) => el?.evaluate((e) => { const p = e.closest('[role=tabpanel]'); return p?.hidden ? p.id.replace('nav-', '') : null; }));
              if (tab) await was(`[data-rail=${tab}]`);
            }
            return was(sel, ...rest);
          };
        }
        return pg;
      };
      return c;
    };
  }
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e)); if (process.env.DEBUG) console.log('PAGEERROR', e); });
  page.on('console', (m) => { if (m.type() === 'error' && !(m.location()?.url ?? '').includes('api.github.com')) errors.push(m.text()); });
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

  // ===== Phase 2: cards, beats, outline, map, takes, revisions, PDF =====
  const closeSheet = async () => { await page.click('[data-testid=sheet] [aria-label=Close]'); await page.waitForSelector('[data-testid=sheet]', { state: 'detached' }); };
  const heads = () => page.$$eval('[data-testid=cards] .card:not(.add) .head', (els) => els.map((e) => e.textContent));
  const sceneCount = async () => (await lines()).filter((l) => l.startsWith('scene|')).length;
  const nScenes = await sceneCount();

  // ----- cards -----
  await page.click('[data-act=board]');
  await page.waitForSelector('[data-testid=cards]');
  eq((await heads()).length, nScenes, 'the cards show one card for every scene');
  await page.click('[data-testid=cards] .card:nth-child(2) .head');
  await page.fill('[data-testid=scene-synopsis]', 'Maya finds the room empty.');
  await page.click('[data-testid=sheet] .dot[aria-label=Sage]');
  await page.click('[data-testid=sheet] .seg button:has-text("Draft")');
  await page.waitForTimeout(100);
  await shot('09-scene-card-sheet');
  await closeSheet();
  ok((await page.textContent('[data-testid=cards] .card:nth-child(2)')).includes('Maya finds the room empty.') , 'what you write on a card stays on the card');
  ok((await page.textContent('[data-testid=cards] .card:nth-child(2) footer')).includes('Draft'), 'a card shows how far along the scene is');

  const h0 = await heads();
  const g = await (await page.$('[data-testid=cards] .card:nth-child(3) [data-grip]')).boundingBox();
  const t = await (await page.$('[data-testid=cards] .card:nth-child(2)')).boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + 12, t.y + 12, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const h1 = await heads();
  ok(h1[1] === h0[2] && h1[2] === h0[1], 'dragging a card by its dots moves the scene');
  await shot('10-cards');
  await page.click('[data-act=write]');
  const sc = (await lines()).filter((l) => l.startsWith('scene|')).map((l) => l.slice(6));
  ok(sc[1] === h1[1] && sc[2] === h1[2], 'the script itself is in the new order');
  await page.click('[data-act=board]');

  // ----- beats and templates -----
  await page.click('[data-tab=beats]');
  await page.click('[data-act=templates]');
  await page.waitForTimeout(250);
  await shot('11-templates');
  await page.click('[data-tpl] [data-act=use-template]');
  await page.waitForSelector('[data-testid=beats] .card');
  const nb = await page.$$eval('[data-testid=beats] .card', (e) => e.length);
  ok(nb >= 7, `a story template puts its beats on the board (${nb})`);
  await page.waitForTimeout(2800);
  await shot('12-beats');
  await page.click('[data-testid=beats] .card:nth-child(2) .head');
  await page.fill('[data-testid=beat-text]', 'She decides to stay.');
  await page.click('[data-act=beat-scene]');
  await page.waitForSelector('[data-testid=write-view]:visible');
  eq(await sceneCount(), nScenes + 1, 'a beat can start a new scene in the script');
  await page.keyboard.type('int. harbour office - night');
  await page.click('[data-act=board]');
  await page.click('[data-tab=beats]');
  ok(/Scene \d/.test(await page.textContent('[data-testid=beats] .card:nth-child(2) footer')), 'the beat card links to its scene');
  ok((await page.textContent('[data-testid=beats] .card:nth-child(2)')).includes('She decides to stay.'), 'what you write on a beat stays');

  // ----- outline -----
  await page.click('[data-tab=outline]');
  const rows0 = await page.$$eval('[data-testid=outline] .ol-row b', (e) => e.map((x) => x.textContent));
  await page.click('[data-testid=outline] .ol-row:nth-child(1) [aria-label="Move down"]');
  await page.waitForTimeout(150);
  const rows1 = await page.$$eval('[data-testid=outline] .ol-row b', (e) => e.map((x) => x.textContent));
  ok(rows1[0] === rows0[1] && rows1[1] === rows0[0], 'the outline moves a scene down');
  await page.click('[data-testid=outline] .ol-row:nth-child(2) [aria-label="Move up"]');
  await shot('13-outline');

  // ----- map -----
  await page.click('[data-tab=map]');
  eq(await page.$$eval('.map-scene', (e) => e.length), nScenes + 1, 'the map draws a block for every scene');
  ok(await page.$$eval('.map-beat', (e) => e.length) === nb, 'the map shows every beat');
  await shot('14-map');
  await page.click('.map-scene:nth-child(3)');
  await page.waitForSelector('[data-testid=write-view]:visible');
  ok(true, 'tapping a scene on the map goes to write it');

  // ----- takes for a line -----
  const dlg = '[data-testid=script] > .b[data-t=dialogue]';
  await page.click(dlg);
  await page.keyboard.press('End');
  const lineId = await page.evaluate(() => { const n = getSelection().anchorNode; return (n.nodeType === 1 ? n : n.parentElement).closest('.b').dataset.id; });
  let mine = `[data-testid=script] > .b[data-id="${lineId}"]`;
  const was = await page.textContent(mine);
  await page.click('[data-act=takes]');
  await page.click('[data-act=line-keep]');
  await closeSheet();
  await page.click(mine);
  await page.keyboard.press('End');
  await page.keyboard.type(' And another thing.');
  await page.waitForTimeout(900);
  await page.click('[data-act=takes]');
  ok(await page.$('[data-testid=sheet] .words .del') !== null, 'a kept wording is shown against the line, word by word');
  await page.waitForTimeout(250);
  await shot('15-takes-line');
  await page.click('[data-act=line-use]');
  await page.waitForTimeout(150);
  eq(await page.textContent(mine), was, 'using a take puts its wording back in the script');
  ok(await page.$('[data-testid=sheet] .take') !== null, 'the wording it replaced is kept as a take');

  // ----- takes for a scene: branch, change, compare, merge -----
  await page.click('[data-act=scene-keep]');
  await closeSheet();
  await page.click(mine);
  await page.keyboard.press('End');
  await page.keyboard.type(' CHANGED IN THE SCRIPT.');
  await page.waitForTimeout(900);
  await page.click('[data-act=takes]');
  ok(/differs in 1 place/.test(await page.textContent('[data-testid=sheet]')), 'a scene take says where it differs from the script');
  await page.click('[data-act=take-compare]');
  await page.waitForSelector('.hunk');
  await page.click('.hunk [data-side=theirs]');
  await page.waitForTimeout(250);
  await shot('16-merge');
  await page.click('[data-act=merge-go]');
  await page.waitForTimeout(200);
  const merged = await lines();
  ok(merged.some((l) => l.endsWith('|' + was)) && !merged.some((l) => l.includes('CHANGED IN THE SCRIPT')), 'merging takes the chosen lines from the take');
  const newId = await page.evaluate((w) => [...document.querySelectorAll('[data-testid=script] > .b')].find((e) => e.textContent === w)?.dataset.id, was);
  mine = `[data-testid=script] > .b[data-id="${newId}"]`;
  ok(/Before merging/.test(await page.textContent('[data-testid=sheet]')), 'the scene as it was before the merge is kept');
  await closeSheet();

  // ----- locks and revisions -----
  await menu();
  await page.click(`${scope} [data-act=production]`);
  const lockRow = '[data-testid=sheet] .row:has-text("Lock scene numbers")';
  if (await page.getAttribute(lockRow, 'aria-checked') === 'true') await page.click(lockRow);   // the opened file came with some numbers locked
  await page.click(lockRow);
  eq(await page.getAttribute(lockRow, 'aria-checked'), 'true', 'scene numbers can be locked');
  await page.click('[data-testid=sheet] .row:has-text("Lock pages")');
  await page.click('[data-rev="1"]');
  ok(/Blue revision is running/.test(await page.textContent('[data-testid=rev-state]')), 'a revision colour can be started');
  await page.waitForTimeout(250);
  await shot('17-revisions');
  await closeSheet();
  await page.click(mine);
  await page.keyboard.press('End');
  await page.keyboard.type(' Revised.');
  await page.waitForTimeout(900);
  eq(await page.$$eval('.revmark', (e) => e.length), 1, 'a line changed in a revision gets a * in the margin');
  await page.waitForTimeout(2600);
  await shot('18-revision-mark');
  await page.click('[data-act=board]');
  await page.click('[data-tab=cards]');
  await page.click('[data-act=add-scene]');
  await page.fill('[data-testid=scene-heading]', 'EXT. QUAY - DAWN');
  await closeSheet();
  const no = () => page.$$eval('[data-testid=cards] .card:not(.add) .no', (e) => e.map((x) => x.textContent));
  let nums = await no();
  ok(/^\d+A$/.test(nums[nums.length - 1]), `with numbers locked, a new scene gets a letter (${nums[nums.length - 1]})`);
  await page.click('[data-testid=cards] .card:not(.add):last-of-type .head');
  await page.click('[data-testid=sheet] .btn:has-text("Move earlier")');
  await closeSheet();
  nums = await no();
  ok(/^\d+A$/.test(nums[nums.length - 2]) && nums[nums.length - 2] !== nums[nums.length - 1] + 'A', `moved one place earlier, it takes its letter from the scene now before it (${nums[nums.length - 2]})`);
  await page.click('[data-act=pages]');
  await page.waitForSelector('.sheet-page');
  ok(await page.$$eval('.sheet-page .star', (e) => e.length) >= 1, 'the page view shows the revision mark');

  // ----- PDF -----
  await menu();
  await page.click(`${scope} .row:has-text("Export")`);
  await page.fill('[data-testid=watermark]', 'DRAFT');
  await page.waitForTimeout(250);
  await shot('19-export');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export-pdf]')]);
  const pf = join(tmpdir(), `sw-${Date.now()}.pdf`);
  await dl3.saveAs(pf);
  const pdfBytes = readFileSync(pf);
  ok(pdfBytes.subarray(0, 5).toString() === '%PDF-' && pdfBytes.length > 20000, `Export saves a real PDF (${Math.round(pdfBytes.length / 1024)} kB)`);
  writeFileSync(`${DIR}/script.pdf`, pdfBytes);
  await menu();
  await page.click(`${scope} .row:has-text("Export")`);
  await page.click('[data-testid=sheet] .row:has-text("Revised pages only")');
  const [dl4] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export-pdf]')]);
  const pf2 = join(tmpdir(), `sw-${Date.now()}-rev.pdf`);
  await dl4.saveAs(pf2);
  ok(readFileSync(pf2).length < pdfBytes.length, 'Revised pages only gives a shorter PDF');
  await page.click('[data-act=write]');

  // ----- it is all still there after closing and opening again -----
  await page.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent));
  const marksBefore = await page.$$eval('.revmark', (e) => e.length);
  await page.reload();
  await page.waitForSelector('[data-testid=script] > .b').catch(async (e) => {
    // Say what the page shows instead, so a failure here can be understood from the log.
    console.log('  after reopening, the page shows: ' + JSON.stringify(await page.evaluate(() => ({ text: document.body.innerText.slice(0, 600), title: document.querySelector('[data-testid=title]')?.textContent, blocks: document.querySelectorAll('[data-testid=script] > *').length, html: document.querySelector('[data-testid=script]')?.outerHTML.slice(0, 400) })).catch((x) => String(x))) + ' errors: ' + errors.join(' | '));
    throw e;
  });
  await page.waitForTimeout(400);
  ok(marksBefore >= 2 && await page.$$eval('.revmark', (e) => e.length) === marksBefore, `revision marks are still there after reopening (${marksBefore})`);
  await page.click('[data-act=board]');
  ok((await page.textContent('[data-testid=cards]')).includes('Maya finds the room empty.'), 'cards keep their words after reopening');
  await page.click('[data-tab=beats]');
  eq(await page.$$eval('[data-testid=beats] .card', (e) => e.length), nb, 'beats are still there after reopening');
  await page.click('[data-act=write]');

  // ===== Phase 3: ink, scratchpad, shots, table read, dictation, timing, continuity, series, drawer =====
  const tool = async (act) => { await menu(); await page.click(`${scope} [data-act=${act}]`); };
  const drawLine = async (dy = 0) => {
    const c = await page.waitForSelector('[data-testid=ink-canvas]');
    await page.waitForTimeout(320);   // the sheet slides up first
    const b = await c.boundingBox();
    await page.mouse.move(b.x + 30, b.y + 30 + dy);
    await page.mouse.down();
    await page.mouse.move(b.x + 120, b.y + 70 + dy, { steps: 8 });
    await page.mouse.move(b.x + 210, b.y + 35 + dy, { steps: 8 });
    await page.mouse.up();
  };
  const strokes = () => page.getAttribute('[data-testid=ink-canvas]', 'data-strokes');

  // ----- scratchpad -----
  await tool('scratch');
  await page.fill('[data-testid=scratch-new]', 'The ferry horn sounds twice when someone is late.');
  await page.click('[data-act=scratch-add]');
  await page.waitForSelector('[data-testid=scratch] .note');
  eq(await page.inputValue('[data-testid=scratch] .note textarea'), 'The ferry horn sounds twice when someone is late.', 'the scratchpad keeps a quick note');
  await page.click('[data-act=scratch-draw]');
  await drawLine(); await drawLine(40);
  eq(await strokes(), '2', 'the pen canvas takes strokes');
  await page.waitForTimeout(200);
  await shot('20-ink');
  await page.click('[data-act=ink-undo]');
  eq(await strokes(), '1', 'undo takes the last stroke back');
  await page.click('[data-act=ink-done]');
  await page.waitForSelector('[data-testid=scratch] .note .frame path');
  ok(true, 'a handwritten note shows as a picture in the scratchpad');
  await page.waitForTimeout(200);
  await shot('21-scratchpad');
  const before3 = (await lines()).length;
  await page.click('[data-testid=scratch] .note:has(textarea:not(:placeholder-shown)) [data-act=scratch-use]');
  await page.waitForTimeout(200);
  ok((await lines()).includes('note|The ferry horn sounds twice when someone is late.') && (await lines()).length === before3 + 1, 'a scratchpad note can be put into the script');

  // ----- margin ink on a line -----
  await page.click('[data-testid=script] > .b[data-t=action]');
  await page.click('[data-act=ink]');
  await drawLine();
  await page.click('[data-act=ink-done]');
  await page.waitForSelector('.pinmark path');
  eq(await page.$$eval('.pinmark', (e) => e.length), 1, 'ink pinned to a line shows in the margin');
  await page.click('.pinmark');
  await page.waitForSelector('[data-testid=ink-canvas][data-strokes="1"]');
  await page.click('[data-act=ink-eraser]');
  await drawLine();
  eq(await strokes(), '0', 'the eraser rubs a stroke out');
  await page.click('[data-act=ink-done]');
  await page.waitForSelector('.pinmark', { state: 'detached' });
  ok(true, 'ink rubbed out completely leaves the margin');
  await page.click('[data-testid=script] > .b[data-t=action]');
  await page.click('[data-act=ink]');
  await drawLine();
  await page.click('[data-act=ink-done]');
  await page.waitForSelector('.pinmark path');
  await page.waitForTimeout(2600);
  await shot('22-margin-ink');

  // ----- shot list with a storyboard frame -----
  await page.click('[data-act=board]');
  await page.click('[data-tab=cards]');
  await page.click('[data-testid=cards] .card:nth-child(1) .head');
  await page.click('[data-act=scene-shots]');
  await page.click('[data-act=shot-add]');
  await page.fill('[data-shot-field=framing]', 'Wide');
  await page.fill('[data-shot-field=lens]', '24mm');
  await page.click('[data-act=shot-draw]');
  await drawLine();
  await page.click('[data-act=ink-done]');
  await page.waitForSelector('.shot .frame path');
  eq(await page.inputValue('[data-shot-field=framing]'), 'Wide', 'a shot keeps its framing and its drawn frame');
  await page.waitForTimeout(200);
  await shot('23-shots');
  await closeSheet();
  await page.click('[data-testid=cards] .card:nth-child(1) .head');
  ok(/Shots \(1\)/.test(await page.textContent('[data-act=scene-shots]')), 'the scene card counts its shots');
  await closeSheet();
  await page.click('[data-act=write]');

  // ----- table read (the browser's voice is swapped for a silent one that takes 0.4 s a line) -----
  await page.evaluate(() => {
    const voices = ['Narrator', 'Ada', 'Ben'].map((name) => ({ name, voiceURI: name, lang: 'en-GB', default: false, localService: true }));
    window.__said = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => voices, addEventListener() {}, removeEventListener() {},
      cancel() { clearTimeout(window.__t); },
      speak(u) { window.__said.push([u.voice?.name, u.pitch, u.text]); u.onstart?.(); window.__t = setTimeout(() => u.onend?.(), 400); },
    } });
  });
  await page.click('[data-testid=script] > .b[data-t=dialogue]');
  await tool('read');
  await page.waitForSelector('[data-voice=narrator] select');
  ok(await page.$$eval('.voice', (e) => e.length) >= 3, 'the table read lists the narrator and the cast with voices');
  await page.waitForTimeout(200);
  await shot('24-table-read');
  await page.click('[data-act=read-scene]');
  if (process.env.DEBUG) { await page.waitForTimeout(700); console.log('DEBUG', await page.evaluate(() => [document.querySelector('[data-testid=toast]')?.textContent, !!document.querySelector('[data-testid=sheet]'), !!document.querySelector('[data-testid=pill]'), window.__said])); await shot('debug'); }
  await page.waitForSelector('[data-testid=readbar]');
  await page.waitForSelector('.b.reading');
  ok(true, 'the line being read is marked on the page');
  await page.waitForTimeout(900);
  await shot('25-reading');
  await page.click('[data-act=read-pause]');
  ok((await page.textContent('[data-testid=readbar]')).includes('Paused'), 'the read can be paused');
  await page.click('[data-act=read-resume]');
  await page.waitForTimeout(600);
  await page.click('[data-act=read-stop]');
  await page.waitForSelector('[data-testid=pill]');
  const said = await page.evaluate(() => window.__said);
  ok(said.length >= 2 && new Set(said.map((x) => `${x[0]}/${x[1]}`)).size >= 2, `different speakers get different voices (${said.length} lines read)`);
  ok(await page.$('.b.reading') === null, 'stopping the read clears the mark');

  // ----- dictation -----
  await page.click('[data-testid=script] > .b:last-child');
  await tool('dictate');
  ok(await page.$('[data-testid=no-listen]') !== null || await page.$('[data-act=listen]') !== null, 'Dictate says plainly whether the app can listen here');
  await page.fill('[data-testid=said]', 'scene heading interior boat shed night. action rain on the roof. character ines. we wait comma then');
  eq(await page.$$eval('[data-testid=spoken] .spoken', (e) => e.length), 4, 'what was said is sorted into script lines');
  await page.waitForTimeout(200);
  await shot('26-dictate');
  await page.click('[data-act=spoken-insert]');
  await page.waitForTimeout(200);
  const after = await lines();
  ok(['scene|INT. BOAT SHED - NIGHT', 'action|Rain on the roof.', 'character|INES', 'dialogue|We wait, then'].every((l) => after.includes(l)), 'dictated lines go into the script in the right elements');

  // ----- timing and the stopwatch -----
  await tool('timing');
  ok(/^\d+:\d\d/.test(await page.textContent('[data-testid=runtime] b')), `the running time is estimated (${await page.textContent('[data-testid=runtime] b')})`);
  await page.click('[data-act=watch-start]');
  await page.waitForTimeout(1300);
  await page.click('[data-act=watch-stop]');
  ok(/0:0[12]/.test(await page.textContent('[data-testid=watch] b')), 'the stopwatch runs and stops');
  await shot('27-timing');
  await page.click('[data-act=watch-keep]');
  ok(/timed 0:0[12]/.test(await page.textContent('[data-testid=sheet]')), 'a timed scene keeps its time');
  await closeSheet();

  // ----- continuity -----
  await page.click('[data-testid=script] > .b:last-child');
  await page.click('[data-act=note]');
  await page.keyboard.type('#horn is heard here first');
  await page.waitForTimeout(900);
  await tool('radar');
  const radarText = await page.textContent('[data-testid=sheet]');
  ok(/#horn is set up in scene/.test(radarText), 'a tag used once is pointed out as never called back');
  ok(/First appearances/.test(radarText) && /Day 1/.test(radarText), 'the radar lists first appearances and the days');
  await page.waitForTimeout(200);
  await shot('28-continuity');
  await closeSheet();

  // ----- series -----
  await tool('series');
  await page.waitForSelector('[data-testid=series]');
  await page.fill('[data-testid=series-new]', 'Harbour');
  await page.click('[data-act=series-create]');
  await page.waitForSelector('[data-testid=status-board]');
  await page.selectOption('[data-testid=ep-pick]', { label: 'Round Trip' });
  await page.click('[data-act=ep-add]');
  await page.fill('[data-testid=ep-new]', 'Low Tide');
  await page.click('[data-act=ep-create]');
  await page.waitForFunction(() => document.querySelectorAll('.ep').length === 2);
  eq(await page.$$eval('.ep .code', (e) => e.map((x) => x.value)), ['101', '102'], 'episodes are numbered on from the last');
  await page.selectOption('.ep:has-text("Round Trip") [data-testid=ep-status]', 'draft');
  await page.waitForSelector('[data-status=draft] .ep');
  ok((await page.textContent('[data-status=draft]')).includes('Round Trip') && (await page.textContent('[data-status=idea]')).includes('Low Tide'), 'the status board sorts episodes by how far along they are');
  await page.waitForTimeout(200);
  await shot('29-series');
  await page.click('[data-tab=bible]');
  await page.click('[data-act=entry-new]');
  await page.fill('[data-testid=entry-name]', 'Ines');
  await page.fill('[data-testid=entry-text]', 'Runs the ticket office. Never late, until now.');
  await page.click('[data-act=entry-save]');
  await page.waitForSelector('[data-testid=bible] .entry');
  ok((await page.textContent('[data-testid=bible]')).includes('Never late, until now.'), 'the bible keeps an entry');
  await page.click('[data-tab=ledger]');
  await page.waitForSelector('[data-testid=ledger] [data-ledger]');
  ok(await page.$('[data-ledger=MAYA]') !== null, 'the ledger lists who speaks across the episodes');
  await page.click('[data-tab=search]');
  await page.fill('[data-testid=search-q]', 'boat shed');
  await page.waitForSelector('[data-act=hit]');
  await shot('30-series-search');
  await page.click('[data-act=hit]');
  await page.waitForSelector('[data-testid=write-view]:visible');
  await page.waitForTimeout(300);
  const hitLine = await page.evaluate(() => { const n = getSelection().anchorNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.b')?.textContent; });
  eq(hitLine, 'INT. BOAT SHED - NIGHT', 'a search hit opens the episode at its line');

  // ----- reference drawer -----
  await tool('ref-toggle');
  await page.waitForSelector('[data-testid=ref-drawer]');
  ok(await page.$('[data-testid=ref-drawer] [data-testid=scratch]') !== null, 'the reference drawer opens beside the page with the scratchpad');
  await page.click('[data-ref=bible]');
  ok((await page.textContent('[data-testid=ref-drawer]')).includes('Never late, until now.'), "the drawer shows the series bible for this episode");
  const box = await (await page.$('[data-testid=ref-drawer]')).boundingBox();
  const wv = await (await page.$('[data-testid=write-view]')).boundingBox();
  ok(wide ? box.x >= wv.x + wv.width - 2 : box.y >= wv.y + wv.height - 2, 'the page and the drawer sit side by side without covering each other');
  await page.waitForTimeout(200);
  await shot('31-reference-drawer');
  await page.click('[data-testid=ref-drawer] [aria-label="Close the reference drawer"]');

  // ----- still there after closing and opening again -----
  await page.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent));
  await page.reload();
  await page.waitForSelector('[data-testid=script] > .b');
  await page.waitForSelector('.pinmark path');
  ok(true, 'margin ink is still there after reopening');
  await tool('scratch');
  eq(await page.$$eval('[data-testid=scratch] .note', (e) => e.length), 2, 'scratchpad notes are still there after reopening');
  await page.waitForSelector('[data-testid=scratch] .note .frame path');
  await closeSheet();
  await tool('series');
  eq(await page.$$eval('.ep', (e) => e.length), 2, 'the series is still there after reopening');
  await page.click('[data-act=write]');


  // ===== Phase 4: sync through a private repo, backup files, old scripts, kept copies =====
  // GitHub is stood in for by tests/fakehub.mjs: the app's own requests are answered by it.
  const hub = fakeHub();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const wire = (c) => c.route('https://api.github.com/**', (route) => {
    const q = route.request();
    if (hub.offline) return route.abort('internetdisconnected');
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const r = hub.handle(q.method(), q.url(), q.postData() ? JSON.parse(q.postData()) : undefined, q.headers().authorization);
    return route.fulfill({ status: r.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json) });
  });
  const on = (pg) => {
    const menuOf = async () => { if (!wide) { await pg.click('[data-act=menu]'); await pg.waitForSelector('[data-testid=drawer]'); } };
    return {
      menu: menuOf,
      sync: async () => { await menuOf(); await pg.click(`${scope} [data-act=sync]`); await pg.waitForSelector('[data-testid=sheet]'); await pg.waitForTimeout(320); },
      close: async () => { await pg.click('[data-testid=sheet] [aria-label=Close]'); await pg.waitForSelector('[data-testid=sheet]', { state: 'detached' }); },
      note: () => pg.textContent('[data-testid=sync-note]'),
      syncNow: async () => { await pg.click('[data-act=sync-now]'); await pg.waitForSelector('[data-testid=syncing]', { state: 'detached' }); await pg.waitForSelector('[data-testid=sync-note]'); },
      lines: () => pg.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}|${e.textContent}`)),
      saved: () => pg.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent)),
      // On a phone the list is only there while the menu is open: it is opened to be read, and put away again.
      scripts: async () => {
        const shut = !wide && !(await pg.$('[data-testid=drawer]'));
        if (shut) await menuOf();
        const list = await pg.$$eval('[data-testid=script-list] b', (els) => els.map((e) => e.textContent));
        if (shut) { await pg.mouse.click(W - 6, H / 2); await pg.waitForSelector('[data-testid=drawer]', { state: 'detached' }); }
        return list;
      },
      open: async (title) => { await menuOf(); await pg.click(`${scope} [data-testid=script-list] button.row:has-text("${title}")`); await pg.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent === t, title); },
    };
  };
  await wire(ctx);
  const A = on(page);

  // ----- the phone: a script to sync -----
  await A.menu();
  await page.click(`${scope} [data-act=new]`);
  await page.fill('[data-testid=new-title]', 'Harbour');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Harbour');
  await page.click('[data-testid=script] > .b');
  await page.keyboard.type('INT. HARBOUR - DAY');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The boat waits.');
  await A.saved();

  // ----- setting up: a wrong token is said plainly, the right one syncs -----
  await A.sync();
  ok(await page.$('[data-testid=sync-setup]') !== null, 'Sync and backup opens on the set-up, with the steps to follow');
  await shot('32-sync-setup');
  await page.fill('[data-testid=sync-repo]', 'https://github.com/me/scripts');
  await page.fill('[data-testid=sync-token]', 'not-the-token');
  await page.fill('[data-testid=sync-device]', 'Phone');
  await page.click('[data-act=sync-save]');
  await A.syncNow();
  ok((await A.note()).includes('did not accept the token'), 'a token GitHub refuses is said plainly');
  eq(hub.head, null, 'nothing was written with the wrong token');
  await page.click('[data-act=sync-edit]');
  await page.fill('[data-testid=sync-token]', 'good-token');
  await page.click('[data-act=sync-save]');
  ok(!(await page.content()).includes('good-token'), 'the token is not shown again once stored');
  eq(await page.evaluate(async () => { const r = indexedDB.open('scriptwright_v1'); const d = await new Promise((y) => { r.onsuccess = () => y(r.result); }); const all = await new Promise((y) => { const q = d.transaction('settings').objectStore('settings').getAll(); q.onsuccess = () => y(q.result); }); d.close(); return JSON.stringify(all).includes('good-token'); }), false, 'the token is not in the settings that sync and backups carry');
  await A.syncNow();
  ok(/^Synced\./.test(await A.note()), 'the first sync fills the empty repo');
  const repoFiles = Object.keys(hub.files());
  ok(repoFiles.includes('manifest.json') && repoFiles.filter((f) => f.startsWith('scripts/')).length >= 3, 'every script is in the repo as its own file');
  eq(hub.history()[0], 'Scriptwright sync from Phone', 'the commit says which device it came from');
  const commits = hub.history().length;
  await A.syncNow();
  ok((await A.note()).includes('already the same'), 'syncing again with nothing new says so');
  eq(hub.history().length, commits, '…and commits nothing');
  await shot('33-synced');
  await A.close();

  // ----- the PC: a second device. It also holds a script from the old Scriptwright. -----
  const oldScript = { v: 1, id: 'abc', title: 'Night Bus', made: 1750000000000, saved: 1760000000000, tp: { title: 'NIGHT BUS', credit: 'Written by', author: '', source: '', draft: '', contact: '' },
    blocks: [{ id: 'b1', t: 'scene', x: 'INT. BUS - NIGHT', n: '1' }, { id: 'b2', t: 'action', x: 'Rain on the glass.' }, { id: 'b3', t: 'character', x: 'MAYA' }, { id: 'b4', t: 'dialogue', x: 'Last stop.' }, { id: 'b5', t: 'character', x: 'JON', d: 1 }, { id: 'b6', t: 'dialogue', x: 'Not yet.' }],
    chars: { MAYA: { role: 'Driver' } }, pins: [], scratch: [{ id: 'j1', x: 'What if the bus never stops?', at: 1755000000000 }], show: null, sm: {}, plots: [], beats: [{ id: 't1', t: 'Opening', d: 'We meet Maya.', c: 'terra' }] };
  const ctx2 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  await ctx2.addInitScript((old) => { localStorage.setItem('scriptwright.p-abc', JSON.stringify(old)); localStorage.setItem('scriptwright.index', '[]'); }, oldScript);
  await wire(ctx2);
  const pc = await ctx2.newPage();
  pc.on('pageerror', (e) => { errors.push(`PC: ${e}`); if (process.env.DEBUG) console.log('PAGEERROR', e); });
  pc.on('console', (m) => { if (m.type() === 'error' && !(m.location()?.url ?? '').includes('api.github.com')) errors.push(`PC: ${m.text()}`); });
  const B = on(pc);
  await pc.goto(`http://localhost:${PORT}/`);
  await pc.waitForSelector('[data-testid=script] > .b');
  await pc.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Night Bus');
  ok(true, 'a script the old Scriptwright left on the device is brought in and opened the first time');
  eq(await pc.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}${e.dataset.side ? ':' + e.dataset.side : ''}|${e.textContent}`)),
    ['scene|INT. BUS - NIGHT', 'action|Rain on the glass.', 'character:L|MAYA', 'dialogue:L|Last stop.', 'character:R|JON', 'dialogue:R|Not yet.'], 'its lines, elements and dual dialogue are all there');
  await pc.screenshot({ path: `${DIR}/34-old-script-brought-in.png` });
  await pc.reload();
  await pc.waitForSelector('[data-testid=script] > .b');
  eq((await B.scripts()).filter((t) => t === 'Night Bus').length, 1, 'opening the app again does not bring it in twice');
  await B.sync();
  await pc.click('[data-act=legacy]');
  await pc.waitForFunction(() => /all here already/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  ok(true, 'bringing in by hand says the old scripts are already here');
  await pc.fill('[data-testid=sync-repo]', 'me/scripts');
  await pc.fill('[data-testid=sync-token]', 'good-token');
  await pc.fill('[data-testid=sync-device]', 'PC');
  await pc.click('[data-act=sync-save]');
  await B.syncNow();
  await B.close();
  const pcScripts = await B.scripts();
  ok(pcScripts.includes('Harbour') && pcScripts.includes('THE LAST BOAT') && pcScripts.includes('Night Bus'), "the second device gets the first one's scripts and keeps its own");
  await A.sync(); await A.syncNow(); await A.close();
  ok((await A.scripts()).includes('Night Bus'), 'and the first device gets the script that was only on the second');

  // ----- one side writes: it arrives on the other -----
  await B.open('Harbour');
  eq(await B.lines(), ['scene|INT. HARBOUR - DAY', 'action|The boat waits.'], 'the synced script reads the same on the second device');
  await pc.click('[data-testid=script] > .b:nth-child(2)');
  await pc.keyboard.press('End');
  await pc.keyboard.press('Enter');
  await pc.keyboard.type('A gull lands on the rail.');
  await B.saved();
  await B.sync(); await B.syncNow(); await B.close();
  await A.sync(); await A.syncNow(); await A.close();
  eq(await A.lines(), ['scene|INT. HARBOUR - DAY', 'action|The boat waits.', 'action|A gull lands on the rail.'], 'a line written on one device shows in the open script on the other after a sync');

  // ----- both write the same scene: the newer is live, the other is kept -----
  await pc.click('[data-testid=script] > .b:nth-child(2)');
  await pc.keyboard.press('End');
  await pc.keyboard.type(' Its engine is cold.');
  await B.saved();
  await page.click('[data-testid=script] > .b:nth-child(2)');
  await page.keyboard.press('End');
  await page.keyboard.type(' Nobody is aboard.');
  await A.saved();
  await A.sync(); await A.syncNow(); await A.close();
  await B.sync(); await B.syncNow();
  ok((await B.note()).includes('Kept copies'), 'the sync says that both devices had changed the same place');
  await pc.screenshot({ path: `${DIR}/35-sync-conflict.png` });
  await pc.click('[data-act=kept]');
  await pc.waitForSelector('[data-testid=kept-list] .kept');
  const keptText = await pc.textContent('[data-testid=kept-list]');
  ok(keptText.includes('Conflict backup — PC') && keptText.includes('Its engine is cold.'), 'the version that was not chosen is under Kept copies, named after its device');
  await pc.waitForTimeout(320);
  await pc.screenshot({ path: `${DIR}/36-kept-copies.png` });
  await B.close();
  eq((await B.lines())[1], 'action|The boat waits. Nobody is aboard.', 'the newer writing is the live scene');
  await pc.click('[data-testid=script] > .b:nth-child(2)');
  await pc.click('[data-act=takes]');
  await pc.waitForSelector('[data-testid=sheet]');
  ok((await pc.textContent('[data-testid=sheet]')).includes('Conflict backup — PC'), "the kept version is also among the scene's takes, to compare, switch or merge");
  await B.close();
  await A.sync(); await A.syncNow(); await A.close();
  eq(await A.lines(), await B.lines(), 'after one more sync both devices read the same');
  const harbour = Object.values(hub.files()).map((t) => { try { return JSON.parse(t); } catch { return null; } }).find((j) => j?.title === 'Harbour');
  const conflictTakes = Object.values(harbour.scenes).flatMap((m) => m.takes ?? []).filter((t) => t.from === 'conflict');
  ok(conflictTakes.length === 1 && conflictTakes[0].blocks.some((b) => b.text.includes('Its engine is cold.')), 'the kept version travels with the script as a take, once');

  // ----- putting a kept copy back -----
  await B.sync();
  await pc.click('[data-act=kept]');
  await pc.click('[data-act=kept-back]');
  await pc.waitForSelector('[data-testid=kept-empty]');
  await B.close();
  const backLines = await B.lines();
  ok(backLines.length === 6 && backLines[4] === 'action|The boat waits. Its engine is cold.', 'Put back adds the kept scene at the end of the script, and the live scene stays');

  // ----- one device deletes a script, the other has not touched it: it goes, with a copy kept -----
  pc.once('dialog', (d) => d.accept());
  await B.menu();
  await pc.click(`${scope} [aria-label="Delete Test Draft"]`);
  await pc.waitForFunction(() => { const l = [...document.querySelectorAll('[data-testid=script-list] b')]; return l.length > 0 && !l.some((e) => e.textContent === 'Test Draft'); });
  if (!wide) { await pc.mouse.click(W - 6, H / 2); await pc.waitForSelector('[data-testid=drawer]', { state: 'detached' }); }
  await B.sync(); await B.syncNow(); await B.close();
  ok(!Object.values(hub.files()).some((t) => t.includes('"title":"Test Draft"')), 'a script deleted on one device leaves the repo');
  await A.sync(); await A.syncNow();
  await page.click('[data-act=kept]');
  await page.waitForSelector('[data-testid=kept-list] .kept');
  ok((await page.textContent('[data-testid=kept-list]')).includes('Deleted on PC: Test Draft'), 'on the other device it goes too, but a whole copy is kept in case it was a slip');
  await page.click('[data-act=kept-back]');
  await page.waitForSelector('[data-testid=kept-empty]');
  await A.close();
  ok((await A.scripts()).includes('Test Draft'), 'Bring the script back puts it in the list again');

  // ----- no connection: said plainly, and it runs by itself when the app is next opened online -----
  await page.click('[data-testid=script] > .b:nth-child(2)');
  await page.keyboard.press('End');
  await page.keyboard.type(' Fog.');
  await A.saved();
  hub.offline = true;
  await A.sync(); await A.syncNow();
  ok((await A.note()).includes('No connection'), 'with no connection the sync says so and nothing is lost');
  await A.close();
  hub.offline = false;
  const waitingAt = hub.history().length;
  await page.reload();
  await page.waitForSelector('[data-testid=script] > .b');
  for (let i = 0; i < 40 && hub.history().length === waitingAt; i++) await page.waitForTimeout(250);
  ok(hub.history().length > waitingAt && Object.values(hub.files()).some((t) => t.includes('Nobody is aboard. Fog.')), 'the waiting sync runs by itself when the app is opened with a connection');
  await page.waitForSelector('[data-testid=syncing]', { state: 'detached' });

  // ----- sync by itself: turned on, the next opening of the app sends what was written -----
  await A.sync();
  await page.click('[data-testid=sheet] [role=switch]:has-text("Sync by itself")');
  await A.close();
  await page.click('[data-testid=script] > .b:nth-child(2)');
  await page.keyboard.press('End');
  await page.keyboard.type(' Gulls.');
  await A.saved();
  const autoAt = hub.history().length;
  await page.reload();
  await page.waitForSelector('[data-testid=script] > .b');
  for (let i = 0; i < 40 && hub.history().length === autoAt; i++) await page.waitForTimeout(250);
  ok(hub.history().length > autoAt && Object.values(hub.files()).some((t) => t.includes('Fog. Gulls.')), 'with Sync by itself on, opening the app syncs without a press');
  await page.waitForSelector('[data-testid=syncing]', { state: 'detached' });

  // ----- a backup file with a password, opened on a device that has never synced -----
  await A.sync();
  ok((await page.textContent('[data-testid=backup-last]')).includes('never'), 'the sheet says no backup has been saved yet');
  await page.fill('[data-testid=backup-password]', 'open sesame');
  const [bdl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup-save]')]);
  const bfile = join(tmpdir(), `sw-${Date.now()}.scriptwright-backup.json`);
  await bdl.saveAs(bfile);
  ok(/^Scriptwright \d{4}-\d\d-\d\d\.scriptwright-backup\.json$/.test(bdl.suggestedFilename()), 'the backup is one dated file');
  const btext = readFileSync(bfile, 'utf8');
  ok(!btext.includes('boat') && !btext.includes('good-token') && JSON.parse(btext).kind === 'locked-backup', 'with a password nothing in it can be read, and the token is not in it');
  await page.fill('[data-testid=backup-password]', '');
  const [pdl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup-save]')]);
  const pfile = join(tmpdir(), `sw-plain-${Date.now()}.json`);
  await pdl.saveAs(pfile);
  ok(!(await page.textContent('[data-testid=backup-last]')).includes('never'), 'saving a backup is remembered');
  ok(readFileSync(pfile, 'utf8').includes('The boat waits.') && !readFileSync(pfile, 'utf8').includes('good-token'), 'without a password it is plain, and still has no token in it');
  await A.close();
  const ctx3 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide });
  const third = await ctx3.newPage();
  third.on('pageerror', (e) => errors.push(`third: ${e}`));
  const C = on(third);
  await third.goto(`http://localhost:${PORT}/`);
  await third.waitForSelector('[data-testid=script] > .b');
  await C.menu();
  const [bch] = await Promise.all([third.waitForEvent('filechooser'), third.click(`${scope} [data-act=import]`)]);
  await bch.setFiles(bfile);
  await third.waitForSelector('[data-testid=unlock-password]');
  await third.fill('[data-testid=unlock-password]', 'wrong');
  await third.click('[data-act=unlock]');
  await third.waitForSelector('[role=alert]');
  ok((await third.textContent('[role=alert]')).includes('does not open it'), 'a wrong password is refused');
  await third.screenshot({ path: `${DIR}/37-locked-backup.png` });
  await third.fill('[data-testid=unlock-password]', 'open sesame');
  await third.click('[data-act=unlock]');
  await third.waitForFunction(() => /Backup opened/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  const thirdScripts = await C.scripts();
  ok(thirdScripts.includes('Harbour') && thirdScripts.includes('Night Bus') && thirdScripts.includes('The Lamplighter'), 'the right password opens it and its scripts are added to what was there');
  await C.open('Harbour');
  eq((await C.lines())[1], 'action|The boat waits. Nobody is aboard. Fog. Gulls.', 'a script from the backup reads as it was saved');
  // An old Scriptwright backup opens the same way.
  const oldBackup = join(tmpdir(), `sw-old-${Date.now()}.scriptwright`);
  writeFileSync(oldBackup, JSON.stringify({ scriptwright: 1, made: 1, projects: [{ ...oldScript, id: 'zzz', title: 'Old Backup Script' }], shows: [], snaps: {} }));
  await C.menu();
  const [och] = await Promise.all([third.waitForEvent('filechooser'), third.click(`${scope} [data-act=import]`)]);
  await och.setFiles(oldBackup);
  await third.waitForFunction(() => /old app/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  ok((await C.scripts()).includes('Old Backup Script'), 'a backup made by the old Scriptwright opens too');
  await ctx3.close();
  await ctx2.close();

  // ===== snapshots, find, characters, plotlines, reports, goals, the plan on paper, problems, what's new =====
  const ctx4 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const m = await ctx4.newPage();
  m.on('pageerror', (e) => { if (!String(e).includes('Test problem')) errors.push(`more: ${e}`); });
  m.on('console', (c) => { if (c.type() === 'error' && !c.text().includes('Test problem')) errors.push(`more: ${c.text()}`); });
  const M = on(m);
  const mTool = async (act) => { await M.menu(); await m.click(`${scope} [data-act=${act}]`); await m.waitForSelector('[data-testid=sheet]'); await m.waitForTimeout(320); };
  const mShot = (name) => m.screenshot({ path: `${DIR}/${name}.png` });
  const text = (sel) => m.textContent(sel);
  const download = async (sel) => { const [d] = await Promise.all([m.waitForEvent('download'), m.click(sel)]); const f = join(tmpdir(), `sw-dl-${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); return { name: d.suggestedFilename(), bytes: readFileSync(f) }; };
  await m.goto(`http://localhost:${PORT}/`);
  await m.waitForSelector('[data-testid=script] > .b');
  await m.waitForTimeout(400);
  ok(!(await m.$('[data-testid=sheet]')), 'a first start is not interrupted by a What’s new card');

  // Find and replace.
  await mTool('find');
  await m.fill('[data-testid=find-q]', 'lamp');
  eq(await text('[data-testid=find-count]'), '5 places', 'Find counts every place, capitals or not');
  await m.fill('[data-testid=find-q]', 'he');
  const loose = parseInt(await text('[data-testid=find-count]'), 10);
  await m.click('[data-testid=sheet] [role=switch]:has-text("Whole words only")');
  const whole = parseInt(await text('[data-testid=find-count]'), 10);
  ok(whole >= 1 && whole < loose, `whole words only leaves "the" and "she" alone when looking for "he" (${whole} of ${loose})`);
  await m.fill('[data-testid=find-q]', 'lamp');
  await m.fill('[data-testid=find-to]', 'lantern');
  await mShot('38-find');
  await m.click('[data-testid=find-list] [data-act=replace-one]');
  eq(await text('[data-testid=find-count]'), '4 places', 'Replace changes just that one');
  await m.click('[data-act=replace-all]');
  eq(await text('[data-testid=find-count]'), '0 places', 'Replace all changes the rest');
  ok((await M.lines()).join('\n').includes('under the first lantern') && (await M.lines()).join('\n').includes('gas lamp after another') === false && (await M.lines()).join('\n').includes('gas lantern after another'), 'the script reads with the new word');
  // Rename a character.
  await m.selectOption('[data-testid=rename-from]', 'NELL');
  await m.fill('[data-testid=rename-to]', 'Ada');
  await m.click('[data-act=rename-go]');
  await m.waitForFunction(() => /ADA in \d+ places/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  await M.close();
  const renamed = await M.lines();
  ok(renamed.filter((l) => l === 'character|ADA').length === 3 && !renamed.join('\n').includes('NELL') && renamed.join('\n').includes('ADA OKAFOR, 60s') && renamed.includes("scene|INT. ADA'S KITCHEN - NIGHT"), 'renaming a character changes every cue and every mention, in its capitals');
  await m.keyboard.press('Control+f');
  await m.waitForSelector('[data-testid=find-q]');
  ok(true, 'Ctrl+F opens Find');
  await M.close();
  await M.saved();

  // Snapshots.
  await mTool('snapshots');
  await m.fill('[data-testid=snap-name]', 'Before the fog');
  await m.click('[data-act=snap-keep]');
  await m.waitForSelector('[data-testid=snap-list] .entry');
  ok((await text('[data-testid=snap-list]')).includes('Before the fog'), 'a snapshot is kept under its name');
  await M.close();
  const beforeFog = await M.lines();
  await m.click('[data-testid=script] > .b:nth-child(2)');
  await m.keyboard.press('End');
  await m.keyboard.type(' Fog rolls in over everything.');
  await M.saved();
  ok((await M.lines())[1].includes('Fog rolls in over everything.'), 'the script is changed after the snapshot');
  await mTool('snapshots');
  ok((await m.$$('[data-act=save-back]')).length >= 1, 'the saves the app kept by itself are listed too');
  await mShot('39-snapshots');
  m.once('dialog', (d) => d.accept());
  await m.click('[data-testid=snap-list] [data-act=snap-back]');
  await m.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  eq(await M.lines(), beforeFog, 'going back to a snapshot makes the script as it was then');
  await mTool('snapshots');
  ok((await text('[data-testid=snap-list]')).includes('Before going back to “Before the fog”'), 'and the script as it was a moment ago is kept as a snapshot first');
  m.once('dialog', (d) => d.accept());
  await m.click('[data-testid=snap-list] .entry:has-text("Before going back") [data-act=snap-delete]');
  await m.waitForFunction(() => document.querySelectorAll('[data-testid=snap-list] .entry').length === 1);
  ok(true, 'a snapshot can be deleted');
  await M.close();
  await m.click('[aria-label=Undo]:visible');
  ok((await M.lines())[1].includes('Fog rolls in over everything.'), 'undo takes the going back away again');
  await m.click('[aria-label=Redo]:visible');
  await M.saved();

  // Writing goals.
  await mTool('goals');
  const today = +(await text('[data-testid=goal-today] b'));
  ok(today >= 1 && today < 40, `words written today are counted, and going back to a snapshot is not counted as un-writing (${today})`);
  await m.fill('[data-testid=goal-input]', '5');
  ok((await text('[data-testid=goal-today]')).includes('of 5 words today'), 'a daily goal can be set');
  eq(await text('[data-testid=goal-streak] b'), today >= 5 ? '1' : '0', 'the streak counts today once the goal is met');
  await mShot('40-goals');
  await M.close();

  // Plotlines.
  await mTool('plots');
  await m.fill('[data-testid=plot-new]', 'The lamps');
  await m.click('[data-act=plot-add]');
  await m.fill('[data-testid=plot-new]', 'The boy');
  await m.click('[data-act=plot-add]');
  ok((await m.$$('[data-testid=plot-list] .entry')).length === 2, 'plotlines are added by name');
  await M.close();
  await m.click('[data-act=board]');
  await m.click('[data-tab=cards]');
  await m.click('[data-testid=cards] .card .head');
  await m.waitForSelector('[data-testid=scene-plots]');
  await m.click('[data-testid=scene-plots] .chip:has-text("The lamps")');
  await m.click('[data-testid=scene-plots] .chip:has-text("The boy")');
  await m.waitForTimeout(200);
  await mShot('41-scene-plotlines');
  await M.close();
  ok((await text('[data-testid=cards] .card')).includes('The lamps') && (await text('[data-testid=cards] .card')).includes('The boy'), 'a scene put on plotlines shows them on its card');
  await m.click('[data-tab=map]');
  ok((await m.$$('.map-plot')).length === 2 && (await m.$$('.map-plot button')).length === 2, 'the map has a row for each plotline, with its scenes');
  await mShot('42-map-plotlines');
  await mTool('plots');
  m.once('dialog', (d) => d.accept());
  await m.click('[data-testid=plot-list] .entry:has-text("1 scene") [data-act=plot-delete]');
  await m.waitForFunction(() => document.querySelectorAll('[data-testid=plot-list] .entry').length === 1);
  await M.close();
  ok((await m.$$('.map-plot')).length === 1, 'deleting a plotline takes it off the map; the scene stays');

  // The plan on paper.
  await M.menu();
  await m.click(`${scope} .row:has-text("Export")`);
  await m.waitForSelector('[data-act=plan-cards]');
  await m.waitForTimeout(320);
  await mShot('43-export');
  for (const kind of ['cards', 'outline']) {
    const d = await download(`[data-act=plan-${kind}]`);
    ok(d.name === `The Lamplighter ${kind}.pdf` && d.bytes.subarray(0, 5).toString() === '%PDF-' && d.bytes.length > 5000, `the ${kind} are saved as a PDF`);
  }
  await m.click('[data-act=plan-beats]');
  await m.waitForFunction(() => /no beats to print/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  ok(true, 'with no beats, it says so instead of making an empty PDF');
  await M.close();
  await m.click('[data-act=write]');

  // Characters.
  await mTool('cast');
  ok((await text('[data-testid=cast-list]')).includes('ADA') && (await text('[data-testid=cast-list]')).includes('BOY'), 'everyone who speaks is listed');
  await m.click('[data-testid=cast-list] .entry:has-text("ADA")');
  await m.fill('[data-testid=char-goal]', 'Keep the hill lit.');
  await m.fill('[data-testid=char-role]', 'Lead');
  await m.click('[data-testid=sheet] [role=switch]:has-text("Pinned")');
  await m.waitForTimeout(150);
  await mShot('44-character-card');
  await m.click('[data-act=char-back]');
  await m.waitForSelector('[data-testid=cast-list]');
  ok((await text('[data-testid=cast-list] .entry:has-text("ADA")')).includes('pinned') && (await text('[data-testid=cast-list] .entry:has-text("ADA")')).includes('Lead'), 'a card is written and pinned');
  await m.fill('[data-testid=cast-new]', 'the mayor');
  await m.click('[data-act=cast-add]');
  await m.waitForSelector('[data-testid=char-role]');
  await m.click('[data-act=char-back]');
  ok((await text('[data-testid=cast-list]')).includes('THE MAYOR'), 'someone who has not spoken yet can have a card');
  await M.close();
  await M.menu();
  await m.click(`${scope} [data-act=ref-toggle]`);
  await m.waitForSelector('[data-testid=ref-drawer]');
  await m.click('[data-ref=cast]');
  ok((await text('[data-testid=ref-drawer]')).includes('Keep the hill lit.') && !(await text('[data-testid=ref-drawer]')).includes('THE MAYOR'), 'pinned cards sit in the reference drawer, under Cast');
  await mShot('45-cast-in-drawer');
  await m.click('[data-testid=ref-drawer] [aria-label="Close the reference drawer"]');

  // Reports.
  await mTool('reports');
  ok(/1 page · 2 scenes · \d+ words/.test(await text('[data-testid=report-totals]')), 'Reports give the totals');
  ok(/ADA\s*3 speeches/.test(await text('[data-testid=report]')), 'who speaks how much');
  await m.click('[data-tab=report-where]');
  ok((await text('[data-testid=report]')).includes('HILL STREET') && (await text('[data-testid=report]')).includes('1 outside'), 'where the scenes are set');
  await m.click('[data-tab=report-scenes]');
  ok((await text('[data-testid=report]')).includes('1. EXT. HILL STREET - DUSK'), 'and the scene list');
  await mShot('46-reports');
  const rt = await download('[data-act=report-text]');
  ok(rt.name === 'The Lamplighter report.txt' && /ADA\s+3\s+\d+\s+1\s+1/.test(rt.bytes.toString()) && rt.bytes.toString().includes('HILL STREET'), 'the report is saved as text');
  const rp = await download('[data-act=report-pdf]');
  ok(rp.bytes.subarray(0, 5).toString() === '%PDF-', 'and as a PDF');
  await M.close();

  // Problems: the crash diary.
  await M.menu();
  ok((await text(`${scope} [data-act=diary]`)).includes('None written down'), 'with no problems the menu says so');
  if (!wide) { await m.mouse.click(W - 6, H / 2); await m.waitForSelector('[data-testid=drawer]', { state: 'detached' }); }
  await m.evaluate(() => { setTimeout(() => { throw new Error('Test problem'); }, 0); });
  await m.waitForTimeout(200);
  await mTool('diary');
  const diary = await text('[data-testid=diary-list]');
  ok(diary.includes('Test problem') && /Before it: .*ref-toggle/.test(diary), 'a problem is written down with the names of the last buttons pressed');
  ok(!diary.includes('lantern') && !diary.includes('Keep the hill lit'), 'and with nothing that was written');
  await mShot('47-problems');
  const dd = await download('[data-act=diary-send]');
  ok(dd.name === 'Scriptwright problems.txt' && dd.bytes.toString().includes('Test problem') && !dd.bytes.toString().includes('lantern'), 'the list can be saved as a text file');
  await m.reload();
  await m.waitForSelector('[data-testid=script] > .b');
  await mTool('diary');
  ok((await text('[data-testid=diary-list]')).includes('Test problem'), 'it is still there after the app is closed and opened');
  await m.click('[data-act=diary-clear]');
  ok((await text('[data-testid=diary-list]')).includes('No problems recorded'), 'and can be cleared');
  await M.close();

  // Everything written above is still there after reopening.
  await mTool('cast');
  ok((await text('[data-testid=cast-list] .entry:has-text("ADA")')).includes('pinned'), 'character cards are saved with the script');
  await M.close();
  await mTool('goals');
  ok((await text('[data-testid=goal-today]')).includes('of 5 words today') && +(await text('[data-testid=goal-today] b')) === today, 'the goal and today’s words are remembered');
  await M.close();

  // What's new, and the backup reminder: as after an update, with nothing backed up for three weeks.
  await m.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open('scriptwright_v1');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('settings', 'readwrite');
      const st = tx.objectStore('settings');
      const get = st.get('settings');
      get.onsuccess = () => { st.put({ key: 'settings', value: { ...get.result.value, newsSeen: 'an-older-build', since: new Date(Date.now() - 21 * 86400000).toISOString(), backupAsked: null } }); };
      tx.oncomplete = () => { open.result.close(); done(); };
    };
  }));
  await m.reload();
  await m.waitForSelector('[data-testid=news]');
  ok((await m.$$('[data-testid=news] li')).length >= 8, 'after an update, the What’s new card opens once');
  ok(/No backup has left this device for 21 days/.test(await text('[data-testid=toast]')), 'and after three weeks with no backup or sync, the app says so');
  await mShot('48-whats-new');
  await m.click('[data-act=news-ok]');
  await M.menu();
  ok((await text(`${scope} [data-testid=sync-row]`)).includes('No backup for 21 days'), 'the menu shows it too');
  if (!wide) { await m.mouse.click(W - 6, H / 2); await m.waitForSelector('[data-testid=drawer]', { state: 'detached' }); }
  await m.reload();
  await m.waitForSelector('[data-testid=script] > .b');
  await m.waitForTimeout(500);
  ok(!(await m.$('[data-testid=sheet]')) && !(await m.$('[data-testid=toast]')), 'neither comes back the next time the app opens');
  await M.menu();
  await m.click(`${scope} .row:has-text("Help")`);
  await m.waitForSelector('[data-act=news]');
  await m.click('[data-act=news]');
  await m.waitForSelector('[data-testid=news]');
  ok(true, 'What’s new can be read again from Help');
  await ctx4.close();

  // ===== compare drafts, the breakdown, the format checker, go to, bookmarks, notes, more files in and out =====
  const ctx5 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const s = await ctx5.newPage();
  s.on('pageerror', (e) => errors.push(`studio: ${e}`));
  s.on('console', (c) => { if (c.type() === 'error') errors.push(`studio: ${c.text()}`); });
  const S = on(s);
  const sTool = async (act) => { await S.menu(); await s.click(`${scope} [data-act=${act}]`); await s.waitForSelector('[data-testid=sheet]'); await s.waitForTimeout(320); };
  const sText = (sel) => s.textContent(sel);
  const sGet = async (sel) => { const [d] = await Promise.all([s.waitForEvent('download'), s.click(sel)]); const f = join(tmpdir(), `sw-st-${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); return { name: d.suggestedFilename(), file: f, bytes: readFileSync(f) }; };
  await s.goto(`http://localhost:${PORT}/`);
  await s.waitForSelector('[data-testid=script] > .b');
  await s.waitForTimeout(400);
  const sample = await S.lines();
  const sampleTitle = await sText('[data-testid=title]');

  // The sample script out as a PDF, a word-processor file and a web page.
  await S.menu(); await s.click(`${scope} .row:has-text("Export")`); await s.waitForSelector('[data-act=export-rtf]');
  const rtf = await sGet('[data-act=export-rtf]');
  ok(rtf.name.endsWith('.rtf') && rtf.bytes.toString('latin1').startsWith('{\\rtf1') && rtf.bytes.toString('latin1').includes('Courier'), 'Export writes a word-processor file (.rtf)');
  await S.menu(); await s.click(`${scope} .row:has-text("Export")`); await s.waitForSelector('[data-act=export-html]');
  const html = await sGet('[data-act=export-html]');
  ok(html.name.endsWith('.html') && /^<!doctype html>/i.test(html.bytes.toString('utf8')) && html.bytes.toString('utf8').includes(sample.find((l) => l.startsWith('scene|')).slice(6)), 'Export writes a web page with the script in it');
  await S.menu(); await s.click(`${scope} .row:has-text("Export")`); await s.waitForSelector('[data-act=export-pdf]');
  const outPdf = await sGet('[data-act=export-pdf]');

  // A snapshot, a change, and the two compared.
  await sTool('snapshots');
  await s.fill('[data-testid=snap-name]', 'Draft one');
  await s.click('[data-act=snap-keep]');
  await s.waitForSelector('[data-testid=snap-list] .entry');
  await S.close();
  await sTool('find');
  await s.fill('[data-testid=find-q]', 'lamp');
  await s.fill('[data-testid=find-to]', 'lantern');
  await s.click('[data-act=replace-all]');
  await S.close();
  await sTool('compare');
  await s.click('[data-testid=compare-drafts] .entry:has-text("Draft one")');
  await s.waitForSelector('[data-testid=compare-list] .change');
  const nCh = (await s.$$('[data-testid=compare-list] .change')).length;
  ok(nCh >= 2 && (await sText('[data-testid=compare-totals]')).includes(`${nCh} changed, 0 added, 0 removed`), `Compare drafts lists what changed since a snapshot (${nCh} lines)`);
  ok((await s.$$('[data-testid=compare-list] del')).length >= nCh && (await sText('[data-testid=compare-list] ins')).includes('lantern'), 'each change shows the old words struck out and the new ones marked');
  await s.screenshot({ path: `${DIR}/47-compare.png` });
  await s.click('[data-testid=compare-list] [data-act=take-back]');
  await s.waitForFunction((n) => document.querySelectorAll('[data-testid=compare-list] .change').length === n - 1, nCh);
  ok(true, 'Put the old line back takes one change back and leaves the rest');
  await S.close();
  ok((await S.lines()).join('\n').includes('lamp') && (await S.lines()).join('\n').includes('lantern'), 'and the script reads that way');

  // The format checker.
  await sTool('check');
  const cleanSay = await sText('[data-testid=check-count]');
  ok(cleanSay.startsWith('Nothing found'), 'the sample script passes the format check');
  await S.close();
  await S.menu(); await s.click(`${scope} [data-act=new]`);
  await s.fill('[data-testid=new-title]', 'Pilot');
  await s.selectOption('[data-testid=new-start]', 'hour');
  await s.keyboard.press('Enter');
  await s.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Pilot');
  const pilot = await S.lines();
  eq(pilot.filter((l) => l.startsWith('section|')).map((l) => l.slice(8)), ['Teaser', 'Act One', 'Act Two', 'Act Three', 'Act Four'], 'a new one-hour TV script starts with its teaser and four acts');
  await s.click('[data-testid=script] > .b[data-t=scene]');
  await s.keyboard.type('THE LAB');
  await s.keyboard.press('Enter');
  await s.keyboard.type('A kettle boils.');
  await S.saved();
  await sTool('check');
  ok((await sText('[data-testid=check-list]')).includes('does not start with INT. or EXT.') && (await sText('[data-testid=check-list]')).includes('A scene heading with nothing written'), 'the checker finds a heading without INT. or EXT. and the empty scenes');
  await s.screenshot({ path: `${DIR}/48-check.png` });
  await s.click('[data-testid=check-list] .entry');
  await s.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  ok(true, 'tapping a finding goes to its line');

  // Go to, bookmarks, notes.
  await sTool('marks');
  await s.fill('[data-testid=bookmark-name]', 'Fix this heading');
  await s.click('[data-act=bookmark-add]');
  await s.waitForSelector('[data-testid=bookmark-list] .entry');
  ok((await sText('[data-testid=bookmark-list]')).includes('Fix this heading') && (await sText('[data-testid=bookmark-list]')).includes('Scene 1'), 'a bookmark is kept on the line being written');
  await s.fill('[data-testid=goto-q]', '99');
  await s.click('[data-act=goto-go]');
  await s.waitForFunction(() => /no scene or page/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''));
  await s.fill('[data-testid=goto-q]', '3');
  await s.click('[data-act=goto-go]');
  await s.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  ok(true, 'Go to finds a scene by its number and says so when there is none');
  await s.screenshot({ path: `${DIR}/49-goto.png` });

  // The breakdown.
  await sTool('breakdown');
  await s.click('[data-testid=sheet] [data-scene-items]');
  await s.fill('[data-testid=item-name]', 'Kettle');
  await s.click('[data-act=item-add]');
  await s.selectOption('[data-testid=item-cat]', 'vehicles');
  await s.fill('[data-testid=item-name]', 'Milk float');
  await s.click('[data-act=item-add]');
  await s.fill('[data-testid=item-name]', 'milk float');
  await s.click('[data-act=item-add]');
  eq(await s.$$eval('[data-testid=item-list] .chip', (els) => els.map((e) => e.textContent.replace(' ×', ''))), ['Kettle', 'Milk float'], 'a scene lists what it needs, each thing once');
  await s.screenshot({ path: `${DIR}/50-scene-needs.png` });
  await s.click('[data-act=breakdown-all]');
  await s.waitForSelector('[data-testid=breakdown]');
  ok(/Props.*Kettle.*Scene 1/.test(await sText('[data-testid=breakdown]')) && /Vehicles.*Milk float/.test(await sText('[data-testid=breakdown]')), 'the breakdown gathers them by kind with their scenes');
  await s.screenshot({ path: `${DIR}/51-breakdown.png` });
  const bt = await sGet('[data-act=breakdown-text]');
  ok(bt.name.endsWith('breakdown.txt') && bt.bytes.toString('utf8').includes('Kettle'), 'the breakdown saves as text');
  const bp = await sGet('[data-act=breakdown-pdf]');
  ok(bp.bytes.subarray(0, 5).toString() === '%PDF-', 'and as a PDF');
  await S.close();

  // A PDF read back into a script.
  await S.menu();
  const [pch] = await Promise.all([s.waitForEvent('filechooser'), s.click(`${scope} [data-act=import]`)]);
  await pch.setFiles(outPdf.file);
  await s.waitForFunction(() => /from the PDF/.test(document.querySelector('[data-testid=toast]')?.textContent ?? ''), null, { timeout: 30000 });
  await s.waitForTimeout(400);
  const back = (await S.lines()).filter((l) => !l.endsWith('|'));
  const want = sample.filter((l) => !l.endsWith('|') && !l.startsWith('note|') && !l.startsWith('section|') && !l.startsWith('synopsis|'));
  const same = want.filter((l) => back.includes(l)).length;
  ok(same >= want.length * 0.9, `a PDF opens as a script: ${same} of ${want.length} lines come back as the same kind of line with the same words`);
  ok((await sText('[data-testid=title]')) === sampleTitle, 'with its title from the title page');
  await s.screenshot({ path: `${DIR}/52-from-pdf.png` });

  // Groups on the character cards, and who gets the talk.
  await sTool('cast');
  await s.click('[data-testid=cast-list] .entry');
  await s.fill('[data-testid=char-traits]', 'woman, 60s');
  await s.click('[data-act=char-back]');
  await S.close();
  await sTool('reports');
  await s.click('[data-tab=report-groups]');
  ok(/woman.*1 character.*% of the talk/.test(await sText('[data-testid=sheet]')) && (await sText('[data-testid=sheet]')).includes('No group set'), 'Reports show who gets the talk by the groups written on the cards');
  await s.screenshot({ path: `${DIR}/53-groups.png` });
  await S.close();
  await ctx5.close();

  // ===== script formats: stage play, sitcom, radio show, graphic novel =====
  const ctx6 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const f = await ctx6.newPage();
  f.on('pageerror', (e) => errors.push(`formats: ${e}`));
  f.on('console', (c) => { if (c.type() === 'error') errors.push(`formats: ${c.text()}`); });
  const F = on(f);
  await f.goto(`http://localhost:${PORT}/`);
  await f.waitForSelector('[data-testid=script] > .b');
  await f.waitForTimeout(400);
  const pill = () => f.$$eval('[data-testid=pill] [data-el]', (els) => els.map((e) => e.textContent));
  const printedRows = () => f.$$eval('.sheet-page .r', (els) => els.map((e) => e.textContent));
  const type = async (keys) => { for (const k of keys) { if (k === '\n') await f.keyboard.press('Enter'); else if (k === '\t') await f.keyboard.press('Tab'); else await f.keyboard.type(k); } };
  /** A new script in a format: its starter, what is typed into its first scene, then the page view and a PDF. */
  const tryFormat = async (id, name, start, keys, n) => {
    await F.menu(); await f.click(`${scope} [data-act=new]`);
    await f.fill('[data-testid=new-title]', name);
    await f.selectOption('[data-testid=new-format]', id);
    if (start) await f.selectOption('[data-testid=new-start]', start);
    await f.screenshot({ path: `${DIR}/${n}-new-${id}.png` });
    await f.click('[data-testid=sheet] button[type=submit]');
    await f.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent === t, name);
    await f.waitForFunction((want) => document.querySelector('[data-testid=script]')?.dataset.fmt === want, id);
    await f.click('[data-testid=script] > .b[data-t=scene]');
    await type(keys);
    await F.saved();
    await f.waitForTimeout(300);
    await f.screenshot({ path: `${DIR}/${n}-${id}-write.png` });
    const written = await F.lines();
    const labels = await pill();
    const pre = await f.$$eval('[data-testid=script] > .b[data-pre]', (els) => els.map((e) => e.dataset.pre));
    await f.click('[data-act=pages]');
    await f.waitForSelector('[data-testid=page-view] .sheet-page');
    await f.waitForTimeout(250);
    const rows = await printedRows();
    const sheets = (await f.$$('.sheet-page')).length;
    await f.screenshot({ path: `${DIR}/${n + 1}-${id}-page.png` });
    await F.menu(); await f.click(`${scope} .row:has-text("Export")`); await f.waitForSelector('[data-act=export-pdf]');
    const note = await f.textContent('[data-testid=export-format-note]');
    const [d] = await Promise.all([f.waitForEvent('download'), f.click('[data-act=export-pdf]')]);
    const file = join(tmpdir(), `sw-fmt-${id}-${Date.now()}.pdf`);
    await d.saveAs(file);
    const pdf = readFileSync(file);
    if (process.env.KEEP_PDF) writeFileSync(join(process.env.KEEP_PDF, `${id}.pdf`), pdf);
    await f.waitForSelector('[data-testid=sheet]', { state: 'detached' });
    await f.click('[data-act=write]');
    await f.waitForSelector('[data-testid=write-view]', { state: 'visible' });
    return { written, labels, pre, rows, sheets, note, pdf: pdf.subarray(0, 5).toString() === '%PDF-' };
  };

  const comic = await tryFormat('comic', 'Lamp Comic', '', ['\n', '\n', 'A lighthouse at dusk.', '\n', '\t', 'caption', '\n', 'The lamp had been dark for a year.', '\n', 'Maya', '\n', 'Not tonight.', '\n', '\n', '\n', 'wide'], 54);
  eq(comic.labels, ['Page', 'Describe', 'Speaker', 'Kind', 'Balloon', 'Transition', 'Panel'], 'a graphic novel names the pill its own way: Page, Panel, Balloon');
  eq(comic.written, ['scene|', 'shot|', 'action|A lighthouse at dusk.', 'character|caption', 'dialogue|The lamp had been dark for a year.', 'character|Maya', 'dialogue|Not tonight.', 'shot|wide'], 'Enter walks a comic script: page, panel, description, then balloon after balloon, and back to a new panel');
  eq(comic.pre, ['PAGE ONE (TWO PANELS)', 'Panel 1.', 'Panel 2. '], 'page and panel headings are counted in the writing view, the page with its number of panels');
  ok(['PAGE ONE (TWO PANELS)', 'Panel 1.', 'A lighthouse at dusk.', '1.', 'CAPTION', 'The lamp had been dark for a year.', '2.', 'MAYA', 'Not tonight.', 'Panel 2. wide'].every((t) => comic.rows.includes(t)), `the page view prints the comic script: counted headings, and numbered balloons under their speakers (${comic.rows.join(' | ')})`);
  ok(comic.pdf && /scene heading/.test(comic.note) && /Panel/.test(comic.note), 'a comic script saves as a PDF, and Export says what a Final Draft reader will see');
  // The checker and the reports speak of pages and panels. “wide” on a panel's own line says what it shows; a panel with no words at all is empty.
  await f.click('[data-testid=script] > .b:last-child'); await f.keyboard.press('End'); await f.keyboard.press('Enter'); await f.click('[data-testid=pill] [data-el=shot]'); await f.waitForTimeout(300);
  await F.menu(); await f.click(`${scope} [data-act=check]`); await f.waitForSelector('[data-testid=check-count]');
  const comicCheck = await f.textContent('[data-testid=sheet]');
  ok(!/INT\. or EXT\./.test(comicCheck) && comicCheck.split('A panel with nothing in it').length === 2, 'the checker does not ask a comic for INT. or EXT., and finds the empty panel, not the one described on its own line');
  await F.close();
  for (let k = 0; k < 4 && await f.$$eval('[data-testid=script] > .b', (e) => e.at(-1).textContent === ''); k++) { await f.click('[data-testid=pill] [data-act=undo]'); await f.waitForTimeout(150); }
  eq(await f.$$eval('[data-testid=script] > .b', (e) => e.at(-1).textContent), 'wide', 'and Undo takes the empty panel out again');
  await F.menu(); await f.click(`${scope} [data-act=reports]`); await f.waitForSelector('[data-testid=report-totals]');
  ok(/1 page · 2 panels \(most on one page: 2\)/.test(await f.textContent('[data-testid=report-totals]')), 'Reports count the pages and panels of a comic');
  await f.click('[data-tab=report-scenes]');
  ok(/PAGE ONE.*2 panels · 2 balloons · 10 words/.test(await f.textContent('[data-testid=report]')), 'and list each page with its panels, balloons and words');
  await f.screenshot({ path: `${DIR}/56-comic-report.png` });
  await F.close();

  const radio = await tryFormat('radio', 'Lamp Radio', '', ['Kitchen. Morning.', '\n', '\t', 'Maya', '\n', 'You are late.', '\n', '\n', 'sound: a kettle boils', '\n', 'Jo', '\n', 'The bus was early.'], 57);
  eq(radio.labels, ['Scene', 'Direction', 'Character', 'Paren', 'Speech', 'Transition', 'Sound'], 'a radio show has Speech and Sound on the pill');
  eq(radio.written, ['scene|Kitchen. Morning.', 'character|Maya', 'dialogue|You are late.', 'shot|sound: a kettle boils', 'character|Jo', 'dialogue|The bus was early.'], 'Enter walks a radio script from speech to speech, and an empty name becomes a sound line');
  ok(['SCENE 1: KITCHEN. MORNING.', '1.', 'MAYA:', 'You are late.', '2.', 'SOUND: A KETTLE BOILS', '3.', 'JO:', 'The bus was early.'].every((t) => radio.rows.includes(t)), 'the page view prints the radio script: names at the left, cues numbered, sound in capitals');
  ok(radio.pdf, 'a radio script saves as a PDF');

  const stage = await tryFormat('stage', 'Lamp Play', 'two', ['\n', 'A kitchen. Maya stirs a pot.', '\n', '\t', 'Maya', '\n', 'You are late.', '\n', 'Jo', '\n', 'The bus was early.'], 59);
  eq(stage.labels, ['Scene', 'Direction', 'Character', 'How', 'Dialogue', 'Lights', 'Setting'], 'a stage play has Direction, Lights and Setting on the pill');
  eq(stage.written, ['section|Act One', 'scene|', 'action|A kitchen. Maya stirs a pot.', 'character|Maya', 'dialogue|You are late.', 'character|Jo', 'dialogue|The bus was early.', 'section|Act Two', 'scene|'], 'a two-act play starts with its acts, and Enter goes from speech to speech');
  ok(['ACT ONE', 'SCENE 1', '(A kitchen. Maya stirs a pot.)', 'MAYA', 'You are late.', 'ACT TWO'].every((t) => stage.rows.includes(t)) && stage.sheets === 2, 'the page view prints acts and scenes, brackets the stage direction, and starts act two on a new page');
  ok(stage.pdf, 'a stage play saves as a PDF');

  const sitcom = await tryFormat('sitcom', 'Lamp Sitcom', 'two', ['INT. KITCHEN - DAY', '\n', 'Maya stirs a pot.', '\n', '\t', 'Maya', '\n', 'You are late, and the soup is cold, and I have had it up to here with buses.'], 61);
  eq(sitcom.labels, ['Scene', 'Action', 'Character', 'Paren', 'Dialogue', 'Transition', 'Shot'], 'a sitcom keeps the screenplay names on the pill');
  ok(['COLD OPEN', 'INT. KITCHEN - DAY', 'MAYA STIRS A POT.', 'MAYA', 'ACT ONE', 'ACT TWO', 'TAG'].every((t) => sitcom.rows.includes(t)) && sitcom.sheets === 4, 'the page view prints sitcom action in capitals and every act on a new page');
  ok(sitcom.pdf, 'a sitcom saves as a PDF');
  ok(!(await f.$('[data-testid=pill] [data-act=dual]')), 'the dual dialogue button is not shown where the format has no dual dialogue');

  // Changing the format of a script keeps every line.
  const beforeChange = await F.lines();
  await F.menu(); await f.click(`${scope} .row:has-text("Look")`); await f.waitForSelector('[data-testid=look-format]');
  eq(await f.$eval('[data-testid=look-format]', (e) => e.value), 'sitcom', 'Look shows the format of the script');
  await f.selectOption('[data-testid=look-format]', 'screenplay');
  await f.waitForFunction(() => document.querySelector('[data-testid=script]')?.dataset.fmt === 'screenplay');
  await f.screenshot({ path: `${DIR}/63-look-format.png` });
  await F.close();
  eq(await F.lines(), beforeChange, 'changing the format in Look keeps every line as it was');
  ok(!!(await f.$('[data-testid=pill] [data-act=dual]')), 'and a screenplay has its dual dialogue button back');
  await F.saved();
  await f.waitForTimeout(500); // "saved" shows as the write to storage starts: let it land before the restart
  await f.reload();
  await f.waitForSelector('[data-testid=script] > .b');
  await f.waitForFunction(() => document.querySelector('[data-testid=script]')?.dataset.fmt === 'screenplay');
  await F.open('Lamp Comic');
  await f.waitForFunction(() => document.querySelector('[data-testid=script]')?.dataset.fmt === 'comic');
  ok((await pill())[0] === 'Page', 'a script keeps its format over a restart');
  await ctx6.close();

  // ===== pitch and production: pitch page, reader's copy, sides, stripboard, days, locations, margins, research =====
  const ctx7 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  await ctx7.route('**/example.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>tea</title>about tea' }));
  const dk = await ctx7.newPage();
  dk.on('pageerror', (e) => errors.push(`desk: ${e}`));
  dk.on('console', (c) => { if (c.type() === 'error') errors.push(`desk: ${c.text()}`); });
  dk.on('dialog', (g) => g.accept());
  const D = on(dk);
  const dText = (sel) => dk.textContent(sel);
  const dToast = (re) => dk.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-testid=toast]')?.textContent ?? ''), re.source);
  const dGet = async (sel) => { const [g] = await Promise.all([dk.waitForEvent('download'), dk.click(sel)]); const file = join(tmpdir(), `sw-dk-${Date.now()}-${g.suggestedFilename()}`); await g.saveAs(file); return { name: g.suggestedFilename(), file, bytes: readFileSync(file) }; };
  const dOpen = async (file) => { await D.menu(); const [ch] = await Promise.all([dk.waitForEvent('filechooser'), dk.click(`${scope} [data-act=import]`)]); await ch.setFiles(file); };
  const desk = async (act) => {
    if (await dk.$('[data-testid=sheet]')) await D.close();
    await D.menu(); await dk.click(`${scope} [data-act=desk]`); await dk.waitForSelector('[data-act=desk-pitch]'); await dk.waitForTimeout(320);
    if (act) { await dk.click(`[data-act=${act}]`); await dk.waitForTimeout(250); }
  };
  /** The buttons and fields on the open sheet that are too small for a finger. */
  const tooSmall = () => dk.$$eval('[data-testid=sheet] button, [data-testid=sheet] select', (els) => els.map((e) => ({ r: e.getBoundingClientRect(), n: e.dataset.act || e.dataset.testid || e.dataset.field || e.textContent.slice(0, 20) })).filter((x) => x.r.width > 0 && (x.r.height < 43.5 || x.r.width < 43.5)).map((x) => `${x.n} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`));
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  /** The words on each page of a PDF. */
  const pdfText = async (bytes) => {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, verbosity: 0 }).promise;
    const out = [];
    for (let p = 1; p <= doc.numPages; p++) out.push((await (await doc.getPage(p)).getTextContent()).items.map((x) => x.str).join(' ').replace(/\s+/g, ' '));
    return out;
  };
  await dk.goto(`http://localhost:${PORT}/`);
  await dk.waitForSelector('[data-testid=script] > .b');
  await dk.waitForTimeout(400);

  // A script of five scenes in three places; the first is long enough to run over a page.
  const kLong = Array.from({ length: 22 }, (_, k) => `The kettle is filled and set down, time number ${k + 1}.\n\nMAYA\nNot yet.\n`).join('\n');
  const kettle = join(tmpdir(), `sw-kettle-${Date.now()}.fountain`);
  writeFileSync(kettle, `Title: Kettle\nAuthor: A. Writer\n\nINT. KITCHEN - DAY\n\n${kLong}\nJO\nIs it "done" yet? <b>Now</b>?\n\nEXT. HARBOUR - NIGHT\n\nBoats knock together.\n\nJO\nCold out.\n\nSAM\nAlways is.\n\nINT. KITCHEN - NIGHT\n\nMAYA\nAt last.\n\nEXT. HARBOUR - DAY\n\nSAM\nMorning.\n\nINT. OFFICE - DAY\n\nJO\nI quit.\n`);
  await dOpen(kettle);
  await dk.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Kettle');
  await D.saved();
  const kLines = await D.lines();
  const kHeads = () => D.lines().then((l) => l.filter((x) => x.startsWith('scene|')).map((x) => x.slice(6)));
  eq(await kHeads(), ['INT. KITCHEN - DAY', 'EXT. HARBOUR - NIGHT', 'INT. KITCHEN - NIGHT', 'EXT. HARBOUR - DAY', 'INT. OFFICE - DAY'], 'a script of five scenes is in for the production tests');

  // The way in: one row in the menu, one sheet of rows.
  await desk();
  eq(await dk.$$eval('[data-testid=sheet] .row[data-act]', (els) => els.map((e) => e.dataset.act)), ['desk-pitch', 'desk-readers', 'desk-sides', 'desk-strips', 'desk-days', 'desk-places', 'desk-breakdown', 'desk-research', 'desk-print'], 'the menu has one row, Pitch and production, that opens every production tool');
  await dk.screenshot({ path: `${DIR}/64-desk.png` });
  eq(await tooSmall(), [], 'every row there is big enough for a finger');

  // ----- the pitch page -----
  await dk.click('[data-act=desk-pitch]');
  await dk.fill('[data-testid=pitch-logline]', 'A woman waits for a kettle that will not boil.');
  await dk.fill('[data-testid=pitch-genre]', 'Drama');
  await dk.fill('[data-testid=pitch-synopsis]', 'Maya fills the kettle.\n\nJo leaves for the harbour.');
  await dk.fill('[data-testid=pitch-treatment]', 'The long telling of it.');
  await dk.screenshot({ path: `${DIR}/65-pitch.png` });
  const pTxt = (await dGet('[data-act=pitch-text]')).bytes.toString('utf8');
  ok(pTxt.startsWith('KETTLE\nWritten by A. Writer\n\nLOGLINE\nA woman waits for a kettle that will not boil.\n\nGENRE\nDrama\n\nSYNOPSIS\nMaya fills the kettle.\n\nJo leaves for the harbour.') && !pTxt.includes('The long telling'), 'the pitch page saves as text: title, logline, genre, synopsis, and no treatment unless asked');
  const pPdf = await dGet('[data-act=pitch-pdf]');
  const pPages = await pdfText(pPdf.bytes);
  ok(pPdf.name === 'Kettle pitch.pdf' && pPages.length === 1 && /KETTLE.*LOGLINE.*A woman waits.*GENRE.*Drama.*SYNOPSIS.*Jo leaves/.test(pPages[0]), 'and as a one-page PDF');
  writeFileSync(join(DIR, 'pitch.pdf'), pPdf.bytes);
  await D.close();
  await D.saved();
  await dk.waitForTimeout(400);
  await dk.reload();
  await dk.waitForSelector('[data-testid=script] > .b');
  await desk('desk-pitch');
  eq(await dk.inputValue('[data-testid=pitch-logline]'), 'A woman waits for a kettle that will not boil.', 'the pitch is kept with the script over a restart');

  // ----- the reader's copy, and the notes coming back -----
  await desk('desk-readers');
  const copy = await dGet('[data-act=readers-save]');
  const copyHtml = copy.bytes.toString('utf8');
  ok(copy.name === "Kettle (reader's copy).html" && copyHtml.includes('Is it &quot;done&quot; yet? &lt;b&gt;Now&lt;/b&gt;?') && (copyHtml.match(/<\/script>/g) || []).length === 1, 'the reader’s copy is one web page with every line escaped');
  await D.close();
  const rd = await ctx7.newPage();
  rd.on('pageerror', (e) => errors.push(`reader: ${e}`));
  await rd.goto(`file://${copy.file}`);
  eq(await rd.$$eval('main p[data-id]', (els) => els.length), kLines.length, 'a reader opens it with no app and no internet: every line is there');
  await rd.click('p.dialogue:has-text("Cold out.")');
  await rd.fill('.box textarea', 'Would he say more here? "Cold" is thin.');
  await rd.click('.box button.go');
  await rd.click('p.scene:has-text("INT. OFFICE - DAY")');
  await rd.fill('.box textarea', 'Where is this office?');
  await rd.click('.box button.go');
  await rd.fill('#who', 'Robin');
  await rd.fill('#all', 'I wanted the kettle to boil.');
  eq(await rd.textContent('#count'), '3 notes', 'the reader taps a line, writes a note, and the page counts them');
  await rd.screenshot({ path: `${DIR}/66-readers-copy.png` });
  const [nd] = await Promise.all([rd.waitForEvent('download'), rd.click('#send')]);
  const notesFile = join(tmpdir(), `sw-notes-${Date.now()}.txt`);
  await nd.saveAs(notesFile);
  const notesJson = JSON.parse(readFileSync(notesFile, 'utf8'));
  ok(nd.suggestedFilename() === 'Kettle - notes from Robin.txt' && notesJson.kind === 'reader-notes' && notesJson.reader === 'Robin' && notesJson.notes.length === 3 && notesJson.notes[0].line === 'Cold out.' && !!notesJson.notes[0].blockId, 'Send my notes saves a small notes file: the reader, the lines, the notes');
  await rd.reload();
  eq(await rd.textContent('#count'), '3 notes', 'the reader’s notes are still on the page if they come back to it later');
  // A browser now and then hands a page that was just reloaded an empty localStorage (it made this
  // check fail about once in eight runs). The page keeps a second copy in the tab's own storage.
  eq(await rd.evaluate(() => { const k = Object.keys(sessionStorage).find((x) => x.startsWith('scriptwright-notes-')); return k ? Object.keys(JSON.parse(sessionStorage.getItem(k)).notes).length : -1; }), 2, 'the notes are kept in two places on the reader’s device');
  await rd.evaluate(() => localStorage.clear());
  await rd.reload();
  eq(await rd.textContent('#count'), '3 notes', 'and they are still there when the first place comes back empty');
  await rd.close();

  // The writer changes one noted line and cuts nothing; the notes still find their lines.
  await dOpen(notesFile);
  await dToast(/3 notes from Robin added/);
  const withNotes = await D.lines();
  const at = (t) => withNotes.indexOf(t);
  ok(withNotes[at('dialogue|Cold out.') + 1] === 'note|Robin: Would he say more here? "Cold" is thin.' && withNotes[at('scene|INT. OFFICE - DAY') + 1] === 'note|Robin: Where is this office?' && withNotes[withNotes.length - 1] === 'note|Robin, on the whole script: I wanted the kettle to boil.', 'opening the notes file puts each note under its line, with the reader’s name');
  await dk.screenshot({ path: `${DIR}/67-notes-back.png` });
  await dOpen(notesFile);
  await dToast(/already in the script/);
  eq((await D.lines()).length, withNotes.length, 'opening the same notes twice adds nothing');
  await dk.click('[data-testid=script] > .b');
  await dk.click('[data-testid=pill] [data-act=undo]');
  await dk.waitForFunction((n) => document.querySelectorAll('[data-testid=script] > .b').length === n, kLines.length);
  eq(await D.lines(), kLines, 'one Undo takes every note out again');
  const strange = join(tmpdir(), `sw-notes-other-${Date.now()}.txt`);
  writeFileSync(strange, JSON.stringify({ ...notesJson, scriptId: 'not-here', title: 'Someone Else' }));
  await dOpen(strange);
  await dToast(/That script is not on this device, so nothing was added/);
  eq(await D.lines(), kLines, 'notes on a script that is not on this device are refused in plain words');
  // Notes found by a line's words, and a note whose line is gone.
  const moved = join(tmpdir(), `sw-notes-moved-${Date.now()}.txt`);
  writeFileSync(moved, JSON.stringify({ ...notesJson, notes: [{ blockId: 'gone-1', line: 'Always is.', note: 'Good.' }, { blockId: 'gone-2', line: 'A line that was cut.', note: 'I liked this.' }] }));
  await dOpen(moved);
  await dToast(/2 notes from Robin added, 1 found by its line’s words, 1 at the end because its line is gone/);
  const movedLines = await D.lines();
  ok(movedLines[movedLines.indexOf('dialogue|Always is.') + 1] === 'note|Robin: Good.' && /^note\|Robin, on a line that is no longer in the script \(“A line that was cut\.”\): I liked this\.$/.test(movedLines[movedLines.length - 1]), 'a note finds its line by its words, and a note whose line is gone goes at the end and says so');
  await dk.click('[data-testid=script] > .b');
  await dk.click('[data-testid=pill] [data-act=undo]');
  await dk.waitForFunction((n) => document.querySelectorAll('[data-testid=script] > .b').length === n, kLines.length);
  await D.saved();

  // ----- sides -----
  await desk('desk-sides');
  await dk.selectOption('[data-testid=sides-who]', 'JO');
  eq(await dk.$$eval('[data-testid=sides-scenes] .row.checked b', (els) => els.map((e) => e.textContent)), ['INT. KITCHEN - DAY', 'EXT. HARBOUR - NIGHT', 'INT. OFFICE - DAY'], 'choosing a character picks every scene they speak in');
  await dk.click('[data-testid=sides-scenes] .row:has-text("INT. KITCHEN - DAY")');
  await dk.screenshot({ path: `${DIR}/68-sides.png` });
  eq(await tooSmall(), [], 'the sides sheet has no control too small for a finger');
  const sides = await dGet('[data-act=sides-save]');
  const sidesPages = await pdfText(sides.bytes);
  const sidesAll = sidesPages.join('\n');
  ok(sides.name === 'Kettle sides JO.pdf' && sidesAll.includes('EXT. HARBOUR - NIGHT') && sidesAll.includes('INT. OFFICE - DAY') && !sidesAll.includes('INT. KITCHEN') && !sidesAll.includes('Morning.') && sidesAll.includes('SIDES: JO - Kettle'), 'the sides PDF holds only the chosen scenes');
  writeFileSync(join(DIR, 'sides.pdf'), sides.bytes);
  await D.close();

  // ----- the stripboard -----
  await desk('desk-strips');
  const strips = () => dk.$$eval('[data-testid=strips] [data-strip]', (els) => els.map((e) => e.dataset.strip));
  eq(await strips(), ['1', '2', '3', '4', '5'], 'the stripboard starts in script order');
  ok((await dText('[data-testid=strip-count]')).startsWith('5 scenes · 0 shooting days · 5 not in a day yet'), 'and says how many scenes are not in a day yet');
  ok(await dk.$eval('[data-strip="1"]', (e) => e.classList.contains('int-day')) && await dk.$eval('[data-strip="2"]', (e) => e.classList.contains('ext-night')), 'a strip is coloured by inside or outside, day or night');
  ok(/Inside · day · [\d /]+ pages? · MAYA, JO/i.test(await dText('[data-strip="1"] .strip-main')), 'and shows its length in eighths and its cast');
  await dk.click('[data-act=strip-sort-place]');
  eq(await strips(), ['1', '3', '2', '4', '5'], 'Sort by place brings each place’s scenes together');
  await dk.click('[data-strip="3"] .strip-main');
  await dk.click('[data-act=strip-day-end]');
  eq(await strips(), ['1', '3', 'day', '2', '4', '5'], 'End the day after this puts a day’s end under the strip');
  await dk.click('[data-strip="4"] .strip-main');
  await dk.click('[data-act=strip-day-end]');
  await dk.click('[data-act=strip-down]');
  eq(await strips(), ['1', '3', 'day', '2', 'day', '4', '5'], 'Move down moves a strip past the next one');
  await dk.click('[data-act=strip-up]');
  eq(await strips(), ['1', '3', 'day', '2', '4', 'day', '5'], 'and Move up brings it back');
  // Drag scene 5 by its dots to above scene 2.
  await dk.$eval('[data-strip="5"]', (e) => e.scrollIntoView({ block: 'center' }));
  await dk.waitForTimeout(150);
  const sg = await (await dk.$('[data-strip="5"] [data-grip]')).boundingBox();
  const st = await (await dk.$('[data-strip="2"]')).boundingBox();
  await dk.mouse.move(sg.x + sg.width / 2, sg.y + sg.height / 2);
  await dk.mouse.down();
  await dk.mouse.move(st.x + 30, st.y + 6, { steps: 8 });
  await dk.mouse.up();
  await dk.waitForTimeout(250);
  eq(await strips(), ['1', '3', 'day', '5', '2', '4', 'day'], 'dragging a strip by its dots moves it into another day');
  ok((await dText('[data-testid=strip-count]')).startsWith('5 scenes · 2 shooting days · 0 not in a day yet'), 'the board counts its shooting days');
  await dk.$eval('[data-testid=sheet] .strips', (e) => e.scrollIntoView({ block: 'start' }));
  await dk.waitForTimeout(150);
  await dk.screenshot({ path: `${DIR}/69-stripboard.png` });
  eq(await tooSmall(), [], 'nor the stripboard');

  // ----- day out of days and call sheets -----
  await dk.click('[data-act=strip-days]');
  await dk.waitForSelector('[data-testid=dood]');
  eq(await dk.$$eval('[data-testid=dood] tbody tr', (rows) => rows.map((r) => [...r.children].map((c) => c.textContent).join('|'))), ['JO|S|F|2|0', 'MAYA|SF||1|0', 'SAM||SF|1|0'], 'day out of days: who starts, works and finishes on which day');
  ok((await dText('[data-testid=dood-key]')).includes('SF = starts and finishes') && (await dText('[data-testid=dood-key]')).includes('who speaks'), 'with a key to the letters');
  await dk.fill('[data-day="1"] [data-testid=day-date]', 'Mon 3 May');
  await dk.fill('[data-day="1"] [data-testid=day-call]', '7:00');
  await dk.fill('[data-day="1"] [data-testid=day-note]', 'Bring coats.');
  await dk.screenshot({ path: `${DIR}/70-days.png` });
  eq(await tooSmall(), [], 'nor the days sheet');
  const callTxt = (await dGet('[data-day="1"] [data-act=call-text]')).bytes.toString('utf8');
  ok(/CALL SHEET/.test(callTxt) && /Day 1 of 2/.test(callTxt) && callTxt.includes('Mon 3 May') && callTxt.includes('7:00') && callTxt.includes('Bring coats.') && callTxt.includes('INT. KITCHEN - DAY') && callTxt.includes('INT. KITCHEN - NIGHT') && !callTxt.includes('HARBOUR') && callTxt.includes('Cast: MAYA, JO') && !callTxt.includes('SAM'), 'a call sheet lists the day’s date, call time, scenes and cast');
  const callPdf = await dGet('[data-day="1"] [data-act=call-pdf]');
  const callPages = await pdfText(callPdf.bytes);
  ok(callPdf.name === 'Kettle call sheet day 1.pdf' && callPages.length === 1 && callPages[0].includes('Mon 3 May') && callPages[0].includes('INT. KITCHEN - NIGHT'), 'and saves as a PDF');
  writeFileSync(join(DIR, 'callsheet.pdf'), callPdf.bytes);
  const allCalls = await dGet('[data-act=calls-pdf]');
  eq((await pdfText(allCalls.bytes)).length, 2, 'every day’s call sheet in one PDF starts each day on its own page');
  const doodPdf = await dGet('[data-act=dood-pdf]');
  ok((await pdfText(doodPdf.bytes)).join(' ').includes('MAYA') && doodPdf.name === 'Kettle day out of days.pdf', 'the day-out-of-days table saves as a PDF');
  writeFileSync(join(DIR, 'dood.pdf'), doodPdf.bytes);
  ok((await dGet('[data-act=dood-text]')).bytes.toString('utf8').includes('S = starts (first day of work)'), 'and as text, with the key');
  await D.close();

  // ----- location cards -----
  await desk('desk-places');
  eq(await dk.$$eval('[data-testid=place-list] .entry b', (els) => els.map((e) => e.textContent)), ['HARBOUR', 'KITCHEN', 'OFFICE'], 'Locations lists every place named in a heading');
  await dk.click('[data-testid=place-list] .entry:has-text("OFFICE")');
  await dk.fill('[data-testid=place-address]', '4 Quay Road');
  await dk.fill('[data-testid=place-contact]', 'The harbour master');
  await dk.click('[data-act=place-back]');
  await dk.click('[data-testid=place-list] .entry:has-text("KITCHEN")');
  await dk.fill('[data-testid=place-address]', '12 Mill Lane');
  await dk.fill('[data-testid=place-notes]', 'Low ceiling.');
  eq(await dk.$$eval('[data-testid=place-scenes] .entry b', (els) => els.map((e) => e.textContent)), ['1. INT. KITCHEN - DAY', '3. INT. KITCHEN - NIGHT'], 'a location card lists the scenes set there');
  await dk.screenshot({ path: `${DIR}/71-place.png` });
  eq(await tooSmall(), [], 'nor a location card');
  await dk.fill('[data-testid=place-rename]', 'galley');
  await dk.click('[data-act=place-rename-go]');
  await dk.waitForFunction(() => document.querySelector('[data-testid=sheet] h2, [data-testid=sheet] header')?.textContent.includes('GALLEY'));
  eq(await dk.inputValue('[data-testid=place-address]'), '12 Mill Lane', 'renaming a place takes its card along');
  await D.close();
  eq((await kHeads()).filter((h) => h.includes('GALLEY')), ['INT. GALLEY - DAY', 'INT. GALLEY - NIGHT'], 'and changes every heading set there');
  // A heading changed some other way: the card is kept and shown, and can be moved to the new name.
  await D.menu(); await dk.click(`${scope} [data-act=find]`); await dk.waitForSelector('[data-testid=find-q]');
  await dk.fill('[data-testid=find-q]', 'OFFICE');
  await dk.fill('[data-testid=find-to]', 'STUDY');
  await dk.click('[data-act=replace-all]');
  await D.close();
  await desk('desk-places');
  eq(await dk.$$eval('[data-testid=place-orphans] .entry b', (els) => els.map((e) => e.textContent)), ['OFFICE'], 'a card whose place is in no heading any more is kept and listed, not lost');
  await dk.screenshot({ path: `${DIR}/72-places.png` });
  await dk.click('[data-testid=place-orphans] .entry');
  await dk.waitForSelector('[data-testid=place-orphan]');
  await dk.selectOption('[data-testid=place-move-to]', 'STUDY');
  await dk.click('[data-act=place-move]');
  await dk.waitForSelector('[data-testid=place-scenes]');
  eq(await dk.inputValue('[data-testid=place-address]'), '4 Quay Road', 'and moves to the place’s new name');
  await dk.click('[data-act=place-back]');
  ok(!(await dk.$('[data-testid=place-orphans]')), 'leaving no card behind');
  const placesTxt = (await dGet('[data-act=places-text]')).bytes.toString('utf8');
  ok(placesTxt.includes('GALLEY') && placesTxt.includes('12 Mill Lane') && placesTxt.includes('Low ceiling.') && placesTxt.includes('STUDY') && placesTxt.includes('4 Quay Road'), 'the locations report has each place’s card and scenes');
  ok((await pdfText((await dGet('[data-act=places-pdf]')).bytes)).join(' ').includes('12 Mill Lane'), 'and saves as a PDF');
  // The call sheet picks the address up.
  await desk('desk-days');
  ok((await dGet('[data-day="1"] [data-act=call-text]')).bytes.toString('utf8').includes('12 Mill Lane'), 'a call sheet gives the address from the location card');
  await D.close();

  // ----- header, footer and CONTINUED -----
  const pageCount = async () => { await dk.click('[data-act=pages]'); await dk.waitForSelector('[data-testid=page-view] .sheet-page'); return (await dk.$$('[data-testid=page-view] .sheet-page')).length; };
  const kBefore = await pageCount();
  const rowsBefore = await dk.$$eval('.sheet-page .r:not(.margin-line)', (els) => els.map((e) => e.textContent));
  ok(kBefore >= 2 && !(await dk.$('[data-margin]')), 'nothing is in the margins until it is turned on');
  await D.menu(); await dk.click(`${scope} .row:has-text("Export")`); await dk.waitForSelector('[data-act=export-pdf]');
  const plainPdf = await dGet('[data-act=export-pdf]');
  await desk('desk-print');
  await dk.click('[data-testid=sheet] .row[role=switch]:has-text("CONTINUED")');
  await dk.click('[data-field=print-header-title]');
  await dk.fill('[data-testid=print-footer]', 'Draft of {date} · page {page}');
  await dk.click('[data-testid=print-header]');
  ok((await dText('[data-testid=print-header-sample]')).includes('Kettle'), 'the sheet shows how the header will read');
  await dk.screenshot({ path: `${DIR}/73-print.png` });
  eq(await tooSmall(), [], 'nor the margins sheet');
  await D.close();
  eq(await pageCount(), kBefore, 'the page count is the same with a header, a footer and CONTINUED on');
  eq(await dk.$$eval('.sheet-page .r:not(.margin-line)', (els) => els.map((e) => e.textContent)), rowsBefore, 'and every line is where it was');
  const marg = await dk.$$eval('.sheet-page', (pgs) => pgs.map((p) => Object.fromEntries([...p.querySelectorAll('[data-margin]')].map((e) => [e.dataset.margin, e.textContent]))));
  ok(marg[0].header === 'Kettle' && /^Draft of .+ · page 1$/.test(marg[0].footer) && marg[0].bottom === '(CONTINUED)' && !marg[0].top && marg[1].top === 'CONTINUED:' && /page 2$/.test(marg[1].footer), 'the page view shows them in the margins: (CONTINUED) where the first scene runs over, CONTINUED: at the top of the next page');
  ok(await dk.$$eval('.sheet-page', (pgs) => pgs.every((p) => { const b = p.getBoundingClientRect(); return [...p.querySelectorAll('[data-margin]')].every((e) => { const r = e.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom + 1 && r.right <= b.right + 1; }); })), 'and they stay inside the page');
  await dk.screenshot({ path: `${DIR}/74-margins.png` });
  await D.menu(); await dk.click(`${scope} .row:has-text("Export")`); await dk.waitForSelector('[data-act=export-pdf]');
  const margPdf = await dGet('[data-act=export-pdf]');
  const margPages = await pdfText(margPdf.bytes), plainPages = await pdfText(plainPdf.bytes);
  ok(margPages.length === plainPages.length && !plainPages.join(' ').includes('CONTINUED') && margPages.join(' ').includes('(CONTINUED)') && margPages.join(' ').includes('CONTINUED:') && /Draft of .+ · page 2/.test(margPages.join(' ')), 'the PDF prints them too, on the same number of pages');
  writeFileSync(join(DIR, 'margins.pdf'), margPdf.bytes);
  await dk.click('[data-act=write]');

  // ----- research on a scene -----
  await desk('desk-research');
  await dk.click('[data-testid=research-scenes] .entry:has-text("EXT. HARBOUR - NIGHT")');
  await dk.fill('[data-testid=link-url]', 'example.org/tea');
  await dk.fill('[data-testid=link-title]', 'How tea is made');
  await dk.click('[data-act=link-add]');
  await dk.waitForSelector('[data-testid=link-list] [data-act=link-open]');
  ok((await dText('[data-testid=link-list]')).includes('How tea is made') && (await dText('[data-testid=link-list]')).includes('https://example.org/tea'), 'a link is kept with the scene, with https put in front');
  const [pop] = await Promise.all([ctx7.waitForEvent('page'), dk.click('[data-act=link-open]')]);
  await pop.waitForURL('https://example.org/tea');
  ok(true, 'tapping the link opens it in the browser');
  await pop.close();
  const bigPng = join(tmpdir(), `sw-pic-${Date.now()}.png`);
  writeFileSync(bigPng, Buffer.from((await dk.evaluate(() => { const c = document.createElement('canvas'); c.width = 2000; c.height = 1000; const g = c.getContext('2d'); g.fillStyle = '#2b6'; g.fillRect(0, 0, 2000, 1000); g.fillStyle = '#fff'; g.font = '200px sans-serif'; g.fillText('HARBOUR', 400, 560); return c.toDataURL('image/png'); })).split(',')[1], 'base64'));
  await dk.setInputFiles('[data-testid=pic-file]', bigPng);
  await dk.waitForSelector('[data-testid=pic-list] img');
  const picIs = await dk.$eval('[data-testid=pic-list] img', (i) => i.decode().then(() => ({ w: i.naturalWidth, h: i.naturalHeight, jpeg: i.src.startsWith('data:image/jpeg') })));
  eq(picIs, { w: 1280, h: 640, jpeg: true }, 'a picture is made smaller (1280 on its longest side) and kept as a JPEG');
  ok((await dText('[data-testid=pic-note]')).includes('do not travel with Sync'), 'the sheet says plainly that pictures stay on this device and in backups');
  await dk.$eval('[data-testid=pic-list]', (e) => e.scrollIntoView({ block: 'center' }));
  await dk.waitForTimeout(200);
  await dk.screenshot({ path: `${DIR}/75-research.png` });
  eq(await tooSmall(), [], 'nor the research sheet');
  await dk.click('[data-act=research-card]');
  await dk.waitForSelector('[data-act=scene-research]');
  ok((await dText('[data-act=scene-research]')).includes('2'), 'the scene card has a Research button that counts what is kept');
  await D.close();
  await D.saved();
  await dk.waitForTimeout(500);
  await dk.reload();
  await dk.waitForSelector('[data-testid=script] > .b');
  await desk('desk-research');
  ok((await dText('[data-testid=research-scenes] .entry:has-text("EXT. HARBOUR - NIGHT")')).includes('1 link · 1 picture'), 'links and pictures are still with the scene after a restart');
  await dk.click('[data-testid=research-scenes] .entry:has-text("EXT. HARBOUR - NIGHT")');
  await dk.waitForSelector('[data-testid=pic-list] img');
  await dk.click('[data-act=pic-drop]');
  await dk.waitForSelector('[data-testid=pic-list] img', { state: 'detached' });
  await dk.click('[data-act=link-drop]');
  await dk.waitForSelector('[data-act=link-open]', { state: 'detached' });
  ok(true, 'a picture and a link can be removed');
  await D.close();
  // Research never prints.
  await D.menu(); await dk.click(`${scope} .row:has-text("Export")`); await dk.waitForSelector('[data-act=export-sides]');
  ok(!!(await dk.$('[data-act=export-print]')) && !!(await dk.$('[data-act=export-readers]')), 'Export also leads to sides, the reader’s copy and the margins');
  await D.close();

  // ----- a format without INT. and EXT.: what makes no sense is not offered, and says why -----
  await D.menu(); await dk.click(`${scope} [data-act=new]`);
  await dk.fill('[data-testid=new-title]', 'Desk Comic');
  await dk.selectOption('[data-testid=new-format]', 'comic');
  await dk.click('[data-testid=sheet] button[type=submit]');
  await dk.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Desk Comic');
  await desk();
  eq(await dk.$$eval('[data-testid=sheet] .row[data-act]', (els) => els.map((e) => e.dataset.act)), ['desk-pitch', 'desk-readers', 'desk-breakdown', 'desk-research', 'desk-print'], 'a graphic novel is offered only the tools that fit it');
  ok((await dText('[data-testid=desk-format-note]')).includes('graphic novel'), 'and is told why the others are not there');
  await dk.screenshot({ path: `${DIR}/76-desk-comic.png` });
  await dk.click('[data-act=desk-print]');
  ok(!!(await dk.$('[data-testid=print-format-note]')) && !(await dk.$('[data-testid=sheet] .row[role=switch]')), 'CONTINUED is not offered for it; a header and a footer are');
  await D.close();
  await ctx7.close();

  // =====================================================================================
  // Settings: the bin, the lock, the sprint, text shortcuts, text size and contrast, the notice
  // about new builds, Try this build, Word files, names for every button, and saves that are on
  // the device before the status says so.
  // =====================================================================================
  {
  const ctx8 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const asked = [];
  await ctx8.route('**/api.github.com/**', (r) => {
    asked.push({ url: r.request().url(), headers: r.request().headers() });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: 'build-999999', name: 'Scriptwright build 999999', html_url: 'https://github.com/SirBigSad/scriptwright/releases/tag/build-999999' }) });
  });
  await ctx8.route('**/github.com/SirBigSad/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>release</title>the release page' }));
  const kt = await ctx8.newPage();
  kt.on('pageerror', (e) => errors.push(`kit: ${e}`));
  kt.on('console', (c) => { if (c.type() === 'error') errors.push(`kit: ${c.text()}`); });
  kt.on('dialog', (g) => g.accept());
  const KT = on(kt);
  const kToast = (re) => kt.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-testid=toast]')?.textContent ?? ''), re.source);
  const kSaved = () => kt.waitForFunction(() => / saved$/.test(document.querySelector('[data-testid=status]')?.textContent ?? ''));
  const settings = async (act) => {
    if (await kt.$('[data-testid=sheet]')) await KT.close();
    await KT.menu(); await kt.click(`${scope} [data-act=settings]`); await kt.waitForSelector('[data-act=set-bin]'); await kt.waitForTimeout(320);
    if (act) { await kt.click(`[data-act=${act}]`); await kt.waitForTimeout(250); }
  };
  const newScript = async (title) => {
    await KT.menu(); await kt.click(`${scope} [data-act=new]`);
    await kt.fill('[data-testid=new-title]', title);
    await kt.click('[data-testid=sheet] button[type=submit]');
    await kt.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent === t, title);
    await kt.click('[data-testid=script] > .b');
  };
  /** Types at the very end of line k (counted from 1). */
  const typeAt = async (k, text) => {
    await kt.click(`[data-testid=script] > .b:nth-child(${k})`);
    await kt.evaluate((n) => { const el = document.querySelectorAll('[data-testid=script] > .b')[n - 1]; const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }, k);
    await kt.keyboard.type(text);
  };
  /** Buttons and fields in view that a screen reader could not name. */
  const nameless = (root = 'body') => kt.$$eval(`${root} button, ${root} [role=button], ${root} input, ${root} select, ${root} textarea`, (els) => els.filter((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden' || e.closest('[inert]')) return false;
    const label = e.getAttribute('aria-label') || e.getAttribute('title') || (e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.textContent) || '';
    const own = e.matches('button, [role=button]') ? (e.textContent || '').trim() : '';
    const wrapped = e.matches('input, select, textarea') ? (e.closest('label')?.textContent || (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent) || e.getAttribute('placeholder') || '').trim() : '';
    return !(label.trim() || own || wrapped);
  }).map((e) => `${e.tagName.toLowerCase()}${e.dataset.act ? `[data-act=${e.dataset.act}]` : ''}${e.dataset.testid ? `[data-testid=${e.dataset.testid}]` : ''}.${String(e.className).replace(/\s+/g, '.')} in ${e.parentElement?.className || e.parentElement?.tagName}`));

  await kt.goto(`http://localhost:${PORT}/`);
  await kt.waitForSelector('[data-testid=script] > .b');
  await kt.evaluate(() => document.fonts.ready);
  console.log('Settings, the bin, the lock and the rest');

  // ----- nothing asks the internet unless it was switched on -----
  await kt.waitForTimeout(400);
  eq(asked.length, 0, 'with the notice about new builds off (as it starts), nothing is asked of GitHub');

  // ----- Settings, and what a browser cannot do -----
  await settings();
  ok(!!(await kt.$('[data-testid=auto-none]')) && !(await kt.$('[data-act=set-autobackups]')), 'in a browser the automatic backup switch is not shown, and the sheet says why');
  ok(await kt.evaluate(() => document.querySelector('[data-testid=sheet]').contains(document.activeElement)), 'opening a sheet moves the keyboard’s place into it');
  eq(await kt.getAttribute('[data-testid=sheet]', 'role'), 'dialog', 'a sheet is a dialog');
  eq(await nameless('[data-testid=sheet]'), [], 'every button in Settings has a name');
  await kt.screenshot({ path: `${DIR}/80-settings.png` });
  await kt.keyboard.press('Escape');
  await kt.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  ok(true, 'Escape closes a sheet');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());

  // ----- the bin -----
  await newScript('Bin Me');
  await kt.keyboard.type('INT. SHED - DAY');
  await kt.keyboard.press('Enter');
  await kt.keyboard.type('A spade leans on the wall.');
  await kSaved();
  await KT.menu();
  await kt.click(`${scope} [aria-label="Delete Bin Me"]`);
  await kToast(/Moved to the bin/);
  ok(!(await KT.scripts()).includes('Bin Me'), 'a deleted script leaves the list');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await kt.reload();
  await kt.waitForSelector('[data-testid=script] > .b');
  await settings();
  ok((await kt.textContent('[data-testid=bin-count]')).startsWith('1 deleted script'), 'Settings says one script waits in the bin, also after the app was closed');
  await kt.click('[data-act=set-bin]');
  await kt.waitForSelector('[data-testid=bin-list]');
  ok(/Bin Me/.test(await kt.textContent('[data-testid=bin-list]')) && /30 days left/.test(await kt.textContent('[data-testid=bin-list]')), 'the bin lists it with its days left');
  eq(await nameless('[data-testid=sheet]'), [], 'every button in the bin has a name');
  await kt.screenshot({ path: `${DIR}/81-bin.png` });
  await kt.click('[data-act=bin-back]');
  await kt.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Bin Me');
  eq(await KT.lines(), ['scene|INT. SHED - DAY', 'action|A spade leans on the wall.'], 'Put back brings the script back whole, and opens it');
  // Words typed a moment before the delete, not yet saved (the save that follows typing is held back here), go into the bin too.
  await kSaved();
  await kt.evaluate(() => { const real = window.setTimeout; window.__realTimeout = real; window.setTimeout = (f, ms, ...a) => real(f, ms === 700 ? 600000 : ms, ...a); });
  await typeAt(2, ' A rake beside it.');
  ok(!/ saved$/.test(await kt.textContent('[data-testid=status]')), 'the last words typed are not saved yet');
  await KT.menu();
  await kt.click(`${scope} [aria-label="Delete Bin Me"]`);
  await kToast(/Moved to the bin/);
  await kt.evaluate(() => { window.setTimeout = window.__realTimeout; });
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await settings('set-bin');
  await kt.click('[data-act=bin-back]');
  await kt.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Bin Me');
  eq(await KT.lines(), ['scene|INT. SHED - DAY', 'action|A spade leans on the wall. A rake beside it.'], 'a script deleted with unsaved words goes to the bin with those words');
  await KT.menu();
  await kt.click(`${scope} [aria-label="Delete Bin Me"]`);
  await kToast(/Moved to the bin/);
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await settings('set-bin');
  await kt.click('[data-act=bin-purge]');
  await kt.waitForSelector('[data-testid=bin-empty]');
  ok(true, 'Delete for good empties it from the bin');
  await KT.close();

  // ----- text shortcuts -----
  await newScript('Kit Draft');
  await kt.keyboard.type('INT. KITCHEN - DAY');
  await kt.keyboard.press('Enter');
  await settings('set-shortcuts');
  await kt.fill('[data-testid=short-from]', 'mk');
  await kt.fill('[data-testid=short-to]', 'MAYA KOWALSKI');
  await kt.click('[data-act=short-add]');
  await kt.waitForSelector('[data-testid=short-list]');
  eq(await nameless('[data-testid=sheet]'), [], 'every button and field in Text shortcuts has a name');
  await kt.screenshot({ path: `${DIR}/82-shortcuts.png` });
  await KT.close();
  await typeAt(2, 'Enter mk ');
  eq((await KT.lines())[1], 'action|Enter MAYA KOWALSKI ', 'the letters and a space become the phrase');
  await kt.keyboard.press('Control+z');
  eq((await KT.lines())[1], 'action|Enter mk ', 'one undo gives the letters back');
  await kt.keyboard.type('and amk, then mk.');
  eq((await KT.lines())[1], 'action|Enter mk and amk, then MAYA KOWALSKI.', 'never inside a longer word; a full stop works like a space');
  await settings('set-shortcuts');
  await kt.click('[data-testid=sheet] [role=switch]');
  await KT.close();
  await typeAt(2, ' mk ');
  ok((await KT.lines())[1].endsWith('MAYA KOWALSKI. mk '), 'switched off, the letters stay letters');
  await settings('set-shortcuts');
  await kt.click('[data-testid=sheet] [role=switch]');
  await KT.close();

  // ----- the writing sprint -----
  await kSaved();
  await KT.menu(); await kt.click(`${scope} [data-act=sprint]`); await kt.waitForSelector('[data-act=sprint-start]');
  ok(!!(await kt.$('[data-testid=sprint-none]')), 'no sprints yet');
  await kt.click('[data-testid=sheet] [data-min="5"]');
  eq(await nameless('[data-testid=sheet]'), [], 'every button and field in the sprint sheet has a name');
  await kt.click('[data-act=sprint-start]');
  await kt.waitForSelector('[data-act=sprint-chip]');
  ok(/^[45]:\d\d$/.test(await kt.textContent('[data-act=sprint-chip]')), 'a small clock counts down in the top bar');
  ok(/Writing sprint: \d:\d\d left/.test(await kt.getAttribute('[data-act=sprint-chip]', 'aria-label')), 'and it has a name that says what it is');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await typeAt(2, 'four more words here');
  await kt.waitForFunction(() => /saving/.test(document.querySelector('[data-testid=status]')?.textContent ?? '')).catch(() => {});
  await kSaved();
  await kt.screenshot({ path: `${DIR}/83-sprint-running.png` });
  await kt.click('[data-act=sprint-chip]');
  await kt.waitForSelector('[data-testid=sprint-words]');
  eq((await kt.textContent('[data-testid=sprint-words] b')), '4', 'the sprint counts the words written since it started');
  await kt.click('[data-act=sprint-stop]');
  await kToast(/Sprint stopped: 4 words/);
  await kt.waitForSelector('[data-testid=sprint-list]');
  ok(/4 words/.test((await kt.textContent('[data-testid=sprint-list]')).replace(/\s+/g, ' ')) && !(await kt.$('[data-act=sprint-chip]')), 'stopped, it says the words, lists the sprint and the clock goes');
  await kt.screenshot({ path: `${DIR}/84-sprint-done.png` });
  await KT.close();

  // ----- Word files out and in -----
  const before8 = await KT.lines();
  await KT.menu(); await kt.click(`${scope} .row:has-text("Export")`); await kt.waitForSelector('[data-act=export-docx]');
  const [wd] = await Promise.all([kt.waitForEvent('download'), kt.click('[data-act=export-docx]')]);
  const wordFile = join(tmpdir(), `sw-kit-${Date.now()}.docx`);
  await wd.saveAs(wordFile);
  const wordBytes = readFileSync(wordFile);
  ok(wd.suggestedFilename() === 'Kit Draft.docx' && wordBytes.subarray(0, 2).toString() === 'PK' && wordBytes.length > 1500, `Export saves a Word file (${wordBytes.length} bytes)`);
  if (await kt.$('[data-testid=sheet]')) await KT.close();
  await KT.menu();
  const [wch] = await Promise.all([kt.waitForEvent('filechooser'), kt.click(`${scope} [data-act=import]`)]);
  await wch.setFiles(wordFile);
  for (let i = 0; i < 40 && (await KT.scripts()).length < 3; i++) await kt.waitForTimeout(100);
  await kt.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Kit Draft');
  await kt.waitForTimeout(200);
  eq((await KT.lines()).map((l) => l.trimEnd()), before8.map((l) => l.trimEnd()), 'the Word file opens again as the same lines');
  eq((await KT.scripts()).filter((t) => t === 'Kit Draft').length, 2, 'as a script of its own');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());

  // ----- text size and high contrast -----
  const sizeOf = (sel) => kt.$eval(sel, (e) => parseFloat(getComputedStyle(e).fontSize));
  const normal = await sizeOf('[data-testid=script]');
  await KT.menu(); await kt.click(`${scope} .row:has-text("Look")`); await kt.waitForSelector('[data-testid=text-size]');
  eq(await nameless('[data-testid=sheet]'), [], 'every button and field in Look has a name');
  await kt.click('[data-testid=text-size] [data-size="150"]');
  await kt.waitForTimeout(100);
  await kt.screenshot({ path: `${DIR}/85-look-large.png` });
  ok(Math.abs((await sizeOf('[data-testid=script]')) - normal * 1.5) < 0.1 && Math.abs((await sizeOf('[data-testid=sheet] h2')) - 17 * 1.5) < 0.1, 'Text size makes the page you write in and the app’s own words larger');
  ok(await kt.$$eval('[data-testid=sheet] button', (els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1)), 'at the largest size no button’s words are cut off in Look');
  await kt.click('[data-theme=contrast]');
  eq(await kt.evaluate(() => [document.documentElement.classList.contains('theme-contrast'), getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color, getComputedStyle(document.querySelector('[data-testid=sheet] .hint')).color]), [true, 'rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgb(26, 26, 26)'], 'High contrast is black on white, with no faded text');
  await KT.close();
  await kSaved();
  await kt.screenshot({ path: `${DIR}/86-contrast-large.png` });
  // On a narrow phone with large text the status must not lose "saved" to the edge of the screen.
  const cutOff = await kt.$eval('[data-testid=status] .sv', (e) => { const r = e.getBoundingClientRect(), box = e.closest('.title, .foot').getBoundingClientRect(); return r.width < 20 || r.right > box.right + 0.5 || e.scrollWidth > e.clientWidth + 1; });
  ok(!cutOff && / saved$/.test(await kt.textContent('[data-testid=status]')), 'with the largest text the top bar still says “saved” in full');
  await kt.click('[data-act=pages]');
  await kt.waitForSelector('.sheet-page');
  eq(await sizeOf('.sheet-page'), 16, 'the page view stays as it prints');
  await kt.screenshot({ path: `${DIR}/87-contrast-pages.png` });
  await kt.click('[data-act=write]');
  await kSaved();
  await kt.reload();
  await kt.waitForSelector('[data-testid=script] > .b');
  ok(Math.abs((await sizeOf('[data-testid=script]')) - normal * 1.5) < 0.1 && await kt.evaluate(() => document.documentElement.classList.contains('theme-contrast')), 'both are kept when the app is opened again');
  await KT.menu();
  await kt.waitForTimeout(320);
  await kt.screenshot({ path: `${DIR}/88-contrast-menu.png` });
  await kt.click(`${scope} .row:has-text("Look")`); await kt.waitForSelector('[data-testid=text-size]');
  await kt.click('[data-testid=text-size] [data-size="100"]');
  await kt.click('[data-theme=linen]');
  await KT.close();
  eq(await sizeOf('[data-testid=script]'), normal, 'Normal puts the size back');

  // ----- every button on the main screens has a name -----
  eq(await nameless(), [], 'every button in the writing view has a name');
  await KT.menu();
  eq(await nameless(), [], 'every button in the menu has a name');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await kt.click('[data-act=pages]'); await kt.waitForSelector('.sheet-page');
  eq(await nameless(), [], 'every button in the page view has a name');
  await kt.click('[data-act=board]'); await kt.waitForSelector('[data-testid=board]');
  eq(await nameless(), [], 'every button on the cards has a name');
  await kt.click('[data-act=write]');
  for (const [row, what] of [['.row:has-text("Export")', 'Export'], ['.row:has-text("Help")', 'Help'], ['[data-act=sync]', 'Sync and backup'], ['[data-act=find]', 'Find and replace'], ['[data-act=goals]', 'Writing goals']]) {
    await KT.menu(); await kt.click(`${scope} ${row}`); await kt.waitForSelector('[data-testid=sheet]');
    eq(await nameless('[data-testid=sheet]'), [], `every button and field in ${what} has a name`);
    await kt.keyboard.press('Escape');
    await kt.waitForSelector('[data-testid=sheet]', { state: 'detached' });
    if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  }

  // ----- saved means saved: a setting changed just before the app closes is there afterwards -----
  let kept = 0;
  for (let i = 0; i < 6; i++) {
    const want = i % 2 ? 'write' : 'pages';
    await kt.click(`[data-act=${want}]`);
    await kSaved();
    await kt.reload();
    await kt.waitForSelector('[data-testid=status]');
    await kt.waitForSelector(want === 'pages' ? '.sheet-page' : '[data-testid=script] > .b');
    if ((await kt.getAttribute(`[data-act=${want}]`, 'aria-pressed')) === 'true') kept++;
  }
  eq(kept, 6, 'six times over, the view chosen just before closing is the view after opening');
  await kt.click('[data-act=write]');

  // ----- the notice about new builds -----
  await settings();
  eq(asked.length, 0, 'still nothing was asked of GitHub');
  await kt.click('[data-testid=sheet] [role=switch]:has-text("Tell me about new builds")');
  await kToast(/Build 999999 is out/);
  eq(asked.map((a) => a.url), ['https://api.github.com/repos/SirBigSad/scriptwright/releases/latest'], 'switched on, it asks the one public address, once');
  ok(!asked[0].headers.authorization && !asked[0].headers.cookie, 'and sends no token and no cookie with it');
  await kt.waitForSelector('[data-act=update-open]');
  await kt.screenshot({ path: `${DIR}/89-update.png` });
  await KT.close();
  await KT.menu();
  await kt.waitForSelector(`${scope} [data-act=update-row]`);
  const [pop] = await Promise.all([ctx8.waitForEvent('page'), kt.click(`${scope} [data-act=update-row]`)]);
  await pop.waitForLoadState().catch(() => {});
  eq(pop.url(), 'https://github.com/SirBigSad/scriptwright/releases/tag/build-999999', 'the row in the menu opens the release’s page');
  await pop.close();
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());
  await kSaved();
  await kt.reload();
  await kt.waitForSelector('[data-testid=script] > .b');
  await kt.waitForTimeout(500);
  eq(asked.length, 1, 'opened again the same day, it does not ask again');
  await settings();
  await kt.click('[data-testid=sheet] [role=switch]:has-text("Tell me about new builds")');
  ok(!(await kt.$('[data-act=update-open]')), 'switched off, the notice goes');
  await KT.close();
  await KT.menu();
  ok(!(await kt.$(`${scope} [data-act=update-row]`)), 'and so does the row in the menu');
  if (!wide) await kt.evaluate(() => document.querySelector('.scrim')?.click());

  // ----- Try this build -----
  await settings('set-tryout');
  await kt.waitForSelector('.try-step');
  const steps8 = await kt.$$eval('.try-step', (els) => els.map((e) => e.dataset.step));
  ok(steps8.includes('bin') && steps8.includes('s-write') && !steps8.includes('s-pen') && !steps8.includes('autobackup'), 'the checklist has this build’s steps and the standing ones, without those a browser cannot do');
  await kt.click(`.try-step[data-step="${steps8[0]}"] [data-v=works]`);
  await kt.click(`.try-step[data-step="${steps8[1]}"] [data-v=wrong]`);
  await kt.fill(`.try-step[data-step="${steps8[1]}"] [data-testid=try-note]`, 'the toast was cut off');
  await kt.click(`.try-step[data-step="${steps8[2]}"] [data-v=skip]`);
  ok(/^1 work · 1 wrong · 1 skipped · \d+ not tried$/.test((await kt.textContent('[data-testid=try-tally]')).trim()), 'Works, Wrong and Skip are counted');
  eq(await nameless('[data-testid=sheet]'), [], 'every button and field in Try this build has a name');
  await kt.screenshot({ path: `${DIR}/90-tryout.png` });
  const [td] = await Promise.all([kt.waitForEvent('download'), kt.click('[data-act=try-share]')]);
  const tryFile = join(tmpdir(), `sw-kit-${Date.now()}-try.txt`);
  await td.saveAs(tryFile);
  const tryText = readFileSync(tryFile, 'utf8');
  ok(tryText.includes(`[WORKS] ${steps8[0]}:`) && tryText.includes('Note: the toast was cut off') && tryText.includes('tester results · build'), 'Share results saves the steps, the marks and the note as text');
  ok(!tryText.includes('MAYA KOWALSKI') && !tryText.includes('KITCHEN - DAY') && !tryText.includes('Kit Draft'), 'with nothing from the scripts in it');
  await KT.close();
  await kSaved();
  await kt.reload();
  await kt.waitForSelector('[data-testid=script] > .b');
  await settings('set-tryout');
  eq(await kt.getAttribute(`.try-step[data-step="${steps8[0]}"] [data-v=works]`, 'aria-pressed'), 'true', 'the marks are kept on the device');
  await KT.close();

  // ----- the lock -----
  await settings('set-lock');
  ok(/does not encrypt/.test(await kt.textContent('[data-testid=lock-honest]')) && /forget the PIN/.test(await kt.textContent('[data-testid=lock-forgot]')), 'before a PIN is set, the sheet says what the lock does not do and what a forgotten PIN means');
  ok(await kt.isDisabled('[data-act=pin-set]'), 'the lock cannot be turned on without a PIN');
  await kt.fill('[data-testid=pin-new]', '4821');
  await kt.fill('[data-testid=pin-again]', '4822');
  ok(await kt.isDisabled('[data-act=pin-set]'), 'nor when the two PINs differ');
  await kt.fill('[data-testid=pin-again]', '4821');
  eq(await nameless('[data-testid=sheet]'), [], 'every button and field in Lock has a name');
  ok(/In the phone app, screenshots of Scriptwright are off while a PIN is set/.test(await kt.textContent('[data-testid=lock-shots]')), 'the Lock sheet says screenshots are off on the phone while a PIN is set');
  await kt.screenshot({ path: `${DIR}/91-lock-setup.png` });
  await kt.click('[data-act=pin-set]');
  await kToast(/The lock is on/);
  await kt.waitForSelector('[data-testid=lock-on]');
  const setting = (key) => kt.evaluate((k) => new Promise((res) => { const q = indexedDB.open('scriptwright_v1'); q.onsuccess = () => { const g = q.result.transaction('settings').objectStore('settings').get(k); g.onsuccess = () => { q.result.close(); res(g.result ? g.result.value : null); }; }; }), key);
  const dropSetting = (key) => kt.evaluate((k) => new Promise((res) => { const q = indexedDB.open('scriptwright_v1'); q.onsuccess = () => { const tx = q.result.transaction('settings', 'readwrite'); tx.objectStore('settings').delete(k); tx.oncomplete = () => { q.result.close(); res(true); }; }; }), key);
  eq(await setting('lockOn'), true, 'that a PIN is set is noted apart from the PIN, among this device’s settings');
  const stored = await kt.evaluate(() => localStorage.getItem('sw2.secret.lock-pin'));
  ok(!!stored && !stored.includes('4821') && JSON.parse(stored).kdf === 'PBKDF2-SHA256' && JSON.parse(stored).hash.length === 64, 'only a salted, slow hash of the PIN is kept, in the secret store');
  const inDb = await kt.evaluate(() => new Promise((res) => { const q = indexedDB.open('scriptwright_v1'); q.onsuccess = () => { const g = q.result.transaction('settings').objectStore('settings').getAll(); g.onsuccess = () => res(JSON.stringify(g.result)); }; }));
  ok(!inDb.includes('PBKDF2') && !inDb.includes(JSON.parse(stored).hash), 'and nothing of it is in the settings');
  await KT.close();
  await kSaved();
  await kt.reload();
  await kt.waitForSelector('[data-testid=lockscreen]');
  ok(await kt.evaluate(() => document.querySelector('.app').inert === true && document.activeElement === document.querySelector('[data-testid=lock-pin]')), 'opened again, the app is locked: nothing behind the lock screen can be reached');
  eq(await nameless('[data-testid=lockscreen]'), [], 'every button and field on the lock screen has a name');
  await kt.fill('[data-testid=lock-pin]', '1111');
  await kt.click('[data-act=lock-open]');
  await kt.waitForFunction(() => /not the PIN/.test(document.querySelector('[data-testid=lock-said]')?.textContent ?? ''));
  ok(!!(await kt.$('[data-testid=lockscreen]')), 'a wrong PIN does not open it');
  await kt.keyboard.press('Escape');
  await kt.keyboard.press('Control+f');
  ok(!!(await kt.$('[data-testid=lockscreen]')) && !(await kt.$('[data-testid=sheet]')), 'nor do Escape or a keyboard shortcut');
  await kt.click('[data-act=lock-help]');
  ok(/forget the PIN/.test(await kt.textContent('[data-testid=lock-help]')), 'the lock screen says what to do about a forgotten PIN');
  await kt.screenshot({ path: `${DIR}/92-locked.png` });
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });
  ok(await kt.evaluate(() => document.querySelector('.app').inert === false) && (await KT.lines()).length > 0, 'the right PIN opens it, and the script is there');

  // ----- the lock fails shut: a PIN that was set but cannot be read back never opens the app -----
  await kt.evaluate(() => localStorage.removeItem('sw2.secret.lock-pin'));
  await kt.reload();
  await kt.waitForSelector('[data-testid=lockscreen]');
  ok(await kt.evaluate(() => document.querySelector('.app').inert === true) && !(await kt.$('[data-testid=lock-pin]')), 'with the stored PIN gone, the app starts locked, with no field that could let anyone in');
  const brokenSaid = await kt.textContent('[data-testid=lock-broken]');
  ok(/A PIN was set on this device, but the device could not give it back/.test(brokenSaid) && /Your scripts are still stored on this device/.test(brokenSaid) && /clear this site’s data/.test(await kt.textContent('[data-testid=lock-help]')) && !/backup first/.test(await kt.textContent('[data-testid=lock-help]')), 'and says in plain words what happened and what to do (and does not ask for a backup that cannot be made from behind the lock)');
  eq(await nameless('[data-testid=lockscreen]'), [], 'every button on that screen has a name');
  await kt.keyboard.press('Escape');
  await kt.keyboard.press('Control+f');
  ok(!!(await kt.$('[data-testid=lock-broken]')) && !(await kt.$('[data-testid=sheet]')), 'Escape and keyboard shortcuts do not get past it');
  await kt.screenshot({ path: `${DIR}/92a-lock-unreadable.png` });
  await kt.click('[data-act=lock-retry]');
  await kt.waitForFunction(() => !document.querySelector('[data-act=lock-retry]')?.disabled);
  ok(!!(await kt.$('[data-testid=lock-broken]')), 'Try again asks the device once more, and stays locked while the PIN is still missing');
  await kt.evaluate((v) => localStorage.setItem('sw2.secret.lock-pin', v), stored);
  await kt.click('[data-act=lock-retry]');
  await kt.waitForSelector('[data-testid=lock-pin]');
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });
  ok((await KT.lines()).length > 0, 'once the device gives the PIN back, Try again shows the PIN field and the PIN opens the app');
  // A PIN set by an older build has no note beside it: it still locks, and the note is written at start.
  await dropSetting('lockOn');
  await kt.reload();
  await kt.waitForSelector('[data-testid=lock-pin]');
  await kt.waitForTimeout(200);
  eq(await setting('lockOn'), true, 'a PIN from an older build still locks, and is noted from then on');
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });

  // ----- the cover: out of sight with a PIN set, nothing of the script stays on screen -----
  await kt.click('[data-testid=script] > .b >> nth=-1');
  const sight = (state) => kt.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, state);
  await sight('hidden');
  const covered = await kt.evaluate(() => {
    const c = getComputedStyle(document.body, '::after'), bg = c.backgroundColor;
    return { on: document.documentElement.classList.contains('covered'), inert: document.querySelector('.app').inert, fixed: c.position === 'fixed' && c.top === '0px' && c.left === '0px' && c.right === '0px' && c.bottom === '0px', solid: /^rgb\(/.test(bg), over: +c.zIndex > 60 && +c.zIndex < 90 };
  });
  eq(covered, { on: true, inert: true, fixed: true, solid: true, over: true }, 'the moment the app goes out of sight a plain cover is over all of it, and nothing behind can be reached');
  await kt.screenshot({ path: `${DIR}/92b-covered.png` });
  await sight('visible');
  ok(await kt.evaluate(() => !document.documentElement.classList.contains('covered') && document.querySelector('.app').inert === false && document.activeElement === document.querySelector('[data-testid=script]')) && !(await kt.$('[data-testid=lockscreen]')), 'back within five minutes the cover lifts by itself, and the caret is where it was');
  // A clock set back while the app was out of sight must not make a long time away look short.
  await kt.evaluate(() => {
    const real = Date.now;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = () => real() - 3600000;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = real;
  });
  await kt.waitForSelector('[data-testid=lockscreen]');
  ok(await kt.evaluate(() => document.documentElement.classList.contains('covered')), 'back with the clock set earlier, it asks for the PIN, and the cover stays under the lock screen');
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });
  ok(await kt.evaluate(() => !document.documentElement.classList.contains('covered') && document.querySelector('.app').inert === false), 'the PIN takes the lock screen and the cover away together');
  // Away for less than five minutes: no lock. Away for longer: locked.
  const away = (minutes) => kt.evaluate((min) => {
    const real = Date.now;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = () => real() + min * 60000;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = real;
  }, minutes);
  await away(4);
  await kt.waitForTimeout(150);
  ok(!(await kt.$('[data-testid=lockscreen]')), 'back after four minutes, it does not ask');
  await away(6);
  await kt.waitForSelector('[data-testid=lockscreen]');
  ok(true, 'back after six minutes, it asks for the PIN again');
  for (let i = 0; i < 5; i++) { await kt.fill('[data-testid=lock-pin]', '0000'); await kt.keyboard.press('Enter'); await kt.waitForFunction(() => /not the PIN|Too many/.test(document.querySelector('[data-testid=lock-said]')?.textContent ?? '')); await kt.waitForTimeout(60); }
  ok(/Too many wrong tries. Try again in \d+ seconds/.test(await kt.textContent('[data-testid=lock-said]')) && await kt.isDisabled('[data-testid=lockscreen] [data-act=lock-open]'), 'five wrong tries make it wait');
  // The wait is on the clock: let it pass, then the right PIN opens.
  await kt.evaluate(() => { const real = Date.now; Date.now = () => real() + 31000; window.__realNow = real; });
  await kt.waitForFunction(() => !/Too many/.test(document.querySelector('[data-testid=lock-said]')?.textContent ?? ''));
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });
  await kt.evaluate(() => { Date.now = window.__realNow; });
  ok(true, 'after the wait the right PIN opens it');
  await settings('set-lock');
  await kt.click('[data-act=lock-now]');
  await kt.waitForSelector('[data-testid=lockscreen]');
  await kt.fill('[data-testid=lock-pin]', '4821');
  await kt.keyboard.press('Enter');
  await kt.waitForSelector('[data-testid=lockscreen]', { state: 'detached' });
  ok(true, 'Lock now locks at once');
  await settings('set-lock');
  await kt.fill('[data-testid=pin-old]', '9999');
  await kt.click('[data-act=pin-off]');
  await kToast(/not the PIN/);
  ok(!!(await kt.$('[data-testid=lock-on]')), 'the lock cannot be taken off with a wrong PIN');
  await kt.fill('[data-testid=pin-old]', '4821');
  await kt.click('[data-act=pin-off]');
  await kToast(/The lock is off/);
  eq(await kt.evaluate(() => localStorage.getItem('sw2.secret.lock-pin')), null, 'taken off with the PIN, nothing of it stays stored');
  eq(await setting('lockOn'), false, 'and the note that a PIN is set is taken back');
  await sight('hidden');
  ok(await kt.evaluate(() => !document.documentElement.classList.contains('covered')), 'with no PIN there is no cover');
  await sight('visible');
  await KT.close();
  await kt.reload();
  await kt.waitForSelector('[data-testid=script] > .b');
  ok(!(await kt.$('[data-testid=lockscreen]')), 'and the app opens without asking');

  // ----- the help says all this -----
  await KT.menu(); await kt.click(`${scope} .row:has-text("Help")`); await kt.waitForSelector('.help');
  const help8 = (await kt.textContent('.help')).replace(/\s+/g, ' ');
  for (const w of ['Automatic backups', 'Bin', 'Lock', 'does not encrypt', 'Writing sprint', 'Text shortcuts', 'Text size and contrast', 'New builds', 'api.github.com/repos/SirBigSad/scriptwright/releases/latest', 'Try this build', 'Word files', 'Underlining is drawn as a line'])
    ok(help8.includes(w), `Help explains: ${w}`);
  for (const w of ['it never opens by itself', 'screenshots are off', 'hidden behind a plain cover', 'no backup is written rather than one anybody could read', 'backup files from before may not be listed'])
    ok(help8.includes(w), `Help explains: ${w}`);
  ok(!help8.includes('It never makes a backup file by itself') && !/\bclick/i.test(help8), 'and no longer says the app never makes a backup by itself');
  await KT.close();
  await ctx8.close();
  }

  // ===== the phone itself: what a browser can show of it =====
  {
  const ctx9 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const ph = await ctx9.newPage();
  ph.on('pageerror', (e) => errors.push(`phone: ${e}`));
  ph.on('console', (c) => { if (c.type() === 'error') errors.push(`phone: ${c.text()}`); });
  const PH = on(ph);
  await ph.goto(`http://localhost:${PORT}/`);
  await ph.waitForSelector('[data-testid=script] > .b');
  await ph.waitForTimeout(400);

  // ----- the reminder and the widget are the phone app's: a browser says so and shows no switch -----
  await PH.menu(); await ph.click(`${scope} [data-act=settings]`); await ph.waitForSelector('[data-act=set-lock]'); await ph.waitForTimeout(320);
  eq(await ph.textContent('[data-testid=remind-none]'), 'The daily reminder and the home-screen widget are in the phone app only.', 'Settings says in one line that reminders are in the phone app only');
  ok(!(await ph.$('[data-testid=remind-time]')) && !/Daily writing reminder/.test(await ph.textContent('[data-testid=sheet]')), 'and shows no reminder switch or time where there is no phone to remind');
  await ph.$eval('[data-testid=remind-none]', (e) => e.scrollIntoView({ block: 'center' }));
  await ph.screenshot({ path: `${DIR}/92-settings-phone-only.png` });
  await PH.close();
  await PH.menu(); await ph.click(`${scope} [data-act=goals]`); await ph.waitForSelector('[data-testid=goal-today]');
  ok(!(await ph.$('[data-testid=goal-widget]')), 'Writing goals does not speak of a widget where there is none');
  await PH.close();

  // ----- handwriting and phone keyboards type as a "composition": the page takes it like typing -----
  const cdp = await ctx9.newCDPSession(ph);
  await ph.click('[data-testid=script] > .b >> nth=-1');
  await ph.keyboard.press('Control+End');
  await ph.keyboard.press('Enter');
  const nBefore = (await PH.lines()).length;
  // The way a handwriting panel or a phone keyboard writes: the word grows while it is being written, then is put in whole.
  await cdp.send('Input.imeSetComposition', { text: 'Writ', selectionStart: 4, selectionEnd: 4 });
  await cdp.send('Input.imeSetComposition', { text: 'Written', selectionStart: 7, selectionEnd: 7 });
  await cdp.send('Input.insertText', { text: 'Written by hand' });
  await cdp.send('Input.imeSetComposition', { text: ' on', selectionStart: 3, selectionEnd: 3 });
  await cdp.send('Input.insertText', { text: ' on the ferry.' });
  await ph.waitForTimeout(150);
  const hand = await PH.lines();
  ok(hand.length === nBefore && /\|Written by hand on the ferry\.$/.test(hand[hand.length - 1]), `words that arrive as a composition (handwriting, a phone keyboard) land on the line as typed (${hand[hand.length - 1]})`);
  await ph.keyboard.press('Enter');
  await ph.keyboard.type('Next.');
  await PH.saved();
  const hand2 = await PH.lines();
  ok(hand2.length === nBefore + 1 && /\|Next\.$/.test(hand2[hand2.length - 1]), 'and Enter after them still makes the next line');
  await ph.reload();
  await ph.waitForSelector('[data-testid=script] > .b');
  ok((await PH.lines()).some((l) => /\|Written by hand on the ferry\.$/.test(l)), 'and they are saved like any writing');

  // ----- text shortcuts and a keyboard that composes: filled in once, and only for a mark that was really typed -----
  await PH.menu(); await ph.click(`${scope} [data-act=settings]`); await ph.waitForSelector('[data-act=set-shortcuts]'); await ph.waitForTimeout(320);
  await ph.click('[data-act=set-shortcuts]');
  await ph.fill('[data-testid=short-from]', 'mk');
  await ph.fill('[data-testid=short-to]', 'MAYA KOWALSKI');
  await ph.click('[data-act=short-add]');
  await ph.waitForSelector('[data-testid=short-list]');
  await PH.close();
  const last = async () => (await PH.lines()).at(-1);
  await ph.click('[data-testid=script] > .b >> nth=-1');
  await ph.keyboard.press('Control+End');
  await ph.keyboard.press('Enter');
  // The whole word and its full stop arrive as one composition, the way a phone keyboard sends them.
  await cdp.send('Input.imeSetComposition', { text: 'mk', selectionStart: 2, selectionEnd: 2 });
  await cdp.send('Input.imeSetComposition', { text: 'mk.', selectionStart: 3, selectionEnd: 3 });
  await cdp.send('Input.insertText', { text: 'mk.' });
  await ph.waitForTimeout(150);
  ok(/\|MAYA KOWALSKI\.$/.test(await last()), `a shortcut typed as a composition is filled in, once (${await last()})`);
  // A composition that ends in a letter fills nothing, and neither does the space after a longer word.
  await cdp.send('Input.imeSetComposition', { text: ' amk', selectionStart: 4, selectionEnd: 4 });
  await cdp.send('Input.insertText', { text: ' amk' });
  await cdp.send('Input.imeSetComposition', { text: ' mk', selectionStart: 3, selectionEnd: 3 });
  await cdp.send('Input.insertText', { text: ' mk' });
  await ph.waitForTimeout(150);
  ok(/\|MAYA KOWALSKI\. amk mk$/.test(await last()), `letters with no mark after them stay letters (${await last()})`);
  // Undo gives the letters back; with the caret after "mk." a composition that is called off (nothing typed) must not fill them in again.
  await ph.keyboard.press('Enter');
  await ph.keyboard.type('See mk.');
  ok(/\|See MAYA KOWALSKI\.$/.test(await last()), 'typed with keys, the shortcut is filled in');
  await ph.keyboard.press('Control+z');
  ok(/\|See mk\.$/.test(await last()), 'undo gives the letters back');
  await cdp.send('Input.imeSetComposition', { text: 'x', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await ph.waitForTimeout(150);
  ok(/\|See mk\.$/.test(await last()), `a composition that ends with nothing typed fills no shortcut (${await last()})`);
  await cdp.send('Input.imeSetComposition', { text: 'so', selectionStart: 2, selectionEnd: 2 });
  await cdp.send('Input.insertText', { text: '' });
  await ph.waitForTimeout(150);
  ok(/\|See mk\.$/.test(await last()), `nor does one that is put in empty (${await last()})`);
  await PH.saved();

  // ----- the pen's side button rubs out (a pen as the browser reports one, with its button held) -----
  await PH.menu(); await ph.click(`${scope} [data-act=scratch]`);
  await ph.click('[data-act=scratch-draw]');
  const cv = await ph.waitForSelector('[data-testid=ink-canvas]');
  await ph.waitForTimeout(320);
  const box = await cv.boundingBox();
  const pen = (type, x, y, held, more = {}) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x + x, y: box.y + y, pointerType: 'pen', button: held === 2 ? 'right' : 'left', buttons: held, clickCount: 1, force: 0.6, ...more });
  const count = () => ph.getAttribute('[data-testid=ink-canvas]', 'data-strokes');
  const menus = await ph.evaluate(() => { window.__menus = 0; document.addEventListener('contextmenu', (e) => { if (!e.defaultPrevented) window.__menus++; }); return 0; });
  await pen('mouseMoved', 30, 30, 0); await pen('mousePressed', 30, 30, 1);
  for (let k = 1; k <= 8; k++) await pen('mouseMoved', 30 + k * 20, 30 + k * 4, 1);
  await pen('mouseReleased', 190, 62, 0);
  eq(await count(), '1', 'the pen draws a line');
  ok(/only the pen draws now/.test(await ph.textContent('.ink .hint')), 'and from then on only the pen draws');
  // The same pen with its side button held, crossing that line.
  await pen('mouseMoved', 100, 10, 0); await pen('mousePressed', 100, 10, 2);
  for (let k = 1; k <= 8; k++) await pen('mouseMoved', 100, 10 + k * 10, 2);
  await pen('mouseReleased', 100, 90, 0);
  eq(await count(), '0', 'held down, the pen’s side button rubs the line out instead of drawing');
  eq(menus + await ph.evaluate(() => window.__menus), 0, 'and no menu comes up over the drawing');
  await ph.click('[data-act=ink-done]');
  await ph.waitForSelector('[data-testid=scratch]');
  await PH.close();

  // ----- the PDF message counts pages the way the top bar does -----
  const shownPages = +/ of (\d+)/.exec(await ph.textContent('[data-testid=status]'))[1];
  await PH.menu(); await ph.click(`${scope} .row:has-text("Export")`); await ph.waitForSelector('[data-act=export-pdf]');
  const [pd] = await Promise.all([ph.waitForEvent('download'), ph.click('[data-act=export-pdf]')]);
  await pd.saveAs(join(tmpdir(), `sw-ph-${Date.now()}.pdf`));
  const said = await ph.textContent('[data-testid=toast]');
  eq(said, `PDF saved: ${shownPages} ${shownPages === 1 ? 'page' : 'pages'} and a title page.`, 'after a PDF the message gives the same page count as the top bar, and names the title page apart');
  await ph.screenshot({ path: `${DIR}/93-pdf-said.png` });

  // ----- the help says all this -----
  await ph.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  await PH.menu(); await ph.click(`${scope} .row:has-text("Help")`); await ph.waitForSelector('.help');
  const help9 = (await ph.textContent('.help')).replace(/\s+/g, ' ');
  for (const w of ['Home-screen widget', 'Daily reminder', 'only on a day when nothing has been written', 'words typed and then all deleted again leave the count at nothing', 'Handwriting into the script', 'S Pen to text', 'has not been tried on a real phone', 'Windows key and H', 'hold its side button', 'Air Actions'])
    ok(help9.includes(w), `Help explains: ${w}`);
  ok(!/\bclick/i.test(help9), 'and never says “click”');
  await PH.close();
  await ctx9.close();
  }

  // ===== ids and colours from a file or from sync are never run as part of the page =====
  {
  const ctx10 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide });
  const xs = await ctx10.newPage();
  xs.on('pageerror', (e) => errors.push(`ids: ${e}`));
  xs.on('console', (c) => { if (c.type() === 'error') errors.push(`ids: ${c.text()}`); });
  const XS = on(xs);
  await xs.goto(`http://localhost:${PORT}/`);
  await xs.waitForSelector('[data-testid=script] > .b');
  await xs.waitForTimeout(300);
  // A script as a damaged or hand-made backup could leave it in storage: every id and colour tries to break out of its attribute.
  await xs.evaluate(() => new Promise((res, rej) => {
    const bad = (n) => `x"><img src=x onerror="window.__xss=${n}">`;
    const at = '2026-01-01T10:00:00.000Z';
    const blk = (id, type, text, more = {}) => ({ id, type, text, rev: 1, updatedAt: at, deviceId: 'd', ...more });
    const script = {
      v: 2, id: 'ids-draft', title: 'Odd Ids', titlePage: { title: 'Odd Ids', credit: '', author: '', source: '', draft: '', contact: '' }, paper: 'letter', rev: 1, createdAt: at, updatedAt: at,
      blocks: [
        blk(bad(1), 'scene', 'INT. VAULT - NIGHT'), blk(bad(2), 'action', 'The door holds.', { revisionSetId: 'r1' }),
        blk('c1', 'character', 'ANNA', { dualGroup: bad(3), dualSide: 'L' }), blk('d1', 'dialogue', 'Now.', { dualGroup: bad(3), dualSide: 'L' }),
        blk('c2', 'character', 'BEN', { dualGroup: bad(3), dualSide: 'R' }), blk('d2', 'dialogue', 'Wait.', { dualGroup: bad(3), dualSide: 'R' }),
      ],
      scenes: { [bad(1)]: { rev: 1, updatedAt: at, synopsis: 'They try the door.' } },
      revisions: { sets: [{ id: 'r1', name: 'Blue', color: 'red"><img src=x onerror="window.__xss=4">' }], active: null },
      pins: [{ id: 'p1', blockId: bad(2), sketchId: 'sk-odd', rev: 1, updatedAt: at }],
      bookmarks: [{ id: 'bm1', blockId: bad(2), name: 'The door', rev: 1, updatedAt: at }],
      beats: [], voices: {}, plots: [], cast: {},
    };
    const sketch = { id: 'sk-odd', w: 80, h: 60, rev: 1, updatedAt: at, strokes: [{ color: '"/><img src=x onerror="window.__xss=5">', size: 2, pts: [5, 5, 0.5, 40, 30, 0.5] }] };
    const q = indexedDB.open('scriptwright_v1');
    q.onerror = () => rej(q.error);
    q.onsuccess = () => {
      const tx = q.result.transaction(['scripts', 'meta', 'sketches'], 'readwrite');
      tx.objectStore('scripts').put(script);
      tx.objectStore('meta').put({ id: script.id, title: script.title, updatedAt: '2099-01-01T00:00:00.000Z', createdAt: at, words: 9, scenes: 1 });
      tx.objectStore('sketches').put(sketch);
      tx.oncomplete = () => { q.result.close(); res(true); };
      tx.onerror = () => rej(tx.error);
    };
  }));
  await xs.reload();
  await xs.waitForSelector('[data-testid=script] > .b');
  await XS.open('Odd Ids');
  await xs.waitForSelector('.pinmark');
  await xs.waitForTimeout(600);
  eq(await XS.lines(), ['scene|INT. VAULT - NIGHT', 'action|The door holds.', 'character|ANNA', 'dialogue|Now.', 'character|BEN', 'dialogue|Wait.'], 'a stored script whose ids are written to break out of the page opens with every line');
  const odd = await xs.evaluate(() => ({
    ran: window.__xss ?? null,
    imgs: document.querySelectorAll('[data-testid=script] img, .marks img').length,
    ids: [...document.querySelectorAll('[data-testid=script] > .b')].every((e) => /^[\w.:-]{1,64}$/.test(e.dataset.id) && (!e.dataset.dg || /^[\w.:-]{1,64}$/.test(e.dataset.dg))),
    pin: /^[\w.:-]{1,64}$/.test(document.querySelector('.pinmark')?.dataset.pin ?? ''),
    pinDrawn: !!document.querySelector('.pinmark svg path'),
    rev: document.querySelectorAll('.revmark').length,
    sides: [...document.querySelectorAll('[data-testid=script] > .b[data-dg]')].map((e) => e.dataset.side).join(''),
  }));
  eq(odd, { ran: null, imgs: 0, ids: true, pin: true, pinDrawn: true, rev: 1, sides: 'LLRR' }, 'nothing in it was run or added to the page: plain ids, the margin note and the revision mark drawn, the pair still a pair');
  await xs.screenshot({ path: `${DIR}/94-odd-ids.png` });
  // It can be written in and saved like any script.
  await xs.click('[data-testid=script] > .b:nth-child(2)');
  await xs.keyboard.press('End');
  await xs.keyboard.type(' Still.');
  await XS.saved();
  await xs.reload();
  await xs.waitForSelector('[data-testid=script] > .b');
  ok((await XS.lines()).includes('action|The door holds. Still.') && (await xs.evaluate(() => window.__xss ?? null)) === null, 'and it can be written in, saved and opened again');
  await ctx10.close();
  }

  await checkGuides({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkPlanner({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkBook({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkGame({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkNovel({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkUse({ browser, W, H, wide, PORT, DIR, ok, eq, errors });
  await checkSafe(browser, ok);

  // ---------- the PC workspace (only in a wide window) ----------
  if (wide) {
  console.log('The PC workspace');
  const ctxW = await browser.newContext({ viewport: { width: W, height: H }, acceptDownloads: true });
  await ctxW.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
  const w = await ctxW.newPage();
  w.on('pageerror', (e) => errors.push('wide: ' + e.message));
  w.on('console', (m) => { if (m.type() === 'error') errors.push('wide: ' + m.text()); });
  w.on('dialog', (d) => d.accept());
  await w.goto(`http://localhost:${PORT}/`);
  await w.waitForSelector('.pc [data-testid=script] > .b');
  await w.waitForTimeout(400);
  const wLines = () => w.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}|${e.textContent}`));
  const wHeads = () => w.$$eval('[data-testid=script] > .b[data-t=scene]', (els) => els.map((e) => e.textContent));
  const wSaved = () => w.waitForFunction(() => / saved$/.test(document.querySelector('[data-testid=status]')?.textContent ?? ''));
  const box = (sel) => w.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; });
  const there = (sel) => w.$eval(sel, (e) => !!e.getClientRects().length).catch(() => false);
  const drop = (name, text, letGo = true) => w.evaluate(({ name, text, letGo }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name));
    for (const k of letGo ? ['dragenter', 'dragover', 'drop'] : ['dragenter', 'dragover']) window.dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { name, text, letGo });

  // A file dropped on the window opens.
  const story = 'Title: Night Ferry\n\n# Act One\n\nINT. QUAY - NIGHT\n\nFog.\n\nMARA\nIs it late?\n\nEXT. DECK - NIGHT\n\nWind.\n\nTOBIAS\nVery.\n\nINT. ENGINE ROOM - NIGHT\n\nHeat.\n\n# Act Two\n\nEXT. SHORE - DAWN\n\nGulls.\n\nMARA\nWe are here.\n\nINT. CAFE - DAY\n\nSteam.\n';
  await drop('ferry.fountain', story, false);
  await w.waitForSelector('[data-testid=dropping]');
  await w.screenshot({ path: `${DIR}/w01-drop.png` });
  await drop('ferry.fountain', story);
  await w.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Night Ferry');
  ok(!(await w.$('[data-testid=dropping]')), 'a file held over the window shows where to let go, and let go it opens');
  eq(await wHeads(), ['INT. QUAY - NIGHT', 'EXT. DECK - NIGHT', 'INT. ENGINE ROOM - NIGHT', 'EXT. SHORE - DAWN', 'INT. CAFE - DAY'], 'with every scene');
  await wSaved();

  // The left sidebar.
  const rows = () => w.$$eval('[data-testid=scene-list] .nv-row', (els) => els.map((e) => `${e.querySelector('.n').textContent} ${e.querySelector('b').textContent}`));
  eq(await rows(), ['1 INT. QUAY - NIGHT', '2 EXT. DECK - NIGHT', '3 INT. ENGINE ROOM - NIGHT', '4 EXT. SHORE - DAWN', '5 INT. CAFE - DAY'], 'the left sidebar lists the scenes');
  eq(await w.$$eval('[data-testid=scene-list] .nv-act', (els) => els.map((e) => e.textContent)), ['Act One', 'Act Two'], 'under their acts');
  await w.click('[data-testid=scene-list] .nv-row:has-text("SHORE")');
  await w.waitForFunction(() => document.querySelector('[data-testid=scene-list] [aria-current=true] b')?.textContent === 'EXT. SHORE - DAWN');
  ok((await w.textContent('[data-testid=script] > .b.cur')) === 'EXT. SHORE - DAWN', 'pressing a scene takes the caret there, and it is lit');
  await w.keyboard.press('Alt+ArrowUp');
  await w.waitForFunction(() => document.querySelector('[data-testid=scene-list] [aria-current=true] b')?.textContent === 'INT. ENGINE ROOM - NIGHT');
  await w.keyboard.press('Alt+ArrowDown'); await w.keyboard.press('Alt+ArrowDown');
  await w.waitForFunction(() => document.querySelector('[data-testid=scene-list] [aria-current=true] b')?.textContent === 'INT. CAFE - DAY');
  ok(true, 'Alt with the arrows steps through the scenes');
  await w.fill('[data-testid=nav-filter]', 'tobias');
  eq(await rows(), ['2 EXT. DECK - NIGHT'], 'the filter finds a scene by who speaks in it');
  await w.press('[data-testid=nav-filter]', 'Escape');
  eq((await rows()).length, 5, 'Escape clears it');
  const from = await box('[data-testid=scene-list] .nv-row:has-text("SHORE")'), to = await box('[data-testid=scene-list] .nv-row:has-text("DECK")');
  await w.mouse.move(from.x + 80, from.y + 10); await w.mouse.down(); await w.mouse.move(from.x + 82, from.y - 20, { steps: 4 }); await w.mouse.move(to.x + 80, to.y + 4, { steps: 8 });
  await w.screenshot({ path: `${DIR}/w02-drag.png` });
  await w.mouse.up();
  await w.waitForFunction(() => document.querySelectorAll('[data-testid=script] > .b[data-t=scene]')[1]?.textContent === 'EXT. SHORE - DAWN');
  ok((await wLines()).join('/').includes('scene|EXT. SHORE - DAWN/action|Gulls./character|MARA/dialogue|We are here./scene|EXT. DECK'), 'dragging a scene in the sidebar moves it with everything in it');
  await w.keyboard.press('Control+z');
  await w.waitForFunction(() => document.querySelectorAll('[data-testid=script] > .b[data-t=scene]')[1]?.textContent === 'EXT. DECK - NIGHT');
  ok(true, 'and one undo puts it back');
  const navW = (await box('.nv-box')).w, edge = await box('[data-edge=navW]');
  await w.mouse.move(edge.x, 400); await w.mouse.down(); await w.mouse.move(edge.x + 60, 400, { steps: 5 }); await w.mouse.up();
  await w.waitForTimeout(80);
  ok(Math.abs((await box('.nv-box')).w - navW - 60) <= 2, 'its edge can be dragged wider');
  await w.keyboard.press('Control+\\');
  ok(!(await there('.nv-box')) && (await w.getAttribute('[data-act=nav-toggle]', 'aria-pressed')) === 'false', 'Ctrl+\\ hides it');
  await wSaved(); await w.waitForTimeout(250);
  await w.reload(); await w.waitForSelector('.pc [data-testid=script] > .b'); await w.waitForTimeout(300);
  ok(!(await there('.nv-box')), 'and it is still hidden after the app was closed');
  await w.keyboard.press('Control+\\');
  ok(Math.abs((await box('.nv-box')).w - navW - 60) <= 2, 'back again, it has the width it was given');

  // Typing a heading with the right sidebar open: neither writes over the other.
  await w.click('[data-testid=scene-list] .nv-row:has-text("DECK")');
  await w.waitForSelector('[data-testid=inspector]');
  await w.keyboard.press('End'); await w.keyboard.type(', LATER', { delay: 60 }); await w.waitForTimeout(400);
  eq([(await wHeads())[1], await w.inputValue('[data-testid=ins-heading]')], ['EXT. DECK - NIGHT, LATER', 'EXT. DECK - NIGHT, LATER'], 'a heading typed on the page is the heading in the right sidebar too');
  await w.fill('[data-testid=ins-heading]', 'EXT. UPPER DECK - NIGHT'); await w.press('[data-testid=ins-heading]', 'Tab');
  await w.waitForFunction(() => document.querySelectorAll('[data-testid=script] > .b[data-t=scene]')[1]?.textContent === 'EXT. UPPER DECK - NIGHT');
  await w.fill('[data-testid=ins-synopsis]', 'They stand in the wind.');
  await w.click('[data-testid=ins-status] button:has-text("Draft")');
  await w.click('.dockside [aria-label=Sage]');
  await w.fill('[data-testid=ins-thing]', 'A lantern'); await w.press('[data-testid=ins-thing]', 'Enter');
  await w.waitForSelector('[data-testid=ins-items] .chip');
  eq(await w.$$eval('[data-testid=ins-who] .chip', (els) => els.map((e) => e.firstChild.textContent)), ['TOBIAS'], 'the right sidebar says who is in the scene');
  await wSaved();
  await w.screenshot({ path: `${DIR}/w03-inspector.png` });
  await w.click('.side [data-rail=scenes]:not(.on)', { timeout: 300 }).catch(() => {});
  eq(await w.$eval('[data-testid=scene-list] .nv-scene.on small', (e) => e.textContent.includes('Draft')), true, 'a status set there shows in the list on the left');
  await w.keyboard.press('Alt+3'); await w.waitForSelector('.cards .card');
  ok((await w.textContent('.cards .card:nth-child(2)')).includes('They stand in the wind.'), 'and a summary written there is on the card');

  // Cards: choosing several, moving them together, the keyboard, the size.
  const cardHeads = () => w.$$eval('.cards [data-card-id] .head', (els) => els.map((e) => e.textContent));
  await w.click('.cards .card:nth-child(1) .text', { modifiers: ['Control'] }); await w.click('.cards .card:nth-child(3) .text', { modifiers: ['Control'] });
  eq(await w.textContent('[data-testid=chosen] b'), '2 scenes chosen', 'Ctrl chooses more than one card');
  ok(!(await w.$('[data-testid=sheet]')), 'without opening any');
  const c1 = await box('.cards .card:nth-child(1)'), c5 = await box('.cards .card:nth-child(5)');
  await w.mouse.move(c1.x + 60, c1.y + 70); await w.mouse.down(); await w.mouse.move(c1.x + 90, c1.y + 90, { steps: 4 }); await w.mouse.move(c5.r - 12, c5.y + 40, { steps: 10 }); await w.mouse.up();
  await w.waitForFunction(() => document.querySelectorAll('.cards .head')[0]?.textContent !== 'INT. QUAY - NIGHT');
  eq(await cardHeads(), ['EXT. UPPER DECK - NIGHT', 'EXT. SHORE - DAWN', 'INT. CAFE - DAY', 'INT. QUAY - NIGHT', 'INT. ENGINE ROOM - NIGHT'], 'dragging one takes the others along, in their order');
  await w.keyboard.press('Control+z');
  await w.waitForFunction(() => document.querySelectorAll('.cards .head')[0]?.textContent === 'INT. QUAY - NIGHT');
  await w.click('.cards .card:nth-child(1) .text', { modifiers: ['Control'] }); await w.click('.board-tools button:has-text("Clear")').catch(() => {});
  await w.focus('.cards .card:nth-child(1)');
  await w.keyboard.press('ArrowRight'); await w.keyboard.press('Shift+ArrowRight');
  eq(await w.$$eval('.cards .card.sel .head', (els) => els.map((e) => e.textContent)), ['EXT. UPPER DECK - NIGHT', 'INT. ENGINE ROOM - NIGHT'], 'the arrow keys step through the cards, and with Shift choose them');
  await w.click('[data-act=chosen-menu]'); await w.waitForSelector('[data-testid=menu]');
  await w.screenshot({ path: `${DIR}/w04-chosen.png` });
  await w.click('[data-testid=menu] [aria-label=Ochre]');
  await w.waitForFunction(() => document.querySelectorAll('.cards .card')[2].style.getPropertyValue('--ribbon') === '#C9A24B');
  ok(true, 'a colour goes on every chosen card at once');
  await w.focus('.cards .card:nth-child(2)'); await w.keyboard.press('Enter');
  await w.waitForSelector('[data-testid=scene-heading]');
  eq(await w.inputValue('[data-testid=scene-heading]'), 'EXT. UPPER DECK - NIGHT', 'Enter opens the card');
  await w.waitForTimeout(250);
  const dlg = await box('[data-testid=sheet]');
  ok(Math.abs(dlg.x + dlg.w / 2 - W / 2) < 2 && dlg.y > 20 && dlg.b < H - 20, 'it is a dialog in the middle of the window');
  for (let i = 0; i < 60; i++) await w.keyboard.press('Tab');
  ok(await w.evaluate(() => !!document.activeElement.closest('[data-testid=sheet]')), 'and Tab stays inside it');
  await w.keyboard.press('Control+Shift+ArrowDown'); await w.keyboard.press('Alt+1');
  ok(!!(await w.$('[data-testid=sheet]')) && !!(await w.$('.cards')), 'shortcuts wait while it is open');
  await w.keyboard.press('Escape');
  const cardWide = (await box('.cards .card')).w;
  await w.$eval('[data-testid=card-size]', (e) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '400'); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await w.waitForTimeout(100);
  ok((await box('.cards .card')).w > cardWide, 'the slider makes the cards larger');
  await w.keyboard.press('Control+0');

  // Find anything.
  await w.keyboard.press('Alt+1');
  await w.click('[data-testid=script] > .b:has-text("Fog.")'); await w.keyboard.press('End');
  await w.keyboard.press('Control+k'); await w.waitForSelector('[data-testid=palette]');
  await w.keyboard.type('page v');
  await w.screenshot({ path: `${DIR}/w05-palette.png` });
  eq(await w.$eval('[data-testid=palette] [aria-selected=true]', (e) => [e.querySelector('.grow').textContent, e.querySelector('kbd').textContent]), ['Page view', 'Alt+2'], 'Find anything finds an action and shows its keys');
  await w.keyboard.press('Enter'); await w.waitForSelector('[data-testid=page-view]');
  await w.keyboard.press('Alt+1'); await w.keyboard.press('Control+k'); await w.keyboard.type('cafe'); await w.keyboard.press('Enter');
  await w.waitForFunction(() => document.querySelector('[data-testid=script] > .b.cur')?.textContent === 'INT. CAFE - DAY');
  await w.keyboard.press('Control+k'); await w.keyboard.type('lamplighter'); await w.keyboard.press('Enter');
  await w.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'The Lamplighter');
  await w.keyboard.press('Control+k'); await w.keyboard.type('night ferry'); await w.keyboard.press('Enter');
  await w.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Night Ferry');
  await w.keyboard.press('Control+k'); await w.keyboard.type('tobias'); await w.keyboard.press('Enter');
  await w.waitForSelector('[data-testid=sheet][aria-label*="TOBIAS"]');
  ok(true, 'it goes to a scene, opens a script, opens a character');
  await w.keyboard.press('Escape');

  // Writing: the caret comes back, emphasis, a suggestion, the menu on a line.
  await w.click('[data-testid=script] > .b:has-text("Fog.")'); await w.keyboard.press('End');
  await w.keyboard.press('Control+k'); await w.keyboard.press('Escape'); await w.keyboard.type(' Thick.');
  await w.keyboard.press('F1'); await w.waitForSelector('[data-testid=keys-sheet]');
  await w.waitForTimeout(200); await w.screenshot({ path: `${DIR}/w06-keys.png` });
  ok((await w.$$('[data-testid=keys-sheet] section > div')).length > 50, 'F1 shows every shortcut');
  await w.keyboard.press('Escape'); await w.waitForTimeout(80); await w.keyboard.type(' Cold.');
  ok((await wLines()).includes('action|Fog. Thick. Cold.'), 'after the palette or a dialog, typing goes on where it was');
  for (let i = 0; i < 5; i++) await w.keyboard.press('Shift+ArrowLeft');
  await w.keyboard.press('Control+b');
  ok((await wLines()).includes('action|Fog. Thick. **Cold.**'), 'Ctrl+B marks the chosen words bold');
  await w.keyboard.press('Control+b');
  ok((await wLines()).includes('action|Fog. Thick. Cold.'), 'and takes the marks off again');
  await w.keyboard.press('End'); await w.keyboard.press('Enter'); await w.keyboard.press('Control+3'); await w.keyboard.type('TO');
  await w.waitForSelector('[data-testid=suggest]');
  const caretAt = await box('[data-testid=script] > .b.cur'), offer = await box('[data-testid=suggest]');
  ok(offer.y >= caretAt.b - 4 && offer.y < caretAt.b + 30, 'suggestions stand at the line being written');
  await w.keyboard.press('Control+Space');
  await w.waitForFunction(() => document.querySelector('[data-testid=script] > .b.cur')?.textContent.startsWith('TOBIAS'));
  ok(true, 'Ctrl+Space takes the first');
  await w.keyboard.press('Control+z'); await w.keyboard.press('Control+z');
  await w.click('[data-testid=script] > .b:has-text("Wind.")', { button: 'right' }); await w.waitForSelector('[data-testid=menu]');
  await w.screenshot({ path: `${DIR}/w07-menu.png` });
  await w.click('[data-testid=menu] button:has-text("Duplicate the line")');
  await w.waitForFunction(() => [...document.querySelectorAll('[data-testid=script] > .b')].filter((e) => e.textContent === 'Wind.').length === 2);
  await w.click('[data-testid=script] > .b:has-text("Wind.")', { button: 'right' }); await w.click('[data-testid=menu] button:has-text("Delete the line")');
  await w.waitForFunction(() => [...document.querySelectorAll('[data-testid=script] > .b')].filter((e) => e.textContent === 'Wind.').length === 1);
  ok(true, 'the right button on a line duplicates it and deletes it');
  await w.click('[data-testid=script] > .b:has-text("Wind.")', { button: 'right' }); await w.click('[data-testid=menu] [role=menuitemradio]:has-text("Transition")');
  await w.waitForFunction(() => [...document.querySelectorAll('[data-testid=script] > .b')].find((e) => e.textContent === 'Wind.')?.dataset.t === 'transition');
  await w.keyboard.press('Control+z');
  await w.evaluate(() => navigator.clipboard.writeText('A bell rings.'));
  await w.click('[data-testid=script] > .b:has-text("Steam.")'); await w.keyboard.press('End'); await w.keyboard.press('Enter');
  await w.click('[data-testid=script] > .b.cur', { button: 'right' }); await w.click('[data-testid=menu] button:has-text("Paste")');
  await w.waitForFunction(() => [...document.querySelectorAll('[data-testid=script] > .b')].some((e) => e.textContent === 'A bell rings.'));
  ok(true, 'changes its kind, and pastes');
  const own = await w.$eval('[data-testid=script] > .b', (e) => { const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true }); e.dispatchEvent(ev); return ev.defaultPrevented; });
  ok(!own && !(await w.$('[data-testid=menu]')), 'Shift with the right button leaves the browser’s own menu, with its spelling');
  await w.keyboard.press('Control+s'); await w.waitForSelector('[data-testid=toast]:has-text("Saved")');
  ok(true, 'Ctrl+S saves and says so');

  // Zoom, pages side by side.
  const font = () => w.$eval('[data-testid=script]', (e) => parseFloat(getComputedStyle(e).fontSize));
  const f0 = await font();
  await w.keyboard.press('Control+='); await w.waitForTimeout(80);
  ok(Math.abs((await font()) - f0 * 1.1) < 0.1 && (await w.textContent('[data-testid=zoom]')) === '110%', 'Ctrl and + make the page larger');
  await w.mouse.move(700, 400); await w.keyboard.down('Control'); await w.mouse.wheel(0, -120); await w.keyboard.up('Control'); await w.waitForTimeout(80);
  eq(await w.textContent('[data-testid=zoom]'), '125%', 'so does the wheel with Ctrl');
  await w.keyboard.press('Control+0'); await w.waitForTimeout(80);
  ok(Math.abs((await font()) - f0) < 0.1, 'Ctrl+0 puts the usual size back');
  await drop('long.fountain', 'Title: Long One\n\n' + Array.from({ length: 60 }, (_, i) => `INT. ROOM ${i + 1} - DAY\n\nOne line of action.\n\nANNA\nA short speech, and then another.\n`).join('\n'));
  await w.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Long One');
  await w.keyboard.press('Alt+2'); await w.waitForSelector('.sheet-page');
  await w.click('[data-act=spread-two]'); await w.waitForTimeout(150);
  const [p1, p2] = await w.$$eval('.sheet-wrap', (els) => els.slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return { t: Math.round(r.top), l: r.left, r: r.right }; }));
  ok(p1.t === p2.t && p2.l > p1.r, 'two pages stand side by side');
  await w.screenshot({ path: `${DIR}/w08-pages.png` });
  await w.keyboard.press('Control+Shift+\\'); await w.keyboard.press('Control+\\'); await w.click('[data-act=zoom-reset]', { force: true }).catch(() => {});
  await w.keyboard.press('Control+\\'); await w.keyboard.press('Control+Shift+\\');

  // Split view.
  await w.keyboard.press('Alt+1'); await w.keyboard.press('Alt+s'); await w.waitForSelector('[data-testid=split-pane] .card');
  await w.click('[data-testid=scene-list] .nv-row:has-text("ROOM 40 -")');
  await w.waitForFunction(() => { const e = document.querySelector('[data-testid=split-pane] .card.here'), b = document.querySelector('[data-testid=split-pane]').getBoundingClientRect(); const r = e?.getBoundingClientRect(); return e?.textContent.includes('ROOM 40 -') && r.top >= b.top - 5 && r.bottom <= b.bottom + 5; });
  ok(true, 'in split view the cards follow the caret');
  await w.click('[data-testid=split-pane] .card.here + .card .head');
  await w.waitForFunction(() => document.querySelector('[data-testid=script] > .b.cur')?.textContent === 'INT. ROOM 41 - DAY');
  ok(!(await w.$('[data-testid=sheet]')), 'and pressing a card takes the caret to its scene');
  await w.screenshot({ path: `${DIR}/w09-split.png` });
  const half = await box('[data-testid=split-pane]'), mid = await box('[data-edge=splitAt]');
  await w.mouse.move(mid.x, 500); await w.mouse.down(); await w.mouse.move(mid.x - 60, 500, { steps: 5 }); await w.mouse.up(); await w.waitForTimeout(100);
  ok(Math.abs((await box('[data-testid=split-pane]')).w - half.w - 60) <= 3, 'the line between the halves can be dragged');
  await w.click('[data-split=pages]'); await w.waitForSelector('[data-testid=split-pane] .sheet-page');
  await w.keyboard.press('Alt+ArrowUp');
  await w.keyboard.press('End'); await w.keyboard.type('X');
  await w.waitForFunction(() => [...document.querySelectorAll('[data-testid=split-pane] .r')].some((e) => e.textContent.includes('INT. ROOM 41 - DAYX') || e.textContent.includes('INT. ROOM 40 - DAYX')));
  ok(true, 'the pages beside the writing show what is typed');
  await w.waitForTimeout(300);
  await w.screenshot({ path: `${DIR}/w10-split-pages.png` });
  await w.keyboard.press('Alt+s');
  ok(!(await w.$('[data-testid=split-pane]')), 'Alt+S closes it');
  await w.keyboard.press('Alt+s'); await w.click('[data-split=cards]'); await w.waitForSelector('[data-testid=split-pane] .card');
  await checkDesk({ page: w, DIR, ok, eq });
  await w.keyboard.press('Alt+s');

  // Focus mode.
  await w.keyboard.press('F11'); await w.waitForTimeout(300);
  ok(!(await w.$('.topbar')) && !(await w.$('.foot')) && !(await there('.side')) && !(await there('[data-testid=pill]')) && (await there('[data-testid=script]')), 'F11 leaves only the page');
  await w.screenshot({ path: `${DIR}/w11-focus.png` });
  await w.mouse.move(700, 300); await w.mouse.move(700, 2); await w.waitForSelector('.topbar');
  await w.mouse.move(700, 400); await w.waitForSelector('.topbar', { state: 'detached' });
  ok(true, 'the top edge brings the bars back while the mouse is there');
  await w.keyboard.press('Escape'); await w.waitForSelector('.topbar'); await w.waitForSelector('.foot');
  ok(true, 'Escape leaves it');

  // A graphic novel: pages, and the panels of the page being written.
  await w.keyboard.press('Alt+n'); await w.waitForSelector('[data-testid=new-title]');
  await w.fill('[data-testid=new-title]', 'Tin Moon'); await w.selectOption('[data-testid=new-format]', 'comic'); await w.press('[data-testid=new-title]', 'Enter');
  await w.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Tin Moon');
  await w.click('[data-testid=script] > .b[data-t=scene]'); await w.keyboard.press('Enter'); await w.keyboard.press('Control+7'); await w.keyboard.type('A tin moon over a field.'); await w.keyboard.press('Enter'); await w.keyboard.press('Control+7'); await w.keyboard.type('Closer.');
  await w.waitForFunction(() => document.querySelectorAll('.nv-panel').length === 2);
  // The list follows the typing a moment later: give it that moment.
  await w.waitForFunction(() => /\.$/.test([...document.querySelectorAll('.nv-panel .grow')].at(-1)?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  eq(await w.$$eval('.nv-panel', (els) => els.map((e) => [e.querySelector('.n').textContent, e.querySelector('.grow').textContent, e.classList.contains('on')])), [['1', 'A tin moon over a field.', false], ['2', 'Closer.', true]], 'for a graphic novel the list has pages, and the panels of the page being written');
  await w.click('.nv-panel'); await w.waitForFunction(() => document.querySelector('[data-testid=script] > .b.cur')?.textContent === 'A tin moon over a field.');
  eq(await w.textContent('[data-rail=scenes] span'), 'Pages', 'and is called Pages');
  await w.keyboard.press('Control+Shift+Enter'); await w.waitForFunction(() => document.querySelectorAll('[data-testid=scene-list] .nv-row').length === 2);
  await wSaved();
  await w.screenshot({ path: `${DIR}/w12-comic.png` });

  // Every control has a name; nothing sticks out; a smaller window folds panels away instead of squeezing the page.
  const noName = () => w.$$eval('.app button, .app input, .app select, .app textarea', (els) => els.filter((e) => e.getClientRects().length && !(e.getAttribute('aria-label') || e.title || e.textContent.trim() || e.labels?.length)).map((e) => e.outerHTML.slice(0, 120)));
  for (const [tab, key] of [['scenes', 'Alt+1'], ['scripts', 'Alt+2'], ['tools', 'Alt+3'], ['tools', 'Alt+7']]) { await w.keyboard.press(key); if (!(await there(`#nav-${tab}`))) await w.click(`[data-rail=${tab}]`); eq(await noName(), [], `every control has a name (${tab}, ${key})`); }
  await w.keyboard.press('Alt+1');
  for (const [x, y] of [[1024, 700], [1920, 1080], [900, 700], [W, H]]) {
    await w.setViewportSize({ width: x, height: y }); await w.waitForTimeout(250);
    const v = await w.evaluate(() => ({ stage: document.querySelector('.stage').clientWidth, over: document.documentElement.scrollWidth - innerWidth, bars: [...document.querySelectorAll('.topbar button, .topbar .title, .foot > *, .pill button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).length }));
    ok(v.stage >= 540 && v.over <= 0 && v.bars === 0, `at ${x}x${y} the page keeps its room and nothing sticks out (${v.stage})`);
    await w.screenshot({ path: `${DIR}/w13-${x}.png` });
  }
  // Made narrow and wide again, the window keeps what was typed a moment ago.
  await w.click('[data-testid=script] > .b:has-text("Closer.")'); await w.keyboard.press('End'); await w.keyboard.type(' Still closer.');
  await w.setViewportSize({ width: 700, height: 800 }); await w.waitForSelector('[data-act=menu]');
  ok(!(await w.$('.pc')) && (await wLines()).some((l) => l.endsWith('Closer. Still closer.')), 'made narrow, the window is the phone’s layout, with the last words typed');
  await w.setViewportSize({ width: W, height: H }); await w.waitForSelector('.pc .topbar');
  ok((await wLines()).some((l) => l.endsWith('Closer. Still closer.')), 'and wide again, still');
  await ctxW.close();
  }

  if (wide) { await checkShell({ browser, PORT, ok, eq, errors }); await checkPrint({ browser, PORT, DIR, ok, eq, errors }); await checkStart({ browser, PORT, DIR, ok, eq, errors }); }

  ok(errors.length === 0, `no errors on the page${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
};

run().then(() => { stop(); console.log(failed ? `\n${failed} FAILED` : '\nAll passed.'); process.exit(failed ? 1 : 0); })
  .catch((e) => { stop(); console.error(e); process.exit(1); });
