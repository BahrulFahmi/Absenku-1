import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { store, subscribe } from '../lib/store.js';
import { BADGE } from '../lib/domain.js';
import { hms } from '../lib/utils.js';
import { fileUrl } from '../lib/sync.js';

/** Render ulang komponen setiap kali data mock-server berubah. */
export function useStore() {
  useSyncExternalStore(subscribe, () => store.version);
  return store.db;
}

/* ---------- Ikon (stroke, 24x24) ---------- */
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2.4.6 4 2.4 4 5.2"/>',
  org: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-2h12v2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  inbox: '<path d="M4 4h16v16H4z"/><path d="M4 14h5l1 2h4l1-2h5"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  mega: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z"/><path d="M9 10.5h6M9 13.5h4"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7"/>',
};
export function Icon({ n, className = '' }) {
  return (
    <svg className={'ico ' + className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] || '' }} />
  );
}

// Logo AbsenKu: muka jam dengan jarum berbentuk centang (sama dengan halaman depan).
export const BrandMark = ({ sm }) => (
  <span className={'logo' + (sm ? ' sm' : '')} aria-hidden="true">
    <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M10.5 16.5l3.8 3.8 7.4-8.2" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);

export const Badge = ({ s }) => <span className={'badge ' + (BADGE[s] || 'neutral')}>{s}</span>;

export function Empty({ title, sub }) {
  return (
    <div className="empty">
      <Icon n="inbox" />
      <p>{title}</p>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function FormError({ msg }) {
  return msg ? <div className="form-error show" role="alert">{msg}</div> : null;
}

/** Submit form tak terkontrol: kumpulkan FormData, jalankan fn (boleh async), tampilkan error validasi.
 *  Selama fn async berjalan, tombol submit dinonaktifkan agar tidak terkirim dua kali. */
export function useSubmit(fn) {
  const [error, setError] = useState('');
  const busy = useRef(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    setError('');
    const form = e.currentTarget;
    const fd = new FormData(form);
    const d = Object.fromEntries(fd);
    const sub = e.nativeEvent.submitter;
    if (sub && sub.name) d[sub.name] = sub.value;
    const btns = [...form.querySelectorAll('button')];
    busy.current = true;
    btns.forEach((b) => { b.dataset.wasDisabled = b.disabled ? '1' : ''; b.disabled = true; });
    try { await fn(d, fd, form); } catch (err) { setError(err.message); } finally {
      busy.current = false;
      btns.forEach((b) => { if (!b.dataset.wasDisabled) b.disabled = false; });
    }
  };
  return { onSubmit, error, setError };
}

/** Gambar dari Storage privat ("sb:bucket/path") lewat URL sementara; data: / http tampil langsung. */
export function StoredImg({ src, ...rest }) {
  const direct = !src || /^(data:|https?:|blob:)/.test(src);
  const [url, setUrl] = useState(direct ? src : null);
  useEffect(() => {
    if (direct) { setUrl(src); return undefined; }
    let live = true;
    fileUrl(src).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [src, direct]);
  if (!url) return <span className={'img-wait ' + (rest.className || '')} aria-label={rest.alt} />;
  return <img src={url} {...rest} />;
}

/** Tautan unduh berkas privat (lampiran pengajuan). */
export function FileLink({ path, children }) {
  const go = async (ev) => {
    ev.preventDefault();
    const u = await fileUrl(path);
    if (u) window.open(u, '_blank', 'noopener');
  };
  return <a href="#" onClick={go}>{children}</a>;
}

export function Clock({ className }) {
  const [t, setT] = useState(hms());
  useEffect(() => { const i = setInterval(() => setT(hms()), 1000); return () => clearInterval(i); }, []);
  return <span className={className}>{t}</span>;
}

export function Pager({ page, total, per, onPage }) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (total <= per) return null;
  return (
    <div className="pager">
      <span className="muted small">{(page - 1) * per + 1}–{Math.min(page * per, total)} dari {total}</span>
      <div className="row gap">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Sebelumnya</button>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Berikutnya</button>
      </div>
    </div>
  );
}

/* ---------- Modal, toast, konfirmasi ---------- */
const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

function ConfirmBody({ msg, yes, fn, danger }) {
  const { close, toast } = useUI();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await fn();
      if (r !== 'keep') close(); /* 'keep' = fn membuka modal lain */
    } catch (e) { toast(e.message, 'bad'); setBusy(false); }
  };
  return (
    <>
      <div className="confirm-msg">{msg}</div>
      <div className="form-actions">
        <button className="btn" onClick={close} disabled={busy}>Batal</button>
        <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={busy} onClick={run}>{busy ? 'Memproses…' : yes}</button>
      </div>
    </>
  );
}

export function UIProvider({ children }) {
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const boxRef = useRef(null);
  const close = useCallback(() => setModal(null), []);
  const open = useCallback((title, content, opts = {}) => setModal({ title, content, key: Date.now(), ...opts }), []);
  const toast = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  const confirm = useCallback((title, msg, yes, fn, danger = false) => open(title, <ConfirmBody msg={msg} yes={yes} fn={fn} danger={danger} />, { center: true }), [open]);

  useEffect(() => {
    if (!modal) return undefined;
    const prev = document.activeElement;
    const f = boxRef.current?.querySelector('input:not([type=hidden]):not([readonly]),select,textarea,button.btn');
    f?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [modal?.key, close]);

  return (
    <UICtx.Provider value={{ open, close, toast, confirm }}>
      {children}
      {modal && (
        <div className={'modal-back' + (modal.center ? ' center' : '')} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div ref={boxRef} className={'modal' + (modal.wide ? ' wide' : '') + (modal.paper ? ' paper' : '') + (modal.center ? ' confirm' : '')} role="dialog" aria-modal="true" aria-label={modal.title}>
            <div className="modal-head">
              <h3>{modal.title}</h3>
              <button className="icon-btn" onClick={close} aria-label="Tutup"><Icon n="x" /></button>
            </div>
            <div className="modal-body">{modal.content}</div>
          </div>
        </div>
      )}
      <div id="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={'toast ' + t.kind} role="status">{t.msg}</div>)}
      </div>
    </UICtx.Provider>
  );
}
