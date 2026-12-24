// Script formats: the profiles, the page counting per format, and everything that must follow the format.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkFormat } from '../features/check';
import { report, reportText } from '../features/reports';
import { runtime } from '../features/timing';
import { parseFdx, writeFdx } from '../formats/fdx';
import { makePdf } from '../formats/pdf';
import { writeHtml, writeRtf } from '../formats/rich';
import { LAYOUT, SPACE, WIDTH, paginate } from '../pagination/paginate';
import type { Page } from '../pagination/paginate';
import { mergeScript } from '../sync/merge';
import { makeBlock as B, newScript } from './ast';
import type { Block, Script } from './ast';
import { COMIC, FORMAT_IDS, PROFILES, RADIO, SCREENPLAY, STAGE, autoHeads, label, lineLeft, numberWord, profileOf, scenesFor, shortLabel, suggestFor, tidyFormat, writtenOut } from './formats';
import { ENTER, EMPTY_ENTER } from './rules';
import { tidyScript } from './tidy';

const show = (p: Page) => p.rows.map((r) => (r.kind === 'blank' ? '' : `${r.no ? r.no + '. ' : ''}${r.tag ? r.tag + ' ' : ''}${r.kind}|${r.text}`));
const texts = (pages: Page[]) => pages.flatMap((p) => p.rows.filter((r) => r.kind !== 'blank').map((r) => r.text));

const SEVEN = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'] as const;

describe('the profiles', () => {
  it('the screenplay profile holds the figures the page counting always used', () => {
    for (const t of SEVEN) {
      expect(SCREENPLAY.el[t].width, t).toBe(WIDTH[t]);
      expect(SCREENPLAY.el[t].before, t).toBe(SPACE[t]);
    }
    expect(SCREENPLAY.el.character.left).toBe(LAYOUT.character);
    expect(SCREENPLAY.el.paren.left).toBe(LAYOUT.paren);
    expect(SCREENPLAY.el.dialogue.left).toBe(LAYOUT.dialogue);
    expect(SCREENPLAY.el.scene.left).toBe(LAYOUT.scene);
    expect(SCREENPLAY.enter).toBe(ENTER);
    expect(SCREENPLAY.emptyEnter).toBe(EMPTY_ENTER);
    expect(lineLeft(SCREENPLAY.el.transition, 7, LAYOUT.right)).toBeCloseTo(6.8);
  });
  it('every format names all seven kinds of line, fits the page and offers a blank start', () => {
    for (const id of FORMAT_IDS) {
      const p = PROFILES[id];
      expect(p.id).toBe(id);
      for (const t of SEVEN) {
        expect(p.el[t].name, `${id} ${t}`).toBeTruthy();
        expect(p.el[t].short.length, `${id} ${t}`).toBeLessThanOrEqual(10);
        if (!p.el[t].align) expect(p.el[t].left + p.el[t].width / 10, `${id} ${t}`).toBeLessThanOrEqual(7.5 + 1e-9);
      }
      expect(p.starters[0]).toEqual({ id: 'blank', name: 'A blank page', acts: [] });
      expect(new Set(p.starters.map((s) => s.id)).size).toBe(p.starters.length);
      if (id !== 'screenplay') expect(p.fileNote).toBeTruthy();
    }
  });
  it('an unknown or missing format is a screenplay', () => {
    expect(profileOf(undefined)).toBe(SCREENPLAY);
    expect(profileOf('opera')).toBe(SCREENPLAY);
    expect(profileOf('constructor')).toBe(SCREENPLAY);
    expect(profileOf('comic')).toBe(COMIC);
    expect(tidyFormat('screenplay')).toBeUndefined();
    expect(tidyFormat(7)).toBeUndefined();
    expect(tidyFormat('radio')).toBe('radio');
  });
  it('names the lines the way the format does', () => {
    expect(label(COMIC, 'scene')).toBe('Page');
    expect(label(COMIC, 'shot')).toBe('Panel');
    expect(label(COMIC, 'action')).toBe('Description');
    expect(label(RADIO, 'shot')).toBe('Sound');
    expect(label(STAGE, 'action')).toBe('Stage Direction');
    expect(label(SCREENPLAY, 'note')).toBe('Note');
    expect(shortLabel(SCREENPLAY, 'dialogue')).toBe('Dialogue');
  });
  it('counts in words up to ninety-nine', () => {
    expect([1, 12, 20, 21, 99, 100].map(numberWord)).toEqual(['ONE', 'TWELVE', 'TWENTY', 'TWENTY-ONE', 'NINETY-NINE', '100']);
  });
  it('Enter follows the format', () => {
    expect(COMIC.enter.scene).toBe('shot');
    expect(COMIC.enter.shot).toBe('action');
    expect(COMIC.enter.dialogue).toBe('character');
    expect(COMIC.emptyEnter.action).toBe('shot');
    expect(COMIC.emptyEnter.shot).toBeUndefined(); // an empty panel heading is a whole heading
    expect(RADIO.enter.dialogue).toBe('character');
    expect(STAGE.enter.dialogue).toBe('character');
  });
});

