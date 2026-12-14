import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';

const EDIT_ROLES = ['bendahari', 'setiausaha'];
// [kategori, label, jangka hayat lalai (tahun)]
const CATEGORIES = [
  ['tanah', 'Tanah', 0], ['bangunan', 'Bangunan', 50], ['kenderaan', 'Kenderaan', 5],
  ['peralatan', 'Peralatan (PA system, penghawa dingin)', 5], ['perabot', 'Perabot dan kelengkapan', 10],
  ['ict', 'Komputer dan ICT', 3], ['lain', 'Lain-lain', 5],
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map(([k, l]) => [k, l]));
const SOURCES = [['beli', 'Dibeli'], ['sumbangan', 'Sumbangan barang'], ['wakaf', 'Wakaf']];
const SRC_LABEL = Object.fromEntries(SOURCES);
const input = 'mt-1 w-full min-h-11 rounded-xl border border-[#CFC8B6] px-3 bg-white font-normal';
const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const isoMyt = (d) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

// Susut nilai garis lurus mengikut bulan penuh sejak bulan perolehan, sehingga tarikh `at`
export function depreciation(a, at = new Date()) {
  const cost = a.costSen || 0;
  const life = a.usefulLifeYears || 0;
  const start = a.acquiredAt?.toDate?.() || a.acquiredAt;
  const stop = a.status === 'dilupus' && a.disposedAt ? (a.disposedAt.toDate?.() || a.disposedAt) : at;
  if (!life || !start || cost === 0) return { accSen: 0, bookSen: cost };
  const months = Math.max(0, (stop.getUTCFullYear() - start.getUTCFullYear()) * 12 + stop.getUTCMonth() - start.getUTCMonth());
  const accSen = Math.min(cost, Math.round((cost * months) / (life * 12)));
  return { accSen, bookSen: cost - accSen };
}

