// What a comic script says, read page by page and panel by panel, and how much of it fits. One place
// for the checker, the page planner and the guide, so they always say the same. Pure.
import { makeBlock } from './ast';
import type { Block } from './ast';
import { isSpread } from './formats';
import { toRuns } from '../formats/emphasis';
import { charName } from './rules';
import type { Way } from './planner';

/** Habits, not rules: about as much as fits before the lettering hides the art. */
export const BALLOON = 25, PANEL = 35, PANEL_MOST = 50, PAGE = 210, BALLOONS = 3, PANELS = 7;

export type Lettering = 'balloon' | 'caption' | 'sound';
/** How a balloon is drawn, from the bracket under the name or in it: MAYA (WHISPER). */
export type Voice = 'plain' | 'thought' | 'whisper' | 'burst' | 'off';

export interface Said {
  /** The speaker line: it names the balloon. Words with no speaker line above them go by their own line. */
  id: string;
  /** Its number on the page, 1, 2, 3, as the script prints it; 0 for words with no speaker, which the script does not number. */
  no: number;
  /** MAYA, CAPTION or SFX as it was typed, without the bracket. */
  who: string;
  how: string;
  kind: Lettering;
  voice: Voice;
  text: string;
  /** The words with their marks for heavy and slanted letters. */
  raw: string;
  words: number;
  /** The lines the words are in. */
  lines: string[];
}
export interface PanelRow {
  /** The panel heading, or null for what stands on a page before its first panel. */
  id: string | null;
  /** 1, 2, 3 on its page; 0 for what stands before the first panel. */
  n: number;
  /** What the writer added to the heading. */
  head: string;
  /** What the artist draws: the words on the heading's own line first, then the lines under it. Whoever shows a description reads this. */
  text: string;
  said: Said[];
  words: number;
}
export interface ComicPage {
  id: string;
  /** Its number in the comic: a spread has this one and the next. */
  n: number;
  spread: boolean;
  /** What the writer added to the heading. */
  head: string;
  /** The chapter it opens in. */
  chapter: string;
  /** A description straight under the page heading, before any panel. */
  text: string;
  panels: PanelRow[];
  words: number;
  omitted: boolean;
}

