import type { Guide } from './types';
import { START, lastStep, make, seePages } from './shared';
import { sampleScript } from './samples';

export const SCREENPLAY_GUIDE: Guide = {
  format: 'screenplay', a: 'a screenplay',
  lead: 'A screenplay is a plan for a film: only what can be seen and heard, in the order the audience gets it. The page has one fixed look, so a reader anywhere can tell a place from a name from a speech without thinking.',
  parts: [
    { type: 'scene', name: 'Scene heading', says: 'Where the camera is, and when. A new place or a new time is a new scene.' },
    { type: 'action', name: 'Action', says: 'What we see and hear, always happening now. Someone new gets capitals the first time.' },
    { type: 'character', name: 'Name', says: 'Who is about to speak.' },
    { type: 'paren', name: 'Parenthetical', says: 'A word or two on how it is said, only when it could be misread.' },
    { type: 'dialogue', name: 'Dialogue', says: 'What they say, in a narrow column that is quick to read.' },
    { type: 'transition', name: 'Transition', says: 'How one scene turns into the next. Leave it out unless it matters.' },
  ],
  kinds: {
    scene: 'The start of every scene: `INT.` for inside or `EXT.` for outside, the place, then `DAY` or `NIGHT`.',
    action: 'What happens. Keep it to three or four lines, then start a new one.',
    character: 'The name of whoever speaks. Names you have used are offered as you type.',
    paren: 'How it is said, or to whom: `(to the lamp)`.',
    dialogue: 'The words they say.',
    transition: '`CUT TO:` and its cousins, at the right edge.',
    shot: 'A close look at one thing: `CLOSE ON THE KEY`. Rare in a script you send out.',
  },
  chapters: [
    { id: 'page', title: 'A real page', parts: [{ p: 'This is the first page of the sample script, printed the way a reader gets it. Every number is one part of the page.' }, { picture: true }] },
    { id: 'lines', title: 'Making each line', parts: [
      { p: 'You never set a margin. You say what a line is and the page does the rest. The buttons at the foot of the page on a phone, and above it on a PC, name the seven kinds.' },
      { kinds: true },
      { p: 'With a keyboard, [key:Enter] goes to the kind that usually comes next, and [key:Tab] on an empty line turns action into a name. Typing `INT.` or `EXT.` makes a heading by itself.' },
    ] },
    { id: 'expect', title: 'What readers expect', parts: [
      { p: 'A script you send out is called a spec script. It should look plain. The story is the only thing that stands out.' },
      { list: [
        'No scene numbers. Those come when a film is being made.',
        'No CONTINUED at the top and foot of the pages, for the same reason.',
        'Headings bold or plain, whichever you like, as long as they are all the same. [in:look/page-plainHeads|Bold scene headings] in [menu:Look] changes them all.',
        '(CONT’D) after a name when the same person goes on speaking. The app adds it for you.',
        'A title page with the title, your name and a way to reach you, and nothing else.',
      ] },
      { p: '[in:files/export-clean|Clean copy to send] in [menu:Export] makes that PDF, and leaves your numbers, colours and notes where they are in the script.' },
    ] },
    { id: 'length', title: 'How long it runs', parts: [{ length: true }, { p: 'If a script runs long, it is nearly always the action that can lose lines. [menu:Timing] guesses the running time scene by scene.' }] },
    { id: 'slips', title: 'Common slips', parts: [
      { slips: [
        { no: 'Nell feels lonely.', yes: 'Nell sets two cups on the table. Puts one back.', why: 'A camera cannot film a feeling. Give us something to look at.' },
        { no: 'INT. KITCHEN', yes: 'INT. KITCHEN - NIGHT', why: 'Without a time of day nobody can light it or plan it.' },
        { no: 'BOY (angrily)', yes: 'BOY', why: 'If the words are angry, the bracket is not needed.' },
        { no: 'We see that a door opens.', yes: 'A door opens.', why: '“We see” is true of every line in the script.' },
      ] },
      { p: '[menu:Check the format] reads your whole script for slips like a missing time of day, and takes you to each one.' },
    ] },
    { id: 'words', title: 'Words you will hear', parts: [{ words: [
      ['Spec script', 'One you write without being asked, to be read and, with luck, bought.'],
      ['Shooting script', 'The version a crew works from, with numbered scenes and coloured pages.'],
      ['Slug line', 'Another name for a scene heading.'],
      ['V.O. and O.S.', 'Voice over: a voice from outside the scene. Off screen: someone who is there, but not in the picture.'],
      ['Beat', 'A short pause, or a small turn in a scene.'],
      ['Page count', 'How long the film is, near enough: a page is about a minute.'],
    ] }] },
  ],
  steps: [
    { say: START },
    make('scene', 'The empty line at the end is yours. Make it a [line:scene] and type a place, like `INT. LAMP SHOP - DAY`.'),
    make('action', 'Press [key:Enter]: you are now writing [line:action]. Say what we see there, in one sentence.'),
    make('character', 'Someone speaks. Press [key:Enter], then [line:character], and type a name.'),
    make('dialogue', 'Press [key:Enter] again. This is [line:dialogue]: give them one good line.'),
    make('paren', 'On a new line, choose [line:paren] and say how the next words are said: `(quietly)`. Use it rarely.'),
    seePages('Now see it printed. Open [top:pages|Page view], and look at your scene at the end.'),
    lastStep('a screenplay'),
  ],
  sample: sampleScript,
};
