// Otomasi WhatsApp: koneksi penyedia (Watzap / Fonnte), nomor perusahaan, template pesan, dan kotak keluar.
// Kunci penyedia disimpan di server (wa_secret_set) dan tidak pernah dikirim kembali ke browser.
import { useState } from 'react';
import * as api from '../../lib/api.js';
import { dTime } from '../../lib/utils.js';
import { WA_EVENTS, WA_VARS, WA_TEMPLATES, render, waLink, displayPhone } from '../../lib/wa.js';
import { Empty, FormError, Icon, useStore, useSubmit, useUI } from '../../components/ui.jsx';

const SAMPLE = {
  nama: 'Nama Karyawan', atasan: 'Nama Atasan', jam: '08:04', lokasi: 'Kantor', jarak: '18 m', status: 'Tepat waktu',
  durasi: '8j 02mnt', perusahaan: 'Nama Perusahaan', aplikasi: 'AbsenKu', jenis: 'Cuti', tanggal: '12 Des 2026', alasan: 'Acara keluarga', catatan: '\nCatatan: Selamat berlibur.',
};
// Contoh isi per jenis pesan, agar pratinjau masuk akal (jam pulang, status keputusan).
const SAMPLE_BY = {
  checkOut: { jam: '17:06' },
  requestDecision: { status: 'disetujui' },
};
const PROVIDERS = [
  ['watzap', 'Watzap', 'API key + number key'],
  ['fonnte', 'Fonnte', 'Cukup satu token'],
];
const STEPS = {
  watzap: ['Masuk ke dashboard <b>Watzap.id</b>, lalu pindai QR dengan WhatsApp nomor perusahaan.', 'Salin <b>API key</b> dan <b>number key</b> nomor tersebut.'],
  fonnte: ['Masuk ke dashboard <b>Fonnte</b>, tambah device, lalu pindai QR dengan WhatsApp nomor perusahaan.', 'Di menu <b>Device</b>, salin <b>token</b> device tersebut.'],
};
const STATUS_CLASS = { Terkirim: 'ok', 'Terkirim manual': 'ok', Simulasi: 'neutral', Mengirim: 'info', Gagal: 'bad', 'Nomor kosong': 'warn' };

function Bubble({ text, meta }) {
  return (
    <div className="wa-bubble">
      <div className="wa-text">{text}</div>
      {meta && <div className="wa-meta">{meta}</div>}
    </div>
  );
}

function TemplateField({ k, label, to, value, onChange }) {
  const { toast } = useUI();
  return (
    <div className="tpl">
      <div className="tpl-head">
        <label className="check"><input type="checkbox" name="events" value={k} defaultChecked={value.on} /> <strong>{label}</strong></label>
        <span className="muted small">ke {to}</span>
      </div>
      <div className="tpl-body">
        <textarea name={'tpl_' + k} rows="5" value={value.text} onChange={(ev) => onChange(ev.target.value)} aria-label={`Template ${label}`} />
        <div className="wa-screen" aria-label="Pratinjau pesan"><Bubble text={render(value.text, { ...SAMPLE, ...SAMPLE_BY[k] })} meta={SAMPLE_BY[k]?.jam || '08:04'} /></div>
      </div>
      {value.text !== WA_TEMPLATES[k] && (
        <button type="button" className="link-btn small" onClick={() => { onChange(WA_TEMPLATES[k]); toast('Template awal dipulihkan. Klik Simpan untuk menerapkan.'); }}>Pulihkan template awal</button>
      )}
    </div>
  );
}

