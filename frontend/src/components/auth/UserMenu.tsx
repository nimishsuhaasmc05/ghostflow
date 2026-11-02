import { useState, useRef, useEffect } from 'react';
import {
  LogOut,
  Trash2,
  ChevronDown,
  Cloud,
  CheckCircle,
  AlertTriangle,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

export function UserMenu() {
  const { user, profile, mode, signOut, deleteAccount, openAuthModal } = useAuth();
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
        setConfirmDelete(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (mode === 'local' || !user) {
    return (
      <div className="user-menu-wrap">
        <span className="mode-badge local" title="Scanning offline and saving to local SQLite">
          <span className="mode-dot" /> LOCAL MODE
        </span>
        <button
          type="button"
          className="btn-theme-toggle"
          onClick={toggleTheme}
          title={`Theme: ${theme} (Click to switch)`}
          aria-label="Toggle theme"
        >
          {resolvedTheme === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
        </button>
        <button
          type="button"
          className="btn-cloud-signin"
          onClick={() => openAuthModal('signin')}
        >
          <Cloud size={13} /> Sign in / Cloud
        </button>
      </div>
    );
  }

  const displayName =
    profile?.full_name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.user_name ||
    user.user_metadata?.name ||
    user.email?.split('@')[0] ||
    'User';
  const initial = displayName.charAt(0).toUpperCase();

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
    } finally {
      setDeleting(false);
      setDropdownOpen(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="user-menu-wrap" ref={menuRef}>
      <span className="mode-badge cloud" title="Connected to Supabase Cloud Persistence">
        <span className="mode-dot" /> CLOUD MODE
      </span>
      <button
        type="button"
        className="user-profile-trigger"
        onClick={() => setDropdownOpen(!dropdownOpen)}
        aria-expanded={dropdownOpen}
        aria-haspopup="true"
      >
        <span className="user-avatar">{initial}</span>
        <span className="user-name">{displayName}</span>
        <ChevronDown size={13} className={`chevron ${dropdownOpen ? 'open' : ''}`} />
      </button>

      {dropdownOpen && (
        <div className="user-dropdown-menu" role="menu">
          <div className="user-dropdown-header">
            <span className="user-dropdown-title">{displayName}</span>
            <span className="user-dropdown-email">{user.email}</span>
            <span className="user-dropdown-status">
              <CheckCircle size={12} color="#a4e65b" /> Supabase Auth Connected
            </span>
          </div>

          <div className="user-dropdown-divider" />

          <div className="user-dropdown-section-title">THEME PREFERENCE</div>
          <div className="theme-toggle-row">
            <button
              type="button"
              className={`theme-pill ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => setTheme('dark')}
              title="Obsidian Dark theme"
            >
              <Moon size={12} /> Dark
            </button>
            <button
              type="button"
              className={`theme-pill ${theme === 'light' ? 'active' : ''}`}
              onClick={() => setTheme('light')}
              title="Light theme"
            >
              <Sun size={12} /> Light
            </button>
            <button
              type="button"
              className={`theme-pill ${theme === 'system' ? 'active' : ''}`}
              onClick={() => setTheme('system')}
              title="Follow OS preference"
            >
              <Monitor size={12} /> Auto
            </button>
          </div>

          <div className="user-dropdown-divider" />

          {!confirmDelete ? (
            <>
              <button
                type="button"
                className="user-dropdown-item"
                role="menuitem"
                onClick={() => {
                  setDropdownOpen(false);
                  signOut();
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
              <button
                type="button"
                className="user-dropdown-item danger"
                role="menuitem"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete Account
              </button>
            </>
          ) : (
            <div className="user-delete-confirm">
              <div className="delete-warning">
                <AlertTriangle size={14} />
                <span>Delete cloud account & all saved scans?</span>
              </div>
              <div className="delete-actions">
                <button
                  type="button"
                  className="btn-cancel-delete"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-confirm-delete"
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  {deleting ? 'Deleting...' : 'Confirm'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
