// What may never be lost: the last words typed, kept takes, drawings, pictures. The buttons' own
// actions (src/ui/actions.ts and what builds on it) are run in a real browser against the sources,
// so that a write can be made to fail and a sync to stand still at the moment that matters.
// Called by tests/ui.mjs; by itself: node tests/safe.mjs
/* global A, app, D, G, B, Mo, C, T, Sy, De, W, wait, open, mk, draw, picture, comic, full, words */
/* eslint no-redeclare: ["error", { "builtinGlobals": false }] */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const freePort = () => new Promise((done, fail) => { const s = createServer(); s.once('error', fail); s.listen(0, () => { const { port } = s.address(); s.close(() => done(port)); }); });

/** Put into the page: short ways to make a script and to look at what is stored. */
const kit = async () => {
  const [A, S, D, M, G, B, Mo, C, T, Sy, De, W] = await Promise.all(['ui/actions', 'ui/state', 'store/db', 'model/ast', 'model/game', 'ui/book', 'ui/more', 'comic/acts', 'ui/tools', 'ui/syncing', 'ui/desk', 'wide/commands'].map((m) => import(/* @vite-ignore */ `/src/${m}.ts`)));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  Object.assign(window, {
    A, app: S.app, D, M, G, B, Mo, C, T, Sy, De, W, wait,
    open: async (id, format, blocks, more = {}) => { await A.openMade({ ...M.newScript(id, blocks), id, format, ...more }); for (let k = 0; k < 100 && A.editor.peek()[0]?.id !== blocks[0].id; k++) await wait(20); },
    mk: (id, t, x = '') => ({ ...M.makeBlock(t, x), id }),
    draw: (...ns) => ({ w: 100, h: 100, strokes: ns.map((n) => ({ color: 'ink', size: 3, pts: [n, n, 1, n + 9, n + 9, 1] })) }),
    picture: async () => { const c = document.createElement('canvas'); c.width = c.height = 50; return new File([await new Promise((r) => c.toBlob(r))], 'p.png', { type: 'image/png' }); },
    comic: () => [mk('g1', 'scene'), mk('a1', 'shot'), mk('x1', 'action', 'A pier.')],
    /** Every write to one store fails until the answer is called. */
    full: (store) => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (this.name === store) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); }; return () => { IDBObjectStore.prototype.put = put; }; },
    words: (list) => list.map((b) => b.text),
  });
  A.closeSheet();
};

