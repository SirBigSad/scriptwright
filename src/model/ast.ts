// The script as typed blocks. This is the one source of truth: the page on screen, the PDF and every
// file format are made from it, and never the other way round.
import type { BookData } from './book';
import type { GameData } from './game';
import type { ComicPlan } from './planner';

export type BlockType =
  | 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot'
  | 'note' | 'section' | 'synopsis' | 'pageBreak';

export const BLOCK_TYPES: readonly BlockType[] = [
  'scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot', 'note', 'section', 'synopsis', 'pageBreak',
];

/** A kept earlier wording of one line. */
export interface Take { id: string; text: string; at: string }

/** What a Final Draft file said about a paragraph that Scriptwright has no field for. */
export interface FdxKeep {
  /** Extra attributes of the Paragraph, written back unchanged. */
  attrs?: Record<string, string>;
  /** The paragraph exactly as it stood in the file… */
  raw?: string;
  /** …valid only while the block still matches this key (type, text, number, dual side). */
  rawKey?: string;
}

export interface Block {
  /** Never reused, never changed. */
  id: string;
  type: BlockType;
  /** Plain text. Emphasis is written the Fountain way: *italic*, **bold**, _underline_. */
  text: string;
  /** Both speeches of a dual dialogue carry the same group id; side says which column. */
  dualGroup?: string;
  dualSide?: 'L' | 'R';
  /** A locked scene number, e.g. "12A". Only on scene headings. */
  sceneNumber?: string;
  omitted?: boolean;
  revisionSetId?: string;
  color?: string;
  takes?: Take[];
  fdx?: FdxKeep;
  /** Counts up on every edit of this block (for sync). */
  rev: number;
  /** UTC time of the last edit. */
  updatedAt: string;
  /** The device that made the last edit. */
  deviceId: string;
}

/** A whole earlier (or other) version of one scene, kept beside the live one. */
export interface SceneTake {
  id: string;
  label: string;
  /** The scene as it stood: its heading first. */
  blocks: Block[];
  createdAt: string;
  /** Made by the writer, or kept automatically when two devices changed the same scene. */
  from: 'writer' | 'conflict';
  device?: string;
}

export type SceneStatus = 'idea' | 'draft' | 'done';

export interface SceneMeta {
  synopsis?: string;
  color?: string;
  title?: string;
  status?: SceneStatus;
  /** The beat card this scene belongs to. */
  beatId?: string;
  takes?: SceneTake[];
  /** The shot list, in order. */
  shots?: Shot[];
  /** How long the scene ran on the stopwatch, in seconds. */
  timed?: number;
  /** A chapter of a book: how many words the writer wants it to have. 0 once a target was taken off (src/sync/marks.ts). */
  goal?: number;
  /** The plotlines this scene belongs to (ids of `Script.plots`). */
  plots?: string[];
  /** The breakdown: what the scene needs on the day (props, wardrobe, vehicles…). */
  items?: Item[];
  /** Research for this scene: links, and pictures kept in the `pictures` store. Never printed. */
  links?: Link[];
  pics?: PicRef[];
  rev: number;
  updatedAt: string;
}

/** A link kept with a scene for research. */
export interface Link { id: string; url: string; title: string }
/** A picture kept with a scene. The picture itself is in the `pictures` store of the device it was added on. */
export interface PicRef { id: string; name: string }

/** One strip of the stripboard: a scene (the id of its heading block), or the end of a shooting day (`day`, with an id of its own). */
export interface Strip { id: string; day?: true }
/** What the writer typed for one shooting day. */
export interface ShootDay { date: string; call: string; note: string }
/** The shooting schedule: the strips in order. Scenes after the last day break are not scheduled yet. */
export interface Schedule { strips: Strip[]; days: Record<string, ShootDay>; rev: number; updatedAt: string }

/** What the writer knows about a place, kept with the script. Keyed by the place as the headings write it, in capitals. */
export interface PlaceCard { address: string; contact: string; access: string; hours: string; notes: string; rev: number; updatedAt: string }
export const PLACE_FIELDS: { k: 'address' | 'contact' | 'access' | 'hours' | 'notes'; label: string; hint: string }[] = [
  { k: 'address', label: 'Address', hint: 'Where it really is' }, { k: 'contact', label: 'Contact', hint: 'Who to ask, and how to reach them' },
  { k: 'access', label: 'Getting in, parking, power', hint: 'In your own words' }, { k: 'hours', label: 'When it is free', hint: 'Days, hours, noise' }, { k: 'notes', label: 'Notes', hint: '' },
];

