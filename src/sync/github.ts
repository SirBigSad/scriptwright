// Talking to GitHub: reading the sync repo's files and writing all changes as ONE commit (the git
// data API). Nothing here knows about scripts; it moves named text files. The token is handed in
// by the caller and never stored or logged here.
export interface RepoName { owner: string; repo: string }
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

/** Why a sync could not go on, in a form the screen can explain. */
export type HubProblem = 'offline' | 'token' | 'repo' | 'public' | 'moved' | 'github' | 'damaged';
export class HubError extends Error {
  constructor(public problem: HubProblem, public status = 0) { super(problem); }
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === 'string' ? v : '');

const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
function toBase64(text: string): string {
  const u8 = utf8(text);
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, '')), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(u8);
}
/** The id git gives a file with this text, so unchanged files are known without downloading them. */
export async function blobSha(text: string): Promise<string> {
  const body = utf8(text), head = utf8(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head); all.set(body, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', all)), (x) => x.toString(16).padStart(2, '0')).join('');
}

/** `owner/name`, or a github.com address of the repo. */
export function parseRepo(text: string): RepoName | null {
  const m = text.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '').match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export interface Snapshot {
  /** The newest commit, or null when the repo has no commits yet. */
  head: string | null;
  tree: string | null;
  /** Every file: path → git id. */
  files: Record<string, string>;
  /** Who made the newest commit (from its message), for labels. */
  device: string;
}

export class Hub {
  private branch = '';
  constructor(private name: RepoName, private token: string, private fetcher: Fetch, private api = 'https://api.github.com') {}

  private async call(method: string, path: string, body?: unknown): Promise<{ status: number; data: Loose }> {
    let r;
    try {
      r = await this.fetcher(`${this.api}/repos/${this.name.owner}/${this.name.repo}${path}`, {
        method,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch { throw new HubError('offline'); }
    let data: unknown = null;
    try { data = await r.json(); } catch { /* no body */ }
    if (r.status === 401) throw new HubError('token', 401);
    if (r.status >= 500) throw new HubError('github', r.status);
    return { status: r.status, data: isObj(data) ? data : {} };
  }
  private async need(method: string, path: string, body?: unknown): Promise<Loose> {
    const r = await this.call(method, path, body);
    if (r.status === 403 || r.status === 404) throw new HubError('repo', r.status);
    if (r.status >= 400) throw new HubError('github', r.status);
    return r.data;
  }

  /** Checks the repo can be reached and is private, and learns its main branch. */
  async open(): Promise<void> {
    const info = await this.need('GET', '');
    if (info.private !== true) throw new HubError('public');
    this.branch = s(info.default_branch) || 'main';
  }

  /** What is in the repo now. */
  async snapshot(): Promise<Snapshot> {
    if (!this.branch) await this.open();
    const ref = await this.call('GET', `/git/ref/heads/${this.branch}`);
    // A brand-new repo has no commits: GitHub answers 404 or 409.
    if (ref.status === 404 || ref.status === 409) return { head: null, tree: null, files: {}, device: '' };
    if (ref.status >= 400) throw new HubError(ref.status === 403 ? 'repo' : 'github', ref.status);
    const head = s((ref.data.object as Loose | undefined)?.sha);
    const commit = await this.need('GET', `/git/commits/${head}`);
    const tree = s((commit.tree as Loose | undefined)?.sha);
    const listing = await this.need('GET', `/git/trees/${tree}?recursive=1`);
    if (listing.truncated === true) throw new HubError('github');
    const files: Record<string, string> = {};
    for (const e of Array.isArray(listing.tree) ? listing.tree : []) if (isObj(e) && e.type === 'blob') files[s(e.path)] = s(e.sha);
    return { head, tree, files, device: (s(commit.message).match(/^Scriptwright sync from (.+)$/m) ?? [])[1] ?? '' };
  }

  /** Whether the repo holds this commit. A repo deleted and made again under the same name does not. */
  async has(commit: string): Promise<boolean> {
    const r = await this.call('GET', `/git/commits/${commit}`);
    if (r.status === 403) throw new HubError('repo', 403);
    return r.status < 400;
  }

  async read(sha: string): Promise<string> {
    const b = await this.need('GET', `/git/blobs/${sha}`);
    return b.encoding === 'base64' ? fromBase64(s(b.content)) : s(b.content);
  }

  /**
   * Writes and removes files as one commit on top of `snap`. Answers the new commit's id, or
   * throws HubError('moved') when someone else committed in between (pull and merge again).
   */
  async commit(snap: Snapshot, write: Record<string, string>, remove: readonly string[], message: string): Promise<string> {
    if (snap.head === null || snap.tree === null) {
      // The git data API cannot make the first commit of an empty repo; the contents API can.
      const [first, ...rest] = Object.keys(write).sort();
      const r = await this.call('PUT', `/contents/${first}`, { message, content: toBase64(write[first]), branch: this.branch });
      if (r.status === 409 || r.status === 422) throw new HubError('moved', r.status);
      if (r.status === 403 || r.status === 404) throw new HubError('repo', r.status);
      if (r.status >= 400) throw new HubError('github', r.status);
      const head = s((r.data.commit as Loose | undefined)?.sha);
      if (!rest.length) return head;
      const now = await this.snapshot();
      return this.commit(now, Object.fromEntries(rest.map((p) => [p, write[p]])), [], message);
    }
    const entries = [
      ...Object.entries(write).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
      ...remove.map((path) => ({ path, mode: '100644', type: 'blob', sha: null })),
    ];
    const tree = await this.need('POST', '/git/trees', { base_tree: snap.tree, tree: entries });
    const commit = await this.need('POST', '/git/commits', { message, tree: s(tree.sha), parents: [snap.head] });
    const moved = await this.call('PATCH', `/git/refs/heads/${this.branch}`, { sha: s(commit.sha), force: false });
    if (moved.status === 422 || moved.status === 409) throw new HubError('moved', moved.status);
    if (moved.status === 403 || moved.status === 404) throw new HubError('repo', moved.status);
    if (moved.status >= 400) throw new HubError('github', moved.status);
    return s(commit.sha);
  }
}
