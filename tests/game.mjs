// A game script in a browser, by keyboard on a PC and by touch on a phone: choices written and
// linked, what the game remembers, the branch map, the play-through, the warnings and every export.
// Part of tests/ui.mjs, which calls it at every size.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { Compiler } from 'inkjs/full';

export async function checkGame({ browser, W, H, wide, PORT, DIR, ok, eq, errors }) {
  console.log('The game script');
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: wide ? 1 : 2, hasTouch: !wide, acceptDownloads: true });
  const p = await ctx.newPage(), asked = [];
  p.on('request', (r) => asked.push(r.url()));
  p.on('pageerror', (e) => errors.push(`game: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`game: ${c.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b');
  await p.waitForTimeout(500);
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const press = (sel, o) => (wide ? p.click(sel, o) : p.tap(sel, o));
  const menu = async () => { if (!wide) { await p.click('[data-act=menu]'); await p.waitForSelector('[data-testid=drawer]'); } };
  const tab = async (sel) => { const t = await p.$eval(sel, (e) => { const q = e.closest('[role=tabpanel]'); return q?.hidden ? q.id.replace('nav-', '') : null; }).catch(() => null); if (t) await p.click(`[data-rail=${t}]`); };
  const row = async (act) => { await menu(); await tab(`${scope} [data-act=${act}]`); await p.click(`${scope} [data-act=${act}]`); };
  const named = async (name) => { await menu(); await tab(`${scope} .row:has-text("${name}")`); await p.click(`${scope} .row:has-text("${name}")`); };
  const sheet = async () => { await p.waitForSelector('[data-testid=sheet]'); await p.waitForTimeout(250); };
  const close = async () => { await p.click('[data-testid=sheet] [aria-label=Close]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' }); };
  const shot = async (n) => { await p.waitForTimeout(200); await p.screenshot({ path: `${DIR}/${n}.png` }); };
  const saved = async () => { await p.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent)); await p.waitForTimeout(500); };
  const lines = () => p.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.pre ?? ''}${e.textContent}`));
  const under = (words) => p.$$eval('[data-testid=script] > .b', (els, t) => els.find((e) => e.textContent === t)?.dataset.under ?? '', words);
  const kind = (k) => press(`[data-testid=pill] [data-el=${k}]`);
  const chip = async (act) => { await p.waitForSelector(`[data-testid=storybar] [data-act=${act}]`); await press(`[data-testid=storybar] [data-act=${act}]`); };
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; });

  ok(!(await p.$('[data-act=story]')) && !asked.some((u) => /\/(Map|Play|StoryBar|LineSheet|flow|layout)-/.test(u)), 'a screenplay has no branch map, and nothing of it is loaded');
  await row('new');
  await p.fill('[data-testid=new-title]', 'The Cellar Door'); await p.selectOption('[data-testid=new-format]', 'game'); await p.click('[data-testid=sheet] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'The Cellar Door');
  await p.waitForSelector('[data-act=coach-no]'); await p.click('[data-act=coach-no]');

  // ----- a scene and its choices -----
  await press('[data-testid=script] > .b'); await kind('scene'); await p.keyboard.type('The hall'); await p.keyboard.press('Enter');
  await p.keyboard.type('A door, and the sound of water behind it.'); await p.keyboard.press('Enter');
  await kind('character'); await p.keyboard.type('Bea'); await p.keyboard.press('Enter'); await p.keyboard.type('Do we have to?');
  await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
  eq(await p.$eval('[data-testid=script] > .b.cur', (e) => e.dataset.t), 'shot', 'after a line, Enter on empty lines comes to a choice');
  await p.keyboard.type('Open the door');
  await chip('story-new'); await p.waitForTimeout(250);
  eq((await lines()).filter((t) => /Open the door/i.test(t)).length, 2, '“New scene for it” makes the scene, named after the choice');
  eq(await under('Open the door'), '→ Scene 2: Open the door', 'and the page says in plain words where the choice leads');
  await press('[data-testid=script] > .b[data-t=shot]'); await p.keyboard.press('End'); await p.keyboard.press('Enter');
  eq(await p.$eval('[data-testid=script] > .b.cur', (e) => e.dataset.t), 'shot', 'after a choice that leads somewhere, Enter gives the next choice');
  await kind('action'); await p.keyboard.type('It is not even locked.'); await p.keyboard.press('Enter'); await kind('shot'); await p.keyboard.type('Look under the mat');
  eq((await lines()).filter((t) => /^Choice/.test(t)), ['Choice 1. Open the door', 'Choice 2. Look under the mat'], 'choices number themselves');
  const deepOf = (t) => p.$$eval('[data-testid=script] > .b', (els, x) => { const e = els.find((y) => y.textContent === x); return parseFloat(getComputedStyle(e).paddingLeft) + parseFloat(getComputedStyle(e).marginLeft); }, t);
  ok((await deepOf('It is not even locked.')) > (await deepOf('A door, and the sound of water behind it.')), 'what follows a choice stands further in');

  // ----- something to remember, and a condition, without a word of code -----
  await chip('story-set'); await sheet();
  await p.click('[data-act=add-set]'); await p.fill('[data-testid=thing-name]', 'Has the key'); await shot('q01-remember'); await p.click('[data-act=thing-add]'); await p.waitForTimeout(100);
  await p.click('[data-act=line-done]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  eq(await under('Look under the mat'), 'Then Has the key becomes yes.', 'a choice can make the game remember something, said on the page');
  await chip('story-to'); await sheet(); await shot('q00-where'); await press('[data-testid=where] .row:has-text("The hall")'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  ok((await under('Look under the mat')).startsWith('→ Scene 1: The hall'), 'Leads to… lists the scenes, and picking one is all: a choice may lead back to its own scene');
  await press('[data-testid=script] > .b[data-t=shot] >> nth=0'); await chip('story-if'); await sheet();
  await p.selectOption('[data-act=add-if]', { label: 'Has the key' }); await shot('q02-condition'); await p.click('[data-act=line-done]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' });
  ok((await under('Open the door')).includes('Only if Has the key is yes.'), 'and another can wait for it: “Only if Has the key is yes.”');
  const undo = async () => { if (wide) await p.keyboard.press('Control+z'); else await p.tap('[data-testid=pill] [data-act=undo]'); await p.waitForTimeout(120); };
  const redo = async () => { if (wide) await p.keyboard.press('Control+y'); else await p.tap('[data-testid=pill] [data-act=redo]'); await p.waitForTimeout(120); };
  await undo(); ok(!(await under('Open the door')).includes('Only if'), 'Undo takes the condition back');
  await redo(); ok((await under('Open the door')).includes('Only if'), 'and Redo puts it there again');
  await press('[data-testid=script] > .b[data-t=shot] >> nth=1'); await chip('story-once');
  ok((await under('Look under the mat')).includes('Only once.'), 'Only once is one press');

  // ----- the ending -----
  await press('[data-testid=script] > .b[data-t=scene] >> nth=1'); await p.keyboard.press('End'); await p.keyboard.press('Enter');
  await p.keyboard.type('Forty steps down, and a boat waiting.'); await p.keyboard.press('Enter'); await kind('transition'); await p.waitForTimeout(100);
  await chip('story-end'); await p.keyboard.type('Bea was right'); await p.waitForTimeout(150);
  await shot('q03-script');
  ok(await fits(), 'nothing sticks out of the page');

  // ----- a link holds on to the scene itself -----
  await press('[data-testid=script] > .b[data-t=scene] >> nth=1'); await p.keyboard.press('End'); for (let i = 0; i < 'Open the door'.length; i++) await p.keyboard.press('Backspace'); await p.keyboard.type('The cellar'); await p.waitForFunction(() => /The cellar/.test([...document.querySelectorAll('[data-testid=script] > .b')].find((e) => e.textContent === 'Open the door')?.dataset.under), null, { timeout: 3000 }).catch(() => {});
  ok((await under('Open the door')).startsWith('→ Scene 2: The cellar'), 'a scene that is given another name keeps the choices that lead to it');

  // ----- the branch map -----
  await press('[data-act=story]'); await p.waitForSelector('[data-testid=story-map]');
  if (W < 400) {
    eq(await p.$eval('[data-testid=story-map]', (e) => e.dataset.mode), 'list', 'on a small phone the map opens as a list');
    ok(/The hall/.test(await p.textContent('[data-testid=story-list]')) && /→ The cellar/.test(await p.textContent('[data-testid=story-list]')), 'with every scene and where each choice leads');
    await shot('q04-list'); await p.tap('[data-act=map-map]');
  } else eq(await p.$eval('[data-testid=story-map]', (e) => e.dataset.mode), 'map', 'the branches button opens the map');
  await p.waitForTimeout(250);
  eq((await p.$$('.sm-card')).length, 2, 'every scene is a card'); eq((await p.$$('.sm-lines path:not(.pull):not(marker path)')).length >= 1, true, 'and a line shows where the choice leads');
  await shot('q05-map');
  // A new choice from the map, linked by dragging its dot.
  await press('.sm-card >> nth=0', { position: { x: 60, y: 12 } }); await press('[data-act=map-choice]'); await sheet();
  await p.fill('[data-testid=choice-words]', 'Go home'); if (wide) await p.keyboard.press('Enter'); else await p.tap('[data-act=line-done]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' }); await p.waitForTimeout(200);
  ok(/Go home/.test(await p.textContent('.sm-card >> nth=0')), 'a choice can be added on the map');
  const cdp = wide ? null : await ctx.newCDPSession(p);
  const drag = async (a, b, hold = 0) => {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (cdp) {
      const at = ([x, y]) => [{ x, y, id: 1, force: 0.6 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(a) }); if (hold) await p.waitForTimeout(hold);
      for (const q of [mid, b, b]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(q) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...mid, { steps: 5 }); await p.mouse.move(...b, { steps: 5 }); await p.mouse.up(); }
    await p.waitForTimeout(350);
  };
  const port = async (words) => { const id = await p.$$eval('.sm-exit', (els, t) => els.find((e) => e.textContent.includes(t)).dataset.exit, words); await p.$eval(`[data-port="${id}"]`, (e) => e.scrollIntoView({ block: 'nearest', inline: 'nearest' })); await p.waitForTimeout(100); return box(`[data-port="${id}"]`); };
  const count = async () => (await p.$$('.sm-card')).length;
  let dot = await port('Go home');
  const desk = await box('.sm-scroll');
  await drag([dot.cx, dot.cy], [Math.min(dot.cx + 90, desk.x + desk.w - 30), dot.cy + 210]);
  if (await p.$('[data-testid=sheet]')) await close();
  eq(await count(), 3, 'a dot dragged to an empty place makes a new scene there, and links it');
  await press('.sm-zoom [data-act=map-fit]'); await p.waitForTimeout(250);
  await shot('q06-map-linked');
  const undoMap = async () => { if (wide) await p.keyboard.press('Control+z'); else await p.tap('[data-act=map-undo]'); await p.waitForTimeout(250); };
  await undoMap(); eq(await count(), 2, 'one Undo takes the scene and its link back');
  dot = await port('Go home'); const to = await box('.sm-card >> nth=1');
  await drag([dot.cx, dot.cy], [Math.max(8, Math.min(to.cx, desk.x + desk.w - 8)), to.y + 16]);
  ok(await p.evaluate(() => [...document.querySelectorAll('.sm-lines path')].length >= 2), 'a dot dragged to a card leads there');
  const at = await box('.sm-card >> nth=0'); await drag([at.x + 40, at.y + 12], [at.x + 70, at.y + 60], 500);
  const now = await box('.sm-card >> nth=0');
  ok(Math.abs(now.y - at.y) > 20, `a card can be put somewhere else${wide ? '' : ', held first'} (moved by ${Math.round(now.y - at.y)})`);
  await undoMap(); await undoMap();

  // ----- playing it -----
  await press('[data-act=map-play]'); await p.waitForSelector('[data-testid=play]'); await p.waitForTimeout(200);
  const offered = () => p.$$eval('.gp-choices button', (els) => els.map((e) => e.querySelector('span').textContent));
  eq(await offered(), ['Look under the mat', 'Go home'], 'the play-through offers only what can be picked now');
  if (wide) await p.keyboard.press('1'); else await p.tap('.gp-choices button >> nth=0');
  await p.waitForTimeout(200);
  eq(await offered(), ['Open the door', 'Go home'], 'the key is remembered: the door can be opened, and the mat is not offered twice');
  await press('[data-act=play-things]'); await p.waitForSelector('[data-testid=play-remembers]'); ok(/Has the key\s*yes/.test(await p.textContent('[data-testid=play-remembers]')), 'what the game remembers can be seen beside it'); await shot('q07-play'); await press('[data-act=play-things]');
  await press('.gp-choices button >> nth=0'); await p.waitForSelector('[data-testid=play-end]');
  ok(/Bea was right/.test(await p.textContent('[data-testid=play-end]')) && /1 of 1 ending/.test(await p.textContent('[data-testid=play-end]')), 'and the path comes to its ending');
  await shot('q08-ending');
  if (wide) await p.keyboard.press('Backspace'); else await p.tap('[data-act=play-back]');
  await p.waitForTimeout(150); eq(await offered(), ['Open the door', 'Go home'], 'Back one takes the last choice back');
  await press('[data-act=play-seen]'); await p.waitForSelector('[data-testid=play-coverage]'); ok(/Go home/.test(await p.textContent('[data-testid=play-coverage]')), 'Seen so far names what was not seen yet'); await press('[data-act=play-seen]');
  await press('[data-act=play-again]'); await p.waitForTimeout(150); eq(await offered(), ['Look under the mat', 'Go home'], 'Again starts from the beginning');
  await press('.gp-line >> nth=0'); await press('[data-act=play-line]'); await p.waitForSelector('[data-testid=pill]');
  eq(await p.$eval('[data-testid=script] > .b.cur', (e) => e.textContent), 'A door, and the sound of water behind it.', 'a line leads to its place in the script');

  // ----- what is wrong with it -----
  await row('story-check'); await p.waitForSelector('[data-testid=sheet] .entry');
  ok(/Go home.*nowhere/s.test(await p.textContent('[data-testid=sheet]')), 'Check the story names the choice that leads nowhere'); await shot('q09-check');
  await close();
  // Its scene is deleted: the choice says so, and is not dropped.
  await press('[data-act=board]'); await p.waitForSelector('[data-testid=cards]'); await p.click('[data-testid=cards] .card .head >> nth=1'); await sheet();
  p.once('dialog', (d) => void d.accept());
  await p.click('[data-testid=sheet] .danger'); await p.waitForTimeout(400); if (await p.$('[data-testid=sheet]')) await close();
  await p.click('[data-act=write]'); await p.waitForTimeout(200);
  ok(/gone/.test(await under('Open the door')) && /The cellar/.test(await under('Open the door')), 'a link to a deleted scene is shown as broken, with the name it had');
  await shot('q10-broken');
  await undo(); ok((await under('Open the door')).startsWith('→ Scene 2: The cellar'), 'and is whole again when the scene comes back');

  // ----- it is all kept -----
  const before = await lines(), id = async () => { await p.$$eval('[data-testid=script] > .b', () => 0); return p.$$eval('.lineid', (els) => els.map((e) => e.textContent)); };
  await named('Look'); await p.click('[data-act=page-lineIds]'); await close(); await p.waitForTimeout(250);
  const ids = await id(); ok(ids.length === 4 && new Set(ids).size === 4, `every spoken line and choice has an id of its own (${ids.join(', ')})`);
  await saved(); await p.reload(); await p.waitForSelector('[data-testid=script] > .b'); await p.waitForTimeout(500);
  eq(await lines(), before, 'after a reload the script is the same'); eq(await id(), ids, 'and so are the line ids');
  await press('[data-act=pages]'); await p.waitForSelector('.sheet-page'); await shot('q11-pages');
  const page = await p.textContent('.sheet-page'); ok(page.includes('Scene 2: The cellar') && page.includes(ids[0]), 'the printed page says where choices lead, with the ids in the margin');
  await press('[data-act=write]');

  // ----- the files -----
  const save = async (act) => { await named('Export'); await p.waitForSelector(`[data-act=${act}]`); const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-act=${act}]`)]); const f = join(tmpdir(), `sw-game-${Date.now()}-${act}`); await d.saveAs(f); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' }); return { name: d.suggestedFilename(), bytes: readFileSync(f) }; };
  { await named('Export'); await sheet(); await p.$eval('[data-act=export-voice]', (e) => e.scrollIntoView({ block: 'center' })); await shot('q12-export'); await close(); }
  const pdf = await save('export-voice'); ok(pdf.bytes.subarray(0, 5).toString() === '%PDF-' && /recording script\.pdf$/.test(pdf.name), 'the recording script as a PDF');
  const doc = unzipSync(new Uint8Array((await save('export-voice-word')).bytes)); ok(new TextDecoder().decode(doc['word/document.xml']).includes('Do we have to?'), 'and for Word, with the line in it');
  const xl = unzipSync(new Uint8Array((await save('export-lines')).bytes)); ok(new TextDecoder().decode(xl['xl/worksheets/sheet1.xml']).includes('Do we have to?'), 'every line for Excel');
  const csv = (await save('export-lines-csv')).bytes.toString('utf8'); ok(csv.startsWith('\ufeff') && csv.includes('Do we have to?') && ids.every((x) => csv.includes(x)), 'and for any spreadsheet, each with its id');
  const ink = (await save('export-ink')).bytes.toString('utf8');
  let story = null; try { story = new Compiler(ink).Compile(); } catch (e) { ok(false, `the Ink file compiles: ${e}`); }
  if (story) { let said = ''; while (story.canContinue) said += story.Continue(); ok(said.includes('Do we have to?') && story.currentChoices.map((c) => c.text).join('|') === 'Look under the mat|Go home', 'the Ink file compiles, and offers the same choices'); }
  const yarn = (await save('export-yarn')).bytes.toString('utf8'); ok(/^title: /m.test(yarn) && yarn.includes('-> Look under the mat') && yarn.trimEnd().endsWith('==='), 'and the Yarn Spinner file has them too');

  if (wide) {
    // ----- beside the script, and by keyboard -----
    await p.click('[data-testid=script] > .b[data-t=scene] >> nth=0');
    await p.keyboard.press('Control+k'); await p.keyboard.type('Branch map beside'); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector('.half [data-testid=story-map]'); await p.waitForTimeout(400);
    const here = () => p.$eval('.half .sm-card.here .sm-name b', (e) => e.textContent);
    eq(await here(), 'The hall', 'the map stands beside the script, at the scene the caret is in');
    await p.click('[data-testid=script] > .b[data-t=scene] >> nth=1'); await p.waitForTimeout(500); eq(await here(), 'The cellar', 'and follows it');
    await shot('q13-split');
    await p.click('[data-act=split]'); await p.keyboard.press('Alt+9'); await p.waitForSelector('[data-testid=story-map]'); await p.waitForTimeout(300);
    await p.focus('.sm-card.here'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
    eq(await p.$eval('.sm-card.here .sm-name b', (e) => e.textContent), 'The hall', 'arrow keys go from scene to scene on the map');
    await p.click('.sm-card.here .sm-head', { button: 'right' }); await p.waitForSelector('.menu'); ok(/Play from here/.test(await p.textContent('.menu')) && /Add a choice/.test(await p.textContent('.menu')), 'a card has its menu under the right button'); await shot('q14-menu'); await p.keyboard.press('Escape');
    ok(/The cellar/.test(await p.textContent('[data-testid=story-aside]')), 'the right sidebar says where the scene leads');
    await p.keyboard.press('Alt+p'); await p.waitForSelector('[data-testid=play]'); ok(true, 'Alt+P plays from the scene');
  }
  ok(await fits(), 'nothing sticks out');
  await ctx.close();
}
