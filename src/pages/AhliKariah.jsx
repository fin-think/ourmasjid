import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate } from '../lib/period.js';

// Senarai ahli kariah dan status khairat mereka (baca sahaja)
export default function AhliKariah() {
  const { masjidId } = useAuth();
  const [members, setMembers] = useState([]);
  const [khairat, setKhairat] = useState({});
  const [q, setQ] = useState('');
  const year = Number(new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 4));

  useEffect(() => onSnapshot(query(collection(db, 'ahliKariah'), where('masjidId', '==', masjidId), orderBy('joinedAt', 'desc')),
    (s) => setMembers(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [masjidId]);
  useEffect(() => onSnapshot(query(collection(db, 'khairat'), where('masjidId', '==', masjidId)),
    (s) => { const m = {}; s.docs.forEach((d) => { m[d.data().uid] = d.data(); }); setKhairat(m); }), [masjidId]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? members.filter((m) => [m.name, m.memberNo, m.phone, m.email].some((v) => (v || '').toLowerCase().includes(t))) : members;
  }, [members, q]);
  const paid = members.filter((m) => (khairat[m.uid]?.paidYears || []).includes(year)).length;

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Ahli kariah</h1>
      <div className="grid grid-cols-2 gap-4 mt-4 max-w-lg">
        <div className="bg-white border border-garis rounded-2xl p-4 md:p-5"><div className="text-3xl font-extrabold text-hijau">{members.length}</div><div className="font-bold">Ahli berdaftar</div></div>
        <div className="bg-white border border-garis rounded-2xl p-4 md:p-5"><div className="text-3xl font-extrabold">{paid}</div><div className="font-bold">Khairat {year} dibayar</div></div>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, no. ahli atau telefon" aria-label="Cari ahli"
        className="mt-4 w-full max-w-lg min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white" />
      <div className="bg-white border border-garis rounded-2xl mt-4 overflow-x-auto">
        <table className="jadual w-full text-sm">
          <thead className="text-left text-kelabu"><tr><th className="p-3">Nama</th><th className="p-3">No. ahli</th><th className="p-3">Telefon</th><th className="p-3">Khairat</th><th className="p-3">Keluarga</th><th className="p-3">Daftar</th></tr></thead>
          <tbody>
            {shown.map((m) => {
              const k = khairat[m.uid];
              const ok = (k?.paidYears || []).includes(year);
              return (
                <tr key={m.id} className="border-t border-[#EFEADD]">
                  <td className="p-3"><div className="font-bold">{m.name}</div><div className="text-kelabu">{m.email}</div></td>
                  <td className="p-3" data-label="No. ahli">{m.memberNo}</td>
                  <td className="p-3" data-label="Telefon">{m.phone || '-'}</td>
                  <td className="p-3" data-label="Khairat"><span className={`text-xs font-bold rounded px-2 py-1 ${ok ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#FFF4DC] text-[#8A5A10]'}`}>{ok ? `${year} dibayar` : `${year} belum`}</span></td>
                  <td className="p-3" data-label="Keluarga">{(k?.family || []).length} orang{(k?.family || []).some((f) => f.hubungan === 'Anak') ? `, ${(k.family || []).filter((f) => f.hubungan === 'Anak').length} anak` : ''}</td>
                  <td className="p-3" data-label="Daftar">{fmtDate(m.joinedAt?.toDate())}</td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan="6" className="p-6 text-kelabu">Belum ada ahli kariah. Kongsi pautan daftar dari Profil masjid.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
