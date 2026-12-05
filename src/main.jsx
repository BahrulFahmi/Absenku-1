import React from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { initStore } from './lib/api.js';
import { loadDeviceModel } from './lib/device.js';
import { UIProvider } from './components/ui.jsx';
import App from './App.jsx';

loadDeviceModel();

// Seluler: tabel tampil sebagai kartu (lihat styles.css). Label tiap sel diambil dari <th> kolomnya.
function labelTables() {
  document.querySelectorAll('table.t:not(.perm-t)').forEach((t) => {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => [...tr.children].forEach((td, i) => {
      const l = heads[i] || '';
      if (td.getAttribute('data-label') !== l) td.setAttribute('data-label', l);
    }));
  });
}
let raf = 0;
new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; labelTables(); }); })
  .observe(document.getElementById('root'), { childList: true, subtree: true });

const root = createRoot(document.getElementById('root'));
root.render(<div className="boot">Memuat…</div>);
initStore()
  .catch(() => { /* tetap tampilkan halaman login */ })
  .finally(() => root.render(
    <React.StrictMode>
      <UIProvider>
        <App />
      </UIProvider>
    </React.StrictMode>,
  ));
