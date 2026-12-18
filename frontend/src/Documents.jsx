import { useEffect, useState } from 'react';
import Analysis from './Analysis.jsx';
import Recommend from './Recommend.jsx';
import Loans from './Loans.jsx';
import Admin from './Admin.jsx';

const API = 'http://localhost:5000/api/documents';

export default function Documents({ user, onLogout }) {
  const [docs, setDocs] = useState([]);
  const [pdf, setPdf] = useState(null);
  const [message, setMessage] = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [opened, setOpened] = useState(null);
  const [loanVersion, setLoanVersion] = useState(0);
  const [page, setPage] = useState('library');
  const isStaff = user.role === 'librarian' || user.role === 'admin';

  // Gọi API kèm token, hết hạn thì đăng xuất
  async function call(path = '', options = {}) {
    const res = await fetch(API + path, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem('token')}` },
    });
    if (res.status === 401) onLogout();
    if (!res.ok) throw new Error((await res.json()).error);
    return res;
  }

  const load = () =>
    call().then((r) => r.json()).then(setDocs).catch((e) => setMessage(e.message));

  useEffect(() => { load(); }, []);

  async function search(e) {
    e.preventDefault();
    const q = new FormData(e.target).get('q');
    setMessage('Đang tìm...');
    try {
      const found = await (await call(`/search?q=${encodeURIComponent(q)}`)).json();
      setDocs(found);
      setMessage(`Tìm thấy ${found.length} tài liệu.`);
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function upload(e) {
    e.preventDefault();
    const form = e.target;
    try {
      await call('', { method: 'POST', body: new FormData(form) });
      form.reset();
      setMessage('Đã tải lên.');
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function open(doc) {
    try {
      const url = URL.createObjectURL(await (await call(`/${doc.id}/file`)).blob());
      setOpened({ id: doc.id, title: doc.title });
      if (doc.original_name.toLowerCase().endsWith('.pdf')) {
        setPdf({ url, title: doc.title });
      } else {
        // DOCX không xem trực tiếp được nên tải về
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.original_name;
        a.click();
      }
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function analyze(doc) {
    setMessage('AI đang phân tích...');
    try {
      const data = await (await call(`/${doc.id}/analyze`, { method: 'POST' })).json();
      setSuggestion({ ...data, id: doc.id, title: doc.title });
      setMessage('');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function save(form) {
    try {
      await call(`/${form.id}/analysis`, {
        method: 'PUT',
        body: JSON.stringify(form),
        headers: { 'Content-Type': 'application/json' },
      });
      setSuggestion(null);
      setMessage('Đã lưu.');
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function borrow(doc) {
    const res = await fetch(`http://localhost:5000/api/loans/${doc.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    });
    const data = await res.json();
    setMessage(res.ok ? `Đã mượn, hạn trả ${new Date(data.due_at).toLocaleDateString('vi-VN')}` : data.error);
    setLoanVersion((v) => v + 1);
  }

  async function remove(doc) {
    if (!window.confirm(`Xóa "${doc.title}"?`)) return;
    try {
      await call(`/${doc.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  if (page === 'admin') return <Admin user={user} onBack={() => setPage('library')} />;

  return (
    <div className="card wide">
      <h1>Thư viện số</h1>
      <p>Xin chào <b>{user.full_name}</b> <button onClick={onLogout}>Đăng xuất</button>
        {user.role === 'admin' && <button onClick={() => setPage('admin')}>Quản trị</button>}</p>

      {isStaff && (
        <form className="upload" onSubmit={upload}>
          <input name="title" placeholder="Tên tài liệu" required />
          <input name="author" placeholder="Tác giả" />
          <input name="category" placeholder="Chủ đề" />
          <input name="file" type="file" accept=".pdf,.docx" required />
          <button>Tải lên</button>
        </form>
      )}
      <form className="upload" onSubmit={search}>
        <input name="q" placeholder="Mô tả nội dung bạn cần tìm..." required />
        <button>Tìm kiếm</button>
        <button type="reset" className="link" onClick={() => { setMessage(''); load(); }}>
          Xem tất cả
        </button>
      </form>
      {message && <p>{message}</p>}

      {suggestion && (
        <Analysis key={suggestion.id} data={suggestion} onSave={save}
          onCancel={() => setSuggestion(null)} />
      )}

      <ul>
        {docs.map((d) => (
          <li key={d.id}>
            <span><b>{d.title}</b><br />{d.author || 'Chưa rõ tác giả'} · {d.category || 'Chưa phân loại'}
              {d.keywords && <><br /><small>Từ khóa: {d.keywords}</small></>}
              {d.description && <><br /><small>{d.description}</small></>}
            </span>
            <button onClick={() => open(d)}>Đọc</button>
            <button onClick={() => borrow(d)}>Mượn</button>
            {isStaff && <button onClick={() => analyze(d)}>Phân tích AI</button>}
            {isStaff && <button className="danger" onClick={() => remove(d)}>Xóa</button>}
          </li>
        ))}
      </ul>

      <Recommend opened={opened} onOpen={open} />

      <Loans key={loanVersion} user={user} />

      {pdf && (
        <>
          <p><b>{pdf.title}</b> <button onClick={() => setPdf(null)}>Đóng</button></p>
          <iframe src={pdf.url} title={pdf.title} />
        </>
      )}
    </div>
  );
}
