import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { findPlace } from '../../lib/places.js';
import { loc, deptName } from '../../lib/domain.js';
import { Badge, Empty, FormError, Icon, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';

const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#456f3a';

const DEFAULT = { lat: -5.147665, lng: 119.432732, radius: 100 };

const MODES = [['all', 'Semua karyawan', 'Termasuk karyawan baru nanti'], ['dept', 'Per departemen', 'Ikut departemen yang dipilih'], ['pick', 'Pilih karyawan', 'Cari nama, ID, atau departemen']];

// Cari titik lewat nama tempat/alamat atau tempel link Google Maps.
function PlaceFinder({ onPick }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', bad: false });
  const [hits, setHits] = useState([]);
  const run = async () => {
    if (busy) return;
    setBusy(true); setHits([]); setMsg({ text: 'Mencari…', bad: false });
    try {
      const r = await findPlace(q);
      if (r.point) { onPick({ ...r.point, name: r.name }); setMsg({ text: 'Titik diambil dari link. Periksa di peta, geser bila perlu.', bad: false }); }
      else { setHits(r.hits); setMsg({ text: 'Pilih tempat yang benar:', bad: false }); }
    } catch (err) { setMsg({ text: err.message, bad: true }); }
    setBusy(false);
  };
  const pick = (h) => { onPick(h); setHits([]); setMsg({ text: `Titik dipindah ke ${h.name}. Periksa di peta, geser bila perlu.`, bad: false }); };
  return (
    <div className="field place-find">
      <span id="place-l">Cari tempat atau tempel link Google Maps</span>
      <div className="place-row">
        <input aria-labelledby="place-l" type="search" value={q} onChange={(ev) => setQ(ev.target.value)}
          onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); run(); } }}
          placeholder="Nama gedung, alamat, atau https://maps.app.goo.gl/…" autoComplete="off" />
        <button type="button" className="btn" onClick={run} disabled={busy}><Icon n="search" />{busy ? 'Mencari…' : 'Cari'}</button>
      </div>
      {msg.text && <p className={'place-msg' + (msg.bad ? ' bad' : '')} role="status">{msg.text}</p>}
      {hits.length > 0 && (
        <div className="place-hits">
          {hits.map((h, i) => (
            <button key={i} type="button" className="place-hit" onClick={() => pick(h)}>
              <Icon n="pin" /><span><strong>{h.name}</strong><small>{h.detail}</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Siapa yang boleh absen di lokasi ini. Untuk ratusan karyawan cukup pilih "Semua" atau departemen.
function AccessPicker({ l }) {
  const emps = store.db.employees.filter((e) => e.active);
  const init = l?.access?.mode || (l && emps.length && emps.every((e) => e.locationIds.includes(l.id)) ? 'all' : 'pick');
  const [mode, setMode] = useState(init);
  const [depts, setDepts] = useState(() => new Set(l?.access?.depts || []));
  const [sel, setSel] = useState(() => new Set(l ? emps.filter((e) => e.locationIds.includes(l.id)).map((e) => e.id) : []));
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const hits = useMemo(() => emps.filter((e) => !ql || `${e.name} ${e.nik} ${deptName(e.deptId)}`.toLowerCase().includes(ql)), [ql, emps.length]);
  const toggle = (set, setter, v) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); setter(n); };
  const all = (on) => { const n = new Set(sel); hits.forEach((e) => (on ? n.add(e.id) : n.delete(e.id))); setSel(n); };
  const deptCount = (id) => emps.filter((e) => e.deptId === id).length;
  const total = mode === 'all' ? emps.length : mode === 'dept' ? emps.filter((e) => depts.has(e.deptId)).length : sel.size;
  return (
    <div className="field access">
      <span>Karyawan yang diizinkan · <b>{total} orang</b></span>
      <input type="hidden" name="accessMode" value={mode} />
      <div className="seg" role="radiogroup" aria-label="Cara memilih karyawan">
        {MODES.map(([k, t, sub]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} className={'seg-opt' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>
            <strong>{t}</strong><small>{sub}</small>
          </button>
        ))}
      </div>
      {mode === 'all' && <p className="hint">Semua karyawan aktif boleh absen di sini. Karyawan baru otomatis ikut.</p>}
      {mode === 'dept' && (
        <div className="pick-list">
          {store.db.departments.map((d) => (
            <label key={d.id} className="pick-row">
              <input type="checkbox" name="depts" value={d.id} checked={depts.has(d.id)} onChange={() => toggle(depts, setDepts, d.id)} />
              <span>{d.name}</span><small>{deptCount(d.id)} orang</small>
            </label>
          ))}
        </div>
      )}
      {mode === 'pick' && (
        <>
          <div className="pick-tools">
            <input type="search" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Cari nama, ID, atau departemen" aria-label="Cari karyawan" />
            <button type="button" className="btn btn-sm" onClick={() => all(true)}>Pilih {ql ? 'hasil' : 'semua'} ({hits.length})</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => all(false)}>Kosongkan</button>
          </div>
          <div className="pick-list">
            {hits.length ? hits.map((e) => (
              <label key={e.id} className="pick-row">
                <input type="checkbox" checked={sel.has(e.id)} onChange={() => toggle(sel, setSel, e.id)} />
                <span>{e.name}</span><small>{e.nik} · {deptName(e.deptId)}</small>
              </label>
            )) : <p className="hint" style={{ padding: 10 }}>Tidak ada karyawan yang cocok.</p>}
          </div>
          {[...sel].map((id) => <input key={id} type="hidden" name="empIds" value={id} />)}
        </>
      )}
    </div>
  );
}

function LocationForm({ id }) {
  const { close, toast } = useUI();
  const l = id ? loc(id) : null;
  const [v, setV] = useState({ lat: String(l?.lat ?? DEFAULT.lat), lng: String(l?.lng ?? DEFAULT.lng), radius: String(l?.radius ?? store.db.settings.defaultRadius ?? DEFAULT.radius) });
  const [gpsMsg, setGpsMsg] = useState('');
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const addrRef = useRef(null);
  const { onSubmit, error } = useSubmit((d, fd) => { api.saveLocation(d, fd, id); close(); toast(id ? 'Lokasi diperbarui.' : 'Lokasi ditambahkan.'); });

  // Peta Leaflet: klik peta untuk memindahkan titik; lingkaran = radius absensi.
  useEffect(() => {
    if (!mapEl.current) return undefined;
    const lat = parseFloat(v.lat), lng = parseFloat(v.lng);
    const m = L.map(mapEl.current, { scrollWheelZoom: false }).setView([lat, lng], 17);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const circle = L.circle([lat, lng], { radius: parseInt(v.radius, 10) || 100, color: cssVar('--primary'), weight: 1.5, fillOpacity: 0.12 }).addTo(m);
    const dot = L.circleMarker([lat, lng], { radius: 6, color: '#fff', weight: 2, fillColor: cssVar('--side'), fillOpacity: 1 }).addTo(m);
    m.on('click', (ev) => setV((o) => ({ ...o, lat: ev.latlng.lat.toFixed(6), lng: ev.latlng.lng.toFixed(6) })));
    mapRef.current = { m, circle, dot };
    setTimeout(() => m.invalidateSize(), 120);
    return () => { m.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const M = mapRef.current;
    if (!M) return;
    const lat = parseFloat(v.lat), lng = parseFloat(v.lng), r = parseInt(v.radius, 10);
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      M.circle.setLatLng([lat, lng]); M.dot.setLatLng([lat, lng]);
      if (!M.m.getBounds().contains([lat, lng])) M.m.panTo([lat, lng]);
    }
    if (r > 0) M.circle.setRadius(r);
  }, [v]);

  const useMine = () => {
    setGpsMsg('Mengambil lokasi…');
    api.getPosition('gps').then(
      (p) => { setV((o) => ({ ...o, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) })); setGpsMsg(`Akurasi ± ${p.accuracy} m`); },
      (err) => setGpsMsg(err.message),
    );
  };
  const placePicked = (p) => {
    setV((o) => ({ ...o, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }));
    mapRef.current?.m.setView([p.lat, p.lng], 17);
    const a = addrRef.current;
    if (a && !a.value.trim() && p.name) a.value = p.detail ? `${p.name}, ${p.detail}` : p.name;
  };
  const ch = (k) => (ev) => setV({ ...v, [k]: ev.target.value });
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="grid2">
        <label className="field"><span>Nama lokasi *</span><input name="name" defaultValue={l?.name} /></label>
        <label className="field"><span>Alamat / deskripsi</span><input name="address" ref={addrRef} defaultValue={l?.address} /></label>
      </div>
      <PlaceFinder onPick={placePicked} />
      <div id="loc-map" ref={mapEl} aria-label="Peta lokasi: klik untuk menentukan titik" />
      <div className="grid3">
        <label className="field"><span>Latitude *</span><input name="lat" value={v.lat} onChange={ch('lat')} inputMode="decimal" /></label>
        <label className="field"><span>Longitude *</span><input name="lng" value={v.lng} onChange={ch('lng')} inputMode="decimal" /></label>
        <label className="field"><span>Radius (meter) *</span><input name="radius" type="number" min="10" max="5000" value={v.radius} onChange={ch('radius')} /></label>
      </div>
      <div className="row gap" style={{ marginBottom: 12 }}>
        <button type="button" className="btn btn-sm" onClick={useMine}><Icon n="target" />Gunakan lokasi saya</button>
        <span className="muted small">{gpsMsg || 'Klik peta untuk memindahkan titik.'}</span>
      </div>
      <AccessPicker l={l} />
      <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" name="active" defaultChecked={l ? l.active : true} /> Lokasi aktif</label>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Simpan lokasi</button></div>
    </form>
  );
}

