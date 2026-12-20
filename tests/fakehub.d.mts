import type { Fetch } from '../src/sync/github';
export interface FakeHub {
  token: string; isPrivate: boolean; name: string; head: string | null; calls: string[]; offline: boolean;
  beforeMove: ((hub: FakeHub) => void) | null;
  files(): Record<string, string>;
  history(): string[];
  put(files: Record<string, string | null>, message?: string): string;
  handle(method: string, url: string, body: unknown, auth: string | undefined): { status: number; json: unknown };
  fetch: Fetch;
}
export function fakeHub(options?: { token?: string; isPrivate?: boolean; name?: string }): FakeHub;
