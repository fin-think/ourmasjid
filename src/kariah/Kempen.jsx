import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { useKariah, Card, Notice } from './context.jsx';
import { useDoc, useList } from './data.js';
import { BackLink } from './KariahApp.jsx';
import { Progress } from './Utama.jsx';

const TEBUS_STATUS = { menunggu: 'Menunggu diserahkan', diserahkan: 'Sudah diserahkan', dibatalkan: 'Dibatalkan' };

export default function Kempen() {
  const { kempenId } = useParams();
  const { user } = useAuth();
  const { masjidId } = useKariah();
  const k = useDoc(['kempen', kempenId], [kempenId]);
  const fund = useDoc(k?.fundId ? ['funds', k.fundId] : null, [k?.fundId]);
  const mata = useList(() => query(collection(db, 'mata'), where('masjidId', '==', masjidId), where('uid', '==', user.uid), where('kempenId', '==', kempenId)), [masjidId, user.uid, kempenId]) || [];
  const tebusan = useList(() => query(collection(db, 'tebusan'), where('masjidId', '==', masjidId), where('uid', '==', user.uid), orderBy('createdAt', 'desc')), [masjidId, user.uid]) || [];
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  // Anak diambil daripada senarai keluarga khairat (diisi sekali)
  const khairat = useDoc(['khairat', `${masjidId}_${user.uid}`], [masjidId, user.uid]);
  const children = (khairat?.family || []).filter((f) => f.hubungan === 'Anak' && f.id);
  const [childId, setChildId] = useState(null);
  const child = children.find((c) => c.id === (childId || children[0]?.id));
  const pts = (cid) => mata.find((m) => m.childId === cid)?.points || 0;
  const visits = (cid) => mata.find((m) => m.childId === cid)?.visits || 0;

  if (k === undefined) return <p className="text-kelabu">Memuatkan…</p>;
  if (k === null || k.masjidId !== masjidId) return <><BackLink to="/kariah" /><Notice tone="error">Kempen tidak dijumpai.</Notice></>;

  async function redeem(r) {
    if (!child) return;
    if (!confirm(`Tebus "${r.name}" untuk ${child.name} dengan ${r.points} mata?`)) return;
    setBusy(true); setMsg(null);
    try { await call('requestRedeem', { kempenId, childId: child.id, rewardId: r.id }); setMsg({ tone: 'ok', text: `Permohonan tebus "${r.name}" dihantar. AJK akan menyerahkan ganjaran.` }); }
    catch (e) { setMsg({ tone: 'error', text: e.message || 'Gagal menebus.' }); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid gap-4">
      <BackLink />
      <div>
        <div className="text-xs font-bold text-[#8A5A10]">KEMPEN{k.active ? '' : ' · TAMAT'}</div>
        <h1 className="text-2xl font-extrabold leading-tight mt-0.5">{k.name}</h1>
        {k.description && <p className="text-[15px] text-kelabu mt-1 leading-relaxed">{k.description}</p>}
        <div className="text-sm text-kelabu mt-1">{k.startDate} hingga {k.endDate} · {k.pointsPerVisit} mata setiap kehadiran</div>
      </div>

      {fund && (
        <Card>
          <div className="font-extrabold">Tabung ganjaran kempen</div>
          <Progress raised={fund.raisedSen} target={fund.targetSen} />
          <Link to={`/kariah/infaq/${fund.id}`} className="mt-3 min-h-12 rounded-xl bg-hijau text-white font-extrabold flex items-center justify-center">Derma untuk kempen</Link>
        </Card>
      )}

      {children.length === 0 ? (
        <Card>
          <div className="font-extrabold">Daftarkan anak anda</div>
          <p className="text-[15px] text-kelabu mt-1">Tambah anak dalam senarai keluarga di Khairat (hubungan: Anak) untuk mengumpul mata bila mereka hadir ke masjid.</p>
          <Link to="/kariah/khairat" className="mt-3 min-h-12 rounded-xl border border-[#CFC8B6] font-bold flex items-center justify-center">Buka Khairat</Link>
        </Card>
      ) : (
        <>
          {children.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {children.map((c) => (
                <button key={c.id} onClick={() => setChildId(c.id)}
                  className={`min-h-11 px-4 rounded-xl font-bold whitespace-nowrap ${child?.id === c.id ? 'bg-hijau text-white' : 'bg-white border border-[#CFC8B6]'}`}>{c.name}</button>
              ))}
            </div>
          )}
          <div className="bg-[#FFF4DC] border border-[#EBD39A] rounded-2xl p-4 flex justify-between items-center">
            <div><div className="text-xs font-bold text-[#8A5A10]">ANAK ANDA</div><div className="text-xl font-extrabold">{child?.name}</div><div className="text-sm text-kelabu">{visits(child?.id)} kali hadir</div></div>
            <div className="text-right"><div className="text-4xl font-extrabold text-hijau leading-none">{pts(child?.id)}</div><div className="text-sm text-kelabu">mata</div></div>
          </div>
          <p className="text-sm text-kelabu">Untuk merekod kehadiran, imbas kod QR yang dipapar di masjid dengan kamera telefon.</p>

          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="text-sm font-extrabold text-kelabu">TEBUS GANJARAN</div>
          <Card className="p-0 overflow-hidden">
            {(k.rewards || []).map((r) => {
              const enough = pts(child?.id) >= r.points;
              return (
                <div key={r.id} className="flex items-center gap-3 px-4 py-3 border-b border-[#EFEADD] last:border-0">
                  <div className="flex-1 min-w-0"><div className="font-bold">{r.name}</div><div className="text-sm text-kelabu">{r.points} mata</div></div>
                  {enough
                    ? <button onClick={() => redeem(r)} disabled={busy || !k.active} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-bold disabled:opacity-60">Tebus</button>
                    : <span className="text-sm font-bold text-kelabu whitespace-nowrap">{r.points - pts(child?.id)} lagi</span>}
                </div>
              );
            })}
            {(k.rewards || []).length === 0 && <div className="px-4 py-3 text-kelabu">Ganjaran belum disenaraikan.</div>}
          </Card>

          {tebusan.filter((t) => t.kempenId === kempenId).length > 0 && <div className="text-sm font-extrabold text-kelabu">REKOD TEBUSAN</div>}
          {tebusan.filter((t) => t.kempenId === kempenId).map((t) => (
            <Card key={t.id} className="flex justify-between gap-3">
              <div><div className="font-bold">{t.rewardName}</div><div className="text-sm text-kelabu">{t.childName} · {t.points} mata</div></div>
              <div className="text-sm font-bold text-right">{TEBUS_STATUS[t.status]}</div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
