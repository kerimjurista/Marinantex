'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { CheckCircle2, Sparkles, BrainCircuit, ArrowRight } from 'lucide-react';
import LoungeContainer from '@/components/lounge/LoungeContainer';
import toast from 'react-hot-toast';

function navigate(router: ReturnType<typeof useRouter>, href: string) {
  router.push(href as never);
}

function resolveNextRoute(rawNext: string | null) {
  if (!rawNext) return '/dashboard';
  if (!rawNext.startsWith('/')) return '/dashboard';
  if (rawNext.startsWith('//')) return '/dashboard';
  return rawNext;
}

function LoungeExperienceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeSearchParams = searchParams ?? new URLSearchParams();
  const supabase = useMemo(() => {
    try {
      return createClient();
    } catch (error) {
      console.warn('[lounge] Supabase client baslatilamadi:', error);
      return null;
    }
  }, []);

  const jobId = safeSearchParams.get('jobId');
  const questionId = safeSearchParams.get('questionId') || safeSearchParams.get('id');
  const nextRoute = resolveNextRoute(safeSearchParams.get('next'));

  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'analyzing' | 'completed' | 'failed'>('analyzing');
  const [statusText, setStatusText] = useState('Sistem hazirlaniyor...');

  const goToResult = () => {
    navigate(router, nextRoute);
  };

  useEffect(() => {
    const progressTimer = setInterval(() => {
      setProgress((prev) => {
        if (status === 'completed') return 100;
        if (prev >= 90) return 90;
        const increment = prev < 30 ? 2 : 0.5;
        return Math.min(prev + increment, 90);
      });
    }, 100);

    return () => clearInterval(progressTimer);
  }, [status]);

  useEffect(() => {
    if (!supabase) return;

    if (jobId) {
      const channel = supabase
        .channel(`job-${jobId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'research_jobs', filter: `id=eq.${jobId}` },
          (payload) => {
            const newStatus = payload.new.status;

            if (newStatus === 'processing') {
              setStatusText('Hukuki kaynaklar taraniyor...');
            } else if (newStatus === 'completed') {
              setStatus('completed');
              setProgress(100);
              setStatusText('Analiz Hazir! Panele don');
              toast.success('Cevabiniz hazir');
            } else if (newStatus === 'failed') {
              setStatus('failed');
              setStatusText('Islem basarisiz oldu.');
            }
          },
        )
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    }

    if (questionId) {
      setStatusText('Vaka inceleniyor...');

      const channel = supabase
        .channel(`q-${questionId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'questions', filter: `id=eq.${questionId}` },
          (payload) => {
            if (payload.new.status === 'answered') {
              setStatus('completed');
              setProgress(100);
              setStatusText('Analiz hazir! Panele don');
            }
          },
        )
        .subscribe();

      const checkStatus = async () => {
        try {
          const { data } = await supabase.from('questions').select('status').eq('id', questionId).single();
          if (data?.status === 'answered') {
            setStatus('completed');
            setProgress(100);
            setStatusText('Analiz hazir! Panele don');
          }
        } catch (error) {
          console.warn('[lounge] Soru durumu kontrol edilemedi:', error);
        }
      };

      const poller = setInterval(checkStatus, 3000);

      return () => {
        void supabase.removeChannel(channel);
        clearInterval(poller);
      };
    }
  }, [jobId, questionId, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (status !== 'completed') {
        setStatus('completed');
        setStatusText('Analiz sonuclaniyor... Panele don');
      }
    }, 45000);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div className="relative min-h-screen">
      <div className="relative z-0">
        <LoungeContainer isReady={status === 'completed'} onComplete={goToResult} />
      </div>

      <div className="absolute left-4 top-4 z-50 animate-in slide-in-from-left-5 duration-700 group">
        <button
          onClick={status === 'completed' ? goToResult : undefined}
          disabled={status === 'analyzing'}
          className={`
               relative overflow-hidden
               backdrop-blur-md border
               p-4 rounded-2xl shadow-2xl flex flex-col gap-3 min-w-[260px] text-left transition-all duration-300
               ${status === 'completed'
                   ? 'bg-green-900/80 border-green-400/50 cursor-pointer hover:scale-105 hover:shadow-green-500/20 animate-pulse-slow'
                   : status === 'failed'
                   ? 'bg-red-900/80 border-red-400/50'
                   : 'bg-black/60 border-white/10 cursor-wait'}
           `}
        >
          {status === 'completed' && (
            <div className="absolute inset-0 bg-green-500/10 animate-pulse pointer-events-none" />
          )}

          <div className="flex items-center gap-3 relative z-10">
            {status === 'analyzing' ? (
              <div className="relative">
                <div className="absolute inset-0 bg-indigo-500 blur-lg opacity-40 animate-pulse" />
                <BrainCircuit className="w-6 h-6 text-indigo-400 animate-pulse" />
              </div>
            ) : status === 'failed' ? (
              <div className="bg-red-500 text-white p-1 rounded-full shadow-lg">!</div>
            ) : (
              <div className="bg-green-500 text-white p-1 rounded-full shadow-lg shadow-green-500/40 animate-bounce">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            )}

            <div className="flex flex-col">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  status === 'completed' ? 'text-green-300' : status === 'failed' ? 'text-red-300' : 'text-indigo-300'
                }`}
              >
                Babylexit AI
              </span>
              <div className="flex items-center gap-1">
                <span className="text-sm font-bold text-white leading-tight">{statusText}</span>
                {status === 'completed' && <ArrowRight size={14} className="text-white animate-wobble" />}
              </div>
            </div>
          </div>

          <div className="w-full bg-black/20 h-1.5 rounded-full overflow-hidden relative z-10">
            <div
              className={`h-full transition-all duration-500 ease-out ${
                status === 'completed'
                  ? 'bg-green-400 shadow-[0_0_10px_rgba(74,222,128,0.7)]'
                  : status === 'failed'
                  ? 'bg-red-500'
                  : 'bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="flex justify-between items-center text-[10px] text-white/50 font-medium relative z-10">
            <span>{Math.round(progress)}%</span>
            <span className="flex items-center gap-1">
              {status === 'completed' ? (
                <span className="text-green-200 font-bold">Panele gecmek icin tikla</span>
              ) : (
                <>
                  <Sparkles size={8} /> Beklerken kesfedin
                </>
              )}
            </span>
          </div>
        </button>
      </div>

      <style jsx>{`
        @keyframes pulse-slow {
          0%,
          100% {
            transform: scale(1);
            box-shadow: 0 0 0 rgba(0, 0, 0, 0);
          }
          50% {
            transform: scale(1.02);
            box-shadow: 0 10px 25px -5px rgba(34, 197, 94, 0.4);
          }
        }
        .animate-pulse-slow {
          animation: pulse-slow 3s infinite;
        }
        @keyframes wobble {
          0%,
          100% {
            transform: translateX(0);
          }
          50% {
            transform: translateX(3px);
          }
        }
        .animate-wobble {
          animation: wobble 1s infinite ease-in-out;
        }
      `}</style>
    </div>
  );
}

export default function LoungeExperience() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-500">Lounge yukleniyor...</div>}>
      <LoungeExperienceContent />
    </Suspense>
  );
}
