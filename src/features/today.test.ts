// The phone's widget and daily reminder: the sums (pure), and a read-through of the Android files
// that cannot be built on the machine the tests run on.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addWords, dayOf, streak } from './stats';
import type { Days } from './stats';
import { minutesOf, nextFire, shouldRemind, shownOn, tidyMinutes, timeSaid, timeText, todayData, widgetWords } from './today';

const day = (n: number) => dayOf(new Date(2026, 2, n)); // March 2026

describe('what the widget is told', () => {
  it('hands over today’s words, the goal, the streak and its last day', () => {
    const days: Days = { [day(7)]: 600, [day(8)]: 700, [day(9)]: 120 };
    // Today has not reached the goal yet: the streak is the two days before, ending yesterday.
    expect(todayData(days, day(9), 500)).toEqual({ day: day(9), words: 120, goal: 500, streak: 2, streakEnd: day(8), wrote: true });
    // Once it has, today is the streak's last day.
    expect(todayData({ ...days, [day(9)]: 500 }, day(9), 500)).toEqual({ day: day(9), words: 500, goal: 500, streak: 3, streakEnd: day(9), wrote: true });
    // Nothing yet today.
    expect(todayData(days, day(10), 0)).toEqual({ day: day(10), words: 0, goal: 0, streak: 3, streakEnd: day(9), wrote: false });
    // No streak at all.
    expect(todayData({}, day(9), 0)).toEqual({ day: day(9), words: 0, goal: 0, streak: 0, streakEnd: '', wrote: false });
  });
  it('never shows fewer than no words, and cutting still counts as having written', () => {
    const d = todayData({ [day(9)]: -40 }, day(9), 0);
    expect(d.words).toBe(0);
    expect(d.wrote).toBe(true);
    // Words written and then all cut again leave the day at nothing: not written.
    expect(todayData(addWords(addWords({}, day(9), 5), day(9), -5), day(9), 0).wrote).toBe(false);
  });
  it('turns over at midnight: a new day shows no words, and the goal stays', () => {
    const d = todayData({ [day(9)]: 800 }, day(9), 500);
    expect(shownOn(d, day(9))).toEqual({ words: 800, goal: 500, streak: 1, wrote: true });
    expect(shownOn(d, day(10))).toEqual({ words: 0, goal: 500, streak: 1, wrote: false });
    expect(shownOn(d, day(11))).toEqual({ words: 0, goal: 500, streak: 0, wrote: false });
  });
  it('keeps a streak only if yesterday was written', () => {
    // Yesterday (the 8th) met the goal, today did not: the streak is still shown today, and gone tomorrow.
    const d = todayData({ [day(7)]: 500, [day(8)]: 500, [day(9)]: 10 }, day(9), 500);
    expect(shownOn(d, day(9)).streak).toBe(2);
    expect(shownOn(d, day(10)).streak).toBe(0);
  });
  it('shows on any later day exactly what the app itself would work out that day', () => {
    // Many made-up fortnights: the widget, working only from what it was handed, must agree with the app's own streak rule.
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let run = 0; run < 300; run++) {
      const goal = rnd() < 0.5 ? 0 : 300;
      const days: Days = {};
      for (let k = 1; k <= 14; k++) if (rnd() < 0.7) days[day(k)] = Math.floor(rnd() * 600) - 20;
      const handed = todayData(days, day(14), goal);
      for (const later of [14, 15, 16, 17]) {
        const s = shownOn(handed, day(later));
        expect(s.streak).toBe(streak(days, day(later), goal));
        expect(s.words).toBe(later === 14 ? Math.max(0, days[day(14)] ?? 0) : 0);
      }
    }
  });
  it('crosses a month and a year', () => {
    const d = todayData({ '2026-12-31': 50 }, '2026-12-31', 0);
    expect(shownOn(d, '2027-01-01').streak).toBe(1);
    expect(shownOn(d, '2027-01-02').streak).toBe(0);
  });
  it('words the widget plainly', () => {
    expect(widgetWords({ words: 1, goal: 0, streak: 0 })).toEqual({ under: 'word today', streak: 'No streak yet' });
    expect(widgetWords({ words: 0, goal: 0, streak: 1 })).toEqual({ under: 'words today', streak: '1 day in a row' });
    expect(widgetWords({ words: 120, goal: 500, streak: 12 })).toEqual({ under: 'of 500 words today', streak: '12 days in a row' });
  });
});