/** What is printed in the margins of the script pages. All off unless the writer turns it on. */
export interface PrintSet {
  /** (CONTINUED) at the foot and CONTINUED: at the top when a scene runs over a page. */
  contd?: boolean;
  /** One line above and below the page. {title} {date} {page} {draft} {revision} are filled in. */
  header?: string;
  footer?: string;
}

/**
 * Choices about how the pages of this script are set out, on top of its format. Every one is off
 * (left out) unless the writer picks it in Look; `profileOf` in model/formats.ts turns them into a layout.
 */
export interface PageSet {
  /** Screenplay: scene headings in plain capitals instead of bold. */
  plainHeads?: true;
  /** Stage play: pages numbered by act, scene and page (I-2-16) instead of 16. */
  actPages?: true;
  /** Radio show: scenes with unnumbered speeches, instead of cues numbered down each page. */
  sceneStyle?: true;
  /** Sitcom: no list of who is in the scene under its heading. */
  noWho?: true;
  /** Sitcom: entrances and exits are underlined only where the writer marks them. */
  noEntrances?: true;
  /** Graphic novel: the balloons are not numbered. */
  noNumbers?: true;
  /** Graphic novel: no title, issue and writer at the top of every sheet. */
  noHeader?: true;
  /** Graphic novel: names at the left with the balloon beside them, as this app first printed a comic script. */
  namesBeside?: true;
  /** Game script: the id of every spoken line and choice in the left margin. */
  lineIds?: true;
  /** Book: chapters are "Chapter Four", or just "4", or go without a number. At most one of the three. */
  chapterWords?: true;
  chapterPlain?: true;
  noChapterNo?: true;
}

/** A line of the cast list of a stage play. */
export interface CastLine { name: string; who: string; /** Left off the printed list. */ off?: true }
/** The page after a play's title page: who is in it, where, and when. */
export interface Front { cast: CastLine[]; place: string; time: string; notes: string; rev: number; updatedAt: string }

/** The pitch: what the script is, for someone who has not read it. */
export interface Pitch { logline: string; genre: string; tone: string; synopsis: string; treatment: string; rev: number; updatedAt: string }
export const PITCH_FIELDS: { k: 'logline' | 'genre' | 'tone' | 'synopsis' | 'treatment'; label: string; hint: string; rows: number }[] = [
  { k: 'logline', label: 'Logline', hint: 'The whole story in a sentence or two', rows: 3 }, { k: 'genre', label: 'Genre', hint: '', rows: 1 },
  { k: 'tone', label: 'What it feels like', hint: 'In your own words: the mood, what it sits beside', rows: 2 },
  { k: 'synopsis', label: 'Synopsis', hint: 'The story from start to end, on one page', rows: 8 }, { k: 'treatment', label: 'Treatment', hint: 'The long telling, as many pages as it needs', rows: 12 },
];

/** One thing a scene needs, under a breakdown category (`BREAKDOWN` in features/breakdown.ts). */
export interface Item { id: string; cat: string; name: string }

/** A place in the script the writer wants to get back to. */
export interface Bookmark { id: string; blockId: string; name: string; rev: number; updatedAt: string }

/** One line of a scene's shot list, with an optional storyboard frame. */
export interface Shot { id: string; framing: string; movement: string; lens: string; note: string; sketchId?: string }

/** Ink pinned to a line of the script: a margin note drawn by hand. */
export interface Pin { id: string; blockId: string; sketchId: string; rev: number; updatedAt: string }

/** How a character sounds in a table read. */
export interface Voice { voice?: string; pitch: number; rate: number }

/** A storyline that runs through the script: the A story, the B story. */
export interface Plot { id: string; name: string; color: string; rev: number; updatedAt: string }

