import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { rm } from '../lib/format.js';
import { useKariah, Card } from './context.jsx';
import WaktuSolat from './WaktuSolat.jsx';
import { useDoc, useList, publicFundsQuery, myDonationsQuery, ymMyt, yearMyt, isCounted } from './data.js';

export default function Utama() {
  const { user } = useAuth();
  const { masjidId, ak } = useKariah();
  const stats = useDoc(['masjidStats', masjidId], [masjidId]);
  const funds = useList(() => publicFundsQuery(masjidId), [masjidId]) || [];
  const donations = useList(() => myDonationsQuery(masjidId, user.uid), [masjidId, user.uid]) || [];
  const khairat = useDoc(['khairat', `${masjidId}_${user.uid}`], [masjidId, user.uid]);
  const kempen = useList(() => query(collection(db, 'kempen'), where('masjidId', '==', masjidId)), [masjidId]) || [];

  const ym = ymMyt();
  const month = stats?.months?.[ym] || {};
  const year = yearMyt();
  const myYear = donations.filter((d) => isCounted(d) && d.date?.toDate().getFullYear() === year);
  const khairatPaid = (khairat?.paidYears || []).includes(year);
  const bantuan = funds.filter((f) => f.type === 'bantuan' && f.active && !f.completedAt);
  const selesai = funds.filter((f) => f.type === 'bantuan' && f.completedAt)
    .sort((a, b) => b.completedAt.seconds - a.completedAt.seconds).slice(0, 3);
  const kempenAktif = kempen.filter((k) => k.active);

  return (
    <div className="grid gap-4">
      <div>
        <div className="text-[15px] text-kelabu">Assalamualaikum,</div>
        <div className="text-2xl font-extrabold leading-tight">{ak?.name || ''}</div>
        {ak?.memberNo && <div className="text-sm text-kelabu mt-0.5">No. ahli {ak.memberNo}</div>}
      </div>

      <WaktuSolat masjidId={masjidId} />

      <Link to="/kariah/aduan" className="flex items-center gap-4 bg-hijau text-white rounded-2xl p-4">
        <div className="w-12 h-12 rounded-full bg-emas flex items-center justify-center shrink-0">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B2B24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z" /></svg>
        </div>
        <div className="flex-1"><div className="text-lg font-extrabold">Aduan Prihatin</div><div className="text-sm text-white/85">Mohon bantuan untuk diri sendiri atau orang lain</div></div>
        <span aria-hidden="true" className="text-2xl">›</span>
      </Link>

      <Card>
        <div className="flex justify-between items-baseline"><div className="font-extrabold">Terimaan dan belanja masjid</div><div className="text-sm text-kelabu">Bulan ini</div></div>
        <div className="grid grid-cols-2 gap-3 mt-3">
          <div><div className="text-sm text-kelabu">Duit masuk</div><div className="text-xl font-extrabold text-hijau">{rm(month.inSen)}</div></div>
          <div><div className="text-sm text-kelabu">Duit keluar</div><div className="text-xl font-extrabold text-[#9A3412]">{rm(month.outSen)}</div></div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/kariah/infaq"><Card className="h-full">
          <div className="text-sm text-kelabu">Infaq anda tahun ini</div>
          <div className="text-xl font-extrabold mt-1">{rm(myYear.reduce((s, d) => s + d.amountSen, 0))}</div>
          <div className="text-sm text-kelabu">{myYear.length} kali derma</div>
        </Card></Link>
        <Link to="/kariah/khairat"><Card className="h-full">
          <div className="text-sm text-kelabu">Khairat kematian</div>
          <div className={`inline-block mt-2 text-sm font-bold rounded-lg px-2.5 py-1 ${khairatPaid ? 'bg-hijau-muda text-[#0B4A3A]' : 'bg-[#FFF4DC] text-[#8A5A10]'}`}>{khairatPaid ? `Aktif ${year}` : `Yuran ${year} belum`}</div>
          <div className="text-sm text-kelabu mt-1">{(khairat?.family || []).length} ahli keluarga</div>
        </Card></Link>
      </div>

      {bantuan.map((f) => <BantuanCard key={f.id} f={f} />)}

      {kempenAktif.map((k) => (
        <Link key={k.id} to={`/kariah/kempen/${k.id}`} className="block bg-[#FFF4DC] border border-[#EBD39A] rounded-2xl p-4">
          <div className="text-xs font-bold text-[#8A5A10]">KEMPEN</div>
          <div className="text-lg font-extrabold mt-0.5">{k.name}</div>
          <div className="text-sm text-kelabu mt-1 line-clamp-2">{k.description}</div>
          <div className="text-sm font-bold text-hijau mt-2">Lihat mata anak dan ganjaran ›</div>
        </Link>
      ))}

      {selesai.length > 0 && <div className="text-sm font-extrabold text-kelabu mt-2">LAPORAN BANTUAN</div>}
      {selesai.map((f) => (
        <Card key={f.id}>
          <div className="text-xs font-bold text-[#0B4A3A]">SELESAI DISERAHKAN</div>
          <div className="font-extrabold mt-0.5">{f.name.replace(/^Bantuan: /, '')}</div>
          <div className="text-sm text-kelabu mt-0.5">Jumlah terkumpul {rm(f.raisedSen)}</div>
          <p className="text-[15px] mt-2 leading-relaxed">{f.reportNote}</p>
          {f.proofUrls?.length > 0 && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              {f.proofUrls.map((u) => <img key={u} src={u} alt="Bukti penyerahan bantuan" className="rounded-xl w-full aspect-square object-cover" />)}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

export function Progress({ raised = 0, target }) {
  const pct = target ? Math.min(100, Math.round((raised / target) * 100)) : null;
  return (
    <>
      {pct !== null && <div className="h-2.5 rounded-full bg-[#EFEADD] mt-3"><div className="h-2.5 rounded-full bg-hijau" style={{ width: `${pct}%` }} /></div>}
      <div className="text-sm text-kelabu mt-2">{rm(raised)}{target ? ` daripada ${rm(target)}` : ' terkumpul'}</div>
    </>
  );
}

export function BantuanCard({ f }) {
  return (
    <Card>
      <div className="flex justify-between items-center gap-2">
        <div className="text-xs font-bold text-[#8A5A10]">KES BANTUAN · {f.kekerapan === 'berulang' ? 'BERULANG' : 'SEKALI'}</div>
        <div className="text-xs font-bold rounded-lg px-2 py-0.5 bg-hijau-muda text-[#0B4A3A]">Disahkan AJK</div>
      </div>
      <div className="text-lg font-extrabold mt-1">{f.name.replace(/^Bantuan: /, '')}</div>
      {f.summary && <p className="text-[15px] text-kelabu mt-1 leading-relaxed">{f.summary}</p>}
      <Progress raised={f.raisedSen} target={f.targetSen} />
      <Link to={`/kariah/infaq/${f.id}`} className="mt-3 min-h-12 rounded-xl bg-hijau text-white font-extrabold flex items-center justify-center">Derma</Link>
    </Card>
  );
}
