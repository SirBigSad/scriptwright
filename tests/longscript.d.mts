import type { Script } from '../src/model/ast';
export function longScreenplay(scenes?: number): Script;
export function longComic(pages?: number): Script;
export function longGame(scenes?: number): Script;
export function longNovel(words?: number): Script;
export function asBackup(scripts: Script[]): string;
