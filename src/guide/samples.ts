// The teaching scripts, one for each format, written for this app. Each one uses every kind of line
// its guide explains, on one page, so the picture in the guide and the walkthrough show the same thing.
import { emptyGame, setLine, setVar } from '../model/game';
import type { Effect, GameLine, GameVar, Test } from '../model/game';
import { makeBlock as B, newScript } from '../model/ast';
import type { Script } from '../model/ast';
import { comicPages, panelIds } from '../model/comic';
import { setPage, setPanel } from '../model/planner';
export { sampleScript } from '../ui/sample';

export function sampleStage(): Script {
  const s = newScript('The Repair Shop', [
    B('section', 'Act One'),
    B('scene', ''),
    B('shot', 'SETTING: A clock repair shop at closing time. Forty clocks, no two agreeing.'),
    B('shot', 'AT RISE: IVO is on a ladder, winding. RUTH stands in the doorway with a parcel.'),
    B('character', 'Ruth'),
    B('dialogue', 'The sign says open.'),
    B('character', 'Ivo'),
    B('dialogue', 'The sign is slow. Like the rest of them.'),
    B('action', 'She sets the parcel on the counter. It is ticking.'),
    B('character', 'Ruth'),
    B('paren', '(gently)'),
    B('dialogue', 'It was my father\'s. It stopped the day he did, and this morning it started again.'),
    B('action', 'IVO comes down the ladder, one rung at a time.'),
    B('character', 'Ivo'),
    B('dialogue', 'My grandmother had a song for that.'),
    B('dialogue', '~Wind it once for the morning,'),
    B('dialogue', '~wind it twice for the rain.'),
    B('character', 'Ruth'),
    B('dialogue', 'And three times?'),
    B('character', 'Ivo'),
    B('dialogue', 'Nobody winds it three times.'),
    B('action', 'Every clock in the shop strikes at once.'),
    B('transition', 'BLACKOUT.'),
  ]);
  s.format = 'stage';
  s.titlePage = { ...s.titlePage, credit: 'A play in one act by', author: 'Your name', contact: 'you@example.com' };
  s.front = { cast: [{ name: 'IVO', who: '70s. Mends clocks. Would rather not talk about it.' }, { name: 'RUTH', who: '40s. Has come a long way with a small parcel.' }], place: 'A clock repair shop in a seaside town.', time: 'Closing time, in November.', notes: '', rev: 1, updatedAt: s.updatedAt };
  return s;
}

export function sampleSitcom(): Script {
  const s = newScript('Second Helpings', [
    B('section', 'Cold Open'),
    B('scene', 'INT. PRIYA\'S CAFE - MORNING'),
    B('action', 'Four tables and one working toaster. PRIYA stares at a birthday cake on the counter. GUS enters. He is wearing a tie.'),
    B('character', 'Gus'),
    B('dialogue', 'Do I look like a man who can fix a dishwasher?'),
    B('character', 'Priya'),
    B('paren', '(not turning round)'),
    B('dialogue', 'You look like a man who sold it.'),
    B('action', 'Gus sees the cake.'),
    B('character', 'Gus'),
    B('dialogue', 'Who is Harold?'),
    B('character', 'Priya'),
    B('dialogue', 'A man who is ninety today and is not getting this cake.'),
    B('action', 'Priya exits with the cake. We hear the back door.'),
    B('transition', 'CUT TO:'),
    B('section', 'Act One'),
    B('scene', 'INT. CARE HOME LOBBY - LATER'),
    B('action', 'Balloons. A banner reads “HAPPY 90TH, HAROLD”. Gus enters, holding the toaster.'),
    B('character', 'Gus'),
    B('dialogue', 'I have good news and I have toast.'),
  ]);
  s.format = 'sitcom';
  s.titlePage = { ...s.titlePage, source: 'Episode 101: “Harold”', author: 'Your name', draft: 'First Draft', contact: 'you@example.com' };
  s.print = { header: '{title} {draft}' };
  return s;
}

