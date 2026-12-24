// Writes the lists behind "Credits and licences" (public/licences/*.json) from what the app is really
// built from: the npm packages it ships, the typefaces, the hyphenation patterns, the Rust parts of the
// Windows app and the libraries of the Android app. Nothing is typed by hand except which licence is
// taken where a package offers a choice. Run it after any change to the dependencies:
//   node scripts/licences.mjs
// It needs the internet (Android's libraries and the patterns' own terms are read at their source) and
// cargo. src/features/credits.test.ts says when the lists no longer match the lock files.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'public/licences');
const read = (f) => readFileSync(f, 'utf8').replace(/\r\n?/g, '\n');
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return (await r.text()).replace(/\r\n?/g, '\n'); };
/** The licence files at the top of a package. */
const filesIn = (dir) => readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|unlicense|copyright)/i.test(f) && !/\.(js|ts|json|rs|spdx)$/i.test(f) && statSync(join(dir, f)).isFile()).sort();

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const common = {}; // whole licence texts met on the way, for a package that names a licence but leaves its text out

/** One list: its parts, and each licence text once. */
class List {
  parts = []; texts = []; at = new Map();
  text(t) {
    t = t.trim(); const key = t.replace(/\s+/g, ' ');
    if (!this.at.has(key)) { this.at.set(key, this.texts.length); this.texts.push(t); }
    return this.at.get(key);
  }
  add(group, name, version, licence, url, texts) {
    if (!licence) throw new Error(`${name} names no licence`);
    if (!texts.length) throw new Error(`${name} (${licence}) has no licence text`);
    this.parts.push({ group, name, version, licence, ...(url ? { url } : {}), texts: texts.map((t) => this.text(t)) });
  }
  write(file) {
    this.parts.sort((a, b) => (a.group === b.group ? (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1) : 0));
    writeFileSync(join(OUT, file), JSON.stringify({ parts: this.parts, texts: this.texts }) + '\n');
    console.log(`${file}: ${this.parts.length} parts, ${this.texts.length} texts, ${Math.round(statSync(join(OUT, file)).size / 1024)} KB`);
  }
}
const web = (u) => { const m = /^(?:git\+)?(?:https?|git|ssh):\/\/(?:git@)?([^#\s]+?)(?:\.git)?(?:#.*)?$/.exec(u ?? ''); return m ? `https://${m[1]}` : /^[\w.-]+\/[\w.-]+$/.test(u ?? '') ? `https://github.com/${u}` : ''; };
const person = (p) => (typeof p === 'string' ? p : p?.name ?? '').replace(/\s*[<(].*$/, '');

// ---------- in every version of the app ----------
const app = new List();
const FONTS = [['Courier Prime', 'CourierPrime'], ['Inter', 'Inter'], ['Literata', 'Literata'], ['EB Garamond', 'EBGaramond'], ['Tinos', 'Tinos']];
for (const [name, file] of FONTS) {
  const text = read(join(ROOT, `public/fonts/OFL-${file}.txt`));
  app.add('Typefaces', name, '', 'OFL-1.1', web(/\((https:[^)]+)\)/.exec(text)?.[1]), [text]);
}
const hyphens = [...read(join(ROOT, 'src/book/hyphens.ts')).matchAll(/import\('hyphen\/patterns\/([\w-]+)'\)/g)].map((m) => m[1]);
for (const lang of hyphens) {
  const tex = await get(`https://raw.githubusercontent.com/hyphenation/tex-hyphen/master/hyph-utf8/tex/generic/hyph-utf8/patterns/tex/hyph-${lang}.tex`);
  // The head of each file: who made it, and the terms, word for word.
  const head = tex.split('\n').slice(0, 80).map((l) => l.replace(/^%\s?/, ''));
  const from = (k) => { const a = head.findIndex((l) => l.startsWith(`${k}:`)); let z = a + 1; while (z < head.length && (/^\s/.test(head[z]) || !head[z])) z++; return head.slice(a, z).join('\n').slice(k.length + 1).trim(); };
  const copyright = from('copyright').replace(/\s+/g, ' '), terms = from('licence'), body = /text: >\n([\s\S]*)/.exec(terms)?.[1].split('\n').map((l) => l.trim()).join('\n').trim();
  const name = /name:\s*(.+)/.exec(terms)?.[1] ?? 'Copying permitted with this notice';
  if (!body || !/^Copyright/.test(copyright)) throw new Error(`the terms of ${lang} could not be read`);
  if (!/^(MIT|BSD 3|Copying permitted)/.test(name)) throw new Error(`${lang}: read these terms first: ${name}`);
  app.add('Where words may be divided', /^title:\s*(.+)/m.exec(head.join('\n'))[1], '', name.replace(' licence', ''), 'https://github.com/hyphenation/tex-hyphen', [`${copyright}\n\n${body}`]);
}
const pkg = JSON.parse(read(join(ROOT, 'package.json'))), native = /^(@capacitor\/(?!core)|@capacitor-community|@capawesome|@capgo|capacitor-secure)/;
const seen = new Set(), queue = [...Object.keys(pkg.dependencies), 'tailwindcss'].map((n) => [n, ROOT]);
const plugins = [];
while (queue.length) {
  const [name, from] = queue.shift();
  let dir = from, at;
  while (!existsSync(at = join(dir, 'node_modules', name))) { if (dir === dirname(dir)) { at = null; break; } dir = dirname(dir); }
  if (!at) continue; // an optional one that is not installed
  const real = realpathSync(at);
  if (seen.has(real)) continue;
  seen.add(real);
  const p = JSON.parse(read(join(real, 'package.json'))), licence = typeof p.license === 'string' ? p.license : p.license?.type ?? p.licenses?.map((l) => l.type).join(' OR ');
  const texts = filesIn(real).map((f) => read(join(real, f)));
  for (const t of texts) if (/^\s*Apache License\s+Version 2/.test(t)) common.apache ??= t;
  const by = person(p.author) || (p.contributors ?? []).map(person).join(', ') || `the authors of ${name}`;
  if (!texts.length && /\bMIT\b/.test(licence)) texts.push(`Copyright (c) ${by}\n\n${MIT}`);
  app.add('Program parts', name, p.version, licence, web(p.repository?.url ?? p.repository) || p.homepage, texts);
  if (native.test(name)) plugins.push(real);
  for (const n of Object.keys(p.dependencies ?? {})) queue.push([n, real]);
}
app.write('app.json');

// ---------- the Windows app ----------
const windows = new List();
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--manifest-path', join(ROOT, 'src-tauri/Cargo.toml'), '--locked', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-msvc'], { maxBuffer: 1 << 28 }).toString());
const crates = new Map(meta.packages.map((p) => [p.id, p])), nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n])), used = new Set(), todo = [meta.resolve.root];
const macro = (p) => p.targets.some((t) => t.kind.includes('proc-macro')); // runs while building; nothing of it is in the app
while (todo.length) {
  const id = todo.pop();
  if (used.has(id) || macro(crates.get(id))) continue;
  used.add(id);
  for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) todo.push(d.pkg);
}
const rust = [...used].map((id) => crates.get(id)).filter((p) => p.id !== meta.resolve.root).map((p) => { const dir = dirname(p.manifest_path); return { p, texts: filesIn(dir).map((f) => [f, read(join(dir, f))]) }; });
for (const { texts } of rust) for (const [, t] of texts) { if (/^\s*Mozilla Public License/i.test(t)) common.mpl ??= t; if (/^\s*Apache License\s+Version 2/.test(t)) common.apache ??= t; }
for (const { p, texts } of rust) {
  let own = texts.map(([f, t]) => [f, t]);
  // Offered under MIT or something else: MIT is taken.
  const choice = /\bOR\b|\//.test(p.license ?? '') && !/\bAND\b/.test(p.license) && /\bMIT\b/.test(p.license);
  if (choice && own.some(([f]) => /mit/i.test(f))) own = own.filter(([f]) => /mit|notice|copyright/i.test(f));
  let t = own.map(([, x]) => x);
  // No file of its own: the one its neighbour from the same project carries, or the licence's own words.
  if (!t.length) t = rust.find((q) => q.p.repository && q.p.repository === p.repository && q.p.license === p.license && q.texts.length)?.texts.map(([, x]) => x) ?? [];
  if (!t.length) t = /MPL-2/.test(p.license) ? [common.mpl] : /\bMIT\b/.test(p.license) ? [`Copyright (c) ${p.authors.map(person).join(', ') || `the authors of ${p.name}`}\n\n${MIT}`] : [];
  windows.add('The Windows app', p.name, p.version, p.license, `https://crates.io/crates/${p.name}/${p.version}`, t.filter(Boolean));
}
windows.write('windows.json');

