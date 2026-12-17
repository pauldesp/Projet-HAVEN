import test from 'node:test';
import assert from 'node:assert/strict';
import { createSponsorship, introducerCodeOf } from './sponsorshipServer';
import { referralCodeOf } from './growthServer';
import { parisDateKey } from './stay';
import type { Booking } from '../types';

// Referral of tenants and introducers of owners (Paul, 17 December 2026), on an in-memory database.
function memoryDb() {
  const data = new Map<string, Record<string, any>>();
  let counter = 0;
  const resolve = (previous: any, value: any): any => {
    if (value && typeof value === 'object' && 'operand' in value) return (Number(previous) || 0) + Number(value.operand);
    if (value && typeof value === 'object' && 'elements' in value) return [...(Array.isArray(previous) ? previous : []), ...value.elements];
    if (value && typeof value === 'object' && value.constructor?.name === 'DeleteTransform') return undefined;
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
    create: async (value: any) => { if (data.has(path)) throw Object.assign(new Error('exists'), { code: 6 }); write(path, value, false); },
    update: async (value: any) => { if (!data.has(path)) throw new Error('missing'); write(path, value, true); },
  });
  const query = (name: string, filters: [string, string, unknown][]): any => ({
    where: (field: string, op: string, value: unknown) => query(name, [...filters, [field, op, value]]),
    limit: () => query(name, filters),
    get: async () => {
      const docs = [...data.keys()].filter(key => key.split('/').length === 2 && key.startsWith(`${name}/`) && filters.every(([field, op, value]) => {
        const actual = data.get(key)![field];
        return op === '>=' ? actual >= (value as string) : op === '<=' ? actual <= (value as string) : actual === value;
      })).map(snap);
      return { docs, empty: !docs.length, size: docs.length };
    },
  });
  const collection = (name: string): any => ({ doc: (id?: string) => ref(`${name}/${id || `auto${++counter}`}`), ...query(name, []) });
  const db: any = {
    collection,
    batch: () => { const writes: (() => Promise<void>)[] = []; return { update: (target: any, value: any) => writes.push(() => target.update(value)), commit: async () => { for (const item of writes) await item(); } }; },
    runTransaction: async (fn: (transaction: any) => Promise<unknown>) => {
      const writes: (() => Promise<void>)[] = [];
      const result = await fn({
        get: (target: any) => target.get(),
        set: (target: any, value: any, options?: any) => { writes.push(() => target.set(value, options)); },
        update: (target: any, value: any) => { writes.push(() => target.update(value)); },
        create: (target: any, value: any) => { writes.push(() => target.create(value)); },
      });
      for (const item of writes) await item();
      return result;
    },
  };
  return { db, data };
}

const admin = { uid: 'paul', name: 'Paul' };
const today = parisDateKey();
const inAYear = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
function setup() {
  const { db, data } = memoryDb();
  let mails = 0;
  const sponsorship = createSponsorship({ db, notifyMail: () => { mails += 1; }, appOrigin: () => 'https://haven.test' });
  // Accounts created just now, except « veteran », created a month ago.
  const now = new Date().toISOString(), monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  data.set('users/sponsor', { firstName: 'Alice', lastName: 'Martin', email: 'alice@example.com', createdAt: now });
  data.set('users/filleul', { firstName: 'Bruno', lastName: 'Petit', email: 'bruno@example.com', createdAt: now });
  data.set('users/owner', { firstName: 'Claire', lastName: 'Roux', email: 'claire@example.com', createdAt: now });
  data.set('users/introducer', { firstName: 'David', lastName: 'Noir', email: 'david@example.com', createdAt: now });
  data.set('users/veteran', { firstName: 'Eva', lastName: 'Blanc', email: 'eva@example.com', createdAt: monthAgo });
  for (const id of ['other', 'newcomer']) data.set(`users/${id}`, { firstName: id, createdAt: now });
  return { sponsorship, data, db, mails: () => mails };
}
const quoteFor = (db: any, sponsorship: ReturnType<typeof createSponsorship>, uid: string, code: string, feeCents: number) =>
  db.runTransaction((transaction: any) => sponsorship.quote(transaction, uid, code, feeCents));
function store(data: Map<string, any>, id: string, extra: Partial<Booking>) {
  data.set(`bookings/${id}`, { id, listingId: 'l1', listingTitle: 'Coloc', roomId: 'r1', tenantId: 'filleul', ownerId: 'owner', startDate: today, endDate: today, status: 'CONFIRMED', paymentStatus: 'PAID', basePrice: 100, cleaningFee: 15, platformFee: 15, totalPrice: 130, createdAt: new Date().toISOString(), paidAt: new Date().toISOString(), ...extra });
}

