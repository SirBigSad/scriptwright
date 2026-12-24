// Snapshots and their drawings: each state of a drawing is held once, for as long as a snapshot names it.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, expect, it } from 'vitest';
import { makeBlock, newScript } from '../model/ast';
import type { Sketch } from '../spen/ink';
import { DB_NAME, MAX_SNAPSHOTS, binScript, closeDb, deleteScript, deleteSnapshot, listSnapshots, onWrites, purgeBin, putSketch, putSnapshot, saveScript, settled, snapshotInk } from './db';

beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });
const T = '2026-01-01T00:00:00.000Z';
const ink = (id: string, rev: number): Sketch => ({ id, w: 9, h: 9, strokes: [{ color: 'ink', size: 3, pts: [rev, rev, 1] }], rev, updatedAt: T });
const script = { ...newScript('Comic', [makeBlock('scene', '')]), id: 'cm' };
const snap = (id: string, n = 1) => ({ id, scriptId: 'cm', name: id, at: `2026-01-01T00:00:${String(n).padStart(2, '0')}.000Z`, script });
const rows = async () => { const d = await openDB(DB_NAME), k = await d.getAllKeys('settings'); d.close(); return k.filter((x) => String(x).startsWith('snapink:')).length; };

it('a snapshot gives back its drawings as they were, and one that did not change is held once', async () => {
  await putSnapshot(snap('one', 1), [ink('a', 1), ink('b', 1)]);
  await putSketch(ink('a', 2));
  await putSnapshot(snap('two', 2), [ink('a', 2), ink('b', 1)]);
  expect(await rows()).toBe(3);
  const [two, one] = await listSnapshots('cm');
  expect((await snapshotInk(one.ink!)).get('a')).toEqual(ink('a', 1));
  expect((await snapshotInk(two.ink!)).get('a')).toEqual(ink('a', 2));
  await deleteSnapshot('one');
  expect(await rows()).toBe(2);
  expect((await snapshotInk(two.ink!)).get('b')).toEqual(ink('b', 1));
});
it('a drawing goes with the last snapshot that names it: the 41st, the script, the bin', async () => {
  for (let k = 0; k <= MAX_SNAPSHOTS; k++) await putSnapshot(snap(`s${k}`, k), [ink('a', k + 1)]);
  expect([(await listSnapshots('cm')).length, await rows()]).toEqual([MAX_SNAPSHOTS, MAX_SNAPSHOTS]);
  await deleteScript('cm');
  expect(await rows()).toBe(0);
  await saveScript(script);
  await putSnapshot(snap('x'), [ink('a', 1)]);
  await binScript('cm', T);
  expect(await rows()).toBe(1);
  await purgeBin('cm');
  expect(await rows()).toBe(0);
});
it('a snapshot from an older build has no drawings, and says so by leaving them out', async () => {
  await putSnapshot(snap('old'));
  expect((await listSnapshots('cm'))[0].ink).toBeUndefined();
});
it('a drawing on its way to storage is counted, so “saved” is not said before it is there', async () => {
  const seen: number[] = [];
  onWrites((n) => seen.push(n));
  void putSketch(ink('a', 1));
  await settled();
  onWrites(() => {});
  expect(seen).toEqual([0, 1, 0]);
});
