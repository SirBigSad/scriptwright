// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage1',
    title: 'Scriptwright, stage 1: writing',
    items: [
      'The script page in Courier Prime, with every element: Scene, Action, Character, Parenthetical, Dialogue, Transition, Dual dialogue and Notes.',
      'Enter and Tab move between elements the way Final Draft does. Typing "INT. " starts a scene heading by itself.',
      'The pill at the bottom (Scene, Character, Action) and, while typing, the full ribbon of eight elements. Swipe either one sideways to change the element.',
      'Name, place, time-of-day and transition suggestions above the keyboard, with (V.O.), (O.S.) and (O.C.).',
      "(CONT'D) added for you when someone keeps talking after some action.",
      'Page break markers ("Page break · p. 2") worked out the way a printed script breaks, with (MORE) and (CONT\'D) rules.',
      'Three themes, Soft Linen, Warm Sepia and True Black Ink, or one that follows the time of day. Focus fade and typewriter mode.',
      'Scenes list with lengths in eighths of a page, characters with pinnable cards in the reference tray, a scratchpad, and a title page.',
      'Fountain files in and out, sharing as text, and a backup of every script in one file.',
      'Not yet tried on a phone.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
