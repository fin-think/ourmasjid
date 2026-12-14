// OurMasjid — Cloud Functions (Fasa pilot)
// Semua tulisan kewangan berlaku di sini, bukan di pelayar.

const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const crypto = require('crypto');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const { getStorage, getDownloadURL } = require('firebase-admin/storage');

admin.initializeApp();
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

setGlobalOptions({ region: 'asia-southeast1' });

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000; // waktu Malaysia UTC+8

const ROLES = ['setiausaha', 'pengerusi', 'bendahari', 'penolong_bendahari', 'pemeriksa', 'ak'];

// ---------- Pembantu ----------

function roleOf(auth, masjidId) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sila log masuk.');
  const m = auth.token.m || {};
  return m[masjidId] || null;
}

function requireRole(auth, masjidId, allowed) {
  const role = roleOf(auth, masjidId);
  if (!allowed.includes(role)) {
    throw new HttpsError('permission-denied', 'Peranan anda tidak dibenarkan untuk tindakan ini.');
  }
  return role;
}

function requireString(v, name) {
  if (typeof v !== 'string' || !v.trim()) throw new HttpsError('invalid-argument', `${name} diperlukan.`);
  return v.trim();
}

function requireSen(v) {
  if (!Number.isInteger(v) || v <= 0) {
    throw new HttpsError('invalid-argument', 'Jumlah mesti integer sen yang positif.');
  }
  return v;
}

function audit(tx, masjidId, uid, action, target) {
  tx.set(db.collection('auditLog').doc(), {
    masjidId, uid, action, target, at: FieldValue.serverTimestamp(),
  });
}

// Bulan 'YYYY-MM' (waktu Malaysia) bagi satu tarikh
function monthKey(when) {
  const myt = new Date(when.getTime() + MYT_OFFSET_MS);
  return `${myt.getUTCFullYear()}-${String(myt.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Ringkasan awam terimaan/belanja bulanan (dibaca oleh ahli kariah)
function statsInc(tx, masjidId, when, field, amountSen) {
  tx.set(db.collection('masjidStats').doc(masjidId), {
    masjidId, months: { [monthKey(when)]: { [field]: FieldValue.increment(amountSen) } },
  }, { merge: true });
}

// Tulis satu kutipan: rekod kutipan, baki dana, entri lejar, ringkasan bulanan.
// Pemanggil mesti sudah membaca dana dan menyemak tempoh dikunci (semua bacaan sebelum tulisan).
function writeCollection(tx, { masjidId, fundRef, fund, kind, amountSen, when, slipNo, receiptNo, witnessNames, description, uid, donationId }) {
  const cRef = db.collection('collections').doc();
  tx.set(cRef, {
    masjidId, fundId: fundRef.id, kind, amountSen, date: when,
    slipNo: slipNo ? String(slipNo).trim() : null,
    receiptNo: receiptNo ? String(receiptNo).trim() : null,
    witnessNames: witnessNames || [],
    description: description ? String(description).trim() : '',
    donationId: donationId || null,
    createdBy: uid, createdAt: FieldValue.serverTimestamp(),
  });
  tx.update(fundRef, { balanceSen: (fund.balanceSen || 0) + amountSen, raisedSen: FieldValue.increment(amountSen) });
  const lRef = db.collection('ledgerEntries').doc();
  tx.set(lRef, {
    masjidId, fundId: fundRef.id, date: when, direction: 'in', amountSen,
    source: 'collection', refId: cRef.id,
    description: description ? String(description).trim() : KIND_LABEL[kind],
    reversalOf: null, createdBy: uid, createdAt: FieldValue.serverTimestamp(),
  });
  statsInc(tx, masjidId, when, 'inSen', amountSen);
  return { collectionId: cRef.id, ledgerId: lRef.id };
}

async function setMasjidClaim(uid, masjidId, role) {
  const user = await admin.auth().getUser(uid);
  const claims = user.customClaims || {};
  const m = { ...(claims.m || {}) };
  if (role) m[masjidId] = role; else delete m[masjidId];
  await admin.auth().setCustomUserClaims(uid, { ...claims, m });
}

// ---------- Pengurusan AJK (Setiausaha sahaja) ----------

// Setiausaha cipta/jemput akaun AJK. Pulangkan pautan tetap kata laluan untuk dihantar.
exports.inviteAjk = onCall(async (req) => {
  const { masjidId, name, email, role, jawatan } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['setiausaha']);
  const cleanEmail = requireString(email, 'Emel').toLowerCase();
  if (!ROLES.includes(role) || role === 'ak') {
    throw new HttpsError('invalid-argument', 'Peranan AJK tidak sah.');
  }
  if (role === 'setiausaha') {
    throw new HttpsError('invalid-argument', 'Akaun Setiausaha hanya dicipta oleh pentadbir platform.');
  }

  let user;
  try {
    user = await admin.auth().getUserByEmail(cleanEmail);
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    user = await admin.auth().createUser({ email: cleanEmail, displayName: requireString(name, 'Nama') });
  }

  const memRef = db.collection('memberships').doc(`${masjidId}_${user.uid}`);
  await db.runTransaction(async (tx) => {
    const existing = await tx.get(memRef);
    if (existing.exists && existing.data().role === 'setiausaha') {
      throw new HttpsError('failed-precondition', 'Akaun ini ialah Setiausaha dan tidak boleh ditukar di sini.');
    }
    tx.set(db.collection('users').doc(user.uid), {
      name: name || user.displayName || '', email: cleanEmail, createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    tx.set(memRef, {
      masjidId, uid: user.uid, role, jawatan: jawatan || role, status: 'dijemput',
      name: name || user.displayName || '', email: cleanEmail,
      invitedBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'inviteAjk', memRef.id);
  });
  await setMasjidClaim(user.uid, masjidId, role);
  // AJK juga ahli kariah masjid itu; kekal ahli kariah walaupun kemudian dinyahaktif sebagai AJK
  await ensureKariah(user.uid, masjidId, { name: name || user.displayName || '', email: cleanEmail, via: 'ajk' });

  const link = await admin.auth().generatePasswordResetLink(cleanEmail);
  return { uid: user.uid, setPasswordLink: link };
});

// Setiausaha kemas kini nama, nama jawatan atau peranan akaun AJK.
// Peranan Setiausaha sendiri tidak boleh ditukar di sini.
exports.updateAjk = onCall(async (req) => {
  const { masjidId, uid, name, jawatan, role } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireString(uid, 'uid');
  requireRole(req.auth, masjidId, ['setiausaha']);
  const cleanName = requireString(name, 'Nama');

  const memRef = db.collection('memberships').doc(`${masjidId}_${uid}`);
  let newRole = null;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(memRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Akaun tiada.');
    const cur = snap.data();
    newRole = cur.role;
    if (role && role !== cur.role) {
      if (cur.role === 'setiausaha' || role === 'setiausaha') {
        throw new HttpsError('failed-precondition', 'Peranan Setiausaha hanya boleh ditukar oleh pentadbir platform.');
      }
      if (!ROLES.includes(role) || role === 'ak') throw new HttpsError('invalid-argument', 'Peranan AJK tidak sah.');
      newRole = role;
    }
    tx.update(memRef, {
      name: cleanName,
      jawatan: (jawatan && String(jawatan).trim()) || cur.jawatan,
      role: newRole,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(db.collection('users').doc(uid), { name: cleanName }, { merge: true });
    audit(tx, masjidId, req.auth.uid, 'updateAjk', memRef.id);
    // Akaun tidak aktif kekal tanpa akses walaupun perananya ditukar
    if (cur.status === 'tidak_aktif') newRole = null;
  });
  if (newRole) await setMasjidClaim(uid, masjidId, newRole);
  return { ok: true };
});

// Setiausaha jana pautan tetapkan kata laluan untuk akaun AJK (baharu setiap kali; luput sendiri)
exports.ajkLink = onCall(async (req) => {
  const { masjidId, uid } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireString(uid, 'uid');
  requireRole(req.auth, masjidId, ['setiausaha']);
  const mem = await db.collection('memberships').doc(`${masjidId}_${uid}`).get();
  if (!mem.exists) throw new HttpsError('not-found', 'Akaun tiada.');
  if (mem.data().status === 'tidak_aktif') throw new HttpsError('failed-precondition', 'Akaun ini tidak aktif.');
  const user = await admin.auth().getUser(uid);
  if (!user.email) throw new HttpsError('failed-precondition', 'Akaun ini tiada emel.');
  const link = await admin.auth().generatePasswordResetLink(user.email);
  return { setPasswordLink: link };
});

// ---------- Profil masjid ----------

// Setiausaha tetapkan logo masjid selepas memuat naik ke Storage (masjids/{id}/logo/...).
// path null = buang logo.
exports.setMasjidLogo = onCall(async (req) => {
  const { masjidId, path } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['setiausaha']);

  let logoUrl = null;
  let logoPath = null;
  if (path) {
    const re = new RegExp(`^masjids/${masjidId}/logo/[A-Za-z0-9._-]+$`);
    if (typeof path !== 'string' || !re.test(path)) throw new HttpsError('invalid-argument', 'Laluan logo tidak sah.');
    const file = getStorage().bucket().file(path);
    const [exists] = await file.exists();
    if (!exists) throw new HttpsError('not-found', 'Fail logo tidak dijumpai.');
    const [meta] = await file.getMetadata();
    if (!/^image\/(png|jpeg|webp)$/.test(meta.contentType || '')) throw new HttpsError('invalid-argument', 'Logo mesti gambar PNG, JPG atau WebP.');
    logoUrl = await getDownloadURL(file);
    logoPath = path;
  }

  const ref = db.collection('masjids').doc(masjidId);
  await db.runTransaction(async (tx) => {
    tx.update(ref, { logoUrl, logoPath, updatedAt: FieldValue.serverTimestamp() });
    audit(tx, masjidId, req.auth.uid, path ? 'setMasjidLogo' : 'removeMasjidLogo', masjidId);
  });
  return { logoUrl };
});

// Setiausaha nyahaktif akaun AJK
exports.deactivateAjk = onCall(async (req) => {
  const { masjidId, uid } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireString(uid, 'uid');
  requireRole(req.auth, masjidId, ['setiausaha']);
  if (uid === req.auth.uid) throw new HttpsError('failed-precondition', 'Tidak boleh nyahaktif akaun sendiri.');

  const memRef = db.collection('memberships').doc(`${masjidId}_${uid}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(memRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Akaun tiada.');
    tx.update(memRef, { status: 'tidak_aktif' });
    audit(tx, masjidId, req.auth.uid, 'deactivateAjk', memRef.id);
  });
  await setMasjidClaim(uid, masjidId, null);
  return { ok: true };
});

