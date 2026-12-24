// The page view: the script exactly as it will print, one sheet per page, straight from the page
// counting. Tap a line to go and write there.
import { Fragment, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LAYOUT, LINES, PAPER, rowEl } from '../pagination/paginate';
import type { Cell, Page } from '../pagination/paginate';
import { TEXT_LEFT, numberLeft } from '../model/formats';
import type { Profile } from '../model/formats';
import { lookOf } from '../formats/printed';
import { pageMargins } from '../features/print';
import type { PageMargin } from '../features/print';
import { frontPages } from '../features/front';
import type { FrontLine } from '../features/front';
import { goToBlock, openSheet } from './actions';
import { useApp } from './state';
import { PAGE_GAP, spreadOf } from '../wide/layout';
import type { Spread } from '../wide/layout';

export const PX = 96;            // pixels to the inch on screen
export const LINE = 16;          // 6 lines to the inch

/** A line with the writer's bold, italic and underline, and the entrances and exits the app underlines. Every letter keeps its own column. */
function dressed(text: string, look: readonly number[] | undefined, under: readonly [number, number][] = []): ReactNode {
  if (!look && !under.length) return text;
  const chars = [...text], st = chars.map((_, k) => (look?.[k] ?? 0) | (under.some(([a, z]) => k >= a && k < z) ? 4 : 0)), out: ReactNode[] = [];
  for (let a = 0; a < chars.length;) {
    let z = a + 1;
    while (z < chars.length && st[z] === st[a]) z++;
    const t = chars.slice(a, z).join(''), v = st[a], it = v & 2 ? <i>{t}</i> : t, bd = v & 1 ? <b>{it}</b> : it;
    out.push(v ? <Fragment key={a}>{v & 4 ? <u>{bd}</u> : bd}</Fragment> : t);
    a = z;
  }
  return out;
}

/** One printed page. The guide draws its picture of a page with the same thing. */
export function PrintedPage({ page, w, h, right, numbers, showNumber, revs, P, m, perPage, look }: { page: Page; w: number; h: number; right: number; numbers: Map<string, string>; showNumber: boolean; revs: Map<string, string>; P: Profile; m?: PageMargin; perPage: number; /** Bold, italic and underline of the lines that have any. */ look?: ReadonlyMap<object, readonly number[]> }) {
  const cell = (c: Cell | null | undefined, col: 0 | 1, y: number, key: string) =>
    c ? <div key={key} className="r" data-id={c.blockId} style={{ top: y, left: LAYOUT.dual[col][c.kind] * PX }}>{dressed(c.text, look?.get(c))}</div> : null;
  const seen = new Set<string>();
  return (
    <div className="sheet-page" style={{ width: w, height: h }} data-page={page.label}>
      {(showNumber || page.no) && <div className="num" style={{ top: 0.5 * PX, right: w - right * PX }}>{page.no ?? page.label}.</div>}
      {/* Header, footer and CONTINUED sit in the margins, where the PDF puts them. */}
      {m?.header && <div className="r margin-line" data-margin="header" style={{ top: 0.5 * PX - LINE, left: TEXT_LEFT * PX }}>{m.header}</div>}
      {m?.top && <div className="r margin-line" data-margin="top" style={{ top: PX - 2 * LINE, left: TEXT_LEFT * PX }}>CONTINUED:</div>}
      {m?.bottom && <div className="r margin-line" data-margin="bottom" style={{ top: PX + (perPage + 1) * LINE, right: w - right * PX }}>(CONTINUED)</div>}
      {m?.footer && <div className="r margin-line" data-margin="footer" style={{ top: h - 0.5 * PX - LINE, left: TEXT_LEFT * PX }}>{m.footer}</div>}
      {page.rows.map((r, k) => {
        const y = PX + k * LINE;
        if (r.kind === 'blank') return null;
        const id = r.kind === 'dual' ? [r.l?.blockId, r.r?.blockId].find((x) => x && revs.has(x)) : r.blockId;
        const star = id && revs.has(id) ? <div key={`s${k}`} className="num star" style={{ top: y, left: (right + 0.25) * PX, color: revs.get(id) }}>*</div> : null;
        if (r.kind === 'dual') return [cell(r.l, 0, y, `l${k}`), cell(r.r, 1, y, `r${k}`), star];
        const out = [star];
        if (r.kind === 'scene' && r.blockId && !seen.has(r.blockId)) {
          seen.add(r.blockId);
          const n = numbers.get(r.blockId);
          if (n) out.push(<div key={`a${k}`} className="num" style={{ top: y, left: 0.75 * PX }}>{n}</div>, <div key={`b${k}`} className="num" style={{ top: y, left: (right + 0.1) * PX }}>{n}</div>);
        }
        // Every line is placed by the format's profile, the same figures the page counting used.
        const el = rowEl(P, r);
        const style: React.CSSProperties = { top: y };
        if (el.align === 'right') style.right = w - right * PX;
        else if (r.center || el.align === 'center') { style.left = TEXT_LEFT * PX; style.width = (right - TEXT_LEFT) * PX; style.textAlign = 'center'; }
        else style.left = el.left * PX;
        if (r.no) out.push(<div key={`n${k}`} className="r" style={{ top: y, left: numberLeft(P, r.no) * PX }}>{r.no}.</div>);
        if (r.mark) out.push(<div key={`m${k}`} className="r idmark" style={{ top: y, left: 0.45 * PX }}>{r.mark}</div>);
        if (r.tag) out.push(<div key={`t${k}`} className="r" data-id={r.blockId ?? undefined} style={{ top: y, left: P.el.character.left * PX }}>{r.tag}</div>);
        out.push(<div key={k} className={`r ${r.kind}${el.bold ? ' bd' : ''}${el.underline ? ' ul' : ''}${el.italic ? ' it' : ''}`} data-id={r.blockId ?? undefined} style={style}>{dressed(r.text, look?.get(r), r.under)}</div>);
        return out;
      })}
    </div>
  );
}

