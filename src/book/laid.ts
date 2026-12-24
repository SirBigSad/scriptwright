// The pages of the open book, worked out once for whoever asks: the page view and the files. A book
// that has not changed is not laid out again. Nothing here runs until pages are asked for.
import { langOf } from '../model/book';
import type { Script } from '../model/ast';
import { loadDivider } from './hyphens';
import type { Divide } from './hyphens';
import { forget, printPages, typedPages } from './pages';
import type { Pages } from './pages';
import { family } from './pdf';
import type { Way } from './store';
import { LOOKS, Letters } from './type';
import type { Family } from './type';

export type Letterface = 'garamond' | 'literata' | 'courier' | 'times';
const FILES: Record<Letterface, string> = { garamond: 'EBGaramond', literata: 'Literata', courier: 'CourierPrime', times: 'Tinos' };
export const faceFor = (s: Script, way: Way): Letterface => (way === 'print' ? s.book?.face ?? 'garamond' : s.book?.courier ? 'courier' : 'times');
const STYLE = { r: 'Regular', i: 'Italic', b: 'Bold', bi: 'BoldItalic' } as const;
export const fontUrl = (f: Letterface, l: keyof typeof STYLE): string => `${import.meta.env.BASE_URL}fonts/${FILES[f]}-${STYLE[l]}.ttf`;

const kits = new Map<Letterface, Promise<Letters>>();
/** The letters of a face, read once. They ship inside the app; nothing is downloaded. */
export function lettersOf(f: Letterface): Promise<Letters> {
  let k = kits.get(f);
  if (!k) {
    k = Promise.all(LOOKS.map(async (l) => { const r = await fetch(fontUrl(f, l)); if (!r.ok) throw new Error('font'); return [l, new Uint8Array(await r.arrayBuffer())] as const; })).then((all) => new Letters(family(Object.fromEntries(all) as Family)));
    k.catch(() => kits.delete(f));
    kits.set(f, k);
  }
  return k;
}
const dividers = new Map<string, Promise<Divide>>();
function dividerFor(s: Script): Promise<Divide> | undefined {
  const { hy } = langOf(s.book);
  if (!hy || s.book?.noHyphens) return undefined;
  if (!dividers.has(hy)) { const d = loadDivider(hy); d.catch(() => dividers.delete(hy)); dividers.set(hy, d); }
  return dividers.get(hy);
}

interface Done { of: unknown[]; pages: Pages }
const done = new Map<Way, Done>();
/** What the pages depend on: the same things, the same pages. */
const parts = (s: Script, way: Way): unknown[] => [s.id, s.blocks, JSON.stringify([s.title, s.titlePage, s.pageSet ?? 0, way === 'typed' ? s.paper : 0, { ...s.book, goal: 0, due: 0, about: 0, cover: 0 }])];
export function known(s: Script, way: Way): Pages | null {
  const d = done.get(way), p = parts(s, way);
  return d && d.of.every((x, i) => x === p[i]) ? d.pages : null;
}
export async function layOut(s: Script, way: Way, tell?: (n: number, of: number) => void, signal?: AbortSignal): Promise<Pages> {
  const old = known(s, way);
  if (old) return old;
  if (done.size && [...done.values()][0].of[0] !== s.id) { done.clear(); forget(); }
  const type = await lettersOf(faceFor(s, way)), of = parts(s, way);
  const pages = way === 'print' ? await printPages(s, { type, divide: await dividerFor(s), tell, signal }) : await typedPages(s, { type, tell, signal });
  done.set(way, { of, pages });
  return pages;
}
