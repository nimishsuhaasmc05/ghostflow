import React, { useState, useRef, useEffect } from 'react';
import { useTheme, Theme, AccentColor } from '../context/ThemeContext';
import { Sun, Moon, Monitor, Palette, Check, Sparkles } from 'lucide-react';

interface Props {
  className?: string;
}

export function ThemeSelector({ className = '' }: Props) {
  const { theme, resolvedTheme, accentColor, setTheme, setAccentColor, isReducedMotion } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const themes: { id: Theme; name: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'dark', name: 'Obsidian Dark', desc: 'Deep focus slate palette', icon: <Moon size={14} /> },
    { id: 'light', name: 'Clean Light', desc: 'High-clarity soft daylight', icon: <Sun size={14} /> },
    { id: 'calm', name: 'Calm Neutral', desc: 'Warm slate, easy on eyes', icon: <Palette size={14} /> },
    { id: 'deep-blue', name: 'Deep Blue', desc: 'Midnight oceanic contrast', icon: <Sparkles size={14} /> },
    { id: 'system', name: 'System Sync', desc: 'Follows operating system', icon: <Monitor size={14} /> },
  ];

  const accents: { id: AccentColor; name: string; color: string }[] = [
    { id: 'cyan', name: 'Cyan', color: '#38bdf8' },
    { id: 'indigo', name: 'Indigo', color: '#818cf8' },
    { id: 'emerald', name: 'Emerald', color: '#34d399' },
    { id: 'violet', name: 'Violet', color: '#a78bfa' },
    { id: 'amber', name: 'Amber', color: '#fbbf24' },
    { id: 'rose', name: 'Rose', color: '#fb7185' },
  ];

  return (
    <div className={`theme-selector-container ${className}`} ref={containerRef}>
      <button
        type="button"
        className="btn-theme-trigger"
        onClick={() => setIsOpen(!isOpen)}
        title="Customize Theme & Visual Appearance"
        aria-label="Theme settings"
      >
        <Palette size={14} />
        <span className="theme-trigger-label">
          {theme === 'system' ? 'System' : theme === 'calm' ? 'Calm' : theme === 'deep-blue' ? 'Deep Blue' : resolvedTheme === 'dark' ? 'Dark' : 'Light'}
        </span>
      </button>

      {isOpen && (
        <div className="theme-dropdown-menu" role="dialog" aria-label="Theme and visual appearance settings">
          <div className="theme-menu-header">
            <h4>Appearance & Themes</h4>
            <span className="theme-subtitle">Personalize your developer workspace</span>
          </div>

          <div className="theme-section">
            <span className="theme-section-label">Color Theme</span>
            <div className="theme-options-grid">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`theme-option-btn ${theme === t.id ? 'active' : ''}`}
                  onClick={() => setTheme(t.id)}
                >
                  <div className="theme-option-icon">{t.icon}</div>
                  <div className="theme-option-info">
                    <span className="theme-option-name">{t.name}</span>
                    <span className="theme-option-desc">{t.desc}</span>
                  </div>
                  {theme === t.id && <Check size={14} className="theme-check-icon" />}
                </button>
              ))}
            </div>
          </div>

          <div className="theme-section">
            <span className="theme-section-label">Accent Highlight</span>
            <div className="accent-picker-row">
              {accents.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className={`accent-swatch-btn ${accentColor === acc.id ? 'active' : ''}`}
                  style={{ backgroundColor: acc.color }}
                  onClick={() => setAccentColor(acc.id)}
                  title={`Accent: ${acc.name}`}
                  aria-label={`Select ${acc.name} accent`}
                >
                  {accentColor === acc.id && <Check size={12} className="accent-check" />}
                </button>
              ))}
            </div>
          </div>

          {isReducedMotion && (
            <div className="theme-footer-note">
              <span>⚡ Reduced motion active per OS preference</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
