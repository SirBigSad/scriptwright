// What the screens show. The script's blocks live in the editor while it is open; this store keeps
// the last blocks the editor reported, the page layout worked out from them, and the settings.
import { create } from 'zustand';
import type { Block, Script } from '../model/ast';
import type { FormatId } from '../model/formats';
import type { SceneRow } from '../model/rules';
import type { PageLayout } from '../pagination/paginate';
import type { ScriptMeta } from '../store/db';
import type { Caret } from '../editor/core';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';
import type { Days } from '../features/stats';
import type { Shortcut } from '../features/shortcuts';
import type { SprintRun } from '../features/sprint';
import type { TryResults } from '../features/tryout';
import type { Found } from '../features/update';
import { DEFAULT_PC } from '../wide/layout';
import type { Pc } from '../wide/layout';

export type Theme = 'linen' | 'sepia' | 'black' | 'contrast';
export type View = 'write' | 'pages' | 'board' | 'planner' | 'story' | 'play' | 'series';
export type RefTab = 'bible' | 'beats' | 'takes' | 'scratch' | 'cast';
export type SeriesTab = 'episodes' | 'bible' | 'ledger' | 'search';
export type BoardTab = 'cards' | 'beats' | 'outline' | 'map';
export type Sheet = null | 'look' | 'files' | 'title' | 'help' | 'new' | 'scene' | 'beat' | 'templates' | 'takes' | 'merge' | 'production'
  | 'ink' | 'shots' | 'read' | 'dictate' | 'timing' | 'radar' | 'scratch'
  | 'sync' | 'kept' | 'unlock'
  | 'snapshots' | 'find' | 'reports' | 'goals' | 'cast' | 'char' | 'plots' | 'news' | 'diary'
  | 'compare' | 'breakdown' | 'check' | 'marks'
  | 'settings' | 'autobackups' | 'bin' | 'lock' | 'sprint' | 'shortcuts' | 'tryout'
  | 'keys'
  | 'guide' | 'front' | 'credits'
  | 'reader' | 'way' | 'book'
  | 'target' | 'matter' | 'bookout' | 'bookread'
  | 'line' | 'things' | 'story'
  | 'desk' | 'pitch' | 'readers' | 'sides' | 'strips' | 'days' | 'places' | 'place' | 'print' | 'research';

export interface Settings {
  theme: Theme;
  focusFade: boolean;
  typewriter: boolean;
  view: View;
  deviceId: string;
  lastScript: string | null;
  /** What this device is called in sync labels ("Phone", "PC"). */
  deviceName: string;
  /** The private GitHub repo to sync with, as owner/name. The token is not here: it is in the device's secure storage. */
  syncRepo: string;
  /** When the last sync finished. */
  lastSync: string | null;
  /** The first Scriptwright's scripts have been looked for (it is done once by itself). */
  legacyDone: boolean;
  /** The "What's new" card that was last seen. */
  newsSeen: string;
  /** Words to write each day; 0 for no goal. */
  goal: number;
  /** Sync by itself when the app opens and when you come back to it. */
  autoSync: boolean;
  /** When a backup file was last saved here, when the reminder last spoke, and when this device was first used. */
  lastBackup: string | null;
  backupAsked: string | null;
  since: string | null;
  /** Automatic backups: on or off, when the last one was written, a mark of what it held, and whether the last try failed. */
  autoBackup: boolean;
  autoBackupAt: string | null;
  autoBackupMark: string | null;
  autoBackupFailed: boolean;
  /** The lock may be opened with the device's fingerprint check. (Whether there is a PIN is in the secure storage, not here.) */
  fingerprint: boolean;
  /** The size of the writing and of the app's words, in percent: 100, 115, 130 or 150. */
  textSize: number;
  /** Text shortcuts are filled in while writing. */
  shortcutsOn: boolean;
  /** The minutes last chosen for a sprint. */
  sprintMinutes: number;
  /** Ask GitHub once a day whether a newer build is out; when it was last asked; what it found. */
  updates: boolean;
  updateAsked: string | null;
  updateFound: Found | null;
  /** The phone's daily writing reminder: on or off, and its time as minutes after midnight. Off unless turned on. */
  remind: boolean;
  remindAt: number;
  /** The first start's welcome, over the page on a PC, until another script is made or opened. */
  welcome: boolean;
  /** On the empty line you are in, say what belongs there. */
  hints: boolean;
  /** In a book, straight quotes become curly ones and two hyphens a dash as they are typed. */
  smart: boolean;
  /** Say where a comic page has more words or panels than usually fit. */
  habits: boolean;
  /** The formats whose guide has been offered on this device, and whose tour has been taken to its end. */
  guideSeen: string[];
  tourDone: string[];
  /** The PC workspace: which panels are open and how wide, the zoom, the split view. Used only in a wide window. */
  pc: Pc;
}
export const DEFAULT_SETTINGS: Settings = { theme: 'linen', focusFade: false, typewriter: false, view: 'write', deviceId: '', lastScript: null, deviceName: '', syncRepo: '', lastSync: null, legacyDone: false, newsSeen: '', goal: 0, autoSync: false, lastBackup: null, backupAsked: null, since: null, autoBackup: false, autoBackupAt: null, autoBackupMark: null, autoBackupFailed: false, fingerprint: false, textSize: 100, shortcutsOn: true, sprintMinutes: 15, updates: false, updateAsked: null, updateFound: null, remind: false, welcome: false, hints: true, smart: true, habits: true, guideSeen: [], tourDone: [], remindAt: 19 * 60, pc: DEFAULT_PC };

