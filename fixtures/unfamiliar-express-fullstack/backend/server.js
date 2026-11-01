const express = require('express');
const app = express();

// Route with :userId (API003 test against frontend {user_id})
app.get('/api/users/:userId', (req, res) => {
    res.json({ id: req.params.userId });
});

// Route with GET (API002 test against frontend POST)
app.get('/api/settings', (req, res) => {
    res.json({ darkMode: true });
});

// Route without prefix (INT001 test against frontend /api/v1/billing)
app.get('/billing', (req, res) => {
    res.json({ invoices: [] });
});

// Clean valid route (/api/health)
app.get('/api/health', (req, res) => {
    res.json({ status: 'healthy' });
});

app.listen(3000);
