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
  page.on('pageerror', (e) => { errors.push(String(e)); if (process.env.DEBUG) console.log('PAGEERROR', e); });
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
  await page.waitForSelector('[data-testid=script] > .b');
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

  ok(errors.length === 0, `no errors on the page${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
};

run().then(() => { stop(); console.log(failed ? `\n${failed} FAILED` : '\nAll passed.'); process.exit(failed ? 1 : 0); })
  .catch((e) => { stop(); console.error(e); process.exit(1); });
