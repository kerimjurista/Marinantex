import { Skeleton } from '@/components/ui/skeleton';

/** Menüden tıklanınca sunucu beklenmeden görünen boş sayfa. */
export default function Loading() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Sayfa yükleniyor</span>
      <Skeleton className="h-9 w-56 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
