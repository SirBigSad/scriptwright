// A book: which heading is a chapter and which is a prologue, a dedication or a note about the author;
// how chapters are numbered; how many words each holds; the target and what it means per day; and the
// choices a book keeps beside its words (`Script.book`). A book is the same blocks as every script:
// 'section' is a part, 'scene' a chapter, 'action' a paragraph, 'transition' a break, 'dialogue' a
// quotation or a letter, 'paren' a line of verse, 'character' a centred line, 'shot' a subheading. Pure.
import type { Block, SceneMeta, Script } from './ast';

// ---------- headings ----------
/** Where a chapter belongs in a book. `body` holds the story; the rest are pages before and after it. */
export type Place = 'front' | 'body' | 'back';
export interface Role {
  /** 'chapter' is counted. Every other name is a heading that goes without a number. */
  role: 'chapter' | 'copyright' | 'dedication' | 'epigraph' | 'also' | 'foreword' | 'prologue' | 'epilogue' | 'interlude' | 'note' | 'after';
  place: Place;
  /** Its name is for the writer: the page is printed without a heading. */
  silent?: true;
}
const CHAPTER: Role = { role: 'chapter', place: 'body' };
const NAMED: [RegExp, Role][] = [
  [/copyright(?: page)?/, { role: 'copyright', place: 'front', silent: true }],
  [/dedication/, { role: 'dedication', place: 'front', silent: true }],
  [/epigraph/, { role: 'epigraph', place: 'front', silent: true }],
  [/also by(?: .*)?|(?:other )?books by(?: .*)?/, { role: 'also', place: 'front' }],
  [/foreword|preface|introduction/, { role: 'foreword', place: 'front' }],
  [/prologue|prelude/, { role: 'prologue', place: 'body' }],
  [/epilogue|coda/, { role: 'epilogue', place: 'body' }],
  [/interlude(?: \w+)?|intermission/, { role: 'interlude', place: 'body' }],
  [/(?:the )?(?:author|translator|editor|publisher)['’]?s['’]? note|a note (?:on|from|to|about) .*|note to the reader/, { role: 'note', place: 'back' }],
  [/afterword|acknowledge?ments?|about the authors?|appendix(?: \w+)?|glossary|bibliography|further reading|sources|end ?notes|questions for discussion/, { role: 'after', place: 'back' }],
];
const NAMES = NAMED.map(([re, r]) => [new RegExp(`^\\s*(?:${re.source})\\s*(?:$|[:.–—-](?=\\s|$))`, 'i'), r] as const);
const bare = (t: string) => t.replace(/[*_]/g, '');
/** What a chapter heading is: a chapter, unless it goes by one of the names a book has for its other pages ("Prologue", "Prologue: 1912"). */
export function roleOf(text: string): Role {
  if (!text) return CHAPTER;
  const t = bare(text);
  for (const [re, r] of NAMES) if (re.test(t)) return r;
  return CHAPTER;
}
/** The pages a book can have besides its chapters, in the order they stand in one, with a line to start from. */
export const MATTER: { name: string; about: string; start: string[]; place: Place }[] = [
  { name: 'Copyright', about: 'On the back of the title page: who owns the book, the edition, the ISBN', start: ['Copyright © {year} {author}', 'All rights reserved.', 'This is a work of fiction. Names, characters, places and events are invented or used fictitiously.'], place: 'front' },
  { name: 'Dedication', about: 'A line or two, alone on a page', start: ['For '], place: 'front' },
  { name: 'Epigraph', about: 'A short quotation before the story starts', start: [''], place: 'front' },
  { name: 'Foreword', about: 'Before the story, often by someone else', start: [''], place: 'front' },
  { name: 'Prologue', about: 'Part of the story, before chapter one. No number', start: [''], place: 'body' },
  { name: 'Epilogue', about: 'Part of the story, after the last chapter. No number', start: [''], place: 'body' },
  { name: 'Author’s note', about: 'What is true in the book, and what is not', start: [''], place: 'back' },
  { name: 'Acknowledgements', about: 'Your thanks', start: [''], place: 'back' },
  { name: 'About the author', about: 'A few lines about you', start: [''], place: 'back' },
];

