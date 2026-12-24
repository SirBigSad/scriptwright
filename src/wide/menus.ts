// The right-button menus: what they offer for a line, for scenes (their cards, rows and headings), for
// a beat and for a script in the list. Only real actions; a thing that cannot be done now is not listed.
import type { SceneStatus } from '../model/ast';
import { platform } from '../platform';
import { profileOf } from '../model/formats';
import { addNote, addSceneAfter, apply, branchScene, deleteBeat, deleteUnit, editor, goToBlock, keepLineTake, moveBeat, moveScenes, nudgeScene, omitScene, openScript, openSheet, removeScript, sceneForBeat, setElement, setScenesMeta, toast, updateBeat } from '../ui/actions';
import { joinWithPrevious, splitHere } from '../ui/book';
import { app } from '../ui/state';
import { addBookmark } from '../ui/studio';
import type { CommandId } from './commandList';
import { keysOf } from './commandList';
import { copyLine, copyScene, mark } from './commands';
import { moveLine, removeLine } from './lines';
import type { OpenMenu } from './store';

export type MenuItem =
  | { kind: 'item'; label: string; run: () => void; keys?: string; danger?: boolean; on?: boolean }
  | { kind: 'line' }
  | { kind: 'choices'; label: string; options: { id: string; label: string; on: boolean; color?: string; run: () => void }[]; dots?: boolean };

const LINE: MenuItem = { kind: 'line' };
const item = (label: string, run: () => void, more: { by?: CommandId; danger?: boolean; on?: boolean } = {}): MenuItem => ({ kind: 'item', label, run, keys: more.by ? keysOf(more.by)[0] : undefined, danger: more.danger, on: more.on });
/** Lines between groups, never two together or at an end. */
const tidy = (items: (MenuItem | false | null | undefined)[]): MenuItem[] => {
  const real = items.filter((x): x is MenuItem => !!x);
  return real.filter((x, i) => x.kind !== 'line' || (i > 0 && i < real.length - 1 && real[i - 1].kind !== 'line'));
};

const playScene = (id: string): void => void import('../game/store').then((m) => m.playFrom(id));
const COLORS: { name: string; value?: string }[] = [{ name: 'No colour' }, { name: 'Terracotta', value: '#C2664A' }, { name: 'Sage', value: '#7C9A82' }, { name: 'Slate', value: '#5E7285' }, { name: 'Ochre', value: '#C9A24B' }, { name: 'Plum', value: '#8E6C8A' }];
const STATUSES: { id: SceneStatus | ''; label: string }[] = [{ id: '', label: 'Not set' }, { id: 'idea', label: 'Idea' }, { id: 'draft', label: 'Draft' }, { id: 'done', label: 'Done' }];

