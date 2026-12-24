// The page planner of a graphic novel in a browser, with mouse and with touch: layouts, a sketch, a
// resize, a balloon, undo, the whole book, a page moved with its drawing, a reload. Part of
// tests/ui.mjs, which calls it at every size.
export async function checkPlanner({ browser, W, H, wide, PORT, DIR, ok, eq, errors }) {
  console.log('The page planner');
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: wide ? 1 : 2, hasTouch: !wide });
  const p = await ctx.newPage();
  const asked = []; // every file fetched, to see what a script that is no comic pays
  p.on('request', (r) => asked.push(r.url()));
  p.on('pageerror', (e) => errors.push(`planner: ${e}`));
  p.on('console', (c) => { if (c.type() === 'error') errors.push(`planner: ${c.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-testid=script] > .b');
  await p.waitForTimeout(500);
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const menu = async () => { if (!wide) { await p.click('[data-act=menu]'); await p.waitForSelector('[data-testid=drawer]'); } };
  const tab = async (sel) => { const t = await p.$eval(sel, (e) => { const q = e.closest('[role=tabpanel]'); return q?.hidden ? q.id.replace('nav-', '') : null; }).catch(() => null); if (t) await p.click(`[data-rail=${t}]`); };
  const shot = async (n) => { await p.waitForTimeout(120); await p.screenshot({ path: `${DIR}/${n}.png` }); };
  const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; });
  const saved = async () => { await p.waitForFunction(() => /saved/.test(document.querySelector('[data-testid=status]').textContent)); await p.waitForTimeout(600); };
  const cdp = wide ? null : await ctx.newCDPSession(p);
  /** A finger on a phone, the mouse on a PC. */
  const drag = async (pts) => {
    if (cdp) {
      const at = ([x, y]) => [{ x, y, id: 1, force: 0.6 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(pts[0]) });
      for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 5; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(pts[i - 1].map((v, j) => v + ((pts[i][j] - v) * k) / 5)) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await p.mouse.move(...pts[0]); await p.mouse.down();
      for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 5 });
      await p.mouse.up();
    }
    await p.waitForTimeout(120);
  };
  const panels = () => p.$$eval('[data-testid=stage] [data-panel]', (els) => els.map((e) => { const r = e.getBoundingClientRect(), s = e.closest('.cp-view').getBoundingClientRect(); return { id: e.dataset.panel, x: r.x - s.x, y: r.y - s.y, w: r.width, h: r.height }; }));
  /** How many strokes are drawn in the panels of the page in hand. */
  const ink = () => p.$$eval('[data-testid=stage] .cp-panel g[transform*=scale] path', (els) => els.length);
  const undo = async () => { if (wide) await p.keyboard.press('Control+z'); else await p.click('[data-act=plan-undo]'); await p.waitForTimeout(150); };
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  ok(!(await p.$('[data-act=planner]')) && !asked.some((u) => /Planner/.test(u)), 'a screenplay has no planner, and nothing of it is loaded');
  await menu(); await tab(`${scope} [data-act=new]`); await p.click(`${scope} [data-act=new]`);
  await p.fill('[data-testid=new-title]', 'Rain City'); await p.selectOption('[data-testid=new-format]', 'comic'); await p.click('[data-testid=sheet] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Rain City');
  await p.waitForSelector('[data-act=coach-no]'); await p.click('[data-act=coach-no]');

  // ----- a page is shared out -----
  await p.click('[data-act=planner]'); await p.waitForSelector('.pl-start');
  await shot('p01-start');
  await p.click('[data-start="4"]'); await p.waitForFunction(() => document.querySelectorAll('[data-testid=stage] [data-panel]').length === 4);
  const four = await panels(), page = await box('[data-testid=stage]');
  ok(four.every((a, i) => a.x >= 0 && a.y >= 0 && a.x + a.w <= page.w + 1 && a.y + a.h <= page.h + 1 && four.every((b, k) => k <= i || a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1)), 'four panels are set out at once, inside the page and none over another');
  ok(four.every((a, i) => !i || a.y > four[i - 1].y + 1 || a.x > four[i - 1].x), 'in the order they are read');
  eq(await p.$$eval('[data-testid=script] > .b', (els) => els.map((e) => e.dataset.t)), ['scene', ...Array(4).fill(['shot', 'action']).flat()], 'and they are Panel lines of the script');

  // ----- the words come from the script -----
  await p.click(`[data-panel="${four[0].id}"]`); await p.waitForTimeout(100);
  if (wide) await p.keyboard.press('w'); else await p.click('[data-act=plan-write]');
  await p.waitForSelector('[data-testid=write-view]', { state: 'visible' }); await p.waitForTimeout(150);
  await p.click('[data-testid=script] > .b:nth-child(3)'); await p.keyboard.type('Rain on a tin roof.'); await p.keyboard.press('Enter');
  await p.click('[data-testid=pill] [data-el=character]'); await p.keyboard.type('Ada'); await p.keyboard.press('Enter'); await p.keyboard.type('It never stops here.');
  await p.waitForTimeout(150);
  await p.click('[data-act=planner]'); await p.waitForSelector('[data-testid=stage]');
  await p.waitForFunction(() => /NEVER/.test(document.querySelector('[data-testid=stage] svg')?.textContent ?? ''));
  ok(/IT\s*NEVER\s*STOPS/.test((await p.textContent('[data-testid=stage] svg')).replace(/\s+/g, ' ')) && (await p.$$('[data-testid=stage] [data-spot]')).length === 1, 'a balloon with the script’s own words stands in the panel');
  const card = await p.textContent('[data-testid=panel-card]');
  ok(/Rain on a tin roof/.test(card) && /Ada|ADA/.test(card) && /It never stops here/.test(card), 'and the panel’s words can be read beside it');

  // ----- a sketch -----
  const [one] = await panels();
  if (wide) { await p.click(`[data-panel="${one.id}"]`, { position: { x: 12, y: one.h - 12 } }); await p.keyboard.press('d'); } else await p.click('[data-act=plan-draw]');
  await p.waitForSelector('[data-testid=planner-draw]'); await p.waitForTimeout(150);
  const c = await box('[data-testid=planner-draw]');
  if (!wide) ok(c.w > W * 0.85, 'on a phone the panel fills the width to draw in');
  const line = (y) => [[c.x + c.w * 0.3, c.y + c.h * y], [c.x + c.w * 0.5, c.y + c.h * (y + 0.1)], [c.x + c.w * 0.7, c.y + c.h * y]];
  await drag(line(0.5)); await drag(line(0.65)); await drag(line(0.8));
  eq(await ink(), 3, wide ? 'three lines drawn with the mouse' : 'three lines drawn with a finger');
  await shot('p02-draw');
  await p.click('[data-act=draw-undo]'); await p.waitForTimeout(80); eq(await ink(), 2, 'Undo takes the last line back');
  await p.click('[data-act=draw-redo]'); await p.waitForTimeout(80); eq(await ink(), 3, 'Redo brings it again');
  await p.click('[data-act=draw-rub]'); await drag([[c.cx, c.y + c.h * 0.84], [c.cx, c.y + c.h * 0.95]]); await p.click('[data-act=draw-rub]');
  eq(await ink(), 2, 'the eraser takes the line it touches');
  ok(await fits(), 'nothing sticks out while drawing');
  await p.click('[data-act=plan-done]'); await p.waitForSelector('[data-testid=planner-draw]', { state: 'detached' });

  // ----- an edge -----
  const edge = await box('[data-testid=stage] .cp-edge.down'), before = await panels(), art = () => p.$eval('[data-testid=stage] .cp-panel g[transform*=scale]', (e) => e.getBoundingClientRect().height);
  const artWas = await art();
  await drag([[edge.cx, edge.cy], [edge.cx, edge.cy + 24], [edge.cx, edge.cy + 48]]);
  const after = await panels();
  ok(after[0].h > before[0].h + 30 && after[1].y > before[1].y + 30 && Math.abs(after[3].y + after[3].h - before[3].y - before[3].h) < 1.5, 'an edge is dragged: one row grows, the next gives way, the page stays full');
  ok(await art() >= artWas - 1 && await ink() === 2, 'the drawing stays with its panel');
  await undo();
  ok(Math.abs((await panels())[0].h - before[0].h) < 1.5 && await ink() === 2, 'one undo puts the edge back, and leaves the drawing');

  // ----- a balloon -----
  const say = await box('[data-spot]'), dx = Math.round(one.w * 0.25);
  await drag([[say.cx, say.cy], [say.cx + dx / 2, say.cy + 10], [say.cx + dx, say.cy + 20]]);
  const moved = await box('[data-spot]');
  ok(Math.abs(moved.cx - say.cx - dx) < 8 && Math.abs(moved.cy - say.cy - 20) < 8, 'a balloon goes where it is dragged');
  if (!(await p.$('[data-testid=tail]'))) await p.click('[data-spot]');
  await p.waitForSelector('[data-testid=tail]');
  const tip = await box('[data-testid=tail]'), first = await box(`[data-panel="${one.id}"]`), to = [first.x + first.w * 0.3, first.y + first.h * 0.85];
  await drag([[tip.cx, tip.cy], to]);
  const tail = await box('[data-testid=tail]');
  ok(Math.hypot(tail.cx - to[0], tail.cy - to[1]) < 8, 'and its tail points where it is put');
  await shot('p03-balloon');

  // ----- ready-made layouts -----
  await p.click('[data-act=plan-shapes]'); await p.waitForSelector('.pl > [data-testid=shapes]');
  const ready = await p.$$('.pl > [data-testid=shapes] [data-ready]');
  await shot('p04-layouts');
  await ready[1].click(); await p.waitForTimeout(150);
  ok(ready.length >= 3 && JSON.stringify((await panels()).map((x) => [Math.round(x.x), Math.round(x.y)])) !== JSON.stringify(before.map((x) => [Math.round(x.x), Math.round(x.y)])) && await ink() === 2, 'another layout is one press, and the drawing goes with its panel');
  await p.click('[data-act=plan-shapes]'); await p.waitForSelector('.pl > [data-testid=shapes]', { state: 'detached' });

  // ----- a panel leaves, its drawing does not -----
  const menuFor = async (id) => { if (wide) await p.click(`[data-panel="${id}"]`, { button: 'right', position: { x: 8, y: 40 } }); else { await p.click('[data-act=plan-more]'); await p.waitForSelector('[data-testid=plan-menu]'); } };
  const pick = (t) => p.click(`${wide ? '[role=menu]' : '[data-testid=plan-menu]'} button:has-text("${t}")`);
  await p.click(`[data-panel="${one.id}"]`, { position: { x: 10, y: 40 } });
  await menuFor(one.id); await shot('p05-menu'); await pick('Remove the panel'); await p.waitForTimeout(200);
  eq([(await panels()).length, !!(await p.$('[data-testid=strays] svg'))], [3, true], 'a panel is removed, and its drawing waits under the page');
  await undo();
  eq([(await panels()).length, await ink(), !!(await p.$('[data-testid=strays]'))], [4, 2, false], 'one undo brings back the panel, its lines and its drawing');

  // ----- more pages, and the book -----
  await p.click('[data-act=plan-book]'); await p.waitForSelector('[data-testid=openings]');
  await p.click('[data-act=plan-add-page]'); await p.waitForFunction(() => document.querySelectorAll('[data-thumb]').length === 2);
  await p.click('[data-act=plan-page]'); await p.waitForSelector('.pl-start'); await p.click('[data-start="2"]'); await p.waitForFunction(() => document.querySelectorAll('[data-testid=stage] [data-panel]').length === 2);
  await p.click('[data-act=plan-book]'); await p.waitForSelector('[data-testid=openings]'); await p.waitForTimeout(400);
  const thumbs = () => p.$$eval('[data-thumb]', (els) => els.map((e) => [e.dataset.thumb, e.querySelectorAll('.cp-panel g[transform*=scale] path').length]));
  const two = await thumbs();
  eq(two.map((x) => x[1]), [2, 0], 'the book shows both pages, the first with its drawing');
  await shot('p06-book');
  const grips = await p.$$eval('.pl-cell [data-grip]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })), second = await box(`[data-thumb="${two[1][0]}"]`);
  await drag([[grips[0].x, grips[0].y], [grips[0].x + 5, grips[0].y + 12], [second.x + second.w * 0.7, second.cy], [second.x + second.w * 0.8, second.cy + 6]]);
  await p.waitForTimeout(250);
  eq(await thumbs(), [two[1], two[0]], 'the first page is dragged behind the second, and its drawing goes with it');
  await undo(); eq(await thumbs(), two, 'undo puts it back');
  await p.$eval('.pl-cell [data-grip]', (e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(100);
  const g2 = await box('.pl-cell [data-grip]'), last = await box(`[data-thumb="${two[1][0]}"]`), low = Math.min(last.cy, H - 90);
  await drag([[g2.cx, g2.cy], [g2.cx + 5, g2.cy + 12], [last.x + last.w * 0.7, low - 6], [last.x + last.w * 0.8, low]]); await p.waitForTimeout(250);
  eq(await thumbs(), [two[1], two[0]], 'and it can be dragged there again');
  ok(await fits(), 'nothing sticks out in the book');

  // ----- kept -----
  await saved(); await p.reload(); await p.waitForSelector('[data-testid=planner]'); await p.waitForTimeout(500);
  await p.click('[data-act=plan-book]'); await p.waitForSelector('[data-testid=openings]'); await p.waitForTimeout(500);
  eq((await thumbs()).map((x) => x[1]), [0, 2], 'after a restart the pages, the layout and the drawing are as they were left');
  await p.click(`[data-thumb="${two[0][0]}"]`); await p.waitForSelector('[data-testid=stage]'); await p.waitForTimeout(300);
  const again = await box('[data-spot]'), home = await box(`[data-panel="${one.id}"]`);
  ok(again.cx > home.x + home.w * 0.3, 'and the balloon is where it was put');

  // ----- turning pages, a spread -----
  if (cdp) {
    const s = await box('[data-testid=stage]'), y = Math.min(H - 120, s.y + s.h * 0.6), at = await p.textContent('[data-testid=plan-where] b');
    await drag([[W * 0.3, y], [W * 0.6, y], [W * 0.85, y]]);
    ok((await p.textContent('[data-testid=plan-where] b')) !== at, 'a finger across the page turns it');
    await p.click('[data-act=plan-next]');
  }
  ok(/left-hand/i.test(await p.textContent('[data-testid=plan-turn]')), 'the planner says which side of the turn the page is on');
  const nameless = await p.$$eval('.pl button, .pl [role=separator], .pl [role=slider]', (els) => els.filter((e) => !(e.getAttribute('aria-label') || e.title || e.textContent.trim())).length);
  eq(nameless, 0, 'every control in the planner has a name');
  if (!wide) {
    const small = await p.$$eval('.pl-bar button, .pl-top button', (els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && (r.width < 40 || r.height < 40)).length);
    eq(small, 0, 'and its buttons are large enough for a thumb');
  }

  // ----- a hostile name stays text -----
  await p.click('[data-act=write]'); await p.waitForSelector('[data-testid=write-view]', { state: 'visible' });
  await p.$$eval('[data-testid=script] > .b', (els) => els.find((e) => e.textContent.startsWith('Rain on')).scrollIntoView({ block: 'center' }));
  await p.click('[data-testid=script] > .b:has-text("It never stops")'); await p.keyboard.press('End'); await p.keyboard.type(' <img src=x onerror=alert(1)>');
  await p.click('[data-act=planner]'); await p.waitForSelector('[data-testid=stage]'); await p.waitForTimeout(300);
  ok(!(await p.$('.pl img')) && /IMG/.test(await p.textContent('[data-testid=stage] svg')), 'words that look like markup are only words');

  if (wide) {
    // ----- beside the script -----
    await p.click('[data-act=write]'); await p.waitForSelector('[data-testid=write-view]', { state: 'visible' });
    await p.keyboard.press('Control+k'); await p.keyboard.type('planner beside'); await p.waitForTimeout(100); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-testid=planner]'); await p.waitForTimeout(300);
    ok(await p.isVisible('[data-testid=script]'), 'the planner stands beside the script');
    const shown = () => p.$eval('[data-testid=planner]', (e) => e.dataset.page);
    await p.click('[data-testid=script] > .b[data-t=scene]'); await p.waitForTimeout(200); const a = await shown();
    await p.$$eval('[data-testid=script] > .b[data-t=scene]', (els) => els[1].scrollIntoView({ block: 'center' })); await p.click('[data-testid=script] > .b[data-t=scene] >> nth=1'); await p.waitForTimeout(200);
    ok(a !== await shown(), 'and shows the page the caret is in');
    await shot('p07-beside');
    // ----- with the keyboard alone -----
    await p.keyboard.press('Alt+8'); await p.waitForTimeout(300);
    ok(!!(await p.$('[data-act=plan-draw]')), 'Alt+8 opens the planner');
    await p.focus('[data-testid=stage] [data-panel]'); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
    eq(await p.$eval('[data-panel][aria-pressed=true]', (e) => e.dataset.n), '2', 'the arrow keys go from panel to panel');
    const n = (await panels()).length; await p.keyboard.press('n'); await p.waitForTimeout(200);
    eq((await panels()).length, n + 1, 'N adds a panel'); await undo(); eq((await panels()).length, n, 'and Ctrl+Z takes it away');
    await p.focus('[data-testid=stage] .cp-edge'); const w0 = JSON.stringify(await panels()); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
    ok(JSON.stringify(await panels()) !== w0, 'an edge can be moved with the arrow keys');
    for (const [x, y] of [[1024, 700], [1920, 1080], [W, H]]) {
      await p.setViewportSize({ width: x, height: y }); await p.waitForTimeout(350);
      const over = await p.$$eval('.pl-top > *, .pl-tools > *', (els) => { const s = document.querySelector('.stage').getBoundingClientRect(); return els.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > s.right + 1 || r.left < s.left - 1); }).length; });
      ok(over === 0 && await fits(), `at ${x}x${y} the planner fits its window`);
      await shot(`p08-planner-${x}`);
    }
  }
  // ----- another format has no planner -----
  await menu(); await tab(`${scope} .row:has-text("Look")`); await p.click(`${scope} .row:has-text("Look")`); await p.selectOption('[data-testid=look-format]', 'screenplay'); await p.waitForTimeout(150); await p.click('[data-testid=sheet] [aria-label=Close]');
  ok(!(await p.$('[data-testid=planner]')) && await p.isVisible('[data-testid=write-view]'), 'made into a screenplay, the script is shown as one');
  await menu(); await tab(`${scope} .row:has-text("Look")`); await p.click(`${scope} .row:has-text("Look")`); await p.selectOption('[data-testid=look-format]', 'comic'); await p.waitForTimeout(150); await p.click('[data-testid=sheet] [aria-label=Close]');
  await p.click('[data-act=planner]'); await p.click('[data-act=plan-book]'); await p.waitForTimeout(500);
  eq((await thumbs()).map((x) => x[1]), [0, 2], 'and made into a graphic novel again, its layouts and drawings are all there');

  // ----- the short tour, done by doing it -----
  const at = (n) => p.waitForSelector(`[data-testid=coach][data-step="${n}"]`, { timeout: 8000 });
  await menu(); await tab(`${scope} [data-act=guide]`); await p.click(`${scope} [data-act=guide]`); await p.waitForSelector('[data-guide=comic]');
  const pins = await p.$$eval('[data-art-pin]', (els) => els.map((e) => e.dataset.artPin));
  const onScript = await p.$$eval('[data-pin]', (els) => els.map((e) => e.dataset.pin));
  ok(pins.length > 3 && pins.every((x) => onScript.includes(x)), `the drawn page in the guide has the same numbers on it as its script (${pins} of ${onScript})`);
  await p.click('[data-art-pin="6"]'); eq(await p.$eval('[data-part="6"]', (e) => e.getAttribute('aria-pressed')), 'true', 'and pressing one explains it');
  await p.click('[data-act=guide-tour]'); await at(0); await p.waitForTimeout(250); await p.click('[data-act=coach-next]'); await at(1); await p.waitForTimeout(450);
  await p.click('[data-testid=pill] [data-el=shot]'); await p.keyboard.type('Wide'); await at(2);
  await p.keyboard.press('Enter'); await p.keyboard.type('A wet footprint on the step.'); await at(3);
  await p.keyboard.press('Enter'); await p.waitForTimeout(100); await p.click('[data-testid=pill] [data-el=character]'); await p.keyboard.type('Mina'); await at(4);
  await p.keyboard.press('Enter'); await p.keyboard.type('Again?'); await at(5);
  await p.click('[data-act=pages]'); await at(6); await shot('p09-pages');
  await p.click('[data-act=planner]'); await at(7); await p.waitForTimeout(250);
  ok(/AGAIN/.test(await p.textContent('[data-testid=stage] svg')), 'the tour leads to the planner, and the panel just written is there with its words');
  await shot('p10-tour');
  await p.click('[data-act=plan-draw]'); await p.waitForSelector('[data-testid=planner-draw]'); await p.waitForTimeout(150);
  const s2 = await box('[data-testid=planner-draw]'); await drag([[s2.x + s2.w * 0.3, s2.y + s2.h * 0.7], [s2.x + s2.w * 0.6, s2.y + s2.h * 0.8]]);
  await p.waitForTimeout(300); await p.click('[data-act=plan-done]'); await at(8);
  await p.click('[data-act=plan-book]'); await p.waitForSelector('[data-testid=openings]'); await p.waitForTimeout(400); await shot('p11-tour-book');
  // Only pages near the window are drawn, so each is looked at in turn.
  const inked = [];
  for (const [id] of await thumbs()) { await p.$eval(`[data-thumb="${id}"]`, (e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); inked.push((await thumbs()).find((x) => x[0] === id)[1] > 0); }
  eq(inked, [true, true, true, true], 'the practice comic has its rough drawings in the book');
  await p.click('[data-act=coach-next]'); await at(9); await p.click('[data-act=coach-throw]');
  await p.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent === 'Rain City');
  ok(true, 'and thrown away, the writer’s own script is back');
  await ctx.close();
}
