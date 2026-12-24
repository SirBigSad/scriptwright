// Everything a button can do. Screens call these; these talk to the editor, the storage and the device.
import { flushSync } from 'react-dom';
import { EditorCore } from '../editor/core';
import type { ChangeKind } from '../editor/core';
import { isFdx, parseFdx, writeFdx } from '../formats/fdx';
import { parseFountain, writeFountain } from '../formats/fountain';
import { emptyTitlePage, makeBlock, newScript, now, setDevice, setRevision, uid } from '../model/ast';
import type { Beat, Block, BlockType, Front, PageSet, Paper, SceneMeta, SceneTake, Script, TitlePage } from '../model/ast';
import { GUIDED, profileOf, scenesFor, tidyFormat, writtenOut } from '../model/formats';
import type { FormatId } from '../model/formats';
import { carryPlan, orNone } from '../model/planner';
import type { ComicPlan, Drawing } from '../model/planner';
import { asGame, asLinks, carryGame, looksGame, namedLinks, orNoGame } from '../model/game';
import type { GameData } from '../model/game';
import { pageStarts, paginate } from '../pagination/paginate';
import type { PdfFonts, PdfOptions } from '../formats/pdf';
import { clearRevisionMarks, lockSceneNumbers, unlockSceneNumbers } from '../features/production';
import { cleanCopy } from '../features/submit';
import * as takes from '../features/takes';
import * as structure from '../planning/structure';
import { beatsFrom, isEmptyScript, scaffold, template } from '../planning/templates';
import { isZip, platform } from '../platform';
import type { PickedFile } from '../platform';
import { binScript, getSetting, getSketches, listScripts, loadScript, markDeleted, onWrites, putSetting, putSketch, saveScript, settled } from '../store/db';
import { tidyPc } from '../wide/layout';
import { sampleScript } from './sample';
import { DEFAULT_SETTINGS, app } from './state';
import type { BoardTab, Settings, Sheet, Theme, View } from './state';

export const editor = new EditorCore();

const THEME_BG: Record<Theme, string> = { linen: '#FAF7F0', sepia: '#F4ECD8', black: '#000000', contrast: '#FFFFFF' };
export const TEXT_SIZES: readonly number[] = [100, 115, 130, 150];

// ---------- small things ----------
let toastTimer = 0;
export function toast(text: string): void {
  app.setState({ toast: text });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => app.setState({ toast: null }), 2600);
}
export const openSheet = (sheet: Sheet, sheetArg: string | null = null) => app.setState({ sheet, sheetArg, drawer: false });
export const closeSheet = () => app.setState({ sheet: null, sheetArg: null });
export const setDrawer = (drawer: boolean) => app.setState({ drawer });

function applyTheme(theme: Theme): void {
  const el = document.documentElement;
  el.classList.remove('theme-linen', 'theme-sepia', 'theme-black', 'theme-contrast');
  el.classList.add(`theme-${theme}`);
  platform().bars(THEME_BG[theme], theme !== 'black');
}
/** The size of the writing and of the app's own words. The printed page keeps its size. */
function applyTextSize(size: number): void {
  const ts = TEXT_SIZES.includes(size) ? size : 100;
  document.documentElement.style.setProperty('--ts', String(ts / 100));
}

export function setSettings(change: Partial<Settings>): void {
  const settings = { ...app.getState().settings, ...change };
  app.setState({ settings });
  if (change.theme) applyTheme(settings.theme);
  if (change.textSize) applyTextSize(settings.textSize);
  writeSettings();
}
// Settings are written one after another, always the newest, so a later change can never land
// before an earlier one. The status line says "saving…" until the write is on the device.
let settingsWrite: Promise<void> = Promise.resolve();
function writeSettings(): void {
  settingsWrite = settingsWrite.then(() => putSetting('settings', app.getState().settings)).catch((e) => { console.error(e); });
}
/** Ends when the open script, the settings and every other write that has started are on the device. */
export async function flushAll(): Promise<void> {
  await saveNow();
  await settingsWrite;
  await settled();
}

// ---------- the layout, worked out again after changes ----------
let layoutTimer = 0;
function relayout(): void {
  const { script } = app.getState();
  const blocks = editor.peek();
  // Enter, Tab and dual dialogue follow the script's format.
  const profile = profileOf(script?.format, script?.pageSet);
  const turned = !!editor.profile.prose !== !!profile.prose;
  editor.profile = profile;
  if (turned) editor.redraw(); // slanted words are drawn as such in a book only
  app.setState({
    blocks,
    layout: paginate(blocks, { paper: script?.paper, lock: script?.lockedPages, format: script?.format, set: script?.pageSet, game: script?.game }),
    scenes: scenesFor(blocks, profile),
    canUndo: editor.canUndo(), canRedo: editor.canRedo(),
  });
}
function relayoutSoon(ms = 180): void {
  window.clearTimeout(layoutTimer);
  layoutTimer = window.setTimeout(relayout, ms);
}

// ---------- saving ----------
let saveTimer = 0;
let saving: Promise<void> = Promise.resolve();

/** Writes the open script to storage now. Never throws: a failed save shows and is tried again on the next change. */
export function saveNow(): Promise<void> {
  window.clearTimeout(saveTimer);
  const st = app.getState();
  // While a sync is merging, the stored script is the truth: nothing from the editor is written over it.
  if (!st.script || st.saveState === 'saved' || st.syncing) return saving;
  const next: Script = { ...st.script, blocks: editor.getBlocks().slice(), rev: st.script.rev + 1, updatedAt: now() };
  // Sync follows the side that reordered scenes last: note when the order of the scenes both versions have changed.
  const was = st.script.blocks.filter((b) => b.type === 'scene').map((b) => b.id), is = next.blocks.filter((b) => b.type === 'scene').map((b) => b.id);
  const inWas = new Set(was), inIs = new Set(is);
  if (was.filter((x) => inIs.has(x)).join() !== is.filter((x) => inWas.has(x)).join()) next.orderAt = next.updatedAt;
  app.setState({ script: next, saveState: 'saved' });
  try { hooks.wrote(st.script.blocks, next.blocks); } catch (e) { console.error(e); }
  saving = saving.then(() => saveScript(next)).then(
    async (stored) => {
      const open = app.getState().script;
      if (open && open.id === stored.id && open.marks !== stored.marks) app.setState({ script: { ...open, marks: stored.marks } });
      app.setState({ list: await listScripts() });
    },
    (e) => { console.error(e); app.setState({ saveState: 'failed' }); toast('Could not save. Your writing is still here; it will try again.'); },
  );
  return saving;
}
function dirty(): void {
  app.setState({ saveState: 'dirty' });
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveNow(), 700);
}

