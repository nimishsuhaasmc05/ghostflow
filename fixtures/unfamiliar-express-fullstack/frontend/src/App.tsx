import React from 'react';
import { Button } from './clean_button';
import { MissingTheme } from './missing-theme'; // FE001
import { z } from 'zod'; // BLD001: zod not in package.json

export function App() {
  // API003: Path parameter name mismatch ({user_id} vs {userId})
  const loadUser = (user_id: string) => fetch(`/api/users/${user_id}`);

  // API002: Method mismatch (frontend calls POST, backend defines GET)
  const saveSettings = () => fetch('/api/settings', { method: 'POST' });

  // API001: Missing backend route (no route in Express server)
  const loadLegacy = () => fetch('/api/legacy-data');

  // INT001: API base path prefix drift (frontend calls /api/v1/billing, backend has /billing)
  const getBilling = () => fetch('/api/v1/billing');

  // Valid route (/api/health)
  const checkHealth = () => fetch('/api/health');

  return null;
}
