import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';

const KINDS = [
  { kind: 'peti', label: 'Buka peti tabung', note: 'Kiraan wang dari peti. Rekod nama saksi yang hadir.' },
  { kind: 'qr', label: 'QR DuitNow', note: 'Jumlah QR bagi tabung ini, ikut penyata bank.' },
  { kind: 'bank', label: 'Pindahan bank', note: 'Derma terus ke akaun bank masjid.' },
  { kind: 'tunai', label: 'Tunai di kaunter', note: 'Derma tunai yang diberi resit.' },
];
const KIND_LABEL = { ...Object.fromEntries(KINDS.map((k) => [k.kind, k.label])), online: 'Bayaran dalam talian (Billplz)' };
const RECORD_ROLES = ['penolong_bendahari', 'bendahari'];

// Tarikh hari ini dalam waktu Malaysia, 'YYYY-MM-DD'
const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export default function Kutipan() {
  const { masjidId, role } = useAuth();
  const [funds, setFunds] = useState([]);
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name'));
    return onSnapshot(q, (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  useEffect(() => {
    const q = query(collection(db, 'collections'), where('masjidId', '==', masjidId), orderBy('date', 'desc'), limit(100));
    return onSnapshot(q, (s) => setRows(s.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, date: x.date?.toDate() || null };
    })));
  }, [masjidId]);

  // Jumlah bulan ini (waktu Malaysia)
  const monthTotal = useMemo(() => {
    const ym = todayMyt().slice(0, 7);
    return rows.filter((r) => r.date && new Date(r.date.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 7) === ym)
      .reduce((sum, r) => sum + r.amountSen, 0);
  }, [rows]);

  const fundName = (id) => funds.find((f) => f.id === id)?.name || '-';

  async function record(data) {
    setMsg('');
    try {
      await call('recordCollection', { masjidId, ...data });
      setMsg(`Kutipan ${rm(data.amountSen)} direkod ke ${fundName(data.fundId)}.`);
      return true;
    } catch (e) { setMsg(e.message || 'Gagal merekod kutipan.'); return false; }
  }

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Kutipan</h1>
      <p className="text-kelabu mt-1">Duit masuk ke dana masjid. Setiap kutipan terus menambah baki dana dan direkod dalam buku tunai.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}

      <div className="flex flex-wrap gap-5 mt-5 items-start">
        <div style={{ flex: '999 1 520px' }} className="min-w-0">
          <div className="bg-white border border-garis rounded-2xl p-4 md:p-5">
            <div className="text-sm text-kelabu">Jumlah kutipan bulan ini</div>
            <div className="text-2xl md:text-3xl font-extrabold text-hijau mt-1">{rm(monthTotal)}</div>
          </div>
          <div className="bg-white border border-garis rounded-2xl mt-4 overflow-x-auto">
            <table className="jadual w-full text-sm">
              <thead className="text-left text-kelabu">
                <tr><th className="p-3">Tarikh</th><th className="p-3">Jenis</th><th className="p-3">Dana</th><th className="p-3">Rujukan</th><th className="p-3 text-right">Jumlah</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-[#EFEADD] align-top">
                    <td className="p-3 whitespace-nowrap max-md:text-kelabu">{fmtDate(r.date)}</td>
                    <td className="p-3">
                      {KIND_LABEL[r.kind]}
                      {r.description && <div className="text-kelabu">{r.description}</div>}
                      {r.witnessNames?.length > 0 && <div className="text-kelabu">Saksi: {r.witnessNames.join(', ')}</div>}
                    </td>
                    <td className="p-3" data-label="Dana">{fundName(r.fundId)}</td>
                    <td className="p-3 text-kelabu">
                      {r.receiptNo && <div>Resit {r.receiptNo}</div>}
                      {r.slipNo && <div>Slip {r.slipNo}</div>}
                    </td>
                    <td className="p-3 text-right font-bold" data-label="Jumlah">{rm(r.amountSen)}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan="5" className="p-6 text-kelabu">Belum ada kutipan.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        {RECORD_ROLES.includes(role) && <CollectionForm funds={funds} onSubmit={record} />}
      </div>
    </div>
  );
}

function CollectionForm({ funds, onSubmit }) {
  const blank = { kind: 'peti', fundId: '', amount: '', date: todayMyt(), witnesses: '', slipNo: '', receiptNo: '', description: '' };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const chosen = KINDS.find((k) => k.kind === form.kind);

  async function submit(e) {
    e.preventDefault();
    const amountSen = toSen(form.amount);
    if (!amountSen) return setErr('Jumlah tidak sah. Contoh: 1250.50');
    setErr(''); setBusy(true);
    const ok = await onSubmit({
      kind: form.kind, fundId: form.fundId, amountSen, date: form.date,
      witnessNames: form.kind === 'peti' ? form.witnesses.split(',') : [],
      slipNo: form.slipNo, receiptNo: form.receiptNo, description: form.description,
    });
    setBusy(false);
    if (ok) setForm({ ...blank, kind: form.kind, fundId: form.fundId });
  }

  const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';
  return (
    <form onSubmit={submit} className="bg-white border border-garis rounded-2xl p-4 md:p-5 grid gap-3" style={{ flex: '1 1 320px' }}>
      <h2 className="text-lg font-extrabold">Rekod kutipan</h2>
      <div className="grid grid-cols-2 gap-2">
        {KINDS.map((k) => (
          <button type="button" key={k.kind} onClick={() => setForm({ ...form, kind: k.kind })}
            className={`min-h-11 rounded-lg text-sm font-bold px-2 ${form.kind === k.kind ? 'bg-hijau-muda border-2 border-hijau text-[#0B4A3A]' : 'border border-[#CFC8B6]'}`}>
            {k.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-kelabu">{chosen.note}</p>
      <label className="text-sm font-bold">Dana
        <select required value={form.fundId} onChange={set('fundId')} className={input}>
          <option value="">Pilih dana</option>
          {funds.filter((f) => f.active).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-bold">Jumlah (RM)<input required inputMode="decimal" value={form.amount} onChange={set('amount')} className={input} /></label>
        <label className="text-sm font-bold">Tarikh<input required type="date" max={todayMyt()} value={form.date} onChange={set('date')} className={input} /></label>
      </div>
      {form.kind === 'peti' && (
        <label className="text-sm font-bold">Nama saksi <span className="font-medium text-kelabu">(pisahkan dengan koma)</span>
          <input value={form.witnesses} onChange={set('witnesses')} placeholder="En. Kamal, Pn. Salmah, En. Zainal" className={input} />
        </label>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-bold">No. resit<input value={form.receiptNo} onChange={set('receiptNo')} className={input} /></label>
        <label className="text-sm font-bold">No. slip bank-in<input value={form.slipNo} onChange={set('slipNo')} className={input} /></label>
      </div>
      <label className="text-sm font-bold">Catatan <span className="font-medium text-kelabu">(pilihan)</span>
        <input value={form.description} onChange={set('description')} placeholder="contoh: Kutipan Jumaat 4 Dis" className={input} />
      </label>
      {err && <p className="text-sm text-[#9A3412]">{err}</p>}
      <button disabled={busy} className="min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">
        {busy ? 'Merekod…' : 'Rekod kutipan'}
      </button>
    </form>
  );
}
