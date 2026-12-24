// The practice book: a very short novel written for this app. It uses every kind of line the book
// guide explains, and its first chapter is the one shown as a manuscript page and as a printed page.
import { makeBlock as B, newScript } from '../model/ast';
import type { Script } from '../model/ast';

export function sampleBook(): Script {
  const s = newScript('The Last Ferry', [
    B('scene', 'Dedication'),
    B('character', 'For everyone who waited up'),
    B('scene', 'The Timetable'),
    B('synopsis', 'Hanne takes over the ferry office and finds a boat that nobody runs.'),
    B('action', 'The ferry had not run for eleven years, but the timetable was still behind its glass, and somebody still changed it.'),
    B('action', 'Hanne noticed on her second morning. She had come down to the harbour office to count what was there: one desk, one stove, nine hundred unsold tickets in rolls of a hundred. *Winter service*, said the sheet by the door. The night before, it had said summer.'),
    B('action', '“Oh, that,” said the baker, when she asked. He was filling the paper bag very slowly. “That’s only Mr Aldous. He likes it to be right.”'),
    B('action', '“But there’s no boat.”'),
    B('action', '“No,” the baker agreed. “There isn’t.” And he put in an extra roll, as people do when they have decided not to tell you something.'),
    B('transition', ''),
    B('action', 'At ten to seven that evening she stood at the end of the pier in her good coat, feeling foolish. The sheet gave one crossing a day, at seven. Below it, in small and careful capitals, stood a line she had taken for part of the printing.'),
    B('character', 'PLEASE HAVE THE RIGHT CHANGE'),
    B('action', 'She had it. She had checked twice.'),
    B('action', 'The water was flat and the colour of slate. A gull walked along the rail, looked at her with one eye and then with the other, and settled down to wait too. Behind them the harbour clock gathered itself and began to strike; and out past the breakwater, where there was nothing, a light came on.'),
    B('scene', 'What Mr Aldous Said'),
    B('synopsis', 'The letter that explains the light, or does not.'),
    B('action', 'The letter was under the office door in the morning. It was written on the back of a timetable for a year before she was born.'),
    B('dialogue', 'Dear Miss Hanne,'),
    B('dialogue', 'You will have questions. I had them too. I can tell you that the crossing takes forty minutes, that there is tea, and that nobody has ever been charged for the way back.'),
    B('dialogue', 'Bring something warm. Do not bring a camera. The last person who brought a camera has a very nice picture of some fog.'),
    B('dialogue', 'Yours, T. Aldous (Harbour Master, retired)'),
    B('action', 'She read it standing up, and then again sitting down. On the third reading she turned it over and saw that he had corrected the old timetable as well, in red, minute by minute, all the way to the end of a December forty years gone.'),
    B('action', 'There was a song the children had about it. She had heard it from her window and thought it was about a boat.'),
    B('paren', 'Seven for the ferry, eight for the tide,'),
    B('paren', 'nobody’s waiting on the other side;'),
    B('paren', 'nine for the lantern, ten for the bell,'),
    B('paren', 'somebody’s waiting, but no one will tell.'),
    B('action', 'It was not about a boat.'),
    B('scene', 'The Other Side'),
    B('synopsis', 'The crossing.'),
    B('action', 'There was tea.'),
    B('action', 'It came in a tin mug, from a man in a dark blue jersey who did not ask her name, and it was so hot that for the first ten minutes she had something to do with her hands. There were six other passengers. One of them was knitting. The scarf went twice around her own neck, across the bench, and away under the table into the dark.'),
    B('action', '“First time?” said the woman with the knitting.'),
    B('action', '“Is it that easy to see?”'),
    B('action', '“You’re looking at the water,” the woman said, not unkindly. “The rest of us look at the door.”'),
    B('action', 'So Hanne looked at the door. It was an ordinary door, painted green, with a brass handle worn pale in the middle where eleven years of hands had been. When the engine changed its note everyone stood up at once and began to button their coats; and she found that she was standing too, with the right change in her palm, and that she was not cold at all.'),
    B('character', 'THE END'),
  ]);
  s.format = 'book';
  s.titlePage = { ...s.titlePage, credit: '', author: 'Your Name', contact: '12 Harbour Street\nAnytown\nyou@example.com' };
  s.book = { goal: 1500 };
  return s;
}
