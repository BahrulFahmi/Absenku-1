import { useEffect, useRef, useState } from 'react';
import * as api from '../../lib/api.js';
import { ymd, hm, hms, dDay, dur, fmtDist, monthRange, addDays, TZ, toMin, minNow, pad } from '../../lib/utils.js';
import { shift, loc, locName, recOf, dayStatus, workDur, breakAllowed, durMin } from '../../lib/domain.js';
import { myEmp } from '../../lib/rbac.js';
import { Badge, Clock, Empty, Icon, useStore, useUI, StoredImg } from '../../components/ui.jsx';
import { RequestForm } from '../../components/shared.jsx';
import { SelfieCamera } from '../../components/Selfie.jsx';
import { accessState, requestAll, releaseCamera, watchGeo, stopGeo } from '../../lib/perm.js';

const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const PERM_KEY = 'absenku_perm_v1';

// Kartu izin: minta kamera + lokasi sekali saja, lalu hilang bila sudah diizinkan.
function PermCard() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const check = () => accessState().then((a) => {
    if (a.state === 'granted') localStorage.setItem(PERM_KEY, '1');
    setSt(a.state === 'prompt' && a.camera === 'unknown' && localStorage.getItem(PERM_KEY) ? 'granted' : a.state);
  });
  useEffect(() => { check(); }, []);
  if (!st || st === 'granted') return null;
  const ask = async () => {
    setBusy(true);
    const r = await requestAll();
    if (r.camera && r.geo) localStorage.setItem(PERM_KEY, '1');
    setBusy(false);
    if (r.camera && r.geo) setSt('granted'); else check().then(() => setSt((x) => (x === 'granted' ? x : 'denied')));
  };
  return (
    <div className={'perm-card' + (st === 'denied' ? ' bad' : '')}>
      <Icon n="shield" />
      <div>
        <strong>{st === 'denied' ? 'Izin kamera atau lokasi diblokir' : 'Izinkan kamera & lokasi sekali saja'}</strong>
        {st === 'denied'
          ? <p>{IOS ? 'Buka Pengaturan › Safari › Kamera dan Lokasi, pilih Izinkan. Lalu muat ulang halaman ini.' : 'Ketuk ikon gembok di samping alamat situs › Izin › aktifkan Kamera dan Lokasi. Lalu muat ulang halaman ini.'}</p>
          : <p>Saat browser bertanya, pilih <b>Izinkan</b>{IOS ? '' : ' (bukan “Hanya kali ini”)'} agar tidak ditanya lagi setiap absen.{IOS ? ' Di iPhone, atur juga Pengaturan › Safari › Kamera dan Lokasi ke Izinkan.' : ''}</p>}
        {st !== 'denied' && <button type="button" className="btn btn-sm btn-primary" onClick={ask} disabled={busy}>{busy ? 'Menunggu izin…' : 'Izinkan sekarang'}</button>}
      </div>
    </div>
  );
}

const STATUS_OPTS = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Cuti', 'Tidak Hadir', 'Belum Absen'];
const KV = ({ k, v }) => <><dt>{k}</dt><dd>{v}</dd></>;
const LABEL = { in: 'Absen masuk', out: 'Absen pulang', otIn: 'Mulai lembur', otOut: 'Selesai lembur' };
const FIELD = { in: 'checkIn', out: 'checkOut', otIn: 'otStart', otOut: 'otEnd' };
const OT_WINDOW = 6 * 3600000; // lembur harus dimulai paling lambat 6 jam setelah absen pulang

