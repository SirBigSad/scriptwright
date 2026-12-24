// The branch map: every scene has a place of its own, the story runs to the right, and moved scenes stay put.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Block } from '../model/ast';
import { setLine } from '../model/game';
import type { GameData } from '../model/game';
import { sampleGame } from '../guide/samples';
import { CARD_W, cardsOf, drawMap, nextCard } from './layout';
import type { Drawing } from './layout';
import { madeUp } from './madeup';

const apart = (d: Drawing) => d.cards.every((a, i) => d.cards.every((b, k) => k <= i || a.x + CARD_W <= b.x || b.x + CARD_W <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
const T = '2026-01-01T00:00:00.000Z';
describe('the branch map', () => {
  const s = sampleGame(), told = cardsOf(s.blocks, s.game), d = drawMap(told, s.game?.map), at = (n: string) => d.cards.find((c) => c.n === n)!;
  it('lays the sample out from left to right, with its barks below', () => {
    expect(['1', '2', '3', '4', '5'].map((n) => at(n).x).map((x) => Math.round((x - 40) / 340))).toEqual([0, 1, 2, 2, 3]);
    expect(at('1')).toMatchObject({ start: true, reached: true, warns: 0 });
    expect(at('4').exits.map((x) => [x.kind, x.deep, x.text])).toEqual([['choice', 0, 'Strike it now'], ['end', 1, 'The light holds'], ['choice', 0, 'Wait for the wind to drop']]);
    expect(d.lines.filter((l) => l.back)).toHaveLength(1); // the gallery, down to the store again
    expect(d.lines.some((l) => l.if)).toBe(true);
    expect(d.apart).toBeNull();
    expect(d.cards.at(-1)).toMatchObject({ name: 'In the lamp room', barks: 3 });
    expect(d.cards.at(-1)!.y).toBeGreaterThan(d.barksAt!);
    expect(apart(d)).toBe(true);
  });
  it('a scene moved by hand stands where it was put, and the others where they were', () => {
    const id = at('3').id, m = drawMap(told, { [id]: { x: 900, y: 700, rev: 1, updatedAt: T } });
    expect(m.at.get(id)).toMatchObject({ x: 900, y: 700, moved: true });
    expect(m.at.get(at('1').id)).toMatchObject({ x: at('1').x, y: at('1').y });
    expect(m.moved).toBe(true);
    expect(m.w).toBeGreaterThanOrEqual(900 + CARD_W);
  });
  it('no two cards ever lie on each other, and the same story gives the same map', () => {
    for (let k = 0; k < 120; k++) {
      const { blocks, game } = madeUp(k), a = drawMap(cardsOf(blocks, game));
      expect(apart(a), `story ${k}`).toBe(true);
      expect(new Set(a.cards.map((c) => c.id)).size).toBe(blocks.filter((b) => b.type === 'scene' && !b.omitted).length);
      expect(drawMap(cardsOf(blocks, game))).toEqual(a);
    }
    expect(drawMap(cardsOf([], undefined)).cards).toEqual([]);
  });
  it('the arrow keys go to the nearest card that way', () => {
    const go = (n: string, x: number, y: number) => nextCard(d.cards, at(n).id, x, y)?.n;
    expect(go('1', 1, 0)).toBe('2');
    expect(go('2', -1, 0)).toBe('1');
    expect(go('1', -1, 0)).toBeUndefined();
    expect(nextCard(d.cards, null, 1, 0)?.n).toBe('1');
  });
  it('is quick with a few hundred scenes', () => {
    const l: Block[] = [];
    let g: GameData | undefined;
    const B = (id: string, type: Block['type'], text: string): Block => ({ id, type, text, rev: 1, updatedAt: T, deviceId: 'd' });
    g = { vars: [], lines: {} };
    for (let i = 0; i < 500; i++) { l.push(B(`s${i}`, 'scene', `Place ${i}`)); for (const k of [1, 7]) { const id = `c${i}-${k}`; l.push(B(id, 'shot', `Go ${k}`)); if (i % 50 === 0) g = setLine(g, id, { to: `s${(i * k + k) % 500}` }, T); else g.lines[id] = { to: `s${(i + k) % 500}`, rev: 1, updatedAt: T }; } }
    const t = performance.now(), a = drawMap(cardsOf(l, g));
    expect(performance.now() - t).toBeLessThan(1500);
    expect(apart(a)).toBe(true);
  });
});

describe('the look of the map', () => {
  it('only dresses what is the game’s own: it is loaded late, over everything else', () => {
    const css = readFileSync(new URL('./game.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // Every rule must name something of the game's; ".sm" alone once caught every small button of the app.
    const own = /\.(sm-|gp-|gs-|sl-|gp\b|sl\b|story)|line-ids/, loose = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => !/^(@|from|to|\d)/.test(s)).flatMap((s) => s.split(',').map((x) => x.trim())).filter((s) => s && !own.test(s));
    expect(loose).toEqual([]);
  });
});
