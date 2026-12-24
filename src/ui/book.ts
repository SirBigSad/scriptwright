// What the buttons of a book do: its choices and target, a chapter split in two or joined with the one
// before, a page for the front or the back of the book, and its files. Builds on actions.ts. The rules
// are in src/model/book.ts; the makers of pages and files are in src/book/, fetched only when asked for.
import { emptyTitlePage, makeBlock, newScript, now } from '../model/ast';
import type { Block } from '../model/ast';
import { joinCards } from '../features/cards';
import { MATTER, changeBook, chapterName, chapters, joinChapter, langOf, placeFor } from '../model/book';
import type { BookData } from '../model/book';
import { profileOf } from '../model/formats';
import { isZip, platform } from '../platform';
import type { PickedFile } from '../platform';
import type { Way } from '../book/read';
import { useNovel } from '../book/store';
import { emphasise } from '../wide/lines';
import type { Mark } from '../wide/lines';
import { apply, changeTogether, closeSheet, editor, goToBlock, hooks, openMade, openSheet, toast, updateScript } from './actions';
import { app } from './state';

export const isBookOpen = (): boolean => profileOf(app.getState().script?.format).id === 'book';

/** One or more of the choices a book keeps beside its words; back to the usual is left out. */
export function setBook(change: { [K in keyof BookData]?: BookData[K] | undefined }): void {
  const s = app.getState().script;
  if (s) updateScript({ book: changeBook(s.book, change) });
}

/**
 * With nothing chosen, as in a word processor: inside a word, the word; anywhere else, for what is
 * typed next. At the end of marked words it steps out of them.
 */
function markAt(i: number, o: number, m: Mark): void {
  const t = editor.peek()[i].text, n = m.length, before = t.slice(0, o), after = t.slice(o);
  if (/[\p{L}\p{N}’']$/u.test(before) && /^[\p{L}\p{N}’']/u.test(after)) {
    const from = o - /[\p{L}\p{N}’']+$/u.exec(before)![0].length, to = o + /^[\p{L}\p{N}’']+/u.exec(after)![0].length, r = emphasise(t, from, to, m);
    if (r) editor.rewrite(i, r.text, o + r.from - from, o + r.from - from);
    return;
  }
  if (after.startsWith(m) && before.endsWith(m) && !before.endsWith(m + m)) { editor.rewrite(i, before.slice(0, -n) + after.slice(n), o - n, o - n); return; }
  if (after.startsWith(m) && before.includes(m)) { editor.rewrite(i, t, o + n, o + n); return; }
  editor.rewrite(i, before + m + m + after, o + n, o + n);
}
/** Bold, slanted or underlined, for the words that are chosen. */
export function markWords(m: Mark): void {
  const s = editor.selection();
  if (s && !s.many && s.from === s.to && isBookOpen()) { markAt(s.i, s.from, m); return; }
  if (!s || s.many || s.from === s.to) { toast(isBookOpen() ? 'Choose words inside one paragraph.' : 'Choose some words in one line first.'); return; }
  const r = emphasise(editor.peek()[s.i].text, s.from, s.to, m);
  if (r) editor.rewrite(s.i, r.text, r.from, r.to);
}

