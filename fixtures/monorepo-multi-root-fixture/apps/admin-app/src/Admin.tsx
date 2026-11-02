import React from 'react';
import { Header } from '@components/Header';
import { getStats } from '@/services/api';

export const Admin = () => {
  return (
    <div>
      <Header />
      <button onClick={() => getStats()}>Load Stats</button>
    </div>
  );
};
