import test from 'node:test';
import assert from 'node:assert/strict';
import type { Booking, Listing } from '../types';
import { activeRooms, booked, cityRows, filterBookings, groupNights, occupancyRate, roomNights, statsHeading, statsPeriods, stayStats, tenantStats, upcomingWeeks, whereToAct } from './statsOverview';

const listing = (over: Partial<Listing> = {}): Listing => ({ id: 'l1', title: 'Coloc', city: 'Lyon', status: 'APPROVED', reviewedAt: '2026-01-01T10:00:00Z', rooms: [{ id: 'r1', name: 'Chambre 1' }, { id: 'r2', name: 'Chambre 2' }], ...over } as unknown as Listing);
const stay = (over: Partial<Booking>): Booking => ({ id: Math.random().toString(36).slice(2), listingId: 'l1', roomId: 'r1', tenantId: 't1', ownerId: 'o1', status: 'CONFIRMED', paymentStatus: 'PAID', paymentProvider: 'STRIPE',
  startDate: '2026-12-01', endDate: '2026-12-05', createdAt: '2026-11-20T10:00:00Z', paidAt: '2026-11-20T10:00:00Z', basePrice: 100, platformFee: 15, cleaningFee: 10, totalPrice: 125, ...over } as Booking);
const december = { from: '2026-12-01', to: '2026-12-11' }; // 10 days

test('periods: quarter and rolling windows include today', () => {
  const periods = statsPeriods('2026-12-09');
  assert.deepEqual(periods.QUARTER.period, { from: '2026-10-01', to: '2027-01-01' });
  assert.deepEqual(periods.D7.period, { from: '2026-12-03', to: '2026-12-10' });
});

test('occupancy: booked ÷ open, blocked nights out, pending apart, no capacity → unavailable', () => {
  const home = listing({ rooms: [{ id: 'r1', name: 'A', blockedDates: ['2026-12-08', '2026-12-09'] }, { id: 'r2', name: 'B' }] as never });
  const grid = roomNights({ listings: [home], period: december, bookings: [stay({}), stay({ roomId: 'r2', status: 'PENDING', paymentStatus: 'PENDING', startDate: '2026-12-01', endDate: '2026-12-03' }), stay({ roomId: 'r2', status: 'CANCELLED', startDate: '2026-12-05', endDate: '2026-12-09' })] });
  assert.equal(grid.total.open, 18); // 20 room-nights − 2 blocked
  assert.equal(booked(grid.total), 4);
  assert.equal(grid.total.pending, 2);
  assert.equal(occupancyRate(grid.total), 22.2);
  assert.equal(occupancyRate(roomNights({ listings: [], bookings: [], period: december }).total), null);
});

test('occupancy: nights before the last validation are not open, unless booked; withdrawn listings stay outside', () => {
  const recent = listing({ reviewedAt: '2026-12-06T09:00:00Z', rooms: [{ id: 'r1', name: 'A' }] as never });
  const grid = roomNights({ listings: [recent, listing({ id: 'gone', status: 'ARCHIVED' })], period: december, bookings: [stay({ startDate: '2026-12-02', endDate: '2026-12-04' }), stay({ listingId: 'gone' })] });
  assert.equal(grid.total.open, 2 + 5); // 2 booked nights before validation + 6→10 December
  assert.equal(grid.outside, 4);
});

test('a series stay held for a later charge counts as booked; a cancelled one does not', () => {
  const grid = roomNights({ listings: [listing()], period: december, bookings: [stay({ paymentStatus: 'PENDING', seriesId: 's', seriesScheduled: true, startDate: '2026-12-06', endDate: '2026-12-08' })] });
  assert.equal(grid.total.scheduled, 2);
});

test('weeks start on Monday and keep their own rate', () => {
  const grid = roomNights({ listings: [listing()], period: december, bookings: [stay({})] });
  const weeks = groupNights(grid.byDay, 'WEEK');
  assert.deepEqual(weeks.map(week => week.key), ['2026-11-30', '2026-12-07']);
  assert.equal(weeks[0].paid, 4);
});

test('active rooms: a room fully blocked for the next 30 days is not active; a listing waiting for Stripe is not online', () => {
  const blocked = Array.from({ length: 30 }, (_, index) => new Date(Date.UTC(2026, 11, 9 + index)).toISOString().slice(0, 10));
  const result = activeRooms([listing({ rooms: [{ id: 'r1', name: 'A', blockedDates: blocked }, { id: 'r2', name: 'B' }] as never }), listing({ id: 'l2', awaitingPayouts: true })], [], '2026-12-09');
  assert.deepEqual([result.rooms, result.listings, result.onlineListings], [1, 1, 1]);
});

