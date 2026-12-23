// The teaching scripts, one for each format, written for this app. Each one uses every kind of line
// its guide explains, on one page, so the picture in the guide and the walkthrough show the same thing.
import { makeBlock as B, newScript } from '../model/ast';
import type { Script } from '../model/ast';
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
