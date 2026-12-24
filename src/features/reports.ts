// Reports read out of the script: who speaks how much, where scenes are set, and the scene list. Pure.
import type { Block, Script } from '../model/ast';
import { eighths } from '../pagination/paginate';
import type { PageLayout } from '../pagination/paginate';
import { SCREENPLAY, isSpread, scenesFor } from '../model/formats';
import type { Profile } from '../model/formats';
import { charName, heading, scenes } from '../model/rules';
import { plain } from '../formats/emphasis';

/** A first line as a reader would see it: no emphasis marks, no centring arrows. */
const clean = (t: string) => plain(t.replace(/^\s*>\s*([\s\S]*?)\s*<\s*$/, '$1'));

export interface CharacterRow { name: string; speeches: number; words: number; scenes: number; first: string }
export interface PlaceRow { place: string; scenes: number; int: number; ext: number; rows: number }
export interface SceneLine {
  n: string; head: string; page: string; length: string; who: string[];
  /** A comic script only: the panels on this page, its balloons (captions and sound effects too) and the words in them. */
  panels?: number; balloons?: number; lettered?: number;
}
export interface Report {
  characters: CharacterRow[]; places: PlaceRow[]; sceneList: SceneLine[];
  totals: {
    pages: number; scenes: number; words: number; dialogue: number; action: number;
    /** A comic script only: all its panels, and the most on one page. */
    panels?: number; mostPanels?: number;
  };
  /** What the format calls a scene: one, many ("page", "pages" in a comic script). */
  unit?: [string, string];
}
const count = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export function report(blocks: readonly Block[], layout: PageLayout | null, P: Profile = SCREENPLAY): Report {
  const rows = scenesFor(blocks, P);
  const comic = P.id === 'comic';
  let panelsAll = 0, mostPanels = 0;
  const chars = new Map<string, CharacterRow & { in: Set<string> }>();
  const places = new Map<string, PlaceRow>();
  const sceneList: SceneLine[] = [];
  let words = 0, dialogue = 0, action = 0;
  // Printed rows of each scene, for its length.
  const used = new Map<string, number>();
  if (layout) {
    const owner = new Map<string, string>();
    for (const s of rows) for (let i = s.i; i < s.end; i++) owner.set(blocks[i].id, s.id);
    for (const p of layout.pages) for (const r of p.rows) { const o = r.blockId ? owner.get(r.blockId) : undefined; if (o) used.set(o, (used.get(o) ?? 0) + 1); }
  }
  for (const s of rows) {
    const h = heading(s.head);
    const len = used.get(s.id) ?? 0;
    if (h.place && P.intExt) {
      const p = places.get(h.place) ?? { place: h.place, scenes: 0, int: 0, ext: 0, rows: 0 };
      p.scenes++; p.rows += len;
      if (/INT/.test(h.pre)) p.int++;
      if (/EXT/.test(h.pre)) p.ext++;
      places.set(h.place, p);
    }
    const line: SceneLine = { n: s.n, head: s.head || 'UNTITLED SCENE', page: layout ? String(layout.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? '') : '', length: layout ? eighths(len, layout.perPage) : '', who: s.who };
    sceneList.push(line);
    if (comic) {
      line.panels = 0; line.balloons = 0; line.lettered = 0;
      for (let i = s.i + 1; i < s.end; i++) {
        if (blocks[i].type === 'shot') line.panels++;
        else if (blocks[i].type === 'character' && blocks[i].text.trim()) line.balloons++;
        else if (blocks[i].type === 'dialogue') line.lettered += count(blocks[i].text);
      }
      panelsAll += line.panels;
      mostPanels = Math.max(mostPanels, line.panels);
    }
    let speaker = '';
    for (let i = s.i; i < s.end; i++) {
      const b = blocks[i];
      if (b.type === 'character') {
        speaker = charName(b.text);
        if (!speaker) continue;
        const c = chars.get(speaker) ?? { name: speaker, speeches: 0, words: 0, scenes: 0, first: s.n, in: new Set<string>() };
        c.speeches++; c.in.add(s.id);
        chars.set(speaker, c);
      } else if (b.type === 'dialogue') {
        const n = count(b.text);
        dialogue += n;
        const c = chars.get(speaker);
        if (c) c.words += n;
      } else if (b.type !== 'paren') speaker = '';
    }
  }
  for (const b of blocks) {
    if (b.type === 'note' || b.type === 'pageBreak') continue;
    words += count(b.text);
    if (b.type === 'action') action += count(b.text);
  }
  return {
    characters: [...chars.values()].map(({ in: set, ...c }) => ({ ...c, scenes: set.size })).sort((a, b) => b.words - a.words || b.speeches - a.speeches || a.name.localeCompare(b.name)),
    places: [...places.values()].sort((a, b) => b.scenes - a.scenes || a.place.localeCompare(b.place)),
    sceneList,
    totals: { pages: layout?.pages.length ?? 0, scenes: P.id === 'game' ? rows.filter((r) => r.n).length : comic ? rows.reduce((n, r) => n + (isSpread(blocks[r.i].text) ? 2 : 1), 0) : rows.length, words, dialogue, action, ...(comic ? { panels: panelsAll, mostPanels } : {}) },
    ...(P.id === 'screenplay' ? {} : { unit: P.unit }),
  };
}

