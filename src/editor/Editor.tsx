// The writing view: mounts the editor core on the page and draws what sits beside the text
// (scene numbers, automatic (CONT'D), page breaks, the dual dialogue columns).
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Block, BlockType } from '../model/ast';
import type { PageLayout } from '../pagination/paginate';
import type { SceneRow } from '../model/rules';
import { editor } from '../ui/actions';
import { useApp } from '../ui/state';

const PLACEHOLDER: Partial<Record<BlockType, string>> = {
  scene: 'INT. PLACE - DAY', action: 'What we see.', character: 'NAME', paren: '(how)', dialogue: 'What they say.',
  transition: 'CUT TO:', shot: 'CLOSE ON', note: 'A note to yourself. Never printed.', section: 'Act or sequence', synopsis: 'What happens here.',
};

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

function decorate(root: HTMLElement, marks: HTMLElement, blocks: Block[], layout: PageLayout, scenes: SceneRow[], colors: Map<string, string>): void {
  const numbers = new Map(scenes.map((s) => [s.id, s.n]));
  const els = root.children;
  const n = Math.min(els.length, blocks.length);
  for (let i = 0; i < n; i++) {
    const b = blocks[i], el = els[i];
    if (el.getAttribute('data-id') !== b.id) continue; // the page is ahead of the model for a moment
    setAttr(el, 'data-n', b.type === 'scene' ? numbers.get(b.id) ?? null : null);
    setAttr(el, 'data-contd', b.type === 'character' && layout.contd.has(b.id) ? '1' : null);
    setAttr(el, 'data-ph', b.text ? null : PLACEHOLDER[b.type] ?? null);
    setAttr(el, 'data-omit', b.omitted ? '1' : null);
    setAttr(el, 'data-takes', b.takes?.length ? String(b.takes.length) : null);
  }
  layoutDual(root);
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
    const y = inside ? el.offsetTop + el.offsetHeight : el.offsetTop - 10;
    html += `<div class="pgmark${inside ? ' in' : ''}" style="top:${root.offsetTop + y}px"><span>${inside ? '↓ ' : ''}${label}</span></div>`;
  };
  for (const pg of layout.pages) {
    const first = pg.rows.find((r) => r.kind !== 'blank');
    const id = first ? (first.kind === 'dual' ? first.l?.blockId ?? first.r?.blockId : first.blockId) : null;
    if (id) mark(id, pg.n, layout.start.get(id) !== pg.n);
  }
  // Revision marks: a * in the right margin beside every line changed in a revision, in its colour.
  for (let i = 0; i < n; i++) {
    const b = blocks[i], el = els[i] as HTMLElement;
    if (!b.revisionSetId || el.getAttribute('data-id') !== b.id) continue;
    html += `<div class="revmark" style="top:${root.offsetTop + el.offsetTop}px;color:${colors.get(b.revisionSetId) ?? 'inherit'}">*</div>`;
  }
  if (marks.innerHTML !== html) marks.innerHTML = html;
}

export function Editor({ hidden }: { hidden: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const marksRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadToken = useApp((s) => s.loadToken);
  const layout = useApp((s) => s.layout);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const revisions = useApp((s) => s.script?.revisions);
  const fade = useApp((s) => s.settings.focusFade);
  const typewriter = useApp((s) => s.settings.typewriter);

  useLayoutEffect(() => {
    editor.mount(rootRef.current!);
    return () => editor.unmount();
  }, []);

  // A script was opened: put it on the page.
  useLayoutEffect(() => {
    const s = useApp.getState().script;
    if (s) { editor.load(s.blocks); scrollRef.current!.scrollTop = 0; }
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
    return () => { editor.revealer = () => {}; };
  }, [typewriter]);

  useEffect(() => { if (typewriter && !hidden) editor.revealer(); }, [caret, typewriter, hidden]);

  // Marks beside the text, after the page has been laid out.
  useEffect(() => {
    if (hidden || !layout) return;
    const run = () => decorate(rootRef.current!, marksRef.current!, editor.peek(), layout, scenes, new Map((revisions?.sets ?? []).map((r) => [r.id, r.color])));
    run();
    const ro = new ResizeObserver(run);
    ro.observe(rootRef.current!.parentElement!);
    return () => ro.disconnect();
  }, [layout, scenes, hidden, revisions]);

  // The line being written, for focus fade.
  useEffect(() => {
    const root = rootRef.current!;
    for (const el of root.querySelectorAll('.b.cur')) el.classList.remove('cur');
    root.children[caret.i]?.classList.add('cur');
  }, [caret.i, layout]);

  return (
    <div ref={scrollRef} className={`scroll${fade ? ' fade' : ''}`} style={hidden ? { display: 'none' } : undefined} data-testid="write-view">
      <div className="paper">
        <div ref={marksRef} className="marks" aria-hidden="true" />
        <div ref={rootRef} className="script" role="textbox" aria-multiline="true" aria-label="Script" data-testid="script" />
      </div>
    </div>
  );
}
