// The actions of Phase 4: sync with a private GitHub repo, the backup file, bringing in what the
// first Scriptwright left on this device, and the kept copies. Builds on actions.ts.
import { carryGame, emptyGame, orNoGame } from '../model/game';
import type { GameData } from '../model/game';
import { now, uid } from '../model/ast';
import { changeBook } from '../model/book';
import type { BookData } from '../model/book';
import type { Beat, CharCard, Pin, PlaceCard, Plot, SceneMeta, Script } from '../model/ast';
import type { BibleEntry, ScratchNote } from '../features/shows';
import { carryPlan, emptyPlan, orNone } from '../model/planner';
import type { ComicPlan } from '../model/planner';
import { platform } from '../platform';
import type { Sketch } from '../spen/ink';
import {
  applyLibrary, deleteKept, getPictures, listPictures, putPicture, getSyncState, listKept, loadScript, putKept, putScratch, putShow, putSketch, putSyncState, readLibrary,
  saveScript, setSyncWaiting, syncWaiting, unmarkDeleted,
} from '../store/db';
import { isBackup, isLocked, makeBackup, readBackup } from '../sync/backup';
import { syncOnce } from '../sync/engine';
import { Hub, HubError, parseRepo } from '../sync/github';
import { fromLegacyFiles } from '../sync/legacy';
import { mergeLibrary } from '../sync/merge';
import type { Kept, Library } from '../sync/merge';
import { closeSheet, flushAll, hooks, openScript, openSheet, refreshFromStore, saveNow, setSettings, toast } from './actions';
import { app } from './state';

const TOKEN = 'github-token';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- GitHub sync ----------
const PROBLEMS: Record<string, string> = {
  offline: 'No connection. Your writing is safe here; the sync will run when you next open the app online, or press Sync again.',
  token: 'GitHub did not accept the token. It may have expired: make a new one and paste it in.',
  repo: 'The token cannot reach that repo. Check the repo name, and that the token is allowed to read and write its contents.',
  public: 'That repo is public: anyone could read your scripts. Scriptwright only syncs with a private repo.',
  moved: 'The other device kept syncing at the same moment. Nothing is lost; press Sync again in a minute.',
  github: 'GitHub had a problem. Nothing is lost; try again in a little while.',
  damaged: 'A file in the repo could not be read, so the sync stopped rather than guess. Nothing here was changed by it.',
  unsaved: 'This script could not be saved just now, so the sync did not start. Nothing is lost; try again in a moment.',
};

/** Stores where to sync. The token goes to the device's secure storage and nowhere else; an empty token keeps the one there. */
export async function saveSyncSetup(repoText: string, token: string, deviceName: string): Promise<boolean> {
  const name = parseRepo(repoText);
  if (!name) { app.setState({ syncNote: 'Write the repo as name/repo, for example yourname/my-scripts.' }); return false; }
  const repo = `${name.owner}/${name.repo}`;
  // What was remembered of the last sync belongs to the old repo.
  if (repo !== app.getState().settings.syncRepo) await putSyncState(null);
  setSettings({ syncRepo: repo, deviceName: deviceName.trim().slice(0, 30) || app.getState().settings.deviceName });
  if (token.trim()) {
    try { await platform().setSecret(TOKEN, token.trim()); }
    catch { app.setState({ syncNote: 'This device could not store the token safely, so it was not kept.' }); return false; }
  }
  app.setState({ hasToken: !!(await platform().secret(TOKEN)), syncNote: null });
  return true;
}

/** Forgets the token and what was remembered of the last sync. Scripts stay, here and in the repo. */
export async function forgetSync(): Promise<void> {
  try { await platform().setSecret(TOKEN, null); } catch { /* there was none */ }
  await putSyncState(null);
  await setSyncWaiting(null);
  setSettings({ syncRepo: '', lastSync: null });
  app.setState({ hasToken: false, syncNote: 'Sync is off on this device. Your scripts are still here, and still in the repo.' });
}

/**
 * Nothing may be written while two libraries are being merged: what is on screen is saved first,
 * then the screen is covered, keys and pastes are stopped, and saving waits until `let go` is called
 * (after what is stored now has been shown). Null when what is open could not be saved.
 */
