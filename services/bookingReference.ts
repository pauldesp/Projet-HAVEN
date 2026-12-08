/**
 * Short, readable booking reference (« R-2026-0042 ») for people: support, phone calls, accounting.
 * The internal identifier (b-5e28…) stays random and secret-like: it is what pages and links use, so that nobody can
 * guess another member's booking. The reference only numbers bookings in order and opens nothing by itself.
 */
export const formatBookingReference = (year: number, number: number) => `R-${year}-${String(number).padStart(4, '0')}`;

/** The reference to show; older records without one get a short form of their identifier. */
export function bookingReference(booking: { id?: string; reference?: string } | null | undefined): string {
  if (booking?.reference) return booking.reference;
  const id = booking?.id || '';
  return id ? `#${id.replace(/^b-/, '').slice(0, 6).toUpperCase()}` : '—';
}
