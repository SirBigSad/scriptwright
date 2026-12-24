// The thumb-zone pill: switch the element you are writing, dual dialogue, undo, redo, a quick note.
// Above it, suggestions for names, places and times. Its buttons never take the caret from the page.
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isLyric, profileOf, suggestFor } from '../model/formats';
import { sceneOf } from '../model/rules';
import { addNote, dual, editor, openSheet, redo, setElement, sing, undo } from '../ui/actions';
import { IconBranch, IconDual, IconInk, IconMore, IconNote, IconRedo, IconTakes, IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import { markWords } from '../ui/book';
import { platform } from '../platform';

const StoryBar = lazy(() => import('../game/StoryBar'));

// The seven kinds of line, in the order of Ctrl+1 to Ctrl+7. What each is called comes from the script's format.
const ELEMENTS: ('scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot')[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'];

/** Keeps the keyboard up: the press never moves focus off the page. */
const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

/** Where the suggestions stand on a PC: just under the caret, or above it near the foot of the window. */
function useCaretSpot(on: boolean, caret: { i: number; o: number }, count: number): React.CSSProperties | undefined {
  const [at, setAt] = useState<React.CSSProperties | undefined>(undefined);
  useLayoutEffect(() => {
    if (!on) return;
    const place = () => {
      const r = editor.caretRect(), line = editor.el(caret.i)?.getBoundingClientRect();
      if (!r || !line) return;
      const tall = Math.min(count, 8) * 32 + 10, below = r.bottom + 6 + tall < window.innerHeight - 40;
      setAt({ left: Math.max(8, Math.min(r.left - 12, window.innerWidth - 300)), ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [on, caret, count]);
  return on ? at : undefined;
}

interface Tool { key: string; name: string; title: string; icon?: React.ReactNode; label?: string; on?: boolean; off?: boolean; run: () => void; el?: string }
/**
 * How many of the toolbar's buttons fit on one row; the rest go under More. Every button is drawn
 * once out of sight to be measured, and measured again only when its words or the text size change.
 */
function useRoom(ref: React.RefObject<HTMLDivElement | null>, wide: boolean, sign: string): number {
  const [fit, setFit] = useState<{ sign: string; widths: number[]; room: number } | null>(null);
  const measuring = wide && fit?.sign !== sign;
  useLayoutEffect(() => {
    const el = ref.current?.parentElement;
    if (!wide || !el) return;
    const room = () => el.clientWidth - 24;
    if (measuring) setFit({ sign, widths: [...ref.current!.querySelectorAll<HTMLElement>('[data-tool]')].map((b) => b.offsetWidth), room: room() });
    const ro = new ResizeObserver(() => { const r = room(); setFit((f) => (f && f.room !== r ? { ...f, room: r } : f)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [wide, measuring, sign, ref]);
  if (!wide || !fit || measuring) return Infinity;
  const RULE = 13, MORE = 40;
  let used = RULE;
  if (fit.widths.reduce((a, w) => a + w, used) <= fit.room) return Infinity;
  used += MORE;
  let n = 0;
  while (n < fit.widths.length && used + fit.widths[n] <= fit.room) used += fit.widths[n++];
  return n;
}

/** On a PC (`wide`) the pill is a toolbar above the page and the suggestions stand at the caret. */
export function Pill({ wide = false }: { wide?: boolean }) {
  const blocks = useApp((s) => s.blocks);
  const caret = useApp((s) => s.caret);
  const scenes = useApp((s) => s.scenes);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const format = useApp((s) => s.script?.format);
  const P = profileOf(format);
  const cur = blocks[Math.min(caret.i, blocks.length - 1)];
  const type = cur?.type;
  const isDual = !!cur?.dualGroup;
  const pillRef = useRef<HTMLDivElement>(null);

  const offers = useMemo(() => (cur ? suggestFor(profileOf(format), blocks, Math.min(caret.i, blocks.length - 1)) : []).slice(0, 8), [blocks, caret.i, cur, format]);

  // On a PC, Escape puts the suggestions away until the line changes.
  const line = `${cur?.id}|${cur?.text}`;
  const [away, setAway] = useState('');
  const shown = offers.length > 0 && !(wide && away === line);
  const spot = useCaretSpot(wide && shown, caret, offers.length);
  useEffect(() => {
    if (!wide || !shown) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && editor.hasFocus()) { e.preventDefault(); setAway(line); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [wide, shown, line]);

  const ts = useApp((s) => s.settings.textSize);
  const sung = isLyric(P, cur);
  const tools: (Tool | null)[] = [
    ...ELEMENTS.map((t, k): Tool => ({ key: t, el: t, name: P.el[t].name, title: `${P.el[t].name} (Ctrl+${k + 1})`, label: P.el[t].short, on: type === t, run: () => setElement(t) })),
    ...(P.dual ? [{ key: 'dual', name: 'Dual dialogue', title: 'Dual dialogue (Ctrl+Shift+D)', icon: <IconDual />, on: isDual, run: dual }] : []),
    ...(P.lyric ? [{ key: 'lyric', name: 'A sung line', title: 'A sung line: in a speech, this line is part of a song', label: P.lyric.short, on: sung, run: sing }] : []),
    null,
    ...(P.prose ? [{ key: 'italic', name: 'Italic', title: 'Italic (Ctrl+I)', label: 'I', run: () => markWords('*') }, { key: 'bold', name: 'Bold', title: 'Bold (Ctrl+B)', label: 'B', run: () => markWords('**') }] : []),
    { key: 'undo', name: 'Undo', title: 'Undo (Ctrl+Z)', icon: <IconUndo />, off: !canUndo, run: undo },
    { key: 'redo', name: 'Redo', title: 'Redo (Ctrl+Y)', icon: <IconRedo />, off: !canRedo, run: redo },
    ...(P.id === 'game' ? [{ key: 'story-line', name: 'This line in the story', title: 'This line in the story: when it is there, what it changes, where it leads (Alt+L)', icon: <IconBranch />, run: () => { if (cur) openSheet('line', cur.id); } }] : []),
    { key: 'note', name: 'Add a note', title: wide ? `Add a note under this ${P.prose ? 'paragraph' : 'line'} (Ctrl+M)` : 'Add a note', icon: <IconNote />, run: addNote },
    { key: 'takes', name: 'Takes', title: P.prose ? 'Takes: other versions of this paragraph or chapter' : 'Takes: other versions of this line or scene', icon: <IconTakes />, run: () => openSheet('takes', scenes[sceneOf(scenes, caret.i)]?.id ?? null) },
    { key: 'ink', name: 'Ink', title: `Ink: a hand-drawn note on this ${P.prose ? 'paragraph' : 'line'}`, icon: <IconInk />, run: () => { if (cur) openSheet('ink', `pin|${cur.id}`); } },
  ];
  const real = tools.filter((t): t is Tool => !!t);
  const room = useRoom(pillRef, wide, `${P.id} ${ts}`);
  const [more, setMore] = useState(false);
  const rest = real.slice(room), inRow = (t: Tool) => real.indexOf(t) < room;
  useEffect(() => {
    if (!more) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('.more-tools, [data-act=more-tools]')) { if (e instanceof KeyboardEvent) { e.preventDefault(); e.stopPropagation(); } setMore(false); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', away, true); };
  }, [more]);

  // Bring the current element's button into view inside the pill.
  useEffect(() => {
    pillRef.current?.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [type]);

  return (
    <div className="dock">
      {shown && (
        <div className={`suggest${P.prose ? ' prose' : ''}`} data-testid="suggest" style={spot}>
          {offers.map((o) => (
            <button key={o.text} onPointerDown={keep} onClick={() => { editor.replace(o.text); platform().buzz('tick'); }}>{o.label}</button>
          ))}
        </div>
      )}
      {P.id === 'game' && <Suspense fallback={null}><StoryBar /></Suspense>}
      <div className="pill" ref={pillRef} role="toolbar" aria-label="Elements" data-testid="pill">
        {tools.map((t) => (!t ? (inRow(real[ELEMENTS.length + (P.dual ? 1 : 0) + (P.lyric ? 1 : 0)]) && <span key="sep" className="sep" />) : inRow(t) && (
          <button key={t.key} className={`${t.on ? 'on' : ''}${t.label && !t.el ? ` t-${t.key}` : ''}`} title={t.title} aria-label={t.el ? undefined : t.name} aria-pressed={t.on} disabled={t.off}
            onPointerDown={keep} onClick={t.run} data-tool="" {...(t.el ? { 'data-el': t.el } : { 'data-act': t.key })}>{t.icon ?? t.label}</button>
        )))}
        {rest.length > 0 && <button className={rest.some((t) => t.on) ? 'on' : ''} aria-label="More buttons" title="More" aria-haspopup="menu" aria-expanded={more} onPointerDown={keep} onClick={() => setMore(!more)} data-act="more-tools"><IconMore /></button>}
      </div>
      {more && rest.length > 0 && (
        <div className="more-tools" role="menu" aria-label="More buttons">
          {rest.map((t) => <button key={t.key} role="menuitem" className={t.on ? 'on' : ''} title={t.title} disabled={t.off} onPointerDown={keep} onClick={() => { setMore(false); t.run(); }} {...(t.el ? { 'data-el': t.el } : { 'data-act': t.key })}>{t.icon ?? <span />}{t.name}</button>)}
        </div>
      )}
    </div>
  );
}
