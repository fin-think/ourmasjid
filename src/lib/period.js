// Tempoh laporan dalam waktu Malaysia (UTC+8). Sama dengan periodRange dalam functions/index.js.
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;
const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

export function periodRange(type, period) {
  const [y, m] = period.split('-').map(Number);
  const mo = type === 'bulanan' ? m - 1 : 0;
  const start = new Date(Date.UTC(y, mo, 1) - MYT_OFFSET_MS);
  const end = type === 'bulanan'
    ? new Date(Date.UTC(y, mo + 1, 1) - MYT_OFFSET_MS)
    : new Date(Date.UTC(y + 1, 0, 1) - MYT_OFFSET_MS);
  return { start, end };
}

export function periodLabel(type, period) {
  if (type === 'tahunan') return `Tahun ${period}`;
  const [y, m] = period.split('-').map(Number);
  return `${BULAN[m - 1]} ${y}`;
}

// 12 bulan terakhir (terbaru dahulu) dan 3 tahun terakhir, ikut waktu Malaysia
export function periodOptions(type) {
  const now = new Date(Date.now() + MYT_OFFSET_MS);
  const y = now.getUTCFullYear();
  if (type === 'tahunan') return [y, y - 1, y - 2].map(String);
  const out = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(y, now.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export function fmtDate(d) {
  return d ? d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }) : '-';
}

// Penyata dana daripada entri lejar (sama logik dengan submitReport)
export function buildStatement(funds, entries, start) {
  const rows = {};
  funds.forEach((f) => { rows[f.id] = { id: f.id, name: f.name, restricted: !!f.restricted, openingSen: 0, inSen: 0, outSen: 0, closingSen: 0 }; });
  entries.forEach((e) => {
    const r = rows[e.fundId];
    if (!r || !e.date) return;
    const signed = e.direction === 'in' ? e.amountSen : -e.amountSen;
    if (e.date < start) r.openingSen += signed;
    else if (e.direction === 'in') r.inSen += e.amountSen;
    else if (e.source === 'reversal') r.inSen -= e.amountSen; // batal derma: kurangkan terimaan
    else r.outSen += e.amountSen;
  });
  const list = Object.values(rows).sort((a, b) => a.name.localeCompare(b.name));
  const totals = { openingSen: 0, inSen: 0, outSen: 0, closingSen: 0 };
  list.forEach((r) => {
    r.closingSen = r.openingSen + r.inSen - r.outSen;
    for (const k of Object.keys(totals)) totals[k] += r[k];
  });
  return { list, totals };
}
