import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import ReactDOM from 'react-dom/client';
import App from './App';
import LandingPage from './LandingPage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthModal } from './components/auth/AuthModal';
import './index.css';

const BRAND_LETTERS = ['g', 'h', 'o', 's', 't', 'f', 'l', 'o', 'w'];

function IntroSplash() {
  const [visible, setVisible] = React.useState(true);
  const [leaving, setLeaving] = React.useState(false);

  React.useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const leaveTimer = window.setTimeout(() => setLeaving(true), reducedMotion ? 80 : 3000);
    const hideTimer = window.setTimeout(() => setVisible(false), reducedMotion ? 160 : 3600);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (
    typeof window !== 'undefined' &&
    (window.location.hash === '#workspace' ||
      window.location.search.includes('workspace=true') ||
      window.location.search.includes('code='))
  ) {
    return null;
  }

  if (!visible) return null;
  return (
    <div className={`intro-splash${leaving ? ' intro-splash-leave' : ''}`} role="status" aria-label="Loading GhostFlow">
      <div className="intro-ambient intro-ambient-one" />
      <div className="intro-ambient intro-ambient-two" />
      <div className="intro-sequence">
        <div className="intro-glyph" aria-hidden="true">
          <svg viewBox="0 0 100 100" role="presentation">
            <defs>
              <linearGradient id="ghostflowG" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e0ffb2" />
                <stop offset="100%" stopColor="#a4e65b" />
              </linearGradient>
            </defs>
            <path className="intro-g-stroke" d="M72 28 A31 31 0 1 0 81 51 L53 51" fill="none" stroke="url(#ghostflowG)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
            <circle className="intro-g-node" cx="81" cy="51" r="5" fill="#dfffaa" />
          </svg>
          <span className="intro-g-glow" />
        </div>
        <div className="intro-wordline" aria-label="ghostflow.">
          {BRAND_LETTERS.map((letter, index) => (
            <span
              key={`${letter}-${index}`}
              className={`intro-letter ${index === 0 ? 'intro-g-letter' : ''}`}
              style={{ animationDelay: `${0.90 + index * 0.08}s` }}
            >
              {letter}
            </span>
          ))}
          <span
            className="intro-word-dot"
            style={{ animationDelay: `${0.90 + BRAND_LETTERS.length * 0.08}s` }}
            aria-hidden="true"
          >
            .
          </span>
        </div>
        <div className="intro-tagline">SEE WHAT CONNECTS. <span>FIND WHAT BREAKS.</span></div>
        <div className="intro-underbar"><span /></div>
      </div>
      <div className="intro-corner-label"><span className="intro-live-dot" /> LOCAL-FIRST DEVELOPER INTELLIGENCE <ArrowUpRight size={12} /></div>
    </div>
  );
}

function AppContent() {
  const { user } = useAuth();
  const [workspace, setWorkspace] = React.useState(() => {
    return (
      typeof window !== 'undefined' &&
      (window.location.hash === '#workspace' ||
        window.location.search.includes('workspace=true') ||
        window.location.search.includes('code='))
    );
  });

  // Automatically transition to workspace upon successful authentication
  React.useEffect(() => {
    if (user && !workspace) {
      setWorkspace(true);
      if (typeof window !== 'undefined' && window.location.hash !== '#workspace') {
        window.location.hash = '#workspace';
      }
    }
  }, [user, workspace]);

  React.useEffect(() => {
    const onHashChange = () => {
      if (typeof window !== 'undefined' && window.location.hash === '#workspace') {
        setWorkspace(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleLaunch = () => {
    setWorkspace(true);
    if (typeof window !== 'undefined') {
      window.location.hash = '#workspace';
    }
  };

  const handleBack = () => {
    setWorkspace(false);
    if (typeof window !== 'undefined' && window.location.hash === '#workspace') {
      window.location.hash = '';
    }
  };

  return (
    <>
      <IntroSplash />
      <AuthModal />
      {workspace ? (
        <App onBack={handleBack} />
      ) : (
        <LandingPage onLaunch={handleLaunch} />
      )}
    </>
  );
}

function Root() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
