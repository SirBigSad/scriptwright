// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage4',
    title: 'Scriptwright, stage 4: the S Pen',
    items: [
      'Write in ink: tap the pen at the top of the page, then write anywhere with the S Pen: notes in the margin, a marker over a line, a red line through words you want gone. A finger still scrolls. Ink stays with the line it was written on, so it moves when the text moves.',
      'The ink tools sit where the pill was: pen (tap it again for black, terracotta or slate), marker, redline, eraser, undo, and a hand to draw with a finger instead. Press the pen\'s button, or use its other end, to erase.',
      'The doodle strip: while you write in ink, the doodles for the scene on screen sit just above the tools. Tap + for a doodle pad: draw the room, the blocking or a storyboard frame, with a caption. A scene\'s first doodle shows on its card in Structure.',
      'Write by hand: write in the box with the S Pen (the phone turns it into text), and Scriptwright reads it as script. INT. or EXT. starts a heading, a NAME on its own line starts a speech, (quietly) is a parenthetical. It shows how it will read before it goes in.',
      'Hover previews: hold the pen just above a character\'s name to see their card, or above a scene heading to see its length, summary, shots and doodle. On scene cards in Structure too.',
      'The pen\'s button on the page: turns ink on, or steps to the next element, or does nothing (Settings, S Pen).',
      'Ink and doodles (in the menu): every scene with ink or doodles, a switch to hide ink while you write, and Clear all ink.',
      'Ink and doodles are saved with the script and in backups. They are not in PDF, Final Draft or Fountain files.',
      'Not yet tried on a phone. Stages 1 to 3 are not either.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