editor.onChange = (kind: ChangeKind) => {
  if (kind === 'load') { inkWas.clear(); relayout(); return; }
  dirty();
  // What is being written shows at once; the pages are counted again when typing pauses.
  app.setState({ blocks: editor.peek(), canUndo: editor.canUndo(), canRedo: editor.canRedo() });
  if (kind === 'type') relayoutSoon();
  else { window.clearTimeout(layoutTimer); relayout(); }
};
editor.onCaret = (caret) => {
  const st = app.getState();
  if (st.caret.i !== caret.i || st.caret.o !== caret.o) app.setState({ caret });
};

// ---------- scripts ----------
/** The page planner is a graphic novel's: with any other script, the writing is shown instead. */
function settleView(): void {
  const st = app.getState();
  const v = st.settings.view, f = profileOf(st.script?.format).id;
  if ((v === 'planner' && f !== 'comic') || ((v === 'story' || v === 'play') && f !== 'game')) setSettings({ view: 'write' });
}
/** Opens a script on the page. Answers false, and changes nothing, when what is open now could not be saved first. */
async function show(script: Script): Promise<boolean> {
  await saveNow();
  if (app.getState().saveState === 'failed') { toast('What is open could not be saved, so it stays open. Make some room on this device and try again.'); return false; }
  setRevision(script.revisions.active);
  app.setState({ script, blocks: script.blocks, loadToken: app.getState().loadToken + 1, saveState: 'saved', sheet: null, drawer: false, coach: null, cardSel: [], caret: { i: 0, o: 0 } });
  setSettings({ lastScript: script.id, welcome: false });
  settleView();
  return true;
}

/** Offers the guide of a format the first time a script in it is started on this device. Never twice. */
function offerGuide(format: FormatId): void {
  const { guideSeen } = app.getState().settings;
  if (!GUIDED.includes(format) || guideSeen.includes(format)) return;
  setSettings({ guideSeen: [...guideSeen, format] });
  app.setState({ coach: { format, step: null } });
}

export async function openScript(id: string): Promise<void> {
  const s = await loadScript(id);
  if (!s) { toast('That script could not be opened.'); return; }
  await show(s);
}

/** `heads`: the headings each act begins with (one with no words, left out), or those of the whole script where it has no acts. */
export async function createScript(title: string, acts: readonly string[] = [], format?: FormatId, heads: readonly string[] = ['']): Promise<void> {
  const under = () => heads.flatMap((h) => [makeBlock('scene', h), ...(profileOf(format).prose ? [makeBlock('action', '')] : [])]);
  const s = newScript(title.trim() || 'Untitled', acts.length ? acts.flatMap((a) => [makeBlock('section', a), ...under()]) : profileOf(format).prose ? under() : undefined);
  const f = tidyFormat(format);
  if (f) s.format = f;
  // A sitcom's pages say which episode and which draft they are; Export, Header and footer changes it.
  if (f === 'sitcom') s.print = { header: '{title} {draft}' };
  await saveScript(s);
  await show(s);
  offerGuide(profileOf(f).id);
  app.setState({ list: await listScripts() });
}

/** Puts a finished script (a practice piece from a guide) among the others and opens it. */
export async function openMade(s: Script): Promise<void> {
  await saveScript(s);
  await show(s);
  app.setState({ list: await listScripts() });
}

export async function removeScript(id: string): Promise<void> {
  // The last words typed go into the bin with it: what is put back is the script as it was left.
  if (app.getState().script?.id === id) await saveNow();
  const st = app.getState();
  if (st.script?.id === id) {
    window.clearTimeout(saveTimer);
    app.setState({ saveState: 'saved' });
  }
  // Not gone yet: it waits in the bin for 30 days (Settings, Bin). The note lets the delete sync.
  const at = now();
  await binScript(id, at);
  await markDeleted(id, at);
  const list = await listScripts();
  app.setState({ list });
  if (st.script?.id === id) {
    if (list[0]) await openScript(list[0].id);
    else await createScript('Untitled');
  }
  toast('Moved to the bin. It stays there for 30 days.');
  await hooks.binChanged();
}

/**
 * After a sync, a backup or a put-back changed what is stored: show what is stored now. The open
 * script is put into the editor again only if it changed.
 */
export async function refreshFromStore(always = false): Promise<void> {
  const st = app.getState();
  const list = await listScripts();
  app.setState({ list });
  void hooks.binChanged();
  const fresh = st.script ? await loadScript(st.script.id) : null;
  if (fresh && st.script) {
    if (always ? st.saveState !== 'saved' || JSON.stringify(fresh) !== JSON.stringify({ ...st.script, blocks: editor.peek() }) : fresh.rev !== st.script.rev || fresh.updatedAt !== st.script.updatedAt) {
      window.clearTimeout(saveTimer);
      setRevision(fresh.revisions.active);
      app.setState({ script: fresh, blocks: fresh.blocks, loadToken: st.loadToken + 1, saveState: 'saved' });
      settleView();
    }
  } else {
    window.clearTimeout(saveTimer);
    app.setState({ saveState: 'saved' });
    if (list[0]) await openScript(list[0].id); else await createScript('Untitled');
  }
  // Drawings already on a screen may have been changed on another device: the ones in memory follow.
  const held = Object.keys(app.getState().sketches);
  if (held.length) {
    const rows = await getSketches(held), all = { ...app.getState().sketches };
    for (const id of held) { const row = rows.get(id); if (!row) delete all[id]; else if (!all[id] || row.rev !== all[id].rev || row.updatedAt > all[id].updatedAt) all[id] = row; }
    app.setState({ sketches: all });
  }
  await hooks.bootTools();
}

