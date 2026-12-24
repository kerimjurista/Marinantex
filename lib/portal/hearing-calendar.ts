function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function parseIso(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function getStringValue(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function detectHearingScheduledAt(metadata: unknown): string | null {
  const obj = asObject(metadata);
  const candidates = [
    getStringValue(obj.scheduledAt),
    getStringValue(obj.eventAt),
    getStringValue(obj.eventDate),
    getStringValue(obj.dateTime),
    getStringValue(obj.hearingDate),
    getStringValue(obj.hearing_at),
    getStringValue(obj.dueAt),
  ].filter((item): item is string => Boolean(item));

  for (const candidate of candidates) {
    const iso = parseIso(candidate);
    if (iso) {
      return iso;
    }
  }

  return null;
}

export function isHearingLike(input: {
  eventType: string | null | undefined;
  title: string | null | undefined;
  metadata: unknown;
}): boolean {
  const metadata = asObject(input.metadata);
  const eventKind = normalizeText(getStringValue(metadata.eventKind));
  if (eventKind === 'hearing' || eventKind.includes('durusma')) {
    return true;
  }

  const eventType = normalizeText(input.eventType);
  const title = normalizeText(input.title);

  if (eventType.includes('hearing') || eventType.includes('durusma')) {
    return true;
  }
  if (title.includes('hearing') || title.includes('duruşma') || title.includes('durusma')) {
    return true;
  }

  return false;
}
