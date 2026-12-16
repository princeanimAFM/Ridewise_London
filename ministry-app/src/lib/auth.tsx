import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Profile = { first_name: string | null; last_name: string | null; phone: string | null; is_admin: boolean; avatar_url?: string | null };

type AuthContext = {
  session: Session | null;
  profile: Profile | null;
  /** True for the owner accounts (managing admins, giving and contact details). The database enforces this; the app only hides what wouldn't work. */
  isOwner: boolean;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  /** iPhone only (see useAppleSignIn). */
  signInWithApple: () => Promise<void>;
  /** Deletes the signed-in account and everything it saved, then signs out on this phone. */
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthContext | null>(null);

WebBrowser.maybeCompleteAuthSession();

// The Google redirect can reach both signInWithGoogle and the auth-callback screen;
// a code can only be exchanged once, so share one exchange per code.
const exchanges = new Map<string, Promise<void>>();
export function completeGoogleSignIn(code: string) {
  if (!supabase) return Promise.resolve();
  let p = exchanges.get(code);
  if (!p) {
    p = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw error;
    });
    exchanges.set(code, p);
  }
  return p;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(!!supabase);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!supabase || !s) {
      setIsOwner(false);
      return setProfile(null);
    }
    const { data } = await supabase.from('profiles').select('first_name, last_name, phone, is_admin, avatar_url').eq('id', s.user.id).maybeSingle();
    const p = (data as Profile) ?? { first_name: null, last_name: null, phone: null, is_admin: false, avatar_url: null };
    setProfile(p);
    if (p.is_admin) {
      const { data: owner } = await supabase.rpc('is_owner');
      setIsOwner(owner === true);
    } else setIsOwner(false);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      loadProfile(data.session).finally(() => setLoading(false));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      loadProfile(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signInWithGoogle = async () => {
    if (!supabase) throw new Error('Accounts are not set up yet.');
    if (Platform.OS === 'web') {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
      if (error) throw error;
      return;
    }
    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
    if (error) throw error;
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return; // cancelled
    const { queryParams } = Linking.parse(result.url);
    const code = typeof queryParams?.code === 'string' ? queryParams.code : undefined;
    const errorDescription = typeof queryParams?.error_description === 'string' ? queryParams.error_description : undefined;
    if (errorDescription) throw new Error(errorDescription);
    if (!code) throw new Error('Google sign-in did not complete. Please try again.');
    await completeGoogleSignIn(code);
  };

  // Sign in with Apple (iPhone). Apple requires it next to Google sign-in (App Review Guideline 4.8).
  // Apple gets a hash of a one-time random value and Supabase the value itself, so a stolen Apple token can't be replayed.
  const signInWithApple = async () => {
    if (!supabase) throw new Error('Accounts are not set up yet.');
    const nonce = Crypto.randomUUID();
    const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
    let credential: AppleAuthentication.AppleAuthenticationCredential;
    try {
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashed,
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return; // closed the Apple sheet
      throw e;
    }
    if (!credential.identityToken) throw new Error('Apple sign-in did not complete. Please try again.');
    const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce });
    if (error) throw error;
    // Apple shares the name only the first time someone signs in; keep it if the profile has no name yet.
    const first = credential.fullName?.givenName?.trim() || null;
    const last = credential.fullName?.familyName?.trim() || null;
    if (data.user && (first || last)) {
      const { data: p } = await supabase.from('profiles').select('first_name').eq('id', data.user.id).maybeSingle();
      if (!p?.first_name) {
        await supabase.from('profiles').update({ first_name: first, last_name: last }).eq('id', data.user.id);
        await loadProfile(data.session);
      }
    }
  };

  // Deleting an account: the profile photo first (files can only be removed through storage, and only by their owner),
  // then the database deletes the account, its profile, live-service comments, newsletter sign-up and sign-ins.
  const deleteAccount = async () => {
    if (!supabase || !session) throw new Error('Please sign in first.');
    const uid = session.user.id;
    const { data: files } = await supabase.storage.from('avatars').list(uid);
    const paths = (files ?? []).map((f) => `${uid}/${f.name}`);
    if (paths.length) {
      const { error } = await supabase.storage.from('avatars').remove(paths);
      if (error) throw error;
    }
    const { error } = await supabase.rpc('delete_my_account');
    if (error) throw error;
    // The account no longer exists, so only forget the sign-in on this phone.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    setSession(null);
    setProfile(null);
    setIsOwner(false);
  };

  const value: AuthContext = {
    session,
    profile,
    isOwner,
    loading,
    refreshProfile: () => loadProfile(session),
    signInWithGoogle,
    signInWithApple,
    deleteAccount,
    signOut: async () => {
      await supabase?.auth.signOut();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** True on an iPhone that can show Sign in with Apple (never on Android or the web). */
export function useAppleSignIn() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AppleAuthentication.isAvailableAsync().then(setAvailable, () => setAvailable(false));
  }, []);
  return available;
}

/** The name to greet the user by. */
export function displayName(profile: Profile | null, session: Session | null) {
  return profile?.first_name || (session?.user.user_metadata?.first_name as string | undefined) || session?.user.email?.split('@')[0] || 'Friend';
}
