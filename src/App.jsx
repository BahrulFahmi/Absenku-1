import { useEffect } from 'react';
import { store } from './lib/store.js';
import * as api from './lib/api.js';
import { me, can, portalOk, adminHome } from './lib/rbac.js';
import { SHOW_LANDING } from './config.js';
import { applyTheme } from './lib/theme.js';
import { useStore, useUI } from './components/ui.jsx';
import { useRoute, go, Redirect } from './components/router.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import EmployeeApp from './pages/employee/EmployeeApp.jsx';
import AdminApp from './pages/admin/AdminApp.jsx';

export default function App() {
  const db = useStore();
  const route = useRoute();
  const { close, toast } = useUI();

  useEffect(() => { applyTheme(db.settings.theme); }, [db.settings.theme]);

  // Tutup modal & kembali ke atas saat pindah halaman.
  useEffect(() => { close(); window.scrollTo(0, 0); }, [route, close]);

  // Server menolak perubahan: tampilkan alasannya (data sudah dikembalikan ke versi server).
  useEffect(() => api.onSyncError((e) => toast(e.message || 'Perubahan gagal disimpan ke server.', 'bad')), [toast]);

  // Ambil data terbaru saat aplikasi kembali dibuka & berkala selama aktif.
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') api.refresh(); };
    const i = setInterval(() => { if (document.visibilityState === 'visible') api.refresh(true); }, 60000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis); };
  }, []);


  // Halaman promosi publik di "/".
  if (route === '' && SHOW_LANDING) return <Landing />;

  if (!api.configured) {
    return (
      <div className="login-wrap"><div className="login-card">
        <h2>Belum terhubung ke database</h2>
        <p className="muted">Isi VITE_SUPABASE_URL dan VITE_SUPABASE_KEY di file .env, lalu build ulang aplikasi.</p>
      </div></div>
    );
  }

  if (!me()) {
    if (route !== 'login') return <Redirect to="login" />;
    return <Login />;
  }

  const [area, page] = route.split('/');
  if (area === 'k' && portalOk()) return <EmployeeApp page={page} />;
  if (area === 'a' && can('admin.access')) return <AdminApp page={page} />;

  const target = portalOk() ? 'k/beranda' : adminHome();
  if (!target) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <h2>Tidak ada akses</h2>
          <p className="muted">Akun Anda belum memiliki role yang memberi akses ke aplikasi.</p>
          <button className="btn" onClick={() => api.logout()}>Keluar</button>
        </div>
      </div>
    );
  }
  return <Redirect to={target} />;
}