/** A change to the script that is not in its blocks: the title page, the paper size. */
export function updateScript(change: Partial<Pick<Script, 'title' | 'titlePage' | 'paper' | 'format' | 'scenes' | 'beats' | 'beatTemplate' | 'revisions' | 'lockedPages' | 'pins' | 'voices' | 'plots' | 'cast' | 'bookmarks' | 'schedule' | 'places' | 'print' | 'pitch' | 'pageSet' | 'front' | 'comic' | 'game' | 'book'>>): void {
  const st = app.getState();
  if (!st.script) return;
  const script = { ...st.script, ...change };
  if (!script.format) delete script.format;
  // Left out while there is nothing in them, so a script that never used them is stored as it always was.
  for (const k of ['schedule', 'places', 'print', 'pitch', 'pageSet', 'front', 'comic', 'game', 'book'] as const) if (script[k] === undefined) delete script[k];
  app.setState({ script });
  dirty();
  relayout();
}
// ---------- the page planner: layouts and drawings, undone in one row with the words ----------
export interface Side { comic?: ComicPlan; ink: Record<string, Drawing>; /** What a game script holds beside its lines (model/game.ts). */ game?: GameData }
export const sideOf = (s: Pick<Script, 'comic' | 'game'>): Side => ({ comic: s.comic, ink: {}, game: s.game });
/** How each drawing was before it was first changed here, for undoing to a step from before that. */
const inkWas = new Map<string, Drawing>();
function putInk(id: string, d: Drawing): void {
  const all = app.getState().sketches, old = all[id];
  if (old && old.strokes === d.strokes && old.w === d.w && old.h === d.h) return;
  const row = { id, w: d.w, h: d.h, strokes: d.strokes, rev: (old?.rev ?? 0) + 1, updatedAt: now() };
  app.setState({ sketches: { ...all, [id]: row } });
  putSketch(row).catch((e) => { console.error(e); app.setState({ saveState: 'failed' }); toast('The drawing could not be saved. It is still on the screen.'); });
}
function showPlan(comic: ComicPlan | undefined): void {
  const s = app.getState().script;
  if (!s) return;
  const script = { ...s, comic };
  if (!comic) delete script.comic;
  app.setState({ script });
}
export function showGame(game: GameData | undefined): void {
  const s = app.getState().script;
  if (!s || s.game === game) return;
  const script = { ...s, game };
  if (!game) delete script.game;
  app.setState({ script });
}
/** A change to what a game script holds beside its lines (a link, a condition, something remembered, the map), as one step of undo, with the lines that changed with it. */
export function setGame(game: GameData | undefined, more: { blocks?: Block[]; join?: string } = {}): void {
  if (!app.getState().script) return;
  editor.flush();
  const next = orNoGame(game), side: Side = { ink: {}, ...(editor.side as Side | undefined), game: next };
  const moves = !!more.blocks && more.blocks !== editor.getBlocks();
  if (moves) editor.side = side; else editor.setSide(side, more.join);
  showGame(next);
  if (moves) editor.setAll(more.blocks!, 'structure');
  else { dirty(); relayout(); }
}
/** The same without a step of its own: it goes with what was done last. */
export function amendGame(game: GameData | undefined): void {
  const next = orNoGame(game);
  editor.amendSide({ ink: {}, ...(editor.side as Side | undefined), game: next });
  showGame(next);
}
/**
 * A change in the page planner, as one step of undo: the layouts and panels, the drawings that
 * changed with them, and the script itself where a panel was added, joined or moved.
 */
export function setPlan(comic: ComicPlan | undefined, more: { ink?: Record<string, Drawing>; blocks?: Block[]; join?: string } = {}): void {
  if (!app.getState().script) return;
  const was = editor.side as Side | undefined, side: Side = { ...was, comic, ink: { ...was?.ink, ...more.ink } };
  for (const id of Object.keys(more.ink ?? {})) { const old = app.getState().sketches[id]; if (old && !inkWas.has(id)) inkWas.set(id, old); }
  const moves = !!more.blocks && more.blocks !== editor.getBlocks();
  if (moves) { editor.flush(); editor.side = side; } else editor.setSide(side, more.join);
  showPlan(comic);
  for (const [id, d] of Object.entries(more.ink ?? {})) putInk(id, d);
  if (moves) editor.setAll(more.blocks!, 'structure');
  else { dirty(); app.setState({ canUndo: editor.canUndo(), canRedo: editor.canRedo() }); }
}
editor.onSide = (x) => {
  const side = x as Side | undefined, s = app.getState().script;
  // Takes are not undone, so what the planner holds for their lines stays with them.
  const comic = side?.comic, now = s?.comic, held = new Set(Object.values(s?.scenes ?? {}).flatMap((m) => (m.takes ?? []).flatMap((t) => [t.id, ...t.blocks.slice(1).map((b) => b.id)])));
  const keep = <T,>(from: Record<string, T> | undefined, to: Record<string, T> | undefined): Record<string, T> => ({ ...Object.fromEntries(Object.entries(from ?? {}).filter(([id]) => held.has(id))), ...to });
  const plan = held.size && now ? orNone({ ...comic, pages: keep(now.pages, comic?.pages), panels: keep(now.panels, comic?.panels) }) : comic;
  // The same for what a game script holds for the lines of a take.
  const g = side?.game, story = held.size && s?.game ? orNoGame({ vars: [], ...g, lines: keep(s.game.lines, g?.lines), ids: keep(s.game.ids, g?.ids) }) : g;
  editor.side = { ink: {}, ...side, comic: plan, game: story };
  showPlan(plan);
  // Ctrl+Z on the page undoes without coming through here: where choices lead is drawn anew all the same.
  if (s && s.game !== story) queueMicrotask(relayout);
  showGame(story);
  for (const [id, was] of inkWas) putInk(id, side?.ink[id] ?? was);
  for (const [id, d] of Object.entries(side?.ink ?? {})) if (!inkWas.has(id)) putInk(id, d);
  dirty();
};
export function setTitlePage(tp: TitlePage): void {
  updateScript({ titlePage: tp, title: tp.title.trim() || 'Untitled' });
}
export const setPaper = (paper: Paper) => updateScript({ paper });
/** One of the choices about the page (Look): on, or back to the usual. */
export function setPageChoice(k: keyof PageSet, on: boolean): void {
  const s = app.getState().script;
  if (!s) return;
  const next: PageSet = { ...s.pageSet };
  if (on) next[k] = true; else delete next[k];
  updateScript({ pageSet: Object.keys(next).length ? next : undefined });
}
/** The cast, place and time page of a stage play. Left out again when nothing is on it. */
export function setFront(c: Partial<Pick<Front, 'cast' | 'place' | 'time' | 'notes'>>): void {
  const s = app.getState().script;
  if (!s) return;
  const f: Front = { cast: [], place: '', time: '', notes: '', ...s.front, ...c, rev: (s.front?.rev ?? 0) + 1, updatedAt: now() };
  updateScript({ front: f.cast.length || f.place.trim() || f.time.trim() || f.notes.trim() ? f : undefined });
}
/** Changes what kind of script this is. The lines stay as they are; only their names and the page change. */
export function setFormat(id: FormatId): void {
  const p = profileOf(id);
  updateScript({ format: tidyFormat(id) });
  settleView();
  if (id === 'game') {
    // Lines that already say where they lead ("GO TO: The cellar", "THE END") become links.
    const r = asLinks(editor.getBlocks(), app.getState().script?.game, now());
    if (r) { setGame(r.game, { blocks: r.blocks }); toast('This is now a game script. Lines that said where the story goes are links now; Undo gives back the words.'); return; }
  }
  toast(`This is now a ${p.name.toLowerCase()}. Nothing was changed in your ${p.prose ? 'words' : 'lines'}.`);
}

