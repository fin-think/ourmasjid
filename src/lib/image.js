import { ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase.js';

// Kecilkan gambar dalam pelayar. PNG untuk kekalkan latar lutsinar, JPEG untuk foto.
export async function shrinkImage(file, maxPx = 1280, type = 'image/jpeg') {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((r) => canvas.toBlob(r, type, 0.85));
}

// Muat naik fail ke Storage; gambar dikecilkan dulu. Pulangkan laluan fail.
export async function uploadFile(folder, file, { maxPx = 1280, keepPng = false } = {}) {
  let blob = file;
  let ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const type = keepPng ? 'image/png' : 'image/jpeg';
    blob = await shrinkImage(file, maxPx, type);
    ext = keepPng ? 'png' : 'jpg';
  }
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  await uploadBytes(ref(storage, path), blob, { contentType: blob.type || file.type });
  return path;
}
