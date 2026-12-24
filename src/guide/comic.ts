import type { Guide } from './types';
import { START, lastStep, look, make, seePages } from './shared';
import { sampleComic } from './samples';

export const COMIC_GUIDE: Guide = {
  format: 'comic', a: 'a graphic novel',
  lead: 'A comic script is a letter to an artist. For each page it says how many panels there are, what is in each one, and every word that is lettered on it. You write it once here, and the app counts, numbers and lays it out.',
  parts: [
    { type: 'scene', name: 'Page', says: 'One page of the finished comic, on a new sheet. Its number and its count of panels are worked out for you.', art: true },
    { type: 'shot', name: 'Panel', says: 'One picture. The numbers start again on every page.', art: true },
    { type: 'action', name: 'What we see', says: 'Plain sentences for the artist: who is there, where, and the one moment the picture holds.', art: true },
    { type: 'character', name: 'Caption', says: 'Words in a box: a storyteller, a place, a date.', art: true },
    { type: 'character', nth: 1, name: 'Speaker', says: 'Whose balloon it is. The tail points to them.', art: true },
    { type: 'dialogue', nth: 1, name: 'Balloon', says: 'What they say, just as it will be lettered.', art: true },
    { type: 'paren', name: 'Kind of balloon', says: 'Only when it is not a plain one. Off means that the speaker is out of the picture.', art: true },
    { type: 'character', nth: 3, name: 'Sound effect', says: 'A noise, drawn as big letters in the picture itself.', art: true },
    { type: 'character', nth: 4, what: 'number', name: 'Balloon number', says: 'Counted from 1 on each page, so the letterer can say “page 1, balloon 5”.', art: true },
  ],
  kinds: {
    scene: 'A new page of the comic. Leave it empty, or add a word of your own. `Spread` makes it two facing pages.',
    action: 'What the artist draws in this panel. One moment, as if you froze a film.',
    character: 'Who speaks. `CAPTION` makes a box and `SFX` a sound effect: both are offered.',
    paren: 'What kind of balloon: `(OFF)`, `(WHISPER)`, `(THOUGHT)`, `(BURST)`, `(WEAK)` or `(SMALL)`.',
    dialogue: 'The words in the balloon, the box or the sound.',
    transition: '`TO BE CONTINUED.` or `THE END.`',
    shot: 'The next picture on this page. Its number comes by itself.',
  },
  chapters: [
    { id: 'page', title: 'Script and comic', parts: [{ p: 'The same page twice: first as you write it, then as it may look when it is drawn. A number means the same thing on both.' }, { picture: true }] },
    { id: 'lines', title: 'Making each line', parts: [
      { p: 'Say what a line is, and the page numbers and places it. The buttons at the foot of the page on a phone, and above it on a PC, name the kinds.' },
      { kinds: true },
      { p: '[key:Enter] after a balloon goes to the next speaker. Press it on an empty line and you are back at the description, and once more brings the next panel.' },
    ] },
    { id: 'plan', title: 'The page planner', parts: [
      { p: '[top:planner|Page planner] shows each page as its panels, with your words already in balloons. Every page has a sensible layout before you do anything. You never have to draw.' },
      { list: [
        '*See the whole book.* All the pages, side by side as they will be bound. Drag one to move it, and its drawings go with it.',
        '*Change a layout.* Choose a ready-made one, or drag the space between two panels.',
        '*Move a balloon.* Drag it, then drag the dot at its tail to whoever is speaking.',
        '*Set a small panel over a big one.* Choose the panel, then *Small panel over the others* in its menu.',
        '*Draw a rough.* With a pen, a finger or the mouse. Stick figures are plenty: it shows the artist who stands where.',
      ] },
      { p: 'The words are the script’s own. Change them in the script and the balloon changes too.' },
    ] },
    { id: 'turns', title: 'Page turns and spreads', parts: [
      { p: 'A book opens to two pages at once: an even number on the left, an odd one on the right. Whatever is on them is seen before it is read. Only the turn of the page can hide something.' },
      { openings: true },
      { list: [
        '*Put the question at the foot of a right-hand page,* and the answer at the top of the next one.',
        '*A splash* is a page with a single panel. It stops the reader, so save it for a moment that earns it.',
        '*A spread* is one picture across two facing pages. Start the page’s heading with `Spread`. It has to begin on an even page.',
      ] },
      { p: '*Right to left,* as in manga, everything changes sides: page one is on the left, the first panel and the first balloon are at the top right, and the question goes at the foot of a left-hand page. The turn is still after an odd page.' },
      { p: '*A long scroll* has no facing pages, no turns and no spreads. There, the space before the next panel is what makes a reader wait.' },
      { p: 'The planner’s book has a button that says [top:plan-way|Left to right]. Change it there. It asks before it touches a page that you arranged yourself.' },
    ] },
    { id: 'words', title: 'How many words', parts: [
      { p: 'Letters take up room that the picture needs. These are habits, not rules. Good comics break every one of them, on purpose.' },
      { limits: true },
      { p: 'The planner says so quietly when a page is over, and so does [menu:Check the format]. Each line leads to its place. Nothing is ever cut. [in:look/habits|Say when a page is crowded] in [menu:Look] turns it off.' },
    ] },
    { id: 'read', title: 'Reading and finishing it', parts: [
      { p: '[top:plan-read|Read] opens your rough book like a real one: two facing pages on a wide screen, one page at a time on a phone. Swipe, press the sides or use the arrow keys. [top:read-panels|Panel by panel] goes closer, one picture at a time.' },
      { list: [
        '*Read it for the turns.* If you know what is coming before you turn, move the surprise.',
        '*Say how far each page is.* Script, rough, pencils, inks, colours, letters, done. The book shows them all in one line, and pressing a part shows only those pages.',
        '*Mark many at once.* [top:plan-mark|Mark pages], choose them, then choose the step.',
        '*Add the drawn page.* A photo or a file takes the place of the rough, under the balloons. One press goes back to the rough.',
      ] },
      { p: 'Pictures stay on the device you added them on, and in your backups. Sync does not carry them.' },
    ] },
    { id: 'artist', title: 'For artist and letterer', parts: [
      { list: [
        '*The artist* needs who is in the panel, where they are, the time of day, and what matters most. Say who speaks first: they usually stand on the side the reading begins.',
        '*Leave room.* The artist may change an angle or join two panels. Say why a thing matters, and they will find the way.',
        '*Send pictures.* If a real place or object matters, name it, or attach a photo when you send the script.',
        '*The letterer* works from your words alone. Spelling, capitals and *stress* are copied exactly, so read the balloons aloud and check them last.',
      ] },
      { p: '[menu:Export] has a file for each of them. [in:files/export-pack|Artist’s pack] sets the script beside your roughs. [in:files/export-letters|Lettering script for Word] holds only the words to letter, numbered as on the page. [in:files/export-book|The rough book] is for reading, or for paper.' },
      { p: '[in:files/export-docx|Word] is what most editors ask for. [in:look/page-noNumbers|Number the balloons] in [menu:Look] can be switched off for a clean read.' },
    ] },
    { id: 'slips', title: 'Common slips', parts: [{ slips: [
      { no: 'Mina walks in, sits down and opens the letter.', yes: 'Mina sits at the table, the letter open in her hand.', why: 'A panel is one moment. Three actions are three panels.' },
      { no: 'Otto remembers the summer he was nine.', yes: 'Otto stares at a small shoe on the stair.', why: 'Nobody can draw a memory. They can draw what brings it back.' },
      { no: 'MINA: I am opening the heavy door!', yes: 'MINA: It’s warm.', why: 'We can see the door. Let the words say what the picture cannot.' },
      { no: 'Nine panels, each with three balloons', yes: 'Five panels, and some with none', why: 'A silent panel is where a reader breathes.' },
    ] }] },
    { id: 'glossary', title: 'Words you will hear', parts: [{ words: [
      ['Gutter', 'The space between two panels. The reader’s mind fills in what happens there.'],
      ['Splash', 'A page with one big panel.'],
      ['Spread', 'Two facing pages used as one.'],
      ['Bleed', 'A picture that runs off the edge of the paper, with no margin.'],
      ['Inset', 'A small panel laid over a larger one.'],
      ['Tail', 'The point of a balloon, towards whoever is speaking.'],
      ['Thumbnails', 'Tiny rough drawings of whole pages, made before the real ones.'],
      ['Pencils, inks, colours, letters', 'The four jobs after the script. One person may do them all.'],
    ] }] },
  ],
  steps: [
    { say: START },
    make('shot', 'The empty line at the end is yours. Make it a [line:shot]. It has its number already: leave it as it is, or say how large the picture is, like `Wide`.'),
    make('action', 'Press [key:Enter]. [line:action] is lit now: say what the artist draws, one moment only, like `Mina finds a wet footprint on the step.`'),
    make('character', 'Press [key:Enter], then [line:character]. Type a name, or pick `CAPTION` for a box or `SFX` for a noise.'),
    make('dialogue', 'Press [key:Enter] and write the [line:dialogue]. A dozen words is comfortable.'),
    seePages('See it printed: open [top:pages|Page view]. Every page of the comic starts a sheet and says how many panels it has.'),
    look('Now see it as a comic. Open the [top:planner|Page planner]: your new panel is on the page, with its words in it.', 'planner', { view: 'planner' }),
    look('Choose [top:plan-draw|Draw] and scribble in the panel. A circle and a line make a person. Undo is there if you do not like it.', 'plan-draw', { drawn: true }),
    { say: 'Press [top:plan-done|Done], then [top:plan-book|Book], and look at pages 1, 2 and 3. Mina finds the door at the end of a right-hand page, and you have to turn it to see inside. Later, [top:plan-read|Read] turns the pages for you.', at: { act: 'plan-book' } },
    lastStep('a graphic novel'),
  ],
  sample: sampleComic,
  comic: true,
};
