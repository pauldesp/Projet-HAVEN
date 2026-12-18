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
    delete: async () => { data.delete(path); },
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
  assert.equal(data.get('referral_links/filleul').usedBookingId, 'b1');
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

  // The sponsor's 25 € waits for a booking whose Haven fee covers it (15 € is not enough), then is used whole.
  assert.equal((await quoteFor(db, sponsorship, 'sponsor', '', 1500)).totalCents, 0);
  const next = await quoteFor(db, sponsorship, 'sponsor', '', 3000);
  assert.equal(next.totalCents, 2500);
  store(data, 'b2', { tenantId: 'sponsor', platformFee: 5, discount: next });
  await sponsorship.onPaid('b2');
  const used = [...data.entries()].find(([key]) => key.startsWith('member_rewards/'))![1];
  assert.equal(used.remainingCents, 0);
  assert.ok(used.usedAt);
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
  // Asking to be paid: bank details first, then one request at a time.
  await assert.rejects(sponsorship.requestPayout('owner'), /pas encore de gains/);
  await assert.rejects(sponsorship.requestPayout('introducer'), /coordonnées bancaires/);
  await assert.rejects(sponsorship.savePayoutDetails('introducer', { status: 'PARTICULIER', holder: 'David Noir', iban: 'FR76 0000' }), /IBAN/);
  await assert.rejects(sponsorship.savePayoutDetails('introducer', { status: 'PROFESSIONNEL', holder: 'David Noir', iban: 'FR76 3000 6000 0112 3456 7890 189', siret: '123' }), /SIRET/);
  const saved = await sponsorship.savePayoutDetails('introducer', { status: 'PARTICULIER', holder: 'David Noir', iban: 'FR76 3000 6000 0112 3456 7890 189' });
  assert.equal(saved.iban, 'FR76 •••• 0189');

  const request = await sponsorship.requestPayout('introducer');
  assert.equal(request.amountCents, 400);
  await assert.rejects(sponsorship.requestPayout('introducer'), /déjà en cours/);
  assert.equal((await sponsorship.mine('introducer')).introducer.payoutRequest?.amountCents, 400);
  const overview = await sponsorship.overview();
  assert.deepEqual(overview.payoutRequests.map(item => [item.introducer.name, item.amountCents, item.hasPayout]), [['David Noir', 400, true]]);
  assert.equal(overview.statements.length, 1);
  assert.equal(overview.statements[0].cents, 400, 'aucun montant minimum');
  await assert.rejects(sponsorship.markStatementPaid(admin, 'introducer', earning.month, '2999-01-01'), /Date du virement/);
  await sponsorship.markStatementPaid(admin, 'introducer', earning.month, today, 'VIR-2027-001');
  assert.deepEqual([data.get('introducer_earnings/s1').status, data.get('introducer_earnings/s1').paidOn, data.get('introducer_earnings/s1').paidReference], ['PAID', today, 'VIR-2027-001']);
  assert.equal(data.get('introducer_payout_requests/introducer').status, 'PAID', 'la demande est close une fois tout payé');
  assert.equal((await sponsorship.mine('introducer')).introducer.payoutRequest, null);
  const after = await sponsorship.overview();
  assert.deepEqual(after.payments.map(item => [item.cents, item.paidOn, item.reference, item.introducer.name]), [[400, today, 'VIR-2027-001', 'David Noir']]);
  assert.deepEqual((await sponsorship.mine('introducer')).introducer.payments, [{ month: earning.month, cents: 400, paidOn: today }]);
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

test('campagnes et versions supprimables ; ce qui est déjà enregistré pour un filleul ou un propriétaire ne change pas', async () => {
  const { sponsorship, data } = setup();
  await sponsorship.saveCampaign(admin, { name: 'Rentrée', startsAt: today, endsAt: inAYear, tenant: { kind: 'AMOUNT', value: 3000 }, sponsor: { kind: 'AMOUNT', value: 3000 } });
  const { referral, introducer } = await sponsorship.ensureCodes('sponsor');
  await sponsorship.attachCode('filleul', referral);
  await sponsorship.saveTerms(admin, { ratePercent: 20, durationMonths: 6, effectiveFrom: today });
  await sponsorship.attachCode('owner', introducer);
  const overview = await sponsorship.overview();
  const campaignId = overview.campaigns[0].id, termsId = overview.terms[0].id;
  assert.equal(overview.campaignStates[campaignId], 'CURRENT');
  assert.equal(overview.termsStates[termsId], 'CURRENT');
  await sponsorship.deleteCampaign(admin, campaignId);
  await sponsorship.deleteTerms(admin, termsId);
  const after = await sponsorship.overview();
  assert.equal(after.campaigns.length, 0);
  assert.equal(after.current.id, 'default');
  assert.equal(after.currentTerms.ratePercent, 10);
  assert.deepEqual(data.get('referral_links/filleul').tenant, { kind: 'AMOUNT', value: 3000 });
  assert.equal(data.get('introducer_links/owner').ratePercent, 20);
  await assert.rejects(sponsorship.deleteCampaign(admin, campaignId), /introuvable/);
});

