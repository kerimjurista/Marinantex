import { ShieldCheck } from 'lucide-react';
import { messages } from '../messages';
import { mutedText } from './styles';

/** Kabuğun altındaki kalıcı gizlilik satırı (K1). */
export function PrivacyNote() {
  return (
    <p className={`flex items-start justify-center gap-2 text-xs ${mutedText}`}>
      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        {messages.page.privacy}{' '}
        <a className="underline underline-offset-2" href="/bilgi#kvkk">
          {messages.page.privacyLink}
        </a>
      </span>
    </p>
  );
}
