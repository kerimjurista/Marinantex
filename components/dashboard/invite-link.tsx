'use client';
import { useState } from 'react';

/** Davet bağlantısı e-postayla gitmez; büro kopyalayıp müvekkile kendisi iletir. */
export function InviteLink({ path }: { path: string }) {
  const [message, setMessage] = useState('');
  async function copy() {
    const url = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Kopyalandı.');
    } catch {
      setMessage(url);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs">
      <button type="button" onClick={copy} className="rounded-md border border-blue-200 bg-white px-2 py-1 font-medium text-blue-700">
        Davet bağlantısını kopyala
      </button>
      <span role="status" className="break-all">
        {message}
      </span>
    </span>
  );
}
