// The long-script check, the part that needs no browser: a 120-page screenplay, a 200-page
// graphic novel and a game of 300 scenes are laid out, made into a PDF and a Word file, and read back from a backup. The
// times are printed; the limits here are loose on purpose (a slow test machine must not fail the
// build), and only catch work that has become many times slower. tests/long.mjs measures the app
// itself in a browser.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { asBackup, longComic, longGame, longScreenplay } from '../../tests/longscript.mjs';
import { cardsOf, drawMap } from '../game/layout';
import { warnings } from '../game/flow';
import { wordCount } from '../features/stats';
import { writeDocx } from '../formats/docx';
import { makePdf } from '../formats/pdf';
import { tidyScript } from '../model/tidy';
import { readBackup } from '../sync/backup';
import { paginate } from './paginate';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
const time = <T>(f: () => T): [T, number] => { const t = performance.now(); const r = f(); return [r, performance.now() - t]; };
const best = (f: () => unknown, runs = 5): number => Math.min(...Array.from({ length: runs }, () => time(f)[1]));

describe('long scripts', () => {
  const cases = [
    { name: 'a 120-page screenplay', make: () => longScreenplay(), pages: 120 },
    { name: 'a 200-page graphic novel', make: () => longComic(), pages: 200 },
    { name: 'a game of 300 scenes', make: () => longGame(), pages: 170 },
  ];
  for (const c of cases) {
    it(`${c.name} is laid out, printed and saved in good time`, async () => {
      const s = tidyScript(c.make());
      const lay = paginate(s.blocks, { paper: s.paper, format: s.format });
      expect(lay.pages.length).toBeGreaterThanOrEqual(c.pages);
      expect(lay.pages.length).toBeLessThan(c.pages * 1.25);
      // Every block has its page.
      expect(s.blocks.filter((b) => !lay.start.has(b.id)).map((b) => b.type)).toEqual([]);

      const layMs = best(() => paginate(s.blocks, { paper: s.paper, format: s.format }));
      const [text, jsonMs] = time(() => JSON.stringify(s));
      const t0 = performance.now();
      const pdf = await makePdf(s, fonts, {});
      const pdfMs = performance.now() - t0;
      const [docx, docxMs] = time(() => writeDocx(s));
      const t1 = performance.now();
      const back = await readBackup(asBackup([s]));
      const backMs = performance.now() - t1;
      expect(pdf.pages).toBeGreaterThanOrEqual(lay.pages.length);
      expect(back.library.scripts[0].blocks.length).toBe(s.blocks.length);
      expect(docx.length).toBeGreaterThan(10000);
      console.log(`LONG ${c.name}: ${s.blocks.length} blocks, ${wordCount(s.blocks)} words, ${lay.pages.length} pages, ${(text.length / 1024).toFixed(0)} KB saved · layout ${layMs.toFixed(1)} ms · save as text ${jsonMs.toFixed(1)} ms · PDF ${pdfMs.toFixed(0)} ms (${(pdf.bytes.length / 1024).toFixed(0)} KB) · Word file ${docxMs.toFixed(0)} ms · backup read ${backMs.toFixed(0)} ms`);
      expect(layMs).toBeLessThan(1500);
      expect(pdfMs).toBeLessThan(30000);
    }, 120000);
  }

  it('the branch map and the warnings of a game of 300 scenes are worked out in good time', () => {
    const s = tidyScript(longGame());
    const [d, mapMs] = time(() => drawMap(cardsOf(s.blocks, s.game), s.game?.map)), [w, warnMs] = time(() => warnings(s.blocks, s.game));
    expect(d.cards.length).toBe(300);
    console.log(`LONG a game of 300 scenes: map ${mapMs.toFixed(0)} ms (${d.lines.length} links) · warnings ${warnMs.toFixed(0)} ms (${w.length})`);
    expect(mapMs).toBeLessThan(3000); expect(warnMs).toBeLessThan(3000);
  }, 60000);
});
