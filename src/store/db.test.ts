import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeBlock, newScript } from '../model/ast';
import { newShow } from '../features/shows';
import { closeDb, deleteScript, getSetting, getSketch, getSketches, listScratch, listScripts, listShows, listVersions, loadScript, putScratch, putSetting, putShow, putSketch, saveScript } from './db';

beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });

describe('storage', () => {
  it('saves a script and opens it again unchanged', async () => {
    const s = newScript('Kettle', [makeBlock('scene', 'INT. KITCHEN - DAY', { sceneNumber: '4' }), makeBlock('action', 'A kettle screams.')]);
    await saveScript(s);
    expect(await loadScript(s.id)).toEqual(s);
    expect(await listScripts()).toMatchObject([{ id: s.id, title: 'Kettle', scenes: 1, words: 7 }]);
    expect(await loadScript('nope')).toBeNull();
  });
  it('keeps the three versions before the newest', async () => {
    let s = newScript('Drafts');
    await saveScript(s);
    for (let r = 2; r <= 6; r++) {
      s = { ...s, rev: r, blocks: [makeBlock('action', `Draft ${r}`)] };
      await saveScript(s);
    }
    const vs = await listVersions(s.id);
    expect(vs.map((v) => v.rev)).toEqual([5, 4, 3]);
    expect(vs[0].script.blocks[0].text).toBe('Draft 5');
    expect((await loadScript(s.id))!.blocks[0].text).toBe('Draft 6');
  });
  it('deletes a script with its versions, and keeps settings', async () => {
    const s = newScript('Gone');
    await saveScript(s);
    await saveScript({ ...s, rev: 2 });
    await putSetting('theme', 'black');
    await deleteScript(s.id);
    expect(await listScripts()).toEqual([]);
    expect(await listVersions(s.id)).toEqual([]);
    expect(await getSetting('theme', 'linen')).toBe('black');
    expect(await getSetting('missing', 7)).toBe(7);
  });
  it('keeps series, scratchpad notes and sketches, and hides deleted ones', async () => {
    const show = newShow('Harbour');
    await putShow(show);
    expect(await listShows()).toEqual([show]);
    await putShow({ ...show, deleted: true });
    expect(await listShows()).toEqual([]);
    await putScratch({ id: 'a', text: 'older', createdAt: '2026-01-01T00:00:00Z', rev: 1, updatedAt: '' });
    await putScratch({ id: 'b', text: 'newer', createdAt: '2026-02-01T00:00:00Z', rev: 1, updatedAt: '' });
    await putScratch({ id: 'c', text: 'gone', createdAt: '2026-03-01T00:00:00Z', rev: 2, updatedAt: '', deleted: true });
    expect((await listScratch()).map((n) => n.text)).toEqual(['newer', 'older']);
    const sk = { id: 's1', w: 800, h: 450, strokes: [{ color: 'ink', size: 3, pts: [1, 2, 0.5] }], rev: 1, updatedAt: '' };
    await putSketch(sk);
    expect(await getSketch('s1')).toEqual(sk);
    expect([...(await getSketches(['s1', 'nope', 's1'])).keys()]).toEqual(['s1']);
    await putSketch({ ...sk, strokes: [], deleted: true });
    expect(await getSketch('s1')).toBeNull();
  });
});
