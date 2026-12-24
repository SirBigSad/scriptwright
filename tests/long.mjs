// The long-script check in a real browser: a 120-page screenplay, a 200-page graphic novel, a game of 300 scenes and a
// novel of 150,000 words are opened in the built app, and it measures opening, typing a letter in the middle, the page view,
// the PDF and saving. Run it by hand after a change to the editor or the page view:
//   pnpm build && node tests/long.mjs            (412x915; SLOW=4 makes the processor 4 times slower, like a phone)
// It fails when a letter typed in the middle takes more than LIMIT ms (100) to be on the page at
// the slowed speed. It is not part of the build: times on a shared build machine swing too much.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asBackup, longComic, longGame, longNovel, longScreenplay } from './longscript.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = createRequire(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x.js'))('playwright')); }

const W = +(process.env.W || 412), H = +(process.env.H || 915);
const PORT = +(process.env.PORT || 4291);
const SLOW = +(process.env.SLOW || 4), LIMIT = +(process.env.LIMIT || 100);
const wide = W >= 900;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch { /* gone */ } });

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const ms = (n) => `${n.toFixed(n < 10 ? 1 : 0)} ms`;
let failed = 0;

const run = async () => {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 250)); }
  const dir = mkdtempSync(join(tmpdir(), 'sw-long-'));
  const scripts = [longScreenplay(), longComic(), longGame(), ...(process.env.OLD ? [] : [longNovel()])];   // OLD=1: a build from before there were books
  const file = join(dir, 'long.scriptwright-backup.json');
  writeFileSync(file, asBackup(scripts));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !wide, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const cdp = await ctx.newCDPSession(page);
  const speed = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const scope = wide ? '.side' : '[data-testid=drawer]';
  const menu = async () => { if (!wide && !(await page.$('[data-testid=drawer]'))) { await page.click('[data-act=menu]'); await page.waitForSelector('[data-testid=drawer]'); } };

  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('[data-testid=script] > .b');
  await page.evaluate(() => document.fonts.ready);
  await menu();
  // In a wide window the lists stand under tabs; pressing the tab that is open would put the sidebar away.
  const tab = async (name) => { if (!wide) return; await page.waitForSelector('.pc .side [data-rail]'); if (!(await page.isVisible(`#nav-${name}`))) await page.click(`.side [data-rail=${name}]`); };
  await tab('scripts');
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click(`${scope} [data-act=import]`)]);
  await ch.setFiles(file);
  await page.waitForFunction((t) => document.querySelector('[data-testid=title]')?.textContent !== t, await page.textContent('[data-testid=title]'), { timeout: 5000 }).catch(() => {});
  await menu(); await tab('scripts');
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=script-list] b').length > n, scripts.length);
  console.log(`Long scripts at ${W}x${H}; "slowed" means the processor ${SLOW} times slower, about a phone.`);

  // The time from a key going down to the letter being painted, measured inside the page.
  await page.evaluate(() => {
    window.__keys = [];
    let t0 = 0;
    window.addEventListener('keydown', () => { t0 = performance.now(); }, true);
    document.addEventListener('input', () => {
      const t = t0;
      const row = { work: 0, shown: 0 };
      window.__keys.push(row);
      setTimeout(() => { row.work = performance.now() - t; }, 0);
      requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { row.shown = performance.now() - t; }; c.port2.postMessage(0); });
    }, true);
  });

  const only = process.env.ONLY ?? '';   // ONLY=Game measures that one alone
  for (const s of scripts.filter((x) => x.title.includes(only))) {
    for (const rate of [1, SLOW]) {
      await speed(rate);
      const tag = rate === 1 ? 'this machine' : 'slowed';
      // ----- open -----
      // Another script first: opening the one that is already open does nothing.
      await speed(1); await menu(); await tab('scripts');
      await page.click(`${scope} [data-testid=script-list] button.row:has-text("The Lamplighter")`);
      await page.waitForFunction(() => document.querySelector('[data-testid=title]')?.textContent.includes('Lamplighter'));
      await page.waitForTimeout(400);
      await speed(1); await menu(); await speed(rate);
      const t0 = Date.now();
      await tab('scripts');
      await page.click(`${scope} [data-testid=script-list] button.row:has-text("${s.title}")`);
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid=script] > .b').length === n, s.blocks.length, { timeout: 120000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
      const open = Date.now() - t0;
      if (!wide) await page.evaluate(() => document.querySelector('.scrim')?.click());
      // ----- a letter in the middle -----
      const mid = await page.evaluate(() => {
        const els = [...document.querySelectorAll('[data-testid=script] > .b')];
        let k = Math.floor(els.length / 2);
        while (els[k].dataset.t !== 'action') k++;
        els[k].scrollIntoView({ block: 'center' });
        return k;
      });
      await page.click(`[data-testid=script] > .b:nth-child(${mid + 1})`);
      // The caret to the very end of that paragraph.
      await page.evaluate((k) => { const el = document.querySelectorAll('[data-testid=script] > .b')[k]; const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, mid);
      await page.evaluate(() => { window.__keys.length = 0; });
      const typed = ' and on it goes';
      await page.keyboard.type(typed, { delay: 80 * Math.max(1, rate / 2) });
      await page.waitForTimeout(300);
      const keys = await page.evaluate(() => window.__keys.filter((k) => k.shown > 0));
      const text = await page.evaluate((k) => document.querySelectorAll('[data-testid=script] > .b')[k].textContent, mid);
      if (!text.endsWith(typed)) { failed++; console.log(`  FAIL the letters typed are not on the line: ${JSON.stringify(text.slice(-30))}`); }
      const work = keys.map((k) => k.work), shown = keys.map((k) => k.shown);
      // ----- saved -----
      const t1 = Date.now();
      await page.waitForFunction(() => / saved$/.test(document.querySelector('[data-testid=status]')?.textContent ?? ''), null, { timeout: 60000 });
      const saved = Date.now() - t1 + 300;
      // ----- the page view -----
      const view = await page.evaluate(async () => {
        const t = performance.now();
        document.querySelector('[data-act=pages]').click();
        for (let i = 0; i < 2000 && !document.querySelector('.sheet-page, .bk-page'); i++) await new Promise((r) => setTimeout(r, 5));
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
        return { ms: performance.now() - t, sheets: document.querySelectorAll('.sheet-page, .bk-page').length, rows: document.querySelectorAll('.sheet-page .r, .bk-ln').length };
      });
      const status = await page.textContent('[data-testid=status]');
      // ----- the branch map of a game, and going from one scene to the next on it -----
      let map = '';
      if (s.format === 'game') {
        const opened = await page.evaluate(async () => {
          const soon = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))), t = performance.now();
          document.querySelector('[data-act=story]').click();
          for (let i = 0; i < 4000 && !document.querySelector('.sm-card, .sl-card, [data-testid=story-list] > *'); i++) await new Promise((r) => setTimeout(r, 5));
          await soon();
          const first = performance.now() - t, picks = [];
          for (const c of [...document.querySelectorAll('.sm-card')].slice(0, 6)) { const at = performance.now(); c.click(); await soon(); picks.push(performance.now() - at); }
          return { first, picks, cards: document.querySelectorAll('.sm-card').length };
        });
        map = ` · branch map ${ms(opened.first)} (${opened.cards} cards), choosing a scene on it ${ms(median(opened.picks))}`;
      }
      await page.click('[data-act=write]');
      // ----- the PDF -----
      await speed(1); await menu(); await tab('tools'); await page.click(`${scope} .row:has-text("Export")`); await speed(rate);
      const t2 = Date.now();
      if (s.format === 'book') {
        // A book goes out as a printed book, a manuscript for Word and an e-book, each from its own sheet.
        const times = [];
        for (const [sheet, act] of [['out-print', 'book-print'], ['out-typed', 'book-word'], ['out-epub', 'book-epub']]) {
          if (!(await page.$(`[data-act=${sheet}]`))) { if (await page.$('[data-testid=sheet]')) { await page.click('[data-testid=sheet] [aria-label=Close]'); await page.waitForSelector('[data-testid=sheet]', { state: 'detached' }); } await menu(); await tab('tools'); await page.click(`${scope} .row:has-text("Export")`); }
          const t = Date.now();
          await page.click(`[data-act=${sheet}]`);
          const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click(`[data-act=${act}]`, { timeout: 180000 })]);
          await d.path(); times.push(`${act.slice(5)} ${ms(Date.now() - t)}`); await page.waitForTimeout(400);
        }
        map = ` · ${times.join(', ')} (each with its sheet)`;
      }
      const [dl] = s.format === 'book' ? [null] : await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-act=export-pdf]')]);
      const pdf = Date.now() - t2;
      await dl?.path();
      if (s.format === 'book' && await page.$('[data-testid=sheet]')) await page.click('[data-testid=sheet] [aria-label=Close]');
      await page.waitForSelector('[data-testid=sheet]', { state: 'detached' });
      console.log(`  ${s.title} (${s.blocks.length} lines; ${status.replace(/ ·.*/, '')}), ${tag}:`);
      console.log(`    open ${ms(open)} · a letter in the middle: ${ms(median(work))} of work (worst ${ms(Math.max(...work))}), on the page after ${ms(median(shown))} (worst ${ms(Math.max(...shown))}) · saved ${ms(saved)} after the last letter · page view ${ms(view.ms)} (${view.sheets} pages drawn, ${view.rows} lines) · PDF ${ms(pdf)}${map}`);
      if (rate !== 1 && median(shown) > LIMIT) { failed++; console.log(`  FAIL a letter takes more than ${LIMIT} ms to show (${ms(median(shown))})`); }
    }
  }
  await speed(1);
  if (errors.length) { failed++; console.log('  FAIL errors on the page:\n' + errors.join('\n')); }
  await browser.close();
};

run().then(() => { console.log(failed ? `\n${failed} failed.` : '\nAll within the limit.'); process.exit(failed ? 1 : 0); }, (e) => { console.error(e); process.exit(1); });
