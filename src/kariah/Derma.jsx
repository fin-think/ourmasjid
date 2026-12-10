import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { call } from '../lib/firebase.js';
import { rm, toSen } from '../lib/format.js';
import { useKariah, Card, Notice, btnPrimary, inputCls } from './context.jsx';
import { useDoc } from './data.js';
import { BackLink } from './KariahApp.jsx';
import { Progress } from './Utama.jsx';

const CHIPS = [1000, 2000, 5000, 10000];

// Derma kepada satu tabung. Billplz (jika masjid buka) atau imbas QR dan tekan butang.
export default function Derma() {
  const { fundId } = useParams();
  const [params] = useSearchParams();
  const { masjidId, masjid } = useKariah();
  const nav = useNavigate();
  const fund = useDoc(['funds', fundId], [fundId]);
  const paymentId = params.get('bayar');
  const payment = useDoc(paymentId ? ['onlinePayments', paymentId] : null, [paymentId]);
  const khairatYear = params.get('tahun') ? Number(params.get('tahun')) : null;
  const isKhairat = fund?.type === 'khairat' && khairatYear;
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null); // 'qr' | 'online'
  const [done, setDone] = useState(null);

  // Yuran khairat: isi jumlah yuran masjid secara automatik
  useEffect(() => {
    if (isKhairat && masjid?.khairatFeeSen && !amount) setAmount(String(masjid.khairatFeeSen / 100));
  }, [isKhairat, masjid?.khairatFeeSen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (fund === undefined) return <p className="text-kelabu">Memuatkan…</p>;
  if (fund === null || fund.masjidId !== masjidId) return <><BackLink to="/kariah/infaq" /><Notice tone="error">Tabung tidak dijumpai.</Notice></>;

  // Kembali dari Billplz
  if (paymentId) {
    const status = payment?.status;
    return (
      <div className="grid gap-4">
        <Card className="text-center py-8">
          {status === 'berjaya' ? <>
            <div className="text-xl font-extrabold">Jazakallahu khairan</div>
            <p className="text-[15px] text-kelabu mt-2">Infaq {rm(payment.amountSen)} kepada {fund.name.replace(/^(Bantuan|Kempen): /, '')} telah diterima. Semoga Allah menerimanya.</p>
          </> : status === 'gagal' ? <>
            <div className="text-xl font-extrabold">Bayaran tidak berjaya</div>
            <p className="text-[15px] text-kelabu mt-2">Tiada wang ditolak. Anda boleh cuba sekali lagi.</p>
          </> : <>
            <div className="text-xl font-extrabold">Sedang mengesahkan bayaran…</div>
            <p className="text-[15px] text-kelabu mt-2">Biasanya beberapa saat sahaja.</p>
          </>}
        </Card>
        <button onClick={() => nav(status === 'gagal' ? `/kariah/infaq/${fundId}` : '/kariah/infaq', { replace: true })} className={btnPrimary}>
          {status === 'gagal' ? 'Cuba lagi' : 'Kembali ke Infaq'}
        </button>
      </div>
    );
  }

  const sen = toSen(amount);
  const online = !!masjid?.billplzEnabled;

  async function viaQr() {
    if (!sen) return setMsg({ tone: 'error', text: 'Isi jumlah, contoh 20 atau 20.50' });
    setBusy('qr'); setMsg(null);
    try {
      await call('submitDonation', { masjidId, fundId, amountSen: sen, khairatYear: isKhairat ? khairatYear : null });
      setDone(sen);
    } catch (err) { setMsg({ tone: 'error', text: err.message || 'Gagal merekod.' }); }
    finally { setBusy(null); }
  }

  async function viaOnline() {
    if (!sen) return setMsg({ tone: 'error', text: 'Isi jumlah, contoh 20 atau 20.50' });
    if (sen < 100) return setMsg({ tone: 'error', text: 'Jumlah minimum bayaran dalam talian ialah RM1.' });
    setBusy('online'); setMsg(null);
    try {
      const res = await call('createBillplzBill', { masjidId, fundId, amountSen: sen, khairatYear: isKhairat ? khairatYear : null, returnUrl: window.location.origin });
      window.location.href = res.url;
    } catch (err) { setMsg({ tone: 'error', text: err.message || 'Tidak dapat membuka bayaran.' }); setBusy(null); }
  }

  if (done) {
    return (
      <div className="grid gap-4">
        <Card className="text-center py-8">
          <div className="text-xl font-extrabold">Jazakallahu khairan</div>
          <p className="text-[15px] text-kelabu mt-2">Infaq {rm(done)} anda telah direkod. Semoga Allah menerimanya dan memberkati rezeki anda.</p>
        </Card>
        <button onClick={() => nav('/kariah/infaq')} className={btnPrimary}>Kembali ke Infaq</button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <BackLink />
      <div>
        <div className="text-xs font-bold text-[#8A5A10]">{isKhairat ? `YURAN KHAIRAT ${khairatYear}` : 'INFAQ'}</div>
        <h1 className="text-2xl font-extrabold leading-tight mt-0.5">{fund.name.replace(/^(Bantuan|Kempen): /, '')}</h1>
        {(fund.type === 'bantuan' || fund.type === 'kempen') && <Progress raised={fund.raisedSen} target={fund.targetSen} />}
      </div>

      {!isKhairat && (
        <div className="grid grid-cols-4 gap-2">
          {CHIPS.map((c) => (
            <button type="button" key={c} onClick={() => setAmount(String(c / 100))}
              className={`min-h-12 rounded-xl font-bold ${sen === c ? 'bg-hijau-muda border-2 border-hijau text-[#0B4A3A]' : 'bg-white border border-[#CFC8B6]'}`}>RM{c / 100}</button>
          ))}
        </div>
      )}
      <label className="text-[15px] font-bold">Jumlah (RM)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} /></label>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {online && (
        <>
          <button onClick={viaOnline} disabled={!!busy} className={btnPrimary}>{busy === 'online' ? 'Membuka bayaran…' : 'Bayar dalam talian (FPX / DuitNow)'}</button>
          <div className="text-center text-sm text-kelabu">atau imbas QR masjid</div>
        </>
      )}

      <Card className="flex flex-col items-center text-center gap-2">
        {fund.qrUrl
          ? <img src={fund.qrUrl} alt={`QR DuitNow ${fund.name}`} className="w-60 h-60 object-contain" />
          : <div className="w-60 h-36 rounded-xl bg-krim flex items-center justify-center text-[15px] text-kelabu p-4">Imbas QR DuitNow di masjid.</div>}
        {fund.qrLabel && <div className="text-sm text-kelabu">{fund.qrLabel}</div>}
        {fund.qrUrl && <a href={fund.qrUrl} download target="_blank" rel="noreferrer" className="min-h-11 px-4 font-bold text-hijau flex items-center">Simpan gambar QR</a>}
      </Card>
      <button onClick={viaQr} disabled={!!busy}
        className={online ? 'w-full min-h-13 py-3 rounded-2xl bg-white border-2 border-hijau text-hijau text-[17px] font-extrabold disabled:opacity-60' : btnPrimary}>
        {busy === 'qr' ? 'Merekod…' : 'Saya dah derma kerana Allah S.W.T.'}
      </button>
    </div>
  );
}
