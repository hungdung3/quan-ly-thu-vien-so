const express = require('express');
const { requireAuth, requireRole } = require('./auth');

const LOAN_DAYS = 14;
const RENEW_DAYS = 7;

function loansRouter(pool) {
  const router = express.Router();
  router.use(requireAuth);

  // Phiếu mượn của chính mình, phiếu đang mở xếp trước
  router.get('/mine', async (req, res) => {
    const r = await pool.query(
      `SELECT l.id, l.document_id, d.title, l.borrowed_at, l.due_at, l.returned_at, l.renewals
       FROM loans l JOIN documents d ON d.id = l.document_id
       WHERE l.user_id = $1
       ORDER BY (l.returned_at IS NOT NULL), l.due_at LIMIT 50`, [req.user.id]);
    res.json(r.rows);
  });

  // Thủ thư và quản trị viên xem tất cả phiếu
  router.get('/all', requireRole('librarian', 'admin'), async (req, res) => {
    const r = await pool.query(
      `SELECT l.id, u.full_name, d.title, l.borrowed_at, l.due_at, l.returned_at
       FROM loans l JOIN users u ON u.id = l.user_id JOIN documents d ON d.id = l.document_id
       ORDER BY (l.returned_at IS NOT NULL), l.due_at LIMIT 100`);
    res.json(r.rows);
  });

  router.post('/:documentId', async (req, res) => {
    try {
      const r = await pool.query(
        `INSERT INTO loans (user_id, document_id, due_at)
         VALUES ($1, $2, NOW() + make_interval(days => $3::int)) RETURNING id, due_at`,
        [req.user.id, Number(req.params.documentId) || 0, LOAN_DAYS]);
      res.status(201).json(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'Bạn đang mượn tài liệu này rồi' });
      if (e.code === '23503') return res.status(404).json({ error: 'Không tìm thấy tài liệu' });
      throw e;
    }
  });

  router.post('/:id/return', async (req, res) => {
    const staff = ['librarian', 'admin'].includes(req.user.role);
    const r = await pool.query(
      `UPDATE loans SET returned_at = NOW()
       WHERE id = $1 AND returned_at IS NULL AND ($2::boolean OR user_id = $3) RETURNING id`,
      [Number(req.params.id) || 0, staff, req.user.id]);
    r.rows[0] ? res.json({ message: 'Đã trả' })
              : res.status(404).json({ error: 'Không tìm thấy phiếu mượn đang mở' });
  });

  // Chỉ người mượn được gia hạn, một lần, và chưa quá hạn
  router.post('/:id/renew', async (req, res) => {
    const r = await pool.query(
      `UPDATE loans SET due_at = due_at + make_interval(days => $3::int), renewals = renewals + 1
       WHERE id = $1 AND user_id = $2 AND returned_at IS NULL AND renewals < 1 AND due_at > NOW()
       RETURNING due_at`,
      [Number(req.params.id) || 0, req.user.id, RENEW_DAYS]);
    r.rows[0] ? res.json(r.rows[0])
              : res.status(409).json({ error: 'Không thể gia hạn: đã gia hạn một lần, quá hạn hoặc đã trả' });
  });

  router.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Lỗi máy chủ' });
  });

  return router;
}

module.exports = { loansRouter };