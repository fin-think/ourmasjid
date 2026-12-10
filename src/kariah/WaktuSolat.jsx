import { useEffect, useState } from 'react';
import { call } from '../lib/firebase.js';
import { Card } from './context.jsx';

const NAMES = [['subuh', 'Subuh'], ['syuruk', 'Syuruk'], ['zohor', 'Zohor'], ['asar', 'Asar'], ['maghrib', 'Maghrib'], ['isyak', 'Isyak']];
const BULAN_HIJRAH = ['Muharram', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jamadilawal', 'Jamadilakhir', 'Rejab', 'Syaaban', 'Ramadan', 'Syawal', 'Zulkaedah', 'Zulhijjah'];
const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

const pad = (n) => String(n).padStart(2, '0');
const toSec = (hhmm) => { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 3600 + m * 60; };
const fmt = (sec) => `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;

function hijriText(h) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(h || '');
  if (!m) return '';
  return `${Number(m[3])} ${BULAN_HIJRAH[Number(m[2]) - 1] || ''} ${m[1]}H`;
}

// Jam biasa, jam Islam (hari bermula waktu Maghrib = 00:00), tarikh hijrah dan waktu solat hari ini
export default function WaktuSolat({ masjidId }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    call('waktuSolat', { masjidId }).then((d) => alive && setData(d)).catch(() => alive && setErr(true));
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; clearInterval(t); };
  }, [masjidId]);

  if (err) return null;
  if (!data) return <Card><div className="text-sm text-kelabu">Memuatkan waktu solat…</div></Card>;

  const myt = new Date(now + 8 * 3600 * 1000);
  const secNow = myt.getUTCHours() * 3600 + myt.getUTCMinutes() * 60 + myt.getUTCSeconds();
  const maghrib = toSec(data.times.maghrib);
  const lepasMaghrib = secNow >= maghrib;
  const secIslam = lepasMaghrib ? secNow - maghrib : secNow - maghrib + 86400;
  const hijri = hijriText(lepasMaghrib && data.hijriEsok ? data.hijriEsok : data.hijri);
  const hari = HARI[(myt.getUTCDay() + (lepasMaghrib ? 1 : 0)) % 7];
  const masihi = `${myt.getUTCDate()} ${BULAN[myt.getUTCMonth()]} ${myt.getUTCFullYear()}`;

  const hhmm = `${pad(myt.getUTCHours())}:${pad(myt.getUTCMinutes())}`;
  const next = NAMES.find(([k]) => k !== 'syuruk' && data.times[k] > hhmm)?.[0] || 'subuh';

  return (
    <Card>
      <div className="text-center">
        <div className="text-lg font-extrabold text-hijau">{hijri ? `${hari}, ${hijri}` : hari}</div>
        <div className="text-sm text-kelabu">{HARI[myt.getUTCDay()]}, {masihi}</div>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3">
        <div className="rounded-xl bg-krim py-3 text-center">
          <div className="text-xs font-bold text-kelabu">JAM BIASA</div>
          <div className="text-2xl font-extrabold tabular-nums">{fmt(secNow)}</div>
        </div>
        <div className="rounded-xl bg-hijau text-white py-3 text-center">
          <div className="text-xs font-bold text-white/85">JAM ISLAM</div>
          <div className="text-2xl font-extrabold tabular-nums">{fmt(secIslam)}</div>
        </div>
      </div>
      <p className="text-xs text-kelabu text-center mt-1.5">Jam Islam: hari bermula waktu Maghrib ({data.times.maghrib}) sebagai 00:00.</p>

      <div className="flex justify-between items-baseline mt-4">
        <div className="font-extrabold">Waktu solat hari ini</div>
        <div className="text-xs text-kelabu">Zon {data.zone} · JAKIM</div>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-2">
        {NAMES.map(([k, label]) => (
          <div key={k} className={`rounded-xl py-2 text-center ${k === next ? 'bg-emas/20 ring-2 ring-emas' : 'bg-krim'}`}>
            <div className="text-xs font-bold text-kelabu">{label}</div>
            <div className="text-lg font-extrabold">{data.times[k]}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
