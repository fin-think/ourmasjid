import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { ROLE_LABEL } from '../lib/format.js';

// Menu ikut peranan. Pengurusan AJK hanya untuk Setiausaha.
const MENU = [
  { to: '/', label: 'Dashboard' },
  { to: '/dana', label: 'Dana' },
  { to: '/buku-tunai', label: 'Buku tunai' },
  { to: '/baucar', label: 'Baucar' },
  { to: '/kutipan', label: 'Kutipan', roles: ['bendahari', 'penolong_bendahari', 'setiausaha'] },
  { to: '/penyesuaian', label: 'Penyesuaian bank', roles: ['bendahari', 'penolong_bendahari'] },
  { to: '/laporan', label: 'Laporan' },
  { to: '/ajk', label: 'Pengurusan AJK', roles: ['setiausaha'] },
];

export default function Layout() {
  const { user, role, roles, masjidId, pickMasjid, logout } = useAuth();
  const items = MENU.filter((m) => !m.roles || m.roles.includes(role));
  const [masjidName, setMasjidName] = useState('');

  useEffect(() => onSnapshot(doc(db, 'masjids', masjidId), (s) => setMasjidName(s.data()?.name || ''), () => setMasjidName('')), [masjidId]);

  // Telefon: menu dibuka dengan butang Menu dan ditutup bila halaman bertukar
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);
  const current = items.find((m) => (m.to === '/' ? location.pathname === '/' : location.pathname.startsWith(m.to)));

  return (
    <div className="min-h-screen flex flex-wrap max-md:content-start">
      {/* Telefon: bar atas + menu lungsur */}
      <header className="md:hidden print:hidden w-full bg-hijau text-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="font-extrabold leading-tight truncate">{masjidName || 'OurMasjid'}</div>
            <div className="text-xs text-white/75">{current?.label || 'OurMasjid'} · {ROLE_LABEL[role]}</div>
          </div>
          <button onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-controls="menu-telefon"
            className="min-h-11 px-4 rounded-lg bg-white/15 font-bold flex items-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
            Menu
          </button>
        </div>
        {menuOpen && (
          <nav id="menu-telefon" className="px-3 pb-3 grid gap-1">
            {items.map((m) => (
              <NavLink key={m.to} to={m.to} end
                className={({ isActive }) => `px-3 min-h-11 flex items-center rounded-lg text-base ${isActive ? 'bg-white/20 font-extrabold' : 'font-medium'}`}>
                {m.label}
              </NavLink>
            ))}
            {Object.keys(roles).length > 1 && (
              <select value={masjidId} onChange={(e) => pickMasjid(e.target.value)} className="mt-1 min-h-11 rounded-lg bg-white/15 px-2">
                {Object.keys(roles).map((id) => <option key={id} value={id} className="text-teks">{id}</option>)}
              </select>
            )}
            <div className="mt-2 p-3 rounded-xl bg-white/10 text-sm flex items-center justify-between gap-3">
              <div className="min-w-0"><div className="font-bold truncate">{user.email}</div><div className="text-white/70">{ROLE_LABEL[role]}</div></div>
              <button onClick={logout} className="min-h-11 px-3 underline font-bold shrink-0">Log keluar</button>
            </div>
          </nav>
        )}
      </header>

      {/* Desktop: sidebar seperti sebelum ini */}
      <aside className="hidden md:flex print:hidden w-full md:w-60 bg-hijau text-white p-3 md:flex-col gap-1 flex-wrap">
        <div className="px-3 py-2 w-full">
          <div className="text-lg font-extrabold">OurMasjid</div>
          {Object.keys(roles).length > 1 ? (
            <select value={masjidId} onChange={(e) => pickMasjid(e.target.value)}
              className="mt-1 w-full rounded bg-white/15 text-sm p-1">
              {Object.keys(roles).map((id) => <option key={id} value={id} className="text-teks">{id}</option>)}
            </select>
          ) : <div className="text-sm text-white/80 mt-1">{masjidName}</div>}
        </div>
        {items.map((m) => (
          <NavLink key={m.to} to={m.to} end
            className={({ isActive }) => `px-3 py-2.5 rounded-lg text-[15px] ${isActive ? 'bg-white/20 font-extrabold' : 'font-medium hover:bg-white/10'}`}>
            {m.label}
          </NavLink>
        ))}
        <div className="md:mt-auto w-full p-3 rounded-xl bg-white/10 text-sm">
          <div className="font-bold truncate">{user.email}</div>
          <div className="text-white/70">{ROLE_LABEL[role]}</div>
          <button onClick={logout} className="mt-2 underline">Log keluar</button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8 print:p-0" style={{ flexBasis: 560 }}>
        <Outlet />
      </main>
    </div>
  );
}
