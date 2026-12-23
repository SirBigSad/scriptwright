import { describe, expect, it } from 'vitest';
import type { Beat, Block, Script } from '../model/ast';
import { newRevisions } from '../model/ast';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';
import { emptyLibrary, mergeLibrary, mergeScript, stable, units } from './merge';
import type { Library } from './merge';

const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z', NOW = '2026-01-05T08:30:00.000Z';
const ctx = { at: NOW, mine: 'Phone', theirs: 'PC' };
const flip = { at: NOW, mine: 'PC', theirs: 'Phone' };

const blk = (id: string, type: Block['type'], text: string, at = T0, rev = 1, dev = 'base'): Block => ({ id, type, text, rev, updatedAt: at, deviceId: dev });
/** "s1: a b" → heading s1 with action lines s1a, s1b. */
function script(spec: string[], at = T0, rev = 1): Script {
  const blocks: Block[] = [];
  for (const row of spec) {
    const [id, rest] = row.split(':');
    blocks.push(blk(id, 'scene', `INT. ${id.toUpperCase()} - DAY`));
    for (const w of (rest ?? '').trim().split(/\s+/).filter(Boolean)) blocks.push(blk(`${id}${w}`, 'action', `${id} ${w}`));
  }
  return { v: 2, id: 'S', title: 'Test', titlePage: { title: 'Test', credit: '', author: '', source: '', draft: '', contact: '' }, blocks, scenes: {}, paper: 'letter', beats: [], revisions: newRevisions(), pins: [], voices: {}, plots: [], cast: {}, bookmarks: [], rev, createdAt: T0, updatedAt: at };
}
/** A later version: some lines reworded, on a device at a time. */
function edit(s: Script, words: Record<string, string>, at: string, dev: string, more: Partial<Script> = {}): Script {
  return { ...s, blocks: s.blocks.map((b) => (b.id in words ? { ...b, text: words[b.id], rev: b.rev + 1, updatedAt: at, deviceId: dev } : b)), rev: s.rev + 1, updatedAt: at, ...more };
}
const texts = (s: Script) => s.blocks.map((b) => b.text);
const order = (s: Script) => s.blocks.filter((b) => b.type === 'scene').map((b) => b.id);
const without = (s: Script, scene: string, at: string): Script => ({ ...s, blocks: units(s.blocks).filter((u) => u.id !== scene).flatMap((u) => u.blocks), rev: s.rev + 1, updatedAt: at });
const reorder = (s: Script, ids: string[], at: string): Script => {
  const u = new Map(units(s.blocks).map((x) => [x.id, x.blocks]));
  return { ...s, blocks: ids.flatMap((id) => u.get(id)!), rev: s.rev + 1, updatedAt: at, orderAt: at };
};
const addScene = (s: Script, after: string, id: string, at: string, dev: string): Script => {
  const out: Block[] = [];
  for (const u of units(s.blocks)) { out.push(...u.blocks); if (u.id === after) out.push(blk(id, 'scene', `INT. ${id.toUpperCase()} - DAY`, at, 1, dev), blk(`${id}a`, 'action', `${id} a`, at, 1, dev)); }
  return { ...s, blocks: out, rev: s.rev + 1, updatedAt: at };
};

const base = script(['s1: a b', 's2: a', 's3: a']);

describe('a script: one side changed', () => {
  it('takes my change when only I changed a scene', () => {
    const mine = edit(base, { s1a: 'mine' }, T1, 'phone');
    const r = mergeScript(base, mine, base, ctx);
    expect(texts(r.script)).toEqual(texts(mine));
    expect(r.kept).toEqual([]);
    expect(r.script.rev).toBe(mine.rev);
    expect(r.script.updatedAt).toBe(T1);
  });
  it('takes their change when only they changed a scene', () => {
    const theirs = edit(base, { s2a: 'theirs' }, T1, 'pc');
    const r = mergeScript(base, base, theirs, ctx);
    expect(texts(r.script)).toEqual(texts(theirs));
    expect(r.kept).toEqual([]);
    expect(r.script.rev).toBe(theirs.rev);
  });
  it('takes both when each changed a different scene, and that is a new version', () => {
    const mine = edit(base, { s1a: 'mine' }, T1, 'phone'), theirs = edit(base, { s3a: 'theirs' }, T2, 'pc');
    const r = mergeScript(base, mine, theirs, ctx);
    expect(texts(r.script)).toContain('mine');
    expect(texts(r.script)).toContain('theirs');
    expect(r.kept).toEqual([]);
    expect(r.script.rev).toBe(3);
    expect(r.script.updatedAt).toBe(NOW);
    // The other way round gives the same script.
    expect(texts(mergeScript(base, theirs, mine, flip).script)).toEqual(texts(r.script));
  });
  it('nothing changed: nothing happens', () => {
    const r = mergeScript(base, base, base, ctx);
    expect(stable(r.script)).toBe(stable(base));
  });
});

