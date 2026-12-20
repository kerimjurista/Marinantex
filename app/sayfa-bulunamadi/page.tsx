import { notFound } from 'next/navigation';
export const metadata = { title: 'Sayfa bulunamadı | Lexlieu' };
export default function MissingPage() { notFound(); }
