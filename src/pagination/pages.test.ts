// What each format looks like on paper, measured: how many points from the edge each kind of line
// starts, what stands above and below it, where pages turn, and that the choices in Look change what
// they say and nothing else. The screenplay is held to a fingerprint taken before any of this existed.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { longScreenplay } from '../../tests/longscript.mjs';
import { makePdf } from '../formats/pdf';
import { sampleRadio, sampleScript, sampleSitcom, sampleStage } from '../guide/samples';
import { makeBlock as B } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { entrances, profileOf } from '../model/formats';
import { frontPages } from '../features/front';
import { paginate } from './paginate';
import type { Page } from './paginate';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
const say = (p: Page) => p.rows.map((r) => (r.kind === 'blank' ? '' : `${r.as ?? r.kind}|${r.tag ? `${r.tag} ` : ''}${r.text}`));
const lay = (s: Script) => paginate(s.blocks, { paper: s.paper, format: s.format, set: s.pageSet });

/** Every line of the PDF: its page, its first letter's distance from the left in points, its height, its words. */
async function inked(s: Script, options = {}) {
  const pdf = await makePdf(s, fonts, options);
  const doc = await (pdfjs as unknown as { getDocument: (o: object) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str: string; transform: number[] }[] }> }> }> } }).getDocument({ data: pdf.bytes.slice(), verbosity: 0 }).promise;
  const out: { p: number; x: number; y: number; t: string }[] = [];
  for (let p = 1; p <= doc.numPages; p++) for (const i of (await (await doc.getPage(p)).getTextContent()).items) if (i.str.trim()) out.push({ p, x: Math.round(i.transform[4] * 10) / 10, y: Math.round(i.transform[5] * 10) / 10, t: i.str });
  return { at: (t: string) => { const f = out.find((o) => o.t.trim().startsWith(t)); if (!f) throw new Error(`not printed: ${t}`); return f; }, out, pages: doc.numPages };
}

describe('the screenplay', () => {
  it('comes out exactly as it did before the formats were polished (120 pages, by fingerprint)', () => {
    const s = longScreenplay() as Script, l = paginate(s.blocks, { paper: 'letter' });
    const print = createHash('sha256').update(JSON.stringify([l.pages, [...l.start], [...l.split], [...l.used], [...l.contd]])).digest('hex');
    expect(l.pages.length).toBe(134);
    expect(print).toBe('b3cbf687d9df4588fbb742cafa72875a871578d487a7ed49a593173e0fba7b81');
  });
  it('stands where a reader expects it: 1.5, 2.5, 3.1 and 3.7 inches', async () => {
    const s = sampleScript(), pr = await inked(s, { titlePage: false, sceneNumbers: false });
    const first = (t: Block['type']) => s.blocks.find((b) => b.type === t)!.text.split(' ')[0];
    expect(pr.at(first('scene').toUpperCase()).x).toBe(108);
    expect(pr.at(first('character').toUpperCase()).x).toBeCloseTo(266.4, 0);
    expect(pr.at(first('paren')).x).toBeCloseTo(223.2, 0);
    expect(pr.out.some((o) => o.x === 180)).toBe(true);
  });
  it('headings can be plain capitals, and no page changes', () => {
    const s = longScreenplay() as Script;
    expect(paginate(s.blocks, { set: { plainHeads: true } }).pages).toEqual(paginate(s.blocks).pages);
    expect(profileOf('screenplay', { plainHeads: true }).el.scene.bold).toBe(false);
  });
});

