// Long scripts for the long-script check (src/pagination/long.test.ts and tests/long.mjs): a
// screenplay of about 120 pages and a graphic novel of 200. The words are made here, the same
// every time; nothing is copied from anywhere.
const AT = '2026-01-01T10:00:00.000Z';
const PLACES = ['KITCHEN', 'HARBOUR OFFICE', 'LIGHTHOUSE STAIRS', 'BUS SHELTER', 'CELLAR', 'ROOF GARDEN', 'FERRY DECK', 'PRINT SHOP'];
const NAMES = ['MAYA', 'JO', 'SAM', 'ODILE', 'TOBIAS', 'REN'];
const DOES = ['crosses to the window and looks down at the street', 'counts the coins twice and puts them back in the tin', 'stops at the door, listening to the rain on the roof', 'unfolds the map across the table and pins its corners', 'pours two cups and forgets which one was meant for whom'];
const SAYS = ['You said that the last time, and the time before that.', 'I am not asking for much. Only that you look at it once.', 'Nobody told me the tide would be this early in the year.', 'If we leave now we can still be there before the lamps go on.', 'Then it was never about the money, was it? Say so.'];

let n = 0;
const block = (type, text, more = {}) => ({ id: `long-${(n++).toString(36)}`, type, text, rev: 1, updatedAt: AT, deviceId: 'long', ...more });
const script = (id, title, blocks, format) => ({
  v: 2, id, title, titlePage: { title, credit: 'Written by', author: 'The long-script check', source: '', draft: '', contact: '' },
  blocks, scenes: {}, paper: 'letter', beats: [], pins: [], voices: {}, plots: [], cast: {}, bookmarks: [], rev: 1, createdAt: AT, updatedAt: AT, ...(format ? { format } : {}),
});

/** A screenplay of `scenes` scenes; 150 come to a little over 120 pages. */
export function longScreenplay(scenes = 150) {
  n = 0;
  const blocks = [];
  for (let s = 0; s < scenes; s++) {
    blocks.push(block('scene', `${s % 3 ? 'INT.' : 'EXT.'} ${PLACES[s % PLACES.length]} - ${s % 2 ? 'NIGHT' : 'DAY'}`));
    blocks.push(block('action', `${NAMES[s % NAMES.length][0]}${NAMES[s % NAMES.length].slice(1).toLowerCase()} ${DOES[s % DOES.length]}. Scene ${s + 1} takes its time: the room is described in a sentence or two, so that the paragraph wraps over more than one line.`));
    for (let k = 0; k < 7; k++) {
      const who = NAMES[(s + k) % NAMES.length];
      blocks.push(block('character', who));
      if (k % 3 === 1) blocks.push(block('paren', '(not looking up)'));
      blocks.push(block('dialogue', `${SAYS[(s + k) % SAYS.length]} ${k % 2 ? SAYS[(s + k + 2) % SAYS.length] : ''}`.trim()));
      if (k === 3) blocks.push(block('action', `A pause. ${NAMES[(s + 1) % NAMES.length][0]}${NAMES[(s + 1) % NAMES.length].slice(1).toLowerCase()} ${DOES[(s + 2) % DOES.length]}.`));
    }
    if (s % 5 === 4) blocks.push(block('transition', 'CUT TO:'));
  }
  return script('long-screenplay', 'The Long Screenplay', blocks);
}

/** A graphic novel of `pages` pages, five panels to a page. */
export function longComic(pages = 200) {
  n = 0;
  const blocks = [];
  for (let p = 0; p < pages; p++) {
    blocks.push(block('scene', ''));
    for (let k = 0; k < 5; k++) {
      blocks.push(block('shot', ''));
      blocks.push(block('action', `Page ${p + 1}, panel ${k + 1}: ${NAMES[(p + k) % NAMES.length][0]}${NAMES[(p + k) % NAMES.length].slice(1).toLowerCase()} ${DOES[(p + k) % DOES.length]}.`));
      blocks.push(block('character', k === 2 ? 'CAPTION' : NAMES[(p + k) % NAMES.length]));
      blocks.push(block('dialogue', SAYS[(p + k) % SAYS.length]));
    }
  }
  return script('long-comic', 'The Long Comic', blocks, 'comic');
}

/** The scripts as a backup file the app opens with Open a file. */
export function asBackup(scripts) {
  return JSON.stringify({ app: 'scriptwright', kind: 'backup', v: 2, at: AT, device: 'Long-script check', library: { scripts, shows: [], scratch: [], sketches: [], deleted: {} } });
}