/** The page after a play's title page: cast, place and time. It has no number and is not counted. */
export function FrontSheet({ lines, w, h }: { lines: (FrontLine | null)[]; w: number; h: number }) {
  return (
    <div className="sheet-page" style={{ width: w, height: h }} data-page="front">
      {lines.map((l, k) => l && [l, ...(l.and ? [l.and] : [])].map((x, j) => <div key={`${k}-${j}`} className={`r${x.head ? ' ul' : ''}`} style={{ top: PX + k * LINE, left: x.left * PX }}>{x.text}</div>))}
    </div>
  );
}

/** What the PC workspace asks of the page view. A phone gives nothing and gets one page across, fitted to the screen. */
export interface PageWide {
  /** In percent; 0 fits the pages to the room there is. */
  zoom: number;
  spread: Spread;
  /** The line the caret is in: its place is kept in view. */
  follow: string | null;
  /** Draw only the pages near what is seen: for the split view, where the pages change while someone types. */
  near?: boolean;
  /** Told how the pages stand, for the zoom control. */
  onFit?: (percent: number, cols: number) => void;
}

export function PageView({ wide }: { wide?: PageWide } = {}) {
  const now = useApp((s) => s.layout);
  const later = useDeferredValue(now);
  // Beside the writing, the pages may lag a moment so that typing never waits for them.
  const layout = wide?.near ? later : now;
  const scenes = useApp((s) => s.scenes);
  const blocks = useApp((s) => s.blocks);
  const sets = useApp((s) => s.script?.revisions.sets);
  const paper = useApp((s) => s.script?.paper ?? 'letter');
  const script = useApp((s) => s.script);
  const look = useMemo(() => (layout ? lookOf(layout.pages, blocks, layout.profile) : undefined), [layout, blocks]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const w = PAPER[paper].w * PX;
  const h = Math.max(PAPER[paper].h * PX, 2 * PX + LINES[paper] * LINE);
  // The text ends an inch from the right edge.
  const right = Math.min(LAYOUT.right, PAPER[paper].w - 1);

  const ready = !!layout, count = layout?.pages.length ?? 1;
  const zoom = wide?.zoom, spread = wide?.spread;
  const [cols, setCols] = useState(1);
  const [seen, setSeen] = useState<[number, number]>([0, 3]);
  useEffect(() => {
    // Nothing is drawn until the pages are counted, so there may be nothing to measure yet.
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      if (zoom === undefined || !spread) { setScale(Math.min(1, (el.clientWidth - 16) / w)); return; }
      const r = spreadOf(el.clientWidth, w, zoom, spread, count);
      setScale(r.scale); setCols(r.cols);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, ready, zoom, spread, count]);

  // The same words stay in the middle when the pages change size.
  const was = useRef({ scale, cols });
  const onFit = wide?.onFit;
  useLayoutEffect(() => {
    const el = wrapRef.current, old = was.current;
    was.current = { scale, cols };
    onFit?.(Math.round(scale * 100), cols);
    if (!el || (old.scale === scale && old.cols === cols) || !wide) return;
    const k = (scale / old.scale) * (old.cols / cols);
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * k - el.clientHeight / 2;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of size moves the pages
  }, [scale, cols, ready]);

  // Which pages are near enough to be drawn.
  const near = !!wide?.near;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !near) return;
    const look = () => {
      const row = h * scale + PAGE_GAP, a = Math.max(0, Math.floor(el.scrollTop / row) - 1) * cols, b = (Math.ceil((el.scrollTop + el.clientHeight) / row) + 1) * cols;
      setSeen((s) => (s[0] === a && s[1] === b ? s : [a, b]));
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', look); ro.disconnect(); };
  }, [near, h, scale, cols, ready]);

  // Follows the caret: scrolls only when its line is out of sight.
  const follow = wide?.follow ?? null;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !follow || !layout) return;
    const p = layout.pages.findIndex((x) => x.rows.some((r) => r.blockId === follow || r.l?.blockId === follow || r.r?.blockId === follow));
    const sheet = el.querySelectorAll<HTMLElement>('.sheet-wrap')[p];
    if (!sheet) return;
    const k = layout.pages[p].rows.findIndex((r) => r.blockId === follow || r.l?.blockId === follow || r.r?.blockId === follow);
    const box = el.getBoundingClientRect(), y = sheet.getBoundingClientRect().top + (PX + k * LINE) * scale - box.top;
    if (y < 30 || y > box.height - 60) el.scrollTo({ top: el.scrollTop + y - box.height * 0.3 });
  }, [follow, layout, scale, cols]);

  if (!layout) return null;
  const P = layout.profile;
  const numbers = new Map(P.sceneNumbers ? scenes.map((s) => [s.id, s.n]) : []);
  const color = new Map((sets ?? []).map((r) => [r.id, r.color]));
  const revs = new Map(blocks.filter((b) => b.revisionSetId).map((b) => [b.id, color.get(b.revisionSetId!) ?? 'inherit']));
  const margins = script ? pageMargins({ ...script, blocks }, layout, new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : null;
  // Not in the split view, whose pages are counted by where they stand.
  const front = script && !near ? frontPages({ ...script, blocks }) : [];
  const onClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-page="front"]')) { openSheet('front'); return; }
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) goToBlock(id);
  };
  return (
    <div ref={wrapRef} className="scroll" data-testid="page-view" onClick={onClick}>
      <div className={`pages${cols > 1 ? ' pair' : ''}`}>
        {front.map((lines, k) => (
          <div key={`f${k}`} className="front-wrap" style={{ width: w * scale, height: h * scale }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0', width: w, height: h }}><FrontSheet lines={lines} w={w} h={h} /></div>
          </div>
        ))}
        {layout.pages.map((p, k) => (
          <div key={p.n} className="sheet-wrap" style={{ width: w * scale, height: h * scale }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0', width: w, height: h }}>
              {near && (k < seen[0] || k >= seen[1]) ? <div className="sheet-page" style={{ width: w, height: h }} /> : <PrintedPage page={p} w={w} h={h} right={right} numbers={numbers} showNumber={k > 0} revs={revs} P={P} m={margins?.[k]} perPage={layout.perPage} look={look} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

