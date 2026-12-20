import { describe, expect, it } from 'vitest';
import { makeBlock as B } from '../model/ast';
import type { Block } from '../model/ast';
import { addScene, addSection, moveUnit, nudgeUnit, removeUnit, renameUnit, replaceScene, sceneBlocks, setOmitted, units } from './structure';
import { TEMPLATES, beatsFrom, isEmptyScript, scaffold } from './templates';
import { paginate } from '../pagination/paginate';

const script = (): Block[] => [
  B('action', 'FADE IN:'),
  B('section', 'Act One'),
  B('scene', 'INT. A - DAY'), B('action', 'In A.'),
  B('scene', 'INT. B - DAY'), B('character', 'MAYA'), B('dialogue', 'In B.'),
  B('section', 'Act Two'),
  B('scene', 'INT. C - DAY'), B('action', 'In C.'),
];
const text = (bs: Block[]) => bs.map((b) => b.text).join(' / ');
const id = (bs: Block[], head: string) => bs.find((b) => b.text === head)!.id;

describe('structure', () => {
  it('sees the script as acts and scenes', () => {
    expect(units(script()).map((u) => `${u.kind}:${u.to - u.from}`)).toEqual(['pre:1', 'section:1', 'scene:2', 'scene:3', 'section:1', 'scene:2']);
  });
  it('moves a scene with everything in it, and nothing else', () => {
    const s = script();
    const moved = moveUnit(s, id(s, 'INT. C - DAY'), id(s, 'INT. A - DAY'));
    expect(text(moved)).toBe('FADE IN: / Act One / INT. C - DAY / In C. / INT. A - DAY / In A. / INT. B - DAY / MAYA / In B. / Act Two');
    expect(new Set(moved)).toEqual(new Set(s)); // the very same blocks, only in another order
    const toEnd = moveUnit(s, id(s, 'INT. A - DAY'), null);
    expect(text(toEnd).endsWith('INT. C - DAY / In C. / INT. A - DAY / In A.')).toBe(true);
    expect(moveUnit(s, id(s, 'INT. A - DAY'), id(s, 'INT. B - DAY'))).toBe(s); // already there
  });
  it('nudges a scene up and down, past act lines', () => {
    const s = script();
    const down = nudgeUnit(s, id(s, 'INT. B - DAY'), 1);
    expect(text(down)).toContain('Act Two / INT. B - DAY / MAYA / In B. / INT. C - DAY');
    expect(text(nudgeUnit(down, id(s, 'INT. B - DAY'), -1))).toBe(text(s));
    expect(nudgeUnit(s, id(s, 'INT. C - DAY'), 1)).toBe(s);
  });
  it('adds, renames and removes scenes and acts', () => {
    const s = script();
    const a = addScene(s, id(s, 'INT. A - DAY'), 'EXT. NEW - NIGHT');
    expect(text(a.blocks)).toContain('In A. / EXT. NEW - NIGHT /  / INT. B - DAY');
    const r = renameUnit(a.blocks, a.scene.id, 'EXT. RENAMED - NIGHT');
    expect(r.find((b) => b.id === a.scene.id)!.text).toBe('EXT. RENAMED - NIGHT');
    expect(text(removeUnit(r, a.scene.id))).toBe(text(s));
    expect(text(removeUnit(s, id(s, 'Act Two')))).toContain('In B. / INT. C - DAY');
    expect(text(addSection(s, id(s, 'INT. B - DAY'), 'Midpoint').blocks)).toContain('In A. / Midpoint / INT. B - DAY');
    expect(removeUnit([B('scene', 'ONLY')], 'x').length).toBe(1);
  });
  it('swaps a scene for another version and omits one', () => {
    const s = script();
    const b = id(s, 'INT. B - DAY');
    expect(sceneBlocks(s, b).map((x) => x.text)).toEqual(['INT. B - DAY', 'MAYA', 'In B.']);
    const swapped = replaceScene(s, b, [s[4], B('action', 'Another way.')]);
    expect(text(swapped)).toContain('INT. B - DAY / Another way. / Act Two');
    const om = setOmitted(s, b, true);
    const rows = paginate(om).pages[0].rows.filter((r) => r.kind !== 'blank').map((r) => r.text);
    expect(rows).toEqual(['FADE IN:', 'INT. A - DAY', 'In A.', 'OMITTED', 'INT. C - DAY', 'In C.']);
    expect(setOmitted(om, b, false).find((x) => x.id === b)!.omitted).toBeUndefined();
  });
});

describe('story templates', () => {
  it('has the four templates with their beats in order', () => {
    expect(TEMPLATES.map((t) => `${t.name}:${t.beats.length}`)).toEqual(['Save the Cat:15', 'Story Circle:8', 'Classic 3-Act:8', 'Half-Hour Comedy:7']);
    for (const t of TEMPLATES) {
      const at = t.beats.map((b) => b.at);
      expect([...at].sort((x, y) => x - y)).toEqual(at);
      expect(beatsFrom(t).every((b) => b.title && b.text && b.color)).toBe(true);
    }
  });
  it('lays out acts for an empty script', () => {
    expect(isEmptyScript([B('scene', '')])).toBe(true);
    expect(isEmptyScript(script())).toBe(false);
    const half = TEMPLATES[3];
    expect(scaffold(half).filter((b) => b.type === 'section').map((b) => b.text)).toEqual(['Cold Open', 'Act One', 'Act Two', 'Act Three', 'Tag']);
    expect(scaffold(TEMPLATES[1]).map((b) => b.type)).toEqual(['scene', 'action']);
  });
});
