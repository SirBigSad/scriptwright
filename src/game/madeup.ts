// Random stories for the tests: every kind of line, choices three deep, joins, conditions, odd words.
import type { Block, BlockType } from '../model/ast';
import { makeBlock } from '../model/ast';
import { emptyGame, setLine, setVar } from '../model/game';
import type { Effect, GameData, GameVar, Test, Value } from '../model/game';

const AT = '2026-01-01T00:00:00.000Z';
export const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const WORDS = ['Knock.', '-> sneak', '* star', '+ plus', '- dash', '= equals', '~ wave', 'a {b} c', 'one | two', '#tag here', 'http://a.b//c', '/* not a note */', '<<stop>>', '<> glue', 'back\\slash', '[in] brackets', 'TODO: sweep', 'else: no', 'VAR x = 1', 'He said: “Go.”', 'Ünïcödé 東京 🙂', '100% "sure"', 'a -> b', '=== three', '---', '$money', 'x <b>y</b>', '- else:', '>> on', 'INCLUDE me', '(first) then'];
/** A random story: scenes, choices three deep, joins, conditions, changes. */
export function madeUp(seed: number): { blocks: Block[]; game: GameData } {
  const r = dice(seed), of = <T,>(l: readonly T[]): T => l[Math.floor(r() * l.length)], blocks: Block[] = [];
  const add = (t: BlockType, x: string) => { const b = { ...makeBlock(t, x), id: `s${seed}-${blocks.length}` }; blocks.push(b); return b; };
  const v = (id: string, name: string, kind: GameVar['kind'], begin: Value): GameVar => ({ id, name, kind, start: begin, rev: 1, updatedAt: AT });
  let game = emptyGame();
  for (const x of [v('k', 'not', 'flag', r() < 0.5), v('c', 'Coins', 'number', Math.floor(r() * 4)), v('n', 'Coins', 'text', 'a "b" // c'), v('z', '東京', 'number', -2)]) game = setVar(game, x);
  const N = 3 + Math.floor(r() * 4), scenes = Array.from({ length: N }, (_, k) => `scene${seed}-${k}`);
  const test = (): Test => of<() => Test>([
    () => ({ var: 'k', op: of(['is', 'not']), value: r() < 0.5 }), () => ({ var: 'c', op: of(['is', 'not', 'least', 'most']), value: Math.floor(r() * 5) }),
    () => ({ var: 'n', op: of(['is', 'not']), value: of(['a "b" // c', 'x']) }), () => ({ var: '', seen: of(scenes), op: 'is', value: r() < 0.5 }), () => ({ var: 'z', op: of(['least', 'most']), value: -3 }), () => ({ var: 'lost', op: 'is', value: true }),
  ])();
  const effect = (): Effect => of<() => Effect>([() => ({ var: 'k', op: 'set', value: r() < 0.5 }), () => ({ var: 'c', op: of(['set', 'add', 'take']), value: Math.floor(r() * 3) }), () => ({ var: 'z', op: 'take', value: -1 }), () => ({ var: 'n', op: 'set', value: 'x' })])();
  const maybe = (id: string, p: number, more: Parameters<typeof setLine>[2] = {}) => {
    const c = { ...more };
    if (r() < p) { c.if = r() < 0.3 ? [test(), test()] : [test()]; if (r() < 0.5) c.any = true; }
    if (r() < p) c.set = [effect()];
    game = setLine(game, id, c, AT);
  };
  const talk = () => { if (r() < 0.5) maybe(add('action', of(WORDS)).id, 0.25); else { maybe(add('character', of(['KAY', 'OLD MAN', 'TODO', 'ELSE'])).id, 0.25); if (r() < 0.4) add('paren', 'soft # and {low}'); add('dialogue', of(WORDS)); if (r() < 0.2) add('dialogue', of(WORDS)); } };
  scenes.forEach((id, k) => {
    const b = add('scene', of(['The cellar', '', 'end', 'The cellar', 'Über 9', '9 lives', 'Coins']));
    b.id = id;
    if (r() < 0.3) game = setLine(game, id, { set: [effect()] }, AT);
    const n = Math.floor(r() * 9);
    for (let i = 0; i < n; i++) {
      const what = r();
      if (what < 0.4) talk();
      else if (what < 0.8) { const c = add('shot', r() < 0.05 ? '' : of(WORDS)); maybe(c.id, 0.35, { ...(r() < 0.35 ? { to: r() < 0.05 ? 'gone' : of(scenes) } : {}), ...(r() < 0.4 ? { deep: of([2, 3] as const) } : {}), ...(r() < 0.3 ? { once: true as const } : {}) }); }
      else if (what < 0.9) game = setLine(game, add('transition', '').id, { to: 'join', ...(r() < 0.4 ? { deep: 2 as const } : {}) }, AT);
      else maybe(add('transition', r() < 0.3 ? '→ nowhere' : '').id, 0.4, r() < 0.7 ? { to: of(scenes) } : r() < 0.6 ? { to: 'end' } : {});
    }
    if (k === N - 1) game = setLine(game, add('transition', 'The last {word}').id, { to: 'end' }, AT);
  });
  if (r() < 0.5) { add('scene', 'Barks: on the road'); add('action', 'When: the player waits'); maybe(add('character', 'KAY').id, 0.5); add('dialogue', of(WORDS)); }
  return { blocks, game };
}
