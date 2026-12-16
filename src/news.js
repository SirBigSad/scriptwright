// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage5',
    title: 'Scriptwright, stage 5: production',
    items: [
      'Revisions (Menu, Revisions): pick a colour (Blue, Pink, Yellow and on, the studio order) and start. Every line you change, add or cut gets an asterisk in the right margin. Finish it, and the next revision marks its own changes in the next colour. Page view can show revised pages on their colour of paper.',
      'The PDF prints the asterisks and a "Blue Revision" line at the top of each revised page, and can print only the revised pages (Export, Revised pages only), the way changes go out to a cast and crew.',
      'Locks (Menu, Locks and A-pages): lock scene numbers and a new scene between 4 and 5 becomes 4A; lock pages and text that no longer fits goes on A-pages (12A) so later pages keep their numbers. To cut a locked scene, open its card in Structure and tap Omit: the heading stays as OMITTED with its number.',
      'Snapshots (Menu, Snapshots): keep a named copy of the script, compare it with now (lines added, cut and changed, scene by scene), put it back, or open it as a new script. One is kept by itself before a revision starts and before a snapshot is put back.',
      'Takes: the layers button by the ribbon keeps the line you are on as a take. Write a new version over it and switch between them. A small number beside a line shows it has takes.',
      'Voice typing (the microphone by the ribbon, or Menu): talk, and it is written as script. Say "new scene interior kitchen night", "Helena says we go now period", "parenthetical quietly", "new action", "cut to". The phone does the listening; with its offline speech pack installed, nothing leaves the phone.',
      'Table read (Menu, Table read): the phone reads the script aloud with a voice and a pitch for each character and one for the narrator. The line being read is lit; back, pause, next and stop sit on the pill. Only voices already on the phone are used. Each scene read whole is timed.',
      'Scene stopwatch (Menu, or a scene\'s card): time a scene in rehearsal, against what the page says it should run.',
      'Analytics (Menu, Analytics): pages and running time, inside and outside, day and night, places, who talks most, every speaking part, who is in which scene, the pace of dialogue and action through the script, the longest scenes and speeches, scene times, and what you wrote each day for the last 30 days.',
      'Not yet tried on a phone. Stages 1 to 4 are not either; voice typing and the table read need a phone to try at all.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