export default function WhatsApp() {
  const db = useStore();
  const W = db.settings.wa;
  const { toast, confirm } = useUI();
  const [tpl, setTpl] = useState(() => Object.fromEntries(WA_EVENTS.map(([k]) => [k, W.templates[k]])));
  const [filter, setFilter] = useState('');
  const form = useSubmit((d, fd) => { api.saveWASettings(d, fd); toast('Pengaturan WhatsApp disimpan.'); });
  const test = useSubmit(async (d) => { await api.testWA(d.phone); toast('Pesan uji terkirim. Cek WhatsApp di nomor tujuan.'); });
  const [prov, setProv] = useState(W.provider || 'watzap');
  const provName = api.WA_PROVIDERS[W.provider] || 'WhatsApp';
  const link = useSubmit(async (d, fd, f) => { await api.connectWA(prov, d.api_key, d.number_key); f.reset(); toast(`${api.WA_PROVIDERS[prov]} terhubung.`); });
  const outbox = (db.waOutbox || []).filter((m) => !filter || m.event === filter);
  const counts = (db.waOutbox || []).reduce((a, m) => { a[m.status] = (a[m.status] || 0) + 1; return a; }, {});
  const act = (fn, ok) => { try { fn(); if (ok) toast(ok); } catch (e) { toast(e.message, 'bad'); } };
  const label = Object.fromEntries(WA_EVENTS.map(([k, l]) => [k, l]));

  return (
    <>
      <section className={'wa-status ' + (W.enabled ? (W.connected ? 'live' : 'sim') : 'off')}>
        <div>
          <h2>{!W.enabled ? 'Notifikasi WhatsApp nonaktif' : W.connected ? `Terhubung ke ${provName}` : 'Mode simulasi'}</h2>
          <p>
            {!W.enabled ? 'Aktifkan di bawah agar karyawan dan atasan menerima pesan otomatis.'
              : W.connected ? `Pesan dikirim otomatis${W.sender ? ' dari ' + displayPhone(W.sender) : ''} lewat ${provName}.`
                : 'Pesan dicatat di kotak keluar, tetapi belum terkirim. Hubungkan Watzap atau Fonnte agar terkirim otomatis, atau kirim manual lewat tombol "Buka di WhatsApp".'}
          </p>
        </div>
        <dl className="wa-counts">
          <div><dt>Terkirim</dt><dd>{(counts.Terkirim || 0) + (counts['Terkirim manual'] || 0)}</dd></div>
          <div><dt>Simulasi</dt><dd>{counts.Simulasi || 0}</dd></div>
          <div><dt>Gagal</dt><dd>{(counts.Gagal || 0) + (counts['Nomor kosong'] || 0)}</dd></div>
        </dl>
      </section>

      <div className="cols cols-wa">
        <section className="card">
          <div className="card-head"><h2>Pengaturan pengiriman</h2></div>
          <form onSubmit={form.onSubmit} noValidate>
            <label className="switch-row">
              <span><strong>Kirim notifikasi WhatsApp</strong><small>Pesan dikirim dari nomor perusahaan ke nomor HP di data karyawan.</small></span>
              <input type="checkbox" className="switch" name="enabled" defaultChecked={W.enabled} />
            </label>
            <label className="field"><span>Nomor WhatsApp perusahaan (untuk tampilan)</span><input name="sender" defaultValue={W.sender ? displayPhone(W.sender) : ''} placeholder="0812-3456-7890" inputMode="tel" /></label>
            <p className="hint">Hanya label. Isi nomor yang sama dengan nomor yang dipindai di Watzap/Fonnte. Pengiriman selalu memakai nomor yang terhubung di sana.</p>

            <h3 className="form-sec">Kapan pesan dikirim</h3>
            {WA_EVENTS.map(([k, l, to]) => (
              <TemplateField key={k} k={k} label={l} to={to} value={{ on: W.events[k], text: tpl[k] }} onChange={(t) => setTpl({ ...tpl, [k]: t })} />
            ))}
            <p className="hint">Kata dalam kurung kurawal diganti otomatis: {WA_VARS.map((v) => `{${v}}`).join(' ')}</p>
            <FormError msg={form.error} />
            <div className="form-actions"><button className="btn btn-primary">Simpan pengaturan</button></div>
          </form>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h2>Hubungkan WhatsApp</h2>
              <span className={'badge ' + (W.connected ? 'ok' : 'neutral')}>{W.connected ? `Terhubung · ${provName}` : 'Belum terhubung'}</span>
            </div>
            {W.connected && (
              <p className="hint">Kunci ••••{W.keyHint} ({provName}) tersimpan di server dan tidak ditampilkan lagi. Untuk mengganti penyedia atau nomor, isi kunci baru di bawah lalu simpan.</p>
            )}
            <div className="seg seg-2" role="radiogroup" aria-label="Penyedia WhatsApp">
              {PROVIDERS.map(([k, t, sub]) => (
                <button key={k} type="button" role="radio" aria-checked={prov === k} className={'seg-opt' + (prov === k ? ' on' : '')} onClick={() => { setProv(k); link.setError(''); }}>
                  <strong>{t}</strong><small>{sub}</small>
                </button>
              ))}
            </div>
            <ol className="wa-steps">
              {STEPS[prov].map((h, i) => <li key={i} dangerouslySetInnerHTML={{ __html: h }} />)}
              <li>Tempel di bawah, lalu klik <b>Simpan &amp; periksa</b>.</li>
            </ol>
            <form key={prov} onSubmit={link.onSubmit} noValidate>
              <label className="field"><span>{prov === 'fonnte' ? 'Token' : 'API key'}</span><input name="api_key" type="password" autoComplete="off" spellCheck="false" placeholder={prov === 'fonnte' ? 'Token device dari Fonnte' : 'API key dari Watzap'} /></label>
              {prov === 'watzap' && <label className="field"><span>Number key</span><input name="number_key" type="password" autoComplete="off" spellCheck="false" placeholder="Number key dari Watzap" /></label>}
              <FormError msg={link.error} />
              <div className="form-actions">
                {W.connected && <button type="button" className="btn btn-ghost" onClick={() => confirm(`Putuskan ${provName}?`, 'Kunci dihapus dari server. Pesan berikutnya hanya tercatat sebagai simulasi sampai WhatsApp dihubungkan lagi.', 'Putuskan', async () => { await api.disconnectWA(); toast(`${provName} diputuskan.`); }, true)}>Putuskan</button>}
                <button className="btn btn-primary">Simpan &amp; periksa</button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-head"><h2>Kirim pesan uji</h2></div>
            <form onSubmit={test.onSubmit} noValidate className="row gap" style={{ alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: 1, margin: 0 }}><span>Nomor tujuan</span><input name="phone" placeholder="0812-3456-7890" inputMode="tel" /></label>
              <button className="btn" disabled={!W.connected}><Icon n="send" />Kirim uji</button>
            </form>
            {!W.connected && <p className="hint">Hubungkan Watzap atau Fonnte dulu untuk mengirim pesan uji.</p>}
            <FormError msg={test.error} />
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Kotak keluar</h2>
              <div className="row gap">
                <select value={filter} onChange={(ev) => setFilter(ev.target.value)} aria-label="Filter kejadian">
                  <option value="">Semua kejadian</option>
                  {WA_EVENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                {(db.waOutbox || []).length > 0 && <button className="btn btn-sm btn-ghost" onClick={() => confirm('Kosongkan kotak keluar?', 'Riwayat pesan WhatsApp akan dihapus dari aplikasi. Pesan yang sudah terkirim tetap ada di WhatsApp penerima.', 'Kosongkan', () => api.clearWAOutbox(), true)}>Kosongkan</button>}
              </div>
            </div>
            {outbox.length ? (
              <ul className="outbox">
                {outbox.slice(0, 60).map((m) => (
                  <li key={m.id}>
                    <div className="outbox-head">
                      <span><strong>{m.toName}</strong> <span className="muted">{displayPhone(m.to)}</span></span>
                      <span className={'badge ' + (STATUS_CLASS[m.status] || 'neutral')}>{m.status}</span>
                    </div>
                    <div className="muted small">{label[m.event] || 'Pesan uji'} · {dTime(m.at)}{m.error ? ` · ${m.error}` : ''}</div>
                    <Bubble text={m.text} />
                    {m.to && !['Terkirim', 'Terkirim manual'].includes(m.status) && (
                      <div className="row gap">
                        <a className="btn btn-sm" href={waLink(m.to, m.text)} target="_blank" rel="noopener noreferrer"><Icon n="chat" />Buka di WhatsApp</a>
                        <button className="btn btn-sm btn-ghost" onClick={() => act(() => api.markWASent(m.id), 'Ditandai terkirim.')}>Tandai terkirim</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : <Empty title="Belum ada pesan." sub="Pesan muncul di sini saat karyawan absen atau membuat pengajuan." />}
          </section>
        </div>
      </div>
    </>
  );
}