// ---------- files in and out ----------
const stem = (name: string) => name.replace(/\.[^.]+$/, '').trim();

/** Turns a file's text into a script. Throws with a plain message when it cannot be read. */
export function scriptFromFile(file: PickedFile): Script {
  const fallback = stem(file.name) || 'Imported script';
  if (isFdx(file.text) || /\.fdx$/i.test(file.name)) { const s = parseFdx(file.text, fallback); return looksGame(s.blocks) ? asGame(s) : s; }
  const doc = parseFountain(file.text);
  if (!doc.blocks.length) throw new Error('There is no script in that file.');
  const title = (doc.titlePage.title ?? '').split('\n')[0].replace(/[*_]/g, '').trim() || fallback;
  const s = newScript(title, doc.blocks);
  s.titlePage = { ...emptyTitlePage(title), credit: '', ...doc.titlePage, title };
  return looksGame(s.blocks) ? asGame(s) : s;
}

/** `asScript`: a text or Word file is read as a script without asking whether it is a book. Answers the id of the script it made, if it made one. */
export async function importFile(file: PickedFile, asScript = false): Promise<string | null> {
  if (file.unread) { toast(`“${file.name}” could not be read.`); platform().buzz('reject'); return null; }
  // A backup is not one script: it is merged into everything here (src/ui/syncing.ts).
  if (!file.bytes && (await hooks.backupFile(file.text))) return null;
  // A reader's notes go into the script they were written on (src/ui/desk.ts).
  if (!file.bytes && (await hooks.notesFile(file.text))) return null;
  // A Word file from before 2007 (.doc) is not a zip and cannot be read here.
  if (!file.bytes && /\.doc$/i.test(file.name)) { toast('Old Word files (.doc) cannot be read. Open it in Word and save it as .docx first.'); platform().buzz('reject'); return null; }
  // Prose in a Word or a text file may be a book: what was found in it is shown before anything is made (src/ui/book.ts).
  if (!asScript && (await hooks.bookFile(file).catch(() => false))) return null;
  try {
    const word = isZip(file.bytes);
    const s = file.bytes ? (word ? await hooks.docxFile(file) : await hooks.pdfFile(file)) : scriptFromFile(file);
    await saveScript(s);
    const open = await show(s);
    app.setState({ list: await listScripts() });
    if (!open) return s.id;
    toast(word ? `Read “${s.title}” from the Word file. Look it over: the lines were told apart by their styles and indents.` : file.bytes ? `Read “${s.title}” from the PDF. Look it over: a PDF does not say which line is which.` : `Opened “${s.title}”.`);
    platform().buzz('confirm');
    return s.id;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'That file could not be read.');
    platform().buzz('reject');
    return null;
  }
}

// ---------- a file the device opened the app with ----------
/** Ends when a file may be opened: the app has started, is in sight and unlocked, and no sync is running. */
function whenFree(): Promise<void> {
  const free = () => { const s = app.getState(); return s.ready && !s.locked && !s.syncing && document.visibilityState === 'visible'; };
  return new Promise((done) => {
    // A moment later, so that coming back into sight can lock the app first.
    const look = () => { if (free()) window.setTimeout(() => { if (free()) { stop(); document.removeEventListener('visibilitychange', look); done(); } }, 0); };
    const stop = app.subscribe(look);
    document.addEventListener('visibilitychange', look);
    look();
  });
}
/** Which file (by what is in it) became which script on this device: { its fingerprint: the script's id }. */
const OPENED = 'openedFiles';
async function openHanded(file: PickedFile): Promise<void> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', (file.bytes ?? new TextEncoder().encode(file.text)) as BufferSource));
  const mark = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const known = await getSetting<Record<string, string>>(OPENED, {}), was = file.unread ? undefined : known[mark];
  // The same file opened again is the script it became, with everything written since; not a second copy.
  if (was && app.getState().list.some((m) => m.id === was)) {
    if (app.getState().script?.id !== was) await openScript(was);
    toast('This file was opened before: here is its script, with what you wrote since.');
    return;
  }
  const id = await importFile(file);
  if (id) await putSetting(OPENED, Object.fromEntries([...Object.entries(known).filter(([k]) => k !== mark).slice(-199), [mark, id]]));
}
let handed: Promise<void> = Promise.resolve();
/** A file opened with the app from outside it. It waits its turn, and behind the lock; what is open is saved first. */
export function fileHanded(file: PickedFile): Promise<void> {
  handed = handed.then(whenFree).then(() => openHanded(file)).catch((e) => { console.error(e); toast('That file could not be read.'); });
  return handed;
}

