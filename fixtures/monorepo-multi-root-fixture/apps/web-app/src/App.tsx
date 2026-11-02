import React from 'react';
import axios from 'axios';

export const App = () => {
  const handleLogin = async () => {
    await axios.post('/api/v1/auth/login', {
      username: 'admin',
      password: 'password123'
    });
  };

  const fetchOrders = async () => {
    await axios.get('/api/v1/orders');
  };

  return (
    <div>
      <button onClick={handleLogin}>Login</button>
      <button onClick={fetchOrders}>Orders</button>
    </div>
  );
};
