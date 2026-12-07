import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen, STATUS_LABEL } from '../lib/format.js';

const STATUS_STYLE = {
  menunggu_semakan: 'bg-[#FFF4DC] text-[#8A5A10]',
  menunggu_kelulusan: 'bg-[#FFF4DC] text-[#8A5A10]',
  lulus_dibayar: 'bg-hijau-muda text-[#0B4A3A]',
  ditolak: 'bg-[#FBE6E0] text-[#9A3412]',
};

export default function Baucar() {
  const { masjidId, role, user } = useAuth();
  const [vouchers, setVouchers] = useState([]);
  const [funds, setFunds] = useState([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'vouchers'), where('masjidId', '==', masjidId), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (s) => setVouchers(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  useEffect(() => {
    const q = query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name'));
    return onSnapshot(q, (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  // Jalankan tindakan dan papar ralat dari Cloud Function dalam bahasa mudah
  async function run(name, data, ok) {
    setMsg('');
    try { await call(name, data); setMsg(ok); }
    catch (e) { setMsg(e.message || 'Tindakan gagal.'); }
  }

  const fundName = (id) => funds.find((f) => f.id === id)?.name || '-';
  const canMake = ['penolong_bendahari', 'bendahari'].includes(role);

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Baucar</h1>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}

      {canMake && <NewVoucher funds={funds} onSubmit={(d) => run('createVoucher', { masjidId, ...d }, 'Baucar dihantar untuk semakan.')} />}

      <div className="bg-white border border-garis rounded-2xl mt-5 overflow-x-auto">
        <table className="jadual w-full text-sm">
          <thead className="text-left text-kelabu">
            <tr><th className="p-3">No.</th><th className="p-3">Butiran</th><th className="p-3">Dana</th><th className="p-3 text-right">Jumlah</th><th className="p-3">Status</th><th className="p-3">Tindakan</th></tr>
          </thead>
          <tbody>
            {vouchers.map((v) => {
              const mine = v.makerUid === user.uid;
              return (
                <tr key={v.id} className="border-t border-[#EFEADD]">
                  <td className="p-3 font-bold">{v.no}</td>
                  <td className="p-3">{v.description}<div className="text-kelabu">{v.payee}</div></td>
                  <td className="p-3" data-label="Dana">{fundName(v.fundId)}</td>
                  <td className="p-3 text-right font-bold" data-label="Jumlah">{rm(v.amountSen)}</td>
                  <td className="p-3 max-md:!pt-2"><span className={`text-xs font-bold rounded px-2 py-1 ${STATUS_STYLE[v.status]}`}>{STATUS_LABEL[v.status]}</span></td>
                  <td className="p-3 whitespace-nowrap max-md:!pt-2">
                    {role === 'bendahari' && v.status === 'menunggu_semakan' && !mine && (
                      <Actions onYes={() => run('checkVoucher', { voucherId: v.id, approve: true }, 'Disemak, dihantar kepada Pengerusi.')}
                        onNo={(note) => run('checkVoucher', { voucherId: v.id, approve: false, note }, 'Baucar ditolak.')} yes="Sahkan" />
                    )}
                    {role === 'pengerusi' && v.status === 'menunggu_kelulusan' && !mine && (
                      <Actions onYes={() => run('approveVoucher', { voucherId: v.id, approve: true }, 'Baucar diluluskan.')}
                        onNo={(note) => run('approveVoucher', { voucherId: v.id, approve: false, note }, 'Baucar ditolak.')} yes="Lulus" />
                    )}
                  </td>
                </tr>
              );
            })}
            {vouchers.length === 0 && <tr><td colSpan="6" className="p-6 text-kelabu">Belum ada baucar.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Actions({ onYes, onNo, yes }) {
  return (
    <div className="flex gap-2">
      <button onClick={onYes} className="min-h-10 px-4 rounded-lg bg-hijau text-white font-bold">{yes}</button>
      <button onClick={() => { const n = prompt('Sebab ditolak?'); if (n !== null) onNo(n); }}
        className="min-h-10 px-4 rounded-lg border border-[#CFC8B6] text-[#9A3412] font-bold">Tolak</button>
    </div>
  );
}

function NewVoucher({ funds, onSubmit }) {
  const [form, setForm] = useState({ fundId: '', payee: '', description: '', amount: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function submit(e) {
    e.preventDefault();
    const amountSen = toSen(form.amount);
    if (!amountSen) return alert('Jumlah tidak sah. Contoh: 1250.50');
    onSubmit({ fundId: form.fundId, payee: form.payee, description: form.description, amountSen });
    setForm({ fundId: '', payee: '', description: '', amount: '' });
  }

  const input = 'w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3';
  return (
    <form onSubmit={submit} className="bg-white border border-garis rounded-2xl p-4 md:p-5 mt-5 grid gap-3 sm:grid-cols-2">
      <h2 className="sm:col-span-2 text-lg font-extrabold">Baucar baharu</h2>
      <label className="text-sm font-bold">Dana
        <select required value={form.fundId} onChange={set('fundId')} className={`${input} mt-1 bg-white`}>
          <option value="">Pilih dana</option>
          {funds.filter((f) => f.active).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-bold">Jumlah (RM)
        <input required inputMode="decimal" value={form.amount} onChange={set('amount')} className={`${input} mt-1`} />
      </label>
      <label className="text-sm font-bold">Penerima
        <input required value={form.payee} onChange={set('payee')} className={`${input} mt-1`} />
      </label>
      <label className="text-sm font-bold">Butiran
        <input required value={form.description} onChange={set('description')} className={`${input} mt-1`} />
      </label>
      <button className="sm:col-span-2 min-h-11 rounded-lg bg-hijau text-white font-extrabold">Hantar untuk semakan</button>
    </form>
  );
}