/** What the writer knows about a character, kept with the script. */
export interface CharCard {
  role: string; age: string; job: string; goal: string; conflict: string; voice: string; notes: string;
  /** Words the writer chooses to group characters by in the reports ("woman, 60s"), separated by commas. */
  traits?: string;
  /** Kept at hand in the reference drawer. */
  pinned?: boolean;
  rev: number; updatedAt: string;
}
export const CARD_FIELDS: { k: 'role' | 'age' | 'job' | 'goal' | 'conflict' | 'voice' | 'traits' | 'notes'; label: string; hint: string }[] = [
  { k: 'role', label: 'Role', hint: 'Lead, rival, comic relief…' }, { k: 'age', label: 'Age', hint: '' }, { k: 'job', label: 'Job', hint: '' },
  { k: 'goal', label: 'Goal', hint: 'What they want' }, { k: 'conflict', label: 'Key conflict', hint: 'What stands in the way' },
  { k: 'voice', label: 'Voice', hint: 'How they talk' }, { k: 'traits', label: 'Groups for the reports', hint: 'Your own words, with commas: woman, 60s' }, { k: 'notes', label: 'Notes', hint: '' },
];

/** A card on the beat board. */
export interface Beat {
  id: string;
  title: string;
  text: string;
  color?: string;
  /** Where a story template puts it, from 0 (start) to 1 (end). */
  at?: number;
  rev: number;
  updatedAt: string;
}

export interface RevisionSet { id: string; name: string; color: string }
export interface Revisions {
  sets: RevisionSet[];
  /** The set new changes are marked with, or null when no revision is running. */
  active: string | null;
  /** When the running revision was started. */
  startedAt?: string;
}

export interface TitlePage {
  title: string; credit: string; author: string; source: string; draft: string; contact: string;
  /** Which issue or volume of a comic this is ("Issue 2"). Left out until there is one; empty once it was taken off (src/sync/marks.ts). */
  issue?: string;
}

/** The credit line as it is printed: "Written by" with no name after it is left out. A line that says something by itself always stands. */
export const creditOf = (tp: Pick<TitlePage, 'credit' | 'author'>): string => (!tp.author?.trim() && /(?:^|\s)by\s*:?\s*$/i.test(tp.credit) ? '' : tp.credit);

export type Paper = 'letter' | 'a4';

/** Parts of a Final Draft file kept so the file can be written back whole. */
export interface FdxDocKeep {
  /** Attributes of the <FinalDraft> element. */
  rootAttrs: Record<string, string>;
  /** Top-level elements other than Content and TitlePage, as they stood, in order. */
  before: string[];
  after: string[];
  /** The title page as it stood, with the key it is valid for. */
  titleRaw?: string;
  titleKey?: string;
}

export interface Script {
  v: 2;
  id: string;
  title: string;
  titlePage: TitlePage;
  blocks: Block[];
  /** Per scene, keyed by the id of its heading block. */
  scenes: Record<string, SceneMeta>;
  paper: Paper;
  /**
   * What kind of script this is: 'stage', 'sitcom', 'radio', 'comic', 'game' or 'book' (see model/formats.ts). Left
   * out, it is a screenplay, so scripts from before formats read as they always did.
   */
  format?: 'stage' | 'sitcom' | 'radio' | 'comic' | 'game' | 'book';
  /** Locked page starts: the id of the first block of each page (null where a page began inside a block). */
  lockedPages?: (string | null)[];
  beats: Beat[];
  /** The story template the beats came from, if any. */
  beatTemplate?: string;
  revisions: Revisions;
  /** Hand-drawn margin notes, each pinned to a block. */
  pins: Pin[];
  /** Table-read voices by character name (upper case). "" is the narrator. */
  voices: Record<string, Voice>;
  /** Plotlines, in order. */
  plots: Plot[];
  /** Character cards by name (upper case). */
  cast: Record<string, CharCard>;
  bookmarks: Bookmark[];
  /** The stripboard. Left out until the writer schedules something. */
  schedule?: Schedule;
  /** Location cards by place (upper case). Left out while there are none. */
  places?: Record<string, PlaceCard>;
  /** Header, footer and CONTINUED on the printed pages. Left out while all are off. */
  print?: PrintSet;
  pitch?: Pitch;
  /** How the pages are set out, where the writer chose something else than the usual. */
  pageSet?: PageSet;
  /** The cast, place and time page of a stage play. Left out until the writer fills it in. */
  front?: Front;
  /** The page planner of a graphic novel: how each page is shared out, and what is drawn in each panel (src/model/planner.ts). Left out until something is planned. */
  comic?: ComicPlan;
  /** What a game script holds beside its words: where choices lead, conditions, what the game remembers, the map (src/model/game.ts). Left out until there is some. */
  game?: GameData;
  /** What a book keeps beside its words: its target, its language, how it is printed, the cover (src/model/book.ts). Left out until something is chosen. */
  book?: BookData;
  /** When each part that an older app does not know was first there, or that it was taken out (src/sync/marks.ts). Left out until there is such a part. */
  marks?: Partial<Record<'format' | 'pageSet' | 'front' | 'comic' | 'game' | 'book', string>>;
  fdx?: FdxDocKeep;
  /** When the scenes were last put in another order (for sync). */
  orderAt?: string;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- ids, clock and device ----------

let device = 'local';
let clock: () => string = () => new Date().toISOString();

/** Which device edits are signed with. Set once at start from the settings. */
export function setDevice(id: string): void { device = id; }
export function deviceId(): string { return device; }
/** Tests give a fixed clock. */
export function setClock(f: (() => string) | null): void { clock = f ?? (() => new Date().toISOString()); }
export function now(): string { return clock(); }

export function uid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Old WebViews: build a version 4 id from random bytes.
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0'));
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
}

