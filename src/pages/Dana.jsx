import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { uploadFile } from '../lib/image.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen } from '../lib/format.js';

export const FUND_TYPES = [
  { type: 'am', label: 'Am (pentadbiran)', restricted: false },
  { type: 'pembangunan', label: 'Pembangunan', restricted: false },
  { type: 'wakaf', label: 'Wakaf', restricted: true },
  { type: 'khairat', label: 'Khairat kematian', restricted: true },
  { type: 'kebajikan', label: 'Kebajikan dan asnaf', restricted: false },
  { type: 'bantuan', label: 'Bantuan khas (Aduan Prihatin)', restricted: true },
  { type: 'kempen', label: 'Kempen', restricted: true },
  { type: 'lain', label: 'Lain-lain', restricted: false },
];
const TYPE_LABEL = Object.fromEntries(FUND_TYPES.map((t) => [t.type, t.label]));
const CREATE_ROLES = ['setiausaha']; // cipta dana
const MANAGE_ROLES = ['bendahari']; // edit dana dan baki awal
const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

function Badge({ children, tone = 'emas' }) {
  const style = tone === 'emas' ? 'bg-[#FFF4DC] text-[#8A5A10]' : tone === 'hijau' ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#EFEADD] text-kelabu';
  return <span className={`text-xs font-bold rounded px-2 py-0.5 ${style}`}>{children}</span>;
}

