# Skema Firestore — OurMasjid (Fasa pilot)

Prinsip:

1. **Setiap dokumen ada `masjidId`** (kecuali `councils`, `users`, `stateRules`). Koleksi peringkat atas, bukan subkoleksi bersarang, supaya mudah dipindah ke PostgreSQL.
2. **Wang dalam sen (integer).** RM 12.50 disimpan sebagai `1250`. Tiada nombor perpuluhan.
3. **Semua tulisan kewangan melalui Cloud Functions.** Pelayar hanya membaca. Rules menolak tulisan terus.
4. **`ledgerEntries` tidak boleh diubah atau dipadam.** Pembetulan dibuat dengan entri pembalikan (`reversalOf`).
5. **Baki dana dikemas kini dalam transaksi Firestore** bersama entri lejar, supaya tidak pernah lari.

## Peranan (custom claims)

Token pengguna membawa:

```json
{ "m": { "<masjidId>": "<peranan>" }, "c": "<councilId>", "admin": true }
```

| Peranan (`role`) | Jawatan | Boleh buat |
| --- | --- | --- |
| `setiausaha` | Setiausaha | Akaun utama. Urus akaun AJK, cipta dana, hantar laporan ke Majlis Agama (satu-satunya), baca semua |
| `pengerusi` | Pengerusi | Approver: lulus atau tolak baucar |
| `bendahari` | Bendahari | Checker: semak baucar; edit dana dan baki awal; urus kutipan dan penyesuaian bank |
| `penolong_bendahari` | Penolong Bendahari | Maker: sedia baucar, rekod kutipan |
| `pemeriksa` | Pemeriksa Kira-Kira | Baca sahaja |
| `ak` | Ahli Kariah | Data sendiri + ringkasan awam masjid (Fasa 2) |

`c` = pegawai Majlis Agama bagi majlis itu (Fasa 3). `admin` = pentadbir platform.

## Koleksi

### `councils/{councilId}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| name | string | contoh "MAIWP / JAWI" |
| state | string | `WP` |

### `masjids/{masjidId}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| name, address | string | |
| councilId | string | rujukan `councils` |
| state | string | untuk `stateRules` |
| type | `masjid` \| `surau` | |
| status | `pilot` \| `aktif` \| `tidak_aktif` | |
| logoUrl, logoPath | string? | logo masjid (Storage `masjids/{id}/logo/`), dipapar kepada AJK, AK dan MA |
| createdAt | timestamp | |

### `users/{uid}`
name, email, phone, createdAt. Profil sahaja; peranan di `memberships`.

### `memberships/{masjidId}_{uid}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| masjidId, uid | string | |
| role | string | lihat jadual peranan |
| jawatan | string | nama jawatan sebenar (boleh lain daripada role) |
| name, email | string | salinan untuk senarai AJK (rules tidak benarkan baca `users` orang lain) |
| status | `dijemput` \| `aktif` \| `tidak_aktif` | |
| invitedBy | uid | Setiausaha yang cipta |
| createdAt | timestamp | |

### `funds/{fundId}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| masjidId, name | string | |
| type | `am` \| `pembangunan` \| `wakaf` \| `khairat` \| `kebajikan` \| `bantuan` \| `kempen` \| `lain` | |
| restricted | bool | dana terikat (wakaf, khairat, bantuan) |
| tpri | bool | perlu akaun bank berasingan (LHDN) |
| balanceSen | int | dikemas kini oleh Functions sahaja |
| qrLabel | string? | label QR DuitNow tabung ini |
| public | bool | dipapar kepada Ahli Kariah |
| active | bool | hanya boleh dinyahaktif bila baki 0 |
| openingSet | bool | baki awal sudah dimasukkan (sekali sahaja) |

