import { describe, expect, it } from 'vitest';
import { fakeHub } from '../../tests/fakehub.mjs';
import type { FakeHub } from '../../tests/fakehub.mjs';
import type { Block, Script } from '../model/ast';
import { newRevisions } from '../model/ast';
import { isBackup, isLocked, makeBackup, readBackup } from './backup';
import { fromFiles, syncOnce, toFiles } from './engine';
import type { SyncState } from './engine';
import { blobSha, Hub, HubError, parseRepo } from './github';
import { fromLegacy, fromLegacyFiles } from './legacy';
import { emptyLibrary, stable } from './merge';
import type { Kept, Library } from './merge';

const T0 = '2026-01-01T10:00:00.000Z';
const blk = (id: string, type: Block['type'], text: string, at = T0, rev = 1, dev = 'base'): Block => ({ id, type, text, rev, updatedAt: at, deviceId: dev });
const script = (id: string, title: string, words: string): Script => ({
  v: 2, id, title, titlePage: { title, credit: 'Written by', author: '', source: '', draft: '', contact: '' },
  blocks: [blk(`${id}-h`, 'scene', 'INT. ROOM - DAY'), blk(`${id}-a`, 'action', words)], scenes: {}, paper: 'letter', beats: [], revisions: newRevisions(), pins: [], voices: {}, plots: [], cast: {}, bookmarks: [], rev: 1, createdAt: T0, updatedAt: T0,
});
const reword = (s: Script, words: string, at: string, dev: string): Script => ({ ...s, blocks: s.blocks.map((b) => (b.type === 'action' ? { ...b, text: words, rev: b.rev + 1, updatedAt: at, deviceId: dev } : b)), rev: s.rev + 1, updatedAt: at });

/** A device: a library, what it remembers of the last sync, and its kept copies. */
function device(name: string, remote: FakeHub, token = 'good-token') {
  const d = {
    lib: emptyLibrary() as Library, state: null as SyncState | null, kept: [] as Kept[], clock: 0,
    sync: () => syncOnce({
      hub: new Hub({ owner: 'me', repo: 'scripts' }, token, remote.fetch), repo: 'me/scripts', device: name,
      now: () => `2026-02-01T00:00:${String(d.clock++).padStart(2, '0')}.000Z`,
      local: async () => d.lib,
      apply: async (merged, kept) => { d.lib = merged; d.kept.push(...kept); },
      state: async () => d.state, setState: async (s) => { d.state = s; },
    }),
  };
  return d;
}
const words = (lib: Library, id: string) => lib.scripts.find((s) => s.id === id)?.blocks.find((b) => b.type === 'action')?.text;

