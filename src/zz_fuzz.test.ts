import { describe, expect, it } from 'vitest';
import type { Block, Script } from './model/ast';
import { newRevisions } from './model/ast';
import { mergeScript } from './sync/merge';

const T0 = '2026-01-01T10:00:00.000Z';
const blk = (id: string, type: Block['type'], text: string, at = T0, rev = 1, dev = 'base'): Block => ({ id, type, text, rev, updatedAt: at, deviceId: dev });
function mk(blocks: Block[], at = T0, rev = 1): Script {
  return { v: 2, id: 'S', title: 'T', titlePage: { title: 'T', credit: '', author: '', source: '', draft: '', contact: '' }, blocks, scenes: {}, paper: 'letter', beats: [], revisions: newRevisions(), pins: [], voices: {}, plots: [], cast: {}, rev, createdAt: T0, updatedAt: at } as Script;
}
let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const ri = (n: number) => Math.floor(rnd() * n);
let uniq = 0;
function mutate(s: Script, dev: string, day: number): { s: Script; made: string[] } {
  let blocks = s.blocks.slice();
  const made: string[] = [];
  let tick = 0;
  const at = () => `2026-01-0${day}T10:00:${String(10 + tick++).padStart(2, '0')}.000Z`;
  const n = 1 + ri(4);
  for (let k = 0; k < n; k++) {
    const op = ri(6);
    const lines = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.type !== 'scene');
    if (op === 0 && lines.length) { const x = lines[ri(lines.length)]; const t = `${dev} edit ${uniq++}`; made.push(t); blocks[x.i] = { ...x.b, text: t, rev: x.b.rev + 1, updatedAt: at(), deviceId: dev }; }
    else if (op === 1 && lines.length) { const x = lines[ri(lines.length)]; blocks.splice(x.i, 1); }
    else if (op === 2) { const t = `${dev} new ${uniq++}`; made.push(t); blocks.splice(1 + ri(blocks.length), 0, blk(`n${uniq}`, 'action', t, at(), 1, dev)); }
    else if (op === 3 && lines.length) { const x = lines[ri(lines.length)]; blocks.splice(x.i, 1); blocks.splice(1 + ri(blocks.length), 0, x.b); }
    else if (op === 4) { const hs = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.type === 'scene' && x.i > 0); if (hs.length) { const h = hs[ri(hs.length)]; let e = h.i + 1; while (e < blocks.length && blocks[e].type !== 'scene') e++; blocks.splice(h.i, e - h.i); } }
    else if (op === 5) { const hs = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.type === 'scene'); const h = hs[ri(hs.length)]; const t = `INT. ${dev} HEAD ${uniq++}`; made.push(t); blocks[h.i] = { ...h.b, text: t, rev: h.b.rev + 1, updatedAt: at(), deviceId: dev }; }
  }
  // a side's "made" texts that it later deleted itself don't count
  const have = new Set(blocks.map((b) => b.text));
  return { s: { ...s, blocks, rev: s.rev + 1, updatedAt: at() }, made: made.filter((t) => have.has(t)) };
}
describe('fuzz', () => {
  it('never loses', () => {
    const fails: string[] = [];
    for (let run = 0; run < 20000 && fails.length < 5; run++) {
      seed = run + 1;
      const base = mk(['s1', 's2', 's3'].flatMap((id) => [blk(id, 'scene', `INT. ${id}`), ...['a', 'b', 'c', 'd'].map((w) => blk(id + w, 'action', `${id} ${w}`))]));
      const a = mutate(base, 'A', 2), b = mutate(base, 'B', 3);
      for (const [m, t, dir] of [[a, b, 'ab'], [b, a, 'ba']] as const) {
        let r;
        try { r = mergeScript(base, m.s, t.s, { at: '2026-01-05T08:30:00.000Z', mine: 'M', theirs: 'T' }); } catch (e) { fails.push(`run ${run} ${dir} threw ${(e as Error).message}`); continue; }
        const live = new Set(r.script.blocks.map((x) => x.text));
        const all = new Set([...live, ...r.kept.flatMap((k) => (k.blocks ?? []).map((x) => x.text)), ...Object.values(r.script.scenes).flatMap((sm) => (sm.takes ?? []).flatMap((tk) => tk.blocks.map((x) => x.text)))]);
        for (const txt of [...m.made, ...t.made]) if (!all.has(txt)) fails.push(`run ${run} ${dir}: lost "${txt}"\nBASE ${base.blocks.map((x) => x.id).join(' ')}\nMINE ${m.s.blocks.map((x) => x.id + '=' + x.text).join(' | ')}\nTHEIRS ${t.s.blocks.map((x) => x.id + '=' + x.text).join(' | ')}\nOUT ${r.script.blocks.map((x) => x.id + '=' + x.text).join(' | ')}`);
        const ids = r.script.blocks.map((x) => x.id);
        if (new Set(ids).size !== ids.length) fails.push(`run ${run} ${dir}: duplicate ids`);
        // untouched on both sides must stay
        const A = new Map(m.s.blocks.map((x) => [x.id, x])), B = new Map(t.s.blocks.map((x) => [x.id, x]));
        for (const z of base.blocks) if (A.get(z.id)?.text === z.text && B.get(z.id)?.text === z.text && !all.has(z.text)) fails.push(`run ${run} ${dir}: dropped untouched ${z.id}\nMINE ${m.s.blocks.map((x) => x.id + '=' + x.text).join(' | ')}\nTHEIRS ${t.s.blocks.map((x) => x.id + '=' + x.text).join(' | ')}\nOUT ${r.script.blocks.map((x) => x.id + '=' + x.text).join(' | ')}`);
      }
    }
    expect(fails.join('\n\n')).toBe('');
  }, 120000);
});