export function sampleRadio(): Script {
  const s = newScript('Night Ferry', [
    B('scene', 'The car deck. Night.'),
    B('shot', 'SOUND: A SHIP\'S ENGINE, LOW, BEHIND STEEL. CHAINS CREAK.'),
    B('shot', 'MUSIC: ONE NOTE ON A CELLO, UNDER.'),
    B('character', 'Narrator'),
    B('paren', '(close)'),
    B('dialogue', 'There were eleven cars on the last ferry. By the harbour mouth, there were twelve.'),
    B('shot', 'SOUND: A CAR DOOR OPENS, FAR OFF.'),
    B('character', 'Dora'),
    B('paren', '(off, calling)'),
    B('dialogue', 'You can\'t be down here, sir. Not while we\'re moving.'),
    B('character', 'Hale'),
    B('dialogue', 'I\'m looking for my wife. She was holding the torch.'),
    B('shot', 'SOUND: DORA\'S BOOTS ON METAL STEPS, COMING CLOSER.'),
    B('character', 'Dora'),
    B('dialogue', 'What torch?'),
    B('action', 'A long pause. Let the engine fill it.'),
    B('character', 'Hale'),
    B('paren', '(distort)'),
    B('dialogue', 'The one in your hand.'),
    B('shot', 'SOUND: THE ENGINE STOPS.'),
    B('transition', 'FADE OUT.'),
  ]);
  s.format = 'radio';
  s.titlePage = { ...s.titlePage, credit: 'A radio play by', author: 'Your name', contact: 'you@example.com' };
  return s;
}

