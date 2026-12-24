// Script formats. A format is a profile: for each kind of block it says what the line is called,
// where it sits on the printed page, and what Enter makes next. The blocks themselves are the same
// in every format, so changing the format of a script loses nothing. Pure.
import type { Block, BlockType, PageSet, Script } from './ast';
import { EMPTY_ENTER, ENTER, TRANSITIONS, charName, scenes, suggest } from './rules';
import type { SceneRow, Suggestion } from './rules';
import { GO as GO_TO, depths, gameHeads, gameWritten, sceneNames } from './game';
import type { GameData } from './game';
import { MATTER, bookHeads, chapterNumbers, isBreak, roleOf } from './book';
import type { NumberStyle } from './book';

export type FormatId = 'screenplay' | 'stage' | 'sitcom' | 'radio' | 'comic' | 'game' | 'book';
export const FORMAT_IDS: readonly FormatId[] = ['screenplay', 'stage', 'sitcom', 'radio', 'comic', 'game', 'book'];

/** The kinds of block that can be printed. Acts (sections) print only where the format says so. */
export type PrintedType = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot' | 'section';

/** How one kind of line is named and printed. */
export interface El {
  /** What the menus call it. */
  name: string;
  /** What the pill calls it. */
  short: string;
  /** Shown in an empty line of this kind in the writing view. */
  hint: string;
  /** Where the line starts, in inches from the left edge of the paper. */
  left: number;
  /** How many letters fit on a line. */
  width: number;
  /** Blank lines above it (none at the top of a page). */
  before: number;
  caps?: boolean;
  underline?: boolean;
  bold?: boolean;
  italic?: boolean;
  /** Centred between the margins, or ending at the right margin. */
  align?: 'center' | 'right';
  /** Printed inside brackets. */
  parens?: boolean;
  /** A blank line between its lines. */
  double?: boolean;
  /** Starts a new page. */
  newPage?: boolean;
  /** Blank lines below it, where the next line would ask for fewer. */
  after?: number;
  /** The description after it stands straight under it, with no blank line between. */
  hug?: boolean;
}

/** A heading the app counts by itself: "PAGE ONE", "PANEL 3", "SCENE 2". */
export interface AutoHead {
  word: string;
  /** ONE, TWO, THREE or 1, 2, 3. */
  style: 'words' | 'digits';
  /** Counting starts again after every block of this kind. */
  reset?: 'scene' | 'section';
  /** A full stop after it, and what the writer adds follows as a sentence: "Panel 1. Wide." */
  dot?: boolean;
  /** How many of the kind below it holds is counted too: "PAGE ONE (FOUR PANELS)". One, many. */
  holds?: [string, string];
}

export interface Starter { id: string; name: string; acts: string[]; /** The headings under every act, or of the whole where there are no acts. Left out: one empty one. */ heads?: string[] }

export interface Profile {
  id: FormatId;
  name: string;
  /** One line that says what it looks like. */
  about: string;
  el: Record<PrintedType, El>;
  /** Acts (section lines) are printed as headings. */
  printSection: boolean;
  enter: Record<BlockType, BlockType>;
  emptyEnter: Partial<Record<BlockType, BlockType>>;
  /** The name stands at the left with the speech beside it, instead of above it. */
  beside: boolean;
  /** Speeches are numbered: starting again on every printed page, or after every scene heading. */
  number?: 'sheet' | 'scene';
  /** Lines of the 'shot' kind are numbered with the speeches. */
  numberShots?: boolean;
  auto: { scene?: AutoHead; shot?: AutoHead };
  /** Two speeches side by side. */
  dual: boolean;
  /** NAME (CONT'D) when the same person goes on speaking. */
  contd: boolean;
  /** Scene headings are written INT. PLACE - TIME. */
  intExt: boolean;
  /** Scene numbers in the margins. */
  sceneNumbers: boolean;
  /** Scenes are A, B, C instead of 1, 2, 3. */
  letters?: boolean;
  /** Everyone who speaks in a scene, in brackets under its heading. */
  who?: boolean;
  /** "NORA ENTERS" is underlined in the action. */
  entrances?: boolean;
  /** (HOW) runs into the speech instead of standing on a line of its own. */
  inlineParen?: boolean;
  /** (HOW) stands beside the name, on its line: "MAYA (WHISPER)". */
  cueParen?: boolean;
  /** Where a scene runs over a page, its heading is printed again: "PAGE ONE (CONTINUED)". */
  goesOn?: boolean;
  /** The title, the issue and the writer stand at the top of every page, unless the writer set a header of their own. */
  header?: boolean;
  /** Lines of a speech that begin with ~ are sung: where they print. They are always in capitals. */
  lyric?: El;
  /** Pages are numbered by act, scene and page: I-2-16. */
  actPages?: boolean;
  /** The id of every spoken line and choice stands in the left margin. */
  ids?: boolean;
  /** A book: written as prose, with how its chapters are numbered. Nothing goes in brackets or capitals by itself, and speech is not told from who says it. */
  prose?: NumberStyle;
  /** Said in Look: what changed in how this format prints, when an older script may count differently now. */
  changed?: string;
  transitions: readonly string[];
  /** Offered first for a name. */
  cueNames: readonly string[];
  /** Offered at the start of a 'shot' line. */
  shotStarts: readonly string[];
  /** Offered for a bracket in a speech: where the voice is from the microphone. */
  parenStarts?: readonly string[];
  /** How long a script of this kind runs, in words, and the page count above which it is worth saying so. */
  length: { say: string; over?: number };
  /** What a scene is called in counts: one, many. */
  unit: [string, string];
  starters: Starter[];
  /** What someone who opens the Final Draft or Fountain file will see. */
  fileNote: string;
}

