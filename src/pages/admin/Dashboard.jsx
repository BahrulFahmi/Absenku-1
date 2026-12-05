import { useState } from 'react';
import { ymd, addDays, dDate, hm, dTime } from '../../lib/utils.js';
import { dayStatus, isWorkday, empName, locName, deptName } from '../../lib/domain.js';
import { Badge, Empty, useStore } from '../../components/ui.jsx';
import { can } from '../../lib/rbac.js';

// Semua aturan kerja bisa disesuaikan HR. Kartu ini menunjukkan di mana mengaturnya.
const CUSTOM = [
  ['jadwal', 'shift.manage', 'Jam kerja & istirahat', 'Jam masuk–pulang, jendela check-in, toleransi terlambat, pulang cepat, istirahat, hari kerja, hari libur.'],
  ['penggajian', 'payroll.manage', 'Lembur & potongan', 'Minimal dan maksimal lembur, pengali lembur, denda telat, jam & hari kerja per bulan, BPJS, PPh.'],
  ['lokasi', 'location.manage', 'Lokasi & radius', 'Titik kantor di peta, radius absen, karyawan yang boleh absen di sana.'],
  ['pengaturan', 'settings.manage', 'Aturan sistem', 'Zona waktu, batas akurasi GPS, kuota cuti, batas sesi login, wajib selfie, tema warna.'],
  ['whatsapp', 'settings.manage', 'Pesan WhatsApp', 'Nomor pengirim, kapan pesan dikirim, dan isi setiap template.'],
];

function CustomCard() {
  const items = CUSTOM.filter(([, p]) => can(p));
  if (!items.length) return null;
  return (
    <section className="card custom-card">
      <div className="custom-head">
        <span className="custom-tag">Bisa diatur penuh</span>
        <h2>Semua aturannya ikut cara kerja kantormu</h2>
        <p className="muted">Tidak ada angka yang dikunci. Jam shift, istirahat, toleransi telat, lembur, radius, sampai isi pesan WhatsApp bisa diubah kapan saja. Perubahan berlaku untuk absen berikutnya dan tercatat di Audit Log.</p>
      </div>
      <div className="custom-grid">
        {items.map(([k, , t, d]) => (
          <a key={k} href={`#/a/${k}`} className="custom-item">
            <strong>{t}</strong><span>{d}</span><em>Atur</em>
          </a>
        ))}
      </div>
    </section>
  );
}

