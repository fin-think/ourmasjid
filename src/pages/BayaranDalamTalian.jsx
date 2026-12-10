import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';

const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white font-mono text-sm';

// Masjid daftar akaun Billplz sendiri dan masukkan kunci di sini. Duit masuk akaun Billplz masjid.
export default function BayaranDalamTalian() {
  const { masjidId, role } = useAuth();
  const [masjid, setMasjid] = useState(null);
  const [f, setF] = useState({ apiKey: '', collectionId: '', xSignatureKey: '', sandbox: false });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const canEdit = role === 'bendahari';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  useEffect(() => onSnapshot(doc(db, 'masjids', masjidId), (s) => setMasjid(s.data() || null)), [masjidId]);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await call('saveBillplzSettings', { masjidId, ...f, apiKey: f.apiKey.trim(), collectionId: f.collectionId.trim(), xSignatureKey: f.xSignatureKey.trim() });
      setMsg({ ok: true, text: `Billplz disambung${r.title ? ` (koleksi "${r.title}")` : ''}. Ahli kariah kini boleh bayar dalam talian.` });
      setF({ apiKey: '', collectionId: '', xSignatureKey: '', sandbox: false });
    } catch (err) { setMsg({ ok: false, text: err.message || 'Gagal menyimpan.' }); }
    finally { setBusy(false); }
  }

  async function disable() {
    if (!confirm('Matikan bayaran dalam talian? Ahli kariah hanya boleh derma melalui QR selepas ini. Kunci Billplz akan dipadam dari sistem.')) return;
    setBusy(true); setMsg(null);
    try { await call('saveBillplzSettings', { masjidId, enabled: false }); setMsg({ ok: true, text: 'Bayaran dalam talian dimatikan.' }); }
    catch (err) { setMsg({ ok: false, text: err.message || 'Gagal.' }); }
    finally { setBusy(false); }
  }

  const on = !!masjid?.billplzEnabled;

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Bayaran dalam talian</h1>
      <p className="text-kelabu mt-1">Sambungkan akaun Billplz masjid supaya ahli kariah boleh bayar terus dalam app (FPX / DuitNow). Bayaran direkod secara automatik dan wang masuk akaun Billplz masjid, kemudian ke akaun bank masjid.</p>

      <div className={`mt-4 p-4 rounded-2xl border ${on ? 'bg-hijau-muda border-hijau' : 'bg-white border-garis'}`}>
        <div className="font-extrabold">{on ? 'Aktif' : 'Belum disambung'}{on && masjid?.billplzSandbox ? ' (mod ujian / sandbox)' : ''}</div>
        <div className="text-sm text-kelabu mt-1">{on ? `Koleksi Billplz: ${masjid?.billplzCollectionTitle || '-'}` : 'Ahli kariah hanya boleh derma melalui QR DuitNow.'}</div>
        {on && canEdit && <button onClick={disable} disabled={busy} className="mt-3 min-h-11 px-4 rounded-xl border border-[#CFC8B6] bg-white font-bold text-[#9A3412]">Matikan</button>}
      </div>

      {msg && <p className={`mt-3 p-3 rounded-xl ${msg.ok ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#FBE6E0] text-[#9A3412]'}`}>{msg.text}</p>}

      {!canEdit ? <p className="mt-4 text-kelabu">Hanya Bendahari boleh menyambung atau menukar akaun Billplz.</p> : (
        <>
          <div className="mt-6 bg-white border border-garis rounded-2xl p-4 md:p-6">
            <div className="text-lg font-extrabold">Cara daftar Billplz</div>
            <ol className="mt-2 grid gap-2 list-decimal pl-5 leading-relaxed">
              <li>Daftar akaun di <a href="https://www.billplz.com" target="_blank" rel="noreferrer" className="font-bold text-hijau underline">billplz.com</a> atas nama masjid, dan sambungkan akaun bank masjid.</li>
              <li>Di Billplz, cipta satu <b>Collection</b> (Billing), contohnya "Infaq Masjid". Salin <b>Collection ID</b>.</li>
              <li>Di <b>Settings → Keys &amp; Integration</b>, salin <b>API Secret Key</b> dan <b>X Signature Key</b>. Pastikan X Signature dihidupkan.</li>
              <li>Tampal ketiga-tiga nilai di bawah dan tekan Sambung. Sistem akan menguji kunci dengan Billplz dahulu.</li>
            </ol>
          </div>

          <form onSubmit={save} className="mt-4 bg-white border border-garis rounded-2xl p-4 md:p-6 grid gap-3">
            <div className="text-lg font-extrabold">{on ? 'Tukar kunci Billplz' : 'Sambung Billplz'}</div>
            <label className="text-sm font-bold">API Secret Key<input required type="password" autoComplete="off" value={f.apiKey} onChange={set('apiKey')} className={input} /></label>
            <label className="text-sm font-bold">Collection ID<input required autoComplete="off" value={f.collectionId} onChange={set('collectionId')} className={input} /></label>
            <label className="text-sm font-bold">X Signature Key<input required type="password" autoComplete="off" value={f.xSignatureKey} onChange={set('xSignatureKey')} className={input} /></label>
            <label className="flex items-center gap-3 text-sm min-h-11"><input type="checkbox" checked={f.sandbox} onChange={set('sandbox')} className="w-5 h-5 accent-[#0F5C4A]" />Mod ujian (akaun sandbox Billplz, tiada wang sebenar)</label>
            <p className="text-sm text-kelabu">Kunci disimpan di server dan tidak boleh dilihat semula oleh sesiapa, termasuk AJK. Untuk menukar, masukkan kunci baharu.</p>
            <button disabled={busy} className="justify-self-start min-h-12 px-6 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menguji…' : 'Sambung'}</button>
          </form>
        </>
      )}
    </div>
  );
}
