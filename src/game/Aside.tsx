// The right sidebar of the PC workspace, for a scene of a game script: where it leads, what leads to
// it, and what is wrong with it. It reads the script a moment after the typing, as the sidebar does.
import { useMemo } from 'react';
import { homeOf, sceneWords } from '../model/game';
import { openSheet } from '../ui/actions';
import { goScene } from '../wide/commands';
import { useBeside } from '../wide/parts';
import { exitSays } from './Map';
import { cardsOf } from './layout';
import { addChoice } from './menu';
import { playFrom } from './store';
import './game.css';

export default function Aside({ id }: { id: string }) {
  const { script, blocks } = useBeside(), told = useMemo(() => cardsOf(blocks, script?.game), [blocks, script?.game]);
  const c = told.cards.find((x) => x.id === id), from = told.cards.filter((x) => x.all.some((e) => e.to === id)), warns = told.warns.filter((w) => w.scene === id);
  const name = (x: string) => { const s = told.cards.find((y) => y.id === x); return s ? sceneWords({ ...s, barks: false }) : 'a scene that is gone'; };
  if (!c) return null;
  return (
    <div className="gs-aside" data-testid="story-aside">
      <section className="ins"><header><h3>Where it leads</h3><button className="quiet" onClick={() => addChoice(id)}>Add a choice</button></header>
        {c.all.length === 0 && <p className="hint">Nowhere yet. Give the player a choice, or say where the story goes.</p>}
        {c.all.map((x) => (
          <div key={x.id} className="gs-way" style={{ paddingLeft: x.deep * 12 }}>
            <button onClick={() => openSheet('line', x.id)} title="Change it"><i>{x.kind === 'choice' ? x.n : x.kind === 'end' ? '■' : '→'}</i><span>{exitSays(x, name).replace(/^→ /, '')}</span></button>
            {x.kind === 'choice' && x.to && <button className="gs-goes" onClick={() => goScene(x.to!)} title="Go to that scene">→ {name(x.to)}</button>}
            {x.kind !== 'end' && (x.to === null || x.open) && <button className="gs-goes bad" onClick={() => openSheet('line', `${x.id}|to`)}>{x.to === null ? 'Its scene is gone. Choose another' : 'Leads to…'}</button>}
          </div>
        ))}
      </section>
      <section className="ins"><header><h3>What leads here</h3><button className="quiet" onClick={() => playFrom(id)}>Play from here</button></header>
        {c.start && <p className="hint">The story starts here.</p>}
        {!c.start && !from.length && <p className="hint">Nothing yet, so nobody can get here.</p>}
        {from.map((x) => <div key={x.id} className="gs-way"><button onClick={() => goScene(homeOf(blocks, x.id))}><i>{x.n}</i><span>{x.name || 'No name yet'}</span></button></div>)}
      </section>
      {warns.length > 0 && <section className="ins"><header><h3>To look at</h3></header>{warns.slice(0, 4).map((w, k) => <button key={k} className="gs-warning" onClick={() => { if (w.id) goScene(w.id); }}>{w.what}</button>)}</section>}
    </div>
  );
}
