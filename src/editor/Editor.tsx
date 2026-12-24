// The writing view: mounts the editor core on the page and draws what sits beside the text
// (scene numbers, automatic (CONT'D), page breaks, the dual dialogue columns).
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Block, BlockType } from '../model/ast';
import type { PageLayout } from '../pagination/paginate';
import type { SceneRow } from '../model/rules';
import type { Profile } from '../model/formats';
import { profileOf, autoHeads, headJoin, headRest, isLyric, isPrinted, whoLine } from '../model/formats';
import { BALLOON, wordsIn } from '../model/comic';
import { hintFor } from '../model/hints';
import { depths, lineIds, lineNotes } from '../model/game';
import type { GameData } from '../model/game';
import { toSvg } from '../spen/ink';
import { editor, openSheet, sideOf } from '../ui/actions';
import { loadSketches } from '../ui/tools';
import { useApp } from '../ui/state';

// The hints for the printed kinds of line come from the script's format (model/formats.ts).
const PLACEHOLDER: Partial<Record<BlockType, string>> = { note: 'A note to yourself. Never printed.', synopsis: 'What happens here.' };

// Everything put into the marks' HTML is escaped: ids and colours come from files and from sync.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** A colour as it may stand in a style: a hex colour, or nothing. */
const safeColor = (c: string | undefined) => (c && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : 'inherit');

function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
  else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Lifts the right-hand speech of each dual dialogue beside the left one. */
function layoutDual(root: HTMLElement): void {
  const groups = new Map<string, { L: HTMLElement[]; R: HTMLElement[] }>();
  for (const el of root.querySelectorAll<HTMLElement>('.b[data-dg]')) {
    const g = el.getAttribute('data-dg')!;
    if (!groups.has(g)) groups.set(g, { L: [], R: [] });
    groups.get(g)![el.getAttribute('data-side') === 'R' ? 'R' : 'L'].push(el);
  }
  for (const el of root.querySelectorAll<HTMLElement>('.b[style]')) el.style.cssText = '';
  for (const { L, R } of groups.values()) {
    if (!L.length || !R.length) continue;
    const top = L[0].offsetTop;
    const lh = L[L.length - 1].offsetTop + L[L.length - 1].offsetHeight - top;
    const rTop = R[0].offsetTop;
    const rh = R[R.length - 1].offsetTop + R[R.length - 1].offsetHeight - rTop;
    // offsetTop already counts the cue's own space above it: keep that space while lifting.
    R[0].style.marginTop = `${top - rTop + (parseFloat(getComputedStyle(R[0]).marginTop) || 0)}px`;
    if (lh > rh) R[R.length - 1].style.marginBottom = `${lh - rh}px`;
  }
}

/** What a line on the page was last marked from. A line whose words and place are as they were is left alone: a long script has thousands. */
interface Marked { P: Profile; b: Block; num: string | null; no: string | null; head: string | undefined; contd: boolean; /** Game script: its notes and depth, as one text to compare. */ story: string }
const marked = new WeakMap<Element, Marked>();

