import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';

export default function Dashboard() {
  const { masjidId } = useAuth();
  const [funds, setFunds] = useState([]);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const q = query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name'));
    return onSnapshot(q, (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  useEffect(() => {
    const q = query(collection(db, 'vouchers'), where('masjidId', '==', masjidId),
      where('status', 'in', ['menunggu_semakan', 'menunggu_kelulusan']));
    return onSnapshot(q, (s) => setPending(s.size));
  }, [masjidId]);

  const total = funds.reduce((sum, f) => sum + (f.balanceSen || 0), 0);

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Dashboard</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
        <div className="bg-white border border-garis rounded-2xl p-4 md:p-5">
          <div className="text-3xl md:text-4xl font-extrabold text-hijau">{pending}</div>
          <div className="font-bold mt-1">Baucar menunggu tindakan</div>
        </div>
        <div className="bg-white border border-garis rounded-2xl p-4 md:p-5">
          <div className="text-3xl md:text-4xl font-extrabold">{rm(total)}</div>
          <div className="font-bold mt-1">Jumlah baki semua dana</div>
        </div>
      </div>
      <div className="bg-white border border-garis rounded-2xl p-4 md:p-5 mt-4">
        <h2 className="text-lg font-extrabold">Baki mengikut dana</h2>
        {funds.length === 0 && <p className="text-kelabu mt-3">Belum ada dana.</p>}
        {funds.map((f) => (
          <div key={f.id} className="flex justify-between py-3 border-b border-[#EFEADD] last:border-0">
            <div>
              {f.name}
              {f.restricted && <span className="ml-2 text-xs font-bold text-[#8A5A10] bg-[#FFF4DC] rounded px-2 py-0.5">Terikat</span>}
            </div>
            <div className="font-bold">{rm(f.balanceSen)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