### `ledgerEntries/{entryId}` — tidak boleh diubah
| Medan | Jenis | Nota |
| --- | --- | --- |
| masjidId, fundId | string | |
| date | timestamp | tarikh transaksi |
| direction | `in` \| `out` | |
| amountSen | int | sentiasa positif |
| source | `opening` \| `collection` \| `voucher` \| `transfer` \| `reversal` | |
| refId | string | id baucar / kutipan |
| description | string | |
| reversalOf | string? | id entri yang dibalikkan |
| createdBy | uid | |
| createdAt | timestamp | |

### `vouchers/{voucherId}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| masjidId, fundId | string | |
| no | string | `BV-0001`, ikut masjid |
| payee, description | string | |
| amountSen | int | |
| attachments | string[] | laluan Storage |
| status | `menunggu_semakan` \| `menunggu_kelulusan` \| `lulus_dibayar` \| `ditolak` | |
| makerUid, checkerUid, approverUid | uid | approver ≠ maker |
| rejectReason | string? | |
| history | array | `{ at, by, action, note }` |
| createdAt, updatedAt | timestamp | |

### `collections/{collectionId}` (kutipan)
masjidId, fundId, kind (`peti` \| `qr` \| `bank` \| `tunai`), amountSen, date (tarikh kutipan, boleh tarikh lepas), witnessNames (string[], saksi buka peti), slipNo, receiptNo, description, createdBy, createdAt. Tidak boleh direkod pada tempoh yang laporannya sudah dihantar.

### `bankRecs/{masjidId}_{YYYY-MM}` (penyesuaian bank bulanan)
masjidId, month, accounts[{name, statementSen}], cashSen (tunai di tangan), items[{type: `transit` (+) \| `cek` (−) \| `lain` (±), description, amountSen}], attachments (Storage `masjids/{id}/bank/`), note (wajib jika tidak seimbang), bookSen (baki semua dana pada hujung bulan, dikira oleh Functions daripada lejar), bankSen, adjustedSen, diffSen, status (`seimbang` \| `tidak_seimbang`), savedBy, savedAt. Ditulis oleh Bendahari / Penolong Bendahari; dikunci bila laporan bulan itu dihantar. (Menggantikan `bankLines` yang tidak digunakan.)

### `assets/{assetId}` (daftar aset tetap)
masjidId, no (`AST-0001`, `masjids.assetSeq`), name, category (`tanah` \| `bangunan` \| `kenderaan` \| `peralatan` \| `perabot` \| `ict` \| `lain`), source (`beli` \| `sumbangan` \| `wakaf`), costSen (kos, atau nilai saksama untuk sumbangan/wakaf), usefulLifeYears (0 = tiada susut nilai, cth tanah), acquiredAt, fundId?, voucherNo, location, serialNo, note, status (`aktif` \| `dilupus`), disposedAt, disposalProceedsSen, disposalNote. Susut nilai garis lurus bulanan dikira semasa paparan. Ditulis oleh Bendahari / Setiausaha.

### `reports/{reportId}`
| Medan | Jenis | Nota |
| --- | --- | --- |
| masjidId, councilId | string | |
| period | string | `2026-11` atau `2026` |
| type | `bulanan` \| `tahunan` | |
| status | `dihantar` | dikunci selepas dihantar; id = `{masjidId}_{type}_{period}` |
| masjidName | string | |
| funds | map | `{fundId: {name, restricted, openingSen, inSen, outSen, closingSen}}` dikira daripada lejar |
| totals | map | jumlah semua dana |
| submittedBy, submittedAt | | |

### `stateRules/{state}`
Had kuasa baucar, bilangan saksi buka peti, tarikh akhir laporan, nama jawatan. Nilai WP menunggu garis panduan JAWI.

### `auditLog/{logId}`
masjidId, uid, action, target, at. Ditulis oleh Functions sahaja.

### Portal Ahli Kariah (AK)

Token AK membawa `k: { <masjidId>: true }` (berasingan daripada peranan AJK dalam `m`). Daftar melalui `/kariah/daftar/{masjidId}`, terus aktif.

**AJK juga ahli kariah.** Akaun AJK yang dijemput terus didaftar sebagai ahli kariah (`via: 'ajk'`). Bila dinyahaktif sebagai AJK, hanya `m[masjidId]` ditarik; keahlian kariah (`k`) dan rekodnya kekal. AJK lama diselaraskan oleh `syncKariah` semasa log masuk.