describe('GitHub sync', () => {
  it('reads a repo name in the forms people paste', () => {
    expect(parseRepo('me/scripts')).toEqual({ owner: 'me', repo: 'scripts' });
    expect(parseRepo(' https://github.com/me/my-scripts.git ')).toEqual({ owner: 'me', repo: 'my-scripts' });
    expect(parseRepo('just-a-name')).toBeNull();
  });
  it('gives a file the same id git does', async () => {
    expect(await blobSha('hello\n')).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    expect(await blobSha('')).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  });
  it('the library goes to files and comes back the same', () => {
    const lib: Library = { ...emptyLibrary(), scripts: [script('a', 'Été', 'Café — “quotes” 日本')], scratch: [{ id: 'n', text: 'note', createdAt: T0, rev: 1, updatedAt: T0 }], sketches: [{ id: 'k', w: 4, h: 4, strokes: [], rev: 1, updatedAt: T0 }], deleted: { gone: T0 } };
    expect(stable(fromFiles(toFiles(lib)))).toBe(stable(lib));
    expect(Object.keys(toFiles(lib)).sort()).toEqual(['manifest.json', 'scratch.json', 'scripts/a.json', 'sketches/k.json']);
  });
  it('a first sync fills an empty repo; the second device gets it all', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'first words'), script('b', 'Two', 'more words')];
    const r = await phone.sync();
    expect(r.pushed).toBe(4);
    expect(Object.keys(hub.files()).sort()).toEqual(['manifest.json', 'scratch.json', 'scripts/a.json', 'scripts/b.json']);
    await pc.sync();
    expect(pc.lib.scripts.map((s) => s.title).sort()).toEqual(['One', 'Two']);
    expect(words(pc.lib, 'a')).toBe('first words');
  });
  it('everything changed goes up as one commit, and a sync with nothing new commits nothing', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync();
    const before = hub.history().length;
    phone.lib = { ...phone.lib, scripts: [reword(phone.lib.scripts[0], 'y', '2026-01-02T00:00:00.000Z', 'phone'), script('c', 'Three', 'z')], scratch: [{ id: 'n', text: 'idea', createdAt: T0, rev: 1, updatedAt: T0 }] };
    const r = await phone.sync();
    expect(r.pushed).toBe(3);
    expect(hub.history().length).toBe(before + 1);
    expect(hub.history()[0]).toBe('Scriptwright sync from Phone');
    const again = await phone.sync();
    expect(again.pushed).toBe(0);
    expect(hub.history().length).toBe(before + 1);
    // Unchanged files are not downloaded again.
    hub.calls.length = 0;
    await phone.sync();
    expect(hub.calls.filter((c) => c.includes('/git/blobs/'))).toEqual([]);
  });
  it('changes go both ways, and a clash keeps the loser as a take on both devices', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'start')];
    await phone.sync(); await pc.sync();
    pc.lib = { ...pc.lib, scripts: [reword(pc.lib.scripts[0], 'from the pc', '2026-01-03T00:00:00.000Z', 'pc')] };
    await pc.sync(); await phone.sync();
    expect(words(phone.lib, 'a')).toBe('from the pc');
    // Now both write the same scene before syncing.
    phone.lib = { ...phone.lib, scripts: [reword(phone.lib.scripts[0], 'phone, earlier', '2026-01-04T00:00:00.000Z', 'phone')] };
    pc.lib = { ...pc.lib, scripts: [reword(pc.lib.scripts[0], 'pc, later', '2026-01-05T00:00:00.000Z', 'pc')] };
    await phone.sync();
    const r = await pc.sync();
    expect(r.kept).toBe(1);
    expect(words(pc.lib, 'a')).toBe('pc, later');
    await phone.sync();
    for (const d of [phone, pc]) {
      expect(words(d.lib, 'a')).toBe('pc, later');
      const takes = d.lib.scripts[0].scenes['a-h'].takes!;
      expect(takes).toHaveLength(1);
      expect(takes[0].label).toMatch(/^Conflict backup — Phone /);
      expect(takes[0].blocks[1].text).toBe('phone, earlier');
    }
    expect(pc.kept).toHaveLength(1);
    expect(stable(phone.lib)).toBe(stable(pc.lib));
  });
  it('a delete travels; a delete against an edit keeps the script', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'x'), script('b', 'Two', 'y')];
    await phone.sync(); await pc.sync();
    phone.lib = { ...phone.lib, scripts: phone.lib.scripts.filter((s) => s.id !== 'a'), deleted: { a: '2026-01-02T00:00:00.000Z' } };
    await phone.sync();
    expect(Object.keys(hub.files())).not.toContain('scripts/a.json');
    await pc.sync();
    expect(pc.lib.scripts.map((s) => s.id)).toEqual(['b']);
    expect(pc.kept[0]).toMatchObject({ kind: 'script', thingId: 'a' }); // a copy stays in case it was a slip
    // Delete b on the phone, edit b on the PC.
    phone.lib = { ...phone.lib, scripts: [], deleted: { ...phone.lib.deleted, b: '2026-01-03T00:00:00.000Z' } };
    pc.lib = { ...pc.lib, scripts: [reword(pc.lib.scripts[0], 'still being written', '2026-01-03T00:00:00.000Z', 'pc')] };
    await pc.sync(); await phone.sync();
    expect(words(phone.lib, 'b')).toBe('still being written');
    expect(phone.lib.deleted.b).toBeUndefined();
  });
  it('if the other device commits in between, it pulls and merges again', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync(); await pc.sync();
    pc.lib = { ...pc.lib, scripts: [...pc.lib.scripts, script('p', 'From the PC', 'pc words')] };
    phone.lib = { ...phone.lib, scripts: [...phone.lib.scripts, script('q', 'From the phone', 'phone words')] };
    // The PC's commit lands just as the phone is about to move the branch.
    const pcFiles = toFiles(pc.lib);
    hub.beforeMove = (h) => { h.put({ 'scripts/p.json': pcFiles['scripts/p.json'] }, 'Scriptwright sync from PC'); };
    const r = await phone.sync();
    expect(r.tries).toBe(2);
    expect(phone.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'p', 'q']);
    expect(Object.keys(hub.files()).sort()).toEqual(['manifest.json', 'scratch.json', 'scripts/a.json', 'scripts/p.json', 'scripts/q.json']);
  });
  it('gives up after three tries without losing anything here', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync();
    phone.lib = { ...phone.lib, scripts: [reword(phone.lib.scripts[0], 'mine', '2026-01-02T00:00:00.000Z', 'phone')] };
    let n = 0;
    const meddle = (h: FakeHub) => { h.put({ [`other-${n++}.txt`]: 'x' }); h.beforeMove = meddle; };
    hub.beforeMove = meddle;
    await expect(phone.sync()).rejects.toMatchObject({ problem: 'moved' });
    expect(n).toBe(3);
    expect(words(phone.lib, 'a')).toBe('mine');
    hub.beforeMove = null;
    await phone.sync();
    expect(JSON.parse(hub.files()['scripts/a.json']).blocks[1].text).toBe('mine');
  });
  it('says plainly what is wrong: no signal, a bad token, a public repo, a repo it cannot reach', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    hub.offline = true;
    await expect(phone.sync()).rejects.toMatchObject({ problem: 'offline' });
    hub.offline = false;
    await expect(device('Phone', hub, 'wrong').sync()).rejects.toMatchObject({ problem: 'token' });
    await expect(device('Phone', fakeHub({ isPrivate: false })).sync()).rejects.toMatchObject({ problem: 'public' });
    await expect(device('Phone', fakeHub({ name: 'someone/else' })).sync()).rejects.toBeInstanceOf(HubError);
    expect(hub.head).toBeNull(); // nothing was written by any of those
  });
  it('a repo swapped for an empty one does not delete what is here', async () => {
    const phone = device('Phone', fakeHub());
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync();
    const fresh = fakeHub();
    const d2 = device('Phone', fresh);
    d2.lib = phone.lib; d2.state = phone.state;
    await d2.sync();
    expect(d2.lib.scripts).toHaveLength(1);
    expect(Object.keys(fresh.files())).toContain('scripts/a.json');
  });
  it('a repo deleted and made again under the same name does not delete what is here', async () => {
    const old = fakeHub();
    const phone = device('Phone', old);
    phone.lib.scripts = [script('a', 'One', 'x'), script('b', 'Two', 'y')];
    await phone.sync();
    // The repo is made again and another device, new to it, syncs first.
    const again = fakeHub();
    const pc = device('PC', again);
    pc.lib.scripts = [script('c', 'Three', 'z')];
    await pc.sync();
    const back = device('Phone', again);
    back.lib = phone.lib; back.state = phone.state;
    await back.sync();
    expect(back.lib.scripts.map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    expect(back.kept).toEqual([]);
    expect(Object.keys(again.files())).toContain('scripts/a.json');
  });
  it('a file in the repo that cannot be read stops the sync instead of counting as deleted', async () => {
    const hub = fakeHub();
    const phone = device('Phone', hub), pc = device('PC', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync(); await pc.sync();
    hub.put({ 'scripts/a.json': '{"id":"a","blocks":[' });
    await expect(pc.sync()).rejects.toMatchObject({ problem: 'damaged' });
    expect(pc.lib.scripts).toHaveLength(1);
  });
  it('leaves files that are not its own alone', async () => {
    const hub = fakeHub();
    hub.put({ 'README.md': 'my scripts' });
    const phone = device('Phone', hub);
    phone.lib.scripts = [script('a', 'One', 'x')];
    await phone.sync();
    expect(hub.files()['README.md']).toBe('my scripts');
    expect(Object.keys(hub.files())).toContain('scripts/a.json');
  });
});