const NO: El = { name: '', short: '', hint: '', left: 1.5, width: 60, before: 1 };

export const SCREENPLAY: Profile = {
  id: 'screenplay', name: 'Screenplay', about: 'Film and single-camera TV: names in the middle, speeches in a narrow column.',
  el: {
    scene: { name: 'Scene Heading', short: 'Scene', hint: 'INT. PLACE - DAY', left: 1.5, width: 60, before: 2, caps: true, bold: true },
    action: { name: 'Action', short: 'Action', hint: 'What we see.', left: 1.5, width: 60, before: 1 },
    character: { name: 'Character', short: 'Character', hint: 'NAME', left: 3.7, width: 38, before: 1, caps: true },
    paren: { name: 'Parenthetical', short: 'Paren', hint: '(how)', left: 3.1, width: 25, before: 0 },
    dialogue: { name: 'Dialogue', short: 'Dialogue', hint: 'What they say.', left: 2.5, width: 35, before: 0 },
    transition: { name: 'Transition', short: 'Transition', hint: 'CUT TO:', left: 1.5, width: 20, before: 1, caps: true, align: 'right' },
    shot: { name: 'Shot', short: 'Shot', hint: 'CLOSE ON', left: 1.5, width: 60, before: 2, caps: true },
    section: { ...NO, name: 'Section', short: 'Section', hint: 'Act or sequence' },
  },
  printSection: false, enter: ENTER, emptyEnter: EMPTY_ENTER, beside: false, auto: {},
  dual: true, contd: true, intExt: true, sceneNumbers: true,
  transitions: TRANSITIONS, cueNames: [], shotStarts: [], unit: ['scene', 'scenes'],
  length: { say: 'A page is about a minute. Most feature films are 90 to 120 pages, an hour of television 45 to 65, a short film under 40.', over: 140 },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'film', name: 'Feature film: three acts', acts: ['Act One', 'Act Two', 'Act Three'] },
    { id: 'hour', name: 'One-hour TV: teaser and four acts', acts: ['Teaser', 'Act One', 'Act Two', 'Act Three', 'Act Four'] },
    { id: 'half', name: 'Half-hour TV: cold open, three acts, tag', acts: ['Cold Open', 'Act One', 'Act Two', 'Act Three', 'Tag'] },
    { id: 'short', name: 'Short film: beginning, middle, end', acts: ['Beginning', 'Middle', 'End'] },
  ],
  fileNote: '',
};

const ACT: El = { name: 'Act', short: 'Act', hint: 'Act One', left: 1.5, width: 60, before: 2, caps: true, underline: true, bold: true, align: 'center', newPage: true };

export const STAGE: Profile = {
  id: 'stage', name: 'Stage play', about: 'Acts and scenes centred, names centred, speeches the full width, stage directions set well in, in brackets, with a clear line round them.',
  el: {
    scene: { name: 'Scene', short: 'Scene', hint: 'Where and when (or leave empty)', left: 1.5, width: 60, before: 2, caps: true, underline: true, align: 'center' },
    action: { name: 'Stage Direction', short: 'Direction', hint: 'What happens on stage.', left: 3.0, width: 45, before: 1, after: 1, parens: true },
    character: { name: 'Character', short: 'Character', hint: 'NAME', left: 1.5, width: 38, before: 1, caps: true, align: 'center' },
    paren: { name: 'Short Direction', short: 'How', hint: '(quietly)', left: 3.0, width: 30, before: 0 },
    dialogue: { name: 'Dialogue', short: 'Dialogue', hint: 'What they say.', left: 1.5, width: 60, before: 0 },
    transition: { name: 'Lights and Curtain', short: 'Lights', hint: 'BLACKOUT.', left: 1.5, width: 30, before: 1, caps: true, align: 'right' },
    shot: { name: 'Setting', short: 'Setting', hint: 'SETTING: A kitchen, early.', left: 3.0, width: 45, before: 1, after: 1 },
    section: ACT,
  },
  printSection: true,
  enter: { ...ENTER, dialogue: 'character' },
  emptyEnter: { ...EMPTY_ENTER },
  beside: false, auto: { scene: { word: 'SCENE', style: 'digits', reset: 'section' } },
  dual: false, contd: false, intExt: false, sceneNumbers: false,
  transitions: ['BLACKOUT.', 'LIGHTS UP.', 'LIGHTS FADE.', 'CURTAIN.', 'INTERVAL.', 'END OF ACT.', 'END OF PLAY.'],
  lyric: { name: 'Lyric', short: 'Sung', hint: '~ A LINE THAT IS SUNG', left: 2.5, width: 45, before: 0, caps: true },
  changed: 'Stage directions now have a clear line below them too, and are no longer slanted, so an older play can come out a few lines longer.',
  cueNames: [], shotStarts: ['SETTING: ', 'AT RISE: ', 'TIME: '], unit: ['scene', 'scenes'],
  length: { say: 'A page plays for a minute or a little more. A one-act play is often 10 to 50 pages, a full evening 70 to 110.', over: 140 },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'one', name: 'A one-act play', acts: ['Act One'] },
    { id: 'two', name: 'Two acts with an interval', acts: ['Act One', 'Act Two'] },
    { id: 'three', name: 'Three acts', acts: ['Act One', 'Act Two', 'Act Three'] },
  ],
  fileNote: 'the acts as sections, each scene as a scene heading with its number written out, stage directions as action and settings as shots',
};

