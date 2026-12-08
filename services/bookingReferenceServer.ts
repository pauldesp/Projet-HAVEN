import type { Firestore } from 'firebase-admin/firestore';
import { formatBookingReference } from './bookingReference';

/**
 * Gives a booking its reference, once. A counter per year (collection « counters ») is read and increased in the same
 * transaction as the booking, so two bookings never share a number. Safe to call twice: an existing reference is kept.
 */
export async function assignBookingReference(db: Firestore, bookingId: string): Promise<string | null> {
  const bookingRef = db.collection('bookings').doc(bookingId);
  return db.runTransaction(async transaction => {
    const booking = await transaction.get(bookingRef);
    if (!booking.exists) return null;
    const existing = booking.data()?.reference;
    if (typeof existing === 'string' && existing) return existing;
    const createdAt = String(booking.data()?.createdAt || new Date().toISOString());
    const year = Number(createdAt.slice(0, 4)) || new Date().getFullYear();
    const counterRef = db.collection('counters').doc(`bookings_${year}`);
    const counter = await transaction.get(counterRef);
    const next = (Number(counter.data()?.value) || 0) + 1;
    const reference = formatBookingReference(year, next);
    transaction.set(counterRef, { value: next, updatedAt: new Date().toISOString() }, { merge: true });
    transaction.update(bookingRef, { reference });
    return reference;
  });
}

/** Gives a reference to every booking that has none, oldest first (run once for existing bookings, then harmless). */
export async function assignMissingBookingReferences(db: Firestore): Promise<number> {
  const snapshot = await db.collection('bookings').get();
  const missing = snapshot.docs.filter(doc => !doc.data().reference)
    .sort((a, b) => String(a.data().createdAt || '').localeCompare(String(b.data().createdAt || '')));
  let assigned = 0;
  for (const doc of missing) { if (await assignBookingReference(db, doc.id)) assigned += 1; }
  return assigned;
}
