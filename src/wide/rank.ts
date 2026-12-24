// Finding a command, a scene, a script or a person by a few typed letters. Pure.
export interface Item { name: string; words?: string }

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');

/** How well a name answers what was typed: 0 is not at all, higher is better. Every typed word must be found. */
export function score(query: string, item: Item): number {
  const q = plain(query).trim();
  if (!q) return 1;
  const name = plain(item.name), extra = plain(item.words ?? '');
  if (name === q) return 1000;
  let sum = name.startsWith(q) ? 400 : 0;
  for (const w of q.split(/\s+/)) {
    const at = name.indexOf(w);
    const starts = at === 0 || (at > 0 && /[^a-z0-9]/.test(name[at - 1])) || name.split(/[^a-z0-9]+/).some((x) => x.startsWith(w));
    if (at >= 0) sum += starts ? 100 : 40;
    else if (extra.split(/\s+/).some((x) => x.startsWith(w))) sum += 25;
    // The first letters of the words: "nas" finds "New scene after this one"… only for two letters or more.
    else if (w.length > 1 && name.split(/[^a-z0-9]+/).map((x) => x[0] ?? '').join('').startsWith(w)) sum += 30;
    else return 0;
  }
  return sum - Math.min(20, name.length / 10);
}
/** The items that answer, best first; equals keep their order. */
export function rank<T extends Item>(query: string, items: readonly T[], most = 40): T[] {
  return items.map((item, i) => ({ item, i, s: score(query, item) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, most).map((x) => x.item);
}