export const SITCOM: Profile = {
  id: 'sitcom', name: 'Multi-camera sitcom', about: 'Taped before an audience: speeches double-spaced, action in capitals, every scene lettered and on a new page.',
  el: {
    scene: { name: 'Scene Heading', short: 'Scene', hint: 'INT. PLACE - DAY', left: 1.5, width: 60, before: 2, caps: true, underline: true, newPage: true },
    action: { name: 'Action', short: 'Action', hint: 'WHAT WE SEE.', left: 1.5, width: 60, before: 1, caps: true },
    character: { name: 'Character', short: 'Character', hint: 'NAME', left: 3.7, width: 38, before: 1, caps: true },
    paren: { name: 'Parenthetical', short: 'Paren', hint: '(HOW)', left: 2.5, width: 35, before: 0, caps: true, double: true },
    dialogue: { name: 'Dialogue', short: 'Dialogue', hint: 'What they say.', left: 2.5, width: 35, before: 0, double: true },
    transition: { name: 'Transition', short: 'Transition', hint: 'CUT TO:', left: 1.5, width: 20, before: 1, caps: true, align: 'right' },
    shot: { name: 'Shot', short: 'Shot', hint: 'ANGLE ON', left: 1.5, width: 60, before: 2, caps: true },
    section: ACT,
  },
  printSection: true, enter: ENTER, emptyEnter: EMPTY_ENTER, beside: false, auto: {},
  dual: false, contd: true, intExt: true, sceneNumbers: true, letters: true, who: true, entrances: true, inlineParen: true,
  changed: 'Scenes are now lettered, who is in the scene stands under its heading, and (HOW) runs into the speech, so an older sitcom can come out a little longer or shorter.',
  transitions: TRANSITIONS, cueNames: [], shotStarts: [], unit: ['scene', 'scenes'],
  length: { say: 'A half hour is 45 to 55 pages. That sounds long because the speeches are double-spaced: a page is about half a minute.', over: 60 },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'two', name: 'Cold open, two acts, tag', acts: ['Cold Open', 'Act One', 'Act Two', 'Tag'] },
    { id: 'three', name: 'Cold open, three acts, tag', acts: ['Cold Open', 'Act One', 'Act Two', 'Act Three', 'Tag'] },
  ],
  fileNote: 'an ordinary screenplay with the acts as sections: the double spacing and the capitals are not in the file',
};

export const RADIO: Profile = {
  id: 'radio', name: 'Radio show', about: 'Audio drama: the name at the left with the speech beside it, every cue numbered, sound and music on underlined lines.',
  el: {
    scene: { name: 'Scene', short: 'Scene', hint: 'Where and when (or leave empty)', left: 1.5, width: 60, before: 2, caps: true, underline: true, bold: true },
    action: { name: 'Direction', short: 'Direction', hint: 'A note for the actors or the studio.', left: 3.5, width: 40, before: 1, parens: true },
    character: { name: 'Character', short: 'Character', hint: 'NAME', left: 2.0, width: 40, before: 1, caps: true },
    paren: { name: 'Parenthetical', short: 'Paren', hint: '(how)', left: 3.5, width: 30, before: 0 },
    dialogue: { name: 'Speech', short: 'Speech', hint: 'What they say.', left: 3.5, width: 40, before: 0 },
    transition: { name: 'Transition', short: 'Transition', hint: 'FADE OUT.', left: 1.5, width: 30, before: 1, caps: true, align: 'right' },
    shot: { name: 'Sound', short: 'Sound', hint: 'SOUND: A DOOR SHUTS.', left: 2.0, width: 55, before: 1, caps: true, underline: true },
    section: { ...NO, name: 'Part', short: 'Part', hint: 'Part One' },
  },
  printSection: false,
  enter: { ...ENTER, dialogue: 'character', shot: 'character' },
  emptyEnter: { ...EMPTY_ENTER, character: 'shot', shot: 'action' },
  beside: true, number: 'sheet', numberShots: true, auto: { scene: { word: 'SCENE', style: 'digits' } },
  dual: false, contd: false, intExt: false, sceneNumbers: false,
  transitions: ['FADE IN.', 'FADE OUT.', 'CROSSFADE TO:', 'CUT TO:', 'MUSIC OUT.', 'END OF EPISODE.'],
  cueNames: ['NARRATOR', 'ANNOUNCER'], shotStarts: ['SOUND: ', 'MUSIC: ', 'ATMOS: '], parenStarts: ['(off)', '(close)', '(distort)', '(fading)', '(approaching)'], unit: ['scene', 'scenes'],
  length: { say: 'Time it aloud rather than by pages: about 150 spoken words fill a minute, so half an hour is around 4,500 words, less for every pause and effect.' },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'parts', name: 'An episode in three parts', acts: ['Part One', 'Part Two', 'Part Three'] },
    { id: 'serial', name: 'A serial episode: recap, story, cliffhanger', acts: ['Recap', 'Story', 'Cliffhanger'] },
  ],
  fileNote: 'each scene as a scene heading with its number written out, sound and music lines as shots, directions as action. The cue numbers are only in the PDF',
};