export async function pickAndImport(): Promise<void> {
  let file: PickedFile | null;
  try { file = await platform().openFile(); } catch { toast('That file could not be read.'); return; }
  if (file) await importFile(file);
}

export const safeName = (title: string) => title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Script';

let pdfFonts: Promise<PdfFonts> | null = null;
/** The bundled Courier Prime files, read once. They ship inside the app; nothing is downloaded. */
export function loadPdfFonts(): Promise<PdfFonts> {
  const get = async (n: string) => {
    const r = await fetch(`${import.meta.env.BASE_URL}fonts/CourierPrime-${n}.ttf`);
    if (!r.ok) throw new Error('font');
    return new Uint8Array(await r.arrayBuffer());
  };
  pdfFonts ??= Promise.all([get('Regular'), get('Bold'), get('Italic'), get('BoldItalic')]).then(([regular, bold, italic, boldItalic]) => ({ regular, bold, italic, boldItalic }));
  pdfFonts.catch(() => { pdfFonts = null; });
  return pdfFonts;
}

/** `clean`: the copy to send out, with nothing of the production on it (features/submit.ts). */
export async function exportPdf(options: Partial<PdfOptions> & { clean?: boolean }): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  try {
    const whole = { ...s, blocks: editor.getBlocks() }, current = options.clean ? cleanCopy(whole) : whole;
    // A sitcom's scene letters are part of its pages; a screenplay's numbers wait for the shoot.
    if (options.clean) options = { sceneNumbers: !!profileOf(s.format).letters };
    const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    // The PDF maker is big, so it is fetched only when a PDF is asked for (it is inside the app, not on the internet).
    const { DEFAULT_PDF, makePdf, pdfSaid } = await import('../formats/pdf');
    // Drawings are kept apart from the script: fetch the ones the PDF was asked to show.
    const want = [...(options.ink ? current.pins.map((p) => p.sketchId) : []), ...(options.shots ? Object.values(current.scenes).flatMap((m) => (m.shots ?? []).map((x) => x.sketchId ?? '')) : [])].filter(Boolean);
    const sketches = want.length ? await getSketches(want) : undefined;
    const pdf = await makePdf(current, await loadPdfFonts(), { ...DEFAULT_PDF, date, ...options }, undefined, sketches);
    if (options.revisedOnly && pdf.scriptPages === 0) { toast('No page has a revision mark yet.'); return; }
    const r = await platform().saveBytes(`${safeName(s.title)}.pdf`, 'application/pdf', pdf.bytes);
    if (r === 'saved') toast(pdfSaid(pdf));
    if (r !== 'cancelled') { closeSheet(); platform().buzz('confirm'); }
  } catch (e) {
    console.error(e);
    toast('The PDF could not be made.');
  }
}

export async function exportScript(kind: 'fdx' | 'fountain'): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  // A file has no formats: headings the app counts (PAGE ONE, PANEL 2) are written into the words.
  const current = { ...s, blocks: writtenOut(editor.getBlocks(), profileOf(s.format), s.game) };
  try {
    const r = kind === 'fdx'
      ? await platform().saveFile(`${safeName(s.title)}.fdx`, 'application/xml', writeFdx(current))
      : await platform().saveFile(`${safeName(s.title)}.fountain`, 'text/plain', writeFountain(current));
    if (r === 'saved') toast(kind === 'fdx' ? 'Final Draft file saved.' : 'Fountain file saved.');
    if (r !== 'cancelled') closeSheet();
  } catch (e) {
    console.error(e);
    toast('The file could not be saved.');
  }
}

// ---------- the page ----------
export function setView(view: View): void {
  if (view !== 'write') { editor.flush(); relayout(); }
  flushSync(() => setSettings({ view }));
  if (view === 'write') editor.focus();
}

/** From the page view or a list: go and write at this block. */
export function goToBlock(id: string): void {
  const i = editor.peek().findIndex((b) => b.id === id);
  if (i < 0) return;
  // The writing page must be showing before the caret can go into it.
  flushSync(() => { if (app.getState().settings.view !== 'write') setSettings({ view: 'write' }); app.setState({ drawer: false }); });
  editor.go(i);
}

export function setElement(t: BlockType): void { editor.setType(t); platform().buzz('tick'); }
export function dual(): void {
  if (!editor.profile.dual) { toast('Side-by-side speeches are for screenplays.'); return; }
  const r = editor.toggleDual();
  if (r === null) toast('Put the caret in a speech first.');
  else { toast(r ? 'Dual dialogue on.' : 'Dual dialogue off.'); platform().buzz('click'); }
}
/** A sung line in a play: on or off for the line the caret is in. */
export function sing(): void {
  const r = editor.toggleLyric();
  if (r === null) toast('Put the caret in a speech first.');
  else platform().buzz('click');
}
export function addNote(): void { editor.insert([makeBlock('note', '')]); platform().buzz('tick'); }
export function undo(): void { if (editor.undo()) platform().buzz('tick'); relayout(); }
export function redo(): void { if (editor.redo()) platform().buzz('tick'); relayout(); }

// ---------- structure: cards, outline, beats ----------
export const setBoardTab = (boardTab: BoardTab) => app.setState({ boardTab });

/** A change to the script made away from the page. One step of undo; the page, cards and outline all follow. */
export function apply(next: Block[], kind: 'structure' = 'structure'): boolean {
  const cur = editor.getBlocks();
  if (next === cur) return false;
  editor.setAll(next, kind);
  return true;
}

