const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// Kiểm tra token đăng nhập
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Chưa đăng nhập hoặc token hết hạn' });
  }
}

// Chỉ cho phép một số vai trò
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ error: 'Không có quyền truy cập' });

function authRouter(pool) {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    const { full_name, email, password, major } = req.body || {};
    if (!full_name || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Cần họ tên, email, mật khẩu từ 6 ký tự' });
    }
    try {
      const hash = await bcrypt.hash(password, 10);
      // Tài khoản tự đăng ký luôn là bạn đọc
      const r = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, major)
         VALUES ($1, $2, $3, $4) RETURNING id, full_name, email, role`,
        [full_name, email.trim().toLowerCase(), hash, major || null]
      );
      res.status(201).json(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'Email đã tồn tại' });
      console.error(e);
      res.status(500).json({ error: 'Lỗi máy chủ' });
    }
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Thiếu email hoặc mật khẩu' });
    try {
      const r = await pool.query('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()]);
      const user = r.rows[0];
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).json({ error: 'Sai email hoặc mật khẩu' });
      }
      const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' });
      res.json({ token, user: { id: user.id, full_name: user.full_name, role: user.role } });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Lỗi máy chủ' });
    }
  });

  return router;
}

module.exports = { authRouter, requireAuth, requireRole };
