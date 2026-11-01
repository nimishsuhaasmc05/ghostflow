import React from 'react';
import Header from './components/Header';
import { Footer } from './components/Footer';
import { theme } from './missing_theme';
import { funcA } from './moduleA';
import lodash from 'lodash';

export function App() {
  const secret = process.env.REACT_APP_SECRET_TOKEN;
  const apiUrl = "http://localhost:5000/api/v1/auth";
  return null;
}
