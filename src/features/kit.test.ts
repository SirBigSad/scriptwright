// Automatic backups, the bin (alone and with sync, both ways round), the lock, the sprint, text
// shortcuts, the update notice, the tester's checklist, and saves that are durable before "saved".
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeHub } from '../../tests/fakehub.mjs';
import type { FakeHub } from '../../tests/fakehub.mjs';
import { makeBlock as B, newScript } from '../model/ast';
import type { Script } from '../model/ast';
import {
  applyLibrary, binScript, closeDb, getPictures, getSetting, listBin, listScripts, listSnapshots, listVersions, loadScript, markDeleted, onWrites, purgeBin,
  putPicture, putSetting, putSnapshot, readLibrary, restoreBin, saveScript, settled, writesPending,
} from '../store/db';
import { isBackup, makeBackup, readBackup } from '../sync/backup';
import { syncOnce } from '../sync/engine';
import type { SyncState } from '../sync/engine';
import { Hub } from '../sync/github';
import { emptyLibrary } from '../sync/merge';
import type { Kept, Library } from '../sync/merge';
import { NEWS } from '../ui/news';
import { AUTO_KEEP, autoDue, autoFiles, autoName, backupPassword, isAutoName, libraryMark, toPrune, whenOf, writeAuto } from './autobackup';
import { BIN_DAYS, binned, daysLeft, expired, putBack, revived } from './bin';
import { LOCK_AFTER, checkPin, lockFound, makePin, shouldLock, validPin, waitAfter } from './lock';
import { expand, isTrigger, setShortcut, tidyShortcuts } from './shortcuts';
import { MAX_SPRINTS, addSprint, clock, pace, secondsLeft, sprintSaid, tidyMinutes, tidySprints } from './sprint';
import { MAX_BUILDS, STANDING, setResult, stepsFor, tally, tidyResults, tryText } from './tryout';
import { RELEASES_API, RELEASES_PAGE, buildOf, checkDue, newer, stillNewer } from './update';

beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });

const DAY = 86400000;
const T0 = '2026-01-01T10:00:00.000Z';
const script = (id: string, title: string, words: string): Script => ({ ...newScript(title, [B('scene', 'INT. ROOM - DAY'), B('action', words)]), id, createdAt: T0, updatedAt: T0 });
const words = (lib: Library, id: string) => lib.scripts.find((s) => s.id === id)?.blocks.find((b) => b.type === 'action')?.text;

