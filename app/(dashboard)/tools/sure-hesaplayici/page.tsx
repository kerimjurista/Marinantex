import { headers } from 'next/headers';
import { TimeSectionTabs } from '@/components/tools/time-section-tabs';
import { DeadlineCalculator } from '@/components/tools/deadline-calculator';
import { todayKey } from '@/lib/date';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

export const metadata = {
  title: 'Süre Hesaplayıcı | Lexlieu',
  description: 'Tebliğ tarihinden dava, itiraz ve kanun yolu sürelerinin son gününü adım adım hesaplama aracı',
};

export default async function DeadlineCalculatorPage() {
  if (!(await headers()).get('x-lexlieu-local')) {
    const access = await requireInternalOfficeUser();
    if (!access.ok) return <p role="alert">{access.message}</p>;
  }
  return (
    <>
      <TimeSectionTabs current="sure" />
      <DeadlineCalculator today={todayKey()} />
    </>
  );
}
