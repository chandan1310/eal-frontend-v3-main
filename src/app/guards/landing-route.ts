/**
 * Where a logged-in user should land: Home for everyone.
 * Approval-level officers (DEO, ADO, Section …) also get Home – it shows their officer dashboard
 * (pending counts per level) with links to Check Demand Raise.
 */
export const CHECK_DEMAND_ROUTE = 'officeapplication';

export function isCheckDemandOnlyUser(): boolean {
  return false;   // Home is open for officers too (was: Check-Demand-only users were sent away from Home)
}

/** Old rule, kept for reference: role whose only menu is Check Demand Raise. */
export function hasOnlyCheckDemandMenu(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem('allowed_routes');
    if (!raw) return false;
    const urls = (JSON.parse(raw) as any[])
      .map(u => String(u || '').trim().replace(/^\/+/, '').toLowerCase())
      .filter(Boolean);
    return urls.length > 0 && urls.every(u => u === CHECK_DEMAND_ROUTE);
  } catch {
    return false;
  }
}

export function landingRoute(): string {
  return '/home';
}
