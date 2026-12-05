import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email.trim(), password); }
    catch { setError('Emel atau kata laluan salah.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm bg-white border border-garis rounded-2xl p-8">
        <h1 className="text-2xl font-extrabold">Log masuk AJK</h1>
        <p className="text-kelabu text-sm mt-1">Akaun dicipta oleh Setiausaha masjid.</p>
        <label className="block mt-6 text-sm font-bold" htmlFor="email">Emel</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full min-h-12 border border-[#CFC8B6] rounded-xl px-3" />
        <label className="block mt-4 text-sm font-bold" htmlFor="pw">Kata laluan</label>
        <input id="pw" type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full min-h-12 border border-[#CFC8B6] rounded-xl px-3" />
        {error && <p className="mt-3 text-sm text-[#9A3412]">{error}</p>}
        <button disabled={busy} className="mt-6 w-full min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">
          {busy ? 'Sedang log masuk…' : 'Log masuk'}
        </button>
      </form>
    </div>
  );
}