// ---------- Baucar: Maker -> Checker -> Approver ----------

exports.createVoucher = onCall(async (req) => {
  const { masjidId, fundId, payee, description, amountSen, attachments } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['penolong_bendahari', 'bendahari']);
  requireString(fundId, 'Dana');
  requireString(payee, 'Penerima');
  requireString(description, 'Butiran');
  requireSen(amountSen);

  const masjidRef = db.collection('masjids').doc(masjidId);
  const fundRef = db.collection('funds').doc(fundId);
  const vRef = db.collection('vouchers').doc();

  await db.runTransaction(async (tx) => {
    const [masjid, fund] = await Promise.all([tx.get(masjidRef), tx.get(fundRef)]);
    if (!masjid.exists) throw new HttpsError('not-found', 'Masjid tiada.');
    if (!fund.exists || fund.data().masjidId !== masjidId || !fund.data().active) {
      throw new HttpsError('invalid-argument', 'Dana tidak sah.');
    }
    const seq = (masjid.data().voucherSeq || 0) + 1;
    tx.update(masjidRef, { voucherSeq: seq });
    tx.set(vRef, {
      masjidId, fundId, no: `BV-${String(seq).padStart(4, '0')}`,
      payee: payee.trim(), description: description.trim(), amountSen,
      attachments: Array.isArray(attachments) ? attachments.slice(0, 10) : [],
      status: 'menunggu_semakan', makerUid: req.auth.uid, checkerUid: null, approverUid: null,
      history: [{ at: new Date(), by: req.auth.uid, action: 'disedia' }],
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'createVoucher', vRef.id);
  });
  return { voucherId: vRef.id };
});

