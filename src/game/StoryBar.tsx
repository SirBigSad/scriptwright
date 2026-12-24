// Over the row of line buttons in a game script: what can be said about the line the caret is in.
// Where a choice leads, whether it is offered only once or only sometimes, how a go-to line goes on.
// Pressing one never takes the caret from the page. The chips say how things stand, in plain words.
import { useMemo } from 'react';
import { GO, depths, ifWords, namesOf, sceneNames, sceneWords, setWords, toWords } from '../model/game';
import { openSheet } from '../ui/actions';
import { useApp } from '../ui/state';
import { canStep, editLine, linkLine, newSceneFor, step } from '../ui/story';
import './game.css';

const keep = (e: React.PointerEvent) => e.preventDefault();
interface Chip { act: string; label: React.ReactNode; name?: string; on?: boolean; want?: boolean; off?: boolean; run: () => void }

export default function StoryBar() {
  const blocks = useApp((s) => s.blocks), at = useApp((s) => s.caret.i), game = useApp((s) => s.script?.game);
  const i = Math.min(at, blocks.length - 1), b = blocks[i], l = b && game?.lines[b.id];
  const N = useMemo(() => namesOf(blocks, game), [blocks, game]);
  if (!b) return null;
  const chips: Chip[] = [];
  const line = (part = '') => () => openSheet('line', part ? `${b.id}|${part}` : b.id);
  const when: Chip = { act: 'story-if', label: l?.if?.length ? `Only if ${ifWords(l, N)}` : 'Only if…', on: !!l?.if?.length, run: line('if') };
  const then: Chip = { act: 'story-set', label: l?.set?.length ? `Then ${setWords(l, N)}` : 'Remember…', name: l?.set?.length ? undefined : 'Remember something when this happens', on: !!l?.set?.length, run: line('set') };
  if (b.type === 'shot') {
    const d = depths(blocks, game).get(b.id) ?? 1, gone = !!l?.to && !N.scenes.has(l.to);
    chips.push({ act: 'story-to', label: l?.to ? `→ ${toWords(l, N.scenes)}` : 'Leads to…', on: !!l?.to && !gone, want: !l?.to || gone, run: line('to') });
    if (!l?.to && b.text.trim()) chips.push({ act: 'story-new', label: 'New scene for it', run: () => newSceneFor(b.id, b.text.trim()) });
    chips.push(when, { act: 'story-once', label: 'Only once', on: !!l?.once, run: () => editLine(b.id, { once: l?.once ? undefined : true }) }, then);
    if (d > 1 || canStep(i, 1)) chips.push({ act: 'story-in', label: 'Move in', name: 'Put this choice inside the one above', off: !canStep(i, 1), run: () => step(i, 1) }, { act: 'story-out', label: 'Move out', name: 'Take this choice out of the one above', off: !canStep(i, -1), run: () => step(i, -1) });
  } else if (b.type === 'transition') {
    const inside = blocks.slice(0, i).findLast((x) => x.type === 'shot' || x.type === 'scene')?.type === 'shot';
    if (l?.to === 'join') chips.push({ act: 'story-join', label: 'The paths meet here', on: true, run: () => linkLine(b.id, undefined) });
    else if (l?.to) {
      const gone = l.to !== 'end' && !N.scenes.has(l.to);
      chips.push({ act: 'story-to', label: l.to === 'end' ? 'The story ends here' : `→ ${toWords(l, N.scenes)}`, on: !gone, want: gone, run: line('to') }, when, then);
    } else {
      const q = b.text.replace(GO, '').trim().toLowerCase();
      const found = sceneNames(blocks).filter((s) => !s.barks && !s.omitted && (!q || sceneWords(s).toLowerCase().includes(q))).slice(0, 12);
      if (!q) chips.push({ act: 'story-end', label: 'The story ends', want: true, run: () => linkLine(b.id, 'end') }, ...(inside ? [{ act: 'story-join', label: 'The paths meet again', want: true, run: () => linkLine(b.id, 'join') }] : []));
      for (const s of found) chips.push({ act: 'story-scene', label: `→ ${sceneWords(s)}`, run: () => linkLine(b.id, s.id) });
      if (q && !found.some((s) => s.name.toLowerCase() === q)) chips.push({ act: 'story-new', label: `New scene: ${b.text.replace(GO, '').trim()}`, run: () => newSceneFor(b.id, b.text.replace(GO, '').trim()) }, { act: 'story-end', label: 'The story ends', run: () => linkLine(b.id, 'end') });
    }
  } else if (l?.if?.length || l?.set?.length) { if (b.type !== 'scene' && l.if?.length) chips.push(when); if (l.set?.length) chips.push(then); }
  if (!chips.length) return null;
  return (
    <div className="suggest storybar" role="toolbar" aria-label="This line in the story" data-testid="storybar">
      {chips.map((c, k) => (
        <button key={`${c.act}${k}`} className={c.on ? 'on' : c.want ? 'want' : ''} aria-label={c.name} title={c.name} aria-pressed={c.act === 'story-once' ? !!c.on : undefined} disabled={c.off} onPointerDown={keep} onClick={c.run} data-act={c.act}><span>{c.label}</span></button>
      ))}
    </div>
  );
}
