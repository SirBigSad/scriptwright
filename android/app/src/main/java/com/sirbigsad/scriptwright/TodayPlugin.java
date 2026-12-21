package com.sirbigsad.scriptwright;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * How the web part of the app reaches the widget and the daily reminder. It is reached only from
 * src/platform/capacitor.ts. Nothing from a script passes through here: only numbers and dates.
 */
@CapacitorPlugin(
    name = "Today",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class TodayPlugin extends Plugin {

    /** Words counted: keep the numbers with their day, and draw the widget again. */
    @PluginMethod
    public void set(PluginCall call) {
        Context c = getContext();
        String day = call.getString("day", "");
        if (day == null || !day.matches("\\d{4}-\\d{2}-\\d{2}")) {
            call.reject("day");
            return;
        }
        String end = call.getString("streakEnd", "");
        boolean wrote = Boolean.TRUE.equals(call.getBoolean("wrote", false));
        Today.prefs(c).edit()
            .putString("day", day)
            .putInt("words", Math.max(0, call.getInt("words", 0)))
            .putInt("goal", Math.max(0, call.getInt("goal", 0)))
            .putInt("streak", Math.max(0, call.getInt("streak", 0)))
            .putString("streakEnd", end == null ? "" : end)
            .putBoolean("wrote", wrote)
            .apply();
        TodayWidget.refresh(c);
        Today.armMidnight(c);
        // Written today: a reminder still on the screen has done its work.
        if (wrote && day.equals(Today.today())) Today.clearReminder(c);
        call.resolve();
    }

    /** Switches the daily reminder on or off and sets its time. */
    @PluginMethod
    public void reminder(PluginCall call) {
        Context c = getContext();
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        int hour = Math.max(0, Math.min(23, call.getInt("hour", 19)));
        int minute = Math.max(0, Math.min(59, call.getInt("minute", 0)));
        SharedPreferences.Editor e = Today.prefs(c).edit()
            .putBoolean("remind", on)
            .putInt("remindHour", hour)
            .putInt("remindMinute", minute)
            // A changed time may speak again today; "once a day" only guards against a clock change setting it off twice.
            .remove("remindedDay");
        e.apply();
        Today.armReminder(c);
        if (!on) Today.clearReminder(c);
        call.resolve();
    }

    /**
     * While a PIN is set in the app: no screenshots, and a blank card in the list of recent apps.
     * Kept in the preferences too, so MainActivity can set it before the first frame is drawn.
     */
    @PluginMethod
    public void secure(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        Today.prefs(getContext()).edit().putBoolean("secure", on).apply();
        final Activity a = getActivity();
        if (a == null) {
            call.resolve();
            return;
        }
        // A window's flags may only be changed on the main thread.
        a.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                call.resolve();
            }
        });
    }

    /** Whether Android lets this app show notifications right now. */
    @PluginMethod
    public void allowed(PluginCall call) {
        answer(call);
    }

    /** Asks Android for leave to show notifications (Android 13 and later ask the writer; older ones need no asking). */
    @PluginMethod
    public void ask(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("notifications", call, "asked");
            return;
        }
        answer(call);
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        answer(call);
    }

    private void answer(PluginCall call) {
        JSObject r = new JSObject();
        r.put("allowed", Today.notificationsAllowed(getContext()));
        call.resolve(r);
    }
}
