// The guides must tell the truth: every kind of line, key, menu row and button they name exists (what
// is inside a sheet is looked for in the source here, and pressed in tests/ui.mjs), every part of
// the picture is on the page, and the practice scripts are clean ones in their own format.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkFormat } from '../features/check';
import { makeBlock as B } from '../model/ast';
import { FORMAT_IDS, GUIDED, PROFILES } from '../model/formats';
import type { PrintedType } from '../model/formats';
import { hintFor } from '../model/hints';
import { tidyScript } from '../model/tidy';
import { COMMANDS } from '../wide/commandList';
import { loadDivider } from '../book/hyphens';
import { printPages, typedPages } from '../book/pages';
import { family } from '../book/pdf';
import { Letters } from '../book/type';
import { bookSpot, firstPage } from './bookspots';
import { spotsOf } from './Picture';
import { GUIDES, bits, sentences } from './index';
import type { Guide } from './types';

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const menu = src('ui/Panel.tsx'), pcMenu = src('wide/Navigator.tsx') + src('model/bookwords.ts'), sheets = src('ui/Sheets.tsx') + src('book/Sheets.tsx') + src('book/Out.tsx') + src('planning/PlanSheets.tsx');
const tools = ['ui/App.tsx', 'wide/Bars.tsx', 'comic/Planner.tsx', 'comic/Reader.tsx', 'game/Map.tsx', 'game/Play.tsx', 'book/PagesView.tsx', 'editor/Pill.tsx'].map(src);
const PAGE_KEYS = ['Enter', 'Tab', 'Shift+Tab'];
const KINDS: PrintedType[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'];
const guides = Object.values(GUIDES) as Guide[];

describe('the guides', () => {
  it('there is one for every format that says it has one, filed under its own name', () => {
    expect(Object.keys(GUIDES).sort()).toEqual([...GUIDED].sort());
    for (const [id, g] of Object.entries(GUIDES)) { expect(g!.format).toBe(id); expect(g!.sample().format ?? 'screenplay').toBe(id); }
  });
  for (const g of guides) {
    describe(g.a, () => {
      const P = PROFILES[g.format], all = sentences(g), marks = all.flatMap(bits);
      it('names only what exists', () => {
        for (const m of marks) {
          if (m.k === 'line') expect(KINDS, m.t).toContain(m.t);
          if (m.k === 'key') expect(PAGE_KEYS.includes(m.t) || COMMANDS.some((c) => c.keys?.includes(m.t)), m.t).toBe(true);
          if (m.k === 'menu') { expect(menu.includes(`<b>${m.t}</b>`) || menu.includes(`<b>{B ? '${m.t}' : `) || menu.includes(`: '${m.t}'}</b>`), m.t).toBe(true); expect(pcMenu.includes(`'${m.t}'`) || pcMenu.includes(`>${m.t}</b>`), `${m.t} on a PC`).toBe(true); }
          if (m.k === 'in') { expect(sheets.includes(`data-act="${m.act}"`) || sheets.includes(` act="${m.act}"`) || sheets.includes(`'${m.act}')`) || (m.act.startsWith('page-') && sheets.includes(`k: '${m.act.slice(5)}'`)), m.act).toBe(true); expect(sheets, m.t).toContain(m.t); }
        }
        for (const m of marks) if (m.k === 'top') { expect(COMMANDS.some((c) => c.id === m.act) || tools.some((s) => s.includes(`data-act="${m.act}"`) || s.includes(`'${m.act}'`) || s.includes(`act: '${m.act}'`) || s.includes(`key: '${m.act}'`)) || (g.format === 'game' && src('game/StoryBar.tsx').includes(`act: '${m.act}'`) && src('game/StoryBar.tsx').includes(`'${m.t}'`)), m.act).toBe(true); }
        // A mark that was mistyped would be shown as it stands.
        for (const s of marks.filter((m) => m.k === 'text')) expect(s.t).not.toMatch(/[[\]`]|\bclick/i);
      });
      it('says what every kind of line is for, and points only at lines that are on the page', () => {
        for (const t of KINDS) expect(g.kinds[t], t).toBeTruthy();
        expect(new Set(g.parts.map((p) => p.name)).size).toBe(g.parts.length);
        // The book's picture is two pages of its own making: looked at below.
        if (g.book) return;
        const { spots, page } = spotsOf(g);
        expect(spots.map((s) => s.part.name)).toEqual(g.parts.map((p) => p.name));
        for (const s of spots) { expect(s.to).toBeLessThan(page.rows.length); expect(s.right).toBeGreaterThan(s.left); expect(s.right).toBeLessThanOrEqual(7.6); }
        expect(new Set(g.parts.map((p) => p.name)).size).toBe(g.parts.length);
      });
      it('is short enough to read: no long paragraphs, 6 to 10 steps, a few chapters', () => {
        for (const c of g.chapters) for (const p of c.parts) if ('p' in p) expect(p.p.length, p.p).toBeLessThan(330);
        expect(g.steps.length).toBeGreaterThanOrEqual(6);
        expect(g.steps.length).toBeLessThanOrEqual(10);
        for (const s of g.steps) expect(s.say.length, s.say).toBeLessThan(260);
        expect(g.chapters.length).toBeLessThanOrEqual(9);
      });
      it('has a practice script with no slips in it, that opens as it was saved', () => {
        const s = g.sample();
        expect(checkFormat(s.blocks.filter((b) => b.type !== 'note'), P)).toEqual([]);
        expect(tidyScript(JSON.parse(JSON.stringify(s)))).toEqual(JSON.parse(JSON.stringify(s)));
        // Every kind of line the picture explains is really used in it.
        for (const p of g.parts) expect(s.blocks.some((b) => b.type === p.type), p.name).toBe(true);
      });
    });
  }
  it('the comic guide and Help name every new part of the planner as it is written on it', () => {
    const planner = src('comic/Planner.tsx') + src('comic/Progress.tsx') + src('comic/say.ts') + src('comic/menu.ts') + src('comic/BookSheets.tsx') + src('comic/Reader.tsx'), help = sheets;
    for (const w of ['Read', 'Mark pages', 'Panel by panel', 'Picture', 'Rough', 'Left to right', 'Small panel over the others', 'Add a picture of the drawn page', 'Leave ', 'Turn ']) expect(planner, w).toContain(w);
    const text = sentences(GUIDES.comic!).join(' ');
    for (const w of ['Read', 'Mark pages', 'Panel by panel', 'Left to right', 'Small panel over the others']) { expect(text, w).toContain(w); expect(help, w).toContain(w); }
  });
  it('the book guide’s two pages show every part it names, and the same part on both where both have it', async () => {
    const g = GUIDES.book!, s = g.sample(), of = (f: string) => new Letters(family(Object.fromEntries((['r', 'i', 'b', 'bi'] as const).map((l, k) => [l, new Uint8Array(readFileSync(`public/fonts/${f}-${['Regular', 'Italic', 'Bold', 'BoldItalic'][k]}.ttf`))])) as never));
    const typed = firstPage((await typedPages(s, { type: of('Tinos') })).sheets), print = firstPage((await printPages(s, { type: of('EBGaramond'), divide: await loadDivider('en-us') })).sheets);
    for (const p of g.parts) expect([p.name, !!bookSpot(p, typed, s.blocks), !!bookSpot(p, print, s.blocks)]).toEqual([p.name, p.what !== 'folio', p.what !== 'head']);
  });
  it('two guides are not the same guide', () => {
    expect(new Set(guides.map((g) => g.lead)).size).toBe(guides.length);
    expect(new Set(guides.map((g) => g.sample().title)).size).toBe(guides.length);
  });
});

describe('tips on empty lines', () => {
  it('every format has one for its everyday lines, short enough for a phone, and none name a key', () => {
    for (const id of FORMAT_IDS) for (const t of ['action', 'character', 'paren', 'dialogue'] as const) {
      const tip = hintFor(PROFILES[id], [B(t, '')], 0);
      expect(tip, `${id} ${t}`).toBeTruthy();
      expect(tip!.length, tip!).toBeLessThanOrEqual(36);
      expect(tip).not.toMatch(/\b(Tab|Enter|Ctrl)\b/);
    }
  });
  it('only an empty line has one, and it moves on once there is a first', () => {
    const P = PROFILES.sitcom, one = [B('action', '')], two = [B('action', 'Rain.'), B('action', '')];
    expect(hintFor(P, two, 0)).toBeNull();
    expect(hintFor(P, one, 0)).not.toBe(hintFor(P, two, 1));
    expect(hintFor(P, [], 3)).toBeNull();
    expect(hintFor(P, [B('note', '')], 0)).toBeNull();
  });
});
