// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage2',
    title: 'Scriptwright, stage 2: pages and export',
    items: [
      'Page view: the page button at the top shows the script as real printed pages (US Letter or A4, 12 pt Courier Prime, industry margins), with page numbers, (MORE) and (CONT\'D), and the title page. Tap any line to go back to writing there.',
      'Dual dialogue now prints side by side, in two columns.',
      'PDF export: save it or share it straight to email, messages or Drive. Choose a title page, scene numbers, bold headings, and a watermark (a reader\'s name or "Draft") across each page or at the foot.',
      'Final Draft files: open .fdx scripts and save or share them back. Settings in a Final Draft file you opened go back out unchanged, and so do lines you have not edited.',
      'Fountain files can now be shared as files too, and you can open .fdx and .fountain files from other apps with Scriptwright.',
      'Stage 1 is not yet tried on a phone, so this one is not either.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
