/**
 * Owner earnings simulator (Paul, 16 December 2026). Haven's real model: the owner receives 100 % of the nightly price
 * of each room and of the cleaning fee; Haven's service fee is paid by the tenant on top. Indicative only: the page says so.
 */
export const DAYS_PER_MONTH = 30.4;
export type SimulatorInput = { rooms: number; nightlyPrice: number; occupancy: number; cleaningFee: number; averageStayNights: number; classicRentPerRoom: number };
export const SIMULATOR_DEFAULTS: SimulatorInput = { rooms: 3, nightlyPrice: 25, occupancy: 75, cleaningFee: 15, averageStayNights: 7, classicRentPerRoom: 450 };

export function simulateOwnerEarnings(input: SimulatorInput) {
  const rooms = Math.max(1, Math.round(input.rooms));
  const occupancy = Math.min(100, Math.max(0, input.occupancy)) / 100;
  const nightsPerMonth = rooms * DAYS_PER_MONTH * occupancy;
  const lodging = nightsPerMonth * Math.max(0, input.nightlyPrice);
  const stays = input.averageStayNights > 0 ? nightsPerMonth / input.averageStayNights : 0;
  const cleaning = stays * Math.max(0, input.cleaningFee);
  const monthly = Math.round(lodging + cleaning);
  const classic = Math.round(rooms * Math.max(0, input.classicRentPerRoom));
  return {
    monthly, yearly: monthly * 12, lodging: Math.round(lodging), cleaning: Math.round(cleaning),
    nightsPerMonth: Math.round(nightsPerMonth), weeklyPerRoom: Math.round(input.nightlyPrice * 7),
    classic, difference: monthly - classic,
    /** Occupancy at which Haven matches the classic rent (null when even a full calendar does not). */
    breakEvenOccupancy: (() => {
      const perFullMonth = rooms * DAYS_PER_MONTH * (input.nightlyPrice + (input.averageStayNights > 0 ? input.cleaningFee / input.averageStayNights : 0));
      if (!classic || perFullMonth <= 0) return null;
      const share = classic / perFullMonth;
      return share > 1 ? null : Math.ceil(share * 100);
    })(),
  };
}

/**
 * The result shown as a sum (Paul's instructions of 16 December 2026, point 14): nights + cleaning = monthly total.
 * The nights part is the monthly total minus the cleaning, so that the three amounts shown always add up.
 */
export function earningsBreakdown(result: Pick<ReturnType<typeof simulateOwnerEarnings>, 'monthly' | 'cleaning'>) {
  return { nights: result.monthly - result.cleaning, cleaning: result.cleaning, monthly: result.monthly };
}
