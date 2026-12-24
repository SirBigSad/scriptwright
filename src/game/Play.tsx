// The play-through: the story as a player meets it, from the start or from any scene. What is shown is
// worked out from the script as it stands now and the choices made so far (engine.ts), so a line that
// is changed beside it is changed here at once, and going back is only taking the last choice away.
import { useEffect, useMemo, useRef, useState } from 'react';
import { homeOf, sceneNames, sceneWords, startOf, storyOf, valueFor, valueWords } from '../model/game';
import type { GameVar, Story, Value } from '../model/game';
import { closeSheet, editor, goToBlock, hooks, openSheet, setView } from '../ui/actions';
import { IconClose, IconGoto, IconPen, IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import { coverage, pick, seenIn, start } from './engine';
import type { Shown, State } from './engine';
import { playFrom, story, useStory } from './store';
import './game.css';

/** The story as it stands now, played as far as the choices made still can be. */
function usePlaying(): { told: Story; now: State; before: State | null; /** How many of the choices kept can still be made: fewer, when the script has changed under them. */ made: number } {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game), { from, picks, begin } = useStory();
  return useMemo(() => {
    const told = storyOf(blocks, game), scene = from && told.at.has(from) ? from : told.scenes[0]?.id;
    let now = start(told, scene, begin ? Object.fromEntries(told.vars.map((v) => [v.id, valueFor(v.kind, begin[v.id] ?? startOf(v))])) : undefined), before: State | null = null, made = 0;
    for (const id of picks) { const next = pick(told, now, id); if (next === now) break; before = now; now = next; made++; }
    return { told, now, before, made };
  }, [blocks, game, from, picks, begin]);
}
const HALT = {
  stop: ['The story stops here', 'Nothing comes after this, and it is not marked as an ending. Add a choice, or a line that says where it goes.'],
  gone: ['The way on is gone', 'This leads to a scene that is no longer in the story.'],
  loop: ['Round and round', 'The story goes on for ever from here without ever asking the player anything.'],
} as const;

