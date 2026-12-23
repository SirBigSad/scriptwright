// The copy to send out: production marks off, words untouched, and advice that is only given when it is true.
import { describe, expect, it } from 'vitest';
import { makeBlock as B, newScript } from '../model/ast';
import type { Script } from '../model/ast';
import { PROFILES } from '../model/formats';
import { paginate } from '../pagination/paginate';
import { checkFormat } from './check';
import { beforeSending, cleanCopy } from './submit';

function shot(): Script {
  const s = newScript('The Kettle', [
    B('scene', 'INT. KITCHEN - DAY', { sceneNumber: '12A' }), B('action', 'Rain.', { revisionSetId: 'blue' }), B('note', 'check this'),
    B('scene', 'EXT. ROAD - NIGHT', { omitted: true }), B('action', 'Cut from the film.'),
    B('scene', 'INT. HALL - NIGHT'), B('character', 'JO'), B('dialogue', 'Hello.'),
  ]);
  s.lockedPages = [null, s.blocks[5].id] as never;
  s.print = { header: '{title} {date}', contd: true } as Script['print'];
  s.titlePage.author = 'Sam Reed';
  return s;
}
const ids = (s: Script) => beforeSending(s, paginate(s.blocks, { format: s.format })).map((a) => a.id);

describe('a clean copy', () => {
  it('has no numbers, locks, marks, notes, CONTINUED or omitted scenes; the script itself is not touched', () => {
    const s = shot(), before = JSON.stringify(s), c = cleanCopy(s);
    expect(JSON.stringify(s)).toBe(before);
    expect(c.blocks.map((b) => b.text)).toEqual(['INT. KITCHEN - DAY', 'Rain.', 'INT. HALL - NIGHT', 'JO', 'Hello.']);
    expect(c.blocks.some((b) => b.sceneNumber || b.revisionSetId)).toBe(false);
    expect(c.lockedPages).toBeUndefined();
    expect(c.print).toEqual({ header: '{title} {date}' });
    expect(c.pins).toEqual([]);
  });
});
describe('before you send it', () => {
  it('says what is missing and what the clean copy leaves out, and nothing once it is right', () => {
    const s = shot();
    expect(ids(s)).toEqual(['contact', 'header', 'off']);
    const off = beforeSending(s, null).find((a) => a.id === 'off')!;
    expect(off.what).toContain('the locked scene numbers, the locked pages, the revision marks, the omitted scenes and CONTINUED');
    const c = cleanCopy(s);
    c.titlePage = { ...c.titlePage, contact: 'sam@example.com' };
    c.print = undefined;
    expect(ids(c)).toEqual([]);
  });
  it('a play is asked for its cast page, a long script is told so with the usual length', () => {
    const s: Script = { ...newScript('X', [B('character', 'JO'), B('dialogue', 'Hi.')]), format: 'stage' };
    expect(ids(s)).toContain('front');
    const long = { ...s, blocks: Array.from({ length: 150 }, (_, k) => [B('scene', ''), B('action', `${k}\n`.repeat(56).trim())]).flat() };
    expect(beforeSending(long, paginate(long.blocks, { format: 'stage' })).find((a) => a.id === 'long')!.what).toContain(PROFILES.stage.length.say);
  });
});
describe('the check, format by format', () => {
  const vague = (t: string, id: 'radio' | 'screenplay' = 'radio') => checkFormat([B('scene', ''), B('shot', t), B('character', 'JO'), B('dialogue', 'Hi.')], PROFILES[id]).some((i) => i.kind === 'vague');
  it('a radio sound that names nothing is pointed out, and a real one never is', () => {
    for (const t of ['SOUND: NOISE.', 'SOUND: KITCHEN NOISES', 'SOUND: VARIOUS SOUND EFFECTS.', 'SFX: AMBIENCE']) expect(vague(t), t).toBe(true);
    for (const t of ['SOUND: A KETTLE BOILS DRY.', 'SOUND: THE NOISE OF A SAW, NEXT DOOR.', 'ATMOS: A WARD AT NIGHT.', 'MUSIC: ONE NOTE ON A CELLO.', 'SOUND: STREET, EARLY.']) expect(vague(t), t).toBe(false);
    expect(vague('NOISE', 'screenplay')).toBe(false);
  });
  it('in a play a speech may go on after a stage direction; in a screenplay it may not', () => {
    const b = [B('character', 'JO'), B('dialogue', 'One.'), B('action', 'He sits.'), B('dialogue', 'Two.')];
    const wrong = (id: 'stage' | 'screenplay') => checkFormat(b, PROFILES[id]).some((i) => i.kind === 'speech');
    expect(wrong('stage')).toBe(false);
    expect(wrong('screenplay')).toBe(true);
    expect(checkFormat([B('scene', ''), B('action', 'x'), B('dialogue', 'Who?')], PROFILES.stage).some((i) => i.kind === 'speech')).toBe(true);
  });
});