describe('old saves and sync', () => {
  it('an old save opens as a screenplay, a format is kept, a wrong one is put right', () => {
    const old = JSON.parse(JSON.stringify(newScript('Old', [B('scene', 'INT. ROOM - DAY')]))) as Record<string, unknown>;
    expect('format' in tidyScript(old)).toBe(false);
    expect(tidyScript({ ...old, format: 'comic' }).format).toBe('comic');
    expect('format' in tidyScript({ ...old, format: 'opera' })).toBe(false);
    expect('format' in tidyScript({ ...old, format: 'screenplay' })).toBe(false);
    const twice = tidyScript(tidyScript({ ...old, format: 'stage' }));
    expect(twice.format).toBe('stage');
  });
  const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z';
  const ctx = { at: '2026-01-05T08:30:00.000Z', mine: 'Phone', theirs: 'PC' };
  const base: Script = { ...newScript('S', [{ id: 'h', type: 'scene', text: 'INT. A - DAY', rev: 1, updatedAt: T0, deviceId: 'b' }, { id: 'a', type: 'action', text: 'one', rev: 1, updatedAt: T0, deviceId: 'b' }]), id: 'S', rev: 1, createdAt: T0, updatedAt: T0 };
  const reword = (s: Script, text: string, at: string): Script => ({ ...s, blocks: s.blocks.map((b) => (b.id === 'a' ? { ...b, text, rev: b.rev + 1, updatedAt: at, deviceId: 'x' } : b)), rev: s.rev + 1, updatedAt: at });
  it('a format changed on one device survives a merge, whichever side it was', () => {
    const mine: Script = { ...base, format: 'comic', rev: 2, updatedAt: T1 };
    const theirs = reword(base, 'two', T2);
    const a = mergeScript(base, mine, theirs, ctx).script, b = mergeScript(base, theirs, mine, ctx).script;
    expect(a.format).toBe('comic');
    expect(b.format).toBe('comic');
    expect(a.blocks[1].text).toBe('two');
    expect(b.blocks[1].text).toBe('two');
  });
  it('going back to a screenplay on one device survives a merge too', () => {
    const was: Script = { ...base, format: 'radio' };
    const mine: Script = { ...was, rev: 2, updatedAt: T1 };
    delete mine.format;
    const theirs = reword(was, 'two', T2);
    expect('format' in mergeScript(was, mine, theirs, ctx).script).toBe(false);
    expect('format' in mergeScript(was, theirs, mine, ctx).script).toBe(false);
  });
  it('when both devices chose a format, the later choice stands, either way round', () => {
    const mine: Script = { ...base, format: 'stage', rev: 2, updatedAt: T1 }, theirs: Script = { ...base, format: 'radio', rev: 2, updatedAt: T2 };
    expect(mergeScript(base, mine, theirs, ctx).script.format).toBe('radio');
    expect(mergeScript(base, theirs, mine, ctx).script.format).toBe('radio');
  });
});

function sample(): Block[] {
  return [
    B('section', 'Act One'),
    B('scene', 'INT. KITCHEN - DAY'), B('action', 'Maya stirs a pot.'),
    B('character', 'Maya'), B('paren', 'not looking up'), B('dialogue', 'You are late.'),
    B('character', 'Jo'), B('dialogue', 'The bus was early, so I missed it, and then the next one never came at all.'),
    B('transition', 'Cut to:'),
    B('scene', 'EXT. STREET - NIGHT'), B('shot', 'Close on the bus stop'), B('action', 'Rain.'),
    B('note', 'not printed'),
  ];
}

