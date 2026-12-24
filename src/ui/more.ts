// The actions for snapshots, find and replace, reports, goals, character cards, plotlines,
// What's new, the backup reminder and the crash diary. Builds on actions.ts (never the other way round).
import { note } from '../features/diary';
import type { Problem } from '../features/diary';
import { diaryText } from '../features/diary';
import * as find from '../features/find';
import type { FindOptions, Match } from '../features/find';
import { profileOf } from '../model/formats';
import { beatCards, outlineLines, report, reportText, sceneCards } from '../features/reports';
import { addWords, backupDue, dayOf, wordCount } from '../features/stats';
import type { Days } from '../features/stats';
import { todayData } from '../features/today';
import { drawingsOf } from '../features/cards';
import type { Drawing } from '../model/planner';
import { sketchIds } from '../model/planner';
import type { Sketch } from '../spen/ink';
import { now, setRevision, uid } from '../model/ast';
import type { CharCard, Plot, Script } from '../model/ast';
import { platform } from '../platform';
import { deleteSnapshot, getSetting, getSketchRows, getSketches, listSnapshots, listVersions, putSetting, putSnapshot, snapshotInk, sweepArt } from '../store/db';
import type { Snapshot } from '../store/db';
import { amendGame, apply, asStored, closeSheet, editor, hooks, keepSketch, loadPdfFonts, openSheet, safeName, saveNow, setPlan, setSceneMeta, setSettings, toast, updateScript, whenFree } from './actions';
import { NEWS } from './news';
import { app } from './state';

// ---------- snapshots ----------
const clock = () => new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Keeps the whole script as it is now, with its drawings, under a name. */
export async function takeSnapshot(name: string, quiet = false): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  const script = asStored({ ...s, blocks: editor.getBlocks().slice() }), ids = drawingsOf(script), held = app.getState().sketches, at = now();
  const rows = await getSketches(ids.filter((id) => !held[id]));
  await putSnapshot({ id: uid(), scriptId: s.id, name: name.trim() || `Snapshot, ${clock()}`, at, script }, ids.flatMap((id) => held[id] ?? rows.get(id) ?? []));
  if (!quiet) { toast('Snapshot kept.'); platform().buzz('confirm'); }
}
/** The snapshots of the open script, and the saves the app kept by itself. */
export async function loadSnapshots(): Promise<{ snaps: Snapshot[]; saves: { rev: number; savedAt: string; script: Script }[] }> {
  const id = app.getState().script?.id;
  return id ? { snaps: await listSnapshots(id), saves: await listVersions(id) } : { snaps: [], saves: [] };
}
export const dropSnapshot = (id: string) => deleteSnapshot(id);

let uncounted = false;
/**
 * Makes an older copy the script again. The script as it is now is kept as a snapshot first, and
 * undo works. `kept`: when the copy was made and, for a snapshot, its drawings. The saves the app
 * keeps by itself, and snapshots from older builds, have none: then what was drawn since stays, and
 * the message says so.
 */
