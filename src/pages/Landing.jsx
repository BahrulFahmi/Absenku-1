// Halaman promosi (publik). Tampil di "/" bila SHOW_LANDING = true (src/config.js).
// Identitas visual sendiri (src/landing.css): tinta hijau gelap, jade, lime; Schibsted Grotesk + Figtree.
import { useEffect, useRef, useState } from 'react';
import * as api from '../lib/api.js';
import { me } from '../lib/rbac.js';
import { SALES } from '../config.js';
import { WA_TEMPLATES, render } from '../lib/wa.js';
import { hm, TZ } from '../lib/utils.js';
import { Icon } from '../components/ui.jsx';
import '../landing.css';

const wa = (text) => `https://wa.me/${SALES.whatsapp}?text=${encodeURIComponent(text)}`;
const WA_HELLO = wa('Halo, saya ingin tahu lebih lanjut tentang aplikasi absensi AbsenKu.');
const tzShort = () => ({ 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }[TZ] || '');
const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}.${String(min % 60).padStart(2, '0')}`;
const km = (m) => (m >= 1000 ? (m / 1000).toLocaleString('id-ID') + ' km' : m + ' m');
const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
const ext = { target: '_blank', rel: 'noopener noreferrer' };

/* ---------- Ikon khusus halaman ---------- */
const Cam = () => (
  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" />
  </svg>
);
const WaIcon = () => (
  <svg className="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z" />
  </svg>
);
// Logo: muka jam dengan jarum berbentuk centang.
const Logo = () => (
  <span className="logo-mark" aria-hidden="true">
    <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M10.5 16.5l3.8 3.8 7.4-8.2" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return now;
}

function useReveal() {
  useEffect(() => {
    document.querySelector('.lp')?.classList.add('js-on');
    const els = document.querySelectorAll('.lp [data-reveal]');
    if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return undefined; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Tag({ n, children, light }) {
  return <span className={'tag' + (light ? ' light' : '')}><b>{n}</b>{children}</span>;
}

/* =================== Hero: kolase layar aplikasi =================== */
function PhoneCheckIn() {
  const now = useNow();
  const [st, setSt] = useState('idle');
  const touched = useRef(false);
  const run = () => { setSt('scan'); setTimeout(() => setSt('done'), 1100); };
  useEffect(() => { const t = setTimeout(() => { if (!touched.current) run(); }, 1800); return () => clearTimeout(t); }, []);
  const click = () => { touched.current = true; if (st === 'done') setSt('idle'); else if (st === 'idle') run(); };
  const jam = hm(now);
  return (
    <div className="phone">
      <div className="ph-bar"><span>{jam}</span><i /></div>
      <div className="ph-hi"><small>Pagi,</small><strong>Nama Karyawan</strong></div>
      <div className="ph-shift"><span>Shift Pagi</span><span>08.00 – 17.00</span></div>
      <div className={'ph-cam ' + st}>
        <span className="ph-face"><i className="hd" /><i className="bd" /></span>
        <span className="ph-ring" />
        {st === 'scan' && <span className="ph-scan" />}
        {st === 'done' && <span className="ph-ok"><Icon n="check" /></span>}
        <span className="ph-stamp">{jam} {tzShort()} · Kantor Pusat</span>
      </div>
      <div className="ph-loc"><span className="dot-live" /><span><b>Di dalam radius</b> · 18 m dari kantor</span></div>
      <button type="button" className={'ph-btn ' + st} onClick={click} aria-label="Coba absen di contoh layar">
        {st === 'idle' && <><Cam />Absen masuk</>}
        {st === 'scan' && 'Cek wajah & lokasi…'}
        {st === 'done' && <><Icon n="check" />Masuk {jam} · tekan lagi</>}
      </button>
      <div className={'ph-toast' + (st === 'done' ? ' show' : '')} role="status" aria-live="polite">
        <span className="wa-dot"><WaIcon /></span>
        <span><b>WhatsApp kantor</b>Absen masuk tercatat {jam}. Tepat waktu, mantap!</span>
      </div>
    </div>
  );
}
function MiniApproval() {
  const [ok, setOk] = useState(false);
  return (
    <div className="float-card fc-approve">
      <div className="fc-head"><span className="wa-dot"><WaIcon /></span><b>Pengajuan cuti</b><small>09.12</small></div>
      <p>Nama Karyawan minta cuti 12–14 Des.</p>
      {ok ? <div className="fc-done"><Icon n="check" />Disetujui. Karyawan sudah dikabari.<button type="button" onClick={() => setOk(false)}>Ulangi</button></div>
        : <div className="fc-acts"><button type="button" className="chip-btn ok" onClick={() => setOk(true)}>Setujui</button><button type="button" className="chip-btn" onClick={() => setOk(true)}>Tolak</button></div>}
    </div>
  );
}
function MiniToday() {
  const rows = [['Hadir', 46, 'ok'], ['Telat', 3, 'warn'], ['Cuti', 2, 'info'], ['Belum', 1, 'bad']];
  return (
    <div className="float-card fc-today">
      <div className="fc-head"><b>Hari ini</b><small className="live"><i />langsung</small></div>
      <div className="fc-big"><strong>46</strong><span>dari 52 sudah absen</span></div>
      <div className="fc-bar">{rows.map(([n, v, c]) => <span key={n} className={c} style={{ flex: v }} title={`${n}: ${v}`} />)}</div>
      <div className="fc-legend">{rows.map(([n, v, c]) => <span key={n}><i className={c} />{n} {v}</span>)}</div>
    </div>
  );
}
function HeroCollage() {
  return (
    <div className="collage" aria-label="Contoh tampilan aplikasi">
      <span className="orbit o1" aria-hidden="true"><i /></span>
      <span className="orbit o2" aria-hidden="true"><i /></span>
      <PhoneCheckIn />
      <MiniApproval />
      <MiniToday />
    </div>
  );
}

const TICKER = ['Selfie kamera depan', 'GPS radius kantor', 'Shift & jam istirahat', 'Kabar WhatsApp otomatis', 'Cuti & izin online', 'Slip gaji PDF', 'Rekap ke Excel', 'Audit log', 'WIB · WITA · WIT'];
function Ticker() {
  const items = [...TICKER, ...TICKER];
  return (
    <div className="ticker" aria-label={TICKER.join(', ')}>
      <div className="tk-track" aria-hidden="true">
        {items.map((t, k) => <span key={k}>{t}<svg viewBox="0 0 10 10"><path d="M5 0l1.4 3.6L10 5 6.4 6.4 5 10 3.6 6.4 0 5l3.6-1.4z" /></svg></span>)}
      </div>
    </div>
  );
}

/* =================== Bento modul =================== */
function Bento() {
  const open = (k) => (e) => {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent('lp-feature', { detail: k }));
    document.getElementById('fitur')?.scrollIntoView({ behavior: 'smooth' });
  };
  const L = ({ k, children = 'Lihat tampilannya' }) => (k
    ? <a href="#fitur" className="b-link" onClick={open(k)}>{children}<Icon n="arrow" /></a>
    : <a href="#demo" className="b-link" onClick={go('demo')}>{children}<Icon n="arrow" /></a>);
  return (
    <section className="sec" id="modul" aria-labelledby="modul-h">
      <div className="wrap">
        <div className="head-split" data-reveal>
          <div><Tag n="01">Semua di satu tempat</Tag><h2 id="modul-h">Buku absen, rekap Excel, chat izin. <span className="soft">Pensiunkan semuanya.</span></h2></div>
          <p>Delapan modul yang saling nyambung. Data absen langsung dipakai buat hitung gaji, pengajuan cuti langsung memotong jatah cuti. Kamu tinggal mengatur aturannya.</p>
        </div>
        <div className="bento">
          <article className="b-tile b-absen dark" data-reveal>
            <div className="b-radar" aria-hidden="true"><span className="r1" /><span className="r2" /><span className="r3" /><i className="office" /><i className="me" /><span className="sweep" /></div>
            <div className="b-txt">
              <h3>Absen yang nggak bisa dititip.</h3>
              <p>Wajib selfie dari kamera depan, wajib di dalam radius kantor. Jam diambil dari server, jadi jam HP yang dimajukan nggak ngaruh.</p>
              <L k="absen" />
            </div>
          </article>
          <article className="b-tile b-wa jade" data-reveal style={{ '--d': '80ms' }}>
            <div className="b-txt">
              <h3>WhatsApp yang kerja sendiri.</h3>
              <p>Karyawan dapat bukti absen. Atasan dikabari kalau ada pengajuan.</p>
              <L k="wa" />
            </div>
            <div className="b-bubbles" aria-hidden="true">
              <span>Absen masuk tercatat 07.56 ✓</span>
              <span>Ada pengajuan cuti nih, cek ya</span>
            </div>
          </article>
          <article className="b-tile b-shift" data-reveal style={{ '--d': '120ms' }}>
            <div className="b-bars" aria-hidden="true"><span style={{ '--a': '10%', '--b': '62%' }}><i style={{ left: '36%' }} /></span><span style={{ '--a': '42%', '--b': '92%' }}><i style={{ left: '66%' }} /></span><span style={{ '--a': '2%', '--b': '48%' }}><i style={{ left: '24%' }} /></span></div>
            <div className="b-txt"><h3>Shift & istirahat</h3><p>Pagi, siang, malam, toleransi telat. Istirahat otomatis dipotong dari jam kerja.</p><L k="shift" /></div>
          </article>
          {[
            ['inbox', 'Cuti & izin', 'Diajukan dari HP, disetujui atasan, jatah cuti terhitung sendiri.', 'req'],
            ['money', 'Gaji & slip PDF', 'Lembur dan potongan telat langsung dari data absen.', 'gaji'],
            ['chart', 'Laporan & audit', 'Rekap per hari atau per orang. Setiap perubahan ada jejaknya.', 'lap'],
          ].map(([ic, t, d, k], n) => (
            <article key={t} className="b-tile b-sm" data-reveal style={{ '--d': n * 70 + 'ms' }}>
              <span className="b-ico"><Icon n={ic} /></span>
              <div className="b-txt"><h3>{t}</h3><p>{d}</p><L k={k} /></div>
            </article>
          ))}
          <article className="b-tile b-wide" data-reveal>
            <span className="b-ico"><Icon n="org" /></span>
            <div className="b-txt"><h3>Organisasi & cabang</h3><p>Divisi, jabatan, atasan langsung, dan banyak kantor dengan radius masing-masing.</p><L>Coba di demo</L></div>
          </article>
          <article className="b-tile b-wide lime" data-reveal style={{ '--d': '80ms' }}>
            <span className="b-ico"><Icon n="mega" /></span>
            <div className="b-txt"><h3>Pengumuman</h3><p>Info libur, jadwal baru, atau aturan kantor langsung muncul di beranda karyawan.</p><L>Coba di demo</L></div>
          </article>
        </div>
      </div>
    </section>
  );
}

/* =================== Fitur: tab + contoh layar =================== */
function MockAbsen() {
  return (
    <div className="mk mk-absen">
      <div className="mk-map">
        <span className="mk-ring r1" /><span className="mk-ring r2" />
        <span className="pin-office"><Icon n="home" /></span>
        <span className="pin-me" />
        <span className="mk-label l1">Radius 100 m</span>
        <span className="mk-label l2">Kamu · 18 m</span>
      </div>
      <ul className="mk-list">
        <li><Icon n="check" />Selfie kamera depan, ada cap waktunya</li>
        <li><Icon n="check" />Jam dari server, bukan dari HP</li>
        <li><Icon n="check" />GPS kurang akurat? Ditandai buat dicek HR</li>
      </ul>
    </div>
  );
}
function MockShift() {
  const rows = [['Pagi', 8, 17, 12, 13], ['Siang', 13, 21, 17, 18], ['Gudang', 6, 14, 10, 10.5]];
  const x = (h) => `${((h - 5) / 17) * 100}%`;
  return (
    <div className="mk mk-shift">
      <div className="mk-axis">{[6, 9, 12, 15, 18, 21].map((h) => <span key={h} style={{ left: x(h) }}>{String(h).padStart(2, '0')}.00</span>)}</div>
      {rows.map(([n, a, b, ba, bb]) => (
        <div className="mk-row" key={n}>
          <span className="mk-name">{n}</span>
          <div className="mk-track">
            <span className="mk-work" style={{ left: x(a), width: `calc(${x(b)} - ${x(a)})` }} />
            <span className="mk-break" style={{ left: x(ba), width: `calc(${x(bb)} - ${x(ba)})` }} title="Istirahat" />
          </div>
        </div>
      ))}
      <div className="mk-legend"><span><i className="w" />Jam kerja</span><span><i className="b" />Istirahat</span><span>Toleransi telat 15 menit</span></div>
    </div>
  );
}
function MockWA() {
  return (
    <div className="mk mk-wa">
      <div className="wa-head"><span className="wa-dot"><WaIcon /></span><div><strong>WhatsApp kantor</strong><small>akun bisnis</small></div></div>
      <div className="wa-body">
        <p className="bub">Absen masuk kamu tercatat 07.56 di Kantor Pusat. Tepat waktu 👍<time>07.56</time></p>
        <p className="bub">Ada pengajuan cuti dari Nama Karyawan (12–14 Des). Cek di aplikasi ya.<time>09.12</time></p>
        <p className="bub">Cuti kamu disetujui. Selamat liburan!<time>09.40</time></p>
        <p className="bub">Absen pulang 17.04. Hari ini kamu kerja 8j 08m.<time>17.04</time></p>
      </div>
    </div>
  );
}
function MockReq() {
  const [s, setS] = useState('Menunggu');
  return (
    <div className="mk mk-req">
      <div className="req-card">
        <div className="req-top"><span className="req-type">Cuti tahunan</span><span className={'req-badge ' + (s === 'Disetujui' ? 'ok' : s === 'Ditolak' ? 'bad' : 'wait')}>{s}</span></div>
        <strong>Nama Karyawan</strong>
        <small>12–14 Des · 3 hari kerja · sisa cuti 9 hari</small>
        <p>"Ada acara keluarga di luar kota."</p>
        <div className="req-act">
          <button type="button" className="chip-btn ok" onClick={() => setS('Disetujui')}>Setujui</button>
          <button type="button" className="chip-btn" onClick={() => setS('Ditolak')}>Tolak</button>
          {s !== 'Menunggu' && <button type="button" className="chip-btn soft" onClick={() => setS('Menunggu')}>Ulangi</button>}
        </div>
      </div>
      <ol className="req-flow">
        <li className="on">Karyawan mengajukan dari HP</li>
        <li className="on">Atasan dapat WhatsApp</li>
        <li className={s !== 'Menunggu' ? 'on' : ''}>Hasilnya dikabari balik</li>
      </ol>
    </div>
  );
}
function MockGaji() {
  const rows = [['Gaji pokok', '5.000.000'], ['Tunjangan transport', '600.000'], ['Lembur 6 jam', '260.000'], ['Potongan telat', '−75.000'], ['BPJS', '−200.000']];
  return (
    <div className="mk mk-gaji">
      <div className="mk-slip">
        <div className="mk-slip-h"><strong>Slip gaji</strong><span>November 2026</span></div>
        {rows.map(([a, b]) => <div className="mk-slip-r" key={a}><span>{a}</span><span className={b.startsWith('−') ? 'neg' : ''}>Rp {b}</span></div>)}
        <div className="mk-slip-t"><span>Diterima</span><strong>Rp 5.585.000</strong></div>
      </div>
      <span className="mk-slip-pdf"><Icon n="download" />Unduh PDF</span>
    </div>
  );
}
function MockLaporan() {
  const bars = [92, 88, 95, 90, 97, 60];
  return (
    <div className="mk mk-lap">
      <div className="lap-chart" role="img" aria-label="Contoh grafik kehadiran harian">
        {bars.map((v, i) => <span key={i} style={{ height: v + '%', '--i': i }}><em>{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][i]}</em></span>)}
      </div>
      <ul className="lap-log">
        <li><b>08.02</b> HR mengubah shift Gudang</li>
        <li><b>09.40</b> Atasan menyetujui cuti</li>
        <li><b>10.15</b> Admin ekspor rekap ke Excel</li>
      </ul>
    </div>
  );
}

const FEATURES = [
  { k: 'absen', icon: 'pin', t: 'Selfie + GPS', h: 'Titip absen? Sudah nggak zaman.', d: 'Karyawan harus berfoto langsung dari kamera depan dan berdiri di dalam radius kantor. Kalau di luar radius, absen ditolak, tapi lokasinya tetap tercatat buat HR.', M: MockAbsen },
  { k: 'shift', icon: 'clock', t: 'Shift & istirahat', h: 'Jadwal ikut cara kerja timmu.', d: 'Atur jam masuk, jam pulang, batas check-in, toleransi telat, dan jam istirahat. Mau shift malam atau gudang yang mulai subuh? Bisa.', M: MockShift },
  { k: 'wa', icon: 'chat', t: 'WhatsApp otomatis', h: 'Kabar sampai sebelum ditanya.', d: 'Nomor WhatsApp kantor mengirim bukti absen, memberi tahu atasan soal pengajuan, dan mengabarkan hasilnya. Isi pesannya bebas kamu ubah.', M: MockWA },
  { k: 'req', icon: 'inbox', t: 'Cuti & izin', h: 'Izin nggak nyelip di chat lagi.', d: 'Cuti, izin, sakit, lembur, sampai koreksi absen diajukan dari aplikasi. Atasan cukup sekali klik. Coba tekan tombolnya di sebelah.', M: MockReq },
  { k: 'gaji', icon: 'money', t: 'Gaji & slip', h: 'Rekap absen langsung jadi gaji.', d: 'Lembur dan potongan telat dihitung dari data absen yang sama. Karyawan unduh slip PDF sendiri, HR nggak perlu kirim satu-satu.', M: MockGaji },
  { k: 'lap', icon: 'chart', t: 'Laporan & audit', h: 'Semua tercatat, nggak ada yang abu-abu.', d: 'Lihat kehadiran per hari, per divisi, atau per orang, lalu ekspor ke Excel. Setiap perubahan data oleh admin masuk audit log.', M: MockLaporan },
];

function Features() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setTimeout(() => setI((v) => (v + 1) % FEATURES.length), 7000);
    return () => clearTimeout(t);
  }, [i, auto]);
  useEffect(() => {
    const on = (e) => { const n = FEATURES.findIndex((f) => f.k === e.detail); if (n >= 0) { setAuto(false); setI(n); } };
    window.addEventListener('lp-feature', on);
    return () => window.removeEventListener('lp-feature', on);
  }, []);
  const pick = (n) => { setAuto(false); setI(n); };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); pick((i + 1) % FEATURES.length); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); pick((i + FEATURES.length - 1) % FEATURES.length); }
  };
  const F = FEATURES[i];
  return (
    <section className="sec sec-tint" id="fitur" aria-labelledby="fitur-h">
      <div className="wrap">
        <div className="head-split" data-reveal>
          <div><Tag n="02">Intip dalamnya</Tag><h2 id="fitur-h">Klik, lihat, <span className="soft">langsung paham.</span></h2></div>
          <p>Ini bukan gambar ilustrasi. Tombol-tombol di contoh layar ini bisa kamu coba.</p>
        </div>
        <div className="feat" data-reveal onMouseEnter={() => setAuto(false)}>
          <div className="feat-tabs" role="tablist" aria-label="Daftar fitur" onKeyDown={onKey}>
            {FEATURES.map((f, n) => (
              <button key={f.k} role="tab" id={'tab-' + f.k} aria-selected={n === i} aria-controls="feat-panel" tabIndex={n === i ? 0 : -1}
                className={'feat-tab' + (n === i ? ' on' : '')} onClick={() => pick(n)}>
                <Icon n={f.icon} />{f.t}
                {n === i && auto && <span className="ft-prog" key={i} />}
              </button>
            ))}
          </div>
          <div className="feat-panel" id="feat-panel" role="tabpanel" aria-labelledby={'tab-' + F.k} key={F.k}>
            <div className="fp-text">
              <span className="fp-count">{String(i + 1).padStart(2, '0')} / {String(FEATURES.length).padStart(2, '0')}</span>
              <h3>{F.h}</h3>
              <p>{F.d}</p>
              <a href="#demo" className="btn btn-ink" onClick={go('demo')}>Coba langsung di demo<Icon n="arrow" /></a>
            </div>
            <div className="fp-mock"><F.M /></div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =================== Simulasi =================== */
const RULE = { start: 8 * 60, tol: 15, open: 6 * 60, close: 12 * 60, radius: 100 };
function Simulator() {
  const [t, setT] = useState(8 * 60 + 7);
  const [dist, setDist] = useState(40);
  const [selfie, setSelfie] = useState(true);
  let ok = false, title, note, line;
  if (!selfie) { title = 'Ditolak'; note = 'Belum selfie. Tanpa foto dari kamera depan, tombol absen nggak bisa ditekan.'; }
  else if (dist > RULE.radius) { title = 'Ditolak'; note = `Posisinya ${km(dist)} dari kantor, padahal batasnya ${RULE.radius} m. Lokasinya tetap dicatat buat HR.`; }
  else if (t < RULE.open) { title = 'Kepagian'; note = `Check-in baru dibuka jam ${fmt(RULE.open)}. Ngopi dulu.`; }
  else if (t > RULE.close) { title = 'Sudah ditutup'; note = `Batas check-in jam ${fmt(RULE.close)}. Karyawan bisa ajukan koreksi absen.`; }
  else {
    ok = true;
    const late = t - RULE.start;
    if (late > RULE.tol) { title = `Masuk, telat ${late} menit`; line = `Terlambat ${late} menit`; note = 'Tercatat di rekap dan bisa jadi potongan gaji, sesuai aturan HR.'; }
    else { title = 'Masuk, tepat waktu'; line = 'Tepat waktu'; note = late > 0 ? `Masih aman, toleransinya ${RULE.tol} menit.` : 'Datang sebelum jam masuk. Teladan!'; }
  }
  const tone = !ok ? 'bad' : line === 'Tepat waktu' ? 'ok' : 'warn';
  const msg = ok ? render(WA_TEMPLATES.checkIn, { nama: 'Nama Karyawan', jam: fmt(t), lokasi: 'Kantor Pusat', jarak: km(dist), status: line, perusahaan: 'Perusahaan Kamu', aplikasi: 'AbsenKu' }) : null;
  const presets = [['Datang pagi', 7 * 60 + 52, 30, true], ['Telat dikit', 8 * 60 + 31, 25, true], ['Absen dari rumah', 7 * 60 + 58, 2400, true], ['Lupa selfie', 8 * 60, 20, false]];
  return (
    <section className="sec sec-dark" id="simulasi" aria-labelledby="sim-h">
      <div className="grid-bg" aria-hidden="true" />
      <div className="wrap">
        <div className="head-split" data-reveal>
          <div><Tag n="03" light>Main-main dulu</Tag><h2 id="sim-h">Coba akali absennya. <span className="lime">Kami tunggu.</span></h2></div>
          <p>Geser jam datang, jauhkan lokasinya, atau matikan selfie. Lihat sendiri apa yang dilakukan aplikasi.</p>
        </div>
        <div className="sim" data-reveal>
          <div className="sim-ctrl">
            <div className="sim-presets">
              {presets.map(([n, a, b, c]) => (
                <button key={n} type="button" className={t === a && dist === b && selfie === c ? 'on' : ''} onClick={() => { setT(a); setDist(b); setSelfie(c); }}>{n}</button>
              ))}
            </div>
            <label className="sim-field">
              <span>Jam datang <b>{fmt(t)} {tzShort()}</b></span>
              <input type="range" min={5 * 60 + 30} max={13 * 60} step="1" value={t} onChange={(e) => setT(+e.target.value)} />
              <span className="sim-scale"><i>05.30</i><i>08.00</i><i>10.30</i><i>13.00</i></span>
            </label>
            <label className="sim-field">
              <span>Jarak dari kantor <b>{km(dist)}</b></span>
              <input type="range" min="0" max="3000" step="5" value={dist} onChange={(e) => setDist(+e.target.value)} />
              <span className="sim-scale"><i>0</i><i>1 km</i><i>2 km</i><i>3 km</i></span>
            </label>
            <label className="sim-toggle">
              <input type="checkbox" checked={selfie} onChange={(e) => setSelfie(e.target.checked)} />
              <span className="tg" /><span>Selfie sudah diambil</span>
            </label>
            <p className="sim-rule">Aturan contoh: masuk 08.00 · toleransi 15 menit · check-in 06.00–12.00 · radius 100 m</p>
          </div>
          <div className="sim-out">
            <div className={'sim-result ' + tone} aria-live="polite">
              <span className="sr-ico"><Icon n={ok ? 'check' : 'x'} /></span>
              <div><strong>{title}</strong><p>{note}</p></div>
            </div>
            <div className={'sim-wa' + (msg ? '' : ' off')}>
              <span className="sim-wa-h"><WaIcon />{msg ? 'Yang diterima karyawan di WhatsApp' : 'Nggak ada pesan, absennya nggak tercatat'}</span>
              {msg && <p className="bub">{msg}<time>{fmt(t)}</time></p>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =================== Ukuran usaha =================== */
const SIZES = [
  ['Usaha kecil', '1–30 orang', 'Berhenti pakai buku absen hari ini.', 'Toko, kafe, klinik, atau kantor kecil. Pasang satu lokasi, satu dua shift, beres.',
    ['1 lokasi dengan radius', '1–2 shift + toleransi telat', 'Masuk pakai PIN, tanpa email kantor', 'Rekap bulanan siap buat gaji'], [['Lokasi', '1'], ['Shift', '1–2'], ['Login', 'PIN 6 angka']]],
  ['Menengah', '31–100 orang', 'Atasan ikut pegang kendali.', 'Sudah ada divisi dan atasan langsung? Biar mereka yang menyetujui pengajuan timnya.',
    ['Divisi, jabatan, atasan langsung', 'Atasan menyetujui cuti & lembur', 'Kabar WhatsApp ke atasan', 'Gaji dengan lembur & potongan'], [['Lokasi', '1–3'], ['Shift', '2–4'], ['Peran', '4']]],
  ['Besar & cabang', '100+ orang', 'Banyak cabang, satu layar.', 'Banyak kantor, shift malam, dan maunya data di server sendiri. Kami siapkan.',
    ['Radius berbeda tiap cabang', 'Shift malam & rotasi', 'Hak akses per peran + audit log', 'Dipasang di server perusahaan'], [['Lokasi', 'tanpa batas'], ['Shift', 'bebas'], ['Server', 'punya kamu']]],
];
function Sizes() {
  const [i, setI] = useState(0);
  const [name, sub, h, d, pts, facts] = SIZES[i];
  return (
    <section className="sec" aria-labelledby="size-h">
      <div className="wrap">
        <div className="head-split" data-reveal>
          <div><Tag n="04">Pas buat siapa?</Tag><h2 id="size-h">Dari 5 orang <span className="soft">sampai 500 orang.</span></h2></div>
          <p>Fiturnya sama. Yang beda cuma cara mengaturnya. Pilih yang paling mirip dengan kantormu.</p>
        </div>
        <div className="size" data-reveal>
          <div className="size-tabs" role="tablist" aria-label="Ukuran usaha">
            {SIZES.map(([n, s], k) => (
              <button key={n} role="tab" aria-selected={i === k} className={i === k ? 'on' : ''} onClick={() => setI(k)}><b>{n}</b><small>{s}</small></button>
            ))}
          </div>
          <div className="size-panel" role="tabpanel" key={i}>
            <div className="sz-l">
              <h3>{h}</h3>
              <p>{d}</p>
              <ul>{pts.map((x) => <li key={x}><Icon n="check" />{x}</li>)}</ul>
            </div>
            <div className="sz-r">
              {facts.map(([a, b]) => <div key={a} className="sz-fact"><span>{a}</span><strong>{b}</strong></div>)}
              <a className="btn btn-jade" href={wa(`Halo, saya mau tanya paket AbsenKu untuk ${name.toLowerCase()} (${sub}).`)} {...ext}><WaIcon />Tanya paket ini</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =================== Perbandingan =================== */
const CMP = [
  ['Ada bukti foto wajah', 0, 1, 2],
  ['Lokasi dicek pakai GPS', 0, 0, 2],
  ['Nggak perlu beli alat', 2, 0, 2],
  ['Bisa banyak cabang', 1, 1, 2],
  ['Kabar WhatsApp otomatis', 0, 0, 2],
  ['Cuti & izin online', 0, 0, 2],
  ['Rekap & slip gaji otomatis', 0, 1, 2],
];
const Mark = ({ v }) => (v === 2 ? <span className="cm yes"><Icon n="check" /><span className="sr-only">Ya</span></span>
  : v === 1 ? <span className="cm part">Sebagian</span> : <span className="cm no"><Icon n="x" /><span className="sr-only">Tidak</span></span>);
function Compare() {
  return (
    <section className="sec sec-tint" aria-labelledby="cmp-h">
      <div className="wrap cmp-grid">
        <div data-reveal>
          <Tag n="05">Jujur-jujuran</Tag>
          <h2 id="cmp-h">Kenapa nggak pakai mesin sidik jari saja?</h2>
          <p className="lead">Boleh. Tapi mesinnya harus dibeli, dipasang di tiap cabang, dan datanya tetap harus direkap manual. Ini bedanya.</p>
        </div>
        <div className="cmp-wrap" data-reveal>
          <table className="cmp">
            <thead><tr><th scope="col"><span className="sr-only">Kemampuan</span></th><th scope="col">Buku absen</th><th scope="col">Sidik jari</th><th scope="col" className="me">AbsenKu</th></tr></thead>
            <tbody>
              {CMP.map(([n, a, b, c]) => (
                <tr key={n}><th scope="row">{n}</th><td><Mark v={a} /></td><td><Mark v={b} /></td><td className="me"><Mark v={c} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* =================== Demo =================== */
function DemoAccess() {
  return (
    <section className="sec" id="demo" aria-labelledby="demo-h">
      <div className="wrap">
        <div className="head-split" data-reveal>
          <div><Tag n="06">Demo</Tag><h2 id="demo-h">Masuk sekarang. <span className="soft">Nggak pakai daftar.</span></h2></div>
          <p>Di halaman masuk, klik salah satu akun demo. Formnya terisi sendiri, tinggal tekan Masuk.</p>
        </div>
        <div className="demo-grid">
          <a className="demo-card dark" href="#/login" data-reveal>
            <span className="dc-who"><Icon n="user" />Jadi karyawan</span>
            <strong>Rasakan absen dari HP.</strong>
            <ul><li>Selfie & cek lokasi</li><li>Mulai dan selesai istirahat</li><li>Ajukan cuti, lihat slip gaji</li></ul>
            <span className="dc-go">Masuk sebagai karyawan<Icon n="arrow" /></span>
          </a>
          <a className="demo-card lime" href="#/login" data-reveal style={{ '--d': '90ms' }}>
            <span className="dc-who"><Icon n="grid" />Jadi HR & admin</span>
            <strong>Pegang semua kendalinya.</strong>
            <ul><li>Dasbor kehadiran & laporan</li><li>Atur shift, lokasi, dan gaji</li><li>Atur pesan WhatsApp</li></ul>
            <span className="dc-go">Masuk sebagai HR<Icon n="arrow" /></span>
          </a>
          <div className="demo-info" data-reveal style={{ '--d': '180ms' }} role="note">
            <span className="dn-ico"><Icon n="shield" /></span>
            <strong>Catatan kecil soal demo</strong>
            <p>Ini versi demo buat lihat-lihat fitur. Datanya contoh dan cuma tersimpan di browser kamu. Demo nggak terhubung ke server dan nggak mengirim WhatsApp sungguhan.</p>
            <p>Versi lengkapnya dipasang khusus untuk perusahaanmu.</p>
            <a className="btn btn-ink" href={WA_HELLO} {...ext}><WaIcon />Minta versi lengkap</a>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =================== Cara mulai + FAQ =================== */
const STEPS = [
  ['Ngobrol dulu', 'Ceritakan jumlah karyawan, cabang, dan shift kantormu lewat WhatsApp.'],
  ['Kami siapkan', 'Nama aplikasi, warna, lokasi kantor, shift, dan nomor WhatsApp kantor.'],
  ['HR bagi PIN', 'Tiap karyawan dapat tautan dan PIN 6 angka. Nggak ada yang perlu dipasang.'],
  ['Mulai absen', 'Data langsung masuk ke dasbor HR, siap direkap akhir bulan.'],
];
const FAQ = [
  ['Karyawan harus pasang aplikasi?', 'Nggak. AbsenKu jalan di browser HP maupun laptop. Karyawan buka tautan kantor, lalu masuk pakai PIN atau email.'],
  ['Gimana cara mencegah titip absen?', 'Setiap absen butuh selfie langsung dari kamera depan dan lokasi GPS di dalam radius kantor. Jamnya diambil dari server, bukan dari HP. Kalau akurasi GPS rendah, absennya ditandai supaya dicek admin.'],
  ['Pesan WhatsApp dikirim dari nomor siapa?', 'Dari nomor WhatsApp Business milik perusahaanmu sendiri. Kami bantu menghubungkannya ke WhatsApp Business API.'],
  ['Datanya disimpan di mana?', 'Tiap perusahaan dapat instalasi sendiri, di cloud kami atau di server perusahaan. Datamu nggak dicampur dengan pelanggan lain.'],
  ['Shift tiap karyawan bisa beda?', 'Bisa. HR bikin shift dengan jam kerja, batas check-in, toleransi telat, dan jam istirahat masing-masing, lalu memasangkannya ke karyawan.'],
  ['Kalau karyawan lupa absen pulang?', 'Karyawan mengajukan koreksi absen dari aplikasi. Setelah atasan setuju, jamnya diperbarui dan tercatat di audit log.'],
];

function Contact() {
  const [err, setErr] = useState('');
  const submit = (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(ev.currentTarget));
    try {
      api.saveLead({ ...d, contact: '' });
    } catch (e) {
      if (!/tunggu/.test(e.message)) { setErr(e.message); return; }
    }
    setErr('');
    window.open(wa(`Halo, saya ${d.name} dari ${d.company} (${d.size} karyawan). Saya ingin mencoba aplikasi absensi AbsenKu.${d.message ? '\n\nKebutuhan: ' + d.message : ''}`), '_blank', 'noopener');
  };
  return (
    <section className="sec-contact" id="kontak" aria-labelledby="kontak-h">
      <div className="wrap contact">
        <div className="contact-l" data-reveal>
          <h2 id="kontak-h">Siap bikin absensi kantormu lebih jujur?</h2>
          <p>Cerita sedikit soal kantormu. Kami siapkan demo pakai data perusahaanmu, lengkap dengan penawaran yang pas.</p>
          <div className="contact-act">
            <a className="btn btn-ink btn-lg" href={WA_HELLO} {...ext}><WaIcon />Chat via WhatsApp</a>
            <a className="btn btn-line-ink btn-lg" href="#/login">Masuk ke demo</a>
          </div>
        </div>
        <form className="contact-form" onSubmit={submit} noValidate data-reveal>
          <strong className="cf-title">Minta demo</strong>
          <label><span>Nama kamu</span><input name="name" autoComplete="name" required minLength={3} /></label>
          <label><span>Perusahaan</span><input name="company" autoComplete="organization" required /></label>
          <label><span>Jumlah karyawan</span>
            <select name="size" defaultValue="1-30"><option>1-30</option><option>31-100</option><option>101-500</option><option>500+</option></select>
          </label>
          <label><span>Kebutuhan khusus (opsional)</span><textarea name="message" rows="3" placeholder="Misalnya: 3 cabang, ada shift malam, mau server sendiri" /></label>
          {err && <p className="contact-err" role="alert">{err}</p>}
          <button className="btn btn-jade btn-lg full"><WaIcon />Kirim lewat WhatsApp</button>
          <small className="cf-note">Pesannya dibuka dulu di WhatsApp kamu sebelum terkirim.</small>
        </form>
      </div>
    </section>
  );
}

/* =================== Halaman =================== */
export default function Landing() {
  useReveal();
  const logged = !!me();
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 40);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const nav = [['modul', 'Modul'], ['fitur', 'Fitur'], ['simulasi', 'Simulasi'], ['demo', 'Demo'], ['faq', 'FAQ']];
  return (
    <div className="lp">
      <header className={'nav' + (solid ? ' solid' : '') + (menu ? ' open' : '')}>
        <div className="nav-in">
          <a href="#/" className="lp-brand" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Logo />AbsenKu</a>
          <nav className="nav-links" aria-label="Navigasi">
            {nav.map(([id, l]) => <a key={id} href={'#' + id} onClick={(e) => { setMenu(false); go(id)(e); }}>{l}</a>)}
          </nav>
          <div className="nav-cta">
            <a href="#/login" className="btn btn-line sm">{logged ? 'Buka aplikasi' : 'Masuk'}</a>
            <a href={WA_HELLO} {...ext} className="btn btn-lime sm"><WaIcon />Hubungi kami</a>
          </div>
          <button type="button" className="nav-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon n={menu ? 'x' : 'menu'} /></button>
        </div>
      </header>

      <main>
        <section className="lp-hero" aria-labelledby="hero-h">
          <div className="hero-bg" aria-hidden="true"><span className="glow g1" /><span className="glow g2" /><span className="glow g3" /><span className="hero-grid" /></div>
          <div className="wrap hero-in">
            <div className="hero-copy">
              <h1 id="hero-h">
                <span className="l1">Absen jujur.</span>
                <span className="l2">Gaji akurat.</span>
                <span className="l3"><mark>HR tenang.</mark></span>
              </h1>
              <p className="hero-sub">Karyawan cukup absen lewat ponsel dengan selfie dan GPS, tanpa mesin dan tanpa instalasi aplikasi. Atasan menerima notifikasi WhatsApp, sedangkan HR langsung mendapat rekap kehadiran hingga slip gaji.</p>
              <div className="hero-act">
                <a className="btn btn-lime btn-lg" href="#demo" onClick={go('demo')}>Coba demo gratis<Icon n="arrow" /></a>
                <a className="btn btn-line btn-lg" href={WA_HELLO} {...ext}><WaIcon />Hubungi kami</a>
              </div>
              <dl className="hero-facts">
                <div><dt>0</dt><dd>aplikasi yang<br />perlu dipasang</dd></div>
                <div><dt>6</dt><dd>angka PIN<br />buat masuk</dd></div>
                <div><dt>4</dt><dd>peran: karyawan,<br />atasan, HR, admin</dd></div>
              </dl>
            </div>
            <HeroCollage />
          </div>
        </section>

        <Ticker />

        <section className="sec sec-about" aria-labelledby="about-h">
          <div className="wrap about">
            <div data-reveal>
              <Tag n="00">Kenalan dulu</Tag>
              <h2 id="about-h">Absensi itu harusnya urusan 10 detik. Bukan drama tiap akhir bulan.</h2>
            </div>
            <div className="about-r">
              <p className="lead" data-reveal>AbsenKu adalah aplikasi absensi dan HR yang jalan di browser. Nggak perlu beli mesin, nggak perlu pasang aplikasi. Yang biasanya bikin pusing, kami bereskan:</p>
              <ul className="swap">
                {[
                  ['Teman nitip absen', 'Wajib selfie + di dalam radius kantor'],
                  ['Rekap manual tiap akhir bulan', 'Rekap dan gaji jadi sendiri'],
                  ['Izin nyelip di grup chat', 'Pengajuan online, atasan dikabari WA'],
                ].map(([a, b], k) => (
                  <li key={a} data-reveal style={{ '--d': k * 90 + 'ms' }}>
                    <s>{a}</s><Icon n="arrow" /><strong>{b}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <Bento />
        <Features />
        <Simulator />
        <Sizes />
        <Compare />
        <DemoAccess />

        <section className="sec sec-tint" id="cara" aria-labelledby="cara-h">
          <div className="wrap">
            <div className="head-split" data-reveal>
              <div><Tag n="07">Cara mulai</Tag><h2 id="cara-h">Dari chat pertama <span className="soft">sampai absen pertama.</span></h2></div>
              <p>Kami yang menyiapkan. Kamu cukup kasih tahu cara kerja kantormu.</p>
            </div>
            <ol className="lp-steps">
              {STEPS.map(([t, d], k) => (
                <li key={t} data-reveal style={{ '--d': k * 90 + 'ms' }}>
                  <span className="st-n">{String(k + 1).padStart(2, '0')}</span>
                  <strong>{t}</strong>
                  <p>{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sec" id="faq" aria-labelledby="faq-h">
          <div className="wrap faq">
            <div className="faq-l" data-reveal>
              <Tag n="08">Tanya-tanya</Tag>
              <h2 id="faq-h">Yang biasanya ditanyakan HR.</h2>
              <p className="lead">Pertanyaanmu nggak ada di sini?</p>
              <a className="btn btn-jade" href={WA_HELLO} {...ext}><WaIcon />Tanya langsung</a>
            </div>
            <div className="faq-list" data-reveal>
              {FAQ.map(([q, a], k) => (
                <details key={q} open={k === 0}>
                  <summary>{q}<span className="chev" aria-hidden="true"><Icon n="plus" /></span></summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <Contact />
      </main>

      <footer className="foot">
        <div className="wrap">
          <div className="foot-top">
            <div className="foot-brand">
              <span className="lp-brand"><Logo />AbsenKu</span>
              <p>Absensi dan HR berbasis web untuk kantor di Indonesia. Dibuat supaya HR bisa pulang tepat waktu juga.</p>
            </div>
            <nav aria-label="Produk"><h3>Produk</h3>
              {[['modul', 'Semua modul'], ['fitur', 'Tampilan fitur'], ['simulasi', 'Simulasi absen'], ['cara', 'Cara mulai']].map(([id, l]) => <a key={id} href={'#' + id} onClick={go(id)}>{l}</a>)}
            </nav>
            <nav aria-label="Coba"><h3>Coba</h3>
              <a href="#demo" onClick={go('demo')}>Tentang demo</a>
              <a href="#/login">Masuk ke demo</a>
              <a href="#faq" onClick={go('faq')}>FAQ</a>
            </nav>
            <nav aria-label="Kontak"><h3>Kontak</h3>
              <a href={WA_HELLO} {...ext} className="foot-wa"><WaIcon />Hubungi kami</a>
              <a href="#kontak" onClick={go('kontak')}>Minta demo</a>
            </nav>
          </div>
          <div className="foot-word" aria-hidden="true">AbsenKu</div>
          <div className="foot-b"><span>© {new Date().getFullYear()} AbsenKu</span></div>
        </div>
      </footer>
    </div>
  );
}
