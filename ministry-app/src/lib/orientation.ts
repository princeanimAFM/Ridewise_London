import { useEffect } from 'react';
import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/**
 * Keeps the app upright on Android phones. The Android build doesn't lock its orientation (plugins/withLargeScreens.js),
 * so tablets, foldables and Chromebooks can use it either way round, as Google Play asks; screens narrower than 600dp
 * (phones) are locked to portrait here. iPhones are portrait-only from app.json.
 */
export function usePhonePortrait() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const apply = () => {
      const { width, height } = Dimensions.get('screen');
      const job =
        Math.min(width, height) < 600
          ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
          : ScreenOrientation.unlockAsync();
      job.catch(() => {});
    };
    apply();
    const sub = Dimensions.addEventListener('change', apply);
    return () => sub.remove();
  }, []);
}
