import { describe, expect, it } from 'vitest';
import { makeBlock as B, setRevision } from '../model/ast';
import type { Block, SceneMeta } from '../model/ast';
import { changeCount, mergeScene, sceneDiff, wordDiff } from './diff';
import { clearRevisionMarks, lockSceneNumbers, nextRevision, revisionCounts, scenesLocked, unlockSceneNumbers } from './production';
import { branchScene, dropLineTake, dropSceneTake, keepLineTake, mergeTake, switchToTake, useLineTake } from './takes';
import { editBlock, newRevisions } from '../model/ast';
import { scenes } from '../model/rules';

const texts = (bs: Block[]) => bs.map((b) => b.text);

describe('comparing', () => {
  it('shows what changed in a line, word by word', () => {
    expect(wordDiff('We are not going back.', 'We are never going back there.').filter((p) => p.kind !== 'same')).toEqual([
      { kind: 'del', text: 'not' }, { kind: 'add', text: 'never' }, { kind: 'del', text: 'back.' }, { kind: 'add', text: 'back there.' },
    ]);
    expect(wordDiff('Same.', 'Same.')).toEqual([{ kind: 'same', text: 'Same.' }]);
  });
  it('shows what changed in a scene, and merges by choosing sides', () => {
    const head = B('scene', 'INT. A - DAY');
    const mine = [head, B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Now.'), B('action', 'The end.')];
    const theirs = [head, B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Later.'), B('action', 'A door slams.'), B('action', 'The end.')];
    const h = sceneDiff(mine, theirs);
    expect(h.map((x) => x.kind)).toEqual(['same', 'change', 'same']);
    expect(changeCount(h)).toBe(1);
    expect(texts(mergeScene(h, []))).toEqual(texts(mine));
    expect(texts(mergeScene(h, ['theirs']))).toEqual(texts(theirs));
    const two = sceneDiff([head, B('action', 'One.'), B('action', 'Mid.'), B('action', 'Two.')], [head, B('action', 'Uno.'), B('action', 'Mid.'), B('action', 'Dos.')]);
    expect(texts(mergeScene(two, ['mine', 'theirs']))).toEqual(['INT. A - DAY', 'One.', 'Mid.', 'Dos.']);
  });
});

describe('takes for a line', () => {
  it('keeps wordings and swaps between them without losing any', () => {
    let b = B('dialogue', 'First wording.');
    b = keepLineTake(b);
    expect(keepLineTake(b)).toBe(b); // already kept
    b = editBlock(b, { text: 'Second wording.' });
    const first = b.takes![0].id;
    b = useLineTake(b, first);
    expect(b.text).toBe('First wording.');
    expect(b.takes!.map((t) => t.text)).toEqual(['Second wording.']);
    b = dropLineTake(b, b.takes![0].id);
    expect(b.takes).toBeUndefined();
  });
});

describe('takes for a scene', () => {
  const scene = () => [B('scene', 'INT. A - DAY'), B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Now.')];
  it('branches, switches and switches back with nothing lost', () => {
    const v1 = scene();
    let meta: SceneMeta = branchScene(undefined, v1);
    expect(meta.takes!.map((t) => t.label)).toEqual(['Take A']);
    expect(meta.takes![0].blocks[0].id).toBe(v1[0].id);
    expect(meta.takes![0].blocks[1].id).not.toBe(v1[1].id);
    // The writer goes on in the live scene.
    const v2 = [v1[0], v1[1], v1[2], editBlock(v1[3], { text: 'Never.' }), B('action', 'She leaves.')];
    const sw = switchToTake(meta, v2, meta.takes![0].id)!;
    expect(texts(sw.blocks)).toEqual(texts(v1));
    expect(sw.blocks[0].id).toBe(v1[0].id); // still the same scene
    meta = sw.meta;
    expect(meta.takes!.length).toBe(1);
    expect(texts(meta.takes![0].blocks)).toEqual(texts(v2));
    const back = switchToTake(meta, sw.blocks, meta.takes![0].id)!;
    expect(texts(back.blocks)).toEqual(texts(v2));
    expect(dropSceneTake(back.meta, back.meta.takes![0].id).takes).toBeUndefined();
  });
  it('merges a take place by place and keeps the scene as it was', () => {
    const v1 = scene();
    const meta = branchScene(undefined, v1, 'Angry');
    const v2 = [v1[0], editBlock(v1[1], { text: 'She paces.' }), v1[2], editBlock(v1[3], { text: 'Never.' })];
    const m = mergeTake(meta, v2, meta.takes![0].id, ['mine', 'theirs'])!;
    expect(texts(m.blocks)).toEqual(['INT. A - DAY', 'She paces.', 'MAYA', 'Now.']);
    expect(new Set(m.blocks.map((b) => b.id)).size).toBe(4);
    expect(m.meta.takes!.map((t) => t.label)).toEqual(['Angry', 'Before merging Angry']);
    expect(texts(m.meta.takes![1].blocks)).toEqual(texts(v2));
  });
});

describe('production', () => {
  it('locks scene numbers so new scenes get letters', () => {
    const s = [B('scene', 'A'), B('scene', 'B'), B('scene', 'C')];
    const locked = lockSceneNumbers(s);
    expect(scenesLocked(locked)).toBe(true);
    const grown = [locked[0], B('scene', 'NEW'), locked[1], locked[2]];
    expect(scenes(grown).map((x) => x.n)).toEqual(['1', '1A', '2', '3']);
    expect(scenes(lockSceneNumbers(grown)).map((x) => x.n)).toEqual(['1', '1A', '2', '3']);
    expect(scenes(unlockSceneNumbers(grown)).map((x) => x.n)).toEqual(['1', '2', '3', '4']);
  });
  it('marks what is written during a revision, and only that', () => {
    const a = B('action', 'Old.'), b = B('action', 'Untouched.');
    setRevision('1');
    const a2 = editBlock(a, { text: 'New.' });
    const moved = editBlock(b, { dualGroup: undefined });
    setRevision(null);
    expect(a2.revisionSetId).toBe('1');
    expect(moved.revisionSetId).toBeUndefined();
    expect(editBlock(a2, { text: 'Newer.' }).revisionSetId).toBe('1'); // no revision running: the mark stays
    const r = newRevisions();
    expect(nextRevision(r, [a, b])).toBe('1');
    expect(nextRevision(r, [a2, b])).toBe('2');
    expect([...revisionCounts([a2, b])]).toEqual([['1', 1]]);
    expect(clearRevisionMarks([a2, b])[0].revisionSetId).toBeUndefined();
  });
});
