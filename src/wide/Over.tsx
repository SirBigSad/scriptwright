// What stands over the PC workspace for a moment: the palette, the right-button menu, the place to
// drop a file, the sheet of shortcuts; and the keyboard, the wheel and focus mode behind them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { goTo } from '../features/notes';
import { profileOf, wordsOf } from '../model/formats';
import { picked } from '../platform/types';
import { editor, hooks, importFile, openScript, openSheet, toast } from '../ui/actions';
import { IconCheck } from '../ui/icons';
import { Sheet } from '../ui/Sheets';
import { app, useApp } from '../ui/state';
import { COMMANDS, commandFor, GROUPS } from './commandList';
import { goScene, groupFor, nameFor, offered, RUN, show, toggleFocus, toggleReference, zoom } from './commands';
import { say } from './keys';
import { lineMenu, sceneMenu } from './menus';
import { rank } from './rank';
import { NOT_FOR_BOOKS } from '../model/bookwords';
import { closeMenu, useWide } from './store';

// ---------- the palette ----------
interface Found { key: string; name: string; words?: string; about: string; keys?: string; run: () => void }

function Palette() {
  const st = useApp((s) => s.script), scenes = useApp((s) => s.scenes), blocks = useApp((s) => s.blocks), layout = useApp((s) => s.layout), list = useApp((s) => s.list);
  const [q, setQ] = useState('');
  const [k, setK] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const P = profileOf(st?.format), one = P.unit[0].replace(/^./, (c) => c.toUpperCase());
  const all = useMemo<Found[]>(() => {
    const who = new Set<string>([...Object.keys(st?.cast ?? {}), ...scenes.flatMap((s) => s.who)]);
    return [
      ...COMMANDS.filter((c) => c.id !== 'palette' && offered(c.id)).map((c) => ({ key: `c-${c.id}`, name: nameFor(c, P), words: `${c.words ?? ''} ${c.group}`, about: groupFor(c.group, P), keys: c.keys?.[0], run: RUN[c.id] })),
      ...scenes.map((s) => ({ key: `s-${s.id}`, name: `${s.n ? `${s.n}. ` : ''}${P.auto.scene && P.id !== 'game' && !P.prose ? st?.scenes[s.id]?.synopsis || s.syn || s.head : s.head || `Untitled ${P.unit[0]}`}`, words: `${s.head} ${st?.scenes[s.id]?.synopsis ?? ''} ${one} ${one}${s.n}`, about: one, run: () => goScene(s.id) })),
      ...list.map((m) => ({ key: `f-${m.id}`, name: m.title, words: 'script book open', about: m.id === st?.id ? 'Open now' : m.format === 'book' ? 'Book' : 'Script', run: () => void openScript(m.id) })),
      ...[...who].sort().map((n) => ({ key: `p-${n}`, name: n, words: 'character', about: 'Character', run: () => openSheet('char', n) })),
    ];
  }, [st, scenes, list, P, one]);
  const found = useMemo(() => {
    const typed = q.trim();
    const place = typed ? goTo(blocks, layout, typed, !!layout?.profile.letters) : null;
    const rows = rank(typed, typed ? all : all.filter((x) => x.key.startsWith('c-')), 60);
    return place ? [{ key: 'go', name: `Go to ${place.what.toLowerCase()}`, about: 'Go', run: () => goScene(place.blockId) }, ...rows] : rows;
  }, [q, all, blocks, layout]);
  const at = Math.min(k, Math.max(0, found.length - 1));
  useEffect(() => { ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at, q]);
  const close = () => { useWide.setState({ palette: false }); };
  const run = (f: Found | undefined) => { if (!f) return; close(); editor.refocus(); f.run(); };
  return (
    <>
      <div className="veil" onClick={() => { close(); editor.refocus(); }} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Find anything" data-testid="palette" ref={ref}>
        <input autoFocus value={q} placeholder={P.id === 'book' ? 'An action, a chapter, a book, a character' : `An action, a ${P.unit[0]}, a page number, a script, a character`} aria-label="Find anything" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={found[at] ? `pal-${at}` : undefined} data-testid="palette-q"
          onChange={(e) => { setQ(e.target.value); setK(0); }}
          onKeyDown={(e) => {
            const go = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8 }[e.key];
            if (go !== undefined) { e.preventDefault(); const n = found.length; setK(e.key.startsWith('Page') ? Math.max(0, Math.min(n - 1, go)) : n ? (go + n) % n : 0); }
            else if (e.key === 'Enter') { e.preventDefault(); run(found[at]); }
            else if (e.key === 'Escape') { e.preventDefault(); close(); editor.refocus(); }
            else if (e.key === 'Tab') e.preventDefault();
          }} />
        <div className="pal-list" role="listbox" id="palette-list" aria-label="What was found">
          {found.map((f, i) => (
            <button key={f.key} id={`pal-${i}`} role="option" aria-selected={i === at} tabIndex={-1} onPointerMove={() => { if (i !== at) setK(i); }} onClick={() => run(f)}>
              <span className="grow">{f.name}</span><small>{f.about}</small>{f.keys && <kbd>{say(f.keys)}</kbd>}
            </button>
          ))}
          {!found.length && <p className="nv-none">Nothing is called that. To look for words in the {wordsOf(P).doc}, use Find and replace (Ctrl+F).</p>}
        </div>
      </div>
    </>
  );
}