/** The practice comic: five pages with a page-turn, a picture over two pages, a layout of its own and a balloon put by hand. */
export function sampleComic(): Script {
  const s = newScript('Low Tide', [
    B('scene', ''),
    B('shot', ''),
    B('action', 'Wide. Dawn on an empty beach, the sea a long way out. MINA, nine, walks towards us with a bucket.'),
    B('character', 'CAPTION'),
    B('dialogue', 'The tide went out on a Tuesday and forgot to come back.'),
    B('shot', ''),
    B('action', 'Mina stops. Something in the sand has caught the light.'),
    B('character', 'Mina'),
    B('dialogue', 'Grandpa? The sea dropped something.'),
    B('character', 'Otto'),
    B('paren', '(OFF)'),
    B('dialogue', 'It does that.'),
    B('shot', ''),
    B('action', 'Close on her hand, brushing the sand from a brass ring.'),
    B('character', 'SFX'),
    B('dialogue', 'SKRITCH'),
    B('shot', ''),
    B('action', 'From above. Mina kneels beside a wooden door that lies flat in the sand. She has hold of the ring.'),
    B('character', 'Mina'),
    B('paren', '(WHISPER)'),
    B('dialogue', 'It\'s warm.'),

    B('scene', 'Spread'),
    B('shot', ''),
    B('action', 'The door is open. Under it a stair goes down to a whole town beneath the beach: crooked roofs, washing lines, lamps in every window. Mina stands at the top, tiny.'),
    B('character', 'CAPTION'),
    B('dialogue', 'So this is where the sea sleeps.'),
    B('shot', ''),
    B('action', 'Otto looks over her shoulder. He is not surprised at all.'),
    B('character', 'Otto'),
    B('dialogue', 'I was hoping it would be you.'),

    B('scene', ''),
    B('shot', ''),
    B('action', 'On the stair. Otto goes first with a lantern, Mina behind him.'),
    B('character', 'Otto'),
    B('dialogue', 'Mind the ninth step.'),
    B('character', 'Mina'),
    B('dialogue', 'You\'ve been here *before?*'),
    B('shot', ''),
    B('action', 'Otto looks away.'),
    B('character', 'Otto'),
    B('dialogue', 'Once. I was nine.'),
    B('shot', ''),
    B('action', 'The ninth step. Two letters are cut into the stone: O K.'),
    B('shot', ''),
    B('action', 'Mina, working it out.'),
    B('character', 'Mina'),
    B('paren', '(THOUGHT)'),
    B('dialogue', 'Otto Kern.'),
    B('shot', ''),
    B('action', 'Above them, water runs over the edge of the doorway. They look up.'),
    B('character', 'SFX'),
    B('dialogue', 'DRIP'),

    B('scene', ''),
    B('shot', ''),
    B('action', 'Otto pushes Mina up the stair in front of him.'),
    B('character', 'Otto'),
    B('paren', '(BURST)'),
    B('dialogue', 'It remembered! **Run!**'),
    B('shot', ''),
    B('action', 'The sea comes down the stair like a horse. Mina is almost at the top.'),
    B('character', 'SFX'),
    B('dialogue', 'FWOOOSH'),
    B('shot', ''),
    B('action', 'The same beach as before, the sea back in its place. Two figures sit and look at it, soaked.'),
    B('character', 'Mina'),
    B('dialogue', 'Same time next year?'),
    B('character', 'CAPTION'),
    B('dialogue', 'He said the door picks. I went every Tuesday.'),
  ]);
  s.format = 'comic';
  s.titlePage = { ...s.titlePage, credit: 'Written by', author: 'Your name', issue: 'Issue 1', contact: 'you@example.com' };
  const at = s.updatedAt, pages = comicPages(s.blocks), ids = pages.map(panelIds);
  // Page four has a tall panel on its left; page five a small one that lies over the big wave.
  let plan = setPage(undefined, pages[2].id, { ids: ids[2], cells: { s: 1, d: 'col', k: [{ s: 1.05 }, { s: 1.35, d: 'row', k: [{ s: 1 }, { s: 1.2, d: 'col', k: [{ s: 0.8 }, { s: 1.2 }] }] }, { s: 0.9 }] } }, at);
  plan = setPage(plan, pages[3].id, { ids: ids[3], cells: { s: 1, d: 'col', k: [{ s: 1 }, { s: 1.35 }, { s: 1 }] } }, at);
  plan = setPanel(plan, ids[1][0], { bleed: true }, at);
  plan = setPanel(plan, ids[3][1], { bleed: true }, at);
  // Three tails put by hand, to whoever is speaking.
  const cue = (page: number, panel: number, k: number) => pages[page].panels[panel].said[k].id;
  plan = setPanel(plan, ids[3][0], { says: { [cue(3, 0, 0)]: { x: 0.18, y: 0.24, tx: 0.33, ty: 0.42 } } }, at);
  plan = setPanel(plan, ids[2][0], { says: { [cue(2, 0, 0)]: { x: 0.2, y: 0.18, tx: 0.36, ty: 0.42 }, [cue(2, 0, 1)]: { x: 0.86, y: 0.2, tx: 0.75, ty: 0.44 } } }, at);
  for (const p of pages) for (const id of panelIds(p)) plan = setPanel(plan, id, { sketchId: `art-${id}` }, at);
  s.comic = plan;
  return s;
}

