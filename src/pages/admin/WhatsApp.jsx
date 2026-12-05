// Otomasi WhatsApp: pengaturan nomor perusahaan, template pesan, dan kotak keluar.
import { useState } from 'react';
import * as api from '../../lib/api.js';
import { dTime } from '../../lib/utils.js';
import { WA_EVENTS, WA_VARS, WA_TEMPLATES, render, waLink, displayPhone } from '../../lib/wa.js';
import { Empty, FormError, Icon, useStore, useSubmit, useUI } from '../../components/ui.jsx';

const SAMPLE = {
  nama: 'Nama Karyawan', atasan: 'Nama Atasan', jam: '08:04', lokasi: 'Kantor', jarak: '18 m', status: 'Tepat waktu',
  durasi: '8j 02m', perusahaan: 'Nama Perusahaan', aplikasi: 'AbsenKu', jenis: 'Cuti', tanggal: '12 Des 2026', alasan: 'Acara keluarga', catatan: '\nCatatan: Selamat berlibur.',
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
        <div className="wa-screen" aria-label="Pratinjau pesan"><Bubble text={render(value.text, SAMPLE)} meta="08:04" /></div>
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
  const test = useSubmit((d) => { const m = api.testWA(d.phone); toast(m?.status === 'Mengirim' ? 'Pesan uji dikirim ke server.' : 'Pesan uji masuk kotak keluar (simulasi).'); });
  const outbox = (db.waOutbox || []).filter((m) => !filter || m.event === filter);
  const counts = (db.waOutbox || []).reduce((a, m) => { a[m.status] = (a[m.status] || 0) + 1; return a; }, {});
  const act = (fn, ok) => { try { fn(); if (ok) toast(ok); } catch (e) { toast(e.message, 'bad'); } };
  const label = Object.fromEntries(WA_EVENTS.map(([k, l]) => [k, l]));

  return (
    <>
      <section className={'wa-status ' + (W.enabled ? (W.endpoint ? 'live' : 'sim') : 'off')}>
        <div>
          <h2>{!W.enabled ? 'Notifikasi WhatsApp nonaktif' : W.endpoint ? 'Terhubung ke server WhatsApp' : 'Mode simulasi'}</h2>
          <p>
            {!W.enabled ? 'Aktifkan di bawah agar karyawan dan atasan menerima pesan otomatis.'
              : W.endpoint ? `Pesan dikirim dari ${displayPhone(W.sender)} melalui ${W.endpoint}.`
                : 'Pesan dibuat dan dicatat di kotak keluar, tetapi belum terkirim. Hubungkan server WhatsApp Business API untuk pengiriman otomatis, atau kirim manual lewat tombol "Buka di WhatsApp".'}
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
            <div className="grid2">
              <label className="field"><span>Nomor WhatsApp perusahaan</span><input name="sender" defaultValue={W.sender ? displayPhone(W.sender) : ''} placeholder="0812-3456-7890" inputMode="tel" /></label>
              <label className="field"><span>Alamat server WhatsApp (opsional)</span><input name="endpoint" defaultValue={W.endpoint} placeholder="https://wa.perusahaan.co.id/send" /></label>
            </div>
            <p className="hint">Server menyimpan token WhatsApp Business API dan meneruskan pesan. Contoh server ada di <code>server/wa-gateway.mjs</code>. Kosongkan untuk mode simulasi.</p>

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
            <div className="card-head"><h2>Kirim pesan uji</h2></div>
            <form onSubmit={test.onSubmit} noValidate className="row gap" style={{ alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: 1, margin: 0 }}><span>Nomor tujuan</span><input name="phone" placeholder="0812-3456-7890" inputMode="tel" /></label>
              <button className="btn"><Icon n="send" />Kirim uji</button>
            </form>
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
