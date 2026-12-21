package com.sirbigsad.scriptwright;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugin for the home-screen widget and the daily reminder. It must be named before the bridge starts.
        registerPlugin(TodayPlugin.class);
        // A PIN is set in the app: keep the window out of screenshots and the recent-apps picture from the start.
        if (Today.prefs(this).getBoolean("secure", false)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
