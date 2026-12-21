// The pitch page: logline, genre, tone, synopsis and treatment, kept with the script and laid out
// for one page of paper or a text file. Pure.
import { PITCH_FIELDS } from '../model/ast';
import type { Pitch, Script } from '../model/ast';

export const emptyPitch = (): Pitch => ({ logline: '', genre: '', tone: '', synopsis: '', treatment: '', rev: 0, updatedAt: '' });
export const pitchFilled = (p: Pitch | undefined): boolean => !!p && PITCH_FIELDS.some((f) => p[f.k].trim());

export interface PitchPart { label: string; text: string }
export interface PitchPage { title: string; by: string[]; parts: PitchPart[] }

/** What goes on the page: the title, who wrote it, then each part that has something in it. The treatment only when asked for. */
export function pitchPage(script: Pick<Script, 'title' | 'titlePage' | 'pitch'>, treatment = false): PitchPage {
  const p = script.pitch ?? emptyPitch();
  const author = script.titlePage.author.split('\n').map((l) => l.trim()).filter(Boolean);
  const parts: PitchPart[] = [];
  for (const f of PITCH_FIELDS) {
    if (f.k === 'treatment' && !treatment) continue;
    if (p[f.k].trim()) parts.push({ label: f.k === 'tone' ? 'Tone' : f.label, text: p[f.k].trim() });
  }
  return { title: script.titlePage.title || script.title, by: author.length ? [script.titlePage.credit.trim() || 'Written by', ...author] : [], parts };
}

export function pitchText(page: PitchPage): string {
  const out = [page.title.toUpperCase()];
  if (page.by.length) out.push(`${page.by[0]} ${page.by.slice(1).join(', ')}`);
  for (const p of page.parts) out.push('', p.label.toUpperCase(), p.text);
  return out.join('\n') + '\n';
}
