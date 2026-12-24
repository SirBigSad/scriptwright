// The actions of the power tools: ink, shot lists, the scratchpad, the table read, dictation,
// timing, and series. Builds on actions.ts.
import { makeBlock, now, uid } from '../model/ast';
import type { Shot, Voice } from '../model/ast';
import { dictate } from '../features/dictation';
import type { Spoken } from '../features/dictation';
import * as shows from '../features/shows';
import type { BibleEntry, Episode, EpisodeText, Hit, ScratchNote, Show } from '../features/shows';
import { cues, voiceFor } from '../features/tableread';
import type { ReadOptions } from '../features/tableread';
import { sceneOf } from '../model/rules';
import { platform } from '../platform';
import { simplify } from '../spen/ink';
import type { Sketch, Stroke } from '../spen/ink';
import { getSketches, listScratch, listScripts, listShows, loadScript, putScratch, putShow, putSketch, saveScript } from '../store/db';
import { newScript } from '../model/ast';
import { closeSheet, editor, goToBlock, hooks, openScript, saveNow, setSceneMeta, setView, toast, updateScript } from './actions';
import { bookCues, dictateProse } from '../model/aloud';
import { autoHeads, profileOf } from '../model/formats';
import { app } from './state';
import type { RefTab, SeriesTab } from './state';

// ---------- sketches ----------
/** Brings sketches into memory so screens can draw them. */
export async function loadSketches(ids: readonly (string | undefined)[]): Promise<void> {
  const have = app.getState().sketches;
  const want = ids.filter((x): x is string => !!x && !have[x]);
  if (!want.length) return;
  const got = await getSketches(want);
  if (got.size) app.setState({ sketches: { ...app.getState().sketches, ...Object.fromEntries(got) } });
}
/** Saves a drawing. An id that is not known yet makes a new sketch. Answers the sketch, or null when there is nothing drawn. */
export async function saveSketch(id: string | undefined, w: number, h: number, strokes: Stroke[]): Promise<Sketch | null> {
  const old = id ? app.getState().sketches[id] : undefined;
  if (!strokes.length && !old) return null;
  const tidy = strokes.map((s) => ({ ...s, pts: simplify(s.pts) }));
  const sk: Sketch = { id: old?.id ?? id ?? uid(), w, h, strokes: tidy, rev: (old?.rev ?? 0) + 1, updatedAt: now(), ...(strokes.length ? {} : { deleted: true }) };
  await putSketch(sk);
  const all = { ...app.getState().sketches };
  if (sk.deleted) delete all[sk.id]; else all[sk.id] = sk;
  app.setState({ sketches: all });
  return sk.deleted ? null : sk;
}

/** What an ink sheet draws on: a line's margin note, a shot's storyboard frame, or a scratchpad note. */
export type InkTarget = { kind: 'pin'; blockId: string } | { kind: 'shot'; sceneId: string; shotId: string } | { kind: 'scratch'; noteId: string };
export const inkArg = (t: InkTarget): string => (t.kind === 'pin' ? `pin|${t.blockId}` : t.kind === 'shot' ? `shot|${t.sceneId}|${t.shotId}` : `scratch|${t.noteId}`);
export function inkTarget(arg: string): InkTarget | null {
  const [k, a, b] = arg.split('|');
  if (k === 'pin' && a) return { kind: 'pin', blockId: a };
  if (k === 'shot' && a && b) return { kind: 'shot', sceneId: a, shotId: b };
  if (k === 'scratch' && a) return { kind: 'scratch', noteId: a };
  return null;
}
export const INK_SIZE: Record<InkTarget['kind'], { w: number; h: number }> = { pin: { w: 800, h: 500 }, shot: { w: 800, h: 450 }, scratch: { w: 800, h: 600 } };

export function sketchIdOf(t: InkTarget): string | undefined {
  const st = app.getState();
  if (t.kind === 'pin') return st.script?.pins.find((p) => p.blockId === t.blockId)?.sketchId;
  if (t.kind === 'shot') return st.script?.scenes[t.sceneId]?.shots?.find((s) => s.id === t.shotId)?.sketchId;
  return st.scratch.find((n) => n.id === t.noteId)?.sketchId;
}

