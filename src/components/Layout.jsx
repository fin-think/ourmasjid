import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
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

  return (
    <div className="min-h-screen flex flex-wrap">
      <aside className="print:hidden w-full md:w-60 bg-hijau text-white p-3 flex md:flex-col gap-1 flex-wrap">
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
      <main className="flex-1 min-w-0 p-6 md:p-8 print:p-0" style={{ flexBasis: 560 }}>
        <Outlet />
      </main>
    </div>
  );
}
