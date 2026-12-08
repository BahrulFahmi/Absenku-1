import { useState } from 'react';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { ymd, dDate, dTime, rp, hm, monthRange, downloadCSV } from '../../lib/utils.js';
import { emp, deptName, posName, shift, locName, empStats, recOf, EMP_STATUSES } from '../../lib/domain.js';
import { can, ROLE_LABEL } from '../../lib/rbac.js';
import { Badge, Empty, FormError, Icon, Pager, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';


function EmployeeForm({ id }) {
  const db = store.db;
  const { open, close, toast } = useUI();
  const e = id ? emp(id) : null;
  const u = e ? db.users.find((x) => x.employeeId === e.id) : null;
  const isSuper = can('settings.manage');
  const salaryOk = can('payroll.manage');
  const { onSubmit, error } = useSubmit(async (d, fd) => {
    const res = await api.saveEmployee(d, fd, id);
    toast(id ? 'Data karyawan diperbarui.' : 'Karyawan ditambahkan.');
    if (res.pin) open('PIN awal karyawan', <PinCard name={d.name} email={d.email} pin={res.pin} first />);
    else close();
  });
  const opts = (list, val) => list.filter((x) => x.active !== false || x.id === val).map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  const roles = u ? u.roles : ['employee'];
  return (
    <form onSubmit={onSubmit} noValidate>
      <h4 className="form-sec">Data pribadi</h4>
      <div className="grid2">
        <label className="field"><span>ID / Nomor karyawan *</span><input name="nik" defaultValue={e?.nik || api.nextNik()} /></label>
        <label className="field"><span>Nama lengkap *</span><input name="name" defaultValue={e?.name} /></label>
        <label className="field"><span>Email *</span><input type="email" name="email" defaultValue={e?.email} /></label>
        <label className="field"><span>Nomor telepon</span><input name="phone" defaultValue={e?.phone} /></label>
      </div>
      <label className="field"><span>Alamat</span><input name="address" defaultValue={e?.address} /></label>

      <h4 className="form-sec">Pekerjaan</h4>
      <div className="grid2">
        <label className="field"><span>Departemen *</span><select name="deptId" defaultValue={e?.deptId || ''}><option value="">Pilih…</option>{opts(db.departments, e?.deptId)}</select></label>
        <label className="field"><span>Jabatan *</span><select name="posId" defaultValue={e?.posId || ''}><option value="">Pilih…</option>{opts(db.positions, e?.posId)}</select></label>
        <label className="field"><span>Atasan langsung</span>
          <select name="supervisorId" defaultValue={e?.supervisorId || ''}><option value="">— Tidak ada —</option>
            {db.employees.filter((x) => x.active && x.id !== id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Tanggal bergabung *</span><input type="date" name="joinDate" defaultValue={e?.joinDate || ymd()} /></label>
        <label className="field"><span>Status kepegawaian</span><select name="empStatus" defaultValue={e?.empStatus || 'Tetap'}>{EMP_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field"><span>Shift *</span><select name="shiftId" defaultValue={e?.shiftId || ''}><option value="">Pilih…</option>{opts(db.shifts, e?.shiftId)}</select></label>
      </div>
      <div className="field"><span>Lokasi absensi yang diizinkan *</span>
        <div className="checks">
          {db.locations.map((l) => <label key={l.id} className="check"><input type="checkbox" name="locationIds" value={l.id} defaultChecked={e?.locationIds.includes(l.id)} /> {l.name}{!l.active && ' (nonaktif)'}{l.access?.mode === 'all' ? ' · otomatis semua' : l.access?.mode === 'dept' ? ' · otomatis per departemen' : ''}</label>)}
        </div>
      </div>

      {salaryOk && (
        <>
          <h4 className="form-sec">Gaji</h4>
          <div className="grid3">
            <label className="field"><span>Gaji pokok</span><input type="number" name="base" min="0" step="1000" defaultValue={e?.base ?? 0} /></label>
            <label className="field"><span>Tunjangan tetap</span><input type="number" name="allowance" min="0" step="1000" defaultValue={e?.allowance ?? 0} /></label>
            <label className="field"><span>Rekening</span><input name="bank" defaultValue={e?.bank} placeholder="BRI •••• 1234" /></label>
          </div>
        </>
      )}

      <h4 className="form-sec">Akun &amp; hak akses</h4>
      <div className="grid2">
        <label className="field"><span>{e ? 'Reset kata sandi (opsional)' : 'Kata sandi awal (opsional)'}</span><input type="password" name="password" autoComplete="new-password" placeholder="min. 8 karakter" /></label>
        <div className="field"><span>Login</span><p className="hint" style={{ margin: 0 }}>Karyawan login cukup dengan <strong>PIN 6 angka</strong> (unik per karyawan), atau email di atas dengan kata sandi. {e ? 'Gunakan tombol "Reset PIN" di daftar karyawan untuk membuat PIN baru.' : 'PIN awal dibuat otomatis dan ditampilkan setelah disimpan.'}</p></div>
      </div>
      <div className="field"><span>Role</span>
        <div className="checks">
          {['employee', 'approver', 'admin', 'payroll'].map((r) => (
            <label key={r} className="check">
              <input type="checkbox" name="roles" value={r} defaultChecked={roles.includes(r) || r === 'employee'} disabled={r === 'employee' || ((r === 'admin' || r === 'payroll') && !isSuper)} /> {ROLE_LABEL[r]}
            </label>
          ))}
        </div>
        {!isSuper && <small className="hint">Role Admin/HR dan Payroll hanya dapat diubah oleh Super Admin.</small>}
      </div>
      <FormError msg={error} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={close}>Batal</button>
        <button className="btn btn-primary">{e ? 'Simpan perubahan' : 'Tambah karyawan'}</button>
      </div>
    </form>
  );
}

function PinCard({ name, email, pin, first }) {
  const { close, toast } = useUI();
  const copy = () => navigator.clipboard?.writeText(pin).then(() => toast('PIN disalin.'), () => toast('Gagal menyalin. Catat PIN secara manual.', 'bad'));
  return (
    <div className="pin-card">
      <p>{first ? 'Akun dibuat untuk' : 'PIN baru untuk'} <strong>{name}</strong> ({email}).</p>
      <div className="pin-show" aria-label={`PIN ${pin.split('').join(' ')}`}>{pin}</div>
      <p className="hint">Berikan PIN ini langsung kepada karyawan. PIN ini saja sudah cukup untuk login, jadi jangan dibagikan ke orang lain. PIN hanya ditampilkan sekali ini. Jika karyawan lupa, reset lagi dari menu ini.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={copy}>Salin PIN</button>
        <button type="button" className="btn btn-primary" onClick={close}>Selesai</button>
      </div>
    </div>
  );
}

function EmployeeDetail({ id }) {
  useStore();
  const e = emp(id);
  const u = store.db.users.find((x) => x.employeeId === id);
  const day = ymd();
  const [from, to] = monthRange(day.slice(0, 7));
  const st = empStats(e, from, to);
  const recent = store.db.attendance.filter((a) => a.employeeId === id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return (
    <>
      <dl className="dgrid">
        <dt>Nama</dt><dd>{e.name} <Badge s={e.active ? 'Aktif' : 'Nonaktif'} /></dd>
        <dt>ID</dt><dd>{e.nik}</dd>
        <dt>Kontak</dt><dd>{e.email} · {e.phone || '—'}</dd>
        <dt>Departemen / jabatan</dt><dd>{deptName(e.deptId)} · {posName(e.posId)}</dd>
        <dt>Atasan</dt><dd>{e.supervisorId ? emp(e.supervisorId)?.name : '—'}</dd>
        <dt>Bergabung</dt><dd>{dDate(e.joinDate)} · {e.empStatus}</dd>
        <dt>Jadwal</dt><dd>{shift(e.shiftId)?.name || '—'}</dd>
        <dt>Lokasi</dt><dd>{e.locationIds.map(locName).join(', ')}</dd>
        <dt>Akun</dt><dd>Login: {e.email} · {u?.pin ? 'PIN aktif' : 'PIN belum dibuat'}{u?.password ? ' · kata sandi aktif' : ''}<br />{u?.roles.map((r) => ROLE_LABEL[r]).join(', ')}</dd>
        {can('payroll.manage') && <><dt>Gaji pokok</dt><dd>{rp(e.base)} + tunjangan {rp(e.allowance)}</dd></>}
      </dl>
      <div className="stats">
        <div className="stat"><div className="k">Hadir bulan ini</div><div className="v">{st.present}/{st.wd}</div></div>
        <div className="stat"><div className="k">Terlambat</div><div className="v">{st.late}</div></div>
        <div className="stat"><div className="k">Tidak hadir</div><div className="v">{st.absent}</div></div>
      </div>
      <h4 className="form-sec">Perangkat login</h4>
      {u?.devices?.length ? u.devices.map((d, i) => {
        const shared = api.deviceSharedWith(d.id, u.id);
        return (
          <div key={d.id} className="list-item dev-item">
            <div>
              <div className="strong">{d.label}{i === 0 && <span className="badge neutral" style={{ marginLeft: 8 }}>terakhir</span>}</div>
              <div className="muted small">Pertama {dTime(d.first)} · terakhir {dTime(d.last)} · {d.count}× dipakai</div>
              {shared.length > 0 && <span className="dev-warn">Juga dipakai {shared.join(', ')}</span>}
            </div>
          </div>
        );
      }) : <p className="muted small">Belum ada catatan perangkat. Tercatat otomatis saat karyawan login atau absen.</p>}
      {u?.devices?.length > 1 && <p className="hint">Lebih dari satu perangkat bisa wajar (ganti HP), tapi periksa bila bergantian setiap hari.</p>}
      <h4 className="form-sec">Absensi terakhir</h4>
      {recent.length ? recent.map((a) => (
        <div key={a.id} className="list-item"><span>{dDate(a.date)} · {hm(a.checkIn.at)}–{a.checkOut ? hm(a.checkOut.at) : '—'}</span><Badge s={a.status} /></div>
      )) : <Empty title="Belum ada absensi." />}
      {!recOf(e.id, day) && <p className="muted small mt">Belum absen hari ini.</p>}
    </>
  );
}

const PER = 10;
export default function Karyawan() {
  const db = useStore();
  const { open, toast, confirm } = useUI();
  const [q, setQ] = useState('');
  const [fd, setFd] = useState('');
  const [fs, setFs] = useState('active');
  const [page, setPage] = useState(1);
  const ql = q.trim().toLowerCase();
  const list = db.employees
    .filter((e) => (!ql || `${e.name} ${e.nik} ${e.email}`.toLowerCase().includes(ql)) && (!fd || e.deptId === fd) && (fs === 'all' || (fs === 'active' ? e.active : !e.active)))
    .sort((a, b) => a.nik.localeCompare(b.nik));
  const shown = list.slice((page - 1) * PER, page * PER);
  const exportCsv = () => downloadCSV(`karyawan-${ymd()}.csv`, ['ID', 'Nama', 'Email', 'Telepon', 'Departemen', 'Jabatan', 'Status kepegawaian', 'Tanggal bergabung', 'Shift', 'Lokasi', 'Aktif'],
    list.map((e) => [e.nik, e.name, e.email, e.phone, deptName(e.deptId), posName(e.posId), e.empStatus, e.joinDate, shift(e.shiftId)?.name, e.locationIds.map(locName).join(' | '), e.active ? 'Ya' : 'Tidak']));
  const reset = (fn) => (ev) => { fn(ev.target.value); setPage(1); };
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Cari</span><input value={q} onChange={reset(setQ)} placeholder="Nama, ID, atau email" /></label>
        <label className="field"><span>Departemen</span><select value={fd} onChange={reset(setFd)}><option value="">Semua</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="field"><span>Status</span><select value={fs} onChange={reset(setFs)}><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="all">Semua</option></select></label>
        <div className="spacer" />
        <button className="btn" onClick={exportCsv}><Icon n="download" />Unduh CSV</button>
        <button className="btn btn-primary" onClick={() => open('Tambah karyawan', <EmployeeForm />, { wide: true })}><Icon n="plus" />Tambah</button>
      </div>
      {shown.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>ID</th><th>Nama</th><th>Departemen</th><th>Shift</th><th>Lokasi</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id}>
                  <td>{e.nik}</td>
                  <td><strong>{e.name}</strong><span className="sub">{e.email}</span></td>
                  <td>{deptName(e.deptId)}<span className="sub">{posName(e.posId)}</span></td>
                  <td>{shift(e.shiftId)?.name || '—'}</td>
                  <td>{e.locationIds.map(locName).join(', ')}</td>
                  <td><Badge s={e.active ? 'Aktif' : 'Nonaktif'} /></td>
                  <td>
                    <div className="acts">
                      <button className="btn btn-sm" onClick={() => open(`Detail · ${e.name}`, <EmployeeDetail id={e.id} />, { wide: true })}>Detail</button>
                      <button className="btn btn-sm" onClick={() => open('Ubah data karyawan', <EmployeeForm id={e.id} />, { wide: true })}>Ubah</button>
                      {e.active && <button className="btn btn-sm" onClick={() => confirm(
                        'Reset PIN?',
                        `PIN lama ${e.name} tidak berlaku lagi. Sistem membuat PIN 6 angka baru untuk Anda berikan ke karyawan.`,
                        'Reset PIN',
                        () => { api.resetPin(e.id).then((pin) => open('PIN baru', <PinCard name={e.name} email={e.email} pin={pin} />)).catch((err) => toast(err.message, 'bad')); return 'keep'; },
                      )}>Reset PIN</button>}
                      <button className="btn btn-sm btn-ghost" onClick={() => confirm(
                        e.active ? 'Nonaktifkan karyawan?' : 'Aktifkan karyawan?',
                        e.active ? `${e.name} tidak dapat login lagi. Riwayat absensi dan penggajian tetap tersimpan.` : `${e.name} dapat login kembali.`,
                        e.active ? 'Nonaktifkan' : 'Aktifkan',
                        () => { api.toggleEmployee(e.id); toast(e.active ? 'Karyawan diaktifkan.' : 'Karyawan dinonaktifkan.'); },
                        e.active,
                      )}>{e.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                      <TrashBtn kind="employees" id={e.id} label={e.name} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Tidak ada karyawan yang cocok." /></div>}
      <Pager page={page} total={list.length} per={PER} onPage={setPage} />
      <p className="muted small mt">Karyawan yang keluar sebaiknya dinonaktifkan agar riwayat absen dan gajinya tetap ada. Hapus hanya untuk data yang salah input; data masuk ke Tempat Sampah dan masih bisa dipulihkan.</p>
    </>
  );
}
