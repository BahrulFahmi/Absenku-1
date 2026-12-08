// Komponen yang dipakai portal karyawan dan panel admin.
import { useEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { store } from '../lib/store.js';
import * as api from '../lib/api.js';
import { ymd, dDate, dTime, rp, monthName, toMin, daysBetween, printHTML } from '../lib/utils.js';
import { emp, deptName, posName, approverEmp, leaveRemaining, REQ_TYPES, CORR_KINDS } from '../lib/domain.js';
import { me, myEmp, canSeeReq, canDecide } from '../lib/rbac.js';
import { Badge, Empty, FormError, Icon, useStore, useSubmit, useUI, FileLink } from './ui.jsx';

/* ---------- Form pengajuan karyawan ---------- */
export function RequestForm({ preset = {} }) {
  const e = myEmp();
  const { close, toast } = useUI();
  const [type, setType] = useState(preset.type || 'Izin');
  const ap = approverEmp(e);
  const { onSubmit, error } = useSubmit(async (d, fd) => {
    const r = await api.createRequest({ ...d, type, file: fd.get('file') });
    close();
    toast(`Pengajuan ${r.type} terkirim ke ${ap ? ap.name : 'Admin/HR'}.`);
  });
  const timed = type === 'Lembur' || type === 'Izin Keluar Kantor';
  const corr = type === 'Koreksi Absensi';
  const today = ymd();
  return (
    <form onSubmit={onSubmit} noValidate>
      <label className="field"><span>Jenis pengajuan</span>
        <select value={type} onChange={(ev) => setType(ev.target.value)}>
          {REQ_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      {corr ? (
        <div className="grid2">
          <label className="field"><span>Tanggal absensi</span><input type="date" name="start" defaultValue={preset.start || today} max={today} required /></label>
          <label className="field"><span>Jenis koreksi</span>
            <select name="corrKind" defaultValue={preset.corrKind || CORR_KINDS[0]}>{CORR_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
          </label>
          <label className="field"><span>Jam yang diminta</span><input type="time" name="corrTime" required /></label>
        </div>
      ) : (
        <div className="grid2">
          <label className="field"><span>Tanggal mulai</span><input type="date" name="start" defaultValue={preset.start || today} required /></label>
          <label className="field"><span>Tanggal selesai</span><input type="date" name="end" defaultValue={preset.start || today} /></label>
        </div>
      )}
      {timed && (
        <div className="grid2">
          <label className="field"><span>Jam mulai</span><input type="time" name="startTime" required /></label>
          <label className="field"><span>Jam selesai</span><input type="time" name="endTime" required /></label>
        </div>
      )}
      <label className="field"><span>Alasan / keterangan</span>
        <textarea name="reason" rows="3" maxLength="500" required placeholder="Jelaskan alasan pengajuan" />
      </label>
      <label className="field"><span>Lampiran {type === 'Sakit' ? '(wajib jika lebih dari 1 hari)' : '(opsional)'}</span>
        <input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" />
        <small className="hint">PDF, JPG, atau PNG · maksimal 2 MB</small>
      </label>
      <div className="note">
        Diteruskan ke <strong>{ap ? ap.name : 'Admin/HR'}</strong>
        {type === 'Cuti' && <> · Sisa cuti Anda <strong>{leaveRemaining(e)} hari</strong></>}
      </div>
      <FormError msg={error} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={close}>Batal</button>
        <button className="btn btn-primary">Kirim pengajuan</button>
      </div>
    </form>
  );
}

/* ---------- Detail pengajuan (karyawan & approver) ---------- */
export function RequestDetail({ id }) {
  useStore();
  const { close, toast, confirm } = useUI();
  const r = store.db.requests.find((x) => x.id === id);
  const decide = useSubmit(async (d) => {
    await api.decideRequest(id, d.decision, d.note);
    toast(`Pengajuan ${d.decision.toLowerCase()}.`);
    close();
  });
  const resub = useSubmit((d) => { api.resubmitRequest(id, d.reason); toast('Pengajuan dikirim ulang.'); close(); });
  if (!r || !canSeeReq(r)) return <Empty title="Pengajuan tidak ditemukan atau Anda tidak memiliki akses." />;
  const e = emp(r.employeeId);
  const own = r.employeeId === me().employeeId;
  const days = daysBetween(r.start, r.end);
  return (
    <div>
      <dl className="dgrid">
        <dt>Karyawan</dt><dd>{e.name} <span className="muted small">· {e.nik} · {deptName(e.deptId)}</span></dd>
        <dt>Jenis</dt><dd>{r.type}</dd>
        <dt>Tanggal</dt><dd>{dDate(r.start)}{r.end !== r.start && <> s/d {dDate(r.end)} ({days} hari)</>}</dd>
        {r.startTime && <><dt>Jam</dt><dd>{r.startTime}–{r.endTime} ({((toMin(r.endTime) - toMin(r.startTime)) / 60).toFixed(1)} jam)</dd></>}
        {r.correction && <><dt>Koreksi</dt><dd>{r.correction.kind} → <strong>{r.correction.time}</strong></dd></>}
        <dt>Alasan</dt><dd>{r.reason}</dd>
        <dt>Lampiran</dt><dd>{r.attachment ? <>{r.attachment.path ? <FileLink path={r.attachment.path}>{r.attachment.name}</FileLink> : r.attachment.name} <span className="muted small">({Math.round(r.attachment.size / 1024)} KB)</span></> : '—'}</dd>
        <dt>Approver</dt><dd>{r.approverId ? emp(r.approverId)?.name : 'Admin/HR'}</dd>
        <dt>Status</dt><dd><Badge s={r.status} /></dd>
      </dl>
      <h4 className="form-sec">Riwayat status</h4>
      <ul className="timeline">
        {r.history.map((h, i) => (
          <li key={i}>
            <div><strong>{h.action}</strong> <span className="muted small">oleh {h.by} · {dTime(h.at)}</span></div>
            {h.note && <div className="small">“{h.note}”</div>}
          </li>
        ))}
      </ul>

      {own && ['Menunggu Persetujuan', 'Perlu Revisi'].includes(r.status) && (
        <div className="form-actions">
          <button className="btn" onClick={() => confirm('Batalkan pengajuan?', 'Pengajuan akan dibatalkan dan tidak diproses.', 'Ya, batalkan', () => { api.cancelRequest(id); toast('Pengajuan dibatalkan.'); }, true)}>Batalkan pengajuan</button>
        </div>
      )}
      {own && r.status === 'Perlu Revisi' && (
        <form onSubmit={resub.onSubmit} noValidate className="mt">
          <label className="field"><span>Perbarui alasan</span><textarea name="reason" rows="3" defaultValue={r.reason} /></label>
          <FormError msg={resub.error} />
          <div className="form-actions"><button className="btn btn-primary">Kirim ulang</button></div>
        </form>
      )}
      {canDecide(r) && (
        <form onSubmit={decide.onSubmit} noValidate>
          <div className="sep" />
          <label className="field"><span>Catatan keputusan (wajib untuk tolak / revisi)</span><textarea name="note" rows="2" maxLength="300" /></label>
          <FormError msg={decide.error} />
          <div className="form-actions">
            <button className="btn" name="decision" value="Perlu Revisi">Minta revisi</button>
            <button className="btn btn-danger" name="decision" value="Ditolak">Tolak</button>
            <button className="btn btn-primary" name="decision" value="Disetujui">Setujui</button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ---------- Slip gaji ---------- */
export function SlipView({ p, r }) {
  const S = store.db.settings;
  const e = emp(r.employeeId);
  const inc = [['Gaji pokok', r.base], ['Tunjangan', r.allowance], [r.otMode === 'nominal' ? `Uang lembur (${r.overtimeHours.toLocaleString('id-ID')} jam × ${rp(r.otPay)})` : `Uang lembur (${r.overtimeHours.toLocaleString('id-ID')} jam)`, r.overtime], ['Insentif / bonus', r.bonus]];
  if (r.adjust > 0) inc.push([`Penyesuaian${r.adjustNote ? ` (${r.adjustNote})` : ''}`, r.adjust]);
  const lateLabel = r.lateMode === 'blok'
    ? `Keterlambatan (${r.lateMin || 0} menit = ${r.lateUnits}× per ${r.lateBlock} menit)`
    : `Keterlambatan (${r.lateCount}×)`;
  const ded = [[lateLabel, r.lateDed], [`Tidak hadir (${r.absentDays} hari)`, r.absentDed], [`BPJS (${S.bpjsRate}%)`, r.bpjs], [`PPh 21 (estimasi ${S.taxRate}%)`, r.tax]];
  if (r.adjust < 0) ded.push([`Penyesuaian${r.adjustNote ? ` (${r.adjustNote})` : ''}`, -r.adjust]);
  const T = ({ title, rows, total, totalLabel }) => (
    <table className="slip-t">
      <thead><tr><th>{title}</th><th className="num">Jumlah</th></tr></thead>
      <tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{rp(v)}</td></tr>)}</tbody>
      <tfoot><tr><td>{totalLabel}</td><td className="num">{rp(total)}</td></tr></tfoot>
    </table>
  );
  return (
    <div className="slip">
      <div className="slip-head">
        <div><div className="slip-co">{S.company || S.appName}</div><div className="muted small">Slip Gaji · Periode {monthName(p.period)}</div></div>
        <div className="right small"><div>Status: {p.status}</div><div>Tanggal bayar: {dDate(p.payDate)}</div></div>
      </div>
      <dl className="slip-id">
        <dt>Nama</dt><dd>{e.name}</dd><dt>ID karyawan</dt><dd>{e.nik}</dd>
        <dt>Departemen</dt><dd>{deptName(e.deptId)}</dd><dt>Jabatan</dt><dd>{posName(e.posId)}</dd>
        <dt>Kehadiran</dt><dd>{r.present} dari {r.wd} hari kerja</dd><dt>Rekening</dt><dd>{e.bank || '—'}</dd>
      </dl>
      <div className="slip-cols">
        <T title="Pendapatan" rows={inc} total={r.gross} totalLabel="Total pendapatan" />
        <T title="Potongan" rows={ded} total={r.totalDed} totalLabel="Total potongan" />
      </div>
      <div className="slip-net"><span>Gaji bersih (take-home pay)</span><strong>{rp(r.net)}</strong></div>
      <p className="muted small">Dokumen ini dibuat otomatis oleh sistem dan bersifat rahasia.</p>
    </div>
  );
}
export function printSlip(p, r) {
  const e = emp(r.employeeId);
  printHTML(`Slip-Gaji-${e.nik}-${p.period}`, renderToStaticMarkup(<SlipView p={p} r={r} />));
}
// Lembar A4 (210 × 297 mm = 794 × 1123 px di 96 dpi). Di layar sempit lembar diperkecil utuh, bukan dilipat.
const A4_W = 794, A4_H = 1123;
function A4Sheet({ children }) {
  const box = useRef(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setK(Math.min(1, el.clientWidth / A4_W));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="a4-fit" ref={box} style={{ height: A4_H * k }}>
      <div className="a4" style={{ transform: `scale(${k})` }}>{children}</div>
    </div>
  );
}
export function SlipModal({ p, r }) {
  return (
    <>
      <div className="a4-bar">
        <span className="muted small">Pratinjau ukuran A4</span>
        <button className="btn btn-primary btn-sm" onClick={() => printSlip(p, r)}><Icon n="download" />Unduh PDF</button>
      </div>
      <A4Sheet><SlipView p={p} r={r} /></A4Sheet>
    </>
  );
}

/* ---------- Notifikasi ---------- */
export function NotifList() {
  useStore();
  const u = me();
  const list = store.db.notifications.filter((n) => n.userId === u.id).slice(0, 30);
  return (
    <div>
      {list.length ? list.map((n) => (
        <div key={n.id} className="list-item">
          <div><div className={n.read ? '' : 'strong'}>{n.text}</div><div className="muted small">{dTime(n.at)}</div></div>
          {!n.read && <span className="badge neutral">Baru</span>}
        </div>
      )) : <Empty title="Belum ada notifikasi." />}
      {list.some((n) => !n.read) && (
        <div className="form-actions"><button className="btn" onClick={() => api.readAllNotif()}>Tandai semua dibaca</button></div>
      )}
    </div>
  );
}
export const unreadCount = () => { const u = me(); return u ? store.db.notifications.filter((n) => n.userId === u.id && !n.read).length : 0; };
