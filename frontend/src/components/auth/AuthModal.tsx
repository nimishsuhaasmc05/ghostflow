import React, { useState } from 'react';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth, AuthModalTab } from '../../context/AuthContext';

export function AuthModal() {
  const {
    authModalOpen,
    authModalTab,
    closeAuthModal,
    openAuthModal,
    signInWithPassword,
    signUpWithPassword,
    signInWithOAuth,
    sendPasswordResetEmail,
    updatePassword,
    authError,
    clearAuthError,
    isCloudConfigured,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const resetForm = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthError();
  };

  const handleTabSwitch = (tab: AuthModalTab) => {
    resetForm();
    openAuthModal(tab);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (authModalTab === 'signin') {
        const { error } = await signInWithPassword(email, password);
        if (error) {
          setErrorMsg(error.message);
        } else {
          closeAuthModal();
        }
      } else if (authModalTab === 'signup') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters long.');
          setLoading(false);
          return;
        }
        const { error, needsEmailVerification } = await signUpWithPassword(
          email,
          password,
          fullName
        );
        if (error) {
          setErrorMsg(error.message);
        } else if (needsEmailVerification) {
          setSuccessMsg(
            'Verification email sent! Please check your inbox and verify your email to finish signing up.'
          );
        } else {
          setSuccessMsg('Account created successfully!');
          setTimeout(() => closeAuthModal(), 1200);
        }
      } else if (authModalTab === 'forgot') {
        const { error } = await sendPasswordResetEmail(email);
        if (error) {
          setErrorMsg(error.message);
        } else {
          setSuccessMsg('Password reset instructions sent to your email.');
        }
      } else if (authModalTab === 'reset') {
        if (newPassword.length < 6) {
          setErrorMsg('New password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        if (newPassword !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          setLoading(false);
          return;
        }
        const { error } = await updatePassword(newPassword);
        if (error) {
          setErrorMsg(error.message);
        } else {
          setSuccessMsg('Password updated successfully! You can now sign in.');
          setTimeout(() => handleTabSwitch('signin'), 1500);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication operation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    const { error } = await signInWithOAuth(provider);
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  return (
    <div className="auth-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div className="auth-modal-container">
        <button
          type="button"
          className="auth-modal-close"
          onClick={closeAuthModal}
          aria-label="Close dialog"
        >
          <X size={18} />
        </button>

        <div className="auth-modal-header">
          <div className="auth-badge">
            <ShieldCheck size={14} /> GHOSTFLOW CLOUD
          </div>
          <h2 id="auth-modal-title">
            {authModalTab === 'signin' && 'Sign in to GhostFlow'}
            {authModalTab === 'signup' && 'Create your account'}
            {authModalTab === 'forgot' && 'Reset your password'}
            {authModalTab === 'reset' && 'Choose a new password'}
          </h2>
          <p className="auth-modal-subtitle">
            {authModalTab === 'signin' && 'Access cloud scan history, multi-repo sync, and team diagnostics.'}
            {authModalTab === 'signup' && 'Start syncing API drift scans and architectural graphs across projects.'}
            {authModalTab === 'forgot' && 'Enter your verified account email to receive a secure recovery link.'}
            {authModalTab === 'reset' && 'Enter your new account password below.'}
          </p>
        </div>

        {/* Tab switcher for sign in / sign up */}
        {(authModalTab === 'signin' || authModalTab === 'signup') && (
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authModalTab === 'signin'}
              className={`auth-tab ${authModalTab === 'signin' ? 'active' : ''}`}
              onClick={() => handleTabSwitch('signin')}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authModalTab === 'signup'}
              className={`auth-tab ${authModalTab === 'signup' ? 'active' : ''}`}
              onClick={() => handleTabSwitch('signup')}
            >
              Create Account
            </button>
          </div>
        )}

        {/* OAuth Buttons */}
        {(authModalTab === 'signin' || authModalTab === 'signup') && (
          <div className="auth-oauth-group">
            <button
              type="button"
              className="auth-oauth-btn github"
              onClick={() => handleOAuth('github')}
              disabled={loading}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              Continue with GitHub
            </button>
            <button
              type="button"
              className="auth-oauth-btn google"
              onClick={() => handleOAuth('google')}
              disabled={loading}
            >
              <svg width="16" height="16" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              Continue with Google
            </button>
            <div className="auth-divider">
              <span>OR WITH EMAIL</span>
            </div>
          </div>
        )}

        {/* Error and Success Alerts */}
        {!isCloudConfigured && (
          <div className="auth-alert warning" role="alert" style={{ background: 'rgba(234, 179, 8, 0.1)', borderColor: 'rgba(234, 179, 8, 0.3)', color: '#facc15' }}>
            <AlertCircle size={16} />
            <span>Supabase authentication is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Local scanning remains available without login.</span>
          </div>
        )}

        {(errorMsg || authError) && (
          <div className="auth-alert error" role="alert">
            <AlertCircle size={16} />
            <span>{errorMsg || authError}</span>
          </div>
        )}

        {successMsg && (
          <div className="auth-alert success" role="status">
            <CheckCircle2 size={16} />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Forms */}
        <form onSubmit={handleSubmit} className="auth-form">
          {authModalTab === 'signup' && (
            <div className="auth-field">
              <label htmlFor="auth-fullname">Full Name (Optional)</label>
              <div className="auth-input-wrap">
                <UserIcon size={16} />
                <input
                  id="auth-fullname"
                  type="text"
                  placeholder="Ada Lovelace"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                />
              </div>
            </div>
          )}

          {(authModalTab === 'signin' || authModalTab === 'signup' || authModalTab === 'forgot') && (
            <div className="auth-field">
              <label htmlFor="auth-email">Email Address</label>
              <div className="auth-input-wrap">
                <Mail size={16} />
                <input
                  id="auth-email"
                  type="email"
                  required
                  placeholder="developer@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
            </div>
          )}

          {(authModalTab === 'signin' || authModalTab === 'signup') && (
            <div className="auth-field">
              <div className="auth-field-row">
                <label htmlFor="auth-password">Password</label>
                {authModalTab === 'signin' && (
                  <button
                    type="button"
                    className="auth-link-subtle"
                    onClick={() => handleTabSwitch('forgot')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="auth-input-wrap">
                <Lock size={16} />
                <input
                  id="auth-password"
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={authModalTab === 'signin' ? 'current-password' : 'new-password'}
                />
              </div>
            </div>
          )}

          {authModalTab === 'reset' && (
            <>
              <div className="auth-field">
                <label htmlFor="auth-newpassword">New Password</label>
                <div className="auth-input-wrap">
                  <KeyRound size={16} />
                  <input
                    id="auth-newpassword"
                    type="password"
                    required
                    placeholder="At least 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
              </div>
              <div className="auth-field">
                <label htmlFor="auth-confirmpassword">Confirm New Password</label>
                <div className="auth-input-wrap">
                  <KeyRound size={16} />
                  <input
                    id="auth-confirmpassword"
                    type="password"
                    required
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            className="auth-submit-btn"
            disabled={loading}
          >
            {loading ? (
              <span>Processing...</span>
            ) : (
              <>
                {authModalTab === 'signin' && 'Sign In'}
                {authModalTab === 'signup' && 'Create Account'}
                {authModalTab === 'forgot' && 'Send Recovery Email'}
                {authModalTab === 'reset' && 'Set New Password'}
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <div className="auth-footer">
          {authModalTab === 'forgot' && (
            <button
              type="button"
              className="auth-link-subtle"
              onClick={() => handleTabSwitch('signin')}
            >
              Back to Sign In
            </button>
          )}
          {authModalTab === 'reset' && (
            <button
              type="button"
              className="auth-link-subtle"
              onClick={() => handleTabSwitch('signin')}
            >
              Cancel
            </button>
          )}
          <div className="auth-privacy-note">
            <Sparkles size={12} /> Local-first code analysis remains 100% private. Source repositories are never uploaded to the cloud.
          </div>
        </div>
      </div>
    </div>
  );
}