/** A scene's record with a change in it. A field set to nothing is left out. */
function changedMeta(old: SceneMeta | undefined, change: Partial<SceneMeta>): SceneMeta {
  const meta: SceneMeta = { ...(old ?? { rev: 0, updatedAt: '' }), ...change, rev: (old?.rev ?? 0) + 1, updatedAt: now() };
  // A target taken off is written down as 0, so that a device with an older app cannot bring it back (src/sync/marks.ts).
  if ('goal' in change && !change.goal && old?.goal !== undefined) meta.goal = 0;
  for (const k of Object.keys(meta) as (keyof SceneMeta)[]) if (meta[k] === undefined || meta[k] === '') delete meta[k];
  return meta;
}
export function setSceneMeta(sceneId: string, change: Partial<SceneMeta>): void {
  const s = app.getState().script;
  if (!s) return;
  updateScript({ scenes: { ...s.scenes, [sceneId]: changedMeta(s.scenes[sceneId], change) } });
}

export function moveScene(id: string, beforeId: string | null): void {
  if (apply(structure.moveUnit(editor.getBlocks(), id, beforeId))) platform().buzz('click');
}
/** Several scenes moved together, keeping their order. */
export function moveScenes(ids: readonly string[], beforeId: string | null): void {
  if (apply(structure.moveUnits(editor.getBlocks(), ids, beforeId))) platform().buzz('click');
}
export function nudgeScene(id: string, dir: -1 | 1): void {
  if (apply(structure.nudgeUnit(editor.getBlocks(), id, dir))) platform().buzz('tick');
}
export function renameUnit(id: string, text: string): void { apply(structure.renameUnit(editor.getBlocks(), id, text)); }
export function addSceneAfter(afterId: string | null, heading = ''): string {
  const r = structure.addScene(editor.getBlocks(), afterId, heading);
  apply(r.blocks);
  return r.scene.id;
}
export function addAct(beforeId: string | null, title: string): void { apply(structure.addSection(editor.getBlocks(), beforeId, title.trim() || (editor.profile.prose ? 'New part' : 'New act')).blocks); }
export function deleteUnit(id: string): void {
  const s = app.getState().script;
  // A link to it remembers what it was called.
  if (s?.game) { const g = namedLinks(editor.getBlocks(), s.game); if (g !== s.game) amendGame(g); }
  apply(structure.removeUnit(editor.getBlocks(), id));
  if (s?.scenes[id]) { const scenes = { ...s.scenes }; delete scenes[id]; updateScript({ scenes }); }
  closeSheet();
  toast('Removed. Undo brings it back.');
}
export function omitScene(id: string, omitted: boolean): void { apply(structure.setOmitted(editor.getBlocks(), id, omitted)); }
/** Changes the record of several scenes at once (a colour or a status for every chosen card). */
export function setScenesMeta(ids: readonly string[], change: Partial<SceneMeta>): void {
  const s = app.getState().script;
  if (!s || !ids.length) return;
  const scenes = { ...s.scenes };
  for (const id of ids) scenes[id] = changedMeta(scenes[id], change);
  updateScript({ scenes });
}

// Beats.
const stamp = (b: Beat, change: Partial<Beat>): Beat => ({ ...b, ...change, rev: b.rev + 1, updatedAt: now() });
export function addBeat(): string {
  const s = app.getState().script!;
  const beat: Beat = { id: uid(), title: '', text: '', rev: 1, updatedAt: now() };
  updateScript({ beats: [...s.beats, beat] });
  return beat.id;
}
export function updateBeat(id: string, change: Partial<Beat>): void {
  const s = app.getState().script!;
  updateScript({ beats: s.beats.map((b) => (b.id === id ? stamp(b, change) : b)) });
}
export function deleteBeat(id: string): void {
  const s = app.getState().script!;
  const scenes = Object.fromEntries(Object.entries(s.scenes).map(([k, m]) => {
    if (m.beatId !== id) return [k, m];
    const c = { ...m }; delete c.beatId;
    return [k, c];
  }));
  updateScript({ beats: s.beats.filter((b) => b.id !== id), scenes });
  closeSheet();
}
export function moveBeat(id: string, beforeId: string | null): void {
  const s = app.getState().script!;
  const beat = s.beats.find((b) => b.id === id);
  if (!beat || beforeId === id) return;
  const rest = s.beats.filter((b) => b.id !== id);
  const at = beforeId ? rest.findIndex((b) => b.id === beforeId) : rest.length;
  if (at < 0) return;
  updateScript({ beats: [...rest.slice(0, at), beat, ...rest.slice(at)] });
  platform().buzz('click');
}
/** A new scene written for a beat: it goes after the last scene of that beat (or at the end) and is tied to it. */
export function sceneForBeat(beatId: string): void {
  const s = app.getState().script!;
  const beat = s.beats.find((b) => b.id === beatId);
  if (!beat) return;
  const mine = app.getState().scenes.filter((sc) => s.scenes[sc.id]?.beatId === beatId);
  const id = addSceneAfter(mine.length ? mine[mine.length - 1].id : null);
  setSceneMeta(id, { beatId, synopsis: beat.title });
  closeSheet();
  goToBlock(id);
}
/** Puts a story template on the beat board. On an empty script it also lays out the acts. */
export function applyTemplate(id: string, mode: 'replace' | 'add'): void {
  const t = template(id);
  const s = app.getState().script;
  if (!t || !s) return;
  const beats = beatsFrom(t);
  updateScript({ beats: mode === 'replace' ? beats : [...s.beats, ...beats], beatTemplate: t.id });
  if (isEmptyScript(editor.getBlocks()) && t.acts.length) apply(scaffold(t));
  closeSheet();
  app.setState({ boardTab: 'beats' });
  toast(`${t.name}: ${beats.length} beats on the board.`);
}

