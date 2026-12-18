const express = require('express');
const { requireAuth, requireRole } = require('./auth');

const ROLES = ['reader', 'librarian', 'admin'];
const LABEL_FORMAT = { month: 'YYYY-MM', quarter: 'YYYY-"Q"Q', year: 'YYYY' };

function adminRouter(pool) {
  const router = express.Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/stats', async (req, res) => {
    const period = LABEL_FORMAT[req.query.period] ? req.query.period : 'month';
    const [totals, trend, topViewed, topBorrowed, topQueries] = await Promise.all([
      pool.query(`SELECT
        (SELECT COUNT(*) FROM users)::int AS users,
        (SELECT COUNT(*) FROM documents)::int AS documents,
        (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL)::int AS open_loans,
        (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL AND due_at < NOW())::int AS overdue_loans,
        (SELECT COUNT(*) FROM history WHERE action = 'view')::int AS views,
        (SELECT COUNT(*) FROM history WHERE action = 'search')::int AS searches`),
      pool.query(
        `SELECT to_char(date_trunc($1::text, created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), $2::text) AS label,
                COUNT(*) FILTER (WHERE action = 'view')::int AS views,
                COUNT(*) FILTER (WHERE action = 'search')::int AS searches
         FROM history GROUP BY 1 ORDER BY 1 DESC LIMIT 12`, [period, LABEL_FORMAT[period]]),
      pool.query(
        `SELECT d.title, COUNT(*)::int AS n FROM history h JOIN documents d ON d.id = h.document_id
         WHERE h.action = 'view' GROUP BY d.id ORDER BY n DESC LIMIT 5`),
      pool.query(
        `SELECT d.title, COUNT(*)::int AS n FROM loans l JOIN documents d ON d.id = l.document_id
         GROUP BY d.id ORDER BY n DESC LIMIT 5`),
      pool.query(
        `SELECT lower(query) AS query, COUNT(*)::int AS n FROM history
         WHERE action = 'search' GROUP BY 1 ORDER BY n DESC LIMIT 5`),
    ]);
    res.json({
      totals: totals.rows[0],
      trend: trend.rows.reverse(),
      topViewed: topViewed.rows,
      topBorrowed: topBorrowed.rows,
      topQueries: topQueries.rows,
    });
  });

  router.get('/users', async (req, res) => {
    const r = await pool.query(
      'SELECT id, full_name, email, major, role, created_at FROM users ORDER BY id');
    res.json(r.rows);
  });

  router.put('/users/:id/role', async (req, res) => {
    const id = Number(req.params.id) || 0;
    const { role } = req.body || {};
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Vai trò không hợp lệ' });
    if (id === req.user.id) return res.status(400).json({ error: 'Không thể tự đổi vai trò của mình' });
    const r = await pool.query('UPDATE users SET role = $1 WHERE id = $2 RETURNING id', [role, id]);
    r.rows[0] ? res.json({ message: 'Đã cập nhật' }) : res.status(404).json({ error: 'Không tìm thấy' });
  });

  router.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Lỗi máy chủ' });
  });

  return router;
}

module.exports = { adminRouter };