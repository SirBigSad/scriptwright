// The pictures of drawn pages: read from a file, made small enough to keep, and handed to whatever
// shows them. They live in the `pictures` store of the device they were added on, and in backups;
// a script holds only their ids (model/planner.ts), so sync never carries one.
import { create } from 'zustand';
import { useEffect } from 'react';
import { ART_MAX, ART_OF, ART_SMALL, fitSize } from '../features/research';
import type { Picture } from '../features/research';
import { now, uid } from '../model/ast';
import type { ArtRef } from '../model/planner';
import { getPictures, putPicture } from '../store/db';
import { app } from '../ui/state';

/** Larger than this and the browser is asked to read the picture at a smaller scale, so that the phone never has to hold all of it. */
const HUGE = 48e6;
/** One frame, so the screen can keep up between two heavy steps. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function encode(c: HTMLCanvasElement, q: number): Promise<string> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
  if (!blob) throw new Error('picture');
  return new Promise((done, fail) => { const f = new FileReader(); f.onload = () => done(f.result as string); f.onerror = () => fail(new Error('picture')); f.readAsDataURL(blob); });
}
function paper(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g || !w || !h) throw new Error('picture');
  // Paper white under a see-through picture: a JPEG has no see-through.
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  return [c, g];
}
/** A picked picture, scaled down, with a very small copy for the lists. The reading is done beside the app's own work wherever the browser can. */
export async function shrinkArt(file: Blob, most = ART_MAX): Promise<Pick<Picture, 'w' | 'h' | 'data' | 'small'>> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    // Only its size is read here; the picture itself is not unpacked yet.
    await new Promise<void>((done, fail) => { img.onload = () => done(); img.onerror = () => fail(new Error('picture')); img.src = url; });
    const W = img.naturalWidth, H = img.naturalHeight, { w, h } = fitSize(W, H, most), [c, g] = paper(w, h);
    let drawn = false;
    if (W * H <= HUGE && typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        // Halved until it is near its size: one great leap leaves thin ink lines broken.
        let from: CanvasImageSource = bmp, fw = bmp.width, fh = bmp.height;
        while (fw > w * 2) { const [half, hg] = paper(Math.round(fw / 2), Math.round(fh / 2)); hg.drawImage(from, 0, 0, half.width, half.height); from = half; fw = half.width; fh = half.height; await breathe(); }
        g.drawImage(from, 0, 0, w, h);
        bmp.close(); drawn = true;
      } catch { /* read the other way */ }
    }
    if (!drawn) g.drawImage(img, 0, 0, w, h);
    await breathe();
    const s = fitSize(w, h, ART_SMALL), [tiny, tg] = paper(s.w, s.h);
    tg.drawImage(c, 0, 0, s.w, s.h);
    return { w, h, data: await encode(c, 0.82), small: await encode(tiny, 0.7) };
  } finally { URL.revokeObjectURL(url); }
}
/** Keeps a picture on this device and answers what the script holds of it. */
export async function keepArt(scriptId: string, file: File, most?: number): Promise<ArtRef> {
  const pic: Picture = { id: uid(), scriptId, sceneId: ART_OF, ...(await shrinkArt(file, most)), at: now() };
  await putPicture(pic);
  remember(pic);
  return { id: pic.id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) };
}

// ---------- shown ----------
/** Null: looked for, and not on this device. */
type Row = { small: string; full?: string } | null;
const shelf = create<{ rows: Readonly<Record<string, Row>> }>(() => ({ rows: {} }));
/** The large ones last shown. A few are held; the rest is read again when it is needed. */
let large: string[] = [];
const LARGE = 8;
function remember(p: Picture): void {
  large = [p.id, ...large.filter((x) => x !== p.id)];
  const rows = { ...shelf.getState().rows, [p.id]: { small: p.small ?? p.data, full: p.data } };
  for (const id of large.slice(LARGE)) if (rows[id]) rows[id] = { small: rows[id].small };
  large = large.slice(0, LARGE);
  shelf.setState({ rows });
}
const asked = new Set<string>();
async function fetchArt(id: string, full: boolean): Promise<void> {
  const key = `${id} ${full}`;
  if (asked.has(key)) return;
  asked.add(key);
  try {
    const p = (await getPictures([id])).get(id);
    if (!p) shelf.setState((s) => ({ rows: { ...s.rows, [id]: null } }));
    else if (full) remember(p);
    else shelf.setState((s) => ({ rows: { ...s.rows, [id]: { ...s.rows[id], small: p.small ?? p.data } } }));
  } catch { /* the rough is shown */ } finally { asked.delete(key); }
}
/** The picture as an address to draw from. Undefined while it is fetched; null when it is not on this device. */
export function useArt(ref: ArtRef | undefined, how: 'full' | 'small' | 'off'): string | null | undefined {
  const id = how === 'off' ? undefined : ref?.id, row = shelf((s) => (id ? s.rows[id] : undefined)), got = row && (how === 'full' ? row.full : row.small);
  useEffect(() => { if (id && row !== null && !got) void fetchArt(id, how === 'full'); }, [id, row, got, how]);
  // The small one stands in for a moment.
  return id ? (row === null ? null : got ?? row?.small) : undefined;
}
// A backup may just have brought pictures that were missing: they are looked for again.
const lookAgain = (): void => { const { rows } = shelf.getState(); if (Object.values(rows).includes(null)) shelf.setState({ rows: Object.fromEntries(Object.entries(rows).filter(([, r]) => r)) }); };
app.subscribe((s, was) => { if (s.loadToken !== was.loadToken) lookAgain(); });