describe('a script: both changed the same scene', () => {
  const mine = edit(base, { s1a: 'mine, older' }, T1, 'phone'), theirs = edit(base, { s1a: 'theirs, newer' }, T2, 'pc');
  it('the newer one is live and the other is kept as a take and as a kept copy', () => {
    const r = mergeScript(base, mine, theirs, ctx);
    expect(texts(r.script)).toContain('theirs, newer');
    expect(texts(r.script)).not.toContain('mine, older');
    const takes = r.script.scenes.s1.takes!;
    expect(takes).toHaveLength(1);
    expect(takes[0].from).toBe('conflict');
    expect(takes[0].label).toBe('Conflict backup — Phone 2026-01-05 08:30');
    expect(takes[0].blocks.map((b) => b.text)).toContain('mine, older');
    expect(takes[0].blocks[0].id).toBe('s1');
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0]).toMatchObject({ kind: 'scene', thingId: 's1', scriptId: 'S', device: 'Phone' });
    expect(r.kept[0].id).toBe(`${NOW}_S_s1`);
    expect(r.kept[0].blocks!.map((b) => b.text)).toContain('mine, older');
  });
  it('the same from the other device: the same one is live, the same one is kept', () => {
    const r = mergeScript(base, theirs, mine, flip);
    expect(texts(r.script)).toContain('theirs, newer');
    expect(r.script.scenes.s1.takes![0].blocks.map((b) => b.text)).toContain('mine, older');
    expect(r.script.scenes.s1.takes![0].label).toBe('Conflict backup — Phone 2026-01-05 08:30');
  });
  it('a tie on the time goes to the higher rev, then to the device id', () => {
    const a = edit(edit(base, { s1a: 'x' }, T1, 'phone'), { s1a: 'twice' }, T1, 'phone'), b = edit(base, { s1a: 'once' }, T1, 'pc');
    expect(texts(mergeScript(base, a, b, ctx).script)).toContain('twice');
    expect(texts(mergeScript(base, b, a, flip).script)).toContain('twice');
    const c = edit(base, { s1a: 'from phone' }, T1, 'phone'), d = edit(base, { s1a: 'from pc' }, T1, 'pc');
    expect(texts(mergeScript(base, c, d, ctx).script)).toContain('from phone'); // 'phone' > 'pc'
    expect(texts(mergeScript(base, d, c, flip).script)).toContain('from phone');
  });
  it('both made the very same change: no conflict, nothing kept', () => {
    const a = edit(base, { s1a: 'same' }, T1, 'phone'), b = edit(base, { s1a: 'same' }, T2, 'pc');
    const r = mergeScript(base, a, b, ctx);
    expect(r.kept).toEqual([]);
    expect(r.script.scenes.s1).toBeUndefined();
  });
  it('running the same merge again does not keep the same copy twice', () => {
    const once = mergeScript(base, mine, theirs, ctx).script;
    const again = mergeScript(base, mine, once, ctx);
    expect(again.script.scenes.s1.takes).toHaveLength(1);
  });
  it('with no last sync to compare with, a difference is a conflict and nothing is lost', () => {
    const r = mergeScript(null, mine, theirs, ctx);
    const all = [...texts(r.script), ...r.script.scenes.s1.takes!.flatMap((t) => t.blocks.map((b) => b.text))];
    expect(all).toContain('mine, older');
    expect(all).toContain('theirs, newer');
  });
  it('the lines before the first heading are kept too', () => {
    const b0: Script = { ...base, blocks: [blk('t', 'transition', 'FADE IN:'), ...base.blocks] };
    const a = edit(b0, { t: 'OPEN ON:' }, T1, 'phone'), b = edit(b0, { t: 'COLD OPEN:' }, T2, 'pc');
    const r = mergeScript(b0, a, b, ctx);
    expect(texts(r.script)[0]).toBe('COLD OPEN:');
    expect(r.kept[0]).toMatchObject({ kind: 'opening', text: 'OPEN ON:' });
  });
});

