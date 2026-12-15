import { useEffect, useState } from 'react';

const API = 'http://localhost:5000/api/recommend';
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const get = (path) =>
  fetch(API + path, { headers: auth() }).then((r) => (r.ok ? r.json() : []));

export default function Recommend({ opened, onOpen }) {
  const [lists, setLists] = useState({ forYou: [], popular: [], similar: [] });
  const [note, setNote] = useState('');

  useEffect(() => {
    setNote('');
    Promise.all([
      get('/for-you'),
      get('/popular'),
      opened ? get(`/similar/${opened.id}`) : [],
    ]).then(([forYou, popular, similar]) => {
      // Mỗi tài liệu chỉ hiện một lần, và không gợi ý lại tài liệu đang mở
      const shown = new Set(opened ? [opened.id] : []);
      const fresh = (docs) => docs.filter((d) => {
        if (shown.has(d.id)) return false;
        shown.add(d.id);
        return true;
      });
      setLists({ similar: fresh(similar), forYou: fresh(forYou), popular: fresh(popular) });
    })
      .catch(() => setNote('Không tải được gợi ý'));
  }, [opened]);

  async function rate(stars) {
    if (!stars) return;
    const res = await fetch(`${API}/rating/${opened.id}`, {
      method: 'PUT',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ stars }),
    });
    setNote(res.ok ? 'Đã lưu đánh giá' : 'Không lưu được đánh giá');
  }

  const section = (title, docs) => docs.length > 0 && (
    <div className="upload">
      <b>{title}</b>
      {docs.map((d) => (
        <button key={d.id} className="link" onClick={() => onOpen(d)}>{d.title}</button>
      ))}
    </div>
  );

  return (
    <>
      {opened && (
        <label>Đánh giá "{opened.title}":{' '}
          <select key={opened.id} defaultValue="" onChange={(e) => rate(Number(e.target.value))}>
            <option value="">Chọn</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} sao</option>)}
          </select>
        </label>
      )}
      {note && <p>{note}</p>}
      {section('Tài liệu tương tự', lists.similar)}
      {section('Dành cho bạn', lists.forYou)}
      {section('Phổ biến trong ngành', lists.popular)}
    </>
  );
}
