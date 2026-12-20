import Link from 'next/link';

export const metadata = { title: 'Sayfa bulunamadı | Lexlieu' };

export default function NotFound() {
  return <main className="mx-auto max-w-xl px-6 py-24">
    <p className="text-sm text-[var(--secondary)]">Lexlieu · 404</p>
    <h1 className="my-4 font-serif text-4xl">Sayfa bulunamadı</h1>
    <p>Bağlantı değişmiş olabilir. Adresi kontrol edin veya ana sayfaya dönün.</p>
    <Link className="mt-6 inline-block underline" href="/">Ana sayfaya dön</Link>
  </main>;
}
