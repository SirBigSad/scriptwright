// The backup file: everything in one file, optionally locked with a password (PBKDF2 → AES-GCM 256,
// done by the device's own Web Crypto). Also reads the first Scriptwright's backups, locked or not.
import { tidyScript } from '../model/tidy';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';
import { tidyPicture } from '../features/research';
import type { Picture } from '../features/research';
import { fromLegacy } from './legacy';
import { emptyLibrary } from './merge';
import type { Library } from './merge';

const ITER = 310_000;
type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);

function b64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** A library read from outside is trusted only as far as its shape goes. */
export function tidyLibrary(raw: unknown): Library {
  const lib = emptyLibrary();
  if (!isObj(raw)) return lib;
  const rows = <T extends { id: string }>(v: unknown): T[] => (Array.isArray(v) ? v.filter((x): x is T => isObj(x) && typeof x.id === 'string' && typeof x.rev === 'number' && typeof x.updatedAt === 'string') : []);
  lib.scripts = (Array.isArray(raw.scripts) ? raw.scripts : []).filter((s) => isObj(s) && typeof s.id === 'string' && Array.isArray(s.blocks)).map(tidyScript);
  lib.shows = rows<Show>(raw.shows).filter((s) => Array.isArray(s.episodes) && Array.isArray(s.bible));
  lib.scratch = rows<ScratchNote>(raw.scratch).filter((n) => typeof n.text === 'string');
  lib.sketches = rows<Sketch>(raw.sketches).filter((s) => Array.isArray(s.strokes));
  if (isObj(raw.deleted)) for (const [id, at] of Object.entries(raw.deleted)) if (typeof at === 'string') lib.deleted[id] = at;
  return lib;
}

/** The text of a backup file. With a password it is locked: unreadable without it, and there is no way to reset it. */
export async function makeBackup(library: Library, device: string, at: string, password?: string, pictures: readonly Picture[] = []): Promise<string> {
  // Research pictures ride beside the library: they are not merged, only added where they are missing.
  const plain = JSON.stringify({ app: 'scriptwright', kind: 'backup', v: 2, at, device, library, ...(pictures.length ? { pictures } : {}) });
  if (!password) return plain;
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(password, salt, ITER), new TextEncoder().encode(plain));
  return JSON.stringify({ app: 'scriptwright', kind: 'locked-backup', v: 2, kdf: 'PBKDF2-SHA256', iter: ITER, cipher: 'AES-GCM-256', salt: b64(salt), iv: b64(iv), at, data: b64(new Uint8Array(data)) });
}

const sealed = (j: Loose): boolean => (j.kind === 'locked-backup' || j.scriptwright === 'sealed') && typeof j.data === 'string';
/** Whether a file's text looks like a backup of this app or the first one (locked or not). */
export function isBackup(text: string): boolean {
  if (!/^\s*\{/.test(text.slice(0, 20))) return false;
  try {
    const j: unknown = JSON.parse(text);
    return isObj(j) && (sealed(j) || (j.app === 'scriptwright' && j.kind === 'backup') || (j.scriptwright === 1 && Array.isArray(j.projects)));
  } catch { return false; }
}
export function isLocked(text: string): boolean {
  try { const j: unknown = JSON.parse(text); return isObj(j) && sealed(j); } catch { return false; }
}

export type BackupError = 'locked' | 'wrong' | 'bad';
/**
 * Reads a backup. Throws Error('locked') when it needs a password and none was given,
 * Error('wrong') for a wrong password (or a damaged locked file), Error('bad') for anything else.
 */
export async function readBackup(text: string, password?: string): Promise<{ library: Library; device: string; old: boolean; pictures: Picture[] }> {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error('bad'); }
  if (!isObj(j)) throw new Error('bad');
  if (sealed(j)) {
    if (!password) throw new Error('locked');
    let plain: string;
    try {
      const iter = Math.max(1000, Math.min(5_000_000, Number(j.iter) || ITER));
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(String(j.iv)) }, await key(password, unb64(String(j.salt)), iter), unb64(String(j.data)));
      plain = new TextDecoder().decode(pt);
    } catch { throw new Error('wrong'); }
    return readBackup(plain);
  }
  if (j.app === 'scriptwright' && j.kind === 'backup') return { library: tidyLibrary(j.library), device: typeof j.device === 'string' && j.device ? j.device : 'Backup file', old: false, pictures: (Array.isArray(j.pictures) ? j.pictures : []).map(tidyPicture).filter((p): p is Picture => !!p) };
  if (j.scriptwright === 1 && Array.isArray(j.projects)) return { library: fromLegacy(j.projects, Array.isArray(j.shows) ? j.shows : []), device: 'Old backup', old: true, pictures: [] };
  throw new Error('bad');
}