// ---------- the right-button menu ----------
function MenuView() {
  const menu = useWide((s) => s.menu)!;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: menu.x, top: menu.y });
  const before = useRef(document.activeElement as HTMLElement | null);
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({ left: Math.max(6, Math.min(menu.x, window.innerWidth - r.width - 6)), top: Math.max(6, Math.min(menu.y, window.innerHeight - r.height - 6)) });
    ref.current!.focus({ preventScroll: true });
  }, [menu]);
  const back = () => { closeMenu(); const b = before.current; if (b?.isContentEditable) editor.refocus(); else b?.focus({ preventScroll: true }); };
  useEffect(() => {
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) closeMenu(); };
    window.addEventListener('pointerdown', out, true); window.addEventListener('blur', closeMenu); window.addEventListener('wheel', out, { capture: true, passive: true }); window.addEventListener('resize', closeMenu);
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', closeMenu); window.removeEventListener('wheel', out, true); window.removeEventListener('resize', closeMenu); };
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); back(); return; }
    const all = [...ref.current!.querySelectorAll<HTMLElement>('button')], k = all.indexOf(document.activeElement as HTMLElement);
    const inRow = !!(document.activeElement as HTMLElement | null)?.closest('.mn-choices');
    const d = e.key === 'ArrowDown' || (e.key === 'ArrowRight' && inRow) ? 1 : e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && inRow) ? -1 : 0;
    if (d) { e.preventDefault(); all[(k < 0 ? (d > 0 ? 0 : all.length - 1) : (k + d + all.length) % all.length)]?.focus(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); all[e.key === 'Home' ? 0 : all.length - 1]?.focus(); }
  };
  const go = (f: () => void) => { closeMenu(); f(); };
  return (
    <div className="menu" role="menu" aria-label={menu.title} tabIndex={-1} ref={ref} style={pos} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()} data-testid="menu">
      <h4>{menu.title}</h4>
      {menu.items.map((x, i) => (x.kind === 'line' ? <hr key={i} /> : x.kind === 'item'
        ? <button key={i} role={x.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={x.on} className={x.danger ? 'danger' : ''} onClick={() => go(x.run)}><span className="grow">{x.label}</span>{x.on && <IconCheck />}{x.keys && <kbd>{say(x.keys)}</kbd>}</button>
        : <div key={i} className={`mn-choices${x.dots ? ' dots' : ''}`} role="group" aria-label={x.label}><span>{x.label}</span><div>
          {x.options.map((o) => <button key={o.id} role="menuitemradio" aria-checked={o.on} aria-label={o.label} title={o.label} className={`${o.on ? 'on' : ''}${x.dots ? ` dot${o.color ? '' : ' none'}` : ''}`} style={x.dots ? { background: o.color } : undefined} onClick={() => go(o.run)}>{x.dots ? null : o.label}</button>)}
        </div></div>))}
      {menu.foot && <p>{menu.foot}</p>}
    </div>
  );
}