describe('automatic backups', () => {
  it('names a file by its minute, and knows its own files from any others', () => {
    const name = autoName(new Date(2026, 2, 9, 7, 5));
    expect(name).toBe('Scriptwright auto 2026-03-09 0705.scriptwright-backup.json');
    expect(isAutoName(name)).toBe(true);
    expect(whenOf(name)).toBe('2026-03-09 07:05');
    expect(isAutoName('My script.scriptwright-backup.json')).toBe(false);
    expect(isAutoName('Scriptwright auto 2026-03-09 0705.scriptwright-backup.json.bak')).toBe(false);
  });
  it('is due only when it is on, something changed, and the last one is most of a day old', () => {
    const now = Date.parse('2026-03-10T12:00:00Z');
    const o = { on: true, lastAt: '2026-03-09T12:00:00Z', lastMark: 'a', mark: 'b' };
    expect(autoDue(o, now)).toBe(true);
    expect(autoDue({ ...o, on: false }, now)).toBe(false);
    expect(autoDue({ ...o, mark: 'a' }, now)).toBe(false); // nothing changed
    expect(autoDue({ ...o, lastAt: '2026-03-10T06:00:00Z' }, now)).toBe(false); // one today already
    expect(autoDue({ ...o, lastAt: null, lastMark: null }, now)).toBe(true); // the first one
    expect(autoDue({ ...o, lastAt: 'nonsense' }, now)).toBe(true);
  });
  it('the mark changes when anything is written, added or deleted', () => {
    const a = script('a', 'One', 'x');
    const lib: Library = { ...emptyLibrary(), scripts: [a] };
    const m = libraryMark(lib);
    expect(libraryMark({ ...lib, scripts: [a] })).toBe(m);
    expect(libraryMark({ ...lib, scripts: [{ ...a, updatedAt: '2026-01-02T00:00:00.000Z' }] })).not.toBe(m);
    expect(libraryMark({ ...lib, scripts: [a, script('b', 'Two', 'y')] })).not.toBe(m);
    expect(libraryMark({ ...lib, scripts: [], deleted: { a: T0 } })).not.toBe(m);
  });
  it('keeps the newest ten and never touches a file that is not its own', async () => {
    const files = new Map<string, string>([['Holiday.jpg', 'x'], ['My own.scriptwright-backup.json', 'mine']]);
    const folder = {
      list: async () => [...files.keys()].map((name) => ({ name })),
      write: async (name: string, text: string) => { files.set(name, text); },
      remove: async (name: string) => { files.delete(name); },
    };
    for (let d = 1; d <= 13; d++) await writeAuto(folder, `backup ${d}`, new Date(2026, 0, d, 9, 0));
    const mine = autoFiles([...files.keys()].map((name) => ({ name })));
    expect(mine.length).toBe(AUTO_KEEP);
    expect(mine[0].name).toBe(autoName(new Date(2026, 0, 13, 9, 0))); // the newest first
    expect(mine[mine.length - 1].name).toBe(autoName(new Date(2026, 0, 4, 9, 0)));
    expect(files.get('Holiday.jpg')).toBe('x');
    expect(files.get('My own.scriptwright-backup.json')).toBe('mine');
    expect(toPrune([...files.keys()].map((name) => ({ name })))).toEqual([]);
  });
  it('never removes the file it has just written, even when the clock was set back and its name sorts oldest', async () => {
    const files = new Map<string, string>();
    const folder = {
      list: async () => [...files.keys()].map((name) => ({ name })),
      write: async (name: string, text: string) => { files.set(name, text); },
      remove: async (name: string) => { files.delete(name); },
    };
    for (let d = 1; d <= 10; d++) await writeAuto(folder, `backup ${d}`, new Date(2026, 5, d, 9, 0));
    // The phone's clock now says a year earlier.
    const r = await writeAuto(folder, 'the newest words', new Date(2025, 5, 1, 9, 0));
    expect(files.get(r.name)).toBe('the newest words');
    expect(r.removed).toEqual([autoName(new Date(2026, 5, 1, 9, 0))]); // the oldest of the others goes instead
    expect(files.size).toBe(AUTO_KEEP);
    const names = Array.from({ length: 12 }, (_, k) => ({ name: autoName(new Date(2026, 0, k + 1, 9, 0)) }));
    expect(toPrune(names, 10, names[0].name)).toEqual([names[2].name, names[1].name]);
    expect(toPrune(names, 10)).toEqual([names[1].name, names[0].name]);
    expect(toPrune(names, 10, 'not in the folder.txt')).toEqual([names[1].name, names[0].name]);
    expect(toPrune(names.slice(0, 1), 0, names[0].name)).toEqual([]);
  });
  it('a locked backup is never written plain: a password that was set but does not come back stops the backup', () => {
    expect(backupPassword({ noted: false, stored: null })).toEqual({ write: true, password: undefined });
    expect(backupPassword({ noted: true, stored: 'hunter2' })).toEqual({ write: true, password: 'hunter2' });
    // Set by an older build, before the note existed: still used.
    expect(backupPassword({ noted: false, stored: 'hunter2' })).toEqual({ write: true, password: 'hunter2' });
    expect(backupPassword({ noted: true, stored: null })).toEqual({ write: false });
    expect(backupPassword({ noted: true, stored: '' })).toEqual({ write: false });
  });
  it('removes nothing when the new file did not arrive', async () => {
    const names = Array.from({ length: 12 }, (_, k) => autoName(new Date(2026, 0, k + 1, 9, 0)));
    const removed: string[] = [];
    const folder = { list: async () => names.map((name) => ({ name })), write: async () => {}, remove: async (n: string) => { removed.push(n); } };
    await writeAuto(folder, 'lost', new Date(2026, 5, 1, 9, 0));
    expect(removed).toEqual([]);
  });
  it('a write that fails says so and removes nothing', async () => {
    const removed: string[] = [];
    const folder = { list: async () => [], write: async () => { throw new Error('disk full'); }, remove: async (n: string) => { removed.push(n); } };
    await expect(writeAuto(folder, 'x', new Date())).rejects.toThrow('disk full');
    expect(removed).toEqual([]);
  });
  it('what it writes is a backup that opens again, with or without a password', async () => {
    const lib: Library = { ...emptyLibrary(), scripts: [script('a', 'One', 'kept words')] };
    const plain = await makeBackup(lib, 'Phone', T0);
    expect(isBackup(plain)).toBe(true);
    expect(words((await readBackup(plain)).library, 'a')).toBe('kept words');
    const locked = await makeBackup(lib, 'Phone', T0, 'hunter2');
    expect(locked).not.toContain('kept words');
    await expect(readBackup(locked, 'wrong')).rejects.toThrow('wrong');
    expect(words((await readBackup(locked, 'hunter2')).library, 'a')).toBe('kept words');
  });
});