/** One thing each: what to do, and what must be true of it afterwards. */
const CASES = [
  ['opening the script that is open keeps what was typed last', async () => {
    await open('x', 'book', [mk('c1', 'scene', 'One'), mk('p1', 'action', 'First.')]);
    A.editor.rewrite(1, 'First. LAST WORDS', 0, 0);
    A.setDrawer(true);
    await A.openScript('x'); await wait(200);
    const shown = A.editor.peek()[1].text, drawer = app.getState().drawer;
    A.editor.rewrite(0, 'One!', 0, 0); await A.saveNow();
    return { shown, drawer, stored: words((await D.loadScript('x')).blocks) };
  }, { shown: 'First. LAST WORDS', drawer: false, stored: ['One!', 'First. LAST WORDS'] }],
  ['words typed while another script is being opened are saved', async () => {
    await open('y', 'book', [mk('d1', 'scene', 'Other')]);
    await open('x', 'book', [mk('c1', 'scene', 'One')]);
    A.editor.rewrite(0, 'One, then', 0, 0);
    const going = A.openScript('y'), off = app.subscribe((s) => { if (s.saveState === 'saved' && s.script.id === 'x') { off(); queueMicrotask(() => A.editor.rewrite(0, 'One, then two', 0, 0)); } });
    await going;
    return { open: app.getState().script.id, stored: words((await D.loadScript('x')).blocks) };
  }, { open: 'y', stored: ['One, then two'] }],
  ['joining chapters keeps everything on the card, and Undo parts them again', async () => {
    await open('bk', 'book', [mk('c1', 'scene', 'One'), mk('p1', 'action', 'First.'), mk('c2', 'scene', 'Two'), mk('p2', 'action', 'Second.')]);
    A.branchScene('c2'); A.setSceneMeta('c2', { synopsis: 'syn', goal: 500, links: [{ id: 'l', url: 'https://example.org', title: 't' }], pics: [{ id: 'q', name: 'n' }], items: [{ id: 'i', cat: 'props', name: 'lamp' }] });
    A.updateScript({ pins: [{ id: 'pin', blockId: 'c2', sketchId: 'sk', rev: 1, updatedAt: '2026-01-01T00:00:00.000Z' }] });
    B.joinWithPrevious('c2'); await A.saveNow();
    const s = await D.loadScript('bk'), c = s.scenes.c1 ?? {};
    A.undo(); await A.saveNow();
    const u = await D.loadScript('bk');
    A.redo(); await A.saveNow();
    return { takes: c.takes?.map((t) => [t.label, ...words(t.blocks)]), rest: [c.synopsis, c.goal, c.links?.length, c.pics?.length, c.items?.length], pin: s.pins.map((p) => p.blockId), undone: [Object.keys(u.scenes), u.scenes.c2?.takes?.length], again: (await D.loadScript('bk')).scenes.c1.takes.length };
  }, { takes: [['Take A (Two)', 'Two', 'Second.']], rest: ['syn', 500, 1, 1, 1], pin: ['p2'], undone: [['c2'], 1], again: 1 }],
  ['a heading turned into another kind of line leaves its takes with the scene above', async () => {
    await open('sc', undefined, [mk('s1', 'scene', 'INT. A'), mk('l1', 'action', 'One.'), mk('s2', 'scene', 'INT. B'), mk('l2', 'action', 'Two.')]);
    A.branchScene('s2'); await A.saveNow();
    A.editor.place(2); A.setElement('action'); await A.saveNow();
    const s = await D.loadScript('sc');
    return { heads: s.blocks.filter((b) => b.type === 'scene').length, takes: s.scenes.s1?.takes?.map((t) => [t.label, ...words(t.blocks)]) };
  }, { heads: 1, takes: [['Take A (INT. B)', 'INT. B', 'Two.']] }],
  ['a deleted scene comes back with its card', async () => {
    await open('sc', undefined, [mk('s1', 'scene', 'INT. A'), mk('l1', 'action', 'One.'), mk('s2', 'scene', 'INT. B'), mk('l2', 'action', 'Two.')]);
    A.branchScene('s2'); A.setSceneMeta('s2', { synopsis: 'syn' }); A.deleteUnit('s2'); await A.saveNow();
    const gone = Object.keys((await D.loadScript('sc')).scenes);
    A.undo(); await A.saveNow();
    const m = (await D.loadScript('sc')).scenes.s2;
    return { gone, synopsis: m?.synopsis, takes: m?.takes?.length };
  }, { gone: [], synopsis: 'syn', takes: 1 }],
  ['a snapshot brings its drawings back, and Undo takes them away again', async () => {
    await open('cm', 'comic', comic());
    C.saveDrawing('a1', draw(1)); await T.saveInk({ kind: 'pin', blockId: 'x1' }, draw(5).strokes); await A.saveNow(); await Mo.takeSnapshot('good');
    C.saveDrawing('a1', draw(50)); await T.saveInk({ kind: 'pin', blockId: 'x1' }, draw(60).strokes); await A.saveNow();
    const snap = (await Mo.loadSnapshots()).snaps.find((x) => x.name === 'good'), now = async () => { const s = app.getState().script; return [(await D.getSketch(s.comic.panels.a1.sketchId)).strokes[0].pts[0], (await D.getSketch(s.pins[0].sketchId)).strokes[0].pts[0]]; };
    const before = await now();
    app.setState({ sketches: {} });
    await Mo.goBackTo(snap.script, 'good', snap); await A.flushAll();
    const after = await now(), toast = app.getState().toast;
    A.undo(); await A.flushAll();
    return { before, after, whole: toast.startsWith('Everything is as it was then'), undone: (await now())[0], kept: (await Mo.loadSnapshots()).snaps.length };
  }, { before: [50, 60], after: [1, 5], whole: true, undone: 50, kept: 2 }],
  ['going back to a last save, or an old snapshot, says that drawings stay', async () => {
    await open('cm', 'comic', comic());
    C.saveDrawing('a1', draw(1)); await A.flushAll(); A.editor.rewrite(2, 'A quay.', 0, 0); await A.flushAll();
    const back = async () => { const v = (await Mo.loadSnapshots()).saves.find((x) => x.script.comic); await Mo.goBackTo(v.script, 'a save', { at: v.savedAt }); await A.flushAll(); return app.getState().toast; };
    const same = await back();
    await wait(5); C.saveDrawing('a1', draw(50)); await A.flushAll();
    const drawn = await back(), says = (t) => t.includes('the drawings are as they are now');
    const snap = (await Mo.loadSnapshots()).snaps.at(-1), old = { ...snap, id: 'old', name: 'old', at: '2026-01-01T00:00:00.000Z' };
    delete old.ink;
    await D.putSnapshot(old);
    await Mo.goBackTo(old.script, 'old', (await Mo.loadSnapshots()).snaps.find((x) => x.id === 'old')); await A.flushAll();
    return { same: same.startsWith('Everything'), drawn: says(drawn), old: says(app.getState().toast), ink: (await D.getSketch(app.getState().script.comic.panels.a1.sketchId)).strokes[0].pts[0] };
  }, { same: true, drawn: true, old: true, ink: 50 }],
  ['a picture read while a sync runs is put on the page after it', async () => {
    await open('cm', 'comic', comic()); await A.saveNow();
    app.setState({ syncing: true });
    const going = C.addArt(C.pagesNow()[0], [await picture()], () => {}, () => false);
    await wait(700); await A.refreshFromStore(true); app.setState({ syncing: false }); await going; await A.saveNow();
    return !!(await D.loadScript('cm')).comic?.pages.g1?.art;
  }, true],
  ['a scene’s picture too, and it never lands in another script', async () => {
    const scene = () => [mk('s1', 'scene', 'INT. A'), mk('l1', 'action', 'One.')];
    await open('other', undefined, scene()); await open('sc', undefined, scene()); await A.saveNow();
    app.setState({ syncing: true });
    let going = De.addScenePicture('s1', await picture());
    await wait(500); await A.refreshFromStore(true); app.setState({ syncing: false }); await going; await A.saveNow();
    const kept = (await D.loadScript('sc')).scenes.s1?.pics?.length ?? 0;
    going = De.addScenePicture('s1', await picture()); await A.openScript('other'); await going; await A.saveNow();
    return { kept, other: (await D.loadScript('other')).scenes.s1?.pics?.length ?? 0 };
  }, { kept: 1, other: 0 }],
  ['a file brought in while a sync runs is open after it', async () => {
    await open('x', undefined, [mk('s1', 'scene', 'INT. A')]); await A.saveNow();
    app.setState({ syncing: true });
    const going = A.importFile({ name: 'New.fountain', text: 'INT. KITCHEN - DAY\n\nA kettle.\n' });
    await wait(300); await A.refreshFromStore(true); app.setState({ syncing: false }); await going;
    return app.getState().script.title;
  }, 'New'],
  ['a drawing that could not be written is not called saved, and is written later', async () => {
    await open('cm', 'comic', comic()); await A.flushAll();
    const free = full('sketches');
    C.saveDrawing('a1', draw(1)); await A.flushAll(); const first = app.getState().saveState;
    await A.flushAll(); const second = app.getState().saveState;
    A.editor.rewrite(2, 'more', 0, 0); await A.flushAll(); const third = app.getState().saveState, words_ = (await D.loadScript('cm')).blocks[2].text;
    free(); await A.flushAll();
    const id = app.getState().script.comic.panels.a1.sketchId;
    return { first, second, third, words_, later: app.getState().saveState, row: (await D.getSketch(id))?.strokes.length };
  }, { first: 'failed', second: 'failed', third: 'failed', words_: 'more', later: 'saved', row: 1 }],
  ['a script removed while its drawing cannot be written goes to the bin and stays there', async () => {
    await open('other', undefined, [mk('o1', 'scene', 'INT. O')]); await A.flushAll();
    await open('cm', 'comic', comic()); await A.flushAll();
    const free = full('sketches');
    C.saveDrawing('a1', draw(1)); await A.flushAll();
    await A.removeScript('cm'); await wait(200);
    const left = app.getState().script.id !== 'cm';
    A.editor.rewrite(0, 'INT. ONWARD', 0, 0); await A.flushAll();
    const back = !!(await D.loadScript('cm')); free(); await A.flushAll();
    return { left, back, later: app.getState().saveState };
  }, { left: true, back: false, later: 'saved' }],
  ['slanted chosen and not used: the place in the line stays right after leaving the page', async () => {
    const out = [];
    for (const [mark, n] of [['*', 1], ['**', 2]]) {
      await open(`bk${n}`, 'book', [mk('c1', 'scene', 'One'), mk('p1', 'action', 'ab cd ef')]);
      A.setView('write'); await wait(100);
      document.querySelector('[data-testid=script]').focus(); getSelection().collapse(document.querySelectorAll('[data-testid=script] > .b')[1].firstChild, 3); await wait(100);
      B.markWords(mark); await wait(50);
      document.activeElement.blur(); await wait(50);
      A.editor.refocus(); await wait(50);
      document.execCommand('insertText', false, 'X'); await wait(50);
      out.push(A.editor.peek()[1].text);
    }
    return out;
  }, ['ab Xcd ef', 'ab Xcd ef']],
  ['a margin drawing that could not be written is still tied to its line and written later', async () => {
    await open('cm', undefined, [mk('s1', 'scene', 'INT. A'), mk('x1', 'action', 'A pier.')]); await A.flushAll();
    const free = full('sketches');
    await T.saveInk({ kind: 'pin', blockId: 'x1' }, draw(5).strokes).catch(() => {}); await A.flushAll(); const first = app.getState().saveState;
    free(); await A.flushAll();
    const id = app.getState().script.pins[0]?.sketchId;
    return { first, later: app.getState().saveState, row: id ? (await D.getSketch(id))?.strokes.length : null };
  }, { first: 'failed', later: 'saved', row: 1 }],
  ['drawings read in while the stored ones are looked up stay in memory', async () => {
    const ids = [...Array(12)].map((_, i) => `sk${i}`), missing = [];
    for (const id of ids) await D.putSketch({ id, ...draw(1), rev: 1, updatedAt: '2026-01-01T00:00:00.000Z' });
    for (let held = 0; held < 7; held++) for (let m = 1; m < 6; m++) {
      app.setState({ sketches: {} });
      await T.loadSketches(ids.slice(0, held));
      const want = ids.slice(held, held + m);
      await Promise.all([A.refreshFromStore(), T.loadSketches(want)]);
      missing.push(...want.filter((x) => !app.getState().sketches[x]));
    }
    return missing;
  }, []],
  ['drawing on a panel whose drawing is not in memory adds to the stored one', async () => {
    await open('cm', 'comic', comic());
    C.saveDrawing('a1', draw(1, 2, 3)); await A.flushAll();
    const id = app.getState().script.comic.panels.a1.sketchId;
    app.setState({ sketches: {} });
    for (const n of [9, 10]) { const d = C.drawingFor('a1', { w: 100, h: 100 }); C.saveDrawing('a1', { ...d, strokes: [...d.strokes, ...draw(n).strokes] }); }
    await wait(150); await A.flushAll();
    const now = app.getState().script.comic.panels.a1.sketchId, drawn = (await D.getSketch(now)).strokes.length;
    A.undo(); A.undo(); await A.flushAll();
    return { drawn, undone: (await D.getSketch(id)).strokes.length };
  }, { drawn: 5, undone: 3 }],
  ['switching takes, undone and done again: neither version is ever lost', async () => {
    await open('x', 'book', [mk('c1', 'scene', 'One'), mk('p1', 'action', 'Version A.')]);
    A.branchScene('c1'); A.editor.rewrite(1, 'Version B.', 0, 0);
    A.switchTake('c1', app.getState().script.scenes.c1.takes[0].id);
    const out = [], look = async () => { await A.saveNow(); const s = await D.loadScript('x'); out.push([s.blocks[1].text, ...s.scenes.c1.takes.map((t) => t.blocks[1].text)]); };
    await look(); A.undo(); await look(); A.redo(); await look();
    // A take kept since is not undone with it.
    A.branchScene('c1'); A.undo(); await look();
    return out;
  }, [['Version A.', 'Version B.'], ['Version B.', 'Version A.'], ['Version A.', 'Version B.'], ['Version B.', 'Version A.', 'Version A.']]],
  ['a comic page switched and undone keeps the layout and drawings of both versions', async () => {
    await open('cm', 'comic', comic());
    C.saveDrawing('a1', draw(1)); A.branchScene('g1'); C.saveDrawing('a1', draw(1, 2));
    const id = app.getState().script.scenes.g1.takes[0].id, n = async () => { const s = app.getState().script, of = async (list) => (await D.getSketch(s.comic.panels[list.find((b) => b.type === 'shot').id]?.sketchId ?? ''))?.strokes.length ?? 0; return [await of(A.editor.getBlocks()), await of(s.scenes.g1.takes[0].blocks)]; };
    const out = [await n()];
    A.switchTake('g1', id); await A.flushAll(); out.push(await n());
    A.undo(); await A.flushAll(); out.push(await n());
    A.redo(); await A.flushAll(); out.push(await n());
    return out;
  }, [[2, 1], [1, 2], [2, 1], [1, 2]]],
  ['a comic made into a game keeps its links when takes are switched and scenes copied', async () => {
    const t = '2026-01-01T00:00:00.000Z';
    await open('g', 'game', [mk('s1', 'scene', 'Door'), mk('k1', 'shot', 'Knock'), mk('s2', 'scene', 'Cellar'), mk('z', 'action', 'x')], { game: G.setLine(undefined, 'k1', { to: 's2' }, t), comic: { dir: 'rtl', pages: {}, panels: { k1: { bleed: true, rev: 1, updatedAt: t } } } });
    const link = (i) => { const s = app.getState().script, id = A.editor.getBlocks()[i].id; return [s.game.lines[id]?.to ?? null, !!s.comic.panels[id]?.bleed]; };
    A.branchScene('s1');
    for (let k = 0; k < 2; k++) A.switchTake('s1', app.getState().script.scenes.s1.takes[0].id);
    const switched = link(1);
    W.copyScene('s1');
    return { switched, copied: link(3) };
  }, { switched: ['s2', true], copied: ['s2', true] }],
  ['a kept comic page is put back with its layout and drawings', async () => {
    const t = '2026-01-01T00:00:00.000Z', stamp = { rev: 1, updatedAt: t }, lost = [mk('g1', 'scene'), mk('b1', 'shot'), mk('b2', 'shot')];
    await open('cm', 'comic', comic(), { comic: { pages: { tk: { ids: ['b1', 'b2'], cells: { s: 1, d: 'col', k: [{ s: 1 }, { s: 2 }] }, step: 'inks', ...stamp } }, panels: { b1: { sketchId: 'ink1', ...stamp } } }, scenes: { g1: { takes: [{ id: 'tk', label: 'Conflict', blocks: lost, createdAt: t, from: 'conflict' }], ...stamp } } });
    await Sy.restoreKept({ id: 'k', at: t, kind: 'scene', scriptId: 'cm', thingId: 'g1', device: 'PC', label: 'Conflict', text: '', blocks: lost });
    const s = await D.loadScript('cm'), [head, one, two] = s.blocks.slice(-3), p = s.comic.pages[head.id];
    return { ink: s.comic.panels[one.id]?.sketchId, step: p?.step, cells: p?.cells?.k?.length, ids: JSON.stringify(p?.ids) === JSON.stringify([one.id, two.id]) };
  }, { ink: 'ink1', step: 'inks', cells: 2, ids: true }],
  ['a cover read while a sync runs is on the book after it', async () => {
    await open('bk', 'book', [mk('c1', 'scene', 'One')]); await A.saveNow();
    A.openSheet('bookout', 'epub');
    let input;
    for (let k = 0; k < 200 && !(input = document.querySelector('[data-testid=cover-file]')); k++) await wait(20);
    app.setState({ syncing: true });
    const files = new DataTransfer(); files.items.add(await picture()); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(700); await A.refreshFromStore(true); app.setState({ syncing: false });
    await wait(200); await A.saveNow();
    return !!(await D.loadScript('bk')).book?.cover;
  }, true],
];

