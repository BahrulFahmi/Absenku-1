import { useEffect, useState } from 'react';
import { store } from '../../lib/store.js';
import * as api from '../../lib/api.js';
import { initials } from '../../lib/utils.js';
import { ADMIN_MENU, ROLE_LABEL, menuOk, canDecide, me, myEmp, portalOk, adminHome } from '../../lib/rbac.js';
import { Icon, useStore, useUI, BrandMark } from '../../components/ui.jsx';
import { NotifList, unreadCount } from '../../components/shared.jsx';
import { Redirect } from '../../components/router.jsx';
import Dashboard from './Dashboard.jsx';
import Karyawan from './Karyawan.jsx';
import Organisasi from './Organisasi.jsx';
import Absensi from './Absensi.jsx';
import Lokasi from './Lokasi.jsx';
import Jadwal from './Jadwal.jsx';
import PengajuanAdmin from './PengajuanAdmin.jsx';
import Penggajian from './Penggajian.jsx';
import Laporan from './Laporan.jsx';
import Pengumuman from './Pengumuman.jsx';
import Pengaturan from './Pengaturan.jsx';
import AuditLog from './AuditLog.jsx';
import WhatsApp from './WhatsApp.jsx';
import Sampah from './Sampah.jsx';

const VIEWS = {
  dashboard: Dashboard, karyawan: Karyawan, organisasi: Organisasi, absensi: Absensi, lokasi: Lokasi, jadwal: Jadwal,
  pengajuan: PengajuanAdmin, penggajian: Penggajian, laporan: Laporan, pengumuman: Pengumuman, pengaturan: Pengaturan, audit: AuditLog,
  whatsapp: WhatsApp, sampah: Sampah,
};

export default function AdminApp({ page }) {
  const db = useStore();
  const { open, confirm } = useUI();
  const [side, setSide] = useState(false);
  useEffect(() => { setSide(false); }, [page]);
  const item = ADMIN_MENU.find((m) => m.key === page);
  if (!item || !menuOk(item)) return <Redirect to={adminHome()} />;
  const View = VIEWS[page];
  const items = ADMIN_MENU.filter(menuOk);
  const pending = db.requests.filter((r) => canDecide(r)).length;
  const u = me();
  const e = myEmp();
  const S = store.db.settings;
  const unread = unreadCount();
  return (
    <div className={'adm-shell' + (side ? ' side-open' : '')}>
      <aside className="sidebar" aria-label="Menu admin">
        <div className="side-brand">
          <BrandMark sm />
          <div>{S.appName}<small>Panel Admin</small></div>
        </div>
        <nav>
          {items.map((m) => (
            <a key={m.key} href={`#/a/${m.key}`} className={m.key === page ? 'active' : ''} aria-current={m.key === page ? 'page' : undefined}>
              <Icon n={m.icon} />{m.label}
              {m.key === 'pengajuan' && pending > 0 && <span className="side-count">{pending}</span>}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          {portalOk() && <a href="#/k/beranda"><Icon n="home" />Portal Karyawan</a>}
          <button onClick={() => confirm('Keluar?', 'Anda akan keluar dari aplikasi.', 'Keluar', () => api.logout())}><Icon n="logout" />Keluar</button>
        </div>
      </aside>
      <div className="side-scrim" onClick={() => setSide(false)} />
      <div className="adm-main">
        <header className="adm-top">
          <button className="icon-btn show-md" onClick={() => setSide(true)} aria-label="Buka menu"><Icon n="menu" /></button>
          <div className="adm-title">{item.label}</div>
          <div className="top-actions">
            <button className="icon-btn" onClick={() => open('Notifikasi', <NotifList />)} aria-label={`Notifikasi, ${unread} belum dibaca`}>
              <Icon n="bell" />{unread > 0 && <span className="dot">{unread}</span>}
            </button>
            <div className="user-chip">
              <span className="avatar">{initials(e ? e.name : u.username)}</span>
              <div className="meta">{e ? e.name : 'Super Admin'}<small>{u.roles.map((r) => ROLE_LABEL[r]).join(' · ')}</small></div>
            </div>
          </div>
        </header>
        <main className="adm-content"><View /></main>
      </div>
    </div>
  );
}