describe('a script: found by review', () => {
  it('a kept wording on a line counts: two devices keeping takes in the same scene lose neither', () => {
    const take = (b: Block, text: string, at: string, dev: string): Block => ({ ...b, takes: [{ id: `t-${dev}`, text, at }], rev: b.rev + 1, updatedAt: at, deviceId: dev });
    const mine = { ...base, blocks: base.blocks.map((b) => (b.id === 's1a' ? take(b, 'phone alt', T1, 'phone') : b)), rev: 2, updatedAt: T1 };
    const theirs = { ...base, blocks: base.blocks.map((b) => (b.id === 's1b' ? take(b, 'pc alt', T2, 'pc') : b)), rev: 2, updatedAt: T2 };
    const r = mergeScript(base, mine, theirs, ctx);
    const all = JSON.stringify(r.script);
    expect(all).toContain('pc alt');
    expect(all).toContain('phone alt');
    expect(r.kept).toEqual([]); // different lines: merged line by line, nothing lost and nothing to keep
    // The same line on both sides is a clash, and the loser is kept.
    const clash = { ...base, blocks: base.blocks.map((b) => (b.id === 's1a' ? take(b, 'pc alt', T2, 'pc') : b)), rev: 2, updatedAt: T2 };
    const c = mergeScript(base, mine, clash, ctx);
    expect(c.kept).toHaveLength(1);
    expect(JSON.stringify(c)).toContain('phone alt');
  });
  it('kept copies of two scripts never share an id', () => {
    const open = (id: string): Script => ({ ...base, id, blocks: [blk('t', 'action', 'start')] });
    const a = open('A'), b = open('B');
    const lib = (x: Script[]) => ({ ...emptyLibrary(), scripts: x });
    const r = mergeLibrary(lib([a, b]), lib([edit(a, { t: 'a mine' }, T1, 'phone'), edit(b, { t: 'b mine' }, T1, 'phone')]), lib([edit(a, { t: 'a theirs' }, T2, 'pc'), edit(b, { t: 'b theirs' }, T2, 'pc')]), ctx);
    expect(r.kept).toHaveLength(2);
    expect(new Set(r.kept.map((k) => k.id)).size).toBe(2);
  });
  it('a heading turned into action on one side while the other edits the scene keeps the card and its takes', () => {
    const b0: Script = { ...base, scenes: { s2: { synopsis: 'The card.', takes: [{ id: 'tk', label: 'Take A', blocks: [blk('s2', 'scene', 'old')], createdAt: T0, from: 'writer' }], rev: 1, updatedAt: T0 } } };
    const mine = { ...b0, blocks: b0.blocks.map((b) => (b.id === 's2' ? { ...b, type: 'action' as const, rev: 2, updatedAt: T1, deviceId: 'phone' } : b)), rev: 2, updatedAt: T1 };
    const r = mergeScript(b0, mine, edit(b0, { s2a: 'edited on the pc' }, T2, 'pc'), ctx);
    expect(r.script.blocks.filter((b) => b.id === 's2').map((b) => b.type)).toEqual(['scene']);
    expect(r.script.scenes.s2.synopsis).toBe('The card.');
    expect(r.script.scenes.s2.takes).toHaveLength(1);
    const ids = r.script.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('a scene deleted on one side keeps a take or card the other side made for it meanwhile', () => {
    const mine = { ...base, scenes: { s2: { synopsis: 'Written since.', takes: [{ id: 'tk', label: 'Take A', blocks: [blk('s2', 'scene', 'INT. S2 - DAY'), blk('x', 'action', 'another go')], createdAt: T1, from: 'writer' as const }], rev: 1, updatedAt: T1 } }, rev: 2, updatedAt: T1 };
    const r = mergeScript(base, mine, without(base, 's2', T2), ctx);
    expect(order(r.script)).toEqual(['s1', 's3']);
    expect(r.kept.map((k) => k.kind).sort()).toEqual(['card', 'scene']);
    expect(r.kept.find((k) => k.kind === 'scene')!.blocks!.map((b) => b.text)).toContain('another go');
  });
});

describe('a script: both changed the same scene, line by line', () => {
  it('different lines of one scene are merged with nothing to keep, either way round', () => {
    const mine = edit(base, { s1a: 'mine' }, T1, 'phone'), theirs = edit(base, { s1b: 'theirs' }, T2, 'pc');
    for (const r of [mergeScript(base, mine, theirs, ctx), mergeScript(base, theirs, mine, flip)]) {
      expect(texts(r.script).slice(0, 3)).toEqual(['INT. S1 - DAY', 'mine', 'theirs']);
      expect(r.kept).toEqual([]);
      expect(r.script.scenes.s1).toBeUndefined();
    }
  });
  it('a line added on one side and another changed on the other both arrive, in place', () => {
    const added: Script = { ...base, blocks: [base.blocks[0], base.blocks[1], blk('new', 'action', 'a new line', T1, 1, 'phone'), ...base.blocks.slice(2)], rev: 2, updatedAt: T1 };
    const r = mergeScript(base, added, edit(base, { s1b: 'changed' }, T2, 'pc'), ctx);
    expect(texts(r.script).slice(0, 4)).toEqual(['INT. S1 - DAY', 's1 a', 'a new line', 'changed']);
    expect(r.kept).toEqual([]);
  });
  it('a line deleted on one side and changed on the other is a clash: the scene is kept both ways', () => {
    const cut: Script = { ...base, blocks: base.blocks.filter((b) => b.id !== 's1b'), rev: 2, updatedAt: T2 };
    for (const r of [mergeScript(base, cut, edit(base, { s1b: 'still wanted' }, T1, 'pc'), ctx), mergeScript(base, edit(base, { s1b: 'still wanted' }, T1, 'pc'), cut, flip)]) {
      expect(r.kept).toHaveLength(1);
      expect(JSON.stringify([r.script.blocks, r.script.scenes])).toContain('still wanted');
    }
  });
  it('plotlines and character cards merge one by one', () => {
    const card = (goal: string, at: string, rev: number) => ({ role: '', age: '', job: '', goal, conflict: '', voice: '', notes: '', rev, updatedAt: at });
    const b0: Script = { ...base, plots: [{ id: 'p1', name: 'A story', color: '#C2664A', rev: 1, updatedAt: T0 }], cast: { MAYA: card('home', T0, 1), JON: card('out', T0, 1) } };
    const mine = { ...b0, cast: { MAYA: card('home, fast', T1, 2), JON: card('out, mine', T1, 2) }, rev: 2, updatedAt: T1 };
    const theirs = { ...b0, plots: [...b0.plots, { id: 'p2', name: 'B story', color: '#7C9A82', rev: 1, updatedAt: T2 }], cast: { MAYA: b0.cast.MAYA, JON: card('out, theirs', T2, 2), ANA: card('new', T2, 1) }, rev: 2, updatedAt: T2 };
    const r = mergeScript(b0, mine, theirs, ctx);
    expect(r.script.plots.map((p) => p.name)).toEqual(['A story', 'B story']);
    expect(Object.fromEntries(Object.entries(r.script.cast).map(([k, v]) => [k, v.goal]))).toEqual({ MAYA: 'home, fast', JON: 'out, theirs', ANA: 'new' });
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0].label).toContain('Character card: JON');
  });
});

