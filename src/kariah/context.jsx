import { createContext, useContext, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';

const KariahContext = createContext(null);

// Masjid aktif bagi ahli kariah, dokumen masjid dan rekod ahli (ahliKariah)
export function KariahProvider({ children }) {
  const { user, kariah } = useAuth();
  const ids = Object.keys(kariah || {});
  const saved = localStorage.getItem('kariahMasjidId');
  const [masjidId, setMasjidId] = useState(saved && ids.includes(saved) ? saved : ids[0] || null);
  const [masjid, setMasjid] = useState(null);
  const [ak, setAk] = useState(null);

  useEffect(() => {
    if (!masjidId && ids[0]) setMasjidId(ids[0]);
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!masjidId) return;
    return onSnapshot(doc(db, 'masjids', masjidId), (s) => setMasjid(s.exists() ? { id: s.id, ...s.data() } : null));
  }, [masjidId]);

  useEffect(() => {
    if (!masjidId || !user) return;
    return onSnapshot(doc(db, 'ahliKariah', `${masjidId}_${user.uid}`), (s) => setAk(s.exists() ? s.data() : null), () => setAk(null));
  }, [masjidId, user]);

  const pick = (id) => { localStorage.setItem('kariahMasjidId', id); setMasjidId(id); };
  return <KariahContext.Provider value={{ masjidId, masjid, ak, masjidIds: ids, pick }}>{children}</KariahContext.Provider>;
}

export const useKariah = () => useContext(KariahContext);

// Komponen kecil yang dikongsi skrin AK
export function Card({ children, className = '' }) {
  return <div className={`bg-white border border-garis rounded-2xl p-4 ${className}`}>{children}</div>;
}


export function Notice({ children, tone = 'info' }) {
  const style = tone === 'error' ? 'bg-[#FBE6E0] text-[#9A3412]' : tone === 'ok' ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-white border border-garis';
  return <p className={`p-3 rounded-xl text-[15px] ${style}`}>{children}</p>;
}

export const inputCls = 'mt-1 w-full min-h-12 border border-[#CFC8B6] rounded-xl px-3 bg-white text-base';
export const btnPrimary = 'w-full min-h-13 py-3 rounded-2xl bg-hijau text-white text-[17px] font-extrabold disabled:opacity-60';
export const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
