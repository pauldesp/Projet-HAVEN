import test from 'node:test';
import assert from 'node:assert/strict';
import { createGrowth, referralCodeOf } from './growthServer';
import { ownerShare } from './money';
import { parisDateKey } from './stay';
import type { Booking } from '../types';

/**
 * Croissance réorganisée (9 décembre): promo codes (now in Paramètres), referral and credits, cities (now in
 * Statistiques) keep working; prospection and campaigns are gone from the module.
 */
function memoryDb() {
  const data = new Map<string, Record<string, any>>();
  let counter = 0;
  // Firestore sentinels used by the module: increment and arrayUnion.
  const resolve = (previous: any, value: any): any => {
    if (value && typeof value === 'object' && 'operand' in value) return (Number(previous) || 0) + Number(value.operand);
    if (value && typeof value === 'object' && 'elements' in value) return [...(Array.isArray(previous) ? previous : []), ...value.elements];
    return value;
  };
  const write = (path: string, value: any, merge: boolean) => {
    const next: Record<string, any> = merge ? structuredClone(data.get(path) || {}) : {};
    for (const [key, raw] of Object.entries(value)) {
      const parts = key.split('.');
      let target = next;
      for (const part of parts.slice(0, -1)) target = (target[part] ||= {});
      target[parts[parts.length - 1]] = resolve(target[parts[parts.length - 1]], raw);
    }
    data.set(path, next);
  };
  const snap = (path: string) => { const value = data.get(path); return { exists: value !== undefined, id: path.split('/').pop()!, ref: ref(path), data: () => value && structuredClone(value) }; };
  const ref = (path: string): any => ({
    path, id: path.split('/').pop(),
    get: async () => snap(path),
    set: async (value: any, options?: { merge?: boolean }) => write(path, value, Boolean(options?.merge)),
    create: async (value: any) => { if (data.has(path)) throw new Error('exists'); write(path, value, false); },
    update: async (value: any) => { if (!data.has(path)) throw new Error('missing'); write(path, value, true); },
  });
  const query = (name: string, filters: [string, unknown][]): any => ({
    where: (field: string, _op: string, value: unknown) => query(name, [...filters, [field, value]]),
    limit: () => query(name, filters),
    get: async () => { const docs = [...data.keys()].filter(key => key.startsWith(`${name}/`) && filters.every(([field, value]) => data.get(key)![field] === value)).map(snap); return { docs, empty: !docs.length, size: docs.length }; },
  });
  const collection = (name: string): any => ({ doc: (id?: string) => ref(`${name}/${id || `auto${++counter}`}`), ...query(name, []) });
  const db: any = {
    collection,
    runTransaction: async (fn: (transaction: any) => Promise<unknown>) => {
      const writes: (() => Promise<void>)[] = [];
      const result = await fn({
        get: (target: any) => target.get(),
        set: (target: any, value: any, options?: any) => { writes.push(() => target.set(value, options)); },
        update: (target: any, value: any) => { writes.push(() => target.update(value)); },
      });
      for (const item of writes) await item();
      return result;
    },
  };
  return { db, data };
}

const admin = { uid: 'paul', name: 'Paul' };
const today = parisDateKey();
const later = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
function setup() {
  const { db, data } = memoryDb();
  let mails = 0;
  const growth = createGrowth({ db, notifyMail: () => { mails += 1; }, appOrigin: () => 'https://haven.test' });
  return { growth, data, db, mails: () => mails };
}
const outbox = (data: Map<string, any>) => [...data.entries()].filter(([key]) => key.startsWith('reservation_mail_outbox/')).map(([, value]) => value);
/** A booking as the server stores it after `quote` (fee lowered by the discount, owner share untouched). */
function paidBooking(id: string, tenantId: string, discount: Booking['discount'], feeCents = 1500): Booking {
  const platformFee = (feeCents - (discount?.totalCents || 0)) / 100;
  return { id, listingId: 'l1', roomId: 'r1', tenantId, ownerId: 'o1', startDate: later, endDate: later, status: 'CONFIRMED', paymentStatus: 'PAID', basePrice: 100, cleaningFee: 15, platformFee, totalPrice: 115 + platformFee, createdAt: new Date().toISOString(), discount } as Booking;
}

