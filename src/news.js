// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage3',
    title: 'Scriptwright, stage 3: structure',
    items: [
      'Structure (in the menu): every scene as an index card with its number, heading, synopsis, length in eighths of a page, plotline colours on its edge, its beat and a status (Idea, Draft, Polish, Done). Drag the dots in a card\'s corner to move the scene; the script moves with it, and Undo puts it back.',
      'Tap a card to write its synopsis, change the heading, give it plotlines, a status and a beat, move it earlier or later, jump to it, or delete it. The synopsis lives in the script as a line that is never printed.',
      'Plotlines: A, B and C stories to start, with your own names and colours. Tap one at the top of the cards to see only its scenes.',
      'The beat board: free cards you can place anywhere (hold a moment, then drag), each with a colour and the scenes that belong to it.',
      'Story templates: Save the Cat (15 beats), the Story Circle (8), Classic 3-Act (8) and Half-Hour Comedy (8). On an empty script a template also writes the skeleton: an act heading for each act and a scene card for each beat.',
      'The outline: acts and their scenes as a list you can fold, with page counts; add an act with +.',
      'The story map: every scene along the running time, as long as its pages, one row per plotline, with the beats along the top. Tap a scene to go there.',
      'Shot lists for each scene: the kind of shot, what we see, and a sound cue (SFX, music or ambient). Share every shot list as text.',
      'Not yet tried on a phone.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
