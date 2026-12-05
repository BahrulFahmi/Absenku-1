import { useEffect, useRef, useState } from 'react';
import { store } from '../lib/store.js';
import * as api from '../lib/api.js';
import { SHOW_DEMO_ACCOUNTS, SHOW_LANDING } from '../config.js';
import { FormError, Icon, useSubmit, BrandMark } from '../components/ui.jsx';
import { deviceInfo } from '../lib/device.js';

const DEMO = [
  ['Karyawan', 'budi@nusantara.co.id', 'budi1234', '111111'],
  ['Atasan', 'rudi@nusantara.co.id', 'rudi1234', '222222'],
  ['Admin HR', 'rina@nusantara.co.id', 'admin1234', '333333'],
  ['Super Admin', 'super@nusantara.co.id', 'super1234', '444444'],
];

// Enam kotak PIN. Nilai disimpan di satu <input name="pin"> tersembunyi agar form tetap sederhana.
function PinBoxes({ value, onChange, onComplete }) {
  const refs = useRef([]);
  const digits = value.padEnd(6, ' ').slice(0, 6).split('');
  const set = (i, ch) => {
    const arr = value.split('');
    arr[i] = ch;
    const next = arr.join('').replace(/\s/g, '').slice(0, 6);
    onChange(next);
    return next;
  };
  const onKey = (i, ev) => {
    if (ev.key === 'Backspace') {
      ev.preventDefault();
      if (value[i]) set(i, '');
      else if (i > 0) { onChange(value.slice(0, i - 1)); refs.current[i - 1]?.focus(); }
    } else if (ev.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    else if (ev.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
  };
  const onInput = (i, ev) => {
    const raw = ev.target.value.replace(/\D/g, '');
    if (!raw) return;
    if (raw.length > 1) { // tempel / isi otomatis
      const next = (value.slice(0, i) + raw).slice(0, 6);
      onChange(next);
      refs.current[Math.min(next.length, 5)]?.focus();
      if (next.length === 6) onComplete(next);
      return;
    }
    const next = (value.slice(0, i) + raw[0] + value.slice(i + 1)).slice(0, 6);
    onChange(next);
    if (i < 5) refs.current[i + 1]?.focus();
    if (next.length === 6) onComplete(next);
  };
  return (
    <div className="pin-boxes" role="group" aria-label="PIN 6 angka">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          className={'pin-box' + (d.trim() ? ' filled' : '')}
          type="password"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          value={d.trim()}
          aria-label={`Angka ke-${i + 1}`}
          onKeyDown={(ev) => onKey(i, ev)}
          onChange={(ev) => onInput(i, ev)}
          onFocus={(ev) => ev.target.select()}
        />
      ))}
    </div>
  );
}

export default function Login() {
  const S = store.db.settings;
  const [dev] = useState(() => deviceInfo());
  const formRef = useRef(null);
  const [method, setMethod] = useState('pin');
  const [pin, setPin] = useState('');
  const { onSubmit, error, setError } = useSubmit((d) => api.login(d.id, method === 'pin' ? pin : d.password, method));
  const switchTo = (m) => { setMethod(m); setError(''); setPin(''); };
  useEffect(() => { (formRef.current?.id || formRef.current?.querySelector('.pin-box'))?.focus(); }, [method]);
  const submitNow = () => formRef.current?.requestSubmit();
  const fill = (acc) => {
    const f = formRef.current;
    if (f.id) f.id.value = acc[1];
    if (method === 'pin') setPin(acc[3]); else f.password.value = acc[2];
    setError('');
  };
  return (
    <div className="login-wrap">
      <main className="login-card">
        <div className="login-brand">
          <BrandMark />
          <strong>{S.appName}</strong>
          {SHOW_LANDING && <a href="#/" className="login-back">Beranda</a>}
        </div>
        <h1 className="login-title">{method === 'pin' ? 'Masukkan PIN Anda' : 'Masuk dengan email'}</h1>
        <p className="login-sub">{method === 'pin' ? 'PIN 6 angka dari HR. Tidak perlu email atau ID karyawan.' : 'Gunakan email kantor dan kata sandi Anda.'}</p>
        {SHOW_DEMO_ACCOUNTS && (
          <div className="demo-note" role="note">
            <Icon n="shield" />
            <span><b>Versi demo.</b> Hanya untuk melihat fitur karyawan dan HR. Data contoh, tersimpan di browser ini saja, dan tidak untuk dipakai operasional. Pilih akun demo di bawah.</span>
          </div>
        )}

        <form ref={formRef} onSubmit={onSubmit} noValidate className="login-form" key={method}>
          {method === 'password' && (
            <label className="field"><span>Email</span>
              <input name="id" type="email" autoComplete="username" autoCapitalize="none" spellCheck="false" placeholder="nama@perusahaan.co.id" />
            </label>
          )}
          {method === 'pin' ? (
            <div className="field"><span>PIN</span>
              <PinBoxes value={pin} onChange={(v) => { setPin(v); setError(''); }} onComplete={() => setTimeout(submitNow, 60)} />
            </div>
          ) : (
            <label className="field"><span>Kata sandi</span><input name="password" type="password" autoComplete="current-password" /></label>
          )}
          <FormError msg={error} />
          <button className="btn btn-primary btn-block btn-lg">Masuk</button>
          <p className="login-device"><Icon n="shield" /><span>Masuk dari <b>{dev.label}</b>. Perangkat dicatat dan dapat dilihat admin untuk mencegah titip akun.</span></p>
        </form>

        <div className="login-alt">
          {method === 'pin' ? (
            <button type="button" className="link-btn" onClick={() => switchTo('password')}>Mau pakai email dan kata sandi?</button>
          ) : (
            <button type="button" className="link-btn" onClick={() => switchTo('pin')}><Icon n="back" />Kembali ke login PIN</button>
          )}
          {method === 'pin' && <p className="hint">Belum punya PIN atau lupa? Minta HR membuatkan PIN baru.</p>}
        </div>

        {SHOW_DEMO_ACCOUNTS && (
          <details className="demo-box" open>
            <summary>Akun demo: klik untuk mengisi otomatis</summary>
            {DEMO.map((acc) => (
              <button key={acc[1]} type="button" className="demo-acc" onClick={() => fill(acc)}>
                <span>{acc[0]}</span><span className="muted">{acc[1].split('@')[0]} · {method === 'pin' ? acc[3] : acc[2]}</span>
              </button>
            ))}
          </details>
        )}
      </main>
    </div>
  );
}
