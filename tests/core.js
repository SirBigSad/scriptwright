// Checks the script model, page counting and Fountain in node. Run: node tests/core.js
'use strict';
require('../src/core.js');
require('../src/fountain.js');
require('../src/sample.js');
require('../src/fdx.js');
require('../src/pdf.js');
require('../src/structure.js');
require('../src/ink.js');
require('../src/prod.js');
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

console.log('Production');
{
  const PR = SW.PR;
  const mkS = () => { const bl = []; for (let s = 0; s < 6; s++) { bl.push(B('scene', 'INT. ROOM ' + s + ' - DAY')); bl.push(B('action', 'Line ' + s + ' of action.')); bl.push(B('character', 'ANA')); bl.push(B('dialogue', 'Words ' + s + '.')); } return bl; };
  // Revisions.
  let bl = mkS(); const pj = C.newProject('r', bl); PR.tidy(pj);
  ok(pj.rev.lv === 0 && !pj.rev.on && pj.lock.sc === false && pj.lock.pages === null, 'a new script: no revision, no locks');
  bl = PR.start(pj, bl, 1, 1000);
  ok(pj.rev.on && pj.rev.lv === 1 && Object.keys(PR.marks(pj, bl)).length === 0, 'starting Blue marks nothing yet');
  bl = bl.slice(); bl[3] = Object.assign({}, bl[3], { x: 'Changed words.' });
  bl.splice(6, 0, B('action', 'A new line.'));
  const cut = bl.splice(10, 1)[0];
  let mk = PR.marks(pj, bl);
  ok(mk[3] === 1 && mk[6] === 1 && Object.keys(mk).length === 3, 'changed, added and cut lines are marked (' + Object.keys(mk).join() + ')');
  ok(mk[10] === 1 && bl[10].id !== cut.id, 'a cut line marks the line now in its place');
  bl = PR.start(pj, bl, 2, 2000);
  bl = bl.slice(); bl[0] = Object.assign({}, bl[0], { x: 'INT. NEW ROOM - DAY' });
  mk = PR.marks(pj, bl);
  ok(mk[3] === 1 && mk[0] === 2 && bl[3].rv === 1, 'Pink marks its own change; Blue marks stay in the lines');
  bl = PR.finish(pj, bl);
  ok(!pj.rev.on && bl[0].rv === 2 && PR.marks(pj, bl)[0] === 2, 'finishing keeps the marks');
  ok(PR.nextLevel(pj) === 3 && PR.colorName(3) === 'Yellow', 'the next colour is Yellow');
  const kept = C.tidy(JSON.parse(JSON.stringify({ blocks: bl })));
  ok(kept.blocks[0].rv === 2, 'marks survive a save and repair');
  const clean = PR.clearMarks(pj, bl);
  ok(!clean.some(b => b.rv) && bl.some(b => b.rv), 'clearing marks makes new lines and leaves the old ones alone');
  // Locked scene numbers and A-numbers.
  let lk = PR.lockScenes(mkS());
  lk.splice(4, 0, B('scene', 'INT. NEW - NIGHT'), B('scene', 'INT. NEWER - NIGHT'));
  lk.unshift(B('scene', 'INT. FIRST - DAY'));
  ok(C.scenes(lk).map(s => s.n).join() === 'A1,1,1A,1B,2,3,4,5,6', 'new scenes take letters: ' + C.scenes(lk).map(s => s.n).join());
  ok(C.scenes(PR.unlockScenes(lk)).map(s => s.n).join() === '1,2,3,4,5,6,7,8,9', 'unlocked, they count again');
  const om = PR.omit(lk, 1);
  ok(om[1].x === 'OMITTED' && om[1].n === '1' && om[2].t === 'scene' && C.scenes(om).length === 9, 'an omitted scene keeps its number');
  ok(C.letters(1) === 'A' && C.letters(26) === 'Z' && C.letters(27) === 'AA', 'letters run on');
  // Locked pages: A-pages.
  const long = []; for (let s = 0; s < 20; s++) { long.push(B('scene', 'INT. R' + s + ' - DAY')); for (let k = 0; k < 6; k++) long.push(B('action', 'Something happens here that takes a little while to describe on the page, as action does.')); }
  const lay0 = C.paginate(long, {}), lock = C.pageStarts(long, lay0);
  ok(lock.length === lay0.pages.length && lock[1], 'page starts kept: ' + lock.length);
  const grown = long.slice(); grown.splice(25, 0, ...Array.from({ length: 14 }, () => B('action', 'Added text that pushes things along and along and along and along, page after page.')));
  const lay1 = C.paginate(grown, { lock });
  ok(lay1.pages.map(p => p.lb).join(' ') === '1 2 2A 3 4 5 6 7 8', 'added text goes on an A-page: ' + lay1.pages.map(p => p.lb).join(' '));
  ok(C.paginate(grown, {}).pages[3].lb === '4', 'unlocked, pages count on');
  const shrunk = long.slice(0, 15).concat(long.slice(40));
  const lay2 = C.paginate(shrunk, { lock });
  ok(lay2.pages[0].lb === '1' && lay2.pages.length <= lay0.pages.length, 'cut text leaves later pages where they were: ' + lay2.pages.map(p => p.lb).join(' '));
  const st2 = C.stats(grown, { lock });
  ok(st2.scenes[4].pl === lay1.pages[st2.scenes[4].page - 1].lb, 'scenes know their page label');
  // Snapshots: the diff.
  const a = mkS(), b2 = a.slice();
  b2[1] = Object.assign({}, b2[1], { x: 'Different action.' });
  b2.splice(5, 1);
  b2.push(B('action', 'The end.'));
  const df = PR.diff(a, b2), sm = PR.diffSummary(df);
  ok(sm.add === 1 && sm.del === 1 && sm.edit === 1, 'compare: one added, one cut, one changed: ' + JSON.stringify(sm));
  ok(df.filter(x => x.op === 'same').length === a.length - 2, 'everything else the same');
  // Voice commands.
  const sp = PR.spoken('new scene interior kitchen night Helena says we go now period parenthetical quietly fine period new action she runs out period cut to');
  ok(sp === 'INT. KITCHEN - NIGHT\n\nHELENA\nWe go now.\n(quietly)\nFine.\n\nShe runs out.\n\nCUT TO:', 'spoken commands: ' + JSON.stringify(sp));
  ok(SW.INK.fromHand(sp).map(x => x.t).join() === 'scene,character,dialogue,paren,dialogue,action,transition', 'and they read as script');
  ok(PR.spoken('she says nothing period') === 'She says nothing.', '"she says" is not a name');
  // Time.
  ok(PR.clock(83500) === '1:24' && PR.clock(3723000) === '1:02:03' && PR.clock(0) === '0:00', 'clock times');
  const lg = { log: {} }, d0 = new Date(2026, 11, 10, 12).getTime();
  PR.logWords(lg, 100, d0); PR.logWords(lg, 350, d0 + 86400000); PR.logWords(lg, 300, d0 + 3 * 86400000);
  const dy = PR.daily(lg, 4, d0 + 3 * 86400000);
  ok(dy.map(x => x.w).join() === '0,250,0,-50', 'words written per day: ' + dy.map(x => x.w).join());
  // Analytics.
  const smp = F.parse(SW.SAMPLE).blocks, sp2 = C.newProject('s', smp); PR.tidy(sp2);
  const rp = PR.report(sp2, smp, C.stats(smp));
  ok(rp.scenes === 3 && rp.chars[0].name === 'HELENA' && rp.chars.length >= 2 && rp.places.length === 3, 'the report: scenes, who talks most, places');
  ok(rp.intExt.INT > 0 && rp.intExt.EXT > 0 && rp.dayNight.NIGHT === 1, 'inside and out, day and night');
  ok(rp.pace.length === 3 && rp.pace.every(x => x.dl + x.ac > 0), 'pace per scene');
  // Repairs.
  const bad = PR.tidy({ rev: { lv: 99, on: true, base: 'x' }, lock: { pages: [1] }, takes: { a: 'x', b: [{ x: 'ok' }, null] }, sm: { s: { tm: [{ ms: -1 }, { ms: 5 }] } } });
  ok(bad.rev.lv === PR.COLORS.length - 1 && !bad.rev.on && bad.lock.pages === null && !bad.takes.a && bad.takes.b.length === 1 && bad.sm.s.tm.length === 1, 'broken production data repaired');
  // The PDF: revision header, asterisks, only revised pages, A-page numbers.
  const fonts = { regular: fs.readFileSync(__dirname + '/../src/fonts/CourierPrime-Regular.ttf'), bold: fs.readFileSync(__dirname + '/../src/fonts/CourierPrime-Bold.ttf') };
  const gp = C.newProject('g', grown);
  const marks = {}; marks[30] = 1;
  const pdfA = SW.PDF.make(gp, { lock, rev: { marks, date: '12/16/26' }, titlePage: false }, fonts);
  const txtA = Buffer.from(pdfA.bytes).toString('latin1');
  ok(/\(Blue Revision \\\(12\/16\/26\\\)\) Tj/.test(txtA) && /\(\*\) Tj/.test(txtA) && /\(2A\.\) Tj/.test(txtA), 'the PDF: revision header, an asterisk, page 2A.');
  const pdfB = SW.PDF.make(gp, { lock, rev: { marks }, only: 'revised', titlePage: false }, fonts);
  ok(pdfB.pages === 1 && pdfA.pages === 9, 'revised pages only: ' + pdfB.pages + ' of ' + pdfA.pages);
}

console.log(fails ? fails + ' FAILED' : 'All passed');
process.exit(fails ? 1 : 0);
