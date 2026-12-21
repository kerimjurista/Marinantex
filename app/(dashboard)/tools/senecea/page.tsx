import { permanentRedirect } from 'next/navigation';

export const metadata = {
  title: 'Sohbet | Lexlieu',
  description: 'Kaynaklı hukuk sohbeti',
};

export default function SeneceaPage() {
  permanentRedirect('/tools/hukuk-ai');
}
