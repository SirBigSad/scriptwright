// A stand-in for GitHub's API, as much of it as the sync uses: one private repo held in memory.
// The unit tests call it directly; the browser test answers the app's requests with it.
import { createHash } from 'node:crypto';

const sha1 = (s) => createHash('sha1').update(s).digest('hex');
const blobId = (text) => { const b = Buffer.from(text, 'utf8'); return sha1(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])); };

export function fakeHub({ token = 'good-token', isPrivate = true, name = 'me/scripts' } = {}) {
  const hub = {
    token, isPrivate, name, head: null, commits: new Map(), trees: new Map(), blobs: new Map(), calls: [], offline: false,
    /** Run once just before the next branch update: lets a test commit "from another device" in between. */
    beforeMove: null,
    files() {
      if (!hub.head) return {};
      const t = hub.trees.get(hub.commits.get(hub.head).tree);
      return Object.fromEntries(Object.entries(t).map(([p, id]) => [p, hub.blobs.get(id)]));
    },
    history() { const out = []; for (let c = hub.head; c; c = hub.commits.get(c).parent) out.push(hub.commits.get(c).message); return out; },
    put(files, message = 'by hand') {
      const tree = { ...(hub.head ? hub.trees.get(hub.commits.get(hub.head).tree) : {}) };
      for (const [p, text] of Object.entries(files)) { if (text === null) delete tree[p]; else { const id = blobId(text); hub.blobs.set(id, text); tree[p] = id; } }
      const tid = sha1(JSON.stringify(tree)); hub.trees.set(tid, tree);
      const cid = sha1(`${tid}${hub.head}${message}${hub.commits.size}`); hub.commits.set(cid, { tree: tid, parent: hub.head, message });
      hub.head = cid;
      return cid;
    },
    handle(method, url, body, auth) {
      hub.calls.push(`${method} ${url.replace(/^https:\/\/api\.github\.com/, '')}`);
      if (auth !== `Bearer ${hub.token}`) return { status: 401, json: { message: 'Bad credentials' } };
      const m = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/?]+)(.*)$/);
      if (!m || m[1] !== hub.name) return { status: 404, json: { message: 'Not Found' } };
      const path = m[2];
      let x;
      if (method === 'GET' && path === '') return { status: 200, json: { private: hub.isPrivate, default_branch: 'main' } };
      if (method === 'GET' && path === '/git/ref/heads/main') return hub.head ? { status: 200, json: { object: { sha: hub.head } } } : { status: 409, json: { message: 'Git Repository is empty.' } };
      if (method === 'GET' && (x = path.match(/^\/git\/commits\/(\w+)$/))) { const c = hub.commits.get(x[1]); return c ? { status: 200, json: { sha: x[1], tree: { sha: c.tree }, message: c.message } } : { status: 404, json: {} }; }
      if (method === 'GET' && (x = path.match(/^\/git\/trees\/(\w+)\?recursive=1$/))) { const t = hub.trees.get(x[1]); return t ? { status: 200, json: { truncated: false, tree: Object.entries(t).map(([p, sha]) => ({ path: p, type: 'blob', sha })) } } : { status: 404, json: {} }; }
      if (method === 'GET' && (x = path.match(/^\/git\/blobs\/(\w+)$/))) { const b = hub.blobs.get(x[1]); return b === undefined ? { status: 404, json: {} } : { status: 200, json: { encoding: 'base64', content: Buffer.from(b, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n') } }; }
      if (method === 'POST' && path === '/git/trees') {
        if (!hub.head) return { status: 409, json: { message: 'Git Repository is empty.' } };
        const tree = { ...(hub.trees.get(body.base_tree) ?? {}) };
        for (const e of body.tree) { if (e.sha === null) delete tree[e.path]; else { const id = blobId(e.content); hub.blobs.set(id, e.content); tree[e.path] = id; } }
        const tid = sha1(JSON.stringify(tree)); hub.trees.set(tid, tree);
        return { status: 201, json: { sha: tid } };
      }
      if (method === 'POST' && path === '/git/commits') {
        const cid = sha1(`${body.tree}${body.parents[0]}${body.message}${hub.commits.size}`);
        hub.commits.set(cid, { tree: body.tree, parent: body.parents[0], message: body.message });
        return { status: 201, json: { sha: cid } };
      }
      if (method === 'PATCH' && path === '/git/refs/heads/main') {
        if (hub.beforeMove) { const f = hub.beforeMove; hub.beforeMove = null; f(hub); }
        if (hub.commits.get(body.sha)?.parent !== hub.head) return { status: 422, json: { message: 'Update is not a fast forward' } };
        hub.head = body.sha;
        return { status: 200, json: { object: { sha: hub.head } } };
      }
      if (method === 'PUT' && (x = path.match(/^\/contents\/(.+)$/))) {
        if (hub.head) return { status: 422, json: { message: 'sha was not supplied' } };
        const cid = hub.put({ [x[1]]: Buffer.from(body.content, 'base64').toString('utf8') }, body.message);
        return { status: 201, json: { commit: { sha: cid } } };
      }
      return { status: 404, json: { message: 'Not Found' } };
    },
    /** A fetch that goes to this repo. */
    fetch: async (url, init = {}) => {
      if (hub.offline) throw new TypeError('Failed to fetch');
      const r = hub.handle(init.method ?? 'GET', url, init.body ? JSON.parse(init.body) : undefined, init.headers?.Authorization);
      return { status: r.status, ok: r.status < 400, json: async () => r.json };
    },
  };
  return hub;
}