test('parrainage : réduction du filleul à la réservation, récompense du parrain seulement après l’arrivée, une seule fois', async () => {
  const { sponsorship, data, db, mails } = setup();
  await sponsorship.saveCampaign(admin, { name: 'Rentrée', startsAt: today, endsAt: inAYear, tenant: { kind: 'PERCENT', value: 30 }, sponsor: { kind: 'AMOUNT', value: 2500 } });
  const { referral } = await sponsorship.ensureCodes('sponsor');
  assert.equal(referral, referralCodeOf('sponsor'));
  await assert.rejects(sponsorship.attachCode('sponsor', referral), /propre code/);
  await sponsorship.attachCode('filleul', referral);
  await assert.rejects(sponsorship.attachCode('filleul', referral), /déjà enregistré/);
  // Someone who already had an account is not a new customer.
  await assert.rejects(sponsorship.attachCode('veteran', referral), /création du compte/);
  // A campaign changed afterwards does not change what the filleul was promised.
  await sponsorship.saveCampaign(admin, { name: 'Plus tard', startsAt: today, endsAt: inAYear, tenant: { kind: 'AMOUNT', value: 100 }, sponsor: { kind: 'AMOUNT', value: 100 } });
  const check = await sponsorship.check('filleul', '') as { referral?: boolean; kind?: string; value?: number };
  assert.equal(check.referral, true);
  assert.deepEqual([check.kind, check.value], ['PERCENT', 30]);
  const quote = await quoteFor(db, sponsorship, 'filleul', '', 2000);
  assert.deepEqual([quote.referralSponsorId, quote.referralCents, quote.promoCents, quote.totalCents], ['sponsor', 600, 0, 600]);

  store(data, 'b1', { platformFee: 14, discount: quote });
  await sponsorship.onPaid('b1');
  assert.equal(data.get('referral_links/filleul').bookingId, 'b1');
  assert.equal([...data.keys()].filter(key => key.startsWith('member_rewards/')).length, 0, 'rien au paiement');
  await sponsorship.onArrival('b1');
  assert.equal([...data.keys()].filter(key => key.startsWith('member_rewards/')).length, 0, 'rien sans état des lieux d’entrée');
  data.get('bookings/b1').checkInReportId = 'in1';
  await sponsorship.onArrival('b1');
  await sponsorship.onArrival('b1');
  const rewards = [...data.entries()].filter(([key]) => key.startsWith('member_rewards/')).map(([, value]) => value);
  assert.equal(rewards.length, 1);
  assert.deepEqual([rewards[0].uid, rewards[0].kind, rewards[0].remainingCents], ['sponsor', 'AMOUNT', 2500]);
  assert.ok(rewards[0].expiresAt > new Date(Date.now() + 360 * 86_400_000).toISOString(), 'valable 12 mois');
  assert.equal(mails(), 1);

  // The sponsor's next booking uses the reward, and only what is used is taken.
  const next = await quoteFor(db, sponsorship, 'sponsor', '', 1500);
  assert.equal(next.totalCents, 1500);
  store(data, 'b2', { tenantId: 'sponsor', platformFee: 0, discount: next });
  await sponsorship.onPaid('b2');
  const left = [...data.entries()].find(([key]) => key.startsWith('member_rewards/'))![1];
  assert.equal(left.remainingCents, 1000);
  assert.equal(left.usedAt, undefined);
});

test('un seul code : un code promo remplace la réduction de parrainage ; pas de parrainage après un premier séjour', async () => {
  const { sponsorship, data, db } = setup();
  const { referral } = await sponsorship.ensureCodes('sponsor');
  await sponsorship.attachCode('filleul', referral);
  data.set('promo_codes/NOEL', { code: 'NOEL', kind: 'AMOUNT', value: 500, startsAt: today, endsAt: inAYear, maxUses: null, uses: 0, active: true });
  const quote = await quoteFor(db, sponsorship, 'filleul', 'NOEL', 2000);
  assert.deepEqual([quote.code, quote.promoCents, quote.referralSponsorId, quote.totalCents], ['NOEL', 500, undefined, 500]);
  store(data, 'paid', { tenantId: 'other' });
  await assert.rejects(sponsorship.attachCode('other', referral), /création du compte/);
  // A referral code typed at booking is never accepted: only the one recorded at sign-up.
  const typed = await quoteFor(db, sponsorship, 'veteran', referral, 2000);
  assert.deepEqual([typed.referralSponsorId, typed.totalCents], [undefined, 0]);
  assert.match((await sponsorship.check('veteran', referral)).message, /création du compte/);
  await sponsorship.setCodeBlocked(admin, referral, true);
  await assert.rejects(sponsorship.attachCode('newcomer', referral), /pas valable/);
  assert.match((await sponsorship.check('filleul', 'APPORT-ABCDEF')).message, /propriétaires/);
});