function BarChart({ days }) {
  const W = 640, H = 210, pl = 30, pb = 26, pt = 10;
  const max = Math.max(1, ...days.map((x) => x.on + x.late + x.abs));
  const bw = (W - pl) / days.length;
  const ih = H - pt - pb;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Grafik kehadiran 14 hari terakhir">
      {[0, 1, 2, 3, 4].map((i) => {
        const y = pt + ih * (1 - i / 4);
        return (
          <g key={i}>
            <line x1={pl} x2={W} y1={y} y2={y} className="grid" />
            <text x={pl - 6} y={y + 3} className="ax" textAnchor="end">{Math.round((max * i) / 4)}</text>
          </g>
        );
      })}
      {days.map((x, i) => {
        const X = pl + i * bw + bw * 0.18, w = bw * 0.64;
        let y = H - pb;
        const seg = (v, c, lbl) => {
          if (!v) return null;
          const h = (ih * v) / max;
          y -= h;
          return <rect key={c} x={X} y={y} width={w} height={h} className={c}><title>{`${dDate(x.d, { day: 'numeric', month: 'short' })} · ${lbl}: ${v}`}</title></rect>;
        };
        return (
          <g key={x.d}>
            {seg(x.on, 'b-on', 'Tepat waktu')}{seg(x.late, 'b-late', 'Terlambat')}{seg(x.abs, 'b-abs', 'Tidak hadir')}
            <text x={X + w / 2} y={H - 8} className="ax" textAnchor="middle">{x.d.slice(8)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function Dashboard() {
  const db = useStore();
  const [F, setF] = useState({ date: ymd(), dept: '', loc: '', status: '' });
  const set = (k) => (ev) => setF({ ...F, [k]: ev.target.value });
  const day = F.date || ymd();
  const emps = db.employees.filter((e) => (F.status === 'inactive' ? !e.active : e.active) && (!F.dept || e.deptId === F.dept) && (!F.loc || e.locationIds.includes(F.loc)));
  const c = { hadir: 0, terlambat: 0, belum: 0, leave: 0, absent: 0, libur: 0 };
  emps.forEach((e) => {
    const s = dayStatus(e, day);
    if (s === 'Hadir') c.hadir++;
    else if (s === 'Terlambat') c.terlambat++;
    else if (['Izin', 'Sakit', 'Cuti'].includes(s)) c.leave++;
    else if (s === 'Tidak Hadir') c.absent++;
    else if (s === 'Belum Absen') c.belum++;
    else c.libur++;
  });
  const pending = db.requests.filter((r) => r.status === 'Menunggu Persetujuan' && emps.some((e) => e.id === r.employeeId)).length;
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(day, -i);
    const x = { d, on: 0, late: 0, abs: 0 };
    emps.forEach((e) => {
      if (!isWorkday(e, d)) return;
      const s = dayStatus(e, d);
      if (s === 'Hadir') x.on++; else if (s === 'Terlambat') x.late++; else if (s === 'Tidak Hadir') x.abs++;
    });
    days.push(x);
  }
  const lateTrend = days.reduce((n, x) => n + x.late, 0);
  const byDept = db.departments.filter((d) => d.active).map((d) => ({ d, n: db.employees.filter((e) => e.active && e.deptId === d.id).length }));
  const maxDept = Math.max(1, ...byDept.map((x) => x.n));
  const reqSum = ['Menunggu Persetujuan', 'Disetujui', 'Ditolak', 'Dibatalkan'].map((s) => [s, db.requests.filter((r) => r.status === s).length]);
  const ids = new Set(emps.map((e) => e.id));
  const activity = db.attendance.filter((a) => a.date === day && ids.has(a.employeeId))
    .flatMap((a) => [{ a, k: 'Check-in', at: a.checkIn.at }, ...(a.checkOut ? [{ a, k: 'Check-out', at: a.checkOut.at }] : [])])
    .sort((x, y) => y.at.localeCompare(x.at)).slice(0, 8);

  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const devWarn = can('audit.view') ? db.audit.filter((a) => a.warn?.length && a.at >= since).slice(0, 5) : [];

  const tiles = [
    ['Karyawan', emps.length, F.status === 'inactive' ? 'nonaktif' : 'aktif'],
    ['Hadir tepat waktu', c.hadir, `${emps.length ? Math.round(((c.hadir + c.terlambat) / emps.length) * 100) : 0}% kehadiran`],
    ['Terlambat', c.terlambat, `${lateTrend} kali dalam 14 hari`],
    ['Belum absen', c.belum, 'hari ini'],
    ['Izin / sakit / cuti', c.leave, 'disetujui'],
    ['Tidak hadir', c.absent, 'tanpa keterangan'],
    ['Pengajuan menunggu', pending, 'perlu tindakan'],
  ];
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Tanggal</span><input type="date" value={F.date} max={ymd()} onChange={set('date')} /></label>
        <label className="field"><span>Departemen</span><select value={F.dept} onChange={set('dept')}><option value="">Semua</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="field"><span>Lokasi</span><select value={F.loc} onChange={set('loc')}><option value="">Semua</option>{db.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label className="field"><span>Status karyawan</span><select value={F.status} onChange={set('status')}><option value="">Aktif</option><option value="inactive">Nonaktif</option></select></label>
      </div>
      <div className="stats">
        {tiles.map(([k, v, s]) => <div key={k} className="stat"><div className="k">{k}</div><div className="v">{v}</div><div className="s">{s}</div></div>)}
      </div>
      <CustomCard />
      <div className="cols cols-3">
        <section className="card">
          <div className="card-head"><h2>Kehadiran 14 hari terakhir</h2><span className="muted small">s/d {dDate(day)}</span></div>
          <BarChart days={days} />
          <div className="legend"><span><i style={{ background: 'var(--primary)' }} />Tepat waktu</span><span><i style={{ background: 'var(--late)' }} />Terlambat</span><span><i style={{ background: 'var(--border-strong)' }} />Tidak hadir</span></div>
        </section>
        <section className="card">
          <div className="card-head"><h2>Karyawan per departemen</h2></div>
          {byDept.map(({ d, n }) => (
            <div key={d.id} className="hbar"><span>{d.name}</span><div className="track"><div className="fill" style={{ width: `${(n / maxDept) * 100}%` }} /></div><span className="num">{n}</span></div>
          ))}
          <div className="sep" />
          <h2 style={{ marginBottom: 10 }}>Ringkasan pengajuan</h2>
          {reqSum.map(([s, n]) => <div key={s} className="list-item" style={{ padding: '6px 0' }}><Badge s={s} /><strong>{n}</strong></div>)}
        </section>
      </div>
      {devWarn.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Peringatan perangkat · 7 hari</h2><a className="btn btn-sm btn-ghost" href="#/a/audit">Audit log</a></div>
          <p className="muted small" style={{ marginTop: 0 }}>Akun dipakai dari perangkat baru, atau satu perangkat dipakai beberapa akun. Periksa kemungkinan titip absen.</p>
          {devWarn.map((a) => (
            <div key={a.id} className="list-item dev-item">
              <div><div className="strong">{a.object.replace(/^(Akun|Absensi) /, '')} · {a.action}</div><div className="muted small">{dTime(a.at)} · {a.device?.label}</div>{a.warn.map((w) => <span key={w} className="dev-warn">{w}</span>)}</div>
            </div>
          ))}
        </section>
      )}
      <section className="card">
        <div className="card-head"><h2>Aktivitas absensi terbaru</h2><a className="btn btn-sm btn-ghost" href="#/a/absensi">Lihat semua</a></div>
        {activity.length ? (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Jam</th><th>Karyawan</th><th>Aktivitas</th><th>Lokasi</th><th>Perangkat</th><th>Status</th></tr></thead>
              <tbody>
                {activity.map(({ a, k, at }) => (
                  <tr key={a.id + k}>
                    <td className="num" style={{ textAlign: 'left' }}>{hm(at)}</td>
                    <td>{empName(a.employeeId)}<span className="sub">{deptName(db.employees.find((e) => e.id === a.employeeId)?.deptId)}</span></td>
                    <td>{k}</td>
                    <td>{locName(a.checkIn.locationId)}</td>
                    <td className="small">{(k === 'Check-in' ? a.checkIn : a.checkOut)?.deviceId ? (k === 'Check-in' ? a.checkIn : a.checkOut).device : '—'}{(k === 'Check-in' ? a.checkIn : a.checkOut)?.deviceWarn?.length > 0 && <span className="dev-warn">Cek perangkat</span>}</td>
                    <td><Badge s={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="Belum ada aktivitas absensi pada tanggal ini." sub={`Diperbarui ${dTime(new Date().toISOString())}`} />}
      </section>
    </>
  );
}
