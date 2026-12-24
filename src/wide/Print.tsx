// Printing on the PC: the pages, drawn for paper with the page view's own parts, handed to the
// system's print box. Nothing is made into a file on the way. Fetched when something is printed.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { creditOf } from '../model/ast';
import type { Script } from '../model/ast';
import { LAYOUT, LINES, PAPER, paginate } from '../pagination/paginate';
import { lookOf } from '../formats/printed';
import { frontPages } from '../features/front';
import { pageMargins } from '../features/print';
import { scenesFor } from '../model/formats';
import { FrontSheet, LINE, PX, PrintedPage } from '../ui/PageView';
import { PagePicture } from '../book/PagesView';
import { faceFor, layOut } from '../book/laid';
import type { Way } from '../book/store';
import { editor, saveNow, toast } from '../ui/actions';
import { app } from '../ui/state';
import './print.css';

/** Where a line of the PDF's title page stands, given in points from the top of the page to its letters' feet. */
const topOf = (pt: number) => (pt + 3) * (PX / 72) - LINE;
function TitleSheet({ s, w, h }: { s: Script; w: number; h: number }) {
  const t = s.titlePage, out: ReactNode[] = [];
  let y = 3.6 * 72;
  const line = (text: string, cls = '') => out.push(<div key={out.length} className={`r pr-mid${cls}`} style={{ top: topOf(y) }}>{text}</div>);
  line((t.title || s.title).toUpperCase(), ' bd ul');
  if (t.issue?.trim()) { y += 24; line(t.issue.trim()); }
  y += 48;
  if (creditOf(t)) { line(t.credit); y += 24; }
  for (const l of t.author.split('\n').filter(Boolean)) { line(l); y += 12; }
  if (t.source) { y += 24; for (const l of t.source.split('\n')) { line(l); y += 12; } }
  const foot = [...t.draft.split('\n'), ...t.contact.split('\n')].filter((l) => l.trim());
  foot.forEach((l, k) => out.push(<div key={`f${k}`} className="r" style={{ top: h - PX - LINE + 4 - (foot.length - 1 - k) * LINE, left: 1.5 * PX }}>{l}</div>));
  return <div className="sheet-page" style={{ width: w, height: h }} data-page="title">{out}</div>;
}

function scriptPages(s: Script): { w: number; h: number; pages: ReactNode[] } {
  const lay = paginate(s.blocks, { paper: s.paper, lock: s.lockedPages, format: s.format, set: s.pageSet, game: s.game }), P = lay.profile;
  const w = PAPER[s.paper].w * PX, h = Math.max(PAPER[s.paper].h * PX, 2 * PX + LINES[s.paper] * LINE), right = Math.min(LAYOUT.right, PAPER[s.paper].w - 1);
  const numbers = new Map(P.sceneNumbers ? scenesFor(s.blocks, P).map((x) => [x.id, x.n]) : []);
  // On paper every mark is black: the star is what says "changed", not its colour.
  const revs = new Map(s.blocks.filter((b) => b.revisionSetId).map((b) => [b.id, 'inherit']));
  const margins = pageMargins(s, lay, new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })), look = lookOf(lay.pages, s.blocks, P);
  const pages: ReactNode[] = [];
  if (s.titlePage.title || s.titlePage.author) pages.push(<TitleSheet s={s} w={w} h={h} />);
  for (const lines of frontPages(s)) pages.push(<FrontSheet lines={lines} w={w} h={h} />);
  lay.pages.forEach((p, k) => pages.push(<PrintedPage page={p} w={w} h={h} right={right} numbers={numbers} showNumber={k > 0} revs={revs} P={P} m={margins?.[k]} perPage={lay.perPage} look={look} />));
  return { w: PAPER[s.paper].w * PX, h: PAPER[s.paper].h * PX, pages };
}
async function bookPages(s: Script, way: Way): Promise<{ w: number; h: number; pages: ReactNode[] }> {
  const p = await layOut(s, way), face = faceFor(s, way), k = PX / 72;
  return { w: p.w * k, h: p.h * k, pages: p.sheets.map((x) => <PagePicture s={x} w={p.w} h={p.h} face={face} scale={k} />) };
}

let busy = false;
/** Opens the print box with every page of what is open. `way`: which pages of a book. */
export async function printPages(way: Way = 'typed'): Promise<void> {
  const open = app.getState().script;
  if (busy || !open) return;
  busy = true;
  const host = document.createElement('div'), size = document.createElement('style'), root = createRoot(host);
  host.className = 'print-root theme-print';
  host.setAttribute('aria-hidden', 'true');
  try {
    toast('Getting the pages ready to print…');
    await saveNow();
    const s = { ...(app.getState().script ?? open), blocks: editor.getBlocks() };
    const { w, h, pages } = s.format === 'book' ? await bookPages(s, way) : scriptPages(s);
    size.textContent = `@page { size: ${w / PX}in ${h / PX}in; margin: 0; }`;
    document.head.append(size);
    document.body.append(host);
    flushSync(() => root.render(<>{pages.map((p, k) => <div key={k} className="pr-page" style={{ width: w, height: h }}>{p}</div>)}</>));
    // The letters have to be read before the page is printed with them.
    const faces = new Set([...host.querySelectorAll<HTMLElement>('.sheet-page, .bk-in')].slice(0, 1).map((el) => getComputedStyle(el).fontFamily));
    await Promise.all([...faces].flatMap((f) => ['', 'bold ', 'italic ', 'italic bold '].map((l) => document.fonts.load(`${l}16px ${f}`).catch(() => []))));
    app.setState({ toast: null });
    // Answers when the print box is closed; a web view that answers sooner says so with `afterprint`.
    const done = new Promise<void>((r) => window.addEventListener('afterprint', () => r(), { once: true }));
    window.print();
    await Promise.race([done, new Promise((r) => window.setTimeout(r, 600000))]);
  } catch (e) {
    console.error(e);
    toast('The pages could not be printed. Save them as a PDF and print that.');
  } finally {
    root.unmount(); host.remove(); size.remove();
    busy = false;
  }
}
