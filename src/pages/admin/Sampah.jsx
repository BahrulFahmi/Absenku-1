import { useState } from 'react';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { Empty, Icon, useStore, useUI } from '../../components/ui.jsx';

// Tempat Sampah (khusus Super Admin): data yang dihapus bisa dipulihkan atau dihapus permanen.
const PURGE_NOTE = {
  employees: 'Semua absensi, pengajuan, slip gaji, akun login, dan PIN karyawan ini ikut terhapus permanen.',
  shifts: 'Riwayat absensi yang memakai shift ini tetap ada, tetapi tanpa nama shift.',
  payroll: 'Semua slip gaji pada periode ini ikut terhapus permanen.',
};
const when = (iso) => new Date(iso).toLocaleString('id-ID', {
  timeZone: store.db.settings.tz || 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export default function Sampah() {
  const db = useStore();
  const { confirm, toast } = useUI();
  const [kind, setKind] = useState('all');
  const list = db.trash || [];
  const kinds = Object.keys(api.TRASH_KIND).filter((k) => list.some((t) => t.kind === k));
  const shown = list.filter((t) => kind === 'all' || t.kind === kind);

  const restore = (t) => confirm('Pulihkan data?', `${api.TRASH_KIND[t.kind]} “${api.trashLabel(t)}” akan kembali seperti semula.`, 'Pulihkan',
    () => api.restoreItem(t.kind, t.id).then(() => toast('Data dipulihkan.')));
  const purge = (t) => confirm('Hapus permanen?', (
    <>
      <p><strong>{api.trashLabel(t)}</strong> akan dihapus selamanya dan <strong>tidak dapat dipulihkan</strong>.</p>
      {PURGE_NOTE[t.kind] && <p>{PURGE_NOTE[t.kind]}</p>}
    </>
  ), 'Hapus permanen', () => api.purgeItem(t.kind, t.id).then(() => toast('Data dihapus permanen.')), true);

  return (
    <>
      <div className="trash-intro">
        <Icon n="trash" />
        <p>Data yang dihapus masuk ke sini dan tidak terlihat oleh pengguna lain. Pulihkan bila terhapus tidak sengaja,
          atau hapus permanen bila sudah pasti. Hanya Super Admin yang dapat membuka halaman ini.</p>
      </div>
      {kinds.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Jenis data">
          <button type="button" role="tab" aria-selected={kind === 'all'} className={'chip' + (kind === 'all' ? ' active' : '')} onClick={() => setKind('all')}>Semua ({list.length})</button>
          {kinds.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={'chip' + (kind === k ? ' active' : '')} onClick={() => setKind(k)}>
              {api.TRASH_KIND[k]} ({list.filter((t) => t.kind === k).length})
            </button>
          ))}
        </div>
      )}
      {shown.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Data</th><th>Jenis</th><th>Dihapus</th><th /></tr></thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.kind + t.id}>
                  <td><strong>{api.trashLabel(t)}</strong></td>
                  <td>{api.TRASH_KIND[t.kind]}</td>
                  <td>{when(t.at)}<span className="sub">oleh {t.by || 'Super Admin'}</span></td>
                  <td><div className="acts">
                    <button className="btn btn-sm" onClick={() => restore(t)}>Pulihkan</button>
                    <button className="btn btn-sm btn-danger-ghost" onClick={() => purge(t)}>Hapus permanen</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Tempat Sampah kosong." /></div>}
    </>
  );
}
