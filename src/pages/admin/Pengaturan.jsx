import * as api from '../../lib/api.js';
import { accountEmail } from '../../lib/api.js';
import { THEMES } from '../../lib/theme.js';
import { emp } from '../../lib/domain.js';
import { PERM_LIST, ROLES, ROLE_LABEL, can } from '../../lib/rbac.js';
import { useState } from 'react';
import { FormError, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import { go } from '../../components/router.jsx';

// Pratinjau & konfirmasi: ubah ID semua karyawan ke format baru.
function RenumberPreview({ prefix, digits, rows }) {
  const { close, toast } = useUI();
  const [busy, setBusy] = useState(false);
  const changed = rows.filter((r) => r.old_nik !== r.new_nik);
  const run = async () => {
    setBusy(true);
    try {
      const res = await api.renumberNiks(prefix, digits, true);
      close();
      toast(`${res.filter((r) => r.old_nik !== r.new_nik).length} ID karyawan diubah.`);
    } catch (e) { toast(e.message, 'bad'); setBusy(false); }
  };
  if (!changed.length) {
    return (
      <>
        <p>Semua ID karyawan sudah sesuai format <strong>{prefix}{'0'.repeat(digits)}</strong>. Tidak ada yang perlu diubah.</p>
        <div className="form-actions"><button className="btn btn-primary" onClick={close}>Tutup</button></div>
      </>
    );
  }
  return (
    <>
      <p><strong>{changed.length} dari {rows.length} karyawan</strong> akan mendapat ID baru. Urutan nomor mengikuti ID lama.</p>
      <div className="renum-list" role="list">
        {rows.map((r) => (
          <div key={r.emp_id} role="listitem" className={'renum-row' + (r.old_nik === r.new_nik ? ' same' : '')}>
            <span className="renum-name">{r.name}</span>
            <span className="renum-ids"><s>{r.old_nik}</s><b>{r.new_nik}</b></span>
          </div>
        ))}
      </div>
      <p className="hint">Format ini juga langsung disimpan sebagai format ID baru. Slip gaji dan laporan yang sudah diunduh atau dicetak tetap memakai ID lama. Login dengan PIN atau email tidak terpengaruh.</p>
      <div className="form-actions">
        <button className="btn" onClick={close} disabled={busy}>Batal</button>
        <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Mengubah…' : `Ubah ${changed.length} ID`}</button>
      </div>
    </>
  );
}

// Format ID karyawan baru, dengan contoh ID berikutnya.
function NikFormat({ S }) {
  const { open, toast } = useUI();
  const [checking, setChecking] = useState(false);
  const f0 = api.nikFormat(S);
  const [prefix, setPrefix] = useState(f0.prefix);
  const [digits, setDigits] = useState(String(f0.digits));
  const d = Math.min(8, Math.max(1, parseInt(digits, 10) || 1));
  return (
    <div className="nik-format">
      <label className="field"><span>Awalan ID karyawan</span>
        <input name="nikPrefix" value={prefix} onChange={(ev) => setPrefix(ev.target.value)} maxLength={12} placeholder="Contoh: KRY-, PEG-, atau kosong" autoCapitalize="characters" />
      </label>
      <label className="field"><span>Jumlah digit nomor</span>
        <input name="nikDigits" type="number" min="1" max="8" value={digits} onChange={(ev) => setDigits(ev.target.value)} />
      </label>
      <div className="field"><span>ID karyawan baru berikutnya</span><p className="nik-next">{api.nextNik({ prefix: prefix.trim(), digits: d })}</p></div>
      {can('employee.manage') && (
        <div className="nik-renum">
          <button type="button" className="btn btn-sm" disabled={checking} onClick={async () => {
            setChecking(true);
            try {
              const rows = await api.renumberNiks(prefix.trim(), d, false);
              open('Ubah ID semua karyawan', <RenumberPreview prefix={prefix.trim()} digits={d} rows={rows} />, { wide: true });
            } catch (e) { toast(e.message, 'bad'); }
            setChecking(false);
          }}>{checking ? 'Memeriksa…' : 'Ubah ID semua karyawan ke format ini'}</button>
          <span className="muted small">Ada pratinjau sebelum diubah.</span>
        </div>
      )}
    </div>
  );
}

export default function Pengaturan() {
  const db = useStore();
  const S = db.settings;
  const { toast, confirm } = useUI();
  const { onSubmit, error } = useSubmit((d) => { api.saveSettings(d); toast('Pengaturan disimpan.'); });
  const act = (fn, ok) => { try { fn(); if (ok) toast(ok); } catch (e) { toast(e.message, 'bad'); } };
  return (
    <>
      <section className="card">
        <div className="card-head"><h2>Perusahaan &amp; kebijakan</h2></div>
        <form onSubmit={onSubmit} noValidate>
          <div className="grid3">
            <label className="field"><span>Nama perusahaan</span><input name="company" defaultValue={S.company} placeholder="Tampil di slip gaji, laporan, dan pesan WA" /></label>
            <label className="field"><span>Nama aplikasi</span><input name="appName" defaultValue={S.appName} /></label>
            <label className="field"><span>Zona waktu</span>
              <select name="tz" defaultValue={S.tz}>
                <option value="Asia/Jakarta">WIB · Asia/Jakarta</option>
                <option value="Asia/Makassar">WITA · Asia/Makassar</option>
                <option value="Asia/Jayapura">WIT · Asia/Jayapura</option>
              </select>
            </label>
            <label className="field"><span>Batas akurasi GPS (meter)</span><input type="number" name="accuracyLimit" defaultValue={S.accuracyLimit} /></label>
            <label className="field"><span>Kuota cuti tahunan (hari)</span><input type="number" name="leaveQuota" defaultValue={S.leaveQuota} /></label>
          </div>
          <NikFormat S={S} />
          <p className="hint" style={{ marginTop: -4 }}>Dipakai otomatis saat menambah karyawan dan tetap bisa diubah per karyawan. ID karyawan lama tidak berubah.</p>
          <div className="checks" style={{ flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            <label className="check"><input type="checkbox" name="checkoutInRadius" defaultChecked={S.checkoutInRadius} /> Check-out wajib di dalam radius lokasi</label>
            <label className="check"><input type="checkbox" name="selfieRequired" defaultChecked={S.selfieRequired} /> Wajib foto selfie kamera depan saat absen masuk &amp; pulang</label>
          </div>
          <p className="hint">Absensi dengan akurasi GPS lebih buruk dari batas di atas tetap tersimpan, tetapi ditandai “Perlu tinjauan”.</p>
          <FormError msg={error} />
          <div className="form-actions"><button className="btn btn-primary">Simpan pengaturan</button></div>
        </form>
      </section>

      <section className="card">
        <div className="card-head"><h2>Warna aplikasi</h2><span className="muted small">Berlaku untuk semua pengguna</span></div>
        <div className="theme-pick" role="radiogroup" aria-label="Tema warna">
          {Object.entries(THEMES).map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={(S.theme || 'teduh') === k} className={'theme-opt' + ((S.theme || 'teduh') === k ? ' on' : '')}
              onClick={() => act(() => api.setTheme(k), `Tema "${t.label}" diterapkan.`)}>
              <span className="theme-sw" aria-hidden="true">
                <i style={{ background: t.vars['--side'] }} /><i style={{ background: t.vars['--primary'] }} /><i style={{ background: t.vars['--bg'] }} />
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Role &amp; permission</h2><span className="muted small">Dicek di setiap aksi, bukan hanya menu</span></div>
        <div className="table-wrap">
          <table className="t perm-t">
            <thead><tr><th>Permission</th>{ROLES.map((r) => <th key={r}>{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>
              {PERM_LIST.map(([p, label]) => (
                <tr key={p}>
                  <td>{label}<span className="sub">{p}</span></td>
                  {ROLES.map((r) => (
                    <td key={r}>
                      <input type="checkbox" aria-label={`${label} untuk ${ROLE_LABEL[r]}`} checked={db.rolePerms[r].includes(p)} disabled={r === 'superadmin'}
                        onChange={() => act(() => api.togglePerm(r, p))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Akun &amp; role pengguna</h2></div>
        <div className="table-wrap">
          <table className="t perm-t">
            <thead><tr><th>Akun</th>{ROLES.map((r) => <th key={r}>{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td>{accountEmail(u)}<span className="sub">{u.employeeId ? emp(u.employeeId)?.name : 'Tanpa data karyawan'}{u.active === false ? ' · nonaktif' : ''}</span></td>
                  {ROLES.map((r) => (
                    <td key={r}>
                      <input type="checkbox" aria-label={`${ROLE_LABEL[r]} untuk ${accountEmail(u)}`} checked={u.roles.includes(r)} disabled={r === 'employee' && !u.employeeId}
                        onChange={(ev) => act(() => api.setUserRole(u.id, r, ev.target.checked), 'Role diperbarui.')} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
