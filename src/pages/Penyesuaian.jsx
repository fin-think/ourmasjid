import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { getDownloadURL, ref as sref } from 'firebase/storage';
import { call, db, storage } from '../lib/firebase.js';
import { uploadFile } from '../lib/image.js';
import { useAuth } from '../lib/auth.jsx';
import { rm, toSen } from '../lib/format.js';
import { periodLabel, periodOptions } from '../lib/period.js';

const EDIT_ROLES = ['bendahari', 'penolong_bendahari'];
const ITEM_TYPES = [
  ['transit', 'Tambah: deposit dalam transit', 'Wang sudah direkod dalam buku tetapi belum masuk penyata bank'],
  ['cek', 'Tolak: cek / pindahan belum ditunaikan', 'Bayaran sudah direkod tetapi belum keluar dari bank'],
  ['lain', 'Pelarasan lain (+/−)', 'Contoh: caj bank atau hibah bank belum direkod. Rekodkan dalam baucar atau kutipan.'],
];
const input = 'mt-1 w-full min-h-11 rounded-xl border border-[#CFC8B6] px-3 bg-white font-normal';
const fmtAmt = (sen) => (sen == null ? '' : (sen / 100).toFixed(2));

// "-12.50" -> -1250 (pelarasan lain boleh negatif)
function toSignedSen(text) {
  const t = String(text).trim();
  const neg = t.startsWith('-');
  const v = toSen(neg ? t.slice(1) : t);
  return v == null ? null : neg ? -v : v;
}

