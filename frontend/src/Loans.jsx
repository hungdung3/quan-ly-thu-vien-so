import { useEffect, useState } from 'react';

const API = 'http://localhost:5000/api/loans';
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const fmt = (d) => new Date(d).toLocaleDateString('vi-VN');
const isLate = (l) => !l.returned_at && new Date(l.due_at) < new Date();

export default function Loans({ user }) {
  const [mine, setMine] = useState([]);
  const [all, setAll] = useState([]);
  const [note, setNote] = useState('');
  const isStaff = user.role === 'librarian' || user.role === 'admin';

  async function load() {
    const get = (path) => fetch(API + path, { headers: headers() }).then((r) => (r.ok ? r.json() : []));
    setMine(await get('/mine'));
    if (isStaff) setAll(await get('/all'));
  }

  useEffect(() => { load(); }, []);

  async function act(id, action) {
    const res = await fetch(`${API}/${id}/${action}`, { method: 'POST', headers: headers() });
    setNote(res.ok ? 'Thành công' : (await res.json()).error);
    load();
  }

  return (
    <>
      <h3>Tài liệu đang mượn</h3>
      {note && <p>{note}</p>}
      <ul>
        {mine.filter((l) => !l.returned_at).map((l) => (
          <li key={l.id}>
            <span><b>{l.title}</b><br />Hạn trả: {fmt(l.due_at)}{isLate(l) && ' (quá hạn)'}</span>
            <button onClick={() => act(l.id, 'renew')}>Gia hạn</button>
            <button onClick={() => act(l.id, 'return')}>Trả</button>
          </li>
        ))}
      </ul>
      {mine.every((l) => l.returned_at) && <p>Bạn chưa mượn tài liệu nào.</p>}

      {isStaff && (
        <>
          <h3>Tất cả phiếu mượn</h3>
          <ul>
            {all.map((l) => (
              <li key={l.id}>
                <span>
                  <b>{l.title}</b><br />
                  {l.full_name} · hạn {fmt(l.due_at)} ·{' '}
                  {l.returned_at ? 'đã trả' : isLate(l) ? 'quá hạn' : 'đang mượn'}
                </span>
                {!l.returned_at && <button onClick={() => act(l.id, 'return')}>Ghi nhận trả</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