/** Keeps what was drawn and ties it to its line, shot or note. Drawing nothing takes the ink away. */
export async function saveInk(t: InkTarget, strokes: Stroke[]): Promise<void> {
  const st = app.getState();
  const size = INK_SIZE[t.kind];
  const sk = await saveSketch(sketchIdOf(t), size.w, size.h, strokes);
  if (t.kind === 'pin' && st.script) {
    const rest = st.script.pins.filter((p) => p.blockId !== t.blockId);
    const old = st.script.pins.find((p) => p.blockId === t.blockId);
    updateScript({ pins: sk ? [...rest, { id: old?.id ?? uid(), blockId: t.blockId, sketchId: sk.id, rev: (old?.rev ?? 0) + 1, updatedAt: now() }] : rest });
  } else if (t.kind === 'shot') {
    updateShot(t.sceneId, t.shotId, { sketchId: sk?.id });
  } else if (t.kind === 'scratch') {
    const n = st.scratch.find((x) => x.id === t.noteId);
    if (n) await writeScratch({ ...n, sketchId: sk?.id });
  }
}

// ---------- shot lists ----------
const shotsOf = (sceneId: string): Shot[] => app.getState().script?.scenes[sceneId]?.shots ?? [];
const setShots = (sceneId: string, list: Shot[]) => setSceneMeta(sceneId, { shots: list.length ? list : undefined });
export function addShot(sceneId: string): string {
  const shot: Shot = { id: uid(), framing: '', movement: '', lens: '', note: '' };
  setShots(sceneId, [...shotsOf(sceneId), shot]);
  return shot.id;
}
export function updateShot(sceneId: string, shotId: string, change: Partial<Shot>): void {
  setShots(sceneId, shotsOf(sceneId).map((s) => {
    if (s.id !== shotId) return s;
    const next = { ...s, ...change };
    if (!next.sketchId) delete next.sketchId;
    return next;
  }));
}
export function deleteShot(sceneId: string, shotId: string): void { setShots(sceneId, shotsOf(sceneId).filter((s) => s.id !== shotId)); }
export function moveShot(sceneId: string, shotId: string, dir: -1 | 1): void {
  const list = shotsOf(sceneId).slice();
  const k = list.findIndex((s) => s.id === shotId), to = k + dir;
  if (k < 0 || to < 0 || to >= list.length) return;
  [list[k], list[to]] = [list[to], list[k]];
  setShots(sceneId, list);
}

// ---------- the scratchpad ----------
async function writeScratch(n: ScratchNote): Promise<void> {
  const next = { ...n, rev: n.rev + 1, updatedAt: now() };
  if (!next.sketchId) delete next.sketchId;
  await putScratch(next);
  app.setState({ scratch: await listScratch() });
}
export async function addScratch(text: string): Promise<string> {
  const t = now();
  const n: ScratchNote = { id: uid(), text: text.trim(), createdAt: t, rev: 0, updatedAt: t };
  await writeScratch(n);
  platform().buzz('tick');
  return n.id;
}
export async function editScratch(id: string, text: string): Promise<void> {
  const n = app.getState().scratch.find((x) => x.id === id);
  if (n && n.text !== text) await writeScratch({ ...n, text });
}
export async function deleteScratch(id: string): Promise<void> {
  const n = app.getState().scratch.find((x) => x.id === id);
  if (!n) return;
  if (n.sketchId) await saveSketch(n.sketchId, 1, 1, []);
  await writeScratch({ id: n.id, text: '', createdAt: n.createdAt, rev: n.rev, updatedAt: n.updatedAt, deleted: true });
}
/** Puts a scratchpad note into the script as a note at the caret. The scratchpad keeps its copy. */
export function scratchToScript(id: string): void {
  const n = app.getState().scratch.find((x) => x.id === id);
  if (!n || !n.text.trim()) { toast('This note has no words to put in.'); return; }
  editor.insert([makeBlock('note', n.text.trim())]);
  closeSheet();
  toast('Added on the page as a note.');
}

