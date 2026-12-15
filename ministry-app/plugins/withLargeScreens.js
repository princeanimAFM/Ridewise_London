// Large screens (Google Play's recommendation). app.json keeps "orientation": "portrait" for iPhones, which would also
// lock the Android activity to portrait. Google Play asks apps not to restrict orientation or resizing so they work on
// tablets, foldables and Chromebooks (Android 16 ignores those restrictions on large screens anyway), so this removes the
// lock from the Android activity; phones are kept upright at run time instead (src/lib/orientation.ts).
// It also keeps "portrait screen" an optional hardware feature, so no device is refused the app because of it.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

module.exports = function withLargeScreens(config) {
  return withAndroidManifest(config, (cfg) => {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    delete main.$['android:screenOrientation'];
    delete main.$['android:resizeableActivity'];
    const manifest = cfg.modResults.manifest;
    const features = (manifest['uses-feature'] = manifest['uses-feature'] ?? []);
    const portrait = features.find((f) => f.$['android:name'] === 'android.hardware.screen.portrait');
    if (portrait) portrait.$['android:required'] = 'false';
    else features.push({ $: { 'android:name': 'android.hardware.screen.portrait', 'android:required': 'false' } });
    return cfg;
  });
};