export const COMIC: Profile = {
  id: 'comic', name: 'Graphic novel', about: 'A full comic script: every page on a new sheet with its panels counted, what the artist draws, then numbered balloons, captions and sound effects set in under their names.',
  el: {
    scene: { name: 'Page', short: 'Page', hint: '', left: 1.5, width: 60, before: 2, caps: true, underline: true, bold: true, newPage: true },
    action: { name: 'Description', short: 'Describe', hint: 'What the artist draws.', left: 1.5, width: 60, before: 1 },
    character: { name: 'Speaker', short: 'Speaker', hint: 'NAME, CAPTION or SFX', left: 2.5, width: 45, before: 1, caps: true },
    paren: { name: 'Balloon Kind', short: 'Kind', hint: '(WHISPER)', left: 2.5, width: 45, before: 0, caps: true },
    dialogue: { name: 'Balloon', short: 'Balloon', hint: 'The lettering.', left: 2.5, width: 45, before: 0 },
    transition: { name: 'Transition', short: 'Transition', hint: 'END OF CHAPTER.', left: 1.5, width: 30, before: 1, caps: true, align: 'right' },
    shot: { name: 'Panel', short: 'Panel', hint: '', left: 1.5, width: 60, before: 2, bold: true, hug: true },
    section: { ...NO, name: 'Chapter', short: 'Chapter', hint: 'Chapter One' },
  },
  printSection: false,
  enter: { ...ENTER, scene: 'shot', shot: 'action', dialogue: 'character' },
  emptyEnter: { dialogue: 'action', paren: 'dialogue', character: 'action', transition: 'action', action: 'shot' },
  beside: false, number: 'scene', cueParen: true, goesOn: true, header: true,
  auto: { scene: { word: 'PAGE', style: 'words', holds: ['PANEL', 'PANELS'] }, shot: { word: 'Panel', style: 'digits', reset: 'scene', dot: true } },
  dual: false, contd: false, intExt: false, sceneNumbers: false,
  changed: 'A comic script now prints the way most publishers and artists know it: panels counted in the page heading, the words of each balloon under its speaker, and the title at the top of every sheet. The number of sheets can change; your words, pages and panels do not.',
  transitions: ['END OF CHAPTER.', 'TO BE CONTINUED.', 'THE END.'],
  cueNames: ['CAPTION', 'SFX'], shotStarts: [], parenStarts: ['(OFF)', '(WHISPER)', '(THOUGHT)', '(BURST)', '(WEAK)', '(SMALL)'], unit: ['page', 'pages'],
  length: { say: 'One PAGE in the script is one page of the finished comic, however many sheets it takes to describe.' },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'issue', name: 'A single issue: opening, middle, ending', acts: ['Opening', 'Middle', 'Ending'] },
    { id: 'book', name: 'A graphic novel: three chapters', acts: ['Chapter One', 'Chapter Two', 'Chapter Three'] },
  ],
  fileNote: 'each PAGE as a scene heading and each Panel as a shot, with their numbers written out, descriptions as action, and balloons as character and dialogue. The balloon numbers, the count of panels and the page planner’s layouts are not in the file',
};
/** The comic script as this app first printed it: names at the left with the balloon beside them, panel headings in capitals. */
const COMIC_BESIDE: Profile = {
  ...COMIC,
  el: {
    ...COMIC.el,
    character: { ...COMIC.el.character, left: 2.0, width: 40 },
    paren: { ...COMIC.el.paren, left: 3.5, width: 30, caps: false },
    dialogue: { ...COMIC.el.dialogue, left: 3.5, width: 40 },
    shot: { ...COMIC.el.shot, before: 1, caps: true, hug: false },
  },
  beside: true, cueParen: false,
  auto: { scene: { word: 'PAGE', style: 'words' }, shot: { word: 'PANEL', style: 'digits', reset: 'scene' } },
};

/** How far each level of choices is set in, in inches and in letters. */
export const STEP_IN = 0.3, STEP_LETTERS = 3;
export const GAME: Profile = {
  id: 'game', name: 'Game script', about: 'A story the player walks through: numbered scenes, what happens, who speaks, and the choices the player can make, each with where it leads in plain words.',
  el: {
    scene: { name: 'Scene', short: 'Scene', hint: 'Name this scene', left: 1.5, width: 60, before: 3, caps: true, bold: true, underline: true },
    action: { name: 'What Happens', short: 'Happens', hint: 'What the player sees.', left: 1.5, width: 60, before: 1 },
    character: { name: 'Speaker', short: 'Speaker', hint: 'NAME', left: 2.3, width: 50, before: 1, caps: true },
    paren: { name: 'How It Is Said', short: 'How', hint: '(tired)', left: 2.3, width: 50, before: 0 },
    dialogue: { name: 'Line', short: 'Line', hint: 'What they say.', left: 2.3, width: 50, before: 0 },
    transition: { name: 'Where It Goes', short: 'Go to', hint: 'Go to a scene, or an ending', left: 1.5, width: 60, before: 1, bold: true },
    shot: { name: 'Choice', short: 'Choice', hint: '', left: 1.5, width: 60, before: 1, bold: true },
    section: { name: 'Chapter', short: 'Chapter', hint: 'Chapter One', left: 1.5, width: 60, before: 2, caps: true, bold: true, align: 'center', newPage: true },
  },
  printSection: true,
  enter: { ...ENTER, dialogue: 'character', shot: 'action', transition: 'scene' },
  emptyEnter: { dialogue: 'action', paren: 'dialogue', character: 'action', action: 'shot', shot: 'action', transition: 'action' },
  beside: false, cueParen: true, auto: { scene: { word: 'SCENE', style: 'digits' }, shot: { word: 'Choice', style: 'digits', reset: 'scene', dot: true } },
  dual: false, contd: false, intExt: false, sceneNumbers: false,
  transitions: [], cueNames: ['NARRATOR'], shotStarts: [], parenStarts: ['(quietly)', '(tired)', '(shouting)', '(to herself)', '(over the radio)'], unit: ['scene', 'scenes'],
  length: { say: 'Count words, not pages: the player hears only one path. Reports has the words of the shortest and the longest way through, and about 150 spoken words fill a minute.' },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'three', name: 'Three chapters', acts: ['Chapter One', 'Chapter Two', 'Chapter Three'] },
  ],
  fileNote: 'each scene as a scene heading and each choice as a shot, with their numbers, where they lead and their conditions written out in words, and what happens as action. The line ids and the branch map are not in the file',
};

