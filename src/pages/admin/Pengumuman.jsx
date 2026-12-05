import * as api from '../../lib/api.js';
import { dTime } from '../../lib/utils.js';
import { deptName } from '../../lib/domain.js';
import { Empty, FormError, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';

export default function Pengumuman() {
  const db = useStore();
  const { toast, confirm } = useUI();
  const { onSubmit, error } = useSubmit((d, fd, form) => { api.saveAnnouncement(d); form.reset(); toast('Pengumuman diterbitkan & notifikasi dikirim.'); });
  const list = [...db.announcements].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="cols">
      <section className="card">
        <div className="card-head"><h2>Buat pengumuman</h2></div>
        <form onSubmit={onSubmit} noValidate>
          <label className="field"><span>Judul</span><input name="title" maxLength="120" /></label>
          <label className="field"><span>Isi</span><textarea name="body" rows="5" maxLength="2000" /></label>
          <label className="field"><span>Ditujukan untuk</span>
            <select name="target" defaultValue="all">
              <option value="all">Semua karyawan</option>
              {db.departments.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>Departemen {d.name}</option>)}
            </select>
          </label>
          <FormError msg={error} />
          <div className="form-actions"><button className="btn btn-primary">Terbitkan</button></div>
        </form>
      </section>
      <section className="card">
        <div className="card-head"><h2>Daftar pengumuman</h2></div>
        {list.length ? list.map((a) => (
          <div key={a.id} className="ann">
            <div className="row gap" style={{ justifyContent: 'space-between' }}>
              <strong>{a.title}</strong>
              <TrashBtn kind="announcements" id={a.id} label={a.title} />
            </div>
            <p>{a.body}</p>
            <div className="muted small">{a.target === 'all' ? 'Semua karyawan' : deptName(a.target)} · {a.by} · {dTime(a.createdAt)}</div>
          </div>
        )) : <Empty title="Belum ada pengumuman." />}
      </section>
    </div>
  );
}
