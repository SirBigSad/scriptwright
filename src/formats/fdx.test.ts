import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editBlock, makeBlock, newScript } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { tidyScript } from '../model/tidy';
import { FdxError, isFdx, parseFdx, writeFdx } from './fdx';
import { parseXml, kids, kid } from './xml';

const SRC = readFileSync(new URL('./fixtures/full.fdx', import.meta.url), 'utf8');

/** What matters about a script, without ids and edit stamps. Dual groups are numbered in order. */
function shape(s: Script) {
  const groups = new Map<string, number>();
  return {
    title: s.titlePage,
    blocks: s.blocks.map((b) => {
      if (b.dualGroup && !groups.has(b.dualGroup)) groups.set(b.dualGroup, groups.size + 1);
      return {
        type: b.type, text: b.text, n: b.sceneNumber ?? null, rev: b.revisionSetId ?? null,
        dual: b.dualGroup ? `${groups.get(b.dualGroup)}${b.dualSide}` : null, attrs: b.fdx?.attrs ?? null,
      };
    }),
    scenes: s.blocks.filter((b) => b.type === 'scene').map((b) => {
      const m = s.scenes[b.id];
      return m ? { title: m.title ?? null, color: m.color ?? null, synopsis: m.synopsis ?? null } : null;
    }),
  };
}
/** The paragraphs of a file's Content, each exactly as written. */
function paragraphs(src: string): string[] {
  const root = parseXml(src);
  return kids(kid(root, 'Content')!, 'Paragraph').map((p) => src.slice(p.start, p.end));
}
/** Every block as if the writer had touched it: the kept source no longer applies. */
function touched(s: Script): Script {
  return { ...s, fdx: s.fdx ? { ...s.fdx, titleRaw: undefined, titleKey: undefined } : undefined,
    blocks: s.blocks.map((b) => (b.fdx?.raw ? { ...b, fdx: b.fdx.attrs ? { attrs: b.fdx.attrs } : undefined } : b)) };
}

describe('characters no XML file may hold', () => {
  it('are left out of a Final Draft file, and every other character goes out as it was written', () => {
    const fine = 'Here, é, ✓, \u{1F600}, <b> & "quotes".';
    const s = newScript('Odd', [makeBlock('scene', 'INT. A\u000B - DAY'), makeBlock('action', `A\u0000b\u000Cc\u001Fd\uFFFEe\uDC00f ${fine}`), makeBlock('action', fine)]);
    s.scenes = { [s.blocks[0].id]: { rev: 1, updatedAt: s.updatedAt, synopsis: 'A\u0007 summary', title: 'Card\u0001' } };
    s.titlePage.author = 'Sam\u0002 Reed';
    const out = writeFdx(s);
     
    expect(out).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/);
    expect(() => parseXml(out)).not.toThrow();
    const back = parseFdx(out);
    expect(back.blocks.map((b) => b.text)).toEqual(['INT. A - DAY', `Abcdef ${fine}`, fine]);
    expect(back.scenes[back.blocks[0].id].synopsis).toBe('A summary');
    // Text with nothing forbidden in it is written exactly as before.
    const clean = newScript('Clean', [makeBlock('action', `Tab\there. ${fine}`)]);
    expect(writeFdx(clean)).toContain('Tab\there. Here, é, ✓, \u{1F600}, &lt;b&gt; &amp; "quotes".');
  });
});

