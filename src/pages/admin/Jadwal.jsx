import * as api from '../../lib/api.js';
import { ymd, dDay } from '../../lib/utils.js';
import { shift, deptName, DAY_NAMES, breakAllowed } from '../../lib/domain.js';
import { Badge, Empty, FormError, Icon, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';

function ShiftForm({ id }) {
  const { close, toast } = useUI();
  const s = id ? shift(id) : null;
  const { onSubmit, error } = useSubmit((d, fd) => { api.saveShift(d, fd, id); close(); toast(id ? 'Shift diperbarui.' : 'Shift ditambahkan.'); });
  return (
    <form onSubmit={onSubmit} noValidate>
      <label className="field"><span>Nama shift *</span><input name="name" defaultValue={s?.name} /></label>
      <div className="grid2">
        <label className="field"><span>Jam mulai kerja</span><input type="time" name="start" defaultValue={s?.start || '08:00'} /></label>
        <label className="field"><span>Jam selesai kerja</span><input type="time" name="end" defaultValue={s?.end || '17:00'} /></label>
        <label className="field"><span>Batas awal check-in</span><input type="time" name="open" defaultValue={s?.open || '06:00'} /></label>
        <label className="field"><span>Batas akhir check-in</span><input type="time" name="close" defaultValue={s?.close || '12:00'} /></label>
        <label className="field"><span>Toleransi keterlambatan (menit)</span><input type="number" name="tolerance" min="0" max="240" defaultValue={s?.tolerance ?? 15} /></label>
        <label className="field"><span>Toleransi pulang cepat (menit)</span><input type="number" name="earlyTol" min="0" max="240" defaultValue={s?.earlyTol ?? 0} /></label>
      </div>
      <h4 className="form-sec">Jam istirahat</h4>
      <div className="grid2">
        <label className="field"><span>Mulai istirahat</span><input type="time" name="breakStart" defaultValue={s ? s.breakStart : '12:00'} /></label>
        <label className="field"><span>Selesai istirahat</span><input type="time" name="breakEnd" defaultValue={s ? s.breakEnd : '13:00'} /></label>
        <label className="field"><span>Toleransi lebih istirahat (menit)</span><input type="number" name="breakTol" min="0" max="120" defaultValue={s?.breakTol ?? 5} /></label>
      </div>
      <p className="hint">Kosongkan keduanya bila shift tanpa istirahat. Durasi istirahat dikurangkan dari jam kerja; karyawan menekan "Mulai/Selesai istirahat" di menu Absen.</p>
      <div className="field"><span>Hari kerja</span>
        <div className="checks">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <label key={d} className="check"><input type="checkbox" name="days" value={d} defaultChecked={s ? s.days.includes(d) : d >= 1 && d <= 5} /> {DAY_NAMES[d]}</label>)}
        </div>
      </div>
      <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" name="active" defaultChecked={s ? s.active : true} /> Shift aktif</label>
      <p className="hint">Status terlambat dihitung dari jam mulai + toleransi. Check-out sebelum jam selesai dikurangi toleransi pulang cepat ditandai "pulang cepat". Istirahat yang melewati durasi + toleransinya ditandai "lebih istirahat".</p>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Simpan shift</button></div>
    </form>
  );
}

export default function Jadwal() {
  const db = useStore();
  const { open, toast, confirm } = useUI();
  const hol = useSubmit((d, fd, form) => { api.addHoliday(d.date, d.name); form.reset(); toast('Hari libur ditambahkan.'); });
  const assign = (empId, shiftId) => { try { api.assignShift(empId, shiftId); toast('Shift karyawan diperbarui.'); } catch (e) { toast(e.message, 'bad'); } };
  return (
    <>
      <section className="card">
        <div className="card-head"><h2>Shift kerja</h2><button className="btn btn-primary btn-sm" onClick={() => open('Tambah shift', <ShiftForm />)}><Icon n="plus" />Tambah shift</button></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Shift</th><th>Jam kerja</th><th>Jendela check-in</th><th>Toleransi</th><th>Istirahat</th><th>Hari kerja</th><th className="num">Karyawan</th><th>Status</th><th /></tr></thead>
            <tbody>
              {db.shifts.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.start}–{s.end}</td>
                  <td>{s.open}–{s.close}</td>
                  <td>{s.tolerance} mnt</td>
                  <td>{s.breakStart ? <>{s.breakStart}–{s.breakEnd}<span className="sub">{breakAllowed(s)} mnt</span></> : '—'}</td>
                  <td>{s.days.map((d) => DAY_NAMES[d]).join(', ')}</td>
                  <td className="num">{db.employees.filter((e) => e.active && e.shiftId === s.id).length}</td>
                  <td><Badge s={s.active ? 'Aktif' : 'Nonaktif'} /></td>
                  <td><div className="acts">
                    <button className="btn btn-sm" onClick={() => open('Ubah shift', <ShiftForm id={s.id} />)}>Ubah</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => { try { api.toggleShift(s.id); } catch (e) { toast(e.message, 'bad'); } }}>{s.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                    <TrashBtn kind="shifts" id={s.id} label={s.name} />
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="cols">
        <section className="card">
          <div className="card-head"><h2>Penugasan shift</h2></div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Karyawan</th><th>Shift</th></tr></thead>
              <tbody>
                {db.employees.filter((e) => e.active).map((e) => (
                  <tr key={e.id}>
                    <td>{e.name}<span className="sub">{deptName(e.deptId)}</span></td>
                    <td>
                      <select value={e.shiftId} onChange={(ev) => assign(e.id, ev.target.value)} aria-label={`Shift ${e.name}`}>
                        {db.shifts.filter((s) => s.active || s.id === e.shiftId).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start}–{s.end})</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h2>Hari libur &amp; cuti bersama</h2></div>
          <form onSubmit={hol.onSubmit} noValidate className="grid2">
            <label className="field"><span>Tanggal</span><input type="date" name="date" defaultValue={ymd()} /></label>
            <label className="field"><span>Keterangan</span><input name="name" placeholder="mis. Idul Fitri" /></label>
            <div style={{ gridColumn: '1 / -1' }}><FormError msg={hol.error} /><button className="btn btn-primary btn-sm">Tambah hari libur</button></div>
          </form>
          <div className="sep" />
          {db.holidays.length ? db.holidays.map((h) => (
            <div key={h.id} className="list-item">
              <div><div className="strong">{h.name}</div><div className="muted small">{dDay(h.date)}</div></div>
              <TrashBtn kind="holidays" id={h.id} label={`${h.name} (${dDay(h.date)})`} />
            </div>
          )) : <Empty title="Belum ada hari libur." />}
        </section>
      </div>
    </>
  );
}
