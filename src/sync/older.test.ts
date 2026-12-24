// This device next to one that still runs build 26, the last release before books, games and the page
// planner. tests/build26.mjs is that build's own code, so what is tested here is what really happens:
// it drops what it does not know and sends the rest back with the script's own stamp unchanged.
import { describe, expect, it } from 'vitest';
import * as old from '../../tests/build26.mjs';
import { fakeHub } from '../../tests/fakehub.mjs';
import type { FakeHub } from '../../tests/fakehub.mjs';
import type { Block, Script } from '../model/ast';
import { newScript } from '../model/ast';
import { lineIds, setLine, setVar } from '../model/game';
import { tidyScript } from '../model/tidy';
import { makeBackup, readBackup } from './backup';
import { syncOnce, toFiles } from './engine';
import type { SyncDeps, SyncState } from './engine';
import { Hub } from './github';
import { LATE, markLate } from './marks';
import { emptyLibrary, mergeLibrary, stable } from './merge';
import type { Kept, Library } from './merge';

const T = (n: number) => `2026-01-${String(n).padStart(2, '0')}T10:00:00.000Z`;
const blk = (id: string, type: Block['type'], text: string): Block => ({ id, type, text, rev: 1, updatedAt: T(1), deviceId: 'base' });
const stamp = { rev: 1, updatedAt: T(1) };
const made = (id: string, blocks: Block[], more: Partial<Script>): Script => tidyScript(JSON.parse(JSON.stringify(markLate(undefined, { ...newScript(id, blocks), id, createdAt: T(1), updatedAt: T(1), rev: 1, ...more }))));

const game = made('game', [blk('s1', 'scene', 'The door'), blk('c1', 'shot', 'Knock'), blk('c2', 'shot', 'Leave'), blk('s2', 'scene', 'The cellar'), blk('n', 'character', 'KAY'), blk('d', 'dialogue', 'Dark.')], {
  format: 'game', pageSet: { lineIds: true },
  game: { ...setLine(setLine(setVar(undefined, { id: 'k', name: 'Has the key', kind: 'flag', start: false, ...stamp }), 'c1', { to: 's2', if: [{ var: 'k', op: 'is', value: true }] }, T(1)), 'c2', { to: 'end', once: true }, T(1))!, ids: { d: 'AAAAA-BBBBB' }, map: { s2: { x: 40, y: 90, ...stamp } } },
});
const book = made('book', [blk('b1', 'scene', 'One'), blk('p1', 'action', 'It *rained*.'), blk('b2', 'scene', 'Two'), blk('p2', 'action', 'It stopped.')], {
  format: 'book', pageSet: { chapterWords: true }, book: { goal: 80000, trim: '6x9' },
  scenes: { b1: { ...stamp, goal: 3000 }, b2: { ...stamp, goal: 4000, synopsis: 'Sun' } },
  titlePage: { title: 'book', credit: '', author: 'A. Writer', source: '', draft: '', contact: '', issue: 'A novel' },
});
const comic = made('comic', [blk('g1', 'scene', ''), blk('a1', 'shot', ''), blk('x1', 'action', 'A pier.'), blk('a2', 'shot', ''), blk('x2', 'action', 'A gull.')], {
  format: 'comic', pageSet: { noNumbers: true },
  comic: { dir: 'rtl', pages: { g1: { ids: ['a1', 'a2'], cells: { d: 'h', at: [0.4], of: [{ p: 0 }, { p: 1 }] } as never, step: 'inks', art: { id: 'pic1', w: 10, h: 20 }, ...stamp } as never }, panels: { a1: { sketchId: 'ink1', bleed: true, ...stamp } as never } },
});
const stage = made('stage', [blk('t1', 'scene', ''), blk('t2', 'action', 'A kitchen.')], { format: 'stage', pageSet: { actPages: true }, front: { cast: [{ name: 'ANN', who: 'a cook' }], place: 'A kitchen', time: 'Now', notes: '', ...stamp } });
const ALL = [game, book, comic, stage];
const library = (): Library => ({ ...emptyLibrary(), scripts: ALL.map((s) => tidyScript(JSON.parse(JSON.stringify(s)))), sketches: [{ id: 'ink1', w: 4, h: 4, strokes: [], ...stamp }] });
/** What an app up to build 26 cannot hold of a script. */
const late = (s: Script | undefined) => (s ? { ...Object.fromEntries(LATE.map((k) => [k, s[k]])), issue: s.titlePage.issue, goals: Object.fromEntries(Object.entries(s.scenes).filter(([, m]) => m.goal).map(([id, m]) => [id, m.goal])) } : null);