/** The writer typed the counted word themselves: "Chapter Four", "CHAPTER 12: The well". Nothing is put before it. */
const TYPED = /^\s*chapter\s+(?:\d+|[ivxlc]+|[a-z]+(?:[- ][a-z]+)?)\b/i;
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** 1 One, 21 Twenty-one, 112 One hundred and twelve; from 1000 on the figure itself. */
export function countWord(n: number): string {
  if (n < 1 || n > 999 || !Number.isInteger(n)) return String(n);
  const low = (k: number) => (k < 20 ? ONES[k] : TENS[Math.floor(k / 10)] + (k % 10 ? `-${ONES[k % 10]}` : ''));
  const t = n < 100 ? low(n) : `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${low(n % 100)}` : ''}`;
  return t[0].toUpperCase() + t.slice(1);
}
/** How a chapter's number is written: "Chapter 4", "Chapter Four", "4", or not at all. */
export type NumberStyle = 'digits' | 'words' | 'plain' | 'none';
/** The number of every chapter: heading id → 1, 2, 3. Prologues and the like have none. */
export function chapterNumbers(blocks: readonly Block[]): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  for (const b of blocks) if (b.type === 'scene' && !b.omitted && roleOf(b.text).role === 'chapter') out.set(b.id, ++n);
  return out;
}
/** The counted part of every chapter's heading. A heading where the writer typed "Chapter Four" is counted too, but left as typed. */
export function bookHeads(blocks: readonly Block[], style: NumberStyle): Map<string, string> {
  const out = new Map<string, string>();
  const texts = new Map(blocks.filter((b) => b.type === 'scene').map((b) => [b.id, b.text]));
  for (const [id, n] of chapterNumbers(blocks)) {
    const text = texts.get(id)!;
    if (TYPED.test(text)) continue;
    // With numbers off, a chapter with no title would have no name at all.
    if (style === 'none') { if (!text.trim()) out.set(id, countWord(n)); continue; }
    out.set(id, style === 'plain' ? String(n) : `Chapter ${style === 'words' ? countWord(n) : n}`);
  }
  return out;
}

// ---------- breaks ----------
/** A break between scenes: nothing, or only stars, # and the like. A line of words ("Two years later") stands centred as it is. */
export const isBreak = (text: string): boolean => /^[\s*#~•·⁂❦❧☙–—-]*$/.test(text);

// ---------- words ----------
const counts = new WeakMap<Block, number>();
/** The words in a line, as a word processor counts them. Notes, summaries and breaks have none. */
export function wordsIn(b: Block): number {
  let n = counts.get(b);
  if (n === undefined) {
    n = 0;
    if (b.type !== 'note' && b.type !== 'synopsis' && b.type !== 'pageBreak' && !(b.type === 'transition' && isBreak(b.text))) for (const w of b.text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(w)) n++;
    counts.set(b, n);
  }
  return n;
}
export const bookWords = (blocks: readonly Block[]): number => { let n = 0; for (const b of blocks) n += wordsIn(b); return n; };

export interface Chapter {
  id: string; i: number; end: number; role: Role;
  /** 0 for a prologue and the like. */
  no: number;
  /** "Chapter 4", "4", or nothing. */
  label: string;
  /** The writer's own words in the heading. */
  title: string;
  words: number;
  /** The heading of the part it is in, or nothing. */
  part: string | null;
}
/** Every chapter, with its words. A place that is front matter by its name but comes after the first chapter is at the back, and the other way round. */
export function chapters(blocks: readonly Block[], style: NumberStyle = 'digits'): Chapter[] {
  const heads = bookHeads(blocks, style), nos = chapterNumbers(blocks), out: Chapter[] = [];
  let cur: Chapter | null = null, part: string | null = null, begun = false;
  blocks.forEach((b, i) => {
    if (b.type === 'section') { if (cur) cur.end = i; cur = null; part = b.id; return; }
    if (b.type === 'scene') {
      if (cur) cur.end = i;
      let role = roleOf(b.text);
      if (role.place === 'body') begun = true;
      else if (begun && role.place === 'front') role = { ...role, place: 'back' };
      else if (!begun && role.role === 'note') role = { ...role, place: 'front' };
      cur = { id: b.id, i, end: blocks.length, role, no: nos.get(b.id) ?? 0, label: heads.get(b.id) ?? '', title: b.text.trim(), words: 0, part };
      out.push(cur);
    } else if (cur) cur.words += wordsIn(b);
  });
  return out;
}
/** A chapter's name for a list or a sentence: its title, or its number where it has none. */
export const chapterName = (c: Pick<Chapter, 'label' | 'title'>): string => bare(c.title) || c.label || 'Untitled chapter';

// ---------- the choices of a book ----------
export const TRIMS = {
  '5x8': { name: '5 × 8 in', w: 5, h: 8, about: 'small and easy to hold' },
  '5.25x8': { name: '5.25 × 8 in', w: 5.25, h: 8, about: 'a common paperback' },
  '5.5x8.5': { name: '5.5 × 8.5 in', w: 5.5, h: 8.5, about: 'the usual size for a novel' },
  '6x9': { name: '6 × 9 in', w: 6, h: 9, about: 'long novels and non-fiction' },
  a5: { name: 'A5', w: 5.827, h: 8.268, about: '148 × 210 mm, common in Europe' },
  b: { name: 'B-format', w: 5.079, h: 7.795, about: '129 × 198 mm, the usual British paperback' },
} as const;
export type TrimId = keyof typeof TRIMS;
export const FACES = { garamond: { name: 'EB Garamond', about: 'classic and light on the page' }, literata: { name: 'Literata', about: 'sturdier and more open' } } as const;
export type FaceId = keyof typeof FACES;
export const ORNAMENTS: Record<'stars' | 'line' | 'dot' | 'space', { name: string; text: string }> = {
  stars: { name: 'Three stars', text: '*\u2003*\u2003*' }, line: { name: 'A short line', text: '———' }, dot: { name: 'A dot', text: '•' }, space: { name: 'An empty line', text: '' },
};
export type OrnamentId = keyof typeof ORNAMENTS;
/** Languages a book can be marked as. `hy`: the app has the rules for dividing its words at the end of a line. */
export const LANGS: { id: string; name: string; hy?: 'en-us' | 'en-gb' | 'fr' | 'de' | 'es' | 'pt' }[] = [
  { id: 'en-US', name: 'English (American)', hy: 'en-us' }, { id: 'en-GB', name: 'English (British)', hy: 'en-gb' }, { id: 'fr', name: 'French', hy: 'fr' }, { id: 'de', name: 'German', hy: 'de' },
  { id: 'es', name: 'Spanish', hy: 'es' }, { id: 'pt', name: 'Portuguese', hy: 'pt' }, { id: 'it', name: 'Italian' }, { id: 'nl', name: 'Dutch' }, { id: 'sv', name: 'Swedish' }, { id: 'da', name: 'Danish' }, { id: 'nb', name: 'Norwegian' },
  { id: 'fi', name: 'Finnish' }, { id: 'pl', name: 'Polish' }, { id: 'cs', name: 'Czech' }, { id: 'tr', name: 'Turkish' }, { id: 'ro', name: 'Romanian' }, { id: 'hu', name: 'Hungarian' }, { id: 'el', name: 'Greek' }, { id: 'ru', name: 'Russian' }, { id: 'uk', name: 'Ukrainian' },
];
/** The size a book in this face is usually set in: Literata is drawn larger on its body, so it is set smaller. */
export const usualSize = (face: FaceId | undefined): number => (face === 'literata' ? 10 : 11.5);
export const SIZES = [10, 10.5, 11, 11.5, 12, 13, 16] as const;

/** What a book keeps beside its words. Everything is left out until the writer picks it. */
export interface BookData {
  /** Words the book should come to, and the day it should be there (YYYY-MM-DD). */
  goal?: number;
  due?: string;
  /** The language of the book (LANGS). Left out: American English. */
  lang?: string;
  /** Manuscript: typewriter letters, the details at the top of the first page instead of on a title page, italics underlined, the word at the top of every page. */
  courier?: true;
  together?: true;
  under?: true;
  key?: string;
  /** Printed book: size of the page, letters, their size in points (left out: `usualSize`), the mark between scenes. */
  trim?: TrimId;
  face?: FaceId;
  size?: number;
  orn?: OrnamentId;
  /** Printed book: chapters begin on the next page, whichever side it is on, instead of always on the right. */
  anySide?: true;
  noHyphens?: true;
  noContents?: true;
  /** Blank pages are added at the end until the count divides by this. */
  multiple?: number;
  /** E-book: the cover (the id of a picture in the `pictures` store), what the shops show about the book, who publishes it. */
  cover?: string;
  about?: string;
  publisher?: string;
}
export const BOOK_KEYS = ['goal', 'due', 'lang', 'courier', 'together', 'under', 'key', 'trim', 'face', 'size', 'orn', 'anySide', 'noHyphens', 'noContents', 'multiple', 'cover', 'about', 'publisher'] as const satisfies readonly (keyof BookData)[];
/** Each choice in a word or two, for a list of what was kept after a sync. */
export const BOOK_WORDS: Record<keyof BookData, string> = {
  goal: 'the target', due: 'the deadline', lang: 'the language', courier: 'manuscript letters', together: 'where the title stands', under: 'underlining', key: 'the word on every page', trim: 'page size', face: 'letters', size: 'letter size', orn: 'the mark between scenes',
  anySide: 'where chapters begin', noHyphens: 'dividing words', noContents: 'the contents page', multiple: 'the page count', cover: 'the cover', about: 'the description', publisher: 'the publisher',
};
const has = <T extends object>(o: T, k: unknown): k is keyof T => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
export const goalOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.min(5_000_000, Math.round(v)) : undefined);
/** The stored choices put right. Undefined when nothing is chosen. */
export function tidyBook(raw: unknown): BookData | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>, b: BookData = {};
  const text = (k: 'key' | 'about' | 'publisher' | 'cover', max: number) => { const v = r[k]; if (typeof v === 'string' && v.trim()) b[k] = v.slice(0, max); };
  const goal = goalOf(r.goal);
  if (goal) b.goal = goal;
  if (typeof r.due === 'string' && DAY.test(r.due)) b.due = r.due;
  if (typeof r.lang === 'string' && r.lang !== LANGS[0].id && LANGS.some((l) => l.id === r.lang)) b.lang = r.lang;
  for (const k of ['courier', 'together', 'under', 'anySide', 'noHyphens', 'noContents'] as const) if (r[k] === true) b[k] = true;
  if (has(TRIMS, r.trim) && r.trim !== '5.5x8.5') b.trim = r.trim;
  if (has(FACES, r.face) && r.face !== 'garamond') b.face = r.face;
  if ((SIZES as readonly unknown[]).includes(r.size) && r.size !== usualSize(b.face)) b.size = r.size as number;
  if (has(ORNAMENTS, r.orn) && r.orn !== 'stars') b.orn = r.orn;
  if (r.multiple === 4 || r.multiple === 8 || r.multiple === 16) b.multiple = r.multiple;
  text('key', 60); text('about', 4000); text('publisher', 120); text('cover', 80);
  return Object.keys(b).length ? b : undefined;
}
/** The choices with a change in them; back to the usual is left out. */
export const changeBook = (old: BookData | undefined, change: { [K in keyof BookData]?: BookData[K] | undefined }): BookData | undefined => tidyBook({ ...old, ...change });
export const langOf = (b: BookData | undefined) => LANGS.find((l) => l.id === (b?.lang ?? 'en-US')) ?? LANGS[0];

// ---------- the target ----------
export interface Pace {
  words: number; goal: number;
  /** Words still to write; 0 once it is there. */
  left: number;
  /** From 0 to 1. */
  part: number;
  /** Days to the deadline, today included. 0 when it has passed; null with no deadline. */
  days: number | null;
  /** Words a day from today to be there in time. Null with no deadline, or when it has passed. */
  perDay: number | null;
}
const noon = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d, 12); };
export function pace(words: number, book: BookData | undefined, today: string): Pace | null {
  if (!book?.goal) return null;
  const left = Math.max(0, book.goal - words), days = book.due ? Math.max(0, Math.round((noon(book.due) - noon(today)) / 86400000) + 1) : null;
  return { words, goal: book.goal, left, part: Math.min(1, words / book.goal), days, perDay: days ? Math.ceil(left / days) : null };
}
/** The word count as a title page gives it: to the nearest hundred, or thousand for a novel. */
export function roundWords(n: number): number { const to = n < 1000 ? 10 : n < 17500 ? 100 : 1000; return Math.max(n ? to : 0, Math.round(n / to) * to); }

// ---------- chapters as one thing ----------
/** Begins a new chapter with line i: the paragraph the caret is in goes with it, cut at the caret where it stands inside. Null where that makes no sense. */
export function splitChapter(blocks: readonly Block[], i: number, o: number, make: (type: Block['type'], text: string) => Block, edit: (b: Block, text: string) => Block): { blocks: Block[]; id: string } | null {
  const b = blocks[i];
  if (!b || b.type === 'scene' || b.type === 'section') return null;
  const head = make('scene', ''), out = blocks.slice(), left = b.text.slice(0, o).trimEnd(), right = b.text.slice(o).trimStart();
  if (left && right && b.type !== 'note' && b.type !== 'transition') out.splice(i, 1, edit(b, left), head, make(b.type, right));
  else out.splice(left && !right ? i + 1 : i, 0, head);
  // A break that would now stand first or last in a chapter has done its work.
  const at = out.indexOf(head);
  if (out[at + 1]?.type === 'transition' && isBreak(out[at + 1].text)) out.splice(at + 1, 1);
  else if (out[at - 1]?.type === 'transition' && isBreak(out[at - 1].text)) out.splice(at - 1, 1);
  return { blocks: out, id: head.id };
}
/** Joins a chapter with the one before: its heading goes. Its title is handed back, so the writer can be told. Null for the first of the book or of a part. */
export function joinChapter(blocks: readonly Block[], id: string): { blocks: Block[]; title: string; into: string } | null {
  const i = blocks.findIndex((b) => b.id === id && b.type === 'scene');
  if (i < 1) return null;
  for (let k = i - 1; k >= 0; k--) {
    if (blocks[k].type === 'section') return null;
    if (blocks[k].type === 'scene') return { blocks: [...blocks.slice(0, i), ...blocks.slice(i + 1)], title: blocks[i].text.trim(), into: blocks[k].id };
  }
  return null;
}
/** Where a page of front or back matter goes: before what comes after it in a book, or at the end. The place it belongs before, or null for the end. */
export function placeFor(blocks: readonly Block[], name: string): string | null {
  const at = MATTER.findIndex((m) => m.name === name), all = chapters(blocks);
  if (at < 0) return null;
  const rank = (c: Chapter): number => {
    const k = MATTER.findIndex((m) => roleOf(m.name).role === c.role.role && (c.role.role !== 'after' || bare(c.title).toLowerCase().startsWith(m.name.toLowerCase())));
    return c.role.role === 'chapter' || c.role.role === 'interlude' ? 4.5 : k < 0 ? (c.role.place === 'front' ? 3 : 9) : k;
  };
  const next = all.find((c) => rank(c) > at);
  if (!next) return null;
  // Before the part a chapter opens, not between the part and its first chapter.
  const first = next.part && !all.some((c) => c.part === next.part && c.i < next.i) ? next.part : null;
  return first ?? next.id;
}

/** Names of the people in the cast who are named in a chapter, for its card. Looks for whole words. */
export function peopleIn(blocks: readonly Block[], from: number, end: number, names: readonly string[]): string[] {
  if (!names.length) return [];
  const left = new Map(names.map((n) => [n, new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')])), out: string[] = [];
  for (let i = from; i < end && left.size; i++) for (const [n, re] of left) if (re.test(blocks[i].text)) { out.push(n); left.delete(n); }
  return names.filter((n) => out.includes(n));
}
/** How far a chapter is with its own target, 0 to 1, or null with none. */
export const chapterPart = (words: number, m: SceneMeta | undefined): number | null => (m?.goal ? Math.min(1, words / m.goal) : null);
export const isBook = (s: Pick<Script, 'format'> | null | undefined): boolean => s?.format === 'book';