const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n - 1) + ' ' : s + ' '.repeat(n - s.length));
/** The report as plain text, for a file or for printing. */
export function reportText(title: string, r: Report, perPage = 54): string {
  const comic = r.totals.panels !== undefined;
  const out: string[] = [title.toUpperCase(), '', comic
    ? `${r.totals.scenes} ${r.totals.scenes === 1 ? 'page' : 'pages'} · ${r.totals.panels} ${r.totals.panels === 1 ? 'panel' : 'panels'} (most on one page: ${r.totals.mostPanels}) · ${r.totals.dialogue} words in balloons · ${r.totals.pages} typed ${r.totals.pages === 1 ? 'page' : 'pages'}`
    : `${r.totals.pages} ${r.totals.pages === 1 ? 'page' : 'pages'} · ${r.totals.scenes} scenes · ${r.totals.words} words (${r.totals.dialogue} spoken, ${r.totals.action} action)`, ''];
  const U = (r.unit?.[1] ?? 'scenes').replace(/^./, (c) => c.toUpperCase());
  out.push('CHARACTERS', pad('Name', 24) + pad(comic ? 'Balloons' : 'Speeches', 10) + pad('Words', 8) + pad(U, 8) + 'First in');
  for (const c of r.characters) out.push(pad(c.name, 24) + pad(String(c.speeches), 10) + pad(String(c.words), 8) + pad(String(c.scenes), 8) + c.first);
  if (r.places.length || !r.unit) out.push('', 'PLACES', pad('Place', 32) + pad('Scenes', 8) + pad('INT', 5) + pad('EXT', 5) + 'Length');
  for (const p of r.places) out.push(pad(p.place, 32) + pad(String(p.scenes), 8) + pad(String(p.int), 5) + pad(String(p.ext), 5) + eighths(p.rows, perPage));
  if (comic) {
    out.push('', 'PAGES', pad('Panels', 8) + pad('Balloons', 10) + pad('Words', 7) + 'Page');
    for (const s of r.sceneList) { out.push(pad(String(s.panels ?? 0), 8) + pad(String(s.balloons ?? 0), 10) + pad(String(s.lettered ?? 0), 7) + s.head); if (s.who.length) out.push(' '.repeat(25) + s.who.join(', ')); }
    return out.join('\n') + '\n';
  }
  out.push('', U.toUpperCase(), pad('No.', 6) + pad('Page', 6) + pad('Length', 8) + 'Heading');
  for (const s of r.sceneList) { out.push(pad(s.n, 6) + pad(s.page, 6) + pad(s.length, 8) + s.head); if (s.who.length) out.push(' '.repeat(20) + s.who.join(', ')); }
  return out.join('\n') + '\n';
}

/** One index card for printing. */
export interface PrintCard { no: string; head: string; text: string; foot: string; color?: string }

const STATUS = { idea: 'Idea', draft: 'Draft', done: 'Done' } as const;
type Planned = Pick<Script, 'scenes' | 'beats' | 'plots'>;

/** The scene cards as they are on the board, in script order. */
export function sceneCards(blocks: readonly Block[], layout: PageLayout | null, script: Planned, P: Profile = SCREENPLAY): PrintCard[] {
  const r = report(blocks, layout, P);
  return scenesFor(blocks, P).map((s, k) => {
    const m = script.scenes[s.id];
    const line = r.sceneList[k];
    const foot = [line.page && `p.${line.page}`, line.length, m?.beatId && script.beats.find((b) => b.id === m.beatId)?.title, m?.status && STATUS[m.status],
      ...(m?.plots ?? []).map((id) => script.plots.find((p) => p.id === id)?.name)].filter(Boolean).join(' · ');
    return { no: s.n, head: s.head || 'UNTITLED SCENE', text: blocks[s.i].omitted ? 'Omitted' : m?.synopsis || clean(s.syn) || '', foot, color: m?.color };
  });
}
/** The beats as cards, in board order. */
export function beatCards(blocks: readonly Block[], script: Planned, lettered = false): PrintCard[] {
  const rows = scenes(blocks, lettered);
  return script.beats.map((b, k) => {
    const mine = rows.filter((s) => script.scenes[s.id]?.beatId === b.id).map((s) => s.n);
    return { no: String(k + 1), head: b.title || 'Untitled beat', text: b.text, foot: mine.length ? `Scenes ${mine.join(', ')}` : 'No scene yet', color: b.color };
  });
}
/** The outline as lines of text: acts, then each scene with its page, its length and what happens. */
export function outlineLines(blocks: readonly Block[], layout: PageLayout | null, script: Planned, P: Profile = SCREENPLAY): string[] {
  const r = report(blocks, layout, P);
  const rows = scenesFor(blocks, P);
  const out: string[] = [];
  let k = 0;
  blocks.forEach((b, i) => {
    if (b.type === 'section') out.push('', b.text.toUpperCase(), '');
    if (b.type !== 'scene' || rows[k]?.i !== i) return;
    const s = rows[k], line = r.sceneList[k++], m = script.scenes[s.id];
    out.push(pad(s.n, 6) + line.head + (line.page ? `   p.${line.page}` : '') + (line.length ? `, ${line.length}` : ''));
    const text = b.omitted ? 'Omitted' : m?.synopsis || clean(s.syn);
    if (text) out.push(' '.repeat(6) + text.replace(/\s+/g, ' '));
  });
  while (out[0] === '') out.shift();
  return out;
}