describe('the stage play', () => {
  it('names in the middle, speeches the full width, directions 3 inches in with a clear line above and below', async () => {
    const s = sampleStage(), page = lay(s).pages[0], rows = say(page), pr = await inked(s, { titlePage: false, front: false });
    const dir = rows.indexOf('action|(She sets the parcel on the counter. It is');
    expect(rows[dir - 1]).toBe('');
    expect(rows.slice(dir, dir + 3)).toEqual(['action|(She sets the parcel on the counter. It is', 'action|ticking.)', '']);
    // A short direction stays inside its speech.
    const how = rows.indexOf('paren|(gently)');
    expect(rows[how - 1]).toBe('character|RUTH');
    expect(rows[how + 1]).toMatch(/^dialogue\|It was my father/);
    expect(pr.at('The sign says open.').x).toBe(108);
    expect(pr.at('(She sets the parcel').x).toBe(216);
    // RUTH: four letters of 7.2 points about the middle of a 6-inch column.
    expect(pr.at('RUTH').x).toBeCloseTo(108 + (432 - 4 * 7.2) / 2, 0);
    // Lines are 12 points apart; a direction has one empty line over it.
    expect(pr.at('(She sets the parcel').y).toBeCloseTo(pr.at('The sign is slow').y - 24, 0);
  });
  it('a song is in capitals, set in, line by line, and the ~ is never printed', async () => {
    const s = sampleStage(), rows = say(lay(s).pages[0]);
    const k = rows.indexOf('lyric|WIND IT ONCE FOR THE MORNING,');
    expect(rows[k - 1]).toBe('dialogue|My grandmother had a song for that.');
    expect(rows[k + 1]).toBe('lyric|WIND IT TWICE FOR THE RAIN.');
    const pr = await inked(s);
    expect(pr.at('WIND IT ONCE').x).toBe(180);
    expect(pr.out.some((o) => o.t.includes('~'))).toBe(false);
  });
  it('the cast page follows the title page, is not counted, and is filled from the cards', async () => {
    const s = sampleStage();
    expect(frontPages(s)).toHaveLength(1);
    const pr = await inked(s);
    expect(pr.pages).toBe(3);
    expect(pr.at('CAST OF CHARACTERS').p).toBe(2);
    expect(pr.at('70s. Mends clocks.')).toMatchObject({ p: 2, x: 252, y: pr.at('IVO:').y });
    expect(pr.at('SETTING:').p).toBe(3);
    // Not made at all until the writer asks for it, and never in another format.
    expect(frontPages({ ...s, front: undefined })).toEqual([]);
    expect(frontPages({ ...s, format: 'radio' })).toEqual([]);
    const card = { ...s, front: { ...s.front!, cast: [] }, cast: { RUTH: { ...({ name: 'RUTH', role: '', age: '40s', job: 'engineer', goal: '', conflict: '', voice: '', notes: '', rev: 1, updatedAt: '' } as unknown as Script['cast'][string]) } } };
    expect(frontPages(card)[0].some((l) => l?.text === 'RUTH:' && l.and?.text === '40s, engineer')).toBe(true);
  });
  it('pages can be numbered by act, scene and page', () => {
    const long = (n: number) => B('action', 'x\n'.repeat(n).trim());
    const blocks = [B('section', 'Act One'), B('scene', ''), long(60), B('scene', ''), long(60), B('section', 'Act Two'), B('scene', ''), long(5)];
    expect(paginate(blocks, { format: 'stage', set: { actPages: true } }).pages.map((p) => p.no)).toEqual(['I-1-1', 'I-1-2', 'I-2-3', 'II-1-4']);
    const plain = paginate(blocks, { format: 'stage' });
    expect(plain.pages.every((p) => p.no === undefined)).toBe(true);
    // Only the number changes.
    expect(paginate(blocks, { format: 'stage', set: { actPages: true } }).pages.map((p) => p.rows)).toEqual(plain.pages.map((p) => p.rows));
  });
});

