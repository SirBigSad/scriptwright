// What the screens of a book share: which pages are being looked at, a file being made, a file being
// brought in. Small, and with nothing heavy in it: the makers are fetched by exports.ts and laid.ts.
import { create } from 'zustand';
import type { PickedFile } from '../platform';
import type { BookRead } from './read';

/** The pages as they are printed in the book, or as they are sent to a publisher. */
export type Way = 'print' | 'typed';
export interface Job { what: string; n: number; of: number; stop: () => void }
export interface Brought { file: PickedFile; read: BookRead }
interface Novel { way: Way; job: Job | null; brought: Brought | null; /** The PC page view asks for this page. */ go: { at: number; tick: number } | null }
export const useNovel = create<Novel>(() => ({ way: 'print', job: null, brought: null, go: null }));
