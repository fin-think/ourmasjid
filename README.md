# OurMasjid

Sistem dana dan kutipan masjid dan surau untuk Malaysia. Membantu masjid menjana pendapatan melalui saluran sedia ada (infaq, sumbangan, khairat) dan mengurus dana secara telus dengan perakaunan dana Islam.

Pilot: Wilayah Persekutuan (JAWI / MAIWP).

## Tiga portal, satu platform

| Portal | Pengguna | Fasa |
| --- | --- | --- |
| AJK Masjid | Setiausaha, Pengerusi, Bendahari, Penolong Bendahari, Pemeriksa Kira-Kira | 1 |
| Ahli Kariah | Jemaah: infaq, khairat, aduan prihatin, kempen | 2 |
| Majlis Agama | Pegawai JAWI / MAIWP: pantau dan terima laporan | 3 |

## Teknologi (Fasa pilot)

React (Vite), Firebase Hosting, Firebase Auth (custom claims), Firestore, Cloud Functions, Firebase Storage. Reka bentuk data dijaga supaya mudah berpindah ke PostgreSQL kemudian.

## Dokumen

- PRD Fasa 1: https://claude.ai/artifact/VJzR9qoYG1RbPFBDkwDpsb
- Rangka kerja 3 portal: https://claude.ai/artifact/8hzZg3eUT82tx9LfCARGuv
- Mockup Ahli Kariah: https://claude.ai/artifact/BtUzCEccoJDzJYxojXvAqG
- Mockup AJK: https://claude.ai/artifact/VayDr74VTSWUUx5zhu9rkK

## Struktur

```
src/            App React (portal AJK)
  lib/          Firebase, log masuk, format RM
  components/   Layout dan menu ikut peranan
  pages/        Log masuk, Dashboard, Baucar (skrin lain belum dibina)
functions/      Cloud Functions: semua tulisan kewangan
scripts/        seed.cjs: cipta masjid pilot dan akaun Setiausaha
docs/           skema-firestore.md
firestore.rules, storage.rules, firestore.indexes.json, firebase.json
```

## Mula di komputer anda

1. Pasang Node.js (LTS) dan Firebase CLI: `npm install -g firebase-tools`, kemudian `firebase login`.
2. `npm install`
3. Salin `.env.example` ke `.env.local` dan isi konfigurasi projek Firebase.
4. `npm run dev` untuk jalankan di komputer.

## Deploy

```
npm run build
firebase use <project-id>
firebase deploy --only hosting,firestore,storage
cd functions && npm install && cd .. && firebase deploy --only functions
```

Cloud Functions memerlukan pelan Blaze (bayar ikut guna).

## Masjid pilot pertama

Lihat arahan di atas fail `scripts/seed.cjs`. Ia mencipta masjid, 5 dana lalai dan akaun Setiausaha, kemudian mencetak pautan untuk Setiausaha menetapkan kata laluan.

## Status

- Siap: skema, security rules, Cloud Functions (jemput AJK, baucar Maker → Checker → Approver, kutipan, hantar laporan), log masuk, Dashboard, Baucar.
- Belum: skrin Dana, Buku tunai, Kutipan, Penyesuaian bank, Laporan (cetak/PDF), Pengurusan AJK; portal Ahli Kariah dan Majlis Agama.
