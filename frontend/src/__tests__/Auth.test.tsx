import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { AuthModal } from '../components/auth/AuthModal';
import { UserMenu } from '../components/auth/UserMenu';

function TestConsumer() {
  const { mode, user, authModalOpen, openAuthModal, closeAuthModal } = useAuth();
  return (
    <div>
      <span data-testid="auth-mode">{mode}</span>
      <span data-testid="user-status">{user ? user.email : 'anonymous'}</span>
      <span data-testid="modal-status">{authModalOpen ? 'open' : 'closed'}</span>
      <button onClick={() => openAuthModal('signin')}>Open Sign In</button>
      <button onClick={() => openAuthModal('signup')}>Open Sign Up</button>
      <button onClick={closeAuthModal}>Close Modal</button>
    </div>
  );
}

describe('GhostFlow Supabase Authentication & UI Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('1. provides default local mode and closed modal in initial unauthenticated state', () => {
    render(
      <AuthProvider>
        <TestConsumer />
        <UserMenu />
        <AuthModal />
      </AuthProvider>
    );

    expect(screen.getByTestId('auth-mode')).toHaveTextContent('local');
    expect(screen.getByTestId('user-status')).toHaveTextContent('anonymous');
    expect(screen.getByTestId('modal-status')).toHaveTextContent('closed');
    expect(screen.getByText(/LOCAL MODE/i)).toBeInTheDocument();
    expect(screen.getByText(/Sign in \/ Cloud/i)).toBeInTheDocument();
  });

  it('2. opens AuthModal when Sign in / Cloud button is clicked', () => {
    render(
      <AuthProvider>
        <UserMenu />
        <AuthModal />
      </AuthProvider>
    );

    const signinButton = screen.getByRole('button', { name: /Sign in \/ Cloud/i });
    fireEvent.click(signinButton);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Sign in to GhostFlow/i })).toBeInTheDocument();
    expect(screen.getByText(/Continue with GitHub/i)).toBeInTheDocument();
    expect(screen.getByText(/Continue with Google/i)).toBeInTheDocument();
  });

  it('3. allows switching between Sign In, Create Account, and Forgot Password tabs', () => {
    render(
      <AuthProvider>
        <TestConsumer />
        <AuthModal />
      </AuthProvider>
    );

    // Open Sign In
    fireEvent.click(screen.getByText('Open Sign In'));
    expect(screen.getByRole('heading', { level: 2, name: /Sign in to GhostFlow/i })).toBeInTheDocument();

    // Switch to Create Account
    const createAccountTab = screen.getByRole('tab', { name: /Create Account/i });
    fireEvent.click(createAccountTab);
    expect(screen.getByRole('heading', { level: 2, name: /Create your account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();

    // Switch to Forgot Password
    const signInTab = screen.getByRole('tab', { name: /Sign In/i });
    fireEvent.click(signInTab);
    const forgotLink = screen.getByText(/Forgot password\?/i);
    fireEvent.click(forgotLink);
    expect(screen.getByRole('heading', { level: 2, name: /Reset your password/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Recovery Email/i })).toBeInTheDocument();
  });

  it('4. closes AuthModal when close button is clicked', () => {
    render(
      <AuthProvider>
        <TestConsumer />
        <AuthModal />
      </AuthProvider>
    );

    fireEvent.click(screen.getByText('Open Sign In'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const closeBtn = screen.getByLabelText(/Close dialog/i);
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