export interface AppState {
  ready: boolean;
  settings: Settings;
  /** The open script. Its `blocks` are as of the last save or load; `blocks` below is live. */
  script: Script | null;
  /** Counts up each time a script is put into the editor, so the editor knows to load. */
  loadToken: number;
  blocks: Block[];
  layout: PageLayout | null;
  scenes: SceneRow[];
  caret: Caret;
  list: ScriptMeta[];
  sheet: Sheet;
  /** What the open sheet is about: a scene id, a beat id, a take id. */
  sheetArg: string | null;
  boardTab: BoardTab;
  /** The cards chosen on the board with Ctrl, Shift or the arrow keys (the PC workspace only). */
  cardSel: string[];
  /** Series, the scratchpad, and the sketches loaded so far (by id). */
  shows: Show[];
  showId: string | null;
  seriesTab: SeriesTab;
  scratch: ScratchNote[];
  sketches: Record<string, Sketch>;
  /** The reference drawer beside the page. */
  refOpen: boolean;
  refTab: RefTab;
  /** The table read: the block being read aloud, and whether it is going. */
  reading: string | null;
  readState: 'off' | 'on' | 'paused';
  /** The stopwatch: the scene being timed and when it was started (ms), or the seconds held while stopped. */
  watch: { sceneId: string; startedAt: number | null; held: number } | null;
  /** Sync: whether a token is stored, what it is doing, and the last thing it had to say. */
  hasToken: boolean;
  syncing: boolean;
  /** `syncing` stands for a backup, or the old app's scripts, being put together with what is here. */
  mergingFile: boolean;
  syncNote: string | null;
  /** How many kept copies (versions that lost a merge) there are. */
  keptCount: number;
  /** A locked backup waiting for its password. */
  lockedFile: string | null;
  /** Words written on each day, on this device. */
  days: Days;
  /** How many problems the crash diary holds. */
  diaryCount: number;
  /** The lock: whether a PIN is set, whether the app is locked now, until when wrong tries must wait (ms), and whether a fingerprint can open it. */
  hasPin: boolean;
  locked: boolean;
  lockWait: number;
  canFinger: boolean;
  /** A PIN was set but the device cannot give it back: the lock stays shut and says what to do. */
  lockBroken: boolean;
  /** Why the last automatic backup was not written, when the reason is one the writer can act on. */
  autoSaid: string | null;
  /** How many scripts wait in the bin. */
  binCount: number;
  /** Automatic backups are locked with a password (it is in the secure storage, never here). */
  autoLocked: boolean;
  /** Why the daily reminder went back off (Android would not allow notifications), in words for Settings. Null when there is nothing to say. */
  remindWhy: string | null;
  /** The sprint that is running: when it started (ms), how long it is, and the words written in it so far. */
  sprint: { startedAt: number; minutes: number; words: number } | null;
  sprints: SprintRun[];
  shortcuts: Shortcut[];
  /** The tester's marks, by build. */
  tryResults: TryResults;
  drawer: boolean;
  /** The strip above the page that offers the guide of a format new to this device, or walks the writer through it. */
  coach: { format: FormatId; step: number | null; /** The practice script it opened, and the one to go back to. */ practice?: string; back?: string } | null;
  toast: string | null;
  saveState: 'saved' | 'dirty' | 'failed';
  /** Writes to storage that have started and not yet finished. "Saved" is only said at zero. */
  writing: number;
  canUndo: boolean;
  canRedo: boolean;
}

export const useApp = create<AppState>(() => ({
  ready: false, settings: DEFAULT_SETTINGS, script: null, loadToken: 0, blocks: [], layout: null, scenes: [],
  caret: { i: 0, o: 0 }, list: [], sheet: null, sheetArg: null, boardTab: 'cards', cardSel: [], shows: [], showId: null, seriesTab: 'episodes', scratch: [], sketches: {}, refOpen: false, refTab: 'scratch',
  reading: null, readState: 'off', watch: null, hasToken: false, syncing: false, mergingFile: false, syncNote: null, keptCount: 0, lockedFile: null, days: {}, diaryCount: 0, hasPin: false, locked: false, lockBroken: false, autoSaid: null, lockWait: 0, canFinger: false, binCount: 0, autoLocked: false, remindWhy: null, sprint: null, sprints: [], shortcuts: [], tryResults: {}, coach: null, drawer: false, toast: null, saveState: 'saved', writing: 0, canUndo: false, canRedo: false,
}));

export const app = useApp;