export const wordsIn = (text: string): number => (text.match(/[^\s]*[\p{L}\p{N}][^\s]*/gu) ?? []).length;
const strip = (text: string): string => (/[[*_]/.test(text) ? toRuns(text.replace(/\[\[[\s\S]*?\]\]/g, '')).map((r) => r.text).join('') : text).replace(/\s+/g, ' ').trim();
/** A line's words without their marks, and how many there are. A block is never changed in place, so this holds for as long as it lives. */
const known = new WeakMap<Block, { text: string; words: number }>();
const wordsOfLine = (b: Block): { text: string; words: number } => {
  let k = known.get(b);
  if (!k) { const text = strip(b.text); k = { text, words: b.type === 'dialogue' ? wordsIn(text) : 0 }; known.set(b, k); }
  return k;
};
const plain = (b: Block): string => wordsOfLine(b).text;

export function letteringOf(name: string): Lettering {
  if (/^(SFX|FX|SOUND|SOUND EFFECT)\b/.test(name)) return 'sound';
  return /^(CAP|CAPTION|NARRATION|NARRATOR|TITLE|CREDITS|LOCATOR)\b/.test(name) ? 'caption' : 'balloon';
}
function voiceOf(how: string): Voice {
  if (/THOUGHT|THINK/.test(how)) return 'thought';
  if (/WHISPER|WEAK|SMALL|QUIET|MUTTER/.test(how)) return 'whisper';
  if (/BURST|SHOUT|YELL|SCREAM|LOUD/.test(how)) return 'burst';
  return /\bOFF\b|\bO\.?S\b|\bO\.?P\b/.test(how) ? 'off' : 'plain';
}

/** What a page was last read from, by its heading. The lines are compared, so an edit on one page reads only that one again. */
const pageOf = new WeakMap<Block, { lines: readonly Block[]; n: number; chapter: string; page: ComicPage }>();

/** The whole script as comic pages. Lines before the first page heading belong to none: `beforePages` reads them. A page whose lines are the same is the same object as the last time: it is only ever read. */
export function comicPages(blocks: readonly Block[]): ComicPage[] {
  const out: ComicPage[] = [];
  let n = 0, chapter = '';
  for (let i = 0; i < blocks.length;) {
    const top = blocks[i];
    if (top.type === 'section') chapter = top.text.replace(/^#+\s*/, '').trim();
    if (top.type !== 'scene') { i++; continue; }
    const was = pageOf.get(top);
    let end = i + 1, inside = chapter, same = !!was && was.n === n && was.chapter === chapter;
    for (; end < blocks.length && blocks[end].type !== 'scene'; end++) {
      if (same && was!.lines[end - i] !== blocks[end]) same = false;
      if (blocks[end].type === 'section') inside = blocks[end].text.replace(/^#+\s*/, '').trim();
    }
    // Its last line has to have been the last one then too.
    if (same) same = was!.lines.length === end - i;
    const page = same ? was!.page : readPage(blocks.slice(i, end), n, chapter);
    if (!same) pageOf.set(top, { lines: blocks.slice(i, end), n, chapter, page });
    out.push(page);
    n += page.spread ? 2 : 1; chapter = inside; i = end;
  }
  return out;
}
/** What is written above the first page heading, read as a page (number 0) that is in no plan and no drawn book; null when there are no words there. */
export function beforePages(blocks: readonly Block[]): ComicPage | null {
  const i = blocks.findIndex((b) => b.type === 'scene'), lines = i < 0 ? blocks : blocks.slice(0, i);
  if (!lines.some((b) => PRINTED.includes(b.type) && plain(b))) return null;
  return { ...readPage([makeBlock('scene', ''), ...lines], 0, ''), id: '', n: 0 };
}
/** Stands in for the name over words that have no speaker line. */
export const NOT_NAMED = 'SPEAKER NOT NAMED';
/** A panel heading's own words, without a "PANEL 3:" the writer typed out. */
const saidOn = (head: string): string => head.replace(/^panels?(?:\s*$|\s+(?:\d+[a-z]?|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b\s*[.:,–—-]*\s*)/i, '');
const PRINTED = ['shot', 'action', 'character', 'paren', 'dialogue', 'transition'];
export const BEFORE = 'Before page one';
function readPage(lines: readonly Block[], n: number, chapter: string): ComicPage {
  const top = lines[0];
  const page: ComicPage = { id: top.id, n: n + 1, spread: isSpread(top.text), head: plain(top), chapter, text: '', panels: [], words: 0, omitted: !!top.omitted };
  let panel: PanelRow | null = null, said: Said | null = null, no = 0, count = 0, bracket = '';
  const texts = (a: string, b: string) => (a ? `${a}\n${b}` : b);
  for (const b of lines.slice(1)) {
    if (b.type === 'section') { said = null; continue; }
    if (b.type === 'note' || b.type === 'synopsis' || b.type === 'pageBreak' || b.type === 'transition') continue;
    if (b.type === 'shot') { said = null; bracket = ''; panel = { id: b.id, n: ++count, head: plain(b), text: saidOn(plain(b)), said: [], words: 0 }; page.panels.push(panel); continue; }
    const text = plain(b);
    if (b.type === 'action') { said = null; bracket = ''; if (!text) continue; if (panel) panel.text = texts(panel.text, text); else page.text = texts(page.text, text); continue; }
    if (!panel) { panel = { id: null, n: 0, head: '', text: '', said: [], words: 0 }; page.panels.push(panel); }
    // Words with no speaker above them are lettered all the same: nothing that is said may go missing.
    if (!said && text && b.type === 'dialogue') {
      said = { id: b.id, no: 0, who: NOT_NAMED, how: bracket, kind: 'balloon', voice: voiceOf(bracket), text: '', raw: '', words: 0, lines: [] };
      panel.said.push(said);
    }
    if (b.type !== 'paren') bracket = '';
    if (b.type === 'character') {
      if (!text) { said = null; continue; }
      const up = text.toUpperCase(), how = [...up.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(' '), who = up.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
      const kind = letteringOf(who);
      said = { id: b.id, no: ++no, who: kind === 'balloon' ? charName(up) || who : who, how, kind, voice: voiceOf(how), text: '', raw: '', words: 0, lines: [] };
      panel.said.push(said);
    } else if (said && b.type === 'paren') { const how = text.replace(/^\(|\)$/g, '').toUpperCase(); said.how = said.how ? `${said.how} ${how}` : how; said.voice = voiceOf(said.how); }
    else if (b.type === 'paren') bracket = text.replace(/^\(|\)$/g, '').toUpperCase();
    else if (said && b.type === 'dialogue' && text) {
      const w = wordsOfLine(b).words;
      said.text = said.text ? `${said.text} ${text}` : text; said.raw = said.raw ? `${said.raw} ${b.text}` : b.text; said.lines.push(b.id); said.words += w;
      // A sound effect is part of the art: its letters are not counted with what is read.
      if (said.kind !== 'sound') { panel.words += w; page.words += w; }
    }
  }
  return page;
}
export const panelIds = (p: ComicPage): string[] => p.panels.map((x) => x.id).filter((x): x is string => !!x);
/** "Page 4", "Pages 4 and 5". */
export const pageName = (p: Pick<ComicPage, 'n' | 'spread'>): string => (p.spread ? `Pages ${p.n} and ${p.n + 1}` : `Page ${p.n}`);
/** The last page the reader sees before turning: an odd one, whichever way the book is read. In a scroll nothing is turned. */
export const beforeTurn = (p: Pick<ComicPage, 'n' | 'spread'>, way: Way = 'ltr'): boolean => way !== 'down' && !p.spread && p.n % 2 === 1;
/** The side of the open book a page is on. */
export const sideOf = (p: Pick<ComicPage, 'n'>, way: Way = 'ltr'): 'left' | 'right' => ((p.n % 2 === 1) === (way === 'rtl') ? 'left' : 'right');

/** Something on a page that is over the usual habit, with the line it is about. */
export interface Habit { id: string; kind: 'balloon' | 'panel' | 'balloons' | 'page' | 'panels' | 'spread'; what: string }
export function habits(p: ComicPage, way: Way = 'ltr'): Habit[] {
  const out: Habit[] = [];
  if (p.omitted) return out;
  if (p.spread && p.n % 2 && way !== 'down') out.push({ id: p.id, kind: 'spread', what: `Pages ${p.n} and ${p.n + 1} are not side by side in the book: a spread needs to begin on an even page, the ${way === 'rtl' ? 'right' : 'left'}-hand one. Move it one page, or add a page before it` });
  const count = panelIds(p).length;
  if (count > PANELS * (p.spread ? 2 : 1)) out.push({ id: p.id, kind: 'panels', what: `${count} panels on one page. Most pages hold five to seven` });
  if (p.words > PAGE * (p.spread ? 2 : 1)) out.push({ id: p.id, kind: 'page', what: `${p.words} words on this page. Past about ${PAGE}, the art gets crowded` });
  for (const x of p.panels) {
    const at = x.id ?? p.id, name = x.id ? `Panel ${x.n}` : 'The top of the page';
    if (x.words > PANEL_MOST) out.push({ id: at, kind: 'panel', what: `${name} has ${x.words} words. About ${PANEL} is comfortable, ${PANEL_MOST} is a lot` });
    if (x.said.filter((s) => s.kind !== 'sound').length > BALLOONS) out.push({ id: at, kind: 'balloons', what: `${name} has ${x.said.filter((s) => s.kind !== 'sound').length} balloons and captions. Three is usually plenty` });
    for (const s of x.said) if (s.kind !== 'sound' && s.words > BALLOON) out.push({ id: s.lines[0] ?? s.id, kind: 'balloon', what: `${s.words} words in one balloon. About ${BALLOON} reads easily: could it be two?` });
  }
  return out;
}