test('stays: started vs confirmed, durations, recurrence and a scoped cancellation rate', () => {
  const bookings = [
    stay({ startDate: '2026-12-02', endDate: '2026-12-09', seriesId: 'S', paidAt: '2026-11-01T00:00:00Z' }),
    stay({ startDate: '2026-12-03', endDate: '2026-12-23', tenantId: 't2', paidAt: '2026-12-02T00:00:00Z' }),
    stay({ startDate: '2026-12-04', endDate: '2026-12-08', tenantId: 't3', status: 'CANCELLED', paidAt: '2026-12-01T00:00:00Z', cancellation: { cancelledAt: '2026-12-02T00:00:00Z' } as never }),
    stay({ startDate: '2027-01-10', endDate: '2027-01-17', seriesId: 'S', paymentStatus: 'PENDING', paidAt: undefined, seriesScheduled: true }),
  ];
  const result = stayStats({ bookings, period: december });
  assert.equal(result.started, 2);
  assert.equal(result.confirmed, 2); // paid in December, cancelled one included
  assert.deepEqual(result.nights.buckets.map(bucket => bucket.count), [1, 0, 1, 0]);
  assert.deepEqual([result.recurring.stays, result.recurring.series, result.recurring.seriesStays], [1, 1, 2]);
  assert.deepEqual([result.cancellation.population, result.cancellation.cancelled, result.cancellation.rate], [3, 1, 33.3]);
});

test('tenants: new tenants and a return rate that ignores recent customers', () => {
  const bookings = [
    stay({ tenantId: 'old', startDate: '2026-03-01', endDate: '2026-03-08' }), stay({ tenantId: 'old', startDate: '2026-04-01', endDate: '2026-04-05' }),
    stay({ tenantId: 'gone', startDate: '2026-02-01', endDate: '2026-02-08' }),
    stay({ tenantId: 'new', startDate: '2026-12-02', endDate: '2026-12-06' }),
  ];
  const result = tenantStats({ bookings, period: december, today: '2026-12-09' });
  assert.equal(result.newTenants, 1);
  assert.deepEqual([result.returnRate.cohort, result.returnRate.returned, result.returnRate.rate, result.returnRate.enough], [2, 1, 50, false]);
});

test('test bookings are excluded by default, and a city filter keeps only its listings', () => {
  const homes = [listing(), listing({ id: 'l2', city: 'Bordeaux' })];
  const bookings = [stay({}), stay({ paymentIsTest: true }), stay({ listingId: 'l2' })];
  assert.equal(filterBookings(bookings, homes, { includeTests: false }).length, 2);
  assert.equal(filterBookings(bookings, homes, { includeTests: true, city: 'lyon' }).length, 2);
});

test('cities: searches and waiting list unavailable are not zero; where to act needs enough searches', () => {
  const homes = [listing({ rooms: [{ id: 'r1', name: 'A' }] as never })];
  const grid = roomNights({ listings: homes, bookings: [], period: december });
  const active = activeRooms(homes, [], '2026-12-09');
  const rows = cityRows({ grid, active, bookings: [], listings: homes, period: december, searches: null, demand: null });
  assert.deepEqual([rows[0].searches, rows[0].waiting], [null, null]);
  const many = cityRows({ grid, active, bookings: [], listings: homes, period: december, searches: { Lyon: 12, Nantes: 4 }, demand: [] });
  const facts = whereToAct({ cities: many, rows60: [], upcoming60: new Map(), arrivals7: 0, searchPeriodLabel: 'en décembre' });
  assert.deepEqual(facts.map(fact => fact.city), ['Lyon']);
});

test('upcoming weeks keep paid, planned and waiting nights apart', () => {
  const weeks = upcomingWeeks({ listings: [listing()], today: '2026-12-09', weeks: 2, bookings: [stay({ startDate: '2026-12-10', endDate: '2026-12-12' }), stay({ roomId: 'r2', status: 'PENDING', paymentStatus: 'PENDING', startDate: '2026-12-10', endDate: '2026-12-11' })] });
  assert.deepEqual([weeks[0].open, weeks[0].paid, weeks[0].pending, weeks[0].rate], [14, 2, 1, 14.3]);
});

test('export heading states period, scope and test data', () => {
  assert.deepEqual(statsHeading('Villes', december, 'Lyon', true, new Date('2026-12-09T10:00:00Z')).slice(1), ['Période : du 2026-12-01 au 2026-12-10 inclus', 'Périmètre : Lyon', 'Généré le 2026-12-09 10:00 (UTC)', 'Données de test incluses']);
});