test('apporteur : part des frais gardés après l’arrivée, pendant la durée figée au rattachement, puis relevé payé', async () => {
  const { sponsorship, data } = setup();
  await sponsorship.saveTerms(admin, { ratePercent: 20, durationMonths: 6, effectiveFrom: today });
  const { introducer } = await sponsorship.ensureCodes('introducer');
  assert.equal(introducer, introducerCodeOf('introducer'));
  await assert.rejects(sponsorship.attachCode('introducer', introducer), /propre code/);
  await sponsorship.attachCode('owner', introducer);
  // Terms changed later: the owner keeps 20 % for 6 months.
  await sponsorship.saveTerms(admin, { ratePercent: 5, durationMonths: 1, effectiveFrom: today });
  assert.deepEqual([data.get('introducer_links/owner').ratePercent, data.get('introducer_links/owner').durationMonths], [20, 6]);

  store(data, 's1', { tenantId: 'filleul', platformFee: 30, checkInReportId: 'in', havenRefunds: [{ id: 'r', amountCents: 1000, reason: '', at: '', adminId: '', adminName: '', status: 'COMPLETED' }] });
  await sponsorship.onArrival('s1');
  const earning = data.get('introducer_earnings/s1');
  assert.deepEqual([earning.introducerId, earning.keptFeeCents, earning.cents, earning.status], ['introducer', 2000, 400, 'DUE']);
  assert.ok(data.get('introducer_links/owner').endsAt);
  // A stay the introducer books themself earns nothing; a stay paid after the window neither.
  store(data, 's2', { tenantId: 'introducer', checkInReportId: 'in' });
  await sponsorship.onArrival('s2');
  assert.equal(data.get('introducer_earnings/s2'), undefined);
  store(data, 's3', { checkInReportId: 'in', paidAt: new Date(Date.now() + 200 * 86_400_000).toISOString() });
  await sponsorship.onArrival('s3');
  assert.equal(data.get('introducer_earnings/s3'), undefined);

  const mine = await sponsorship.mine('introducer');
  assert.equal(mine.introducer.dueCents, 400);
  assert.equal(mine.introducer.payoutNeeded, true);
  assert.equal(mine.introducer.owners[0].name, 'Claire');
  await assert.rejects(sponsorship.savePayoutDetails('introducer', { status: 'PARTICULIER', holder: 'David Noir', iban: 'FR76 0000' }), /IBAN/);
  await assert.rejects(sponsorship.savePayoutDetails('introducer', { status: 'PROFESSIONNEL', holder: 'David Noir', iban: 'FR76 3000 6000 0112 3456 7890 189', siret: '123' }), /SIRET/);
  const saved = await sponsorship.savePayoutDetails('introducer', { status: 'PARTICULIER', holder: 'David Noir', iban: 'FR76 3000 6000 0112 3456 7890 189' });
  assert.equal(saved.iban, 'FR76 •••• 0189');

  const overview = await sponsorship.overview();
  assert.equal(overview.statements.length, 1);
  assert.equal(overview.statements[0].payable, false, 'sous le seuil de 50 €');
  await sponsorship.markStatementPaid(admin, 'introducer', earning.month);
  assert.equal(data.get('introducer_earnings/s1').status, 'PAID');
  await assert.rejects(sponsorship.markStatementPaid(admin, 'introducer', earning.month), /Rien à payer/);
});

test('code apporteur seulement pour un nouveau compte sans annonce ; rattachement manuel par l’admin', async () => {
  const { sponsorship, data } = setup();
  const { introducer } = await sponsorship.ensureCodes('introducer');
  store(data, 'old', { ownerId: 'owner' });
  await assert.rejects(sponsorship.attachCode('owner', introducer), /création du compte/);
  data.set('listings/l9', { ownerId: 'newcomer' });
  await assert.rejects(sponsorship.attachCode('newcomer', introducer), /création du compte/, 'propriétaire ayant déjà une annonce');
  await assert.rejects(sponsorship.attachCode('veteran', introducer), /création du compte/);
  await sponsorship.adminAttachOwner(admin, 'claire@example.com', introducer);
  assert.equal(data.get('introducer_links/owner').source, 'ADMIN');
  await assert.rejects(sponsorship.adminAttachOwner(admin, 'david@example.com', introducer), /lui-même/);
});
