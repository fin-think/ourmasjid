import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { toSen } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';
import { uploadFile } from '../lib/image.js';
import { openFile } from './DermaKariah.jsx';

const REVIEW_ROLES = ['setiausaha', 'pengerusi'];
const STATUS = {
  baharu: ['Baharu', 'bg-[#FFF4DC] text-[#8A5A10]'],
  lawatan: ['Lawatan dijadualkan', 'bg-[#FFF4DC] text-[#8A5A10]'],
  lulus: ['Lulus, tabung dibuka', 'bg-hijau-muda text-[#0B4A3A]'],
  selesai: ['Selesai', 'bg-hijau-muda text-[#0B4A3A]'],
  ditolak: ['Ditolak', 'bg-[#FBE6E0] text-[#9A3412]'],
};
const TABS = [['aktif', 'Perlu tindakan'], ['lulus', 'Lulus'], ['tutup', 'Selesai / ditolak']];
const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';

export default function AduanAjk() {
  const { masjidId, role } = useAuth();
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('aktif');
  const [selId, setSelId] = useState(null);
  const [msg, setMsg] = useState('');
  const canReview = REVIEW_ROLES.includes(role);

  useEffect(() => onSnapshot(query(collection(db, 'aduan'), where('masjidId', '==', masjidId), orderBy('createdAt', 'desc')),
    (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [masjidId]);

  const inTab = (a) => (tab === 'aktif' ? ['baharu', 'lawatan'].includes(a.status) : tab === 'lulus' ? a.status === 'lulus' : ['selesai', 'ditolak'].includes(a.status));
  const shown = rows.filter(inTab);
  const sel = rows.find((a) => a.id === selId) || null;

  async function act(data, ok) {
    setMsg('');
    try { await call('reviewAduan', { aduanId: sel.id, ...data }); setMsg(ok); return true; }
    catch (e) { setMsg(e.message || 'Tindakan gagal.'); return false; }
  }

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Aduan Prihatin</h1>
      <p className="text-kelabu mt-1">Permohonan bantuan daripada ahli kariah. Nilai dan lawat sebelum meluluskan; kelulusan membuka tabung khas yang dipapar kepada ahli kariah.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}
      <div className="flex flex-wrap gap-2 mt-4">
        {TABS.map(([v, l]) => (
          <button key={v} onClick={() => { setTab(v); setSelId(null); }} className={`min-h-11 px-4 rounded-lg font-bold ${tab === v ? 'bg-hijau text-white' : 'bg-white border border-[#CFC8B6]'}`}>
            {l} ({rows.filter((a) => (v === 'aktif' ? ['baharu', 'lawatan'].includes(a.status) : v === 'lulus' ? a.status === 'lulus' : ['selesai', 'ditolak'].includes(a.status))).length})
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-5 mt-4 items-start">
        <div className="grid gap-2 w-full md:w-80 md:flex-none">
          {shown.map((a) => {
            const [label, style] = STATUS[a.status];
            return (
              <button key={a.id} onClick={() => setSelId(a.id)}
                className={`text-left rounded-2xl p-4 ${sel?.id === a.id ? 'bg-hijau-muda border-2 border-hijau' : 'bg-white border border-garis'}`}>
                <div className="flex justify-between gap-2"><span className="text-xs font-bold text-[#8A5A10]">{a.kekerapan === 'berulang' ? 'BERULANG' : 'SEKALI'} · {a.jenis === 'kewangan' ? 'KEWANGAN' : 'BUKAN KEWANGAN'}</span><span className="text-xs text-kelabu">{fmtDate(a.createdAt?.toDate())}</span></div>
                <div className="font-extrabold mt-1">{a.beneficiaryName}</div>
                <div className="text-sm text-kelabu">{a.forSelf ? 'Memohon untuk diri sendiri' : `Dimohon oleh ${a.reporterName}`}</div>
                <span className={`inline-block mt-2 text-xs font-bold rounded px-2 py-1 ${style}`}>{label}</span>
              </button>
            );
          })}
          {shown.length === 0 && <p className="text-kelabu">Tiada aduan.</p>}
        </div>

        {sel && <Detail key={sel.id} a={sel} canReview={canReview} act={act} masjidId={masjidId} />}
      </div>
    </div>
  );
}

function Detail({ a, canReview, act, masjidId }) {
  const [mode, setMode] = useState(null); // lawatan | lulus | tolak | selesai
  const [f, setF] = useState({ visitDate: '', visitNote: '', title: a.beneficiaryName, summary: '', target: '', exempt: false, reason: '', reportNote: '' });
  const [proofs, setProofs] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const [label, style] = STATUS[a.status];

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    let ok = false;
    if (mode === 'lawatan') ok = await act({ action: 'lawatan', visitDate: f.visitDate, visitNote: f.visitNote }, 'Lawatan dijadualkan.');
    if (mode === 'tolak') ok = await act({ action: 'tolak', reason: f.reason }, 'Aduan ditolak.');
    if (mode === 'lulus') {
      const targetSen = f.target ? toSen(f.target) : null;
      ok = await act({ action: 'lulus', title: f.title, summary: f.summary, targetSen, exemptAttendance: f.exempt }, 'Aduan diluluskan. Tabung khas dibuka dan dipapar kepada ahli kariah.');
    }
    if (mode === 'selesai') {
      try {
        const proofPaths = [];
        for (const p of proofs.slice(0, 4)) proofPaths.push(await uploadFile(`masjids/${masjidId}/bukti`, p));
        ok = await act({ action: 'selesai', reportNote: f.reportNote, proofPaths }, 'Bantuan ditanda selesai. Laporan dipapar kepada ahli kariah.');
      } catch { ok = false; }
    }
    setBusy(false);
    if (ok) setMode(null);
  }

  return (
    <div className="bg-white border border-garis rounded-2xl p-4 md:p-6 grid gap-4 min-w-0" style={{ flex: '999 1 420px' }}>
      <div>
        <div className="text-xs font-bold text-[#8A5A10]">{a.kekerapan === 'berulang' ? 'BERULANG' : 'SEKALI'} · {a.jenis === 'kewangan' ? 'KEWANGAN' : 'BUKAN KEWANGAN'} · {a.forSelf ? 'DIRI SENDIRI' : 'PIHAK LAIN'}</div>
        <div className="text-xl font-extrabold mt-1">{a.beneficiaryName}</div>
        <div className="text-sm text-kelabu">Pemohon: {a.reporterName} ({a.reporterNo}){a.phone ? ` · ${a.phone}` : ''}</div>
        <span className={`inline-block mt-2 text-xs font-bold rounded px-2 py-1 ${style}`}>{label}</span>
      </div>
      <p className="leading-relaxed whitespace-pre-line">{a.butiran}</p>
      {a.photoPaths?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {a.photoPaths.map((p, i) => <button key={p} onClick={() => openFile(p)} className="min-h-10 px-3 rounded-lg border border-[#CFC8B6] font-bold">Gambar {i + 1}</button>)}
        </div>
      )}
      {a.bank && <div className="border border-[#EFEADD] rounded-xl p-3 text-sm leading-relaxed"><b>Akaun bank penerima</b><br />{a.bank.holder || '-'} · {a.bank.bank || '-'} · {a.bank.account || '-'}<br /><span className="text-kelabu">Bayar melalui baucar selepas tabung khas mencapai jumlah.</span></div>}
      {a.visitDate && <div className="text-sm"><b>Lawatan:</b> {a.visitDate}{a.visitNote ? ` · ${a.visitNote}` : ''}</div>}
      {a.status === 'ditolak' && <div className="text-sm"><b>Sebab ditolak:</b> {a.reason}</div>}
      {a.status === 'lulus' && a.kekerapan === 'berulang' && <div className="text-sm p-3 rounded-xl bg-[#FFF4DC]">{a.exemptAttendance ? 'Dikecualikan daripada syarat hadir Jumaat.' : 'Syarat: hadir ke masjid setiap Jumaat untuk menerima bantuan.'}</div>}

      {canReview && !mode && (
        <div className="flex flex-wrap gap-2">
          {['baharu', 'lawatan'].includes(a.status) && <>
            <button onClick={() => setMode('lawatan')} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Jadualkan lawatan</button>
            <button onClick={() => setMode('lulus')} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-extrabold">Lulus dan buka tabung khas</button>
            <button onClick={() => setMode('tolak')} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] text-[#9A3412] font-bold">Tolak</button>
          </>}
          {a.status === 'lulus' && <button onClick={() => setMode('selesai')} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-extrabold">Tandakan selesai + gambar bukti</button>}
        </div>
      )}

      {mode && (
        <form onSubmit={submit} className="grid gap-3 border-t border-[#EFEADD] pt-4">
          {mode === 'lawatan' && <>
            <label className="text-sm font-bold">Tarikh lawatan<input type="date" required value={f.visitDate} onChange={set('visitDate')} className={input} /></label>
            <label className="text-sm font-bold">Catatan (contoh: siapa yang melawat)<input value={f.visitNote} onChange={set('visitNote')} className={input} /></label>
          </>}
          {mode === 'tolak' && <label className="text-sm font-bold">Sebab ditolak (dipapar kepada pemohon)<input required value={f.reason} onChange={set('reason')} className={input} /></label>}
          {mode === 'lulus' && <>
            <label className="text-sm font-bold">Tajuk kes (dipapar kepada semua ahli kariah)<input required value={f.title} onChange={set('title')} className={input} /></label>
            <p className="text-sm text-kelabu -mt-2">Pertimbangkan privasi penerima: boleh guna nama ringkas seperti "Pn. A".</p>
            <label className="text-sm font-bold">Ringkasan keperluan<textarea rows="3" value={f.summary} onChange={set('summary')} className={`${input} py-2`} /></label>
            <label className="text-sm font-bold">Sasaran kutipan RM (pilihan)<input inputMode="decimal" value={f.target} onChange={set('target')} className={input} /></label>
            {a.kekerapan === 'berulang' && <label className="flex items-center gap-3 text-sm min-h-11"><input type="checkbox" checked={f.exempt} onChange={set('exempt')} className="w-5 h-5 accent-[#0F5C4A]" />Kecualikan syarat hadir Jumaat (uzur / OKU)</label>}
          </>}
          {mode === 'selesai' && <>
            <label className="text-sm font-bold">Laporan penyerahan (dipapar kepada ahli kariah)<textarea required rows="3" value={f.reportNote} onChange={set('reportNote')} className={`${input} py-2`} /></label>
            <label className="text-sm font-bold">Gambar bukti penyerahan (maksimum 4)
              <input type="file" accept="image/*" multiple onChange={(e) => setProofs([...(e.target.files || [])].slice(0, 4))} className="mt-1 w-full text-sm" />
            </label>
            <p className="text-sm text-kelabu -mt-2">Pastikan bayaran kepada penerima sudah dibuat melalui baucar.</p>
          </>}
          <div className="flex gap-2">
            <button disabled={busy} className="min-h-11 px-5 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
            <button type="button" onClick={() => setMode(null)} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
          </div>
        </form>
      )}
    </div>
  );
}