test('campagne sans date de fin : en vigueur sans limite, remplacée par une campagne plus récente, arrêtable', async () => {
  const { sponsorship } = setup();
  await sponsorship.saveCampaign(admin, { name: 'Permanente', startsAt: today, noEnd: true, tenant: { kind: 'AMOUNT', value: 2500 }, sponsor: { kind: 'AMOUNT', value: 2500 } });
  let overview = await sponsorship.overview();
  const permanent = overview.campaigns[0];
  assert.equal(permanent.endsAt, '9999-12-31');
  assert.equal(overview.current.id, permanent.id);
  assert.equal((await sponsorship.publicTerms()).campaignEndsAt, null, 'aucune date de fin affichée au public');
  // A more aggressive campaign for a few weeks takes over, then the permanent one applies again.
  await sponsorship.saveCampaign(admin, { name: 'Coup de pouce', startsAt: today, endsAt: inAYear, tenant: { kind: 'AMOUNT', value: 5000 }, sponsor: { kind: 'AMOUNT', value: 5000 } });
  overview = await sponsorship.overview();
  assert.equal(overview.current.name, 'Coup de pouce');
  assert.equal(overview.campaignStates[permanent.id], 'REPLACED');
  await sponsorship.deleteCampaign(admin, overview.current.id);
  assert.equal((await sponsorship.overview()).current.id, permanent.id);
  await sponsorship.endCampaign(admin, permanent.id);
  assert.equal((await sponsorship.overview()).current.id, 'default');
});

test('filleul : réduction gardée tant que les frais Haven ne la couvrent pas, puis appliquée à la réservation suivante', async () => {
  const { sponsorship, data, db } = setup();
  await sponsorship.saveCampaign(admin, { name: 'Dix euros', startsAt: today, noEnd: true, tenant: { kind: 'AMOUNT', value: 1000 }, sponsor: { kind: 'AMOUNT', value: 1000 } });
  const { referral } = await sponsorship.ensureCodes('sponsor');
  await sponsorship.attachCode('filleul', referral);
  const small = await quoteFor(db, sponsorship, 'filleul', '', 800);
  assert.deepEqual([small.referralSponsorId, small.totalCents], [undefined, 0], '8 € de frais : la réduction de 10 € attend');
  store(data, 'short', { platformFee: 8 });
  await sponsorship.onPaid('short');
  assert.equal(data.get('referral_links/filleul').usedBookingId, undefined);
  const bigger = await quoteFor(db, sponsorship, 'filleul', '', 1800);
  assert.deepEqual([bigger.referralSponsorId, bigger.referralCents, bigger.totalCents], ['sponsor', 1000, 1000]);
  store(data, 'long', { platformFee: 8, discount: bigger });
  await sponsorship.onPaid('long');
  assert.equal(data.get('referral_links/filleul').usedBookingId, 'long');
  assert.equal((await quoteFor(db, sponsorship, 'filleul', '', 5000)).totalCents, 0, 'une seule fois');
  // The sponsor's 10 € waits for a stay whose fee covers it.
  data.get('bookings/short').checkInReportId = 'in';
  await sponsorship.onArrival('short');
  assert.equal((await quoteFor(db, sponsorship, 'sponsor', '', 900)).totalCents, 0);
  assert.equal((await quoteFor(db, sponsorship, 'sponsor', '', 1200)).totalCents, 1000);
});

test('boost d’un apporteur après coup : un propriétaire, tous, et ses futurs propriétaires ; gains déjà calculés inchangés', async () => {
  const { sponsorship, data } = setup();
  const { introducer } = await sponsorship.ensureCodes('introducer');
  await sponsorship.attachCode('owner', introducer);
  store(data, 'before', { checkInReportId: 'in', platformFee: 20 });
  await sponsorship.onArrival('before');
  assert.equal(data.get('introducer_earnings/before').cents, 200, '10 % de base');
  await assert.rejects(sponsorship.boostIntroducer(admin, { introducerId: 'introducer', ownerId: 'owner', ratePercent: 80, durationMonths: 12 }), /50 %/);
  await sponsorship.boostIntroducer(admin, { introducerId: 'introducer', ownerId: 'owner', ratePercent: 20, durationMonths: 24 });
  const link = data.get('introducer_links/owner');
  assert.deepEqual([link.ratePercent, link.durationMonths, link.before], [20, 24, { ratePercent: 10, durationMonths: 12 }]);
  assert.ok(link.endsAt > new Date(Date.now() + 700 * 86_400_000).toISOString(), 'durée prolongée depuis la 1re réservation');
  store(data, 'after', { checkInReportId: 'in', platformFee: 20 });
  await sponsorship.onArrival('after');
  assert.equal(data.get('introducer_earnings/after').cents, 400);
  assert.equal(data.get('introducer_earnings/before').cents, 200, 'inchangé');
  // Future owners of this introducer get the boost too.
  await sponsorship.boostIntroducer(admin, { introducerId: 'introducer', allOwners: true, future: true, ratePercent: 15, durationMonths: 18 });
  await sponsorship.attachCode('newcomer', introducer);
  assert.deepEqual([data.get('introducer_links/newcomer').ratePercent, data.get('introducer_links/newcomer').durationMonths], [15, 18]);
  assert.equal(data.get('introducer_links/owner').ratePercent, 15);
  assert.equal((await sponsorship.mine('introducer')).introducer.terms.ratePercent, 15);
  await sponsorship.removeIntroducerOverride(admin, 'introducer');
  assert.equal((await sponsorship.mine('introducer')).introducer.terms.ratePercent, 10);
});
