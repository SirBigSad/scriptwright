import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface List { parts: { group: string; name: string; version: string; licence: string; url?: string; texts: number[] }[]; texts: string[] }
const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const list = (f: string) => JSON.parse(read(`public/licences/${f}.json`)) as List;
/** After a change to the dependencies: node scripts/licences.mjs */
describe('Credits and licences', () => {
  it('every part names its licence and brings its words', () => {
    for (const f of ['app', 'windows', 'android']) {
      const { parts, texts } = list(f);
      expect(parts.length).toBeGreaterThan(10);
      for (const p of parts) { expect(p.licence, p.name).toBeTruthy(); expect(p.texts.length, p.name).toBeGreaterThan(0); for (const t of p.texts) expect(texts[t]?.length, p.name).toBeGreaterThan(100); }
      // A licence that asks for the source to be at hand has a place to find it.
      for (const p of parts.filter((x) => /MPL/.test(x.licence))) expect(p.url, p.name).toMatch(/^https:/);
    }
  });
  it('the program parts are the ones the app ships, at their versions', () => {
    const { parts } = list('app'), deps = Object.keys((JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies);
    for (const d of deps) expect(parts.filter((p) => p.name === d).map((p) => p.version), d).toContain((JSON.parse(read(`node_modules/${d}/package.json`)) as { version: string }).version);
    for (const f of ['Courier Prime', 'Inter', 'Literata', 'EB Garamond', 'Tinos']) expect(parts.some((p) => p.name === f && p.licence === 'OFL-1.1'), f).toBe(true);
    const patterns = [...read('src/book/hyphens.ts').matchAll(/import\('hyphen\/patterns\//g)].length;
    expect(parts.filter((p) => p.group === 'Where words may be divided').length).toBe(patterns);
  });
  it('the parts of the Windows app are in its lock file, at their versions', () => {
    const lock = new Set([...read('src-tauri/Cargo.lock').matchAll(/name = "([^"]+)"\nversion = "([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`)), { parts } = list('windows');
    for (const p of parts) expect(lock.has(`${p.name} ${p.version}`), `${p.name} ${p.version}`).toBe(true);
    const direct = [...read('src-tauri/Cargo.toml').split('[dependencies]')[1].split('\n[')[0].matchAll(/^([\w-]+) *=/gm)].map((m) => m[1]);
    expect(direct.length).toBeGreaterThan(3);
    for (const d of direct) expect(parts.some((p) => p.name === d), d).toBe(true);
  });
  it('the Android libraries are at the versions the build asks for', () => {
    const vars = read('android/variables.gradle'), { parts } = list('android'), core = parts.find((p) => p.name === 'androidx.core:core');
    expect(vars).toContain(`androidxCoreVersion = '${core?.version}'`);
  });
});