describe('Final Draft import', () => {
  const s = parseFdx(SRC);
  const types = s.blocks.map((b) => b.type);
  const find = (text: string) => s.blocks.find((b) => b.text.includes(text))!;

  it('recognises a Final Draft file', () => {
    expect(isFdx(SRC)).toBe(true);
    expect(isFdx('Title: Not XML\n\nINT. ROOM - DAY')).toBe(false);
    expect(() => parseFdx('<html><body/></html>')).toThrow(FdxError);
    expect(() => parseFdx('<FinalDraft><Content><Paragraph>')).toThrow(FdxError);
  });
  it('reads every element type', () => {
    expect(types).toEqual([
      'scene', 'action', 'note', 'character', 'paren', 'dialogue',
      'character', 'dialogue', 'character', 'paren', 'dialogue',
      'shot', 'action', 'transition', 'pageBreak', 'scene', 'action', 'scene', 'action',
    ]);
  });
  it('keeps locked scene numbers, with A-scenes', () => {
    expect(s.blocks.filter((b) => b.type === 'scene').map((b) => b.sceneNumber)).toEqual(['1', '1A', '2']);
  });
  it('reads dual dialogue as one group with a left and a right speech', () => {
    const dual = s.blocks.filter((b) => b.dualGroup);
    expect(dual.map((b) => `${b.dualSide}:${b.type}:${b.text}`)).toEqual([
      'L:character:INES', 'L:dialogue:Wait!', 'R:character:DECKHAND', 'R:paren:(waving)', 'R:dialogue:Tomorrow, love!',
    ]);
    expect(new Set(dual.map((b) => b.dualGroup)).size).toBe(1);
  });
  it('reads revision marks, notes, scene colour, title and summary', () => {
    expect(find('Of course').revisionSetId).toBe('2');
    expect(find('still there').revisionSetId).toBe('3');
    const note = find('timetable');
    expect(note.type).toBe('note');
    expect(note.fdx?.attrs).toEqual({ ID: '7', Color: '#FFFFFFFF0000', Name: 'OT', Type: 'Note' });
    expect(s.scenes[s.blocks[0].id]).toMatchObject({ title: 'The ferry', color: '#FF8000', synopsis: 'Ines misses the last boat.' });
  });
  it('reads styled text as emphasis and entities as characters', () => {
    expect(find('too late').text).toBe('The last ferry pulls away. INES runs, *too late*, and stops at the rail & breathes.');
    expect(find('THREE HOURS').text).toBe('_**THREE HOURS LATER**_');
    expect(find('THREE HOURS').fdx?.attrs).toEqual({ Alignment: 'Center' });
    expect(find('general line').fdx?.attrs).toEqual({ Type: 'General' });
  });
  it('reads the file\'s own revision colours', () => {
    expect(s.revisions.sets.map((r) => `${r.id}:${r.name}`)).toEqual(['1:First Revision', '2:Blue Rev.', '3:Pink Rev.']);
    expect(s.revisions.sets[1].color).toBe('#CCFFFF');
    expect(s.revisions.active).toBeNull();
  });
  it('reads the title page', () => {
    expect(s.titlePage).toEqual({ title: 'THE LAST BOAT', credit: 'Written by', author: 'Odile Tern', source: '', draft: 'First draft, March 2026', contact: 'odile@example.test' });
  });
});

