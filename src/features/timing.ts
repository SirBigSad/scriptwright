// How long the script runs. The old rule is a minute a page; this one reads the page: talk runs
// faster than its lines suggest, action slower. Pure.
import type { Block } from '../model/ast';
import { plain } from '../formats/emphasis';
import { SCREENPLAY, scenesFor } from '../model/formats';
import type { Profile } from '../model/formats';

const words = (t: string): number => { const x = plain(t).trim(); return x ? x.split(/\s+/).length : 0; };

/** Seconds a block takes on screen. */
export function blockSeconds(b: Block): number {
  if (b.omitted) return 0;
  switch (b.type) {
    case 'dialogue': return words(b.text) * 0.36;       // about 165 words a minute
    case 'paren': return 0.6;
    case 'action': return words(b.text) * 0.45;         // things done take longer than things said
    case 'scene': return b.text.trim() ? 2 : 0;         // settling into a new place
    case 'shot': return 1.5;
    case 'transition': return 1;
    default: return 0;                                  // names, notes, acts, breaks
  }
}

export interface SceneTime { id: string; n: string; head: string; seconds: number; talk: number; action: number }
export interface ActTime { id: string | null; title: string; seconds: number; scenes: number }
export interface Runtime { total: number; scenes: SceneTime[]; acts: ActTime[]; talkShare: number }

/** The estimated running time: the whole script, each scene, each act. */
export function runtime(blocks: readonly Block[], P: Profile = SCREENPLAY): Runtime {
  const rows = scenesFor(blocks, P);
  // A comic is read, and a game waits for its player: only what is said takes time (read aloud).
  const spokenOnly = !!P.auto.shot;
  const out: SceneTime[] = [];
  let talkAll = 0, total = 0;
  for (const r of rows) {
    let seconds = 0, talk = 0, action = 0;
    for (let i = r.i; i < r.end; i++) {
      if (blocks[r.i].omitted) break;
      const s = spokenOnly && blocks[i].type !== 'dialogue' && blocks[i].type !== 'paren' ? 0 : blockSeconds(blocks[i]);
      seconds += s;
      if (blocks[i].type === 'dialogue' || blocks[i].type === 'paren') talk += s;
      else action += s;
    }
    out.push({ id: r.id, n: r.n, head: r.head, seconds, talk, action });
    total += seconds; talkAll += talk;
  }
  // Acts: every section line starts one; scenes before the first belong to an unnamed opening.
  const acts: ActTime[] = [];
  let cur: ActTime | null = null;
  let k = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'section') { cur = { id: b.id, title: b.text.trim() || 'Untitled act', seconds: 0, scenes: 0 }; acts.push(cur); }
    else if (b.type === 'scene') {
      if (!cur) { cur = { id: null, title: 'Opening', seconds: 0, scenes: 0 }; acts.push(cur); }
      cur.seconds += out[k].seconds; cur.scenes++; k++;
    }
  }
  return { total, scenes: out, acts: acts.some((a) => a.id) ? acts.filter((a) => a.scenes) : [], talkShare: total ? talkAll / total : 0 };
}

/** Seconds as a clock: "0:42", "3:05", "1:32:10". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** Seconds in words: "42 seconds", "3 minutes", "1 hour 32 minutes". */
export function inWords(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} ${s === 1 ? 'second' : 'seconds'}`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} ${h === 1 ? 'hour' : 'hours'}${r ? ` ${r} ${r === 1 ? 'minute' : 'minutes'}` : ''}`;
}
