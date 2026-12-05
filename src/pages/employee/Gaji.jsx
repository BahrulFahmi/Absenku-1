import { dDate, rp, monthName } from '../../lib/utils.js';
import { mySlips } from '../../lib/domain.js';
import { myEmp } from '../../lib/rbac.js';
import { Badge, Empty, Icon, useStore, useUI } from '../../components/ui.jsx';
import { SlipModal, printSlip } from '../../components/shared.jsx';

export default function Gaji() {
  useStore();
  const { open } = useUI();
  const e = myEmp();
  // Hanya slip milik akun yang login & berstatus Diterbitkan/Dibayar.
  const slips = mySlips(e.id);
  const latest = slips[0];
  const show = (s) => open(`Slip gaji ${monthName(s.p.period)}`, <SlipModal p={s.p} r={s.r} />, { paper: true });
  return (
    <>
      <div className="page-head"><div><h1 className="h1">Gaji</h1><div className="muted small">Informasi penggajian dan slip gaji Anda</div></div></div>
      {!latest ? <section className="card"><Empty title="Belum ada slip gaji yang diterbitkan." /></section> : (
        <>
          <section className="card hero">
            <div>
              <div className="muted small">Gaji bersih · {monthName(latest.p.period)}</div>
              <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-.02em' }}>{rp(latest.r.net)}</div>
              <div className="muted small">Tanggal bayar {dDate(latest.p.payDate)} · {latest.p.status}</div>
            </div>
            <div className="row gap">
              <button className="btn" onClick={() => show(latest)}>Lihat detail</button>
              <button className="btn" onClick={() => printSlip(latest.p, latest.r)}><Icon n="download" />Unduh PDF</button>
            </div>
          </section>
          <div className="stats plain">
            <div className="stat"><div className="k">Gaji pokok</div><div className="v" style={{ fontSize: 18 }}>{rp(latest.r.base)}</div></div>
            <div className="stat"><div className="k">Tunjangan</div><div className="v" style={{ fontSize: 18 }}>{rp(latest.r.allowance)}</div></div>
            <div className="stat"><div className="k">Lembur + bonus</div><div className="v" style={{ fontSize: 18 }}>{rp(latest.r.overtime + latest.r.bonus)}</div></div>
            <div className="stat"><div className="k">Total potongan</div><div className="v" style={{ fontSize: 18 }}>{rp(latest.r.totalDed)}</div></div>
          </div>
          <section className="card">
            <div className="card-head"><h2>Riwayat slip gaji</h2></div>
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Periode</th><th className="num">Pendapatan</th><th className="num">Potongan</th><th className="num">Gaji bersih</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {slips.map((s) => (
                    <tr key={s.p.id}>
                      <td>{monthName(s.p.period)}<span className="sub">Bayar {dDate(s.p.payDate)}</span></td>
                      <td className="num">{rp(s.r.gross)}</td>
                      <td className="num">{rp(s.r.totalDed)}</td>
                      <td className="num strong">{rp(s.r.net)}</td>
                      <td><Badge s={s.p.status} /></td>
                      <td><div className="acts"><button className="btn btn-sm" onClick={() => show(s)}>Detail</button><button className="btn btn-sm" onClick={() => printSlip(s.p, s.r)} aria-label="Unduh PDF"><Icon n="download" /></button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
