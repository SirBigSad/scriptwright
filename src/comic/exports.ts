// The comic's own files: the letterer's script, the rough book on paper, and the artist's pack. The
// makers of them are fetched only when one is asked for.
import { create } from 'zustand';
import { closeSheet, editor, loadPdfFonts, safeName, saveNow, toast } from '../ui/actions';
import { app } from '../ui/state';
import { getPictures, getSketches } from '../store/db';
import { platform } from '../platform';
import type { BookKind, BookOptions } from './bookpdf';

export interface Job { n: number; of: number; stop: () => void }
export const useJob = create<{ job: Job | null }>(() => ({ job: null }));
const script = () => { const s = app.getState().script; return s ? { ...s, blocks: editor.getBlocks() } : null; };

export async function exportLetters(kind: 'docx' | 'rtf'): Promise<void> {
  await saveNow();
  const s = script();
  if (!s) return;
  try {
    const { letteringDocx, letteringRtf } = await import('../formats/letterer'), name = `${safeName(s.title)} lettering script.${kind}`;
    const r = kind === 'docx' ? await platform().saveBytes(name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', letteringDocx(s)) : await platform().saveFile(name, 'application/rtf', letteringRtf(s));
    if (r === 'saved') toast('Lettering script saved.');
    if (r !== 'cancelled') { closeSheet(); platform().buzz('confirm'); }
  } catch (e) { console.error(e); toast('The lettering script could not be made.'); }
}

let letters: Promise<Uint8Array> | null = null;
function letterFont(): Promise<Uint8Array> {
  letters ??= fetch(`${import.meta.env.BASE_URL}fonts/Inter.ttf`).then(async (r) => { if (!r.ok) throw new Error('font'); return new Uint8Array(await r.arrayBuffer()); });
  letters.catch(() => { letters = null; });
  return letters;
}
const FILE: Record<BookKind, string> = { single: 'rough book', facing: 'rough book, facing pages', sheet: 'book in small', pack: "artist's pack" };
export async function exportBook(opts: BookOptions): Promise<void> {
  if (useJob.getState().job) return;
  const stop = new AbortController();
  useJob.setState({ job: { n: 0, of: 0, stop: () => stop.abort() } });
  try {
    await saveNow();
    const s = script();
    if (!s) return;
    const { bookPdf } = await import('./bookpdf');
    const r = await bookPdf(s, {
      fonts: await loadPdfFonts(), letters: await letterFont(), sketches: getSketches, signal: stop.signal,
      picture: async (id, small) => { const p = (await getPictures([id])).get(id); return p ? (small ? p.small ?? p.data : p.data) : null; },
      tell: (n, of) => useJob.setState({ job: { n, of, stop: () => stop.abort() } }),
    }, opts);
    const done = await platform().saveBytes(`${safeName(s.title)} ${FILE[opts.kind]}.pdf`, 'application/pdf', r.bytes);
    if (done === 'cancelled') return;
    const said = [`PDF saved: ${r.sheets} ${r.sheets === 1 ? 'sheet' : 'sheets'}.`, r.odd ? `${r.odd} ${r.odd === 1 ? 'letter has' : 'letters have'} no shape in the app’s font and ${r.odd === 1 ? 'is' : 'are'} printed as “?”.` : '', r.away ? `${r.away} ${r.away === 1 ? 'picture is' : 'pictures are'} not on this device; the rough is there instead.` : '', r.early ? 'What you wrote above page one is not in it: it belongs to no page yet.' : ''].filter(Boolean).join(' ');
    if (done === 'saved' || r.odd || r.away || r.early) toast(said);
    closeSheet(); platform().buzz('confirm');
  } catch (e) {
    if (stop.signal.aborted) toast('Stopped. No file was made.');
    else if ((e as Error).message === 'empty') toast('There is no page to print yet.');
    else { console.error(e); toast('The PDF could not be made.'); }
  } finally { useJob.setState({ job: null }); }
}