/** A new chapter begins at the caret; what stands after it goes along. */
export function splitHere(): void {
  const c = editor.caret();
  if (editor.peek()[c.i]?.type === 'scene' || !editor.chapterAt(c.i, c.o)) { toast('Put the caret in the text where the new chapter should begin.'); platform().buzz('reject'); return; }
  toast('A new chapter begins here. Give it a title, or go on without one.');
  platform().buzz('click');
}
/** The chapter goes on from the one before it: its heading is taken out. Everything on its card goes onto the other one's; Undo parts both again. */
export function joinWithPrevious(id: string): void {
  const blocks = editor.getBlocks(), r = joinChapter(blocks, id), s = app.getState().script;
  if (!r) { toast('This is the first chapter here, so there is nothing before it to join.'); platform().buzz('reject'); return; }
  const card = s?.scenes[id], c = chapters(blocks).find((x) => x.id === id);
  if (card) changeTogether(r.blocks, { cards: { [id]: undefined, [r.into]: joinCards({ id: r.into, card: s.scenes[r.into] }, { name: c ? chapterName(c) : r.title, card }, now()) } });
  else apply(r.blocks);
  // What was drawn beside its heading, or marked there, moves to the nearest line that has nothing of the kind.
  const from = blocks.findIndex((b) => b.id === id), near = [...r.blocks.slice(from), ...r.blocks.slice(0, from).reverse()];
  const move = <T extends { blockId: string; rev: number; updatedAt: string }>(list: readonly T[]): T[] => list.map((p) => {
    const to = p.blockId === id ? near.find((b) => !list.some((x) => x.blockId === b.id)) : undefined;
    return to ? { ...p, blockId: to.id, rev: p.rev + 1, updatedAt: now() } : p;
  });
  if (s && [...s.pins, ...s.bookmarks].some((p) => p.blockId === id)) updateScript({ pins: move(s.pins), bookmarks: move(s.bookmarks) });
  closeSheet();
  toast(r.title ? `Joined. The title “${r.title}” is gone; Undo brings it back.` : 'Joined with the chapter before.');
  platform().buzz('click');
}
/** A page for the front or the back of the book, put where such a page belongs, ready to write. */
export function addMatter(name: string): void {
  const m = MATTER.find((x) => x.name === name), s = app.getState().script;
  if (!m || !s) return;
  const blocks = editor.getBlocks(), before = placeFor(blocks, name), i = before ? blocks.findIndex((b) => b.id === before) : blocks.length;
  const fill = (t: string) => t.replace('{year}', now().slice(0, 4)).replace('{author}', s.titlePage.author?.trim() ?? '').trimEnd() + (/ $/.test(t) && !/\{/.test(t) ? ' ' : '');
  const lines: Block[] = m.start.map((t) => makeBlock('action', fill(t)));
  apply([...blocks.slice(0, i), makeBlock('scene', name), ...lines, ...blocks.slice(i)]);
  closeSheet();
  goToBlock(lines[0].id);
  editor.go(editor.peek().findIndex((b) => b.id === lines[0].id), lines[0].text.length);
  toast(`${name}: added where it belongs in a book.`);
  platform().buzz('confirm');
}

// ---------- a file brought in ----------
/** Reads a Word or text file as a book and shows what was found. `sure`: the writer said it is a book. */
async function show(file: PickedFile, sure: boolean): Promise<boolean> {
  const word = isZip(file.bytes), name = file.name.replace(/\.[^.]+$/, '').trim() || 'My book';
  if (file.bytes && !word) { if (sure) toast('A PDF does not say where its paragraphs end. Bring in the Word or text file of the book.'); return sure; }
  if (!word && !sure && !/\.(?:txt|md|markdown|text)$/i.test(file.name)) return false;
  const m = await import('../book/read');
  // A script this app wrote as a Word file comes back as that script.
  if (word && !sure && !m.proseDocx(file.bytes!)) return false;
  if (!word && !sure && !m.looksProse(file.text)) return false;
  const read = word ? m.readBookDocx(file.bytes!, name) : m.readBookText(file.text, name);
  useNovel.setState({ brought: { file, read } });
  openSheet('bookread');
  return true;
}
hooks.bookFile = (file) => show(file, false);
/** New script, a book: pick the file it is already in. */
export async function bringBook(): Promise<void> {
  let file: PickedFile | null;
  try { file = await platform().openFile(); } catch { toast('That file could not be read.'); return; }
  if (!file) return;
  if (!file.bytes && /\.docx?$/i.test(file.name)) { toast('Old Word files (.doc) cannot be read. Open it in Word and save it as .docx first.'); platform().buzz('reject'); return; }
  try { await show(file, true); } catch (e) { toast(e instanceof Error ? e.message : 'That file could not be read.'); platform().buzz('reject'); }
}
/** Makes the book the writer said yes to. */
export async function makeBrought(way: Way, title: string): Promise<void> {
  const b = useNovel.getState().brought;
  if (!b) return;
  const name = title.trim() || b.read.title || 'My book', s = newScript(name, way.blocks);
  s.format = 'book';
  s.titlePage = { ...emptyTitlePage(name), credit: '', author: b.read.author, contact: b.read.contact };
  useNovel.setState({ brought: null });
  await openMade(s);
  toast(`“${name}” is here, with ${way.chapters} ${way.chapters === 1 ? 'chapter' : 'chapters'}. The file itself was not changed.`);
  platform().buzz('confirm');
}

/** Curly quotes and dashes as typed follow the switch in Look, and the language of the open book. */
export function bootBook(): void {
  let was = '';
  const set = () => {
    const st = app.getState(), on = profileOf(st.script?.format).id === 'book' && st.settings.smart, lang = langOf(st.script?.book).id, key = `${on} ${lang}`;
    if (key !== was) { was = key; editor.smart = on ? { lang } : null; }
  };
  app.subscribe(set);
  set();
}