test('promo code: create, modify (uses kept), check, apply on Haven fee only, count the use once per member', async () => {
  const { growth, data, db } = setup();
  await growth.savePromo(admin, { code: 'bienvenue', kind: 'PERCENT', value: 20, startsAt: today, endsAt: later, maxUses: '', note: 'Salon' });
  data.get('promo_codes/BIENVENUE')!.uses = 3; // earlier history
  const list = await growth.savePromo(admin, { code: 'BIENVENUE', kind: 'AMOUNT', value: 500, startsAt: today, endsAt: later, maxUses: 10, active: true, note: 'Salon' });
  assert.deepEqual([list[0].kind, list[0].value, list[0].uses, list[0].maxUses, list[0].active], ['AMOUNT', 500, 3, 10, true]);
  assert.equal((await growth.check('lea', 'BIENVENUE')).ok, true);

  const discount = await db.runTransaction((transaction: any) => growth.quote(transaction, 'lea', 'BIENVENUE', 1500));
  assert.deepEqual([discount.promoCents, discount.totalCents, discount.code], [500, 500, 'BIENVENUE']);
  const booking = paidBooking('b1', 'lea', discount);
  assert.equal(booking.platformFee, 10);
  assert.equal(ownerShare(booking), 115, 'the owner share (lodging + cleaning) never changes');

  data.set('bookings/b1', structuredClone(booking));
  await growth.onPaid('b1');
  await growth.onPaid('b1'); // a second notification of the same payment counts nothing more
  assert.equal(data.get('promo_codes/BIENVENUE')!.uses, 4);
  assert.ok(data.has('promo_redemptions/BIENVENUE_lea'));
  assert.equal((await growth.check('lea', 'BIENVENUE')).ok, false, 'one use per member');

  await growth.savePromo(admin, { code: 'BIENVENUE', kind: 'AMOUNT', value: 500, startsAt: today, endsAt: later, maxUses: 10, active: false });
  assert.equal((await growth.check('hugo', 'BIENVENUE')).ok, false, 'a deactivated code is refused');
});

test('referral: the code is created for the member, both get the credit after the first paid stay, with their e-mails', async () => {
  const { growth, data, db, mails } = setup();
  const { code } = await growth.myReferral('camille');
  assert.equal(code, referralCodeOf('camille'));
  assert.equal((await growth.check('camille', code)).ok, false, 'not one\'s own code');
  assert.equal((await growth.check('ines', code)).ok, true);
  const discount = await db.runTransaction((transaction: any) => growth.quote(transaction, 'ines', code, 1500));
  assert.equal(discount.referralSponsorId, 'camille');
  data.set('bookings/b2', structuredClone(paidBooking('b2', 'ines', discount)));
  await growth.onPaid('b2');
  const sponsor = data.get('member_credits/camille')!, tenant = data.get('member_credits/ines')!;
  assert.ok(sponsor.balanceCents > 0 && sponsor.balanceCents === tenant.balanceCents);
  assert.ok(data.has('referrals/ines'));
  assert.equal(outbox(data).filter(item => item.kind === 'MEMBER_NOTICE').length, 2);
  assert.ok(mails() >= 1);
  assert.equal((await growth.myReferral('camille')).referred, 1);
});

test('credit: used on Haven fee only, then taken off the balance', async () => {
  const { growth, data, db } = setup();
  data.set('member_credits/hugo', { balanceCents: 2000, history: [] });
  const discount = await db.runTransaction((transaction: any) => growth.quote(transaction, 'hugo', '', 1500));
  assert.deepEqual([discount.creditCents, discount.totalCents], [1500, 1500], 'never more than Haven\'s fee');
  const booking = paidBooking('b3', 'hugo', discount);
  assert.equal(ownerShare(booking), 115);
  data.set('bookings/b3', structuredClone(booking));
  await growth.onPaid('b3');
  assert.equal(data.get('member_credits/hugo')!.balanceCents, 500);
});

test('cities: list, close (waiting list, homes kept online) and open again, each change in the journal', async () => {
  const { growth, data } = setup();
  data.set('listings/l1', { id: 'l1', city: 'Lyon', status: 'APPROVED', rooms: [{ id: 'r1' }, { id: 'r2' }] });
  data.set('waitlist/w1', { city: 'Nantes', email: 'x@example.com' });
  let cities = await growth.setCity(admin, 'Lyon', false);
  assert.deepEqual(cities.find(city => city.name === 'Lyon'), { slug: 'lyon', name: 'Lyon', open: false, homes: 1, rooms: 2, waiting: 0, emptySearches: 0 });
  assert.equal((await growth.cityStatus('lyon')).open, false);
  assert.equal(data.get('listings/l1')!.status, 'APPROVED', 'closing a city never withdraws its listings');
  cities = await growth.setCity(admin, 'Lyon', true);
  assert.equal((await growth.cityStatus('Lyon')).open, true);
  assert.equal(cities.find(city => city.name === 'Nantes')?.waiting, 1);
  assert.deepEqual([...data.values()].filter(item => item.category === 'GROWTH').map(item => item.action), ['CITY_CLOSED', 'CITY_OPENED']);
});

test('prospection and campaigns are gone from the module; marketing choices still work', async () => {
  const { growth, data } = setup();
  for (const removed of ['prospects', 'saveProspect', 'importPartnerContacts', 'campaignPreview', 'sendCampaign', 'campaigns']) assert.equal((growth as Record<string, unknown>)[removed], undefined, removed);
  await growth.setConsent('lea', false);
  assert.equal(data.get('users/lea')!.marketingConsent.granted, false);
});
