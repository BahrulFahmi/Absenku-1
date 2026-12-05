import { store } from '../../lib/store.js';
import { ymd, hm, dDate, rp, monthName, monthRange, dLong, byCreated, dTime } from '../../lib/utils.js';
import { shift, recOf, dayStatus, workDur, posName, deptName, mySlips, annsFor, empStats, leaveRemaining, isWorkday } from '../../lib/domain.js';
import { myEmp, can, canDecide } from '../../lib/rbac.js';
import { Badge, Clock, Empty, Icon, useStore, useUI } from '../../components/ui.jsx';
import { RequestDetail, RequestForm, SlipModal } from '../../components/shared.jsx';

export default function Beranda() {
  const db = useStore();
  const { open } = useUI();
  const e = myEmp();
  const day = ymd();
  const sh = shift(e.shiftId);
  const rec = recOf(e.id, day);
  const status = dayStatus(e, day);
  const h = +hm(new Date()).slice(0, 2);
  const greet = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
  const reqs = db.requests.filter((r) => r.employeeId === e.id).sort(byCreated);
  const slip = mySlips(e.id)[0];
  const anns = annsFor(e).slice(0, 4);
  const [from, to] = monthRange(day.slice(0, 7));
  const ms = empStats(e, from, to);
  const toApprove = can('request.approve') ? db.requests.filter((r) => canDecide(r)).length : 0;
  const phase = rec ? (rec.checkOut ? 'Sudah Check-out' : 'Sudah Check-in') : null;

  return (
    <>
      <section className="card hero">
        <div>
          <div className="muted small">{greet},</div>
          <h1 className="h1">{e.name}</h1>
          <div className="muted small">{posName(e.posId)} · {deptName(e.deptId)} · {e.nik}</div>
        </div>
        <div className="hero-time">
          <Clock className="clock" />
          <div className="muted small">{dLong()}</div>
        </div>
      </section>

      {toApprove > 0 && (
        <a className="card row gap" href="#/a/pengajuan" style={{ textDecoration: 'none', justifyContent: 'space-between' }}>
          <span><strong>{toApprove} pengajuan tim</strong> menunggu persetujuan Anda</span>
          <Icon n="arrow" />
        </a>
      )}

      <section className="card">
        <div className="card-head">
          <h2>Kehadiran hari ini</h2>
          <div className="row gap">{phase && <Badge s={phase} />}<Badge s={status} /></div>
        </div>
        <div className="kv-grid">
          <div><span className="k">Jadwal</span><span className="v">{sh ? `${sh.start}–${sh.end}` : 'Belum diatur'}</span><span className="k">{sh ? `Shift ${sh.name}${isWorkday(e, day) ? '' : ' · hari libur'}` : ''}</span></div>
          <div><span className="k">Check-in</span><span className="v">{rec ? hm(rec.checkIn.at) : '—'}</span></div>
          <div><span className="k">Check-out</span><span className="v">{rec?.checkOut ? hm(rec.checkOut.at) : '—'}</span></div>
          <div><span className="k">Jam kerja</span><span className="v">{workDur(rec)}</span></div>
        </div>
        <div className="duo">
          <a className="btn btn-primary" href="#/k/absen"><Icon n="pin" />{!rec ? 'Check-in sekarang' : !rec.checkOut ? 'Check-out' : 'Lihat absensi'}</a>
          <button className="btn" onClick={() => open('Buat pengajuan', <RequestForm />)}><Icon n="plus" />Buat pengajuan</button>
        </div>
      </section>

      <div className="stats plain">
        <div className="stat"><div className="k">Sisa cuti {day.slice(0, 4)}</div><div className="v">{leaveRemaining(e)}</div><div className="s">hari</div></div>
        <div className="stat"><div className="k">Hadir bulan ini</div><div className="v">{ms.present}</div><div className="s">dari {ms.wd} hari kerja</div></div>
        <div className="stat"><div className="k">Terlambat bulan ini</div><div className="v">{ms.late}</div><div className="s">{ms.lateMin} menit total</div></div>
        <div className="stat"><div className="k">Pengajuan aktif</div><div className="v">{reqs.filter((r) => r.status === 'Menunggu Persetujuan').length}</div><div className="s">menunggu persetujuan</div></div>
      </div>

      <div className="cols">
        <section className="card">
          <div className="card-head"><h2>Pengajuan terbaru</h2><a className="btn btn-sm btn-ghost" href="#/k/pengajuan">Semua</a></div>
          {reqs.length ? reqs.slice(0, 4).map((r) => (
            <button key={r.id} className="list-item" onClick={() => open('Detail pengajuan', <RequestDetail id={r.id} />)}>
              <div><div className="strong">{r.type}</div><div className="muted small">{dDate(r.start)}{r.end !== r.start ? ` – ${dDate(r.end)}` : ''}</div></div>
              <Badge s={r.status} />
            </button>
          )) : <Empty title="Belum ada pengajuan." />}
        </section>
        <section className="card">
          <div className="card-head"><h2>Slip gaji terbaru</h2><a className="btn btn-sm btn-ghost" href="#/k/gaji">Riwayat</a></div>
          {slip ? (
            <>
              <div className="muted small">Periode {monthName(slip.p.period)}</div>
              <div className="money-big">{rp(slip.r.net)}</div>
              <div className="row gap" style={{ marginBottom: 12 }}><Badge s={slip.p.status} /><span className="muted small">Dibayar {dDate(slip.p.payDate)}</span></div>
              <button className="btn btn-sm" onClick={() => open('Slip gaji', <SlipModal p={slip.p} r={slip.r} />, { paper: true })}>Lihat slip</button>
            </>
          ) : <Empty title="Belum ada slip gaji yang diterbitkan." />}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>Pengumuman</h2></div>
        {anns.length ? anns.map((a) => (
          <div key={a.id} className="ann">
            <div className="row gap" style={{ justifyContent: 'space-between' }}><strong>{a.title}</strong><span className="muted small">{dTime(a.createdAt)}</span></div>
            <p>{a.body}</p>
            <div className="muted small">oleh {a.by}{a.target !== 'all' ? ` · ${deptName(a.target)}` : ''}</div>
          </div>
        )) : <Empty title="Tidak ada pengumuman." />}
      </section>
      {store.db.settings.company && <p className="muted small center">{store.db.settings.company}</p>}
    </>
  );
}
