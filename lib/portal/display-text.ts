/** The seed marker identifies rows for reconciliation. Only strip it for display. */
export function displayPortalText(value: string | null | undefined) {
  return (value ?? '').replace(/^\[PORTAL_DEMO_V2\]\s*/u, '');
}
