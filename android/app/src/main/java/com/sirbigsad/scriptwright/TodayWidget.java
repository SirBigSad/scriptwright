package com.sirbigsad.scriptwright;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

/**
 * The home-screen widget: today's words, the goal if there is one, and the streak. Tapping it opens
 * the app. It only reads what the app handed over (see Today); it never opens a script itself.
 */
public class TodayWidget extends AppWidgetProvider {

    static RemoteViews views(Context c) {
        int words = Today.words(c);
        int goal = Today.goal(c);
        int streak = Today.streak(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        v.setTextViewText(R.id.widget_words, String.valueOf(words));
        String under = goal > 0
            ? c.getString(R.string.widget_of_goal, goal)
            : c.getString(words == 1 ? R.string.widget_word : R.string.widget_words);
        v.setTextViewText(R.id.widget_under, under);
        if (goal > 0) {
            v.setViewVisibility(R.id.widget_bar, View.VISIBLE);
            v.setProgressBar(R.id.widget_bar, goal, Math.min(goal, words), false);
        } else {
            v.setViewVisibility(R.id.widget_bar, View.GONE);
        }
        String run = streak > 1
            ? c.getString(R.string.widget_streak_days, streak)
            : c.getString(streak == 1 ? R.string.widget_streak_one : R.string.widget_streak_none);
        v.setTextViewText(R.id.widget_streak, run);
        v.setOnClickPendingIntent(R.id.widget_root, Today.openApp(c, Today.REQ_OPEN_WIDGET));
        return v;
    }

    /** Draws every Scriptwright widget on the home screen again. */
    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (ids != null && ids.length > 0) m.updateAppWidget(ids, views(c));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        if (ids != null && ids.length > 0) manager.updateAppWidget(ids, views(context));
        Today.armMidnight(context);
    }

    @Override
    public void onEnabled(Context context) {
        Today.armMidnight(context);
    }

    @Override
    public void onDisabled(Context context) {
        Today.armMidnight(context);
    }
}