describe('the bin', () => {
  it('counts the days left and knows what has waited long enough', () => {
    const now = Date.parse('2026-03-31T12:00:00Z');
    expect(daysLeft('2026-03-31T11:00:00Z', now)).toBe(BIN_DAYS);
    expect(daysLeft('2026-03-21T11:00:00Z', now)).toBe(BIN_DAYS - 10);
    expect(daysLeft('2025-01-01T00:00:00Z', now)).toBe(0);
    expect(daysLeft('nonsense', now)).toBe(0);
    const rows = [{ id: 'old', at: new Date(now - BIN_DAYS * DAY).toISOString() }, { id: 'new', at: new Date(now - (BIN_DAYS * DAY - 1000)).toISOString() }, { id: 'odd', at: 'nonsense' }];
    expect(expired(rows, now)).toEqual(['old']); // a row with no readable date is never thrown away by itself
  });
  it('a deleted script waits in the bin with its snapshots, and comes back whole', async () => {
    const s = script('a', 'Kettle', 'A kettle screams.');
    await saveScript(s);
    await saveScript({ ...s, rev: 2 });
    await putSnapshot({ id: 'snap', scriptId: 'a', name: 'Before', at: T0, script: s });
    await putSetting('theme', 'black');
    expect(await binScript('a', '2026-02-01T00:00:00.000Z')).toBe(true);
    await markDeleted('a', '2026-02-01T00:00:00.000Z');
    expect(await listScripts()).toEqual([]);
    expect(await loadScript('a')).toBeNull();
    expect(await listVersions('a')).toEqual([]);
    expect((await readLibrary()).deleted.a).toBeTruthy();
    const bin = await listBin();
    expect(bin.map((b) => [b.id, b.script.title, b.script.blocks[1].text])).toEqual([['a', 'Kettle', 'A kettle screams.']]);
    expect((await listSnapshots('a')).length).toBe(1); // waits with it
    expect(await getSetting('theme', 'linen')).toBe('black');

    const r = await restoreBin('a', '2026-02-02T00:00:00.000Z', 'unused');
    expect(r).toMatchObject({ how: 'back', script: { id: 'a', rev: 3, updatedAt: '2026-02-02T00:00:00.000Z' } });
    expect((await loadScript('a'))!.blocks.map((b) => b.text)).toEqual(['INT. ROOM - DAY', 'A kettle screams.']);
    expect((await readLibrary()).deleted.a).toBeUndefined(); // so the next sync does not delete it again
    expect(await listBin()).toEqual([]);
    expect((await listSnapshots('a')).length).toBe(1);
    expect(await restoreBin('a', T0, 'x')).toBeNull();
    expect(await binScript('never-there', T0)).toBe(false);
  });
  it('putting back never writes over a script that is here again: the bin’s copy becomes its own script', async () => {
    const s = script('a', 'Kettle', 'the deleted wording');
    await saveScript(s);
    await binScript('a', T0);
    await saveScript({ ...s, rev: 5, blocks: [B('action', 'what the other device went on writing')] }); // came back through sync
    const r = await restoreBin('a', '2026-02-02T00:00:00.000Z', 'fresh');
    expect(r).toMatchObject({ how: 'copy', script: { id: 'fresh', title: 'Kettle (from the bin)' } });
    expect((await loadScript('a'))!.blocks[0].text).toBe('what the other device went on writing');
    expect((await loadScript('fresh'))!.blocks[1].text).toBe('the deleted wording');
    expect(await listBin()).toEqual([]);
  });
  it('the bin’s copy gets research pictures of its own, so deleting the other script for good cannot take them', async () => {
    const s = script('a', 'Kettle', 'the deleted wording');
    const scene = s.blocks[0].id;
    s.scenes = { [scene]: { rev: 1, updatedAt: T0, pics: [{ id: 'pic-1', name: 'The harbour' }, { id: 'pic-gone', name: 'Lost' }] } };
    await saveScript(s);
    await putPicture({ id: 'pic-1', scriptId: 'a', sceneId: scene, w: 4, h: 3, data: 'data:image/png;base64,AAAA', at: T0 });
    await binScript('a', T0);
    await saveScript({ ...s, rev: 5 }); // it came back through sync, still naming pic-1
    const r = (await restoreBin('a', '2026-02-02T00:00:00.000Z', 'fresh'))!;
    expect(r.how).toBe('copy');
    const pics = (await loadScript('fresh'))!.scenes[scene].pics!;
    expect(pics.map((p) => p.name)).toEqual(['The harbour', 'Lost']);
    expect(pics[0].id).not.toBe('pic-1');
    expect(pics[1].id).toBe('pic-gone'); // a picture that was not on the device stays named as it was
    expect((await getPictures([pics[0].id])).get(pics[0].id)).toMatchObject({ scriptId: 'fresh', sceneId: scene, data: 'data:image/png;base64,AAAA' });
    expect((await loadScript('a'))!.scenes[scene].pics![0].id).toBe('pic-1'); // the living script keeps its own
    // The other script is deleted for good: its pictures go, the copy's stay.
    await binScript('a', T0);
    await purgeBin('a');
    expect((await getPictures(['pic-1'])).size).toBe(0);
    expect((await getPictures([pics[0].id])).size).toBe(1);
  });
  it('deleting for good removes the script’s snapshots too, but not those of a script living here again', async () => {
    const a = script('a', 'A', 'x'), b = script('b', 'B', 'y');
    await saveScript(a); await saveScript(b);
    await putSnapshot({ id: 'sa', scriptId: 'a', name: 'A1', at: T0, script: a });
    await putSnapshot({ id: 'sb', scriptId: 'b', name: 'B1', at: T0, script: b });
    await binScript('a', T0); await binScript('b', T0);
    await saveScript(b); // b is back by another road
    await purgeBin('a'); await purgeBin('b');
    expect(await listBin()).toEqual([]);
    expect(await listSnapshots('a')).toEqual([]);
    expect((await listSnapshots('b')).length).toBe(1);
    expect(await loadScript('b')).not.toBeNull();
  });
  it('a script that sync removes on this device waits in this device’s bin', async () => {
    const a = script('a', 'A', 'x'), b = script('b', 'B', 'y');
    await saveScript(a); await saveScript(b);
    const before = await readLibrary();
    await applyLibrary({ ...before, scripts: [b], deleted: { a: T0 } }, [], before);
    expect((await listScripts()).map((m) => m.id)).toEqual(['b']);
    expect((await listBin()).map((x) => x.id)).toEqual(['a']);
  });
  it('an old save in the bin still opens (it is tidied like any script)', async () => {
    const s = script('a', 'Old', 'x') as unknown as Record<string, unknown>;
    delete s.plots; delete s.cast;
    await putSetting('bin:a', { id: 'a', at: T0, script: s });
    await putSetting('bin:broken', { id: 'broken', at: T0 });
    const bin = await listBin();
    expect(bin.length).toBe(1);
    expect(bin[0].script.plots).toEqual([]);
  });
});

