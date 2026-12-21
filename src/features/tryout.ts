// The tester's checklist: things to try on a real phone or PC, each marked Works, Wrong or Skip,
// with a note for Wrong. Results are kept per build on the device and can be shared as plain text.
// Nothing from a script is ever put in: only the steps, the marks and what the tester typed. Pure.
import type { TryStep } from '../ui/news';

export type Kind = 'android' | 'windows' | 'browser';
export type Verdict = 'works' | 'wrong' | 'skip';
export interface TryResult { v: Verdict; note?: string; at: string }
/** Build number → step id → what the tester said. */
export type TryResults = Record<string, Record<string, TryResult>>;
export const MAX_BUILDS = 10;
export const MAX_NOTE = 500;

/** The steps that are tried on every build. */
export const STANDING: TryStep[] = [
  { id: 's-write', text: 'Write a short scene: heading, action, a name, a speech. Enter and Tab should make the right kind of line, and the pill should follow.' },
  { id: 's-save', text: 'Write a line, wait for “saved” in the top bar, close the app fully and open it again. The line should be there.' },
  { id: 's-pen', text: 'S Pen: tap the ink button on the pill and draw a note. Rest your hand on the screen while you draw; only the pen should draw. Then hold the pen’s side button while drawing over a line: it should rub out, and no menu should pop up.', only: ['android'] },
  { id: 's-sync', text: 'Sync and backup: press Sync now here, then on your other device. A line written on one should appear on the other.' },
  { id: 's-backup', text: 'Sync and backup: Save a backup (try it with a password), then Open a backup and pick that file.' },
  { id: 's-pdf-open', text: 'Open a file and pick a PDF script. Headings, names and speeches should be told apart.' },
  { id: 's-export', text: 'Export: Save as PDF, then Final Draft, Fountain, the word-processor file and the web page. Each file should arrive and open.' },
  { id: 's-fmt-stage', text: 'New script, Stage play: write an act, a scene, a name and a speech. Look at the page view.' },
  { id: 's-fmt-sitcom', text: 'New script, Multi-camera sitcom: the same. Speeches should be double-spaced on the page view.' },
  { id: 's-fmt-radio', text: 'New script, Radio show: the same, with a sound line. Speeches should be numbered on the page view.' },
  { id: 's-fmt-comic', text: 'New script, Graphic novel: add two pages and some panels. PAGE and PANEL should count themselves, and count again when you move one.' },
  { id: 's-read', text: 'Table read: press Start. You should hear the lines, and the line being read should be marked.' },
  { id: 's-back', text: 'Open a sheet from the menu and press the phone’s Back button: the sheet should close, not the app.', only: ['android'] },
];

/** The steps this device can do. */
export function stepsFor(kind: Kind, steps: readonly TryStep[]): TryStep[] {
  return steps.filter((s) => !s.only || s.only.includes(kind));
}

/** Marks a step. The same mark again takes it off. Only the newest ten builds are kept. */
export function setResult(all: TryResults, build: string, stepId: string, v: Verdict | null, note: string, at: string): TryResults {
  const mine = { ...(all[build] ?? {}) };
  if (v === null) delete mine[stepId];
  else mine[stepId] = { v, at, ...(v === 'wrong' && note.trim() ? { note: note.trim().slice(0, MAX_NOTE) } : {}) };
  const out: TryResults = { ...all, [build]: mine };
  // Newest builds first: numbers by size, "dev" last.
  const order = Object.keys(out).sort((a, b) => (Number(b) || 0) - (Number(a) || 0));
  for (const k of order.slice(MAX_BUILDS)) if (k !== build) delete out[k];
  return out;
}
export function tidyResults(raw: unknown): TryResults {
  const out: TryResults = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [build, rows] of Object.entries(raw as Record<string, unknown>)) {
    if (!rows || typeof rows !== 'object') continue;
    const mine: Record<string, TryResult> = {};
    for (const [id, r] of Object.entries(rows as Record<string, unknown>)) {
      const x = r as Partial<TryResult> | null;
      if (x && (x.v === 'works' || x.v === 'wrong' || x.v === 'skip')) mine[id] = { v: x.v, at: typeof x.at === 'string' ? x.at : '', ...(typeof x.note === 'string' && x.note ? { note: x.note.slice(0, MAX_NOTE) } : {}) };
    }
    out[build] = mine;
  }
  return out;
}
export function tally(steps: readonly TryStep[], mine: Record<string, TryResult> | undefined): { works: number; wrong: number; skip: number; left: number } {
  const t = { works: 0, wrong: 0, skip: 0, left: 0 };
  for (const s of steps) { const r = mine?.[s.id]; if (r) t[r.v]++; else t.left++; }
  return t;
}

const WORD: Record<Verdict, string> = { works: 'WORKS', wrong: 'WRONG', skip: 'SKIP ' };
/** The results as text to send: the build, the device, each step and its mark. */
export function tryText(o: { build: string; device: string; agent: string; fresh: readonly TryStep[]; standing: readonly TryStep[]; results: Record<string, TryResult> | undefined; at: string }): string {
  const out = [`Scriptwright tester results · build ${o.build} · ${o.device}`, o.agent, o.at, ''];
  const all = [...o.fresh, ...o.standing];
  const t = tally(all, o.results);
  out.push(`${t.works} work, ${t.wrong} wrong, ${t.skip} skipped, ${t.left} not tried.`, '');
  const part = (title: string, steps: readonly TryStep[]) => {
    if (!steps.length) return;
    out.push(title);
    for (const s of steps) {
      const r = o.results?.[s.id];
      out.push(`[${r ? WORD[r.v] : '  -  '}] ${s.id}: ${s.text}`);
      if (r?.note) out.push(`         Note: ${r.note}`);
    }
    out.push('');
  };
  part('New in this build', o.fresh);
  part('Every build', o.standing);
  return out.join('\n');
}
