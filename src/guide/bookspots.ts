// Where each named part of the book guide's picture stands on the two pages of the practice book: the
// same words as an agent reads them and as a printer sets them. Read from the pages the app itself
// makes, so the picture can never show one it does not. Pure.
import type { Sheet } from '../book/pages';
import type { Block } from '../model/ast';
import type { PagePart } from './types';

/** A box round the thing, in points from the corner of the page. */
export interface BookSpot { x: number; y: number; w: number; h: number }
export function bookSpot(part: PagePart, sheet: Sheet, blocks: readonly Block[]): BookSpot | null {
  const b = blocks.filter((x) => x.type === part.type)[part.nth ?? 0];
  let ink = sheet.ink.filter((i) => i.id && i.id === b?.id);
  if (part.what === 'number') ink = ink.slice(0, 1);
  else if (part.type === 'scene') ink = ink.slice(1);
  if (part.what === 'head') ink = sheet.ink.filter((i) => !i.id && / \/ /.test(i.pieces.map((p) => p.t).join('')));
  if (part.what === 'folio') ink = sheet.ink.filter((i) => !i.id && i.pieces.map((p) => p.t).join('') === sheet.no);
  if (part.what === 'slant') ink = ink.filter((i) => i.pieces.some((p) => p.look === 'i')).slice(0, 1);
  if (!ink.length) return null;
  const x = Math.min(...ink.map((i) => i.x)), top = Math.min(...ink.map((i) => i.y - i.size));
  return { x, y: top, w: Math.max(...ink.map((i) => i.x + i.w)) - x, h: Math.max(...ink.map((i) => i.y)) + 4 - top };
}
/** The first page of the first chapter. */
export const firstPage = (sheets: readonly Sheet[]): Sheet => sheets.find((s) => s.is === 'opening')!;
