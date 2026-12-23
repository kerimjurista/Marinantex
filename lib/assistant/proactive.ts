import { timeZone, todayKey } from '@/lib/date';
import type { AssistantProactiveSignal } from '@/types/assistant';

interface QuietHoursInput {
  start: number;
  end: number;
  hour: number;
}

interface WeatherSnapshot {
  isRainLikely: boolean;
  description: string;
}

export function isWithinQuietHours(input: QuietHoursInput) {
  const { start, end, hour } = input;
  if (start === end) {
    return false;
  }
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
/** Sunucu saati UTC'dir; büro saati İstanbul'a göre hesaplanır. */
export function istanbulHour(now: Date) {
  return Number(hourFormat.format(now));
}

export function summarizeDay(rows: Array<{ status: string; due_at: string | null; updated_at: string | null }>, now: Date) {
  const open = rows.filter((row) => row.status !== 'done');
  return {
    completed: rows.filter((row) => row.status === 'done' && row.updated_at && todayKey(row.updated_at) === todayKey(now)).length,
    open: open.length,
    overdue: open.filter((row) => row.due_at && Date.parse(row.due_at) < now.getTime()).length,
  };
}

export function buildEndOfDaySignal(now: Date, payload: { completed: number; open: number; overdue: number }): AssistantProactiveSignal {
  return {
    id: `day-close:${todayKey(now)}`,
    level: 'info',
    message: `Gün sonu: bugün ${payload.completed} görev tamamlandı, ${payload.open} görev açık, ${payload.overdue} görev gecikti.`,
    route: '/dashboard/tasks',
  };
}

export function buildWeatherCourtSignal(now: Date, title: string): AssistantProactiveSignal {
  return {
    id: `weather-court:${todayKey(now)}`,
    level: 'critical',
    message: `Yaklaşan iş: “${title}”. Yağış bekleniyor, yola çıkarken şemsiyenizi alın.`,
    route: '/dashboard/calendar',
  };
}

export async function fetchWeatherSnapshot(city: string): Promise<WeatherSnapshot | null> {
  try {
    const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { 'User-Agent': 'babylexit-assistant/1.0' },
    });
    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      current_condition?: Array<{ weatherDesc?: Array<{ value?: string }> }>;
      weather?: Array<{ hourly?: Array<{ chanceofrain?: string }> }>;
    };

    const description =
      payload.current_condition?.[0]?.weatherDesc?.[0]?.value?.trim() ||
      'yağış riski tespit edildi';
    const upcomingHourly = payload.weather?.[0]?.hourly ?? [];
    const rainChanceMax = upcomingHourly
      .slice(0, 3)
      .map((item) => Number.parseInt(item.chanceofrain ?? '0', 10))
      .filter((value) => Number.isFinite(value))
      .reduce((max, value) => Math.max(max, value), 0);

    const lowered = description.toLocaleLowerCase('tr-TR');
    const isRainByText =
      lowered.includes('rain') ||
      lowered.includes('shower') ||
      lowered.includes('drizzle') ||
      lowered.includes('yağmur') ||
      lowered.includes('sag') ||
      lowered.includes('saganak');

    return {
      isRainLikely: isRainByText || rainChanceMax >= 55,
      description,
    };
  } catch {
    return null;
  }
}
