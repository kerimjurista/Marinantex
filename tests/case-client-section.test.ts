import { describe, expect, it } from 'vitest';
import { bureauCaseFilter } from '@/lib/dashboard/client-access';
import { searchText } from '@/lib/dashboard/search-text';
import { calculateAdvisoryLimitationDate } from '@/lib/litigation/prescription';
import { displayPortalText } from '@/lib/portal/display-text';

describe('case and client section', () => {
  it('finds Turkish names and Latin codes whatever the letter case', () => {
    for (const query of ['ibrahim', 'İbrahim ışık', 'IŞIK', 'işik']) {
      expect(searchText('İBRAHİM IŞIK')).toContain(searchText(query));
    }
    expect(searchText('CLI-19AF')).toContain(searchText('cli-19'));
  });

  it('keeps cases without an office id only when their lawyer is in the office', () => {
    expect(bureauCaseFilter({ bureauId: 'b', bureauProfileIds: ['x', 'y'] })).toBe(
      'bureau_id.eq.b,and(bureau_id.is.null,lawyer_id.in.(x,y))',
    );
  });

  it('adds exactly the entered number of days in every time zone', () => {
    const zone = process.env.TZ;
    try {
      for (const name of ['UTC', 'Europe/Istanbul', 'America/New_York']) {
        process.env.TZ = name;
        expect(
          calculateAdvisoryLimitationDate({ startDate: '2025-01-01', baseDurationDays: 365, events: [] }).estimatedDate,
        ).toBe('2026-01-01');
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('shows stored status names in Turkish', () => {
    expect(displayPortalText('Yeni durum: in_progress')).toBe('Yeni durum: İlerliyor');
    expect(displayPortalText('Durum: open sözleşme')).toBe('Durum: open sözleşme');
  });
});
