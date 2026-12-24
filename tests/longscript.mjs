// Long scripts for the long-script check (src/pagination/long.test.ts and tests/long.mjs): a
// screenplay of about 120 pages, a graphic novel of 200 and a game of 300 scenes. The words are made here, the same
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

/** A game script of `scenes` scenes: four choices in each, most of them on to other scenes, some on a condition, and an ending in every tenth. */
export function longGame(scenes = 300) {
  n = 0;
  const blocks = [], lines = {}, heads = Array.from({ length: scenes }, (_, s) => block('scene', `The ${PLACES[s % PLACES.length].toLowerCase()} ${s + 1}`));
  const add = (type, text, line) => { const b = block(type, text); blocks.push(b); if (line) lines[b.id] = { ...line, rev: 1, updatedAt: AT }; };
  for (let s = 0; s < scenes; s++) {
    blocks.push(heads[s]);
    add('action', `${NAMES[s % NAMES.length][0]}${NAMES[s % NAMES.length].slice(1).toLowerCase()} ${DOES[s % DOES.length]}.`);
    for (let k = 0; k < 3; k++) { add('character', NAMES[(s + k) % NAMES.length]); add('dialogue', SAYS[(s + k) % SAYS.length], k === 2 ? { if: [{ var: 'long-key', op: 'is', value: s % 2 === 0 }] } : undefined); }
    if (s % 10 === 9) { add('transition', `The end of road ${s + 1}`, { to: 'end' }); continue; }
    for (let k = 0; k < 4; k++) {
      const to = heads[k === 3 ? Math.max(0, s - 3) : Math.min(scenes - 1, s + 1 + k * 2)].id;
      add('shot', `${DOES[(s + k) % DOES.length][0].toUpperCase()}${DOES[(s + k) % DOES.length].slice(1).split(' and ')[0]}`, { to, ...(k === 1 ? { if: [{ var: 'long-coins', op: 'least', value: 2 }] } : {}), ...(k === 2 ? { once: true, set: [{ var: 'long-coins', op: 'add', value: 1 }, { var: 'long-key', op: 'set', value: true }] } : {}) });
      if (k < 2) { add('character', NAMES[(s + k + 3) % NAMES.length]); add('dialogue', SAYS[(s + k + 1) % SAYS.length]); }
    }
  }
  const kept = { rev: 1, updatedAt: AT }, vars = [{ id: 'long-key', name: 'Has the key', kind: 'flag', start: false, ...kept }, { id: 'long-coins', name: 'Coins', kind: 'number', start: 0, ...kept }];
  return { ...script('long-game', 'The Long Game', blocks, 'game'), game: { vars, lines } };
}

/** The scripts as a backup file the app opens with Open a file. */
export function asBackup(scripts) {
  return JSON.stringify({ app: 'scriptwright', kind: 'backup', v: 2, at: AT, device: 'Long-script check', library: { scripts, shows: [], scratch: [], sketches: [], deleted: {} } });
}
