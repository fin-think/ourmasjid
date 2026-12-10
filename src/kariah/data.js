import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';

// Langganan senarai Firestore; ralat (contoh dokumen tiada) jadi senarai kosong
export function useList(build, deps) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const q = build();
    if (!q) return;
    return onSnapshot(q, (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setRows([]));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return rows;
}

export function useDoc(path, deps) {
  const [data, setData] = useState(undefined);
  useEffect(() => {
    if (!path) return;
    return onSnapshot(doc(db, ...path), (s) => setData(s.exists() ? { id: s.id, ...s.data() } : null), () => setData(null));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
}

export const publicFundsQuery = (masjidId) => query(collection(db, 'funds'), where('masjidId', '==', masjidId), where('public', '==', true));
export const myDonationsQuery = (masjidId, uid) => query(collection(db, 'donations'), where('masjidId', '==', masjidId), where('uid', '==', uid), orderBy('createdAt', 'desc'));

export const ymMyt = (d = new Date()) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 7);
export const yearMyt = () => Number(ymMyt().slice(0, 4));

export const DONATION_STATUS = {
  direkod: ['Diterima', 'bg-hijau-muda text-[#0B4A3A]'],
  menunggu: ['Menunggu semakan', 'bg-[#FFF4DC] text-[#8A5A10]'],
  disahkan: ['Diterima', 'bg-hijau-muda text-[#0B4A3A]'],
  ditolak: ['Tidak dijumpai', 'bg-[#FBE6E0] text-[#9A3412]'],
  dibatalkan: ['Dibatalkan', 'bg-[#FBE6E0] text-[#9A3412]'],
};

// Derma yang dikira (sudah masuk dana)
export const isCounted = (d) => d.status === 'direkod' || d.status === 'disahkan';
