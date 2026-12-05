// Calon pelanggan dari formulir "Minta demo" di halaman promosi.
import { useState } from 'react';
import * as api from '../../lib/api.js';
import { ymd, dTime, downloadCSV } from '../../lib/utils.js';
import { Empty, Icon, useStore, useUI } from '../../components/ui.jsx';

const STATUSES = ['Baru', 'Dihubungi', 'Demo', 'Deal', 'Batal'];

export default function Prospek() {
  const db = useStore();
  const { toast } = useUI();
  const [fs, setFs] = useState('');
  const list = (db.leads || []).filter((l) => !fs || l.status === fs);
  const setStatus = (id, s) => { try { api.setLeadStatus(id, s); toast('Status prospek diperbarui.'); } catch (e) { toast(e.message, 'bad'); } };
  const exportCsv = () => downloadCSV(`prospek-${ymd()}.csv`, ['Masuk', 'Nama', 'Perusahaan', 'Kontak', 'Jumlah karyawan', 'Kebutuhan', 'Status'],
    list.map((l) => [l.createdAt, l.name, l.company, l.contact, l.size, l.message, l.status]));
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Status</span>
          <select value={fs} onChange={(ev) => setFs(ev.target.value)}><option value="">Semua</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <div className="spacer" />
        <button className="btn" onClick={exportCsv} disabled={!list.length}><Icon n="download" />Unduh CSV</button>
      </div>
      {list.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Masuk</th><th>Nama</th><th>Perusahaan</th><th>Kontak</th><th>Karyawan</th><th>Kebutuhan</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.id}>
                  <td className="small">{dTime(l.createdAt)}</td>
                  <td><strong>{l.name}</strong></td>
                  <td>{l.company}</td>
                  <td>{l.contact}</td>
                  <td>{l.size}</td>
                  <td className="small" style={{ maxWidth: 280 }}>{l.message || '—'}</td>
                  <td>
                    <select value={l.status} onChange={(ev) => setStatus(l.id, ev.target.value)} aria-label={`Status prospek ${l.company}`}>
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Belum ada prospek." sub="Permintaan demo dari halaman promosi akan muncul di sini." /></div>}
      <p className="muted small mt">Pada versi produksi, halaman promosi dan aplikasi pelanggan dipasang terpisah; formulir ini dikirim ke server/CRM penjual.</p>
    </>
  );
}