/** The practice game: five scenes, two things to remember, three endings, and a few barks. Every way through it is sound (guide.test.ts). */
export function sampleGame(): Script {
  const s = newScript('The Lamp at Merrow Point', []), at = s.updatedAt;
  let game = emptyGame();
  const key: GameVar = { id: 'merrow-key', name: 'Has the key', kind: 'flag', start: false, rev: 1, updatedAt: at };
  const trust: GameVar = { id: 'merrow-trust', name: 'Trust', kind: 'number', start: 0, note: 'How much Tomas believes her', rev: 1, updatedAt: at };
  game = setVar(setVar(game, key), trust);
  const scene = (name: string) => B('scene', name), lamp = scene('The lamp room'), store = scene('The oil store'), gallery = scene('The gallery'), light = scene('One match'), wall = scene('The harbour wall');
  const names = new Map([lamp, store, gallery, light, wall].map((x) => [x.id, x.text]));
  const L = (type: Parameters<typeof B>[0], text: string, line: Partial<GameLine> = {}) => { const b = B(type, text); game = setLine(game, b.id, { ...line, ...(line.to && names.has(line.to) ? { name: names.get(line.to) } : {}) }, at); return b; };
  const hasKey: Test = { var: key.id, op: 'is', value: true }, trusts: Test = { var: trust.id, op: 'least', value: 1 }, more: Effect = { var: trust.id, op: 'add', value: 1 };
  s.blocks = [
    lamp,
    B('action', 'Night, and rain on the glass. The great lamp coughs and goes out. Far below, a small boat is coming in.'),
    B('character', 'TOMAS'),
    B('paren', '(over the radio)'),
    B('dialogue', 'Merrow Point, I have lost your light. Is anybody there?'),
    L('shot', 'Answer him', { set: [more] }),
    B('character', 'INES'),
    B('dialogue', 'I am here. Give me ten minutes.'),
    B('character', 'TOMAS'),
    B('dialogue', 'I have about six.'),
    B('shot', 'Look at the lamp'),
    B('action', 'The tank is dry. On the wall, a row of hooks, and one key.'),
    L('transition', '', { to: 'join' }),
    B('action', 'The boat’s small lamp dips behind a wave, and comes up again.'),
    L('shot', 'Take the key and run down', { to: store.id, set: [{ var: key.id, op: 'set', value: true }] }),
    L('shot', 'Run out with a lantern', { to: gallery.id }),
    L('shot', 'Talk him in, rock by rock', { to: wall.id, if: [trusts] }),

    store,
    B('action', 'A tin door bangs in the wind. Behind a cage stands the last can of oil.'),
    L('shot', 'Unlock the cage', { to: light.id, if: [hasKey] }),
    L('shot', 'Kick the lock', { once: true }),
    B('character', 'INES'),
    B('paren', '(through her teeth)'),
    B('dialogue', 'Stronger than it looks. So am I.'),
    L('shot', 'Again', { deep: 2, to: light.id }),
    L('shot', 'Leave it', { deep: 2, to: gallery.id }),
    L('shot', 'Go out on the gallery', { to: gallery.id }),

    gallery,
    B('action', 'Wind. The lantern is a spark against all that black.'),
    L('character', 'TOMAS', { if: [trusts] }),
    B('paren', '(over the radio)'),
    B('dialogue', 'Is that you? That little star?'),
    L('shot', 'Swing the lantern', { to: wall.id }),
    L('shot', 'Go down for the oil', { to: store.id, once: true }),

    light,
    B('action', 'Oil runs into the tank. There is one match left in the box.'),
    B('shot', 'Strike it now'),
    B('action', 'It flares, and the wick takes it. The whole sea turns white.'),
    L('transition', 'The light holds', { to: 'end' }),
    L('shot', 'Wait for the wind to drop', { to: wall.id }),

    wall,
    L('action', 'A rope comes out of the dark. Ines catches it. At the other end of it, somebody is laughing.', { if: [trusts] }),
    L('transition', 'A small star was enough', { to: 'end', if: [trusts] }),
    B('action', 'She listens until morning. The engine never comes.'),
    L('transition', 'Dark water', { to: 'end' }),

    B('scene', 'Barks: In the lamp room'),
    B('action', 'When: the player stands still'),
    B('character', 'INES'),
    B('dialogue', 'The sea will not wait for me.'),
    B('action', 'When: the player tries the wrong door'),
    B('character', 'INES'),
    B('paren', '(tired)'),
    B('dialogue', 'Not that way.'),
    L('character', 'INES', { if: [hasKey] }),
    B('dialogue', 'This key is for the store.'),
  ];
  s.game = game;
  s.format = 'game';
  s.titlePage = { ...s.titlePage, credit: 'Written by', author: 'Your name', contact: 'you@example.com' };
  return s;
}