describe('the daily reminder', () => {
  it('reads and writes a time of day', () => {
    expect(minutesOf('07:30')).toBe(450);
    expect(minutesOf('19:05:00')).toBe(1145);
    expect(minutesOf('0:00')).toBe(0);
    expect(minutesOf('24:00')).toBeNull();
    expect(minutesOf('7:75')).toBeNull();
    expect(minutesOf('')).toBeNull();
    expect(timeText(450)).toBe('07:30');
    expect(timeText(0)).toBe('00:00');
    expect(timeText(1439)).toBe('23:59');
    expect(minutesOf(timeText(1145))).toBe(1145);
    expect(tidyMinutes('x')).toBe(19 * 60);
    expect(tidyMinutes(-5)).toBe(19 * 60);
    expect(tidyMinutes(1440)).toBe(19 * 60);
    expect(timeSaid(1140, 'en-GB')).toBe('19:00');
    expect(timeSaid(1140, 'en-US').replace(/\s/g, ' ')).toBe('7:00 PM');
  });
  it('goes off next at that time today, or tomorrow when it has passed', () => {
    const at = (h: number, m: number, d = 9) => new Date(2026, 2, d, h, m, 0, 0);
    expect(nextFire(at(8, 0), 19 * 60)).toEqual(at(19, 0));
    expect(nextFire(at(19, 0), 19 * 60)).toEqual(at(19, 0, 10)); // exactly now: tomorrow, never twice
    expect(nextFire(at(23, 59), 19 * 60)).toEqual(at(19, 0, 10));
    expect(nextFire(new Date(2026, 2, 9, 18, 59, 59, 999), 19 * 60)).toEqual(at(19, 0));
    expect(nextFire(new Date(2026, 11, 31, 22, 0), 7 * 60 + 30)).toEqual(new Date(2027, 0, 1, 7, 30));
    expect(nextFire(at(8, 0), 0)).toEqual(at(0, 0, 10));
  });
  it('speaks only on a day with no writing', () => {
    const d = todayData({ [day(9)]: 40 }, day(9), 0);
    expect(shouldRemind(d, day(9))).toBe(false);  // written today: quiet
    expect(shouldRemind(d, day(10))).toBe(true);  // those words were yesterday's
    expect(shouldRemind(todayData({}, day(9), 0), day(9))).toBe(true);
    expect(shouldRemind(null, day(9))).toBe(true); // the app has never handed anything over
  });
});

