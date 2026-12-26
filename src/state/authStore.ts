import { create } from 'zustand';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { setAuthToken, ApiError } from '@/lib/api';
import { displayInitials, displayName } from '@/lib/initials';
import * as authApi from '@/services/auth';
import { registerDevice, unregisterDevice } from '@/services/push';
import { getLocaleLanguage, registerAuthAccessor } from '@/state/storeAccess';
import type { AuthSession, AuthMe } from '@/services/types';

export type AuthUser = {
  id: string;
  /** Raw value — EMPTY until the user sets one in Profile (sign-up only asks for
   *  a phone). Use `displayName` for anything shown on screen. */
  name: string;
  phone: string; // full E.164, e.g. +9647501234567
  email?: string;
  /** The name if set, otherwise the phone number. Computed once here so no screen
   *  has to decide, and they cannot disagree with each other. */
  displayName: string;
  initials: string;
  isAdmin?: boolean;
  isLoyalty?: boolean;
  createdAt?: string | null;
  subjectType?: 'user' | 'admin';
  notificationsEnabled?: boolean;
};

const USER_KEY = 'tulip.auth';
const TOKEN_KEY = 'tulip.auth.token';

// --- Token storage adapter --------------------------------------------------
// The bearer token is sensitive, so on native it lives in the platform
// keychain/keystore via expo-secure-store. SecureStore is unavailable on web,
// where we keep using AsyncStorage. The non-sensitive USER_KEY profile blob
// stays in AsyncStorage on all platforms.
const isWeb = Platform.OS === 'web';

const tokenStorage = {
  async get(): Promise<string | null> {
    if (isWeb) return AsyncStorage.getItem(TOKEN_KEY);
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (token !== null) return token;
    // One-time migration: older builds persisted the token in AsyncStorage.
    // Adopt it into SecureStore so already-signed-in users stay signed in,
    // then drop the plaintext copy.
    const legacy = await AsyncStorage.getItem(TOKEN_KEY);
    if (legacy) {
      await SecureStore.setItemAsync(TOKEN_KEY, legacy);
      AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
    }
    return legacy;
  },
  set(token: string): Promise<void> {
    if (isWeb) return AsyncStorage.setItem(TOKEN_KEY, token);
    return SecureStore.setItemAsync(TOKEN_KEY, token);
  },
  async remove(): Promise<void> {
    // Belt and braces: clear both stores so no plaintext copy lingers.
    await Promise.all([
      isWeb ? Promise.resolve() : SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}),
      AsyncStorage.removeItem(TOKEN_KEY).catch(() => {}),
    ]);
  },
};

function userFromSession(s: AuthSession): AuthUser {
  return {
    id: s.id,
    name: s.name ?? '',
    phone: s.phone,
    email: s.email ?? undefined,
    displayName: displayName(s.name, s.phone),
    initials: displayInitials(s.name, s.phone),
    isAdmin: !!s.isAdmin,
    isLoyalty: !!s.isLoyalty,
    createdAt: s.createdAt ?? null,
    subjectType: s.subjectType,
  };
}

function userFromMe(m: AuthMe): AuthUser {
  return {
    id: m.id,
    name: m.name ?? '',
    phone: m.phone,
    email: m.email ?? undefined,
    displayName: displayName(m.name, m.phone),
    initials: displayInitials(m.name, m.phone),
    isAdmin: m.subjectType === 'admin',
    isLoyalty: !!m.isLoyalty,
    createdAt: m.createdAt ?? null,
    subjectType: m.subjectType,
    notificationsEnabled: m.notificationsEnabled !== false, // default ON when undefined
  };
}

function persist(user: AuthUser | null, token: string | null) {
  if (user) AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => {});
  else AsyncStorage.removeItem(USER_KEY).catch(() => {});
  if (token) tokenStorage.set(token).catch(() => {});
  else tokenStorage.remove().catch(() => {});
}