/** A device: a library, what it remembers of the last sync, and its kept copies (as in sync.test.ts). */
function device(name: string, remote: FakeHub) {
  const d = {
    lib: emptyLibrary() as Library, state: null as SyncState | null, kept: [] as Kept[], clock: 0,
    sync: () => syncOnce({
      hub: new Hub({ owner: 'me', repo: 'scripts' }, 'good-token', remote.fetch), repo: 'me/scripts', device: name,
      now: () => `2026-02-01T00:00:${String(d.clock++).padStart(2, '0')}.000Z`,
      local: async () => d.lib,
      apply: async (merged, kept) => { d.lib = merged; d.kept.push(...kept); },
      state: async () => d.state, setState: async (s) => { d.state = s; },
    }),
  };
  return d;
}

describe('the bin and sync', () => {
  const start = async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'first words'), script('b', 'Two', 'other words')];
    await phone.sync(); await pc.sync();
    return { hub, phone, pc };
  };
  it('deleted on the phone, put back on the phone: it comes back on the PC', async () => {
    const { hub, phone, pc } = await start();
    const gone = phone.lib.scripts.find((s) => s.id === 'a')!;
    phone.lib = binned(phone.lib, 'a', '2026-01-02T00:00:00.000Z');
    await phone.sync(); await pc.sync();
    expect(pc.lib.scripts.map((s) => s.id)).toEqual(['b']);
    phone.lib = putBack(phone.lib, gone, '2026-01-03T00:00:00.000Z');
    expect(phone.lib.deleted.a).toBeUndefined();
    await phone.sync();
    expect(Object.keys(hub.files())).toContain('scripts/a.json');
    await pc.sync();
    expect(words(pc.lib, 'a')).toBe('first words');
    expect(pc.lib.deleted.a).toBeUndefined();
    // And it stays: another round changes nothing.
    await phone.sync(); await pc.sync();
    expect(phone.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(pc.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'b']);
  });
  it('deleted on the phone, put back from the PC’s own bin: it comes back on the phone', async () => {
    const { phone, pc } = await start();
    phone.lib = binned(phone.lib, 'a', '2026-01-02T00:00:00.000Z');
    await phone.sync();
    const pcCopy = pc.lib.scripts.find((s) => s.id === 'a')!; // what the PC's bin holds after the sync removes it
    await pc.sync();
    expect(pc.lib.scripts.map((s) => s.id)).toEqual(['b']);
    pc.lib = putBack(pc.lib, pcCopy, '2026-01-04T00:00:00.000Z');
    await pc.sync(); await phone.sync();
    expect(words(phone.lib, 'a')).toBe('first words');
    expect(phone.lib.deleted.a).toBeUndefined();
    await pc.sync();
    expect(pc.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'b']);
  });
  it('put back before any sync: the other device never loses it', async () => {
    const { phone, pc } = await start();
    const gone = phone.lib.scripts.find((s) => s.id === 'a')!;
    phone.lib = putBack(binned(phone.lib, 'a', '2026-01-02T00:00:00.000Z'), gone, '2026-01-02T00:05:00.000Z');
    await phone.sync(); await pc.sync();
    expect(pc.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(pc.kept).toEqual([]);
  });
  it('deleted here while the other device went on writing: the writing wins, both ways round', async () => {
    for (const first of ['deleter', 'writer'] as const) {
      const { phone, pc } = await start();
      phone.lib = binned(phone.lib, 'a', '2026-01-02T00:00:00.000Z');
      pc.lib = { ...pc.lib, scripts: pc.lib.scripts.map((s) => (s.id === 'a' ? { ...s, rev: s.rev + 1, updatedAt: '2026-01-02T00:00:00.000Z', blocks: s.blocks.map((b) => (b.type === 'action' ? { ...b, text: 'still being written', rev: b.rev + 1, updatedAt: '2026-01-02T00:00:00.000Z', deviceId: 'pc' } : b)) } : s)) };
      if (first === 'deleter') { await phone.sync(); await pc.sync(); await phone.sync(); }
      else { await pc.sync(); await phone.sync(); await pc.sync(); }
      expect(words(phone.lib, 'a'), first).toBe('still being written');
      expect(words(pc.lib, 'a'), first).toBe('still being written');
      expect(phone.lib.deleted.a, first).toBeUndefined();
    }
  });
  it('a script brought back keeps its place as newer than the delete', () => {
    const s = script('a', 'One', 'x');
    const back = revived(s, '2026-03-01T00:00:00.000Z');
    expect(back.rev).toBe(s.rev + 1);
    expect(back.updatedAt).toBe('2026-03-01T00:00:00.000Z');
    expect(back.blocks).toEqual(s.blocks);
  });
});

