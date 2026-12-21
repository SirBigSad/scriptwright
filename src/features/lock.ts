// The lock: an optional PIN asked when the app opens and when it comes back after five minutes.
// Only a salted, slow hash of the PIN is ever kept (PBKDF2, done by the device's own Web Crypto),
// and only in the device's secure storage. This keeps a passer-by out. It does not encrypt the
// scripts: they are stored on the device as before. Pure, apart from the hashing.

export const LOCK_AFTER = 5 * 60 * 1000;
const ITER = 310_000;

/** A PIN is four to eight digits. */
export const validPin = (pin: string): boolean => /^\d{4,8}$/.test(pin);

const hex = (u8: Uint8Array): string => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s: string): Uint8Array<ArrayBuffer> => { const u = new Uint8Array(s.length >> 1); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u; };

async function slow(pin: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<string> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, 256)));
}

/** What is stored for a PIN: never the PIN itself. */
export async function makePin(pin: string, iter = ITER): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter, salt: hex(salt), hash: await slow(pin, salt, iter) });
}
/** Whether this PIN is the one that was stored. Anything unreadable is simply "no". */
export async function checkPin(pin: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  try {
    const j = JSON.parse(stored) as { iter?: unknown; salt?: unknown; hash?: unknown };
    if (typeof j.salt !== 'string' || typeof j.hash !== 'string' || !/^[0-9a-f]+$/.test(j.salt + j.hash)) return false;
    const iter = Math.max(1000, Math.min(5_000_000, Number(j.iter) || ITER));
    const got = await slow(pin, unhex(j.salt), iter);
    // Compared in full, so a near miss takes as long as a far one.
    let diff = got.length ^ j.hash.length;
    for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ (j.hash.charCodeAt(i) || 0);
    return diff === 0;
  } catch { return false; }
}

/**
 * Whether the app should ask again: it was out of sight for five minutes or more. The clock on the
 * wall can be set back to make a long time away look short, so a clock that went backwards locks
 * too, and so does five minutes by the device's own steady count (`steadyAway`, in ms) where it has one.
 */
export function shouldLock(hiddenAt: number | null, nowMs: number, steadyAway = 0): boolean {
  if (hiddenAt === null) return false;
  return nowMs < hiddenAt || nowMs - hiddenAt >= LOCK_AFTER || steadyAway >= LOCK_AFTER;
}
/**
 * What the device says about the PIN when the app starts. `noted` is the plain yes-or-no kept among
 * the settings when a PIN is set; `stored` is what the secure storage gave back; `failed` is true
 * when it could not answer at all.
 *   'pin'        a PIN is there: lock as usual.
 *   'none'       no PIN was ever noted and none is stored: no lock.
 *   'unreadable' a PIN was set but did not come back: the lock stays shut and says what to do.
 *   'taken-out'  Windows only, and only when Windows itself says the entry is gone: removing the
 *                entry in Credential Manager is the way back for a forgotten PIN the app describes.
 */
export type LockFound = 'pin' | 'none' | 'unreadable' | 'taken-out';
export function lockFound(o: { noted: boolean; stored: string | null; failed: boolean; windows: boolean }): LockFound {
  if (o.stored) return 'pin';
  if (!o.noted) return 'none';
  return o.windows && !o.failed ? 'taken-out' : 'unreadable';
}
/** After five wrong tries in a row, each further try waits: 30 seconds, then a minute, at most five minutes. */
export function waitAfter(wrong: number): number {
  if (wrong < 5) return 0;
  return Math.min(300, 30 * 2 ** (wrong - 5)) * 1000;
}
