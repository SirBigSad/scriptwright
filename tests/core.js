// Checks the script model, page counting and Fountain in node. Run: node tests/core.js
'use strict';
require('../src/core.js');
require('../src/fountain.js');
require('../src/sample.js');
const C = SW.C, F = SW.F;
let fails = 0;
function ok(c, what) { if (c) console.log('  ok   ' + what); else { fails++; console.log('  FAIL ' + what); } }
const B = (t, x, e) => C.block(t, x, e);

console.log('Elements');
ok(C.tab('action', true).set === 'character', 'Tab: action to character');
ok(C.tab('character', true).set === 'transition', 'Tab: empty name to transition');
ok(C.tab('character', false).add === 'paren', 'Tab after a name adds a parenthetical');
ok(C.cycle('scene', 1) === 'action' && C.cycle('scene', -1) === 'transition', 'the ring of elements');
ok(C.name('Maya (V.O.) ^') === 'MAYA' && C.name("marc (cont'd)") === 'MARC', 'plain names');

console.log('Sample and Fountain');
const r = F.parse(SW.SAMPLE);
ok(r.tp.title === 'The Departure', 'title page read');
ok(r.blocks.filter(b => b.t === 'scene').length === 3, 'three scenes');
ok(r.blocks.some(b => b.t === 'note'), 'notes kept');
const p = C.newProject('x', r.blocks); p.tp = Object.assign(p.tp, r.tp);
const r2 = F.parse(F.write(p));
ok(JSON.stringify(r2.blocks.map(b => [b.t, b.x, !!b.d])) === JSON.stringify(r.blocks.map(b => [b.t, b.x, !!b.d])), 'Fountain round trip keeps every block');
const odd = F.parse('Title: T\n\n# Act One\n\n= The setup\n\n.FLASHBACK\n\n@McCLANE\nYippee.\n\nBRICK ^\nHello.\n\n> THE END <\n\n/* cut this */\n\n!SHOUTING IN CAPS\n\n>SMASH TO:\n');
ok(odd.blocks.map(b => b.t).join(',') === 'section,synopsis,scene,character,dialogue,character,dialogue,action,note,action,transition', 'sections, synopses, forced elements, boneyard: ' + odd.blocks.map(b => b.t).join(','));
ok(odd.blocks[5].d === 1, 'dual caret read');
const back = F.parse(F.write(Object.assign(C.newProject('t'), { blocks: odd.blocks })));
ok(JSON.stringify(back.blocks.map(b => [b.t, b.x])) === JSON.stringify(odd.blocks.map(b => [b.t, b.x])), 'forced elements survive writing and reading again');

console.log('Pages');
// Exactly fill a page with action, then a heading: it must go to the next page.
const filler = n => { const out = []; for (let i = 0; i < n; i++) out.push(B('action', 'Line ' + i + '.')); return out; };
let L = C.paginate(filler(26).concat([B('scene', 'INT. X - DAY'), B('action', 'A.\nB.\nC.')]));
// 26 actions = 26 lines + 25 blanks = 51; heading needs 1 blank + 1 line + 1 blank + 2 lines = 5 > 3 left.
ok(L.start[26] === 2, 'a heading never ends a page (keeps two lines of what follows)');
L = C.paginate(filler(27).concat([B('character', 'MAYA'), B('dialogue', 'Hi.')]));
ok(L.start[27] === 2 && L.start[28] === 2, 'a short speech that will not fit moves whole');
const longSpeech = Array.from({ length: 12 }, (_, i) => 'Sentence number ' + i + ' goes here.').join(' ');
L = C.paginate(filler(24).concat([B('character', 'MAYA'), B('dialogue', longSpeech)]));
const p1 = L.pages[0].lines, p2 = L.pages[1].lines;
ok(p1[p1.length - 1].t === 'more' && p1[p1.length - 1].s === '(MORE)', '(MORE) at the foot of the page');
ok(p2[0].s === "MAYA (CONT'D)", "NAME (CONT'D) at the top of the next");
ok(/[.?!]$/.test(p1[p1.length - 2].s), 'the speech breaks at a sentence end');
ok(p1.length <= 54 && L.pages.every(pg => pg.lines.length <= 54), 'no page over 54 lines');
L = C.paginate(filler(200), { size: 'a4' });
ok(L.pages.every(pg => pg.lines.length <= 58) && L.pages[0].lines.length > 54, 'A4 pages hold 58 lines');
const cont = C.contd([B('scene', 'INT. A'), B('character', 'MAYA'), B('dialogue', 'Hi.'), B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Hello?'), B('scene', 'INT. B'), B('character', 'MAYA')]);
ok(cont[4] && !cont[1] && !cont[7], "(CONT'D) only within a scene, after the same speaker");
ok(C.eighths(54) === '1' && C.eighths(20) === '3/8' && C.eighths(74) === '1 3/8', 'eighths of a page');
const st = C.stats(r.blocks);
ok(st.pages === 1 && st.scenes.length === 3 && st.words > 100, 'sample stats: ' + st.pages + ' page, ' + st.words + ' words');

console.log('Repairs');
const t = C.tidy({ blocks: [{ t: 'nope', x: 5 }, null, { id: 'a', t: 'scene', x: 'INT' }, { id: 'a', t: 'character', x: 'B', d: 1 }] });
ok(t.blocks.length === 3 && t.blocks[0].t === 'action' && t.blocks[2].id !== 'a' && t.blocks[2].d === 1, 'tidy repairs kinds, text and copied ids');
ok(C.tidy(null).blocks.length === 1, 'an empty project gets one block');
const j = C.fromJot('scene: exterior runway dawn');
ok(j[0].t === 'scene' && j[0].x === 'EXT. RUNWAY - DAWN', 'a jotted scene: ' + j[0].x);

console.log(fails ? fails + ' FAILED' : 'All passed');
process.exit(fails ? 1 : 0);