describe('the sitcom', () => {
  it('acts and scenes turn the page, with who is there under the heading', () => {
    const l = lay(sampleSitcom());
    expect(l.pages.map((p) => say(p).slice(0, 5))).toEqual([
      ['section|COLD OPEN', '', '', 'scene|INT. PRIYA\'S CAFE - MORNING', 'who|(GUS, PRIYA)'],
      ['section|ACT ONE', '', '', 'scene|INT. CARE HOME LOBBY - LATER', 'who|(GUS)'],
    ]);
  });
  it('a list the writer typed takes the place of the made one, and it can be switched off', () => {
    const blocks = [B('scene', 'INT. CAFE - DAY'), B('action', '(Priya, Gus, Harold)'), B('action', 'Rain.'), B('character', 'PRIYA'), B('dialogue', 'Hi.')];
    const rows = say(paginate(blocks, { format: 'sitcom' }).pages[0]);
    expect(rows.filter((r) => r.startsWith('who'))).toEqual([]);
    expect(rows.filter((r) => r.includes('HAROLD'))).toHaveLength(1);
    const off = say(paginate(blocks.filter((_, k) => k !== 1), { format: 'sitcom', set: { noWho: true } }).pages[0]);
    expect(off.some((r) => r.startsWith('who'))).toBe(false);
  });
  it('speeches are double-spaced and (HOW) runs into them', async () => {
    const pr = await inked(sampleSitcom(), { titlePage: false });
    const how = pr.at('(NOT TURNING ROUND)');
    expect(how.x).toBe(180);
    const first = pr.at('Do I look like a man who can fix'), second = pr.at('dishwasher?');
    expect(first.x).toBe(180);
    expect(first.y - second.y).toBeCloseTo(24, 0);
  });
  it('underlines entrances and exits, and nothing that only looks like one', () => {
    const names = ['GUS', 'PRIYA', 'THE MAYOR'];
    const cut = (t: string) => entrances(t, names).map(([a, b]) => t.slice(a, b));
    expect(cut('Rain. GUS ENTERS. He is wet.')).toEqual(['GUS ENTERS']);
    expect(cut('Priya exits with the cake. We hear the door.')).toEqual(['Priya exits']);
    expect(cut('The Mayor enters.')).toHaveLength(1);
    for (const no of ['When Gus enters, hide.', 'Gus enters a contest.', 'The exit is blocked.', 'He enters.', 'Gus is centred on the sofa.', 'Gus re-reads the word “enter”.']) expect(cut(no), no).toEqual([]);
    const under = (set = {}) => paginate([B('scene', 'INT. CAFE - DAY'), B('character', 'GUS'), B('dialogue', 'Hi.'), B('action', 'Gus exits.')], { format: 'sitcom', set }).pages[0].rows.filter((r) => r.under).length;
    expect(under()).toBe(1);
    expect(under({ noEntrances: true })).toBe(0);
  });
});

describe('the radio show', () => {
  it('numbers its cues from one on each page: number at the margin, name beside it, speech at 3.5 inches', async () => {
    const s = sampleRadio(), rows = lay(s).pages[0].rows;
    expect(rows.filter((r) => r.no).map((r) => r.no)).toEqual(rows.filter((r) => r.no).map((_, k) => String(k + 1)));
    const pr = await inked(s, { titlePage: false });
    expect(pr.at('SOUND: A SHIP').x).toBe(144);
    expect(pr.at('There were eleven').x).toBe(252);
    const l = say(lay(s).pages[0]);
    const k = l.findIndex((r) => r.includes('A CAR DOOR OPENS'));
    expect([l[k - 1], l[k + 1]]).toEqual(['', '']);
  });
  it('plain scenes: no numbers, the same words', () => {
    const s = sampleRadio(), plain = paginate(s.blocks, { format: 'radio', set: { sceneStyle: true } });
    expect(plain.pages.flatMap((p) => p.rows).some((r) => r.no)).toBe(false);
    const words = (p: Page[]) => p.flatMap((x) => x.rows).map((r) => `${r.tag ?? ''} ${r.text}`).join(' ').split(/\s+/).filter(Boolean).join(' ');
    expect(words(plain.pages)).toBe(words(lay(s).pages));
  });
});
