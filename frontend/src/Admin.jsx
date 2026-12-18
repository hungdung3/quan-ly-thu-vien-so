import { useEffect, useState } from 'react';

const API = 'http://localhost:5000/api/admin';
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const ROLES = { reader: 'Bạn đọc', librarian: 'Thủ thư', admin: 'Quản trị viên' };
const PERIODS = { month: 'Tháng', quarter: 'Quý', year: 'Năm' };

function Bars({ title, rows, color }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div>
      <b>{title}</b>
      {rows.length === 0 && <p>Chưa có dữ liệu.</p>}
      {rows.map((r) => (
        <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0', textAlign: 'left' }}>
          <span style={{ width: 150, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={r.label}>{r.label}</span>
          <div style={{ flex: 1, background: '#e2e8f0', borderRadius: 4 }}>
            <div style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 2 : 0, height: 14,
              background: color, borderRadius: 4 }} />
          </div>
          <span style={{ width: 30, fontSize: 13 }}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export default function Admin({ user, onBack }) {
  const [period, setPeriod] = useState('month');
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [note, setNote] = useState('');

  async function get(path) {
    const res = await fetch(API + path, { headers: headers() });
    if (!res.ok) throw new Error((await res.json()).error);
    return res.json();
  }

  useEffect(() => {
    get(`/stats?period=${period}`).then(setStats).catch((e) => setNote(e.message));
  }, [period]);

  const loadUsers = () => get('/users').then(setUsers).catch((e) => setNote(e.message));
  useEffect(() => { loadUsers(); }, []);

  async function changeRole(id, role) {
    const res = await fetch(`${API}/users/${id}/role`, {
      method: 'PUT',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    setNote(res.ok ? 'Đã đổi vai trò. Người dùng cần đăng nhập lại để áp dụng.' : (await res.json()).error);
    loadUsers();
  }

  const t = stats?.totals;
  const top = (rows, key) => (rows || []).map((r) => ({ label: r[key], value: r.n }));

  return (
    <div className="card wide">
      <h1>Quản trị</h1>
      <p><button onClick={onBack}>Quay lại thư viện</button></p>
      {note && <p>{note}</p>}

      {t && (
        <p>
          <b>{t.users}</b> người dùng · <b>{t.documents}</b> tài liệu · <b>{t.views}</b> lượt đọc ·{' '}
          <b>{t.searches}</b> lượt tìm kiếm · <b>{t.open_loans}</b> đang mượn ({t.overdue_loans} quá hạn)
        </p>
      )}

      <p>
        Thống kê theo:{' '}
        {Object.entries(PERIODS).map(([key, name]) => (
          <button key={key} className={key === period ? '' : 'link'} onClick={() => setPeriod(key)}>{name}</button>
        ))}
      </p>

      {stats && (
        <>
          <Bars title="Lượt đọc" color="#2563eb" rows={stats.trend.map((r) => ({ label: r.label, value: r.views }))} />
          <Bars title="Lượt tìm kiếm" color="#16a34a" rows={stats.trend.map((r) => ({ label: r.label, value: r.searches }))} />
          <Bars title="Tài liệu được đọc nhiều" color="#7c3aed" rows={top(stats.topViewed, 'title')} />
          <Bars title="Tài liệu được mượn nhiều" color="#ea580c" rows={top(stats.topBorrowed, 'title')} />
          <Bars title="Từ khóa tìm nhiều" color="#0891b2" rows={top(stats.topQueries, 'query')} />
        </>
      )}

      <h3>Tài khoản</h3>
      <ul>
        {users.map((u) => (
          <li key={u.id}>
            <span><b>{u.full_name}</b><br /><small>{u.email}{u.major ? ` · ${u.major}` : ''}</small></span>
            <select value={u.role} disabled={u.id === user.id} onChange={(e) => changeRole(u.id, e.target.value)}>
              {Object.entries(ROLES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