export function lineMenu(id: string): Omit<OpenMenu, 'x' | 'y'> | null {
  editor.flush();
  const st = app.getState(), P = profileOf(st.script?.format), i = editor.peek().findIndex((b) => b.id === id), b = editor.peek()[i];
  if (!b) return null;
  // What was chosen when the menu opened: the menu takes the keyboard's place, so it is put back first.
  const s = editor.selection(), range = window.getSelection()?.rangeCount && s ? window.getSelection()!.getRangeAt(0).cloneRange() : null;
  const chosen = !!s && (s.many || s.to > s.from), inThis = chosen && !s!.many && s!.i === i;
  const back = () => {
    editor.rootEl().focus({ preventScroll: true });
    if (chosen && range) { const sel = window.getSelection()!; sel.removeAllRanges(); sel.addRange(range); } else if (editor.caret().i !== i) editor.go(i);
  };
  const by = (f: () => void) => () => { back(); f(); };
  const here = (f: () => void) => () => { if (editor.caret().i !== i) editor.go(i); else back(); f(); };
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); back(); editor.pasteText(t); }
    catch { toast('The app may not read the clipboard by itself here. Press Ctrl+V instead.'); }
  };
  const isHead = b.type === 'scene';
  return {
    title: `Line: ${b.type === 'note' ? 'Note' : b.type === 'synopsis' ? 'Summary line' : b.type === 'pageBreak' ? 'Page break' : P.el[b.type].name}`.replace(/^Line: /, P.prose ? '' : 'Line: '),
    foot: 'For spelling, hold Shift and press the right button.',
    items: tidy([
      chosen && item('Cut', by(() => document.execCommand('cut'))), chosen && item('Copy', by(() => document.execCommand('copy'))),
      typeof navigator.clipboard?.readText === 'function' && item('Paste', () => void paste()),
      LINE,
      inThis && item('Bold', by(() => mark('**')), { by: 'bold' }), inThis && item('Italic', by(() => mark('*')), { by: 'italic' }), inThis && item('Underline', by(() => mark('_')), { by: 'underline' }),
      LINE,
      b.type !== 'pageBreak' && {
        kind: 'choices', label: P.prose ? 'What it is' : 'Kind of line',
        options: (['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'] as const).map((t) => ({ id: t, label: P.el[t].short, on: b.type === t, run: here(() => setElement(t)) })),
      },
      LINE,
      ...(P.id === 'game' && ['scene', 'action', 'character', 'dialogue', 'paren', 'shot', 'transition'].includes(b.type) ? [
        b.type === 'shot' && item('Where it leads…', () => openSheet('line', `${id}|to`), { by: 'story-to' }), item(b.type === 'shot' || b.type === 'transition' ? 'Conditions and changes…' : 'This line in the story…', () => openSheet('line', id)),
        isHead && item('Play from here', () => playScene(id), { by: 'play-here' }), LINE,
      ] : []),
      P.prose && b.type === 'action' && item('Begin a new chapter here', by(splitHere), { by: 'novel-split' }), P.prose && LINE,
      item('Add a note under it', here(addNote), { by: 'note' }), item('Bookmark it', here(() => addBookmark('')), { by: 'bookmark' }),
      !isHead && !!b.text.trim() && item('Keep this wording as a take', () => keepLineTake(id), { by: 'line-take' }),
      item(st.script?.pins.some((p) => p.blockId === id) ? 'Open the margin drawing' : 'Draw in the margin', () => openSheet('ink', `pin|${id}`)),
      LINE,
      isHead ? item(`Open the ${P.unit[0]} card`, () => openSheet('scene', id), { by: 'scene-card' }) : null,
      isHead ? item(b.omitted ? `Bring the ${P.unit[0]} back` : P.prose ? 'Leave the chapter out' : `Omit the ${P.unit[0]}`, () => omitScene(id, !b.omitted)) : null,
      isHead && P.prose && item('Join with the chapter before', () => joinWithPrevious(id), { by: 'novel-join' }),
      isHead ? item(`Duplicate the ${P.unit[0]}`, () => copyScene(id)) : item(`Duplicate the ${P.prose ? 'paragraph' : 'line'}`, () => copyLine(id)),
      isHead ? item('Move earlier', () => nudgeScene(id, -1), { by: 'scene-up' }) : i > 0 && item(P.prose ? 'Move it up' : 'Move the line up', () => { apply(moveLine(editor.getBlocks(), id, -1)); }),
      isHead ? item('Move later', () => nudgeScene(id, 1), { by: 'scene-down' }) : i < editor.peek().length - 1 && item(P.prose ? 'Move it down' : 'Move the line down', () => { apply(moveLine(editor.getBlocks(), id, 1)); }),
      LINE,
      !isHead && editor.peek().length > 1 && item(P.prose ? 'Delete the paragraph' : 'Delete the line', () => { apply(removeLine(editor.getBlocks(), id)); }, { danger: true }),
    ]),
  };
}

