// The actions for comparing drafts, the breakdown, the format checker, notes and bookmarks, the
// word-processor and web exports, and reading a PDF. Builds on actions.ts (never the other way round).
import { addItem, breakdown, breakdownText } from '../features/breakdown';
import { takeBack } from '../features/compare';
import type { DraftChange } from '../features/compare';
import { goTo, setNoteKind } from '../features/notes';
import { blocksFromPdf, wordsOfPdf } from '../formats/pdfin';
import type { PdfReader } from '../formats/pdfin';
import { writeHtml, writeRtf } from '../formats/rich';
import { emptyTitlePage, newScript, now, uid } from '../model/ast';
import type { Block, Bookmark, Script } from '../model/ast';
import { isZip, platform } from '../platform';
import type { PickedFile } from '../platform';
import { apply, closeSheet, editor, goToBlock, hooks, loadPdfFonts, safeName, saveNow, scriptFromFile, setSceneMeta, toast, updateScript } from './actions';
import { profileOf } from '../model/formats';
import { app } from './state';

// ---------- reading a PDF ----------
/** A PDF into a script. pdf.js is big, so it is fetched only now (it is inside the app, not on the internet). */
export async function scriptFromPdf(file: PickedFile): Promise<Script> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  let pages;
  try { pages = await wordsOfPdf(pdfjs as unknown as PdfReader, file.bytes!); } catch { throw new Error('That PDF could not be opened.'); }
  const { blocks, title } = blocksFromPdf(pages);
  if (!blocks.length) throw new Error('No words could be read in that PDF. A scanned script is a picture of pages; it cannot be read.');
  const name = title ? title.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : file.name.replace(/\.[^.]+$/, '').trim() || 'Imported script';
  const s = newScript(name, blocks);
  s.titlePage = emptyTitlePage(name);
  return s;
}
hooks.pdfFile = scriptFromPdf;

// ---------- comparing drafts ----------
/** Lets the writer pick another draft from a file (Final Draft, Fountain or PDF) to compare with. */
export async function pickDraft(): Promise<{ name: string; blocks: Block[] } | null> {
  try {
    const file = await platform().openFile();
    if (!file) return null;
    const s = file.bytes ? (isZip(file.bytes) ? await hooks.docxFile(file) : await scriptFromPdf(file)) : scriptFromFile(file);
    return { name: file.name || s.title, blocks: s.blocks };
  } catch (e) { toast(e instanceof Error ? e.message : 'That file could not be read.'); return null; }
}
export function takeBackChange(old: readonly Block[], c: DraftChange): void {
  if (apply(takeBack(editor.getBlocks(), old, c))) platform().buzz('tick');
}

// ---------- the breakdown ----------
export function addSceneItem(sceneId: string, cat: string, name: string): void {
  const had = app.getState().script?.scenes[sceneId]?.items;
  const items = addItem(had, cat, name, uid());
  if (items !== had) setSceneMeta(sceneId, { items });
}
export function dropSceneItem(sceneId: string, itemId: string): void {
  const items = (app.getState().script?.scenes[sceneId]?.items ?? []).filter((x) => x.id !== itemId);
  setSceneMeta(sceneId, { items: items.length ? items : undefined });
}
export async function saveBreakdown(kind: 'text' | 'pdf'): Promise<void> {
  const s = app.getState().script;
  if (!s) return;
  const text = breakdownText(`${s.title}: breakdown`, breakdown(editor.getBlocks(), s.scenes, !!profileOf(s.format).letters));
  try {
    if (kind === 'text') { if ((await platform().saveFile(`${safeName(s.title)} breakdown.txt`, 'text/plain', text)) === 'saved') toast('Breakdown saved.'); return; }
    const { linesPdf } = await import('../formats/planpdf');
    const bytes = await linesPdf(`${s.title}: breakdown`, text.split('\n').slice(2), await loadPdfFonts(), s.paper);
    if ((await platform().saveBytes(`${safeName(s.title)} breakdown.pdf`, 'application/pdf', bytes)) === 'saved') toast('Breakdown saved as a PDF.');
  } catch (e) { console.error(e); toast('The breakdown could not be saved.'); }
}

// ---------- notes, bookmarks, go to ----------
export function fileNote(blockId: string, kind: string): void {
  const blocks = editor.getBlocks();
  const next = blocks.map((b) => (b.id === blockId && b.type === 'note' ? setNoteKind(b, kind) : b));
  if (next.some((b, i) => b !== blocks[i])) apply(next);
}
export function addBookmark(name: string): void {
  const st = app.getState();
  const b = editor.getBlocks()[Math.min(st.caret.i, editor.getBlocks().length - 1)];
  if (!st.script || !b) return;
  const mark: Bookmark = { id: uid(), blockId: b.id, name: name.trim() || b.text.trim().slice(0, 40) || 'Bookmark', rev: 1, updatedAt: now() };
  updateScript({ bookmarks: [...st.script.bookmarks, mark] });
  toast(st.script.format === 'book' ? 'Bookmark kept on this paragraph.' : 'Bookmark kept on the line you are on.');
}
export function dropBookmark(id: string): void {
  const s = app.getState().script;
  if (s) updateScript({ bookmarks: s.bookmarks.filter((m) => m.id !== id) });
}
export function goToPlace(query: string): boolean {
  const st = app.getState();
  const hit = goTo(editor.getBlocks(), st.layout, query, !!st.layout?.profile.letters);
  if (!hit) { toast(st.script?.format === 'book' ? 'There is no chapter with that number or title.' : 'There is no scene or page with that number.'); return false; }
  closeSheet();
  goToBlock(hit.blockId);
  toast(hit.what);
  return true;
}

// ---------- a word-processor file, a web page ----------
export async function exportRich(kind: 'rtf' | 'html'): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  const cur = { ...s, blocks: editor.getBlocks() };
  try {
    const r = kind === 'rtf'
      ? await platform().saveFile(`${safeName(s.title)}.rtf`, 'application/rtf', writeRtf(cur))
      : await platform().saveFile(`${safeName(s.title)}.html`, 'text/html', writeHtml(cur));
    if (r === 'saved') toast(kind === 'rtf' ? 'Word-processor file saved.' : 'Web page saved.');
    if (r !== 'cancelled') closeSheet();
  } catch (e) { console.error(e); toast('The file could not be saved.'); }
}
