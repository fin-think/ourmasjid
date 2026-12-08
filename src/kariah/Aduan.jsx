import { Link } from 'react-router-dom';
import { collection, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate } from '../lib/period.js';
import { useKariah, Card } from './context.jsx';
import { useList } from './data.js';
import { BackLink } from './KariahApp.jsx';

export const ADUAN_STATUS = {
  baharu: ['Diterima', 'bg-[#FFF4DC] text-[#8A5A10]'],
  lawatan: ['Lawatan AJK', 'bg-[#FFF4DC] text-[#8A5A10]'],
  lulus: ['Diluluskan', 'bg-hijau-muda text-[#0B4A3A]'],
  selesai: ['Selesai', 'bg-hijau-muda text-[#0B4A3A]'],
  ditolak: ['Tidak diluluskan', 'bg-[#FBE6E0] text-[#9A3412]'],
};

export default function Aduan() {
  const { user } = useAuth();
  const { masjidId } = useKariah();
  const rows = useList(() => query(collection(db, 'aduan'), where('masjidId', '==', masjidId), where('uid', '==', user.uid), orderBy('createdAt', 'desc')), [masjidId, user.uid]);

  return (
    <div className="grid gap-4">
      <BackLink to="/kariah" label="Utama" />
      <div>
        <h1 className="text-2xl font-extrabold">Aduan Prihatin</h1>
        <p className="text-[15px] text-kelabu mt-1 leading-relaxed">Mohon bantuan kewangan atau bukan kewangan daripada masjid, untuk diri sendiri atau orang lain. AJK akan menilai dan melawat sebelum meluluskan.</p>
      </div>
      <Link to="/kariah/aduan/baru" className="min-h-13 py-3 rounded-2xl bg-hijau text-white text-[17px] font-extrabold flex items-center justify-center">Buat aduan baharu</Link>

      <div className="text-sm font-extrabold text-kelabu mt-1">ADUAN SAYA</div>
      {rows === null && <p className="text-kelabu">Memuatkan…</p>}
      {rows?.length === 0 && <p className="text-kelabu">Belum ada aduan.</p>}
      {rows?.map((a) => {
        const [label, style] = ADUAN_STATUS[a.status] || ADUAN_STATUS.baharu;
        return (
          <Card key={a.id}>
            <div className="flex justify-between gap-2 items-start">
              <div className="min-w-0">
                <div className="font-extrabold">{a.forSelf ? 'Untuk diri sendiri' : `Untuk ${a.beneficiaryName}`}</div>
                <div className="text-sm text-kelabu">{a.jenis === 'kewangan' ? 'Kewangan' : 'Bukan kewangan'} · {a.kekerapan === 'berulang' ? 'Berulang' : 'Sekali'} · {fmtDate(a.createdAt?.toDate())}</div>
              </div>
              <span className={`text-xs font-bold rounded-lg px-2 py-1 whitespace-nowrap ${style}`}>{label}</span>
            </div>
            <p className="text-[15px] mt-2 line-clamp-3">{a.butiran}</p>
            {a.status === 'lawatan' && a.visitDate && <div className="text-sm text-kelabu mt-2">Lawatan dijadualkan: {a.visitDate}</div>}
            {a.status === 'ditolak' && a.reason && <div className="text-sm text-kelabu mt-2">Sebab: {a.reason}</div>}
            {a.status === 'lulus' && a.kekerapan === 'berulang' && !a.exemptAttendance && (
              <div className="text-sm mt-2 p-2 rounded-lg bg-[#FFF4DC]">Bantuan diterima dengan hadir ke masjid setiap Jumaat.</div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
