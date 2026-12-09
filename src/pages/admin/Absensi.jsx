import { useState } from 'react';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { ymd, addDays, hm, dDate, dLongDay, dTime, fmtDist, downloadCSV } from '../../lib/utils.js';
import { emp, deptName, locName, workDur, durMin } from '../../lib/domain.js';
import { Badge, Empty, FormError, Icon, Pager, StoredImg, useStore, useSubmit, useUI } from '../../components/ui.jsx';

function Geo({ g, label }) {
  if (!g) return <p className="muted">Belum {label}.</p>;
  return (
    <div className="geo-row">
      {g.photo ? (
        <figure className="geo-photo">
          <StoredImg src={g.photo} alt={`Selfie ${label}`} />
          {g.photoSimulated && <figcaption><span className="badge warn">foto simulasi</span></figcaption>}
        </figure>
      ) : <div className="geo-photo none">Tanpa foto</div>}
    <dl className="dgrid">
      <dt>Waktu</dt><dd>{hm(g.at)} {g.manual && <span className="badge neutral">manual</span>}</dd>
      <dt>Koordinat</dt><dd>{g.lat != null ? <>{g.lat}, {g.lng} · <a href={`https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=18/${g.lat}/${g.lng}`} target="_blank" rel="noopener noreferrer">buka peta</a></> : '—'}</dd>
      <dt>Akurasi GPS</dt><dd>{g.accuracy != null ? `± ${g.accuracy} m` : '—'}</dd>
      <dt>Lokasi</dt><dd>{locName(g.locationId)}</dd>
      <dt>Jarak</dt><dd>{g.distance != null ? fmtDist(g.distance) : '—'}</dd>
      <dt>Geofence</dt><dd>{g.valid == null ? '—' : <Badge s={g.valid ? 'Di dalam radius' : 'Di luar radius'} />} {g.simulated && <span className="badge neutral">simulasi</span>}</dd>
      {g.device && <><dt>Perangkat</dt><dd className="small">{g.device}{g.deviceWarn?.length > 0 && g.deviceWarn.map((w) => <span key={w} className="dev-warn">{w}</span>)}</dd></>}
    </dl>
    </div>
  );
}

