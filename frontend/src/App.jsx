import { useState } from 'react';

const API = 'http://localhost:5000/api/auth';
const ROLES = { reader: 'Bạn đọc', librarian: 'Thủ thư', admin: 'Quản trị viên' };
const EMPTY = { full_name: '', email: '', password: '', major: '' };

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState('');

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setMessage('');
    try {
      const res = await fetch(`${API}/${isRegister ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error);
      if (isRegister) {
        setIsRegister(false);
        return setMessage('Đăng ký thành công, mời bạn đăng nhập.');
      }
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      setForm(EMPTY);
    } catch {
      setMessage('Không kết nối được máy chủ.');
    }
  }

  function logout() {
    localStorage.clear();
    setUser(null);
  }

  if (user) {
    return (
      <div className="card">
        <h1>Thư viện số</h1>
        <p>Xin chào <b>{user.full_name}</b></p>
        <p>Vai trò: {ROLES[user.role]}</p>
        <button onClick={logout}>Đăng xuất</button>
      </div>
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>{isRegister ? 'Đăng ký' : 'Đăng nhập'}</h1>
      {isRegister && (
        <>
          <input name="full_name" placeholder="Họ và tên" value={form.full_name} onChange={change} required />
          <input name="major" placeholder="Ngành học" value={form.major} onChange={change} />
        </>
      )}
      <input name="email" type="email" placeholder="Email" value={form.email} onChange={change} required />
      <input name="password" type="password" placeholder="Mật khẩu (từ 6 ký tự)" minLength={6}
        value={form.password} onChange={change} required />
      <button type="submit">{isRegister ? 'Đăng ký' : 'Đăng nhập'}</button>
      {message && <p>{message}</p>}
      <button type="button" className="link" onClick={() => { setIsRegister(!isRegister); setMessage(''); }}>
        {isRegister ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}
      </button>
    </form>
  );
}
