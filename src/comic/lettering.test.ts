import { describe, expect, it } from 'vitest';
import { makeBlock } from '../model/ast';
import { comicPages } from '../model/comic';
import type { Said } from '../model/comic';
import { BIG, breakLines, letterPanel, noteLines, outlineOf, tailOf, widthOf, wordsOf } from './lettering';
import type { Balloon } from './lettering';

const say = (lines: [string, string][]): Said[] => comicPages([makeBlock('scene', ''), makeBlock('shot', ''), ...lines.flatMap(([w, t]) => [makeBlock('character', w), makeBlock('dialogue', t)])])[0].panels[0].said;
const long = (n: number) => Array.from({ length: n }, (_, i) => ['the', 'lantern', 'was', 'never', 'lit', 'again,', 'Maya', 'said'][i % 8]).join(' ');
const over = (a: Balloon, b: Balloon) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1;

describe('lettering over the art', () => {
  it('fits any words into any panel, apart from each other and in reading order', () => {
    for (const r of [{ w: 896, h: 480 }, { w: 436, h: 480 }, { w: 283, h: 465 }, { w: 896, h: 180 }, { w: 200, h: 1400 }, { w: 90, h: 90 }])
      for (const set of [[['MAYA', 'Hello.']], [['CAPTION', long(12)], ['MAYA', long(20)], ['BO', long(9)], ['SFX', 'KRAKOOM!'], ['CAPTION (MAYA)', long(14)]], [['MAYA', long(60)], ['BO (WHISPER)', long(40)]], [['MAYA (BURST)', 'STOP!'], ['BO (THOUGHT)', long(8)], ['MAYA', long(5)], ['BO', long(5)], ['MAYA', long(5)]]] as [string, string][][]) {
        const { balloons } = letterPanel(say(set), r);
        expect(balloons.length).toBe(set.length);
        for (const b of balloons) {
          expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0); expect(b.x + b.w / 2).toBeLessThanOrEqual(r.w + 0.5);
          expect(b.y - b.h / 2).toBeGreaterThanOrEqual(0); expect(b.y + b.h / 2).toBeLessThanOrEqual(r.h + 0.5);
        }
        balloons.forEach((a, i) => balloons.slice(i + 1).forEach((b) => {
          expect(over(a, b)).toBe(false);
          // The next one starts lower, or to the right.
          expect(b.y - b.h / 2 >= a.y - a.h / 2 - 1 || b.x > a.x).toBe(true);
        }));
      }
  });
  it('leaves room for the picture when there is little to say, and says when there is too much', () => {
    const few = letterPanel(say([['MAYA', long(20)]]), { w: 436, h: 480 });
    expect(few.size).toBe(BIG); expect(few.tight).toBe(false);
    expect(few.balloons[0].h).toBeLessThan(480 * 0.6);
    expect(letterPanel(say([['MAYA', long(120)]]), { w: 283, h: 300 }).tight).toBe(true);
    expect(letterPanel([], { w: 100, h: 100 }).balloons).toEqual([]);
  });
  it('puts a moved balloon where it was put, with its tail, and leaves the others', () => {
    const said = say([['MAYA', 'One.'], ['BO', 'Two.']]), r = { w: 400, h: 400 }, was = letterPanel(said, r).balloons;
    const now = letterPanel(said, r, { [said[0].id]: { x: 0.5, y: 0.75, tx: 0.1, ty: 0.9 } }).balloons;
    expect(now[0]).toMatchObject({ x: 200, y: 300, moved: true, tail: { x: 40, y: 360 } });
    expect(now[1]).toMatchObject({ x: was[1].x, y: was[1].y });
    expect(was[0].tail!.y).toBeGreaterThan(was[0].y + was[0].h / 2);
    expect(letterPanel(say([['CAPTION', 'Later.']]), r).balloons[0].tail).toBeNull();
  });
  it('carries heavy and slanted words, cuts what is too long, and draws clean outlines', () => {
    expect(wordsOf('I said **no**, *Bo*. un**believ**able [[a note]]')).toMatchObject([{ t: 'I', b: false }, { t: 'SAID' }, { t: 'NO,', b: true }, { t: 'BO.', i: true }, { t: 'UNBELIEVABLE', b: true }]);
    for (const l of breakLines(wordsOf('A supercalifragilisticexpialidocious word'), 4)) expect(l.reduce((n, w) => n + widthOf(w.t, w.b), 0)).toBeLessThanOrEqual(4.01);
    for (const [who, t] of [['MAYA', 'Hi.'], ['MAYA (THOUGHT)', 'Hi.'], ['MAYA (BURST)', 'Hi.'], ['MAYA (OFF)', 'Hi.'], ['CAPTION', 'Hi.'], ['SFX', '<b>"&']] as [string, string][]) {
      const b = letterPanel(say([[who, t]]), { w: 300, h: 300 }).balloons[0];
      expect(outlineOf(b) + tailOf(b)).toMatch(/^[MLAQZhvac\d .-]+$/);
    }
    expect(noteLines('one two three four five six seven', 60, 20, 2)).toHaveLength(2);
    expect(noteLines('one two three four five six seven', 60, 20, 2)[1]).toMatch(/…$/);
  });
});
