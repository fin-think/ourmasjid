import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { ROLE_LABEL } from '../lib/format.js';
import MasjidLogo from './MasjidLogo.jsx';

// Menu ikut peranan. Pengurusan AJK hanya untuk Setiausaha.
const MENU = [
  { to: '/', label: 'Dashboard', short: 'Utama' },
  { to: '/dana', label: 'Dana' },
  { to: '/buku-tunai', label: 'Buku tunai' },
  { to: '/baucar', label: 'Baucar' },
  { to: '/kutipan', label: 'Kutipan', roles: ['bendahari', 'penolong_bendahari', 'setiausaha'] },
  { to: '/penyesuaian', label: 'Penyesuaian bank', short: 'Bank' },
  { to: '/aset', label: 'Daftar aset', short: 'Aset' },
  { to: '/laporan', label: 'Laporan' },
  { to: '/ajk', label: 'Pengurusan AJK', short: 'AJK', roles: ['setiausaha'] },
  { to: '/profil', label: 'Profil masjid', short: 'Profil', roles: ['setiausaha'] },
  { to: '/derma', label: 'Derma kariah', short: 'Derma' },
  { to: '/ahli', label: 'Ahli kariah', short: 'Ahli' },
  { to: '/aduan', label: 'Aduan prihatin', short: 'Aduan' },
  { to: '/kempen', label: 'Kempen', short: 'Kempen' },
  { to: '/bayaran', label: 'Bayaran dalam talian', short: 'Billplz', roles: ['bendahari', 'setiausaha'] },
];