let clock = 0;
function device(name: string, hub: FakeHub, build: 26 | 'today') {
  const d = {
    lib: emptyLibrary() as Library, state: null as SyncState | null, kept: [] as Kept[], build,
    async sync() {
      const deps = {
        repo: 'me/scripts', device: name, now: () => `2026-02-01T00:${String(Math.floor(++clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}.000Z`,
        // Storage as the app has it: what is read back has been through that build's own repairs.
        local: async () => ({ ...d.lib, scripts: d.lib.scripts.map((s) => (d.build === 26 ? old.tidyScript : tidyScript)(JSON.parse(JSON.stringify(s)))) }),
        apply: async (merged: Library, kept: Kept[]) => { d.lib = merged; d.kept.push(...kept); },
        state: async () => (d.state ? { ...d.state, base: { ...d.state.base, scripts: d.state.base.scripts.map(d.build === 26 ? old.tidyScript : tidyScript) } } : null),
        setState: async (s: SyncState) => { d.state = s; },
      };
      const at = { owner: 'me', repo: 'scripts' };
      return d.build === 26 ? old.syncOnce({ ...deps, hub: new old.Hub(at, 'good-token', hub.fetch) }) : syncOnce({ ...deps, hub: new Hub(at, 'good-token', hub.fetch) } as SyncDeps);
    },
    get: (id: string) => d.lib.scripts.find((s) => s.id === id)!,
    /** A change written on this device, stored as its build stores it. */
    edit(id: string, n: number, f: (s: Script) => Partial<Script>) {
      d.lib = { ...d.lib, scripts: d.lib.scripts.map((s) => { if (s.id !== id) return s; const next = { ...s, ...f(s), rev: s.rev + 1, updatedAt: T(n) }; for (const k of LATE) if (next[k] === undefined) delete next[k]; return d.build === 26 ? next : markLate(s, next); }) };
    },
  };
  return d;
}
const reword = (s: Script, id: string, text: string, n: number, dev: string): Partial<Script> => ({ blocks: s.blocks.map((b) => (b.id === id ? { ...b, text, rev: b.rev + 1, updatedAt: T(n), deviceId: dev } : b)) });
/** The first script two libraries do not agree on (their order in the list does not matter). */
const differ = (a: Library, b: Library): string => { const B = new Map(b.scripts.map((s) => [s.id, s])); return a.scripts.filter((s) => stable(s) !== stable(B.get(s.id))).map((s) => Object.keys(s).filter((k) => stable(s[k as keyof Script]) !== stable(B.get(s.id)?.[k as keyof Script])).map((k) => `${s.id}.${k}`).join()).join(); };
const intact = (lib: Library) => { for (const s of ALL) expect(late(lib.scripts.find((x) => x.id === s.id))).toEqual(late(s)); };

