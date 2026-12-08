import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { call, db, storage } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import MasjidLogo from '../components/MasjidLogo.jsx';
import QRCode from 'qrcode';
import { rm, toSen } from '../lib/format.js';

const MAX_PX = 512;

// Kecilkan gambar dalam pelayar (maksimum 512px), kekalkan latar lutsinar (PNG)
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (blob.size > 900 * 1024) blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.9));
  return blob;
}

export default function ProfilMasjid() {
  const { masjidId, role } = useAuth();
  const [masjid, setMasjid] = useState(null);
  const [preview, setPreview] = useState(null); // { blob, url }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const inputRef = useRef(null);

  useEffect(() => onSnapshot(doc(db, 'masjids', masjidId), (s) => setMasjid(s.data() || null)), [masjidId]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview.url), [preview]);

  if (role !== 'setiausaha') return <p className="text-kelabu">Hanya Setiausaha boleh mengubah profil masjid.</p>;

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg('');
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setMsg('Pilih gambar PNG, JPG atau WebP.');
    if (file.size > 10 * 1024 * 1024) return setMsg('Gambar terlalu besar. Maksimum 10 MB.');
    try {
      const blob = await shrink(file);
      setPreview({ blob, url: URL.createObjectURL(blob) });
    } catch { setMsg('Gambar tidak dapat dibaca. Cuba gambar lain.'); }
  }

  async function save() {
    setBusy(true); setMsg('');
    try {
      const ext = preview.blob.type === 'image/webp' ? 'webp' : 'png';
      const path = `masjids/${masjidId}/logo/logo-${Date.now()}.${ext}`;
      await uploadBytes(ref(storage, path), preview.blob, { contentType: preview.blob.type });
      await call('setMasjidLogo', { masjidId, path });
      setPreview(null);
      setMsg('Logo disimpan.');
    } catch (e) { setMsg(e.message || 'Gagal menyimpan logo.'); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!confirm('Buang logo masjid?')) return;
    setBusy(true); setMsg('');
    try { await call('setMasjidLogo', { masjidId, path: null }); setMsg('Logo dibuang.'); }
    catch (e) { setMsg(e.message || 'Gagal membuang logo.'); }
    finally { setBusy(false); }
  }

  const shownUrl = preview?.url || masjid?.logoUrl;
  const joinUrl = `${window.location.origin}/kariah/daftar/${masjidId}`;

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Profil masjid</h1>
      <p className="text-kelabu mt-1">Logo ini dipapar kepada AJK, ahli kariah dan Majlis Agama.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}

      <div className="mt-5 bg-white border border-garis rounded-2xl p-4 md:p-6 flex flex-wrap items-center gap-6">
        <MasjidLogo url={shownUrl} name={masjid?.name} size={120} className="border border-garis" />
        <div className="min-w-0 flex-1" style={{ flexBasis: 240 }}>
          <div className="text-xl font-extrabold">{masjid?.name || ''}</div>
          <div className="text-sm text-kelabu mt-1">
            {preview ? 'Pratonton logo baharu. Tekan Simpan untuk guna.' : masjid?.logoUrl ? 'Logo semasa.' : 'Belum ada logo. Huruf awal nama dipapar buat masa ini.'}
          </div>
          <div className="text-sm text-kelabu mt-1">PNG, JPG atau WebP. Gambar segi empat sama paling sesuai; ia dikecilkan secara automatik.</div>

          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} className="hidden" id="logo-input" />
          <div className="flex flex-wrap gap-2 mt-4">
            {preview ? (
              <>
                <button onClick={save} disabled={busy} className="min-h-11 px-5 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan logo'}</button>
                <button onClick={() => setPreview(null)} disabled={busy} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
              </>
            ) : (
              <>
                <label htmlFor="logo-input" className="min-h-11 px-5 rounded-xl bg-hijau text-white font-extrabold flex items-center cursor-pointer">
                  {masjid?.logoUrl ? 'Tukar logo' : 'Muat naik logo'}
                </label>
                {masjid?.logoUrl && (
                  <button onClick={remove} disabled={busy} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] text-[#9A3412] font-bold">Buang logo</button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <JoinLink url={joinUrl} name={masjid?.name} />
      {masjid && <Settings key={masjid.khairatFeeSen ?? 'x'} masjidId={masjidId} masjid={masjid} />}
    </div>
  );
}

// Pautan dan QR daftar ahli kariah untuk ditampal di masjid atau dikongsi di WhatsApp
function JoinLink({ url, name }) {
  const [img, setImg] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { QRCode.toDataURL(url, { width: 640, margin: 2, color: { dark: '#1B2B24', light: '#FFFFFF' } }).then(setImg); }, [url]);
  const text = `Daftar sebagai ahli kariah ${name || 'masjid'} di sini: ${url}`;

  return (
    <div className="mt-5 bg-white border border-garis rounded-2xl p-4 md:p-6 flex flex-wrap items-center gap-6">
      {img && <img src={img} alt="QR daftar ahli kariah" className="w-40 h-40 border border-garis rounded-xl" />}
      <div className="min-w-0 flex-1" style={{ flexBasis: 240 }}>
        <div className="text-lg font-extrabold">Daftar ahli kariah</div>
        <p className="text-sm text-kelabu mt-1">Tampal QR ini di masjid atau kongsi pautan. Jemaah yang daftar terus menjadi ahli kariah.</p>
        <div className="text-sm font-bold mt-2 break-all">{url}</div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* abaikan */ } }}
            className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">{copied ? 'Disalin' : 'Salin pautan'}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="min-h-11 px-4 rounded-xl bg-hijau text-white font-bold flex items-center">Kongsi di WhatsApp</a>
          {img && <a href={img} download={`QR daftar ${name || 'masjid'}.png`} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold flex items-center">Muat turun QR</a>}
        </div>
      </div>
    </div>
  );
}

function Settings({ masjidId, masjid }) {
  const [fee, setFee] = useState(masjid.khairatFeeSen ? String(masjid.khairatFeeSen / 100) : '');
  const [address, setAddress] = useState(masjid.address || '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    const sen = fee.trim() === '' ? 0 : toSen(fee);
    if (sen === null) return setMsg('Yuran tidak sah. Contoh: 60');
    setBusy(true); setMsg('');
    try { await call('updateMasjidProfile', { masjidId, khairatFeeSen: sen, address }); setMsg(`Disimpan. Yuran khairat ${rm(sen)} setahun.`); }
    catch (err) { setMsg(err.message || 'Gagal menyimpan.'); }
    finally { setBusy(false); }
  }

  const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';
  return (
    <form onSubmit={save} className="mt-5 bg-white border border-garis rounded-2xl p-4 md:p-6 grid gap-3 max-w-xl">
      <div className="text-lg font-extrabold">Maklumat untuk ahli kariah</div>
      <label className="text-sm font-bold">Yuran khairat kematian setahun (RM)<input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Alamat masjid<input value={address} onChange={(e) => setAddress(e.target.value)} className={input} /></label>
      {msg && <p className="text-sm font-bold">{msg}</p>}
      <button disabled={busy} className="justify-self-start min-h-11 px-5 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
    </form>
  );
}