// ---------- the sheet of shortcuts ----------
const EDITOR_KEYS: [string, string][] = [
  ['Enter', 'The next kind of line, by habit; on an empty line, back to action'], ['Tab', 'Change the kind of this line'], ['Shift+Tab', 'The other way round'],
  ['Shift+right button', 'The browser’s own menu, with its spelling suggestions'],
];
const BOOK_KEYS: [string, string][] = [
  ['Enter', 'A new paragraph; after “Chapter” or ***, what you typed becomes that'], ['Backspace', 'At the start of a paragraph: joins it with the one before'],
  ['Shift+right button', 'The browser’s own menu, with its spelling suggestions'],
];
function KeysSheet() {
  const P = profileOf(useApp((s) => s.script?.format));
  return (
    <Sheet title="Keyboard shortcuts">
      <div className="keys" data-testid="keys-sheet">
        {GROUPS.map((g) => {
          const rows = COMMANDS.filter((c) => c.group === g && c.keys?.length && (P.id !== 'book' || (!NOT_FOR_BOOKS.has(c.id) && !/^(?:story-|play-|view-story|view-planner|dual)/.test(c.id))) && (P.id === 'book' || !/^novel-/.test(c.id)));
          return rows.length ? (
            <section key={g}><h3>{groupFor(g, P)}</h3>
              {rows.map((c) => <div key={c.id}><span>{nameFor(c, P)}</span><span className="kk">{c.keys!.map((k) => <kbd key={k}>{say(k)}</kbd>)}</span></div>)}
              {g === 'Write' && (P.prose ? BOOK_KEYS : EDITOR_KEYS).map(([k, w]) => <div key={k}><span>{w}</span><span className="kk"><kbd>{k}</kbd></span></div>)}
            </section>
          ) : null;
        })}
        <section><h3>On the board</h3>
          {([['Arrows', 'Step through the cards'], ['Enter', 'Open the card'], ['Ctrl+press', 'Choose one more, or one less'], ['Shift+press', 'Choose all between'], ['Drag', 'Move it, or everything chosen'], ['Esc', 'Choose nothing']] as const).map(([k, w]) => <div key={k}><span>{w}</span><span className="kk"><kbd>{k}</kbd></span></div>)}
        </section>
        {P.id === 'comic' && <section><h3>In the page planner, and reading the book</h3>
          {([['Arrows', 'The next panel or page, the way the book is read'], ['D', 'Draw in the panel'], ['W', 'Write its line; in the reader, words on or off'], ['N', 'New panel'], ['L', 'Layouts'], ['R', 'Read the book'], ['P', 'In the reader: panel by panel'], ['Space', 'In the reader: go on'], ['Ctrl+press', 'In the book: choose a page, to mark several']] as const).map(([k, w]) => <div key={k}><span>{w}</span><span className="kk"><kbd>{k}</kbd></span></div>)}
        </section>}
        {P.id === 'game' && <section><h3>On the branch map, and playing the story</h3>
          {([['Arrows', 'The nearest scene that way'], ['Shift+Arrows', 'Move the scene'], ['Enter', 'Write the scene'], ['P', 'Play from the scene'], ['N', 'New choice in the scene'], ['F', 'Fit it all in'], ['Ctrl+wheel', 'Larger or smaller'], ['1 to 9', 'In the play-through: pick a choice'], ['Backspace', 'In the play-through: one choice back']] as const).map(([k, w]) => <div key={k}><span>{w}</span><span className="kk"><kbd>{k}</kbd></span></div>)}
        </section>}
      </div>
    </Sheet>
  );
}

// ---------- dropping a file ----------
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
async function openDropped(files: File[]): Promise<void> {
  for (const f of files) {
    let bytes: Uint8Array;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { toast('That file could not be read.'); continue; }
    await importFile(picked(f.name, bytes));
  }
}

const inField = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

