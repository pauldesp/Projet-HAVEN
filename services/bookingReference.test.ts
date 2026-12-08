import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingReference, formatBookingReference } from './bookingReference';

test('a booking reference is short, yearly and padded', () => {
  assert.equal(formatBookingReference(2026, 42), 'R-2026-0042');
  assert.equal(formatBookingReference(2027, 12345), 'R-2027-12345');
});

test('the stored reference is shown, never the long identifier', () => {
  assert.equal(bookingReference({ id: 'b-5e28627dd0a789989958fe81cb3b1486', reference: 'R-2026-0007' }), 'R-2026-0007');
  assert.equal(bookingReference({ id: 'b-5e28627dd0a789989958fe81cb3b1486' }), '#5E2862');
  assert.equal(bookingReference(null), '—');
});