describe('the lock', () => {
  it('takes four to eight digits and nothing else', () => {
    expect(['1234', '12345678', '0000'].every(validPin)).toBe(true);
    expect(['123', '123456789', '12a4', '', ' 1234', '１２３４'].some(validPin)).toBe(false);
  });
  it('stores a salted slow hash, never the PIN, and only the right PIN opens it', async () => {
    const a = await makePin('4821', 2000), b = await makePin('4821', 2000);
    expect(a).not.toContain('4821');
    expect(a).not.toBe(b); // a fresh salt each time
    expect(JSON.parse(a)).toMatchObject({ v: 1, kdf: 'PBKDF2-SHA256', iter: 2000 });
    expect(await checkPin('4821', a)).toBe(true);
    expect(await checkPin('4822', a)).toBe(false);
    expect(await checkPin('', a)).toBe(false);
    expect(await checkPin('4821', null)).toBe(false);
    expect(await checkPin('4821', 'not json')).toBe(false);
    expect(await checkPin('4821', '{"salt":"zz","hash":"zz"}')).toBe(false);
    expect(await checkPin('4821', '{"salt":"","hash":""}')).toBe(false);
  });
  it('uses a slow setting by default', async () => {
    expect(JSON.parse(await makePin('1234')).iter).toBeGreaterThanOrEqual(300000);
  });
  it('asks again after five minutes away, not before', () => {
    const t = 1_000_000;
    expect(shouldLock(null, t)).toBe(false);
    expect(shouldLock(t, t + LOCK_AFTER - 1)).toBe(false);
    expect(shouldLock(t, t + LOCK_AFTER)).toBe(true);
  });
  it('a clock set back while away locks, and so does five minutes by the device’s steady count', () => {
    const t = 1_000_000;
    expect(shouldLock(t, t - 1)).toBe(true);
    expect(shouldLock(t, t + 1000, LOCK_AFTER)).toBe(true);
    expect(shouldLock(t, t + 1000, LOCK_AFTER - 1)).toBe(false);
    expect(shouldLock(null, t - 1, LOCK_AFTER)).toBe(false); // it was never out of sight
  });
  it('a PIN that was set but cannot be read keeps the lock shut; it never reads as “no PIN”', () => {
    const pin = '{"v":1}';
    expect(lockFound({ noted: false, stored: null, failed: false, windows: false })).toBe('none');
    expect(lockFound({ noted: true, stored: pin, failed: false, windows: false })).toBe('pin');
    // A PIN from an older build, before the note existed.
    expect(lockFound({ noted: false, stored: pin, failed: false, windows: false })).toBe('pin');
    // The secure storage failed, or its entry is gone: shut, on the phone and in a browser.
    expect(lockFound({ noted: true, stored: null, failed: true, windows: false })).toBe('unreadable');
    expect(lockFound({ noted: true, stored: null, failed: false, windows: false })).toBe('unreadable');
    // Windows: an error keeps it shut; only an entry Windows says is gone (the way back the app describes) opens it.
    expect(lockFound({ noted: true, stored: null, failed: true, windows: true })).toBe('unreadable');
    expect(lockFound({ noted: true, stored: null, failed: false, windows: true })).toBe('taken-out');
  });
  it('makes guessing slow: no wait for four slips, then longer and longer, five minutes at most', () => {
    expect([1, 2, 3, 4].map(waitAfter)).toEqual([0, 0, 0, 0]);
    expect([5, 6, 7, 8, 9, 20].map(waitAfter)).toEqual([30000, 60000, 120000, 240000, 300000, 300000]);
  });
});

