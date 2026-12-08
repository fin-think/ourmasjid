// Logo masjid; jika tiada, papar huruf awal nama dalam bulatan
export default function MasjidLogo({ url, name, size = 40, className = '' }) {
  const initials = (name || 'M').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const box = { width: size, height: size };
  if (url) {
    return <img src={url} alt={`Logo ${name || 'masjid'}`} style={box} className={`rounded-full object-cover bg-white shrink-0 ${className}`} />;
  }
  return (
    <div style={{ ...box, fontSize: size * 0.38 }} aria-hidden="true"
      className={`rounded-full bg-emas text-teks font-extrabold flex items-center justify-center shrink-0 ${className}`}>
      {initials}
    </div>
  );
}