// ---------- the table read ----------
let readRun = 0;
let paused: (() => void) | null = null;
export function setVoice(name: string, v: Voice | null): void {
  const s = app.getState().script;
  if (!s) return;
  const voices = { ...s.voices };
  if (v) voices[name] = v; else delete voices[name];
  updateScript({ voices });
}
export function stopRead(): void {
  readRun++;
  paused?.(); paused = null;
  platform().stopSpeaking();
  if (app.getState().readState !== 'off') app.setState({ readState: 'off', reading: null });
}
export function pauseRead(): void {
  if (app.getState().readState !== 'on') return;
  app.setState({ readState: 'paused' });
  platform().stopSpeaking();
}
export function resumeRead(): void {
  if (app.getState().readState !== 'paused') return;
  app.setState({ readState: 'on' });
  paused?.(); paused = null;
}
/** Reads aloud from the caret's scene (or the whole script), each character in their own voice, showing the line being read. */
export async function startRead(scope: 'scene' | 'here' | 'all', opts: ReadOptions): Promise<void> {
  stopRead();
  const st = app.getState();
  if (!st.script) return;
  editor.flush();
  const blocks = editor.getBlocks();
  const k = sceneOf(st.scenes, st.caret.i);
  const from = scope === 'all' ? 0 : scope === 'here' ? Math.min(st.caret.i, blocks.length - 1) : k >= 0 ? st.scenes[k].i : 0;
  const to = scope === 'scene' && k >= 0 ? st.scenes[k].end : blocks.length;
  const P = profileOf(st.script.format), list = P.prose ? bookCues(blocks, autoHeads(blocks, P), from, to) : cues(blocks, from, to, opts);
  if (!list.length) { toast('There is nothing to read here.'); return; }
  const p = platform();
  const available = (await p.voices().catch(() => [])).map((v) => v.id);
  const run = ++readRun;
  closeSheet();
  setView('write');
  app.setState({ readState: 'on' });
  let failed = false;
  for (let i = 0; i < list.length && run === readRun; i++) {
    const c = list[i];
    app.setState({ reading: c.blockId });
    const v = voiceFor(c.who, app.getState().script?.voices ?? {}, available);
    try { await p.speak(c.text, { voice: v.voice, pitch: v.pitch, rate: v.rate }); }
    catch { failed = true; break; }
    if (run !== readRun) return;
    if (app.getState().readState === 'paused') {
      // Paused in the middle of a line: wait, then say that line again from its start.
      await new Promise<void>((resolve) => { paused = resolve; });
      if (run !== readRun) return;
      i--;
    }
  }
  if (run !== readRun) return;
  app.setState({ readState: 'off', reading: null });
  if (failed) toast('This device has no voice to read with.');
}

// ---------- dictation ----------
export function spokenLines(said: string): Spoken[] {
  const st = app.getState();
  const cur = st.blocks[Math.min(st.caret.i, st.blocks.length - 1)];
  if (st.script?.format === 'book') return dictateProse(said);
  return dictate(said, cur?.text.trim() ? cur.type : cur?.type === 'dialogue' || cur?.type === 'character' ? cur.type : 'action');
}
export function insertSpoken(lines: Spoken[]): void {
  if (!lines.length) return;
  editor.insert(lines.map((l) => makeBlock(l.type, l.text)));
  closeSheet();
  toast(`${lines.length} ${lines.length === 1 ? 'line' : 'lines'} added to the ${app.getState().script?.format === 'book' ? 'book' : 'script'}.`);
  platform().buzz('confirm');
}

// ---------- timing and the stopwatch ----------
const elapsed = (w: NonNullable<ReturnType<typeof app.getState>['watch']>): number => w.held + (w.startedAt ? (Date.now() - w.startedAt) / 1000 : 0);
export const watchSeconds = (): number => { const w = app.getState().watch; return w ? elapsed(w) : 0; };
export function watchStart(sceneId: string): void {
  const w = app.getState().watch;
  app.setState({ watch: { sceneId, startedAt: Date.now(), held: w && w.sceneId === sceneId ? elapsed(w) : 0 } });
  platform().buzz('click');
}
export function watchStop(): void {
  const w = app.getState().watch;
  if (w?.startedAt) app.setState({ watch: { sceneId: w.sceneId, startedAt: null, held: elapsed(w) } });
}
/** Keeps the stopwatch's time as the scene's timed length. */
export function watchKeep(): void {
  const w = app.getState().watch;
  if (!w) return;
  const sec = Math.round(elapsed(w));
  if (sec > 0) setSceneMeta(w.sceneId, { timed: sec });
  app.setState({ watch: null });
  platform().buzz('confirm');
}
/** Stops this scene's clock, keeps it, and starts the next scene's: for a read-through without stopping. */
export function watchNext(): void {
  const st = app.getState();
  const w = st.watch;
  if (!w) return;
  const k = st.scenes.findIndex((s) => s.id === w.sceneId);
  watchKeep();
  if (k >= 0 && st.scenes[k + 1]) watchStart(st.scenes[k + 1].id);
}
export const watchClear = (): void => app.setState({ watch: null });
export const clearTimed = (sceneId: string): void => setSceneMeta(sceneId, { timed: undefined });