function Result({ R }) {
  const p = R.pos, n = R.near;
  const rows = [];
  if (p) {
    rows.push(['Koordinat', `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`]);
    rows.push(['Akurasi GPS', `± ${Math.round(p.accuracy)} m`]);
  }
  if (n) {
    rows.push(['Lokasi terdekat', n.l.name]);
    rows.push(['Jarak', `${fmtDist(n.d)} (radius ${n.l.radius} m)`]);
  }
  if (p?.simulated) rows.push(['Sumber lokasi', 'Simulasi (mode demo)']);
  const label = LABEL[R.kind];
  const time = R.ok ? hm(R.rec[FIELD[R.kind]].at) : '';
  return (
    <div className={'result ' + (R.ok ? 'ok' : 'bad')} role="status">
      <div className="result-head">
        <Icon n={R.ok ? 'check' : 'x'} />
        <strong>{R.ok ? `${label} berhasil · ${time}` : `${label} ditolak`}</strong>
      </div>
      {!R.ok && <p>{R.msg}</p>}
      {rows.length > 0 && <dl className="dl">{rows.map(([k, v]) => <KV key={k} k={k} v={v} />)}</dl>}
      {R.ok && R.rec.review && <p className="small">Akurasi GPS rendah. Absensi ditandai untuk ditinjau admin.</p>}
      {R.ok && R.kind === 'in' && R.rec.status === 'Terlambat' && <p className="small">Tercatat terlambat {R.rec.lateMin} menit.</p>}
    </div>
  );
}