| Koleksi | Id | Medan utama | Siapa baca |
| --- | --- | --- | --- |
| `ahliKariah` | `{masjidId}_{uid}` | memberNo (`AK-000001`), name, phone, email, children[{id,name,birthYear}], status, joinedAt | pemilik, AJK |
| `khairat` | `{masjidId}_{uid}` | family[{id,name,hubungan,birthYear}] (senarai keluarga tunggal; hubungan `Anak` dipakai kempen), paidYears[] | pemilik, AJK |
| `donations` | auto | uid, name, memberNo, fundId, fundName, amountSen, date, khairatYear, via (`qr`/`billplz`), status (`direkod`/`dibatalkan`; rekod lama `menunggu`/`disahkan`/`ditolak`), collectionId, ledgerId | pemilik, AJK |
| `onlinePayments` | auto | bil Billplz: fundId, amountSen, khairatYear, billId, url, status (`menunggu`/`berjaya`/`gagal`/`semak`), donationId | pemilik, AJK |
| `masjidSecrets` | `{masjidId}` | billplz {apiKey, collectionId, xSignatureKey, sandbox}; tidak boleh dibaca pelayar | Functions sahaja |
| `aduan` | auto | uid, reporterName, forSelf, beneficiaryName, phone, jenis, kekerapan, butiran, photoPaths, bank{holder,bank,account}, status (`baharu`/`lawatan`/`lulus`/`ditolak`/`selesai`), fundId, targetSen, exemptAttendance | pemohon, AJK |
| `kempen` | auto | fundId, name, description, startDate, endDate, pointsPerVisit, rewards[{id,name,points}], active | ahli masjid |
| `kempenSesi` | `{kempenId}` | code, expiresAt (3 jam) | AJK sahaja |
| `kehadiran` | `{kempenId}_{code}_{uid}_{childId}` | satu rekod setiap anak setiap sesi | AJK |
| `mata` | `{kempenId}_{uid}_{childId}` | points, visits, childName | pemilik, AJK |
| `tebusan` | auto | rewardName, points, childName, status (`menunggu`/`diserahkan`/`dibatalkan`) | pemilik, AJK |
| `masjidStats` | `{masjidId}` | months{`YYYY-MM`: {inSen, outSen}} dikemas kini oleh kutipan dan baucar | ahli masjid |

Tambahan pada koleksi sedia ada:
- `masjids`: solatZone (zon JAKIM, lalai WLY01), logoUrl, khairatFeeSen, address, kariahSeq, billplzEnabled, billplzSandbox, billplzCollectionTitle. Boleh dibaca sesiapa (halaman daftar).
- `funds`: raisedSen (jumlah terkumpul), qrUrl/qrPath (QR DuitNow); dana `bantuan` dan `kempen` membawa aduanId/kempenId, targetSen, summary; bantuan selesai membawa completedAt, reportNote, proofUrls.
- `collections`: donationId bila datang daripada derma AK yang disahkan.

Storage: `masjids/{id}/logo`, `qr`, `bukti` (awam); `derma/{uid}`, `aduan/{uid}` (pemilik dan AJK).

**Derma AK:** "Saya dah derma kerana Allah S.W.T." terus direkod sebagai kutipan (`kind: 'qr'`). Bendahari boleh membatalkan dengan entri lejar `source: 'reversal'` (arah keluar) yang mengurangkan terimaan dalam laporan, bukan menambah belanja. Bayaran Billplz direkod oleh `billplzCallback` selepas X-Signature disahkan (`kind: 'online'`).

**Waktu solat:** function `waktuSolat` (pulangkan hijri dan hijriEsok untuk tarikh hijrah selepas Maghrib) ambil takwim sebulan daripada JAKIM e-Solat bagi zon masjid dan simpan dalam `waktuSolat/{zone}_{YYYY-MM}` (Functions sahaja).