function AttendanceDetail({ id }) {
  useStore();
  const { toast } = useUI();
  const r = store.db.attendance.find((a) => a.id === id);
  const { onSubmit, error } = useSubmit((d, fd, form) => { api.adminCorrect(id, d); form.reset(); toast('Koreksi disimpan dan tercatat di audit log.'); });
  if (!r) return <Empty title="Data tidak ditemukan." />;
  const e = emp(r.employeeId);
  const logs = store.db.audit.filter((a) => a.ref === r.id);
  return (
    <>
      <p className="muted">{e.name} · {e.nik} · {dLongDay(r.date)}</p>
      <div className="row gap" style={{ marginBottom: 14 }}>
        <Badge s={r.status} />{r.lateMin > 0 && <span className="badge warn">terlambat {r.lateMin} mnt</span>}
        {r.review && <Badge s="Perlu tinjauan" />}{r.corrected && <Badge s="Dikoreksi" />}
        <span className="muted small">Durasi {workDur(r)}</span>
      </div>
      <h4 className="form-sec">Check-in</h4><Geo g={r.checkIn} label="check-in" />
      <h4 className="form-sec">Istirahat</h4>
      <p className="small">{r.breakStart ? <>{hm(r.breakStart)} – {r.breakEnd ? hm(r.breakEnd) : 'belum selesai'}{r.breakOver > 0 && <> · <span className="badge warn">lebih {r.breakOver} mnt dari jatah</span></>}{r.earlyMin > 0 && <> · <span className="badge warn">pulang cepat {r.earlyMin} mnt</span></>}</> : <span className="muted">Tidak tercatat (durasi istirahat shift tetap dikurangkan bila bekerja lebih dari 4 jam).</span>}</p>
      <h4 className="form-sec">Check-out</h4><Geo g={r.checkOut} label="check-out" />
      <h4 className="form-sec">Lembur</h4>
      {r.otStart ? <><Geo g={r.otStart} label="mulai lembur" />{r.otEnd ? <Geo g={r.otEnd} label="selesai lembur" /> : <p className="small"><span className="badge warn">Belum menekan “Selesai lembur”</span> Lembur tidak dihitung sampai jam selesai diisi.</p>}</>
        : <p className="small muted">Tidak ada lembur.</p>}
      {(r.note || r.internalNote) && <div className="note">{r.note && <div>Catatan karyawan: {r.note}</div>}{r.internalNote && <div>Catatan internal: {r.internalNote}</div>}</div>}

      <h4 className="form-sec">Koreksi manual</h4>
      <form onSubmit={onSubmit} noValidate>
        <div className="grid2">
          <label className="field"><span>Jam check-in</span><input type="time" name="inTime" defaultValue={r.checkIn ? hm(r.checkIn.at) : ''} /></label>
          <label className="field"><span>Jam check-out</span><input type="time" name="outTime" defaultValue={r.checkOut ? hm(r.checkOut.at) : ''} /></label>
          <label className="field"><span>Mulai lembur</span><input type="time" name="otStartTime" defaultValue={r.otStart ? hm(r.otStart.at) : ''} /></label>
          <label className="field"><span>Selesai lembur</span><input type="time" name="otEndTime" defaultValue={r.otEnd ? hm(r.otEnd.at) : ''} /></label>
        </div>
        <div className="checks" style={{ marginBottom: 12 }}>
          <label className="check"><input type="checkbox" name="clearOut" /> Hapus check-out</label>
          {r.otStart && <label className="check"><input type="checkbox" name="clearOt" /> Hapus lembur</label>}
          {r.review && <label className="check"><input type="checkbox" name="verify" defaultChecked /> Tandai terverifikasi</label>}
        </div>
        <label className="field"><span>Alasan koreksi (wajib)</span><input name="reason" placeholder="mis. sesuai bukti rapat di luar kantor" /></label>
        <label className="field"><span>Catatan internal (opsional)</span><input name="internalNote" defaultValue={r.internalNote} /></label>
        <FormError msg={error} />
        <div className="form-actions"><button className="btn btn-primary">Simpan koreksi</button></div>
      </form>

      <h4 className="form-sec">Riwayat perubahan</h4>
      {logs.length ? (
        <ul className="timeline">
          {logs.map((l) => (
            <li key={l.id}>
              <div><strong>{l.action}</strong> <span className="muted small">oleh {l.actor} · {dTime(l.at)}</span></div>
              <div className="small">{l.summary}</div>
              {l.before !== undefined && l.after && <div className="small muted">Sebelum: {l.before ? `${l.before.checkIn || '—'}–${l.before.checkOut || '—'} (${l.before.status})` : 'tidak ada'} → Sesudah: {l.after.checkIn || '—'}–{l.after.checkOut || '—'} ({l.after.status})</div>}
            </li>
          ))}
        </ul>
      ) : <p className="muted small">Belum ada perubahan.</p>}
    </>
  );
}

function AddAttendance() {
  const { close, toast } = useUI();
  const db = store.db;
  const { onSubmit, error } = useSubmit((d) => { api.adminAddAttendance(d); close(); toast('Absensi manual ditambahkan.'); });
  return (
    <form onSubmit={onSubmit} noValidate>
      <label className="field"><span>Karyawan</span><select name="employeeId" defaultValue=""><option value="">Pilih…</option>{db.employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.name} · {e.nik}</option>)}</select></label>
      <div className="grid3">
        <label className="field"><span>Tanggal</span><input type="date" name="date" max={ymd()} defaultValue={ymd()} /></label>
        <label className="field"><span>Jam check-in</span><input type="time" name="inTime" /></label>
        <label className="field"><span>Jam check-out</span><input type="time" name="outTime" /></label>
      </div>
      <label className="field"><span>Alasan (wajib)</span><input name="reason" /></label>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Simpan</button></div>
    </form>
  );
}

