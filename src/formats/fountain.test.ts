import { describe, expect, it } from 'vitest';
import { parseFountain, writeFountain } from './fountain';
import { emptyTitlePage } from '../model/ast';

const SRC = `Title: The Last Boat
Credit: Written by
Author: Odile Tern
Draft date: March 2026
Contact:
    12 Quay Street
    odile@example.test

# Act One

EXT. FERRY TERMINAL - DUSK #1#

= Ines misses the last boat.

The last ferry pulls away. INES runs, *too late*.
She stops at the rail.

[[Check the real timetable.]]

INES
(to herself)
Of course.

INES
Wait!

DECKHAND ^
(waving)
Tomorrow, love!

!SHE LOOKS AT THE TICKET

> THE END <

CUT TO:

===

.HARBOUR CAFE #1A#

@McAVOY
Closed.

> FADE TO WHITE

/* an old idea
on two lines */
`;

const shape = (d: ReturnType<typeof parseFountain>) => d.blocks.map((b) => [b.type, b.text, b.sceneNumber ?? '', b.dualSide ?? '']);

describe('Fountain', () => {
  const doc = parseFountain(SRC);
  it('reads the title page', () => {
    expect(doc.titlePage).toEqual({ title: 'The Last Boat', credit: 'Written by', author: 'Odile Tern', draft: 'March 2026', contact: '12 Quay Street\nodile@example.test' });
  });
  it('reads every element', () => {
    expect(shape(doc)).toEqual([
      ['section', 'Act One', '', ''],
      ['scene', 'EXT. FERRY TERMINAL - DUSK', '1', ''],
      ['synopsis', 'Ines misses the last boat.', '', ''],
      ['action', 'The last ferry pulls away. INES runs, *too late*.\nShe stops at the rail.', '', ''],
      ['note', 'Check the real timetable.', '', ''],
      ['character', 'INES', '', ''], ['paren', '(to herself)', '', ''], ['dialogue', 'Of course.', '', ''],
      ['character', 'INES', '', 'L'], ['dialogue', 'Wait!', '', 'L'],
      ['character', 'DECKHAND', '', 'R'], ['paren', '(waving)', '', 'R'], ['dialogue', 'Tomorrow, love!', '', 'R'],
      ['action', 'SHE LOOKS AT THE TICKET', '', ''],
      ['action', '> THE END <', '', ''],
      ['transition', 'CUT TO:', '', ''],
      ['pageBreak', '', '', ''],
      ['scene', 'HARBOUR CAFE', '1A', ''],
      ['character', 'McAVOY', '', ''], ['dialogue', 'Closed.', '', ''],
      ['transition', 'FADE TO WHITE', '', ''],
      ['note', 'an old idea\non two lines', '', ''],
    ]);
    const dual = doc.blocks.filter((b) => b.dualGroup);
    expect(new Set(dual.map((b) => b.dualGroup)).size).toBe(1);
  });
  it('writes it back and reads the same script again', () => {
    const tp = { ...emptyTitlePage(''), credit: '', ...doc.titlePage };
    const out = writeFountain({ titlePage: tp, blocks: doc.blocks });
    const again = parseFountain(out);
    expect(shape(again)).toEqual(shape(doc));
    expect(again.titlePage).toEqual(doc.titlePage);
    // And writing that again gives the same text: it has settled.
    expect(writeFountain({ titlePage: { ...emptyTitlePage(''), credit: '', ...again.titlePage }, blocks: again.blocks })).toBe(out);
  });
});
