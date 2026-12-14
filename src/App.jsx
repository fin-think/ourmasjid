import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { firebaseReady } from './lib/firebase.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Baucar from './pages/Baucar.jsx';
import PengurusanAjk from './pages/PengurusanAjk.jsx';
import Penyesuaian from './pages/Penyesuaian.jsx';
import Aset from './pages/Aset.jsx';
import Laporan from './pages/Laporan.jsx';
import Kutipan from './pages/Kutipan.jsx';
import Dana from './pages/Dana.jsx';
import ProfilMasjid from './pages/ProfilMasjid.jsx';
import KariahApp from './kariah/KariahApp.jsx';
import DermaKariah from './pages/DermaKariah.jsx';
import AhliKariah from './pages/AhliKariah.jsx';
import AduanAjk from './pages/AduanAjk.jsx';
import KempenAjk from './pages/KempenAjk.jsx';
import BayaranDalamTalian from './pages/BayaranDalamTalian.jsx';

export default function App() {
  const { pathname } = useLocation();
  if (pathname === '/kariah' || pathname.startsWith('/kariah/')) {
    return firebaseReady ? <Routes><Route path="/kariah/*" element={<KariahApp />} /></Routes> : null;
  }
  return <AjkApp />;
}

function AjkApp() {
  const { loading, user, role, kariah } = useAuth();

  if (!firebaseReady) {
    return (
      <div className="max-w-xl mx-auto p-10">
        <h1 className="text-2xl font-extrabold">Firebase belum disambung</h1>
        <p className="mt-3 text-kelabu">Salin <code>.env.example</code> ke <code>.env.local</code> dan isi konfigurasi projek Firebase, kemudian jalankan semula <code>npm run dev</code>.</p>
      </div>
    );
  }
  if (loading) return <div className="p-10 text-kelabu">Memuatkan…</div>;
  if (!user) return <Login />;
  if (!role) {
    return (
      <div className="max-w-xl mx-auto p-10">
        <h1 className="text-2xl font-extrabold">Akaun belum ada peranan</h1>
        <p className="mt-3 text-kelabu">Minta Setiausaha masjid menjemput akaun anda, kemudian log masuk semula.</p>
        {Object.keys(kariah || {}).length > 0 && <a href="/kariah" className="inline-block mt-4 font-bold text-hijau underline">Buka Portal Ahli Kariah</a>}
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="baucar" element={<Baucar />} />
        <Route path="dana" element={<Dana />} />
        <Route path="buku-tunai" element={<Navigate to="/laporan?view=buku" replace />} />
        <Route path="kutipan" element={<Kutipan />} />
        <Route path="penyesuaian" element={<Penyesuaian />} />
        <Route path="aset" element={<Aset />} />
        <Route path="laporan" element={<Laporan />} />
        <Route path="ajk" element={<PengurusanAjk />} />
        <Route path="profil" element={<ProfilMasjid />} />
        <Route path="derma" element={<DermaKariah />} />
        <Route path="ahli" element={<AhliKariah />} />
        <Route path="aduan" element={<AduanAjk />} />
        <Route path="kempen" element={<KempenAjk />} />
        <Route path="bayaran" element={<BayaranDalamTalian />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}
