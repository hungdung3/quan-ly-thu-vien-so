const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { requireAuth, requireRole } = require('./auth');

const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Chỉ nhận PDF, DOCX, tối đa 20 MB
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) =>
      cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['.pdf', '.docx'].includes(path.extname(file.originalname).toLowerCase());
    cb(ok ? null : new Error('Chỉ nhận file PDF hoặc DOCX'), ok);
  },
});

const AI = 'http://127.0.0.1:8000';

const staff = requireRole('librarian', 'admin');

function documentRouter(pool) {
  const router = express.Router();
  router.use(requireAuth);

  // Tìm tác giả hoặc danh mục theo tên, chưa có thì tạo mới
  async function getId(table, name) {
    if (!name || !name.trim()) return null;
    const r = await pool.query(
      `INSERT INTO ${table} (name) VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [name.trim()]
    );
    return r.rows[0].id;
  }

  const LIST_SQL = `SELECT d.id, d.title, d.description, d.keywords, d.original_name, d.created_at,
           a.name AS author, c.name AS category
    FROM documents d
    LEFT JOIN authors a ON a.id = d.author_id
    LEFT JOIN categories c ON c.id = d.category_id`;

  router.get('/', async (req, res) => {
    const r = await pool.query(`${LIST_SQL} ORDER BY d.created_at DESC`);
    res.json(r.rows);
  });

  router.get('/search', async (req, res) => {
    const query = String(req.query.q || '').trim();
    if (!query) return res.json([]);
    let ids;
    try {
      const ai = await fetch(`${AI}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (!ai.ok) throw new Error('AI ' + ai.status);
      ({ ids } = await ai.json());
    } catch (e) {
      console.error(e);
      return res.status(502).json({ error: 'Dịch vụ AI chưa chạy hoặc bị lỗi' });
    }
    await pool.query(`INSERT INTO history (user_id, action, query) VALUES ($1, 'search', $2)`,
      [req.user.id, query]);
    // Giữ đúng thứ tự xếp hạng do AI trả về
    const r = await pool.query(
      `${LIST_SQL} WHERE d.id = ANY($1::int[]) ORDER BY array_position($1::int[], d.id)`, [ids]);
    res.json(r.rows);
  });

  router.post('/', staff, upload.single('file'), async (req, res) => {
    const { title, description, author, category } = req.body || {};
    if (!req.file) return res.status(400).json({ error: 'Chưa chọn file' });
    try {
      if (!title) {
        fs.rmSync(req.file.path, { force: true });
        return res.status(400).json({ error: 'Thiếu tên tài liệu' });
      }
      const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
      const r = await pool.query(
        `INSERT INTO documents
           (title, description, author_id, category_id, file_name, original_name, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, title`,
        [title, description || null, await getId('authors', author),
         await getId('categories', category), req.file.filename, originalName, req.user.id]
      );
      // Lập chỉ mục chạy nền, lỗi AI không làm hỏng việc tải lên
      fetch(`${AI}/index/${r.rows[0].id}`, { method: 'POST' })
        .then((ai) => ai.ok || console.error('Lập chỉ mục lỗi:', ai.status))
        .catch((e) => console.error('Không gọi được AI:', e.message));
      res.status(201).json(r.rows[0]);
    } catch (e) {
      fs.rmSync(req.file.path, { force: true });
      throw e;
    }
  });

  router.post('/:id/analyze', staff, async (req, res) => {
    try {
      const ai = await fetch(`${AI}/analyze/${Number(req.params.id) || 0}`, { method: 'POST' });
      if (!ai.ok) throw new Error('AI ' + ai.status);
      res.json(await ai.json());
    } catch (e) {
      console.error(e);
      res.status(502).json({ error: 'Dịch vụ AI chưa chạy hoặc bị lỗi' });
    }
  });

  // Thủ thư xác nhận đề xuất
  router.put('/:id/analysis', staff, async (req, res) => {
    const { category, keywords, summary } = req.body || {};
    const r = await pool.query(
      `UPDATE documents SET category_id = COALESCE($1, category_id), keywords = $2, description = $3
       WHERE id = $4 RETURNING id`,
      [await getId('categories', category), keywords || null, summary || null,
       Number(req.params.id) || 0]);
    r.rows[0] ? res.json(r.rows[0]) : res.status(404).json({ error: 'Không tìm thấy' });
  });

  router.put('/:id', staff, async (req, res) => {
    const { title, description, author, category } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Thiếu tên tài liệu' });
    const r = await pool.query(
      `UPDATE documents SET title = $1, description = $2, author_id = $3, category_id = $4
       WHERE id = $5 RETURNING id, title`,
      [title, description || null, await getId('authors', author),
       await getId('categories', category), Number(req.params.id) || 0]
    );
    r.rows[0] ? res.json(r.rows[0]) : res.status(404).json({ error: 'Không tìm thấy' });
  });

  router.delete('/:id', staff, async (req, res) => {
    const r = await pool.query('DELETE FROM documents WHERE id = $1 RETURNING file_name',
      [Number(req.params.id) || 0]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Không tìm thấy' });
    fs.rmSync(path.join(UPLOAD_DIR, r.rows[0].file_name), { force: true });
    res.json({ message: 'Đã xóa' });
  });

  router.get('/:id/file', async (req, res) => {
    const r = await pool.query('SELECT file_name, original_name FROM documents WHERE id = $1',
      [Number(req.params.id) || 0]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Không tìm thấy' });
    await pool.query(`INSERT INTO history (user_id, document_id, action) VALUES ($1, $2, 'view')`,
      [req.user.id, Number(req.params.id)]);
    res.download(path.join(UPLOAD_DIR, r.rows[0].file_name), r.rows[0].original_name);
  });

  router.use((err, req, res, next) => {
    console.error(err);
    const bad = err instanceof multer.MulterError || err.message.startsWith('Chỉ nhận');
    res.status(bad ? 400 : 500).json({ error: bad ? err.message : 'Lỗi máy chủ' });
  });

  return router;
}

module.exports = { documentRouter };