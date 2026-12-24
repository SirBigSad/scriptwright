// What the tools are called while a book is open, and which of them a book has no use for. The
// commands, the menus, the left sidebar and the phone's drawer all read this. Pure.

/** Tools of a film set or a stage: a book does not offer them. The names are those of the commands and of the sheets. */
export const NOT_FOR_BOOKS: ReadonlySet<string> = new Set(['breakdown', 'desk', 'production', 'timing', 'radar', 'shots', 'offer']);

export const BOOK_NAMES: Readonly<Record<string, { name: string; about?: string }>> = {
  goto: { name: 'Go to a chapter, bookmarks, notes', about: 'A chapter, a kept place, every note' }, 'scene-omit': { name: 'Leave this chapter out, or bring it back' },
  takes: { name: 'Takes of this paragraph and chapter' }, 'line-copy': { name: 'Duplicate this paragraph' }, note: { name: 'Add a note under this paragraph' }, bookmark: { name: 'Bookmark this paragraph' }, ink: { name: 'Draw beside this paragraph' },
  'view-pages': { name: 'The pages of the book' }, look: { name: 'Look: paper, text size, chapter numbers, quotes', about: 'Paper, text size, quotes, language' },
  title: { name: 'Title page', about: 'Title, author and contact' }, export: { name: 'Export', about: 'Manuscript, printed book, e-book' },
  reports: { name: 'The book in numbers', about: 'Words, chapter by chapter' }, check: { name: 'Check the manuscript', about: 'Double spaces, stray quotes, a word twice' },
  read: { name: 'Read aloud', about: 'Hear how it sounds' }, dictate: { name: 'Dictate', about: 'Speak, and it is written' }, cast: { name: 'Characters', about: 'A card for each: goal, conflict, voice' },
  find: { name: 'Find and replace', about: 'Words, everywhere in the book' }, templates: { name: 'Story templates' },
  'novel-target': { name: 'Book target', about: 'Words, a day to finish, and what that means per day' }, 'novel-matter': { name: 'Before and after the story', about: 'Copyright, dedication, prologue, thanks' },
};
export const bookName = (id: string, name: string): string => BOOK_NAMES[id]?.name ?? name;
