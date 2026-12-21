// The page view: the script exactly as it will print, one sheet per page, straight from the page
// counting. Tap a line to go and write there.
import { useEffect, useRef, useState } from 'react';
import { LAYOUT, LINES, PAPER } from '../pagination/paginate';
import type { Cell, Page } from '../pagination/paginate';
import { TEXT_LEFT } from '../model/formats';
import type { Profile } from '../model/formats';
import { pageMargins } from '../features/print';
import type { PageMargin } from '../features/print';
import { goToBlock } from './actions';
import { useApp } from './state';

const PX = 96;            // pixels to the inch on screen
const LINE = 16;          // 6 lines to the inch

function Sheet({ page, w, h, right, numbers, showNumber, revs, P, m, perPage }: { page: Page; w: number; h: number; right: number; numbers: Map<string, string>; showNumber: boolean; revs: Map<string, string>; P: Profile; m?: PageMargin; perPage: number }) {
  const cell = (c: Cell | null | undefined, col: 0 | 1, y: number, key: string) =>
    c ? <div key={key} className="r" data-id={c.blockId} style={{ top: y, left: LAYOUT.dual[col][c.kind] * PX }}>{c.text}</div> : null;
  const seen = new Set<string>();
  return (
    <div className="sheet-page" style={{ width: w, height: h }} data-page={page.label}>
      {showNumber && <div className="num" style={{ top: 0.5 * PX, right: w - right * PX }}>{page.label}.</div>}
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
        const el = r.kind === 'more' ? (P.beside ? P.el.dialogue : P.el.character) : P.el[r.kind];
        const style: React.CSSProperties = { top: y };
        if (el.align === 'right') style.right = w - right * PX;
        else if (r.center || el.align === 'center') { style.left = TEXT_LEFT * PX; style.width = (right - TEXT_LEFT) * PX; style.textAlign = 'center'; }
        else style.left = el.left * PX;
        if (r.no) out.push(<div key={`n${k}`} className="r" style={{ top: y, left: TEXT_LEFT * PX }}>{r.no}.</div>);
        if (r.tag) out.push(<div key={`t${k}`} className="r" data-id={r.blockId ?? undefined} style={{ top: y, left: P.el.character.left * PX }}>{r.tag}</div>);
        out.push(<div key={k} className={`r ${r.kind}${el.bold ? ' bd' : ''}${el.underline ? ' ul' : ''}${el.italic ? ' it' : ''}`} data-id={r.blockId ?? undefined} style={style}>{r.text}</div>);
        return out;
      })}
    </div>
  );
}

export function PageView() {
  const layout = useApp((s) => s.layout);
  const scenes = useApp((s) => s.scenes);
  const blocks = useApp((s) => s.blocks);
  const sets = useApp((s) => s.script?.revisions.sets);
  const paper = useApp((s) => s.script?.paper ?? 'letter');
  const script = useApp((s) => s.script);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const w = PAPER[paper].w * PX;
  const h = Math.max(PAPER[paper].h * PX, 2 * PX + LINES[paper] * LINE);
  // The text ends an inch from the right edge.
  const right = Math.min(LAYOUT.right, PAPER[paper].w - 1);

  const ready = !!layout;
  useEffect(() => {
    // Nothing is drawn until the pages are counted, so there may be nothing to measure yet.
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, (el.clientWidth - 16) / w));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, ready]);

  if (!layout) return null;
  const P = layout.profile;
  const numbers = new Map(P.sceneNumbers ? scenes.map((s) => [s.id, s.n]) : []);
  const color = new Map((sets ?? []).map((r) => [r.id, r.color]));
  const revs = new Map(blocks.filter((b) => b.revisionSetId).map((b) => [b.id, color.get(b.revisionSetId!) ?? 'inherit']));
  const margins = script ? pageMargins({ ...script, blocks }, layout, new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })) : null;
  const onClick = (e: React.MouseEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) goToBlock(id);
  };
  return (
    <div ref={wrapRef} className="scroll" data-testid="page-view" onClick={onClick}>
      <div className="pages">
        {layout.pages.map((p, k) => (
          <div key={p.n} className="sheet-wrap" style={{ width: w * scale, height: h * scale }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0', width: w, height: h }}>
              <Sheet page={p} w={w} h={h} right={right} numbers={numbers} showNumber={k > 0} revs={revs} P={P} m={margins?.[k]} perPage={layout.perPage} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

