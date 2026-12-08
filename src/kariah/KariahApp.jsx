import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import MasjidLogo from '../components/MasjidLogo.jsx';
import { KariahProvider, useKariah } from './context.jsx';
import KariahLogin from './KariahLogin.jsx';
import Daftar from './Daftar.jsx';
import Utama from './Utama.jsx';
import Infaq from './Infaq.jsx';
import Derma from './Derma.jsx';
import Khairat from './Khairat.jsx';
import Aduan from './Aduan.jsx';
import AduanBaru from './AduanBaru.jsx';
import Kempen from './Kempen.jsx';
import Hadir from './Hadir.jsx';
import Profil from './Profil.jsx';

// Portal Ahli Kariah: semua laluan di bawah /kariah
export default function KariahApp() {
  const { loading, user, kariah } = useAuth();
  if (loading) return <div className="p-10 text-kelabu">Memuatkan…</div>;

  return (
    <Routes>
      <Route path="daftar/:masjidId" element={<Daftar />} />
      <Route path="*" element={
        !user ? <KariahLogin />
          : Object.keys(kariah || {}).length === 0 ? <BelumAhli />
            : <KariahProvider><Shell /></KariahProvider>
      } />
    </Routes>
  );
}

function BelumAhli() {
  const { logout, user } = useAuth();
  return (
    <div className="min-h-screen max-w-md mx-auto p-6 flex flex-col justify-center">
      <h1 className="text-2xl font-extrabold">Belum berdaftar dengan mana-mana masjid</h1>
      <p className="mt-3 text-kelabu text-[17px] leading-relaxed">Imbas kod QR atau buka pautan daftar yang diberi oleh masjid anda untuk menjadi ahli kariah.</p>
      <p className="mt-6 text-sm text-kelabu">Log masuk sebagai {user.email}</p>
      <button onClick={logout} className="mt-2 min-h-12 rounded-2xl border border-[#CFC8B6] font-bold">Log keluar</button>
    </div>
  );
}

const NAV = [
  { to: '/kariah', label: 'Utama', end: true, icon: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { to: '/kariah/infaq', label: 'Infaq', icon: <path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z" /> },
  { to: '/kariah/khairat', label: 'Khairat', icon: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /> },
  { to: '/kariah/profil', label: 'Profil', icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></> },
];

function Shell() {
  const { masjid, masjidId } = useKariah();
  if (!masjidId) return null;
  return (
    <div className="min-h-screen bg-krim">
      <div className="max-w-md mx-auto min-h-screen flex flex-col">
        <header className="bg-hijau text-white px-4 py-3 flex items-center gap-3">
          <MasjidLogo url={masjid?.logoUrl} name={masjid?.name} size={44} />
          <div className="min-w-0">
            <div className="font-extrabold leading-tight truncate text-[17px]">{masjid?.name || 'Masjid'}</div>
            <div className="text-xs text-white/75">Portal Ahli Kariah</div>
          </div>
        </header>
        <main className="flex-1 p-4 pb-28">
          <Routes>
            <Route index element={<Utama />} />
            <Route path="infaq" element={<Infaq />} />
            <Route path="infaq/:fundId" element={<Derma />} />
            <Route path="khairat" element={<Khairat />} />
            <Route path="aduan" element={<Aduan />} />
            <Route path="aduan/baru" element={<AduanBaru />} />
            <Route path="kempen/:kempenId" element={<Kempen />} />
            <Route path="hadir/:kempenId" element={<Hadir />} />
            <Route path="profil" element={<Profil />} />
            <Route path="*" element={<Navigate to="/kariah" replace />} />
          </Routes>
        </main>
        <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-garis" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigasi utama">
          <div className="max-w-md mx-auto flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `flex-1 min-h-16 flex flex-col items-center justify-center gap-1 text-xs ${isActive ? 'text-hijau font-extrabold' : 'text-kelabu font-semibold'}`}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{n.icon}</svg>
                {n.label}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}

// Butang kembali di atas skrin dalaman
export function BackLink({ to, label = 'Kembali' }) {
  const nav = useNavigate();
  return (
    <button onClick={() => (to ? nav(to) : nav(-1))} className="min-h-11 -ml-1 px-1 flex items-center gap-1 font-bold text-hijau text-[15px]">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      {label}
    </button>
  );
}