export async function goBackTo(copy: Script, label: string, kept: Pick<Snapshot, 'at' | 'ink'> = { at: copy.updatedAt }): Promise<void> {
  if (app.getState().script?.id !== copy.id) return;
  await takeSnapshot(`Before going back to “${label}”`, true);
  const ids = drawingsOf(copy), then = await snapshotInk(kept.ink ?? {}), stored = await getSketchRows(ids);
  await whenFree();
  if (app.getState().script?.id !== copy.id) return;
  const held = app.getState().sketches, is = (id: string): Sketch | undefined => held[id] ?? stored.get(id);
  const differs = (id: string) => { const a = is(id), b = then.get(id); return !!b && (!a || !!a.deleted || a.rev !== b.rev || a.updatedAt !== b.updatedAt); };
  const whole = kept.ink ? Object.keys(kept.ink).every((id) => then.has(id)) : ids.every((id) => { const a = is(id); return !!a && !a.deleted && a.updatedAt <= kept.at; });
  const panels = new Set(sketchIds(copy.comic)), ink: Record<string, Drawing> = {}, back: Record<string, Sketch> = {};
  for (const id of ids.filter(differs)) {
    const b = then.get(id)!, rev = Math.max(is(id)?.rev ?? 0, b.rev);
    if (!panels.has(id)) { void keepSketch({ ...b, rev: rev + 1, updatedAt: now() }); continue; }
    ink[id] = { w: b.w, h: b.h, strokes: b.strokes.slice() };
    // Undo has to know how it was a moment ago.
    if (!held[id]) { const a = stored.get(id); back[id] = a && !a.deleted ? a : { ...b, rev }; }
  }
  if (Object.keys(back).length) app.setState({ sketches: { ...app.getState().sketches, ...back } });
  const { title, titlePage, paper, format, scenes, beats, beatTemplate, revisions, lockedPages, pins, voices, plots, cast, bookmarks, schedule, places, print, pitch, pageSet, front, comic, game, book } = copy;
  // Going back is not a day's writing (or un-writing).
  uncounted = true;
  setRevision(revisions.active);
  updateScript({ title, titlePage, paper, format, scenes, beats, beatTemplate, revisions, lockedPages, pins, voices, plots, cast, bookmarks, schedule, places, print, pitch, pageSet, front, book });
  setPlan(comic, { blocks: copy.blocks.slice(), ink });
  // Where the choices of a game script lead goes back with its lines.
  if (game || app.getState().script?.game) { amendGame(game); updateScript({}); }
  closeSheet();
  toast(`${whole ? 'Everything is as it was then.' : 'All but the drawings is as it was then; the drawings are as they are now.'} How it was a moment ago is kept as a snapshot.`);
  platform().buzz('confirm');
}

// ---------- find and replace ----------
export function replaceAll(query: string, to: string, o: FindOptions): number {
  const r = find.replace(editor.getBlocks(), query, to, o);
  if (r.count) apply(r.blocks);
  toast(r.count ? `Replaced in ${r.count} ${r.count === 1 ? 'place' : 'places'}. Undo puts them back.` : 'Nothing to replace.');
  return r.count;
}
export function replaceOne(query: string, to: string, o: FindOptions, m: Match): void {
  const r = find.replace(editor.getBlocks(), query, to, o, m);
  if (r.count) apply(r.blocks);
}
/** Renames a character in every cue and every mention, and moves their card and table-read voice to the new name. */
export function renameCharacter(from: string, to: string): number {
  const s = app.getState().script;
  const a = from.trim().toUpperCase(), b = to.trim().toUpperCase();
  if (!s || !a || !b || a === b) return 0;
  // Two cards cannot become one: say so instead of dropping one of them.
  if (s.cast[a] && s.cast[b]) { toast(`${b} already has a card. Delete one of the two cards first, or pick another name.`); return 0; }
  const r = find.renameCharacter(editor.getBlocks(), a, b);
  const move = <T,>(map: Record<string, T>): Record<string, T> => {
    if (!(a in map)) return map;
    const out = { ...map };
    if (!(b in out)) out[b] = out[a];
    delete out[a];
    return out;
  };
  const cast = move(s.cast), voices = move(s.voices);
  if (cast !== s.cast || voices !== s.voices) updateScript({ cast, voices });
  if (r.count) apply(r.blocks);
  const moved = cast !== s.cast;
  toast(r.count ? `${a} is now ${b} in ${r.count} ${r.count === 1 ? 'place' : 'places'}. Undo puts the lines back.` : moved ? `${a}’s card is now ${b}’s. The name is not in the text.` : `${a} is not in the text.`);
  return r.count || (moved ? 1 : 0);
}

// ---------- reports and the plan on paper ----------
const current = () => { const st = app.getState(); return { script: st.script!, blocks: editor.getBlocks(), layout: st.layout }; };

export async function saveReport(kind: 'text' | 'pdf'): Promise<void> {
  const { script, blocks, layout } = current();
  const text = reportText(script.title, report(blocks, layout, profileOf(script.format)), layout?.perPage);
  try {
    if (kind === 'text') {
      const r = await platform().saveFile(`${safeName(script.title)} report.txt`, 'text/plain', text);
      if (r === 'saved') toast('Report saved.');
      return;
    }
    const { linesPdf } = await import('../formats/planpdf');
    const bytes = await linesPdf(`${script.title}: report`, text.split('\n').slice(2), await loadPdfFonts(), script.paper);
    const r = await platform().saveBytes(`${safeName(script.title)} report.pdf`, 'application/pdf', bytes);
    if (r === 'saved') toast('Report saved as a PDF.');
  } catch (e) { console.error(e); toast('The report could not be saved.'); }
}