export default function Penyesuaian() {
  const { masjidId, role } = useAuth();
  const months = periodOptions('bulanan');
  const [month, setMonth] = useState(months[1] || months[0]); // lazimnya bulan lepas
  const canEdit = EDIT_ROLES.includes(role);

  const [rec, setRec] = useState(undefined);
  const [prev, setPrev] = useState(null);
  const [locked, setLocked] = useState(false);
  const [bookSen, setBookSen] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const prevMonth = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }, [month]);

  useEffect(() => {
    setRec(undefined); setForm(null); setBookSen(null); setMsg(null);
    const u1 = onSnapshot(doc(db, 'bankRecs', `${masjidId}_${month}`), (s) => setRec(s.exists() ? s.data() : null), () => setRec(null));
    const u2 = onSnapshot(doc(db, 'bankRecs', `${masjidId}_${prevMonth}`), (s) => setPrev(s.exists() ? s.data() : null), () => setPrev(null));
    const u3 = onSnapshot(doc(db, 'reports', `${masjidId}_bulanan_${month}`), (s) => setLocked(s.exists()), () => setLocked(false));
    call('bankBookBalance', { masjidId, month }).then((r) => setBookSen(r.bookSen)).catch(() => setBookSen(null));
    return () => { u1(); u2(); u3(); };
  }, [masjidId, month, prevMonth]);

  function startEdit() {
    const src = rec || null;
    setForm({
      accounts: (src?.accounts || prev?.accounts?.map((a) => ({ name: a.name })) || [{ name: '' }]).map((a) => ({ name: a.name, amt: fmtAmt(a.statementSen) })),
      cash: src ? fmtAmt(src.cashSen) : '',
      items: (src?.items || []).map((it) => ({ type: it.type, description: it.description, amt: fmtAmt(it.amountSen) })),
      attachments: src?.attachments || [],
      note: src?.note || '',
    });
    setMsg(null);
  }

  // Kira semasa menaip
  const calc = useMemo(() => {
    const f = form;
    if (!f) return null;
    const bank = f.accounts.reduce((s, a) => s + (toSen(a.amt || '0') ?? 0), 0);
    const cash = toSen(f.cash || '0') ?? 0;
    const adj = f.items.reduce((s, it) => {
      const v = it.type === 'lain' ? toSignedSen(it.amt || '0') ?? 0 : toSen(it.amt || '0') ?? 0;
      return s + (it.type === 'cek' ? -v : v);
    }, 0);
    const adjusted = bank + cash + adj;
    return { bank, adjusted, diff: bookSen == null ? null : bookSen - adjusted };
  }, [form, bookSen]);

  const set = (patch) => setForm({ ...form, ...patch });
  const setRow = (key, i, patch) => set({ [key]: form[key].map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const delRow = (key, i) => set({ [key]: form[key].filter((_, j) => j !== i) });

  async function attach(e) {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    setBusy(true); setMsg(null);
    try {
      const paths = [];
      for (const f of files) paths.push(await uploadFile(`masjids/${masjidId}/bank`, f, { maxPx: 2000 }));
      set({ attachments: [...form.attachments, ...paths] });
    } catch (err) { setMsg({ tone: 'error', text: err.message || 'Muat naik gagal.' }); }
    setBusy(false);
  }

  async function save() {
    setMsg(null);
    const accounts = form.accounts.filter((a) => a.name.trim() || a.amt).map((a) => ({ name: a.name.trim(), statementSen: toSen(a.amt || '') }));
    if (!accounts.length || accounts.some((a) => !a.name || a.statementSen == null)) return setMsg({ tone: 'error', text: 'Isi nama dan baki penyata bagi setiap akaun bank.' });
    const items = form.items.filter((it) => it.description.trim() || it.amt).map((it) => ({
      type: it.type, description: it.description.trim(),
      amountSen: it.type === 'lain' ? toSignedSen(it.amt || '') : toSen(it.amt || ''),
    }));
    if (items.some((it) => !it.description || !it.amountSen)) return setMsg({ tone: 'error', text: 'Isi keterangan dan jumlah bagi setiap item pelarasan.' });
    const cashSen = form.cash ? toSen(form.cash) : 0;
    if (cashSen == null) return setMsg({ tone: 'error', text: 'Tunai di tangan tidak sah.' });
    setBusy(true);
    try {
      const r = await call('saveBankRec', { masjidId, month, accounts, cashSen, items, attachments: form.attachments, note: form.note });
      setBookSen(r.bookSen ?? bookSen);
      setForm(null);
      setMsg({ tone: 'ok', text: r.diffSen === 0 ? 'Disimpan. Baki seimbang.' : `Disimpan dengan perbezaan ${rm(r.diffSen)}.` });
    } catch (e) { setMsg({ tone: 'error', text: e.message || 'Gagal menyimpan.' }); }
    setBusy(false);
  }

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Penyesuaian bank</h1>
      <p className="text-kelabu mt-1">Setiap bulan, padankan baki buku (semua dana) dengan penyata bank dan tunai di tangan. Juruaudit akan meminta penyata ini.</p>

      <div className="flex flex-wrap items-end gap-3 mt-4">
        <label className="text-sm font-bold">Bulan
          <select value={month} onChange={(e) => setMonth(e.target.value)} className={input}>
            {months.map((m) => <option key={m} value={m}>{periodLabel('bulanan', m)}</option>)}
          </select>
        </label>
        {canEdit && !form && !locked && rec !== undefined && (
          <button onClick={startEdit} className="min-h-11 px-4 rounded-xl bg-hijau text-white font-bold">{rec ? 'Kemas kini' : 'Buat penyesuaian'}</button>
        )}
        {rec && !form && <button onClick={() => window.print()} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold print:hidden">Cetak / PDF</button>}
      </div>
      {locked && <p className="mt-3 p-3 rounded-xl bg-[#FFF4DC] text-[#8A5A10] text-sm">Laporan bulan ini sudah dihantar. Penyesuaian dikunci.</p>}
      {msg && <p className={`mt-3 p-3 rounded-xl text-sm ${msg.tone === 'error' ? 'bg-[#FDECEA] text-[#9B2C1F]' : 'bg-hijau-muda text-[#0B4A3A]'}`}>{msg.text}</p>}

      {form ? (
        <div className="mt-5 grid gap-4">
          <Section title="1. Baki penyata bank pada hujung bulan">
            {form.accounts.map((a, i) => (
              <div key={i} className="flex flex-wrap gap-2 items-end">
                <label className="text-sm font-bold flex-1 min-w-48">Akaun<input value={a.name} onChange={(e) => setRow('accounts', i, { name: e.target.value })} placeholder="Contoh: Bank Islam (Dana Am) …1234" className={input} /></label>
                <label className="text-sm font-bold w-40">Baki (RM)<input inputMode="decimal" value={a.amt} onChange={(e) => setRow('accounts', i, { amt: e.target.value })} className={input} /></label>
                {form.accounts.length > 1 && <button onClick={() => delRow('accounts', i)} className="min-h-11 px-3 text-[#9B2C1F] font-bold">Buang</button>}
              </div>
            ))}
            <button onClick={() => set({ accounts: [...form.accounts, { name: '', amt: '' }] })} className="text-hijau font-bold min-h-10 self-start">+ Tambah akaun bank</button>
            <label className="text-sm font-bold max-w-56">Tunai di tangan (RM)<input inputMode="decimal" value={form.cash} onChange={(e) => set({ cash: e.target.value })} placeholder="0.00" className={input} /></label>
          </Section>

          <Section title="2. Item penyesuaian">
            {form.items.length === 0 && <p className="text-sm text-kelabu">Tiada. Tambah jika ada deposit belum masuk, cek belum ditunaikan atau perbezaan lain.</p>}
            {form.items.map((it, i) => (
              <div key={i} className="flex flex-wrap gap-2 items-end border-t border-[#EFEADD] pt-3">
                <label className="text-sm font-bold w-full md:w-64">Jenis
                  <select value={it.type} onChange={(e) => setRow('items', i, { type: e.target.value })} className={input}>
                    {ITEM_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold flex-1 min-w-40">Keterangan<input value={it.description} onChange={(e) => setRow('items', i, { description: e.target.value })} className={input} /></label>
                <label className="text-sm font-bold w-32">RM<input inputMode="decimal" value={it.amt} onChange={(e) => setRow('items', i, { amt: e.target.value })} placeholder={it.type === 'lain' ? '-12.00' : ''} className={input} /></label>
                <button onClick={() => delRow('items', i)} className="min-h-11 px-3 text-[#9B2C1F] font-bold">Buang</button>
                <p className="w-full text-xs text-kelabu">{ITEM_TYPES.find(([v]) => v === it.type)?.[2]}</p>
              </div>
            ))}
            <button onClick={() => set({ items: [...form.items, { type: 'transit', description: '', amt: '' }] })} className="text-hijau font-bold min-h-10 self-start">+ Tambah item</button>
          </Section>

          <Section title="3. Lampiran penyata bank">
            <Files paths={form.attachments} />
            <label className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold flex items-center self-start cursor-pointer">
              {busy ? 'Memuat naik…' : 'Lampirkan penyata (PDF / gambar)'}
              <input type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={attach} disabled={busy} />
            </label>
          </Section>

          <Summary bookSen={bookSen} bankSen={calc.bank} adjustedSen={calc.adjusted} diffSen={calc.diff} />
          {calc.diff !== 0 && (
            <label className="text-sm font-bold">Catatan sebab perbezaan (wajib jika belum seimbang)
              <textarea value={form.note} onChange={(e) => set({ note: e.target.value })} rows={3} className={`${input} py-2`} />
            </label>
          )}
          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="min-h-11 px-5 rounded-xl bg-hijau text-white font-bold disabled:opacity-60">Simpan</button>
            <button onClick={() => setForm(null)} className="min-h-11 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
          </div>
        </div>
      ) : rec === undefined ? (
        <p className="mt-5 text-kelabu">Memuatkan…</p>
      ) : !rec ? (
        <div className="mt-5 bg-white border border-garis rounded-2xl p-5">
          <p>Belum ada penyesuaian bagi {periodLabel('bulanan', month)}.</p>
          {bookSen != null && <p className="text-sm text-kelabu mt-1">Baki buku pada hujung bulan: <b>{rm(bookSen)}</b></p>}
        </div>
      ) : (
        <Statement rec={rec} month={month} />
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="bg-white border border-garis rounded-2xl p-4 md:p-5 flex flex-col gap-3">
      <div className="font-extrabold">{title}</div>
      {children}
    </div>
  );
}

function Summary({ bookSen, bankSen, adjustedSen, diffSen }) {
  return (
    <div className="bg-white border border-garis rounded-2xl p-4 md:p-5 text-sm">
      <Row label="Baki mengikut penyata bank" value={rm(bankSen)} />
      <Row label="Baki selepas penyesuaian" value={rm(adjustedSen)} bold />
      <Row label="Baki mengikut buku (semua dana)" value={bookSen == null ? '…' : rm(bookSen)} bold />
      <div className={`mt-3 p-3 rounded-xl font-bold ${diffSen === 0 ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#FDECEA] text-[#9B2C1F]'}`}>
        {diffSen == null ? 'Mengira baki buku…' : diffSen === 0 ? 'Seimbang' : `Perbezaan ${rm(diffSen)}`}
      </div>
    </div>
  );
}

function Row({ label, value, bold, indent }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 border-b border-[#EFEADD] last:border-0 ${bold ? 'font-bold' : ''} ${indent ? 'pl-4' : ''}`}>
      <span>{label}</span><span className="whitespace-nowrap tabular-nums">{value}</span>
    </div>
  );
}

function Statement({ rec, month }) {
  const sign = (it) => (it.type === 'cek' ? -it.amountSen : it.amountSen);
  const groups = ITEM_TYPES.map(([v, l]) => [l, rec.items.filter((it) => it.type === v)]).filter(([, list]) => list.length);
  return (
    <div className="mt-5 bg-white border border-garis rounded-2xl p-4 md:p-6 text-sm">
      <div className="flex justify-between items-baseline flex-wrap gap-2">
        <div className="text-lg font-extrabold">Penyata penyesuaian bank, {periodLabel('bulanan', month)}</div>
        <span className={`text-xs font-bold rounded px-2 py-0.5 ${rec.status === 'seimbang' ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#FDECEA] text-[#9B2C1F]'}`}>{rec.status === 'seimbang' ? 'Seimbang' : 'Tidak seimbang'}</span>
      </div>
      <div className="mt-4">
        {rec.accounts.map((a) => <Row key={a.name} label={`Baki penyata: ${a.name}`} value={rm(a.statementSen)} />)}
        {rec.cashSen > 0 && <Row label="Tunai di tangan" value={rm(rec.cashSen)} />}
        {groups.map(([label, list]) => (
          <div key={label}>
            <div className="pt-3 pb-1 font-bold text-kelabu">{label}</div>
            {list.map((it, i) => <Row key={i} indent label={it.description} value={rm(sign(it))} />)}
          </div>
        ))}
        <Row label="Baki selepas penyesuaian" value={rm(rec.adjustedSen)} bold />
        <Row label="Baki mengikut buku (semua dana)" value={rm(rec.bookSen)} bold />
        <Row label="Perbezaan" value={rm(rec.diffSen)} bold />
      </div>
      {rec.note && <p className="mt-3 p-3 rounded-xl bg-krim"><b>Catatan:</b> {rec.note}</p>}
      {rec.attachments?.length > 0 && <div className="mt-3"><div className="font-bold mb-1">Lampiran</div><Files paths={rec.attachments} /></div>}
      <p className="text-xs text-kelabu mt-4">Disimpan {rec.savedAt?.toDate?.().toLocaleString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur' }) || ''}</p>
    </div>
  );
}

function Files({ paths }) {
  const [urls, setUrls] = useState({});
  useEffect(() => {
    paths.forEach((p) => { if (!urls[p]) getDownloadURL(sref(storage, p)).then((u) => setUrls((x) => ({ ...x, [p]: u }))).catch(() => {}); });
  }, [paths]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {paths.map((p, i) => (
        <a key={p} href={urls[p]} target="_blank" rel="noreferrer" className="min-h-10 px-3 rounded-lg bg-krim font-bold flex items-center">Penyata {i + 1}{p.endsWith('.pdf') ? ' (PDF)' : ''}</a>
      ))}
    </div>
  );
}
