// The story as a Yarn Spinner file, by the Yarn 2 language specification: a scene is a node, a choice
// is an option (->) with what follows it set in under it, and everything remembered is declared in
// the first node. What the specification has no word for (a choice offered once, having been to a scene)
// is kept in variables of its own. Pure.
import { lineIds, startOf, storyOf, valueFor } from '../model/game';
import type { Choice, GameData, GameVar, Node, Said, Test, Value } from '../model/game';
import type { Block } from '../model/ast';
import { choiceText } from './ink';
import { chapterNotes, codeNames, known, oneLine, sceneTitle } from './names';

/** Words as Yarn shows them: every sign that means something is marked with a \ before it. `lead`: they stand at the start of a line with no speaker. */
export function yarnText(t: string, lead = true): string {
  const s = oneLine(t).replace(/[\\{}#<>[\]]/g, '\\$&').replace(/\/\//g, '\\/\\/');
  return lead ? s.replace(/^[-=]/, '\\$&').replace(/:/g, '\\:') : s;
}
const comment = (t: string): string => oneLine(t);

export function writeYarn(title: string, blocks: readonly Block[], game: GameData | undefined): string {
  const story = storyOf(blocks, game), names = codeNames(story), ids = lineIds(blocks, game), notes = chapterNotes(blocks, story), chapter = (id: string): string[] => (notes.get(id) ?? []).map((t) => `// ${comment(t)}`), vars = new Map(story.vars.map((v) => [v.id, v]));
  const out: string[] = [], asked = new Set<string>(), been = new Map<string, string>(), took = new Map<string, string>();
  const look = (m: { if?: Test[] }) => { for (const t of m.if ?? []) if (t.seen && names.scene.has(t.seen)) asked.add(t.seen); };
  const walk = (nodes: readonly Node[]) => { for (const x of nodes) { if (x.k === 'group') for (const c of x.choices) { look(c); if (c.once) took.set(c.id, ''); walk(c.body); } else if (x.k !== 'join') look(x); } };
  for (const s of story.scenes) walk(s.body);
  for (const b of story.barks) b.list.forEach(look);
  for (const s of story.scenes) if (asked.has(s.id)) been.set(s.id, names.make(`been to ${s.name || `scene ${s.n}`}`, `been_${s.n}`));
  for (const id of took.keys()) took.set(id, names.make(`took_${took.size > 1 ? ids.get(id) : 'choice'}`, 'took_1'));
  const value = (v: GameVar, x: Value): string => { const y = valueFor(v.kind, x); return typeof y === 'string' ? `"${oneLine(y).replace(/[\\"]/g, '\\$&')}"` : String(y); };
  const test = (t: Test): string => {
    if (t.seen) { const k = been.get(t.seen); return k ? `$${k} == ${t.value !== false}` : String(t.value === false); }
    const v = vars.get(t.var)!, a = `$${names.thing.get(v.id)}`;
    if (v.kind === 'flag') return `${a} == ${(t.op === 'not') !== (valueFor('flag', t.value) === true)}`;
    return `${a} ${t.op === 'not' ? '!=' : v.kind === 'number' && t.op === 'least' ? '>=' : v.kind === 'number' && t.op === 'most' ? '<=' : '=='} ${value(v, t.value)}`;
  };
  const all = (list: readonly string[], by: string): string => (list.length > 1 ? list.map((x) => `(${x})`).join(by) : list[0] ?? '');
  const cond = (m: { if?: Test[]; any?: true }): string => all(known(m.if, vars).map(test), m.any ? ' or ' : ' and ');
  const offered = (c: Choice): string => all([cond(c), c.once ? `$${took.get(c.id)} == false` : ''].filter(Boolean), ' and ');
  const sets = (m: { set?: { var: string; op: string; value: Value }[] }): string[] => (m.set ?? []).flatMap((e) => {
    const v = vars.get(e.var);
    if (!v) return [];
    const a = `$${names.thing.get(v.id)}`, x = value(v, e.value);
    return [`<<set ${a} to ${v.kind === 'number' && e.op !== 'set' ? `${a} ${e.op === 'add' ? '+' : '-'} ${x.startsWith('-') ? `(${x})` : x}` : x}>>`];
  });
  const put = (d: number, lines: readonly string[]) => { for (const l of lines) out.push(`${'    '.repeat(d)}${l}`); };
  // Only what follows an option is set in: there Yarn reads the indent. An <<if>> does not need it, and some players of Yarn trip over it.
  const when = (d: number, m: { if?: Test[]; any?: true }, lines: readonly string[]) => {
    const c = cond(m);
    if (!lines.length) return;
    if (!c) put(d, lines); else { put(d, [`<<if ${c}>>`]); put(d, lines); put(d, ['<<endif>>']); }
  };
  const said = (who: string, l: Said): string[] => [...(l.how ? [`// ${comment(l.how)}`] : []), `${who ? `${yarnText(who.replace(/:/g, ' '))}: ${yarnText(l.text, false)}` : yarnText(l.text)} #line:${ids.get(l.id) ?? ''}`];
  const lay = (nodes: readonly Node[], d: number, last: readonly string[]) => {
    let open = false; // a set of options was just written: the next one must not run into it
    for (const x of nodes) {
      if (x.k === 'join') continue;
      const after = open;
      open = x.k === 'group' || (open && x.k === 'text' && !x.text && !x.set);
      if (x.k === 'text') when(d, x, [...(x.text ? [yarnText(x.text)] : []), ...sets(x)]);
      else if (x.k === 'say') when(d, x, [...x.lines.flatMap((l) => said(x.who, l)), ...sets(x)]);
      else if (x.k === 'end') { if (x.text) put(d, [`// Ending: ${comment(x.text)}`]); when(d, x, [...sets(x), '<<stop>>']); if (!cond(x)) return; }
      else if (x.k === 'go') {
        const to = x.to ? names.scene.get(x.to) : undefined;
        if (!to) put(d, [`// To do: this ${x.to === null ? `led to a scene that is gone${x.name ? `, ${comment(x.name)}` : ''}` : 'does not lead anywhere yet'}`]);
        when(d, x, [...sets(x), to ? `<<jump ${to}>>` : '<<stop>>']);
        if (!cond(x)) return;
      } else {
        // Yarn hands every option to the game, also one whose condition fails; when none holds, the whole set is passed over here.
        const each = x.choices.map(offered), guard = each.every(Boolean) ? all([...new Set(each)], ' or ') : after ? 'true' : '';
        if (guard) put(d, [`<<if ${guard}>>`]);
        x.choices.forEach((c, k) => {
          put(d, [`-> ${yarnText(choiceText(c))}${each[k] ? ` <<if ${each[k]}>>` : ''} #line:${ids.get(c.id) ?? ''}`]);
          if (c.once) put(d + 1, [`<<set $${took.get(c.id)} to true>>`]);
          put(d + 1, sets(c));
          const to = c.to ? names.scene.get(c.to) : undefined;
          lay(c.body, d + 1, c.to === undefined ? [] : to ? [`<<jump ${to}>>`] : ['// To do: this choice led to a scene that is gone', '<<stop>>']);
        });
        if (guard) put(d, ['<<endif>>']);
      }
    }
    put(d, last);
  };
  const node = (name: string) => out.push(`title: ${name}`, '---');
  out.push('');
  node('Start');
  out.push(`// ${comment(title)}`, '// Made by Scriptwright. A line marked #line: keeps that id for its voice file and its translations.', ...chapter(''));
  for (const v of story.vars) out.push(...(v.note ? [`// ${comment(v.note)}`] : []), `<<declare $${names.thing.get(v.id)} = ${value(v, startOf(v))}>>`);
  for (const n of [...been.values(), ...took.values()]) out.push(`<<declare $${n} = false>>`);
  out.push(story.scenes[0] ? `<<jump ${names.scene.get(story.scenes[0].id)}>>` : '<<stop>>', '===');
  for (const s of story.scenes) {
    node(names.scene.get(s.id)!);
    out.push(...chapter(s.id), `// ${sceneTitle(s)}`);
    if (been.has(s.id)) out.push(`<<set $${been.get(s.id)} to true>>`);
    put(0, sets(s));
    lay(s.body, 0, ['<<stop>>']);
    out.push('===');
  }
  for (const b of story.barks) {
    node(names.barks.get(b.id)!);
    out.push(...chapter(b.id), `// Barks${b.name ? `: ${comment(b.name)}` : ''}. Not part of the path: the game asks for them.`);
    for (const x of b.list) { if (x.when) out.push(`// When: ${comment(x.when)}`); when(0, x, x.lines.flatMap((l) => said(x.who, l))); }
    out.push('<<stop>>', '===');
  }
  return `${out.slice(1).join('\n')}\n`;
}