export default function Aset() {
  const { masjidId, role } = useAuth();
  const canEdit = EDIT_ROLES.includes(role);
  const [assets, setAssets] = useState([]);
  const [funds, setFunds] = useState([]);
  const [panel, setPanel] = useState(null); // {mode:'form', asset?} | {mode:'dispose', asset}
  const [showDisposed, setShowDisposed] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, 'assets'), where('masjidId', '==', masjidId), orderBy('no')),
      (s) => setAssets(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setAssets([]));
    const u2 = onSnapshot(query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name')),
      (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setFunds([]));
    return () => { u1(); u2(); };
  }, [masjidId]);

  const fundName = Object.fromEntries(funds.map((f) => [f.id, f.name]));
  const list = assets.filter((a) => showDisposed || a.status !== 'dilupus');
  const totals = useMemo(() => assets.filter((a) => a.status !== 'dilupus').reduce((t, a) => {
    const d = depreciation(a);
    return { cost: t.cost + (a.costSen || 0), acc: t.acc + d.accSen, book: t.book + d.bookSen };
  }, { cost: 0, acc: 0, book: 0 }), [assets]);

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Daftar aset</h1>
      <p className="text-kelabu mt-1">Rekod tanah, bangunan dan peralatan masjid. Susut nilai dikira secara garis lurus dan akan digunakan dalam penyata tahunan.</p>
      {msg && <p className={`mt-3 p-3 rounded-xl text-sm ${msg.tone === 'error' ? 'bg-[#FDECEA] text-[#9B2C1F]' : 'bg-hijau-muda text-[#0B4A3A]'}`}>{msg.text}</p>}

      <div className="grid grid-cols-3 gap-2 mt-4 max-w-2xl">
        {[['Kos', totals.cost], ['Susut nilai terkumpul', totals.acc], ['Nilai buku', totals.book]].map(([l, v]) => (
          <div key={l} className="bg-white border border-garis rounded-2xl p-3">
            <div className="text-xs font-bold text-kelabu">{l}</div>
            <div className="font-extrabold md:text-lg">{rm(v)}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center mt-4">
        {canEdit && <button onClick={() => { setPanel({ mode: 'form' }); setMsg(null); }} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-bold">Tambah aset</button>}
        <label className="flex items-center gap-2 text-sm font-bold min-h-11 px-2">
          <input type="checkbox" checked={showDisposed} onChange={(e) => setShowDisposed(e.target.checked)} className="w-5 h-5" /> Papar aset dilupus
        </label>
      </div>

      {panel?.mode === 'form' && <AssetForm asset={panel.asset} funds={funds} masjidId={masjidId} onDone={(text) => { setPanel(null); if (text) setMsg({ tone: 'ok', text }); }} />}
      {panel?.mode === 'dispose' && <DisposeForm asset={panel.asset} onDone={(text) => { setPanel(null); if (text) setMsg({ tone: 'ok', text }); }} />}

      <div className="bg-white border border-garis rounded-2xl overflow-x-auto mt-4">
        <table className="jadual w-full text-sm">
          <thead className="text-left text-kelabu">
            <tr><th className="p-3">Aset</th><th className="p-3">Perolehan</th><th className="p-3 text-right">Kos</th><th className="p-3 text-right">Nilai buku</th>{canEdit && <th className="p-3">Tindakan</th>}</tr>
          </thead>
          <tbody>
            {list.map((a) => {
              const d = depreciation(a);
              return (
                <tr key={a.id} className={`border-t border-[#EFEADD] align-top ${a.status === 'dilupus' ? 'opacity-60' : ''}`}>
                  <td className="p-3">
                    <div className="font-bold">{a.name}</div>
                    <div className="text-kelabu">{a.no} · {CAT_LABEL[a.category]}{a.location ? ` · ${a.location}` : ''}</div>
                    {a.status === 'dilupus' && <div className="text-[#9B2C1F] font-bold mt-1">Dilupus {fmtDate(a.disposedAt?.toDate?.())}: {a.disposalNote}</div>}
                  </td>
                  <td className="p-3" data-label="Perolehan">
                    {fmtDate(a.acquiredAt?.toDate?.())}<div className="text-kelabu">{SRC_LABEL[a.source]}{a.fundId ? ` · ${fundName[a.fundId] || ''}` : ''}{a.voucherNo ? ` · ${a.voucherNo}` : ''}</div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap" data-label="Kos">{rm(a.costSen)}<div className="text-kelabu">{a.usefulLifeYears ? `${a.usefulLifeYears} tahun` : 'Tiada susut nilai'}</div></td>
                  <td className="p-3 text-right font-bold whitespace-nowrap" data-label="Nilai buku">{rm(d.bookSen)}</td>
                  {canEdit && (
                    <td className="p-3 whitespace-nowrap max-md:-ml-2">
                      {a.status !== 'dilupus' && <>
                        <button onClick={() => setPanel({ mode: 'form', asset: a })} className="text-hijau font-bold min-h-10 px-2">Edit</button>
                        <button onClick={() => setPanel({ mode: 'dispose', asset: a })} className="text-[#9B2C1F] font-bold min-h-10 px-2">Lupus</button>
                      </>}
                    </td>
                  )}
                </tr>
              );
            })}
            {list.length === 0 && <tr><td className="p-4 text-kelabu" colSpan={5}>Belum ada aset direkod.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AssetForm({ asset, funds, masjidId, onDone }) {
  const [f, setF] = useState(() => asset ? {
    name: asset.name, category: asset.category, source: asset.source, cost: (asset.costSen / 100).toFixed(2),
    life: String(asset.usefulLifeYears ?? ''), date: isoMyt(asset.acquiredAt.toDate()), fundId: asset.fundId || '',
    voucherNo: asset.voucherNo || '', location: asset.location || '', serialNo: asset.serialNo || '', note: asset.note || '',
  } : { name: '', category: 'peralatan', source: 'beli', cost: '', life: '5', date: todayMyt(), fundId: '', voucherNo: '', location: '', serialNo: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  function setCategory(e) {
    const c = e.target.value;
    setF({ ...f, category: c, life: String(CATEGORIES.find(([k]) => k === c)[2]) });
  }

  async function save() {
    setErr('');
    const costSen = toSen(f.cost || '');
    if (!f.name.trim()) return setErr('Nama aset diperlukan.');
    if (costSen == null) return setErr(f.source === 'beli' ? 'Kos tidak sah.' : 'Masukkan nilai saksama (anggaran harga pasaran).');
    setBusy(true);
    try {
      await call('saveAsset', {
        masjidId, id: asset?.id, name: f.name, category: f.category, source: f.source, costSen,
        usefulLifeYears: f.category === 'tanah' ? 0 : Number(f.life), acquiredDate: f.date, fundId: f.fundId || null,
        voucherNo: f.voucherNo, location: f.location, serialNo: f.serialNo, note: f.note,
      });
      onDone(asset ? 'Aset dikemas kini.' : 'Aset ditambah.');
    } catch (e) { setErr(e.message || 'Gagal menyimpan.'); setBusy(false); }
  }

  return (
    <div className="mt-4 bg-white border border-garis rounded-2xl p-4 md:p-5 grid md:grid-cols-2 gap-3">
      <div className="md:col-span-2 font-extrabold">{asset ? `Edit ${asset.no}` : 'Aset baru'}</div>
      <label className="text-sm font-bold md:col-span-2">Nama aset<input value={f.name} onChange={set('name')} placeholder="Contoh: Sistem PA dewan solat utama" className={input} /></label>
      <label className="text-sm font-bold">Kategori
        <select value={f.category} onChange={setCategory} className={input}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label className="text-sm font-bold">Cara perolehan
        <select value={f.source} onChange={set('source')} className={input}>{SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label className="text-sm font-bold">{f.source === 'beli' ? 'Kos (RM)' : 'Nilai saksama (RM)'}<input inputMode="decimal" value={f.cost} onChange={set('cost')} className={input} /></label>
      <label className="text-sm font-bold">Tarikh perolehan<input type="date" max={todayMyt()} value={f.date} onChange={set('date')} className={input} /></label>
      {f.category !== 'tanah' && <label className="text-sm font-bold">Jangka hayat (tahun)<input inputMode="numeric" value={f.life} onChange={set('life')} className={input} /></label>}
      {f.source === 'beli' && <>
        <label className="text-sm font-bold">Dibiayai oleh dana
          <select value={f.fundId} onChange={set('fundId')} className={input}><option value="">Tidak dinyatakan</option>{funds.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        <label className="text-sm font-bold">No. baucar<input value={f.voucherNo} onChange={set('voucherNo')} placeholder="BV-0001" className={input} /></label>
      </>}
      <label className="text-sm font-bold">Lokasi<input value={f.location} onChange={set('location')} className={input} /></label>
      <label className="text-sm font-bold">No. siri / no. hakmilik<input value={f.serialNo} onChange={set('serialNo')} className={input} /></label>
      <label className="text-sm font-bold md:col-span-2">Catatan<input value={f.note} onChange={set('note')} className={input} /></label>
      {err && <p className="md:col-span-2 text-sm text-[#9B2C1F] font-bold">{err}</p>}
      <div className="md:col-span-2 flex gap-2">
        <button onClick={save} disabled={busy} className="min-h-11 px-5 rounded-xl bg-hijau text-white font-bold disabled:opacity-60">Simpan</button>
        <button onClick={() => onDone()} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </div>
  );
}

function DisposeForm({ asset, onDone }) {
  const [date, setDate] = useState(todayMyt());
  const [proceeds, setProceeds] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  async function save() {
    setErr('');
    const proceedsSen = proceeds ? toSen(proceeds) : 0;
    if (proceedsSen == null) return setErr('Hasil jualan tidak sah.');
    try { await call('disposeAsset', { id: asset.id, date, proceedsSen, note }); onDone(`${asset.no} dilupuskan.`); }
    catch (e) { setErr(e.message || 'Gagal.'); }
  }
  return (
    <div className="mt-4 bg-white border border-garis rounded-2xl p-4 md:p-5 grid md:grid-cols-2 gap-3">
      <div className="md:col-span-2 font-extrabold">Lupus {asset.no}: {asset.name}</div>
      <label className="text-sm font-bold">Tarikh pelupusan<input type="date" max={todayMyt()} value={date} onChange={(e) => setDate(e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Hasil jualan (RM, jika ada)<input inputMode="decimal" value={proceeds} onChange={(e) => setProceeds(e.target.value)} placeholder="0.00" className={input} /></label>
      <label className="text-sm font-bold md:col-span-2">Cara dan sebab<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: rosak, dijual kepada pembeli besi buruk, kelulusan mesyuarat AJK 12/2026" className={input} /></label>
      <p className="md:col-span-2 text-xs text-kelabu">Wang hasil jualan perlu direkod juga melalui Kutipan supaya masuk ke dana.</p>
      {err && <p className="md:col-span-2 text-sm text-[#9B2C1F] font-bold">{err}</p>}
      <div className="md:col-span-2 flex gap-2">
        <button onClick={save} className="min-h-11 px-5 rounded-xl bg-[#9B2C1F] text-white font-bold">Lupuskan</button>
        <button onClick={() => onDone()} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </div>
  );
}
