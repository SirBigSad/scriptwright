// Checks the script model, page counting and Fountain in node. Run: node tests/core.js
'use strict';
require('../src/core.js');
require('../src/fountain.js');
require('../src/sample.js');
require('../src/fdx.js');
require('../src/pdf.js');
require('../src/structure.js');
require('../src/ink.js');
const fs = require('fs');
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

console.log('Dual dialogue on the page');
const dualBl = [B('scene', 'INT. A - DAY'), B('character', 'PILOT'), B('dialogue', 'Five minutes, then I go without you!'), B('character', 'HELENA', { d: 1 }), B('dialogue', 'Then give me four.')];
L = C.paginate(dualBl);
const rows = L.pages[0].lines.filter(l => l.t === 'dual');
ok(rows.length >= 2 && rows[0].l.s === 'PILOT' && rows[0].r.s === 'HELENA', 'two speakers side by side');
ok(rows.every(r => (!r.l || r.l.s.length <= 28) && (!r.r || r.r.s.length <= 28)), 'columns stay narrow');

console.log('Final Draft');
const sp = C.newProject('x', F.parse(SW.SAMPLE).blocks); sp.tp = Object.assign(sp.tp, F.parse(SW.SAMPLE).tp);
sp.blocks[20].d = 1;
const fx = SW.FDX.write(sp), back2 = SW.FDX.parse(fx);
ok(/<DualDialogue>/.test(fx) && /Type="Scene Heading"/.test(fx), 'writes paragraphs and DualDialogue');
ok(JSON.stringify(back2.blocks.map(b => [b.t, b.x, !!b.d])) === JSON.stringify(sp.blocks.map(b => [b.t, b.x, !!b.d])), 'round trip keeps every block, notes and dual included');
ok(back2.tp.title === 'The Departure' && back2.tp.author === 'You' && back2.tp.draft === 'First draft', 'title page read back: ' + JSON.stringify(back2.tp));
const ext = '<?xml version="1.0"?><FinalDraft DocumentType="Script" Version="4"><Content><Paragraph Type="Scene Heading" Number="12A"><SceneProperties Length="1"/><Text>INT. A &amp; B</Text></Paragraph><Paragraph Type="Action"><Text Style="Bold">Hi </Text><Text>there</Text></Paragraph><Paragraph Type="Shot"><Text>close on her</Text></Paragraph></Content><PageLayout BottomMargin="72"><AutoCastList/></PageLayout><SmartType><Characters><Character>BOB</Character></Characters></SmartType></FinalDraft>';
const ep = SW.FDX.parse(ext);
ok(ep.blocks[0].x === 'INT. A & B' && ep.blocks[0].n === '12A' && ep.blocks[1].x === 'Hi there' && ep.blocks[2].t === 'scene', 'reads text runs, entities, numbers and shots');
const eout = SW.FDX.write(Object.assign(C.newProject('t'), { tp: {}, blocks: ep.blocks, fdxKeep: ep.keep, fdxAttrs: ep.attrs }));
ok(eout.includes('<Text Style="Bold">Hi </Text>') && eout.includes('<SceneProperties Length="1"/>'), 'untouched paragraphs go back out exactly');
ok(eout.includes('<SmartType><Characters><Character>BOB</Character></Characters></SmartType>') && eout.includes('Version="4"'), 'unknown parts of the file are kept');
const edited = ep.blocks.map(b => b.t === 'action' ? Object.assign({}, b, { x: 'Hello there' }) : b);
const eout2 = SW.FDX.write(Object.assign(C.newProject('t'), { tp: {}, blocks: edited }));
ok(eout2.includes('<Text>Hello there</Text>') && !eout2.includes('Hi </Text>'), 'an edited paragraph is written fresh');
let bad = false; try { SW.FDX.parse('<html></html>'); } catch (e) { bad = true; }
ok(bad, 'a file that is not Final Draft is refused');

