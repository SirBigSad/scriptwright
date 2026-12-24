// The app used the way its own words say, by somebody who does exactly what is written and nothing
// else: every short tour is followed word for word. And what went wrong when it was used by hand:
// italic in a book, the caret after a scene is taken out, a panel described on its own line.
// Part of tests/ui.mjs, which calls it at every size. By itself, against a server that is running
// (pnpm vite preview --port 5320): PORT=5320 W=1440 H=900 node tests/use.mjs [part of a name]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** What the last lines of each practice script are when its tour was followed to the letter. */
const TOURS = {
  screenplay: ['scene|INT. LAMP SHOP - DAY', 'action|A lamp goes out.', 'character|Rosa', 'paren|(quietly)', 'dialogue|We are not alone in here.'],
  stage: ['scene|The next morning', 'action|A lamp goes out.', 'character|Rosa', 'dialogue|We are not alone in here.', 'character|Rosa', 'dialogue|~We are not alone in here.'],
  sitcom: ['scene|INT. CAFE - NIGHT', 'action|Priya enters.', 'character|Rosa', 'paren|(whispering)', 'dialogue|We are not alone in here.'],
  radio: ['scene|The bridge. Dawn.', 'shot|SOUND: GULLS, AND A FLAG SNAPPING.', 'character|Rosa', 'paren|(off)', 'dialogue|We are not alone in here.'],
  comic: ['shot|Wide', 'action|Mina finds a wet footprint on the step.', 'character|CAPTION', 'dialogue|We are not alone in here.'],
  game: ['shot|Call down to the boat', 'action|The wind takes her voice.', 'character|INES', 'dialogue|We are not alone in here.'],
  book: ['action|In the morning the timetable said spring.', 'transition|', 'scene|Spring Service', 'action|'],
};
/** What the reader writes where the tour gives no example. */
const OWN = { action: 'A lamp goes out.', character: 'Rosa', dialogue: 'We are not alone in here.', sung: 'We are not alone in here.' };

