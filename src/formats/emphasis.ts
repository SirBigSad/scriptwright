// Emphasis in block text is written the Fountain way: *italic*, **bold**, ***both***, _underline_.
// Final Draft keeps it as styled runs; these two functions go between the two.

export interface Run { text: string; bold?: boolean; italic?: boolean; underline?: boolean }

// A mark only opens emphasis when a word follows it at once, and only closes it straight after a
// word: "2 * 3 * 4" and "f***" are left as they were typed.
const TOKEN = /(\*\*\*|\*\*|\*|_)(?=[^\s*_])([^*_\n]*?[^\s*_])\1(?!\*)/;

/** Splits marked-up text into styled runs. Text with no marks is one plain run. */
export function toRuns(text: string, base: Omit<Run, 'text'> = {}): Run[] {
  const out: Run[] = [];
  let rest = text;
  while (rest) {
    const m = TOKEN.exec(rest);
    // An underscore inside a word is not emphasis.
    if (m && m[1] === '_' && ((m.index > 0 && /\w/.test(rest[m.index - 1])) || /^\w/.test(rest.slice(m.index + m[0].length)))) {
      out.push({ ...base, text: rest.slice(0, m.index + 1) });
      rest = rest.slice(m.index + 1);
      continue;
    }
    if (!m) { out.push({ ...base, text: rest }); break; }
    if (m.index > 0) out.push({ ...base, text: rest.slice(0, m.index) });
    const style = { ...base };
    if (m[1] === '***') { style.bold = true; style.italic = true; }
    else if (m[1] === '**') style.bold = true;
    else if (m[1] === '*') style.italic = true;
    else style.underline = true;
    out.push(...toRuns(m[2], style));
    rest = rest.slice(m.index + m[0].length);
  }
  // Join neighbours with the same style.
  const joined: Run[] = [];
  for (const r of out) {
    const p = joined[joined.length - 1];
    if (p && !!p.bold === !!r.bold && !!p.italic === !!r.italic && !!p.underline === !!r.underline) p.text += r.text;
    else joined.push({ ...r });
  }
  return joined.length ? joined : [{ text: '' }];
}

/** Writes styled runs as marked-up text. Spaces at the edges of a run stay outside the marks. */
export function fromRuns(runs: Run[]): string {
  return runs.map((r) => {
    if (!r.bold && !r.italic && !r.underline) return r.text;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!;
    if (!m[2]) return r.text;
    let core = m[2];
    const stars = r.bold && r.italic ? '***' : r.bold ? '**' : r.italic ? '*' : '';
    core = stars + core + stars;
    if (r.underline) core = '_' + core + '_';
    return m[1] + core + m[3];
  }).join('');
}

/**
 * Runs that sit side by side with the same look become one, so three slanted words in a row come
 * out as one slanted stretch and not three. Used when reading files that cut a line into many
 * small pieces (Word, PDF); never on a Final Draft file, which is written back as it came.
 */
export function joinRuns(runs: readonly Run[]): Run[] {
  const out: Run[] = [];
  const look = (r: Run) => `${r.bold ? 'b' : ''}${r.italic ? 'i' : ''}${r.underline ? 'u' : ''}`;
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && look(last) === look(r)) last.text += r.text;
    else out.push({ ...r });
  }
  return out;
}

/** The text with the marks taken out. */
export function plain(text: string): string {
  return toRuns(text).map((r) => r.text).join('');
}