describe('a device on build 26 beside this one', () => {
  it('build 26 really does drop all of it, and sends what is left back with the same stamp', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync();
    const left = JSON.parse(hub.files()['scripts/game.json']) as Script;
    expect(left.game ?? left.format ?? left.pageSet ?? left.marks).toBeUndefined();
    expect([left.rev, left.updatedAt]).toEqual([game.rev, game.updatedAt]);
    expect(left.blocks.map((b) => b.text)).toEqual(game.blocks.map((b) => b.text));
  });
  it('today’s device first: nothing is lost here, however often the two sync', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync();
    for (let i = 0; i < 3; i++) { await phone.sync(); await pc.sync(); intact(pc.lib); }
    expect(pc.kept).toEqual([]); expect(phone.kept).toEqual([]);
    intact((await readBackup(await makeBackup(pc.lib, 'PC', T(9)))).library);
    // The same words on both.
    for (const s of ALL) expect(phone.get(s.id).blocks.map((b) => b.text)).toEqual(s.blocks.map((b) => b.text));
  });
  it('the old device first: a script begun there gets its new parts here and keeps them', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    phone.lib = { ...old.emptyLibrary(), scripts: library().scripts.map((s) => old.tidyScript(JSON.parse(JSON.stringify(s)))) };
    await phone.sync(); await pc.sync();
    for (const s of ALL) pc.edit(s.id, 2, () => ({ format: s.format, pageSet: s.pageSet, front: s.front, comic: s.comic, game: s.game, book: s.book, scenes: s.scenes, titlePage: s.titlePage }));
    await phone.sync(); await pc.sync(); await phone.sync(); await pc.sync();
    intact(pc.lib);
  });
  it('words changed on the old device come here, and what stands beside them stays', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync();
    phone.edit('game', 3, (s) => reword(s, 'd', 'So dark.', 3, 'phone'));
    phone.edit('book', 3, (s) => ({ titlePage: { ...s.titlePage, author: 'B. Writer' }, scenes: { ...s.scenes, b2: { ...s.scenes.b2, synopsis: 'Sun again', rev: 2, updatedAt: T(3) } } }));
    pc.edit('game', 4, (s) => ({ game: setLine(s.game, 'c2', { to: 's1' }, T(4)) }));
    await phone.sync(); await pc.sync(); await phone.sync(); await pc.sync();
    expect(pc.get('game').blocks.find((b) => b.id === 'd')!.text).toBe('So dark.');
    expect(pc.get('game').game!.lines).toMatchObject({ c1: { to: 's2' }, c2: { to: 's1' } });
    expect(pc.get('book').titlePage).toMatchObject({ author: 'B. Writer', issue: 'A novel' });
    expect(pc.get('book').scenes).toMatchObject({ b1: { goal: 3000 }, b2: { goal: 4000, synopsis: 'Sun again' } });
    expect(pc.get('book').book).toEqual(book.book);
    expect(pc.kept).toEqual([]);
  });
  it('a format that build 26 knows, picked there, is a choice; what was there before is still kept', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync();
    phone.edit('book', 3, () => ({ format: 'stage' }));
    phone.edit('stage', 3, () => ({ format: undefined }));
    await phone.sync(); await pc.sync();
    expect(pc.get('book').format).toBe('stage'); expect(pc.get('book').book).toEqual(book.book);
    expect(pc.get('stage').format).toBeUndefined(); expect(pc.get('stage').front).toEqual(stage.front);
  });
  it('taken out here, it stays out, with the old device syncing in between', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync(); await pc.sync();
    pc.edit('stage', 3, () => ({ front: undefined, pageSet: undefined }));
    pc.edit('book', 3, (s) => ({ format: undefined, book: undefined, titlePage: { ...s.titlePage, issue: '' }, scenes: { ...s.scenes, b1: { ...s.scenes.b1, goal: 0, rev: 2, updatedAt: T(3) } } }));
    for (let i = 0; i < 2; i++) { await phone.sync(); await pc.sync(); }
    expect([pc.get('stage').front, pc.get('stage').pageSet, pc.get('book').format, pc.get('book').book]).toEqual([undefined, undefined, undefined, undefined]);
    expect([pc.get('book').titlePage.issue || '', pc.get('book').scenes.b1.goal || 0]).toEqual(['', 0]);
  });
  it('two devices of today: what is taken out on one goes on the other', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), tab = device('Tablet', hub, 'today');
    pc.lib = library();
    await pc.sync(); await tab.sync();
    expect(differ(tab.lib, pc.lib)).toBe('');
    tab.edit('stage', 3, () => ({ front: undefined }));
    tab.edit('game', 3, () => ({ game: undefined, format: undefined }));
    tab.edit('book', 3, (s) => ({ scenes: { ...s.scenes, b1: { ...s.scenes.b1, goal: 0, rev: 2, updatedAt: T(3) } } }));
    await tab.sync(); await pc.sync();
    expect([pc.get('stage').front, pc.get('game').format, pc.get('book').scenes.b1.goal || 0]).toEqual([undefined, undefined, 0]);
    // A line's id is the one thing that is never taken away (merge.ts).
    expect(pc.get('game').game).toEqual({ vars: [], lines: {}, ids: game.game!.ids });
    // And put back again: it comes back, and one line of it taken out later goes too.
    tab.edit('game', 4, () => ({ game: game.game, format: 'game' }));
    await tab.sync(); await pc.sync();
    expect(pc.get('game').game).toEqual(game.game);
    tab.edit('game', 5, (s) => { const lines = { ...s.game!.lines }; delete lines.c1; return { game: { ...s.game!, lines } }; });
    await tab.sync(); await pc.sync();
    expect(Object.keys(pc.get('game').game!.lines)).toEqual(['c2']);
    expect(differ(tab.lib, pc.lib)).toBe('');
  });
  it('the old device is updated and writes before this one syncs again: what it had lost is not lost here', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync();
    phone.build = 'today';
    // It shows a screenplay there; the writer makes it a game again and links one choice anew.
    phone.edit('game', 3, () => ({ format: 'game', game: setLine(undefined, 'c2', { to: 's2' }, T(3)) }));
    phone.edit('book', 3, (s) => reword(s, 'p2', 'It stopped at last.', 3, 'phone'));
    phone.edit('stage', 3, () => ({ pageSet: { noWho: true } }));
    await phone.sync(); await pc.sync(); await phone.sync();
    for (const d of [pc, phone]) {
      expect(d.get('game').format).toBe('game');
      expect(d.get('game').game!.lines).toMatchObject({ c1: { to: 's2' }, c2: { to: 's2' } });
      expect(d.get('game').game!.vars).toHaveLength(1);
      expect(d.get('book').book).toEqual(book.book);
      expect(d.get('book').blocks.find((b) => b.id === 'p2')!.text).toBe('It stopped at last.');
      expect(d.get('stage').pageSet).toEqual({ actPages: true, noWho: true });
      expect(late(d.get('comic'))).toEqual(late(comic));
    }
    expect(differ(phone.lib, pc.lib)).toBe('');
  });
  it('a third device that first sees the cut-down copy does no harm either', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26), tab = device('Tablet', hub, 'today');
    pc.lib = library();
    await pc.sync(); await phone.sync(); await tab.sync();
    tab.edit('book', 3, (s) => reword(s, 'p1', 'It poured.', 3, 'tab'));
    await tab.sync(); await pc.sync(); await tab.sync();
    for (const d of [pc, tab]) { expect(d.get('book').blocks[1].text).toBe('It poured.'); expect(late(d.get('book'))).toEqual(late(book)); expect(late(d.get('comic'))).toEqual(late(comic)); }
  });
  it('the old device settles a clash: the version it kept has its links, its layout and its line ids here', async () => {
    const hub = fakeHub(), pc = device('PC', hub, 'today'), phone = device('Phone', hub, 26);
    pc.lib = library();
    await pc.sync(); await phone.sync();
    pc.edit('game', 3, (s) => reword(s, 'c1', 'Knock twice', 3, 'pc'));
    pc.edit('comic', 3, (s) => reword(s, 'x1', 'A long pier.', 3, 'pc'));
    await pc.sync();
    phone.edit('game', 4, (s) => reword(s, 'c1', 'Ring', 4, 'phone'));
    phone.edit('comic', 4, (s) => reword(s, 'x1', 'A short pier.', 4, 'phone'));
    await phone.sync(); await pc.sync();
    const g = pc.get('game'), take = g.scenes.s1.takes![0], line = take.blocks.find((b) => b.text === 'Knock twice')!;
    expect(g.blocks.find((b) => b.id === 'c1')!.text).toBe('Ring');
    expect(g.game!.lines[line.id]).toMatchObject({ to: 's2' });
    expect(g.game!.ids![line.id]).toBe(lineIds(game.blocks, game.game).get('c1'));
    const c = pc.get('comic'), kept = c.scenes.g1.takes![0];
    expect(c.comic!.pages[kept.id]).toMatchObject({ step: 'inks' });
    expect(c.comic!.panels[kept.blocks[1].id]).toMatchObject({ sketchId: 'ink1' });
    expect(c.comic!.pages.g1).toEqual(comic.comic!.pages.g1);
  });
  it('a merge gives the same, whichever side does it', () => {
    const z = library(), cut = JSON.parse(JSON.stringify(library())) as Library, theirs = { ...cut, scripts: cut.scripts.map((s) => old.tidyScript({ ...s, rev: 2, updatedAt: T(3) })) };
    const a = mergeLibrary(z, library(), theirs, { at: T(9), mine: 'PC', theirs: 'Phone' }), b = mergeLibrary(z, theirs, library(), { at: T(9), mine: 'Phone', theirs: 'PC' });
    expect(differ(a.library, b.library)).toBe(''); intact(a.library);
    const c = mergeLibrary(null, library(), theirs, { at: T(9), mine: 'PC', theirs: 'Phone' }), d = mergeLibrary(null, theirs, library(), { at: T(9), mine: 'Phone', theirs: 'PC' });
    expect(differ(c.library, d.library)).toBe(''); intact(c.library); expect([c.kept, d.kept]).toEqual([[], []]);
  });
});

