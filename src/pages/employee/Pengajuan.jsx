import { useState } from 'react';
import { dDate, dTime, byCreated } from '../../lib/utils.js';
import { REQ_STATUSES } from '../../lib/domain.js';
import { myEmp } from '../../lib/rbac.js';
import { Badge, Empty, Icon, useStore, useUI } from '../../components/ui.jsx';
import { RequestDetail, RequestForm } from '../../components/shared.jsx';

export default function Pengajuan() {
  const db = useStore();
  const { open } = useUI();
  const e = myEmp();
  const [filter, setFilter] = useState('');
  const mine = db.requests.filter((r) => r.employeeId === e.id).sort(byCreated);
  const list = filter ? mine.filter((r) => r.status === filter) : mine;
  return (
    <>
      <div className="page-head">
        <div><h1 className="h1">Pengajuan</h1><div className="muted small">Izin, sakit, cuti, izin keluar kantor, dan koreksi absensi</div></div>
        <button className="btn btn-primary" onClick={() => open('Buat pengajuan', <RequestForm />)}><Icon n="plus" />Buat pengajuan</button>
      </div>
      <div className="tabs" role="tablist">
        <button className={'chip' + (!filter ? ' active' : '')} onClick={() => setFilter('')}>Semua ({mine.length})</button>
        {REQ_STATUSES.map((s) => {
          const n = mine.filter((r) => r.status === s).length;
          return n ? <button key={s} className={'chip' + (filter === s ? ' active' : '')} onClick={() => setFilter(s)}>{s} ({n})</button> : null;
        })}
      </div>
      <section className="card">
        {list.length ? list.map((r) => (
          <button key={r.id} className="list-item" onClick={() => open('Detail pengajuan', <RequestDetail id={r.id} />)}>
            <div>
              <div className="strong">{r.type}</div>
              <div className="muted small">
                {dDate(r.start)}{r.end !== r.start ? ` – ${dDate(r.end)}` : ''}{r.startTime ? ` · ${r.startTime}–${r.endTime}` : ''} · dikirim {dTime(r.createdAt)}
              </div>
              <div className="small" style={{ color: 'var(--text-2)' }}>{r.reason}</div>
            </div>
            <Badge s={r.status} />
          </button>
        )) : <Empty title="Belum ada pengajuan." sub="Tekan “Buat pengajuan” untuk memulai." />}
      </section>
    </>
  );
}
