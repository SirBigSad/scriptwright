package com.sirbigsad.scriptwright;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.util.Calendar;

/**
 * What the widget and the daily reminder know: the numbers the app handed over the last time words
 * were counted, kept with their date. Everything shown is worked out again from that date, so a new
 * day starts at no words and a streak only counts while its last day is today or yesterday.
 * The same two rules are written and tested in src/features/today.ts (shownOn, nextFire).
 */
final class Today {
    static final String PREFS = "today";
    static final String ACTION_REMIND = "com.sirbigsad.scriptwright.REMIND";
    static final String ACTION_MIDNIGHT = "com.sirbigsad.scriptwright.MIDNIGHT";
    static final String CHANNEL = "writing";
    static final int NOTE_ID = 4101;
    private static final int REQ_REMIND = 1;
    private static final int REQ_MIDNIGHT = 2;
    private static final int REQ_OPEN_NOTE = 3;
    static final int REQ_OPEN_WIDGET = 4;

    private Today() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The phone's own calendar day, written like the app writes it: 2026-03-09. */
    static String today() {
        return LocalDate.now().toString();
    }

    private static String yesterday() {
        return LocalDate.now().minusDays(1).toString();
    }

    private static boolean sameDay(Context c) {
        return today().equals(prefs(c).getString("day", ""));
    }

    static int words(Context c) {
        return sameDay(c) ? Math.max(0, prefs(c).getInt("words", 0)) : 0;
    }

    static int goal(Context c) {
        return Math.max(0, prefs(c).getInt("goal", 0));
    }

    static int streak(Context c) {
        String end = prefs(c).getString("streakEnd", "");
        boolean alive = end != null && !end.isEmpty() && (end.equals(today()) || end.equals(yesterday()));
        return alive ? Math.max(0, prefs(c).getInt("streak", 0)) : 0;
    }

    static boolean wroteToday(Context c) {
        return sameDay(c) && prefs(c).getBoolean("wrote", false);
    }

    /** The next time the clock shows this hour and minute: later today, or tomorrow when that has passed. */
    static long nextFire(long now, int hour, int minute) {
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(now);
        at.set(Calendar.HOUR_OF_DAY, hour);
        at.set(Calendar.MINUTE, minute);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= now) at.add(Calendar.DAY_OF_YEAR, 1);
        return at.getTimeInMillis();
    }

    private static PendingIntent toReceiver(Context c, String action, int request) {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, request, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Opens the app the way its icon does. */
    static PendingIntent openApp(Context c, int request) {
        Intent i = new Intent(c, MainActivity.class)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, request, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Sets (or, when the reminder is off, takes away) the alarm for the next reminder. It is the
     * kind of alarm that needs no special permission: Android may deliver it a few minutes late.
     * It is set again each time it goes off, after a restart, and when the clock is changed.
     */
    static void armReminder(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = toReceiver(c, ACTION_REMIND, REQ_REMIND);
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("remind", false)) {
            am.cancel(pi);
            return;
        }
        long when = nextFire(System.currentTimeMillis(), p.getInt("remindHour", 19), p.getInt("remindMinute", 0));
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
    }

    /** While a widget is on the home screen: draw it again just after midnight, so the new day shows no words. */
    static void armMidnight(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = toReceiver(c, ACTION_MIDNIGHT, REQ_MIDNIGHT);
        int[] ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (ids == null || ids.length == 0) {
            am.cancel(pi);
            return;
        }
        // Does not wake a sleeping phone: it is delivered when the phone next wakes, which is before anyone can look.
        am.set(AlarmManager.RTC, nextFire(System.currentTimeMillis(), 0, 0) + 5000, pi);
    }

    static boolean notificationsAllowed(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.areNotificationsEnabled();
    }

    /** The reminder's time has come: says so, but only if nothing was written today, and once a day at most. */
    static void remindIfDue(Context c) {
        SharedPreferences p = prefs(c);
        String day = today();
        if (!p.getBoolean("remind", false) || wroteToday(c) || day.equals(p.getString("remindedDay", ""))) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, c.getString(R.string.reminder_channel), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(c.getString(R.string.reminder_channel_about));
        nm.createNotificationChannel(channel);
        int streak = streak(c);
        String text = streak > 1
            ? c.getString(R.string.reminder_text_streak, streak)
            : c.getString(R.string.reminder_text);
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_write)
            .setContentTitle(c.getString(R.string.reminder_title))
            .setContentText(text)
            .setColor(c.getColor(R.color.terra))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(openApp(c, REQ_OPEN_NOTE))
            .setAutoCancel(true)
            .build();
        try {
            nm.notify(NOTE_ID, n);
            p.edit().putString("remindedDay", day).apply();
        } catch (SecurityException e) {
            // Notifications were switched off between the check and now: nothing to show.
        }
    }

    /** Takes the reminder off the screen (the writer has written, or switched it off). */
    static void clearReminder(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTE_ID);
    }
}