/** For one scene, or for every chosen card at once. An act line gets the few things an act can do. */
export function sceneMenu(ids: string[]): Omit<OpenMenu, 'x' | 'y'> | null {
  const st = app.getState(), P = profileOf(st.script?.format), [one, many] = P.unit;
  const blocks = editor.getBlocks(), found = ids.map((id) => blocks.find((b) => b.id === id)).filter((b) => !!b);
  if (!found.length) return null;
  const id = ids[0], first = found[0];
  if (first.type === 'section') {
    return { title: first.text || P.el.section.name, items: tidy([
      item('Rename it', () => openSheet('scene', id)), item('Go to it', () => goToBlock(id)), LINE,
      item('Move earlier', () => nudgeScene(id, -1)), item('Move later', () => nudgeScene(id, 1)), LINE,
      item(`Delete this title (its ${many} stay)`, () => deleteUnit(id), { danger: true }),
    ]) };
  }
  const n = found.length, metas = ids.map((x) => st.script?.scenes[x]);
  const same = <T,>(f: (m: (typeof metas)[number]) => T): T | undefined => { const v = f(metas[0]); return metas.every((m) => f(m) === v) ? v : undefined; };
  const color = same((m) => m?.color ?? ''), status = same((m) => m?.status ?? '');
  const row = st.scenes.find((s) => s.id === id), k = st.scenes.findIndex((s) => s.id === id);
  const out = found.every((b) => b.omitted);
  return {
    title: n > 1 ? `${n} ${many}` : P.id === 'game' ? `Scene ${row?.n ?? ''}: ${row?.head || 'no name yet'}` : P.prose ? (row?.n ? `Chapter ${row.n}` : row?.head ?? '') : P.auto.scene ? row?.head ?? '' : `${one.replace(/^./, (c) => c.toUpperCase())} ${row?.n ?? ''}`,
    items: tidy([
      n === 1 && item('Open the card', () => openSheet('scene', id), { by: 'scene-card' }), n === 1 && item(`Write this ${one}`, () => goToBlock(id)), n === 1 && P.id === 'game' && item('Play from here', () => playScene(id)),
      LINE,
      { kind: 'choices', label: 'Colour', dots: true, options: COLORS.map((c) => ({ id: c.name, label: c.name, color: c.value, on: color === (c.value ?? ''), run: () => setScenesMeta(ids, { color: c.value }) })) },
      { kind: 'choices', label: 'How far along', options: STATUSES.map((s) => ({ id: s.id || 'none', label: s.label, on: status === s.id, run: () => setScenesMeta(ids, { status: s.id || undefined }) })) },
      LINE,
      n === 1 && k > 0 && item('Move earlier', () => nudgeScene(id, -1), { by: 'scene-up' }), n === 1 && k < st.scenes.length - 1 && item('Move later', () => nudgeScene(id, 1), { by: 'scene-down' }),
      n > 1 && item('Move to the start', () => moveScenes(ids, st.scenes[0]?.id ?? null)), n > 1 && item('Move to the end', () => moveScenes(ids, null)),
      LINE,
      n === 1 && item(`New ${one} after it`, () => goToBlock(addSceneAfter(id))), n === 1 && item('Duplicate', () => copyScene(id)), n === 1 && item('Keep as a take', () => branchScene(id)),
      n === 1 && k > 0 && P.prose && item('Join with the one before', () => joinWithPrevious(id)),
      item(out ? (P.prose ? 'Bring back' : 'Bring back (no longer omitted)') : P.prose ? 'Leave out' : 'Omit', () => { for (const x of ids) omitScene(x, !out); }),
      LINE,
      n === 1 && item(`Delete the ${one}`, () => deleteUnit(id), { danger: true }),
    ]),
  };
}

export function beatMenu(id: string): Omit<OpenMenu, 'x' | 'y'> | null {
  const s = app.getState().script, k = s?.beats.findIndex((b) => b.id === id) ?? -1, b = s?.beats[k];
  if (!s || !b) return null;
  return { title: b.title || 'Untitled beat', items: tidy([
    item('Open the beat', () => openSheet('beat', id)), item(`Write a ${profileOf(s.format).unit[0]} for it`, () => sceneForBeat(id)), LINE,
    { kind: 'choices', label: 'Colour', dots: true, options: COLORS.map((c) => ({ id: c.name, label: c.name, color: c.value, on: (b.color ?? '') === (c.value ?? ''), run: () => updateBeat(id, { color: c.value }) })) }, LINE,
    k > 0 && item('Move earlier', () => moveBeat(id, s.beats[k - 1].id)), k < s.beats.length - 1 && item('Move later', () => moveBeat(id, s.beats[k + 2]?.id ?? null)), LINE,
    item('Delete the beat', () => deleteBeat(id), { danger: true }),
  ]) };
}

export function scriptMenu(id: string): Omit<OpenMenu, 'x' | 'y'> | null {
  const m = app.getState().list.find((x) => x.id === id), open = app.getState().script?.id === id;
  if (!m) return null;
  return { title: m.title, items: tidy([
    !open && item('Open', () => void openScript(id)), open && item('Title page', () => openSheet('title')), open && item('Export', () => openSheet('files'), { by: 'export' }), LINE,
    item('Move to the bin', async () => { if (await platform().ask(`Move “${m.title}” to the bin? It waits there for 30 days (Settings, Bin).`)) void removeScript(id); }, { danger: true }),
  ]) };
}
