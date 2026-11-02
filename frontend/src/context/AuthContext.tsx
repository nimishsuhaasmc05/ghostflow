import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../supabase';

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string | null;
}

export interface UserPreferences {
  theme: string;
  default_scan_mode: string;
  enable_ai_advisory: boolean;
  auto_detect_openapi: boolean;
}

export type AuthMode = 'local' | 'cloud';

export type AuthModalTab = 'signin' | 'signup' | 'forgot' | 'reset';

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  preferences: UserPreferences | null;
  loading: boolean;
  mode: AuthMode;
  isCloudConfigured: boolean;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  authError: string | null;
  clearAuthError: () => void;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  signInWithPassword: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithPassword: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ error: Error | null; needsEmailVerification: boolean }>;
  signInWithOAuth: (provider: 'google' | 'github') => Promise<{ error: Error | null }>;
  sendPasswordResetEmail: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  updatePreferences: (newPrefs: Partial<UserPreferences>) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE =
  (import.meta.env.VITE_GHOSTFLOW_API as string | undefined)?.replace(/\/$/, '') ||
  'http://127.0.0.1:8000';

// In-memory set of processed OAuth PKCE codes to guarantee exactly-once exchange
const processedCodes = new Set<string>();

export function isCodeAlreadyProcessed(code: string): boolean {
  if (processedCodes.has(code)) return true;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      return window.sessionStorage.getItem(`gf_oauth_code_${code}`) === '1';
    } catch {
      return false;
    }
  }
  return false;
}

export function markCodeProcessed(code: string): void {
  processedCodes.add(code);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(`gf_oauth_code_${code}`, '1');
    } catch {
      // Ignore storage errors in restricted private contexts
    }
  }
}