/** The cards, the beats or the outline as a PDF to print. */
export async function exportPlan(kind: 'cards' | 'beats' | 'outline'): Promise<void> {
  const { script, blocks, layout } = current();
  try {
    const { cardsPdf, linesPdf } = await import('../formats/planpdf');
    const fonts = await loadPdfFonts();
    let bytes: Uint8Array;
    if (kind === 'outline') bytes = await linesPdf(`${script.title}: outline`, outlineLines(blocks, layout, script, profileOf(script.format)), fonts, script.paper);
    else {
      const cards = kind === 'cards' ? sceneCards(blocks, layout, script, profileOf(script.format)) : beatCards(blocks, script, !!profileOf(script.format).letters);
      if (!cards.length) { toast(kind === 'cards' ? `There are no ${profileOf(app.getState().script?.format).unit[1]} to print yet.` : 'There are no beats to print yet.'); return; }
      bytes = await cardsPdf(`${script.title}: ${kind === 'cards' ? 'scene cards' : 'beats'}`, cards, fonts, script.paper);
    }
    const r = await platform().saveBytes(`${safeName(script.title)} ${kind}.pdf`, 'application/pdf', bytes);
    if (r === 'saved') toast('PDF saved.');
    if (r !== 'cancelled') platform().buzz('confirm');
  } catch (e) { console.error(e); toast('The PDF could not be made.'); }
}

// ---------- goals ----------
const DAYS = 'wordDays';
hooks.wrote = (before, after) => {
  if (uncounted) { uncounted = false; return; }
  const delta = wordCount(after) - wordCount(before);
  if (!delta) return;
  hooks.words(delta);
  const days: Days = addWords(app.getState().days, dayOf(new Date()), delta);
  app.setState({ days });
  void putSetting(DAYS, days);
  pushToday();
};
export const setGoal = (goal: number) => { setSettings({ goal: Math.max(0, Math.min(20000, Math.round(goal) || 0)) }); pushToday(); };
/**
 * Hands today's words, the goal and the streak to the phone's home-screen widget (and its daily
 * reminder, which stays quiet on a day with writing). Nothing happens on a device without them.
 */
export function pushToday(): void {
  const phone = platform().phone;
  if (!phone) return;
  const st = app.getState();
  phone.today(todayData(st.days, dayOf(new Date()), st.settings.goal));
}

// ---------- character cards ----------
const blank = (): CharCard => ({ role: '', age: '', job: '', goal: '', conflict: '', voice: '', notes: '', rev: 0, updatedAt: '' });
export function setCard(name: string, change: Partial<CharCard>): void {
  const s = app.getState().script;
  const key = name.trim().toUpperCase();
  if (!s || !key) return;
  const old = s.cast[key] ?? blank();
  updateScript({ cast: { ...s.cast, [key]: { ...old, ...change, rev: old.rev + 1, updatedAt: now() } } });
}
export function dropCard(name: string): void {
  const s = app.getState().script;
  if (!s || !(name in s.cast)) return;
  const cast = { ...s.cast };
  delete cast[name];
  updateScript({ cast });
}

// ---------- plotlines ----------
export function addPlot(name: string, color: string): string {
  const s = app.getState().script!;
  const plot: Plot = { id: uid(), name: name.trim() || `Story ${String.fromCharCode(65 + (s.plots.length % 26))}`, color, rev: 1, updatedAt: now() };
  updateScript({ plots: [...s.plots, plot] });
  return plot.id;
}
export function updatePlot(id: string, change: Partial<Pick<Plot, 'name' | 'color'>>): void {
  const s = app.getState().script!;
  updateScript({ plots: s.plots.map((p) => (p.id === id ? { ...p, ...change, rev: p.rev + 1, updatedAt: now() } : p)) });
}
export function deletePlot(id: string): void {
  const s = app.getState().script!;
  const scenes = Object.fromEntries(Object.entries(s.scenes).map(([k, m]) => {
    if (!m.plots?.includes(id)) return [k, m];
    const c = { ...m, plots: m.plots.filter((x) => x !== id), rev: m.rev + 1, updatedAt: now() };
    if (!c.plots.length) delete (c as { plots?: string[] }).plots;
    return [k, c];
  }));
  updateScript({ plots: s.plots.filter((p) => p.id !== id), scenes });
}
export function toggleScenePlot(sceneId: string, plotId: string): void {
  const has = app.getState().script?.scenes[sceneId]?.plots ?? [];
  const next = has.includes(plotId) ? has.filter((x) => x !== plotId) : [...has, plotId];
  setSceneMeta(sceneId, { plots: next.length ? next : undefined });
}