function decorate(root: HTMLElement, marks: HTMLElement, blocks: Block[], layout: PageLayout, scenes: SceneRow[], colors: Map<string, string>, pins: Map<string, string>, game: GameData | undefined): void {
  const P = layout.profile;
  const numbers = new Map(P.sceneNumbers ? scenes.map((s) => [s.id, s.n]) : []);
  // Headings the format counts by itself (PAGE ONE, PANEL 2) are shown before whatever the writer adds.
  const heads = autoHeads(blocks, P, true, game);
  setAttr(root, 'data-fmt', P.id);
  root.classList.toggle('nodual', !P.dual);
  root.classList.toggle('namesbeside', P.id === 'comic' && P.beside);
  root.classList.toggle('plainheads', P.id === 'screenplay' && !P.el.scene.bold);
  const els = root.children;
  const n = Math.min(els.length, blocks.length);
  // A game script: what stands over and under a line, and how deep it is in the choices.
  const own = P.id === 'game', notes = own ? lineNotes(blocks, game) : null, deep = own ? depths(blocks, game) : null, live = own ? new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id)) : null;
  // Balloons are numbered down each comic page.
  let cue = 0;
  for (let i = 0; i < n; i++) {
    const b = blocks[i], el = els[i];
    if (b.type === 'scene') cue = 0;
    const no = P.number === 'scene' && b.type === 'character' && b.text.trim() ? String(++cue) : null;
    if (el.getAttribute('data-id') !== b.id) continue; // the page is ahead of the model for a moment
    const head = heads.get(b.id), num = b.type === 'scene' ? numbers.get(b.id) ?? null : null, contd = b.type === 'character' && layout.contd.has(b.id), was = marked.get(el);
    const note = notes?.get(b.id), step = deep?.get(b.id) ?? 0, link = own ? game?.lines[b.id] : undefined;
    const story = note || link ? `${step}|${note?.over ?? ''}|${note?.goes ?? ''}|${note?.under ?? ''}|${link?.to ?? ''}` : step ? `${step}` : '';
    // Who is in a sitcom's scene comes from the lines after it, so those headings are always looked at.
    if (was && was.b === b && was.P === P && was.head === head && was.no === no && was.num === num && was.contd === contd && was.story === story && !(P.who && b.type === 'scene')) continue;
    marked.set(el, { P, b, num, no, head, contd, story });
    setAttr(el, 'data-n', num);
    setAttr(el, 'data-contd', contd ? '1' : null);
    setAttr(el, 'data-pre', head ? (b.text.trim() || (own && (b.type === 'shot' || b.type === 'scene')) ? `${head}${P.prose ? '' : headJoin(head)}` : head) : null);
    setAttr(el, 'data-no', no && `${no}.`);
    // A comic page marked as a spread by the one word: its heading says PAGES already.
    setAttr(el, 'data-mark', head && b.text.trim() && !headRest(head, b.text) ? '1' : null);
    // A balloon that has grown long says so in the margin, once the writer has gone on to another line.
    const long = P.id === 'comic' && b.type === 'dialogue' && b.text.length > 60 ? wordsIn(b.text) : 0;
    setAttr(el, 'data-long', long > BALLOON ? `${long} words` : null);
    setAttr(el, 'data-ph', b.text || head ? null : (b.type === 'section' || isPrinted(P, b.type) ? P.el[b.type as 'scene'].hint : PLACEHOLDER[b.type]) || null);
    setAttr(el, 'data-who', b.type === 'scene' && P.who ? whoLine(P, blocks, i) || null : null);
    if (own) {
      setAttr(el, 'data-deep', b.type === 'shot' ? (step > 1 ? String(step - 1) : null) : step ? String(step) : null);
      // A go-to line's own words are written by the app before it, so what it waits for stands under it.
      const over = note?.over, go = b.type === 'transition';
      setAttr(el, 'data-over', (!go && over) || null);
      setAttr(el, 'data-under', [note?.goes && `→ ${note.goes[0].toUpperCase()}${note.goes.slice(1)}`, go && over, note?.under].filter(Boolean).join('\n') || null);
      const to = game?.lines[b.id]?.to;
      setAttr(el, 'data-gone', to && to !== 'end' && to !== 'join' && (b.type === 'shot' || b.type === 'transition') && !live!.has(to) ? '1' : null);
    } else if (was?.P.id === 'game') for (const a of ['data-deep', 'data-over', 'data-under', 'data-gone']) setAttr(el, a, null);
    setAttr(el, 'data-sung', isLyric(P, b) ? '1' : null);
    setAttr(el, 'data-omit', b.omitted ? '1' : null);
    setAttr(el, 'data-takes', b.takes?.length ? String(b.takes.length) : null);
  }
  if (P.dual) layoutDual(root);
  else for (const el of root.querySelectorAll<HTMLElement>('.b[style]')) el.style.cssText = '';
  // Page breaks: a line above the block that starts a page, or a small tag where a page begins inside one.
  let html = '';
  const at = new Map(blocks.map((b, i) => [b.id, i]));
  const done = new Set<number>();
  const mark = (id: string, page: number, inside: boolean) => {
    const i = at.get(id);
    const el = i === undefined ? null : (els[i] as HTMLElement | undefined);
    const label = layout.pages[page - 1]?.label;
    if (!el || page < 2 || !label || done.has(page)) return;
    done.add(page);
    // A line's offsetTop counts from the paper, as the marks do.
    const y = inside ? el.offsetTop + el.offsetHeight : el.offsetTop - 10;
    html += `<div class="pgmark${inside ? ' in' : ''}" style="top:${y}px"><span>${inside ? '↓ ' : ''}${esc(label)}</span></div>`;
  };
  // A book has no page breaks here: its pages are the printed ones, under Pages.
  if (!P.prose) for (const pg of layout.pages) {
    const first = pg.rows.find((r) => r.kind !== 'blank');
    const id = first ? (first.kind === 'dual' ? first.l?.blockId ?? first.r?.blockId : first.blockId) : null;
    if (id) mark(id, pg.n, layout.start.get(id) !== pg.n);
  }
  // Revision marks: a * in the right margin beside every line changed in a revision, in its colour.
  for (let i = 0; i < n; i++) {
    const b = blocks[i], el = els[i] as HTMLElement;
    if (!b.revisionSetId || el.getAttribute('data-id') !== b.id) continue;
    html += `<div class="revmark" style="top:${el.offsetTop}px;color:${safeColor(colors.get(b.revisionSetId))}">*</div>`;
  }
  // Line ids, small, in the left margin, when the writer wants to see them (Look).
  if (own && P.ids) {
    const ids = lineIds(blocks, game);
    for (let i = 0; i < n; i++) { const id = ids.get(blocks[i].id), el = els[i] as HTMLElement; if (id && el.getAttribute('data-id') === blocks[i].id) html += `<div class="lineid" style="top:${el.offsetTop + (blocks[i].type === 'shot' && el.hasAttribute('data-deep') ? parseFloat(getComputedStyle(el).paddingTop) : 0)}px">${id}</div>`; }
  }
  // Margin ink: a small picture of the hand-drawn note beside its line. Tap it to open the drawing.
  for (let i = 0; i < n && pins.size; i++) {
    const svg = pins.get(blocks[i].id), el = els[i] as HTMLElement;
    if (svg === undefined || el.getAttribute('data-id') !== blocks[i].id) continue;
    html += `<button class="pinmark" data-pin="${esc(blocks[i].id)}" aria-label="Open the margin note" style="top:${el.offsetTop}px">${svg}</button>`;
  }
  if (marks.innerHTML !== html) marks.innerHTML = html;
}