describe('the backup file', () => {
  const lib: Library = { ...emptyLibrary(), scripts: [script('a', 'One', 'secret words')], scratch: [{ id: 'n', text: 'note', createdAt: T0, rev: 1, updatedAt: T0 }] };
  it('goes out and comes back the same', async () => {
    const text = await makeBackup(lib, 'Phone', T0);
    expect(isBackup(text)).toBe(true);
    expect(isLocked(text)).toBe(false);
    const back = await readBackup(text);
    expect(stable(back.library)).toBe(stable(lib));
    expect(back.device).toBe('Phone');
  });
  it('with a password it cannot be read without it', async () => {
    const text = await makeBackup(lib, 'Phone', T0, 'open sesame');
    expect(text).not.toContain('secret words');
    expect(isBackup(text) && isLocked(text)).toBe(true);
    await expect(readBackup(text)).rejects.toThrow('locked');
    await expect(readBackup(text, 'wrong')).rejects.toThrow('wrong');
    expect(stable((await readBackup(text, 'open sesame')).library)).toBe(stable(lib));
  });
  it('is not fooled by other files', async () => {
    expect(isBackup('Title: A script\n\nINT. ROOM - DAY')).toBe(false);
    expect(isBackup('{"some":"json"}')).toBe(false);
    await expect(readBackup('{"some":"json"}')).rejects.toThrow('bad');
  });
});