async function hold(file: boolean): Promise<(() => void) | null> {
  (document.activeElement as HTMLElement | null)?.blur?.();
  do await flushAll(); while (app.getState().saveState === 'dirty' && !app.getState().syncing);
  if (app.getState().saveState !== 'saved' || app.getState().syncing) return null;
  app.setState({ syncing: true, mergingFile: file });
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  const STOPPED = ['keydown', 'beforeinput', 'paste', 'cut', 'drop'];
  for (const t of STOPPED) window.addEventListener(t, stop, true);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    for (const t of STOPPED) window.removeEventListener(t, stop, true);
    app.setState({ syncing: false, mergingFile: false });
  };
}

export async function syncNow(quiet = false): Promise<void> {
  const st = app.getState();
  if (st.syncing) return;
  const name = parseRepo(st.settings.syncRepo);
  const token = await platform().secret(TOKEN);
  if (!name || !token) { app.setState({ syncNote: 'Set the repo and the token first.' }); return; }
  const letGo = await hold(false);
  if (!letGo) { if (!app.getState().syncing) app.setState({ syncNote: PROBLEMS.unsaved }); return; }
  app.setState({ syncNote: null });
  let note: string;
  try {
    const r = await syncOnce({
      hub: new Hub(name, token, (url, init) => fetch(url, init)), repo: st.settings.syncRepo, device: st.settings.deviceName, now,
      local: readLibrary, apply: applyLibrary, state: getSyncState, setState: putSyncState,
    });
    await setSyncWaiting(null);
    setSettings({ lastSync: now() });
    note = !r.pulled && !r.pushed ? 'Everything was already the same on both sides.'
      : `Synced. ${r.pulled ? `${plural(r.pulled, 'file')} came in` : 'Nothing new came in'}, ${r.pushed ? `${plural(r.pushed, 'file')} went out` : 'nothing needed to go out'}.`;
    if (r.kept) note += ` Both devices had changed the same thing in ${plural(r.kept, 'place')}: the newer one is live and the other is under Kept copies.`;
    platform().buzz('confirm');
  } catch (e) {
    const problem = e instanceof HubError ? e.problem : '';
    if (problem === 'offline') await setSyncWaiting(now());
    if (!problem) console.error(e);
    note = PROBLEMS[problem] ?? 'The sync stopped on something unexpected. Nothing is lost; try again.';
    platform().buzz('reject');
  }
  // Whatever happened, show what is stored now (a merge may already have been kept here).
  await refreshFromStore(true).catch((e) => console.error(e));
  const keptCount = await listKept().then((l) => l.length, () => app.getState().keptCount);
  letGo();
  app.setState({ syncNote: note, keptCount });
  if (quiet) toast(note.split('. ')[0] + '.');
}

// ---------- the backup file ----------
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function saveBackup(password: string): Promise<void> {
  try {
    await saveNow();
    const text = await makeBackup(await readLibrary(), app.getState().settings.deviceName, now(), password || undefined, await listPictures());
    // On Windows a backup has an ending of its own, so that a double-click opens it here.
    const r = await platform().saveFile(`Scriptwright ${stamp()}${platform().kind === 'windows' ? '.scriptwright' : '.scriptwright-backup.json'}`, 'application/json', text);
    if (r !== 'cancelled') { setSettings({ lastBackup: now() }); toast(password ? 'Backup saved, locked with your password.' : 'Backup saved.'); }
  } catch (e) { console.error(e); toast('The backup could not be made.'); }
}

/** Merges a library from outside into this device's, by the same rules as a sync. */
async function mergeIn(theirs: Library, from: string): Promise<{ added: number; kept: number } | null> {
  const letGo = await hold(true);
  if (!letGo) return null;
  try {
    const before = await readLibrary();
    const { library, kept } = mergeLibrary(null, before, theirs, { at: now(), mine: app.getState().settings.deviceName, theirs: from });
    await applyLibrary(library, kept, before);
    await refreshFromStore();
    app.setState({ keptCount: (await listKept()).length });
    return { added: library.scripts.length - before.scripts.length, kept: kept.length };
  } finally { letGo(); }
}