/** A novel or any other book of prose. The figures here are its pages as a typed manuscript; the printed book is set by src/book. */
export const BOOK: Profile = {
  id: 'book', name: 'Book', about: 'A novel, a memoir or any other book: parts and chapters, prose that reads like a page of a book, and its own manuscript, printed pages and e-book.',
  el: {
    scene: { name: 'Chapter', short: 'Chapter', hint: '', left: 1.5, width: 60, before: 4, align: 'center', newPage: true },
    action: { name: 'Paragraph', short: 'Prose', hint: '', left: 1.5, width: 60, before: 1, double: true },
    character: { name: 'Centred Line', short: 'Centred', hint: 'A line in the middle', left: 1.5, width: 60, before: 1, align: 'center' },
    paren: { name: 'Verse', short: 'Verse', hint: 'A line of a poem or a song', left: 2.0, width: 50, before: 1 },
    dialogue: { name: 'Quote or Letter', short: 'Quote', hint: 'A letter, a quotation, a page of a diary', left: 2.0, width: 50, before: 1, double: true },
    transition: { name: 'Scene Break', short: 'Break', hint: '', left: 1.5, width: 60, before: 1, align: 'center' },
    shot: { name: 'Subheading', short: 'Heading', hint: 'A heading inside the chapter', left: 1.5, width: 60, before: 2, bold: true },
    section: { name: 'Part', short: 'Part', hint: 'Part One', left: 1.5, width: 60, before: 4, align: 'center', newPage: true },
  },
  printSection: true,
  enter: { ...ENTER, character: 'action', paren: 'paren', dialogue: 'dialogue', transition: 'action', shot: 'action', section: 'scene' },
  emptyEnter: { dialogue: 'action', paren: 'action', character: 'action', shot: 'action' },
  beside: false, prose: 'digits', auto: { scene: { word: 'Chapter', style: 'digits' } },
  dual: false, contd: false, intExt: false, sceneNumbers: false,
  transitions: [], cueNames: [], shotStarts: [], unit: ['chapter', 'chapters'],
  length: { say: 'Count words, not pages. A novel for adults is often 70,000 to 100,000 words, a short one from 40,000; a fantasy can be longer, a book for children much shorter.' },
  starters: [
    { id: 'blank', name: 'A blank page', acts: [] },
    { id: 'framed', name: 'Prologue, chapters, epilogue', acts: [], heads: ['Prologue', '', 'Epilogue'] },
    { id: 'parts', name: 'A novel in three parts', acts: ['Part One', 'Part Two', 'Part Three'] },
  ],
  fileNote: 'the parts as sections, each chapter as a scene heading with its number written out, and everything else as action, breaks as * * * in the middle',
};

export const PROFILES: Record<FormatId, Profile> = { screenplay: SCREENPLAY, stage: STAGE, sitcom: SITCOM, radio: RADIO, comic: COMIC, game: GAME, book: BOOK };

/** The formats that have a guide (src/guide). */
export const GUIDED: readonly FormatId[] = ['screenplay', 'stage', 'sitcom', 'radio', 'comic', 'game', 'book'];

/** A profile with the writer's own choices put in. */
function chosen(P: Profile, set: PageSet): Profile {
  if (P.id === 'screenplay') return { ...P, el: { ...P.el, scene: { ...P.el.scene, bold: false } } };
  if (P.id === 'stage') return { ...P, actPages: true };
  if (P.id === 'sitcom') return { ...P, who: !set.noWho, entrances: !set.noEntrances };
  if (P.id === 'comic') { const c = set.namesBeside ? COMIC_BESIDE : P; return { ...c, number: set.noNumbers ? undefined : c.number, header: !set.noHeader }; }
  if (P.id === 'book') return { ...P, prose: set.noChapterNo ? 'none' : set.chapterPlain ? 'plain' : 'words' };
  // Line ids in the margin: only the page itself knows them (pagination/paginate.ts).
  if (P.id === 'game') return { ...P, ids: true };
  // Radio in scenes: no numbers, the names on the left edge, speeches wider, sound in plain capitals.
  return {
    ...P, number: undefined, numberShots: false,
    el: {
      ...P.el, character: { ...P.el.character, left: 1.5 }, dialogue: { ...P.el.dialogue, left: 3.0, width: 45 }, paren: { ...P.el.paren, left: 3.0, width: 45 },
      action: { ...P.el.action, left: 3.0, width: 45 }, shot: { ...P.el.shot, left: 1.5, width: 60, underline: false },
    },
  };
}
/** Which of the choices mean something in each format. */
export const PAGE_CHOICES: Record<FormatId, readonly (keyof PageSet)[]> = { screenplay: ['plainHeads'], stage: ['actPages'], sitcom: ['noWho', 'noEntrances'], radio: ['sceneStyle'], comic: ['noNumbers', 'noHeader', 'namesBeside'], game: ['lineIds'], book: ['chapterWords', 'chapterPlain', 'noChapterNo'] };
// One object per set of choices: wrapped lines are remembered by profile (pagination/paginate.ts).
const variants = new Map<string, Profile>();

/**
 * The profile for a stored format id. Anything unknown, and a script from before formats, is a
 * screenplay. With `set` (Script.pageSet) the writer's choices about the page are in it; whoever lays
 * out or prints a page must pass it. The same choices always give the same object.
 */