// Bendahari semak: sahkan baki dana mencukupi
exports.checkVoucher = onCall(async (req) => {
  const { voucherId, approve, note } = req.data || {};
  requireString(voucherId, 'voucherId');
  const vRef = db.collection('vouchers').doc(voucherId);

  await db.runTransaction(async (tx) => {
    const v = await tx.get(vRef);
    if (!v.exists) throw new HttpsError('not-found', 'Baucar tiada.');
    const d = v.data();
    requireRole(req.auth, d.masjidId, ['bendahari']);
    if (d.status !== 'menunggu_semakan') throw new HttpsError('failed-precondition', 'Baucar bukan dalam peringkat semakan.');
    if (d.makerUid === req.auth.uid) throw new HttpsError('failed-precondition', 'Penyedia baucar tidak boleh menyemak baucar sendiri.');

    if (approve) {
      const fund = await tx.get(db.collection('funds').doc(d.fundId));
      if ((fund.data().balanceSen || 0) < d.amountSen) {
        throw new HttpsError('failed-precondition', 'Baki dana tidak mencukupi.');
      }
    }
    tx.update(vRef, {
      status: approve ? 'menunggu_kelulusan' : 'ditolak',
      checkerUid: req.auth.uid,
      rejectReason: approve ? null : (note || 'Ditolak semasa semakan'),
      history: FieldValue.arrayUnion({ at: new Date(), by: req.auth.uid, action: approve ? 'disemak' : 'ditolak', note: note || '' }),
      updatedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, d.masjidId, req.auth.uid, approve ? 'checkVoucher' : 'rejectVoucher', voucherId);
  });
  return { ok: true };
});

// Pengerusi lulus: tolak baki dana + tulis entri lejar dalam SATU transaksi
exports.approveVoucher = onCall(async (req) => {
  const { voucherId, approve, note } = req.data || {};
  requireString(voucherId, 'voucherId');
  const vRef = db.collection('vouchers').doc(voucherId);

  await db.runTransaction(async (tx) => {
    const v = await tx.get(vRef);
    if (!v.exists) throw new HttpsError('not-found', 'Baucar tiada.');
    const d = v.data();
    requireRole(req.auth, d.masjidId, ['pengerusi']);
    if (d.status !== 'menunggu_kelulusan') throw new HttpsError('failed-precondition', 'Baucar bukan dalam peringkat kelulusan.');
    if (d.makerUid === req.auth.uid) throw new HttpsError('failed-precondition', 'Penyedia baucar tidak boleh meluluskan baucar sendiri.');

    if (!approve) {
      tx.update(vRef, {
        status: 'ditolak', approverUid: req.auth.uid, rejectReason: note || 'Ditolak oleh Pengerusi',
        history: FieldValue.arrayUnion({ at: new Date(), by: req.auth.uid, action: 'ditolak', note: note || '' }),
        updatedAt: FieldValue.serverTimestamp(),
      });
      audit(tx, d.masjidId, req.auth.uid, 'rejectVoucher', voucherId);
      return;
    }

    const fundRef = db.collection('funds').doc(d.fundId);
    const fund = await tx.get(fundRef);
    const balance = fund.data().balanceSen || 0;
    if (balance < d.amountSen) throw new HttpsError('failed-precondition', 'Baki dana tidak mencukupi.');

    tx.update(fundRef, { balanceSen: balance - d.amountSen });
    statsInc(tx, d.masjidId, new Date(), 'outSen', d.amountSen);
    tx.set(db.collection('ledgerEntries').doc(), {
      masjidId: d.masjidId, fundId: d.fundId, date: FieldValue.serverTimestamp(),
      direction: 'out', amountSen: d.amountSen, source: 'voucher', refId: voucherId,
      description: `${d.no} ${d.description}`, reversalOf: null,
      createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(vRef, {
      status: 'lulus_dibayar', approverUid: req.auth.uid,
      history: FieldValue.arrayUnion({ at: new Date(), by: req.auth.uid, action: 'diluluskan', note: note || '' }),
      updatedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, d.masjidId, req.auth.uid, 'approveVoucher', voucherId);
  });
  return { ok: true };
});

// ---------- Kutipan (duit masuk) ----------

// ---------- Dana ----------

const FUND_TYPES = {
  am: { restricted: false }, pembangunan: { restricted: false }, wakaf: { restricted: true },
  khairat: { restricted: true }, kebajikan: { restricted: false }, bantuan: { restricted: true },
  kempen: { restricted: true }, lain: { restricted: false },
};
// Setiausaha cipta dana; Bendahari urus dana sedia ada dan baki awal
const FUND_CREATORS = ['setiausaha'];
const FUND_MANAGERS = ['bendahari'];

// Tarikh 'YYYY-MM-DD' (waktu Malaysia) -> Date tengah hari; kosong = sekarang
function parseMytDate(date) {
  const now = new Date();
  if (!date) return now;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new HttpsError('invalid-argument', 'Tarikh tidak sah.');
  const todayMyt = new Date(now.getTime() + MYT_OFFSET_MS).toISOString().slice(0, 10);
  if (date > todayMyt) throw new HttpsError('invalid-argument', 'Tarikh tidak boleh pada masa hadapan.');
  // Hari ini: guna masa sekarang. Tarikh lepas: tengah hari waktu Malaysia.
  if (date === todayMyt) return now;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) - MYT_OFFSET_MS);
}

// Rujukan laporan bulanan dan tahunan bagi tarikh itu (untuk semak tempoh dikunci)
function lockedReportRefs(masjidId, when) {
  const myt = new Date(when.getTime() + MYT_OFFSET_MS);
  const ym = `${myt.getUTCFullYear()}-${String(myt.getUTCMonth() + 1).padStart(2, '0')}`;
  return [
    db.collection('reports').doc(`${masjidId}_bulanan_${ym}`),
    db.collection('reports').doc(`${masjidId}_tahunan_${ym.slice(0, 4)}`),
  ];
}

exports.createFund = onCall(async (req) => {
  const { masjidId, name, type, restricted, isPublic, tpri, qrLabel } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, FUND_CREATORS);
  const cleanName = requireString(name, 'Nama dana');
  if (!FUND_TYPES[type]) throw new HttpsError('invalid-argument', 'Jenis dana tidak sah.');

  const dup = await db.collection('funds').where('masjidId', '==', masjidId).where('name', '==', cleanName).limit(1).get();
  if (!dup.empty) throw new HttpsError('already-exists', 'Dana dengan nama ini sudah ada.');

  const ref = db.collection('funds').doc();
  await db.runTransaction(async (tx) => {
    tx.set(ref, {
      masjidId, name: cleanName, type,
      restricted: typeof restricted === 'boolean' ? restricted : FUND_TYPES[type].restricted,
      public: isPublic !== false, tpri: !!tpri,
      qrLabel: qrLabel ? String(qrLabel).trim() : null,
      balanceSen: 0, active: true, createdAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'createFund', ref.id);
  });
  return { fundId: ref.id };
});

// Ubah butiran dana. Jenis dan status terikat tidak boleh ditukar selepas dicipta.
exports.updateFund = onCall(async (req) => {
  const { fundId, name, isPublic, tpri, qrLabel, active } = req.data || {};
  requireString(fundId, 'fundId');
  const ref = db.collection('funds').doc(fundId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Dana tiada.');
    const f = snap.data();
    requireRole(req.auth, f.masjidId, FUND_MANAGERS);
    const patch = { updatedAt: FieldValue.serverTimestamp() };
    if (name !== undefined) patch.name = requireString(name, 'Nama dana');
    if (isPublic !== undefined) patch.public = !!isPublic;
    if (tpri !== undefined) patch.tpri = !!tpri;
    if (qrLabel !== undefined) patch.qrLabel = qrLabel ? String(qrLabel).trim() : null;
    if (active !== undefined) {
      if (!active && (f.balanceSen || 0) !== 0) {
        throw new HttpsError('failed-precondition', 'Dana yang masih ada baki tidak boleh dinyahaktif.');
      }
      patch.active = !!active;
    }
    tx.update(ref, patch);
    audit(tx, f.masjidId, req.auth.uid, 'updateFund', fundId);
  });
  return { ok: true };
});

// Baki awal: duit sedia ada semasa masjid mula guna sistem. Sekali sahaja bagi setiap dana.
exports.setOpeningBalance = onCall(async (req) => {
  const { fundId, amountSen, date } = req.data || {};
  requireString(fundId, 'fundId');
  if (!Number.isInteger(amountSen) || amountSen < 0) {
    throw new HttpsError('invalid-argument', 'Baki awal mesti integer sen, 0 atau lebih.');
  }
  const when = parseMytDate(date);
  const ref = db.collection('funds').doc(fundId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Dana tiada.');
    const f = snap.data();
    requireRole(req.auth, f.masjidId, FUND_MANAGERS);
    const [opening, ...locks] = await Promise.all([
      tx.get(db.collection('ledgerEntries').where('fundId', '==', fundId).where('source', '==', 'opening').limit(1)),
      ...lockedReportRefs(f.masjidId, when).map((r) => tx.get(r)),
    ]);
    if (!opening.empty || f.openingSet) {
      throw new HttpsError('already-exists', 'Baki awal dana ini sudah dimasukkan. Gunakan entri pembetulan untuk membetulkannya.');
    }
    if (locks.some((l) => l.exists)) {
      throw new HttpsError('failed-precondition', 'Laporan tempoh tarikh ini sudah dihantar kepada Majlis Agama.');
    }
    tx.update(ref, { balanceSen: (f.balanceSen || 0) + amountSen, openingSet: true });
    tx.set(db.collection('ledgerEntries').doc(), {
      masjidId: f.masjidId, fundId, date: when, direction: 'in', amountSen,
      source: 'opening', refId: fundId, description: 'Baki awal', reversalOf: null,
      createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    audit(tx, f.masjidId, req.auth.uid, 'setOpeningBalance', fundId);
  });
  return { ok: true };
});

const KIND_LABEL = { peti: 'Buka peti tabung', qr: 'QR DuitNow', bank: 'Pindahan bank', tunai: 'Tunai di kaunter', online: 'Bayaran dalam talian (Billplz)' };

exports.recordCollection = onCall(async (req) => {
  const { masjidId, fundId, kind, amountSen, date, slipNo, receiptNo, witnessNames, description } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['penolong_bendahari', 'bendahari']);
  requireString(fundId, 'Dana');
  requireSen(amountSen);
  if (!KIND_LABEL[kind]) throw new HttpsError('invalid-argument', 'Jenis kutipan tidak sah.');
  const when = parseMytDate(date);
  const names = Array.isArray(witnessNames)
    ? witnessNames.map((n) => String(n).trim()).filter(Boolean).slice(0, 10) : [];

  const fundRef = db.collection('funds').doc(fundId);
  let collectionId;
  await db.runTransaction(async (tx) => {
    const [fund, ...locks] = await Promise.all([tx.get(fundRef), ...lockedReportRefs(masjidId, when).map((r) => tx.get(r))]);
    if (!fund.exists || fund.data().masjidId !== masjidId || !fund.data().active) {
      throw new HttpsError('invalid-argument', 'Dana tidak sah.');
    }
    if (locks.some((l) => l.exists)) {
      throw new HttpsError('failed-precondition', 'Laporan tempoh ini sudah dihantar kepada Majlis Agama. Kutipan tidak boleh direkod pada tarikh itu.');
    }
    ({ collectionId } = writeCollection(tx, {
      masjidId, fundRef, fund: fund.data(), kind, amountSen, when, slipNo, receiptNo,
      witnessNames: names, description, uid: req.auth.uid,
    }));
    audit(tx, masjidId, req.auth.uid, 'recordCollection', collectionId);
  });
  return { collectionId };
});

// ---------- Hantar laporan kepada Majlis Agama ----------

// Tempoh 'YYYY-MM' (bulanan) atau 'YYYY' (tahunan) -> [mula, tamat) dalam waktu Malaysia (UTC+8)
function periodRange(type, period) {
  const monthly = type === 'bulanan';
  const m = monthly ? /^(\d{4})-(\d{2})$/.exec(period) : /^(\d{4})$/.exec(period);
  if (!m) throw new HttpsError('invalid-argument', 'Tempoh tidak sah.');
  const y = Number(m[1]);
  const mo = monthly ? Number(m[2]) - 1 : 0;
  if (mo < 0 || mo > 11) throw new HttpsError('invalid-argument', 'Bulan tidak sah.');
  const start = new Date(Date.UTC(y, mo, 1) - MYT_OFFSET_MS);
  const end = new Date(Date.UTC(monthly ? y : y + 1, monthly ? mo + 1 : 0, 1) - MYT_OFFSET_MS);
  return { start, end };
}

exports.submitReport = onCall(async (req) => {
  const { masjidId, period, type } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['setiausaha']);
  requireString(period, 'Tempoh');
  if (!['bulanan', 'tahunan'].includes(type)) throw new HttpsError('invalid-argument', 'Jenis laporan tidak sah.');
  const { start, end } = periodRange(type, period);
  if (end > new Date()) throw new HttpsError('failed-precondition', 'Tempoh ini belum tamat. Hantar selepas hujung tempoh.');

  const reportRef = db.collection('reports').doc(`${masjidId}_${type}_${period}`);
  const masjidRef = db.collection('masjids').doc(masjidId);

  // Kira penyata dana daripada lejar: baki awal, terimaan, belanja, baki akhir
  const [fundsSnap, ledgerSnap] = await Promise.all([
    db.collection('funds').where('masjidId', '==', masjidId).get(),
    db.collection('ledgerEntries').where('masjidId', '==', masjidId).where('date', '<', end).get(),
  ]);
  const funds = {};
  fundsSnap.forEach((f) => {
    funds[f.id] = { name: f.data().name, restricted: !!f.data().restricted, openingSen: 0, inSen: 0, outSen: 0, closingSen: 0 };
  });
  ledgerSnap.forEach((e) => {
    const d = e.data();
    const f = funds[d.fundId];
    if (!f || !d.date) return;
    const signed = d.direction === 'in' ? d.amountSen : -d.amountSen;
    if (d.date.toDate() < start) f.openingSen += signed;
    else if (d.direction === 'in') f.inSen += d.amountSen;
    else if (d.source === 'reversal') f.inSen -= d.amountSen; // batal derma: kurangkan terimaan
    else f.outSen += d.amountSen;
  });
  const totals = { openingSen: 0, inSen: 0, outSen: 0, closingSen: 0 };
  Object.values(funds).forEach((f) => {
    f.closingSen = f.openingSen + f.inSen - f.outSen;
    for (const k of Object.keys(totals)) totals[k] += f[k];
  });

  await db.runTransaction(async (tx) => {
    const [existing, masjid] = await Promise.all([tx.get(reportRef), tx.get(masjidRef)]);
    if (existing.exists && existing.data().status === 'dihantar') {
      throw new HttpsError('already-exists', 'Laporan tempoh ini sudah dihantar dan dikunci.');
    }
    tx.set(reportRef, {
      masjidId, masjidName: masjid.data().name, councilId: masjid.data().councilId,
      period, type, status: 'dihantar', funds, totals,
      submittedBy: req.auth.uid, submittedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'submitReport', reportRef.id);
  });
  return { reportId: reportRef.id };
});

// =====================================================================
// PORTAL AHLI KARIAH (AK)
// Token AK membawa k: { <masjidId>: true }. Peranan AJK kekal dalam m.
// =====================================================================

const AJK_ROLES = ['setiausaha', 'pengerusi', 'bendahari', 'penolong_bendahari', 'pemeriksa'];

function requireKariah(auth, masjidId) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sila log masuk.');
  if (!(auth.token.k || {})[masjidId]) throw new HttpsError('permission-denied', 'Anda bukan ahli kariah masjid ini.');
}

function cleanText(v, max = 500) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// Laluan fail mesti di bawah folder yang dijangka dan wujud di Storage
async function checkUpload(path, prefix, types) {
  if (typeof path !== 'string' || !path.startsWith(prefix) || path.includes('..') || !/^[A-Za-z0-9._/-]+$/.test(path)) {
    throw new HttpsError('invalid-argument', 'Laluan fail tidak sah.');
  }
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError('not-found', 'Fail tidak dijumpai.');
  const [meta] = await file.getMetadata();
  if (!types.test(meta.contentType || '')) throw new HttpsError('invalid-argument', 'Jenis fail tidak dibenarkan.');
  return file;
}

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

// ---------- Daftar dan profil ----------