describe('the writing sprint', () => {
  it('counts down and shows a clock', () => {
    const t = 5_000_000;
    expect(secondsLeft(t, 15, t)).toBe(900);
    expect(secondsLeft(t, 15, t + 899_001)).toBe(1);
    expect(secondsLeft(t, 15, t + 2_000_000)).toBe(0);
    expect([900, 61, 9, 0, -4].map(clock)).toEqual(['15:00', '1:01', '0:09', '0:00', '0:00']);
    expect([0, 3.6, 999, 'x', -2].map(tidyMinutes)).toEqual([1, 4, 180, 15, 1]);
  });
  it('keeps a short history, newest first', () => {
    let list = tidySprints(null);
    for (let k = 0; k < MAX_SPRINTS + 5; k++) list = addSprint(list, { at: `2026-01-01T00:${String(k).padStart(2, '0')}:00Z`, minutes: 10, words: k });
    expect(list.length).toBe(MAX_SPRINTS);
    expect(list[0].words).toBe(MAX_SPRINTS + 4);
    expect(tidySprints([{ at: 'x', minutes: 5, words: 9 }, { at: 3 }, null, 'junk']).length).toBe(1);
  });
  it('says what was written in plain words, and the pace', () => {
    expect(sprintSaid({ at: T0, minutes: 15, words: 240 })).toBe('Sprint over: 240 words in 15 minutes.');
    expect(sprintSaid({ at: T0, minutes: 1, words: 1 })).toBe('Sprint over: 1 word in 1 minute.');
    expect(sprintSaid({ at: T0, minutes: 15, words: 0 })).toBe('Sprint over. No new words this time.');
    expect(sprintSaid({ at: T0, minutes: 15, words: -12 })).toContain('cut more than you wrote');
    expect(sprintSaid({ at: T0, minutes: 15, words: 30, early: true, ran: 120 })).toBe('Sprint stopped: 30 words.');
    expect(pace({ at: T0, minutes: 15, words: 240 })).toBe(16);
    expect(pace({ at: T0, minutes: 15, words: 30, early: true, ran: 120 })).toBe(15);
  });
});