export default function Dana() {
  const { masjidId, role } = useAuth();
  const [funds, setFunds] = useState([]);
  const [msg, setMsg] = useState('');
  const [panel, setPanel] = useState({ mode: 'create' }); // create | edit | opening
  const canCreate = CREATE_ROLES.includes(role);
  const canManage = MANAGE_ROLES.includes(role);

  useEffect(() => {
    const q = query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name'));
    return onSnapshot(q, (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  async function run(name, data, ok) {
    setMsg('');
    try { await call(name, data); setMsg(ok); setPanel({ mode: 'create' }); return true; }
    catch (e) { setMsg(e.message || 'Tindakan gagal.'); return false; }
  }

  const total = funds.filter((f) => f.active).reduce((s, f) => s + (f.balanceSen || 0), 0);

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Dana</h1>
      <p className="text-kelabu mt-1">Setiap ringgit masjid berada dalam satu dana. Dana terikat hanya boleh dibelanjakan untuk tujuannya.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}

      <div className="flex flex-wrap gap-5 mt-5 items-start">
        <div style={{ flex: '999 1 520px' }} className="min-w-0">
          <div className="bg-white border border-garis rounded-2xl overflow-x-auto">
            <table className="jadual w-full text-sm">
              <thead className="text-left text-kelabu">
                <tr><th className="p-3">Dana</th><th className="p-3">Jenis</th><th className="p-3 text-right">Baki</th>{canManage && <th className="p-3">Tindakan</th>}</tr>
              </thead>
              <tbody>
                {funds.map((f) => (
                  <tr key={f.id} className={`border-t border-[#EFEADD] align-top ${f.active ? '' : 'opacity-60'}`}>
                    <td className="p-3">
                      <div className="font-bold">{f.name}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {f.restricted && <Badge>Terikat</Badge>}
                        {f.tpri && <Badge tone="hijau">TPRI</Badge>}
                        {f.public ? <Badge tone="hijau">Dipapar kepada kariah</Badge> : <Badge tone="kelabu">Dalaman</Badge>}
                        {!f.active && <Badge tone="kelabu">Tidak aktif</Badge>}
                      </div>
                      {f.qrLabel && <div className="text-kelabu mt-1">QR: {f.qrLabel}</div>}
                    </td>
                    <td className="p-3" data-label="Jenis">{TYPE_LABEL[f.type] || f.type}</td>
                    <td className="p-3 text-right font-bold whitespace-nowrap" data-label="Baki">{rm(f.balanceSen)}</td>
                    {canManage && (
                      <td className="p-3 whitespace-nowrap max-md:-ml-2">
                        <button onClick={() => setPanel({ mode: 'edit', fund: f })} className="text-hijau font-bold min-h-10 px-2">Edit</button>
                        {!f.openingSet && f.active && !['bantuan', 'kempen'].includes(f.type) && (
                          <button onClick={() => setPanel({ mode: 'opening', fund: f })} className="text-[#8A5A10] font-bold min-h-10 px-2">Baki awal</button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                <tr className="border-t-2 border-teks font-extrabold">
                  <td className="p-3" colSpan="2">Jumlah dana aktif</td>
                  <td className="p-3 text-right whitespace-nowrap max-md:text-xl">{rm(total)}</td>
                  {canManage && <td></td>}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-sm text-kelabu mt-3">Pindahan antara dana (dengan kelulusan Pengerusi) belum tersedia.</p>
        </div>

        {canCreate && (
          <CreateForm onSubmit={(d) => run('createFund', { masjidId, ...d }, `Dana ${d.name} dicipta.`)} />
        )}
        {canManage && panel.mode === 'create' && (
          <p className="p-4 rounded-2xl border border-dashed border-[#CFC8B6] text-sm text-kelabu" style={{ flex: '1 1 300px' }}>
            Tekan <b>Edit</b> atau <b>Baki awal</b> pada dana dalam senarai. Dana baharu dicipta oleh Setiausaha.
          </p>
        )}
        {canManage && panel.mode === 'edit' && (
          <EditForm key={panel.fund.id} fund={panel.fund} onCancel={() => setPanel({ mode: 'create' })}
            onSubmit={(d) => run('updateFund', { fundId: panel.fund.id, ...d }, `Dana ${d.name} dikemas kini.`)} />
        )}
        {canManage && panel.mode === 'opening' && (
          <OpeningForm key={panel.fund.id} fund={panel.fund} onCancel={() => setPanel({ mode: 'create' })}
            onSubmit={(d) => run('setOpeningBalance', { fundId: panel.fund.id, ...d }, `Baki awal ${panel.fund.name} dimasukkan.`)} />
        )}
      </div>
    </div>
  );
}

const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';
const card = 'bg-white border border-garis rounded-2xl p-4 md:p-5 grid gap-3';

function Check({ checked, onChange, children }) {
  return (
    <label className="flex items-start gap-3 text-sm min-h-11 py-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-5 h-5 accent-[#0F5C4A]" />
      <span>{children}</span>
    </label>
  );
}

function CreateForm({ onSubmit }) {
  const blank = { name: '', type: 'lain', restricted: false, isPublic: true, tpri: false, qrLabel: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);

  function pickType(type) {
    const t = FUND_TYPES.find((x) => x.type === type);
    setF({ ...f, type, restricted: t.restricted });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit(f);
    setBusy(false);
    if (ok) setF(blank);
  }

  return (
    <form onSubmit={submit} className={card} style={{ flex: '1 1 300px' }}>
      <h2 className="text-lg font-extrabold">Dana baharu</h2>
      <label className="text-sm font-bold">Nama dana<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="contoh: Tabung Baik Pulih Bumbung" className={input} /></label>
      <label className="text-sm font-bold">Jenis
        <select value={f.type} onChange={(e) => pickType(e.target.value)} className={input}>
          {FUND_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
        </select>
      </label>
      <Check checked={f.restricted} onChange={(v) => setF({ ...f, restricted: v })}><b>Dana terikat</b>: hanya untuk tujuan dana ini. Tidak boleh ditukar selepas dicipta.</Check>
      <Check checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })}><b>Papar kepada ahli kariah</b> dalam senarai tabung infaq.</Check>
      <Check checked={f.tpri} onChange={(v) => setF({ ...f, tpri: v })}><b>TPRI (LHDN)</b>: derma layak potongan cukai; perlu akaun bank berasingan.</Check>
      <label className="text-sm font-bold">Label QR DuitNow <span className="font-medium text-kelabu">(pilihan)</span>
        <input value={f.qrLabel} onChange={(e) => setF({ ...f, qrLabel: e.target.value })} placeholder="contoh: QR Tabung Jumaat" className={input} />
      </label>
      <button disabled={busy} className="min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Mencipta…' : 'Cipta dana'}</button>
    </form>
  );
}

function EditForm({ fund, onSubmit, onCancel }) {
  const [f, setF] = useState({ name: fund.name, isPublic: !!fund.public, tpri: !!fund.tpri, qrLabel: fund.qrLabel || '', active: fund.active !== false });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSubmit(f);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className={`${card} border-2 border-hijau`} style={{ flex: '1 1 300px' }}>
      <h2 className="text-lg font-extrabold">Kemas kini dana</h2>
      <div className="text-sm text-kelabu">{TYPE_LABEL[fund.type]}{fund.restricted ? ' · terikat' : ''} (tidak boleh ditukar)</div>
      <label className="text-sm font-bold">Nama dana<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={input} /></label>
      <Check checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })}><b>Papar kepada ahli kariah</b></Check>
      <Check checked={f.tpri} onChange={(v) => setF({ ...f, tpri: v })}><b>TPRI (LHDN)</b></Check>
      <label className="text-sm font-bold">Label QR DuitNow<input value={f.qrLabel} onChange={(e) => setF({ ...f, qrLabel: e.target.value })} className={input} /></label>
      <FundQr fund={fund} />
      <Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}><b>Aktif</b>. Dana hanya boleh dinyahaktif bila bakinya RM0.</Check>
      <div className="flex gap-2">
        <button disabled={busy} className="flex-1 min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" onClick={onCancel} className="min-h-12 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </form>
  );
}

// Gambar QR DuitNow tabung (dari app bank masjid), dipapar kepada ahli kariah di skrin derma
function FundQr({ fund }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setMsg('Pilih gambar PNG, JPG atau WebP.');
    setBusy(true); setMsg('');
    try {
      const path = await uploadFile(`masjids/${fund.masjidId}/qr`, file, { maxPx: 1024, keepPng: true });
      await call('setFundQr', { fundId: fund.id, path });
      setMsg('QR disimpan. Tekan Batal untuk tutup borang jika tiada perubahan lain.');
    } catch (err) { setMsg(err.message || 'Gagal memuat naik QR.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="text-sm grid gap-2">
      <div className="font-bold">QR DuitNow tabung</div>
      {fund.qrUrl && <img src={fund.qrUrl} alt={`QR ${fund.name}`} className="w-32 h-32 object-contain border border-garis rounded-lg bg-white" />}
      <label className="justify-self-start min-h-11 px-4 rounded-lg border border-[#CFC8B6] font-bold flex items-center cursor-pointer">
        {busy ? 'Memuat naik…' : fund.qrUrl ? 'Tukar gambar QR' : 'Muat naik gambar QR'}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} className="hidden" />
      </label>
      <span className="text-kelabu">Simpan QR dari app bank masjid sebagai gambar. Ahli kariah imbas QR ini untuk berinfaq.</span>
      {msg && <span className="font-bold">{msg}</span>}
    </div>
  );
}

function OpeningForm({ fund, onSubmit, onCancel }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayMyt());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const sen = amount.trim() === '0' ? 0 : toSen(amount);
    if (sen === null) return setErr('Jumlah tidak sah. Contoh: 24310.00');
    if (!confirm(`Masukkan baki awal ${rm(sen)} untuk ${fund.name}? Baki awal hanya boleh dimasukkan sekali.`)) return;
    setErr(''); setBusy(true);
    await onSubmit({ amountSen: sen, date });
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className={`${card} border-2 border-[#EBD39A]`} style={{ flex: '1 1 300px' }}>
      <h2 className="text-lg font-extrabold">Baki awal: {fund.name}</h2>
      <p className="text-sm text-kelabu">Duit sedia ada dalam dana ini semasa masjid mula guna sistem, ikut buku tunai atau penyata bank lama. Hanya boleh dimasukkan sekali.</p>
      <label className="text-sm font-bold">Jumlah (RM)<input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Pada tarikh<input required type="date" max={todayMyt()} value={date} onChange={(e) => setDate(e.target.value)} className={input} /></label>
      {err && <p className="text-sm text-[#9A3412]">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="flex-1 min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Masukkan baki awal'}</button>
        <button type="button" onClick={onCancel} className="min-h-12 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </form>
  );
}
