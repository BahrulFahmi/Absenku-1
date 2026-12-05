// Kamera depan untuk selfie absensi. Foto diberi cap waktu + nama, dikompres ke JPEG kecil.
import { useEffect, useRef, useState } from 'react';
import { hms, dLong, TZ, initials } from '../lib/utils.js';
import { Icon } from './ui.jsx';
import { getCamera } from '../lib/perm.js';

const W = 300, H = 400; // potret 3:4, ±20–30 KB

function stamp(ctx, name, label) {
  const t = `${dLong()} · ${hms()} ${TZ.split('/')[1]}`;
  ctx.fillStyle = 'rgba(31,42,28,.75)';
  ctx.fillRect(0, H - 52, W, 52);
  ctx.fillStyle = '#fff';
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillText(`${label} · ${name}`.slice(0, 40), 10, H - 31);
  ctx.font = '11px Inter, system-ui, sans-serif';
  ctx.fillText(t, 10, H - 13);
}

export function simulatedSelfie(name, label) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#e1eadb'); g.addColorStop(1, '#b9c7ae');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#6d8a5f';
  ctx.beginPath(); ctx.arc(W / 2, 150, 62, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(W / 2, 330, 110, 90, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 40px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(initials(name), W / 2, 164);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '600 11px Inter, system-ui, sans-serif';
  ctx.fillText('FOTO SIMULASI (MODE DEMO)', 10, 20);
  stamp(ctx, name, label);
  return { data: c.toDataURL('image/jpeg', 0.7), simulated: true };
}

export function SelfieCamera({ name, label, demo, onCapture, onCancel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);

  // Aliran kamera dipakai ulang (lib/perm.js) agar izin tidak diminta tiap kali; dilepas oleh halaman Absen.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await getCamera();
        if (cancelled) return;
        streamRef.current = s;
        videoRef.current.srcObject = s;
        await videoRef.current.play().catch(() => {});
        setReady(true);
      } catch (e) {
        setErr(e.name === 'NotSupportedError' ? 'Browser ini tidak mendukung akses kamera. Gunakan Chrome/Safari terbaru melalui HTTPS.'
          : e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan izin kamera untuk situs ini di pengaturan browser, lalu coba lagi.'
            : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'Kamera depan tidak ditemukan di perangkat ini.'
              : `Kamera tidak dapat dibuka (${e.name}).`);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const snap = () => {
    const v = videoRef.current;
    const vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh) return;
    // potong bagian tengah agar rasio 3:4 potret
    const target = W / H;
    let sw = vw, sh = vh;
    if (vw / vh > target) sw = vh * target; else sh = vw / target;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1); // cermin seperti tampilan kamera depan
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
    ctx.restore();
    stamp(ctx, name, label);
    onCapture({ data: c.toDataURL('image/jpeg', 0.7), simulated: false });
  };

  return (
    <div className="selfie">
      <div className="selfie-frame">
        <video ref={videoRef} playsInline muted autoPlay className={ready ? '' : 'hidden-video'} />
        {!ready && !err && <div className="selfie-msg">Membuka kamera depan…</div>}
        {err && <div className="selfie-msg bad">{err}</div>}
        {ready && <div className="selfie-guide" aria-hidden="true" />}
      </div>
      <p className="hint center">Posisikan wajah di dalam bingkai, pastikan cahaya cukup.</p>
      <div className="form-actions" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn" onClick={onCancel}>Batal</button>
        {err && demo && <button type="button" className="btn" onClick={() => onCapture(simulatedSelfie(name, label))}>Pakai foto simulasi (demo)</button>}
        <button type="button" className="btn btn-primary" onClick={snap} disabled={!ready}><Icon n="user" />Ambil foto</button>
      </div>
    </div>
  );
}