export async function checkSafe(browser, ok, only) {
  const port = await freePort(), url = `http://localhost:${port}/`;
  const server = spawn('node_modules/.bin/vite', ['--port', String(port), '--strictPort'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  server.stderr.on('data', (x) => { said += x; });
  const stop = () => { try { server.kill(); } catch { /* gone */ } };
  process.on('exit', stop);
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(url)).ok) break; } catch { /* not up yet */ }
      if (i > 120 || server.exitCode !== null) throw new Error('The server for the safety checks did not start (a dev server of this folder that is still running stops it). ' + said);
      await new Promise((r) => setTimeout(r, 250));
    }
    const page = async (f) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const pg = await ctx.newPage(), errors = [];
        pg.on('pageerror', (e) => errors.push(String(e)));
        await pg.goto(url);
        await pg.waitForFunction(async () => (await import('/src/ui/state.ts')).app.getState().ready, null, { timeout: 60000 });
        await pg.waitForLoadState('networkidle');
        return await f(pg, errors);
      } finally { await ctx.close(); }
    };
    // The first visit makes the server put its packages together, and may load the page again.
    await page(async (pg) => { await pg.evaluate(kit).catch(() => {}); await pg.waitForTimeout(1500); });
    for (const [name, run, want] of CASES) {
      if (only && !name.includes(only)) continue;
      const [got, errors] = await page(async (pg, bad) => { await pg.evaluate(kit); return [await pg.evaluate(run).catch((e) => `it stopped: ${e.message}`), bad]; });
      const good = JSON.stringify(got) === JSON.stringify(want) && !errors.length;
      ok(good, `${name}${good ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}${errors.length ? `\n       errors ${errors.join(' | ')}` : ''}`}`);
    }
  } finally { stop(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const require = createRequire(import.meta.url);
  let pw;
  try { pw = require('playwright'); } catch { pw = createRequire(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'))('playwright'); }
  const browser = await pw.chromium.launch();
  let failed = 0;
  await checkSafe(browser, (good, what) => { if (!good) failed++; console.log(`${good ? '  ok  ' : '  FAIL '}${what}`); }, process.argv[2]);
  await browser.close();
  process.exit(failed ? 1 : 0);
}