describe('a script: deleting', () => {
  it('a scene I deleted and they left alone is gone', () => {
    const r = mergeScript(base, without(base, 's2', T1), base, ctx);
    expect(order(r.script)).toEqual(['s1', 's3']);
  });
  it('a scene they deleted and I left alone is gone', () => {
    expect(order(mergeScript(base, base, without(base, 's2', T1), ctx).script)).toEqual(['s1', 's3']);
  });
  it('a scene I deleted but they edited stays: the edit wins', () => {
    const r = mergeScript(base, without(base, 's2', T2), edit(base, { s2a: 'kept alive' }, T1, 'pc'), ctx);
    expect(order(r.script)).toEqual(['s1', 's2', 's3']);
    expect(texts(r.script)).toContain('kept alive');
  });
  it('a scene they deleted but I edited stays: the edit wins', () => {
    const r = mergeScript(base, edit(base, { s2a: 'kept alive' }, T1, 'phone'), without(base, 's2', T2), ctx);
    expect(order(r.script)).toEqual(['s1', 's2', 's3']);
    expect(texts(r.script)).toContain('kept alive');
  });
  it('with no last sync, a scene only one side has is new, never deleted', () => {
    expect(order(mergeScript(null, without(base, 's2', T1), base, ctx).script)).toEqual(['s1', 's2', 's3']);
    expect(order(mergeScript(null, base, without(base, 's2', T1), ctx).script)).toEqual(['s1', 's2', 's3']);
  });
});