// The Android side cannot be built where these tests run, so its files are read through instead:
// every name the Java uses must exist, the widget may only hold views Android allows in a widget,
// and every receiver must say whether other apps may reach it.
describe('the Android files for the widget and the reminder', () => {
  const main = new URL('../../android/app/src/main/', import.meta.url);
  const read = (p: string) => readFileSync(new URL(p, main), 'utf8');
  const javaDir = 'java/com/sirbigsad/scriptwright/';
  const java = readdirSync(new URL(javaDir, main)).filter((f) => f.endsWith('.java')).map((f) => ({ name: f, text: read(javaDir + f) }));
  const manifest = read('AndroidManifest.xml');
  const strings = read('res/values/strings.xml');
  const colors = read('res/values/ic_launcher_background.xml');
  const layout = read('res/layout/widget_today.xml');
  const info = read('res/xml/today_widget_info.xml');

  it('every resource the Java names is there', () => {
    const have: Record<string, (n: string) => boolean> = {
      string: (n) => strings.includes(`<string name="${n}"`),
      color: (n) => colors.includes(`<color name="${n}"`),
      id: (n) => layout.includes(`@+id/${n}"`),
      layout: (n) => { try { read(`res/layout/${n}.xml`); return true; } catch { return false; } },
      drawable: (n) => { try { read(`res/drawable/${n}.xml`); return true; } catch { return false; } },
    };
    let seen = 0;
    for (const f of java) for (const m of f.text.matchAll(/\bR\.(\w+)\.(\w+)/g)) {
      seen++;
      expect(have[m[1]]?.(m[2]), `${f.name}: R.${m[1]}.${m[2]}`).toBe(true);
    }
    expect(seen).toBeGreaterThan(15);
    for (const m of (layout + info + manifest).matchAll(/"@(string|color|drawable|layout|xml)\/(\w+)"/g)) {
      const ok = m[1] === 'xml' ? (() => { try { read(`res/xml/${m[2]}.xml`); return true; } catch { return false; } })() : have[m[1]](m[2]);
      expect(ok, `@${m[1]}/${m[2]}`).toBe(true);
    }
  });
  it('the widget holds only views a widget may hold', () => {
    const tags = [...layout.matchAll(/<([A-Za-z.]+)[\s>]/g)].map((m) => m[1]);
    expect(tags.length).toBeGreaterThan(3);
    for (const t of tags) expect(['LinearLayout', 'TextView', 'ProgressBar']).toContain(t);
    expect(info).toContain('android:initialLayout="@layout/widget_today"');
    // Drawn again at least every half hour (the shortest Android allows), besides the midnight alarm.
    expect(info).toContain('android:updatePeriodMillis="1800000"');
  });
  it('the manifest names both receivers, says who may reach them, and asks only for what the reminder needs', () => {
    const receivers = [...manifest.matchAll(/<receiver([^>]*)>/g)].map((m) => m[1]);
    expect(receivers).toHaveLength(2);
    for (const r of receivers) expect(r).toMatch(/android:exported="(true|false)"/);
    expect(receivers.find((r) => r.includes('.TodayWidget'))).toContain('android:exported="true"');
    // Other apps must not be able to set the reminder off.
    expect(receivers.find((r) => r.includes('.ReminderReceiver'))).toContain('android:exported="false"');
    for (const a of ['android.appwidget.action.APPWIDGET_UPDATE', 'android.intent.action.BOOT_COMPLETED', 'android.intent.action.MY_PACKAGE_REPLACED', 'android.intent.action.TIME_SET', 'android.intent.action.TIMEZONE_CHANGED'])
      expect(manifest).toContain(`<action android:name="${a}" />`);
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifest).toContain('android.permission.RECEIVE_BOOT_COMPLETED');
    // No exact alarms: they need a permission the writer would have to grant in the phone's settings.
    expect(manifest).not.toMatch(/SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM/);
    for (const f of java) expect(f.text, f.name).not.toMatch(/setExact|setAlarmClock/);
  });
  it('every pending intent is immutable, and the plugin is named before the bridge starts', () => {
    for (const f of java) for (const m of f.text.matchAll(/PendingIntent\.get(?:Activity|Broadcast)\(([^;]*);/g)) expect(m[1], f.name).toContain('PendingIntent.FLAG_IMMUTABLE');
    const mainActivity = java.find((f) => f.name === 'MainActivity.java')!.text;
    expect(mainActivity.indexOf('registerPlugin(TodayPlugin.class)')).toBeGreaterThan(0);
    expect(mainActivity.indexOf('registerPlugin(TodayPlugin.class)')).toBeLessThan(mainActivity.indexOf('super.onCreate'));
    // The name the web part asks for is the name the Java gives.
    expect(java.find((f) => f.name === 'TodayPlugin.java')!.text).toContain('name = "Today"');
    expect(readFileSync(new URL('../platform/capacitor.ts', import.meta.url), 'utf8')).toContain("registerPlugin<TodayPlugin>('Today')");
  });
  it('while a PIN is set the phone keeps the app out of screenshots, from before the first frame', () => {
    const plugin = java.find((f) => f.name === 'TodayPlugin.java')!.text;
    const secure = /public void secure\(PluginCall call\) \{([\s\S]*?)\n {4}\}\n/.exec(plugin)![1];
    // Remembered, so the next start can set it before anything is drawn; and set on the main thread.
    expect(secure).toContain('putBoolean("secure", on)');
    expect(secure).toContain('runOnUiThread');
    expect(secure).toContain('addFlags(WindowManager.LayoutParams.FLAG_SECURE)');
    expect(secure).toContain('clearFlags(WindowManager.LayoutParams.FLAG_SECURE)');
    expect(plugin).toContain('import android.view.WindowManager;');
    const mainActivity = java.find((f) => f.name === 'MainActivity.java')!.text;
    const at = mainActivity.indexOf('getBoolean("secure", false)');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(mainActivity.indexOf('super.onCreate'));
    expect(mainActivity).toContain('getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE)');
    // The web part reaches it by the same name, only through the platform.
    const cap = readFileSync(new URL('../platform/capacitor.ts', import.meta.url), 'utf8');
    expect(cap).toContain('secure(o: { on: boolean }): Promise<void>;');
    expect(cap).toContain('Today.secure({ on })');
  });
  it('the Java keeps the same two rules as today.ts', () => {
    const t = java.find((f) => f.name === 'Today.java')!.text;
    // A new day shows no words; a streak lives while its last day is today or yesterday.
    expect(t).toMatch(/return sameDay\(c\) \? Math\.max\(0, prefs\(c\)\.getInt\("words", 0\)\) : 0;/);
    expect(t).toMatch(/end\.equals\(today\(\)\) \|\| end\.equals\(yesterday\(\)\)/);
    // Later today, or tomorrow when the time has passed (or is exactly now).
    expect(t).toMatch(/if \(at\.getTimeInMillis\(\) <= now\) at\.add\(Calendar\.DAY_OF_YEAR, 1\);/);
    // The widget's words are the ones today.ts gives.
    const said = (name: string) => new RegExp(`<string name="${name}">([^<]*)<`).exec(strings)![1].replace('%1$d', '12');
    expect(said('widget_of_goal')).toBe(widgetWords({ words: 3, goal: 12, streak: 12 }).under);
    expect(said('widget_streak_days')).toBe(widgetWords({ words: 3, goal: 12, streak: 12 }).streak);
    expect(said('widget_streak_one')).toBe(widgetWords({ words: 3, goal: 0, streak: 1 }).streak);
    expect(said('widget_streak_none')).toBe(widgetWords({ words: 3, goal: 0, streak: 0 }).streak);
    expect(said('widget_words')).toBe(widgetWords({ words: 3, goal: 0, streak: 0 }).under);
    expect(said('widget_word')).toBe(widgetWords({ words: 1, goal: 0, streak: 0 }).under);
    // Quiet on a day with writing.
    expect(t).toMatch(/\|\| wroteToday\(c\) \|\|/);
  });
});
