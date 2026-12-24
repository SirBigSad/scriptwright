// What the branch map and the play-through have open right now. Nothing here is kept: the story, and
// the places of scenes moved by hand, are on the script (src/model/game.ts).
import { create } from 'zustand';
import type { Value } from '../model/game';
import { hooks, setView } from '../ui/actions';
import { app } from '../ui/state';
import type { View } from '../ui/state';

export interface StoryState {
  /** The map as a plain list. Null until the writer has chosen: a very small screen starts with the list. */
  list: boolean | null;
  /** How large the map is drawn, 1 for full size; 0 fits it to its window. */
  zoom: number;
  /** A playing is where it began and the choices made. What is shown is worked out from the script as it is now, so a change in the script is there at once. */
  from: string | null; picks: readonly string[]; begin: Readonly<Record<string, Value>> | null;
  /** Everything seen since the app was opened, for this script. */
  seen: ReadonlySet<string>;
  /** What the game remembers stands beside the play-through; what has been seen, too. */
  aside: 'things' | 'seen' | null;
  /** Where the play-through was opened from, to go back there. */
  back: View;
}
const FRESH = { zoom: 0, from: null, picks: [], begin: null, seen: new Set<string>(), aside: null } as const;
export const useStory = create<StoryState>(() => ({ list: null, back: 'write', ...FRESH }));
export const story = useStory;
/** Plays from a scene, or from the start. */
export function playFrom(id: string | null = null, show = true): void {
  const { view } = app.getState().settings;
  story.setState({ from: id, picks: [], begin: null, ...(view !== 'play' ? { back: view } : {}) });
  if (show && view !== 'play') setView('play');
}
hooks.storyBack = () => {
  if (story.getState().aside) { story.setState({ aside: null }); return true; }
  if (app.getState().settings.view === 'play' && story.getState().back === 'story') { story.setState({ back: 'write' }); setView('story'); return true; }
  return false;
};
app.subscribe((s, was) => { if (s.script?.id !== was.script?.id) story.setState(FRESH); });
