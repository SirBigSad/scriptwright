// The play-through, the Ink file and the Yarn file must tell the same story. Random stories are
// played with the same choices in all three: our engine, the real Ink compiler and player (inkjs) and a
// Yarn 2 runner (bondage, which follows the Yarn 2 specification but is not Yarn Spinner itself).
import { describe, expect, it } from 'vitest';
import { Compiler, CompilerOptions } from 'inkjs/full';
import bondage from '@mnbroatch/bondage';
import type { Block } from '../model/ast';
import { storyOf } from '../model/game';
import type { GameData } from '../model/game';
import { pick, start } from './engine';
import type { State } from './engine';
import { makeBlock as B } from '../model/ast';
import { emptyGame, setLine, setVar } from '../model/game';
import { choiceText, writeInk } from './ink';
import { dice, madeUp } from './madeup';
import { writeYarn } from './yarn';

const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

interface Play { said: string[]; choices: () => string[]; pick: (i: number) => void }
function ours(blocks: Block[], game: GameData): Play & { state: () => State } {
  const story = storyOf(blocks, game);
  let s = start(story);
  const said: string[] = [];
  let from = 0;
  const take = () => { for (; from < s.log.length; from++) { const x = s.log[from]; if (x.k === 'text') said.push(norm(x.text)); if (x.k === 'say') for (const l of x.lines) said.push(norm(x.who ? `${x.who}: ${l.text}` : l.text)); } };
  take();
  return { said, state: () => s, choices: () => (s.halt === 'choose' ? s.choices.map((c) => norm(choiceText(c))) : []), pick: (i) => { s = pick(story, s, s.choices[i].id); take(); } };
}
/** Errors and warnings fail it. Two are meant: our own TODO notes, and words that really are “else:” (shown rightly; Ink only asks whether they were meant). */
function compileInk(text: string) {
  const bad: string[] = [];
  try {
    const story = new Compiler(text, new CompilerOptions(null, [], false, (m: string) => { if (!/TODO:|Saw the text 'else:'/.test(m)) bad.push(m); })).Compile();
    if (!bad.length) return story;
  } catch (e) { bad.push(String(e)); }
  throw new Error(`${bad.join('\n')}\n${text}`);
}
function ink(text: string): Play {
  const story = compileInk(text), said: string[] = [];
  const take = () => { while (story.canContinue) { const l = norm(story.Continue() ?? ''); if (l) said.push(l); } };
  take();
  return { said, choices: () => story.currentChoices.map((c) => norm(c.text)), pick: (i) => { story.ChooseChoiceIndex(i); take(); } };
}
interface YarnStep { text?: string; options?: { text: string; isAvailable: boolean }[]; select?: (i: number) => void }
function yarn(text: string): Play {
  const r = new bondage.Runner();
  r.load(text);
  const gen = r.run('Start') as Generator<YarnStep>, said: string[] = [];
  let now: YarnStep | null = null;
  const take = () => { now = null; for (;;) { let x; try { x = gen.next(); } catch (e) { throw new Error(`${String(e)}\n${text}`, { cause: e }); } if (x.done || !x.value) return; if (x.value.options) { now = x.value; return; } if (x.value.text !== undefined) said.push(norm(x.value.text)); } };
  take();
  const open = () => (now?.options ?? []).map((o, i) => ({ o, i })).filter((x) => x.o.isAvailable !== false);
  return { said, choices: () => open().map((x) => norm(x.o.text)), pick: (i) => { now!.select!(open()[i].i); take(); } };
}