// ---------- revisions ----------
/** The studio order of revision colours. White is the first draft: no mark at all. */
export const REVISION_SETS: readonly RevisionSet[] = [
  { id: '1', name: 'Blue', color: '#8FB8E8' }, { id: '2', name: 'Pink', color: '#F2A7C3' }, { id: '3', name: 'Yellow', color: '#F0DC6E' },
  { id: '4', name: 'Green', color: '#9BD3A0' }, { id: '5', name: 'Goldenrod', color: '#E0B64A' }, { id: '6', name: 'Buff', color: '#E6CFA0' },
  { id: '7', name: 'Salmon', color: '#F4A58A' }, { id: '8', name: 'Cherry', color: '#E2607A' },
];
export const newRevisions = (): Revisions => ({ sets: REVISION_SETS.map((s) => ({ ...s })), active: null });

let revision: string | null = null;
/** While a revision is running, every edit made in the editor is marked with its set. */
export function setRevision(id: string | null): void { revision = id; }
export function activeRevision(): string | null { return revision; }

export function makeBlock(type: BlockType, text = '', extra: Partial<Block> = {}): Block {
  return { id: uid(), type, text, rev: 1, updatedAt: now(), deviceId: device, ...extra };
}

/**
 * A new block object in place of an old one. Blocks are never changed in place (undo keeps the old
 * objects), so every edit goes through here: it keeps what the caller does not set, counts the
 * revision up and signs the edit.
 */
export function editBlock(old: Block, change: Partial<Block>): Block {
  const b: Block = { ...old, ...change, id: old.id, rev: old.rev + 1, updatedAt: now(), deviceId: device };
  // A change to the words or the element during a revision carries that revision's mark.
  if (revision && !('revisionSetId' in change) && ((change.text !== undefined && change.text !== old.text) || (change.type !== undefined && change.type !== old.type))) b.revisionSetId = revision;
  for (const k of Object.keys(b) as (keyof Block)[]) if (b[k] === undefined) delete b[k];
  return b;
}

export function emptyTitlePage(title = 'Untitled'): TitlePage {
  return { title, credit: 'Written by', author: '', source: '', draft: '', contact: '' };
}

export function newScript(title = 'Untitled', blocks?: Block[]): Script {
  const t = now();
  return {
    v: 2, id: uid(), title, titlePage: emptyTitlePage(title),
    blocks: blocks && blocks.length ? blocks : [makeBlock('scene', '')],
    scenes: {}, paper: 'letter', beats: [], revisions: newRevisions(), pins: [], voices: {}, plots: [], cast: {}, bookmarks: [], rev: 1, createdAt: t, updatedAt: t,
  };
}
