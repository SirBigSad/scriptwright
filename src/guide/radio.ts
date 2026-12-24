import type { Guide } from './types';
import { START, lastStep, make, seePages } from './shared';
import { sampleRadio } from './samples';

export const RADIO_GUIDE: Guide = {
  format: 'radio', a: 'a radio show',
  lead: 'Radio drama, or a fiction podcast, is a story for people with their eyes shut. If it cannot be heard, it is not there. The page is a list of cues, each one a voice or a sound, so everyone in the studio can follow with a finger.',
  parts: [
    { type: 'scene', name: 'Scene', says: 'Counted for you. Where we are is for the studio: the listener has to hear it.' },
    { type: 'shot', what: 'number', name: 'Cue number', says: 'Every sound and speech has one. They start again on each page, so “page 1, cue 4” finds its place at once.' },
    { type: 'shot', name: 'Sound', says: 'A line to itself, in capitals and underlined.' },
    { type: 'shot', nth: 1, name: 'Music', says: 'Set out the same way as sound. Say what it does: in, under, out.' },
    { type: 'character', name: 'Name', says: 'At the left, with the speech beside it.' },
    { type: 'paren', name: 'Where the voice is', says: 'Close to the microphone, off to the side, or through a telephone.' },
    { type: 'dialogue', name: 'Speech', says: 'The only way the listener learns who is here and what they see.' },
    { type: 'action', name: 'Direction', says: 'A note for the actors or the studio, in brackets.' },
  ],
  kinds: {
    scene: 'A new place or time. The number is counted for you.',
    action: 'A note to the people making it, like how long a pause is.',
    character: 'Whoever speaks. `NARRATOR` and `ANNOUNCER` are offered.',
    paren: 'How or from where: `(off)`, `(close)`, `(distort)`, `(fading)`. The usual ones are offered.',
    dialogue: 'What they say.',
    transition: '`FADE OUT.`, `CROSSFADE TO:`',
    shot: '`SOUND:`, `MUSIC:` or `ATMOS:`, and then exactly what we hear.',
  },
  chapters: [
    { id: 'page', title: 'A real page', parts: [{ p: 'The first page of a short radio play, set out as numbered cues. Every number is one part of the page.' }, { picture: true }] },
    { id: 'lines', title: 'Making each line', parts: [
      { p: 'Say what a line is, and the page numbers and places it. The buttons at the foot of the page on a phone, and above it on a PC, name the kinds.' },
      { kinds: true },
      { p: '[key:Enter] after a speech goes to the next name. Press it again on the empty name and you have a sound.' },
    ] },
    { id: 'sound', title: 'Writing for the ear', parts: [
      { list: [
        '*One sound at a time.* Three at once is a noise.',
        '*Say what makes it.* Somebody has to go and record it.',
        '*Help it with a word.* Rain and frying bacon sound the same until someone says “mind the pan”.',
        '*Use distance.* `(off)` is across the room, `(close)` is in our ear, `(distort)` is a telephone or a loudspeaker. A voice that comes nearer is a camera move.',
        '*Fade for time, cut for surprise.* A fade out and in says that time has passed.',
        '*Bring silent people in.* Someone who has not spoken for a page has left the room.',
      ] },
    ] },
    { id: 'expect', title: 'What readers expect', parts: [
      { p: 'There are two good ways to set out a radio script. Yours prints as numbered cues, the usual way in American studios.' },
      { p: 'Many British radio plays use a quieter page: scenes with a heading, and names at the edge with no numbers. [in:look/page-sceneStyle|Plain scenes, no cue numbers] in [menu:Look] changes over, and nothing you wrote changes.' },
      { list: ['Few voices, and different ones. Four people a listener can tell apart are better than nine.', 'Something to hear in the first ten seconds.', 'The names said aloud early, and more often than in life.'] },
    ] },
    { id: 'length', title: 'How long it runs', parts: [{ length: true }, { p: '[menu:Timing] guesses the length, and has a stopwatch for reading aloud.' }] },
    { id: 'slips', title: 'Common slips', parts: [
      { slips: [
        { no: 'SOUND: KITCHEN NOISES.', yes: 'SOUND: A KETTLE BOILS DRY.', why: 'Nobody can make a “noise”. Name the one that tells us where we are.' },
        { no: 'Hale points at the torch.', yes: 'HALE: The one in your hand.', why: 'We cannot see him point.' },
        { no: 'Look, a man with a gun is climbing in at my window!', yes: 'Put that down. You’ve let the rain in.', why: 'Let us work it out. It is half the fun.' },
        { no: 'Music under every scene', yes: 'Music when something turns', why: 'Silence is the best effect you have, and it costs nothing.' },
      ] },
      { p: '[menu:Check the format] points out a sound line that only says “noises” or “effects”, and nothing else about your sounds.' },
    ] },
    { id: 'words', title: 'Words you will hear', parts: [{ words: [
      ['Cue', 'One speech or one sound, with its number.'],
      ['SFX, FX', 'Sound effects.'],
      ['Atmos', 'The steady background of a place: a street, a wood, a ward at night.'],
      ['Spot effect', 'A sound made in the studio while the actors play: a cup, a door.'],
      ['Under', 'Music or sound that goes on quietly behind the talk.'],
      ['Off mic', 'Said away from the microphone, so it sounds further away.'],
      ['Distort', 'Made to sound like a telephone, a radio or a loudspeaker.'],
    ] }] },
  ],
  steps: [
    { say: START },
    make('scene', 'The empty line at the end is yours. Make it a [line:scene]: `The bridge. Dawn.` The number counts itself.'),
    make('shot', 'Where are we? Press [key:Enter], choose [line:shot], and let us hear it: `SOUND: GULLS, AND A FLAG SNAPPING.`'),
    make('character', 'Press [key:Enter] for a [line:character], and type a name.'),
    make('paren', 'Press [key:Enter], choose [line:paren], and say where the voice is: `(off)`, or `(close)`.'),
    make('dialogue', 'Press [key:Enter] and write the [line:dialogue]. Could someone with their eyes shut follow it?'),
    seePages('See it printed: open [top:pages|Page view]. Each sound and speech has its cue number.'),
    lastStep('a radio show'),
  ],
  sample: sampleRadio,
};
