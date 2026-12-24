// "Check the story": what is certainly wrong with it, each leading to its place, with the likely
// mending where there is one. The same list stands in Check the format.
import { useMemo } from 'react';
import { makeBlock, now } from '../model/ast';
import { OPENING, OPENING_NAME, sceneNames, sceneWords, setLine } from '../model/game';
import { closeSheet, editor, goToBlock, openSheet, setGame } from '../ui/actions';
import { Sheet } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { gameNow } from '../ui/story';
import { warnings } from './flow';
import type { Warning } from './flow';
import { playFrom } from './store';
import './game.css';

/** Puts "The story ends here" after a line that stops the story: after the whole of its speech, or inside its choice. */
export function endAfter(id: string): void {
  const blocks = editor.getBlocks();
  let i = blocks.findIndex((b) => b.id === id);
  if (i < 0) return;
  while (blocks[i + 1] && ['dialogue', 'paren'].includes(blocks[i + 1].type)) i++;
  const b = makeBlock('transition', '');
  setGame(setLine(gameNow(), b.id, { to: 'end' }, now()), { blocks: [...blocks.slice(0, i + 1), b, ...blocks.slice(i + 1)] });
}
export function Found({ list }: { list: readonly Warning[] }) {
  const blocks = useApp((s) => s.blocks), scenes = useMemo(() => new Map([[OPENING, OPENING_NAME], ...sceneNames(blocks).map((s): [string, string] => [s.id, sceneWords(s)])]), [blocks]);
  let was: string | undefined | null = null;
  return (
    <div data-testid="story-warnings">
      {list.map((w, k) => {
        const head = w.scene !== was, link = w.id && ['gone', 'unlinked', 'nowhere'].includes(w.kind), ends = w.id && (w.kind === 'stop' || w.kind === 'nowhere');
        was = w.scene;
        return (
          <div key={k} className="gs-warn" data-warn={w.kind}>
            {head && <div className="lbl">{(w.scene && scenes.get(w.scene)) || 'What the game remembers'}</div>}
            <button className="entry" onClick={() => { if (w.id) { closeSheet(); goToBlock(w.id); } else openSheet('things', w.thing ?? null); }}><span>{w.what}</span></button>
            {(link || ends || w.thing) && <div className="gs-mend">
              {link && <button className="chip" onClick={() => openSheet('line', `${w.id}|to`)} data-act="mend-link">Choose where it leads</button>}
              {ends && <button className="chip" onClick={() => endAfter(w.id!)} data-act="mend-end">Mark an ending here</button>}
              {w.thing && w.id && <button className="chip" onClick={() => openSheet('things', w.thing!)}>Look at it</button>}
            </div>}
          </div>
        );
      })}
    </div>
  );
}
export default function CheckSheet() {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game), list = useMemo(() => warnings(blocks, game), [blocks, game]);
  return (
    <Sheet title="Check the story">
      <p className="hint" data-testid="story-count">{list.length ? `${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at. Each one is certain, not a guess. Press one to go to its place.` : 'Nothing is wrong: every choice leads somewhere, every scene can be reached, and every path can come to an ending.'}</p>
      <Found list={list} />
      <div className="btns"><button className="btn" onClick={() => { closeSheet(); playFrom(); }} data-act="check-play">Play the story</button></div>
    </Sheet>
  );
}