describe('a script: scene order', () => {
  it('follows my order when only I reordered', () => {
    expect(order(mergeScript(base, reorder(base, ['s3', 's1', 's2'], T1), edit(base, { s1a: 'x' }, T2, 'pc'), ctx).script)).toEqual(['s3', 's1', 's2']);
  });
  it('follows their order when only they reordered', () => {
    expect(order(mergeScript(base, edit(base, { s1a: 'x' }, T2, 'phone'), reorder(base, ['s2', 's3', 's1'], T1), ctx).script)).toEqual(['s2', 's3', 's1']);
  });
  it('follows the side that reordered last when both did', () => {
    const a = reorder(base, ['s3', 's1', 's2'], T1), b = reorder(base, ['s2', 's1', 's3'], T2);
    expect(order(mergeScript(base, a, b, ctx).script)).toEqual(['s2', 's1', 's3']);
    expect(order(mergeScript(base, b, a, flip).script)).toEqual(['s2', 's1', 's3']);
    // A later edit elsewhere does not make an older reorder the last one.
    const a2 = edit(a, { s1a: 'later words' }, '2026-01-04T10:00:00.000Z', 'phone');
    expect(order(mergeScript(base, a2, b, ctx).script)).toEqual(['s2', 's1', 's3']);
  });
  it('a scene only the other side has goes after the scene it followed there', () => {
    const a = reorder(base, ['s3', 's2', 's1'], T1), b = addScene(base, 's1', 'n1', T2, 'pc');
    expect(order(mergeScript(base, a, b, ctx).script)).toEqual(['s3', 's2', 's1', 'n1']);
    expect(order(mergeScript(base, b, a, flip).script)).toEqual(['s3', 's2', 's1', 'n1']);
  });
  it('new scenes from both sides each land after the scene they followed', () => {
    const a = addScene(base, 's1', 'mine', T1, 'phone'), b = addScene(addScene(base, 's3', 'end2', T2, 'pc'), 's3', 'end1', T2, 'pc');
    const got = order(mergeScript(base, a, b, ctx).script);
    expect(got).toHaveLength(6);
    expect(got.indexOf('mine')).toBe(got.indexOf('s1') + 1);
    expect(got.slice(-3)).toEqual(['s3', 'end1', 'end2']);
  });
  it('a line moved to another scene on one side and edited in place on the other is not lost and not doubled by id', () => {
    const moved: Script = { ...base, blocks: [base.blocks[0], base.blocks[2], base.blocks[3], base.blocks[4], base.blocks[1], ...base.blocks.slice(5)], rev: 2, updatedAt: T1 };
    const r = mergeScript(base, moved, edit(base, { s1b: 'changed where it was' }, T2, 'pc'), ctx);
    const ids = r.script.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(texts(r.script)).toContain('changed where it was');
  });
});

