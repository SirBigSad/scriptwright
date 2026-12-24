// The files of a book. Each is made only when it is asked for; a long one says how far it is and can
// be stopped. What could not be drawn is counted and said.
import { closeSheet, editor, safeName, saveNow, toast } from '../ui/actions';
import { app } from '../ui/state';
import { langOf } from '../model/book';
import { getPictures } from '../store/db';
import { platform } from '../platform';
import { faceFor, layOut, lettersOf } from './laid';
import { useNovel } from './store';

export type BookFile = 'print' | 'typed' | 'word' | 'epub' | 'rtf' | 'html' | 'md' | 'txt';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const bookScript = () => { const s = app.getState().script; return s ? { ...s, blocks: editor.getBlocks() } : null; };
const SAID: Record<BookFile, string> = { print: 'PDF of the printed book saved', typed: 'Manuscript saved', word: 'Manuscript for Word saved', epub: 'E-book saved', rtf: 'Word-processor file saved', html: 'Web page saved', md: 'Markdown file saved', txt: 'Text file saved' };

/** A kept picture (a data address) as the bytes an e-book carries. */
export function coverBytes(data: string): { bytes: Uint8Array; type: 'image/jpeg' | 'image/png' } | null {
  const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return null;
  const raw = atob(m[2]), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { bytes, type: m[1] as 'image/jpeg' };
}

export async function exportBook(kind: BookFile): Promise<void> {
  if (useNovel.getState().job) return;
  const stop = new AbortController(), tell = (what: string) => (n: number, of: number) => useNovel.setState({ job: { what, n, of, stop: () => stop.abort() } });
  tell('')(0, 0);
  try {
    await saveNow();
    const s = bookScript();
    if (!s) return;
    const name = safeName(s.title), save = (end: string, type: string, bytes: Uint8Array) => platform().saveBytes(`${name}${end}`, type, bytes), text = (end: string, type: string, t: string) => platform().saveFile(`${name}${end}`, type, t);
    let r: 'saved' | 'shared' | 'cancelled' | string, more = '';
    if (kind === 'print' || kind === 'typed') {
      const pages = await layOut(s, kind, tell('Setting the pages'), stop.signal);
      if (!pages.sheets.length) throw new Error('empty');
      const { pagesPdf } = await import('./pdf');
      const bytes = await pagesPdf(pages, { type: await lettersOf(faceFor(s, kind)), info: { title: s.title, author: s.titlePage.author ?? '', lang: langOf(s.book).id }, tell: tell('Writing the file'), signal: stop.signal });
      r = await save(kind === 'print' ? ' inside pages.pdf' : ' manuscript.pdf', 'application/pdf', bytes);
      more = `: ${pages.sheets.length} ${pages.sheets.length === 1 ? 'page' : 'pages'}`;
      if (pages.odd) more += `. ${pages.odd} ${pages.odd === 1 ? 'letter has' : 'letters have'} no shape in these letters and ${pages.odd === 1 ? 'is' : 'are'} printed as “?”`;
    } else if (kind === 'word') {
      r = await save(' manuscript.docx', WORD, (await import('./word')).manuscriptDocx(s));
    } else if (kind === 'epub') {
      const id = s.book?.cover, pic = id ? (await getPictures([id])).get(id) : undefined, got = pic && coverBytes(pic.data);
      r = await save('.epub', 'application/epub+zip', (await import('./ebook')).epub(s, { cover: got ? { ...got, w: pic.w, h: pic.h } : null }));
      if (id && !got) more = ' without its cover: the picture is not on this device';
    } else {
      const m = await import('./plain');
      r = kind === 'rtf' ? await text(' manuscript.rtf', 'application/rtf', m.bookRtf(s)) : kind === 'html' ? await text('.html', 'text/html', m.bookHtml(s)) : kind === 'md' ? await text('.md', 'text/markdown', m.bookMarkdown(s)) : await text('.txt', 'text/plain', m.bookText(s));
    }
    if (r === 'cancelled') return;
    if (r === 'saved' || more.length > 20) toast(`${SAID[kind]}${more}.`);
    closeSheet(); platform().buzz('confirm');
  } catch (e) {
    if (stop.signal.aborted) toast('Stopped. No file was made.');
    else if ((e as Error).message === 'empty') toast('There is nothing in the book yet.');
    else { console.error(e); toast('The file could not be made. Your book is as it was.'); }
  } finally { useNovel.setState({ job: null }); }
}