/** Opens a backup file's text. Answers 'wrong' for a wrong password, so the sheet can ask again. */
export async function openBackup(text: string, password?: string): Promise<'done' | 'wrong' | 'bad'> {
  let r;
  try { r = await readBackup(text, password); }
  catch (e) {
    const why = e instanceof Error ? e.message : '';
    if (why === 'locked') { app.setState({ lockedFile: text }); openSheet('unlock'); return 'done'; }
    if (why === 'wrong') return 'wrong';
    toast('That backup could not be read.');
    return 'bad';
  }
  const n = await mergeIn(r.library, r.device);
  if (!n) { toast('What is open could not be saved just now, so the backup was not opened. Try again in a moment.'); return 'bad'; }
  // Research pictures: the ones this device does not have yet are added; none is ever replaced.
  if (r.pictures.length) {
    const have = await getPictures(r.pictures.map((p) => p.id));
    for (const p of r.pictures) if (!have.has(p.id)) await putPicture(p);
  }
  app.setState({ lockedFile: null });
  closeSheet();
  toast(`Backup opened: ${n.added ? `${plural(n.added, 'script')} added` : 'no new scripts'}${n.kept ? `, ${plural(n.kept, 'kept copy', 'kept copies')} where it differed from what is here` : ''}.${r.old ? ' Snapshots from the old app are not carried over.' : ''}`);
  platform().buzz('confirm');
  return 'done';
}
hooks.backupFile = async (text) => {
  if (!isBackup(text)) return false;
  if (isLocked(text)) { app.setState({ lockedFile: text }); openSheet('unlock'); return true; }
  await openBackup(text);
  return true;
};

// ---------- what the first Scriptwright left here ----------
/**
 * Copies the first app's scripts, series and notes in. Only what is not here yet is added, so it
 * can be run again without making doubles; the old files are never changed. Answers how many scripts came in.
 */
export async function importLegacy(byHand: boolean): Promise<number> {
  let found: Library;
  try { found = fromLegacyFiles(await platform().legacyFiles()); }
  catch (e) { console.error(e); if (byHand) toast('The old scripts could not be read.'); return 0; }
  const any = found.scripts.length + found.shows.length + found.scratch.length > 0, letGo = any ? await hold(true) : null;
  if (any && !letGo) { if (byHand) toast('What is open could not be saved just now, so nothing was brought in. Try again in a moment.'); return 0; }
  try { return await bringIn(found, byHand, letGo ?? (() => {})); } finally { letGo?.(); }
}
async function bringIn(found: Library, byHand: boolean, letGo: () => void): Promise<number> {
  const before = await readLibrary();
  const have = <T extends { id: string }>(rows: readonly T[]) => new Set(rows.map((r) => r.id));
  const hs = have(before.scripts), hw = have(before.shows), hn = have(before.scratch);
  // By itself it never brings back a script that was deleted here; by hand it does.
  const scripts = found.scripts.filter((s) => !hs.has(s.id) && (byHand || !before.deleted[s.id]));
  const merged: Library = {
    scripts: [...before.scripts, ...scripts], shows: [...before.shows, ...found.shows.filter((s) => !hw.has(s.id))],
    scratch: [...before.scratch, ...found.scratch.filter((n) => !hn.has(n.id))], sketches: before.sketches,
    deleted: Object.fromEntries(Object.entries(before.deleted).filter(([id]) => !scripts.some((s) => s.id === id))),
  };
  if (scripts.length || merged.shows.length > before.shows.length || merged.scratch.length > before.scratch.length) {
    await applyLibrary(merged, [], before);
    await refreshFromStore();
  }
  letGo();
  if (!app.getState().settings.legacyDone) setSettings({ legacyDone: true });
  if (scripts.length) {
    const newest = [...scripts].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
    if (!byHand) await openScript(newest.id);
    toast(`${plural(scripts.length, 'script')} brought in from the old Scriptwright.`);
  } else if (byHand) toast(found.scripts.length ? 'Your old scripts are all here already.' : 'There are no scripts from the old Scriptwright on this device.');
  return scripts.length;
}

// ---------- kept copies ----------
export const loadKept = (): Promise<Kept[]> => listKept();

