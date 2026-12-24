// The format checker: reads the script for the slips a reader or a production office would trip on. Pure.
import type { Block } from '../model/ast';
import { checkBook } from '../model/bookcheck';
import { SCREENPLAY, label } from '../model/formats';
import type { Profile } from '../model/formats';
import { beforePages, comicPages, habits } from '../model/comic';
import type { Way } from '../model/planner';
import { charName, heading } from '../model/rules';

export interface Issue { blockId: string; i: number; kind: string; what: string; /** Not a slip: over the usual habit for a comic page (model/comic.ts). */ habit?: true }

const TIMES = /\b(DAY|NIGHT|MORNING|EVENING|DAWN|DUSK|NOON|AFTERNOON|LATER|CONTINUOUS|SAME|SUNSET|SUNRISE|MIDNIGHT|MOMENTS LATER)\b/;

// A radio cue that names no sound at all. Only these words and nothing else, so a real cue is never doubted.
const VAGUE = /^(?:(?:SOUND|SFX|FX|ATMOS|F\/X)\s*:?\s*)?(?:(?:SOME|VARIOUS|GENERAL|THE|A|LOUD|STRANGE|WEIRD|BACKGROUND|KITCHEN|STREET|OUTDOOR|INDOOR)\s+)*(?:NOISES?|SOUNDS?|SOUND EFFECTS?|EFFECTS?|ATMOSPHERE|AMBIENCE)\s*(?:EFFECTS?)?[.!]?$/i;

/** Everything that looks wrong, in script order. An empty list means a clean script. */
export function checkFormat(blocks: readonly Block[], P: Profile = SCREENPLAY, way: Way = 'ltr'): Issue[] {
  if (P.prose) return checkBook(blocks).map(({ blockId, i, kind, what }) => ({ blockId, i, kind, what }));
  const plainFormat = P.id === 'screenplay';
  const one = P.unit[0];
  // What an empty line of each kind is called here ("An empty balloon line").
  const called = (b: Block): string => (plainFormat ? (b.type === 'paren' ? 'parenthetical' : b.type) : label(P, b.type).toLowerCase());
  const out: Issue[] = [];
  const say = (i: number, kind: string, what: string) => out.push({ blockId: blocks[i].id, i, kind, what });
  // Notes and page breaks are not printed: the lines either side of them are neighbours.
  const shown = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.type !== 'note' && x.b.type !== 'pageBreak');
  // In a play a speech goes on after a stage direction in the middle of it.
  let cued = false;
  shown.forEach(({ b, i }, k) => {
    if (b.type === 'scene' || b.type === 'section') cued = false; else if (b.type === 'character') cued = true;
    const prev = shown[k - 1]?.b, next = shown[k + 1]?.b;
    const text = b.text.trim();
    // A heading the app counts (PAGE ONE, PANEL 2, SCENE 3) is complete with nothing typed.
    const counted = (b.type === 'scene' || b.type === 'shot') && !!P.auto[b.type];
    // Where a game's go-to line leads stands beside its words; Check the story looks after it.
    if (P.id === 'game' && !text && (b.type === 'transition' || b.type === 'shot')) { if (b.type === 'shot') say(i, 'choice', 'A choice with no words: the player would see an empty button'); return; }
    if (!text && !counted) { if (b.type !== 'action' || (prev && next)) say(i, 'empty', b.type === 'scene' ? 'A scene heading with nothing written' : `An empty ${called(b)} line`); return; }
    if (b.type === 'scene') {
      const h = heading(text);
      if (!b.omitted) {
        if (!P.intExt) { /* headings here are not written INT. PLACE - TIME */ }
        else if (!h.pre) say(i, 'heading', 'A scene heading that does not start with INT. or EXT.');
        else if (!h.place) say(i, 'heading', 'A scene heading with no place');
        else if (!h.time) say(i, 'heading', 'A scene heading with no time of day (as in “- DAY”)');
        else if (!TIMES.test(h.time)) say(i, 'heading', `An unusual time of day: “${h.time}”`);
        if (!next || next.type === 'scene') say(i, 'empty-scene', one === 'page' ? 'A page with nothing on it' : 'A scene with nothing in it');
        else if (P.id === 'game' && !text) say(i, 'heading', 'A scene with no name. A name makes it easy to find in the map and the lists');
      }
    } else if (b.type === 'shot' && P.id === 'comic') {
      if (!text && (!next || next.type === 'shot' || next.type === 'scene')) say(i, 'empty-panel', 'A panel with nothing in it');
    } else if (b.type === 'shot' && P.beside && VAGUE.test(text)) {
      say(i, 'vague', 'A sound nobody could make from this. Say what makes it: “a kettle boils dry”, not “kitchen noises”');
    } else if (b.type === 'character') {
      if (!charName(text)) say(i, 'cue', 'A character line with no name');
      if (!next || (next.type !== 'dialogue' && next.type !== 'paren')) say(i, 'cue', 'A character name with nothing said under it');
    } else if (b.type === 'dialogue') {
      if (P.id === 'comic') {
        let from = k - 1;
        while (from >= 0 && shown[from].b.type === 'paren') from--;
        if (from < 0 || (shown[from].b.type !== 'character' && shown[from].b.type !== 'dialogue')) say(i, 'speech', 'Words with no speaker line above them. The planner and the lettering script show them as “Speaker not named”, without a balloon number');
      } else if (!prev || (prev.type !== 'character' && prev.type !== 'paren' && prev.type !== 'dialogue' && !(P.el.action.after && cued && prev.type === 'action'))) say(i, 'speech', 'A speech with no character name above it');
    } else if (b.type === 'paren') {
      if (!prev || (prev.type !== 'character' && prev.type !== 'dialogue')) say(i, 'paren', 'A parenthetical outside a speech');
      else if (prev.type === 'character' && (!next || next.type !== 'dialogue')) say(i, 'paren', 'A parenthetical with nothing said after it');
    } else if (b.type === 'transition') {
      if (P.intExt && !/(:|OUT\.?|IN|BLACK\.?)$/i.test(text)) say(i, 'transition', 'A transition that does not end like “CUT TO:”');
    } else if (b.type === 'action') {
      if (P.intExt && /^(INT|EXT|INT\.?\/EXT|I\/E)[. ]/i.test(text) && text === text.toUpperCase()) say(i, 'heading', 'This reads like a scene heading but is an action line');
    }
    if (/ {2,}/.test(text.replace(/[.?!:] {2}/g, ''))) say(i, 'spaces', 'Two spaces in a row');
    if (b.type !== 'transition' && /\*[\p{L}\d]|[\p{L}\d]\*/u.test(text.replace(/\*{3,}/g, '').replace(/\*\*(\S(.*?\S)?)\*\*/g, '$1').replace(/\*(\S(.*?\S)?)\*/g, '$1'))) say(i, 'emphasis', 'A * with no partner: emphasis that is opened and not closed');
  });
  if (P.id === 'comic') {
    // How much fits on a page: habits, said once each, in script order with the rest.
    const at = new Map(blocks.map((b, i) => [b.id, i]));
    if (beforePages(blocks)) say(blocks.findIndex((b) => b.type !== 'note' && b.type !== 'synopsis' && b.type !== 'section' && !!b.text.trim()), 'early', 'Words above the first page heading belong to no page, so the planner and the drawn book leave them out. Put a page heading over them');
    for (const p of comicPages(blocks)) for (const h of habits(p, way)) out.push({ blockId: h.id, i: at.get(h.id) ?? 0, kind: `habit-${h.kind}`, what: h.what, habit: true });
    out.sort((a, b) => a.i - b.i);
  }
  return out;
}
