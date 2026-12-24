// The story as an Ink file (docs: "Writing with Ink"). Every way on is written out as a divert, so the
// file goes exactly where the script goes: a scene is a knot, a choice is + (or * when it is offered
// only once), and what follows a set of choices stands behind a gather with a name. Pure.
import { lineIds, startOf, storyOf, valueFor } from '../model/game';
import type { Choice, GameData, GameVar, Node, Said, Test, Value } from '../model/game';
import type { Block } from '../model/ast';
import { chapterNotes, codeNames, known, oneLine, sceneTitle } from './names';

/** Words as Ink shows them: every sign that means something to Ink is marked with a \ before it. */
export function inkText(t: string): string {
  const s = oneLine(t).replace(/\/(?=[/*])/g, '/\u0001').replace(/[\\{}|#~<>[\]]/g, '\\$&').replace(/\u0001([/*])/g, '\\$1');
  // Ink takes INCLUDE for its own word also at the start of a longer one (INCLUDED), and warns of a line that begins with "return" unless something, here nothing at all, stands before it.
  return s.replace(/->/g, '-\\>').replace(/^(?=[-*+=~]|INCLUDE|(?:TODO|VAR|CONST|LIST|EXTERNAL|else)\b)/, '\\').replace(/^(?=return)/, '{""}');
}
/** For notes and TODO lines. Ink looks for the beginning of a long comment everywhere, also there. */
const comment = (t: string): string => oneLine(t).replace(/\/\*/g, '/ *').replace(/\*\//g, '* /');

export function writeInk(title: string, blocks: readonly Block[], game: GameData | undefined): string {
  const story = storyOf(blocks, game), names = codeNames(story), ids = lineIds(blocks, game), notes = chapterNotes(blocks, story), chapter = (id: string): string[] => (notes.get(id) ?? []).map((t) => `// ${comment(t)}`);
  const vars = new Map(story.vars.map((v) => [v.id, v])), out: string[] = [];
  const value = (v: GameVar, x: Value): string => { const y = valueFor(v.kind, x); return typeof y === 'string' ? `"${oneLine(y).replace(/[\\"{}|#<>[\]/*~-]/g, '\\$&')}"` : String(y); };
  const test = (t: Test): string => {
    if (t.seen) { const k = names.scene.get(t.seen); return k ? `${k} ${t.value === false ? '==' : '>'} 0` : t.value === false ? 'true' : 'false'; }
    const v = vars.get(t.var)!, a = names.thing.get(v.id)!;
    if (v.kind === 'flag') return (t.op === 'not') !== (valueFor('flag', t.value) === true) ? a : `not ${a}`;
    return `${a} ${t.op === 'not' ? '!=' : v.kind === 'number' && t.op === 'least' ? '>=' : v.kind === 'number' && t.op === 'most' ? '<=' : '=='} ${value(v, t.value)}`;
  };
  // (name) alone would be a list to Ink, so a bare name gets no brackets.
  const cond = (m: { if?: Test[]; any?: true }): string => { const l = known(m.if, vars).map(test); return l.length > 1 ? l.map((x) => (/^\w+$/.test(x) ? x : `(${x})`)).join(m.any ? ' || ' : ' && ') : l[0] ?? ''; };
  const sets = (m: { set?: { var: string; op: string; value: Value }[] }): string[] => (m.set ?? []).flatMap((e) => {
    const v = vars.get(e.var);
    if (!v) return [];
    const a = names.thing.get(v.id)!;
    return [`~ ${a} = ${v.kind === 'number' && e.op !== 'set' ? `${a} ${e.op === 'add' ? '+' : '-'} ${(valueFor('number', e.value) as number) < 0 ? `(${value(v, e.value)})` : value(v, e.value)}` : value(v, e.value)}`];
  });
  const said = (who: string, l: Said): string => `${inkText(who ? `${who}: ${l.text}` : l.text)}${l.how ? ` #how: ${inkText(l.how)}` : ''} #id:${ids.get(l.id) ?? ''}`;
  const put = (d: number, lines: readonly string[]) => { for (const l of lines) out.push(`${'    '.repeat(d)}${l}`); };
  /** Lines shown only on a condition. */
  const when = (d: number, m: { if?: Test[]; any?: true }, lines: readonly string[]) => {
    const c = cond(m);
    if (!lines.length) return;
    if (!c) { put(d, lines); return; }
    put(d, [`{ ${c}:`]); put(d + 1, lines); put(d, ['}']);
  };
  let label = 0;
  const lay = (nodes: readonly Node[], d: number, then: string) => {
    for (let i = 0; i < nodes.length; i++) {
      const x = nodes[i];
      if (x.k === 'join') continue;
      if (x.k === 'text') when(d, x, [...(x.text ? [inkText(x.text)] : []), ...sets(x)]);
      else if (x.k === 'say') when(d, x, [...x.lines.map((l) => said(x.who, l)), ...sets(x)]);
      else if (x.k === 'end') { if (x.text) put(d, [`// Ending: ${comment(x.text)}`]); when(d, x, [...sets(x), '-> END']); if (!cond(x)) return; }
      else if (x.k === 'go') {
        const to = x.to ? names.scene.get(x.to) : undefined;
        if (!to) put(d, [`TODO: this ${x.to === null ? `led to a scene that is gone${x.name ? `, ${comment(x.name)}` : ''}` : 'does not lead anywhere yet'}`]);
        when(d, x, [...sets(x), to ? `-> ${to}` : '-> END']);
        if (!cond(x)) return;
      } else {
        const g = names.make(`after_${++label}`, `after_${label}`);
        for (const c of x.choices) {
          const q = cond(c), last = c.to === undefined ? g : c.to === null ? 'END' : names.scene.get(c.to)!;
          put(d, [`${(c.once ? '* ' : '+ ').repeat(d + 1)}${q ? `{ ${q} } ` : ''}[${inkText(choiceText(c))} #id:${ids.get(c.id) ?? ''}]`]);
          put(d + 1, sets(c));
          if (c.to === null) put(d + 1, ['TODO: this choice led to a scene that is gone']);
          lay(c.body, d + 1, last);
        }
        // When none of them can be shown the story goes on by itself.
        if (x.choices.every((c) => c.once || cond(c))) put(d, [`${'+ '.repeat(d + 1)}-> ${g}`]);
        put(d, [`${'- '.repeat(d + 1)}(${g})`]);
      }
    }
    put(d, [`-> ${then}`]);
  };
  out.push(`// ${comment(title)}`, '// Made by Scriptwright. A line marked #id: keeps that id for its voice file and its translations.', ...chapter(''), '');
  for (const v of story.vars) out.push(`VAR ${names.thing.get(v.id)} = ${value(v, startOf(v))}${v.note ? ` // ${comment(v.note)}` : ''}`);
  if (story.vars.length) out.push('');
  out.push(story.scenes[0] ? `-> ${names.scene.get(story.scenes[0].id)}` : '-> END');
  for (const s of story.scenes) {
    out.push('', `=== ${names.scene.get(s.id)} ===`, ...chapter(s.id), `// ${comment(sceneTitle(s))}`);
    put(0, sets(s));
    lay(s.body, 0, 'END');
  }
  // Barks are never on the path: the game asks for them by the name of the knot.
  for (const b of story.barks) {
    out.push('', `=== ${names.barks.get(b.id)} ===`, ...chapter(b.id), `// Barks${b.name ? `: ${comment(b.name)}` : ''}. Not part of the path: the game asks for them.`);
    for (const x of b.list) { if (x.when) out.push(`// When: ${comment(x.when)}`); when(0, x, x.lines.map((l) => said(x.who, l))); }
    out.push('-> DONE');
  }
  return `${out.join('\n')}\n`;
}
/** A choice with nothing written still needs words for the player. */
export const choiceText = (c: Pick<Choice, 'text' | 'n'>): string => c.text || `Choice ${c.n}`;