describe('text shortcuts', () => {
  const list = [{ from: 'mk', to: 'MAYA KOWALSKI' }, { from: 'k', to: 'kettle' }, { from: 'int', to: 'INT. KITCHEN - DAY' }];
  const type = (text: string) => expand(text, text.length, list);
  it('fills the phrase in when the letters are followed by a space or a mark', () => {
    expect(type('mk ')).toEqual({ text: 'MAYA KOWALSKI ', caret: 14 });
    expect(type('Enter mk.')).toEqual({ text: 'Enter MAYA KOWALSKI.', caret: 20 });
    expect(type('(mk)')?.text).toBe('(MAYA KOWALSKI)');
    expect(type('“mk”')?.text).toBe('“MAYA KOWALSKI”');
    expect(type('the k,')?.text).toBe('the kettle,');
  });
  it('knows the characters that set a shortcut off', () => {
    for (const ch of [' ', '.', ',', '!', '?', ')', '\n']) expect(isTrigger(ch), JSON.stringify(ch)).toBe(true);
    for (const ch of ['a', 'K', '7', '', '-']) expect(isTrigger(ch), JSON.stringify(ch)).toBe(false);
  });
  it('never fires inside a word, on its own start, or without the letters', () => {
    expect(type('amk ')).toBeNull(); // the end of a longer word
    expect(type('milk ')).toBeNull();
    expect(type('x_mk ')).toBeNull();
    expect(type('3k ')).toBeNull();
    expect(type('mk')).toBeNull(); // no space or mark yet
    expect(type('MK ')).toBeNull(); // capitals matter
    expect(type(' ')).toBeNull();
    expect(expand('mk ', 3, [])).toBeNull();
  });
  it('works in the middle of a line and leaves the rest alone', () => {
    const text = 'Then mk walks in.';
    expect(expand(text, 8, list)).toEqual({ text: 'Then MAYA KOWALSKI walks in.', caret: 19 });
    expect(expand(text, 5, list)).toBeNull();
    expect(expand(text, 99, list)).toBeNull();
  });
  it('the longest shortcut that fits wins', () => {
    const two = [{ from: 'k', to: 'kettle' }, { from: 'bk', to: 'black kettle' }];
    expect(expand('bk ', 3, two)?.text).toBe('black kettle ');
  });
  it('keeps the list tidy: no spaces in the letters, no doubles, no empty phrases', () => {
    expect(tidyShortcuts([{ from: ' m k ', to: 'Maya' }, { from: 'mk', to: 'again' }, { from: 'x', to: '  ' }, { from: '', to: 'y' }, null, 4, { from: 'nl', to: 'two\nlines' }])).toEqual([{ from: 'mk', to: 'Maya' }, { from: 'nl', to: 'two lines' }]);
    expect(tidyShortcuts('junk')).toEqual([]);
    let l = setShortcut([], 'mk', 'Maya');
    l = setShortcut(l, 'mk', 'Maya Kowalski'); // the same letters: replaced
    expect(l).toEqual([{ from: 'mk', to: 'Maya Kowalski' }]);
    expect(setShortcut(l, '  ', 'x')).toEqual(l);
    expect(setShortcut(l, 'x', ' ')).toEqual(l);
  });
});

describe('the update notice', () => {
  it('asks only the public releases address of this app', () => {
    expect(RELEASES_API).toBe('https://api.github.com/repos/SirBigSad/scriptwright/releases/latest');
  });
  it('reads the build number from a release', () => {
    expect(buildOf({ tag_name: 'build-41', name: 'Scriptwright build 41' })).toBe(41);
    expect(buildOf({ tag_name: 'v2.0', name: 'Scriptwright build 7' })).toBe(7);
    expect(buildOf({ tag_name: 'v2.0' })).toBeNull();
    expect(buildOf(null)).toBeNull();
    expect(buildOf('build-9')).toBeNull();
  });
  it('speaks up only for a newer build, and only links to the releases page', () => {
    const rel = { tag_name: 'build-41', html_url: `${RELEASES_PAGE}/tag/build-41` };
    expect(newer(rel, '40')).toEqual({ build: 41, url: `${RELEASES_PAGE}/tag/build-41` });
    expect(newer(rel, '41')).toBeNull();
    expect(newer(rel, '52')).toBeNull();
    expect(newer({ tag_name: 'build-41', html_url: 'https://evil.example/x' }, '40')).toEqual({ build: 41, url: RELEASES_PAGE });
    expect(newer({ message: 'rate limited' }, '40')).toBeNull();
    expect(newer(rel, 'dev')?.build).toBe(41); // a build made by hand counts as older
  });
  it('asks at most once a day, and forgets a notice once this build has caught up', () => {
    const now = Date.parse('2026-03-10T12:00:00Z');
    expect(checkDue(null, now)).toBe(true);
    expect(checkDue('2026-03-10T00:00:00Z', now)).toBe(false);
    expect(checkDue('2026-03-09T12:00:00Z', now)).toBe(true);
    expect(stillNewer({ build: 41, url: 'u' }, '40')).toEqual({ build: 41, url: 'u' });
    expect(stillNewer({ build: 41, url: 'u' }, '41')).toBeNull();
    expect(stillNewer(null, '1')).toBeNull();
  });
});

