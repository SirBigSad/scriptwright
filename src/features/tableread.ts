// The table read: the script as a list of things to say, each with who says it, and a voice for
// every character. Pure; the speaking itself is the device's job (src/platform).
import type { Block, Voice } from '../model/ast';
import { plain } from '../formats/emphasis';
import { charName } from '../model/rules';

/** One thing said aloud. `who` is the character, or "" for the narrator (headings and action). */
export interface Cue { blockId: string; who: string; text: string }
export interface ReadOptions { headings: boolean; action: boolean }
export const DEFAULT_READ: ReadOptions = { headings: true, action: true };

/** Words a voice should not trip over: brackets go, "INT." is said in full. */
function sayable(text: string): string {
  return plain(text).replace(/^\s*~/, '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}
function sayHeading(text: string): string {
  return text.trim()
    .replace(/^INT\.?\/EXT\.?\s*/i, 'Interior and exterior. ').replace(/^I\/E\.?\s*/i, 'Interior and exterior. ')
    .replace(/^INT\.?\s*/i, 'Interior. ').replace(/^EXT\.?\s*/i, 'Exterior. ').replace(/^EST\.?\s*/i, 'Establishing. ')
    .replace(/\s+-\s+/g, '. ').toLowerCase().replace(/(^|\. )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/**
 * What to read from block `from` up to (not including) `to`. Names and brackets are not read out:
 * the voice changes instead. In dual dialogue the left speech is read, then the right.
 */
export function cues(blocks: readonly Block[], from = 0, to = blocks.length, opts: ReadOptions = DEFAULT_READ): Cue[] {
  const out: Cue[] = [];
  // Who is speaking when `from` lands inside a speech.
  let who = '';
  for (let i = from - 1; i >= 0; i--) {
    const t = blocks[i].type;
    if (t === 'character') { who = charName(blocks[i].text); break; }
    if (t !== 'dialogue' && t !== 'paren' && t !== 'note') break;
  }
  let skip = false;
  for (let i = Math.max(0, from); i < Math.min(to, blocks.length); i++) {
    const b = blocks[i];
    if (b.type === 'scene') skip = !!b.omitted;
    if (skip) continue;
    let text = '';
    switch (b.type) {
      case 'character': who = charName(b.text); continue;
      case 'dialogue': text = sayable(b.text); if (text) out.push({ blockId: b.id, who, text }); continue;
      case 'scene': if (opts.headings) text = sayHeading(b.text); break;
      case 'action': case 'shot': if (opts.action) text = sayable(b.text); break;
      case 'transition': if (opts.action) text = sayable(b.text).replace(/:$/, '.'); break;
      default: continue;
    }
    who = '';
    if (text) out.push({ blockId: b.id, who: '', text });
  }
  return out;
}

/** Everyone who speaks, the most lines first. */
export function cast(blocks: readonly Block[]): { name: string; lines: number }[] {
  const n = new Map<string, number>();
  for (const b of blocks) if (b.type === 'character') { const c = charName(b.text); if (c) n.set(c, (n.get(c) ?? 0) + 1); }
  return [...n].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name));
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * The voice a character gets until the writer chooses one: always the same for the same name,
 * spread over the voices the device has, with its own pitch so two people sharing a voice still differ.
 */
export function defaultVoice(name: string, available: readonly string[]): Voice {
  if (!name) return { voice: available[0], pitch: 1, rate: 1 };
  const h = hash(name);
  const pitch = Math.round((0.75 + ((h >>> 8) % 11) * 0.06) * 100) / 100;   // 0.75 to 1.35
  // Keep the first voice for the narrator when there is a choice.
  const pool = available.length > 1 ? available.slice(1) : available;
  return { voice: pool.length ? pool[h % pool.length] : undefined, pitch, rate: 1 };
}

export const voiceFor = (name: string, chosen: Record<string, Voice>, available: readonly string[]): Voice => {
  const v = chosen[name];
  if (!v) return defaultVoice(name, available);
  return v.voice && !available.includes(v.voice) ? { ...v, voice: defaultVoice(name, available).voice } : v;
};
