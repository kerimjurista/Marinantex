'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Mic, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dictatedText } from '@/lib/udf/dictation';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  abort: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const speechApi = () => {
  const speech = window as unknown as SpeechWindow;
  return speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
};
const CONSENT_KEY = 'lexlieu:udf-dictation-consent';
const ERRORS: Record<string, string> = {
  'not-allowed': 'Mikrofon izni verilmedi. Tarayıcının adres çubuğundan bu siteye mikrofon izni verin.',
  'service-not-allowed': 'Tarayıcı konuşma tanımaya izin vermedi.',
  'audio-capture': 'Mikrofon bulunamadı.',
  network: 'Konuşma tanıma hizmetine bağlanılamadı. İnternetinizi kontrol edin.',
  'language-not-supported': 'Bu tarayıcı Türkçe konuşmayı tanımıyor.',
};

function insertSpoken(editor: Editor, spoken: string) {
  const { $from, from } = editor.state.selection;
  const before = $from.parent.textBetween(0, from - $from.start(), undefined, ' ');
  dictatedText(spoken, before)
    .split('\n')
    .forEach((line, index) => {
      if (index) editor.commands.splitBlock();
      if (line) editor.view.dispatch(editor.state.tr.insertText(line).scrollIntoView());
    });
}

/** Mikrofonla yazma. Sesi tarayıcının kendi konuşma tanıması çözer, metin imlecin olduğu yere yazılır. */
export function DictationCard({ editor, close }: { editor: Editor; close: () => void }) {
  const [supported] = useState(() => Boolean(speechApi()));
  const [agreed, setAgreed] = useState(() => {
    try {
      return window.localStorage.getItem(CONSENT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const current = useRef<Recognition | null>(null);

  const stop = useCallback(() => {
    const recognition = current.current;
    current.current = null;
    // Son söylenen söz de yazılsın diye kesilmez, bitirilir.
    recognition?.stop();
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    const Speech = speechApi();
    if (!Speech || current.current) return;
    const recognition = new Speech();
    recognition.lang = 'tr-TR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = ({ resultIndex, results }) => {
      let pending = '';
      for (let index = resultIndex; index < results.length; index += 1) {
        const result = results[index]!;
        const text = result[0]?.transcript ?? '';
        if (!result.isFinal) pending += text;
        else if (text.trim() && editor.isEditable && !editor.isDestroyed) insertSpoken(editor, text);
      }
      if (current.current === recognition) setInterim(pending);
    };
    recognition.onerror = ({ error: code }) => {
      if (code === 'no-speech' || code === 'aborted') return;
      setError(ERRORS[code] ?? 'Konuşma tanınamadı. Yeniden deneyin.');
      current.current = null;
      setListening(false);
      setInterim('');
    };
    // Tarayıcı uzun sessizlikte dinlemeyi kendisi bitirir; kullanıcı durdurmadıysa sürer.
    recognition.onend = () => {
      if (current.current !== recognition) return;
      try {
        recognition.start();
      } catch {
        stop();
      }
    };
    setError('');
    try {
      recognition.start();
      current.current = recognition;
      setListening(true);
    } catch {
      setError('Mikrofon başlatılamadı. Yeniden deneyin.');
    }
  }, [editor, stop]);

  useEffect(
    () => () => {
      const recognition = current.current;
      current.current = null;
      recognition?.abort();
    },
    [],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], [role=menu]')) close();
    };
    window.document.addEventListener('keydown', onKey);
    return () => window.document.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div
      role="dialog"
      aria-label="Sesle yaz"
      className="fixed bottom-10 right-4 z-[200] w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] shadow-[0_12px_40px_rgba(15,23,42,0.28)]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <Mic className={`h-4 w-4 shrink-0 ${listening ? 'text-red-600' : ''}`} aria-hidden />
        <h2 className="min-w-0 flex-1 font-semibold">Sesle yaz</h2>
        <button type="button" aria-label="Sesle yazmayı kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="space-y-3 px-4 py-3">
        {error && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        {!supported ? (
          <p>Bu tarayıcı sesle yazmayı desteklemiyor. Chrome, Edge veya Safari kullanın.</p>
        ) : !agreed ? (
          <>
            <p>
              Konuşmanızı tarayıcınız yazıya çevirir. <strong>Ses, tarayıcının üreticisine gidebilir</strong> (Chrome’da Google, Safari’de Apple, Edge’de Microsoft). Lexlieu sesi almaz ve saklamaz.
            </p>
            <p>Müvekkil adı ve gizli bilgileri elle yazın.</p>
          </>
        ) : (
          <>
            <p role="status" className="min-h-10 break-words">
              {listening ? interim || 'Dinleniyor, konuşabilirsiniz...' : 'Metnin yazılacağı yere tıklayın, sonra başlatın.'}
            </p>
            <p className="text-xs text-[var(--secondary)]">Noktalama için “nokta”, “virgül”, “iki nokta”, “soru işareti” veya “yeni paragraf” deyin.</p>
          </>
        )}
        {supported && (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant={listening ? 'outline' : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (listening) return stop();
                if (!agreed) {
                  setAgreed(true);
                  try {
                    window.localStorage.setItem(CONSENT_KEY, '1');
                  } catch {
                    // Kaydedilemezse bir sonraki sefer yeniden sorulur.
                  }
                }
                start();
              }}
            >
              {listening ? <Square className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
              {listening ? 'Durdur' : agreed ? 'Başlat' : 'Anladım, başlat'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
