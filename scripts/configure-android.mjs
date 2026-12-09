import fs from 'node:fs';
import path from 'node:path';

console.log('=== APK Forge CI: Configurazione Android WebView, AndroidX, Material & Gradle ===');

const manifestJsonPath = path.resolve('www/vendor-manifest.json');
let caps = {};
if (fs.existsSync(manifestJsonPath)) {
  const data = JSON.parse(fs.readFileSync(manifestJsonPath, 'utf8'));
  caps = data.detectedCapabilities || {};
}

const androidManifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(androidManifestPath)) {
  let xml = fs.readFileSync(androidManifestPath, 'utf8');

  if (!xml.includes('android:hardwareAccelerated')) {
    xml = xml.replace('<application', '<application android:hardwareAccelerated="true" android:usesCleartextTraffic="true"');
  }

  const requiredPermissions = new Set(['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE']);
  if (caps.audio) requiredPermissions.add('android.permission.MODIFY_AUDIO_SETTINGS');
  if (caps.geolocation) {
    requiredPermissions.add('android.permission.ACCESS_FINE_LOCATION');
    requiredPermissions.add('android.permission.ACCESS_COARSE_LOCATION');
  }
  if (caps.camera) {
    requiredPermissions.add('android.permission.CAMERA');
    requiredPermissions.add('android.permission.RECORD_AUDIO');
  }
  if (caps.vibration) requiredPermissions.add('android.permission.VIBRATE');

  const permTags = Array.from(requiredPermissions)
    .filter(p => !xml.includes(p))
    .map(p => `    <uses-permission android:name="${p}" />`)
    .join('\n');

  if (permTags) {
    xml = xml.replace('</manifest>', `${permTags}\n</manifest>`);
  }

  fs.writeFileSync(androidManifestPath, xml, 'utf8');
  console.log('[OK] AndroidManifest.xml aggiornato con hardwareAccelerated e permessi.');
}

function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(path.resolve('android/app/src/main/java'));
if (mainActivityPath) {
  let javaCode = fs.readFileSync(mainActivityPath, 'utf8');
  if (!javaCode.includes('WebSettings')) {
    javaCode = javaCode.replace(
      'import com.getcapacitor.BridgeActivity;',
      `import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;`
    );
    javaCode = javaCode.replace(
      /public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}/,
      `public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
    }
}`
    );
    fs.writeFileSync(mainActivityPath, javaCode, 'utf8');
    console.log('[OK] MainActivity.java potenziata per WebView ad alte prestazioni.');
  }
}

const appBuildGradlePath = path.resolve('android/app/build.gradle');
if (fs.existsSync(appBuildGradlePath)) {
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf8');
  if (!gradle.includes('APK_FORGE_ANDROID_LIBS_STACK')) {
    gradle += `

// APK_FORGE_ANDROID_LIBS_STACK: Librerie AndroidX, WebKit & Material pre-integrate + protezione conflitti
dependencies {
    implementation 'androidx.webkit:webkit:1.12.1'
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'com.google.android.material:material:1.12.0'
    implementation 'androidx.core:core-ktx:1.13.1'
}

configurations.all {
    resolutionStrategy {
        force 'org.jetbrains.kotlin:kotlin-stdlib:1.9.22'
        force 'org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.22'
        force 'org.jetbrains.kotlin:kotlin-stdlib-jdk8:1.9.22'
    }
}
`;
    fs.writeFileSync(appBuildGradlePath, gradle, 'utf8');
    console.log('[OK] Librerie AndroidX/Material e regole anti-conflitto Gradle aggiunte in android/app/build.gradle.');
  }
}
