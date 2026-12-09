import { useState } from 'react';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { ymd, rp, dDate, dTime, monthName, downloadCSV } from '../../lib/utils.js';
import { emp, deptName, PAY_STEPS } from '../../lib/domain.js';
import { Badge, Empty, FormError, Icon, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';
import { SlipModal } from '../../components/shared.jsx';

function NewPeriod({ onDone }) {
  const { close, toast } = useUI();
  const { onSubmit, error } = useSubmit((d) => { const p = api.createPeriod(d.period, d.payDate); close(); toast('Periode dibuat. Data kehadiran sudah dihitung.'); onDone(p.id); });
  const m = ymd().slice(0, 7);
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="grid2">
        <label className="field"><span>Periode (bulan)</span><input type="month" name="period" defaultValue={m} /></label>
        <label className="field"><span>Tanggal pembayaran</span><input type="date" name="payDate" defaultValue={`${m}-28`} /></label>
      </div>
      <p className="hint">Sistem mengambil data kehadiran, keterlambatan, ketidakhadiran, dan lembur (dari tombol “Mulai lembur” s.d. “Selesai lembur” yang ditekan karyawan setelah absen pulang) sebagai dasar perhitungan.</p>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Buat periode</button></div>
    </form>
  );
}

function EditRecord({ pid, eid }) {
  const { close, toast } = useUI();
  const p = store.db.payroll.find((x) => x.id === pid);
  const r = p.records.find((x) => x.employeeId === eid);
  const { onSubmit, error } = useSubmit((d) => { api.editPayRecord(pid, eid, d); close(); toast('Penyesuaian disimpan.'); });
  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="muted">{emp(eid).name} · {monthName(p.period)}</p>
      <div className="grid2">
        <label className="field"><span>Insentif / bonus</span><input type="number" name="bonus" min="0" step="1000" defaultValue={r.bonus} /></label>
        <label className="field"><span>Penyesuaian (+ / −)</span><input type="number" name="adjust" step="1000" defaultValue={r.adjust} /></label>
      </div>
      <label className="field"><span>Alasan penyesuaian (wajib bila ada perubahan)</span><input name="adjustNote" defaultValue={r.adjustNote} /></label>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Simpan</button></div>
    </form>
  );
}

function Components() {
  const S = store.db.settings;
  const { toast } = useUI();
  // Satu pilihan kecil: 'kejadian' atau kelipatan menit ('5', '15', ...).
  const [per, setPer] = useState(S.lateMode === 'blok' ? String(S.lateBlock || 15) : 'kejadian');
  const perOpts = ['kejadian', ...new Set(['5', '10', '15', '30', '60', per === 'kejadian' ? '15' : per])].sort((a, b) => (a === 'kejadian' ? -1 : b === 'kejadian' ? 1 : a - b));
  const [dayH, setDayH] = useState(S.dayHours ?? 8);
  const [otMode, setOtMode] = useState(S.otMode === 'nominal' ? 'nominal' : 'kali');
  const [days, setDays] = useState(S.monthDays ?? 22);
  const monthH = Math.round(Number(dayH) * Number(days) * 100) / 100;
  const { onSubmit, error } = useSubmit((d) => { api.savePayrollSettings(d); toast('Komponen gaji disimpan.'); });
  return (
    <section className="card">
      <div className="card-head"><h2>Komponen &amp; tarif</h2><span className="muted small">Berlaku untuk perhitungan berikutnya</span></div>
      <form onSubmit={onSubmit} noValidate>
        <input type="hidden" name="lateMode" value={per === 'kejadian' ? 'kejadian' : 'blok'} />
        <input type="hidden" name="lateBlock" value={per === 'kejadian' ? '' : per} />
        <div className="grid2">
          <div className="field"><label htmlFor="lateFine">Denda keterlambatan (Rp)</label>
            <div className="input-addon">
              <input id="lateFine" type="number" name="lateFine" min="0" step="1000" defaultValue={S.lateFine} />
              <select aria-label="Denda dihitung" value={per} onChange={(ev) => setPer(ev.target.value)}>
                {perOpts.map((o) => <option key={o} value={o}>{o === 'kejadian' ? 'per telat' : `per ${o} menit`}</option>)}
              </select>
            </div>
            {per !== 'kejadian' && <small className="field-note">Telat 1–{per} mnt = 1×, {Number(per) + 1}–{per * 2} mnt = 2×, dst.</small>}
          </div>
          <label className="field"><span>BPJS karyawan (%)</span><input type="number" name="bpjsRate" min="0" max="20" step="0.1" defaultValue={S.bpjsRate} /></label>
          <label className="field"><span>PPh 21 estimasi (%)</span><input type="number" name="taxRate" min="0" max="35" step="0.1" defaultValue={S.taxRate} /></label>
          <div className="field"><label htmlFor="otVal">Upah lembur</label>
            <input type="hidden" name="otMode" value={otMode} />
            <div className="input-addon">
              {otMode === 'nominal'
                ? <input key="pay" id="otVal" type="number" name="otPay" min="0" step="1000" defaultValue={S.otPay || ''} placeholder="10000" />
                : <input key="rate" id="otVal" type="number" name="overtimeRate" min="1" max="4" step="0.1" defaultValue={S.overtimeRate} />}
              <select aria-label="Cara hitung lembur" value={otMode} onChange={(ev) => setOtMode(ev.target.value)}>
                <option value="nominal">Rp per jam</option>
                <option value="kali">× upah/jam</option>
              </select>
            </div>
            <small className="field-note">{otMode === 'nominal' ? 'Nominal tetap, sama untuk semua karyawan.' : 'Upah/jam = gaji pokok ÷ jam kerja per bulan.'}</small>
          </div>
          <label className="field"><span>Jam kerja per hari</span><input type="number" name="dayHours" min="1" max="24" step="0.5" value={dayH} onChange={(ev) => setDayH(ev.target.value)} /></label>
          <label className="field"><span>Hari kerja per bulan (pembagi potongan absen)</span><input type="number" name="monthDays" min="1" max="31" value={days} onChange={(ev) => setDays(ev.target.value)} /></label>
          <label className="field"><span>Minimal lembur (menit)</span><input type="number" name="otMinM" min="0" max="240" defaultValue={S.otMinM ?? 30} /></label>
          <label className="field"><span>Maksimal lembur per hari (jam)</span><input type="number" name="otMaxH" min="1" max="12" defaultValue={S.otMaxH ?? 4} /></label>
        </div>
        {otMode === 'kali' && <p className="hint">Jam kerja per bulan: {dayH || '…'} jam × {days || '…'} hari = <strong>{monthH > 0 ? monthH : '…'} jam</strong>. Upah per jam = gaji pokok ÷ {monthH > 0 ? monthH : '…'}, dipakai untuk menghitung lembur.</p>}
        <p className="hint">Tarif pajak & BPJS bersifat konfigurasi sederhana. Sesuaikan dengan regulasi dan kebijakan perusahaan yang berlaku.</p>
        <FormError msg={error} />
        <div className="form-actions"><button className="btn btn-primary">Simpan komponen</button></div>
      </form>
    </section>
  );
}

