import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import QRCode from 'qrcode';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { toSen } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';

const SESSION_ROLES = ['setiausaha', 'pengerusi', 'bendahari', 'penolong_bendahari'];
const REDEEM_ROLES = ['setiausaha', 'bendahari'];
const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';

export default function KempenAjk() {
  const { masjidId, role } = useAuth();
  const [list, setList] = useState([]);
  const [tebusan, setTebusan] = useState([]);
  const [selId, setSelId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => onSnapshot(query(collection(db, 'kempen'), where('masjidId', '==', masjidId), orderBy('createdAt', 'desc')),
    (s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [masjidId]);
  useEffect(() => onSnapshot(query(collection(db, 'tebusan'), where('masjidId', '==', masjidId), orderBy('createdAt', 'desc')),
    (s) => setTebusan(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [masjidId]);

  const sel = list.find((k) => k.id === selId) || null;

  async function run(name, data, ok) {
    setMsg('');
    try { const r = await call(name, data); setMsg(ok); return r || true; }
    catch (e) { setMsg(e.message || 'Tindakan gagal.'); return null; }
  }

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl md:text-3xl font-extrabold">Kempen</h1>
        {role === 'setiausaha' && !creating && <button onClick={() => { setCreating(true); setSelId(null); }} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-extrabold">Kempen baharu</button>}
      </div>
      <p className="text-kelabu mt-1">Contoh: Rijal Al Fajr. Ahli kariah menderma ke tabung kempen; anak yang hadir mengumpul mata dengan mengimbas QR sesi dan menebus ganjaran.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}

      {creating && <CreateForm onCancel={() => setCreating(false)} onSubmit={async (d) => { const r = await run('createKempen', { masjidId, ...d }, 'Kempen dicipta dan dipapar kepada ahli kariah.'); if (r) { setCreating(false); setSelId(r.kempenId); } }} />}

      <div className="flex flex-wrap gap-5 mt-4 items-start">
        <div className="grid gap-2 w-full md:w-72 md:flex-none">
          {list.map((k) => (
            <button key={k.id} onClick={() => { setSelId(k.id); setCreating(false); }}
              className={`text-left rounded-2xl p-4 ${sel?.id === k.id ? 'bg-hijau-muda border-2 border-hijau' : 'bg-white border border-garis'}`}>
              <div className="font-extrabold">{k.name}</div>
              <div className="text-sm text-kelabu">{k.startDate} hingga {k.endDate}</div>
              <span className={`inline-block mt-2 text-xs font-bold rounded px-2 py-1 ${k.active ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#EFEADD] text-kelabu'}`}>{k.active ? 'Aktif' : 'Tamat'}</span>
            </button>
          ))}
          {list.length === 0 && <p className="text-kelabu">Belum ada kempen.</p>}
        </div>
        {sel && <Detail key={sel.id} k={sel} role={role} run={run} tebusan={tebusan.filter((t) => t.kempenId === sel.id)} />}
      </div>
    </div>
  );
}

function CreateForm({ onSubmit, onCancel }) {
  const [f, setF] = useState({ name: '', description: '', startDate: '', endDate: '', pointsPerVisit: '1', target: '' });
  const [rewards, setRewards] = useState([{ name: '', points: '' }]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSubmit({
      name: f.name, description: f.description, startDate: f.startDate, endDate: f.endDate,
      pointsPerVisit: Number(f.pointsPerVisit) || 1, targetSen: f.target ? toSen(f.target) : null,
      rewards: rewards.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), points: Number(r.points) || 1 })),
    });
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-4 bg-white border-2 border-hijau rounded-2xl p-4 md:p-6 grid gap-3 sm:grid-cols-2">
      <h2 className="sm:col-span-2 text-lg font-extrabold">Kempen baharu</h2>
      <label className="sm:col-span-2 text-sm font-bold">Nama kempen<input required value={f.name} onChange={set('name')} placeholder="Rijal Al Fajr" className={input} /></label>
      <label className="sm:col-span-2 text-sm font-bold">Penerangan<textarea rows="2" value={f.description} onChange={set('description')} className={`${input} py-2`} /></label>
      <label className="text-sm font-bold">Tarikh mula<input type="date" required value={f.startDate} onChange={set('startDate')} className={input} /></label>
      <label className="text-sm font-bold">Tarikh tamat<input type="date" required value={f.endDate} onChange={set('endDate')} className={input} /></label>
      <label className="text-sm font-bold">Mata setiap kehadiran<input inputMode="numeric" value={f.pointsPerVisit} onChange={set('pointsPerVisit')} className={input} /></label>
      <label className="text-sm font-bold">Sasaran tabung RM (pilihan)<input inputMode="decimal" value={f.target} onChange={set('target')} className={input} /></label>
      <div className="sm:col-span-2 grid gap-2">
        <div className="text-sm font-bold">Ganjaran</div>
        {rewards.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_100px_auto] gap-2">
            <input aria-label="Nama ganjaran" placeholder="contoh: Basikal" value={r.name} onChange={(e) => setRewards(rewards.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={input} />
            <input aria-label="Mata" inputMode="numeric" placeholder="Mata" value={r.points} onChange={(e) => setRewards(rewards.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))} className={input} />
            <button type="button" onClick={() => setRewards(rewards.filter((_, j) => j !== i))} className="mt-1 min-h-11 px-3 font-bold text-[#9A3412]">Buang</button>
          </div>
        ))}
        <button type="button" onClick={() => setRewards([...rewards, { name: '', points: '' }])} className="min-h-11 rounded-lg border-2 border-dashed border-[#CFC8B6] font-bold">+ Tambah ganjaran</button>
      </div>
      <p className="sm:col-span-2 text-sm text-kelabu">Tabung kempen (dana terikat) dicipta secara automatik. Kos ganjaran dibayar melalui baucar daripada tabung itu.</p>
      <div className="sm:col-span-2 flex gap-2">
        <button disabled={busy} className="min-h-11 px-5 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Mencipta…' : 'Cipta kempen'}</button>
        <button type="button" onClick={onCancel} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </form>
  );
}

