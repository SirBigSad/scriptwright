import { describe, expect, it } from 'vitest';
import { makeBlock } from '../model/ast';
import type { Block } from '../model/ast';
import { parseFountain } from '../formats/fountain';
import { newScript } from '../model/ast';
import { tidyScript } from '../model/tidy';
import { eraseAt, isEraser, mayDraw, outline, pressureOf, simplify, toSvg } from '../spen/ink';
import { clock, inWords, runtime } from './timing';
import { dayPart, nearlySame, radar } from './continuity';
import { cast, cues, defaultVoice, voiceFor } from './tableread';
import { dictate } from './dictation';
import { addEpisode, board, ledger, moveEpisode, newShow, nextCode, saveEntry, searchEpisodes, setEpisode } from './shows';

const B = makeBlock;
const script = (t: string): Block[] => parseFountain(t).blocks;

describe('ink', () => {
  it('only the pen draws once a pen has been seen (palm rejection)', () => {
    expect(mayDraw('touch', false)).toBe(true);
    expect(mayDraw('mouse', false)).toBe(true);
    expect(mayDraw('touch', true)).toBe(false);
    expect(mayDraw('pen', true)).toBe(true);
  });
  it('reads pressure and tilt from a pen, and a steady half from a finger', () => {
    expect(pressureOf({ pointerType: 'touch', pressure: 1 })).toBe(0.5);
    const upright = pressureOf({ pointerType: 'pen', pressure: 0.4, tiltX: 0, tiltY: 0 });
    const leaning = pressureOf({ pointerType: 'pen', pressure: 0.4, tiltX: 60, tiltY: 0 });
    expect(upright).toBeCloseTo(0.4);
    expect(leaning).toBeGreaterThan(upright);
    expect(pressureOf({ pointerType: 'pen', pressure: 1, tiltX: 90, tiltY: 90 })).toBe(1);
  });
  it('knows the eraser end and the side button', () => {
    expect(isEraser({ pointerType: 'pen', button: 5, buttons: 32 })).toBe(true);
    expect(isEraser({ pointerType: 'pen', button: 0, buttons: 1 })).toBe(false);
    expect(isEraser({ pointerType: 'touch', button: 5, buttons: 32 })).toBe(false);
    // The pen's side button, as a browser reports it: button 2 as it goes down, bit 2 while it is held.
    expect(isEraser({ pointerType: 'pen', button: 2, buttons: 2 })).toBe(true);
    expect(isEraser({ pointerType: 'pen', button: -1, buttons: 3 })).toBe(true);
    // A mouse's right button is not a pen's: it does not rub out.
    expect(isEraser({ pointerType: 'mouse', button: 2, buttons: 2 })).toBe(false);
  });
  it('drops points that add nothing to a line and keeps the corners', () => {
    const line: number[] = [];
    for (let x = 0; x <= 100; x++) line.push(x, 0, 0.5);
    expect(simplify(line)).toEqual([0, 0, 0.5, 100, 0, 0.5]);
    const corner = [0, 0, 0.5, 50, 0, 0.5, 50, 50, 0.5];
    expect(simplify(corner)).toEqual(corner);
    // A change of pressure along a straight line is kept too.
    expect(simplify([0, 0, 0.1, 50, 0, 1, 100, 0, 0.1]).length).toBe(9);
  });
  it('draws a stroke as an outline that is wider where the pen pressed', () => {
    const d = outline({ color: 'ink', size: 4, pts: [0, 10, 0.1, 50, 10, 1, 100, 10, 0.1] });
    expect(d.startsWith('M') && d.endsWith('Z')).toBe(true);
    const ys = [...d.matchAll(/L?(-?[\d.]+) (-?[\d.]+)/g)].map((m) => +m[2]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(5);     // the middle is thick
    expect(outline({ color: 'ink', size: 4, pts: [5, 5, 0.5] })).toMatch(/^M.*a.*Z$/);   // a tap is a dot
    expect(outline({ color: 'ink', size: 4, pts: [] })).toBe('');
  });
  it('rubs out the strokes the eraser passes over and no others', () => {
    const a = { color: 'ink', size: 2, pts: [0, 0, 0.5, 100, 0, 0.5] }, b = { color: 'ink', size: 2, pts: [0, 50, 0.5, 100, 50, 0.5] };
    expect(eraseAt([a, b], 50, 2, 4)).toEqual([b]);
    const same = [a, b];
    expect(eraseAt(same, 50, 25, 4)).toBe(same);
  });
  it('makes a picture of a sketch', () => {
    const svg = toSvg({ w: 80, h: 60, strokes: [{ color: 'ink', size: 2, pts: [1, 1, 0.5, 9, 9, 0.5] }, { color: '#C2664A', size: 2, pts: [3, 3, 0.5] }] });
    expect(svg).toContain('viewBox="0 0 80 60"');
    expect(svg.match(/<path/g)!.length).toBe(2);
    expect(svg).toContain('fill="#1E1B18"');
  });
  it('a sketch from a file or from sync cannot carry markup into the page', () => {
    const bad = { w: '1"><script>' as unknown as number, h: 60, strokes: [{ color: '"/><img src=x onerror=alert(1)>', size: 2, pts: [1, 1, 0.5, 9, 9, 0.5] }] };
    const svg = toSvg(bad);
    expect(svg).not.toMatch(/<img|<script|onerror/);
    expect(svg).toContain('viewBox="0 0 1 60"');
    expect(svg).toContain('fill="#1E1B18"'); // an odd colour is drawn in ink
  });
});

const TALKY = 'INT. KITCHEN - DAY\n\nMAYA\n' + 'word '.repeat(165) + '\n';
const BUSY = 'EXT. DOCK - NIGHT\n\n' + 'word '.repeat(100) + '\n';

describe('running time', () => {
  it('counts talk faster than action', () => {
    const talk = runtime(script(TALKY)), act = runtime(script(BUSY));
    expect(talk.total).toBeGreaterThan(55); expect(talk.total).toBeLessThan(66);
    expect(act.total).toBeGreaterThan(44);
    expect(talk.talkShare).toBeGreaterThan(0.9);
    expect(act.talkShare).toBe(0);
  });
  it('adds up scenes and acts, and leaves omitted scenes out', () => {
    const blocks = [B('section', 'Act One'), ...script(TALKY), B('section', 'Act Two'), ...script(BUSY), ...script(BUSY)];
    const r = runtime(blocks);
    expect(r.scenes.length).toBe(3);
    expect(r.acts.map((a) => [a.title, a.scenes])).toEqual([['Act One', 1], ['Act Two', 2]]);
    expect(r.acts[0].seconds + r.acts[1].seconds).toBeCloseTo(r.total);
    const last = blocks.findLastIndex((b) => b.type === 'scene');
    const cut = blocks.map((b, i) => (i === last ? { ...b, omitted: true } : b));
    expect(runtime(cut).total).toBeCloseTo(r.total - r.scenes[2].seconds);
  });
  it('writes times as a clock and in words', () => {
    expect([clock(5), clock(65), clock(3725)]).toEqual(['0:05', '1:05', '1:02:05']);
    expect([inWords(1), inWords(42), inWords(60), inWords(5400), inWords(3600)]).toEqual(['1 second', '42 seconds', '1 minute', '1 hour 30 minutes', '1 hour']);
  });
});

describe('continuity radar', () => {
  const S = script([
    'INT. HARBOUR OFFICE - MORNING', '', 'INES counts tickets. A brass lighter sits on the desk.', '', '[[#lighter on the desk]]', '', 'INES', 'Nine.', '', 'JON', 'Ten.', '',
    'EXT. PIER - NIGHT', '', 'Rain.', '', 'INES', 'Where is it?', '', 'JOHN', 'Gone.', '', 'JOHN', 'All of it.', '', '[[#ticket found]]', '',
    'INT. HARBOR OFFICE - DAY', '', 'INES', 'Here.', '', '[[The #lighter again.]]', '',
    'INT. CAFE', '', 'Empty.', '',
  ].join('\n'));
  const r = radar(S);
  it('finds who first speaks where, and whether the action names them', () => {
    expect(r.firsts.map((f) => [f.name, f.n, f.lines, f.introduced])).toEqual([['INES', '1', 3, true], ['JON', '1', 1, false], ['JOHN', '2', 2, false]]);
  });
  it('follows tags from set-up to callback', () => {
    expect(r.tags.map((t) => [t.tag, t.uses.map((u) => u.n)])).toEqual([['lighter', ['1', '3']], ['ticket', ['2']]]);
  });
  it('counts the days from the headings', () => {
    expect(r.days.map((d) => [d.n, d.day, d.newDay])).toEqual([['1', 1, false], ['2', 1, false], ['3', 2, true], ['4', 2, false]]);
    expect(r.storyDays).toBe(2);
    expect([dayPart('NIGHT'), dayPart('LATER'), dayPart('early morning')]).toEqual([5, -1, 1]);
  });
  it('points at what may not add up', () => {
    const kinds = r.warnings.map((w) => w.kind).sort();
    expect(kinds).toEqual(['intro', 'name', 'place', 'tag', 'time']);
    expect(r.warnings.find((w) => w.kind === 'name')!.text).toContain('JON and JOHN');
    expect(r.warnings.find((w) => w.kind === 'tag')!.text).toContain('#ticket');
    expect(r.warnings.find((w) => w.kind === 'place')!.text).toContain('HARBOR OFFICE');
    expect(r.warnings.find((w) => w.kind === 'time')!.text).toContain('Scene 4');
    expect(r.warnings.find((w) => w.kind === 'intro')!.text).toContain('JOHN');
  });
  it('tells near-twins from different names', () => {
    expect([nearlySame('JON', 'JOHN'), nearlySame('MARA', 'MARIA'), nearlySame('MAYA', 'MAYA'), nearlySame('INES', 'OMAR'), nearlySame('BRAIN', 'BRIAN'), nearlySame('AL', 'ALI'), nearlySame('ROOM 1', 'ROOM 2'), nearlySame('COP 9', 'COP 10')])
      .toEqual([true, true, false, false, true, false, false, false]);
  });
  it('is quiet about a clean script', () => {
    expect(radar(script('INT. ROOM - DAY\n\nMAYA waits.\n\nMAYA\nHello.\n\nMAYA\nAnyone?\n')).warnings).toEqual([]);
  });
});

describe('table read', () => {
  const S = script('INT. KITCHEN - NIGHT\n\nMAYA pours *tea*.\n\nMAYA (V.O.)\n(softly)\nYou came back. (beat) Again.\n\nOMAR\nI did.\n\nMAYA ^\nNo!\n\nCUT TO:\n\n[[a note]]\n');
  it('reads headings and action as the narrator and speeches as their speaker', () => {
    expect(cues(S).map((c) => [c.who, c.text])).toEqual([
      ['', 'Interior. Kitchen. Night'], ['', 'MAYA pours tea.'], ['MAYA', 'You came back. Again.'], ['OMAR', 'I did.'], ['MAYA', 'No!'], ['', 'CUT TO.'],
    ]);
  });
  it('can leave out headings and action, and start in the middle of a speech', () => {
    expect(cues(S, 0, S.length, { headings: false, action: false }).map((c) => c.who)).toEqual(['MAYA', 'OMAR', 'MAYA']);
    const i = S.findIndex((b) => b.type === 'dialogue');
    expect(cues(S, i, i + 1)).toMatchObject([{ who: 'MAYA', blockId: S[i].id }]);
  });
  it('gives every character the same voice each time, apart from the narrator', () => {
    const av = ['Narrator', 'Ada', 'Ben', 'Cy'];
    expect(defaultVoice('MAYA', av)).toEqual(defaultVoice('MAYA', av));
    expect(defaultVoice('', av)).toEqual({ voice: 'Narrator', pitch: 1, rate: 1 });
    expect(defaultVoice('MAYA', av).voice).not.toBe('Narrator');
    const many = ['MAYA', 'OMAR', 'INES', 'JON', 'KIT', 'LEE'].map((n) => defaultVoice(n, av));
    expect(new Set(many.map((v) => `${v.voice}/${v.pitch}`)).size).toBeGreaterThan(3);
    expect(many.every((v) => v.pitch >= 0.75 && v.pitch <= 1.35)).toBe(true);
    expect(voiceFor('MAYA', { MAYA: { voice: 'Gone', pitch: 1.2, rate: 0.9 } }, av)).toMatchObject({ pitch: 1.2, rate: 0.9, voice: defaultVoice('MAYA', av).voice });
    expect(defaultVoice('MAYA', [])).toMatchObject({ voice: undefined });
  });
  it('lists the cast by how much they speak', () => {
    expect(cast(S)).toEqual([{ name: 'MAYA', lines: 2 }, { name: 'OMAR', lines: 1 }]);
  });
});

describe('dictation', () => {
  it('turns spoken commands into script lines', () => {
    expect(dictate('scene heading interior kitchen night. action she pours the tea. character maya. you came back. new line. character omar, parenthetical quietly, i did')).toEqual([
      { type: 'scene', text: 'INT. KITCHEN - NIGHT' }, { type: 'action', text: 'She pours the tea.' }, { type: 'character', text: 'MAYA' }, { type: 'dialogue', text: 'You came back.' },
      { type: 'character', text: 'OMAR' }, { type: 'paren', text: 'quietly' }, { type: 'dialogue', text: 'I did' },
    ]);
  });
  it('carries on from the element the caret is in', () => {
    expect(dictate('where have you been', 'character')).toEqual([{ type: 'dialogue', text: 'Where have you been' }]);
    expect(dictate('the door opens', 'action')).toEqual([{ type: 'action', text: 'The door opens' }]);
    expect(dictate('   ')).toEqual([]);
  });
  it('writes spoken punctuation and headings with a dash', () => {
    expect(dictate('action wait comma is that you question mark')).toEqual([{ type: 'action', text: 'Wait, is that you?' }]);
    expect(dictate('new scene exterior the long pier dash dawn')).toEqual([{ type: 'scene', text: 'EXT. THE LONG PIER - DAWN' }]);
    expect(dictate('transition cut to')).toEqual([{ type: 'transition', text: 'CUT TO:' }]);
  });
  it('does not take an ordinary word for a command', () => {
    expect(dictate('action the action hero plays a character in a note')).toEqual([{ type: 'action', text: 'The action hero plays a character in a note' }]);
  });
});

describe('series', () => {
  const ep = (id: string, code: string, title: string, text: string) => ({ scriptId: id, code, title, blocks: script(text) });
  const eps = [
    ep('a', '101', 'Pilot', 'INT. HARBOUR OFFICE - DAY\n\nINES counts.\n\nINES\nNine tickets.\n\nOMAR\nTen.\n'),
    ep('b', '102', 'Tide', 'INT. HARBOUR OFFICE - NIGHT\n\nINES\nThe Tickets are gone.\n\nEXT. PIER - DAY\n\nRain.\n'),
  ];
  it('numbers episodes on from the last one', () => {
    expect([nextCode([]), nextCode([{ scriptId: 'x', code: '101', status: 'idea' }]), nextCode([{ scriptId: 'x', code: 'S1E09', status: 'idea' }]), nextCode([{ scriptId: 'x', code: 'Pilot', status: 'idea' }])])
      .toEqual(['101', '102', 'S1E10', '2']);
  });
  it('keeps episodes in order with a status board', () => {
    let s = addEpisode(addEpisode(newShow('Harbour'), 'a'), 'b');
    expect(addEpisode(s, 'a')).toBe(s);
    s = setEpisode(s, 'b', { status: 'draft' });
    expect(board(s).filter((c) => c.episodes.length).map((c) => [c.name, c.episodes.map((e) => e.code)])).toEqual([['Idea', ['101']], ['Draft', ['102']]]);
    expect(moveEpisode(s, 'b', -1).episodes.map((e) => e.scriptId)).toEqual(['b', 'a']);
    expect(moveEpisode(s, 'b', 1)).toBe(s);
    expect(s.rev).toBe(4);
  });
  it('keeps a bible', () => {
    let s = saveEntry(newShow('Harbour'), { kind: 'character', name: ' Ines ', text: 'Runs the office.' });
    s = saveEntry(s, { id: s.bible[0].id, kind: 'character', name: 'Ines', text: 'Runs the ticket office.' });
    expect(s.bible).toMatchObject([{ name: 'Ines', text: 'Runs the ticket office.', rev: 2 }]);
  });
  it('lists who and where across the episodes', () => {
    const l = ledger(eps);
    expect(l.characters.map((c) => [c.name, c.in.map((i) => i.code), c.total])).toEqual([['INES', ['101', '102'], 2], ['OMAR', ['101'], 1]]);
    expect(l.locations.map((c) => [c.name, c.in.length])).toEqual([['HARBOUR OFFICE', 2], ['PIER', 1]]);
  });
  it('searches every episode at once', () => {
    const hits = searchEpisodes(eps, 'tickets');
    expect(hits.map((h) => [h.code, h.sceneN, h.type, h.match])).toEqual([['101', '1', 'dialogue', 'tickets'], ['102', '1', 'dialogue', 'Tickets']]);
    expect(hits[1].before + hits[1].match + hits[1].after).toBe('The Tickets are gone.');
    expect(searchEpisodes(eps, 't')).toEqual([]);
  });
});

describe('old saves and the new fields', () => {
  it('opens a script saved before shots, ink and voices existed', () => {
    const old = JSON.parse(JSON.stringify(newScript('Old', [B('scene', 'INT. A - DAY')]))) as Record<string, unknown>;
    delete old.pins; delete old.voices;
    const s = tidyScript(old);
    expect(s.pins).toEqual([]);
    expect(s.voices).toEqual({});
  });
  it('keeps shots, timings, voices and ink, and drops ink whose line is gone', () => {
    const head = B('scene', 'INT. A - DAY'), line = B('action', 'A line.');
    const s = newScript('New', [head, line]);
    s.scenes[head.id] = { rev: 1, updatedAt: 't', timed: 42, shots: [{ id: 's1', framing: 'Wide', movement: '', lens: '24mm', note: '', sketchId: 'k1' }] };
    s.pins = [{ id: 'p1', blockId: line.id, sketchId: 'k2', rev: 1, updatedAt: 't' }, { id: 'p2', blockId: 'gone', sketchId: 'k3', rev: 1, updatedAt: 't' }];
    s.voices = { MAYA: { voice: 'Ada', pitch: 1.2, rate: 0.9 }, BAD: { pitch: 9, rate: -1 } };
    const t = tidyScript(JSON.parse(JSON.stringify(s)));
    expect(t.scenes[head.id]).toMatchObject({ timed: 42, shots: [{ id: 's1', framing: 'Wide', lens: '24mm', sketchId: 'k1' }] });
    expect(t.pins.map((p) => p.id)).toEqual(['p1']);
    expect(t.voices).toEqual({ MAYA: { voice: 'Ada', pitch: 1.2, rate: 0.9 }, BAD: { pitch: 1, rate: 1 } });
  });
});
