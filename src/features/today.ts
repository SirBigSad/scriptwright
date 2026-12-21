// What the phone's home-screen widget and the daily reminder need to know, and the sums they do.
// Pure. The Android side (android/app/src/main/java/.../Today.java) follows the same two rules,
// `shownOn` and `nextFire`; this file is where they are tested.
import { dayOf, streak } from './stats';
import type { TodayData } from '../platform/types';
import type { Days } from './stats';

/**
 * What is handed to the phone whenever words are counted, and when the app starts. The phone keeps
 * it with its date, because the widget and the reminder must stay honest after midnight while the
 * app is closed.
 */
export type { TodayData } from '../platform/types';

const shift = (day: string, n: number): string => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y, m - 1, d + n)); };

export function todayData(days: Days, today: string, goal: number): TodayData {
  const n = streak(days, today, goal);
  const met = (days[today] ?? 0) >= Math.max(1, goal);
  return {
    day: today, words: Math.max(0, Math.round(days[today] ?? 0)), goal: Math.max(0, Math.round(goal) || 0),
    streak: n, streakEnd: n ? (met ? today : shift(today, -1)) : '',
    wrote: Object.prototype.hasOwnProperty.call(days, today) && days[today] !== 0,
  };
}

/**
 * What the widget shows on `today` from numbers that may be from an earlier day: a new day starts
 * at no words, and a streak still counts only while its last day is today or yesterday.
 */
export function shownOn(data: TodayData, today: string): { words: number; goal: number; streak: number; wrote: boolean } {
  const same = data.day === today;
  const alive = !!data.streakEnd && (data.streakEnd === today || data.streakEnd === shift(today, -1));
  return { words: same ? Math.max(0, data.words) : 0, goal: data.goal, streak: alive ? data.streak : 0, wrote: same && data.wrote };
}

/** The widget's two lines of words under the number. */
export function widgetWords(s: { words: number; goal: number; streak: number }): { under: string; streak: string } {
  return {
    under: s.goal > 0 ? `of ${s.goal} words today` : s.words === 1 ? 'word today' : 'words today',
    streak: s.streak > 1 ? `${s.streak} days in a row` : s.streak === 1 ? '1 day in a row' : 'No streak yet',
  };
}

// ---------- the reminder ----------
/** The time of day as minutes after midnight, from "07:30". Null when it is not a time. */
export function minutesOf(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(text.trim());
  if (!m) return null;
  const h = +m[1], min = +m[2];
  return h < 24 && min < 60 ? h * 60 + min : null;
}
/** "07:30", for a time field. */
export const timeText = (minutes: number): string => { const t = tidyMinutes(minutes); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
/** A time the reminder can use; anything else becomes 7 in the evening. */
export function tidyMinutes(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1440 ? Math.floor(v) : 19 * 60;
}
/** The time as the writer's own clock would say it ("7:00 PM", "19:00"). */
export function timeSaid(minutes: number, locale?: string): string {
  const t = tidyMinutes(minutes);
  return new Date(2000, 0, 1, Math.floor(t / 60), t % 60).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}
/** The next time the clock shows `minutes` after `now`: later today, or tomorrow when that has passed. */
export function nextFire(now: Date, minutes: number): Date {
  const t = tidyMinutes(minutes);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(t / 60), t % 60, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}
/** Whether the reminder speaks when its time comes: only when nothing was written that day. */
export const shouldRemind = (data: TodayData | null, today: string): boolean => !data || !shownOn(data, today).wrote;
/** Said in Settings when Android would not let the app show notifications, so the switch went back off. */
export const REMIND_REFUSED = 'The reminder is off because Android did not let Scriptwright show notifications. To allow them: the phone’s Settings, Apps, Scriptwright, Notifications. Then turn the reminder on again here.';
