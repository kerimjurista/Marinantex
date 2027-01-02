'use client';

import { CalendarPlus, Check } from 'lucide-react';
import { addHours, isPast, isToday } from 'date-fns';
import { useState } from 'react';
import { cn } from '@/utils/cn';

interface AddToCalendarBtnProps {
  eventTitle: string;
  eventDate: string | Date;
  locationName?: string | null;
}

export default function AddToCalendarBtn({ eventTitle, eventDate, locationName }: AddToCalendarBtnProps) {
  const [clicked, setClicked] = useState(false);
  const dateObj = new Date(eventDate);
  const isEnded = isPast(dateObj) && !isToday(dateObj);

  if (isEnded) return null; 

  const handleAddToCalendar = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    // Google Calendar Link Formatı
    const formatDate = (date: Date) => date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    const start = formatDate(dateObj);
    const end = formatDate(addHours(dateObj, 2));

    const url = new URL("https://www.google.com/calendar/render");
    url.searchParams.append("action", "TEMPLATE");
    url.searchParams.append("text", eventTitle);
    url.searchParams.append("dates", `${start}/${end}`);
    if (locationName) url.searchParams.append("location", locationName);
    url.searchParams.append("details", "Bu etkinlik Lexwoow üzerinden planlandı.");

    window.open(url.toString(), "_blank");
    setClicked(true);
    setTimeout(() => setClicked(false), 3000); 
  };

  return (
    <button 
      onClick={handleAddToCalendar}
      className={cn(
        "group w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl transition-all border shadow-sm bg-[var(--surface)] hover:shadow-sm",
        clicked ? "border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]" : "border-[var(--border)] hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]"
      )}
      title="Google Takvime Ekle"
    >
      {clicked ? (
        <>
            <Check size={18} className="text-[var(--success)]" />
            <span className="font-bold text-sm text-[var(--success)]">Takvim açıldı</span>
        </>
      ) : (
        <>
            <CalendarPlus size={18} className="text-[var(--secondary)] group-hover:text-[var(--primary)] transition-colors" />
            <div className="flex items-center gap-1.5 font-bold text-sm">
                Google Takvim'e ekle
            </div>
        </>
      )}
    </button>
  );
}