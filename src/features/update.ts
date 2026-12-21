// The update notice: is there a newer build on the releases page? Pure. Off unless the writer
// turns it on; then src/ui/kit.ts asks GitHub's public address below at most once a day. Nothing
// about the writer or the scripts is sent: it is one plain request with no sign-in.

export const RELEASES_API = 'https://api.github.com/repos/SirBigSad/scriptwright/releases/latest';
export const RELEASES_PAGE = 'https://github.com/SirBigSad/scriptwright/releases';

export interface Found { build: number; url: string }

/** The build number of a release: its tag is "build-123", its name "Scriptwright build 123". */
export function buildOf(release: unknown): number | null {
  if (!release || typeof release !== 'object') return null;
  const r = release as { tag_name?: unknown; name?: unknown };
  for (const v of [r.tag_name, r.name]) {
    const m = typeof v === 'string' ? /\bbuild[ -]?(\d{1,7})\b/i.exec(v) : null;
    if (m) return Number(m[1]);
  }
  return null;
}
/** The newer build a release is, or null when it is this build, an older one, or cannot be read. */
export function newer(release: unknown, current: string): Found | null {
  const build = buildOf(release);
  // A build made by hand on a computer has no number ("dev"): it counts as older than any release.
  const mine = /^\d+$/.test(current) ? Number(current) : 0;
  if (build === null || build <= mine) return null;
  const url = (release as { html_url?: unknown }).html_url;
  // Only ever a link to this app's own releases.
  return { build, url: typeof url === 'string' && url.startsWith(`${RELEASES_PAGE}/`) ? url : RELEASES_PAGE };
}
/** Asked at most once a day. */
export function checkDue(lastAsked: string | null, nowMs: number): boolean {
  const t = lastAsked ? Date.parse(lastAsked) || 0 : 0;
  return nowMs - t >= 24 * 3600 * 1000;
}
/** A notice kept from an earlier check still counts only while it is newer than the build running now. */
export function stillNewer(found: Found | null | undefined, current: string): Found | null {
  if (!found || typeof found.build !== 'number') return null;
  const mine = /^\d+$/.test(current) ? Number(current) : 0;
  return found.build > mine ? found : null;
}
