// Wang disimpan dalam sen (integer). 125050 -> "RM 1,250.50"
export function rm(sen) {
  const n = (sen || 0) / 100;
  return 'RM ' + n.toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "1,250.50" -> 125050. Pulangkan null jika tidak sah.
export function toSen(text) {
  const clean = String(text).replace(/[^0-9.]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  return parseInt(whole, 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
}

export const ROLE_LABEL = {
  setiausaha: 'Setiausaha',
  pengerusi: 'Pengerusi',
  bendahari: 'Bendahari',
  penolong_bendahari: 'Penolong Bendahari',
  pemeriksa: 'Pemeriksa Kira-Kira',
  ak: 'Ahli Kariah',
};

export const STATUS_LABEL = {
  menunggu_semakan: 'Menunggu semakan',
  menunggu_kelulusan: 'Menunggu kelulusan',
  lulus_dibayar: 'Lulus, dibayar',
  ditolak: 'Ditolak',
};
