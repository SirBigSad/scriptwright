// "What's new in this build": shown once in the app, and printed for the Releases page by the build (node src/news.js).
(function (SW) {
  'use strict';
  SW.NEWS = {
    id: 'stage6',
    title: 'Scriptwright, stage 6: the showrunner',
    items: [
      'Series and episodes (Menu, Series and episodes): start a series with the script you are in, then New episode for the next one. Episodes share their character cards, plotlines (the season\'s arcs), facts and relationships. Give each episode a season, a number and a logline; share the whole outline as text. In Scripts, episodes are listed under their series.',
      'Season map: a grid of every arc against every episode, with how many scenes each arc has in each. Tap a number to see those scenes in Structure.',
      'Series bible: every character, which episodes they are in, and the series\' facts.',
      'Character web (Menu): everyone who speaks as circles, joined by lines: thicker means more scenes together and more back and forth. Tap a name to see their links and write what they are to each other (sister, boss, ex). For one episode or the whole series.',
      'Continuity (Menu), checks: the same person given two ages (or not the age on their card), someone speaking before they are introduced in capitals, names a letter apart (MARC and MARK), and the same place written two ways. Go takes you to the line.',
      'Continuity, facts: the things that must stay true (a scar, a car, a date), from the scene you are in. A person\'s facts show on their card in the tray.',
      'Continuity, setups and payoffs: plant a line as a setup; when it comes back, mark the payoff. Waiting setups are listed until they pay off, across every episode. Both lines get a small mark in the margin.',
      'Continuity, echoes: four or more words that come back in another scene or episode. A callback if you meant it, a repeat to fix if not.',
      'Back up with a password (Export): every script, series and snapshot in one file, locked on the phone with AES-256. Nobody can read it without the password, and there is no way to reset a forgotten one. Restore a backup asks for it. Ordinary backups now carry series and snapshots too.',
      'Not yet tried on a phone. Stages 1 to 5 are not either.'
    ]
  };
  SW.NEWS.text = function () {
    return '## ' + SW.NEWS.title + '\n\n' + SW.NEWS.items.map(function (t) { return '- ' + t; }).join('\n') + '\n';
  };
  if (typeof window === 'undefined' && typeof require !== 'undefined' && require.main === module) process.stdout.write(SW.NEWS.text());
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
