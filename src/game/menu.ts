// The right-button menus of the branch map. Only real actions; what cannot be done now is not listed.
import { sceneNames, sceneWords } from '../model/game';
import { addSceneAfter, deleteUnit, editor, goToBlock, omitScene, openSheet } from '../ui/actions';
import { gameNow, linkLine, newChoice, newScene, tidyMap } from '../ui/story';
import type { MenuItem } from '../wide/menus';
import { playFrom, story } from './store';

const LINE: MenuItem = { kind: 'line' };
const item = (label: string, run: () => void, more: Partial<Extract<MenuItem, { kind: 'item' }>> = {}): MenuItem => ({ kind: 'item', label, run, ...more });
/** A new choice in a scene, with its sheet open to give it words. */
export function addChoice(scene: string): void { const id = newChoice(scene); if (id) openSheet('line', id); }
/** A new scene that nothing leads to yet, with its card open to name it. */
export function addScene(after?: string): string { const id = after ? addSceneAfter(after) : newScene(); editor.place(editor.peek().findIndex((b) => b.id === id)); openSheet('scene', id); return id; }

export function cardMenu(id: string): { title: string; items: MenuItem[] } | null {
  const s = sceneNames(editor.getBlocks()).find((x) => x.id === id);
  if (!s) return null;
  return { title: sceneWords(s), items: [
    item('Write this scene', () => goToBlock(id), { keys: 'Enter' }), ...(s.barks ? [] : [item('Play from here', () => playFrom(id), { keys: 'P' })]), item('Open its card', () => openSheet('scene', id)),
    LINE,
    ...(s.barks ? [] : [item('Add a choice', () => addChoice(id), { keys: 'N' })]), item('New scene after it', () => addScene(id)),
    ...(gameNow()?.map?.[id] ? [LINE, item('Let the map place it again', () => tidyMap(id))] : []),
    LINE,
    ...(s.barks ? [] : [item('Omit it from the story', () => omitScene(id, true))]), item('Delete the scene', () => deleteUnit(id), { danger: true }),
  ] };
}
export function exitMenu(id: string): { title: string; items: MenuItem[] } | null {
  const b = editor.getBlocks().find((x) => x.id === id), to = gameNow()?.lines[id]?.to;
  if (!b) return null;
  return { title: b.type === 'shot' ? b.text.trim() || 'This choice' : 'Where the story goes', items: [
    item('Write it', () => goToBlock(id)), item('Change it…', () => openSheet('line', id)), item('Lead somewhere else…', () => openSheet('line', `${id}|to`)),
    ...(to && to !== 'end' && to !== 'join' ? [LINE, item('Take the link away', () => linkLine(id, undefined))] : []),
  ] };
}
export function deskMenu(): { title: string; items: MenuItem[] } {
  return { title: 'Branch map', items: [
    item('New scene', () => addScene()), item('Play the story', () => playFrom()), item('What the game remembers', () => openSheet('things')), item('Check the story', () => openSheet('story')),
    LINE, item('Fit it all in', () => story.setState({ zoom: 0 }), { keys: 'F' }), ...(gameNow()?.map ? [item('Put every scene back in place', () => tidyMap())] : []),
  ] };
}
