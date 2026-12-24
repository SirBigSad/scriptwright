// The app's own font as the PDF maker can use it. The font file holds every weight in one, with the
// shapes of its letters packed at odd places; the PDF maker's cutter writes those places in a short
// form that has only even ones, and letters went missing. Here every shape is moved to an even place
// and what only a screen uses (the other weights, joined letters) is left out. Pure.
const DROP = new Set(['fvar', 'gvar', 'avar', 'HVAR', 'MVAR', 'VVAR', 'STAT', 'GSUB', 'GPOS', 'GDEF', 'DSIG', 'cvar']);
/** `shaped`: keeps what joins and kerns letters, for the pages of a book. */
export function plainFont(ttf: Uint8Array, shaped = false): Uint8Array {
  const v = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength), tables = new Map<string, Uint8Array>();
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + i * 16, tag = String.fromCharCode(...ttf.subarray(at, at + 4));
    if (!DROP.has(tag) || (shaped && (tag === 'GSUB' || tag === 'GPOS' || tag === 'GDEF'))) tables.set(tag, ttf.slice(v.getUint32(at + 8), v.getUint32(at + 8) + v.getUint32(at + 12)));
  }
  const head = tables.get('head'), loca = tables.get('loca'), glyf = tables.get('glyf');
  if (!head || !loca || !glyf) return ttf;
  const hv = new DataView(head.buffer), lv = new DataView(loca.buffer), long = hv.getInt16(50) === 1, n = loca.length / (long ? 4 : 2), place = (i: number) => (long ? lv.getUint32(i * 4) : lv.getUint16(i * 2) * 2);
  const at = new Uint8Array(n * 4), av = new DataView(at.buffer);
  let total = 0;
  for (let i = 0; i + 1 < n; i++) { av.setUint32(i * 4, total); total += (place(i + 1) - place(i) + 3) & ~3; }
  av.setUint32((n - 1) * 4, total);
  const shapes = new Uint8Array(total);
  for (let i = 0; i + 1 < n; i++) shapes.set(glyf.subarray(place(i), place(i + 1)), av.getUint32(i * 4));
  hv.setInt16(50, 1);
  tables.set('loca', at); tables.set('glyf', shapes);

  const list = [...tables].sort((a, b) => (a[0] < b[0] ? -1 : 1)), pad = (x: number) => (x + 3) & ~3;
  const out = new Uint8Array(12 + list.length * 16 + list.reduce((s, [, t]) => s + pad(t.length), 0)), o = new DataView(out.buffer), power = Math.floor(Math.log2(list.length));
  o.setUint32(0, 0x00010000); o.setUint16(4, list.length); o.setUint16(6, 16 << power); o.setUint16(8, power); o.setUint16(10, list.length * 16 - (16 << power));
  let to = 12 + list.length * 16;
  list.forEach(([tag, t], i) => {
    const r = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[r + k] = tag.charCodeAt(k);
    out.set(t, to);
    let sum = 0;
    for (let k = 0; k < pad(t.length); k += 4) sum = (sum + o.getUint32(to + k)) >>> 0;
    o.setUint32(r + 4, sum); o.setUint32(r + 8, to); o.setUint32(r + 12, t.length);
    to += pad(t.length);
  });
  return out;
}
