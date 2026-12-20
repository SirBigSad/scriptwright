// Dictation: turns what was said into formatted script lines. Say the element, then the words:
// "scene heading interior kitchen night", "action she pours the tea", "character Maya",
// "you came back", "new line". Works on any text, however it was heard: the device's speech
// recognition, or the keyboard's own microphone. Pure.
import type { BlockType } from '../model/ast';
import { ENTER } from '../model/rules';

export interface Spoken { type: BlockType; text: string }

const COMMANDS: [RegExp, BlockType | 'next'][] = [
  [/^(scene heading|new scene|slug ?line|heading)\b[\s,.:]*/i, 'scene'],
  [/^(action|description)\b[\s,.:]*/i, 'action'],
  [/^(character|speaker)\b[\s,.:]*/i, 'character'],
  [/^(parenthetical|in brackets|aside)\b[\s,.:]*/i, 'paren'],
  [/^(dialogue|line|says)\b[\s,.:]*/i, 'dialogue'],
  [/^(transition)\b[\s,.:]*/i, 'transition'],
  [/^(shot|camera)\b[\s,.:]*/i, 'shot'],
  [/^(note|note to self)\b[\s,.:]*/i, 'note'],
  [/^(new line|next line|new paragraph|next)\b[\s,.:]*/i, 'next'],
];
// Found anywhere in the stream, not only at the start.
const SPLIT = /\b(scene heading|new scene|slug ?line|new line|next line|new paragraph|parenthetical|in brackets|transition|character|action|dialogue|note to self)\b/gi;

const PUNCT: [RegExp, string][] = [
  [/\s*\b(full stop|period)\b/gi, '.'], [/\s*\bcomma\b/gi, ','], [/\s*\bquestion mark\b/gi, '?'],
  [/\s*\b(exclamation mark|exclamation point)\b/gi, '!'], [/\s*\bcolon\b/gi, ':'], [/\s*\b(dot dot dot|ellipsis)\b/gi, '...'],
  [/\s+\b(dash|hyphen)\b\s+/gi, ' - '],
];

function sentence(t: string): string {
  let s = t.trim();
  for (const [re, to] of PUNCT) s = s.replace(re, to);
  s = s.replace(/\s+([,.?!:])/g, '$1').replace(/^[,.:\s]+/, '');
  return s.replace(/(^|[.?!]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

function headingText(t: string): string {
  let s = t.trim().replace(/[.,]+$/, '').replace(/[,.]\s*/g, ' ');
  s = s.replace(/^interior (and|slash) exterior\b[\s,.]*/i, 'INT./EXT. ').replace(/^interior\b[\s,.]*/i, 'INT. ').replace(/^exterior\b[\s,.]*/i, 'EXT. ')
    .replace(/^int\b\.?\s*/i, 'INT. ').replace(/^ext\b\.?\s*/i, 'EXT. ');
  s = s.replace(/\s+\b(dash|hyphen)\b\s+/gi, ' - ');
  // "interior kitchen night": the last word is the time of day when no dash was said.
  if (!/ - /.test(s)) s = s.replace(/\s+(day|night|dawn|dusk|morning|evening|afternoon|later|continuous|moments later)$/i, ' - $1');
  return s.replace(/\s+/g, ' ').toUpperCase();
}

function shape(type: BlockType, raw: string): string {
  switch (type) {
    case 'scene': return headingText(raw);
    case 'character': return raw.trim().replace(/[.,!?]+$/, '').toUpperCase();
    case 'transition': { const t = raw.trim().replace(/[.,!?:]+$/, '').toUpperCase(); return t ? t + ':' : ''; }
    case 'paren': return raw.trim().replace(/[.,!?]+$/, '').toLowerCase();
    case 'shot': return raw.trim().replace(/[.,]+$/, '').toUpperCase();
    default: return sentence(raw);
  }
}

/**
 * The lines in what was said. `after` is the element the caret is in, so plain words with no
 * command carry on from there (after a name comes what they say).
 */
export function dictate(said: string, after: BlockType = 'action'): Spoken[] {
  const text = said.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  // Cut the stream before every command word.
  const parts: string[] = [];
  let last = 0;
  for (const m of text.matchAll(SPLIT)) {
    // "the action hero" is not a command: a command starts the stream or follows a pause or a line.
    const before = text.slice(0, m.index).trimEnd();
    if (m.index! > 0 && !/[.?!,:]$/.test(before) && !/^(scene heading|new scene|slug ?line|new line|next line|new paragraph|note to self)$/i.test(m[1])) continue;
    if (m.index! > last) parts.push(text.slice(last, m.index));
    last = m.index!;
  }
  parts.push(text.slice(last));

  const out: Spoken[] = [];
  let type: BlockType = after === 'character' ? 'dialogue' : after;
  let fresh = false;
  for (let part of parts) {
    part = part.trim();
    if (!part) continue;
    let explicit = false;
    for (const [re, to] of COMMANDS) {
      const m = part.match(re);
      if (!m) continue;
      part = part.slice(m[0].length);
      if (to === 'next') type = out.length || fresh ? ENTER[type] : type === 'dialogue' ? 'action' : type;
      else type = to;
      explicit = true; fresh = true;
      break;
    }
    while (part) {
      // A name, a heading or a bracket is one line: it ends at the first pause, and what follows is the next element.
      const oneLine = type === 'character' || type === 'scene' || type === 'transition' || type === 'paren' || type === 'shot';
      const cut = oneLine ? part.search(/[.,!?]\s+\S/) : -1;
      const mine = cut >= 0 ? part.slice(0, cut) : part;
      part = cut >= 0 ? part.slice(cut + 1).trim() : '';
      const shaped = shape(type, mine);
      if (shaped) {
        const prev = out[out.length - 1];
        if (!explicit && prev && prev.type === type && (type === 'action' || type === 'dialogue' || type === 'note')) prev.text += ' ' + shaped;
        else out.push({ type, text: shaped });
      }
      explicit = false;
      if (oneLine) type = ENTER[type];
    }
  }
  return out;
}