export function Over() {
  const { palette, menu, dropping, focus, peek } = useWide();
  const sheet = useApp((s) => s.sheet), locked = useApp((s) => s.locked), view = useApp((s) => s.settings.view);

  useEffect(() => {
    const size = () => useWide.setState({ winW: window.innerWidth });
    size();
    hooks.wideRef = toggleReference;
    document.documentElement.classList.add('is-pc');
    window.addEventListener('resize', size);
    return () => {
      hooks.wideRef = null;
      document.documentElement.classList.remove('is-pc');
      window.removeEventListener('resize', size);
      useWide.setState({ focus: false, peek: false, palette: false, menu: null, dropping: false });
      app.setState({ cardSel: [] });
    };
  }, []);

  // ----- the keyboard -----
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const st = app.getState(), w = useWide.getState();
      if (st.locked || e.defaultPrevented || e.isComposing) return;
      const dialog = document.querySelector<HTMLElement>('.sheet');
      if (dialog && !w.palette) {
        if (e.key === 'Tab') {
          // The keyboard stays inside the open dialog.
          const all = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea, select, a[href], summary, [tabindex="0"]')].filter((x) => x.offsetParent !== null);
          const k = all.indexOf(document.activeElement as HTMLElement), end = e.shiftKey ? 0 : all.length - 1;
          if (all.length && (k < 0 || k === end)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
          return;
        }
        // Enter in a field that is not part of a form presses the dialog's one main button.
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.target.form && !['checkbox', 'radio', 'range', 'file'].includes(e.target.type)) {
          const main = dialog.querySelectorAll<HTMLButtonElement>('.btn.primary:not(:disabled)');
          if (main.length === 1) { e.preventDefault(); e.target.blur(); main[0].click(); return; }
        }
      }
      if (e.key === 'Escape' && w.focus && !dialog && !w.palette && !w.menu) { e.preventDefault(); toggleFocus(); return; }
      // The right-hand Alt key types letters on many keyboards; it never starts a command.
      if (e.getModifierState('AltGraph')) return;
      const c = commandFor(e);
      if (!c) return;
      if (c.field && inField(e.target)) return;
      e.preventDefault();
      if (e.repeat && !/^(zoom|scene)-|undo|redo/.test(c.id)) return;
      if (((dialog || w.palette || st.syncing) && !c.always) || !offered(c.id)) return;
      if (c.id !== 'palette' && w.palette) useWide.setState({ palette: false });
      if (w.menu) closeMenu();
      editor.settle();
      RUN[c.id]();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // ----- Ctrl and the wheel (or two fingers on a touchpad) -----
  useEffect(() => {
    let sum = 0;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (app.getState().sheet || app.getState().locked || useWide.getState().palette) return;
      sum += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(sum) < 50) return;
      zoom(sum > 0 ? -1 : 1);
      sum = 0;
    };
    window.addEventListener('wheel', wheel, { passive: false });
    return () => window.removeEventListener('wheel', wheel);
  }, []);

  // ----- the same words stay where they are when the page changes width or size -----
  useEffect(() => {
    const view = document.querySelector<HTMLElement>('[data-testid=write-view]'), paper = view?.querySelector<HTMLElement>('.paper'), text = view?.querySelector<HTMLElement>('[data-testid=script]');
    if (!view || !paper || !text) return;
    let held: { el: HTMLElement; y: number } | null = null, asked = 0;
    const size = () => `${paper.clientWidth}|${getComputedStyle(paper).fontSize}`;
    let was = size();
    // The line held is the caret's when it is in sight, otherwise the first one that is.
    const hold = () => {
      asked = 0;
      const box = view.getBoundingClientRect();
      if (!box.height) return;
      const seen = (el: Element | null): el is HTMLElement => { const r = el?.getBoundingClientRect(); return !!r && r.top < box.bottom - 20 && r.bottom > box.top + 4; };
      const cur = editor.el(editor.caret().i);
      const el = seen(cur) ? cur : document.elementFromPoint(box.left + box.width / 2, box.top + 12)?.closest<HTMLElement>('[data-testid=script] > .b');
      if (el) held = { el, y: el.getBoundingClientRect().top - box.top };
    };
    const later = () => { if (!asked) asked = requestAnimationFrame(hold); };
    const ro = new ResizeObserver(() => {
      const now = size();
      if (now !== was && paper.clientWidth && held?.el.isConnected) view.scrollTop += held.el.getBoundingClientRect().top - view.getBoundingClientRect().top - held.y;
      if (paper.clientWidth) was = now;
      later();
    });
    ro.observe(paper); ro.observe(text);
    view.addEventListener('scroll', later, { passive: true });
    document.addEventListener('selectionchange', later);
    return () => { cancelAnimationFrame(asked); ro.disconnect(); view.removeEventListener('scroll', later); document.removeEventListener('selectionchange', later); };
  }, []);

  // ----- a file over the window -----
  useEffect(() => {
    let deep = 0;
    const enter = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); deep++; if (!app.getState().locked) useWide.setState({ dropping: true }); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = app.getState().locked ? 'none' : 'copy'; } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --deep <= 0) { deep = 0; useWide.setState({ dropping: false }); } };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      deep = 0;
      useWide.setState({ dropping: false });
      if (!app.getState().locked) void openDropped([...e.dataTransfer!.files]);
    };
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);

  // ----- focus mode: the top edge brings the bars back; leaving the full screen leaves it -----
  useEffect(() => {
    if (!focus) return;
    const move = (e: PointerEvent) => { const now = useWide.getState().peek, want = now ? e.clientY < 110 : e.clientY < 8; if (now !== want) useWide.setState({ peek: want }); };
    let was = !!document.fullscreenElement;
    const full = () => { if (document.fullscreenElement) was = true; else if (was && useWide.getState().focus) toggleFocus(); };
    window.addEventListener('pointermove', move); document.addEventListener('fullscreenchange', full);
    return () => { window.removeEventListener('pointermove', move); document.removeEventListener('fullscreenchange', full); };
  }, [focus]);
  // Focus mode is the page; the board, the series and the lock screen are not.
  useEffect(() => { if (focus && (locked || (view !== 'write' && view !== 'pages'))) toggleFocus(); }, [focus, locked, view]);
  useEffect(() => { if (locked) useWide.setState({ palette: false, menu: null, dropping: false }); }, [locked]);
  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle('is-focus', focus); c.toggle('is-peek', focus && peek);
    return () => c.remove('is-focus', 'is-peek');
  }, [focus, peek]);

  // ----- the right button on a line -----
  useEffect(() => {
    const menuOn = (e: MouseEvent) => {
      if (e.shiftKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement, line = t.closest<HTMLElement>('[data-testid=script] > .b');
      const row = t.closest<HTMLElement>(':is([data-testid=page-view], [data-testid=book-pages]) [data-id]');
      let m: ReturnType<typeof lineMenu> = null;
      if (line) { const i = [...line.parentElement!.children].indexOf(line); m = lineMenu(editor.getBlocks()[i]?.id ?? ''); } else if (t.closest('.map-scene')) m = sceneMenu([t.closest<HTMLElement>('.map-scene')!.dataset.scene!]);
      else if (row) m = { title: 'This line', items: [{ kind: 'item', label: 'Write here', run: () => { show('write'); goScene(row.dataset.id!); } }, { kind: 'item', label: 'Bookmark it', keys: 'Ctrl+D', run: () => { goScene(row.dataset.id!); RUN.bookmark(); } }] };
      if (!m) return;
      e.preventDefault();
      const r = (line ?? t).getBoundingClientRect();
      useWide.setState({ menu: { ...m, x: e.clientX || r.left + 20, y: e.clientY || r.bottom } });
    };
    window.addEventListener('contextmenu', menuOn);
    return () => window.removeEventListener('contextmenu', menuOn);
  }, []);

  return (
    <>
      {sheet === 'keys' && <KeysSheet />}
      {palette && !locked && <Palette />}
      {menu && !locked && <MenuView key={`${menu.x},${menu.y},${menu.title}`} />}
      {dropping && <div className="dropping" data-testid="dropping"><div><b>Let go to open it</b><span>Final Draft, Fountain, Word, PDF, a backup or a reader’s notes. Nothing that is open is lost.</span></div></div>}
    </>
  );
}