describe('the play-through, Ink and Yarn agree', () => {
  it('on 400 made-up stories, played with the same choices', () => {
    let picks = 0, yarns = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const { blocks, game } = madeUp(seed), a = ours(blocks, game), itext = writeInk('A // story', blocks, game), ytext = writeYarn('A story', blocks, game);
      if (a.state().halt === 'loop') { compileInk(itext); continue; } // round and round with nothing to choose: nothing to play
      const b = ink(itext), c = yarn(ytext), r = dice(seed + 7);
      for (let n = 0; n < 25; n++) {
        expect(b.choices(), `Ink, story ${seed}\n${itext}`).toEqual(a.choices());
        expect(b.said, `Ink, story ${seed}\n${itext}`).toEqual(a.said);
        expect(c.choices(), `Yarn, story ${seed}\n${ytext}`).toEqual(a.choices());
        expect(c.said, `Yarn, story ${seed}\n${ytext}`).toEqual(a.said);
        const open = a.choices();
        if (!open.length) break;
        const i = Math.floor(r() * open.length);
        a.pick(i);
        if (a.state().halt === 'loop') break;
        b.pick(i); c.pick(i); picks++; yarns++;
      }
    }
    expect(picks).toBeGreaterThan(500);
    expect(yarns).toBe(picks);
  }, 60000);
  const AT = '2026-01-01T00:00:00.000Z';
  /** The same first choices in all three, and what was said. */
  const same = (blocks: Block[], game: GameData, picks = 0): string[] => {
    const a = ours(blocks, game), text = writeInk('T', blocks, game);
    if (a.state().halt === 'loop') { compileInk(text); return a.said; }
    const b = ink(text), c = yarn(writeYarn('T', blocks, game));
    for (let n = 0; ; n++) {
      for (const x of [b, c]) { expect(x.said, text).toEqual(a.said); expect(x.choices(), text).toEqual(a.choices()); }
      if (n >= picks || !a.choices().length) return a.said;
      const i = n % a.choices().length;
      a.pick(i);
      if (a.state().halt === 'loop') return a.said;
      b.pick(i); c.pick(i);
    }
  };
  it('what stands above the first scene heading opens the story, and then the first scene follows', () => {
    const blocks = [B('character', 'KAY'), B('dialogue', 'Spoken first.'), B('shot', 'Look'), B('action', 'A light.'), B('shot', 'Skip it'), B('scene', 'A'), B('action', 'Later.'), B('scene', 'B'), B('action', 'Last.')];
    expect(same(blocks, emptyGame(), 1)).toEqual(['KAY: Spoken first.', 'A light.', 'Later.']);
    const to = setLine(emptyGame(), blocks[2].id, { to: blocks[7].id }, AT);
    expect(same(blocks, to, 1)).toEqual(['KAY: Spoken first.', 'A light.', 'Last.']);
    // An ending up there is an ending.
    const ends = [B('action', 'Only this.'), B('transition', 'Over'), B('scene', 'A'), B('action', 'Never.')];
    expect(same(ends, setLine(emptyGame(), ends[1].id, { to: 'end' }, AT))).toEqual(['Only this.']);
    expect(same([B('action', 'No scene at all.')], emptyGame())).toEqual(['No scene at all.']);
    for (let seed = 500; seed < 580; seed++) {
      const { blocks: rest, game } = madeUp(seed), all = [B('action', 'Above it all.'), B('shot', 'One'), B('dialogue', 'Hm.'), B('shot', 'Two'), ...rest];
      same(all, game, 3);
    }
  });
  it('lines that begin like one of the languages’ own words stay lines', () => {
    for (const w of ['INCLUDED in the price: one towel.', 'INCLUDES a towel', 'INCLUDING you', 'INCLUDE me', 'return to the ship', 'return', 'returning', 'LISTEN to me.', 'VARIOUS voices = x', 'CONSTANT noise', 'EXTERNALS()', 'TODOS los dias', 'elsewhere:', '/* so */', '/*/', '//'])
      for (const type of ['action', 'dialogue', 'shot'] as const) same([B('scene', 'A'), B(type, w)], emptyGame());
  });
  it('/* in a remembered text, its note or the name of a lost scene opens no comment', () => {
    for (const w of ['n/a /* none', '/*/ x */', 'http://a.b/*', 'a // b']) {
      const blocks = [B('scene', 'A'), B('action', 'Hello there.'), B('action', 'And this.'), B('transition', '')];
      let g = setVar(emptyGame(), { id: 'v', name: w, kind: 'text', start: w, note: w, rev: 1, updatedAt: AT });
      g = setLine(g, blocks[2].id, { if: [{ var: 'v', op: 'is', value: w }] }, AT);
      expect(same(blocks, setLine(g, blocks[3].id, { to: 'gone', name: w }, AT))).toEqual(['Hello there.', 'And this.']);
    }
  });
});