// Cleans OAuth query parameters from the browser URL without wiping legitimate hash routes.
// Ensures no access tokens, refresh tokens, or provider tokens remain in the URL.
export function cleanOAuthUrlParams(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const hadOauthParam =
    url.searchParams.has('code') ||
    url.searchParams.has('error') ||
    url.searchParams.has('error_description') ||
    url.searchParams.has('error_code');

  const hadTokenInHash =
    url.hash.includes('access_token=') ||
    url.hash.includes('refresh_token=') ||
    url.hash.includes('provider_token=');

  if (hadOauthParam || hadTokenInHash) {
    url.searchParams.delete('code');
    url.searchParams.delete('error');
    url.searchParams.delete('error_description');
    url.searchParams.delete('error_code');
    // If access/refresh tokens leaked into hash, sanitize completely; else preserve hash route
    const cleanHash = hadTokenInHash ? '' : url.hash;
    const search = url.searchParams.toString();
    const newRelativePathQuery =
      url.pathname + (search ? `?${search}` : '') + cleanHash;
    window.history.replaceState({}, document.title, newRelativePathQuery);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('signin');
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const openAuthModal = useCallback((tab: AuthModalTab = 'signin') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthError(null);
  }, []);

  // Fetch verified profile & preferences from GhostFlow FastAPI backend using Bearer token
  const fetchBackendProfile = useCallback(async (token: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.profile) {
          setProfile(data.profile);
        }
        if (data.preferences) {
          setPreferences(data.preferences);
        }
      }
    } catch (err) {
      console.warn('[GhostFlow Auth] Could not sync profile with backend:', err);
    }
  }, []);

  // Process OAuth PKCE exchange, listen for session changes, and restore active session
  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      try {
        const urlParams =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const errorParam = urlParams?.get('error');
        const errorDesc = urlParams?.get('error_description');
        const code = urlParams?.get('code');

        // Sanitize lingering token fragments in hash or query parameters from browser URL
        cleanOAuthUrlParams();

        if (!supabase) {
          if (mounted) {
            setSession(null);
            setUser(null);
          }
          return;
        }
        if (errorParam || errorDesc) {
          const message = errorDesc || errorParam || 'OAuth authentication failed.';
          console.error('[GhostFlow Auth] OAuth redirect error:', message);
          if (mounted) {
            setAuthError(message);
            setAuthModalTab('signin');
            setAuthModalOpen(true);
          }
          cleanOAuthUrlParams();
          const { data } = await supabase.auth.getSession();
          if (mounted) {
            setSession(data?.session ?? null);
            setUser(data?.session?.user ?? null);
          }
          return;
        }

        // 2. Check for OAuth authorization code in URL query and perform exactly-once exchange
        if (code) {
          if (!isCodeAlreadyProcessed(code)) {
            markCodeProcessed(code);
            try {
              const { data, error } = await supabase.auth.exchangeCodeForSession(code);
              if (error) {
                console.error('[GhostFlow Auth] OAuth PKCE exchange error:', error);
                if (mounted) {
                  setAuthError(error.message || 'Failed to exchange authorization code for session.');
                  setAuthModalTab('signin');
                  setAuthModalOpen(true);
                }
              } else if (data?.session) {
                if (mounted) {
                  setSession(data.session);
                  setUser(data.session.user);
                  if (data.session.access_token) {
                    await fetchBackendProfile(data.session.access_token);
                  }
                  // Proper URL navigation to #workspace upon confirmed session
                  if (typeof window !== 'undefined') {
                    window.location.hash = '#workspace';
                  }
                }
                return;
              }
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : 'Unexpected OAuth exchange error.';
              console.error('[GhostFlow Auth] Unexpected error during code exchange:', err);
              if (mounted) {
                setAuthError(errMsg);
                setAuthModalTab('signin');
                setAuthModalOpen(true);
              }
            }
          }
        }

        // 3. Normal session initialization (e.g. page reload or existing persisted token)
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('[GhostFlow Auth] getSession error:', error);
        }
        if (mounted) {
          setSession(data?.session ?? null);
          setUser(data?.session?.user ?? null);
          if (data?.session?.access_token) {
            await fetchBackendProfile(data.session.access_token);
          }
        }
      } catch (err: unknown) {
        console.warn('[GhostFlow Auth] Session initialization error:', err);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void initAuth();

    if (!supabase) {
      setLoading(false);
      return () => {
        mounted = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setUser(newSession?.user ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        setAuthModalTab('reset');
        setAuthModalOpen(true);
      }

      if (newSession?.access_token) {
        await fetchBackendProfile(newSession.access_token);
      } else {
        setProfile(null);
        setPreferences(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchBackendProfile]);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        return {
          error: new Error(
            'Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
          ),
        };
      }
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) return { error };
        setSession(data.session);
        setUser(data.user);
        if (data.session?.access_token) {
          await fetchBackendProfile(data.session.access_token);
        }
        return { error: null };
      } catch (err) {
        return { error: err as Error };
      }
    },
    [fetchBackendProfile]
  );

  const signUpWithPassword = useCallback(
    async (email: string, password: string, fullName?: string) => {
      if (!supabase) {
        return {
          error: new Error(
            'Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
          ),
          needsEmailVerification: false,
        };
      }
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName?.trim() || '',
            },
          },
        });
        if (error) return { error, needsEmailVerification: false };

        const needsEmailVerification = Boolean(data.user && !data.session);
        if (data.session) {
          setSession(data.session);
          setUser(data.user);
          if (data.session.access_token) {
            await fetchBackendProfile(data.session.access_token);
          }
        }
        return { error: null, needsEmailVerification };
      } catch (err) {
        return { error: err as Error, needsEmailVerification: false };
      }
    },
    [fetchBackendProfile]
  );

  const signInWithOAuth = useCallback(async (provider: 'google' | 'github') => {
    if (!supabase) {
      return {
        error: new Error(
          'Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
        ),
      };
    }
    try {
      const redirectOrigin =
        typeof window !== 'undefined' && window.location.origin
          ? window.location.origin
          : 'http://localhost:5173';
      // Clean redirect URL without URL fragments: http://localhost:5173/
      const redirectTo = `${redirectOrigin.replace(/\/$/, '')}/`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
        },
      });
      return { error };
    } catch (err) {
      return { error: err as Error };
    }
  }, []);

  const sendPasswordResetEmail = useCallback(async (email: string) => {
    if (!supabase) {
      return {
        error: new Error(
          'Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
        ),
      };
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/#reset-password` : undefined,
      });
      return { error };
    } catch (err) {
      return { error: err as Error };
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) {
      return {
        error: new Error(
          'Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
        ),
      };
    }
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      return { error };
    } catch (err) {
      return { error: err as Error };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('[GhostFlow Auth] Sign out error:', err);
      }
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setPreferences(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!session?.access_token) {
      return { error: new Error('Cannot delete account: not authenticated.') };
    }
    try {
      const res = await fetch(`${API_BASE}/api/auth/account`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || 'Failed to delete account on server.');
      }
      await signOut();
      return { error: null };
    } catch (err) {
      return { error: err as Error };
    }
  }, [session, signOut]);

  const updatePreferences = useCallback(
    async (newPrefs: Partial<UserPreferences>) => {
      if (!session?.access_token) return;
      try {
        const res = await fetch(`${API_BASE}/api/auth/preferences`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(newPrefs),
        });
        if (res.ok) {
          const updated = await res.json();
          setPreferences(updated);
        }
      } catch (err) {
        console.warn('[GhostFlow Auth] Preferences update error:', err);
      }
    },
    [session]
  );

  const refreshProfile = useCallback(async () => {
    if (session?.access_token) {
      await fetchBackendProfile(session.access_token);
    }
  }, [session, fetchBackendProfile]);

  const mode: AuthMode = user ? 'cloud' : 'local';

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        preferences,
        loading,
        mode,
        isCloudConfigured: isSupabaseConfigured,
        authModalOpen,
        authModalTab,
        authError,
        clearAuthError,
        openAuthModal,
        closeAuthModal,
        signInWithPassword,
        signUpWithPassword,
        signInWithOAuth,
        sendPasswordResetEmail,
        updatePassword,
        signOut,
        deleteAccount,
        updatePreferences,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const DEFAULT_AUTH_CONTEXT: AuthContextType = {
  user: null,
  session: null,
  profile: null,
  preferences: null,
  loading: false,
  mode: 'local',
  isCloudConfigured: false,
  authModalOpen: false,
  authModalTab: 'signin',
  authError: null,
  clearAuthError: () => {},
  openAuthModal: () => {},
  closeAuthModal: () => {},
  signInWithPassword: async () => ({
    error: new Error('Supabase authentication is not configured.'),
  }),
  signUpWithPassword: async () => ({
    error: new Error('Supabase authentication is not configured.'),
    needsEmailVerification: false,
  }),
  signInWithOAuth: async () => ({
    error: new Error('Supabase authentication is not configured.'),
  }),
  sendPasswordResetEmail: async () => ({
    error: new Error('Supabase authentication is not configured.'),
  }),
  updatePassword: async () => ({
    error: new Error('Supabase authentication is not configured.'),
  }),
  signOut: async () => {},
  deleteAccount: async () => ({
    error: new Error('Cannot delete account: not authenticated.'),
  }),
  updatePreferences: async () => {},
  refreshProfile: async () => {},
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  return context || DEFAULT_AUTH_CONTEXT;
}
