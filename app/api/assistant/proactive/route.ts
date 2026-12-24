import { TRASHED_TASK } from '@/lib/dashboard/task-trash';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import {
  buildEndOfDaySignal,
  buildWeatherCourtSignal,
  fetchWeatherSnapshot,
  istanbulHour,
  isWithinQuietHours,
  summarizeDay,
} from '@/lib/assistant/proactive';

export const runtime = 'nodejs';

const COURT_KEYWORDS = ['adliye', 'duruşma', 'durusma', 'mahkeme', 'icra', 'tebligat'];
const QUIET = { start: 22, end: 8 };

type Access = Extract<Awaited<ReturnType<typeof requireInternalOfficeUser>>, { ok: true }>;

/** Yalnız kişinin görebildiği dosyalar ve kendi kişisel görevleri (/api/dashboard/tasks ile aynı kapsam). */
async function visibleTasks(access: Access) {
  const admin = createAdminClient();
  const scope = admin.from('cases').select('id');
  const cases =
    access.role === 'lawyer' ? await scope.eq('lawyer_id', access.userId) : await scope.eq('bureau_id', access.bureauId);
  if (cases.error) return null;
  const ids = (cases.data ?? []).map((item) => item.id as string);
  const own = `and(case_id.is.null,or(assigned_to.eq.${access.userId},created_by.eq.${access.userId}))`;
  return {
    admin,
    filter: ids.length ? `case_id.in.(${ids.join(',')}),${own}` : own,
  };
}

export async function GET() {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });

  const now = new Date();
  const hour = istanbulHour(now);
  if (isWithinQuietHours({ ...QUIET, hour })) return Response.json({ signal: null });

  try {
    const tasks = await visibleTasks(access);
    if (!tasks) return Response.json({ signal: null });

    const upcoming = await tasks.admin
      .from('office_tasks')
      .select('title,due_at')
      .or(tasks.filter)
      .not('title', 'like', TRASHED_TASK)
      .gte('due_at', now.toISOString())
      .lte('due_at', new Date(now.getTime() + 90 * 60 * 1000).toISOString())
      .in('status', ['open', 'in_progress'])
      .order('due_at', { ascending: true })
      .limit(12);
    const court = (upcoming.data ?? []).find((item) => {
      const title = String(item.title).toLocaleLowerCase('tr-TR');
      return COURT_KEYWORDS.some((keyword) => title.includes(keyword));
    });
    if (court) {
      const weather = await fetchWeatherSnapshot(process.env.ASSISTANT_WEATHER_CITY || 'Istanbul');
      if (weather?.isRainLikely) return Response.json({ signal: buildWeatherCourtSignal(now, String(court.title)) });
    }

    if (hour >= 18 && hour <= 20) {
      const rows = await tasks.admin
        .from('office_tasks')
        .select('status,due_at,updated_at')
        .or(tasks.filter)
        .not('title', 'like', TRASHED_TASK)
        .order('updated_at', { ascending: false })
        .limit(300);
      if (!rows.error) {
        const day = summarizeDay(rows.data ?? [], now);
        if (day.completed || day.open) return Response.json({ signal: buildEndOfDaySignal(now, day) });
      }
    }
  } catch (error) {
    console.error('assistant_proactive_failed', error);
  }
  return Response.json({ signal: null });
}