export function profileOf(id: unknown, set?: PageSet): Profile {
  const P = typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, id) ? PROFILES[id as FormatId] : SCREENPLAY;
  const on = set ? PAGE_CHOICES[P.id].filter((k) => set[k]) : [];
  if (!set || !on.length) return P;
  const key = `${P.id} ${on.join(' ')}`;
  let v = variants.get(key);
  if (!v) { v = chosen(P, set); variants.set(key, v); }
  return v;
}
/** What a part of the script and a line that groups parts are called, for sentences: "page" and "chapter" in a comic. */
export function wordsOf(P: Profile): { one: string; many: string; One: string; Many: string; act: string; Act: string; /** What the whole of it is called: a script, or a book. */ doc: string; Doc: string } {
  const up = (s: string) => s.replace(/^./, (c) => c.toUpperCase()), [one, many] = P.unit, act = P.id === 'comic' || P.id === 'game' ? 'chapter' : P.id === 'book' ? 'part' : 'act';
  return { one, many, One: up(one), Many: up(many), act, Act: up(act), ...(P.id === 'book' ? { doc: 'book', Doc: 'Book' } : { doc: 'script', Doc: 'Script' }) };
}
/** A stored format id put right: undefined for a screenplay, so old saves and new ones read the same. */
export function tidyFormat(id: unknown): Exclude<FormatId, 'screenplay'> | undefined {
  const p = profileOf(id);
  return p.id === 'screenplay' ? undefined : p.id;
}

const OTHER: Partial<Record<BlockType, [string, string]>> = { note: ['Note', 'Note'], synopsis: ['Synopsis', 'Synopsis'], pageBreak: ['Page break', 'Break'] };
/** What a kind of line is called in this format. */
export function label(p: Profile, t: BlockType): string { return (p.el as Partial<Record<BlockType, El>>)[t]?.name ?? OTHER[t]?.[0] ?? t; }
export function shortLabel(p: Profile, t: BlockType): string { return (p.el as Partial<Record<BlockType, El>>)[t]?.short ?? OTHER[t]?.[1] ?? t; }
/** Whether this kind of block goes on the printed page. */
export function isPrinted(p: Profile, t: BlockType): t is PrintedType {
  return t === 'section' ? p.printSection : t !== 'note' && t !== 'synopsis' && t !== 'pageBreak';
}

// ---------- headings the app counts ----------
const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
/** 1 ONE, 21 TWENTY-ONE, 99 NINETY-NINE; from 100 on the figure itself. */
export function numberWord(n: number): string {
  if (n < 1 || n > 99 || !Number.isInteger(n)) return String(n);
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}

// "Spread", "Double-page spread", "Two-page spread" at the start of what the writer adds to a comic page's heading.
const SPREAD = /^\s*(?:(?:double|two)(?:[- ]?page)?[- ]+)?spread\b[\s:,.-]*/i;
/** Whether a comic page is a spread, one picture or layout across two facing pages: its heading starts with the word Spread, or was typed out as PAGES. */
export const isSpread = (text: string): boolean => !!text && (SPREAD.test(text) || /^\s*PAGES\b/i.test(text));
/** The heading's own words with the mark of a spread put on or taken off. */
export function markSpread(text: string, on: boolean): string {
  if (on === isSpread(text)) return text;
  const rest = text.replace(SPREAD, '').trim();
  return on ? (rest ? `Spread: ${rest}` : 'Spread') : rest.replace(/^PAGES\b.*$/i, '');
}
/** Whether the writer typed the counted words themselves ("PAGE FOUR", "PANEL 2"). */
const COUNTED = new Map<string, RegExp>();
const typedOut = (a: AutoHead, text: string): boolean => {
  if (!text) return false;
  let re = COUNTED.get(a.word);
  if (!re) { re = new RegExp(`^\\s*${a.word}S?\\b`, 'i'); COUNTED.set(a.word, re); }
  return re.test(text);
};
const spans = (p: Profile, b: Block): 1 | 2 => (p.auto.shot && p.auto.scene && isSpread(b.text) ? 2 : 1);

/**
 * The counted heading of every block that has one: block id → "PAGE ONE", "Panel 3", "SCENE 2".
 * With `full`, as it is printed: "PAGE ONE (FOUR PANELS)", "Panel 3.". A comic page marked as a spread takes two
 * numbers. A heading where the writer typed the word themselves ("PAGES TWO AND THREE") still counts,
 * but is left as typed and is not in the map. In a game script `game` (Script.game) says what each go-to line does.
 */
export function autoHeads(blocks: readonly Block[], p: Profile, full = false, game?: GameData): Map<string, string> {
  if (p.id === 'game') return !p.auto.scene ? new Map() : gameHeads(blocks, game, full);
  if (p.prose) return bookHeads(blocks, p.prose);
  const out = new Map<string, string>();
  const { scene, shot } = p.auto;
  if (!scene && !shot) return out;
  let s = 0, k = 0;
  // The page whose panels are being counted.
  let page: { id: string; head: string } | null = null;
  const holds = full ? scene?.holds : undefined;
  const close = () => { if (page && holds && k) out.set(page.id, `${page.head} (${numberWord(k)} ${holds[k === 1 ? 0 : 1]})`); page = null; };
  const num = (a: AutoHead, n: number) => (a.style === 'words' ? numberWord(n) : String(n));
  for (const b of blocks) {
    if (b.type === 'section') { if (scene?.reset === 'section') s = 0; if (shot?.reset === 'section') k = 0; }
    else if (b.type === 'scene') {
      close();
      const n = spans(p, b);
      s++;
      if (shot?.reset === 'scene') k = 0;
      if (scene && !typedOut(scene, b.text)) {
        const head = n === 2 ? `${scene.word}S ${num(scene, s)} AND ${num(scene, s + 1)}` : `${scene.word} ${num(scene, s)}`;
        out.set(b.id, head);
        if (!b.omitted) page = { id: b.id, head };
      }
      s += n - 1;
    } else if (b.type === 'shot' && shot) {
      k++;
      if (!typedOut(shot, b.text)) out.set(b.id, `${shot.word} ${num(shot, k)}${full && shot.dot ? '.' : ''}`);
    }
  }
  close();
  return out;
}
/** A counted heading with what the writer added to it: "PAGE ONE", "PAGE ONE: SPLASH", "Panel 2. Wide." The word Spread is already said by PAGES. */
export function headLine(auto: string | undefined, text: string): string {
  const t = headRest(auto, text);
  return auto ? (t ? `${auto}${auto.endsWith('.') ? '' : ':'} ${t}` : auto) : t;
}
/** What the writer added to a counted heading, without the word the heading already says. */
export const headRest = (auto: string | undefined, text: string): string => (auto?.startsWith('PAGES ') ? text.replace(SPREAD, '') : text).trim();
/** What stands between a counted heading and the words after it. */
export const headJoin = (auto: string): string => (auto.endsWith('.') ? ' ' : ': ');