describe('page counting, format by format', () => {
  it('a screenplay is laid out exactly as before, whether the format is named or not', () => {
    const blocks = [...sample(), ...Array.from({ length: 80 }, (_, k) => [B('character', k % 2 ? 'MAYA' : 'JO'), B('dialogue', 'A speech that goes on. '.repeat(5))]).flat()];
    const a = paginate(blocks), b = paginate(blocks, { format: 'screenplay' }), c = paginate(blocks, { format: 'nonsense' });
    expect(a.profile).toBe(SCREENPLAY);
    expect(b.pages).toEqual(a.pages);
    expect(c.pages).toEqual(a.pages);
    expect(a.pages.every((p) => p.rows.every((r) => r.tag === undefined && r.no === undefined && r.kind !== 'section'))).toBe(true);
    expect(a.pages.length).toBeGreaterThan(5);
  });

  it('a stage play prints its acts, counts its scenes, brackets its directions and runs speeches the full width', () => {
    const blocks = [B('section', 'Act One'), B('scene', ''), B('action', 'A kitchen. Maya stirs a pot.'), B('character', 'Maya'), B('dialogue', 'x '.repeat(40).trim()),
      B('scene', 'Later'), B('section', 'Act Two'), B('scene', 'SCENE 1, the garden'), B('scene', '')];
    const l = paginate(blocks, { format: 'stage' });
    expect(l.pages.length).toBe(2);
    expect(show(l.pages[0])).toEqual(['section|ACT ONE', '', '', 'scene|SCENE 1', '', 'action|(A kitchen. Maya stirs a pot.)', '', 'character|MAYA', `dialogue|${'x '.repeat(30).trim()}`, `dialogue|${'x '.repeat(10).trim()}`, '', '', 'scene|SCENE 2: LATER']);
    // An act starts a page; scenes count again from one; a heading the writer numbered is left alone but still counts.
    expect(show(l.pages[1])).toEqual(['section|ACT TWO', '', '', 'scene|SCENE 1, THE GARDEN', '', '', 'scene|SCENE 2']);
    expect(l.contd.size).toBe(0);
  });

  it('a sitcom double-spaces speeches, capitalises action and starts every scene on a new page', () => {
    const l = paginate(sample(), { format: 'sitcom' });
    expect(l.pages.length).toBe(2);
    expect(show(l.pages[0])).toEqual([
      'section|ACT ONE', '', '', 'scene|INT. KITCHEN - DAY', 'scene|(MAYA, JO)', '', 'action|MAYA STIRS A POT.', '', 'character|MAYA', 'dialogue|(NOT LOOKING UP) You are late.', '',
      'character|JO', 'dialogue|The bus was early, so I missed it,', 'dialogue|', 'dialogue|and then the next one never came at', 'dialogue|', 'dialogue|all.', '', 'transition|CUT TO:',
    ]);
    expect(show(l.pages[1])[0]).toBe('scene|EXT. STREET - NIGHT');
  });
  it('a long sitcom speech breaks between its lines, never between a line and the space under it', () => {
    const blocks = [B('scene', 'INT. ROOM - DAY'), B('action', 'a\n'.repeat(40).trim()), B('character', 'JO'), B('dialogue', 'One two three four five six seven. '.repeat(14).trim())];
    const l = paginate(blocks, { format: 'sitcom' });
    expect(l.pages.length).toBe(2);
    const end = l.pages[0].rows.slice(-2), top = l.pages[1].rows.slice(0, 2);
    expect(end[1].kind).toBe('more');
    expect(top[0].text).toBe("JO (CONT'D)");
    expect(top[1].text).not.toBe('');
    // Nothing is lost or doubled over the break.
    const said = l.pages.flatMap((p) => p.rows.filter((r) => r.kind === 'dialogue' && r.text).map((r) => r.text)).join(' ');
    expect(said).toBe('One two three four five six seven. '.repeat(14).trim());
  });

  it('a radio show sets the name beside the speech and numbers every cue down the page', () => {
    const blocks = [B('scene', 'Kitchen. Morning.'), B('shot', 'Sound: a kettle boils'), B('character', 'Maya'), B('paren', 'low'), B('dialogue', 'You are late.'),
      B('action', 'Pause'), B('character', 'The Announcer From Upstairs'), B('dialogue', 'Good evening.'), B('character', 'Jo')];
    const l = paginate(blocks, { format: 'radio' });
    expect(show(l.pages[0])).toEqual([
      'scene|SCENE 1: KITCHEN. MORNING.', '', '1. shot|SOUND: A KETTLE BOILS', '', '2. MAYA: paren|(low)', 'dialogue|You are late.', '', 'action|(Pause)', '',
      '3. character|THE ANNOUNCER FROM UPSTAIRS:', 'dialogue|Good evening.', '', '4. character|JO:',
    ]);
    expect(l.start.get(blocks[2].id)).toBe(1);
  });
  it('radio cue numbers start again on every page, and a speech that runs over keeps its name', () => {
    const blocks: Block[] = [B('scene', '')];
    for (let k = 0; k < 30; k++) blocks.push(B('character', k % 2 ? 'MAYA' : 'JO'), B('dialogue', 'A speech that goes on for a while and then some more. '.repeat(4).trim()));
    const l = paginate(blocks, { format: 'radio' });
    expect(l.pages.length).toBeGreaterThan(2);
    for (const p of l.pages) {
      const nos = p.rows.filter((r) => r.no).map((r) => +r.no!);
      expect(nos).toEqual(nos.map((_, k) => k + 1));
    }
    const over = l.pages.slice(1).map((p) => p.rows[0]).filter((r) => r.tag && /CONT'D/.test(r.tag));
    for (const r of over) expect(r.no).toBeUndefined();
    // Every word is printed once.
    expect(texts(l.pages).filter((t) => t.startsWith('A speech') || t.includes('more.')).join(' ').match(/A speech/g)!.length).toBe(120);
  });

  const comic = () => [B('scene', ''), B('shot', ''), B('action', 'A lighthouse at dusk.'), B('character', 'Caption'), B('dialogue', 'The lamp had been dark for a year.'),
    B('shot', 'wide'), B('character', 'Maya'), B('paren', 'thought'), B('dialogue', 'Not tonight.'), B('character', 'SFX'), B('dialogue', 'KRAK'),
    B('scene', 'splash'), B('shot', ''), B('action', 'The lamp, lit.'), B('character', 'Maya'), B('dialogue', 'There.')];
  it('a comic script counts its pages and panels, starts each page on a new sheet and numbers the balloons', () => {
    const l = paginate(comic(), { format: 'comic' });
    expect(l.pages.length).toBe(2);
    expect(show(l.pages[0])).toEqual([
      'scene|PAGE ONE (TWO PANELS)', '', '', 'shot|Panel 1.', 'action|A lighthouse at dusk.', '', '1. character|CAPTION', 'dialogue|The lamp had been dark for a year.', '', '',
      'shot|Panel 2. wide', '', '2. character|MAYA (THOUGHT)', 'dialogue|Not tonight.', '', '3. character|SFX', 'dialogue|KRAK',
    ]);
    expect(show(l.pages[1])).toEqual(['scene|PAGE TWO (ONE PANEL): SPLASH', '', '', 'shot|Panel 1.', 'action|The lamp, lit.', '', '1. character|MAYA', 'dialogue|There.']);
  });
  it('moving a panel or a page counts everything again, and nothing in the blocks changes', () => {
    const blocks = comic();
    const before = JSON.stringify(blocks);
    const moved = [...blocks.slice(11), ...blocks.slice(0, 11)];
    const l = paginate(moved, { format: 'comic' });
    expect(show(l.pages[0])[0]).toBe('scene|PAGE ONE (ONE PANEL): SPLASH');
    expect(show(l.pages[1])[0]).toBe('scene|PAGE TWO (TWO PANELS)');
    expect(JSON.stringify(blocks)).toBe(before);
    const heads = autoHeads([B('scene', 'Pages two and three'), B('scene', ''), B('shot', 'Panel 9'), B('shot', '')], COMIC);
    expect([...heads.values()]).toEqual(['PAGE THREE', 'Panel 2']);
  });
  it('locked pages keep the count of comic pages going across the lock', () => {
    const blocks = comic();
    const l = paginate(blocks, { format: 'comic', lock: [blocks[0].id, blocks[11].id] });
    expect(show(l.pages[1])[0]).toBe('scene|PAGE TWO (ONE PANEL): SPLASH');
  });
  it('the same blocks can be read in every format and every printed word is there', () => {
    const blocks = sample();
    for (const id of FORMAT_IDS) {
      const all = texts(paginate(blocks, { format: id }).pages).join(' ').toUpperCase();
      for (const w of ['KITCHEN', 'STIRS A POT', 'YOU ARE LATE', 'NEVER CAME AT', 'STREET', 'BUS STOP', 'RAIN']) expect(all, `${id}: ${w}`).toContain(w);
      expect(all, id).not.toContain('NOT PRINTED');
    }
  });
});

describe('what follows the format', () => {
  const comicBlocks = () => [B('scene', ''), B('shot', ''), B('action', 'A lighthouse.'), B('character', 'Caption'), B('dialogue', 'Dark for a year.'), B('shot', ''), B('character', 'Maya'), B('dialogue', 'Not tonight.'), B('scene', ''), B('shot', ''), B('action', 'Lit.')];
  it('the checker does not ask a comic, a play or a radio show for INT. or EXT.', () => {
    expect(checkFormat(comicBlocks(), COMIC)).toEqual([]);
    expect(checkFormat(comicBlocks()).some((i) => i.kind === 'empty')).toBe(true); // as a screenplay the empty headings are slips
    expect(checkFormat([B('scene', 'Kitchen. Morning.'), B('shot', 'SOUND: KETTLE'), B('character', 'MAYA'), B('dialogue', 'Late.'), B('transition', 'MUSIC OUT.')], RADIO)).toEqual([]);
    expect(checkFormat([B('scene', ''), B('action', 'A kitchen.'), B('transition', 'CURTAIN.')], STAGE)).toEqual([]);
    expect(checkFormat([B('scene', 'KITCHEN'), B('action', 'x')], PROFILES.sitcom).map((i) => i.kind)).toEqual(['heading']);
  });
  it('the checker still finds what is wrong in a comic', () => {
    const found = checkFormat([B('scene', ''), B('shot', ''), B('shot', ''), B('character', 'MAYA'), B('scene', '')], COMIC).map((i) => i.what);
    expect(found).toEqual(['A panel with nothing in it', 'A character name with nothing said under it', 'A page with nothing on it']);
  });
  it('reports count pages and panels for a comic', () => {
    const blocks = comicBlocks();
    const r = report(blocks, paginate(blocks, { format: 'comic' }), COMIC);
    expect(r.totals.scenes).toBe(2);
    expect(r.totals.panels).toBe(3);
    expect(r.totals.mostPanels).toBe(2);
    expect(r.sceneList.map((s) => [s.head, s.panels, s.balloons, s.lettered])).toEqual([['PAGE ONE', 2, 2, 6], ['PAGE TWO', 1, 0, 0]]);
    expect(r.places).toEqual([]);
    const text = reportText('Lamp', r);
    expect(text).toContain('2 pages · 3 panels (most on one page: 2)');
    expect(text).toContain('PAGES');
    expect(text).not.toContain('PLACES');
    // A screenplay's report has none of this.
    const plain = report(blocks, null);
    expect(plain.totals.panels).toBeUndefined();
    expect(plain.unit).toBeUndefined();
  });
  it('a comic has no running time: only its balloons are timed', () => {
    const blocks = comicBlocks();
    expect(runtime(blocks, COMIC).total).toBeCloseTo(6 * 0.36);
    expect(runtime(blocks).total).toBeGreaterThan(runtime(blocks, COMIC).total);
    expect(runtime(blocks, COMIC).scenes[0].head).toBe('PAGE ONE');
  });
  it('scene lists show the counted headings', () => {
    expect(scenesFor(comicBlocks(), COMIC).map((s) => s.head)).toEqual(['PAGE ONE', 'PAGE TWO']);
    expect(scenesFor([B('scene', 'int. a - day')], SCREENPLAY).map((s) => s.head)).toEqual(['INT. A - DAY']);
  });
  it('suggestions follow the format', () => {
    const blocks = [...comicBlocks(), B('character', '')];
    const names = suggestFor(COMIC, blocks, blocks.length - 1).map((s) => s.text);
    expect(names).toContain('CAPTION');
    expect(names).toContain('SFX');
    expect(names).toContain('MAYA');
    expect(suggestFor(COMIC, [B('scene', '')], 0)).toEqual([]);
    expect(suggestFor(RADIO, [B('shot', '')], 0).map((s) => s.text)).toEqual(['SOUND: ', 'MUSIC: ', 'ATMOS: ']);
    expect(suggestFor(RADIO, [B('shot', 'MUSIC: swells')], 0)).toEqual([]);
    expect(suggestFor(STAGE, [B('transition', 'B')], 0).map((s) => s.text)).toEqual(['BLACKOUT.']);
    expect(suggestFor(SCREENPLAY, [B('scene', '')], 0).map((s) => s.label)).toEqual(['INT.', 'EXT.', 'INT./EXT.', 'EST.']);
  });
  it('a Final Draft file of a comic is a valid file with the counted headings written out', () => {
    const s: Script = { ...newScript('Lamp', comicBlocks()), format: 'comic' };
    const out = writtenOut(s.blocks, COMIC);
    expect(out.filter((b) => b.type === 'scene' || b.type === 'shot').map((b) => b.text)).toEqual(['PAGE ONE', 'Panel 1', 'Panel 2', 'PAGE TWO', 'Panel 1']);
    expect(s.blocks[0].text).toBe(''); // the script itself is not touched
    const back = parseFdx(writeFdx({ ...s, blocks: out }), 'Lamp');
    expect(back.blocks.map((b) => `${b.type}|${b.text}`)).toEqual(out.map((b) => `${b.type}|${b.text}`));
    // Read as a comic again, the headings the file spelled out are left as they are: no "PAGE ONE: PAGE ONE".
    expect(autoHeads(back.blocks, COMIC).size).toBe(0);
    expect(writtenOut(sample(), SCREENPLAY).map((b) => b.text)).toEqual(sample().map((b) => b.text));
  });
  it('the word-processor file and the web page are set out by the format', () => {
    const s: Script = { ...newScript('Lamp', comicBlocks()), format: 'comic' };
    const rtf = writeRtf(s), html = writeHtml(s);
    expect(rtf.startsWith('{\\rtf1')).toBe(true);
    expect(rtf.endsWith('}')).toBe(true);
    expect(rtf).toContain('PAGE ONE');
    expect(rtf).toContain('1. CAPTION\\par');
    expect(rtf).toMatch(/\\li1440\\ri\d+ Dark for a year\.\\par/);
    expect(rtf).not.toContain('\\tab');
    expect(rtf).toContain('\\pagebb');
    expect(html).toContain('<p class="scene">PAGE TWO (ONE PANEL)</p>');
    expect(html).toContain('<p class="character"><span class="n">2. </span>MAYA</p>\n<p class="dialogue">Not tonight.</p>');
    const stage: Script = { ...newScript('Play', [B('section', 'Act One'), B('scene', ''), B('action', 'A kitchen.'), B('character', 'Maya'), B('dialogue', 'Late.')]), format: 'stage' };
    expect(writeRtf(stage)).toContain('(A kitchen.)');
    expect(writeHtml(stage)).toContain('<p class="scene">SCENE 1</p>');
    // A screenplay's files are as they always were: no format rules in them.
    const plain = newScript('Film', sample());
    expect(writeHtml(plain)).not.toContain('--in');
    expect(writeRtf(plain)).not.toContain('pagebb');
  });
});

describe('the PDF, format by format', () => {
  const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
  const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
  for (const id of FORMAT_IDS) {
    it(`${id}: has the pages the page counting says`, async () => {
      const blocks: Block[] = [];
      for (let k = 0; k < 6; k++) blocks.push(B('section', `Act ${k + 1}`), B('scene', id === 'screenplay' || id === 'sitcom' ? 'INT. ROOM - DAY' : ''), B('shot', ''), B('action', 'Something *happens* here. '.repeat(4)), B('character', 'Maya'), B('paren', 'low'), B('dialogue', 'A speech that goes on. '.repeat(12)), B('transition', 'Cut to:'));
      const s: Script = { ...newScript('T', blocks) };
      if (id !== 'screenplay') s.format = id;
      const lay = paginate(s.blocks, { format: s.format });
      const pdf = await makePdf(s, fonts, { titlePage: false });
      expect(Buffer.from(pdf.bytes.subarray(0, 5)).toString()).toBe('%PDF-');
      expect(pdf.pages).toBe(lay.pages.length);
      expect(lay.profile.id).toBe(id);
    });
  }
});