export default function Layout() {
  const { user, role, roles, kariah, masjidId, pickMasjid, logout } = useAuth();
  const isKariah = !!kariah?.[masjidId];
  const items = MENU.filter((m) => !m.roles || m.roles.includes(role));
  const [masjidName, setMasjidName] = useState('');
  const [logoUrl, setLogoUrl] = useState(null);

  useEffect(() => onSnapshot(doc(db, 'masjids', masjidId), (s) => { setMasjidName(s.data()?.name || ''); setLogoUrl(s.data()?.logoUrl || null); }, () => setMasjidName('')), [masjidId]);

  // Telefon: menu dibuka dengan butang Menu dan ditutup bila halaman bertukar
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);
  const current = items.find((m) => (m.to === '/' ? location.pathname === '/' : location.pathname.startsWith(m.to)));

  // Telefon: 4 menu utama ikut keutamaan, selebihnya dalam panel Lagi
  const PRIORITY = ['/', '/baucar', '/kutipan', '/laporan', '/dana', '/ajk', '/buku-tunai', '/penyesuaian', '/aset', '/derma', '/aduan', '/ahli', '/kempen', '/bayaran', '/profil'];
  const ordered = PRIORITY.map((to) => items.find((m) => m.to === to)).filter(Boolean);
  const primary = ordered.slice(0, 4);
  const more = ordered.slice(4);
  const moreActive = more.some((m) => location.pathname.startsWith(m.to));

  return (
    <div className="min-h-screen flex flex-wrap max-md:content-start">
      {/* Telefon: bar atas ringkas */}
      <header className="md:hidden print:hidden w-full bg-hijau text-white px-4 py-3 flex items-center gap-3">
        <MasjidLogo url={logoUrl} name={masjidName} size={40} />
        <div className="min-w-0">
          <div className="font-extrabold leading-tight truncate">{masjidName || 'OurMasjid'}</div>
          <div className="text-xs text-white/75">{current?.label || 'OurMasjid'} · {ROLE_LABEL[role]}</div>
        </div>
      </header>

      {/* Telefon: bar navigasi bawah (4 menu utama + Lagi) */}
      <nav className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-garis flex"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigasi utama">
        {primary.map((m) => (
          <NavLink key={m.to} to={m.to} end={m.to === '/'}
            className={({ isActive }) => `flex-1 min-h-16 flex flex-col items-center justify-center gap-1 text-[11px] ${isActive ? 'text-hijau font-extrabold' : 'text-kelabu font-semibold'}`}>
            <Icon name={m.to} />
            {m.short || m.label}
          </NavLink>
        ))}
        <button onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-controls="panel-lagi"
          className={`flex-1 min-h-16 flex flex-col items-center justify-center gap-1 text-[11px] ${menuOpen || moreActive ? 'text-hijau font-extrabold' : 'text-kelabu font-semibold'}`}>
          <Icon name="lagi" />
          Lagi
        </button>
      </nav>

      {/* Telefon: panel Lagi */}
      {menuOpen && (
        <div className="md:hidden print:hidden fixed inset-0 z-20" role="dialog" aria-label="Menu lain">
          <button className="absolute inset-0 bg-black/40" aria-label="Tutup menu" onClick={() => setMenuOpen(false)} />
          <div id="panel-lagi" className="absolute inset-x-0 bottom-16 bg-white rounded-t-3xl p-5"
            style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
            <div className="w-10 h-1.5 bg-garis rounded-full mx-auto mb-4" aria-hidden="true" />
            <div className="grid grid-cols-3 gap-3">
              {more.map((m) => (
                <NavLink key={m.to} to={m.to} end
                  className={({ isActive }) => `min-h-24 rounded-2xl flex flex-col items-center justify-center gap-2 text-sm text-center px-2 ${isActive ? 'bg-hijau-muda text-hijau font-extrabold' : 'bg-krim text-teks font-semibold'}`}>
                  <Icon name={m.to} />
                  {m.label}
                </NavLink>
              ))}
            </div>
            {Object.keys(roles).length > 1 && (
              <select value={masjidId} onChange={(e) => pickMasjid(e.target.value)}
                className="mt-4 w-full min-h-11 rounded-xl border border-[#CFC8B6] px-3 bg-white">
                {Object.keys(roles).map((id) => <option key={id} value={id}>{id}</option>)}
              </select>
            )}
            {isKariah && (
              <a href="/kariah" className="mt-4 min-h-12 rounded-2xl bg-emas text-teks font-extrabold flex items-center justify-center">Tukar ke Portal Ahli Kariah</a>
            )}
            <div className="mt-4 p-3 rounded-2xl bg-krim flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0"><div className="font-bold truncate">{user.email}</div><div className="text-kelabu">{ROLE_LABEL[role]}</div></div>
              <button onClick={logout} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold text-[#9A3412] shrink-0">Log keluar</button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop: sidebar seperti sebelum ini */}
      <aside className="hidden md:flex print:hidden w-full md:w-60 bg-hijau text-white p-3 md:flex-col gap-1 flex-wrap">
        <div className="px-3 py-2 w-full">
          <MasjidLogo url={logoUrl} name={masjidName} size={56} className="mb-2" />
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
        {isKariah && (
          <a href="/kariah" className="md:mt-auto px-3 py-2.5 rounded-lg text-[15px] font-bold bg-emas text-teks text-center">Portal Ahli Kariah</a>
        )}
        <div className={`${isKariah ? 'md:mt-2' : 'md:mt-auto'} w-full p-3 rounded-xl bg-white/10 text-sm`}>
          <div className="font-bold truncate">{user.email}</div>
          <div className="text-white/70">{ROLE_LABEL[role]}</div>
          <button onClick={logout} className="mt-2 underline">Log keluar</button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 pb-24 md:p-8 print:p-0" style={{ flexBasis: 560 }}>
        <Outlet />
      </main>
    </div>
  );
}

// Ikon garisan untuk navigasi telefon
const ICONS = {
  '/': <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  '/baucar': <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></>,
  '/kutipan': <><rect x="3" y="7" width="18" height="12" rx="2" /><path d="M3 11h18M16 15h2" /></>,
  '/laporan': <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  '/dana': <><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9.5 10.5c0-1 1-1.5 2.5-1.5s2.5.6 2.5 1.6c0 2.4-5 1.2-5 3.6 0 1 1 1.6 2.5 1.6s2.5-.5 2.5-1.5" /></>,
  '/ajk': <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.5 2.4 3.5 5.5" /></>,
  '/buku-tunai': <><path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z" /><path d="M8 8h6M8 12h6" /></>,
  '/penyesuaian': <><path d="M4 7h13l-3-3M20 17H7l3 3" /></>,
  '/aset': <><path d="M3 21h18M5 21V9l7-5 7 5v12" /><path d="M9 21v-6h6v6" /></>,
  '/profil': <><path d="M4 21V10l8-6 8 6v11" /><path d="M10 21v-5h4v5M12 4V2" /></>,
  '/derma': <><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z" /></>,
  '/ahli': <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
  '/aduan': <><path d="M4 5h16v11H9l-5 4z" /><path d="M9 10h6" /></>,
  '/kempen': <><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" /></>,
  '/bayaran': <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  lagi: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
};

function Icon({ name }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
