// What the planner, the reader and the guide say about the book's direction, in one place. Pure.
import { beforeTurn, sideOf } from '../model/comic';
import type { ComicPage } from '../model/comic';
import type { Way } from '../model/planner';

export const WAYS: Record<Way, { name: string; short: string; about: string }> = {
  ltr: { name: 'Left to right', short: 'Left to right', about: 'Page one is on the right, and pages turn to the left. The usual way for comics in English.' },
  rtl: { name: 'Right to left (manga)', short: 'Right to left', about: 'Page one is on the left, and pages turn to the right. Panels and balloons begin at the top right. The words in them still read from left to right.' },
  down: { name: 'One long scroll', short: 'Scroll', about: 'For reading on a phone: panels one under another. There are no facing pages, no page turns and no spreads. Each page of the script is one stretch of the scroll, as tall as its panels need.' },
};
/** The way a book that is not a scroll goes on: 1 to the right, -1 to the left. */
export const onward = (way: Way): 1 | -1 => (way === 'rtl' ? -1 : 1);
/** What a page's place in the book means for the story. */
export function turnSays(p: Pick<ComicPage, 'n' | 'spread'>, way: Way): string {
  if (way === 'down') return p.spread ? 'Marked as a spread, but a scroll has no facing pages: here it is one ordinary stretch.' : p.n === 1 ? 'The top of the scroll. The story has to catch here.' : 'A stretch of the scroll. Nothing is turned: what comes next is just below.';
  if (p.spread) return 'Two pages as one picture. The reader sees it whole on turning to it.';
  const side = sideOf(p, way);
  if (p.n === 1) return `The first page, on the ${side}. The story has to catch here.`;
  return beforeTurn(p, way) ? `A ${side}-hand page. The reader turns after it: end on a question.` : `A ${side}-hand page. It is seen only after the turn: the place for a surprise.`;
}
/** "5 pages, 2 and 3 as a spread": how many pages the printed book has, and what is special about them. */
export function bookSays(pages: readonly Pick<ComicPage, 'n' | 'spread'>[], way: Way): string {
  const print = way === 'down' ? pages.length : pages.reduce((n, p) => n + (p.spread ? 2 : 1), 0), wide = way === 'down' ? [] : pages.filter((p) => p.spread);
  return `${print} ${print === 1 ? 'page' : 'pages'}${wide.length === 1 ? `, ${wide[0].n} and ${wide[0].n + 1} as a spread` : wide.length ? `, with ${wide.length} spreads` : ''}`;
}
/** The same in the bar over the book, where there is little room: "5 pages, 1 spread". */
export function bookShort(pages: readonly Pick<ComicPage, 'n' | 'spread'>[], way: Way): string {
  const wide = way === 'down' ? 0 : pages.filter((p) => p.spread).length, print = pages.length + wide;
  return `${print} ${print === 1 ? 'page' : 'pages'}${wide ? `, ${wide} ${wide === 1 ? 'spread' : 'spreads'}` : ''}`;
}
/** How to turn the pages of the reader, said for a finger or for a mouse and keys. */
export function readerHint(way: Way, flow: boolean, mouse: boolean): string {
  const side = way === 'rtl' ? 'left' : 'right';
  if (flow) return mouse ? 'Scroll to read. Press anywhere to hide all this.' : 'Scroll to read. A tap hides all this.';
  return mouse ? `Press the ${side} side of the book to go on, or the ${side} arrow key. Press the middle to hide all this.` : `A tap on the ${side} goes on, and so does a swipe. A tap in the middle hides all this.`;
}
