import type { Guide } from './types';
import { START, lastStep, make, seePages } from './shared';
import { sampleSitcom } from './samples';

export const SITCOM_GUIDE: Guide = {
  format: 'sitcom', a: 'a multi-camera sitcom',
  lead: 'This is comedy performed on a few standing sets in front of an audience, with several cameras running at once. The page is built for a week of rewriting: speeches are spread out so jokes can be changed by hand, and everything that is not spoken is in capitals.',
  parts: [
    { type: 'section', name: 'Cold open or act', says: 'Underlined in the middle, at the top of a new page.' },
    { type: 'scene', what: 'number', name: 'Scene letter', says: 'Scenes are A, B, C, so nobody mixes them up with page numbers.' },
    { type: 'scene', name: 'Scene heading', says: 'Underlined. Every scene starts on a new page.' },
    { type: 'scene', what: 'who', name: 'Who is in it', says: 'Everyone who speaks, so the call for the day is easy. It keeps itself up to date.' },
    { type: 'action', name: 'Action', says: 'All in capitals. Type it as you like: the page does the capitals.' },
    { type: 'action', what: 'entrance', name: 'Entrance', says: 'Underlined, so cameras and wardrobe see it coming.' },
    { type: 'dialogue', name: 'Dialogue', says: 'Double-spaced, with room to write a better joke between the lines.' },
    { type: 'dialogue', nth: 1, name: '(How) in the speech', says: 'In capitals and brackets, running on into the words.' },
  ],
  kinds: {
    scene: '`INT.` or `EXT.`, one of your sets, and the time of day.',
    action: 'What the audience in the room sees. Short.',
    character: 'Whoever speaks.',
    paren: 'How it is said. It prints in the speech, in capitals: `(NOT TURNING ROUND)`.',
    dialogue: 'The line. Put the funny word last.',
    transition: '`CUT TO:`, `FADE OUT.`',
    shot: 'A camera note, like `ANGLE ON THE TOASTER`. Best left to the director.',
  },
  chapters: [
    { id: 'page', title: 'A real page', parts: [{ p: 'The cold open of a made-up show, printed the way a multi-camera script looks. Every number is one part of the page.' }, { picture: true }] },
    { id: 'lines', title: 'Making each line', parts: [
      { p: 'Write in ordinary letters. Capitals, underlines, double spacing and new pages are all put on when it prints. The buttons at the foot of the page on a phone, and above it on a PC, name the kinds.' },
      { kinds: true },
      { p: 'An act is a line of its own. Choose one when you start in [menu:New script or book], under Start with.' },
    ] },
    { id: 'shape', title: 'The shape of an episode', parts: [
      { list: [
        '*Cold open:* two or three pages before the titles. A joke, and often the problem.',
        '*Act One:* the problem gets its hooks in. It ends on the worst moment so far.',
        '*Act Two:* the clever plan makes it worse, and then it is put right.',
        '*Tag:* a page at the end. One last laugh.',
      ] },
      { p: 'A handful of scenes, two or three sets, and most of the regulars in every one of them.' },
    ] },
    { id: 'comings', title: 'Comings and goings', parts: [
      { p: 'When a sentence of action starts with a name and `enters` or `exits`, the app underlines it: `Gus enters.` It leaves “when Gus enters” and “Gus enters a contest” alone.' },
      { p: 'To underline another one, put `_` on both sides: `_Gus slides in on the cake trolley_`. To switch it off, use [in:look/page-noEntrances|Underline entrances and exits] in [menu:Look].' },
      { p: 'The list under a heading is everyone who speaks. If someone is there and says nothing, write the list yourself as the first action line, in brackets: `(PRIYA, GUS, HAROLD)`. Yours then takes its place.' },
    ] },
    { id: 'expect', title: 'What readers expect', parts: [
      { list: [
        'The name of the show, the episode and the draft at the top of the pages. A new sitcom starts with a header that prints the title and the draft; [in:files/export-print|Header, footer, CONTINUED] in [menu:Export] changes it.',
        'A joke on every page, and more than one if you can. They will be counted.',
        'Every show has its own habits. If you write for a real one, ask for one of its scripts and match it.',
      ] },
      { p: 'A comedy filmed like a small film, with no audience, is written as an ordinary screenplay instead.' },
    ] },
    { id: 'length', title: 'How long it runs', parts: [{ length: true }] },
    { id: 'slips', title: 'Common slips', parts: [
      { slips: [
        { no: 'EXT. THE ALPS - DAWN', yes: 'INT. CAFE - DAY', why: 'It is filmed on a few sets that stand side by side.' },
        { no: 'You sold it, so you look like that man.', yes: 'You look like a man who sold it.', why: 'The laugh comes on the last word. Do not talk over it.' },
        { no: '(SARCASTICALLY)', yes: 'Nothing', why: 'If it needs a label it needs another go.' },
        { no: 'Somebody reads a letter for a page', yes: 'Somebody comes in while they are reading it', why: 'Keep people walking through that door.' },
      ] },
      { p: '[menu:Check the format] looks for headings with no time of day and names with nothing to say.' },
    ] },
    { id: 'words', title: 'Words you will hear', parts: [{ words: [
      ['Multi-camera', 'Filmed on a stage by three or four cameras at once, usually with an audience.'],
      ['Tag', 'The very short scene at the end.'],
      ['Button', 'The last joke of a scene, that lets it end.'],
      ['A story, B story', 'The main plot, and the smaller one running beside it.'],
      ['Table read', 'The cast reads the script aloud for the first time.'],
      ['Punch up', 'To go through a script making the jokes better.'],
      ['Regulars', 'The people who are in every episode.'],
    ] }] },
  ],
  steps: [
    { say: START },
    make('scene', 'The empty line at the end is yours. Make it a [line:scene]: `INT. CAFE - NIGHT`. It gets the next letter and a page of its own.'),
    make('action', 'Press [key:Enter] for [line:action], and bring someone in: `Priya enters.` The page will underline it.'),
    make('character', 'Press [key:Enter], choose [line:character], and type a name. Look at the heading: the name is on the list there.'),
    make('paren', 'Press [key:Enter], choose [line:paren], and type `(whispering)`. It will run into the speech when it prints.'),
    make('dialogue', 'Press [key:Enter] and write the [line:dialogue]. Put the funny word last.'),
    seePages('See it printed: open [top:pages|Page view]. Capitals, underlines and double spacing are all there, and your scene has its own page.'),
    lastStep('a multi-camera sitcom'),
  ],
  sample: sampleSitcom,
};