// Pengguna yang log masuk mendaftar sebagai ahli kariah sesebuah masjid (terus aktif)
// Pastikan pengguna ialah ahli kariah masjid itu: cipta rekod (dengan no. ahli) jika belum ada,
// dan tambah k[masjidId] dalam token. Dipanggil semasa daftar AK, jemput AJK dan selaras AJK lama.
async function ensureKariah(uid, masjidId, { name, email, phone, via }) {
  const masjidRef = db.collection('masjids').doc(masjidId);
  const akRef = db.collection('ahliKariah').doc(`${masjidId}_${uid}`);
  let memberNo;
  await db.runTransaction(async (tx) => {
    const [masjid, existing] = await Promise.all([tx.get(masjidRef), tx.get(akRef)]);
    if (!masjid.exists) throw new HttpsError('not-found', 'Masjid tidak dijumpai.');
    if (existing.exists) { memberNo = existing.data().memberNo; return; }
    const seq = (masjid.data().kariahSeq || 0) + 1;
    memberNo = `AK-${String(seq).padStart(6, '0')}`;
    tx.update(masjidRef, { kariahSeq: seq });
    tx.set(akRef, {
      masjidId, uid, memberNo, name: name || '', phone: cleanText(phone, 30),
      email: email || '', children: [], status: 'aktif', via: via || 'daftar',
      joinedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, uid, 'joinMasjid', akRef.id);
  });
  const user = await admin.auth().getUser(uid);
  const claims = user.customClaims || {};
  if (!(claims.k || {})[masjidId]) {
    await admin.auth().setCustomUserClaims(uid, { ...claims, k: { ...(claims.k || {}), [masjidId]: true } });
  }
  return memberNo;
}

// Pengguna yang log masuk mendaftar sebagai ahli kariah sesebuah masjid (terus aktif)
exports.joinMasjid = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sila log masuk.');
  const { masjidId, name, phone } = req.data || {};
  requireString(masjidId, 'masjidId');
  const cleanName = requireString(name, 'Nama');
  const uid = req.auth.uid;
  await db.collection('users').doc(uid).set({ name: cleanName, email: req.auth.token.email || '' }, { merge: true });
  const memberNo = await ensureKariah(uid, masjidId, { name: cleanName, email: req.auth.token.email || '', phone, via: 'daftar' });
  return { memberNo };
});

// AJK yang aktif sentiasa juga ahli kariah masjidnya. Dipanggil oleh app selepas log masuk
// untuk AJK yang dicipta sebelum peraturan ini wujud.
exports.syncKariah = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sila log masuk.');
  const uid = req.auth.uid;
  const m = req.auth.token.m || {};
  const k = req.auth.token.k || {};
  const added = [];
  for (const masjidId of Object.keys(m)) {
    if (k[masjidId] || m[masjidId] === 'ak') continue;
    const mem = await db.collection('memberships').doc(`${masjidId}_${uid}`).get();
    if (!mem.exists || mem.data().status === 'tidak_aktif') continue;
    await ensureKariah(uid, masjidId, { name: mem.data().name || req.auth.token.name || '', email: req.auth.token.email || '', via: 'ajk' });
    added.push(masjidId);
  }
  return { added };
});

// AK kemas kini nama, telefon dan senarai anak (untuk kempen)
exports.updateKariahProfile = onCall(async (req) => {
  const { masjidId, name, phone, children } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireKariah(req.auth, masjidId);
  const patch = { name: requireString(name, 'Nama').slice(0, 80), phone: cleanText(phone, 30), updatedAt: FieldValue.serverTimestamp() };
  if (Array.isArray(children)) {
    patch.children = children.slice(0, 10).map((c) => ({
      id: /^[a-z0-9]{4,12}$/.test(c?.id || '') ? c.id : newId(),
      name: requireString(c?.name, 'Nama anak').slice(0, 80),
      birthYear: Number.isInteger(c?.birthYear) ? c.birthYear : null,
    }));
  }
  await db.collection('ahliKariah').doc(`${masjidId}_${req.auth.uid}`).update(patch);
  return { ok: true };
});

// ---------- Khairat ----------