export default function Absen() {
  const db = useStore();
  const { open, toast } = useUI();
  const e = myEmp();
  const S = db.settings;
  const day = ymd();
  const sh = shift(e.shiftId);
  const rec = recOf(e.id, day);
  // Lembur yang dimulai kemarin dan belum selesai (lewat tengah malam).
  const prevRec = recOf(e.id, addDays(day, -1));
  const otPrev = prevRec?.otStart && !prevRec.otEnd ? prevRec : null;
  const otRec = rec?.otStart ? rec : otPrev;
  const canOt = !!(rec?.checkOut && !rec.otStart && !(rec.earlyMin > 0) && Date.now() - new Date(rec.checkOut.at) < OT_WINDOW);
  const kind = otRec && !otRec.otEnd ? 'otOut' : !rec ? 'in' : !rec.checkOut ? 'out' : canOt ? 'otIn' : null;
  const label = LABEL[kind] || '';
  const src = 'gps'; // lokasi selalu diambil otomatis dari GPS perangkat
  const [step, setStep] = useState('idle'); // idle | camera | review
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [month, setMonth] = useState(day.slice(0, 7));
  const [fStatus, setFStatus] = useState('');
  const cardRef = useRef(null);
  const snapOpen = !!kind && step !== 'idle';
  // Kunci gulir halaman selama popup kamera terbuka
  useEffect(() => {
    if (!snapOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [snapOpen]);
  // Selama popup terbuka: kamera dipakai ulang & lokasi diambil di latar. Ditutup = semua dilepas.
  useEffect(() => {
    if (!snapOpen) return undefined;
    if (src === 'gps') watchGeo();
    return () => { releaseCamera(); stopGeo(); };
  }, [snapOpen, src]);

  const submit = async (ph) => {
    if (busy) return; // cegah kirim ganda
    setBusy(true);
    setResult(null);
    let p = null;
    try {
      p = await api.getPosition(src);
      const res = await api.attend(kind, p, '', ph);
      setResult({ ok: true, kind, rec: res.rec, near: res.near, pos: p });
      setPhoto(null);
      setStep('idle');
      toast(`${label} berhasil.`);
      setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (err) {
      setResult({ ok: false, kind, msg: err.message, pos: p, near: err.near || null });
    } finally {
      setBusy(false);
    }
  };
  // Lembur cukup GPS (tanpa selfie); absen masuk/pulang memakai selfie bila diwajibkan.
  const start = () => { setResult(null); if (S.selfieRequired && (kind === 'in' || kind === 'out')) setStep('camera'); else submit(null); };

  const locs = e.locationIds.map(loc).filter(Boolean);
  const [from, to] = monthRange(month);
  const end = to < day ? to : day;
  const hist = [];
  for (let d = end; d >= from; d = addDays(d, -1)) {
    const r = recOf(e.id, d);
    const s = dayStatus(e, d);
    if (!r && (s === 'Libur' || s === '—')) continue;
    if (fStatus && s !== fStatus) continue;
    hist.push({ d, r, s });
  }
  // Ringkasan kartu "Absen hari ini"
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const tzLabel = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }[TZ] || TZ;
  const pill = !rec ? ['Belum absen', 'wait', 'clock'] : rec.status === 'Terlambat' ? [`Terlambat ${rec.lateMin} mnt`, 'late', 'clock'] : ['Tepat waktu', 'ok', 'check'];
  const radius = Math.max(0, ...locs.filter((l) => l.active).map((l) => l.radius));
  const workMin = rec ? (durMin(rec) ?? Math.max(0, Math.round((Date.now() - new Date(rec.checkIn.at)) / 60000))) : 0;
  const workText = rec ? `${Math.floor(workMin / 60)} jam ${workMin % 60} menit` : '0 jam';
  const bar = { left: 0, width: 0, bL: 0, bW: 0 };
  let mid = '';
  if (sh) {
    const s0 = toMin(sh.start), span = Math.max(1, toMin(sh.end) - s0), pct = (m) => Math.min(100, Math.max(0, ((m - s0) / span) * 100));
    const m2 = s0 + span / 2;
    mid = `${pad(Math.floor(m2 / 60))}:${pad(Math.round(m2 % 60))}`;
    if (rec) { bar.left = pct(toMin(hm(rec.checkIn.at))); bar.width = Math.max(0, pct(rec.checkOut ? toMin(hm(rec.checkOut.at)) : minNow()) - bar.left); }
    if (rec?.breakStart) { bar.bL = pct(toMin(hm(rec.breakStart))); bar.bW = pct(rec.breakEnd ? toMin(hm(rec.breakEnd)) : minNow()) - bar.bL; }
  }
  const breakRun = !!(rec?.breakStart && !rec.breakEnd);
  const breakAct = async (k) => { try { await api.breakAction(k); toast(k === 'start' ? 'Istirahat dimulai. Tekan "Istirahat masuk" saat kembali.' : 'Istirahat selesai. Selamat bekerja lagi.'); } catch (err) { toast(err.message, 'bad'); } };
  const Thumb = ({ g }) => (g?.photo ? <StoredImg className="thumb" src={g.photo} alt="Foto absen" onClick={() => open('Foto absen', <StoredImg className="selfie-big" src={g.photo} alt="Foto absensi" />)} /> : null);

  return (
    <>
      <div className="page-head">
        <div><h1 className="h1">Absen</h1><div className="muted small">{sh ? `Shift ${sh.name} · masuk ${sh.start} (toleransi ${sh.tolerance} mnt)${breakAllowed(sh) ? ` · istirahat ${breakAllowed(sh)} mnt` : ''} · pulang ${sh.end}` : 'Jadwal belum diatur'}</div></div>
      </div>

      <section className="card today" ref={cardRef}>
        <div className="td-top">
          <span className="td-label">Absen hari ini</span>
          <span className={'td-pill ' + pill[1]}><Icon n={pill[2]} />{pill[0]}</span>
        </div>
        <div className="td-time">
          {rec ? <strong>{hms(new Date(rec.checkIn.at))}</strong> : <strong><Clock /></strong>}
          <span>{tzLabel}</span>
        </div>
        <div className="td-meta">
          <span className="td-loc"><Icon n="pin" />{rec ? locName(rec.checkIn.locationId) : (locs.find((l) => l.active)?.name || 'Belum ada lokasi')}</span>
          {sh && <span className="td-shift">Shift {sh.name}</span>}
        </div>

        {sh && (
          <div className="td-work">
            <div className="td-work-h"><span>Jam kerja hari ini</span><strong>{workText}</strong></div>
            <div className="td-bar" role="img" aria-label={`Jam kerja ${workText} dari jadwal ${sh.start}–${sh.end}`}>
              <i style={{ left: bar.left + '%', width: bar.width + '%' }} />
              {rec?.breakStart && <b style={{ left: bar.bL + '%', width: bar.bW + '%' }} title={`Istirahat ${hm(rec.breakStart)}–${rec.breakEnd ? hm(rec.breakEnd) : 'sekarang'}`} />}
            </div>
            <div className="td-scale"><span>{sh.start}</span><span>{mid}</span><span>{sh.end}</span></div>
          </div>
        )}

        <div className="td-tiles">
          <div className="td-tile">
            <div className="td-tile-h"><span>Jam masuk</span><Thumb g={rec?.checkIn} /></div>
            <strong>{rec ? hms(new Date(rec.checkIn.at)) : '--:--:--'}</strong>{rec && <small>{rec.checkIn.distance != null ? fmtDist(rec.checkIn.distance) + ' dari titik' : 'manual'}</small>}
          </div>
          <div className="td-tile">
            <div className="td-tile-h"><span>Jam pulang</span><Thumb g={rec?.checkOut} /></div>
            <strong>{rec?.checkOut ? hms(new Date(rec.checkOut.at)) : '--:--:--'}</strong>{rec?.checkOut && <small>{rec.checkOut.distance != null ? fmtDist(rec.checkOut.distance) + ' dari titik' : 'manual'}</small>}
          </div>
        </div>

        {rec && breakAllowed(sh) > 0 && (rec.breakStart || !rec.checkOut) && (
          <div className={'td-break' + (breakRun ? ' run' : '')}>
            <div>
              <span>Istirahat · jatah {breakAllowed(sh)} menit, jam bebas</span>
              <strong>
                {!rec.breakStart ? 'Belum istirahat'
                  : breakRun ? `Keluar ${hms(new Date(rec.breakStart))} · ${Math.round((Date.now() - new Date(rec.breakStart)) / 60000)} menit`
                    : `${hms(new Date(rec.breakStart))} – ${hms(new Date(rec.breakEnd))}`}
              </strong>
              {rec.breakOver > 0 && <small>Lebih {rec.breakOver} menit dari jatah</small>}
            </div>
            {!rec.checkOut && !rec.breakStart && <button className="btn" onClick={() => breakAct('start')}><Icon n="clock" />Istirahat keluar</button>}
            {breakRun && <button className="btn btn-primary" onClick={() => breakAct('end')}><Icon n="check" />Istirahat masuk</button>}
          </div>
        )}

        {otRec && (
          <div className={'td-break' + (!otRec.otEnd ? ' run' : '')}>
            <div>
              <span>Lembur{otRec !== rec ? ' · dimulai kemarin' : ''}</span>
              <strong>
                {!otRec.otEnd ? `Mulai ${hms(new Date(otRec.otStart.at))} · ${dur(Math.round((Date.now() - new Date(otRec.otStart.at)) / 60000))}`
                  : `${hms(new Date(otRec.otStart.at))} – ${hms(new Date(otRec.otEnd.at))} · ${dur(Math.round((new Date(otRec.otEnd.at) - new Date(otRec.otStart.at)) / 60000))}`}
              </strong>
              {!otRec.otEnd && <small>Tekan “Selesai lembur” saat pekerjaan selesai.</small>}
            </div>
          </div>
        )}

        {kind === 'otIn' && step === 'idle' && <div className="td-done"><Icon n="check" />Absen pulang tercatat. Terima kasih untuk hari ini!</div>}
        {kind && step === 'idle' && !breakRun && (
          <>
            {src === 'gps' && <PermCard />}
            <button className={'btn btn-lg btn-block td-go' + (kind === 'otIn' ? '' : ' btn-primary')} onClick={start} disabled={busy}>
              {busy ? 'Memproses…' : kind === 'otIn' ? <><Icon n="clock" />Mulai lembur</> : label}
            </button>
            {kind === 'otIn'
              ? <p className="td-hint">Tekan hanya bila Anda diminta lembur. Tanpa selfie, tetapi harus dalam radius {radius} m dari lokasi kantor.</p>
              : <p className="td-hint">{kind === 'otOut' ? 'Selesai lembur' : 'Absen'} hanya dalam radius {radius} m dari lokasi kantor. Jam dicatat dari server ({tzLabel}).</p>}
            <p className="privacy"><Icon n="shield" />Lokasi diambil otomatis dari GPS perangkat. Kamera dan lokasi hanya aktif selama layar absen terbuka.</p>
          </>
        )}
        {!kind && <div className="td-done"><Icon n="check" />Absensi hari ini lengkap. Sampai besok!</div>}

        {result && step === 'idle' && <Result R={result} />}
      </section>


      {snapOpen && (
        <div className="snap" role="dialog" aria-modal="true" aria-label={label}>
          <div className="snap-head">
            <button type="button" className="snap-x" onClick={() => { setStep('idle'); setPhoto(null); }} aria-label="Tutup"><Icon n="x" /></button>
            <strong>{label}</strong>
            <span className="snap-clock"><Clock /></span>
          </div>
          <div className="snap-body">
            {step === 'camera' && (
              <SelfieCamera name={e.name} label={label} demo={S.demoMode}
                onCancel={() => setStep('idle')}
                onCapture={(ph) => { setPhoto(ph); setResult(null); setStep('review'); }} />
            )}
            {step === 'review' && photo && (
              <div className="selfie">
                <div className="selfie-frame"><img src={photo.data} alt="Pratinjau foto absen" /></div>
                {result && !result.ok && <Result R={result} />}
                <div className="form-actions">
                  <button type="button" className="btn" disabled={busy} onClick={() => { setPhoto(null); setResult(null); setStep('camera'); }}>Ulangi foto</button>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => submit(photo)}>{busy ? 'Mengambil lokasi…' : `Kirim ${label.toLowerCase()}`}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-head"><h2>Lokasi absensi Anda</h2></div>
        {locs.length ? locs.map((l) => (
          <div key={l.id} className="loc-row">
            <div><div className="strong">{l.name}</div><div className="muted small">{l.address}</div></div>
            <div className="right small"><Badge s={l.active ? 'Aktif' : 'Nonaktif'} /><div className="muted">Radius {l.radius} m</div></div>
          </div>
        )) : <Empty title="Belum ada lokasi yang ditugaskan." sub="Hubungi admin." />}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Riwayat absensi</h2>
          <button className="btn btn-sm" onClick={() => open('Ajukan koreksi absensi', <RequestForm preset={{ type: 'Koreksi Absensi' }} />)}>Ajukan koreksi</button>
        </div>
        <div className="toolbar">
          <label className="field"><span>Bulan</span><input type="month" value={month} max={day.slice(0, 7)} onChange={(ev) => ev.target.value && setMonth(ev.target.value)} /></label>
          <label className="field"><span>Status</span>
            <select value={fStatus} onChange={(ev) => setFStatus(ev.target.value)}>
              <option value="">Semua status</option>
              {STATUS_OPTS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        {hist.length ? hist.map(({ d, r, s }) => (
          <div key={d} className="hist-row">
            <div>
              <div className="strong">{dDay(d)}</div>
              <div className="meta">
                {r ? <>Masuk {hm(r.checkIn.at)} · Pulang {r.checkOut ? hm(r.checkOut.at) : '—'}{r.breakStart ? ` · Istirahat ${hm(r.breakStart)}–${r.breakEnd ? hm(r.breakEnd) : '…'}` : ''} · {workDur(r)}{r.otStart ? ` · Lembur ${hm(r.otStart.at)}–${r.otEnd ? hm(r.otEnd.at) : '…'}` : ''}</> : 'Tidak ada catatan absensi'}
                {r?.status === 'Terlambat' && ` · terlambat ${r.lateMin} mnt`}
              </div>
            </div>
            <div className="row gap" style={{ justifyContent: 'flex-end' }}>
              {r?.corrected && <Badge s="Dikoreksi" />}
              {r?.review && <Badge s="Menunggu Verifikasi" />}
              {r?.breakOver > 0 && <span className="badge warn">istirahat +{r.breakOver}m</span>}
              {r?.earlyMin > 0 && <span className="badge warn">pulang cepat {r.earlyMin}m</span>}
              <Badge s={s} />
              {(s === 'Tidak Hadir' || (r && !r.checkOut && d < day)) && (
                <button className="btn btn-sm btn-ghost" onClick={() => open('Ajukan koreksi absensi', <RequestForm preset={{ type: 'Koreksi Absensi', start: d, corrKind: r ? 'Lupa check-out' : 'Lupa check-in' }} />)}>Koreksi</button>
              )}
            </div>
          </div>
        )) : <Empty title="Tidak ada data pada filter ini." />}
      </section>
    </>
  );
}
