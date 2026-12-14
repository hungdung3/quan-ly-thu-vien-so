import { useState } from 'react';

// Form để thủ thư kiểm tra, sửa và xác nhận đề xuất của AI
export default function Analysis({ data, onSave, onCancel }) {
  const [form, setForm] = useState(data);
  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  return (
    <div className="upload">
      <p><b>Đề xuất của AI cho: {data.title}</b></p>
      {data.warning && <p>{data.warning}</p>}
      <input name="category" placeholder="Chủ đề" value={form.category} onChange={change} />
      <input name="keywords" placeholder="Từ khóa" value={form.keywords} onChange={change} />
      <textarea name="summary" placeholder="Tóm tắt" rows={6} value={form.summary} onChange={change} />
      <button onClick={() => onSave(form)}>Xác nhận</button>
      <button className="link" onClick={onCancel}>Bỏ qua</button>
    </div>
  );
}