// ---------- takes ----------
function replaceBlock(next: Block): void {
  const blocks = editor.getBlocks();
  const i = blocks.findIndex((b) => b.id === next.id);
  if (i < 0 || blocks[i] === next) return;
  const out = blocks.slice();
  out[i] = next;
  apply(out);
}
const blockById = (id: string) => editor.getBlocks().find((b) => b.id === id);
export function keepLineTake(blockId: string): void {
  const b = blockById(blockId);
  if (!b) return;
  if (!b.text.trim()) { toast('Write something there first.'); return; }
  const next = takes.keepLineTake(b);
  if (next === b) { toast('This wording is already kept.'); return; }
  replaceBlock(next);
  toast('Kept as a take. Now write it another way.');
}
export function useLineTake(blockId: string, takeId: string): void { const b = blockById(blockId); if (b) replaceBlock(takes.useLineTake(b, takeId)); }
export function dropLineTake(blockId: string, takeId: string): void { const b = blockById(blockId); if (b) replaceBlock(takes.dropLineTake(b, takeId)); }

/** What the page planner holds for some lines goes with their copy in a take, filed under the copy's own ids. */
const withTake = (plan: ComicPlan | undefined, sceneId: string, scene: readonly Block[], take: SceneTake): ComicPlan | undefined =>
  carryPlan(plan, new Map(scene.flatMap((b, i) => (take.blocks[i] && take.blocks[i].id !== b.id ? [[b.id, take.blocks[i].id] as const] : []))), { from: sceneId, to: take.id });
/** Which line of a take is which line of the scene it was made from. */
const sameLines = (scene: readonly Block[], take: SceneTake): Map<string, string> => new Map(scene.flatMap((b, i) => (take.blocks[i] && take.blocks[i].id !== b.id ? [[b.id, take.blocks[i].id] as const] : [])));
function carryTo(sceneId: string, scene: readonly Block[], take: SceneTake): void {
  const plan = app.getState().script?.comic, next = withTake(plan, sceneId, scene, take);
  if (next !== plan) { editor.amendSide({ ink: {}, ...(editor.side as Side | undefined), comic: next }); showPlan(next); }
  const game = app.getState().script?.game, held = carryGame(game, scene, sameLines(scene, take), true);
  if (held !== game) amendGame(held);
}
export function branchScene(sceneId: string, label?: string): void {
  const s = app.getState().script!;
  const scene = structure.sceneBlocks(editor.getBlocks(), sceneId);
  if (!scene.length) return;
  const meta = takes.branchScene(s.scenes[sceneId], scene, label);
  carryTo(sceneId, scene, meta.takes![meta.takes!.length - 1]);
  updateScript({ scenes: { ...s.scenes, [sceneId]: meta } });
  toast(`Kept as “${meta.takes![meta.takes!.length - 1].label}”. Go on writing; you can switch back any time.`);
  platform().buzz('confirm');
}
export function switchTake(sceneId: string, takeId: string): void {
  const s = app.getState().script!;
  const blocks = editor.getBlocks();
  const r = s.scenes[sceneId] && takes.switchToTake(s.scenes[sceneId], structure.sceneBlocks(blocks, sceneId), takeId);
  if (!r) return;
  updateScript({ scenes: { ...s.scenes, [sceneId]: r.meta } });
  const next = structure.replaceScene(blocks, sceneId, r.blocks);
  if (s.comic) {
    // The version that is left takes its layout along; the one that comes back brings its own.
    const was = r.meta.takes!.find((t) => !s.scenes[sceneId].takes!.some((x) => x.id === t.id))!;
    const plan = withTake(s.comic, sceneId, structure.sceneBlocks(blocks, sceneId), was)!, pages = { ...plan.pages };
    if (pages[takeId]) { pages[sceneId] = pages[takeId]; delete pages[takeId]; } else delete pages[sceneId];
    setPlan({ ...plan, pages }, { blocks: next });
  } else if (s.format === 'game') {
    const scene = structure.sceneBlocks(blocks, sceneId), was = r.meta.takes!.find((t) => !s.scenes[sceneId].takes!.some((x) => x.id === t.id));
    setGame(was ? carryGame(s.game, scene, sameLines(scene, was), true) : s.game, { blocks: next });
  } else apply(next);
  toast('Switched. The version you left is kept as a take.');
  platform().buzz('confirm');
}
export function mergeTake(sceneId: string, takeId: string, pick: ('mine' | 'theirs')[]): void {
  const s = app.getState().script!;
  const blocks = editor.getBlocks();
  const r = s.scenes[sceneId] && takes.mergeTake(s.scenes[sceneId], structure.sceneBlocks(blocks, sceneId), takeId, pick);
  if (!r) return;
  updateScript({ scenes: { ...s.scenes, [sceneId]: r.meta } });
  apply(structure.replaceScene(blocks, sceneId, r.blocks));
  carryTo(sceneId, structure.sceneBlocks(blocks, sceneId), r.meta.takes![r.meta.takes!.length - 1]);
  openSheet('takes', sceneId);
  toast(`Merged. The ${editor.profile.unit[0]} as it was is kept as a take.`);
  platform().buzz('confirm');
}
export function dropSceneTake(sceneId: string, takeId: string): void {
  const s = app.getState().script!;
  if (s.scenes[sceneId]) updateScript({ scenes: { ...s.scenes, [sceneId]: takes.dropSceneTake(s.scenes[sceneId], takeId) } });
}

// ---------- production: revisions and locks ----------
export function startRevision(setId: string): void {
  const s = app.getState().script!;
  setRevision(setId);
  updateScript({ revisions: { ...s.revisions, active: setId, startedAt: now() } });
  toast(`${s.revisions.sets.find((x) => x.id === setId)?.name ?? ''} revision started. What you change now is marked with *.`);
}
export function stopRevision(): void {
  const s = app.getState().script!;
  setRevision(null);
  updateScript({ revisions: { ...s.revisions, active: null } });
}
export function clearMarks(): void {
  apply(clearRevisionMarks(editor.getBlocks()));
  toast('Revision marks cleared. Undo brings them back.');
}
export function setScenesLocked(on: boolean): void {
  apply(on ? lockSceneNumbers(editor.getBlocks(), !!editor.profile.letters) : unlockSceneNumbers(editor.getBlocks()));
  toast(on ? 'Scene numbers locked. New scenes get a letter, like 12A.' : 'Scene numbers unlocked.');
}
export function setPagesLocked(on: boolean): void {
  editor.flush();
  const s = app.getState().script!;
  const layout = paginate(editor.peek(), { paper: s.paper, format: s.format, set: s.pageSet, game: s.game });
  updateScript({ lockedPages: on ? pageStarts(layout) : undefined });
  toast(on ? 'Pages locked. New writing goes on A-pages, like 12A.' : 'Pages unlocked.');
}