/** The blocks with their counted headings written into the words, for a file that has no formats. */
export function writtenOut(blocks: readonly Block[], p: Profile, game?: GameData): Block[] {
  if (p.id === 'game') return gameWritten(blocks, game);
  if (p.prose) return proseWritten(blocks, p);
  const heads = autoHeads(blocks, p);
  return heads.size ? blocks.map((b) => (heads.has(b.id) ? { ...b, text: headLine(heads.get(b.id), b.text) } : b)) : blocks.slice();
}

/**
 * A book for a file that knows only screenplays. A quotation, a verse or a centred line there would be
 * read as somebody speaking, so each goes in as an ordinary line; no word is changed or left out.
 */
function proseWritten(blocks: readonly Block[], p: Profile): Block[] {
  const heads = autoHeads(blocks, p);
  return blocks.map((b): Block => {
    if (b.type === 'scene') return heads.has(b.id) ? { ...b, text: headLine(heads.get(b.id), b.text) } : b;
    if (b.type === 'transition') return { ...b, type: 'action', text: `> ${isBreak(b.text) ? '* * *' : b.text} <` };
    if (b.type === 'character') return b.text.trim() ? { ...b, type: 'action', text: `> ${b.text.trim()} <` } : { ...b, type: 'action' };
    return b.type === 'dialogue' || b.type === 'paren' || b.type === 'shot' ? { ...b, type: 'action' } : b;
  });
}

/** A game script whose numbers, links and conditions already stand in the words. */
const GAME_WRITTEN: Profile = { ...GAME, auto: {} };
/**
 * What the files that are not laid out page by page (Word, RTF, a web page) are made from: the script
 * itself, or a game script with everything written into its words, and how deep each line stands in the choices.
 */
export function forFile(script: Script, P: Profile): { script: Script; P: Profile; deep: (b: Block) => number } {
  if (P.id !== 'game') return { script, P, deep: () => 0 };
  const d = depths(script.blocks, script.game), in_ = (id: string) => d.get(id.replace(/-note$/, '')) ?? 0;
  return { script: { ...script, blocks: gameWritten(script.blocks, script.game) }, P: GAME_WRITTEN, deep: (b) => Math.max(0, in_(b.id) - (b.type === 'shot' ? 1 : 0)) };
}

/** Every scene, with its heading as this format prints it. */
export function scenesFor(blocks: readonly Block[], p: Profile): SceneRow[] {
  const rows = scenes(blocks, !!p.letters);
  const heads = autoHeads(blocks, p);
  if (p.prose) {
    // A chapter goes by its title, or by its number where it has none. Nobody "speaks" in it.
    const nos = chapterNumbers(blocks);
    for (const r of rows) { const t = blocks[r.i].text.replace(/[*_]/g, '').trim(); r.n = nos.has(r.id) ? String(nos.get(r.id)) : ''; r.head = t || heads.get(r.id) || ''; r.who = []; }
    return rows;
  }
  if (heads.size && p.id !== 'game') for (const r of rows) if (heads.has(r.id)) r.head = headLine(heads.get(r.id), r.head);
  // A game's scene goes by its own name: its number always stands beside it. Barks are not counted.
  if (p.id === 'game') { const names = sceneNames(blocks); rows.forEach((r, k) => { r.n = names[k].n; r.head = blocks[r.i].text.trim(); }); }
  // A comic page is called by its place in the book: after a spread, two further on.
  if (p.id === 'comic') { let n = 1; for (const r of rows) { const two = spans(p, blocks[r.i]) === 2; r.n = two ? `${n}–${n + 1}` : `${n}`; n += two ? 2 : 1; } }
  return rows;
}

// ---------- suggestions ----------
const starts = (list: readonly string[], typed: string): Suggestion[] => {
  const s = typed.toUpperCase().trim();
  return list.filter((t) => !s || (t.startsWith(s) && t.trim() !== s)).map((t) => ({ text: t, label: t.trim() }));
};

