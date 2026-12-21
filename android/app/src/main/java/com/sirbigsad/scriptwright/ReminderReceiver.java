package com.sirbigsad.scriptwright;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Wakes for three things: the daily reminder's time, just after midnight (to draw the widget for
 * the new day), and the phone restarting, the app being updated or the clock being changed (all of
 * which make Android forget alarms or move them, so they are set again).
 */
public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (Today.ACTION_REMIND.equals(action)) {
            Today.remindIfDue(context);
            Today.armReminder(context);
            return;
        }
        Today.armReminder(context);
        TodayWidget.refresh(context);
        Today.armMidnight(context);
    }
}