// ---------- starting up ----------
/** Filled in by src/ui/tools.ts (the Phase 3 tools), which builds on this file. */
/** `wrote` and `bootMore` are filled in by src/ui/more.ts. */
export const hooks = {
  /** Filled in by src/wide/ while the PC workspace is up: the reference drawer is a tab of its right sidebar. */
  wideRef: null as (() => void) | null,
  /** Filled in by the page planner once it has been opened (src/comic/): closes what is open in it. */
  plannerBack: (): boolean => false,
  /** Filled in by the branch map and the play-through once one was opened (src/game/): closes what is open in it. */
  storyBack: (): boolean => false,
  stopRead: () => {}, bootTools: async () => {}, bootSync: async () => {}, backupFile: async (_text: string): Promise<boolean> => false,
  wrote: (_before: readonly Block[], _after: readonly Block[]) => {}, bootMore: async (_firstRun: boolean) => {},
  /** Filled in by src/ui/desk.ts: a reader's notes file. Answers true when the file was one (whether or not its script is here). */
  notesFile: async (_text: string): Promise<boolean> => false,
  /** Filled in by src/ui/book.ts: a Word or text file that reads like a book. Answers true when it is being shown to the writer. */
  bookFile: async (_file: PickedFile): Promise<boolean> => false,
  /** Filled in by src/ui/kit.ts: the bin's count for the menu; a Word file into a script; words written (for a sprint). */
  binChanged: async () => {},
  docxFile: async (_file: PickedFile): Promise<Script> => { throw new Error('That file could not be read.'); },
  words: (_delta: number) => {},
  /** Filled in by src/ui/kit.ts: the lock, shortcuts, sprints, automatic backups and the update notice. */
  bootKit: async () => {},
  /** Filled in by src/ui/kit.ts: whether a PIN is set, asked before anything is shown. */
  lockAtStart: async (): Promise<boolean> => false,
  /** Filled in by src/ui/studio.ts: a PDF into a script. */
  pdfFile: async (_file: PickedFile): Promise<Script> => { throw new Error('That file could not be read.'); },
};

export async function boot(): Promise<void> {
  const saved = await getSetting<Partial<Settings>>('settings', {});
  const settings: Settings = { ...DEFAULT_SETTINGS, ...saved };
  if (!(settings.theme in THEME_BG)) settings.theme = 'linen';
  settings.pc = tidyPc(saved.pc);
  for (const k of ['guideSeen', 'tourDone'] as const) settings[k] = Array.isArray(settings[k]) ? settings[k].filter((x) => typeof x === 'string') : [];
  const firstRun = !saved.deviceId;
  if (!settings.deviceId) settings.deviceId = uid();
  if (!settings.deviceName) settings.deviceName = platform().kind === 'android' ? 'Phone' : platform().kind === 'windows' ? 'PC' : 'Browser';
  setDevice(settings.deviceId);
  app.setState({ settings });
  applyTheme(settings.theme);
  applyTextSize(settings.textSize);
  onWrites((writing) => { if (app.getState().writing !== writing) app.setState({ writing }); });
  writeSettings();

  let list = await listScripts();
  let script = settings.lastScript ? await loadScript(settings.lastScript) : null;
  if (!script && list[0]) script = await loadScript(list[0].id);
  if (!script) {
    script = sampleScript();
    if (firstRun) setSettings({ welcome: true });
    await saveScript(script);
    list = await listScripts();
  }
  setRevision(script.revisions.active);
  // The lock is known before anything is shown, so a script is never seen behind it.
  const locked = await hooks.lockAtStart().catch(() => false);
  app.setState({ list, script, blocks: script.blocks, loadToken: 1, ready: true, locked });
  settleView();

  // Never lose writing: save when the app goes to the background or closes.
  const leave = () => void flushAll();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });
  window.addEventListener('pagehide', leave);

  const p = platform();
  p.onOpenFile((f) => void fileHanded(f));
  p.onClose(async () => {
    // A field that saves when it is left is left now.
    (document.activeElement as HTMLElement | null)?.blur?.();
    await flushAll();
    const saved = app.getState().saveState !== 'failed';
    if (!saved) toast('This could not be saved. Close once more to close it all the same.');
    return saved;
  });
  // The window is called after the script; behind the lock it says nothing of it.
  let called = '';
  const name = () => {
    const st = app.getState(), hide = st.locked || (st.hasPin && document.visibilityState === 'hidden'), text = hide || !st.script ? 'Scriptwright' : `${st.script.title.replace(/\s+/g, ' ').trim() || 'Untitled'} - Scriptwright`;
    if (text !== called) { called = text; p.title(text); }
  };
  app.subscribe(name); document.addEventListener('visibilitychange', name);
  name();
  p.onBack(() => {
    const st = app.getState();
    // Behind the lock, Back leaves the app: nothing behind it may be reached.
    if (st.locked) return false;
    if (st.sheet) { closeSheet(); return true; }
    if (st.readState !== 'off') { hooks.stopRead(); return true; }
    if (st.drawer) { setDrawer(false); return true; }
    if (st.settings.view === 'planner' && hooks.plannerBack()) return true;
    if ((st.settings.view === 'story' || st.settings.view === 'play') && hooks.storyBack()) return true;
    if (st.settings.view !== 'write') { setView('write'); return true; }
    return false;
  });
  await hooks.bootTools();
  const opened = await p.launchFile().catch(() => null);
  // Behind the lock it waits, and the app starts all the same.
  if (opened) { const done = fileHanded(opened); if (!locked) await done; }
  await hooks.bootMore(firstRun);
  await hooks.bootSync();
  await hooks.bootKit();
}
