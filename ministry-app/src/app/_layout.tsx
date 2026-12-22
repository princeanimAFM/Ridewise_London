import Stack from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '@/theme';
import { PlayerProvider } from '@/lib/player';
import { AuthProvider } from '@/lib/auth';
import { maybeAskForReview } from '@/lib/review';
import { refreshNotifications, supported as notificationsSupported } from '@/lib/notifications';
import { syncContent } from '@/lib/contentSync';
import { notificationTarget } from '@/lib/notificationRoutes';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { usePhonePortrait } from '@/lib/orientation';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Linking } from 'react-native';

export default function RootLayout() {
  const t = useTheme();
  usePhonePortrait();
  useEffect(() => {
    maybeAskForReview();
    // Daily quotes are scheduled after the latest quotes have loaded.
    syncContent().finally(refreshNotifications);
    if (!notificationsSupported) return;
    // Tapping a notification opens the matching screen.
    const open = (response: Notifications.NotificationResponse | null) => {
      const target = notificationTarget(response?.notification.request.content.data?.url);
      if (!target) return;
      if (target.kind === 'screen') router.push(target.path as never);
      // Telegram posts and a few trusted sites open in their own app (t.me opens Telegram).
      else Linking.openURL(target.url).catch(() => {});
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
  return (
    <AuthProvider>
    <PlayerProvider>
      <StatusBar style="light" />
      <UpdatePrompt />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.glass && t.backdrop ? t.backdrop[0] : t.primary },
          headerShadowVisible: !t.glass,
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: t.background },
          headerBackTitle: 'Back',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="sermon/[id]" options={{ title: 'Sermon' }} />
        <Stack.Screen name="episode/[id]" options={{ title: 'Sermon' }} />
        <Stack.Screen name="biography" options={{ title: 'Biography' }} />
        <Stack.Screen name="handbook" options={{ title: 'The AFM Handbook' }} />
        <Stack.Screen name="assistant" options={{ title: 'AFM Assistant' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
        <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
        <Stack.Screen name="quotes" options={{ title: 'Quotes' }} />
        <Stack.Screen name="bible/[book]" options={{ title: 'Bible' }} />
        <Stack.Screen name="bible/read" options={{ title: 'Bible' }} />
        <Stack.Screen name="bible/search" options={{ title: 'Search the Bible' }} />
        <Stack.Screen name="bible/concordance" options={{ title: 'Concordance' }} />
        <Stack.Screen name="bible/strongs" options={{ title: 'Hebrew & Greek' }} />
        <Stack.Screen name="bible/intro" options={{ title: 'Introduction' }} />
        <Stack.Screen name="bible/studies" options={{ title: 'Bible studies' }} />
        <Stack.Screen name="bible/dictionary" options={{ title: 'Bible dictionary' }} />
        <Stack.Screen name="bible/commentary" options={{ title: 'Commentary' }} />
        <Stack.Screen name="bible/map" options={{ title: 'Bible maps' }} />
        <Stack.Screen name="bible/study" options={{ title: 'Bible study' }} />
        <Stack.Screen name="manage-studies" options={{ title: 'Bible studies' }} />
        <Stack.Screen name="bible/saved" options={{ title: 'Highlights & Notes' }} />
        <Stack.Screen name="bible/versions" options={{ title: 'Bible Versions' }} />
        <Stack.Screen name="account/index" options={{ title: 'My Account' }} />
        <Stack.Screen name="account/sign-up" options={{ title: 'Create Account' }} />
        <Stack.Screen name="account/forgot" options={{ title: 'Password' }} />
        <Stack.Screen name="subscribe" options={{ title: 'Newsletter' }} />
        <Stack.Screen name="announcements" options={{ title: 'Announcements' }} />
        <Stack.Screen name="admin" options={{ title: 'Owner Dashboard' }} />
        <Stack.Screen name="admins" options={{ title: 'Admins' }} />
        <Stack.Screen name="live-requests" options={{ title: 'Prayer Requests' }} />
        <Stack.Screen name="live-reports" options={{ title: 'Reported Comments' }} />
        <Stack.Screen name="subscribers" options={{ title: 'Subscribers' }} />
        <Stack.Screen name="library/index" options={{ title: 'Library' }} />
        <Stack.Screen name="library/[id]" options={{ title: 'Library' }} />
        <Stack.Screen name="manage/index" options={{ title: 'Edit App Content' }} />
        <Stack.Screen name="manage/[section]" options={{ title: 'Edit' }} />
        <Stack.Screen name="give" options={{ title: 'Give' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="live" options={{ title: 'Live' }} />
        <Stack.Screen name="book/[id]" options={{ title: 'Book' }} />
        <Stack.Screen name="fragrance/[id]" options={{ title: 'Fragrance' }} />
        <Stack.Screen name="about" options={{ title: 'About Ministry' }} />
        <Stack.Screen name="connect" options={{ title: 'Contact Us' }} />
        <Stack.Screen name="archive" options={{ title: 'Archive' }} />
        <Stack.Screen name="prayer" options={{ title: 'Prayer Request' }} />
      </Stack>
    </PlayerProvider>
    </AuthProvider>
  );
}
