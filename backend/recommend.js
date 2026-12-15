const express = require('express');
const { requireAuth } = require('./auth');

const AI = 'http://127.0.0.1:8000';

function recommendRouter(pool) {
  const router = express.Router();
  router.use(requireAuth);

  const SELECT = `SELECT d.id, d.title, d.original_name FROM documents d`;

  // Lấy tài liệu theo đúng thứ tự AI trả về
  async function fromAI(res, path) {
    try {
      const ai = await fetch(AI + path);
      if (!ai.ok) throw new Error('AI ' + ai.status);
      const { ids } = await ai.json();
      const r = await pool.query(
        `${SELECT} WHERE d.id = ANY($1::int[]) ORDER BY array_position($1::int[], d.id)`, [ids]);
      res.json(r.rows);
    } catch (e) {
      console.error(e);
      res.status(502).json({ error: 'Dịch vụ AI chưa chạy hoặc bị lỗi' });
    }
  }

  router.get('/for-you', (req, res) => fromAI(res, `/recommend/${req.user.id}`));
  router.get('/similar/:id', (req, res) => fromAI(res, `/similar/${Number(req.params.id) || 0}`));

  // Phổ biến: ưu tiên lượt đọc của người cùng ngành
  router.get('/popular', async (req, res) => {
    const r = await pool.query(
      `${SELECT}
       JOIN history h ON h.document_id = d.id AND h.action = 'view'
       JOIN users u ON u.id = h.user_id
       GROUP BY d.id
       ORDER BY COUNT(*) FILTER (WHERE u.major = (SELECT major FROM users WHERE id = $1)) DESC,
                COUNT(*) DESC
       LIMIT 4`, [req.user.id]);
    res.json(r.rows);
  });

  router.put('/rating/:id', async (req, res) => {
    const stars = Number((req.body || {}).stars);
    if (![1, 2, 3, 4, 5].includes(stars)) return res.status(400).json({ error: 'Số sao từ 1 đến 5' });
    await pool.query(
      `INSERT INTO ratings (user_id, document_id, stars) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, document_id) DO UPDATE SET stars = EXCLUDED.stars`,
      [req.user.id, Number(req.params.id) || 0, stars]);
    res.json({ message: 'Đã đánh giá' });
  });

  return router;
}

module.exports = { recommendRouter };