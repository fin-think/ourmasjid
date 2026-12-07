import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { ROLE_LABEL } from '../lib/format.js';

// Peranan yang Setiausaha boleh beri. Setiausaha sendiri dicipta oleh pentadbir platform.
const ROLE_OPTIONS = [
  { role: 'pengerusi', note: 'Approver: lulus atau tolak baucar' },
  { role: 'bendahari', note: 'Checker: semak baucar dan baki dana' },
  { role: 'penolong_bendahari', note: 'Maker: sedia baucar dan rekod kutipan' },
  { role: 'pemeriksa', note: 'Baca sahaja, untuk semakan akaun' },
];

const STATUS = {
  aktif: ['Aktif', 'bg-hijau-muda text-[#0B4A3A]'],
  dijemput: ['Dijemput', 'bg-[#FFF4DC] text-[#8A5A10]'],
  tidak_aktif: ['Tidak aktif', 'bg-[#EFEADD] text-kelabu'],
};

export default function PengurusanAjk() {
  const { masjidId, role, user } = useAuth();
  const [members, setMembers] = useState([]);
  const [msg, setMsg] = useState('');
  const [invite, setInvite] = useState(null); // { name, link } selepas jemputan berjaya
  const [editing, setEditing] = useState(null); // ahli yang sedang diedit

  useEffect(() => {
    const q = query(collection(db, 'memberships'), where('masjidId', '==', masjidId));
    return onSnapshot(q, (s) => {
      const order = ['setiausaha', 'pengerusi', 'bendahari', 'penolong_bendahari', 'pemeriksa', 'ak'];
      const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((m) => m.role !== 'ak')
        .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
      setMembers(rows);
    });
  }, [masjidId]);

  if (role !== 'setiausaha') {
    return <p className="text-kelabu">Hanya Setiausaha boleh mengurus akaun AJK.</p>;
  }

  async function sendInvite(form) {
    setMsg(''); setInvite(null);
    try {
      const res = await call('inviteAjk', { masjidId, ...form });
      setInvite({ name: form.name, email: form.email, link: res.setPasswordLink });
      return true;
    } catch (e) { setMsg(e.message || 'Jemputan gagal.'); return false; }
  }

  // Klik nama: jana pautan baharu untuk akaun itu dan papar dalam kad
  async function showLink(m) {
    setMsg('');
    setInvite({ name: m.name || m.email, email: m.email, link: null });
    try {
      const res = await call('ajkLink', { masjidId, uid: m.uid });
      setInvite({ name: m.name || m.email, email: m.email, link: res.setPasswordLink });
    } catch (e) {
      setInvite(null);
      setMsg(e.message || 'Gagal mendapatkan pautan.');
    }
  }

  async function saveEdit(form) {
    setMsg('');
    try {
      await call('updateAjk', { masjidId, uid: editing.uid, ...form });
      setMsg(`Akaun ${form.name} dikemas kini.`);
      setEditing(null);
      return true;
    } catch (e) { setMsg(e.message || 'Kemas kini gagal.'); return false; }
  }

  async function deactivate(m) {
    if (!confirm(`Nyahaktif akaun ${m.name || m.email}? Mereka tidak boleh log masuk ke masjid ini lagi.`)) return;
    setMsg('');
    try { await call('deactivateAjk', { masjidId, uid: m.uid }); setMsg('Akaun dinyahaktif.'); }
    catch (e) { setMsg(e.message || 'Gagal.'); }
  }

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl md:text-3xl font-extrabold">Pengurusan AJK</h1>
      <p className="text-kelabu mt-1">Hanya Setiausaha boleh mencipta, mengubah atau menyahaktifkan akaun AJK.</p>
      {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}
      {invite
        ? <InviteResult invite={invite} />
        : <p className="mt-4 p-4 rounded-2xl border border-dashed border-[#CFC8B6] text-sm text-kelabu">Klik nama AJK dalam senarai untuk mendapatkan pautan tetapkan kata laluan mereka.</p>}

      <div className="flex flex-wrap gap-5 mt-5 items-start">
        <div className="bg-white border border-garis rounded-2xl overflow-x-auto" style={{ flex: '999 1 520px' }}>
          <table className="jadual w-full text-sm">
            <thead className="text-left text-kelabu">
              <tr><th className="p-3">Nama</th><th className="p-3">Jawatan</th><th className="p-3">Status</th><th className="p-3">Tindakan</th></tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const [label, style] = STATUS[m.status] || STATUS.dijemput;
                return (
                  <tr key={m.id} className="border-t border-[#EFEADD]">
                    <td className="p-3">
                      {m.status === 'tidak_aktif'
                        ? <div className="font-bold">{m.name || '-'}</div>
                        : <button onClick={() => showLink(m)} title="Papar pautan tetapkan kata laluan"
                            className={`font-bold underline decoration-dotted underline-offset-4 text-left ${invite?.email === m.email ? 'text-hijau' : ''}`}>{m.name || '-'}</button>}
                      <div className="text-kelabu">{m.email}</div>
                    </td>
                    <td className="p-3" data-label="Jawatan">{m.jawatan}{m.jawatan !== ROLE_LABEL[m.role] && <div className="text-kelabu">{ROLE_LABEL[m.role]}</div>}</td>
                    <td className="p-3 max-md:!pt-2"><span className={`text-xs font-bold rounded px-2 py-1 ${style}`}>{label}</span></td>
                    <td className="p-3 whitespace-nowrap max-md:-ml-2">
                      <button onClick={() => setEditing(m)} className="text-hijau font-bold min-h-10 px-2">Edit</button>
                      {m.uid !== user.uid && m.role !== 'setiausaha' && m.status !== 'tidak_aktif' && (
                        <button onClick={() => deactivate(m)} className="text-[#9A3412] font-bold min-h-10 px-2">Nyahaktif</button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {members.length === 0 && <tr><td colSpan="4" className="p-6 text-kelabu">Belum ada akaun.</td></tr>}
            </tbody>
          </table>
        </div>
        {editing
          ? <EditForm key={editing.id} member={editing} onSubmit={saveEdit} onCancel={() => setEditing(null)} />
          : <InviteForm onSubmit={sendInvite} />}
      </div>
    </div>
  );
}

function InviteForm({ onSubmit }) {
  const blank = { name: '', email: '', role: 'penolong_bendahari', jawatan: '' };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const chosen = ROLE_OPTIONS.find((r) => r.role === form.role);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit({ ...form, jawatan: form.jawatan.trim() || ROLE_LABEL[form.role] });
    setBusy(false);
    if (ok) setForm(blank);
  }

  const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';
  return (
    <form onSubmit={submit} className="bg-white border border-garis rounded-2xl p-4 md:p-5 grid gap-3" style={{ flex: '1 1 300px' }}>
      <h2 className="text-lg font-extrabold">Cipta akaun AJK</h2>
      <label className="text-sm font-bold">Nama<input required value={form.name} onChange={set('name')} className={input} /></label>
      <label className="text-sm font-bold">Emel<input required type="email" value={form.email} onChange={set('email')} className={input} /></label>
      <label className="text-sm font-bold">Peranan dalam sistem
        <select value={form.role} onChange={set('role')} className={input}>
          {ROLE_OPTIONS.map((r) => <option key={r.role} value={r.role}>{ROLE_LABEL[r.role]}</option>)}
        </select>
      </label>
      <div className="bg-hijau-muda text-[#0B4A3A] rounded-lg p-3 text-sm">{chosen.note}</div>
      <label className="text-sm font-bold">Nama jawatan <span className="font-medium text-kelabu">(pilihan)</span>
        <input value={form.jawatan} onChange={set('jawatan')} placeholder={ROLE_LABEL[form.role]} className={input} />
      </label>
      <button disabled={busy} className="min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">
        {busy ? 'Sedang mencipta…' : 'Cipta akaun'}
      </button>
    </form>
  );
}

function EditForm({ member, onSubmit, onCancel }) {
  const [form, setForm] = useState({ name: member.name || '', jawatan: member.jawatan || '', role: member.role });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const isSetiausaha = member.role === 'setiausaha';
  const chosen = ROLE_OPTIONS.find((r) => r.role === form.role);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSubmit({ ...form, jawatan: form.jawatan.trim() || ROLE_LABEL[form.role] });
    setBusy(false);
  }

  const input = 'mt-1 w-full min-h-11 border border-[#CFC8B6] rounded-lg px-3 bg-white';
  return (
    <form onSubmit={submit} className="bg-white border-2 border-hijau rounded-2xl p-4 md:p-5 grid gap-3" style={{ flex: '1 1 300px' }}>
      <h2 className="text-lg font-extrabold">Kemas kini akaun</h2>
      <div className="text-sm text-kelabu break-all">{member.email}</div>
      <label className="text-sm font-bold">Nama<input required value={form.name} onChange={set('name')} className={input} /></label>
      <label className="text-sm font-bold">Peranan dalam sistem
        {isSetiausaha
          ? <div className={`${input} flex items-center bg-[#EFEADD]`}>Setiausaha (tidak boleh ditukar)</div>
          : <select value={form.role} onChange={set('role')} className={input}>
              {ROLE_OPTIONS.map((r) => <option key={r.role} value={r.role}>{ROLE_LABEL[r.role]}</option>)}
            </select>}
      </label>
      {chosen && <div className="bg-hijau-muda text-[#0B4A3A] rounded-lg p-3 text-sm">{chosen.note}</div>}
      <label className="text-sm font-bold">Nama jawatan
        <input value={form.jawatan} onChange={set('jawatan')} placeholder={ROLE_LABEL[form.role]} className={input} />
      </label>
      {member.status === 'tidak_aktif' && <p className="text-sm text-kelabu">Akaun ini tidak aktif. Perubahan disimpan tetapi akaun kekal tanpa akses.</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="flex-1 min-h-12 rounded-xl bg-hijau text-white font-extrabold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" onClick={onCancel} className="min-h-12 px-4 rounded-xl border border-[#CFC8B6] font-bold">Batal</button>
      </div>
    </form>
  );
}

// Selepas akaun dicipta: Setiausaha hantar pautan tetapkan kata laluan kepada AJK
function InviteResult({ invite }) {
  const [copied, setCopied] = useState(false);
  const text = `Assalamualaikum ${invite.name}. Akaun AJK anda untuk sistem dana masjid telah disediakan. Tetapkan kata laluan di pautan ini, kemudian log masuk dengan emel ${invite.email}:\n${invite.link}`;

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setCopied(false); }
  }

  return (
    <div className="mt-4 p-4 md:p-5 rounded-2xl border border-[#EBD39A] bg-[#FFF4DC]">
      <div className="font-extrabold">Pautan untuk {invite.name}</div>
      <div className="text-sm text-kelabu break-all">{invite.email}</div>
      <p className="text-sm mt-1">Hantar kepada mereka untuk menetapkan kata laluan. Pautan luput dalam masa lebih kurang sejam; klik nama sekali lagi untuk pautan baharu. Jangan kongsi di kumpulan awam.</p>
      {invite.link ? (
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={copy} className="min-h-11 px-4 rounded-lg bg-white border border-[#CFC8B6] font-bold">{copied ? 'Disalin' : 'Salin mesej'}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
            className="min-h-11 px-4 rounded-lg bg-hijau text-white font-bold flex items-center">Hantar melalui WhatsApp</a>
        </div>
      ) : <p className="mt-3 text-sm font-bold">Menyediakan pautan…</p>}
    </div>
  );
}
