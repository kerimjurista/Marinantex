export const statusLabels: Record<string, string> = { open: 'Açık', in_progress: 'İlerliyor', closed: 'Kapalı', archived: 'Arşiv' };

/** Kayıtlı durum adları da burada Türkçeye çevrilir. The seed marker identifies rows for reconciliation. Only strip it for display. */
export function displayPortalText(value: string | null | undefined) {
  return (value ?? '')
    .replace(/^\[PORTAL_DEMO_V2\]\s*/u, '')
    .replace(/^((?:Yeni durum|Durum): )(open|in_progress|closed|archived)$/, (_, label: string, status: string) => label + statusLabels[status]);
}
