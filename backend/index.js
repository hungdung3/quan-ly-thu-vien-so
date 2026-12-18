require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const { authRouter, requireAuth, requireRole } = require('./auth');
const { documentRouter } = require('./documents');
const { recommendRouter } = require('./recommend');
const { loansRouter } = require('./loans');
const { adminRouter } = require('./admin');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    const r = await pool.query('SELECT NOW()');
    res.json({ status: 'ok', db_time: r.rows[0].now });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.use('/api/auth', authRouter(pool));
app.use('/api/documents', documentRouter(pool));
app.use('/api/recommend', recommendRouter(pool));
app.use('/api/loans', loansRouter(pool));
app.use('/api/admin', adminRouter(pool));

app.get('/api/me', requireAuth, (req, res) => res.json(req.user));
app.get('/api/admin', requireAuth, requireRole('admin'), (req, res) =>
  res.json({ message: 'Xin chào quản trị viên' })
);

app.listen(5000, () => console.log('Backend: http://localhost:5000'));