import { useState } from 'react';
import { dDate, dTime, byCreated } from '../../lib/utils.js';
import { emp, deptName, REQ_TYPES, REQ_STATUSES } from '../../lib/domain.js';
import { can, canSeeReq, canDecide, me } from '../../lib/rbac.js';
import { Badge, Empty, Pager, useStore, useUI } from '../../components/ui.jsx';
import { RequestDetail } from '../../components/shared.jsx';

const PER = 15;
export default function PengajuanAdmin() {
  const db = useStore();
  const { open } = useUI();
  const [status, setStatus] = useState('Menunggu Persetujuan');
  const [type, setType] = useState('');
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const u = me();
  // Approver hanya melihat pengajuan timnya; Admin/HR melihat semua.
  const visible = db.requests.filter((r) => r.employeeId !== u.employeeId && canSeeReq(r));
  const ql = q.trim().toLowerCase();
  const list = visible.filter((r) => {
    const e = emp(r.employeeId);
    return (!status || r.status === status) && (!type || r.type === type) && (!dept || e.deptId === dept) && (!ql || e.name.toLowerCase().includes(ql));
  }).sort(byCreated);
  const shown = list.slice((page - 1) * PER, page * PER);
  const r1 = (fn) => (ev) => { fn(ev.target.value); setPage(1); };
  return (
    <>
      {!can('request.manageAll') && <div className="demo-banner">Anda melihat pengajuan dari anggota tim yang Anda pimpin.</div>}
      <div className="tabs">
        {['', ...REQ_STATUSES].map((s) => (
          <button key={s || 'all'} className={'chip' + (status === s ? ' active' : '')} onClick={() => { setStatus(s); setPage(1); }}>
            {s || 'Semua'} ({visible.filter((r) => !s || r.status === s).length})
          </button>
        ))}
      </div>
      <div className="toolbar">
        <label className="field"><span>Cari karyawan</span><input value={q} onChange={r1(setQ)} placeholder="Nama" /></label>
        <label className="field"><span>Jenis</span><select value={type} onChange={r1(setType)}><option value="">Semua</option>{REQ_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="field"><span>Departemen</span><select value={dept} onChange={r1(setDept)}><option value="">Semua</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      </div>
      {shown.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Dikirim</th><th>Karyawan</th><th>Jenis</th><th>Tanggal</th><th>Alasan</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((r) => {
                const e = emp(r.employeeId);
                return (
                  <tr key={r.id}>
                    <td className="small">{dTime(r.createdAt)}</td>
                    <td>{e.name}<span className="sub">{deptName(e.deptId)}</span></td>
                    <td>{r.type}{r.attachment && <span className="sub">📎 {r.attachment.name}</span>}</td>
                    <td>{dDate(r.start)}{r.end !== r.start && <span className="sub">s/d {dDate(r.end)}</span>}{r.correction && <span className="sub">{r.correction.kind} → {r.correction.time}</span>}</td>
                    <td style={{ maxWidth: 260 }}>{r.reason}</td>
                    <td><Badge s={r.status} /></td>
                    <td><div className="acts"><button className={'btn btn-sm' + (canDecide(r) ? ' btn-primary' : '')} onClick={() => open('Detail pengajuan', <RequestDetail id={r.id} />, { wide: true })}>{canDecide(r) ? 'Proses' : 'Detail'}</button></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Tidak ada pengajuan pada filter ini." /></div>}
      <Pager page={page} total={list.length} per={PER} onPage={setPage} />
    </>
  );
}
