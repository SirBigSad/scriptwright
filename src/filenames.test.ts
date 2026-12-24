import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// Windows does not tell capitals apart: `./Pages` and `./pages` are one file there, and the build
// for Windows takes the wrong one. Linux and the tests never notice.
test('no two files in a folder differ only in capitals, or in .ts and .tsx', () => {
  const clashes: string[] = [];
  const walk = (dir: string) => {
    const seen = new Map<string, string>();
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, f.name);
      if (f.isDirectory()) walk(path);
      const key = f.name.toLowerCase().replace(/\.tsx?$/, '');
      const other = seen.get(key);
      if (other) clashes.push(`${other} and ${path}`);
      seen.set(key, path);
    }
  };
  walk('src');
  expect(clashes).toEqual([]);
});
