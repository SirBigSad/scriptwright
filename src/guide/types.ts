// The guides: "How a stage play works". Each format's guide is plain data, shown by one set of
// screens (GuideSheet.tsx, Coach.tsx) on a phone and on a PC. A new format needs one new data file,
// an entry in index.ts and its id in GUIDED (model/formats.ts). Pure.
//
// Words in the guides may name real things in the app. They are written as marks, never typed out,
// so that a test can look each of them up (guide.test.ts, and "The guides" in tests/ui.mjs):
//   [line:paren]                 the pill's button for that kind of line, by its name in the format
//   [key:Shift+Tab]              a key: one the page itself knows, or one from the PC's list of commands
//   [menu:Look]                  a row of the menu
//   [in:files/export-clean|Save] a button inside a sheet: the sheet's id, the button's data-act, its words
//   [top:pages|Page view]        a button in plain view (the top bar, the pill), by its data-act
//   `typed text`                 something to type, or that stands on the page
import type { Block } from '../model/ast';
import type { FormatId, PrintedType } from '../model/formats';
import type { Script } from '../model/ast';

/** One named part of the picture of a page: which printed line it points at, and what it is. */
export interface PagePart {
  /** The nth block of this kind in the sample (from 0). */
  type: PrintedType;
  nth?: number;
  /** Not the line itself but what the app puts beside or under it. */
  what?: 'who' | 'number' | 'page' | 'lyric' | 'entrance' | 'leads' | 'sets' | 'if' | 'head' | 'folio' | 'slant';
  name: string;
  says: string;
  /** A graphic novel's and a game script's: the same number stands on the drawn page, or on the map, at the thing itself. */
  art?: true;
}
export interface Slip { no: string; yes: string; why: string }
export type Part =
  | { p: string }
  | { list: string[] }
  /** The labelled picture of a real page. */
  | { picture: true }
  /** Every kind of line: its button, what it is for, what Enter makes after it. */
  | { kinds: true }
  | { slips: Slip[] }
  | { words: [string, string][] }
  /** How long a script of this kind is, and how long the open one is. */
  | { length: true }
  /** The practice comic as facing pages, with its page turn marked. */
  | { openings: true }
  /** How many words and panels are comfortable, from model/comic.ts. */
  | { limits: true };
export interface Chapter { id: string; title: string; parts: Part[] }

/** What a step of the walkthrough waits for. Without one it only waits for Next. */
export type Done =
  /** One more line of this kind with words in it than when the step began. */
  | { made: PrintedType }
  | { sung: true }
  | { view: 'pages' | 'write' | 'planner' | 'story' | 'play' }
  /** One more choice, or go-to line, that leads somewhere than when the step began. */
  | { linked: true }
  /** One more panel with a drawing than when the step began. */
  | { drawn: true }
  | { sheet: 'check' | 'files' | 'front' | 'look' };
export interface Step {
  say: string;
  /** The control to point at. */
  at?: { line: PrintedType } | { act: string };
  done?: Done;
}
export interface Guide {
  format: FormatId;
  /** "a stage play", for titles and sentences. */
  a: string;
  /** Two or three sentences at the very top. */
  lead: string;
  parts: PagePart[];
  /** What each kind of line is for. */
  kinds: Partial<Record<PrintedType, string>>;
  chapters: Chapter[];
  steps: Step[];
  sample: () => Script;
  /** The practice script has layouts and drawings (comicart.ts), and the picture shows the drawn page too. */
  comic?: true;
  /** The picture shows the first scene on the branch map too. */
  game?: true;
  /** The picture is two pages of the practice book: the manuscript and the printed one. */
  book?: true;
}
export type Made = (type: Block['type'], text?: string) => Block;
