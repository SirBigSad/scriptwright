import { describe, expect, it } from 'vitest';
import { makeBlock as B } from '../model/ast';
import type { Block } from '../model/ast';
import { profileOf, scenesFor } from '../model/formats';
import { paginate } from '../pagination/paginate';
import { moveUnits } from '../planning/structure';
import { COMMANDS, commandFor, GROUPS, keysOf } from './commandList';
import { canonical, matches, parse, say } from './keys';
import type { Press } from './keys';
import { arrange, DEFAULT_PC, LIMITS, PAGE_MIN, RAIL, spreadOf, stepZoom, tidyPc, ZOOMS } from './layout';
import { duplicateLine, duplicateScene, emphasise, moveLine, removeLine } from './lines';
import { filterRows, hereOf, navRows } from './outline';
import { rank, score } from './rank';

const press = (key: string, code: string, mods = ''): Press => ({ key, code, ctrlKey: mods.includes('c'), metaKey: mods.includes('m'), altKey: mods.includes('a'), shiftKey: mods.includes('s') });

describe('the list of commands', () => {
  it('gives every command a name, a group and an id of its own', () => {
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
    expect(new Set(COMMANDS.map((c) => c.name)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) { expect(c.name.trim().length, c.id).toBeGreaterThan(1); expect(GROUPS, c.id).toContain(c.group); expect(c.name).not.toMatch(/click/i); }
  });
  it('never puts two commands on the same keys', () => {
    const all = COMMANDS.flatMap((c) => (c.keys ?? []).map((k) => [canonical(k), c.id]));
    const twice = all.filter(([k], i) => all.findIndex(([x]) => x === k) !== i);
    expect(twice).toEqual([]);
  });
  it('leaves alone the keys that belong to the browser, the window and the clipboard', () => {
    const theirs = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Tab', 'Alt+F4', 'F5', 'F12', 'Ctrl+R', 'Alt+Left', 'Alt+Right', 'Tab', 'Enter', 'Escape'].map(canonical);
    for (const c of COMMANDS) for (const k of c.keys ?? []) {
      expect(theirs, `${c.id}: ${k}`).not.toContain(canonical(k));
      // Ctrl with Alt is how many keyboards type @, € and \.
      expect(parse(k).ctrl && parse(k).alt, k).toBe(false);
      // A command never starts from a letter alone.
      if (!/^F\d/.test(k)) expect(parse(k).ctrl || parse(k).alt, k).toBe(true);
    }
  });
  it('is found from a real key press, and only the right one', () => {
    expect(commandFor(press('k', 'KeyK', 'c'))?.id).toBe('palette');
    expect(commandFor(press('K', 'KeyK', 'c'))?.id).toBe('palette'); // Caps Lock
    expect(commandFor(press('k', 'KeyK'))).toBeNull();
    expect(commandFor(press('\\', 'Backslash', 'c'))?.id).toBe('nav');
    expect(commandFor(press('|', 'Backslash', 'cs'))?.id).toBe('dock');
    expect(commandFor(press('z', 'KeyZ', 'c'))?.id).toBe('undo');
    expect(commandFor(press('Z', 'KeyZ', 'cs'))?.id).toBe('redo');
    expect(commandFor(press('F1', 'F1'))?.id).toBe('keys');
    expect(commandFor(press('ArrowDown', 'ArrowDown', 'a'))?.id).toBe('scene-next');
    expect(commandFor(press('ArrowDown', 'ArrowDown', 'as'))?.id).toBe('scene-down');
    expect(commandFor(press('é', 'Digit2', 'c'))?.id).toBe('el-action'); // a French keyboard
    expect(commandFor(press('k', 'KeyK', 'm'))?.id).toBe('palette');
    // Every command answers to each of its own keys.
    for (const c of COMMANDS) for (const k of c.keys ?? []) {
      const p = parse(k), key = { Up: 'ArrowUp', Down: 'ArrowDown', Space: ' ' }[p.key] ?? p.key;
      const code = /^\d$/.test(p.key) ? `Digit${p.key}` : /^[A-Z]$/.test(p.key) ? `Key${p.key}` : p.key === '\\' ? 'Backslash' : '';
      expect(commandFor({ key, code, ctrlKey: p.ctrl, altKey: p.alt, shiftKey: p.shift, metaKey: false })?.id, k).toBe(c.id);
    }
  });
});

describe('keys', () => {
  it('takes plus and minus wherever a keyboard has them', () => {
    expect(matches('Ctrl+=', press('+', 'Equal', 'cs'))).toBe(true);
    expect(matches('Ctrl+=', press('=', 'Equal', 'c'))).toBe(true);
    expect(matches('Ctrl+=', press('+', 'NumpadAdd', 'c'))).toBe(true);
    expect(matches('Ctrl+-', press('-', 'Minus', 'c'))).toBe(true);
    expect(matches('Ctrl+/', press('/', 'Digit7', 'cs'))).toBe(true); // a German keyboard
  });
  it('leaves Alt and the number pad to Windows, which types characters with them', () => {
    expect(matches('Alt+3', press('3', 'Numpad3', 'a'))).toBe(false);
    expect(matches('Alt+3', press('3', 'Digit3', 'a'))).toBe(true);
    expect(matches('Ctrl+3', press('3', 'Numpad3', 'c'))).toBe(true);
  });
  it('goes by the place of the key under another alphabet', () => { expect(matches('Ctrl+K', press('л', 'KeyK', 'c'))).toBe(true); });
  it('says them plainly', () => { expect([say('Alt+Up'), say('Ctrl+='), say('Ctrl+Shift+D')]).toEqual(['Alt+↑', 'Ctrl++', 'Ctrl+Shift+D']); expect(keysOf('palette')).toEqual(['Ctrl+K']); });
});

describe('the workspace sizes', () => {
  it('puts odd or missing choices right', () => {
    expect(tidyPc(undefined)).toEqual(DEFAULT_PC);
    expect(tidyPc('x')).toEqual(DEFAULT_PC);
    expect(tidyPc({ nav: 'yes', navW: 9999, navTab: 'nope', splitAt: NaN, zoom: 93, pageZoom: 125, spread: 'three', dockTab: 'scene', card: 1 }))
      .toEqual({ ...DEFAULT_PC, navW: LIMITS.navW[1], pageZoom: 125, card: LIMITS.card[0] });
    expect(tidyPc(tidyPc({ navW: 300, split: true }))).toEqual({ ...DEFAULT_PC, navW: 300, split: true });
  });
  it('shows everything on a big screen and folds away what would squeeze the page', () => {
    expect(arrange(1920, { ...DEFAULT_PC, split: true })).toEqual({ nav: 270, dock: 320, split: true });
    expect(arrange(1440, DEFAULT_PC)).toEqual({ nav: 270, dock: 320, split: false });
    expect(arrange(1024, DEFAULT_PC)).toEqual({ nav: 270, dock: 0, split: false });
    expect(arrange(1024, { ...DEFAULT_PC, last: 'dock' })).toEqual({ nav: 0, dock: 320, split: false });
    expect(arrange(1440, { ...DEFAULT_PC, split: true, last: 'split' })).toEqual({ nav: 270, dock: 0, split: true });
    // The one just asked for is shown even in the smallest window, at its narrowest.
    expect(arrange(900, { ...DEFAULT_PC, last: 'dock' }).dock).toBeGreaterThanOrEqual(LIMITS.dockW[0]);
    expect(arrange(900, { ...DEFAULT_PC, nav: false, dock: false })).toEqual({ nav: 0, dock: 0, split: false });
  });
  it('never squeezes the page for anything but what was asked for last', () => {
    for (let w = 900; w <= 2600; w += 37) for (const last of ['nav', 'dock', 'split'] as const) {
      const a = arrange(w, { ...DEFAULT_PC, navW: 460, dockW: 520, split: true, last });
      const others = (['nav', 'dock'] as const).filter((p) => p !== last && a[p] > 0).length + (last !== 'split' && a.split ? 1 : 0);
      if (others) expect(w - RAIL - a.nav - a.dock - (a.split ? 330 : 0), `${w} ${last}`).toBeGreaterThanOrEqual(PAGE_MIN);
    }
  });
  it('steps the zoom', () => {
    expect([stepZoom(100, 1), stepZoom(100, -1), stepZoom(200, 1), stepZoom(50, -1), stepZoom(73, 1), stepZoom(73, -1)]).toEqual([110, 90, 200, 50, 80, 70]);
    expect(ZOOMS).toContain(100);
  });
  it('stands pages side by side when there is room to read them', () => {
    expect(spreadOf(1300, 816, 0, 'auto', 5).cols).toBe(2);
    expect(spreadOf(800, 816, 0, 'auto', 5)).toEqual({ cols: 1, scale: 752 / 816 });
    expect(spreadOf(2600, 816, 0, 'auto', 5)).toEqual({ cols: 2, scale: 1 });
    expect(spreadOf(1300, 816, 0, 'auto', 1).cols).toBe(1);
    expect(spreadOf(800, 816, 0, 'two', 5).cols).toBe(2);
    expect(spreadOf(1300, 816, 100, 'auto', 5)).toEqual({ cols: 1, scale: 1 });
    expect(spreadOf(1300, 816, 60, 'auto', 5)).toEqual({ cols: 2, scale: 0.6 });
    expect(spreadOf(2600, 816, 0, 'one', 5)).toEqual({ cols: 1, scale: 1 });
  });
});

describe('finding by a few letters', () => {
  const items = [{ name: 'Next scene' }, { name: 'New scene after this one' }, { name: 'Snapshots', words: 'versions history' }, { name: 'Café Noir' }];
  it('puts the best answer first and leaves out what does not answer', () => {
    expect(rank('new', items).map((x) => x.name)).toEqual(['New scene after this one']);
    expect(rank('scene new', items)[0].name).toBe('New scene after this one');
    expect(rank('history', items)[0].name).toBe('Snapshots');
    expect(rank('cafe', items)[0].name).toBe('Café Noir');
    expect(rank('zzz', items)).toEqual([]);
    expect(rank('', items)).toHaveLength(4);
    expect(rank('next scene', items)[0].name).toBe('Next scene');
    expect(score('(', { name: 'a' })).toBe(0);
  });
});

const script = (): Block[] => [
  B('action', 'FADE IN:'), B('section', 'Act One'),
  B('scene', 'INT. A - DAY'), B('action', 'In A.'), B('scene', 'INT. B - DAY'), B('character', 'MAYA'), B('dialogue', 'In B.'),
  B('section', 'Act Two'), B('scene', 'INT. C - DAY'), B('action', 'In C.'), B('scene', 'INT. D - DAY'),
];
const words = (bs: readonly Block[]) => bs.map((b) => b.text).join(' / ');
const id = (bs: readonly Block[], text: string) => bs.find((b) => b.text === text)!.id;

describe('moving several scenes', () => {
  it('keeps their order, their insides and every other line', () => {
    const s = script(), out = moveUnits(s, [id(s, 'INT. D - DAY'), id(s, 'INT. B - DAY')], id(s, 'INT. A - DAY'));
    expect(words(out)).toBe('FADE IN: / Act One / INT. B - DAY / MAYA / In B. / INT. D - DAY / INT. A - DAY / In A. / Act Two / INT. C - DAY / In C.');
    expect(new Set(out)).toEqual(new Set(s));
  });
  it('goes to the end, lands past its own cards, and answers the same list when nothing moves', () => {
    const s = script(), a = id(s, 'INT. A - DAY'), b = id(s, 'INT. B - DAY');
    expect(words(moveUnits(s, [a, b], null)).endsWith('INT. A - DAY / In A. / INT. B - DAY / MAYA / In B.')).toBe(true);
    expect(moveUnits(s, [a, b], b)).toBe(s);
    expect(moveUnits(s, [a], b)).toBe(s);
    expect(moveUnits(s, [], a)).toBe(s);
    expect(moveUnits(s, ['gone'], a)).toBe(s);
    expect(moveUnits(s, [a], 'gone')).toBe(s);
  });
});

describe('small edits', () => {
  it('duplicates, moves and removes a line, and never changes the others', () => {
    const s = script(), a = id(s, 'In A.');
    const d = duplicateLine(s, a);
    expect(words(d)).toContain('In A. / In A. / INT. B');
    expect(new Set(d.map((b) => b.id)).size).toBe(d.length);
    expect(words(moveLine(s, a, 1))).toContain('INT. A - DAY / INT. B - DAY / In A. / MAYA');
    expect(moveLine(s, s[0].id, -1)).toBe(s);
    expect(words(removeLine(s, a))).toContain('INT. A - DAY / INT. B - DAY');
    expect(removeLine([s[0]], s[0].id)).toHaveLength(1);
    expect(words(s)).toBe(words(script()));
  });
  it('duplicates a scene with new ids, keeping pairs of speeches apart from the first', () => {
    const s: Block[] = [B('scene', 'A'), B('character', 'X', { dualGroup: 'g', dualSide: 'L' }), B('character', 'Y', { dualGroup: 'g', dualSide: 'R' }), B('scene', 'B')];
    const r = duplicateScene(s, s[0].id)!;
    expect(r.blocks.map((b) => b.text)).toEqual(['A', 'X', 'Y', 'A', 'X', 'Y', 'B']);
    expect(r.id).toBe(r.blocks[3].id);
    expect(new Set(r.blocks.map((b) => b.id)).size).toBe(7);
    expect(r.blocks[4].dualGroup).toBe(r.blocks[5].dualGroup);
    expect(r.blocks[4].dualGroup).not.toBe('g');
    expect(duplicateScene(s, 'gone')).toBeNull();
  });
  it('puts emphasis on and takes it off again', () => {
    const on = emphasise('We go now.', 3, 5, '**')!;
    expect(on).toEqual({ text: 'We **go** now.', from: 5, to: 7 });
    expect(emphasise(on.text, on.from, on.to, '**')).toEqual({ text: 'We go now.', from: 3, to: 5 });
    expect(emphasise('We **go** now.', 3, 9, '**')).toEqual({ text: 'We go now.', from: 3, to: 5 });
    // Slanted on top of bold, and each off by itself.
    const both = emphasise(on.text, on.from, on.to, '*')!;
    expect(both.text).toBe('We ***go*** now.');
    expect(emphasise(both.text, both.from, both.to, '*')!.text).toBe('We **go** now.');
    expect(emphasise(both.text, both.from, both.to, '**')!.text).toBe('We *go* now.');
    expect(emphasise('We go now.', 2, 6, '_')!.text).toBe('We _go_ now.'); // the spaces stay outside
    expect(emphasise('We go now.', 2, 3, '_')).toBeNull();
  });
});

describe('the list on the left', () => {
  it('has acts, scenes with their lengths, and knows where the caret is', () => {
    const s = script(), P = profileOf(undefined), rows = navRows(s, scenesFor(s, P), paginate(s), P);
    expect(rows.map((r) => (r.kind === 'act' ? r.title : `${r.n} ${r.head} p${r.page} ${r.length}`))).toEqual(['Act One', '1 INT. A - DAY p1 1/8', '2 INT. B - DAY p1 1/8', 'Act Two', '3 INT. C - DAY p1 1/8', '4 INT. D - DAY p1 1/8']);
    expect(hereOf(rows, 0)).toEqual({ scene: null, panel: null });
    expect(hereOf(rows, 5).scene).toBe(id(s, 'INT. B - DAY'));
    expect(hereOf(rows, 7).scene).toBeNull();
    expect(filterRows(rows, 'maya', () => '').map((r) => r.id)).toEqual([id(s, 'INT. B - DAY')]);
    expect(filterRows(rows, '3', () => '').map((r) => r.id)).toEqual([id(s, 'INT. C - DAY')]);
    expect(filterRows(rows, 'secret', (x) => (x === id(s, 'INT. D - DAY') ? 'The secret is out' : '')).map((r) => r.id)).toEqual([id(s, 'INT. D - DAY')]);
    expect(filterRows(rows, ' ', () => '')).toHaveLength(6);
  });
  it('shows a graphic novel as pages and their panels', () => {
    const s: Block[] = [B('scene', ''), B('shot', 'Wide'), B('action', 'A road.'), B('shot', ''), B('action', 'A well.'), B('character', 'ADA'), B('scene', ''), B('shot', '')];
    const P = profileOf('comic'), rows = navRows(s, scenesFor(s, P), paginate(s), P);
    expect(rows.map((r) => r.kind === 'scene' && [r.length, r.panels.map((p) => `${p.n} ${p.text}`)])).toEqual([['2 panels', ['1 Wide', '2 A well.']], ['1 panel', ['1 ']]]);
    expect(hereOf(rows, 4)).toEqual({ scene: s[0].id, panel: s[3].id });
    expect(hereOf(rows, 6)).toEqual({ scene: s[6].id, panel: null });
  });
});
