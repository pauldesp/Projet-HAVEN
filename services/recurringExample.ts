import { recurringPaymentSchedule } from './recurringPaymentSchedule';
import { installmentDateLabel } from './recurringInstallments';

/**
 * Fictitious example of the recurring guide (Paul's instructions of 16 December 2026, point 20): three stays booked
 * on 2 March, computed with the schedule actually used by the site. The second stay starts less than a month after
 * the booking, so it is charged at once with the first.
 */
export const RECURRING_EXAMPLE_BOOKED_ON = '2027-03-02';
export const RECURRING_EXAMPLE_STAYS = [
  { index: 1, start: '2027-03-10', end: '2027-03-14', amount: 150 },
  { index: 2, start: '2027-03-24', end: '2027-03-28', amount: 150 },
  { index: 3, start: '2027-04-21', end: '2027-04-25', amount: 150 },
];

export function recurringExample() {
  const schedule = recurringPaymentSchedule(RECURRING_EXAMPLE_STAYS, new Date(`${RECURRING_EXAMPLE_BOOKED_ON}T12:00:00Z`));
  const describe = (entry: (typeof schedule.entries)[number]) => ({
    label: `Séjour ${entry.index} (du ${installmentDateLabel(entry.start).replace(/ \d{4}$/, '')} au ${installmentDateLabel(entry.end).replace(/ \d{4}$/, '')})`,
    amount: entry.amount, date: installmentDateLabel(entry.dueDate),
  });
  return {
    bookedOn: installmentDateLabel(RECURRING_EXAMPLE_BOOKED_ON),
    now: schedule.entries.filter(entry => entry.dueNow).map(describe),
    later: schedule.entries.filter(entry => !entry.dueNow).map(describe),
    dueNow: schedule.dueNow, dueLater: schedule.later,
  };
}
