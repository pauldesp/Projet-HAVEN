/**
 * Recurring search in progress on the home page (Paul's instructions of 16 December 2026, point 21): the city and
 * the periods typed are kept for the browser tab only, so that "Préparer mes séjours" in the recurring guide brings
 * the visitor back to the search with Récurrence selected and nothing to type again. A normal visit of the home page
 * starts empty, as before.
 */
export const HOME_SEARCH_DRAFT_KEY = 'haven-home-search';
/** Router state passed by the guide's link to ask for the recurring search. */
export const HOME_RECURRING_STATE = { homeSearch: 'recurring' } as const;

export type HomeSearchDraft = { location: string; cityCode: string; periods: { start: string; end: string }[] };

const isDate = (value: unknown): value is string => typeof value === 'string' && (value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value));

export function parseHomeSearchDraft(raw: string | null): HomeSearchDraft | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data.location !== 'string' || typeof data.cityCode !== 'string' || !Array.isArray(data.periods)) return null;
    const periods = data.periods.filter((period: { start?: unknown; end?: unknown }) => period && isDate(period.start) && isDate(period.end)).slice(0, 24)
      .map((period: { start: string; end: string }) => ({ start: period.start, end: period.end }));
    return { location: data.location.slice(0, 200), cityCode: data.cityCode.slice(0, 20), periods };
  } catch { return null; }
}

export function readHomeSearchDraft(): HomeSearchDraft | null {
  try { return parseHomeSearchDraft(sessionStorage.getItem(HOME_SEARCH_DRAFT_KEY)); } catch { return null; }
}

export function saveHomeSearchDraft(draft: HomeSearchDraft) {
  try {
    if (!draft.location && draft.periods.every(period => !period.start && !period.end)) sessionStorage.removeItem(HOME_SEARCH_DRAFT_KEY);
    else sessionStorage.setItem(HOME_SEARCH_DRAFT_KEY, JSON.stringify(draft));
  } catch { /* The search still works without storage. */ }
}

export const wantsRecurringSearch = (state: unknown) => Boolean(state && typeof state === 'object' && (state as { homeSearch?: unknown }).homeSearch === 'recurring');