console.log('PDF');
const fonts = { regular: fs.readFileSync(__dirname + '/../src/fonts/CourierPrime-Regular.ttf'), bold: fs.readFileSync(__dirname + '/../src/fonts/CourierPrime-Bold.ttf') };
const big = filler(24).concat([B('character', 'MAYA'), B('dialogue', longSpeech)], sp.blocks); for (let i = 0; i < 30; i++) big.push(B('scene', 'INT. ROOM ' + i), B('action', filler(1)[0].x + ' “Quotes” — and (brackets) \\ too.'), B('character', 'MAYA'), B('dialogue', longSpeech));
const pdf = SW.PDF.make(Object.assign({}, sp, { blocks: big }), { sceneNumbers: true, watermark: { text: 'For Alex', mode: 'diagonal' } }, fonts);
const txt = Buffer.from(pdf.bytes).toString('latin1');
ok(txt.startsWith('%PDF-1.4') && txt.trimEnd().endsWith('%%EOF'), 'a PDF file');
ok(pdf.pages === pdf.scriptPages + 1 && (txt.match(/\/Type \/Page /g) || []).length === pdf.pages, pdf.pages + ' pages, title page first');
const xref = +txt.match(/startxref\n(\d+)/)[1];
ok(txt.slice(xref, xref + 4) === 'xref', 'the cross-reference table is where the file says');
const offs = [...txt.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
ok(offs.length > 5 && offs.every((o, k) => txt.slice(o).startsWith((k + 1) + ' 0 obj')), 'every object is where the table says');
ok(txt.includes('(\\(MORE\\)) Tj') && txt.includes("(MAYA \\(CONT'D\\)) Tj"), '(MORE) and (CONT\'D) printed');
ok(txt.includes('\\223Quotes\\224') && txt.includes('\\227'), 'curly quotes and dashes in the font\'s own codes');
ok(txt.includes('/FontFile2') && txt.includes('/CourierPrime-Bold'), 'Courier Prime embedded');
fs.writeFileSync(__dirname + '/../tests/sample.pdf', pdf.bytes);

console.log('Repairs');
const t = C.tidy({ blocks: [{ t: 'nope', x: 5 }, null, { id: 'a', t: 'scene', x: 'INT', n: '4A', fr: '<P/>', fo: 'scene|INT' }, { id: 'a', t: 'character', x: 'B', d: 1 }] });
ok(t.blocks[1].n === '4A' && t.blocks[1].fr === '<P/>', 'tidy keeps locked numbers and Final Draft source');
ok(t.blocks.length === 3 && t.blocks[0].t === 'action' && t.blocks[2].id !== 'a' && t.blocks[2].d === 1, 'tidy repairs kinds, text and copied ids');
ok(C.tidy(null).blocks.length === 1, 'an empty project gets one block');
const j = C.fromJot('scene: exterior runway dawn');
ok(j[0].t === 'scene' && j[0].x === 'EXT. RUNWAY - DAWN', 'a jotted scene: ' + j[0].x);

console.log('Structure');
{
  const ST = SW.ST;
  const bl = [B('transition', 'FADE IN:'), B('section', 'Act One'), B('scene', 'INT. A - DAY'), B('synopsis', 'First.'), B('action', 'a'),
    B('scene', 'INT. B - DAY'), B('action', 'b'), B('section', 'Act Two'), B('scene', 'INT. C - DAY'), B('action', 'c')];
  const u = ST.units(bl);
  ok(u.map(x => x.kind).join(',') === 'pre,section,scene,scene,section,scene', 'units: ' + u.map(x => x.kind).join(','));
  const mv = ST.move(bl, 5, 2);
  const hs = mv.filter(b => b.t === 'scene').map(b => b.x);
  ok(hs.join('|') === 'INT. C - DAY|INT. A - DAY|INT. B - DAY', 'moving a scene takes its lines with it: ' + hs.join('|'));
  ok(mv.length === bl.length && mv[mv.findIndex(b => b.x === 'INT. C - DAY') + 1].x === 'c', 'nothing lost or split');
  ok(ST.move(bl, 2, 2) === bl && ST.move(bl, 2, 3) === bl, 'a move to the same place changes nothing');
  ok(ST.synopsis(bl, 2).x === 'First.' && ST.synopsis(bl, 5).x === '', 'synopsis read');
  const s2 = ST.setSynopsis(bl, 5, 'Second.');
  ok(s2[6].t === 'synopsis' && s2[6].x === 'Second.' && s2.length === bl.length + 1, 'synopsis added under the heading');
  ok(ST.setSynopsis(bl, 2, '').length === bl.length - 1, 'an empty synopsis is removed');
  const ad = ST.addScene(bl, 4, 'INT. D - NIGHT', 'Added.');
  ok(ad.blocks.filter(b => b.t === 'scene').length === 4 && ad.blocks.some(b => b.id === ad.id), 'a scene added');
  ok(ST.remove(bl, 3).filter(b => b.t === 'scene').length === 2 && !ST.remove(bl, 3).some(b => b.x === 'b'), 'a scene removed with its lines');
  ok(ST.remove(bl, 1).filter(b => b.t === 'scene').length === 3, 'removing an act heading keeps its scenes');
  const pr = C.newProject('s', bl); ST.tidy(pr);
  ST.ensurePlots(pr);
  ok(pr.plots.length === 3 && new Set(pr.plots.map(x => x.c)).size === 3, 'A, B and C stories in their own colours');
  ST.meta(pr, bl[2].id).pl.push(pr.plots[0].id);
  const rows = ST.scenes(pr, C.stats(bl));
  ok(rows.filter(r => r.kind === 'act').length === 2 && rows.filter(r => r.kind === 'scene').map(r => r.n).join() === '1,2,3', 'scene rows with acts and numbers');
  ok(rows.find(r => r.kind === 'scene').m.pl.length === 1 && rows[1].eighths, 'rows carry plotlines and length');
  Object.keys(ST.TEMPLATES).forEach(k => {
    const bt = ST.beatsFrom(k), sc = ST.scaffold(bt, []);
    ok(bt.length === ST.TEMPLATES[k].beats.length && sc.links.length === bt.length && bt.every(b => b.pos >= 0 && b.pos <= 1),
      ST.TEMPLATES[k].name + ': ' + bt.length + ' beats, a scene for each');
  });
  ok(ST.isEmpty([B('transition', 'FADE IN:'), B('scene', '')]) && !ST.isEmpty(bl), 'an empty script is known');
  const back = C.tidy(JSON.parse(JSON.stringify(pr)));
  ok(back.plots.length === 3 && back.sm[bl[2].id].pl.length === 1, 'structure survives a save and repair');
  const bad = ST.tidy({ sm: { x: null, y: { pl: 'no' } }, plots: [null], beats: 'no' });
  ok(!bad.sm.x && Array.isArray(bad.sm.y.pl) && bad.plots.length === 0 && Array.isArray(bad.beats), 'broken structure data repaired');
}

console.log('Ink');
{
  const I = SW.INK;
  const line = []; for (let k = 0; k <= 50; k++) line.push([k * 2, 100 + (k % 2) * 0.1]);
  ok(I.simplify(line, 0.5).length === 2, 'a straight stroke keeps its two ends');
  const wave = []; for (let k = 0; k <= 60; k++) wave.push([k * 3, 100 + Math.sin(k / 4) * 20]);
  const sw = I.simplify(wave, 0.5);
  ok(sw.length > 8 && sw.length < 60, 'a wavy stroke keeps its shape with fewer points (' + sw.length + ')');
  const st = I.make(wave, { a: 'b1', ai: 4, top: 80, fs: 16, w: 400, k: 'red', c: 'terra' });
  ok(st.a === 'b1' && st.ai === 4 && st.x === 0 && st.y === 1.25 && st.k === 'red' && st.c === 'terra', 'a stroke remembers its line, place and kind');
  const back = I.points(st, 80, 16, 400);
  ok(Math.abs(back[back.length - 1][0] - 180) < 0.2 && Math.abs(back[back.length - 1][1] - wave[60][1]) < 0.2, 'its points come back where they were');
  const moved = I.points(st, 180, 32, 400);
  ok(Math.abs(moved[0][1] - (180 + 1.25 * 32)) < 0.01 && Math.abs(moved[moved.length - 1][0] - 360) < 0.4, 'it moves with its line and grows with the text');
  ok(I.near(back, 90, wave[30][1] + 3, 5) && !I.near(back, 90, 200, 5), 'the eraser finds a stroke only near it');
  ok(/^M0 100(Q[\d. ]+)+L180 /.test(I.path(back)) && /l0\.1 0$/.test(I.path([[5, 5]])), 'smooth paths, and a dot');
  const bl = [B('scene', 'INT. A - DAY'), B('action', 'one'), B('scene', 'INT. B - DAY'), B('action', 'two')];
  const pj = C.newProject('i', bl);
  pj.ink = [Object.assign({}, st, { a: bl[1].id, ai: 1 }), Object.assign({}, st, { id: 'k2', a: 'gone', ai: 3 }), { a: 'x', x: 'no' }, null];
  pj.sm = { [bl[2].id]: { pl: [], shots: [], sk: [{ s: [{ c: 'ink', w: 5, p: [1, 2, 3, 4] }, { p: [] }] }, 'bad'] } };
  I.tidy(pj);
  ok(pj.ink.length === 2 && pj.sm[bl[2].id].sk.length === 1 && pj.sm[bl[2].id].sk[0].s.length === 1 && pj.sm[bl[2].id].sk[0].id, 'broken ink and doodles repaired');
  const pl = I.place(pj, bl);
  ok(pl[1][1] === 3 && pj.ink[1].a === bl[3].id, 'ink on a deleted line moves to the line that took its place');
  const rows = I.byScene(pj, bl);
  ok(rows.length === 2 && rows[0].ink === 1 && rows[1].ink === 1 && rows[1].sk === 1, 'ink and doodles counted per scene');
  ok(/<path d="M1 2l0.1 0|<path d="M1 2L3 4"/.test(I.sketchSVG(pj.sm[bl[2].id].sk[0])), 'a doodle draws as SVG');
  const kept = C.tidy(JSON.parse(JSON.stringify(pj)));
  ok(kept.ink.length === 2 && kept.sm[bl[2].id].sk.length === 1, 'ink and doodles survive a save and repair');
  const h = I.fromHand('int. diner - night\nRain.\n\nHELENA\n(quietly)\nWe go.\nOkay?\n\nMARC: Fine.\nscene: exterior runway dawn\nMARC (V.O.)\nLater.\n\nCUT TO:\nShe runs.');
  ok(h.map(b => b.t).join() === 'scene,action,character,paren,dialogue,dialogue,character,dialogue,scene,character,dialogue,transition,action', 'handwriting read as script: ' + h.map(b => b.t).join());
  ok(h[0].x === 'INT. DINER - NIGHT' && h[8].x === 'EXT. RUNWAY - DAWN' && h[9].x === 'MARC (V.O.)', 'headings and names in capitals');
  ok(I.fromHand('  \n\n').length === 0, 'nothing written, nothing added');
}

console.log(fails ? fails + ' FAILED' : 'All passed');
process.exit(fails ? 1 : 0);