describe('a script: cards, beats, ink and details', () => {
  const beat = (id: string, title: string, at = T0, rev = 1): Beat => ({ id, title, text: '', rev, updatedAt: at });
  const b0: Script = { ...base, beats: [beat('b1', 'Opening'), beat('b2', 'Midpoint')], scenes: { s1: { synopsis: 'They meet.', rev: 1, updatedAt: T0 } } };
  it('a beat changed on one side comes over; changed on both keeps the newer and the other as a kept copy', () => {
    const mine = { ...b0, beats: [beat('b1', 'Cold open', T1, 2), b0.beats[1]], rev: 2, updatedAt: T1 };
    const theirs = { ...b0, beats: [b0.beats[0], beat('b2', 'The turn', T1, 2)], rev: 2, updatedAt: T1 };
    expect(mergeScript(b0, mine, theirs, ctx).script.beats.map((b) => b.title)).toEqual(['Cold open', 'The turn']);
    const clash = { ...b0, beats: [beat('b1', 'Teaser', T2, 2), b0.beats[1]], rev: 2, updatedAt: T2 };
    const r = mergeScript(b0, mine, clash, ctx);
    expect(r.script.beats[0].title).toBe('Teaser');
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0]).toMatchObject({ kind: 'beat', thingId: 'b1', device: 'Phone' });
    expect((r.kept[0].value as Beat).title).toBe('Cold open');
    const back = mergeScript(b0, clash, mine, flip);
    expect(back.script.beats[0].title).toBe('Teaser');
    expect((back.kept[0].value as Beat).title).toBe('Cold open');
  });
  it('a beat deleted on one side and edited on the other stays', () => {
    const gone = { ...b0, beats: [b0.beats[1]], rev: 2, updatedAt: T2 }, edited = { ...b0, beats: [beat('b1', 'Still here', T1, 2), b0.beats[1]], rev: 2, updatedAt: T1 };
    expect(mergeScript(b0, gone, edited, ctx).script.beats.map((b) => b.title)).toContain('Still here');
    expect(mergeScript(b0, edited, gone, ctx).script.beats.map((b) => b.title)).toContain('Still here');
    expect(mergeScript(b0, gone, b0, ctx).script.beats.map((b) => b.id)).toEqual(['b2']);
  });
  it('a scene card changed on both keeps the newer, and takes from both sides are all kept', () => {
    const take = (id: string) => ({ id, label: id, blocks: [blk('s1', 'scene', id)], createdAt: T1, from: 'writer' as const });
    const mine = { ...b0, scenes: { s1: { synopsis: 'They argue.', takes: [take('ta')], rev: 2, updatedAt: T1 } }, rev: 2, updatedAt: T1 };
    const theirs = { ...b0, scenes: { s1: { synopsis: 'They part.', takes: [take('tb')], rev: 2, updatedAt: T2 } }, rev: 2, updatedAt: T2 };
    const r = mergeScript(b0, mine, theirs, ctx);
    expect(r.script.scenes.s1.synopsis).toBe('They part.');
    expect(r.script.scenes.s1.takes!.map((t) => t.id).sort()).toEqual(['ta', 'tb']);
    expect(r.kept[0]).toMatchObject({ kind: 'card', thingId: 's1', device: 'Phone' });
    expect((r.kept[0].value as { synopsis: string }).synopsis).toBe('They argue.');
  });
  it('a title changed on one side comes over; changed on both keeps the newer and remembers the other', () => {
    const mine = { ...base, title: 'Mine', rev: 2, updatedAt: T1 };
    expect(mergeScript(base, mine, edit(base, { s1a: 'x' }, T2, 'pc'), ctx).script.title).toBe('Mine');
    const r = mergeScript(base, mine, { ...base, title: 'Theirs', rev: 2, updatedAt: T2 }, ctx);
    expect(r.script.title).toBe('Theirs');
    expect(r.kept[0]).toMatchObject({ kind: 'details', device: 'Phone' });
    expect((r.kept[0].value as { title: string }).title).toBe('Mine');
  });
  it('margin ink on a line that is gone does not stay behind', () => {
    const mine = { ...base, pins: [{ id: 'p1', blockId: 's2a', sketchId: 'k1', rev: 1, updatedAt: T1 }], rev: 2, updatedAt: T1 };
    expect(mergeScript(base, mine, base, ctx).script.pins).toHaveLength(1);
  });
});

