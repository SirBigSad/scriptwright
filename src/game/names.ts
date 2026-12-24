// Names a game engine accepts: letters, digits and _, never a word the language keeps for itself, never
// two alike. Used by the Ink and the Yarn Spinner file. Pure.
import type { GameVar, Story, StoryScene, Test } from '../model/game';

// Every word Ink or Yarn Spinner keeps for itself, and the first node's name in a Yarn file.
const KEPT = new Set(('and or not mod has hasnt true false else elseif if endif end done stop jump set declare local to is as eq neq gt lt gte lte xor return temp ref function include external const var list todo knot stitch start null string number bool title tags once endonce when case enum endenum detour call wait visited visited_count random random_range dice round floor ceil int float decimal inc dec min max pow seed_random choice_count turns turns_since read_count list_value list_random list_min list_max list_all list_count list_invert list_range stitches').split(' '));
const slug = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/[œŒ]/g, 'oe').replace(/['’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40).replace(/_+$/, '');

export interface CodeNames { scene: Map<string, string>; barks: Map<string, string>; thing: Map<string, string>; make: (wanted: string, fallback: string) => string }
export function codeNames(story: Story): CodeNames {
  const used = new Set<string>();
  const make = (wanted: string, fallback: string): string => {
    let s = slug(wanted) || fallback;
    if (/^\d/.test(s) || KEPT.has(s)) s = `${fallback.replace(/_?\d+$/, '')}_${s}`;
    let out = s;
    for (let k = 2; used.has(out); k++) out = `${s}_${k}`;
    used.add(out);
    return out;
  };
  return {
    scene: new Map(story.scenes.map((s) => [s.id, make(s.name, `scene_${s.n}`)])),
    barks: new Map(story.barks.map((b, k) => [b.id, make(`barks ${b.name}`, `barks_${k + 1}`)])),
    thing: new Map(story.vars.map((v, k) => [v.id, make(v.name, `thing_${k + 1}`)])),
    make,
  };
}
/** The conditions that can be asked. One about something that is no longer there is left out, as in the play-through. */
export const known = (tests: readonly Test[] | undefined, vars: ReadonlyMap<string, GameVar>): Test[] => (tests ?? []).filter((t) => t.seen || vars.has(t.var));
/** One line: no line breaks, no doubled spaces. */
export const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim();
export const sceneTitle = (s: Pick<StoryScene, 'n' | 'name'>): string => !s.n ? oneLine(s.name) : `Scene ${s.n}${s.name ? `: ${oneLine(s.name)}` : ''}`;
