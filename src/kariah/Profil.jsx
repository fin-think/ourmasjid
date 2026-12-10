import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { call } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { useKariah, Card, Notice, inputCls } from './context.jsx';

export default function Profil() {
  const { user, logout, roles } = useAuth();
  const isAjk = Object.values(roles || {}).some((r) => r && r !== 'ak');
  const { masjidId, masjid, ak, masjidIds, pick } = useKariah();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ak && !f) setF({ name: ak.name || '', phone: ak.phone || '' });
  }, [ak]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ak || !f) return <p className="text-kelabu">Memuatkan…</p>;

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await call('updateKariahProfile', { masjidId, name: f.name, phone: f.phone });
      setMsg({ tone: 'ok', text: 'Profil disimpan.' });
    } catch (e) { setMsg({ tone: 'error', text: e.message || 'Gagal menyimpan.' }); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-extrabold">Profil</h1>
      <Card className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-hijau text-white text-2xl font-extrabold flex items-center justify-center shrink-0">{(f.name || 'A')[0].toUpperCase()}</div>
        <div className="min-w-0"><div className="text-lg font-extrabold truncate">{ak.name}</div><div className="text-sm text-kelabu">Ahli kariah {masjid?.name}</div></div>
      </Card>
      <Card className="p-0 overflow-hidden">
        {[['No. ahli kariah', ak.memberNo], ['Emel', user.email]].map(([l, v]) => (
          <div key={l} className="flex justify-between gap-3 px-4 py-3 border-b border-[#EFEADD] last:border-0"><div className="text-kelabu">{l}</div><div className="font-bold text-right break-all">{v}</div></div>
        ))}
      </Card>

      <div className="grid gap-3">
        <label className="text-[15px] font-bold">Nama<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></label>
        <label className="text-[15px] font-bold">No. telefon<input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inputCls} /></label>
      </div>

      <Link to="/kariah/khairat" className="flex items-center justify-between gap-3 bg-white border border-garis rounded-2xl p-4 min-h-14">
        <div><div className="font-bold">Ahli keluarga dan anak</div><div className="text-sm text-kelabu">Diurus di Khairat, digunakan untuk kempen</div></div>
        <span aria-hidden="true" className="text-xl text-kelabu">›</span>
      </Link>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button onClick={save} disabled={busy} className="min-h-13 py-3 rounded-2xl bg-hijau text-white text-[17px] font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan profil'}</button>

      {masjidIds.length > 1 && (
        <label className="text-[15px] font-bold">Masjid
          <select value={masjidId} onChange={(e) => pick(e.target.value)} className={inputCls}>
            {masjidIds.map((id) => <option key={id} value={id}>{id === masjidId ? masjid?.name || id : id}</option>)}
          </select>
        </label>
      )}
      {isAjk && <a href="/" className="min-h-12 rounded-xl bg-emas text-teks font-extrabold flex items-center justify-center">Tukar ke Portal AJK</a>}
      <button onClick={logout} className="min-h-12 rounded-xl border border-[#CFC8B6] bg-white font-bold text-[#9A3412]">Log keluar</button>
    </div>
  );
}