const PER = 15;
export default function Absensi() {
  const db = useStore();
  const { open } = useUI();
  const today = ymd();
  const [F, setF] = useState({ from: addDays(today, -6), to: today, emp: '', dept: '', loc: '', status: '' });
  const [page, setPage] = useState(1);
  const set = (k) => (ev) => { setF({ ...F, [k]: ev.target.value }); setPage(1); };
  const list = db.attendance.filter((a) => {
    const e = emp(a.employeeId);
    if (a.date < F.from || a.date > F.to) return false;
    if (F.emp && a.employeeId !== F.emp) return false;
    if (F.dept && e.deptId !== F.dept) return false;
    if (F.loc && a.checkIn.locationId !== F.loc) return false;
    if (F.status === 'review') return a.review;
    if (F.status === 'corrected') return a.corrected;
    if (F.status === 'noout') return !a.checkOut;
    if (F.status) return a.status === F.status;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || a.checkIn.at.localeCompare(b.checkIn.at));
  const shown = list.slice((page - 1) * PER, page * PER);
  const exportCsv = () => downloadCSV(`absensi-${F.from}_${F.to}.csv`,
    ['Tanggal', 'ID', 'Nama', 'Departemen', 'Check-in', 'Check-out', 'Durasi (menit)', 'Lokasi', 'Jarak check-in (m)', 'Lat', 'Lng', 'Status', 'Terlambat (menit)', 'Dikoreksi', 'Perlu tinjauan'],
    list.map((a) => { const e = emp(a.employeeId); return [a.date, e.nik, e.name, deptName(e.deptId), hm(a.checkIn.at), a.checkOut ? hm(a.checkOut.at) : '', durMin(a) ?? '', locName(a.checkIn.locationId), a.checkIn.distance ?? '', a.checkIn.lat ?? '', a.checkIn.lng ?? '', a.status, a.lateMin, a.corrected ? 'Ya' : 'Tidak', a.review ? 'Ya' : 'Tidak']; }));
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Dari</span><input type="date" value={F.from} max={F.to} onChange={set('from')} /></label>
        <label className="field"><span>Sampai</span><input type="date" value={F.to} max={today} onChange={set('to')} /></label>
        <label className="field"><span>Karyawan</span><select value={F.emp} onChange={set('emp')}><option value="">Semua</option>{db.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label className="field"><span>Departemen</span><select value={F.dept} onChange={set('dept')}><option value="">Semua</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="field"><span>Lokasi</span><select value={F.loc} onChange={set('loc')}><option value="">Semua</option>{db.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label className="field"><span>Status</span>
          <select value={F.status} onChange={set('status')}>
            <option value="">Semua</option><option>Hadir</option><option>Terlambat</option>
            <option value="review">Perlu tinjauan</option><option value="corrected">Dikoreksi</option><option value="noout">Tanpa check-out</option>
          </select>
        </label>
      </div>
      <div className="row gap" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
        <span className="muted small">{list.length} catatan</span>
        <div className="row gap">
          <button className="btn" onClick={exportCsv}><Icon n="download" />Unduh CSV</button>
          <button className="btn btn-primary" onClick={() => open('Tambah absensi manual', <AddAttendance />)}><Icon n="plus" />Absensi manual</button>
        </div>
      </div>
      {shown.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Tanggal</th><th>Karyawan</th><th>Check-in</th><th>Check-out</th><th>Durasi</th><th>Lokasi</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((a) => {
                const e = emp(a.employeeId);
                return (
                  <tr key={a.id}>
                    <td>{dDate(a.date)}</td>
                    <td>{e.name}<span className="sub">{deptName(e.deptId)}</span></td>
                    <td>{hm(a.checkIn.at)}<span className="sub">{a.checkIn.distance != null ? fmtDist(a.checkIn.distance) : 'manual'}</span></td>
                    <td>{a.checkOut ? hm(a.checkOut.at) : '—'}{a.otStart && <div className="muted small">lembur {hm(a.otStart.at)}–{a.otEnd ? hm(a.otEnd.at) : '…'}</div>}</td>
                    <td>{workDur(a)}</td>
                    <td>{locName(a.checkIn.locationId)}</td>
                    <td><div className="row gap"><Badge s={a.status} />{a.review && <Badge s="Perlu tinjauan" />}{a.corrected && <Badge s="Dikoreksi" />}</div></td>
                    <td><div className="acts"><button className="btn btn-sm" onClick={() => open('Detail absensi', <AttendanceDetail id={a.id} />, { wide: true })}>Detail</button></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Tidak ada data absensi pada filter ini." /></div>}
      <Pager page={page} total={list.length} per={PER} onPage={setPage} />
      <p className="muted small mt">Koreksi absensi karyawan diproses di menu Pengajuan. Setiap perubahan oleh admin menyimpan nilai sebelum & sesudah.</p>
    </>
  );
}