/** `small`: the second half of a split view. */
export default function Play({ small = false }: { small?: boolean }) {
  const { told, now, before, made } = usePlaying(), aside = useStory((s) => s.aside), seen = useStory((s) => s.seen), picks = useStory((s) => s.picks), from = useStory((s) => s.from);
  const list = useRef<HTMLDivElement>(null), last = useRef<HTMLElement>(null);
  const game = useApp((s) => s.script?.format) === 'game';
  // Everything that was shown counts as seen, also after going back.
  useEffect(() => { const ids = seenIn(now), was = story.getState().seen; if (ids.some((x) => !was.has(x))) story.setState({ seen: new Set([...was, ...ids]) }); }, [now]);
  // On a PC the list, the inspector and the foot go along with the scene being played. Beside the page (a split view) the caret is the writer's.
  const scene = told.scenes.length ? now.scene : null;
  useEffect(() => {
    if (small || !scene || !hooks.wideRef) return;
    const all = editor.peek(), id = homeOf(all, scene), i = all.findIndex((b) => b.id === id);
    if (i >= 0) editor.place(i);
  }, [scene, small]);
  // What is new is read from its first line.
  const old = before?.log.length ?? 0;
  useEffect(() => { const el = list.current; if (!el) return; const n = last.current; el.scrollTo({ top: n && old ? n.offsetTop - 12 : 0, behavior: old ? 'smooth' : 'auto' }); }, [picks, from, old]);
  const choose = (id: string) => story.setState((s) => ({ picks: [...s.picks.slice(0, made), id] }));
  const back = () => story.setState((s) => ({ picks: s.picks.slice(0, Math.max(0, made - 1)) }));
  const again = () => story.setState({ picks: [] });
  useEffect(() => {
    if (small) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || t.closest('input, select, textarea, [contenteditable=true], .sheet, .menu, [role=dialog]') || document.querySelector('.sheet, .palette')) return;
      const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      if (n && now.halt === 'choose' && now.choices[n - 1]) { e.preventDefault(); choose(now.choices[n - 1].id); }
      if (e.key === 'Backspace' && before) { e.preventDefault(); back(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!game) return null;
  if (!told.scenes.length) return <div className="gs-none"><h2>Nothing to play yet</h2><p>Write a scene, give the player a choice, and play it here.</p><button className="btn primary" onClick={() => setView('write')}>Write</button></div>;
  const cover = coverage(told, seen), here = told.at.get(now.scene), end = now.log.at(-1);
  return (
    <section className={`gp${small ? ' small' : ''}${aside ? ' with-aside' : ''}`} aria-label="Play-through" data-testid="play" data-halt={now.halt}>
      <header className="sm-top">
        <button className="tool word" disabled={!before} onClick={back} title="One choice back (Backspace)" data-act="play-back"><IconUndo /><span>Back one</span></button>
        <button className="tool word" disabled={!before} onClick={again} title="From the beginning of this playing" data-act="play-again"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4v5h5M5.5 9A8 8 0 1 1 4 13" /></svg><span>Again</span></button>
        <span className="sm-count gp-where" title={here ? sceneWords({ ...here, barks: false }) : ''}>{here ? sceneWords({ ...here, barks: false }) : ''}</span>
        <button className={`tool word${aside === 'things' ? ' on' : ''}`} aria-pressed={aside === 'things'} onClick={() => story.setState({ aside: aside === 'things' ? null : 'things' })} title="What the game remembers now" data-act="play-things"><IconGoto /><span>Remembers</span></button>
        <button className={`tool word${aside === 'seen' ? ' on' : ''}`} aria-pressed={aside === 'seen'} onClick={() => story.setState({ aside: aside === 'seen' ? null : 'seen' })} title="What you have seen so far" data-act="play-seen"><b>{cover.endings[0]}/{cover.endings[1]}</b><span>{cover.endings[1] === 1 ? 'ending' : 'endings'}</span></button>
        <button className="tool word" onClick={() => goToBlock(homeOf(editor.peek(), now.spot))} title="Go to this place in the script" data-act="play-write"><IconPen /><span>Write here</span></button>
      </header>
      <div className="gp-body">
        <div className="gp-scroll" ref={list}>
          <div className="gp-page" aria-live="polite">
            {now.log.map((x, k) => <Shows key={k} x={x} fresh={k >= old} at={k === old ? last : undefined} />)}
            {now.halt === 'choose' ? (
              <div className="gp-choices" role="group" aria-label="What do you do?">
                {now.choices.map((c, k) => <button key={c.id} onClick={() => choose(c.id)} data-choice={c.id}><i>{k + 1}</i><span>{c.text || 'A choice with no words'}</span>{seen.has(c.id) && <small>picked before</small>}</button>)}
              </div>
            ) : (
              <div className={`gp-end${now.halt === 'end' ? '' : ' bad'}`} data-testid="play-end">
                <h2>{now.halt === 'end' ? (end?.k === 'end' && end.text) || 'The end' : HALT[now.halt][0]}</h2>
                <p>{now.halt === 'end' ? `You have seen ${cover.endings[0]} of ${cover.endings[1]} ${cover.endings[1] === 1 ? 'ending' : 'endings'}, and picked ${cover.choices[0]} of ${cover.choices[1]} choices.` : HALT[now.halt][1]}</p>
                <div className="btns">{now.halt === 'end' ? <button className="btn primary" onClick={again} data-act="play-end-again">Play again</button> : <button className="btn primary" onClick={() => goToBlock(homeOf(editor.peek(), now.spot))} data-act="play-mend">Go to that place</button>}{before && <button className="btn" onClick={back}>Back to the last choice</button>}{from && <button className="btn" onClick={() => playFrom()}>From the very start</button>}</div>
              </div>
            )}
          </div>
        </div>
        {aside === 'things' && <Remembers told={told} now={now} before={before} open={!before} />}
        {aside === 'seen' && <Seen cover={cover} />}
      </div>
    </section>
  );
}
function Shows({ x, fresh, at }: { x: Shown; fresh: boolean; at?: React.Ref<HTMLElement> }) {
  const [on, setOn] = useState(false), cls = `gp-${x.k}${fresh ? '' : ' old'}${on ? ' on' : ''}`;
  if (x.k === 'end') return null;
  if (x.k === 'scene') return <h3 className={cls} ref={at as React.Ref<HTMLHeadingElement>}>{x.name || `Scene ${x.n}`}</h3>;
  return (
    <div className={cls} ref={at as React.Ref<HTMLDivElement>}>
      <button className="gp-line" onClick={() => setOn(!on)} aria-expanded={on} data-shown={x.id}>
        {x.k === 'say' && x.who && <b>{x.who}</b>}
        {x.k === 'say' ? x.lines.map((l) => <span key={l.id}>{l.text}</span>) : <span>{x.text || 'A choice with no words'}</span>}
      </button>
      {on && <button className="btn gp-to" onClick={() => goToBlock(x.id)} data-act="play-line"><IconPen />Change it in the script</button>}
    </div>
  );
}

function Close() { return <button className="icon-btn" aria-label="Close" onClick={() => story.setState({ aside: null })}><IconClose /></button>; }
function Remembers({ told, now, before, open }: { told: Story; now: State; before: State | null; open: boolean }) {
  const set = (v: GameVar, x: Value) => story.setState((s) => ({ begin: { ...Object.fromEntries(told.vars.map((y) => [y.id, startOf(y)])), ...s.begin, [v.id]: x } }));
  return (
    <aside className="gp-aside" aria-label="What the game remembers now" data-testid="play-remembers">
      <header><b>It remembers</b><Close /></header>
      {told.vars.length === 0 && <p className="hint">Nothing yet. A choice can make the game remember something: that the player has the key, or how many coins they hold.</p>}
      {told.vars.map((v) => {
        const x = now.vars[v.id], new_ = before && before.vars[v.id] !== x;
        return <div key={v.id} className={`gp-var${new_ ? ' new' : ''}`} data-var={v.id}><span>{v.name || 'Unnamed'}</span>{open ? (v.kind === 'flag' ? <select aria-label={v.name} value={x ? 'yes' : 'no'} onChange={(e) => set(v, e.target.value === 'yes')}><option>yes</option><option>no</option></select> : <input key={String(x)} aria-label={v.name} defaultValue={String(x)} inputMode={v.kind === 'number' ? 'numeric' : undefined} onBlur={(e) => set(v, valueFor(v.kind, e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />) : <b>{valueWords(x)}</b>}</div>;
      })}
      {open && told.vars.length > 0 && <p className="hint">Until your first choice you can change these, to try a scene as if something had already happened. Your script stays as it is.</p>}
    </aside>
  );
}
function Seen({ cover }: { cover: ReturnType<typeof coverage> }) {
  const blocks = useApp((s) => s.blocks), scenes = useMemo(() => sceneNames(blocks), [blocks]);
  const says = (id: string) => { const i = blocks.findIndex((b) => b.id === id), b = blocks[i], sc = scenes.findLast((s) => s.i <= i); return { what: b?.type === 'scene' ? 'Scene' : b?.type === 'shot' ? 'Choice' : 'Ending', text: b?.type === 'scene' && sc ? sceneWords(sc) : b?.text.trim() || 'No words yet', where: sc ? sceneWords(sc) : '' }; };
  const row = (label: string, [n, of]: readonly [number, number]) => <div className="gp-cover"><span>{label}</span><b>{n} of {of}</b><i><u style={{ width: `${of ? (n / of) * 100 : 0}%` }} /></i></div>;
  return (
    <aside className="gp-aside" aria-label="What you have seen" data-testid="play-coverage">
      <header><b>Seen so far</b><Close /></header>
      {row('Endings', cover.endings)}{row('Choices', cover.choices)}{row('Scenes', cover.scenes)}{row('Lines', cover.lines)}
      {cover.left.length > 0 ? <><div className="lbl">Not seen yet</div>{cover.left.slice(0, 40).map((id) => { const s = says(id); return <button key={id} className="row" onClick={() => goToBlock(id)}><span className="grow"><b>{s.text}</b><small>{s.what === 'Scene' ? 'A whole scene' : `${s.what} in ${s.where}`}</small></span></button>; })}{cover.left.length > 40 && <p className="hint">And {cover.left.length - 40} more.</p>}</> : <p className="hint">You have seen every scene, choice and ending.</p>}
      <div className="btns"><button className="btn" onClick={() => story.setState({ seen: new Set() })}>Start counting again</button><button className="btn" onClick={() => { closeSheet(); openSheet('story'); }}>Check the story</button></div>
    </aside>
  );
}