describe('Final Draft round trip', () => {
  it('writes an untouched file back with every paragraph and every other part exactly as it was', () => {
    const out = writeFdx(parseFdx(SRC));
    expect(paragraphs(out)).toEqual(paragraphs(SRC));
    for (const part of ['HeaderAndFooter', 'TitlePage', 'Revisions', 'SmartType', 'LockedPages', 'MadeUpFuturePart']) {
      const a = kid(parseXml(SRC), part)!, b = kid(parseXml(out), part)!;
      expect(out.slice(b.start, b.end), part).toBe(SRC.slice(a.start, a.end));
    }
    // And in the same order.
    expect(kids(parseXml(out)).map((k) => k.name)).toEqual(kids(parseXml(SRC)).map((k) => k.name));
  });

  it('loses nothing when it goes through storage first', () => {
    const stored = tidyScript(JSON.parse(JSON.stringify(parseFdx(SRC))));
    expect(writeFdx(stored)).toBe(writeFdx(parseFdx(SRC)));
  });

  it('loses nothing when every paragraph is rewritten by Scriptwright', () => {
    const first = parseFdx(SRC);
    const out = writeFdx(touched(first));
    expect(out).not.toContain('Courier Final Draft'); // really rewritten, not copied
    const again = parseFdx(out);
    expect(shape(again)).toEqual(shape(first));
    // A third pass changes nothing more.
    expect(writeFdx(touched(again))).toBe(out);
  });

  it('rewrites only the paragraph that was edited', () => {
    const s = parseFdx(SRC);
    const i = s.blocks.findIndex((b) => b.text === 'Of course.');
    const blocks = [...s.blocks];
    blocks[i] = editBlock(blocks[i], { text: 'Of course not.' });
    const out = writeFdx({ ...s, blocks });
    const a = paragraphs(SRC), b = paragraphs(out);
    expect(b.length).toBe(a.length);
    const changed = b.map((p, k) => (p === a[k] ? -1 : k)).filter((k) => k >= 0);
    expect(changed.length).toBe(1);
    expect(b[changed[0]]).toContain('<Text RevisionID="2">Of course not.</Text>');
  });

  it('keeps dual dialogue, numbers, notes and revision marks after an edit inside the dual', () => {
    const s = parseFdx(SRC);
    const i = s.blocks.findIndex((b) => b.text === 'Wait!');
    const blocks = [...s.blocks];
    blocks[i] = editBlock(blocks[i], { text: 'Wait for me!' });
    const again = parseFdx(writeFdx({ ...s, blocks }));
    const want = shape({ ...s, blocks });
    expect(shape(again)).toEqual(want);
    expect(again.blocks.filter((b) => b.dualGroup).length).toBe(5);
  });

  it('writes a script made in Scriptwright and reads it back the same', () => {
    const g = 'g';
    const blocks: Block[] = [
      makeBlock('scene', 'INT. KITCHEN - DAY', { sceneNumber: '4' }),
      makeBlock('action', 'A kettle **screams**. <Nobody> moves & "nothing" happens.'),
      makeBlock('note', 'Fix this beat.'),
      makeBlock('character', 'MAYA', { dualGroup: g, dualSide: 'L' }), makeBlock('dialogue', 'Mine.', { dualGroup: g, dualSide: 'L' }),
      makeBlock('character', 'JO', { dualGroup: g, dualSide: 'R' }), makeBlock('dialogue', 'Yours.', { dualGroup: g, dualSide: 'R', revisionSetId: '2' }),
      makeBlock('pageBreak'),
      makeBlock('scene', 'EXT. YARD - LATER'),
      makeBlock('shot', 'ANGLE ON THE GATE'),
      makeBlock('transition', 'FADE OUT.'),
    ];
    const s = newScript('Kettle', blocks);
    s.titlePage.author = 'Sam Reed';
    s.scenes[blocks[0].id] = { synopsis: 'The kettle.\nSecond line.', color: '#C2664A', rev: 1, updatedAt: '' };
    const again = parseFdx(writeFdx(s));
    expect(shape(again).blocks).toEqual(shape(s).blocks);
    expect(shape(again).scenes).toEqual([{ title: null, color: '#C2664A', synopsis: 'The kettle.\nSecond line.' }, null]);
    expect(again.titlePage).toMatchObject({ title: 'KETTLE', credit: 'Written by', author: 'Sam Reed' });
    // Revision colours made here travel with the file.
    expect(again.revisions.sets.map((r) => r.name)).toEqual(s.revisions.sets.map((r) => r.name));
    expect(again.revisions.sets[1]).toEqual({ id: '2', name: 'Pink', color: '#F2A7C3' });
  });
  it('a title page that stands before the script is written back, there', () => {
    const src = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <TitlePage>
    <Content>
      <Paragraph Alignment="Center"><Text>THE TITLE</Text></Paragraph>
      <Paragraph Alignment="Center"><Text>Ann Author</Text></Paragraph>
    </Content>
  </TitlePage>
  <Content>
    <Paragraph Type="Action"><Text>Hello.</Text></Paragraph>
  </Content>
</FinalDraft>
`;
    const out = writeFdx(parseFdx(src));
    expect(out).toContain('Ann Author');
    expect(out.match(/<TitlePage>/g)).toHaveLength(1);
    expect(out.indexOf('<TitlePage>')).toBeLessThan(out.indexOf('<Paragraph Type="Action">'));
  });
  it('asterisks that are not emphasis go out as plain text', () => {
    for (const t of ['What the f*** is this s***?', '2 * 3 * 4', 'a ** b ** c']) {
      const s = newScript('T', [makeBlock('action', t)]);
      const out = writeFdx(s);
      expect(out).toContain(`<Text>${t}</Text>`);
      expect(parseFdx(out).blocks[0].text).toBe(t);
    }
  });
});
