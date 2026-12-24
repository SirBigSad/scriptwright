// What each command does. The names and keys are in commandList.ts; the compiler holds the two together.
import { platform } from '../platform';
import { app as store } from '../ui/state';
import { addNote, addSceneAfter, amendGame, apply, dual, editor, flushAll, goToBlock, nudgeScene, omitScene, openSheet, pickAndImport, redo, setBoardTab, setElement, setGame, setPageChoice, setPlan, setSceneMeta, setSettings, setView, sing, toast, undo, keepLineTake } from '../ui/actions';
import { joinWithPrevious, markWords, splitHere } from '../ui/book';
import { lockNow } from '../ui/kit';
import { addBookmark } from '../ui/studio';
import { GUIDED, profileOf, suggestFor } from '../model/formats';
import type { Profile } from '../model/formats';
import { carryGame } from '../model/game';
import { carryPlan, setPage } from '../model/planner';
import { sceneOf } from '../model/rules';
import type { BoardTab, Sheet, View } from '../ui/state';
import type { Command, CommandId, Group } from './commandList';
import { LIMITS, stepZoom } from './layout';
import type { DockTab, Panel, SplitId } from './layout';
import { duplicateLine, duplicateScene } from './lines';
import { planner } from '../comic/store';
import type { BookFile } from '../book/exports';
import { useNovel } from '../book/store';
import type { Way } from '../book/store';
import { BOOK_NAMES, NOT_FOR_BOOKS } from '../model/bookwords';
import type { GameFile } from '../game/exports';
import { arranged, setPc, useWide } from './store';

/** The scene the caret is in, by its heading's id. */
export function hereScene(): string | null {
  const st = store.getState();
  return st.scenes[sceneOf(st.scenes, st.caret.i)]?.id ?? null;
}
/** The line the caret is in. */
const hereLine = () => editor.peek()[Math.min(editor.caret().i, editor.peek().length - 1)];

