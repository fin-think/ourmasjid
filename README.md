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

## Status

Fasa reka bentuk. Skema Firestore dan security rules belum ditulis.