export async function dropKept(id: string): Promise<void> {
  await deleteKept(id);
  app.setState({ keptCount: (await listKept()).length });
}

/**
 * Puts a kept copy back. A scene is added at the end of its script (the live scene stays as it
 * is). Anything else takes the place of the live version, which becomes a kept copy in its turn,
 * so putting back can itself be taken back.
 */
export async function restoreKept(k: Kept): Promise<void> {
  await saveNow();
  const at = now();
  const swap = (value: unknown, text: string): Promise<void> => putKept({ ...k, id: `${at}_${k.thingId}_before`, at, device: app.getState().settings.deviceName, label: `Before putting back: ${k.label}`, text, value, blocks: undefined });
  const bump = (s: Script, change: Partial<Script>): Script => ({ ...s, ...change, rev: s.rev + 1, updatedAt: at });
  const script = k.scriptId && k.kind !== 'script' ? await loadScript(k.scriptId) : null;
  let said = 'Put back.';
  if (k.kind === 'script') {
    const s = k.value as Script;
    await saveScript(bump(s, {}));
    await unmarkDeleted(s.id);
    said = `“${s.title}” is back in your scripts.`;
  } else if (k.kind === 'scene' || k.kind === 'opening') {
    if (!script || !k.blocks?.length) { toast('The script this belonged to is no longer here.'); return; }
    const copies = k.blocks.map((b) => { const c = { ...b, id: uid(), rev: 1, updatedAt: at }; delete c.dualGroup; delete c.dualSide; delete c.sceneNumber; return c; });
    // In a game script the links and conditions of these lines come along.
    const game = carryGame(script.game, script.blocks, new Map(k.blocks.map((b, i) => [b.id, copies[i].id])));
    // And so do the layout, the drawings and the balloons of a comic page. Its layout is filed under the
    // same version in the scene's takes, or else it is the one that names these panels.
    const mine = new Set(k.blocks.slice(1).map((b) => b.id)), page = Object.values(script.scenes).flatMap((m) => m.takes ?? []).find((t) => t.blocks.some((b, i) => i > 0 && mine.has(b.id)))?.id
      ?? Object.keys(script.comic?.pages ?? {}).find((id) => script.comic!.pages[id].ids.some((x) => mine.has(x)));
    const comic = carryPlan(script.comic, new Map(k.blocks.map((b, i) => [b.id, copies[i].id])), page && copies[0].type === 'scene' ? { from: page, to: copies[0].id } : undefined);
    await saveScript(bump(script, { blocks: [...script.blocks, ...copies], ...(game ? { game } : {}), ...(comic ? { comic } : {}) }));
    said = `Added at the end of “${script.title}”.`;
  } else if (k.kind === 'beat' || k.kind === 'card' || k.kind === 'pin' || k.kind === 'details') {
    if (!script) { toast('The script this belonged to is no longer here.'); return; }
    if (k.kind === 'beat') {
      const b = k.value as Beat, old = script.beats.find((x) => x.id === b.id);
      const next = { ...b, rev: Math.max(b.rev, old?.rev ?? 0) + 1, updatedAt: at };
      if (old) await swap(old, `${old.title} ${old.text}`.trim());
      await saveScript(bump(script, { beats: old ? script.beats.map((x) => (x.id === b.id ? next : x)) : [...script.beats, next] }));
    } else if (k.kind === 'card') {
      const old = script.scenes[k.thingId];
      if (!script.blocks.some((b) => b.id === k.thingId)) { toast('That scene is no longer in the script.'); return; }
      if (old) { const bare: Partial<SceneMeta> = { ...old }; delete bare.takes; await swap(bare, old.synopsis ?? old.title ?? 'Scene card'); }
      const meta: SceneMeta = { ...(k.value as Partial<SceneMeta>), rev: (old?.rev ?? 0) + 1, updatedAt: at };
      if (old?.takes) meta.takes = old.takes;
      await saveScript(bump(script, { scenes: { ...script.scenes, [k.thingId]: meta } }));
    } else if (k.kind === 'pin') {
      const p = k.value as Pin, old = script.pins.find((x) => x.id === p.id);
      if (!script.blocks.some((b) => b.id === p.blockId)) { toast('The line that note was pinned to is no longer in the script.'); return; }
      if (old) await swap(old, 'A drawn note');
      const next = { ...p, rev: Math.max(p.rev, old?.rev ?? 0) + 1, updatedAt: at };
      await saveScript(bump(script, { pins: old ? script.pins.map((x) => (x.id === p.id ? next : x)) : [...script.pins, next] }));
    } else {
      const v = k.value as Record<string, unknown>;
      if (v.plot) {
        const p = v.plot as Plot, old = script.plots.find((x) => x.id === p.id);
        if (old) await swap({ plot: old }, old.name);
        const next = { ...p, rev: Math.max(p.rev, old?.rev ?? 0) + 1, updatedAt: at };
        await saveScript(bump(script, { plots: old ? script.plots.map((x) => (x.id === p.id ? next : x)) : [...script.plots, next] }));
      } else if (v.cast) {
        const cards = v.cast as Record<string, CharCard>, was: Record<string, CharCard> = {}, cast = { ...script.cast };
        for (const [name, card] of Object.entries(cards)) {
          if (cast[name]) was[name] = cast[name];
          cast[name] = { ...card, rev: Math.max(card.rev, cast[name]?.rev ?? 0) + 1, updatedAt: at };
        }
        if (Object.keys(was).length) await swap({ cast: was }, Object.keys(was).join(', '));
        await saveScript(bump(script, { cast }));
      } else if (v.places) {
        const cards = v.places as Record<string, PlaceCard>, was: Record<string, PlaceCard> = {}, places = { ...(script.places ?? {}) };
        for (const [name, card] of Object.entries(cards)) {
          if (places[name]) was[name] = places[name];
          places[name] = { ...card, rev: Math.max(card.rev, places[name]?.rev ?? 0) + 1, updatedAt: at };
        }
        if (Object.keys(was).length) await swap({ places: was }, Object.keys(was).join(', '));
        await saveScript(bump(script, { places }));
      } else if (v.book) {
        const back = v.book as BookData, was = Object.fromEntries((Object.keys(back) as (keyof BookData)[]).filter((x) => script.book?.[x] !== undefined).map((x) => [x, script.book![x]])) as BookData;
        if (Object.keys(was).length) await swap({ book: was }, 'Choices for the book');
        await saveScript(bump(script, { book: changeBook(script.book, back) }));
      } else if (v.game) {
        // Something remembered, or some parts of one line, laid over what is there now.
        const back = v.game as GameData, now = script.game ?? emptyGame(), was: GameData = { vars: [], lines: {} }, next: GameData = { ...now, vars: now.vars.slice(), lines: { ...now.lines } };
        for (const x of back.vars) { const i = next.vars.findIndex((y) => y.id === x.id), old = next.vars[i], put = { ...x, rev: Math.max(x.rev, old?.rev ?? 0) + 1, updatedAt: at }; if (old) { was.vars.push(old); next.vars[i] = put; } else next.vars.push(put); }
        for (const [id, l] of Object.entries(back.lines)) { const o = now.lines[id]; if (o) was.lines[id] = o; const put = { ...o, ...l, rev: Math.max(l.rev, o?.rev ?? 0) + 1, updatedAt: at }; if (l.if && !l.any) delete put.any; next.lines[id] = put; }
        if (orNoGame(was)) await swap({ game: was }, 'Story links');
        await saveScript(bump(script, { game: next }));
      } else if (v.comic) {
        // One page's layout, or some parts of one panel, laid over what is there now.
        const back = v.comic as ComicPlan, now = script.comic ?? emptyPlan(), was = emptyPlan(), next: ComicPlan = { ...now, pages: { ...now.pages }, panels: { ...now.panels } };
        for (const [id, p] of Object.entries(back.pages)) { if (now.pages[id]) was.pages[id] = now.pages[id]; next.pages[id] = { ...now.pages[id], ...p, ...(p.cells ? {} : { ids: now.pages[id]?.ids ?? [] }), rev: Math.max(p.rev, now.pages[id]?.rev ?? 0) + 1, updatedAt: at }; }
        for (const [id, p] of Object.entries(back.panels)) { const o = now.panels[id]; if (o) was.panels[id] = o; next.panels[id] = { ...o, ...p, ...(p.says || o?.says ? { says: { ...o?.says, ...p.says } } : {}), rev: Math.max(p.rev, o?.rev ?? 0) + 1, updatedAt: at }; }
        if (orNone(was)) await swap({ comic: was }, 'The page planner');
        await saveScript(bump(script, { comic: next }));
      } else {
      const change: Record<string, unknown> = {}, was: Record<string, unknown> = {};
      for (const f of ['title', 'titlePage', 'paper', 'format', 'lockedPages', 'beatTemplate', 'revisions', 'schedule', 'print', 'pitch', 'pageSet', 'front'] as const) if (f in v && v[f] !== null) { change[f] = v[f]; was[f] = script[f] ?? null; }
      if (!Object.keys(change).length) { toast('There is nothing in this one that can be put back.'); return; }
      await swap(was, Object.keys(was).join(', '));
      await saveScript(bump(script, change as Partial<Script>));
      }
    }
  } else if (k.kind === 'entry' || k.kind === 'show') {
    const show = (await readLibrary()).shows.find((s) => s.id === k.showId && !s.deleted);
    if (!show) { toast('The series this belonged to is no longer here.'); return; }
    if (k.kind === 'show') {
      await swap(show.title, show.title);
      await putShow({ ...show, title: String(k.value), rev: show.rev + 1, updatedAt: at });
    } else {
      const e = k.value as BibleEntry, old = show.bible.find((x) => x.id === e.id);
      if (old) await swap(old, old.text);
      const next = { ...e, rev: Math.max(e.rev, old?.rev ?? 0) + 1, updatedAt: at };
      await putShow({ ...show, bible: old ? show.bible.map((x) => (x.id === e.id ? next : x)) : [...show.bible, next], rev: show.rev + 1, updatedAt: at });
    }
  } else {
    const lib = await readLibrary();
    if (k.kind === 'note') {
      const n = k.value as ScratchNote, old = lib.scratch.find((x) => x.id === n.id);
      if (old && !old.deleted) await swap(old, old.text || 'A drawn note');
      const next: ScratchNote = { ...n, rev: Math.max(n.rev, old?.rev ?? 0) + 1, updatedAt: at };
      delete next.deleted;
      await putScratch(next);
    } else {
      const s = k.value as Sketch, old = lib.sketches.find((x) => x.id === s.id);
      if (old && !old.deleted) await swap(old, 'A drawing');
      const next: Sketch = { ...s, rev: Math.max(s.rev, old?.rev ?? 0) + 1, updatedAt: at };
      delete next.deleted;
      await putSketch(next);
    }
  }
  await deleteKept(k.id);
  await refreshFromStore();
  app.setState({ keptCount: (await listKept()).length });
  toast(said);
  platform().buzz('confirm');
}