describe('scripts from the first Scriptwright', () => {
  const old = {
    v: 1, id: 'abc', title: 'Night Bus', made: 1750000000000, saved: 1760000000000, logline: 'A driver and a stranger.',
    tp: { title: 'NIGHT BUS', credit: 'Written by', author: 'Me', source: '', draft: 'First', contact: '' },
    blocks: [
      { id: 'b1', t: 'scene', x: 'INT. BUS - NIGHT', n: '1' }, { id: 'b2', t: 'action', x: 'Rain.', rv: 2 },
      { id: 'b3', t: 'character', x: 'MAYA' }, { id: 'b4', t: 'paren', x: '(low)' }, { id: 'b5', t: 'dialogue', x: 'Last stop.' },
      { id: 'b6', t: 'character', x: 'JON', d: 1 }, { id: 'b7', t: 'dialogue', x: 'Not yet.' },
      { id: 'b8', t: 'note', x: 'check the route' }, { id: 'b9', t: 'scene', x: 'EXT. DEPOT - DAWN' }, { id: 'b10', t: 'transition', x: 'CUT TO:' },
    ],
    chars: { MAYA: { role: 'Driver', goal: 'Get home', age: '', job: '', conflict: '', voice: '', notes: '' } }, pins: ['MAYA'],
    scratch: [{ id: 'j1', x: 'What if the bus never stops?', at: 1755000000000 }],
    show: null, rel: {}, sm: { b1: { pl: ['l1'], st: 'polish', beat: 't1', shots: [{ id: 's1', k: 'Wide', x: 'The bus alone', snd: 'SFX', sx: 'rain' }] } },
    plots: [{ id: 'l1', name: 'A story', c: 'sage' }], beats: [{ id: 't1', t: 'Opening', d: 'We meet Maya.', c: 'terra', x: 10, y: 10 }],
  };
  it('keeps every line, its element, numbers, revision marks and dual dialogue', () => {
    const lib = fromLegacy([old], []);
    const s = lib.scripts[0];
    expect(s.id).toBe('legacy-abc');
    expect(s.title).toBe('Night Bus');
    expect(s.titlePage).toMatchObject({ title: 'NIGHT BUS', author: 'Me', draft: 'First' });
    expect(s.blocks.map((b) => `${b.type}|${b.text}`)).toEqual(old.blocks.map((b) => `${b.t}|${b.x}`));
    expect(s.blocks[0].sceneNumber).toBe('1');
    expect(s.blocks[1].revisionSetId).toBe('2');
    expect(s.blocks.slice(2, 7).map((b) => b.dualSide)).toEqual(['L', 'L', 'L', 'R', 'R']);
    expect(new Set(s.blocks.slice(2, 7).map((b) => b.dualGroup)).size).toBe(1);
    expect(s.updatedAt).toBe(new Date(1760000000000).toISOString());
  });
  it('keeps beats, scene cards, shots, scratch notes, the logline and character cards', () => {
    const lib = fromLegacy([old], []);
    const s = lib.scripts[0];
    expect(s.beats).toMatchObject([{ id: 't1', title: 'Opening', text: 'We meet Maya.' }]);
    expect(s.scenes.b1).toMatchObject({ status: 'draft', beatId: 't1', plots: ['l1'] });
    expect(s.plots).toMatchObject([{ id: 'l1', name: 'A story', color: '#7C9A82' }]);
    expect(s.cast.MAYA).toMatchObject({ role: 'Driver', goal: 'Get home', pinned: true });
    expect(s.scenes.b1.shots).toMatchObject([{ framing: 'Wide', note: 'The bus alone · SFX: rain' }]);
    const notes = lib.scratch.map((n) => n.text);
    expect(notes).toContain('What if the bus never stops?');
    expect(notes.some((t) => t.includes('logline: A driver and a stranger.'))).toBe(true);
  });
  it('brings a series with its episodes in order and its bible', () => {
    const show = { id: 'sh1', name: 'Night Lines', made: 1740000000000, arcs: [], gone: [], chars: { JON: { role: 'Stranger' } }, rel: { 'JON|MAYA': 'Old friends' }, facts: [{ id: 'f1', who: 'MAYA', x: 'Never late.', at: 1, from: null }] };
    const ep2 = { ...old, id: 'e2', title: 'Two', show: { id: 'sh1', s: 1, e: 2 } }, ep1 = { ...old, id: 'e1', title: 'One', show: { id: 'sh1', s: 1, e: 1 } };
    const lib = fromLegacy([ep2, ep1], [show]);
    const s = lib.shows[0];
    expect(s).toMatchObject({ id: 'legacy-show-sh1', title: 'Night Lines' });
    expect(s.episodes).toEqual([{ scriptId: 'legacy-e1', code: '101', status: 'draft' }, { scriptId: 'legacy-e2', code: '102', status: 'draft' }]);
    expect(s.bible.map((b) => `${b.kind}:${b.name}:${b.text}`).sort()).toEqual(['character:JON:Role: Stranger', 'character:MAYA:Role: Driver\nGoal: Get home', 'fact:MAYA:Never late.', 'relation:JON and MAYA:Old friends']);
  });
  it('gives the same result every time, and passes over a damaged file', () => {
    const files = { 'p-abc': JSON.stringify(old), 'p-broken': '{"id":"x","blocks":[', index: '[]', settings: '{}', 'snap-abc': '[]' };
    const a = fromLegacyFiles(files), b = fromLegacyFiles(files);
    expect(stable(a)).toBe(stable(b));
    expect(a.scripts).toHaveLength(1);
  });
  it('opens an old backup file, locked or not', async () => {
    const plain = JSON.stringify({ scriptwright: 1, made: 1, projects: [old], shows: [], snaps: {} });
    expect(isBackup(plain)).toBe(true);
    const r = await readBackup(plain);
    expect(r.old).toBe(true);
    expect(r.library.scripts[0].title).toBe('Night Bus');
    // Locked the way the old app did it.
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('pw'), 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 2000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
    const sealed = JSON.stringify({ scriptwright: 'sealed', v: 1, kdf: 'PBKDF2-SHA256', iter: 2000, cipher: 'AES-GCM-256', salt: b64(salt), iv: b64(iv), made: 1, data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(plain)))) });
    expect(isLocked(sealed)).toBe(true);
    expect((await readBackup(sealed, 'pw')).library.scripts[0].title).toBe('Night Bus');
  });
});