function Detail({ k, role, run, tebusan }) {
  const [qr, setQr] = useState(null); // { img, expires }

  async function openSession() {
    const r = await run('openKempenSession', { kempenId: k.id }, 'Sesi kehadiran dibuka selama 3 jam.');
    if (!r?.code) return;
    const url = `${window.location.origin}/kariah/hadir/${k.id}?c=${r.code}`;
    const img = await QRCode.toDataURL(url, { width: 640, margin: 2, color: { dark: '#1B2B24', light: '#FFFFFF' } });
    setQr({ img, url, expires: new Date(r.expiresAt) });
  }

  const pending = tebusan.filter((t) => t.status === 'menunggu');

  return (
    <div className="bg-white border border-garis rounded-2xl p-4 md:p-6 grid gap-4 min-w-0" style={{ flex: '999 1 420px' }}>
      <div>
        <div className="text-xl font-extrabold">{k.name}</div>
        <div className="text-sm text-kelabu">{k.startDate} hingga {k.endDate} · {k.pointsPerVisit} mata setiap kehadiran</div>
        {k.description && <p className="mt-2 leading-relaxed">{k.description}</p>}
      </div>
      <div>
        <div className="text-sm font-bold text-kelabu mb-1">GANJARAN</div>
        {(k.rewards || []).map((r) => <div key={r.id} className="flex justify-between py-1.5 border-b border-[#EFEADD]"><span>{r.name}</span><span className="font-bold">{r.points} mata</span></div>)}
      </div>

      {k.active && SESSION_ROLES.includes(role) && (
        <div className="rounded-2xl bg-krim p-4 grid gap-3 justify-items-center text-center">
          {!qr ? <>
            <div className="font-extrabold">Rekod kehadiran anak</div>
            <p className="text-sm text-kelabu">Buka sesi dan paparkan QR di masjid (contoh selepas Subuh). Ibu bapa imbas dengan kamera telefon. Kod sah 3 jam.</p>
            <button onClick={openSession} className="min-h-12 px-6 rounded-xl bg-hijau text-white font-extrabold">Buka sesi dan papar QR</button>
          </> : <>
            <img src={qr.img} alt="QR kehadiran kempen" className="w-72 h-72 max-w-full bg-white rounded-xl" />
            <div className="text-sm text-kelabu">Sah sehingga {qr.expires.toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })}. Setiap anak boleh direkod sekali bagi sesi ini.</div>
            <div className="flex flex-wrap gap-2 justify-center">
              <a href={qr.img} download={`QR ${k.name}.png`} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold flex items-center">Muat turun QR</a>
              <button onClick={openSession} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Sesi baharu</button>
            </div>
          </>}
        </div>
      )}

      <div>
        <div className="text-sm font-bold text-kelabu mb-1">PERMOHONAN TEBUS ({pending.length} menunggu)</div>
        {tebusan.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-[#EFEADD]">
            <div><div className="font-bold">{t.rewardName} · {t.childName}</div><div className="text-sm text-kelabu">{t.points} mata · {fmtDate(t.createdAt?.toDate())}</div></div>
            {t.status === 'menunggu' && REDEEM_ROLES.includes(role) ? (
              <div className="flex gap-2">
                <button onClick={() => run('resolveRedeem', { tebusanId: t.id, give: true }, 'Ganjaran ditanda diserahkan.')} className="min-h-10 px-3 rounded-lg bg-hijau text-white font-bold">Diserahkan</button>
                <button onClick={() => confirm('Batalkan dan pulangkan mata?') && run('resolveRedeem', { tebusanId: t.id, give: false }, 'Tebusan dibatalkan, mata dipulangkan.')} className="min-h-10 px-3 rounded-lg border border-[#CFC8B6] text-[#9A3412] font-bold">Batal</button>
              </div>
            ) : <span className="text-sm font-bold">{t.status === 'menunggu' ? 'Menunggu' : t.status === 'diserahkan' ? 'Diserahkan' : 'Dibatalkan'}</span>}
          </div>
        ))}
        {tebusan.length === 0 && <p className="text-kelabu text-sm">Belum ada permohonan.</p>}
      </div>

      {role === 'setiausaha' && (
        <button onClick={() => run('setKempenActive', { kempenId: k.id, active: !k.active }, k.active ? 'Kempen ditamatkan.' : 'Kempen diaktifkan semula.')}
          className="justify-self-start min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">{k.active ? 'Tamatkan kempen' : 'Aktifkan semula'}</button>
      )}
    </div>
  );
}
