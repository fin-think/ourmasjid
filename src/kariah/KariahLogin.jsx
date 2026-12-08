import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { Notice, btnPrimary, inputCls } from './context.jsx';

export default function KariahLogin() {
  const { login, resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await login(email.trim(), password); }
    catch { setMsg({ tone: 'error', text: 'Emel atau kata laluan salah.' }); }
    finally { setBusy(false); }
  }

  async function forgot() {
    if (!email.trim()) return setMsg({ tone: 'error', text: 'Isi emel dahulu, kemudian tekan Lupa kata laluan.' });
    try { await resetPassword(email.trim()); setMsg({ tone: 'ok', text: 'Pautan tetapkan semula kata laluan dihantar ke emel anda.' }); }
    catch { setMsg({ tone: 'error', text: 'Tidak dapat menghantar emel. Semak alamat emel.' }); }
  }

  return (
    <div className="min-h-screen bg-krim">
      <div className="max-w-md mx-auto p-6 pt-12">
        <div className="text-hijau font-extrabold text-lg">OurMasjid</div>
        <h1 className="text-3xl font-extrabold mt-2">Portal Ahli Kariah</h1>
        <p className="text-kelabu mt-2 text-[17px]">Log masuk untuk berinfaq, semak khairat dan ikuti perkembangan masjid anda.</p>
        <form onSubmit={submit} className="mt-8 grid gap-4">
          <label className="text-[15px] font-bold">Emel<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></label>
          <label className="text-[15px] font-bold">Kata laluan<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} /></label>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <button disabled={busy} className={btnPrimary}>{busy ? 'Sedang log masuk…' : 'Log masuk'}</button>
          <button type="button" onClick={forgot} className="min-h-11 font-bold text-hijau">Lupa kata laluan</button>
        </form>
        <p className="mt-8 text-[15px] text-kelabu leading-relaxed">Belum berdaftar? Imbas kod QR atau buka pautan daftar yang diberi oleh masjid anda.</p>
      </div>
    </div>
  );
}
