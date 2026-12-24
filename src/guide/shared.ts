// Steps and words that every guide shares. Pure.
import type { Done, Step } from './types';
import type { PrintedType } from '../model/formats';

/** "Make a line of this kind": points at its button and waits for one with words in it. */
export const make = (type: PrintedType, say: string): Step => ({ say, at: { line: type }, done: { made: type } });
export const look = (say: string, act: string, done: Done): Step => ({ say, at: { act }, done });
export const seePages = (say: string): Step => look(say, 'pages', { view: 'pages' });
export const lastStep = (a: string): Step => ({ say: `That is ${a}, from the first line to the printed page. The guide is always in the menu, under [menu:How this format works]. Keep this practice script to play with, or throw it away.` });
export const START = 'This is a short finished piece to practise on. It is its own script, so nothing here touches your work. Read it through, then go on.';
