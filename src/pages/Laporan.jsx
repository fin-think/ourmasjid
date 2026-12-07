import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { call, db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';
import { buildStatement, fmtDate, periodLabel, periodOptions, periodRange } from '../lib/period.js';

const SEND_ROLES = ['setiausaha'];

export default function Laporan() {
  const { masjidId, role } = useAuth();
  const [type, setType] = useState('bulanan');
  const [period, setPeriod] = useState(periodOptions('bulanan')[1]); // bulan lepas, yang sudah tamat
  const [params] = useSearchParams();
  const [view, setView] = useState(params.get('view') === 'buku' ? 'buku' : 'dana'); // dana | buku
  const [masjid, setMasjid] = useState(null);
  const [funds, setFunds] = useState([]);
  const [entries, setEntries] = useState([]);
  const [report, setReport] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Menu "Buku tunai" membuka halaman ini dengan ?view=buku
  useEffect(() => { if (params.get('view') === 'buku') setView('buku'); }, [params]);

  const { start, end } = useMemo(() => periodRange(type, period), [type, period]);
  const ended = end <= new Date();

  useEffect(() => onSnapshot(doc(db, 'masjids', masjidId), (s) => setMasjid(s.data())), [masjidId]);

  useEffect(() => {
    const q = query(collection(db, 'funds'), where('masjidId', '==', masjidId), orderBy('name'));
    return onSnapshot(q, (s) => setFunds(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [masjidId]);

  useEffect(() => {
    const q = query(collection(db, 'ledgerEntries'), where('masjidId', '==', masjidId),
      where('date', '<', end), orderBy('date', 'desc'));
    return onSnapshot(q, (s) => setEntries(s.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, date: x.date?.toDate() || null };
    })));
  }, [masjidId, end]);

  useEffect(() => {
    const ref = doc(db, 'reports', `${masjidId}_${type}_${period}`);
    return onSnapshot(ref, (s) => setReport(s.exists() ? s.data() : null), () => setReport(null));
  }, [masjidId, type, period]);

  const statement = useMemo(() => buildStatement(funds, entries, start), [funds, entries, start]);
  const bookRows = useMemo(() => entries.filter((e) => e.date && e.date >= start).reverse(), [entries, start]);
  const fundName = (id) => funds.find((f) => f.id === id)?.name || '-';
  const title = view === 'dana' ? 'Penyata Dana' : 'Buku Tunai';

  function changeType(t) {
    setType(t);
    setPeriod(periodOptions(t)[1]); // tempoh lepas yang sudah tamat
  }

  async function send() {
    if (!confirm(`Hantar laporan ${periodLabel(type, period)} kepada Majlis Agama? Selepas dihantar, laporan dikunci dan tidak boleh dipinda.`)) return;
    setBusy(true); setMsg('');
    try { await call('submitReport', { masjidId, type, period }); setMsg('Laporan dihantar kepada Majlis Agama.'); }
    catch (e) { setMsg(e.message || 'Gagal menghantar.'); }
    finally { setBusy(false); }
  }

  // Eksport sebagai CSV, boleh dibuka dalam Excel
  function exportCsv() {
    const lines = view === 'dana'
      ? [['Dana', 'Baki awal', 'Terimaan', 'Belanja', 'Baki akhir'],
         ...statement.list.map((r) => [r.name, r.openingSen, r.inSen, r.outSen, r.closingSen].map((v, i) => (i ? (v / 100).toFixed(2) : v))),
         ['Jumlah', ...['openingSen', 'inSen', 'outSen', 'closingSen'].map((k) => (statement.totals[k] / 100).toFixed(2))]]
      : [['Tarikh', 'Dana', 'Butiran', 'Masuk', 'Keluar'],
         ...bookRows.map((e) => [fmtDate(e.date), fundName(e.fundId), e.description,
           e.direction === 'in' ? (e.amountSen / 100).toFixed(2) : '', e.direction === 'out' ? (e.amountSen / 100).toFixed(2) : ''])];
    const csv = lines.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${title} ${period}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  const btn = 'min-h-11 px-3 md:px-4 rounded-lg bg-white border border-[#CFC8B6] font-bold text-sm md:text-base';
  return (
    <div className="max-w-6xl">
      <div className="print:hidden">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Laporan</h1>
            {report
              ? <span className="inline-block mt-2 text-sm font-bold rounded px-3 py-1 bg-hijau-muda text-[#0B4A3A]">Dihantar kepada Majlis Agama pada {fmtDate(report.submittedAt?.toDate())}</span>
              : <span className="inline-block mt-2 text-sm font-bold rounded px-3 py-1 bg-[#FFF4DC] text-[#8A5A10]">Belum dihantar kepada Majlis Agama</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => window.print()} className={btn}>Cetak</button>
            <button onClick={() => window.print()} className={btn} title="Pilih 'Save as PDF' dalam tetingkap cetak">Simpan PDF</button>
            <button onClick={exportCsv} className={btn}>Eksport Excel</button>
            {SEND_ROLES.includes(role) && !report && (
              <button onClick={send} disabled={busy || !ended}
                className="min-h-11 px-4 rounded-lg bg-hijau text-white font-extrabold disabled:opacity-50"
                title={ended ? '' : 'Tempoh belum tamat'}>
                {busy ? 'Menghantar…' : 'Hantar kepada Majlis Agama'}
              </button>
            )}
          </div>
        </div>
        {msg && <p className="mt-3 p-3 rounded-xl bg-white border border-garis">{msg}</p>}
        {!ended && <p className="mt-3 text-sm text-kelabu">Tempoh ini belum tamat. Laporan boleh dihantar selepas hujung tempoh.</p>}

        <div className="flex flex-wrap gap-3 mt-4">
          <Seg value={view} onChange={setView} options={[['dana', 'Penyata dana'], ['buku', 'Buku tunai']]} />
          <Seg value={type} onChange={changeType} options={[['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']]} />
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className="min-h-11 px-3 rounded-lg border border-[#CFC8B6] bg-white font-bold">
            {periodOptions(type).map((p) => <option key={p} value={p}>{periodLabel(type, p)}</option>)}
          </select>
        </div>
      </div>

      {/* Kertas laporan: ini yang dicetak */}
      <div className="mt-5 bg-white border border-garis rounded-2xl p-4 md:p-8 print:border-0 print:p-0 print:mt-0 overflow-x-auto">
        <div className="text-center">
          <div className="text-base md:text-lg font-extrabold uppercase">{masjid?.name || ''}</div>
          <div className="font-bold">{title} bagi {periodLabel(type, period)}</div>
        </div>

        {view === 'dana' ? (
          <table className="w-full min-w-[520px] text-xs md:text-sm mt-6 print:min-w-0 print:text-sm">
            <thead><tr className="border-y-2 border-teks text-left">
              <th className="py-2">Dana</th><th className="py-2 text-right">Baki awal</th><th className="py-2 text-right">Terimaan</th><th className="py-2 text-right">Belanja</th><th className="py-2 text-right">Baki akhir</th>
            </tr></thead>
            <tbody>
              {statement.list.map((r) => (
                <tr key={r.id} className="border-b border-garis">
                  <td className="py-2">{r.name}{r.restricted ? ' (terikat)' : ''}</td>
                  <td className="py-2 text-right">{rm(r.openingSen)}</td>
                  <td className="py-2 text-right">{rm(r.inSen)}</td>
                  <td className="py-2 text-right">{rm(r.outSen)}</td>
                  <td className="py-2 text-right font-bold">{rm(r.closingSen)}</td>
                </tr>
              ))}
              <tr className="border-b-2 border-teks font-extrabold">
                <td className="py-2">Jumlah</td>
                <td className="py-2 text-right">{rm(statement.totals.openingSen)}</td>
                <td className="py-2 text-right">{rm(statement.totals.inSen)}</td>
                <td className="py-2 text-right">{rm(statement.totals.outSen)}</td>
                <td className="py-2 text-right">{rm(statement.totals.closingSen)}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[520px] text-xs md:text-sm mt-6 print:min-w-0 print:text-sm">
            <thead><tr className="border-y-2 border-teks text-left">
              <th className="py-2">Tarikh</th><th className="py-2">Dana</th><th className="py-2">Butiran</th><th className="py-2 text-right">Masuk</th><th className="py-2 text-right">Keluar</th>
            </tr></thead>
            <tbody>
              {bookRows.map((e) => (
                <tr key={e.id} className="border-b border-garis">
                  <td className="py-2 whitespace-nowrap">{fmtDate(e.date)}</td>
                  <td className="py-2">{fundName(e.fundId)}</td>
                  <td className="py-2">{e.description}</td>
                  <td className="py-2 text-right">{e.direction === 'in' ? rm(e.amountSen) : ''}</td>
                  <td className="py-2 text-right">{e.direction === 'out' ? rm(e.amountSen) : ''}</td>
                </tr>
              ))}
              {bookRows.length === 0 && <tr><td colSpan="5" className="py-6 text-kelabu">Tiada transaksi dalam tempoh ini.</td></tr>}
            </tbody>
          </table>
        )}

        <div className="flex justify-between mt-20 text-sm gap-10">
          <div className="flex-1 max-w-56 border-t border-teks pt-2 text-center">Bendahari</div>
          <div className="flex-1 max-w-56 border-t border-teks pt-2 text-center">Pengerusi</div>
        </div>
      </div>
    </div>
  );
}

function Seg({ value, onChange, options }) {
  return (
    <div className="flex rounded-lg border border-[#CFC8B6] overflow-hidden bg-white">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)}
          className={`min-h-11 px-4 font-bold ${value === v ? 'bg-hijau text-white' : ''}`}>{label}</button>
      ))}
    </div>
  );
}
