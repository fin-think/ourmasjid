import { useEffect, useState } from 'react';
import { call } from '../lib/firebase.js';
import { Card } from './context.jsx';

const NAMES = [['subuh', 'Subuh'], ['syuruk', 'Syuruk'], ['zohor', 'Zohor'], ['asar', 'Asar'], ['maghrib', 'Maghrib'], ['isyak', 'Isyak']];

// Waktu solat hari ini ikut zon masjid; waktu seterusnya diserlahkan
export default function WaktuSolat({ masjidId }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    let alive = true;
    call('waktuSolat', { masjidId }).then((d) => alive && setData(d)).catch(() => alive && setErr(true));
    const t = setInterval(() => tick((x) => x + 1), 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, [masjidId]);

  if (err) return null;
  if (!data) return <Card><div className="text-sm text-kelabu">Memuatkan waktu solat…</div></Card>;

  const now = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(11, 16);
  const next = NAMES.find(([k]) => k !== 'syuruk' && data.times[k] > now)?.[0] || 'subuh';

  return (
    <Card>
      <div className="flex justify-between items-baseline">
        <div className="font-extrabold">Waktu solat hari ini</div>
        <div className="text-xs text-kelabu">Zon {data.zone} · JAKIM</div>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3">
        {NAMES.map(([k, label]) => (
          <div key={k} className={`rounded-xl py-2 text-center ${k === next ? 'bg-hijau text-white' : 'bg-krim'}`}>
            <div className={`text-xs font-bold ${k === next ? 'text-white/85' : 'text-kelabu'}`}>{label}</div>
            <div className="text-lg font-extrabold">{data.times[k]}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
