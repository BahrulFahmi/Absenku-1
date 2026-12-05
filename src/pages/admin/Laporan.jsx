import { useMemo, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { ymd, dDate, rp, downloadCSV, printHTML } from '../../lib/utils.js';
import { can } from '../../lib/rbac.js';
import { Empty, Icon, useStore } from '../../components/ui.jsx';

const TYPES = [
  ['kehadiran', 'Rekap kehadiran (hadir, izin, sakit, cuti, tidak hadir)'],
  ['terlambat', 'Rekap keterlambatan'],
  ['pengajuan', 'Rekap pengajuan'],
  ['lembur', 'Rekap lembur'],
  ['koreksi', 'Rekap koreksi absensi'],
  ['gaji', 'Rekap penggajian'],
];
const MONEY = new Set(['Total pendapatan', 'Total potongan', 'Gaji bersih']);

function ReportTable({ data, limit }) {
  return (
    <table className="t">
      <thead><tr>{data.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>
        {data.rows.slice(0, limit).map((r, i) => (
          <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : ''}>{MONEY.has(data.cols[j]) ? rp(v) : v}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Laporan() {
  const db = useStore();
  const today = ymd();
  const [F, setF] = useState({ type: 'kehadiran', from: today.slice(0, 8) + '01', to: today, dept: '', loc: '', shift: '' });
  const set = (k) => (ev) => setF({ ...F, [k]: ev.target.value });
  const types = TYPES.filter(([k]) => k !== 'gaji' || can('payroll.manage'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => { try { return api.reportData(F); } catch (e) { return { cols: [], rows: [], error: e.message }; } }, [F, store.version]);
  const title = TYPES.find(([k]) => k === F.type)[1];
  const name = `laporan-${F.type}-${F.from}_${F.to}`;
  const print = () => printHTML(name, renderToStaticMarkup(
    <div>
      <h1>{title}</h1>
      <div className="muted">{db.settings.company ? `${db.settings.company} · ` : ""}Periode {dDate(F.from)} – {dDate(F.to)} · Dicetak {dDate(today)}</div>
      <ReportTable data={data} limit={Infinity} />
    </div>,
  ));
  return (
    <>
      <section className="card">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <label className="field" style={{ maxWidth: 360, flexBasis: 300 }}><span>Jenis laporan</span><select value={F.type} onChange={set('type')}>{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field"><span>Dari</span><input type="date" value={F.from} max={F.to} onChange={set('from')} /></label>
          <label className="field"><span>Sampai</span><input type="date" value={F.to} onChange={set('to')} /></label>
          <label className="field"><span>Departemen</span><select value={F.dept} onChange={set('dept')}><option value="">Semua</option>{db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="field"><span>Lokasi</span><select value={F.loc} onChange={set('loc')}><option value="">Semua</option>{db.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <label className="field"><span>Shift</span><select value={F.shift} onChange={set('shift')}><option value="">Semua</option>{db.shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        </div>
      </section>
      <div className="row gap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <span className="muted small">{data.rows.length} baris{data.rows.length > 200 ? ' · pratinjau 200 baris pertama' : ''}</span>
        <div className="row gap">
          <button className="btn" disabled={!data.rows.length} onClick={print}><Icon n="print" />Cetak / PDF</button>
          <button className="btn btn-primary" disabled={!data.rows.length} onClick={() => downloadCSV(name + '.csv', data.cols, data.rows)}><Icon n="download" />Ekspor CSV</button>
        </div>
      </div>
      {data.error ? <div className="form-error show">{data.error}</div>
        : data.rows.length ? <div className="table-wrap"><ReportTable data={data} limit={200} /></div>
          : <div className="card"><Empty title="Tidak ada data untuk filter ini." /></div>}
    </>
  );
}