/** What to offer above the pill for block i in this format. */
export function suggestFor(p: Profile, blocks: readonly Block[], i: number): Suggestion[] {
  if (p.id === 'screenplay') return suggest(blocks, i);
  const b = blocks[i];
  if (!b) return [];
  if (p.prose) {
    // The names a book has for its other pages, once the first letters of one are there.
    const s = b.text.trim().toLowerCase();
    return b.type === 'scene' && s.length > 1 ? MATTER.filter((m) => m.name.toLowerCase().startsWith(s) && m.name.toLowerCase() !== s && roleOf(m.name).role !== 'chapter').slice(0, 4).map((m) => ({ text: m.name, label: m.name })) : [];
  }
  if (b.type === 'character') {
    const names = suggest(blocks, i);
    const fixed = starts(p.cueNames, b.text).filter((f) => !names.some((n) => n.text === f.text));
    // A caption in someone's own voice: CAPTION (MAYA).
    if (p.id === 'comic' && /^\s*CAPTION\s*\(?/i.test(b.text)) {
      const typed = b.text.toUpperCase().trim();
      return speakers(blocks).filter((n) => !p.cueNames.includes(n) && n !== charName(b.text)).map((n) => `CAPTION (${n})`).filter((t) => t.startsWith(typed) && t !== typed).slice(0, 5).map((t) => ({ text: t, label: t }));
    }
    return [...names.slice(0, 2), ...fixed, ...names.slice(2)];
  }
  if (b.type === 'scene') return p.intExt ? suggest(blocks, i) : [];
  if (b.type === 'transition' && p.id === 'game') return GO_TO.test(b.text) || !b.text.trim() ? [] : starts(['THE END'], b.text);
  if (b.type === 'transition') return starts(p.transitions, b.text);
  if (b.type === 'paren' && p.parenStarts) { const s = b.text.replace(/[()]/g, '').trim().toLowerCase(); return p.parenStarts.filter((t) => !s || (t.slice(1).toLowerCase().startsWith(s) && t.toLowerCase() !== `(${s})`)).map((t) => ({ text: t, label: t })); }
  if (b.type === 'shot') return b.text.includes(':') ? [] : starts(p.shotStarts, b.text);
  return [];
}

// ---------- where a line sits ----------
/** The left edge of the text, in inches: every format keeps the 1.5 inch binding margin. */
export const TEXT_LEFT = 1.5;
/** How many letters of a name fit beside a speech before the name needs a line of its own. */
export function nameRoom(p: Profile): number { return Math.round((p.el.dialogue.left - p.el.character.left) * 10) - 1; }

/** Where a cue's number is printed: at the margin where names stand beside their speech, otherwise just before the name. */
export const numberLeft = (p: Profile, no: string): number => (p.beside ? TEXT_LEFT : p.el.character.left - (no.length + 2) / 10);

/** Where a printed line of `len` letters starts, in inches from the left edge. `right` is the right margin. */
export function lineLeft(el: El, len: number, right: number): number {
  if (el.align === 'right') return right - len / 10;
  if (el.align === 'center') return TEXT_LEFT + (right - TEXT_LEFT - len / 10) / 2;
  return el.left;
}

// ---------- entrances and exits (sitcom) ----------
const GO = '(?:RE-?ENTERS?|ENTERS?|EXITS?)';
// What may come after the verb. "SAM ENTERS A CONTEST" and "NORA EXITS THE APP" are not somebody at the door.
const AFTER = '(?=\\s*(?:$|[.,;:!?)])|\\s+(?:FROM|WITH|THROUGH|VIA|CARRYING|HOLDING|WEARING|AND|LEFT|RIGHT|UPSTAGE|DOWNSTAGE|QUICKLY|SLOWLY|AGAIN|FOLLOWED|AS|STAGE)\\b)';
let goKey = '', goRe: RegExp | null = null;
/**
 * Where a line of action says that someone who speaks in the script comes in or goes out: the first
 * letter and the one after the last, of the name and the verb. Only at the start of a sentence
 * ("NORA ENTERS." or "ENTER NORA."), so "WHEN NORA ENTERS" and "SHE NEVER EXITS" are left alone.
 */
export function entrances(text: string, names: readonly string[]): [number, number][] {
  if (!names.length || !/\b(?:enters?|exits?)\b/i.test(text)) return [];
  const key = names.join('|');
  if (key !== goKey || !goRe) {
    goKey = key;
    const one = `(?:${[...names].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|')})`;
    const many = `${one}(?:(?:\\s*,\\s*(?:AND\\s+)?|\\s+AND\\s+|\\s*&\\s*)${one})*`;
    goRe = new RegExp(`(^|[.!?]["')]?\\s+|\\n\\s*)(\\(?)(${many}\\s+${GO}${AFTER}|(?:RE-?)?(?:ENTER|EXIT)\\s+${many}${AFTER})`, 'gi');
  }
  const out: [number, number][] = [];
  for (const m of text.matchAll(goRe)) { const a = m.index + m[1].length + m[2].length; out.push([a, a + m[3].length]); }
  return out;
}
/** The names an entrance is looked for under: everyone with a cue. */
export function speakers(blocks: readonly Block[]): string[] {
  const out = new Set<string>();
  for (const b of blocks) if (b.type === 'character') { const n = charName(b.text); if (n) out.add(n); }
  return [...out];
}
/** The words with their entrances underlined, for the files that are not laid out page by page. */
export function withEntrances(text: string, names: readonly string[]): string {
  let out = '', at = 0;
  for (const [a, z] of entrances(text, names)) { out += `${text.slice(at, a)}_${text.slice(a, z)}_`; at = z; }
  return out + text.slice(at);
}

/** Whether a block is a sung line of a speech in this format. */
export const isLyric = (p: Profile, b: Pick<Block, 'type' | 'text'>): boolean => !!p.lyric && b.type === 'dialogue' && /^\s*~/.test(b.text);

/** Who is printed under a scene's heading, or "" when nobody speaks or the writer put their own list there: "(NORA, SAM)". */
export function whoLine(p: Profile, blocks: readonly Block[], i: number): string {
  if (!p.who || blocks[i].omitted) return '';
  const who: string[] = [];
  let first = true;
  for (let k = i + 1; k < blocks.length && blocks[k].type !== 'scene' && blocks[k].type !== 'section'; k++) {
    const b = blocks[k];
    if (b.type === 'note' || b.type === 'synopsis') continue;
    if (first && b.type === 'action' && /^\s*\([^()]*\)\s*$/.test(b.text)) return '';
    first = false;
    if (b.type === 'character') { const n = charName(b.text); if (n && !who.includes(n)) who.push(n); }
  }
  return who.length ? `(${who.join(', ')})` : '';
}