// ---------- the Android app ----------
const android = new List(), vars = Object.fromEntries([...read(join(ROOT, 'android/variables.gradle')).matchAll(/(\w+) = '([^']+)'/g)].map((m) => [m[1], m[2]]));
const asked = new Map(), poms = [];
const newer = (a, b) => { const x = a.split(/[.-]/), y = b.split(/[.-]/); for (let i = 0; i < Math.max(x.length, y.length); i++) { const n = (parseInt(x[i] ?? '0', 10) || 0) - (parseInt(y[i] ?? '0', 10) || 0); if (n) return n > 0; } return false; };
const want = (g, a, v) => { const k = `${g}:${a}`; if (!asked.has(k) || newer(v, asked.get(k))) { asked.set(k, v); poms.push([g, a, v]); } };
for (const f of [join(ROOT, 'android/app/build.gradle'), ...plugins.flatMap((d) => [join(d, 'android/build.gradle'), join(d, 'capacitor/build.gradle')]).filter(existsSync)]) {
  const text = read(f), own = { ...Object.fromEntries([...text.matchAll(/(\w+) = .*: '([\d.]+)'/g)].map((m) => [m[1], m[2]])), ...vars };
  for (const m of text.matchAll(/^\s*(?:implementation|api)\s*\(?["']([\w.-]+):([\w.-]+):([^"']+)["']/gm)) {
    if (m[1] === 'com.capacitorjs') continue; // the project beside it, listed with the program parts
    want(m[1], m[2], m[3].replace(/\$\{?(\w+)\}?/, (_, k) => own[k] ?? (() => { throw new Error(`${f}: ${m[0]}`); })()));
  }
}
const pomOf = async (g, a, v) => {
  const path = `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}.pom`;
  return get(`https://repo.maven.apache.org/maven2/${path}`);
};
const licences = new Map(), own = new Map(), tag = (x, t) => new RegExp(`<${t}>\\s*([^<]*?)\\s*</${t}>`).exec(x)?.[1];
while (poms.length) {
  const [g, a, v] = poms.shift();
  // Android's own libraries (AndroidX and Material) are all under the Apache licence. They are kept at
  // Google's own store, which is not asked: what they bring with them in turn is not listed one by one.
  if (/^(androidx\.|com\.google\.android\.material)/.test(g)) { licences.set(`${g}:${a}`, ['Apache-2.0']); continue; }
  const pom = await pomOf(g, a, v);
  let part = pom, said = [...(/<licenses>([\s\S]*?)<\/licenses>/.exec(pom)?.[1] ?? '').matchAll(/<name>\s*([^<]+?)\s*<\/name>/g)].map((m) => m[1]);
  for (let up; !said.length && (up = /<parent>([\s\S]*?)<\/parent>/.exec(part)?.[1]);) { part = await pomOf(tag(up, 'groupId'), tag(up, 'artifactId'), tag(up, 'version')); said = [...(/<licenses>([\s\S]*?)<\/licenses>/.exec(part)?.[1] ?? '').matchAll(/<name>\s*([^<]+?)\s*<\/name>/g)].map((m) => m[1]); }
  // Only a link to the text: the text itself is read, and kept.
  const link = /<licenses>[\s\S]*?<url>\s*https:\/\/github\.com\/([^<]+?)\/blob\/([^<]+?)\s*<\/url>/.exec(part);
  if (link && !said.some((l) => /apache|\bMIT\b/i.test(l))) { const t = await get(`https://raw.githubusercontent.com/${link[1]}/${link[2]}`); own.set(`${g}:${a}`, t); said.push(t.slice(0, 60)); }
  licences.set(`${g}:${a}`, said);
  const deps = pom.replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/g, '').replace(/<build>[\s\S]*?<\/build>/g, '');
  for (const [, d] of deps.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const scope = tag(d, 'scope') ?? 'compile', ver = (tag(d, 'version') ?? '').replace(/^[[(]|[\])]$/g, '').split(',')[0];
    if (/^(compile|runtime)$/.test(scope) && tag(d, 'optional') !== 'true' && ver && !ver.includes('$')) want(tag(d, 'groupId'), tag(d, 'artifactId'), ver);
  }
}
for (const [k, v] of [...asked].sort()) {
  const said = licences.get(k), apache = said.some((l) => /apache/i.test(l)), mit = said.some((l) => /\bMIT\b/i.test(l));
  if (!apache && !mit) throw new Error(`${k}: read its terms first: ${said.join(', ') || 'none named'}`);
  android.add('The Android app', k, v, apache ? 'Apache-2.0' : 'MIT', /^(androidx|com\.google)/.test(k) ? 'https://developer.android.com/jetpack/androidx/versions' : `https://central.sonatype.com/artifact/${k.replace(':', '/')}`, [own.get(k) ?? (apache ? common.apache : `Copyright (c) the authors of ${k}\n\n${MIT}`)]);
}
android.write('android.json');
