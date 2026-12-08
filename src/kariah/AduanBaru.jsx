import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { uploadFile } from '../lib/image.js';
import { useKariah, Notice, btnPrimary, inputCls } from './context.jsx';
import { BackLink } from './KariahApp.jsx';

function Choice({ value, onChange, options }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map(([v, l]) => (
        <button type="button" key={v} onClick={() => onChange(v)}
          className={`min-h-12 px-2 rounded-xl font-bold leading-tight ${value === v ? 'bg-hijau-muda border-2 border-hijau text-[#0B4A3A]' : 'bg-white border border-[#CFC8B6]'}`}>{l}</button>
      ))}
    </div>
  );
}

export default function AduanBaru() {
  const { user } = useAuth();
  const { masjidId, ak } = useKariah();
  const nav = useNavigate();
  const [f, setF] = useState({ forSelf: true, beneficiaryName: '', phone: ak?.phone || '', jenis: 'kewangan', kekerapan: 'sekali', butiran: '', holder: '', bank: '', account: '' });
  const [photos, setPhotos] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (photos.length > 3) return setMsg({ tone: 'error', text: 'Maksimum 3 gambar.' });
    setBusy(true); setMsg(null);
    try {
      const photoPaths = [];
      for (const p of photos) photoPaths.push(await uploadFile(`masjids/${masjidId}/aduan/${user.uid}`, p));
      await call('submitAduan', {
        masjidId, forSelf: f.forSelf, beneficiaryName: f.beneficiaryName, phone: f.phone,
        jenis: f.jenis, kekerapan: f.kekerapan, butiran: f.butiran, photoPaths,
        bank: f.jenis === 'kewangan' ? { holder: f.holder, bank: f.bank, account: f.account } : null,
      });
      nav('/kariah/aduan', { replace: true });
    } catch (err) { setMsg({ tone: 'error', text: err.message || 'Gagal menghantar aduan.' }); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <BackLink to="/kariah/aduan" />
      <h1 className="text-2xl font-extrabold">Aduan baharu</h1>

      <div className="grid gap-2"><div className="text-[15px] font-bold">Untuk siapa?</div>
        <Choice value={f.forSelf ? 'self' : 'other'} onChange={(v) => setF({ ...f, forSelf: v === 'self' })} options={[['self', 'Diri sendiri'], ['other', 'Orang lain']]} /></div>
      {!f.forSelf && <label className="text-[15px] font-bold">Nama orang yang perlu dibantu<input required value={f.beneficiaryName} onChange={set('beneficiaryName')} className={inputCls} /></label>}

      <div className="grid gap-2"><div className="text-[15px] font-bold">Jenis bantuan</div>
        <Choice value={f.jenis} onChange={(v) => setF({ ...f, jenis: v })} options={[['kewangan', 'Kewangan'], ['bukan_kewangan', 'Bukan kewangan']]} /></div>

      <div className="grid gap-2"><div className="text-[15px] font-bold">Kekerapan</div>
        <Choice value={f.kekerapan} onChange={(v) => setF({ ...f, kekerapan: v })} options={[['sekali', 'Sekali sahaja'], ['berulang', 'Berulang (hadir Jumaat)']]} />
        {f.kekerapan === 'berulang' && <p className="text-sm text-kelabu">Bantuan berulang diterima dengan hadir ke masjid setiap Jumaat. AJK boleh mengecualikan yang uzur atau OKU.</p>}
      </div>

      <label className="text-[15px] font-bold">Butiran dan keperluan
        <textarea required rows="4" value={f.butiran} onChange={set('butiran')} placeholder="Ceritakan keadaan dan bantuan yang diperlukan" className={`${inputCls} py-2 min-h-28`} />
      </label>
      <label className="text-[15px] font-bold">No. telefon untuk dihubungi<input inputMode="tel" value={f.phone} onChange={set('phone')} className={inputCls} /></label>

      <label className="text-[15px] font-bold">Gambar bukti <span className="font-medium text-kelabu">(rumah, resit, dokumen; maksimum 3)</span>
        <input type="file" accept="image/*" multiple onChange={(e) => setPhotos([...(e.target.files || [])].slice(0, 3))}
          className="mt-1 w-full text-[15px] file:mr-3 file:min-h-11 file:px-4 file:rounded-xl file:border-0 file:bg-hijau-muda file:text-[#0B4A3A] file:font-bold" />
      </label>
      {photos.length > 0 && <div className="text-sm text-kelabu">{photos.length} gambar dipilih</div>}

      {f.jenis === 'kewangan' && (
        <div className="grid gap-3 p-4 rounded-2xl bg-white border border-garis">
          <div className="font-extrabold">Akaun bank penerima <span className="text-sm font-medium text-kelabu">(hanya AJK nampak)</span></div>
          <label className="text-sm font-bold">Nama pemegang akaun<input value={f.holder} onChange={set('holder')} className={inputCls} /></label>
          <label className="text-sm font-bold">Bank<input value={f.bank} onChange={set('bank')} className={inputCls} /></label>
          <label className="text-sm font-bold">No. akaun<input inputMode="numeric" value={f.account} onChange={set('account')} className={inputCls} /></label>
          <p className="text-sm text-kelabu">Derma orang ramai masuk akaun masjid dahulu. Masjid membayar kepada akaun ini selepas kelulusan.</p>
        </div>
      )}

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button disabled={busy} className={btnPrimary}>{busy ? 'Menghantar…' : 'Hantar kepada AJK'}</button>
    </form>
  );
}
