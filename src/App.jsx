import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { firebaseReady } from './lib/firebase.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Baucar from './pages/Baucar.jsx';
import Placeholder from './pages/Placeholder.jsx';
import PengurusanAjk from './pages/PengurusanAjk.jsx';
import Laporan from './pages/Laporan.jsx';
import Kutipan from './pages/Kutipan.jsx';
import Dana from './pages/Dana.jsx';
import ProfilMasjid from './pages/ProfilMasjid.jsx';

export default function App() {
  const { loading, user, role } = useAuth();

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
        <Route path="penyesuaian" element={<Placeholder title="Penyesuaian bank" />} />
        <Route path="laporan" element={<Laporan />} />
        <Route path="ajk" element={<PengurusanAjk />} />
        <Route path="profil" element={<ProfilMasjid />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}
