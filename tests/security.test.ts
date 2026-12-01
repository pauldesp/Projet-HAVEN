import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../pages/TenantDashboard.tsx', import.meta.url), 'utf8');
const bookingModal = readFileSync(new URL('../components/BookingModal.tsx', import.meta.url), 'utf8');
const sanitizer = readFileSync(new URL('../services/sanitizeHtml.ts', import.meta.url), 'utf8');

test('self-created profiles cannot request privileged roles or approval', () => {
  assert.match(rules, /data\.role == 'TENANT'/);
  assert.match(rules, /data\.status == 'PENDING'/);
  assert.match(rules, /incoming\(\)\.status == existing\(\)\.status/);
});

test('private profiles are readable only by their owner and administrators', () => {
  assert.match(rules, /allow get: if adminReads\(\) \|\| isOwner\(userId\);/);
  assert.match(server, /public-profile', sensitiveApiLimiter, requireAuth/);
  assert.match(rules, /function isPrimaryAdmin\(\)/);
  assert.match(rules, /match \/admin_audit\/\{entryId\}[\s\S]*allow read, write: if false/);
});

test('bookings, availability, inventories and receipts are written by the server only', () => {
  // A client-written booking could set its own price or take dates already booked.
  assert.match(rules, /match \/bookings\/\{bookingId\}[\s\S]*?allow create, update: if adminOperates\(\) && isValidBooking\(incoming\(\)\);/);
  assert.match(rules, /match \/booking_availability\/\{bookingId\}[\s\S]*?allow create, update: if adminOperates\(\) && isValidAvailability\(incoming\(\)\);/);
  assert.match(rules, /match \/inventory\/\{reportId\}[\s\S]*?allow create: if adminOperates\(\) && isValidInventoryReport/);
  assert.match(rules, /match \/documents\/\{documentId\}[\s\S]*?allow create: if adminOperates\(\) && isValidAppDocument/);
});

test('messages stay between the tenant and owner of a booking, listings keep their ratings and review', () => {
  assert.match(rules, /\.hasAll\(\[incoming\(\)\.senderId, incoming\(\)\.receiverId\]\)/);
  assert.match(rules, /incoming\(\)\.get\('rating', 0\) == existing\(\)\.get\('rating', 0\)/);
  assert.match(rules, /incoming\(\)\.status == existing\(\)\.status \|\| incoming\(\)\.status == 'PENDING'/);
  assert.match(rules, /match \/listings\/\{listingId\}[\s\S]*?allow delete: if adminOperates\(\);/);
});

test('stay reviews require a completed booking and cannot be edited or deleted', () => {
  assert.match(server, /\/api\/bookings\/:bookingId\/complete/);
  assert.match(server, /checkOutReportId/);
  assert.match(server, /\/api\/bookings\/:bookingId\/review/);
  assert.match(server, /isStayReviewWindowOpen\(current\.completedAt, current\.endDate\)/);
  assert.match(server, /createAutomaticReviewIfExpired/);
  assert.match(rules, /match \/reviews\/\{reviewId\}[\s\S]*allow create, update, delete: if false/);
});

test('reservation creation is atomic and snapshots owner arrival and departure hours', () => {
  assert.match(server, /app\.post\('\/api\/bookings', sensitiveApiLimiter, requireAuth/);
  assert.match(server, /transaction\.create\(bookingRef, booking\)/);
  assert.match(server, /checkInTime: listing\.checkInTime \|\| '15:00'/);
  assert.match(server, /checkOutTime: listing\.checkOutTime \|\| '11:00'/);
  assert.match(bookingModal, /Arrivée à partir de \{listing\.checkInTime \|\| '15:00'\}/);
  assert.match(bookingModal, /Départ avant \{listing\.checkOutTime \|\| '11:00'\}/);
});

test('housemate preview tolerates stale individual profiles without failing the whole listing', () => {
  assert.match(server, /Skipping unavailable housemate profile/);
  assert.match(server, /profilesById = new Map/);
  assert.match(server, /buildHousematePreviews\(candidates, profilesById, stay\)/);
});

test('publication requires an approved owner dossier', () => {
  assert.match(rules, /function isOwnerVerified\(\)/);
  assert.match(rules, /hasVerificationDocument\('idCard'\)/);
  assert.doesNotMatch(rules, /hasVerificationDocument\('proofOfOwnership'\)/);
  assert.doesNotMatch(rules, /hasVerificationDocument\('proofOfAddress'\)/);
  assert.match(rules, /isOwnerVerified\(\) && isValidListing\(incoming\(\)\)/);
});

test('dossier submission is authenticated and remains pending for human review', () => {
  assert.match(server, /submit-verification", sensitiveApiLimiter, requireAuth/);
  assert.match(server, /await userRef\.update\(\{ status: "PENDING"/);
});

test('uploading an identity document always resets approval for a manual review', () => {
  assert.match(server, /identity-document", sensitiveApiLimiter, requireAuth/);
  assert.match(server, /identityVerified: false,[\s\S]*isVerified: false/);
  assert.match(server, /status: "PENDING"/);
});

test('checkout requires authentication and Stripe webhook verification', () => {
  assert.match(server, /create-checkout-session", sensitiveApiLimiter, requireAuth/);
  assert.match(server, /webhooks\.constructEvent/);
  assert.match(server, /if \(!bookingId \|\| session\.payment_status !== 'paid'\) return/);
});

test('simulation requires a dedicated authenticated action and uses the shared settlement path', () => {
  assert.match(server, /app.post\('\/api\/payments\/:bookingId\/simulate', sensitiveApiLimiter, requireAuth/);
  assert.match(server, /settleBookingPayment/);
  assert.doesNotMatch(server, /completeMockCheckout|Falling back to MOCK/);
});

test('the browser cannot confirm a booking from redirect parameters', () => {
  assert.doesNotMatch(dashboard, /bookingResult === 'success'/);
  assert.doesNotMatch(dashboard, /updateStatus\(bookingId, 'CONFIRMED'\)/);
});

test('rich HTML is sanitized and sensitive endpoints are rate limited', () => {
  assert.match(sanitizer, /DOMPurify\.sanitize/);
  assert.match(server, /confirm-email", sensitiveApiLimiter, requireAuth/);
  assert.match(server, /create-checkout-session", sensitiveApiLimiter, requireAuth/);
});

test('back office access needs the second factor and the right administrator role', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /function isAdmin\(\) \{[\s\S]*?sign_in_second_factor/);
  assert.match(rules, /function adminReads\(\) \{ return adminCan\(\['PRINCIPAL', 'OPERATIONS', 'FINANCES', 'LECTURE'\]\); \}/);
  assert.match(rules, /function adminOperates\(\) \{ return adminCan\(\['PRINCIPAL', 'OPERATIONS'\]\); \}/);
  assert.match(rules, /match \/settings\/\{documentId\}[\s\S]*?allow write: if adminCan\(\['PRINCIPAL', 'CONTENU'\]\);/);
});
