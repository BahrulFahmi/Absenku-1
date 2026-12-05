import { store } from '../../lib/store.js';
import { initials } from '../../lib/utils.js';
import { myEmp, can, adminHome } from '../../lib/rbac.js';
import { Icon, useUI, BrandMark } from '../../components/ui.jsx';
import { NotifList, unreadCount } from '../../components/shared.jsx';
import { Redirect } from '../../components/router.jsx';
import Beranda from './Beranda.jsx';
import Absen from './Absen.jsx';
import Pengajuan from './Pengajuan.jsx';
import Gaji from './Gaji.jsx';
import Profil from './Profil.jsx';

const NAV = [
  ['beranda', 'Beranda', 'home', Beranda],
  ['absen', 'Absen', 'pin', Absen],
  ['pengajuan', 'Pengajuan', 'file', Pengajuan],
  ['gaji', 'Gaji', 'wallet', Gaji],
  ['profil', 'Profil', 'user', Profil],
];

export default function EmployeeApp({ page }) {
  const { open } = useUI();
  const item = NAV.find((n) => n[0] === page);
  if (!item) return <Redirect to="k/beranda" />;
  const View = item[3];
  const S = store.db.settings;
  const e = myEmp();
  const unread = unreadCount();
  const admin = can('admin.access') && adminHome();
  return (
    <div>
      <header className="topbar">
        <div className="topbar-in">
          <a className="brand" href="#/k/beranda"><BrandMark sm /><span>{S.appName}</span></a>
          <nav className="top-nav" aria-label="Navigasi utama">
            {NAV.map(([k, l, i]) => (
              <a key={k} href={`#/k/${k}`} className={k === page ? 'active' : ''} aria-current={k === page ? 'page' : undefined}><Icon n={i} /><span>{l}</span></a>
            ))}
          </nav>
          <div className="top-actions">
            {admin && <a className="btn btn-sm hide-sm" href={'#/' + admin}>Panel Admin</a>}
            <button className="icon-btn" onClick={() => open('Notifikasi', <NotifList />)} aria-label={`Notifikasi, ${unread} belum dibaca`}>
              <Icon n="bell" />{unread > 0 && <span className="dot">{unread}</span>}
            </button>
            <a className="avatar" href="#/k/profil" title={e.name}>{initials(e.name)}</a>
          </div>
        </div>
      </header>
      <main className="emp-main"><View /></main>
      <nav className="bottom-nav" aria-label="Navigasi utama">
        {NAV.map(([k, l, i]) => (
          <a key={k} href={`#/k/${k}`} className={k === page ? 'active' : ''} aria-current={k === page ? 'page' : undefined}><Icon n={i} /><span>{l}</span></a>
        ))}
      </nav>
    </div>
  );
}
