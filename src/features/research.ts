// Research kept with a scene: links, and pictures. Pictures live in the `pictures` store of the
// device they were added on (and in backup files); a script only holds their ids. Pure.
import type { Link } from '../model/ast';

/** A picture as it is stored: scaled down, as a JPEG. */
export interface Picture { id: string; scriptId: string; sceneId: string; w: number; h: number; /** A data: URL. */ data: string; at: string; /** A very small copy, for lists: only the picture of a comic page has one. */ small?: string }

/** The longest side of a comic page's picture: about 150 dots to the inch of the printed page. */
export const ART_MAX = 1600, ART_SMALL = 300;
/** What a comic page's picture is filed under, in place of a scene. */
export const ART_OF = 'comic-page';

/** Pictures are scaled so their longest side is at most this many pixels. */
export const PIC_MAX = 1280;
/** A scene holds this many pictures at most. */
export const PICS_PER_SCENE = 12;

/** The size a picture is stored at: the longest side at most `max`, never made bigger. */
export function fitSize(w: number, h: number, max = PIC_MAX): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** A web address as typed, made whole ("example.org/a" gets https://). Null for anything that is not a web page. */
export function tidyUrl(input: string): string | null {
  let t = input.trim();
  if (!t || /\s/.test(t)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname.includes('.')) return null;
  return u.href;
}

/** Adds a link to a scene's list. The same address is not added twice. Answers the same list when nothing was added. */
export function addLink(links: readonly Link[] | undefined, url: string, title: string, id: string): Link[] {
  const list = (links ?? []) as Link[];
  const u = tidyUrl(url);
  if (!u || list.some((l) => l.url === u)) return list;
  return [...list, { id, url: u, title: title.replace(/\s+/g, ' ').trim() }];
}

/** A picture read from a backup file, trusted only as far as its shape goes. */
const DATA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export function tidyPicture(raw: unknown): Picture | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.data !== 'string' || !DATA.test(r.data)) return null;
  return { id: r.id, scriptId: typeof r.scriptId === 'string' ? r.scriptId : '', sceneId: typeof r.sceneId === 'string' ? r.sceneId : '', w: typeof r.w === 'number' ? r.w : 0, h: typeof r.h === 'number' ? r.h : 0, data: r.data, at: typeof r.at === 'string' ? r.at : '', ...(typeof r.small === 'string' && DATA.test(r.small) ? { small: r.small } : {}) };
}