describe('the whole library', () => {
  const lib = (p: Partial<Library>): Library => ({ ...emptyLibrary(), ...p });
  const note = (id: string, text: string, at = T0, rev = 1, deleted = false): ScratchNote => ({ id, text, createdAt: T0, rev, updatedAt: at, ...(deleted ? { deleted } : {}) });
  const sk = (id: string, at = T0, rev = 1): Sketch => ({ id, w: 10, h: 10, strokes: [], rev, updatedAt: at });
  const show = (title: string, at = T0, rev = 1, more: Partial<Show> = {}): Show => ({ id: 'show', title, episodes: [], bible: [], rev, createdAt: T0, updatedAt: at, ...more });
  const other: Script = { ...script(['x1: a']), id: 'X', title: 'Other' };

  it('a script only one side has is new on the other', () => {
    expect(mergeLibrary(null, lib({ scripts: [base] }), lib({ scripts: [other] }), ctx).library.scripts.map((s) => s.id).sort()).toEqual(['S', 'X']);
  });
  it('a script deleted there and untouched here goes, with a copy kept', () => {
    const b = lib({ scripts: [base, other] });
    const r = mergeLibrary(b, b, lib({ scripts: [base], deleted: { X: T1 } }), ctx);
    expect(r.library.scripts.map((s) => s.id)).toEqual(['S']);
    expect(r.library.deleted.X).toBe(T1);
    expect(r.kept[0]).toMatchObject({ kind: 'script', thingId: 'X' });
    expect((r.kept[0].value as Script).title).toBe('Other');
  });
  it('a script deleted here and untouched there stays deleted', () => {
    const b = lib({ scripts: [base, other] });
    const r = mergeLibrary(b, lib({ scripts: [base], deleted: { X: T1 } }), b, ctx);
    expect(r.library.scripts.map((s) => s.id)).toEqual(['S']);
    expect(r.library.deleted.X).toBe(T1);
    expect(r.kept).toEqual([]);
  });
  it('a script deleted on one side but edited on the other stays, either way round', () => {
    const b = lib({ scripts: [base, other] });
    const edited = { ...other, title: 'Edited', rev: 2, updatedAt: T2 };
    const gone = lib({ scripts: [base], deleted: { X: T1 } }), kept = lib({ scripts: [base, edited] });
    for (const r of [mergeLibrary(b, gone, kept, ctx), mergeLibrary(b, kept, gone, ctx)]) {
      expect(r.library.scripts.find((s) => s.id === 'X')?.title).toBe('Edited');
      expect(r.library.deleted.X).toBeUndefined();
    }
  });
  it('with no last sync (a backup file) a deleted script comes back', () => {
    const r = mergeLibrary(null, lib({ deleted: { X: T2 } }), lib({ scripts: [other] }), ctx);
    expect(r.library.scripts.map((s) => s.id)).toEqual(['X']);
    expect(r.library.deleted).toEqual({});
  });
  it('notes: one side changed, both changed, delete against edit', () => {
    const b = lib({ scratch: [note('n1', 'one'), note('n2', 'two'), note('n3', 'three')] });
    const mine = lib({ scratch: [note('n1', 'one, mine', T1, 2), note('n2', 'two, mine', T1, 2), note('n3', 'three', T1, 2, true), note('n4', 'new here')] });
    const theirs = lib({ scratch: [note('n1', 'one'), note('n2', 'two, theirs', T2, 2), note('n3', 'three, edited', T1, 2), note('n5', 'new there')] });
    for (const [r, loser] of [[mergeLibrary(b, mine, theirs, ctx), 'Phone'], [mergeLibrary(b, theirs, mine, flip), 'Phone']] as const) {
      const by = new Map(r.library.scratch.map((n) => [n.id, n]));
      expect(by.get('n1')!.text).toBe('one, mine');
      expect(by.get('n2')!.text).toBe('two, theirs');
      expect(by.get('n3')).toMatchObject({ text: 'three, edited' });
      expect(by.get('n3')!.deleted).toBeUndefined();
      expect(by.has('n4') && by.has('n5')).toBe(true);
      expect(r.kept).toHaveLength(1);
      expect(r.kept[0]).toMatchObject({ kind: 'note', thingId: 'n2', device: loser, text: 'two, mine' });
    }
  });
  it('a note deleted on one side and untouched on the other is deleted', () => {
    const b = lib({ scratch: [note('n1', 'one')] });
    expect(mergeLibrary(b, lib({ scratch: [note('n1', 'one', T1, 2, true)] }), b, ctx).library.scratch[0].deleted).toBe(true);
    expect(mergeLibrary(b, b, lib({ scratch: [note('n1', 'one', T1, 2, true)] }), ctx).library.scratch[0].deleted).toBe(true);
  });
  it('drawings follow the same rules', () => {
    const b = lib({ sketches: [sk('k1')] });
    const r = mergeLibrary(b, lib({ sketches: [sk('k1', T1, 2)] }), lib({ sketches: [sk('k1', T2, 3), sk('k2')] }), ctx);
    expect(r.library.sketches.map((s) => `${s.id}:${s.rev}`)).toEqual(['k1:3', 'k2:1']);
    expect(r.kept[0]).toMatchObject({ kind: 'sketch', thingId: 'k1', device: 'Phone' });
  });
  it('a series changed on both sides is merged entry by entry', () => {
    const entry = (id: string, text: string, at = T0, rev = 1) => ({ id, kind: 'character' as const, name: id.toUpperCase(), text, rev, updatedAt: at });
    const b = lib({ shows: [show('Show', T0, 1, { bible: [entry('maya', 'Tall.'), entry('jon', 'Quiet.')], episodes: [{ scriptId: 'S', code: '101', status: 'idea' }] })] });
    const mine = lib({ shows: [show('Show', T1, 2, { bible: [entry('maya', 'Tall, left-handed.', T1, 2), entry('jon', 'Quiet, mine.', T1, 2)], episodes: [{ scriptId: 'S', code: '101', status: 'draft' }] })] });
    const theirs = lib({ shows: [show('Show, renamed', T2, 2, { bible: [entry('maya', 'Tall.'), entry('jon', 'Quiet, theirs.', T2, 2), entry('ana', 'New.')], episodes: [{ scriptId: 'S', code: '101', status: 'idea' }, { scriptId: 'X', code: '102', status: 'idea' }] })] });
    const r = mergeLibrary(b, mine, theirs, ctx);
    const s = r.library.shows[0];
    expect(s.title).toBe('Show, renamed');
    expect(s.bible.map((e) => e.text).sort()).toEqual(['New.', 'Quiet, theirs.', 'Tall, left-handed.']);
    expect(s.episodes).toEqual([{ scriptId: 'S', code: '101', status: 'draft' }, { scriptId: 'X', code: '102', status: 'idea' }]);
    expect(s.rev).toBe(3);
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0]).toMatchObject({ kind: 'entry', thingId: 'jon', text: 'Quiet, mine.' });
  });
  it('a series deleted on one side and edited on the other stays', () => {
    const b = lib({ shows: [show('Show')] });
    const r = mergeLibrary(b, lib({ shows: [show('Show', T2, 2, { deleted: true })] }), lib({ shows: [show('Show, edited', T1, 2)] }), ctx);
    expect(r.library.shows[0]).toMatchObject({ title: 'Show, edited' });
    expect(r.library.shows[0].deleted).toBeUndefined();
  });
  it('merging twice changes nothing more', () => {
    const b = lib({ scripts: [base], scratch: [note('n1', 'one')] });
    const mine = lib({ scripts: [edit(base, { s1a: 'mine' }, T1, 'phone')], scratch: [note('n1', 'mine', T1, 2)] });
    const theirs = lib({ scripts: [edit(base, { s1a: 'theirs' }, T2, 'pc')], scratch: [note('n1', 'theirs', T2, 2)] });
    const once = mergeLibrary(b, mine, theirs, ctx).library;
    const twice = mergeLibrary(once, once, once, ctx);
    expect(stable(twice.library)).toBe(stable(once));
    expect(twice.kept).toEqual([]);
    // The other device, taking the merged library, ends the same.
    expect(stable(mergeLibrary(b, theirs, once, flip).library)).toBe(stable(once));
  });
});

