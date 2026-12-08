import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';
import { fmtDate } from '../lib/period.js';
import { useKariah, Card } from './context.jsx';
import { useList, publicFundsQuery, myDonationsQuery, DONATION_STATUS } from './data.js';
import { BantuanCard } from './Utama.jsx';

export default function Infaq() {
  const { user } = useAuth();
  const { masjidId } = useKariah();
  const funds = useList(() => publicFundsQuery(masjidId), [masjidId]);
  const kempen = useList(() => query(collection(db, 'kempen'), where('masjidId', '==', masjidId)), [masjidId]) || [];
  const donations = useList(() => myDonationsQuery(masjidId, user.uid), [masjidId, user.uid]) || [];

  const active = (funds || []).filter((f) => f.active);
  const bantuan = active.filter((f) => f.type === 'bantuan' && !f.completedAt);
  const kempenFunds = active.filter((f) => f.type === 'kempen');
  const tabung = active.filter((f) => !['bantuan', 'kempen', 'khairat'].includes(f.type)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-extrabold">Infaq</h1>
        <p className="text-[15px] text-kelabu mt-1">Pilih tabung atau kes yang ingin anda sokong.</p>
      </div>

      {bantuan.map((f) => <BantuanCard key={f.id} f={f} />)}

      {kempenFunds.map((f) => {
        const k = kempen.find((x) => x.fundId === f.id);
        return (
          <Link key={f.id} to={k ? `/kariah/kempen/${k.id}` : `/kariah/infaq/${f.id}`} className="block bg-[#FFF4DC] border border-[#EBD39A] rounded-2xl p-4">
            <div className="text-xs font-bold text-[#8A5A10]">KEMPEN</div>
            <div className="text-lg font-extrabold mt-0.5">{f.name.replace(/^Kempen: /, '')}</div>
            <div className="text-sm text-kelabu mt-1">{rm(f.raisedSen)} terkumpul{f.targetSen ? ` daripada ${rm(f.targetSen)}` : ''}</div>
          </Link>
        );
      })}

      <div className="text-sm font-extrabold text-kelabu mt-1">TABUNG MASJID</div>
      {funds === null && <p className="text-kelabu">Memuatkan…</p>}
      {funds && tabung.length === 0 && <p className="text-kelabu">Belum ada tabung dibuka kepada ahli kariah.</p>}
      <div className="grid gap-2">
        {tabung.map((f) => (
          <Link key={f.id} to={`/kariah/infaq/${f.id}`} className="flex items-center gap-3 bg-white border border-garis rounded-2xl p-4 min-h-16">
            <div className="w-11 h-11 rounded-full bg-hijau-muda flex items-center justify-center shrink-0 text-hijau">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z" /></svg>
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-extrabold">{f.name}</div>
              {f.restricted && <div className="text-sm text-kelabu">Dana terikat: hanya untuk tujuan ini</div>}
            </div>
            <span aria-hidden="true" className="text-xl text-kelabu">›</span>
          </Link>
        ))}
      </div>

      <div className="text-sm font-extrabold text-kelabu mt-3">REKOD DERMA SAYA</div>
      {donations.length === 0 && <p className="text-kelabu text-[15px]">Belum ada rekod. Selepas berinfaq melalui QR, tekan "Saya dah derma" supaya masjid boleh sahkan.</p>}
      {donations.map((d) => {
        const [label, style] = DONATION_STATUS[d.status] || DONATION_STATUS.menunggu;
        return (
          <Card key={d.id}>
            <div className="flex justify-between gap-3">
              <div className="min-w-0"><div className="font-bold">{d.fundName}</div><div className="text-sm text-kelabu">{fmtDate(d.date?.toDate())}{d.khairatYear ? ` · yuran ${d.khairatYear}` : ''}</div></div>
              <div className="font-extrabold whitespace-nowrap">{rm(d.amountSen)}</div>
            </div>
            <span className={`inline-block mt-2 text-xs font-bold rounded-lg px-2 py-1 ${style}`}>{label}</span>
            {d.status === 'ditolak' && d.reason && <div className="text-sm text-kelabu mt-1">{d.reason}</div>}
          </Card>
        );
      })}
    </div>
  );
}
