import {Suspense} from 'react';
import {OfficeRecord} from '@/components/dashboard/office-file';
import { CalendarWorkspace } from '@/components/dashboard/calendar-workspace';

export default function DashboardCalendarPage() {
  return (
    <div className="space-y-4">
      <Suspense fallback="Takvim yükleniyor…"><OfficeRecord><CalendarWorkspace /></OfficeRecord></Suspense>
    </div>
  );
}