// ---------- the crash diary ----------
const DIARY = 'diary';
let problems: Problem[] = [];
const taps: string[] = [];
let listening = false, loaded = false;

function record(what: string, stack?: string): void {
  problems = note(problems, { what, stack, at: now(), build: __BUILD__, taps });
  app.setState({ diaryCount: problems.length });
  // Not written until the stored diary has been read, or a problem while starting would wipe it.
  if (loaded) void putSetting(DIARY, problems).catch(() => {});
}
/** Starts keeping the diary. Called before anything else, so a problem while starting is kept too. */
export function startDiary(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('error', (e) => { try { record(e.message || String(e.error), e.error instanceof Error ? e.error.stack : `${e.filename}:${e.lineno}`); } catch { /* the diary must never be the problem */ } });
  window.addEventListener('unhandledrejection', (e) => { const r: unknown = e.reason; try { record(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : undefined); } catch { /* the same */ } });
  // Problems the app caught and carried on from are written to the console: keep those too.
  const was = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    was(...args);
    const e = args.find((a) => a instanceof Error) as Error | undefined;
    try { record(e ? e.message : args.map((a) => (typeof a === 'string' ? a : '')).join(' ').trim() || 'A problem was logged', e?.stack); } catch { /* the diary must never be the problem */ }
  };
  // Only the button's name in the code is kept: never its words, which may be a title or a line.
  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element | null)?.closest?.('[data-act],[data-testid],[data-tab],[data-ref]') as HTMLElement | null;
    if (!el) return;
    taps.push(el.dataset.act ?? el.dataset.tab ?? el.dataset.ref ?? el.dataset.testid ?? '');
    if (taps.length > 15) taps.shift();
  }, true);
}
export const listProblems = (): Problem[] => problems;
export function clearDiary(): void {
  problems = [];
  app.setState({ diaryCount: 0 });
  void putSetting(DIARY, problems);
}
export async function sendDiary(): Promise<void> {
  const st = app.getState();
  const text = diaryText(problems, { build: __BUILD__, device: `${platform().kind} (${st.settings.deviceName})`, agent: navigator.userAgent });
  try {
    const r = await platform().saveFile('Scriptwright problems.txt', 'text/plain', text);
    if (r === 'saved') toast('Saved as a text file.');
  } catch (e) { console.error(e); toast('The diary could not be saved.'); }
}

// ---------- starting up ----------
hooks.bootMore = async (firstRun) => {
  const st = app.getState();
  const kept = await getSetting<Problem[]>(DIARY, []);
  // Problems from before the diary was read (while starting) stay on top.
  for (const p of [...problems].reverse()) kept.unshift(p);
  problems = kept.filter((p, k) => kept.findIndex((x) => x.key === p.key) === k).slice(0, 30);
  loaded = true;
  if (problems.length) void putSetting(DIARY, problems).catch(() => {});
  app.setState({ days: await getSetting<Days>(DAYS, {}), diaryCount: problems.length });
  // The widget hears at every start, and whenever the app comes back into view (the day may have changed).
  pushToday();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pushToday(); });
  if (!st.settings.since) setSettings({ since: now() });
  // A new writer has nothing "new" to be told; someone updating sees the card once.
  if (firstRun) setSettings({ newsSeen: NEWS.id });
  // Not over a sheet that is already open (a backup waiting for its password): it waits for the next start.
  else if (st.settings.newsSeen !== NEWS.id && !app.getState().sheet) { setSettings({ newsSeen: NEWS.id }); openSheet('news'); }
  void sweepArt().catch(() => {});
  const days = backupDue(app.getState().settings, Date.now());
  if (days !== null) {
    setSettings({ backupAsked: now() });
    toast(`No backup has left this device for ${days} days. Sync and backup, in the menu, saves one.`);
  }
};