type AuthState = {
  user: AuthUser | null;
  token: string | null;
  hydrated: boolean;
  isAuthed: () => boolean;
  hydrate: () => Promise<void>;
  setSession: (session: AuthSession) => AuthUser;
  signInPassword: (input: { phone: string; password: string }) => Promise<AuthUser>;
  signInOtp: (input: { phone: string; verificationToken: string }) => Promise<AuthUser>;
  continueWithOtp: (input: { phone: string; verificationToken: string }) => Promise<{ user: AuthUser; isNewAccount: boolean }>;
  resetPassword: (input: { phone: string; verificationToken: string; newPassword: string }) => Promise<AuthUser>;
  signUp: (input: authApi.SignupInput) => Promise<AuthUser>;
  updateProfile: (patch: { name?: string; email?: string | null; notificationsEnabled?: boolean }) => Promise<AuthUser>;
  setNotificationsEnabled: (enabled: boolean) => Promise<void>;
  deleteAccount: () => Promise<void>;
  signOut: () => void;
  signOutEverywhere: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  hydrated: false,
  isAuthed: () => get().user !== null,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const [token, rawUser] = await Promise.all([
        tokenStorage.get(),
        AsyncStorage.getItem(USER_KEY),
      ]);
      if (token) {
        setAuthToken(token);
        // Show cached user immediately, then refresh from the server.
        if (rawUser) set({ user: JSON.parse(rawUser), token });
        else set({ token });
        try {
          const me = await authApi.fetchMe();
          const user = userFromMe(me);
          set({ user });
          // Roll the session forward on every open so an active user never hits
          // the token TTL (the durable-login guarantee). Best-effort: if refresh
          // fails we keep the still-valid current token.
          let liveToken = token;
          try {
            const refreshed = await authApi.refreshSession();
            if (refreshed?.accessToken) {
              liveToken = refreshed.accessToken;
              setAuthToken(liveToken);
              set({ token: liveToken });
            }
          } catch {
            // keep current token
          }
          persist(user, liveToken);
          // Re-register the device on every successful hydration. This catches
          // the upgrade case where a user was already signed in on an older build
          // (so setSession never fires this time) and means we'll surface iOS'
          // push-permission prompt on first launch of a build that has the
          // notifications module — even if the user never signs out + back in.
          // Idempotent: registerDevice silently no-ops if permission was denied.
          try {
            registerDevice({ locale: getLocaleLanguage() }).catch(() => {});
          } catch {
            // ignore
          }
        } catch (err) {
          // ONLY a real auth rejection ends the session — an invalid/expired
          // token or a deleted/deactivated subject (401/403). A transient
          // failure (offline, timeout, 5xx) MUST keep the cached session so the
          // user stays signed in across flaky launches and app updates
          // (previously ANY error here signed them out — the top sign-out bug).
          const status = err instanceof ApiError ? err.status : undefined;
          if (status === 401 || status === 403) {
            setAuthToken(null);
            set({ user: null, token: null });
            persist(null, null);
          }
          // else: keep the cached user + token already set above.
        }
      }
    } catch {
      // ignore storage errors
    }
    set({ hydrated: true });
  },

  setSession: (session) => {
    const user = userFromSession(session);
    setAuthToken(session.accessToken);
    set({ user, token: session.accessToken });
    persist(user, session.accessToken);
    // Fire-and-forget: register this device's push token + locale with the backend.
    // Locale is read lazily via storeAccess to avoid a require cycle.
    try {
      registerDevice({ locale: getLocaleLanguage() }).catch(() => {});
    } catch {
      // ignore — push registration must not block login UX
    }
    return user;
  },

  signInPassword: async (input) => get().setSession(await authApi.loginWithPassword(input)),
  signInOtp: async (input) => get().setSession(await authApi.loginWithOtp(input)),
  // One door: signs in if the account exists, creates it if not. Returns whether
  // the account was just created so the screen can pick its greeting.
  continueWithOtp: async (input) => {
    const session = await authApi.continueWithOtp(input);
    const user = get().setSession(session);
    return { user, isNewAccount: !!session.isNewAccount };
  },
  resetPassword: async (input) => get().setSession(await authApi.resetPassword(input)),
  signUp: async (input) => get().setSession(await authApi.signup(input)),

  updateProfile: async (patch) => {
    const me = await authApi.updateMe(patch);
    const user = userFromMe(me);
    set({ user });
    persist(user, get().token);
    return user;
  },

  // Optimistic toggle for the profile Notifications switch. Reverts on failure.
  setNotificationsEnabled: async (enabled) => {
    const prev = get().user;
    if (!prev) return;
    const optimistic = { ...prev, notificationsEnabled: enabled };
    set({ user: optimistic });
    persist(optimistic, get().token);
    try {
      const me = await authApi.updateMe({ notificationsEnabled: enabled });
      const user = userFromMe(me);
      set({ user });
      persist(user, get().token);
    } catch {
      // Revert
      set({ user: prev });
      persist(prev, get().token);
      throw new Error('Could not update notification preference');
    }
  },

  deleteAccount: async () => {
    // Sign out only once the server confirms. Signing out on a failure told
    // people their account was gone while it still existed.
    await authApi.deleteAccount();
    get().signOut();
  },

  signOut: () => {
    // Fire-and-forget device unregistration before we drop the token (the request
    // needs the bearer to identify the actor). Failure must not block sign-out.
    unregisterDevice().catch(() => {});
    setAuthToken(null);
    set({ user: null, token: null });
    persist(null, null);
  },

  /** Revoke every session for this account server-side, then clear this device.
   *  The local sign-out still runs even if the request fails — the user asked to
   *  be signed out, and leaving them logged in here would be the wrong answer. */
  signOutEverywhere: async () => {
    try {
      await authApi.logoutEverywhere();
    } finally {
      get().signOut();
    }
  },
}));

// Publish this store to the cycle-breaking accessor so localeStore can read it
// without a static import (and the corresponding require cycle).
registerAuthAccessor(useAuthStore);
