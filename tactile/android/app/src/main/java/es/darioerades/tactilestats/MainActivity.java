package es.darioerades.tactilestats;

import android.graphics.Rect;
import android.os.Build;
import android.view.View;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import java.util.Collections;

public class MainActivity extends BridgeActivity {
    // Pantalla completa y sin el gesto de volver en los bordes, que cortaría los saques
    @Override
    public void onWindowFocusChanged(boolean conFoco) {
        super.onWindowFocusChanged(conFoco);
        if (!conFoco) return;
        View raiz = getWindow().getDecorView();
        WindowInsetsControllerCompat barras = WindowCompat.getInsetsController(getWindow(), raiz);
        barras.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        barras.hide(WindowInsetsCompat.Type.systemBars());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            raiz.setSystemGestureExclusionRects(Collections.singletonList(new Rect(0, 0, raiz.getWidth(), raiz.getHeight())));
        }
    }
}