export async function checkUse({ browser, W, H, wide, PORT, DIR, ok, eq, errors }, only = '') {
  console.log('Used as it says');
  const visit = async (f) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: !wide, isMobile: !wide, acceptDownloads: true }), p = await ctx.newPage();
    p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => errors.push(`use: ${e}`));
    p.on('console', (c) => { if (c.type() === 'error') errors.push(`use: ${c.text()}`); });
    await p.goto(`http://localhost:${PORT}/`);
    await p.waitForSelector('[data-testid=script] > .b');
    await p.waitForTimeout(400);
    const scope = wide ? '.side' : '[data-testid=drawer]';
    const menu = async () => { if (!wide) { await p.click('[data-act=menu]'); await p.waitForSelector('[data-testid=drawer]'); } };
    const row = async (sel) => { await menu(); const s = `${scope} ${sel}`, t = await p.$eval(s, (e) => { const q = e.closest('[role=tabpanel]'); return q?.hidden ? q.id.replace('nav-', '') : null; }).catch(() => null); if (t) await p.click(`[data-rail=${t}]`); await p.click(s); };
    const u = {
      p, row, menu, key: (k) => p.keyboard.press(k), type: (t) => p.keyboard.type(t), wait: (n) => p.waitForTimeout(n), kind: (k) => p.click(`[data-testid=pill] [data-el=${k}]`),
      lines: () => p.$$eval('[data-testid=script] > .b', (els) => els.map((e) => `${e.dataset.t}|${e.textContent}`)),
      cur: async () => { await p.waitForTimeout(350); return p.$eval('[data-testid=script] > .b.cur', (e) => e.textContent); },
      shot: async (n) => { await p.waitForTimeout(300); await p.screenshot({ path: `${DIR}/${n}.png` }); },
      close: async () => { await p.click('[data-testid=sheet] [aria-label=Close]'); await p.waitForSelector('[data-testid=sheet]', { state: 'detached' }); },
      start: async (format, name) => {
        await row('[data-act=new]'); await p.fill('[data-testid=new-title]', name); await p.selectOption('[data-testid=new-format]', format);
        await p.click('[data-testid=sheet] button[type=submit]');
        await p.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent === t, name);
        await p.waitForTimeout(250);
        if (await p.$('[data-act=coach-no]')) await p.click('[data-act=coach-no]');
        await p.click('[data-testid=script] > .b:last-child'); await p.keyboard.press('End');
      },
      /** Types lines, each [kind, words], from the empty line the caret is in. */
      write: async (rows) => { for (const [k, [kind, words]] of rows.entries()) { if (k) await p.keyboard.press('Enter'); await p.click(`[data-testid=pill] [data-el=${kind}]`); if (words) await p.keyboard.type(words); } await p.waitForTimeout(300); },
      tour: async (format) => {
        await row('[data-act=new]'); await p.selectOption('[data-testid=new-format]', format); await p.waitForTimeout(80); await p.click('[data-act=new-guide]');
        await p.waitForSelector(`[data-guide=${format}]`); await p.click('[data-act=guide-tour]'); await u.at(0); await p.waitForTimeout(300);
      },
      at: (n) => p.waitForSelector(`[data-testid=coach][data-step="${n}"]`),
      step: () => p.$eval('[data-testid=coach]', (e) => Number(e.dataset.step)),
      /** The step's words in order: what to press, and the first example of what to type. */
      says: () => p.$eval('[data-testid=coach] p', (e) => {
        const out = [], walk = (n) => { for (const x of n.children) { if (x.matches('kbd')) out.push(['key', x.textContent]); else if (x.dataset.line) out.push(['line', x.dataset.line]); else if (x.dataset.top) out.push(['top', x.dataset.top]); else if (x.matches('code')) out.push(['type', x.textContent]); else walk(x); } };
        walk(e.querySelector('span:not(.coach-ok)'));
        return { does: out, text: e.textContent };
      }),
    };
    try { return await f(u); } finally { await ctx.close(); }
  };
  const part = async (name, f) => { if (only && !name.includes(only)) return; try { await visit(f); } catch (e) { ok(false, `${name}: ${String(e).split('\n').slice(0, 3).join(' ')}`); } };

  // ----- every tour, to the letter -----
  for (const [format, want] of Object.entries(TOURS)) await part(`tour ${format}`, async (u) => {
    const { p } = u;
    await u.tour(format);
    const before = (await u.lines()).length;
    await p.click('[data-act=coach-next]'); await u.at(1); await u.wait(400);
    const steps = await p.$$eval('.coach-dots i', (e) => e.length), said = [];
    for (let n = 1; n < steps - 1; n++) {
      await u.at(n);
      const { does, text } = await u.says(), song = does.some((d) => d[1] === 'lyric');
      let typed = false, line = null, names = 0;
      const put = async (t) => { await u.type(t); await u.wait(80); };
      const mine = async () => { const k = await p.$eval('[data-testid=script] > .b.cur', (e) => e.dataset.t); await put(OWN[k] ?? 'Here we go.'); };
      // The words leave the writer to say who and what: the name first, then the line.
      if (song) { for (const [k, x] of does) { if (k === 'key') { await u.key(x); await u.wait(120); await mine(); } else { await p.click(`[data-act=${x}]`); await u.wait(80); } } typed = true; } else for (const [k, x] of does) {
        if (k === 'key' && !typed) { await u.key(x); await u.wait(120); } else if (k === 'line' && !typed) { line = x; await u.kind(x); await u.wait(80); } else if (k === 'type' && !typed && line) { await put(x); typed = true; } else if (k === 'type' && !typed && !names++) { await put(x); typed = true; } else if (k === 'top' && x !== 'italic') {
          await p.click(`[data-act=${x}]`); await u.wait(250);
          if (x === 'story-to') await p.click('[data-testid=where] .row:has-text("The gallery")');
          if (x === 'plan-draw') { const b = await p.$eval('[data-testid=planner] canvas', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); await p.mouse.move(b.x + b.w * 0.3, b.y + b.h * 0.3); await p.mouse.down(); await p.mouse.move(b.x + b.w * 0.6, b.y + b.h * 0.6, { steps: 6 }); await p.mouse.up(); }
        }
      }
      if (/This is the cast page/.test(text)) await p.click('.front-wrap');
      if (line && !typed && line !== 'transition') await put(OWN[line]);
      if (/This is the cast page/.test(text)) { await p.waitForSelector('[data-testid=front-cast]'); await u.close(); }
      // A step that only tells something has a Next; one that waits goes on by itself, and only then.
      if (await p.$eval('[data-act=coach-next]', (e) => e.textContent === 'Next')) await p.click('[data-act=coach-next]');
      else await u.at(n + 1).catch(() => said.push(`step ${n + 1} did not go on: ${text}`));
      if ((await u.step()) !== n + 1) { said.push(`step ${n + 1} of ${steps} was left at ${await u.step()}`); break; }
    }
    eq(said, [], `the ${format} tour goes on at every step when its words are followed`);
    if (await p.$('[data-act=plan-done]')) await p.click('[data-act=plan-done]');
    const all = await u.lines(), at = all.indexOf(want[0]);
    eq(all.slice(at, at + want.length), want, `and the practice script says what the ${format} tour asked for`);
    eq(all.length, before + want.length - 1, 'with no line too many and none turned into another');
    await u.shot(`u01-tour-${format}`);
  });

  // ----- the same step done wrongly -----
  await part('tour wrong', async (u) => {
    const { p } = u;
    await u.tour('sitcom');
    await p.click('[data-act=coach-next]'); await u.at(1); await u.wait(400);
    await u.kind('scene'); await u.type('INT. CAFE - NIGHT'); await u.at(2);
    await u.key('Enter'); await u.type('Priya enters.'); await u.at(3);
    await u.kind('character'); await u.wait(3000);
    eq([await u.step(), !!(await p.$('[data-testid=coach-turned]'))], [3, true], 'choosing Character on the line just written does not move the tour on, and it says what happened');
    await u.shot('u02-turned');
    if (wide) await u.key('Control+z'); else await p.click('[data-testid=pill] [data-act=undo]');
    await u.wait(300);
    ok(!(await p.$('[data-testid=coach-turned]')) && (await u.lines()).includes('action|Priya enters.'), 'Undo puts the line back and the hint away');
    await u.key('Enter'); await u.kind('character'); await u.type('Rosa'); await u.at(4);
    ok(true, 'and doing it as asked goes on');
    // A button of the strip never keeps the keyboard.
    await u.key('Enter'); await u.kind('paren'); await p.click('[data-act=coach-next]'); await u.at(5);
    await u.type('low voice'); await u.wait(150);
    ok((await u.lines()).some((l) => l.startsWith('paren|') && l.includes('low voice')) && (await u.step()) === 5, 'what is typed after Skip this goes on the page, spaces and all');
    await u.key('Enter'); await u.wait(150);
    eq(await u.step(), 5, 'and Enter there does not press Skip this again');
  });

  // ----- a book: italic on and off -----
  await part('italic', async (u) => {
    const { p } = u, slant = async () => { if (wide) await u.key('Control+i'); else await p.click('[data-testid=pill] [data-act=italic]'); await u.wait(60); };
    await u.start('book', 'Slanted');
    const last = async () => (await u.lines()).at(-1);
    await u.type('She was '); await slant(); await u.type('not'); await slant(); await u.type(' pleased.'); await u.wait(150);
    eq(await last(), 'action|She was *not* pleased.', 'Italic pressed again ends the slanted words');
    await u.key('Enter'); await u.type('Gone.'); await slant(); await u.key('Enter'); await u.type('Next line.'); await u.wait(150);
    eq((await u.lines()).slice(-2), ['action|Gone.', 'action|Next line.'], 'Italic and then Enter leaves no marks on either line');
    await slant(); await u.wait(80); await p.click('[data-testid=script] > .b:nth-last-child(2)'); await u.wait(400);
    eq(await last(), 'action|Next line.', 'Italic with nothing typed leaves nothing behind when the caret goes elsewhere');
    await p.click('[data-testid=script] > .b:last-child'); await u.key('End');
    await slant(); await u.type('Soft words'); await u.key('Enter'); await u.type('After.'); await u.wait(150);
    eq((await u.lines()).slice(-2), ['action|Next line.*Soft words*', 'action|After.'], 'Enter at the end of slanted words closes them on their own line');
    if (wide) {
      await u.key('Enter'); await u.key('Control+b'); await slant(); await u.key('Enter'); await u.type('Plain.'); await u.wait(150);
      eq((await u.lines()).slice(-2), ['action|', 'action|Plain.'], 'bold and italic opened together both go when nothing is typed in them');
    }
    await u.key('Enter'); await slant(); await u.wait(80);
    await p.click('[data-act=pages]'); await p.waitForSelector('.bk-page'); await u.wait(500);
    ok(!(await p.$$eval('.bk-page', (e) => e.map((x) => x.textContent).join(' '))).includes('*'), 'and the printed pages show no stray marks');
    await u.shot('u03-italic');
  });

  // ----- the scene the caret is in taken out -----
  await part('delete', async (u) => {
    const { p } = u;
    await u.start('screenplay', 'Rooms');
    await u.write(Array.from({ length: 14 }, (_, k) => [['scene', `INT. ROOM ${k + 1} - DAY`], ['action', `Something happens in room ${k + 1}.`]]).flat());
    if (wide) await p.click('[data-rail=scenes]');
    const at = async (n) => { await (wide ? p.click(`[data-testid=scene-list] .nv-row:has-text("ROOM ${n} -")`) : u.menu().then(() => p.click(`[data-testid=drawer] .row:has-text("ROOM ${n} -")`))); await u.wait(400); };
    await at(9);
    if (wide) { await p.click('[data-testid=scene-list] .nv-row:has-text("ROOM 9 -")', { button: 'right' }); await p.click('[role=menuitem]:has-text("Delete")'); }
    else { await p.click('[data-act=board]'); await p.click('.board .card:has-text("ROOM 9 -") .text'); await p.click('[data-testid=sheet] [data-act=scene-delete]'); if (await p.$('[data-act=write]')) await p.click('[data-act=write]'); }
    await u.wait(500);
    eq(await u.cur(), 'INT. ROOM 10 - DAY', 'taking out the scene the caret is in leaves the caret on the scene that took its place');
    const seen = await p.evaluate(() => { const r = document.querySelector('[data-testid=script] > .b.cur').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    ok(seen, 'and the page shows it');
    if (wide) {
      ok(/ROOM 10/.test(await p.$eval('[data-testid=scene-list] [aria-current=true]', (e) => e.textContent)) && /^\D*9 of 13/.test(await p.textContent('[data-testid=foot-scene]')), 'the list and the foot name the same one');
      await u.type('X'); await u.wait(100); ok((await u.lines()).includes('scene|XINT. ROOM 10 - DAY'), 'and the keyboard is back on the page'); await u.key('Control+z'); await u.wait(200);
      await u.key('Control+z');
    } else await p.click('[data-testid=pill] [data-act=undo]');
    eq(await u.cur(), 'INT. ROOM 9 - DAY', 'Undo brings the scene back with the caret in it');
    if (!wide) return;
    await at(12); await u.key('Alt+Shift+ArrowUp'); await u.key('Alt+Shift+ArrowUp'); await u.key('Alt+Shift+ArrowUp'); await u.wait(500);
    const y = await p.evaluate(() => { const r = document.querySelector('[data-testid=script] > .b.cur').getBoundingClientRect(); return [document.querySelector('[data-testid=script] > .b.cur').textContent, r.top > 60 && r.bottom < innerHeight - 30]; });
    eq(y, ['INT. ROOM 12 - DAY', true], 'a scene moved with the keyboard stays in sight');
  });
  await part('join', async (u) => {
    const { p } = u;
    await u.start('book', 'Chapters');
    await u.write([['scene', 'One'], ['action', 'First words.'], ['scene', 'Two'], ['action', 'Second words.']]);
    await p.click('[data-testid=script] > .b:nth-last-child(2)'); await u.wait(400);
    if (!wide) return;
    await p.click('[data-act=ins-join]'); await u.wait(400);
    eq(await u.cur(), 'Second words.', 'a chapter joined with the caret on its title leaves the caret in its text');
    await u.type('And '); await u.wait(150);
    ok((await u.lines()).includes('action|And Second words.'), 'and what is typed next goes there');
  });

  // ----- a comic: words on the panel line, a new panel, words with no speaker -----
  await part('comic', async (u) => {
    const { p } = u;
    await u.start('comic', 'Pier');
    await u.write([['scene', 'Spread'], ['shot', 'Wide. A pier at night.'], ['action', 'One lamp is lit.'], ['shot', ''], ['dialogue', 'Who is there?']]);
    await p.click('[data-testid=script] > .b:has-text("A pier at night")'); await u.wait(400);
    await p.click('[data-act=planner]'); await p.waitForSelector('[data-testid=panel-card]');
    if (await p.$('[data-act=plan-page]')) await p.click('[data-act=plan-page]');
    ok(/Wide\. A pier at night\.\s*One lamp is lit\./.test(await p.textContent('[data-testid=panel-card]')), 'words on the panel’s own line are part of what the artist draws');
    await u.shot('u04-panel');
    if (wide) {
      await p.click('[data-act=plan-add]'); await u.wait(400);
      await u.type('News: a dog runs down, laughing.'); await u.wait(900);
      ok((await u.lines()).includes('action|News: a dog runs down, laughing.') && !(await p.$('[data-testid=sheet], [data-testid=reader], .pl-draw')) && !!(await p.$('[data-testid=planner]')), 'typing after + Panel says what the new panel shows, and presses no shortcut');
      await u.shot('u05-new-panel');
      await u.key('Escape');
      await u.key('n'); await u.wait(300); await u.type('Rain.'); await u.key('Enter'); await u.wait(200);
      ok((await u.lines()).includes('action|Rain.') && (await u.lines()).filter((l) => l.startsWith('shot|')).length === 4, 'Escape gives the planner its keys back');
    }
    const strip = await p.$$eval('[data-testid=planner] [data-panel]', (e) => e.length);
    ok(strip >= 2, 'every panel is on the page');
    if (wide) { await p.click('[data-act=plan-read]'); await p.waitForSelector('[data-testid=reader]'); await u.wait(400); ok(!/\btap|swipe/i.test(await p.textContent('.rd-hint')), 'with a mouse the reader speaks of pressing, not of tapping'); await u.shot('u08-reader'); await p.click('[data-act=read-close]'); await u.wait(200); }
    await p.click('[data-act=write]'); await p.click('[data-testid=script] > .b:has-text("Who is there?")'); await u.wait(400);
    await p.click('[data-act=planner]'); await u.wait(400);
    ok(/Speaker not named\s*Who is there\?/.test(await p.textContent('[data-testid=panel-card]')), 'words with no speaker line are in the planner, and it says so');
    await u.menu(); if (wide) { await p.click('[data-rail=scripts]').catch(() => {}); }
    const list = await p.$$eval('[data-testid=script-list] .row', (els) => els.map((e) => e.textContent).find((t) => t.includes('Pier')));
    ok(/2 pages/.test(list ?? ''), `the list of scripts counts a spread as its two pages (${list})`);
  });
  await part('words', async (u) => {
    const { p } = u;
    await u.start('comic', 'Named');
    await u.write([['scene', ''], ['shot', ''], ['action', 'A pier.']]);
    if (!wide) { await u.menu(); ok(!/scene/i.test(await p.textContent('[data-testid=drawer] [data-act=reports]') + await p.textContent('[data-testid=drawer] [data-act=marks]') + await p.textContent('[data-testid=drawer] [data-act=breakdown]')), 'a comic’s menu does not speak of scenes'); await p.click('[data-testid=drawer] .row:has-text("Export")'); } else await u.key('Control+e');
    const said = await p.textContent('[data-act=export-clean]');
    ok(/omitted pages/.test(said) && !/scene/.test(said), 'and its clean copy leaves out omitted pages');
  });
  await part('early', async (u) => {
    if (!wide) return;
    const { p } = u;
    await u.start('comic', 'Early');
    await u.write([['scene', ''], ['dialogue', 'Before anything.'], ['shot', ''], ['action', 'A pier.']]);
    await p.click('[data-testid=script] > .b:has-text("Before anything")'); await u.wait(500);
    ok(!/Panel 0/.test(await p.textContent('.pc')), 'text above the first panel is not called Panel 0');
  });

  // ----- small things on a PC -----
  await part('desk', async (u) => {
    if (!wide) return;
    const { p } = u;
    await u.start('stage', 'Names');
    await u.write([['scene', 'Noon'], ['character', 'Rosa'], ['dialogue', 'Hello.'], ['character', 'Ivo'], ['dialogue', 'Yes.']]);
    await u.key('Enter'); await u.kind('character'); await u.wait(350);
    const off = await p.evaluate(() => { const l = document.querySelector('[data-testid=script] > .b.cur').getBoundingClientRect(), s = document.querySelector('[data-testid=suggest]').getBoundingClientRect(); return Math.abs(l.left + l.width / 2 - s.left); });
    ok(off < 120, `names are offered beside the centred line they are for (${Math.round(off)} px)`);
    await u.shot('u06-names');
    await u.tour('game'); await p.click('[data-act=coach-stop]'); await p.click('[data-act=coach-keep]');
    await p.click('[data-act=story]'); await p.click('[data-act=map-play]'); await p.waitForSelector('[data-testid=play]'); await u.wait(400);
    const where = async () => [await p.$eval('.gp-where', (e) => /\d+/.exec(e.textContent)?.[0]), await p.$eval('[data-testid=scene-list] [aria-current=true] .n', (e) => e.textContent)];
    const seen = [await where()];
    for (let k = 0; k < 4 && await p.$('.gp-choices button'); k++) { await p.click('.gp-choices button >> nth=0'); await u.wait(500); seen.push(await where()); }
    ok(seen.every(([a, b]) => a === b) && new Set(seen.map((s) => s[0])).size > 1, `the list goes along with the play-through (${seen.map((s) => s.join('=')).join(', ')})`);
    ok(!/→\s*→/.test(await p.textContent('.pc')), 'no arrow stands twice');
    await u.shot('u07-play');
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const require = createRequire(import.meta.url);
  let pw;
  try { pw = require('playwright'); } catch { pw = createRequire(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'))('playwright'); }
  const browser = await pw.chromium.launch(), W = +(process.env.W || 412), H = +(process.env.H || 915), errors = [];
  let failed = 0;
  const ok = (good, what) => { if (!good) failed++; console.log(`${good ? '  ok  ' : '  FAIL '}${what}`); };
  const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}${JSON.stringify(a) === JSON.stringify(b) ? '' : `\n       got  ${JSON.stringify(a)}\n       want ${JSON.stringify(b)}`}`);
  await checkUse({ browser, W, H, wide: W >= 900, PORT: +(process.env.PORT || 5320), DIR: process.env.SHOTS_DIR || 'tests/shots', ok, eq, errors }, process.argv[2]);
  await browser.close();
  if (errors.length) { failed++; console.log(errors.join('\n')); }
  process.exit(failed ? 1 : 0);
}