const NEXT = {
  Draft: [['Dalam Pemeriksaan', 'Ajukan pemeriksaan', 'btn-primary']],
  'Dalam Pemeriksaan': [['Draft', 'Kembalikan ke draft', ''], ['Disetujui', 'Setujui & kunci', 'btn-primary']],
  Disetujui: [['Diterbitkan', 'Terbitkan slip gaji', 'btn-primary']],
  Diterbitkan: [['Dibayar', 'Tandai sudah dibayar', 'btn-primary']],
  Dibayar: [],
};

function PeriodDetail({ id, onBack }) {
  const db = useStore();
  const { open, toast, confirm } = useUI();
  const p = db.payroll.find((x) => x.id === id);
  if (!p) return <Empty title="Periode tidak ditemukan." />;
  const editable = ['Draft', 'Dalam Pemeriksaan'].includes(p.status);
  const tot = (k) => p.records.reduce((s, r) => s + r[k], 0);
  const idx = PAY_STEPS.indexOf(p.status);
  const exportCsv = () => downloadCSV(`penggajian-${p.period}.csv`,
    ['ID', 'Nama', 'Departemen', 'Hadir', 'Hari kerja', 'Gaji pokok', 'Tunjangan', 'Lembur (jam)', 'Uang lembur', 'Bonus', 'Penyesuaian', 'Denda terlambat', 'Potongan absen', 'BPJS', 'PPh 21', 'Total pendapatan', 'Total potongan', 'Gaji bersih'],
    p.records.map((r) => { const e = emp(r.employeeId); return [e.nik, e.name, deptName(e.deptId), r.present, r.wd, r.base, r.allowance, r.overtimeHours, r.overtime, r.bonus, r.adjust, r.lateDed, r.absentDed, r.bpjs, r.tax, r.gross, r.totalDed, r.net]; }));
  const move = (to) => confirm(`Ubah status ke ${to}?`,
    to === 'Disetujui' ? 'Setelah disetujui, data penggajian dikunci dan tidak dapat diubah.' : to === 'Diterbitkan' ? 'Slip gaji akan dapat dilihat oleh masing-masing karyawan dan notifikasi dikirim.' : `Status periode akan diubah menjadi ${to}.`,
    'Lanjutkan', () => { api.setPayStatus(id, to); toast(`Status: ${to}.`); });
  return (
    <>
      <div className="row gap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <button className="btn btn-ghost" onClick={onBack}><Icon n="back" />Semua periode</button>
        <div className="row gap">
          {p.status === 'Draft' && <button className="btn" onClick={() => { api.recalcPeriod(id); toast('Perhitungan diperbarui.'); }}>Hitung ulang</button>}
          <TrashBtn kind="payroll" id={id} label={`Penggajian ${monthName(p.period)}`} after={onBack} className="btn btn-danger-ghost" />
          <button className="btn" onClick={exportCsv}><Icon n="download" />Unduh rekap</button>
          {NEXT[p.status].map(([to, label, cls]) => <button key={to} className={'btn ' + cls} onClick={() => move(to)}>{label}</button>)}
        </div>
      </div>
      <section className="card">
        <div className="card-head"><h2>Penggajian {monthName(p.period)}</h2><span className="muted small">Pembayaran {dDate(p.payDate)}</span></div>
        <div className="pipeline">{PAY_STEPS.map((s, i) => <div key={s} className={'pst' + (i < idx ? ' done' : i === idx ? ' cur' : '')}>{s}</div>)}</div>
        <div className="stats" style={{ marginBottom: 0 }}>
          <div className="stat"><div className="k">Karyawan</div><div className="v">{p.records.length}</div></div>
          <div className="stat"><div className="k">Total pendapatan</div><div className="v" style={{ fontSize: 18 }}>{rp(tot('gross'))}</div></div>
          <div className="stat"><div className="k">Total potongan</div><div className="v" style={{ fontSize: 18 }}>{rp(tot('totalDed'))}</div></div>
          <div className="stat"><div className="k">Total gaji bersih</div><div className="v" style={{ fontSize: 18 }}>{rp(tot('net'))}</div></div>
        </div>
      </section>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Karyawan</th><th className="num">Hadir</th><th className="num">Gaji pokok</th><th className="num">Tunjangan</th><th className="num">Lembur</th><th className="num">Bonus / penyesuaian</th><th className="num">Potongan</th><th className="num">Gaji bersih</th><th /></tr></thead>
          <tbody>
            {p.records.map((r) => {
              const e = emp(r.employeeId);
              return (
                <tr key={r.employeeId}>
                  <td>{e.name}<span className="sub">{deptName(e.deptId)}</span></td>
                  <td className="num">{r.present}/{r.wd}</td>
                  <td className="num">{rp(r.base)}</td>
                  <td className="num">{rp(r.allowance)}</td>
                  <td className="num">{rp(r.overtime)}{r.overtimeHours > 0 && <span className="sub">{r.overtimeHours.toLocaleString('id-ID')} jam</span>}</td>
                  <td className="num">{rp(r.bonus + r.adjust)}{r.adjustNote && <span className="sub" title={r.adjustNote}>{r.adjustNote.slice(0, 24)}</span>}</td>
                  <td className="num">{rp(r.totalDed)}<span className="sub">{r.lateMode === 'blok' ? `${r.lateMin || 0} mnt telat` : `${r.lateCount}× telat`} · {r.absentDays} absen</span></td>
                  <td className="num strong">{rp(r.net)}</td>
                  <td><div className="acts">
                    {editable && <button className="btn btn-sm" onClick={() => open('Penyesuaian gaji', <EditRecord pid={id} eid={r.employeeId} />)}>Sesuaikan</button>}
                    <button className="btn btn-sm" onClick={() => open(`Slip ${e.name}`, <SlipModal p={p} r={r} />, { paper: true })}>Slip</button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td>Total</td><td /><td className="num">{rp(tot('base'))}</td><td className="num">{rp(tot('allowance'))}</td><td className="num">{rp(tot('overtime'))}</td><td className="num">{rp(tot('bonus') + tot('adjust'))}</td><td className="num">{rp(tot('totalDed'))}</td><td className="num">{rp(tot('net'))}</td><td /></tr></tfoot>
        </table>
      </div>
      <section className="card mt">
        <div className="card-head"><h2>Riwayat proses</h2></div>
        <ul className="timeline">{p.history.map((h, i) => <li key={i}><strong>{h.action}</strong> <span className="muted small">oleh {h.by} · {dTime(h.at)}</span></li>)}</ul>
      </section>
    </>
  );
}

export default function Penggajian() {
  const db = useStore();
  const { open } = useUI();
  const [sel, setSel] = useState(null);
  if (sel) return <PeriodDetail id={sel} onBack={() => setSel(null)} />;
  const list = [...db.payroll].sort((a, b) => b.period.localeCompare(a.period));
  return (
    <>
      <div className="row gap" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <span className="muted small">Alur: Draft → Dalam Pemeriksaan → Disetujui → Diterbitkan → Dibayar</span>
        <button className="btn btn-primary" onClick={() => open('Buat periode penggajian', <NewPeriod onDone={setSel} />)}><Icon n="plus" />Buat periode</button>
      </div>
      <section className="card">
        <div className="card-head"><h2>Periode penggajian</h2></div>
        {list.length ? (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Periode</th><th className="num">Karyawan</th><th className="num">Total gaji bersih</th><th>Tanggal bayar</th><th>Status</th><th /></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{monthName(p.period)}</strong></td>
                    <td className="num">{p.records.length}</td>
                    <td className="num">{rp(p.records.reduce((s, r) => s + r.net, 0))}</td>
                    <td>{dDate(p.payDate)}</td>
                    <td><Badge s={p.status} /></td>
                    <td><div className="acts"><button className="btn btn-sm" onClick={() => setSel(p.id)}>Buka</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="Belum ada periode penggajian." />}
      </section>
      <Components />
    </>
  );
}
