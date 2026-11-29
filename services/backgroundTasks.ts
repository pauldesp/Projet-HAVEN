/**
 * Background tasks (booking expiry, mail delivery, payouts, installments, reminders) read the database every
 * 30 seconds to a few minutes, even with no visitor. While Haven is developed on a Mac they are paused by
 * default to save database reads; they always run in production.
 *   HAVEN_BACKGROUND_TASKS=on   forces them on (npm run dev:jobs, e.g. to test payments, mails or payouts)
 *   HAVEN_BACKGROUND_TASKS=off  forces them off
 */
export function backgroundTasksEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const setting = env.HAVEN_BACKGROUND_TASKS?.trim().toLowerCase();
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return env.NODE_ENV === 'production';
}
