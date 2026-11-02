import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { AuthModal } from '../components/auth/AuthModal';
import { UserMenu } from '../components/auth/UserMenu';

const mockExchangeCodeForSession = vi.fn();
const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockSignOut = vi.fn();

vi.mock('../supabase', () => {
  return {
    isSupabaseConfigured: true,
    SUPABASE_URL: 'https://test-project.supabase.co',
    SUPABASE_ANON_KEY: 'test-valid-anon-key',
    supabase: {
      auth: {
        exchangeCodeForSession: (...args: unknown[]) => mockExchangeCodeForSession(...args),
        getSession: (...args: unknown[]) => mockGetSession(...args),
        onAuthStateChange: (...args: unknown[]) => mockOnAuthStateChange(...args),
        signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
        signOut: (...args: unknown[]) => mockSignOut(...args),
      },
    },
    requireSupabase: () => ({
      auth: {
        exchangeCodeForSession: mockExchangeCodeForSession,
        getSession: mockGetSession,
        onAuthStateChange: mockOnAuthStateChange,
      },
    }),
  };
});

function ConsumerHelper() {
  const { mode, user, loading, authError, signInWithOAuth } = useAuth();
  return (
    <div>
      <span data-testid="auth-loading">{loading ? 'loading' : 'ready'}</span>
      <span data-testid="auth-mode">{mode}</span>
      <span data-testid="auth-user">{user?.email || 'none'}</span>
      <span data-testid="auth-error">{authError || 'none'}</span>
      <button onClick={() => signInWithOAuth('github')}>Trigger GitHub OAuth</button>
    </div>
  );
}

describe('GitHub OAuth PKCE Callback & Session Persistence Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ profile: null, preferences: null }),
      })
    );
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('1. PKCE callback with ?code=...: exchanges code exactly once, establishes session, navigates to #workspace, and displays CLOUD MODE', async () => {
    // Clean PKCE callback URL without fragments
    window.history.pushState({}, '', '/?code=clean-pkce-code-456');

    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: 'supabase-jwt-token-123',
          user: {
            id: 'user-github-001',
            email: 'octocat@github.com',
            user_metadata: { user_name: 'octocat' },
          },
        },
      },
      error: null,
    });

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerHelper />
          <UserMenu />
        </AuthProvider>
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('ready');
      expect(screen.getByTestId('auth-mode')).toHaveTextContent('cloud');
    });

    expect(screen.getByTestId('auth-user')).toHaveTextContent('octocat@github.com');
    expect(screen.getByText(/CLOUD MODE/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /octocat/i })).toBeInTheDocument();

    // Verify exchangeCodeForSession was called exactly once with the clean code
    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('clean-pkce-code-456');

    // Verify query parameters were cleaned from URL
    expect(window.location.search).not.toContain('code=');
    // Verify application navigated to #workspace
    expect(window.location.hash).toBe('#workspace');
  });

  it('2. ensures signInWithOAuth uses clean http://localhost:5173/ redirect URL without #workspace fragment', async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });

    render(
      <AuthProvider>
        <ConsumerHelper />
      </AuthProvider>
    );

    const btn = screen.getByText('Trigger GitHub OAuth');
    await act(async () => {
      btn.click();
    });

    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1);
    const options = mockSignInWithOAuth.mock.calls[0][0].options;
    // Must be clean origin with trailing slash, NO #workspace in redirectTo
    expect(options.redirectTo).toBe(`${window.location.origin}/`);
    expect(options.redirectTo).not.toContain('#workspace');
  });

  it('2b. ensures clicking Continue with Google in AuthModal invokes signInWithOAuth with provider "google" and clean redirectTo', async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });

    render(
      <AuthProvider>
        <UserMenu />
        <AuthModal />
      </AuthProvider>
    );

    // Open Sign In dialog
    const openBtn = screen.getByRole('button', { name: /Sign in \/ Cloud/i });
    await act(async () => {
      openBtn.click();
    });

    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
    await act(async () => {
      googleBtn.click();
    });

    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
  });

  it('3. handles failed OAuth token exchange visibly without crashing, cleans URL, and stays in local mode', async () => {
    window.history.pushState({}, '', '/?code=bad-auth-code');

    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: null,
      error: { message: 'Invalid API key or token exchange failed' },
    });

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerHelper />
          <UserMenu />
          <AuthModal />
        </AuthProvider>
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('ready');
      expect(screen.getByTestId('auth-mode')).toHaveTextContent('local');
    });

    // Check error banner in AuthModal
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Invalid API key or token exchange failed/i
      );
    });

    expect(screen.getByText(/LOCAL MODE/i)).toBeInTheDocument();
    expect(screen.getByText(/Sign in \/ Cloud/i)).toBeInTheDocument();
    expect(window.location.search).not.toContain('code=bad-auth-code');
  });

  it('4. handles expired or rejected OAuth error in URL query without calling code exchange', async () => {
    window.history.pushState(
      {},
      '',
      '/?error=invalid_grant&error_description=Authorization+code+expired'
    );

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerHelper />
          <UserMenu />
          <AuthModal />
        </AuthProvider>
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('ready');
      expect(screen.getByRole('alert')).toHaveTextContent(/Authorization code expired/i);
    });

    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(screen.getByTestId('auth-mode')).toHaveTextContent('local');
    expect(window.location.search).not.toContain('error=');
  });

  it('5. preserves authenticated session on page reload using stored session without re-authenticating', async () => {
    window.history.pushState({}, '', '/#workspace');

    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: 'persisted-jwt-session',
          user: {
            id: 'persisted-user-99',
            email: 'persisted@ghostflow.dev',
            user_metadata: { full_name: 'Persisted Developer' },
          },
        },
      },
      error: null,
    });

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerHelper />
          <UserMenu />
        </AuthProvider>
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('ready');
      expect(screen.getByTestId('auth-mode')).toHaveTextContent('cloud');
    });

    expect(screen.getByTestId('auth-user')).toHaveTextContent('persisted@ghostflow.dev');
    expect(screen.getByText(/CLOUD MODE/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Persisted Developer/i })).toBeInTheDocument();
  });

  it('6. guarantees authorization code is exchanged exactly once across rapid re-renders', async () => {
    window.history.pushState({}, '', '/?code=single-use-code-999');

    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'token-single',
          user: { id: 'u-single', email: 'single@use.com' },
        },
      },
      error: null,
    });

    // Render first time
    const { unmount } = render(
      <AuthProvider>
        <ConsumerHelper />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
    });

    unmount();

    // Render second time with same code in history
    window.history.pushState({}, '', '/?code=single-use-code-999');
    render(
      <AuthProvider>
        <ConsumerHelper />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading')).toHaveTextContent('ready');
    });

    // Should NOT have called exchangeCodeForSession a second time
    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('7. sanitizes accidental access/refresh tokens in URL fragments so tokens are never exposed', async () => {
    window.history.pushState(
      {},
      '',
      '/#access_token=secret123&refresh_token=refresh456&token_type=bearer'
    );

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerHelper />
        </AuthProvider>
      );
    });

    // URL fragment must have been stripped of sensitive tokens
    expect(window.location.hash).not.toContain('access_token=');
    expect(window.location.hash).not.toContain('refresh_token=');
  });
});