// ---------- series ----------
export const setSeriesTab = (seriesTab: SeriesTab) => app.setState({ seriesTab });
export const setRefTab = (refTab: RefTab) => app.setState({ refTab });
export const toggleRef = (): void => { if (hooks.wideRef) { hooks.wideRef(); return; } app.setState({ refOpen: !app.getState().refOpen, drawer: false }); };
export const pickShow = (showId: string | null) => app.setState({ showId });

async function writeShow(s: Show): Promise<void> {
  await putShow(s);
  app.setState({ shows: await listShows() });
}
const showById = (id: string) => app.getState().shows.find((s) => s.id === id);
export async function createShow(title: string): Promise<void> {
  const s = shows.newShow(title);
  await writeShow(s);
  app.setState({ showId: s.id, seriesTab: 'episodes' });
}
export async function renameShow(id: string, title: string): Promise<void> { const s = showById(id); if (s && title.trim() && title.trim() !== s.title) await writeShow(shows.touchShow(s, { title: title.trim() })); }
/** Deletes the series, not its scripts: they stay in the list of scripts. */
export async function deleteShow(id: string): Promise<void> {
  const s = showById(id);
  if (!s) return;
  await writeShow(shows.touchShow(s, { deleted: true, episodes: [], bible: [] }));
  app.setState({ showId: null });
  toast('Series deleted. Its scripts are still in your list.');
}
export async function addEpisode(showId: string, scriptId: string): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.addEpisode(s, scriptId)); }
/** A new, empty script as the next episode. */
export async function newEpisode(showId: string, title: string): Promise<void> {
  const s = showById(showId);
  if (!s) return;
  const script = newScript(title.trim() || `Episode ${shows.nextCode(s.episodes)}`);
  await saveScript(script);
  app.setState({ list: await listScripts() });
  await writeShow(shows.addEpisode(s, script.id));
}
export async function setEpisode(showId: string, scriptId: string, change: Partial<Episode>): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.setEpisode(s, scriptId, change)); }
export async function moveEpisode(showId: string, scriptId: string, dir: -1 | 1): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.moveEpisode(s, scriptId, dir)); }
export async function removeEpisode(showId: string, scriptId: string): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.removeEpisode(s, scriptId)); }
export async function saveEntry(showId: string, entry: Pick<BibleEntry, 'kind' | 'name' | 'text'> & { id?: string }): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.saveEntry(s, entry)); }
export async function removeEntry(showId: string, id: string): Promise<void> { const s = showById(showId); if (s) await writeShow(shows.removeEntry(s, id)); }

/** The words of every episode, for the ledger and the search. The open script is read as it stands now. */
export async function episodeTexts(show: Show): Promise<EpisodeText[]> {
  const st = app.getState();
  const out: EpisodeText[] = [];
  for (const e of show.episodes) {
    if (st.script?.id === e.scriptId) { out.push({ scriptId: e.scriptId, code: e.code, title: st.script.title, blocks: editor.getBlocks(), lettered: !!editor.profile.letters }); continue; }
    const s = await loadScript(e.scriptId);
    if (s) out.push({ scriptId: e.scriptId, code: e.code, title: s.title, blocks: s.blocks, lettered: !!profileOf(s.format).letters });
  }
  return out;
}
/** Opens the episode a search hit is in and goes to its line. */
export async function openHit(hit: Pick<Hit, 'scriptId' | 'blockId'>): Promise<void> {
  if (app.getState().script?.id !== hit.scriptId) { await saveNow(); await openScript(hit.scriptId); }
  // The page has to be loaded with the new script before the caret can go there.
  setView('write');
  requestAnimationFrame(() => goToBlock(hit.blockId));
}
export async function openEpisode(scriptId: string): Promise<void> {
  if (app.getState().script?.id !== scriptId) await openScript(scriptId);
  setView('write');
}
/** The series the open script is an episode of, if any. */
export function showOfScript(): Show | undefined {
  const st = app.getState();
  return st.shows.find((s) => s.episodes.some((e) => e.scriptId === st.script?.id));
}

// ---------- starting up ----------
hooks.stopRead = stopRead;
hooks.bootTools = async () => {
  const [all, scratch] = await Promise.all([listShows(), listScratch()]);
  const st = app.getState();
  // Drawings already on screen are read again too: a sync may have changed them.
  const drawn = await getSketches(Object.keys(st.sketches));
  app.setState({ shows: all, scratch, showId: all.some((s) => s.id === st.showId) ? st.showId : all[0]?.id ?? null, sketches: Object.fromEntries(drawn) });
};