describe('backup files between builds', () => {
  it('one made by build 26 opens here, and takes nothing away from what is newer here', async () => {
    const theirs = JSON.parse(JSON.stringify(library())) as Library;
    const file = await old.makeBackup({ ...theirs, scripts: theirs.scripts.map((s) => old.tidyScript({ ...s, rev: 5, updatedAt: T(5) })) }, 'Phone', T(5));
    const r = await readBackup(file);
    expect(r.library.scripts.map((s) => s.id)).toEqual(ALL.map((s) => s.id));
    const m = mergeLibrary(null, library(), r.library, { at: T(9), mine: 'PC', theirs: r.device });
    intact(m.library); expect(m.kept).toEqual([]);
    // Locked with a password, too.
    expect((await readBackup(await old.makeBackup(theirs, 'Phone', T(5), 'secret'), 'secret')).library.scripts).toHaveLength(ALL.length);
  });
  it('one made here opens in build 26 with every word, without the parts it does not know', async () => {
    const r = await old.readBackup(await makeBackup(library(), 'PC', T(5)));
    expect(r.library.scripts.map((s) => s.blocks.map((b) => b.text))).toEqual(ALL.map((s) => s.blocks.map((b) => b.text)));
    expect(r.library.scripts.map((s) => s.format)).toEqual([undefined, undefined, 'comic', 'stage']);
    expect(Object.keys(old.toFiles(r.library))).toEqual(Object.keys(toFiles(library())));
  });
});

describe('the marks', () => {
  it('are there only for a script with a part that came later, and tell its first moment and its going', () => {
    const plain = { ...newScript('x'), updatedAt: T(1) };
    expect('marks' in markLate(undefined, plain)).toBe(false);
    const a = markLate(plain, { ...plain, format: 'book', updatedAt: T(2) }); expect(a.marks).toEqual({ format: T(2) });
    const b = markLate(a, { ...a, format: undefined, updatedAt: T(3) }); expect(b.marks).toEqual({ format: `-${T(2)}` });
    expect(markLate(b, { ...b, format: 'game', updatedAt: T(4) }).marks).toEqual({ format: T(2) });
    expect(markLate(a, a)).toBe(a);
    expect(tidyScript(JSON.parse(JSON.stringify(b))).marks).toEqual(b.marks);
    expect('marks' in tidyScript({ ...plain, marks: { format: 'x<b>', other: T(1) } })).toBe(false);
  });
});
