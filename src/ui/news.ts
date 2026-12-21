// The "What's new" card. Give it a new id and new lines in every release.
/** One thing to try on a real phone or PC: a short name in the code, and what to do in plain words. */
export interface TryStep { id: string; text: string; /** Left out on devices that cannot do it. */ only?: ('android' | 'windows' | 'browser')[] }
export const NEWS: { id: string; title: string; items: string[]; /** Steps for the newest features, for Help, Try this build. */ try: TryStep[] } = {
  id: 'studio1',
  title: 'What’s new',
  items: [
    'Compare drafts: see what changed since a snapshot, an earlier save or a file, line by line, and put single changes back.',
    'Breakdown: list the props, wardrobe, vehicles, extras, effects and more each scene needs, and save the whole list as text or a PDF.',
    'Check the format: finds headings without INT. or EXT., names with nothing said, empty scenes and other slips, and takes you to each.',
    'Go to a scene or page by number, bookmarks on any line, and every note in one list that you can file as Fix, Research, Idea, Question or Cut?',
    'Open a PDF script. It reads typed PDFs, not scans, and guesses which line is which from where it sits on the page, so look it over. Bold, italics and side-by-side dialogue do not come through.',
    'Export for Word and Google Docs (.rtf) and as a web page (.html).',
    'A new script can start with the acts for a feature, one-hour TV, half-hour TV or a short.',
    'Groups on character cards, in your own words, and a report of who gets the talk by group.',
    'Not built, because this app cannot do them honestly: writing together live (it needs a server and accounts), an iPhone app, a built-in spell check or thesaurus (your keyboard’s spell check works), pictures in a script, custom page layouts and numbering schemes, macros, and marks that follow every keystroke of a change.',
  ],
  try: [
    { id: 'autobackup', text: 'Settings, Automatic backups: turn it on, write a line, then press Back up now. A file should be listed, and should be in the folder the screen names. Open it from the list.', only: ['android', 'windows'] },
    { id: 'bin', text: 'Delete a script from the menu. Settings, Bin: it should be there with 30 days left. Put it back and check every line is there.' },
    { id: 'bin-sync', text: 'With sync set up: delete a script, sync both devices, then put it back from the bin and sync both again. It should be back on both.' },
    { id: 'lock', text: 'Settings, Lock: set a PIN. Close the app fully and open it: it should ask. Leave the app for five minutes and come back: it should ask again. A wrong PIN should not open it.' },
    { id: 'lock-finger', text: 'With a PIN set, turn on Open with my fingerprint. Close and open the app: the fingerprint box should appear, and Use the PIN should still work.', only: ['android'] },
    { id: 'docx-out', text: 'Export, Word (.docx). Open it in Word or Google Docs: Courier, names in the middle, speeches set in, side-by-side speeches in two columns.' },
    { id: 'docx-in', text: 'Open a file, and pick a .docx (the one you just saved, then one from somewhere else). Headings, names and speeches should be told apart.' },
    { id: 'pdf-in', text: 'Open a PDF script that has two people talking at once and some bold or italic words. The pair should come in side by side, and the emphasis as marks.' },
    { id: 'sprint', text: 'Settings, Writing sprint: start 5 minutes, write, and watch the clock at the top. At the end it should say how many words, and list it under Your sprints on this device.' },
    { id: 'shortcuts', text: 'Settings, Text shortcuts: add “jn” for “JONATHAN”. In the script type jn and a space: the name should drop in. Undo should give back “jn ”. Try it with your phone’s keyboard and its word suggestions.' },
    { id: 'textsize', text: 'Look: set the text size to 150%, then pick High contrast. The writing and the menus should grow and stay readable; the page view should look as before.' },
    { id: 'reader', text: 'Turn on TalkBack (phone) or Narrator (PC) and move through the top bar, the pill and the menu: every button should say what it is.' },
    { id: 'update', text: 'Settings: turn on Tell me about new builds. If a newer build is out, a row should appear in the menu and open the release page in your browser.' },
    { id: 'long', text: 'Open your longest script, go to the middle and type. The letters should keep up with your fingers. Then open the page view and export a PDF.' },
  ],
};
