import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { call } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen } from '../lib/format.js';
import { uploadFile } from '../lib/image.js';
import { useKariah, Card, Notice, btnPrimary, inputCls, todayMyt } from './context.jsx';
import { useDoc } from './data.js';
import { BackLink } from './KariahApp.jsx';
import { Progress } from './Utama.jsx';

const CHIPS = [1000, 2000, 5000, 10000];

// Derma kepada satu tabung: imbas QR, bayar di app bank, kemudian lapor "Saya dah derma"
export default function Derma() {
  const { fundId } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { masjidId, masjid } = useKariah();
  const nav = useNavigate();
  const fund = useDoc(['funds', fundId], [fundId]);
  const khairatYear = params.get('tahun') ? Number(params.get('tahun')) : null;
  const isKhairat = fund?.type === 'khairat' && khairatYear;
  const [amount, setAmount] = useState(isKhairat && masjid?.khairatFeeSen ? String(masjid.khairatFeeSen / 100) : '');
  const [date, setDate] = useState(todayMyt());
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Yuran khairat: isi jumlah yuran masjid secara automatik bila data sampai
  useEffect(() => {
    if (isKhairat && masjid?.khairatFeeSen && !amount) setAmount(String(masjid.khairatFeeSen / 100));
  }, [isKhairat, masjid?.khairatFeeSen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (fund === undefined) return <p className="text-kelabu">Memuatkan…</p>;
  if (fund === null || fund.masjidId !== masjidId) return <><BackLink to="/kariah/infaq" /><Notice tone="error">Tabung tidak dijumpai.</Notice></>;

  const sen = toSen(amount);
  const chosen = (c) => sen === c;

  async function submit(e) {
    e.preventDefault();
    if (!sen) return setMsg({ tone: 'error', text: 'Isi jumlah yang sah, contoh 20 atau 20.50' });
    if (file && file.size > 10 * 1024 * 1024) return setMsg({ tone: 'error', text: 'Fail resit terlalu besar (maksimum 10 MB).' });
    setBusy(true); setMsg(null);
    try {
      const receiptPath = file ? await uploadFile(`masjids/${masjidId}/derma/${user.uid}`, file) : null;
      await call('submitDonation', { masjidId, fundId, amountSen: sen, date, receiptPath, note, khairatYear: isKhairat ? khairatYear : null });
      setDone(true);
    } catch (err) { setMsg({ tone: 'error', text: err.message || 'Gagal menghantar.' }); }
    finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="grid gap-4">
        <Card className="text-center py-8">
          <div className="text-4xl" aria-hidden="true">✓</div>
          <div className="text-xl font-extrabold mt-2">Terima kasih, semoga diberkati</div>
          <p className="text-[15px] text-kelabu mt-2">Bendahari akan menyemak derma {rm(sen)} anda dengan penyata bank. Status boleh dilihat dalam Rekod derma saya.</p>
        </Card>
        <button onClick={() => nav('/kariah/infaq')} className={btnPrimary}>Kembali ke Infaq</button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <BackLink />
      <div>
        <div className="text-xs font-bold text-[#8A5A10]">{isKhairat ? `YURAN KHAIRAT ${khairatYear}` : 'DERMA KEPADA'}</div>
        <h1 className="text-2xl font-extrabold leading-tight mt-0.5">{fund.name.replace(/^(Bantuan|Kempen): /, '')}</h1>
        <p className="text-sm text-kelabu mt-1">Wang masuk akaun bank {masjid?.name || 'masjid'}, bukan kepada individu.</p>
        {(fund.type === 'bantuan' || fund.type === 'kempen') && <Progress raised={fund.raisedSen} target={fund.targetSen} />}
      </div>

      <Card className="flex flex-col items-center text-center gap-2">
        <div className="font-extrabold">1. Imbas QR dengan app bank anda</div>
        {fund.qrUrl
          ? <img src={fund.qrUrl} alt={`QR DuitNow ${fund.name}`} className="w-60 h-60 object-contain" />
          : <div className="w-60 h-40 rounded-xl bg-krim flex items-center justify-center text-[15px] text-kelabu p-4">QR untuk tabung ini belum dimuat naik. Sila derma melalui QR di masjid atau hubungi bendahari.</div>}
        {fund.qrLabel && <div className="text-sm text-kelabu">{fund.qrLabel}</div>}
        {fund.qrUrl && <a href={fund.qrUrl} download target="_blank" rel="noreferrer" className="min-h-11 px-4 font-bold text-hijau flex items-center">Simpan gambar QR</a>}
      </Card>

      <form onSubmit={submit} className="grid gap-3">
        <div className="font-extrabold">2. Selepas bayar, beritahu masjid</div>
        {!isKhairat && (
          <div className="grid grid-cols-4 gap-2">
            {CHIPS.map((c) => (
              <button type="button" key={c} onClick={() => setAmount(String(c / 100))}
                className={`min-h-12 rounded-xl font-bold ${chosen(c) ? 'bg-hijau-muda border-2 border-hijau text-[#0B4A3A]' : 'bg-white border border-[#CFC8B6]'}`}>RM{c / 100}</button>
            ))}
          </div>
        )}
        <label className="text-[15px] font-bold">Jumlah dibayar (RM)<input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} /></label>
        <label className="text-[15px] font-bold">Tarikh bayar<input type="date" required max={todayMyt()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></label>
        <label className="text-[15px] font-bold">Resit bayaran <span className="font-medium text-kelabu">(tangkap skrin, pilihan)</span>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 w-full text-[15px] file:mr-3 file:min-h-11 file:px-4 file:rounded-xl file:border-0 file:bg-hijau-muda file:text-[#0B4A3A] file:font-bold" />
        </label>
        <label className="text-[15px] font-bold">Catatan <span className="font-medium text-kelabu">(pilihan)</span><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></label>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <button disabled={busy} className={btnPrimary}>{busy ? 'Menghantar…' : 'Saya dah derma'}</button>
      </form>
    </div>
  );
}