// ---------- starting up ----------
const AUTO_GAP = 10 * 60 * 1000;
let autoTried = 0;
hooks.bootSync = async () => {
  const st = app.getState();
  app.setState({ hasToken: !!(await platform().secret(TOKEN).catch(() => null)), keptCount: (await listKept()).length });
  // Once, by itself: whatever the first Scriptwright left on this device is copied in.
  if (!st.settings.legacyDone) await importLegacy(false);
  // A sync that found no connection last time runs now, if there is one.
  const can = () => { const s = app.getState(); return s.hasToken && !!s.settings.syncRepo && navigator.onLine !== false && !s.syncing; };
  if (can() && (st.settings.autoSync || (await syncWaiting()))) void syncNow(true);
  // Automatic sync: also when you come back to the app after ten minutes or more. Never while you write.
  document.addEventListener('visibilitychange', () => {
    const s = app.getState();
    if (document.visibilityState !== 'visible' || !s.settings.autoSync || !can() || s.sheet || s.readState !== 'off') return;
    // Ten minutes since the last sync, and since the last try: a sync that keeps failing is not tried at every return.
    if (Date.now() - Math.max(Date.parse(s.settings.lastSync ?? '') || 0, autoTried) >= AUTO_GAP) { autoTried = Date.now(); void syncNow(true); }
  });
};