describe('the page choices and the cast page travel with the script', () => {
  const base = script(['s1: a', 's2: b']);
  const front = (place: string, at: string) => ({ cast: [{ name: 'JO', who: '40s' }], place, time: '', notes: '', rev: 1, updatedAt: at });
  it('a choice made on one device and words on the other are both kept, either way round', () => {
    const mine: Script = { ...base, format: 'stage', pageSet: { actPages: true }, front: front('A shop.', T1), rev: 2, updatedAt: T1 };
    const was: Script = { ...base, format: 'stage' };
    const theirs = edit(was, { s1a: 'reworded' }, T2, 'pc');
    for (const m of [mergeScript(was, mine, theirs, ctx).script, mergeScript(was, theirs, mine, flip).script]) {
      expect(m.pageSet).toEqual({ actPages: true });
      expect(m.front?.place).toBe('A shop.');
      expect(texts(m)).toContain('reworded');
    }
  });
  it('changed on both, the later one stands, either way round', () => {
    const mine: Script = { ...base, front: front('A shop.', T1), pageSet: { noWho: true }, rev: 2, updatedAt: T1 }, theirs: Script = { ...base, front: front('A pier.', T2), pageSet: { noEntrances: true }, rev: 2, updatedAt: T2 };
    for (const m of [mergeScript(base, mine, theirs, ctx).script, mergeScript(base, theirs, mine, flip).script]) {
      expect(m.front?.place).toBe('A pier.');
      expect(m.pageSet).toEqual({ noEntrances: true });
    }
  });
  it('taken away on one device, it is gone after a merge', () => {
    const was: Script = { ...base, front: front('A shop.', T0), pageSet: { sceneStyle: true } };
    const mine: Script = { ...was, rev: 2, updatedAt: T1 };
    delete mine.front; delete mine.pageSet;
    const theirs = edit(was, { s1a: 'reworded' }, T2, 'pc');
    for (const m of [mergeScript(was, mine, theirs, ctx).script, mergeScript(was, theirs, mine, flip).script]) expect([m.front, m.pageSet]).toEqual([undefined, undefined]);
  });
});
