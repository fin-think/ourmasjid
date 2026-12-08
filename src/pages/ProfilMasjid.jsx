import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { call, db, storage } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import MasjidLogo from '../components/MasjidLogo.jsx';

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
    </div>
  );
}
