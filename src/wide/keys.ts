// Keyboard shortcuts as words ("Ctrl+Shift+D"): reading them, matching a key press, and saying them.
// Pure, so the list of commands can be tested without a browser.

/** The parts of a KeyboardEvent that matter here. */
export interface Press { key: string; code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
export interface Combo { ctrl: boolean; alt: boolean; shift: boolean; key: string }

const NAMED: Record<string, string> = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight', PgUp: 'PageUp', PgDn: 'PageDown', Space: ' ', Esc: 'Escape' };
/** Marks are found by where they are too: on many keyboards they need Shift, or sit under another letter. */
const MARKS: Record<string, { keys: string[]; codes: string[]; anyShift?: boolean }> = {
  '\\': { keys: ['\\', '|'], codes: ['Backslash', 'IntlBackslash'] },
  '/': { keys: ['/'], codes: ['Slash', 'NumpadDivide'], anyShift: true },
  ',': { keys: [','], codes: ['Comma'] },
  '=': { keys: ['=', '+'], codes: ['NumpadAdd'], anyShift: true },
  '-': { keys: ['-'], codes: ['NumpadSubtract'], anyShift: true },
};

export function parse(text: string): Combo {
  // A "+" or "-" that is the key itself never follows the last "+", because "+" is written "=".
  const parts = text.split('+');
  const key = parts.pop() ?? '';
  return { ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift'), key };
}
/** One spelling for one combination, for finding two commands on the same keys. */
export function canonical(text: string): string {
  const c = parse(text);
  return `${c.ctrl ? 'C' : ''}${c.alt ? 'A' : ''}${c.shift && !MARKS[c.key]?.anyShift ? 'S' : ''}:${c.key.toLowerCase()}`;
}

export function matches(text: string, e: Press): boolean {
  const c = parse(text), mark = MARKS[c.key];
  if (c.ctrl !== (e.ctrlKey || e.metaKey) || c.alt !== e.altKey) return false;
  if (c.shift !== e.shiftKey && !mark?.anyShift) return false;
  if (mark) return mark.keys.includes(e.key) || mark.codes.includes(e.code);
  // Digits by their place in the top row: with Shift, or on a French keyboard, the key types something
  // else. The number pad counts too, except with Alt, where Windows uses it to type a character by its number.
  if (/^\d$/.test(c.key)) return e.code === `Digit${c.key}` || (!c.alt && e.code === `Numpad${c.key}`);
  if (/^[A-Z]$/.test(c.key)) {
    if (e.key.toUpperCase() === c.key) return true;
    // A keyboard set to another alphabet: go by the place of the key.
    return e.key.length === 1 && e.key.charCodeAt(0) > 127 && e.code === `Key${c.key}`;
  }
  return e.key === (NAMED[c.key] ?? c.key);
}

/** How a shortcut is written on screen. */
export function say(text: string): string {
  return text.replace('+Up', '+↑').replace('+Down', '+↓').replace('+Left', '+←').replace('+Right', '+→').replace(/\+=$/, '++');
}