exports.saveKhairatFamily = onCall(async (req) => {
  const { masjidId, family } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireKariah(req.auth, masjidId);
  const list = Array.isArray(family) ? family.slice(0, 20).map((f) => ({
    id: /^[a-z0-9]{4,12}$/.test(f?.id || '') ? f.id : newId(),
    name: requireString(f?.name, 'Nama ahli keluarga').slice(0, 80),
    hubungan: cleanText(f?.hubungan, 40),
    birthYear: Number.isInteger(f?.birthYear) ? f.birthYear : null,
  })) : [];
  await db.collection('khairat').doc(`${masjidId}_${req.auth.uid}`).set({
    masjidId, uid: req.auth.uid, family: list, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { ok: true };
});

// ---------- Derma: AK lapor "Saya dah derma", AJK sahkan ----------

// Semak tabung untuk derma AK; pulangkan data tabung
async function donationFund(masjidId, fundId) {
  const fund = await db.collection('funds').doc(fundId).get();
  if (!fund.exists || fund.data().masjidId !== masjidId || !fund.data().active
    || !(fund.data().public || fund.data().type === 'khairat')) {
    throw new HttpsError('invalid-argument', 'Tabung tidak sah.');
  }
  return fund.data();
}

function checkKhairatYear(fund, khairatYear) {
  if (khairatYear === undefined || khairatYear === null) return null;
  if (fund.type !== 'khairat' || !Number.isInteger(khairatYear) || khairatYear < 2000 || khairatYear > 2100) {
    throw new HttpsError('invalid-argument', 'Tahun yuran khairat tidak sah.');
  }
  return khairatYear;
}

// Rekod derma AK terus sebagai kutipan (dalam transaksi yang sudah membaca dana)
function writeDonation(tx, { masjidId, uid, ak, fundRef, fund, amountSen, khairatYear, kind, via, paymentId, by }) {
  const when = new Date();
  const dRef = db.collection('donations').doc();
  const { collectionId, ledgerId } = writeCollection(tx, {
    masjidId, fundRef, fund, kind, amountSen, when,
    description: `Derma ${ak?.name || 'ahli kariah'} (${ak?.memberNo || ''})${khairatYear ? ` yuran khairat ${khairatYear}` : ''}`,
    uid: by, donationId: dRef.id,
  });
  tx.set(dRef, {
    masjidId, uid, name: ak?.name || '', memberNo: ak?.memberNo || '',
    fundId: fundRef.id, fundName: fund.name, amountSen, date: when, khairatYear: khairatYear || null,
    via, paymentId: paymentId || null, collectionId, ledgerId,
    status: 'direkod', createdAt: FieldValue.serverTimestamp(),
  });
  if (khairatYear) {
    tx.set(db.collection('khairat').doc(`${masjidId}_${uid}`), {
      masjidId, uid, paidYears: FieldValue.arrayUnion(khairatYear), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  return dRef.id;
}

// AK tekan "Saya dah derma kerana Allah S.W.T." selepas bayar melalui QR: terus direkod.
// Bendahari boleh membatalkan jika tidak dijumpai dalam penyata bank (reverseDonation).
exports.submitDonation = onCall(async (req) => {
  const { masjidId, fundId, amountSen, khairatYear } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireKariah(req.auth, masjidId);
  requireString(fundId, 'Tabung');
  requireSen(amountSen);
  if (amountSen > 10000000) throw new HttpsError('invalid-argument', 'Jumlah terlalu besar. Hubungi bendahari.');
  const uid = req.auth.uid;
  const fundData = await donationFund(masjidId, fundId);
  const year = checkKhairatYear(fundData, khairatYear);
  const fundRef = db.collection('funds').doc(fundId);
  const akRef = db.collection('ahliKariah').doc(`${masjidId}_${uid}`);

  let donationId;
  await db.runTransaction(async (tx) => {
    const [fund, ak] = await Promise.all([tx.get(fundRef), tx.get(akRef)]);
    donationId = writeDonation(tx, {
      masjidId, uid, ak: ak.data(), fundRef, fund: fund.data(), amountSen, khairatYear: year,
      kind: 'qr', via: 'qr', by: uid,
    });
    audit(tx, masjidId, uid, 'submitDonation', donationId);
  });
  return { donationId };
});

// Bendahari batalkan derma AK yang tidak dijumpai dalam penyata bank: entri pembalikan, bukan padam
exports.reverseDonation = onCall(async (req) => {
  const { donationId, reason } = req.data || {};
  requireString(donationId, 'donationId');
  const dRef = db.collection('donations').doc(donationId);
  await db.runTransaction(async (tx) => {
    const dSnap = await tx.get(dRef);
    if (!dSnap.exists) throw new HttpsError('not-found', 'Rekod derma tiada.');
    const d = dSnap.data();
    requireRole(req.auth, d.masjidId, ['bendahari']);
    if (d.status !== 'direkod' && d.status !== 'disahkan') throw new HttpsError('failed-precondition', 'Derma ini tidak boleh dibatalkan.');
    if (d.via === 'billplz') throw new HttpsError('failed-precondition', 'Bayaran Billplz disahkan oleh bank dan tidak dibatalkan di sini.');
    const fundRef = db.collection('funds').doc(d.fundId);
    const fund = await tx.get(fundRef);
    const balance = fund.data()?.balanceSen || 0;
    if (balance < d.amountSen) throw new HttpsError('failed-precondition', 'Baki dana tidak mencukupi untuk membatalkan derma ini.');
    const now = new Date();
    tx.update(fundRef, { balanceSen: balance - d.amountSen, raisedSen: FieldValue.increment(-d.amountSen) });
    tx.set(db.collection('ledgerEntries').doc(), {
      masjidId: d.masjidId, fundId: d.fundId, date: now, direction: 'out', amountSen: d.amountSen,
      source: 'reversal', refId: donationId, reversalOf: d.ledgerId || null,
      description: `Batal derma ${d.name} (${d.memberNo}): ${cleanText(reason, 200) || 'tidak dijumpai dalam penyata bank'}`,
      createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    statsInc(tx, d.masjidId, now, 'inSen', -d.amountSen);
    tx.update(dRef, { status: 'dibatalkan', reason: cleanText(reason, 300) || 'Tidak dijumpai dalam penyata bank', reversedBy: req.auth.uid, reversedAt: FieldValue.serverTimestamp() });
    if (d.khairatYear) {
      tx.set(db.collection('khairat').doc(`${d.masjidId}_${d.uid}`), { paidYears: FieldValue.arrayRemove(d.khairatYear) }, { merge: true });
    }
    audit(tx, d.masjidId, req.auth.uid, 'reverseDonation', donationId);
  });
  return { ok: true };
});

// Bendahari / Penolong sahkan derma AK selepas semak penyata bank -> jadi kutipan
exports.verifyDonation = onCall(async (req) => {
  const { donationId, approve, kind, reason } = req.data || {};
  requireString(donationId, 'donationId');
  const dRef = db.collection('donations').doc(donationId);

  await db.runTransaction(async (tx) => {
    const dSnap = await tx.get(dRef);
    if (!dSnap.exists) throw new HttpsError('not-found', 'Rekod derma tiada.');
    const d = dSnap.data();
    requireRole(req.auth, d.masjidId, ['bendahari', 'penolong_bendahari']);
    if (d.status !== 'menunggu') throw new HttpsError('failed-precondition', 'Derma ini sudah diproses.');

    if (!approve) {
      tx.update(dRef, { status: 'ditolak', reason: cleanText(reason, 300) || 'Tidak dijumpai dalam penyata bank', verifiedBy: req.auth.uid, verifiedAt: FieldValue.serverTimestamp() });
      audit(tx, d.masjidId, req.auth.uid, 'rejectDonation', donationId);
      return;
    }
    const k = kind === 'bank' ? 'bank' : 'qr';
    const when = d.date.toDate();
    const fundRef = db.collection('funds').doc(d.fundId);
    const [fund, ...locks] = await Promise.all([tx.get(fundRef), ...lockedReportRefs(d.masjidId, when).map((r) => tx.get(r))]);
    if (!fund.exists || !fund.data().active) throw new HttpsError('failed-precondition', 'Tabung tidak aktif.');
    if (locks.some((l) => l.exists)) throw new HttpsError('failed-precondition', 'Laporan tempoh tarikh derma ini sudah dihantar. Rekod sebagai kutipan biasa pada tarikh semasa.');

    const { collectionId, ledgerId } = writeCollection(tx, {
      masjidId: d.masjidId, fundRef, fund: fund.data(), kind: k, amountSen: d.amountSen, when,
      description: `Derma ${d.name || 'ahli kariah'} (${d.memberNo || ''})${d.khairatYear ? ` yuran khairat ${d.khairatYear}` : ''}`,
      uid: req.auth.uid, donationId,
    });
    tx.update(dRef, { status: 'disahkan', collectionId, ledgerId, verifiedBy: req.auth.uid, verifiedAt: FieldValue.serverTimestamp() });
    if (d.khairatYear) {
      tx.set(db.collection('khairat').doc(`${d.masjidId}_${d.uid}`), {
        masjidId: d.masjidId, uid: d.uid, paidYears: FieldValue.arrayUnion(d.khairatYear), updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    audit(tx, d.masjidId, req.auth.uid, 'verifyDonation', donationId);
  });
  return { ok: true };
});

// ---------- Aduan Prihatin ----------

exports.submitAduan = onCall(async (req) => {
  const { masjidId, forSelf, beneficiaryName, phone, jenis, kekerapan, butiran, photoPaths, bank } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireKariah(req.auth, masjidId);
  if (!['kewangan', 'bukan_kewangan'].includes(jenis)) throw new HttpsError('invalid-argument', 'Jenis bantuan tidak sah.');
  if (!['sekali', 'berulang'].includes(kekerapan)) throw new HttpsError('invalid-argument', 'Kekerapan tidak sah.');
  const uid = req.auth.uid;
  const photos = Array.isArray(photoPaths) ? photoPaths.slice(0, 3) : [];
  for (const p of photos) await checkUpload(p, `masjids/${masjidId}/aduan/${uid}/`, /^image\/(png|jpeg|webp)$/);

  const ak = await db.collection('ahliKariah').doc(`${masjidId}_${uid}`).get();
  const ref = db.collection('aduan').doc();
  await ref.set({
    masjidId, uid, reporterName: ak.data()?.name || '', reporterNo: ak.data()?.memberNo || '',
    forSelf: forSelf !== false,
    beneficiaryName: forSelf !== false ? (ak.data()?.name || '') : requireString(beneficiaryName, 'Nama penerima').slice(0, 80),
    phone: cleanText(phone, 30), jenis, kekerapan, butiran: requireString(butiran, 'Butiran').slice(0, 2000),
    photoPaths: photos,
    bank: jenis === 'kewangan' ? {
      holder: cleanText(bank?.holder, 80), bank: cleanText(bank?.bank, 60), account: cleanText(bank?.account, 30),
    } : null,
    status: 'baharu', createdAt: FieldValue.serverTimestamp(),
  });
  return { aduanId: ref.id };
});

// Setiausaha / Pengerusi nilai aduan: lawatan | lulus (cipta tabung khas) | tolak | selesai (laporan + bukti)
exports.reviewAduan = onCall(async (req) => {
  const { aduanId, action, visitDate, visitNote, title, summary, targetSen, exemptAttendance, reason, reportNote, proofPaths } = req.data || {};
  requireString(aduanId, 'aduanId');
  const aRef = db.collection('aduan').doc(aduanId);
  const aSnap = await aRef.get();
  if (!aSnap.exists) throw new HttpsError('not-found', 'Aduan tiada.');
  const a = aSnap.data();
  requireRole(req.auth, a.masjidId, ['setiausaha', 'pengerusi']);
  const by = req.auth.uid;

  if (action === 'lawatan') {
    if (!['baharu', 'lawatan'].includes(a.status)) throw new HttpsError('failed-precondition', 'Aduan ini sudah dinilai.');
    await aRef.update({ status: 'lawatan', visitDate: cleanText(visitDate, 20), visitNote: cleanText(visitNote, 500), updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
  } else if (action === 'tolak') {
    if (!['baharu', 'lawatan'].includes(a.status)) throw new HttpsError('failed-precondition', 'Aduan ini sudah dinilai.');
    await aRef.update({ status: 'ditolak', reason: requireString(reason, 'Sebab').slice(0, 500), updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
  } else if (action === 'lulus') {
    if (!['baharu', 'lawatan'].includes(a.status)) throw new HttpsError('failed-precondition', 'Aduan ini sudah dinilai.');
    const target = Number.isInteger(targetSen) && targetSen > 0 ? targetSen : null;
    const fundRef = db.collection('funds').doc();
    await db.runTransaction(async (tx) => {
      tx.set(fundRef, {
        masjidId: a.masjidId, name: `Bantuan: ${requireString(title, 'Tajuk').slice(0, 80)}`, type: 'bantuan',
        restricted: true, public: true, tpri: false, qrLabel: null, balanceSen: 0, raisedSen: 0, active: true,
        aduanId, kekerapan: a.kekerapan, targetSen: target, summary: cleanText(summary, 1000),
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(aRef, {
        status: 'lulus', fundId: fundRef.id, targetSen: target,
        exemptAttendance: a.kekerapan === 'berulang' ? !!exemptAttendance : false,
        updatedBy: by, updatedAt: FieldValue.serverTimestamp(),
      });
      audit(tx, a.masjidId, by, 'approveAduan', aduanId);
    });
    return { fundId: fundRef.id };
  } else if (action === 'selesai') {
    if (a.status !== 'lulus' || !a.fundId) throw new HttpsError('failed-precondition', 'Hanya aduan yang lulus boleh ditanda selesai.');
    const paths = Array.isArray(proofPaths) ? proofPaths.slice(0, 4) : [];
    const urls = [];
    for (const p of paths) urls.push(await getDownloadURL(await checkUpload(p, `masjids/${a.masjidId}/bukti/`, /^image\/(png|jpeg|webp)$/)));
    await db.runTransaction(async (tx) => {
      tx.update(db.collection('funds').doc(a.fundId), {
        completedAt: FieldValue.serverTimestamp(), reportNote: requireString(reportNote, 'Laporan').slice(0, 1000), proofUrls: urls,
      });
      tx.update(aRef, { status: 'selesai', updatedBy: by, updatedAt: FieldValue.serverTimestamp() });
      audit(tx, a.masjidId, by, 'completeAduan', aduanId);
    });
  } else {
    throw new HttpsError('invalid-argument', 'Tindakan tidak sah.');
  }
  return { ok: true };
});

// ---------- Kempen dan mata ganjaran ----------

exports.createKempen = onCall(async (req) => {
  const { masjidId, name, description, startDate, endDate, pointsPerVisit, rewards, targetSen } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['setiausaha']);
  const cleanName = requireString(name, 'Nama kempen').slice(0, 80);
  const ppv = Number.isInteger(pointsPerVisit) && pointsPerVisit > 0 && pointsPerVisit <= 100 ? pointsPerVisit : 1;
  const list = Array.isArray(rewards) ? rewards.slice(0, 12).map((r) => ({
    id: newId(), name: requireString(r?.name, 'Nama ganjaran').slice(0, 60),
    points: Number.isInteger(r?.points) && r.points > 0 ? r.points : 1,
  })) : [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || endDate < startDate) {
    throw new HttpsError('invalid-argument', 'Tarikh kempen tidak sah.');
  }
  const fundRef = db.collection('funds').doc();
  const kRef = db.collection('kempen').doc();
  await db.runTransaction(async (tx) => {
    tx.set(fundRef, {
      masjidId, name: `Kempen: ${cleanName}`, type: 'kempen', restricted: true, public: true, tpri: false,
      qrLabel: null, balanceSen: 0, raisedSen: 0, active: true, kempenId: kRef.id,
      targetSen: Number.isInteger(targetSen) && targetSen > 0 ? targetSen : null,
      summary: cleanText(description, 1000), createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(kRef, {
      masjidId, fundId: fundRef.id, name: cleanName, description: cleanText(description, 1000),
      startDate, endDate, pointsPerVisit: ppv, rewards: list, active: true,
      createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'createKempen', kRef.id);
  });
  return { kempenId: kRef.id };
});

exports.setKempenActive = onCall(async (req) => {
  const { kempenId, active } = req.data || {};
  requireString(kempenId, 'kempenId');
  const ref = db.collection('kempen').doc(kempenId);
  const k = await ref.get();
  if (!k.exists) throw new HttpsError('not-found', 'Kempen tiada.');
  requireRole(req.auth, k.data().masjidId, ['setiausaha']);
  await ref.update({ active: !!active });
  return { ok: true };
});

// AJK buka sesi kehadiran: kod baharu sah selama 3 jam (dipapar sebagai QR di masjid)
exports.openKempenSession = onCall(async (req) => {
  const { kempenId } = req.data || {};
  requireString(kempenId, 'kempenId');
  const k = await db.collection('kempen').doc(kempenId).get();
  if (!k.exists || !k.data().active) throw new HttpsError('failed-precondition', 'Kempen tidak aktif.');
  requireRole(req.auth, k.data().masjidId, ['setiausaha', 'pengerusi', 'bendahari', 'penolong_bendahari']);
  const code = newId() + newId();
  const expiresAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
  await db.collection('kempenSesi').doc(kempenId).set({
    masjidId: k.data().masjidId, code, expiresAt, openedBy: req.auth.uid, openedAt: FieldValue.serverTimestamp(),
  });
  return { code, expiresAt: expiresAt.toISOString() };
});

// AK imbas QR sesi untuk anak: sekali bagi setiap anak setiap sesi
exports.recordAttendance = onCall(async (req) => {
  const { kempenId, code, childId } = req.data || {};
  requireString(kempenId, 'kempenId');
  requireString(code, 'Kod');
  requireString(childId, 'Anak');
  const kRef = db.collection('kempen').doc(kempenId);
  const uid = req.auth?.uid;

  let points;
  await db.runTransaction(async (tx) => {
    const k = await tx.get(kRef);
    if (!k.exists || !k.data().active) throw new HttpsError('failed-precondition', 'Kempen tidak aktif.');
    const kd = k.data();
    requireKariah(req.auth, kd.masjidId);
    const [sesi, ak, kh] = await Promise.all([
      tx.get(db.collection('kempenSesi').doc(kempenId)),
      tx.get(db.collection('ahliKariah').doc(`${kd.masjidId}_${uid}`)),
      tx.get(db.collection('khairat').doc(`${kd.masjidId}_${uid}`)),
    ]);
    if (!sesi.exists || sesi.data().code !== code || sesi.data().expiresAt.toDate() < new Date()) {
      throw new HttpsError('failed-precondition', 'Kod QR sudah tamat atau tidak sah. Imbas QR terkini di masjid.');
    }
    const family = (kh.data()?.family || []).filter((f) => f.hubungan === 'Anak');
    const child = family.find((c) => c.id === childId) || (ak.data()?.children || []).find((c) => c.id === childId);
    if (!child) throw new HttpsError('invalid-argument', 'Anak tidak dijumpai dalam senarai keluarga khairat anda.');
    const hRef = db.collection('kehadiran').doc(`${kempenId}_${code}_${uid}_${childId}`);
    const mRef = db.collection('mata').doc(`${kempenId}_${uid}_${childId}`);
    const [h, m] = await Promise.all([tx.get(hRef), tx.get(mRef)]);
    if (h.exists) throw new HttpsError('already-exists', `${child.name} sudah direkod untuk sesi ini.`);
    points = (m.data()?.points || 0) + kd.pointsPerVisit;
    tx.set(hRef, { masjidId: kd.masjidId, kempenId, uid, childId, childName: child.name, at: FieldValue.serverTimestamp() });
    tx.set(mRef, {
      masjidId: kd.masjidId, kempenId, uid, childId, childName: child.name,
      points, visits: (m.data()?.visits || 0) + 1, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  return { points };
});

// AK mohon tebus ganjaran: mata ditolak serta-merta, AJK serahkan atau batalkan
exports.requestRedeem = onCall(async (req) => {
  const { kempenId, childId, rewardId } = req.data || {};
  requireString(kempenId, 'kempenId');
  requireString(childId, 'Anak');
  requireString(rewardId, 'Ganjaran');
  const uid = req.auth?.uid;
  const kRef = db.collection('kempen').doc(kempenId);
  const mRef = db.collection('mata').doc(`${kempenId}_${uid}_${childId}`);
  const tRef = db.collection('tebusan').doc();

  await db.runTransaction(async (tx) => {
    const [k, m] = await Promise.all([tx.get(kRef), tx.get(mRef)]);
    if (!k.exists) throw new HttpsError('not-found', 'Kempen tiada.');
    requireKariah(req.auth, k.data().masjidId);
    const reward = (k.data().rewards || []).find((r) => r.id === rewardId);
    if (!reward) throw new HttpsError('invalid-argument', 'Ganjaran tidak sah.');
    const have = m.data()?.points || 0;
    if (have < reward.points) throw new HttpsError('failed-precondition', `Mata tidak cukup. Perlu ${reward.points}, ada ${have}.`);
    tx.update(mRef, { points: have - reward.points, updatedAt: FieldValue.serverTimestamp() });
    tx.set(tRef, {
      masjidId: k.data().masjidId, kempenId, kempenName: k.data().name, uid, childId, childName: m.data().childName,
      rewardId, rewardName: reward.name, points: reward.points, status: 'menunggu', createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { tebusanId: tRef.id };
});

exports.resolveRedeem = onCall(async (req) => {
  const { tebusanId, give } = req.data || {};
  requireString(tebusanId, 'tebusanId');
  const tRef = db.collection('tebusan').doc(tebusanId);
  await db.runTransaction(async (tx) => {
    const t = await tx.get(tRef);
    if (!t.exists) throw new HttpsError('not-found', 'Rekod tebusan tiada.');
    const d = t.data();
    requireRole(req.auth, d.masjidId, ['setiausaha', 'bendahari']);
    if (d.status !== 'menunggu') throw new HttpsError('failed-precondition', 'Tebusan ini sudah diproses.');
    const mRef = db.collection('mata').doc(`${d.kempenId}_${d.uid}_${d.childId}`);
    const m = await tx.get(mRef);
    if (!give) tx.update(mRef, { points: (m.data()?.points || 0) + d.points, updatedAt: FieldValue.serverTimestamp() });
    tx.update(tRef, { status: give ? 'diserahkan' : 'dibatalkan', resolvedBy: req.auth.uid, resolvedAt: FieldValue.serverTimestamp() });
    audit(tx, d.masjidId, req.auth.uid, give ? 'giveRedeem' : 'cancelRedeem', tebusanId);
  });
  return { ok: true };
});

// ---------- Tetapan untuk AK ----------

// Bendahari muat naik gambar QR DuitNow sesuatu tabung (masjids/{id}/qr/...)
exports.setFundQr = onCall(async (req) => {
  const { fundId, path } = req.data || {};
  requireString(fundId, 'fundId');
  const ref = db.collection('funds').doc(fundId);
  const f = await ref.get();
  if (!f.exists) throw new HttpsError('not-found', 'Dana tiada.');
  requireRole(req.auth, f.data().masjidId, FUND_MANAGERS);
  let qrUrl = null;
  if (path) qrUrl = await getDownloadURL(await checkUpload(path, `masjids/${f.data().masjidId}/qr/`, /^image\/(png|jpeg|webp)$/));
  await ref.update({ qrUrl, qrPath: path || null });
  return { qrUrl };
});

// Setiausaha tetapkan yuran khairat tahunan dan alamat masjid
exports.updateMasjidProfile = onCall(async (req) => {
  const { masjidId, khairatFeeSen, address } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['setiausaha']);
  const patch = { updatedAt: FieldValue.serverTimestamp() };
  if (khairatFeeSen !== undefined) {
    if (!Number.isInteger(khairatFeeSen) || khairatFeeSen < 0) throw new HttpsError('invalid-argument', 'Yuran khairat tidak sah.');
    patch.khairatFeeSen = khairatFeeSen;
  }
  if (address !== undefined) patch.address = cleanText(address, 300);
  if (req.data.solatZone !== undefined) {
    if (!/^[A-Z]{3}\d{2}$/.test(req.data.solatZone || '')) throw new HttpsError('invalid-argument', 'Zon waktu solat tidak sah.');
    patch.solatZone = req.data.solatZone;
  }
  await db.collection('masjids').doc(masjidId).update(patch);
  return { ok: true };
});


// =====================================================================
// BILLPLZ: setiap masjid daftar akaun Billplz sendiri dan masukkan kunci di portal AJK.
// Kunci disimpan dalam masjidSecrets (tidak boleh dibaca pelayar). Duit masuk akaun Billplz masjid.
// =====================================================================

const billplzBase = (sandbox) => (sandbox ? 'https://www.billplz-sandbox.com' : 'https://www.billplz.com');

async function billplzFetch(cfg, path, { method = 'GET', body } = {}) {
  const res = await fetch(`${billplzBase(cfg.sandbox)}${path}`, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${cfg.apiKey}:`).toString('base64'),
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }
  return { ok: res.ok, status: res.status, data };
}

// X-Signature Billplz: setiap pasangan jadi 'kuncinilai', rentetan disusun menaik (tidak peka huruf),
// dicantum dengan '|', kemudian HMAC-SHA256 dengan X Signature Key masjid
function billplzSignature(params, key) {
  const src = Object.keys(params).filter((k) => k !== 'x_signature')
    .map((k) => `${k}${params[k] ?? ''}`)
    .sort((a, b) => { const x = a.toLowerCase(); const y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; })
    .join('|');
  return crypto.createHmac('sha256', key).update(src).digest('hex');
}

// Bendahari simpan (atau matikan) tetapan Billplz masjid; kunci diuji dengan Billplz dahulu
exports.saveBillplzSettings = onCall(async (req) => {
  const { masjidId, enabled, apiKey, collectionId, xSignatureKey, sandbox } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['bendahari']);
  const masjidRef = db.collection('masjids').doc(masjidId);
  const secretRef = db.collection('masjidSecrets').doc(masjidId);

  if (enabled === false) {
    await masjidRef.update({ billplzEnabled: false, updatedAt: FieldValue.serverTimestamp() });
    await secretRef.delete();
    await db.collection('auditLog').add({ masjidId, uid: req.auth.uid, action: 'disableBillplz', target: masjidId, at: FieldValue.serverTimestamp() });
    return { enabled: false };
  }

  const cfg = {
    apiKey: requireString(apiKey, 'API Secret Key'),
    collectionId: requireString(collectionId, 'Collection ID'),
    xSignatureKey: requireString(xSignatureKey, 'X Signature Key'),
    sandbox: !!sandbox,
  };
  const test = await billplzFetch(cfg, `/api/v3/collections/${encodeURIComponent(cfg.collectionId)}`);
  if (!test.ok) {
    throw new HttpsError('invalid-argument', test.status === 401
      ? 'API Secret Key tidak sah. Semak semula di Billplz (Settings > Keys & Integration).'
      : 'Collection ID tidak dijumpai. Semak semula di Billplz (Billing).');
  }
  await secretRef.set({ billplz: cfg, masjidId, updatedBy: req.auth.uid, updatedAt: FieldValue.serverTimestamp() });
  await masjidRef.update({
    billplzEnabled: true, billplzSandbox: cfg.sandbox,
    billplzCollectionTitle: test.data?.title || '', updatedAt: FieldValue.serverTimestamp(),
  });
  await db.collection('auditLog').add({ masjidId, uid: req.auth.uid, action: 'enableBillplz', target: masjidId, at: FieldValue.serverTimestamp() });
  return { enabled: true, title: test.data?.title || '' };
});

// AK mula bayaran dalam talian: cipta bil Billplz, pulangkan pautan bayaran
exports.createBillplzBill = onCall(async (req) => {
  const { masjidId, fundId, amountSen, khairatYear, returnUrl } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireKariah(req.auth, masjidId);
  requireString(fundId, 'Tabung');
  requireSen(amountSen);
  if (amountSen < 100) throw new HttpsError('invalid-argument', 'Jumlah minimum bayaran dalam talian ialah RM1.');
  if (amountSen > 10000000) throw new HttpsError('invalid-argument', 'Jumlah terlalu besar.');
  let origin;
  try {
    const u = new URL(returnUrl);
    if (!(u.protocol === 'https:' && /(\.web\.app|\.firebaseapp\.com)$/.test(u.hostname)) && u.hostname !== 'localhost') throw new Error();
    origin = u.origin;
  } catch { throw new HttpsError('invalid-argument', 'Pautan kembali tidak sah.'); }

  const [masjid, secret] = await Promise.all([
    db.collection('masjids').doc(masjidId).get(),
    db.collection('masjidSecrets').doc(masjidId).get(),
  ]);
  if (!masjid.data()?.billplzEnabled || !secret.exists) throw new HttpsError('failed-precondition', 'Bayaran dalam talian belum dibuka oleh masjid.');
  const cfg = secret.data().billplz;
  const fund = await donationFund(masjidId, fundId);
  const year = checkKhairatYear(fund, khairatYear);
  const uid = req.auth.uid;
  const ak = (await db.collection('ahliKariah').doc(`${masjidId}_${uid}`).get()).data() || {};

  const pRef = db.collection('onlinePayments').doc();
  const project = process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId;
  const bill = await billplzFetch(cfg, '/api/v3/bills', {
    method: 'POST',
    body: {
      collection_id: cfg.collectionId,
      email: req.auth.token.email || ak.email || '',
      name: (ak.name || 'Ahli kariah').slice(0, 255),
      amount: String(amountSen),
      description: `${year ? `Yuran khairat ${year}` : 'Infaq'}: ${fund.name}`.slice(0, 200),
      callback_url: `https://asia-southeast1-${project}.cloudfunctions.net/billplzCallback`,
      redirect_url: `${origin}/kariah/infaq/${fundId}?bayar=${pRef.id}`,
      reference_1_label: 'Rujukan',
      reference_1: pRef.id,
    },
  });
  if (!bill.ok || !bill.data?.url) throw new HttpsError('unavailable', 'Billplz tidak dapat mencipta bil sekarang. Cuba sebentar lagi atau guna QR.');

  await pRef.set({
    masjidId, uid, fundId, fundName: fund.name, amountSen, khairatYear: year,
    billId: bill.data.id, url: bill.data.url, sandbox: cfg.sandbox,
    status: 'menunggu', createdAt: FieldValue.serverTimestamp(),
  });
  return { url: bill.data.url, paymentId: pRef.id };
});

// Billplz panggil URL ini bila bil dibayar atau gagal. Disahkan dengan X-Signature masjid.
exports.billplzCallback = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  const params = { ...(req.body || {}) };
  const billId = params.id;
  if (!billId || !params.x_signature) { res.status(400).send('Bad request'); return; }

  const pSnap = await db.collection('onlinePayments').where('billId', '==', billId).limit(1).get();
  if (pSnap.empty) { res.status(404).send('Unknown bill'); return; }
  const pRef = pSnap.docs[0].ref;
  const p = pSnap.docs[0].data();
  const secret = await db.collection('masjidSecrets').doc(p.masjidId).get();
  const key = secret.data()?.billplz?.xSignatureKey;
  if (!key || billplzSignature(params, key) !== params.x_signature) { res.status(403).send('Invalid signature'); return; }

  const paid = String(params.paid) === 'true';
  const paidAmount = Number(params.paid_amount || params.amount);
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(pRef);
    if (cur.data().status !== 'menunggu') return; // sudah diproses (Billplz boleh memanggil lebih sekali)
    if (!paid) { tx.update(pRef, { status: 'gagal', updatedAt: FieldValue.serverTimestamp() }); return; }
    if (paidAmount !== p.amountSen) { tx.update(pRef, { status: 'semak', note: `Jumlah dibayar ${paidAmount} sen berbeza`, updatedAt: FieldValue.serverTimestamp() }); return; }
    const fundRef = db.collection('funds').doc(p.fundId);
    const [fund, ak] = await Promise.all([tx.get(fundRef), tx.get(db.collection('ahliKariah').doc(`${p.masjidId}_${p.uid}`))]);
    const donationId = writeDonation(tx, {
      masjidId: p.masjidId, uid: p.uid, ak: ak.data(), fundRef, fund: fund.data(), amountSen: p.amountSen,
      khairatYear: p.khairatYear, kind: 'online', via: 'billplz', paymentId: pRef.id, by: 'billplz',
    });
    tx.update(pRef, { status: 'berjaya', donationId, paidAt: FieldValue.serverTimestamp() });
    audit(tx, p.masjidId, 'billplz', 'billplzPaid', pRef.id);
  });
  res.status(200).send('OK');
});


// =====================================================================
// WAKTU SOLAT (JAKIM e-Solat). Disimpan sebulan setiap zon supaya JAKIM tidak dipanggil berulang.
// =====================================================================

exports.waktuSolat = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sila log masuk.');
  const { masjidId } = req.data || {};
  requireString(masjidId, 'masjidId');
  const m = req.auth.token.m || {};
  const k = req.auth.token.k || {};
  if (!m[masjidId] && !k[masjidId]) throw new HttpsError('permission-denied', 'Bukan ahli masjid ini.');

  const masjid = await db.collection('masjids').doc(masjidId).get();
  const zone = masjid.data()?.solatZone || 'WLY01';
  const now = new Date(Date.now() + MYT_OFFSET_MS);
  const ym = now.toISOString().slice(0, 7);
  const day = now.getUTCDate();
  const cacheRef = db.collection('waktuSolat').doc(`${zone}_${ym}`);

  let cache = await cacheRef.get();
  if (!cache.exists) {
    const res = await fetch(`https://www.e-solat.gov.my/index.php?r=esolatApi/TakwimSolat&period=month&zone=${zone}`);
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (!data || !Array.isArray(data.prayerTime) || data.prayerTime.length < 28) {
      throw new HttpsError('unavailable', 'Waktu solat tidak dapat dimuatkan sekarang.');
    }
    await cacheRef.set({ zone, ym, days: data.prayerTime, fetchedAt: FieldValue.serverTimestamp() });
    cache = await cacheRef.get();
  }
  const t = cache.data().days[day - 1];
  if (!t) throw new HttpsError('unavailable', 'Waktu solat hari ini tiada.');
  const hm = (v) => (v || '').slice(0, 5);
  // Tarikh hijrah esok (bertukar selepas Maghrib). Hari terakhir bulan: tambah satu jika < 29.
  let hijriEsok = cache.data().days[day]?.hijri || '';
  if (!hijriEsok && /^\d{4}-\d{2}-\d{2}$/.test(t.hijri || '')) {
    const [y, mo, d] = t.hijri.split('-').map(Number);
    if (d < 29) hijriEsok = `${y}-${String(mo).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`;
  }
  return {
    zone, hijri: t.hijri || '', hijriEsok, date: t.date || '',
    times: { imsak: hm(t.imsak), subuh: hm(t.fajr), syuruk: hm(t.syuruk), zohor: hm(t.dhuhr), asar: hm(t.asr), maghrib: hm(t.maghrib), isyak: hm(t.isha) },
  };
});

// ---------- Penyesuaian bank (bulanan) ----------
// Baki buku (semua dana, mengikut lejar) pada hujung bulan dipadankan dengan
// baki penyata bank + tunai di tangan + deposit dalam transit − cek belum ditunaikan ± pelarasan lain.

const { AggregateField } = require('firebase-admin/firestore');
const REC_ITEM_TYPES = ['transit', 'cek', 'lain'];

async function bookBalanceAt(masjidId, end) {
  const base = db.collection('ledgerEntries').where('masjidId', '==', masjidId).where('date', '<', end);
  const [i, o] = await Promise.all([
    base.where('direction', '==', 'in').aggregate({ s: AggregateField.sum('amountSen') }).get(),
    base.where('direction', '==', 'out').aggregate({ s: AggregateField.sum('amountSen') }).get(),
  ]);
  return (i.data().s || 0) - (o.data().s || 0);
}

exports.bankBookBalance = onCall(async (req) => {
  const { masjidId, month } = req.data || {};
  requireString(masjidId, 'masjidId');
  if (!AJK_ROLES.includes(roleOf(req.auth, masjidId))) throw new HttpsError('permission-denied', 'Bukan AJK masjid ini.');
  const { end } = periodRange('bulanan', month);
  return { bookSen: await bookBalanceAt(masjidId, end) };
});

exports.saveBankRec = onCall(async (req) => {
  const d = req.data || {};
  requireString(d.masjidId, 'masjidId');
  requireRole(req.auth, d.masjidId, ['bendahari', 'penolong_bendahari']);
  const { end } = periodRange('bulanan', d.month);
  if (end > new Date(Date.now() + 40 * 86400000)) throw new HttpsError('invalid-argument', 'Bulan tidak sah.');
  const nonNeg = (v) => Number.isInteger(v) && v >= 0;

  const accounts = (Array.isArray(d.accounts) ? d.accounts : []).slice(0, 10).map((a) => {
    const name = cleanText(a?.name, 80);
    if (!name) throw new HttpsError('invalid-argument', 'Nama akaun bank diperlukan.');
    if (!nonNeg(a?.statementSen)) throw new HttpsError('invalid-argument', `Baki penyata ${name} tidak sah.`);
    return { name, statementSen: a.statementSen };
  });
  if (!accounts.length) throw new HttpsError('invalid-argument', 'Masukkan sekurang-kurangnya satu akaun bank.');
  if (!nonNeg(d.cashSen ?? 0)) throw new HttpsError('invalid-argument', 'Tunai di tangan tidak sah.');
  const items = (Array.isArray(d.items) ? d.items : []).slice(0, 50).map((it) => {
    if (!REC_ITEM_TYPES.includes(it?.type)) throw new HttpsError('invalid-argument', 'Jenis item tidak sah.');
    const description = cleanText(it.description, 160);
    if (!description) throw new HttpsError('invalid-argument', 'Keterangan item diperlukan.');
    const amountSen = it.amountSen;
    if (!Number.isInteger(amountSen) || amountSen === 0 || (it.type !== 'lain' && amountSen < 0)) {
      throw new HttpsError('invalid-argument', `Jumlah item "${description}" tidak sah.`);
    }
    return { type: it.type, description, amountSen };
  });
  const attachments = (Array.isArray(d.attachments) ? d.attachments : []).slice(0, 10);
  for (const p of attachments) await checkUpload(p, `masjids/${d.masjidId}/bank/`, /^(image\/|application\/pdf)/);

  const bookSen = await bookBalanceAt(d.masjidId, end);
  const bankSen = accounts.reduce((s, a) => s + a.statementSen, 0);
  const adjustedSen = bankSen + (d.cashSen || 0)
    + items.reduce((s, it) => s + (it.type === 'cek' ? -it.amountSen : it.amountSen), 0);
  const diffSen = bookSen - adjustedSen;
  const note = cleanText(d.note, 500);
  if (diffSen !== 0 && !note) throw new HttpsError('failed-precondition', 'Baki belum seimbang. Tulis catatan sebab perbezaan sebelum menyimpan.');

  const ref = db.collection('bankRecs').doc(`${d.masjidId}_${d.month}`);
  const lock = db.collection('reports').doc(`${d.masjidId}_bulanan_${d.month}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(lock)).exists) throw new HttpsError('failed-precondition', 'Laporan bulan ini sudah dihantar. Penyesuaian dikunci.');
    tx.set(ref, {
      masjidId: d.masjidId, month: d.month, accounts, cashSen: d.cashSen || 0, items, attachments, note,
      bookSen, bankSen, adjustedSen, diffSen, status: diffSen === 0 ? 'seimbang' : 'tidak_seimbang',
      savedBy: req.auth.uid, savedAt: FieldValue.serverTimestamp(),
    });
    audit(tx, d.masjidId, req.auth.uid, 'saveBankRec', d.month);
  });
  return { bookSen, adjustedSen, diffSen };
});

// ---------- Daftar aset ----------
const ASSET_CATEGORIES = { tanah: 0, bangunan: 50, kenderaan: 5, peralatan: 5, perabot: 10, ict: 3, lain: 5 };
const ASSET_SOURCES = ['beli', 'sumbangan', 'wakaf'];

exports.saveAsset = onCall(async (req) => {
  const d = req.data || {};
  requireString(d.masjidId, 'masjidId');
  requireRole(req.auth, d.masjidId, ['bendahari', 'setiausaha']);
  const name = cleanText(d.name, 120);
  if (!name) throw new HttpsError('invalid-argument', 'Nama aset diperlukan.');
  if (!(d.category in ASSET_CATEGORIES)) throw new HttpsError('invalid-argument', 'Kategori tidak sah.');
  if (!ASSET_SOURCES.includes(d.source)) throw new HttpsError('invalid-argument', 'Sumber perolehan tidak sah.');
  if (!Number.isInteger(d.costSen) || d.costSen < 0) throw new HttpsError('invalid-argument', 'Kos mesti integer sen, 0 atau lebih.');
  const life = d.category === 'tanah' ? 0 : d.usefulLifeYears;
  if (!Number.isInteger(life) || life < 0 || life > 100) throw new HttpsError('invalid-argument', 'Jangka hayat tidak sah.');
  const acquiredAt = parseMytDate(d.acquiredDate);
  let fundId = null;
  if (d.fundId) {
    const f = await db.collection('funds').doc(d.fundId).get();
    if (!f.exists || f.data().masjidId !== d.masjidId) throw new HttpsError('invalid-argument', 'Dana tidak sah.');
    fundId = d.fundId;
  }
  const data = {
    name, category: d.category, source: d.source, costSen: d.costSen, usefulLifeYears: life,
    acquiredAt, fundId, voucherNo: cleanText(d.voucherNo, 20), location: cleanText(d.location, 120),
    serialNo: cleanText(d.serialNo, 60), note: cleanText(d.note, 500),
    updatedBy: req.auth.uid, updatedAt: FieldValue.serverTimestamp(),
  };
  const masjidRef = db.collection('masjids').doc(d.masjidId);
  return db.runTransaction(async (tx) => {
    if (d.id) {
      const ref = db.collection('assets').doc(d.id);
      const snap = await tx.get(ref);
      if (!snap.exists || snap.data().masjidId !== d.masjidId) throw new HttpsError('not-found', 'Aset tiada.');
      if (snap.data().status === 'dilupus') throw new HttpsError('failed-precondition', 'Aset sudah dilupus.');
      tx.update(ref, data);
      audit(tx, d.masjidId, req.auth.uid, 'updateAsset', d.id);
      return { id: d.id };
    }
    const masjid = await tx.get(masjidRef);
    const seq = (masjid.data()?.assetSeq || 0) + 1;
    const ref = db.collection('assets').doc();
    tx.update(masjidRef, { assetSeq: seq });
    tx.set(ref, { ...data, masjidId: d.masjidId, no: `AST-${String(seq).padStart(4, '0')}`, status: 'aktif', createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp() });
    audit(tx, d.masjidId, req.auth.uid, 'createAsset', ref.id);
    return { id: ref.id };
  });
});

exports.disposeAsset = onCall(async (req) => {
  const { id, date, proceedsSen = 0, note } = req.data || {};
  requireString(id, 'id');
  const ref = db.collection('assets').doc(id);
  const reason = cleanText(note, 500);
  if (!reason) throw new HttpsError('invalid-argument', 'Nyatakan cara dan sebab pelupusan.');
  if (!Number.isInteger(proceedsSen) || proceedsSen < 0) throw new HttpsError('invalid-argument', 'Hasil pelupusan tidak sah.');
  const when = parseMytDate(date);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Aset tiada.');
    const a = snap.data();
    requireRole(req.auth, a.masjidId, ['bendahari', 'setiausaha']);
    if (a.status === 'dilupus') throw new HttpsError('failed-precondition', 'Aset sudah dilupus.');
    tx.update(ref, { status: 'dilupus', disposedAt: when, disposalProceedsSen: proceedsSen, disposalNote: reason, disposedBy: req.auth.uid });
    audit(tx, a.masjidId, req.auth.uid, 'disposeAsset', id);
  });
  return { ok: true };
});
