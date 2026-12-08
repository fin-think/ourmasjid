// OurMasjid — Cloud Functions (Fasa pilot)
// Semua tulisan kewangan berlaku di sini, bukan di pelayar.

const { onCall, HttpsError } = require('firebase-functions/v2/https');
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
  if (!date) return new Date();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new HttpsError('invalid-argument', 'Tarikh tidak sah.');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) - MYT_OFFSET_MS);
  if (d > new Date()) throw new HttpsError('invalid-argument', 'Tarikh tidak boleh pada masa hadapan.');
  return d;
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

const KIND_LABEL = { peti: 'Buka peti tabung', qr: 'QR DuitNow', bank: 'Pindahan bank', tunai: 'Tunai di kaunter' };

exports.recordCollection = onCall(async (req) => {
  const { masjidId, fundId, kind, amountSen, date, slipNo, receiptNo, witnessNames, description } = req.data || {};
  requireString(masjidId, 'masjidId');
  requireRole(req.auth, masjidId, ['penolong_bendahari', 'bendahari']);
  requireString(fundId, 'Dana');
  requireSen(amountSen);
  if (!KIND_LABEL[kind]) throw new HttpsError('invalid-argument', 'Jenis kutipan tidak sah.');

  // Tarikh kutipan 'YYYY-MM-DD' (waktu Malaysia). Kosong = hari ini.
  let when = new Date();
  if (date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) throw new HttpsError('invalid-argument', 'Tarikh tidak sah.');
    when = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) - MYT_OFFSET_MS);
    if (when > new Date()) throw new HttpsError('invalid-argument', 'Tarikh tidak boleh pada masa hadapan.');
  }
  const myt = new Date(when.getTime() + MYT_OFFSET_MS);
  const ym = `${myt.getUTCFullYear()}-${String(myt.getUTCMonth() + 1).padStart(2, '0')}`;

  const names = Array.isArray(witnessNames)
    ? witnessNames.map((n) => String(n).trim()).filter(Boolean).slice(0, 10) : [];

  const fundRef = db.collection('funds').doc(fundId);
  const cRef = db.collection('collections').doc();
  const monthlyRef = db.collection('reports').doc(`${masjidId}_bulanan_${ym}`);
  const yearlyRef = db.collection('reports').doc(`${masjidId}_tahunan_${ym.slice(0, 4)}`);

  await db.runTransaction(async (tx) => {
    const [fund, monthly, yearly] = await Promise.all([tx.get(fundRef), tx.get(monthlyRef), tx.get(yearlyRef)]);
    if (!fund.exists || fund.data().masjidId !== masjidId || !fund.data().active) {
      throw new HttpsError('invalid-argument', 'Dana tidak sah.');
    }
    // Tempoh yang laporannya sudah dihantar kepada Majlis Agama dikunci
    if (monthly.exists || yearly.exists) {
      throw new HttpsError('failed-precondition', 'Laporan tempoh ini sudah dihantar kepada Majlis Agama. Kutipan tidak boleh direkod pada tarikh itu.');
    }
    tx.set(cRef, {
      masjidId, fundId, kind, amountSen, date: when,
      slipNo: slipNo ? String(slipNo).trim() : null,
      receiptNo: receiptNo ? String(receiptNo).trim() : null,
      witnessNames: names,
      description: description ? String(description).trim() : '',
      createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(fundRef, { balanceSen: (fund.data().balanceSen || 0) + amountSen });
    tx.set(db.collection('ledgerEntries').doc(), {
      masjidId, fundId, date: when, direction: 'in', amountSen,
      source: 'collection', refId: cRef.id,
      description: description ? String(description).trim() : KIND_LABEL[kind],
      reversalOf: null, createdBy: req.auth.uid, createdAt: FieldValue.serverTimestamp(),
    });
    audit(tx, masjidId, req.auth.uid, 'recordCollection', cRef.id);
  });
  return { collectionId: cRef.id };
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