describe('try this build', () => {
  it('every step has an id of its own and words, and this build has steps for its new things', () => {
    const all = [...NEWS.try, ...STANDING];
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(all.every((s) => s.text.length > 20 && !/\bclick/i.test(s.text))).toBe(true);
    expect(NEWS.try.length).toBeGreaterThan(5);
  });
  it('leaves out steps a device cannot do', () => {
    expect(stepsFor('windows', STANDING).some((s) => s.id === 's-pen')).toBe(false);
    expect(stepsFor('android', STANDING).some((s) => s.id === 's-pen')).toBe(true);
  });
  it('keeps results per build, a note only with Wrong, and the last ten builds', () => {
    let r = setResult({}, '12', 's-write', 'works', 'ignored', T0);
    r = setResult(r, '12', 's-save', 'wrong', '  the line was gone  ', T0);
    expect(r['12']).toEqual({ 's-write': { v: 'works', at: T0 }, 's-save': { v: 'wrong', at: T0, note: 'the line was gone' } });
    r = setResult(r, '12', 's-write', null, '', T0);
    expect(r['12']['s-write']).toBeUndefined();
    for (let b = 13; b < 13 + MAX_BUILDS + 2; b++) r = setResult(r, String(b), 's-write', 'skip', '', T0);
    expect(Object.keys(r).length).toBe(MAX_BUILDS);
    expect(r['12']).toBeUndefined();
    expect(tidyResults({ 12: { a: { v: 'works', at: T0 }, b: { v: 'maybe' }, c: null }, x: 'junk' })).toEqual({ 12: { a: { v: 'works', at: T0 } } });
    expect(tidyResults([1, 2])).toEqual({});
  });
  it('shares the build, the device, the steps and the notes as plain text', () => {
    const fresh = [{ id: 'bin', text: 'Delete a script and put it back.' }], standing = [{ id: 's-write', text: 'Write a short scene.' }, { id: 's-save', text: 'Close and open.' }];
    const results = { bin: { v: 'works' as const, at: T0 }, 's-save': { v: 'wrong' as const, at: T0, note: 'came back empty' } };
    expect(tally([...fresh, ...standing], results)).toEqual({ works: 1, wrong: 1, skip: 0, left: 1 });
    const text = tryText({ build: '12', device: 'android (Phone)', agent: 'UA', fresh, standing, results, at: T0 });
    expect(text).toContain('build 12 · android (Phone)');
    expect(text).toContain('1 work, 1 wrong, 0 skipped, 1 not tried.');
    expect(text).toContain('[WORKS] bin: Delete a script and put it back.');
    expect(text).toContain('[WRONG] s-save: Close and open.\n         Note: came back empty');
    expect(text).toContain('[  -  ] s-write');
  });
});

describe('saved means on the device', () => {
  it('counts writes while they are on their way, and settles when they have landed', async () => {
    const seen: number[] = [];
    onWrites((n) => seen.push(n));
    expect(writesPending()).toBe(0);
    const s = script('a', 'One', 'x');
    const p1 = saveScript(s), p2 = putSetting('settings', { view: 'pages' });
    expect(writesPending()).toBe(2);
    let done = false;
    const all = settled().then(() => { done = true; });
    expect(done).toBe(false);
    await all;
    await p1; await p2;
    expect(writesPending()).toBe(0);
    expect(await getSetting('settings', {})).toEqual({ view: 'pages' });
    expect(await loadScript('a')).not.toBeNull();
    expect(Math.max(...seen)).toBe(2);
    expect(seen[seen.length - 1]).toBe(0);
    onWrites(() => {});
  });
  it('a write that fails still lets the count come back to nothing', async () => {
    onWrites(() => {});
    // A value IndexedDB cannot store (a function) makes the write fail.
    await expect(putSetting('bad', () => 1)).rejects.toBeTruthy();
    expect(writesPending()).toBe(0);
    await settled();
  });
});
