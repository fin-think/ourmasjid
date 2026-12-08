import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import MasjidLogo from '../components/MasjidLogo.jsx';
import { Notice, btnPrimary, inputCls } from './context.jsx';

// Pautan daftar dari QR masjid: /kariah/daftar/{masjidId}
export default function Daftar() {
  const { masjidId } = useParams();
  const { user, kariah, register, login, refreshClaims, logout } = useAuth();
  const nav = useNavigate();
  const [masjid, setMasjid] = useState(undefined);
  const [mode, setMode] = useState('baru'); // baru | ada
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    getDoc(doc(db, 'masjids', masjidId)).then((s) => setMasjid(s.exists() ? s.data() : null)).catch(() => setMasjid(null));
  }, [masjidId]);

  const already = user && kariah?.[masjidId];

  async function join(name, phone) {
    await call('joinMasjid', { masjidId, name, phone });
    await refreshClaims();
    localStorage.setItem('kariahMasjidId', masjidId);
    nav('/kariah', { replace: true });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (!user) {
        if (mode === 'baru') {
          if (f.password.length < 6) throw new Error('Kata laluan sekurang-kurangnya 6 aksara.');
          await register(f.email.trim(), f.password, f.name.trim());
        } else {
          await login(f.email.trim(), f.password);
        }
      }
      await join(f.name.trim() || user?.displayName || '', f.phone.trim());
    } catch (err) {
      const code = err?.code || '';
      const text = code === 'auth/email-already-in-use' ? 'Emel ini sudah berdaftar. Pilih "Sudah ada akaun" dan log masuk.'
        : code.startsWith('auth/') ? 'Emel atau kata laluan tidak sah.'
          : err.message || 'Pendaftaran gagal.';
      setMsg({ tone: 'error', text });
    } finally { setBusy(false); }
  }

  if (masjid === undefined) return <div className="p-10 text-kelabu">Memuatkan…</div>;
  if (masjid === null) return <div className="max-w-md mx-auto p-6 pt-12"><h1 className="text-2xl font-extrabold">Pautan tidak sah</h1><p className="mt-2 text-kelabu">Masjid tidak dijumpai. Minta pautan baharu daripada AJK masjid.</p></div>;

  return (
    <div className="min-h-screen bg-krim">
      <div className="max-w-md mx-auto p-6 pt-10">
        <div className="flex flex-col items-center text-center">
          <MasjidLogo url={masjid.logoUrl} name={masjid.name} size={96} className="border border-garis" />
          <div className="text-sm text-kelabu mt-4">Daftar sebagai ahli kariah</div>
          <h1 className="text-2xl font-extrabold mt-1">{masjid.name}</h1>
        </div>

        {already ? (
          <div className="mt-8 grid gap-3">
            <Notice tone="ok">Anda sudah ahli kariah masjid ini.</Notice>
            <button onClick={() => nav('/kariah')} className={btnPrimary}>Buka portal</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 grid gap-4">
            {!user && (
              <div className="grid grid-cols-2 gap-2">
                {[['baru', 'Akaun baharu'], ['ada', 'Sudah ada akaun']].map(([v, l]) => (
                  <button type="button" key={v} onClick={() => setMode(v)}
                    className={`min-h-12 rounded-xl font-bold ${mode === v ? 'bg-hijau-muda border-2 border-hijau text-[#0B4A3A]' : 'bg-white border border-[#CFC8B6]'}`}>{l}</button>
                ))}
              </div>
            )}
            {user && <Notice>Log masuk sebagai {user.email}. <button type="button" onClick={logout} className="underline font-bold">Bukan anda?</button></Notice>}
            <label className="text-[15px] font-bold">Nama penuh<input required value={f.name} onChange={set('name')} autoComplete="name" className={inputCls} /></label>
            <label className="text-[15px] font-bold">No. telefon<input inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" className={inputCls} /></label>
            {!user && <>
              <label className="text-[15px] font-bold">Emel<input type="email" required value={f.email} onChange={set('email')} autoComplete="email" className={inputCls} /></label>
              <label className="text-[15px] font-bold">Kata laluan{mode === 'baru' && <span className="font-medium text-kelabu"> (sekurang-kurangnya 6 aksara)</span>}
                <input type="password" required value={f.password} onChange={set('password')} autoComplete={mode === 'baru' ? 'new-password' : 'current-password'} className={inputCls} />
              </label>
            </>}
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            <button disabled={busy} className={btnPrimary}>{busy ? 'Mendaftar…' : 'Daftar sebagai ahli kariah'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
