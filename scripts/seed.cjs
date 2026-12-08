// Sediakan masjid pilot pertama: majlis, masjid, dana lalai dan akaun Setiausaha.
// Jalankan sekali dari komputer anda (bukan dari pelayar):
//   1. Firebase Console > Project settings > Service accounts > Generate new private key
//      Simpan sebagai scripts/service-account.json (JANGAN commit fail ini).
//   2. cd functions && npm install && cd ..
//   3. node scripts/seed.cjs setiausaha@emel.com "Nama Masjid"

const path = require('path');
const admin = require(path.join(__dirname, '../functions/node_modules/firebase-admin'));
const serviceAccount = require('./service-account.json');

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

const FUNDS = [
  { name: 'Dana Am (pentadbiran)', type: 'am', restricted: false, public: true },
  { name: 'Pembangunan', type: 'pembangunan', restricted: false, public: true },
  { name: 'Wakaf', type: 'wakaf', restricted: true, public: true },
  { name: 'Khairat Kematian', type: 'khairat', restricted: true, public: false },
  { name: 'Kebajikan dan asnaf', type: 'kebajikan', restricted: false, public: true },
];

async function main() {
  const [email, masjidName] = process.argv.slice(2);
  if (!email || !masjidName) throw new Error('Guna: node scripts/seed.cjs <emel setiausaha> "<nama masjid>"');

  const councilId = 'maiwp';
  await db.doc(`councils/${councilId}`).set({ name: 'MAIWP / JAWI', state: 'WP' }, { merge: true });

  const masjidRef = db.collection('masjids').doc();
  await masjidRef.set({
    name: masjidName, councilId, state: 'WP', type: 'masjid', status: 'pilot',
    voucherSeq: 0, createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  for (const f of FUNDS) {
    await db.collection('funds').add({ ...f, masjidId: masjidRef.id, tpri: false, balanceSen: 0, active: true });
  }

  let user;
  try { user = await admin.auth().getUserByEmail(email); }
  catch { user = await admin.auth().createUser({ email }); }

  const claims = user.customClaims || {};
  await admin.auth().setCustomUserClaims(user.uid, {
    ...claims,
    m: { ...(claims.m || {}), [masjidRef.id]: 'setiausaha' },
    k: { ...(claims.k || {}), [masjidRef.id]: true }, // AJK juga ahli kariah
  });
  await masjidRef.update({ kariahSeq: 1 });
  await db.doc(`ahliKariah/${masjidRef.id}_${user.uid}`).set({
    masjidId: masjidRef.id, uid: user.uid, memberNo: 'AK-000001', name: '', phone: '', email,
    children: [], status: 'aktif', via: 'ajk', joinedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await db.doc(`users/${user.uid}`).set({ email, name: '', createdAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  await db.doc(`memberships/${masjidRef.id}_${user.uid}`).set({
    masjidId: masjidRef.id, uid: user.uid, role: 'setiausaha', jawatan: 'Setiausaha', status: 'aktif', name: '', email,
    invitedBy: 'platform', createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  const link = await admin.auth().generatePasswordResetLink(email);
  console.log('Masjid dicipta:', masjidRef.id);
  console.log('Pautan tetapkan kata laluan Setiausaha:\n', link);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