/** `zoom` is the PC workspace's page zoom: 1 is the usual size. A phone leaves it out. */
export function Editor({ hidden, zoom }: { hidden: boolean; zoom?: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const marksRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadToken = useApp((s) => s.loadToken);
  const layout = useApp((s) => s.layout);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const revisions = useApp((s) => s.script?.revisions);
  const pins = useApp((s) => s.script?.pins);
  const sketches = useApp((s) => s.sketches);
  const reading = useApp((s) => s.reading);
  const pinIds = (pins ?? []).map((p) => p.sketchId).join(',');
  useEffect(() => { void loadSketches(pinIds.split(',')); }, [pinIds]);
  // Block id → its margin note as a small picture ("" until the drawing has been read from the device).
  const pinPics = useMemo(() => new Map((pins ?? []).map((p) => {
    const sk = sketches[p.sketchId];
    return [p.blockId, sk ? toSvg(sk, 'currentColor') : ''];
  })), [pins, sketches]);
  // The table read: mark the line being read and keep it in view.
  useEffect(() => {
    const root = rootRef.current!;
    for (const el of root.querySelectorAll('.b.reading')) el.classList.remove('reading');
    if (!reading) return;
    const el = root.querySelector<HTMLElement>(`.b[data-id="${reading}"]`);
    if (el) { el.classList.add('reading'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }, [reading, layout]);
  const fade = useApp((s) => s.settings.focusFade);
  const typewriter = useApp((s) => s.settings.typewriter);
  const textSize = useApp((s) => s.settings.textSize), book = useApp((s) => s.script?.format === 'book'), lang = useApp((s) => (s.script?.format === 'book' ? s.script.book?.lang ?? 'en-US' : undefined));

  useLayoutEffect(() => {
    editor.mount(rootRef.current!);
    return () => editor.unmount();
  }, []);

  // A script was opened: put it on the page.
  useLayoutEffect(() => {
    const s = useApp.getState().script;
    if (s) { editor.profile = profileOf(s.format, s.pageSet); editor.load(s.blocks, sideOf(s)); scrollRef.current!.scrollTop = 0; }
  }, [loadToken]);

  // Keep the caret in sight: above the pill, or held at one height in typewriter mode.
  useEffect(() => {
    editor.revealer = (jump) => {
      const sc = scrollRef.current, r = editor.caretRect();
      if (!sc || !r) return;
      const box = sc.getBoundingClientRect();
      if (typewriter) {
        const want = box.top + box.height * 0.42;
        sc.scrollBy({ top: r.top - want, behavior: jump ? 'auto' : 'smooth' });
        return;
      }
      const low = box.bottom - 130, high = box.top + 40;
      if (r.bottom > low) sc.scrollBy({ top: r.bottom - low, behavior: jump ? 'auto' : 'smooth' });
      else if (r.top < high) sc.scrollBy({ top: r.top - high, behavior: jump ? 'auto' : 'smooth' });
    };
    // Lines that change place under the page: what was being looked at stays where it was on the screen.
    editor.holder = () => {
      const sc = scrollRef.current, root = rootRef.current;
      if (!sc?.offsetParent || !root) return null;
      const box = sc.getBoundingClientRect(), seen = (el: Element | null | undefined) => { const r = el?.getBoundingClientRect(); return !!r && r.bottom > box.top + 8 && r.top < box.bottom - 40; };
      const at = root.children[editor.caret().i], el = seen(at) ? at : [...root.children].find(seen), id = el?.getAttribute('data-id'), top = el?.getBoundingClientRect().top ?? 0;
      return () => {
        const now = id ? root.querySelector(`:scope > [data-id="${CSS.escape(id)}"]`) : null;
        if (now) sc.scrollTop += now.getBoundingClientRect().top - top;
        // It is gone: what took its place is looked at instead.
        else editor.revealer(true);
      };
    };
    return () => { editor.revealer = () => {}; editor.holder = () => null; };
  }, [typewriter]);

  useEffect(() => { if (typewriter && !hidden) editor.revealer(); }, [caret, typewriter, hidden]);

  // Marks beside the text, after the page has been laid out.
  useEffect(() => {
    if (hidden || !layout) return;
    const run = () => decorate(rootRef.current!, marksRef.current!, editor.peek(), layout, scenes, new Map((revisions?.sets ?? []).map((r) => [r.id, r.color])), pinPics, useApp.getState().script?.game);
    run();
    // The observer always calls once as it starts, at the size just worked with: that call has nothing to do.
    const box = rootRef.current!.parentElement!, size = () => `${box.offsetWidth}x${box.offsetHeight}`;
    let was: string | null = size();
    const ro = new ResizeObserver(() => { const same = was === size(); was = null; if (!same) run(); });
    ro.observe(box);
    return () => ro.disconnect();
  }, [layout, scenes, hidden, revisions, pinPics, zoom]);

  // The line being written, for focus fade; while it is empty it can say what belongs there.
  const hints = useApp((s) => s.settings.hints);
  useEffect(() => {
    const root = rootRef.current!;
    for (const el of root.querySelectorAll('.b[data-tip]')) el.removeAttribute('data-tip');
    const at = root.children[caret.i], b = editor.peek()[caret.i];
    if (hints && layout && at && b && !b.text && at.getAttribute('data-id') === b.id) { const tip = hintFor(layout.profile, editor.peek(), caret.i); if (tip) at.setAttribute('data-tip', tip); }
    for (const el of root.querySelectorAll('.b.cur')) el.classList.remove('cur');
    root.children[caret.i]?.classList.add('cur');
  }, [caret.i, layout, hints]);

  return (
    <div ref={scrollRef} className={`scroll${fade ? ' fade' : ''}`} style={hidden ? { display: 'none' } : undefined} data-testid="write-view">
      <div className={`paper${book ? ' prose' : ''}`} style={zoom && zoom !== 1 ? { '--ts': String((textSize / 100) * zoom) } as React.CSSProperties : undefined}>
        <div ref={marksRef} className="marks" onClick={(e) => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-pin]')?.dataset.pin; if (id) openSheet('ink', `pin|${id}`); }} />
        <div ref={rootRef} className="script" role="textbox" aria-multiline="true" aria-label={book ? 'Book' : 'Script'} lang={lang} spellCheck data-testid="script" />
      </div>
    </div>
  );
}
