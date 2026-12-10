import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import { call, db, storage } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';

const VERIFY_ROLES = ['bendahari', 'penolong_bendahari'];
const STATUS = {
  direkod: ['Direkod', 'bg-hijau-muda text-[#0B4A3A]'],
  menunggu: ['Menunggu (rekod lama)', 'bg-[#FFF4DC] text-[#8A5A10]'],
  disahkan: ['Disahkan', 'bg-hijau-muda text-[#0B4A3A]'],
  ditolak: ['Ditolak', 'bg-[#FBE6E0] text-[#9A3412]'],
  dibatalkan: ['Dibatalkan', 'bg-[#FBE6E0] text-[#9A3412]'],
};

export async function openFile(path) {
  const url = await getDownloadURL(ref(storage, path));
  window.open(url, '_blank', 'noopener');
}

// Derma yang dilapor ahli kariah ("Saya dah derma"): semak dengan penyata bank, kemudian sahkan
export default function DermaKariah() {
  const { masjidId, role } = useAuth();
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('semua');
  const [msg, setMsg] = useState('');
  const canVerify = VERIFY_ROLES.includes(role);
  const canReverse = role === 'bendahari';

  useEffect(() => {
    const q = query(collection(db, 'donations'), where('masjidId', '==', masjidId), orderBy('createdAt', 'desc'), limit(200));
    return onSnapshot(q, (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  async function verify(d, approve) {
    setMsg('');
    let kind = 'qr';
    let reason = '';
    if (approve) {
      if (!confirm(`Sahkan derma ${rm(d.amountSen)} daripada ${d.name} ke ${d.fundName}? Pastikan jumlah ini ada dalam penyata bank. Ia akan direkod sebagai kutipan.`)) return;
    } else {
      reason = prompt('Sebab ditolak? (contoh: tidak dijumpai dalam penyata bank)');
      if (reason === null) return;
    }
    try { await call('verifyDonation', { donationId: d.id, approve, kind, reason }); setMsg(approve ? 'Derma disahkan dan direkod sebagai kutipan.' : 'Derma ditolak.'); }
    catch (e) { setMsg(e.message || 'Gagal.'); }
  }

  async function reverse(d) {
    const reason = prompt(`Batalkan derma ${rm(d.amountSen)} daripada ${d.name}? Hanya jika TIDAK dijumpai dalam penyata bank. Nyatakan sebab:`, 'Tidak dijumpai dalam penyata bank');
    if (reason === null) return;
    setMsg('');
    try { await call('reverseDonation', { donationId: d.id, reason }); setMsg('Derma dibatalkan. Entri pembalikan direkod dalam buku tunai.'); }
    catch (e) { setMsg(e.message || 'Gagal membatalkan.'); }
  }

  const pendingCount = rows.filter((r) => r.status === 'menunggu').length;
  const shown = rows.filter((r) => (tab === 'semua' ? true : r.status === 'menunggu'));

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Derma kariah</h1>
      <p className="text-kelabu mt-1">Derma ahli kariah terus direkod sebagai kutipan. Bendahari hanya perlu bertindak jika sesuatu derma QR tidak dijumpai dalam penyata bank. Bayaran Billplz disahkan oleh bank secara automatik.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}
      <div className="flex gap-2 mt-4">
        {[['semua', 'Semua derma'], ...(pendingCount ? [['menunggu', `Rekod lama menunggu (${pendingCount})`]] : [])].map(([v, l]) => (
          <button key={v} onClick={() => setTab(v)} className={`min-h-11 px-4 rounded-lg font-bold ${tab === v ? 'bg-hijau text-white' : 'bg-white border border-[#CFC8B6]'}`}>{l}</button>
        ))}
      </div>
      <div className="bg-white border border-garis rounded-2xl mt-4 overflow-x-auto">
        <table className="jadual w-full text-sm">
          <thead className="text-left text-kelabu"><tr><th className="p-3">Penderma</th><th className="p-3">Tabung</th><th className="p-3">Tarikh</th><th className="p-3 text-right">Jumlah</th><th className="p-3">Status</th><th className="p-3">Tindakan</th></tr></thead>
          <tbody>
            {shown.map((d) => {
              const [label, style] = STATUS[d.status] || STATUS.menunggu;
              return (
                <tr key={d.id} className="border-t border-[#EFEADD] align-top">
                  <td className="p-3"><div className="font-bold">{d.name}</div><div className="text-kelabu">{d.memberNo}</div>{d.note && <div className="text-kelabu">"{d.note}"</div>}</td>
                  <td className="p-3" data-label="Tabung">{d.fundName}<div className="text-kelabu">{d.via === 'billplz' ? 'Billplz' : 'QR DuitNow'}</div>{d.khairatYear ? <div className="text-kelabu">Yuran khairat {d.khairatYear}</div> : null}</td>
                  <td className="p-3" data-label="Tarikh">{fmtDate(d.date?.toDate())}</td>
                  <td className="p-3 text-right font-bold" data-label="Jumlah">{rm(d.amountSen)}</td>
                  <td className="p-3 max-md:!pt-2"><span className={`text-xs font-bold rounded px-2 py-1 ${style}`}>{label}</span>{d.reason && <div className="text-kelabu mt-1">{d.reason}</div>}</td>
                  <td className="p-3 whitespace-nowrap max-md:!pt-2">
                    <div className="flex flex-wrap gap-2">
                      {d.receiptPath && <button onClick={() => openFile(d.receiptPath)} className="min-h-10 px-3 rounded-lg border border-[#CFC8B6] font-bold">Resit</button>}
                      {canReverse && d.status === 'direkod' && d.via !== 'billplz' && (
                        <button onClick={() => reverse(d)} className="min-h-10 px-3 rounded-lg border border-[#CFC8B6] text-[#9A3412] font-bold">Batalkan</button>
                      )}
                      {canVerify && d.status === 'menunggu' && <>
                        <button onClick={() => verify(d, true)} className="min-h-10 px-3 rounded-lg bg-hijau text-white font-bold">Sahkan</button>
                        <button onClick={() => verify(d, false)} className="min-h-10 px-3 rounded-lg border border-[#CFC8B6] text-[#9A3412] font-bold">Tolak</button>
                      </>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan="6" className="p-6 text-kelabu">Tiada rekod.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
