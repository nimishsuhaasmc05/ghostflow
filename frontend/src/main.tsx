import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import LandingPage from './LandingPage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthModal } from './components/auth/AuthModal';
import { IntroSplash } from './components/IntroSplash';
import './index.css';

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

  const prevUserRef = React.useRef(user);

  // Transition to workspace ONLY when user explicitly signs in during this session (null -> user)
  // Do NOT redirect when opening the root URL if user was already persisted in localStorage
  React.useEffect(() => {
    if (prevUserRef.current === null && user !== null && !workspace) {
      setWorkspace(true);
      if (typeof window !== 'undefined' && window.location.hash !== '#workspace') {
        window.location.hash = '#workspace';
      }
    }
    prevUserRef.current = user;
  }, [user, workspace]);

  // Synchronize workspace view with browser URL hash and history state (back/forward)
  React.useEffect(() => {
    const syncRouteWithUrl = () => {
      if (typeof window === 'undefined') return;
      const isWorkspace =
        window.location.hash === '#workspace' ||
        window.location.search.includes('workspace=true') ||
        window.location.search.includes('code=');
      setWorkspace(isWorkspace);
    };

    window.addEventListener('hashchange', syncRouteWithUrl);
    window.addEventListener('popstate', syncRouteWithUrl);
    return () => {
      window.removeEventListener('hashchange', syncRouteWithUrl);
      window.removeEventListener('popstate', syncRouteWithUrl);
    };
  }, []);

  const handleLaunch = () => {
    setWorkspace(true);
    if (typeof window !== 'undefined') {
      window.location.hash = '#workspace';
    }
  };

  const handleBack = () => {
    setWorkspace(false);
    if (typeof window !== 'undefined') {
      if (window.location.hash === '#workspace') {
        window.history.pushState(null, '', window.location.pathname + window.location.search);
      }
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
