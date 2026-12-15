import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useAppleSignIn, useAuth } from '@/lib/auth';
import { useContent } from '@/lib/liveContent';
import { friendlyError } from '@/lib/supabase';
import { markWelcomeDone } from '@/lib/welcome';
import { Button } from '@/components/ui';
import { fonts, radius, shade, space, useTheme } from '@/theme';
import { useHomePhoto } from '@/lib/homePhoto';

/** Shown the first time the app opens: sign in, create an account, or continue as a guest. */
export default function Welcome() {
  const ministry = useContent();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { session, signInWithGoogle, signInWithApple } = useAuth();
  const apple = useAppleSignIn();
  const [busy, setBusy] = useState<'' | 'google' | 'apple'>('');
  const [error, setError] = useState('');

  // Signed in (here, or on the sign-in screens opened from here): go to the app.
  useEffect(() => {
    if (!session) return;
    markWelcomeDone();
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
  }, [session]);

  const run = async (which: 'google' | 'apple', signIn: () => Promise<void>) => {
    setBusy(which);
    setError('');
    try {
      await signIn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy('');
    }
  };

  const guest = () => {
    markWelcomeDone();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const homePhoto = useHomePhoto();
  const src = typeof homePhoto === 'string' ? { uri: homePhoto } : homePhoto;
  const logo = typeof ministry.logo === 'string' ? { uri: ministry.logo } : ministry.logo;

  return (
    <View style={{ flex: 1, backgroundColor: shade(t, 1) }}>
      <Image source={src as never} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
      <LinearGradient colors={[shade(t, 0.05), shade(t, 0.55), shade(t, 0.97)]} locations={[0, 0.4, 0.75]} style={StyleSheet.absoluteFill} />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.lg }]}>
        <View style={{ flex: 1 }} />
        <View style={styles.inner}>
          <Image source={logo as never} style={styles.logo} contentFit="cover" />
          <View style={[styles.pill, { borderColor: t.gold }]}>
            <Text style={[styles.pillText, { color: t.gold }]}>
              {ministry.themeOfTheYear.year} · {ministry.themeOfTheYear.title.toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.kicker, { color: t.gold }]}>WELCOME TO</Text>
          <Text style={styles.title}>{ministry.name}</Text>
          <Text style={[styles.sub, { color: t.onPrimaryMuted }]}>
            Sign in to get announcements, the newsletter and a personal welcome from the AFM family.
          </Text>

          {!!error && <Text style={styles.error}>{error}</Text>}

          {apple && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={radius.md}
              onPress={() => run('apple', signInWithApple)}
              style={styles.apple}
            />
          )}
          {ministry.backend.googleSignIn && (
            <Button label={busy === 'google' ? 'Opening Google…' : 'Continue with Google'} icon="logo-google" variant="gold" onPress={() => run('google', signInWithGoogle)} style={styles.button} />
          )}
          <Button label="Sign in with email" icon="mail-outline" onPress={() => router.push('/account')} style={[styles.button, { backgroundColor: t.primary, borderColor: t.primary }]} />
          <Button label="Create an account" icon="person-add-outline" variant="outline" color="#FFFFFF" onPress={() => router.push('/account/sign-up')} style={[styles.button, styles.outline]} />

          <Pressable onPress={guest} style={styles.guest} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.guestText}>Continue without an account</Text>
          </Pressable>
          {busy && <ActivityIndicator color={t.gold} />}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space.lg },
  inner: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  logo: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFFFFF', marginBottom: space.md },
  pill: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: space.md },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  kicker: { fontSize: 13, fontWeight: '700', letterSpacing: 2 },
  title: { color: '#FFFFFF', fontFamily: fonts.serif, fontSize: 38, fontWeight: '700', marginTop: 2 },
  sub: { fontSize: 16, lineHeight: 23, marginTop: space.sm, marginBottom: space.lg },
  error: { color: '#FFB4AB', marginBottom: space.sm },
  button: { marginBottom: space.sm, borderRadius: radius.md, paddingVertical: 14 },
  // Apple's own button: its colour and corners come from its props; it needs a set height and width
  apple: { width: '100%', height: 50, marginBottom: space.sm },
  outline: { borderColor: 'rgba(255,255,255,0.6)' },
  guest: { alignSelf: 'center', paddingVertical: space.md },
  guestText: { color: '#FFFFFF', fontWeight: '600', textDecorationLine: 'underline' },
});