// ---------- going places ----------
export function show(view: View): void {
  setView(view);
  if (view === 'write') editor.revealer(true);
}
export function showBoard(tab: BoardTab): void { setBoardTab(tab); if (store.getState().settings.view !== 'board') show('board'); }
/** To a scene, page or line in whatever is being looked at: the pages turn to it, the board shows its card, the script takes the caret there. */
export function goScene(id: string): void {
  const st = store.getState(), view = st.settings.view;
  const i = editor.peek().findIndex((b) => b.id === id);
  if (i < 0) return;
  if (view === 'pages' || view === 'planner' || view === 'story') { editor.place(i); return; }
  if (view === 'board') {
    editor.place(i);
    const scene = st.scenes[sceneOf(st.scenes, i)]?.id ?? id;
    if (st.scenes.some((s) => s.id === scene)) store.setState({ cardSel: [scene] });
    document.querySelector(`.board [data-card-id="${CSS.escape(scene)}"], .board [data-unit="${CSS.escape(scene)}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }
  goToBlock(id);
}
function step(dir: -1 | 1): void {
  const st = store.getState(), k = sceneOf(st.scenes, st.caret.i);
  // "Previous" from the middle of a scene goes to its own heading first.
  const to = dir < 0 && k >= 0 && st.caret.i > st.scenes[k].i ? k : k + dir;
  if (st.scenes[to]) goScene(st.scenes[to].id);
}

// ---------- panels ----------
export function togglePanel(p: Panel): void {
  const a = arranged();
  if (p === 'split' && store.getState().settings.view !== 'write') { setPc({ split: true, last: 'split' }); show('write'); return; }
  setPc(a[p] ? { [p]: false } : { [p]: true, last: p });
}
export function showSplit(splitId: SplitId): void { setPc({ split: true, splitId, last: 'split' }); if (store.getState().settings.view !== 'write') show('write'); }
export function showDock(dockTab: DockTab): void { setPc({ dock: true, dockTab, last: 'dock' }); }
/** The reference tab, on or off: what the reference drawer's button does on a phone. */
export function toggleReference(): void {
  const { pc } = store.getState().settings;
  if (arranged().dock && pc.dockTab === 'ref') setPc({ dock: false }); else showDock('ref');
}

const FOCUS_SAID = 'Only the page. Esc brings everything back; so does the top edge, for a moment.';
export function toggleFocus(): void {
  const on = !useWide.getState().focus;
  if (on) {
    if (store.getState().settings.view !== 'pages') show('write');
    useWide.setState({ focus: true, peek: false });
    platform().fullScreen(true);
    toast(FOCUS_SAID);
  } else {
    if (store.getState().toast === FOCUS_SAID) store.setState({ toast: null });
    useWide.setState({ focus: false, peek: false });
    platform().fullScreen(false);
  }
  if (store.getState().settings.view === 'write') requestAnimationFrame(() => editor.revealer(true));
}

/** Larger, smaller or back to usual, for what is being looked at: the writing, the pages, or the cards. */
export function zoom(dir: -1 | 0 | 1): void {
  const { view, pc } = store.getState().settings;
  if (view === 'pages') setPc({ pageZoom: dir === 0 ? 0 : stepZoom(pc.pageZoom || useWide.getState().fit.percent, dir) });
  else if (view === 'planner') planner.setState((s) => ({ zoom: dir === 0 ? 100 : Math.min(300, Math.max(50, s.zoom + dir * 25)) }));
  else if (view === 'story') void import('../game/store').then(({ story }) => { const z = document.querySelector('[data-testid=map-zoom]')?.textContent; story.setState((s) => ({ zoom: dir === 0 ? 0 : Math.min(1.6, Math.max(0.15, (s.zoom || (parseInt(z ?? '100') / 100)) * (dir > 0 ? 1.25 : 0.8))) })); });
  else if (view === 'board') setPc({ card: dir === 0 ? 250 : Math.min(LIMITS.card[1], Math.max(LIMITS.card[0], pc.card + dir * 25)) });
  else if (view === 'write') {
    setPc({ zoom: dir === 0 ? 100 : stepZoom(pc.zoom, dir) });
  }
}

// ---------- writing ----------
export const mark = markWords;
export function copyLine(id: string): void { apply(duplicateLine(editor.getBlocks(), id)); }
/** A copy of a scene after it, with its summary, colour, status, beat and plotlines. */
export function copyScene(id: string): void {
  const r = duplicateScene(editor.getBlocks(), id), m = store.getState().script?.scenes[id];
  if (!r) return;
  const plan = store.getState().script?.comic, from = editor.getBlocks(), i = from.findIndex((b) => b.id === id), k = r.blocks.findIndex((b) => b.id === r.id);
  // A page's layout and drawings are copied with it.
  let next = carryPlan(plan, new Map(Array.from({ length: k - i }, (_, n) => [from[i + n].id, r.blocks[k + n].id] as const)), { from: id, to: r.id });
  // It is a new page: how far the other one has come, and its picture, stay with the other one.
  if (next?.pages[r.id]) next = setPage(next, r.id, { step: undefined, art: undefined }, next.pages[r.id].updatedAt);
  const game = store.getState().script?.game, story = carryGame(game, from, new Map(Array.from({ length: k - i }, (_, n) => [from[i + n].id, r.blocks[k + n].id] as const)));
  // A script that was made into another format may hold both: each goes along.
  if (next !== plan) { setPlan(next, { blocks: r.blocks }); if (story !== game) amendGame(story); } else if (story !== game) setGame(story, { blocks: r.blocks }); else apply(r.blocks);
  if (m) setSceneMeta(r.id, { synopsis: m.synopsis, color: m.color, status: m.status, beatId: m.beatId, plots: m.plots?.slice() });
  toast('Copied. The copy is right after it.');
}
function takeOffer(): void {
  const st = store.getState(), i = Math.min(st.caret.i, st.blocks.length - 1);
  const first = editor.hasFocus() ? suggestFor(profileOf(st.script?.format), editor.peek(), i)[0] : undefined;
  if (first) editor.replace(first.text);
}
async function save(): Promise<void> {
  await flushAll();
  if (store.getState().saveState === 'saved') toast('Saved on this device.');
}

/** The panel the caret is in, by its heading's id. */
function herePanel(): string | null {
  const b = editor.peek();
  for (let i = Math.min(editor.caret().i, b.length - 1); i >= 0; i--) { if (b[i].type === 'shot') return b[i].id; if (b[i].type === 'scene') return null; }
  return null;
}
const plan = (f: (m: typeof import('../comic/acts')) => void) => import('../comic/acts').then(f);
const gamePart = (f: (m: typeof import('../game/store')) => void) => () => void import('../game/store').then(f);
const gameFile = (kind: GameFile) => () => void import('../game/exports').then((m) => m.exportGame(kind));
const bookFile = (kind: BookFile) => () => void import('../book/exports').then((m) => m.exportBook(kind));
const bookPages = (way: Way): void => { useNovel.setState({ way }); show('pages'); };
const inScene = (f: (id: string) => void) => () => { const id = hereScene(); if (id) f(id); else toast(`Put the caret in a ${profileOf(store.getState().script?.format).unit[0]} first.`); };
const inLine = (f: (id: string) => void) => () => { editor.flush(); const b = hereLine(); if (b) f(b.id); };
const sheet = (name: Exclude<Sheet, null>, arg: string | null = null) => () => openSheet(name, arg);

export const RUN: Record<CommandId, () => void> = {
  'el-scene': () => setElement('scene'), 'el-action': () => setElement('action'), 'el-character': () => setElement('character'), 'el-paren': () => setElement('paren'),
  'el-dialogue': () => setElement('dialogue'), 'el-transition': () => setElement('transition'), 'el-shot': () => setElement('shot'),
  dual, lyric: sing, offer: takeOffer, bold: () => mark('**'), italic: () => mark('*'), underline: () => mark('_'), undo, redo,
  note: addNote, bookmark: () => addBookmark(''), 'line-take': inLine(keepLineTake), 'line-copy': inLine(copyLine), ink: inLine((id) => openSheet('ink', `pin|${id}`)),
  palette: () => useWide.setState((s) => ({ palette: !s.palette, menu: null })),
  goto: sheet('marks'), find: sheet('find'), 'scene-next': () => step(1), 'scene-prev': () => step(-1),
  'scene-card': inScene((id) => openSheet('scene', id)),
  'scene-new': () => goScene(addSceneAfter(hereScene())),
  'scene-up': inScene((id) => nudgeScene(id, -1)), 'scene-down': inScene((id) => nudgeScene(id, 1)),
  'scene-copy': inScene(copyScene),
  'scene-omit': inScene((id) => omitScene(id, !editor.peek().find((b) => b.id === id)?.omitted)),
  takes: () => openSheet('takes', hereScene()),
  'view-write': () => show('write'), 'view-pages': () => show('pages'), 'view-series': () => show('series'),
  'view-cards': () => showBoard('cards'), 'view-beats': () => showBoard('beats'), 'view-outline': () => showBoard('outline'), 'view-map': () => showBoard('map'),
  'view-planner': () => show('planner'), 'planner-book': () => { planner.setState({ mode: 'book', draw: false }); show('planner'); }, 'planner-side': () => showSplit('planner'),
  'book-read': () => openSheet('reader', hereScene()), 'book-way': sheet('way'), 'book-mark': () => { planner.setState({ mode: 'book', draw: false, marking: [] }); show('planner'); },
  'book-letters': () => void import('../comic/exports').then((m) => m.exportLetters('docx')), 'book-pdf': sheet('book', 'facing'), 'book-pack': sheet('book', 'pack'),
  'novel-split': splitHere, 'novel-join': inScene(joinWithPrevious), 'novel-target': sheet('target'), 'novel-matter': sheet('matter'),
  'novel-printed': () => bookPages('print'), 'novel-typed': () => bookPages('typed'), 'novel-word': bookFile('word'), 'novel-manuscript': sheet('bookout', 'typed'), 'novel-print': sheet('bookout', 'print'), 'novel-epub': sheet('bookout', 'epub'),
  'novel-rtf': bookFile('rtf'), 'novel-html': bookFile('html'), 'novel-md': bookFile('md'), 'novel-txt': bookFile('txt'),
  'panel-new': () => void plan((m) => { const p = m.pageOfPanel(hereScene() ?? ''); if (p) m.addPanel(p, herePanel()); else toast('Put the caret in a page first.'); }),
  'panel-draw': () => { if (!herePanel()) { toast('Put the caret in a panel first.'); return; } planner.setState({ mode: 'page', draw: true, spot: null }); show('planner'); },
  'view-story': () => show('story'), 'story-side': () => showSplit('story'), 'play-side': () => showSplit('play'),
  'play-here': gamePart((m) => m.playFrom(hereScene())), 'play-start': gamePart((m) => m.playFrom()),
  'story-to': inLine((id) => { const b = editor.peek().find((x) => x.id === id); openSheet('line', b?.type === 'shot' || b?.type === 'transition' ? `${id}|to` : id); }), 'story-line': inLine((id) => openSheet('line', id)),
  'story-choice': inScene((id) => void import('../game/menu').then((m) => m.addChoice(id))),
  'line-ids': () => setPageChoice('lineIds', !store.getState().script?.pageSet?.lineIds),
  'game-voice': gameFile('voice-pdf'), 'game-voice-word': gameFile('voice-docx'), 'game-lines': gameFile('xlsx'), 'game-csv': gameFile('csv'), 'game-ink': gameFile('ink'), 'game-yarn': gameFile('yarn'),
  'story-check': sheet('story'), 'story-things': sheet('things'),
  split: () => togglePanel('split'), nav: () => togglePanel('nav'), dock: () => togglePanel('dock'), ref: toggleReference,
  focus: toggleFocus, 'zoom-in': () => zoom(1), 'zoom-out': () => zoom(-1), 'zoom-reset': () => zoom(0),
  fade: () => setSettings({ focusFade: !store.getState().settings.focusFade }), typewriter: () => setSettings({ typewriter: !store.getState().settings.typewriter }),
  look: sheet('look'),
  new: sheet('new'), open: () => void pickAndImport(), save: () => void save(), export: sheet('files'), print: () => void printNow(), title: sheet('title'),
  front: sheet('front'), snapshots: sheet('snapshots'), compare: sheet('compare'), production: sheet('production'),
  cast: sheet('cast'), plots: sheet('plots'), templates: sheet('templates'), reports: sheet('reports'), check: sheet('check'), breakdown: sheet('breakdown'),
  desk: sheet('desk'), goals: sheet('goals'), sprint: sheet('sprint'), scratch: sheet('scratch'), read: sheet('read'), dictate: sheet('dictate'), timing: sheet('timing'), radar: sheet('radar'),
  keys: sheet('keys'), settings: sheet('settings'), sync: sheet('sync'), help: sheet('help'), guide: () => openSheet('guide', profileOf(store.getState().script?.format).id),
  tour: () => void import('../guide/start').then((m) => m.startTour(profileOf(store.getState().script?.format).id)), news: sheet('news'), diary: sheet('diary'), lock: lockNow,
};

/** Prints what is open. A book prints the pages the page view shows: the manuscript, or the printed book. */
export async function printNow(way?: Way): Promise<void> {
  try { await (await import('./Print')).printPages(way ?? useNovel.getState().way); }
  catch (e) { console.error(e); toast('The pages could not be printed. Save them as a PDF and print that.'); }
}

/** Whether a command can do anything as things stand: what cannot is not offered, and its keys do nothing. */
export function offered(id: CommandId): boolean {
  const st = store.getState(), view = st.settings.view, P = profileOf(st.script?.format);
  if (id === 'dual') return P.dual && view === 'write';
  if (id === 'lyric') return !!P.lyric && view === 'write';
  if (/^(view-planner|planner-|panel-|book-)/.test(id)) return P.id === 'comic';
  if (/^(story-|play-|game-)/.test(id) || id === 'view-story' || id === 'line-ids') return P.id === 'game';
  if (/^novel-/.test(id)) return P.id === 'book' && (!/-(?:split)$/.test(id) || view === 'write');
  if (P.id === 'book' && NOT_FOR_BOOKS.has(id) && id !== 'offer') return false;
  if (id === 'front') return P.id === 'stage';
  if (id === 'guide' || id === 'tour') return GUIDED.includes(P.id);
  if (id === 'lock') return st.hasPin;
  if (id === 'print') return platform().canPrint;
  if (/^(el-|line-)/.test(id) || ['offer', 'bold', 'italic', 'underline', 'note', 'ink'].includes(id)) return view === 'write';
  if (/^zoom-/.test(id)) return view !== 'series' && view !== 'play';
  return true;
}
/** A command's name in the words of the script's format: a graphic novel has pages where a film has scenes. */
export function nameFor(c: Command, P: Profile): string {
  if (c.el) return P.el[c.el].name;
  if (P.id === 'book' && BOOK_NAMES[c.id]) return BOOK_NAMES[c.id].name;
  const [one] = P.unit;
  return one === 'scene' ? c.name : c.name.replace('a scene or page', 'a page').replace(/scene/g, one);
}
/** Where a command is filed, in the words of the format. */
export const groupFor = (g: Group, P: Profile): string => (P.id === 'book' ? (g === 'Scenes' ? 'Chapters' : g === 'Script' ? 'Book' : g) : g);
