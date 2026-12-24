import type { Guide } from './types';
import { START, lastStep, make, seePages } from './shared';
import { sampleStage } from './samples';

export const STAGE_GUIDE: Guide = {
  format: 'stage', a: 'a stage play',
  lead: 'A play lives in one room with an audience in it. The page belongs to the actors: speeches run wide, and stage directions stand well in from the edge, in brackets, so nobody ever says one aloud by mistake.',
  parts: [
    { type: 'section', name: 'Act', says: 'Always starts on a new page.' },
    { type: 'scene', name: 'Scene', says: 'Numbered for you, from 1 again in each act. Add a place after it, or nothing.' },
    { type: 'shot', name: 'Setting and at rise', says: 'What the stage looks like, then what is happening as the lights come up.' },
    { type: 'character', name: 'Name', says: 'In the middle, so a glance down the page finds your part.' },
    { type: 'dialogue', name: 'Dialogue', says: 'The full width of the page.' },
    { type: 'action', name: 'Stage direction', says: 'In brackets with a clear line round it. The app adds the brackets.' },
    { type: 'paren', name: 'Short direction', says: 'A word inside a speech stays with the speech.' },
    { type: 'dialogue', nth: 4, what: 'lyric', name: 'Sung line', says: 'Songs are in capitals and set in, one line of the song to a line.' },
    { type: 'transition', name: 'Lights and curtain', says: 'How a scene ends.' },
  ],
  kinds: {
    scene: 'A new scene. The number is counted for you; type a place and time after it if it helps.',
    action: 'What the audience sees someone do. Leave out the brackets: they are printed for you.',
    character: 'Whoever speaks next.',
    paren: 'A word or two inside a speech: `(gently)`, `(to IVO)`.',
    dialogue: 'What they say. A play is mostly this.',
    transition: '`BLACKOUT.`, `LIGHTS FADE.`, `CURTAIN.` The usual ones are offered.',
    shot: '`SETTING:` for the room, `AT RISE:` for the first thing we see.',
  },
  chapters: [
    { id: 'page', title: 'A real page', parts: [{ p: 'The first page of a short play, printed the way a theatre in the United States expects it now. Every number is one part of the page.' }, { picture: true }] },
    { id: 'lines', title: 'Making each line', parts: [
      { p: 'Say what a line is, and the page places it. The buttons at the foot of the page on a phone, and above it on a PC, name the kinds.' },
      { kinds: true },
      { p: '[key:Enter] after a speech goes straight to the next name, because in a play somebody always answers. Press it again on the empty name for a stage direction.' },
      { p: 'For a song, put the caret in a speech and press [top:lyric|Sung] beside the kinds of line. [key:Enter] goes on to the next line of the song; on an empty one it goes back to talking.' },
    ] },
    { id: 'front', title: 'The cast page', parts: [
      { p: 'After the title page comes one page that says who is in the play, where it is, and when. A theatre reads it first: it says how many actors the play needs.' },
      { p: '[menu:Cast, place and time] fills itself from everyone who speaks and from your character cards. Change the words, the order, or leave someone out.' },
    ] },
    { id: 'expect', title: 'What readers expect', parts: [
      { list: [
        'Plain page numbers, right through the play. Older plays number them I-2-16, for act one, scene two, page 16. [in:look/page-actPages|Number pages by act and scene] in [menu:Look] does that.',
        'A title page, then the cast page, then act one.',
        'Few stage directions. A director and actors will find the moves; you give them the reasons.',
        'A play that can be staged. One room and four actors is read sooner than nine rooms and twenty.',
      ] },
      { p: 'Theatres outside the United States often use other layouts, and none of them turns a good play away for its margins. [in:files/export-clean|Clean copy to send] in [menu:Export] makes the PDF to send.' },
    ] },
    { id: 'length', title: 'How long it runs', parts: [{ length: true }, { p: 'Read it aloud with a clock. Pauses, songs and scene changes all take longer than they look. [menu:Table read] will read it to you.' }] },
    { id: 'slips', title: 'Common slips', parts: [
      { slips: [
        { no: '(She remembers the summer of 1974.)', yes: '(She turns the photograph face down.)', why: 'The audience cannot see a memory, only what she does about it.' },
        { no: '(He crosses left, picks up a cup, sits.)', yes: '(He makes himself at home.)', why: 'Leave the moves to the people who will be in the room.' },
        { no: 'RUTH: As you know, Ivo, you are my uncle.', yes: 'RUTH: You missed another funeral.', why: 'People do not tell each other what they both know.' },
        { no: 'Eleven short scenes, eleven places', yes: 'One place, and a reason nobody can leave', why: 'Every change of place is a wait in the dark.' },
      ] },
      { p: '[menu:Check the format] finds names with nothing to say and speeches with nobody to say them.' },
    ] },
    { id: 'words', title: 'Words you will hear', parts: [{ words: [
      ['At rise', 'What is happening as the lights come up or the curtain rises.'],
      ['Upstage, downstage', 'Away from the audience, and towards them.'],
      ['Stage left and right', 'From the actor’s side, looking out.'],
      ['Aside', 'A line said to the audience that nobody else on stage hears.'],
      ['Doubling', 'One actor playing two parts.'],
      ['Beat', 'A short pause in which something changes.'],
      ['Off book', 'An actor who knows the lines without the script.'],
    ] }] },
  ],
  steps: [
    { say: START },
    make('scene', 'The empty line at the end is yours. Make it a [line:scene] and say when it is: `The next morning`. The number counts itself.'),
    make('action', 'Press [key:Enter] for a [line:action]. Say who is on stage and what they are doing. Leave the brackets to the app.'),
    make('character', 'Press [key:Enter], choose [line:character], and type a name. The ones you have are offered.'),
    make('dialogue', 'Press [key:Enter] and let them speak. In a play, [line:dialogue] does nearly all the work.'),
    { say: 'Now a song. Press [key:Enter], type who sings, and press [key:Enter] again. Type the first line of the song, then press [top:lyric|Sung].', at: { act: 'lyric' }, done: { sung: true } },
    seePages('See it printed: open [top:pages|Page view]. The first sheet is the cast page, and your scene is at the end.'),
    { say: 'This is the cast page. Press it to change it, or find it in the menu as [menu:Cast, place and time]. Everyone who speaks is on the list already.', done: { sheet: 'front' } },
    lastStep('a stage play'),
  ],
  sample: sampleStage,
};
