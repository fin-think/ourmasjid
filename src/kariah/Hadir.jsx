import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { call } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { useKariah, Card, Notice } from './context.jsx';
import { useDoc } from './data.js';

// Dibuka bila ibu bapa mengimbas QR sesi di masjid: /kariah/hadir/{kempenId}?c={kod}
export default function Hadir() {
  const { kempenId } = useParams();
  const [params] = useSearchParams();
  const code = params.get('c') || '';
  const { user } = useAuth();
  const { masjidId } = useKariah();
  const khairat = useDoc(['khairat', `${masjidId}_${user.uid}`], [masjidId, user.uid]);
  const k = useDoc(['kempen', kempenId], [kempenId]);
  const [result, setResult] = useState({}); // childId -> { ok, text }
  const [busy, setBusy] = useState(null);
  const children = (khairat?.family || []).filter((f) => f.hubungan === 'Anak' && f.id);

  async function record(c) {
    setBusy(c.id);
    try {
      const res = await call('recordAttendance', { kempenId, code, childId: c.id });
      setResult((r) => ({ ...r, [c.id]: { ok: true, text: `Direkod. Jumlah mata ${res.points}.` } }));
    } catch (e) {
      setResult((r) => ({ ...r, [c.id]: { ok: false, text: e.message || 'Gagal merekod.' } }));
    } finally { setBusy(null); }
  }

  return (
    <div className="grid gap-4">
      <div>
        <div className="text-xs font-bold text-[#8A5A10]">REKOD KEHADIRAN</div>
        <h1 className="text-2xl font-extrabold leading-tight mt-0.5">{k?.name || 'Kempen'}</h1>
        <p className="text-[15px] text-kelabu mt-1">Pilih anak yang hadir hari ini.</p>
      </div>
      {!code && <Notice tone="error">Kod QR tidak lengkap. Imbas semula QR di masjid.</Notice>}
      {children.length === 0 && (
        <Card>
          <p className="text-[15px]">Belum ada anak dalam senarai keluarga anda.</p>
          <Link to="/kariah/khairat" className="mt-3 min-h-12 rounded-xl border border-[#CFC8B6] font-bold flex items-center justify-center">Tambah anak di Khairat</Link>
        </Card>
      )}
      {children.map((c) => (
        <Card key={c.id} className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="text-lg font-extrabold">{c.name}</div>
            {result[c.id]?.ok
              ? <span className="text-sm font-bold text-[#0B4A3A]">Hadir</span>
              : <button onClick={() => record(c)} disabled={!code || busy === c.id} className="min-h-12 px-5 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy === c.id ? 'Merekod…' : 'Hadir'}</button>}
          </div>
          {result[c.id] && <Notice tone={result[c.id].ok ? 'ok' : 'error'}>{result[c.id].text}</Notice>}
        </Card>
      ))}
      <Link to={`/kariah/kempen/${kempenId}`} className="min-h-12 font-bold text-hijau flex items-center justify-center">Lihat mata dan ganjaran</Link>
    </div>
  );
}
