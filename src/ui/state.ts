// What the screens show. The script's blocks live in the editor while it is open; this store keeps
// the last blocks the editor reported, the page layout worked out from them, and the settings.
import { create } from 'zustand';
import type { Block, Script } from '../model/ast';
import type { SceneRow } from '../model/rules';
import type { PageLayout } from '../pagination/paginate';
import type { ScriptMeta } from '../store/db';
import type { Caret } from '../editor/core';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';

export type Theme = 'linen' | 'sepia' | 'black';
export type View = 'write' | 'pages' | 'board' | 'series';
export type RefTab = 'bible' | 'beats' | 'takes' | 'scratch';
export type SeriesTab = 'episodes' | 'bible' | 'ledger' | 'search';
export type BoardTab = 'cards' | 'beats' | 'outline' | 'map';
export type Sheet = null | 'look' | 'files' | 'title' | 'help' | 'new' | 'scene' | 'beat' | 'templates' | 'takes' | 'merge' | 'production'
  | 'ink' | 'shots' | 'read' | 'dictate' | 'timing' | 'radar' | 'scratch'
  | 'sync' | 'kept' | 'unlock';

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
}
export const DEFAULT_SETTINGS: Settings = { theme: 'linen', focusFade: false, typewriter: false, view: 'write', deviceId: '', lastScript: null, deviceName: '', syncRepo: '', lastSync: null, legacyDone: false };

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
  syncNote: string | null;
  /** How many kept copies (versions that lost a merge) there are. */
  keptCount: number;
  /** A locked backup waiting for its password. */
  lockedFile: string | null;
  drawer: boolean;
  toast: string | null;
  saveState: 'saved' | 'dirty' | 'failed';
  canUndo: boolean;
  canRedo: boolean;
}

export const useApp = create<AppState>(() => ({
  ready: false, settings: DEFAULT_SETTINGS, script: null, loadToken: 0, blocks: [], layout: null, scenes: [],
  caret: { i: 0, o: 0 }, list: [], sheet: null, sheetArg: null, boardTab: 'cards', shows: [], showId: null, seriesTab: 'episodes', scratch: [], sketches: {}, refOpen: false, refTab: 'scratch',
  reading: null, readState: 'off', watch: null, hasToken: false, syncing: false, syncNote: null, keptCount: 0, lockedFile: null, drawer: false, toast: null, saveState: 'saved', canUndo: false, canRedo: false,
}));

export const app = useApp;
