import { useState } from 'react';
import { dTime, downloadCSV, ymd } from '../../lib/utils.js';
import { Empty, Icon, Pager, useStore, useUI } from '../../components/ui.jsx';

const PER = 20;
const show = (v) => (v == null ? '—' : typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v));

function Diff({ l }) {
  const keys = [...new Set([...Object.keys(l.before || {}), ...Object.keys(l.after || {})])];
  return (
    <>
      <dl className="dgrid">
        <dt>Waktu</dt><dd>{dTime(l.at)}</dd>
        <dt>Pelaku</dt><dd>{l.actor}</dd>
        <dt>Aktivitas</dt><dd>{l.action}</dd>
        <dt>Objek</dt><dd>{l.object}</dd>
        <dt>Ringkasan</dt><dd>{l.summary}</dd>
        {l.device && <><dt>Perangkat</dt><dd>{l.device.label}<span className="sub muted small">ID {l.device.id}</span></dd></>}
        {l.warn?.length > 0 && <><dt>Peringatan</dt><dd>{l.warn.map((w) => <span key={w} className="dev-warn">{w}</span>)}</dd></>}
      </dl>
      {keys.length > 0 && (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Field</th><th>Sebelum</th><th>Sesudah</th></tr></thead>
            <tbody>{keys.map((k) => <tr key={k}><td>{k}</td><td className="small">{show(l.before?.[k])}</td><td className="small">{show(l.after?.[k])}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <p className="hint mt">Audit log hanya dapat dibaca; tidak ada aksi untuk mengubah atau menghapus catatan.</p>
    </>
  );
}

export default function AuditLog() {
  const db = useStore();
  const { open } = useUI();
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [warnOnly, setWarnOnly] = useState(false);
  const warnCount = db.audit.filter((a) => a.warn?.length).length;
  const actions = [...new Set(db.audit.map((a) => a.action))].sort();
  const ql = q.trim().toLowerCase();
  const list = db.audit.filter((a) => (!warnOnly || a.warn?.length) && (!action || a.action === action) && (!ql || `${a.actor} ${a.object} ${a.summary}`.toLowerCase().includes(ql)));
  const shown = list.slice((page - 1) * PER, page * PER);
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Cari</span><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Pelaku, objek, ringkasan" /></label>
        <label className="field"><span>Aktivitas</span><select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}><option value="">Semua</option>{actions.map((a) => <option key={a}>{a}</option>)}</select></label>
        <button type="button" className={'chip' + (warnOnly ? ' active' : '')} aria-pressed={warnOnly} onClick={() => { setWarnOnly(!warnOnly); setPage(1); }}>Peringatan perangkat ({warnCount})</button>
        <div className="spacer" />
        <button className="btn" onClick={() => downloadCSV(`audit-log-${ymd()}.csv`, ['Waktu', 'Pelaku', 'Aktivitas', 'Objek', 'Ringkasan', 'Perangkat', 'ID perangkat', 'Peringatan'], list.map((a) => [a.at, a.actor, a.action, a.object, a.summary, a.device?.label || '', a.device?.id || '', (a.warn || []).join('; ')]))}><Icon n="download" />Unduh CSV</button>
      </div>
      {shown.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Waktu</th><th>Pelaku</th><th>Aktivitas</th><th>Objek</th><th>Ringkasan</th><th /></tr></thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id}>
                  <td className="small" style={{ whiteSpace: 'nowrap' }}>{dTime(l.at)}</td>
                  <td>{l.actor}</td>
                  <td>{l.action}</td>
                  <td>{l.object}</td>
                  <td className="small" style={{ maxWidth: 280 }}>{l.summary}{l.warn?.length > 0 && <span className="dev-warn">Cek perangkat</span>}</td>
                  <td><div className="acts"><button className="btn btn-sm" onClick={() => open('Detail audit', <Diff l={l} />, { wide: true })}>Detail</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Tidak ada catatan." /></div>}
      <Pager page={page} total={list.length} per={PER} onPage={setPage} />
    </>
  );
}