export default function Lokasi() {
  const db = useStore();
  const { open, toast } = useUI();
  return (
    <>
      <div className="row gap" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <span className="muted small">Karyawan hanya dapat absen bila berada di dalam radius lokasi aktif yang ditugaskan.</span>
        <button className="btn btn-primary" onClick={() => open('Tambah lokasi absensi', <LocationForm />, { wide: true })}><Icon n="plus" />Tambah lokasi</button>
      </div>
      {db.locations.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Lokasi</th><th>Koordinat</th><th className="num">Radius</th><th className="num">Karyawan</th><th>Status</th><th /></tr></thead>
            <tbody>
              {db.locations.map((l) => (
                <tr key={l.id}>
                  <td><strong>{l.name}</strong><span className="sub">{l.address}</span></td>
                  <td><a href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=17/${l.lat}/${l.lng}`} target="_blank" rel="noopener noreferrer">{l.lat}, {l.lng}</a></td>
                  <td className="num">{l.radius} m</td>
                  <td className="num">{db.employees.filter((e) => e.active && e.locationIds.includes(l.id)).length}<span className="sub">{l.access?.mode === 'all' ? 'Semua karyawan' : l.access?.mode === 'dept' ? l.access.depts.map(deptName).join(', ') : 'Dipilih manual'}</span></td>
                  <td><Badge s={l.active ? 'Aktif' : 'Nonaktif'} /></td>
                  <td><div className="acts">
                    <button className="btn btn-sm" onClick={() => open('Ubah lokasi absensi', <LocationForm id={l.id} />, { wide: true })}>Ubah</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => { api.toggleLocation(l.id); toast(l.active ? 'Lokasi diaktifkan.' : 'Lokasi dinonaktifkan.'); }}>{l.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                    <TrashBtn kind="locations" id={l.id} label={l.name} />
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card"><Empty title="Belum ada lokasi absensi." /></div>}
    </>
  );
}
