import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonths, campaignAt, codeKind, earningFor, introducerStatements, introducerTermsAt, isValidIban, isValidSiret, maskIban,
  rewardOnFee, useRewards, validateRewardValue, type IntroducerEarning, type MemberReward, type ReferralCampaign,
} from './sponsorship';

const campaign = (id: string, startsAt: string, endsAt: string, cents: number, createdAt = '2026-12-01'): ReferralCampaign =>
  ({ id, name: id, startsAt, endsAt, tenant: { kind: 'AMOUNT', value: cents }, sponsor: { kind: 'PERCENT', value: 50 }, createdAt });

test('codes : parrainage, apporteur ou promo', () => {
  assert.equal(codeKind('PARRAIN-ABC123'), 'REFERRAL');
  assert.equal(codeKind('APPORT-ABC123'), 'INTRODUCER');
  assert.equal(codeKind('NOEL'), 'PROMO');
  assert.equal(codeKind(''), null);
});

test('campagne en vigueur : la plus récente commencée et non finie, sinon le montant habituel', () => {
  const list = [campaign('sept', '2027-09-01', '2027-09-30', 3000), campaign('long', '2027-01-01', '2027-12-31', 2500)];
  assert.equal(campaignAt(list, '2027-09-15', 2000).id, 'sept');
  assert.equal(campaignAt(list, '2027-10-01', 2000).id, 'long');
  const fallback = campaignAt(list, '2028-01-01', 2000);
  assert.equal(fallback.id, 'default');
  assert.deepEqual(fallback.tenant, { kind: 'AMOUNT', value: 2000 });
});

test('conditions apporteur : version en vigueur à la date, 10 % sur 12 mois par défaut', () => {
  assert.deepEqual([introducerTermsAt([], '2027-01-01').ratePercent, introducerTermsAt([], '2027-01-01').durationMonths], [10, 12]);
  const versions = [{ id: 'a', ratePercent: 15, durationMonths: 6, effectiveFrom: '2027-03-01' }, { id: 'b', ratePercent: 20, durationMonths: 24, effectiveFrom: '2027-06-01' }];
  assert.equal(introducerTermsAt(versions, '2027-05-31').id, 'a');
  assert.equal(introducerTermsAt(versions, '2027-06-01').id, 'b');
});

test('valeurs de récompense : bornes et calcul plafonné aux frais Haven', () => {
  assert.deepEqual(validateRewardValue({ kind: 'PERCENT', value: 30 }, 'Filleul'), { kind: 'PERCENT', value: 30 });
  assert.throws(() => validateRewardValue({ kind: 'PERCENT', value: 0 }, 'Filleul'));
  assert.throws(() => validateRewardValue({ kind: 'AMOUNT', value: 50 }, 'Parrain'));
  assert.equal(rewardOnFee({ kind: 'PERCENT', value: 50 }, 2001), 1001);
  assert.equal(rewardOnFee({ kind: 'AMOUNT', value: 3000 }, 2000), 2000);
});

test('mois ajoutés en fin de mois', () => {
  assert.equal(addMonths('2027-01-31T10:00:00.000Z', 1), '2027-02-28T10:00:00.000Z');
  assert.equal(addMonths('2027-03-15T00:00:00.000Z', 12), '2028-03-15T00:00:00.000Z');
});

test('récompenses : montants (les plus proches de l’expiration d’abord), ancien crédit, puis un seul pourcentage', () => {
  const now = '2027-05-01T00:00:00.000Z';
  const reward = (id: string, kind: 'AMOUNT' | 'PERCENT', value: number, expiresAt: string, extra: Partial<MemberReward> = {}): MemberReward =>
    ({ id, uid: 'u', kind, value, grantedAt: '2027-01-01', expiresAt, reason: '', sourceId: '', ...(kind === 'AMOUNT' ? { remainingCents: value } : {}), ...extra });
  const rewards = [
    reward('late', 'AMOUNT', 1000, '2027-12-01'), reward('soon', 'AMOUNT', 500, '2027-06-01'),
    reward('expired', 'AMOUNT', 9000, '2027-04-01'), reward('p30', 'PERCENT', 30, '2027-12-01'), reward('p50', 'PERCENT', 50, '2027-12-01'),
    reward('used', 'PERCENT', 90, '2027-12-01', { usedAt: '2027-02-01' }),
  ];
  const big = useRewards(10_000, rewards, 300, now);
  assert.deepEqual(big.uses, [{ id: 'soon', cents: 500 }, { id: 'late', cents: 1000 }, { id: 'p50', cents: 5000 }]);
  assert.equal(big.legacyCents, 300);
  assert.equal(big.totalCents, 6800);
  const small = useRewards(700, rewards, 300, now);
  assert.deepEqual(small.uses, [{ id: 'soon', cents: 500 }, { id: 'late', cents: 200 }]);
  assert.equal(small.totalCents, 700);
  assert.equal(useRewards(0, rewards, 300, now).totalCents, 0);
});

test('apporteur : pourcentage des frais gardés, seulement pendant la durée ouverte par la 1re réservation payée', () => {
  const link = { ratePercent: 10, durationMonths: 12 };
  assert.equal(earningFor(link, { platformFee: 20, paidAt: '2027-01-10T00:00:00Z' }), null, 'pas de 1re réservation connue');
  const first = '2027-01-10T00:00:00.000Z';
  assert.deepEqual(earningFor(link, { platformFee: 20, paidAt: '2027-01-10T00:00:00.000Z' }, first), { keptFeeCents: 2000, cents: 200 });
  assert.deepEqual(earningFor(link, { platformFee: 33.5, paidAt: '2027-06-01T00:00:00.000Z', havenRefunds: [{ amountCents: 500, status: 'COMPLETED' }, { amountCents: 900, status: 'SIMULATED' }] }, first), { keptFeeCents: 2850, cents: 285 });
  assert.equal(earningFor(link, { platformFee: 20, paidAt: '2028-01-10T00:00:00.000Z' }, first), null, 'durée écoulée');
  assert.equal(earningFor(link, { platformFee: 20, paidAt: '2027-01-09T00:00:00.000Z' }, first), null);
});

test('relevés apporteurs : par mois, seuil de 50 € sur le total dû', () => {
  const earning = (id: string, introducerId: string, month: string, cents: number, status: IntroducerEarning['status'] = 'DUE'): IntroducerEarning =>
    ({ id, introducerId, ownerId: 'o', bookingId: id, keptFeeCents: cents * 10, ratePercent: 10, cents, arrivedAt: `${month}-05`, month, status });
  const rows = introducerStatements([earning('1', 'a', '2027-01', 3000), earning('2', 'a', '2027-02', 2500), earning('3', 'b', '2027-02', 1000), earning('4', 'b', '2027-02', 9000, 'PAID')]);
  assert.deepEqual(rows.map(row => [row.introducerId, row.month, row.cents, row.payable]), [['a', '2027-02', 2500, true], ['b', '2027-02', 1000, false], ['a', '2027-01', 3000, true]]);
});

test('coordonnées bancaires et SIRET vérifiés, IBAN masqué', () => {
  assert.equal(isValidIban('FR76 3000 6000 0112 3456 7890 189'), true);
  assert.equal(isValidIban('FR76 3000 6000 0112 3456 7890 188'), false);
  assert.equal(maskIban('FR76 3000 6000 0112 3456 7890 189'), 'FR76 •••• 0189');
  assert.equal(isValidSiret('73282932000074'), true);
  assert.equal(isValidSiret('73282932000075'), false);
});
