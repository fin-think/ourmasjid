import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';
import { useKariah, Card, Notice, inputCls } from './context.jsx';
import { useDoc, useList, myDonationsQuery, yearMyt } from './data.js';

const HUBUNGAN = ['Diri sendiri', 'Isteri', 'Suami', 'Anak', 'Ibu', 'Bapa', 'Ibu mertua', 'Bapa mertua', 'Lain-lain'];

export default function Khairat() {
  const { user } = useAuth();
  const { masjidId, masjid, ak } = useKariah();
  const k = useDoc(['khairat', `${masjidId}_${user.uid}`], [masjidId, user.uid]);
  const khairatFunds = useList(() => query(collection(db, 'funds'), where('masjidId', '==', masjidId), where('type', '==', 'khairat')), [masjidId]) || [];
  const donations = useList(() => myDonationsQuery(masjidId, user.uid), [masjidId, user.uid]) || [];
  const year = yearMyt();
  const fund = khairatFunds.find((f) => f.active);
  const paidYears = [...(k?.paidYears || [])].sort((a, b) => b - a);
  const paidNow = paidYears.includes(year);
  const pending = donations.filter((d) => d.khairatYear && d.status === 'menunggu');
  const pendingNow = pending.some((d) => d.khairatYear === year);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-extrabold">Khairat kematian</h1>
        <p className="text-[15px] text-kelabu mt-1">Rekod yuran dan ahli keluarga yang dilindungi.</p>
      </div>

      <div className="bg-hijau text-white rounded-2xl p-4">
        <div className="flex justify-between items-center">
          <div className="text-sm text-white/80">No. ahli</div>
          <div className={`text-sm font-extrabold rounded-lg px-3 py-1 ${paidNow ? 'bg-emas text-teks' : 'bg-white/20'}`}>{paidNow ? 'Aktif' : pendingNow ? 'Menunggu semakan' : 'Belum bayar'}</div>
        </div>
        <div className="text-2xl font-extrabold tracking-wide mt-1">{ak?.memberNo || '-'}</div>
        <div className="text-sm text-white/85 mt-1">{paidNow ? `Yuran ${year} sudah dibayar` : `Yuran tahun ${year}: ${masjid?.khairatFeeSen ? rm(masjid.khairatFeeSen) : 'belum ditetapkan masjid'}`}</div>
      </div>

      {!paidNow && !pendingNow && (
        fund
          ? <Link to={`/kariah/infaq/${fund.id}?tahun=${year}`} className="min-h-13 py-3 rounded-2xl bg-hijau text-white text-[17px] font-extrabold flex items-center justify-center">Bayar yuran {year}</Link>
          : <Notice>Tabung khairat belum dibuka oleh masjid.</Notice>
      )}

      <div className="text-sm font-extrabold text-kelabu mt-1">REKOD BAYARAN YURAN</div>
      <Card className="p-0 overflow-hidden">
        {pending.map((d) => (
          <div key={d.id} className="flex justify-between items-center px-4 py-3 border-b border-[#EFEADD]">
            <div className="font-bold">Yuran {d.khairatYear}</div><div className="text-sm font-bold text-[#8A5A10]">Menunggu semakan</div>
          </div>
        ))}
        {paidYears.map((y) => (
          <div key={y} className="flex justify-between items-center px-4 py-3 border-b border-[#EFEADD] last:border-0">
            <div className="font-bold">Yuran {y}</div><div className="text-sm font-bold text-[#0B4A3A]">Dibayar</div>
          </div>
        ))}
        {paidYears.length === 0 && pending.length === 0 && <div className="px-4 py-3 text-kelabu">Belum ada rekod.</div>}
      </Card>

      <Family masjidId={masjidId} initial={k?.family} loaded={k !== undefined} />
    </div>
  );
}

function Family({ masjidId, initial, loaded }) {
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (loaded && !editing) setRows(initial || []); }, [loaded, initial, editing]);

  const set = (i, key) => (e) => setRows(rows.map((r, j) => (j === i ? { ...r, [key]: e.target.value } : r)));

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await call('saveKhairatFamily', {
        masjidId,
        family: rows.filter((r) => r.name?.trim()).map((r) => ({ id: r.id, name: r.name.trim(), hubungan: r.hubungan || '', birthYear: r.birthYear ? Number(r.birthYear) : null })),
      });
      setEditing(false); setMsg({ tone: 'ok', text: 'Senarai keluarga disimpan.' });
    } catch (e) { setMsg({ tone: 'error', text: e.message || 'Gagal menyimpan.' }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="flex justify-between items-center mt-1">
        <div className="text-sm font-extrabold text-kelabu">AHLI KELUARGA ({rows.length})</div>
        {!editing && <button onClick={() => setEditing(true)} className="min-h-11 px-2 font-bold text-hijau">Ubah</button>}
      </div>
      <p className="text-sm text-kelabu -mt-2">Diisi sekali dan digunakan di seluruh portal. Ahli dengan hubungan <b>Anak</b> boleh mengumpul mata dalam kempen masjid.</p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {!editing ? (
        <Card className="p-0 overflow-hidden">
          {rows.map((r, i) => (
            <div key={i} className="flex justify-between items-center px-4 py-3 border-b border-[#EFEADD] last:border-0">
              <div className="font-bold">{r.name}</div><div className="text-sm text-kelabu">{r.hubungan}{r.birthYear ? ` · ${r.birthYear}` : ''}</div>
            </div>
          ))}
          {rows.length === 0 && <div className="px-4 py-3 text-kelabu">Tekan Ubah untuk menambah ahli keluarga yang dilindungi khairat.</div>}
        </Card>
      ) : (
        <div className="grid gap-3">
          {rows.map((r, i) => (
            <Card key={i} className="grid gap-2">
              <label className="text-sm font-bold">Nama<input value={r.name || ''} onChange={set(i, 'name')} className={inputCls} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm font-bold">Hubungan
                  <select value={r.hubungan || ''} onChange={set(i, 'hubungan')} className={inputCls}>
                    <option value="">Pilih</option>
                    {HUBUNGAN.map((h) => <option key={h}>{h}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold">Tahun lahir<input inputMode="numeric" value={r.birthYear || ''} onChange={set(i, 'birthYear')} className={inputCls} /></label>
              </div>
              <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="min-h-11 text-left font-bold text-[#9A3412]">Buang</button>
            </Card>
          ))}
          <button onClick={() => setRows([...rows, { name: '', hubungan: '', birthYear: '' }])} className="min-h-12 rounded-xl border-2 border-dashed border-[#CFC8B6] font-bold">+ Tambah ahli keluarga</button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setEditing(false); setRows(initial || []); }} className="min-h-12 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
            <button onClick={save} disabled={busy} className="min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          </div>
        </div>
      )}
    </>
  );
}
