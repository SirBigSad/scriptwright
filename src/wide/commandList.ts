// Every command of the PC workspace, in one list: its name, where it is filed, and its keys. The
// command palette, the keyboard and the sheet of shortcuts all read this list, so they cannot
// disagree. What a command does is in commands.ts, which must have one entry for each id here (the
// compiler checks it). Pure.
import { matches } from './keys';
import type { Press } from './keys';

export type Group = 'Go' | 'Write' | 'Scenes' | 'See' | 'Script' | 'Tools' | 'App';
export const GROUPS: readonly Group[] = ['Write', 'Go', 'Scenes', 'See', 'Script', 'Tools', 'App'];

export interface Command {
  id: string;
  name: string;
  group: Group;
  keys?: readonly string[];
  /** Other words someone might type to find it. */
  words?: string;
  /** Left to a text field while the writer is in one (undo there undoes the field). */
  field?: true;
  /** Works while a dialog is open. */
  always?: true;
  /** The kind of line it sets, so its name can follow the script's format. */
  el?: 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot';
}

const LIST = [
  { id: 'el-scene', name: 'Scene heading', group: 'Write', keys: ['Ctrl+1'], field: true, el: 'scene' },
  { id: 'el-action', name: 'Action', group: 'Write', keys: ['Ctrl+2'], field: true, el: 'action' },
  { id: 'el-character', name: 'Character', group: 'Write', keys: ['Ctrl+3'], field: true, el: 'character' },
  { id: 'el-paren', name: 'Parenthetical', group: 'Write', keys: ['Ctrl+4'], field: true, el: 'paren' },
  { id: 'el-dialogue', name: 'Dialogue', group: 'Write', keys: ['Ctrl+5'], field: true, el: 'dialogue' },
  { id: 'el-transition', name: 'Transition', group: 'Write', keys: ['Ctrl+6'], field: true, el: 'transition' },
  { id: 'el-shot', name: 'Shot', group: 'Write', keys: ['Ctrl+7'], field: true, el: 'shot' },
  { id: 'dual', name: 'Dual dialogue on or off', group: 'Write', keys: ['Ctrl+Shift+D'], field: true, words: 'side by side two speeches' },
  { id: 'lyric', name: 'A sung line, on or off', group: 'Write', field: true, words: 'song lyric music' },
  { id: 'offer', name: 'Take the first suggestion', group: 'Write', keys: ['Ctrl+Space'], field: true, words: 'autocomplete name place' },
  { id: 'bold', name: 'Bold', group: 'Write', keys: ['Ctrl+B'], field: true, words: 'emphasis' },
  { id: 'italic', name: 'Italic', group: 'Write', keys: ['Ctrl+I'], field: true, words: 'emphasis slanted' },
  { id: 'underline', name: 'Underline', group: 'Write', keys: ['Ctrl+U'], field: true, words: 'emphasis' },
  { id: 'undo', name: 'Undo', group: 'Write', keys: ['Ctrl+Z'], field: true },
  { id: 'redo', name: 'Redo', group: 'Write', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], field: true },
  { id: 'note', name: 'Add a note under this line', group: 'Write', keys: ['Ctrl+M'], words: 'comment' },
  { id: 'bookmark', name: 'Bookmark this line', group: 'Write', keys: ['Ctrl+D'], words: 'keep place' },
  { id: 'line-take', name: 'Keep this wording as a take', group: 'Write', keys: ['Alt+T'], words: 'alternative version line' },
  { id: 'line-copy', name: 'Duplicate this line', group: 'Write', words: 'copy' },
  { id: 'ink', name: 'Ink on this line', group: 'Write', words: 'draw margin pen' },

  { id: 'palette', name: 'Find anything', group: 'Go', keys: ['Ctrl+K'], always: true, words: 'command palette search action' },
  { id: 'goto', name: 'Go to a scene or page, bookmarks, notes', group: 'Go', keys: ['Ctrl+G'], words: 'jump number' },
  { id: 'find', name: 'Find and replace', group: 'Go', keys: ['Ctrl+F', 'Ctrl+H'], always: true, words: 'search words rename' },
  { id: 'scene-next', name: 'Next scene', group: 'Go', keys: ['Alt+Down'] },
  { id: 'scene-prev', name: 'Previous scene', group: 'Go', keys: ['Alt+Up'] },

  { id: 'scene-card', name: 'Open this scene’s card', group: 'Scenes', keys: ['Alt+Enter'], words: 'summary colour status' },
  { id: 'scene-new', name: 'New scene after this one', group: 'Scenes', keys: ['Ctrl+Shift+Enter'], words: 'add page' },
  { id: 'scene-up', name: 'Move this scene earlier', group: 'Scenes', keys: ['Alt+Shift+Up'] },
  { id: 'scene-down', name: 'Move this scene later', group: 'Scenes', keys: ['Alt+Shift+Down'] },
  { id: 'scene-copy', name: 'Duplicate this scene', group: 'Scenes', words: 'copy' },
  { id: 'scene-omit', name: 'Omit this scene, or bring it back', group: 'Scenes' },
  { id: 'novel-split', name: 'Begin a new chapter here', group: 'Scenes', keys: ['Alt+Shift+Enter'], words: 'split chapter in two divide book' },
  { id: 'novel-join', name: 'Join this chapter with the one before', group: 'Scenes', words: 'merge combine book' },
  { id: 'panel-new', name: 'New panel after this one', group: 'Scenes', words: 'add comic' },
  { id: 'panel-draw', name: 'Draw in this panel', group: 'Scenes', words: 'sketch rough pen comic' },
  { id: 'story-to', name: 'Where this choice leads', group: 'Scenes', keys: ['Alt+L'], words: 'link go to scene branch game story' },
  { id: 'story-line', name: 'This line in the story: conditions and changes', group: 'Scenes', words: 'only if remember variable flag once game' },
  { id: 'story-choice', name: 'New choice at the end of this scene', group: 'Scenes', words: 'add branch option game player' },
  { id: 'takes', name: 'Takes of this line and scene', group: 'Scenes', words: 'versions alternatives' },

  { id: 'view-write', name: 'Write', group: 'See', keys: ['Alt+1'], words: 'editor script' },
  { id: 'view-pages', name: 'Page view', group: 'See', keys: ['Alt+2'], words: 'print preview' },
  { id: 'view-cards', name: 'Cards', group: 'See', keys: ['Alt+3'], words: 'board index corkboard' },
  { id: 'view-beats', name: 'Beats', group: 'See', keys: ['Alt+4'], words: 'board structure' },
  { id: 'view-outline', name: 'Outline', group: 'See', keys: ['Alt+5'], words: 'board acts' },
  { id: 'view-map', name: 'Map', group: 'See', keys: ['Alt+6'], words: 'board length' },
  { id: 'view-series', name: 'Series', group: 'See', keys: ['Alt+7'], words: 'episodes bible' },
  { id: 'view-planner', name: 'Page planner', group: 'See', keys: ['Alt+8'], words: 'comic graphic novel layout panels thumbnails storyboard draw' },
  { id: 'planner-book', name: 'Page planner: the whole book', group: 'See', words: 'thumbnails overview pages comic' },
  { id: 'planner-side', name: 'Page planner beside the script', group: 'See', words: 'split comic panels' },
  { id: 'book-read', name: 'Read the rough book', group: 'See', words: 'reader comic turn pages panel by panel full screen' },
  { id: 'book-way', name: 'Which way the book is read', group: 'See', words: 'direction right to left manga vertical scroll webtoon comic' },
  { id: 'book-mark', name: 'Mark how far pages have come', group: 'See', words: 'progress status pencils inks colours letters done comic' },
  { id: 'novel-printed', name: 'The pages of the printed book', group: 'See', words: 'facing pages layout preview typeset' },
  { id: 'novel-typed', name: 'The pages of the manuscript', group: 'See', words: 'double spaced preview submission' },
  { id: 'view-story', name: 'Branch map', group: 'See', keys: ['Alt+9'], words: 'game story tree flow choices scenes graph' },
  { id: 'story-side', name: 'Branch map beside the script', group: 'See', words: 'split game story choices' },
  { id: 'play-here', name: 'Play the story from this scene', group: 'See', keys: ['Alt+P'], words: 'test game preview run choices' },
  { id: 'play-start', name: 'Play the story from the start', group: 'See', words: 'test game preview run choices' },
  { id: 'play-side', name: 'Play beside the script', group: 'See', words: 'split test game preview choices' },
  { id: 'line-ids', name: 'Line ids, shown or hidden', group: 'See', words: 'voice translation numbers game' },
  { id: 'split', name: 'Split view on or off', group: 'See', keys: ['Alt+S'], words: 'side by side two panes' },
  { id: 'nav', name: 'Left sidebar on or off', group: 'See', keys: ['Ctrl+\\'], words: 'navigator scenes panel hide' },
  { id: 'dock', name: 'Right sidebar on or off', group: 'See', keys: ['Ctrl+Shift+\\'], words: 'inspector scene details panel hide' },
  { id: 'ref', name: 'Reference: scratchpad, bible, beats, takes, cast', group: 'See', words: 'drawer' },
  { id: 'focus', name: 'Focus mode: only the page', group: 'See', keys: ['F11'], words: 'full screen distraction free' },
  { id: 'zoom-in', name: 'Larger', group: 'See', keys: ['Ctrl+='], words: 'zoom in bigger' },
  { id: 'zoom-out', name: 'Smaller', group: 'See', keys: ['Ctrl+-'], words: 'zoom out' },
  { id: 'zoom-reset', name: 'Usual size', group: 'See', keys: ['Ctrl+0'], words: 'zoom 100% fit' },
  { id: 'fade', name: 'Focus fade on or off', group: 'See', words: 'dim lines' },
  { id: 'typewriter', name: 'Typewriter scrolling on or off', group: 'See' },
  { id: 'look', name: 'Look: paper, text size, format', group: 'See', words: 'theme dark black sepia contrast a4 letter' },

  { id: 'new', name: 'New script or book', group: 'Script', keys: ['Alt+N'], words: 'create' },
  { id: 'open', name: 'Open a file', group: 'Script', keys: ['Ctrl+O'], words: 'import final draft fountain word pdf backup' },
  { id: 'save', name: 'Save now', group: 'Script', keys: ['Ctrl+S'], always: true },
  { id: 'export', name: 'Export', group: 'Script', keys: ['Ctrl+E'], words: 'pdf final draft fountain word web' },
  { id: 'print', name: 'Print', group: 'Script', keys: ['Ctrl+P'], words: 'paper printer' },
  { id: 'book-letters', name: 'Lettering script for Word', group: 'Script', words: 'letterer balloons export docx comic' },
  { id: 'book-pdf', name: 'The rough book as a PDF', group: 'Script', words: 'export print facing pages thumbnails comic' },
  { id: 'book-pack', name: 'Artist’s pack as a PDF', group: 'Script', words: 'export print script roughs side by side comic' },
  { id: 'novel-target', name: 'Book target', group: 'Script', words: 'word count goal deadline per day chapter' },
  { id: 'novel-matter', name: 'Before and after the story', group: 'Script', words: 'front matter back matter copyright dedication epigraph prologue epilogue acknowledgements about the author' },
  { id: 'novel-word', name: 'Manuscript for Word', group: 'Script', words: 'export docx agent publisher submission standard' },
  { id: 'novel-manuscript', name: 'Manuscript as a PDF', group: 'Script', words: 'export agent publisher submission standard print' },
  { id: 'novel-print', name: 'Printed book as a PDF', group: 'Script', words: 'export print on demand trim size inside pages paperback' },
  { id: 'novel-epub', name: 'E-book', group: 'Script', words: 'export epub kindle kobo reader cover' },
  { id: 'novel-rtf', name: 'Word-processor file (.rtf)', group: 'Script', words: 'export manuscript' },
  { id: 'novel-html', name: 'The book as a web page', group: 'Script', words: 'export html' },
  { id: 'novel-md', name: 'The book as Markdown', group: 'Script', words: 'export text md' },
  { id: 'novel-txt', name: 'The book as plain text', group: 'Script', words: 'export txt' },
  { id: 'game-voice', name: 'Recording script as a PDF', group: 'Script', words: 'export voice actor lines takes studio game' },
  { id: 'game-voice-word', name: 'Recording script for Word', group: 'Script', words: 'export voice actor lines docx game' },
  { id: 'game-lines', name: 'Every line for Excel', group: 'Script', words: 'export spreadsheet xlsx translation localisation game' },
  { id: 'game-csv', name: 'Every line for any spreadsheet (CSV)', group: 'Script', words: 'export translation localisation game' },
  { id: 'game-ink', name: 'Ink file', group: 'Script', words: 'export unity unreal godot inkle game' },
  { id: 'game-yarn', name: 'Yarn Spinner file', group: 'Script', words: 'export unity game' },
  { id: 'title', name: 'Title page', group: 'Script', words: 'author contact' },
  { id: 'front', name: 'Cast, place and time', group: 'Script', words: 'characters page setting stage play front' },
  { id: 'snapshots', name: 'Snapshots', group: 'Script', words: 'versions history copy' },
  { id: 'compare', name: 'Compare drafts', group: 'Script', words: 'difference changes' },
  { id: 'production', name: 'Revisions and locks', group: 'Script', words: 'colour marks numbers' },

  { id: 'cast', name: 'Characters', group: 'Tools', words: 'people cards' },
  { id: 'plots', name: 'Plotlines', group: 'Tools', words: 'a story b story' },
  { id: 'templates', name: 'Story templates', group: 'Tools', words: 'beats structure' },
  { id: 'reports', name: 'Reports', group: 'Tools', words: 'statistics who speaks' },
  { id: 'check', name: 'Check the format', group: 'Tools', words: 'mistakes slips' },
  { id: 'story-check', name: 'Check the story', group: 'Tools', words: 'dead ends broken links loops unreachable warnings game' },
  { id: 'story-things', name: 'What the game remembers', group: 'Tools', words: 'variables flags numbers state inventory game' },
  { id: 'breakdown', name: 'Breakdown', group: 'Tools', words: 'props wardrobe needs' },
  { id: 'desk', name: 'Pitch and production', group: 'Tools', words: 'stripboard call sheet sides locations research reader header footer' },
  { id: 'goals', name: 'Writing goals', group: 'Tools', words: 'words today streak' },
  { id: 'sprint', name: 'Writing sprint', group: 'Tools', words: 'timer' },
  { id: 'scratch', name: 'Scratchpad', group: 'Tools', words: 'ideas notes' },
  { id: 'read', name: 'Table read', group: 'Tools', words: 'voices aloud listen' },
  { id: 'dictate', name: 'Dictate', group: 'Tools', words: 'speak microphone' },
  { id: 'timing', name: 'Timing', group: 'Tools', words: 'running time stopwatch' },
  { id: 'radar', name: 'Continuity', group: 'Tools', words: 'days first appearances' },

  { id: 'keys', name: 'All keyboard shortcuts', group: 'App', keys: ['F1', 'Ctrl+/'], always: true },
  { id: 'settings', name: 'Settings', group: 'App', keys: ['Ctrl+,'], words: 'lock backup bin shortcuts preferences' },
  { id: 'sync', name: 'Sync and backup', group: 'App', words: 'github phone file' },
  { id: 'guide', name: 'How this format works', group: 'App', words: 'guide learn teach explain layout margins help' },
  { id: 'tour', name: 'Take the short tour of this format', group: 'App', words: 'guide learn walkthrough practice sample' },
  { id: 'help', name: 'Help', group: 'App' },
  { id: 'news', name: 'What’s new', group: 'App' },
  { id: 'diary', name: 'Problems', group: 'App', words: 'crash errors' },
  { id: 'lock', name: 'Lock now', group: 'App', words: 'pin' },
] as const satisfies readonly Command[];

export type CommandId = (typeof LIST)[number]['id'];
export const COMMANDS: readonly (Command & { id: CommandId })[] = LIST;
const BY_ID = new Map(COMMANDS.map((c) => [c.id, c]));
export const command = (id: CommandId): Command => BY_ID.get(id)!;
export const keysOf = (id: CommandId): readonly string[] => command(id).keys ?? [];

/** The command a key press asks for, if any. */
export function commandFor(e: Press): (Command & { id: CommandId }) | null {
  return COMMANDS.find((c) => c.keys?.some((k) => matches(k, e))) ?? null;
}
