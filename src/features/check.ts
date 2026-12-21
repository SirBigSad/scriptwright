// The format checker: reads the script for the slips a reader or a production office would trip on. Pure.
import type { Block } from '../model/ast';
import { charName, heading } from '../model/rules';

export interface Issue { blockId: string; i: number; kind: string; what: string }

const TIMES = /\b(DAY|NIGHT|MORNING|EVENING|DAWN|DUSK|NOON|AFTERNOON|LATER|CONTINUOUS|SAME|SUNSET|SUNRISE|MIDNIGHT|MOMENTS LATER)\b/;

/** Everything that looks wrong, in script order. An empty list means a clean script. */
export function checkFormat(blocks: readonly Block[]): Issue[] {
  const out: Issue[] = [];
  const say = (i: number, kind: string, what: string) => out.push({ blockId: blocks[i].id, i, kind, what });
  // Notes and page breaks are not printed: the lines either side of them are neighbours.
  const shown = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.type !== 'note' && x.b.type !== 'pageBreak');
  shown.forEach(({ b, i }, k) => {
    const prev = shown[k - 1]?.b, next = shown[k + 1]?.b;
    const text = b.text.trim();
    if (!text) { if (b.type !== 'action' || (prev && next)) say(i, 'empty', b.type === 'scene' ? 'A scene heading with nothing written' : `An empty ${b.type === 'paren' ? 'parenthetical' : b.type} line`); return; }
    if (b.type === 'scene') {
      const h = heading(text);
      if (!b.omitted) {
        if (!h.pre) say(i, 'heading', 'A scene heading that does not start with INT. or EXT.');
        else if (!h.place) say(i, 'heading', 'A scene heading with no place');
        else if (!h.time) say(i, 'heading', 'A scene heading with no time of day (as in “- DAY”)');
        else if (!TIMES.test(h.time)) say(i, 'heading', `An unusual time of day: “${h.time}”`);
        if (!next || next.type === 'scene') say(i, 'empty-scene', 'A scene with nothing in it');
      }
    } else if (b.type === 'character') {
      if (!charName(text)) say(i, 'cue', 'A character line with no name');
      if (!next || (next.type !== 'dialogue' && next.type !== 'paren')) say(i, 'cue', 'A character name with nothing said under it');
    } else if (b.type === 'dialogue') {
      if (!prev || (prev.type !== 'character' && prev.type !== 'paren' && prev.type !== 'dialogue')) say(i, 'speech', 'A speech with no character name above it');
    } else if (b.type === 'paren') {
      if (!prev || (prev.type !== 'character' && prev.type !== 'dialogue')) say(i, 'paren', 'A parenthetical outside a speech');
      else if (prev.type === 'character' && (!next || next.type !== 'dialogue')) say(i, 'paren', 'A parenthetical with nothing said after it');
    } else if (b.type === 'transition') {
      if (!/(:|OUT\.?|IN|BLACK\.?)$/i.test(text)) say(i, 'transition', 'A transition that does not end like “CUT TO:”');
    } else if (b.type === 'action') {
      if (/^(INT|EXT|INT\.?\/EXT|I\/E)[. ]/i.test(text) && text === text.toUpperCase()) say(i, 'heading', 'This reads like a scene heading but is an action line');
    }
    if (/ {2,}/.test(text.replace(/[.?!:] {2}/g, ''))) say(i, 'spaces', 'Two spaces in a row');
    if (b.type !== 'transition' && /\*[\p{L}\d]|[\p{L}\d]\*/u.test(text.replace(/\*{3,}/g, '').replace(/\*\*(\S(.*?\S)?)\*\*/g, '$1').replace(/\*(\S(.*?\S)?)\*/g, '$1'))) say(i, 'emphasis', 'A * with no partner: emphasis that is opened and not closed');
  });
  return out;
}
