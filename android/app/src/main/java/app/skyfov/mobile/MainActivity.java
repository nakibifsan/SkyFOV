package app.skyfov.mobile;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableMaxRefreshRate();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this,
                new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                },
                PERMISSION_REQUEST_CODE
            );
        }
    }

    private void enableMaxRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        Window window = getWindow();
        if (window == null) return;
        Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            ? getDisplay()
            : window.getWindowManager().getDefaultDisplay();
        if (display == null) return;

        Display.Mode[] modes = display.getSupportedModes();
        Display.Mode bestMode = null;
        float maxHz = 0f;
        for (Display.Mode mode : modes) {
            if (mode.getRefreshRate() > maxHz) {
                maxHz = mode.getRefreshRate();
                bestMode = mode;
            }
        }
        if (bestMode != null) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.preferredDisplayModeId = bestMode.getModeId();
            params.preferredRefreshRate = bestMode.getRefreshRate();
            window.setAttributes(params);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        enableMaxRefreshRate();
    }
}
