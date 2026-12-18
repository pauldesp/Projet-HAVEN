import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { Booking } from '../types';
import { currentRules } from './businessRules';
import { normalizeCode, promoProblem, type PromoCode } from './growth';
import { GrowthError, referralCodeOf } from './growthServer';
import { formatEuros } from './money';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';
import {
  INTRODUCER_PREFIX, OPEN_END, REWARD_VALIDITY_MONTHS, hasEnd, addMonths, campaignAt, codeKind,
  campaignStates, termsStates, describeReward, earningFor, fitsFee, referralOpen, introducerPayments, introducerStatements, introducerTermsAt, isRewardUsable, isValidIban, isValidSiret, maskIban, rewardOnFee,
  useRewards, validateRewardValue, type IntroducerEarning, type IntroducerLink, type IntroducerTerms, type MemberReward, type ReferralCampaign, type ReferralLink,
} from './sponsorship';

/** Referral of tenants and introducers of owners (Paul, 17 December 2026): codes, campaigns, rewards and earnings. */
export const introducerCodeOf = (uid: string) => `${INTRODUCER_PREFIX}${createHash('sha256').update(`introducer:${uid}`).digest('hex').slice(0, 6).toUpperCase()}`;
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const firstName = (user: FirebaseFirestore.DocumentData | undefined) => clean(user?.firstName, 60) || 'Un membre';
const fullName = (user: FirebaseFirestore.DocumentData | undefined) => `${clean(user?.firstName, 60)} ${clean(user?.lastName, 60)}`.trim() || clean(user?.email, 120) || 'Membre';

/** A code is recorded only when the account is created (link or sign-up form): new customers only (Paul, 17 December 2026). */
export const NEW_ACCOUNT_WINDOW_HOURS = 24;

export function createSponsorship(deps: { db: Firestore; notifyMail: () => void; appOrigin: () => string | undefined; accountCreatedAt?: (uid: string) => Promise<string | undefined> }) {
  const { db } = deps;
  // When the account was created: Firebase Authentication on the server (the member cannot change it), else the profile.
  const createdAt = async (uid: string) => (deps.accountCreatedAt ? await deps.accountCreatedAt(uid).catch(() => undefined) : undefined)
    || String((await db.collection('users').doc(uid).get()).data()?.createdAt || '') || undefined;
  const isNewAccount = async (uid: string) => {
    const at = await createdAt(uid);
    return Boolean(at && Date.now() - Date.parse(at) <= NEW_ACCOUNT_WINDOW_HOURS * 3_600_000);
  };
  const NOT_NEW = 'Ce code s’enregistre à la création du compte : votre compte existe déjà, il ne peut plus être ajouté.';
  const audit = async (admin: AdminActorRef, action: string, targetId: string, summary: string) => {
    const ref = db.collection('admin_audit').doc();
    await ref.set({ id: ref.id, actorId: admin.uid, actorName: admin.name, action, category: 'GROWTH', targetType: 'GROWTH', targetId, summary, createdAt: new Date().toISOString() });
  };
  const notice = async (key: string, userId: string, subject: string, text: string) => {
    const at = new Date().toISOString();
    await db.collection('reservation_mail_outbox').doc(key).create({ kind: 'MEMBER_NOTICE', userId, subject, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
  };

  // ---- Settings: referral campaigns, introducer terms ----
  const campaigns = async () => (await db.collection('referral_campaigns').get()).docs.map(doc => doc.data() as ReferralCampaign).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const termsVersions = async () => (await db.collection('introducer_terms').get()).docs.map(doc => doc.data() as IntroducerTerms).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const currentCampaign = async (date = parisDateKey()) => campaignAt(await campaigns(), date, currentRules().referralCreditCents);

  async function saveCampaign(admin: AdminActorRef, input: Record<string, unknown>) {
    const name = clean(input.name, 80);
    // No end date: the campaign runs until it is stopped, deleted or replaced by a later one.
    const startsAt = clean(input.startsAt, 10), endsAt = input.noEnd === true || !clean(input.endsAt, 10) ? OPEN_END : clean(input.endsAt, 10);
    if (!name) throw new GrowthError('Donnez un nom à la campagne.');
    if (!DAY.test(startsAt) || !DAY.test(endsAt) || endsAt < startsAt) throw new GrowthError('Dates de campagne invalides.');
    let tenant, sponsor;
    try { tenant = validateRewardValue(input.tenant, 'Filleul'); sponsor = validateRewardValue(input.sponsor, 'Parrain'); }
    catch (error) { throw new GrowthError((error as Error).message); }
    const id = typeof input.id === 'string' && ID.test(input.id) ? input.id : randomUUID();
    const campaign: ReferralCampaign = { id, name, startsAt, endsAt, tenant, sponsor, createdAt: new Date().toISOString(), createdBy: admin.name };
    await db.collection('referral_campaigns').doc(id).set(campaign);
    await audit(admin, 'REFERRAL_CAMPAIGN_SAVED', id, `Campagne « ${name} » du ${startsAt}${hasEnd(endsAt) ? ` au ${endsAt}` : ', sans date de fin'} : filleul ${describeReward(tenant)}, parrain ${describeReward(sponsor)}.`);
    return campaigns();
  }
  async function endCampaign(admin: AdminActorRef, idInput: unknown) {
    if (typeof idInput !== 'string' || !ID.test(idInput)) throw new GrowthError('Campagne introuvable.');
    const ref = db.collection('referral_campaigns').doc(idInput);
    const campaign = (await ref.get()).data() as ReferralCampaign | undefined;
    if (!campaign) throw new GrowthError('Campagne introuvable.', 404);
    // Stopped at once: it ended yesterday (one starting today or later then never applies). It stays in the list.
    const yesterday = new Date(Date.parse(`${parisDateKey()}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    await ref.update({ endsAt: yesterday, stoppedAt: new Date().toISOString(), stoppedBy: admin.name });
    await audit(admin, 'REFERRAL_CAMPAIGN_ENDED', idInput, `Campagne « ${campaign.name} » arrêtée.`);
    return campaigns();
  }
  /**
   * Deleting a campaign or a terms version (18 December 2026) changes only what applies from now on: filleuls and owners
   * already attached keep the conditions recorded with them.
   */
  async function deleteCampaign(admin: AdminActorRef, idInput: unknown) {
    if (typeof idInput !== 'string' || !ID.test(idInput)) throw new GrowthError('Campagne introuvable.');
    const ref = db.collection('referral_campaigns').doc(idInput);
    const campaign = (await ref.get()).data() as ReferralCampaign | undefined;
    if (!campaign) throw new GrowthError('Campagne introuvable.', 404);
    await ref.delete();
    await audit(admin, 'REFERRAL_CAMPAIGN_DELETED', idInput, `Campagne « ${campaign.name} » (${campaign.startsAt} → ${campaign.endsAt}) supprimée.`);
    return campaigns();
  }
  async function deleteTerms(admin: AdminActorRef, idInput: unknown) {
    if (typeof idInput !== 'string' || !ID.test(idInput)) throw new GrowthError('Version introuvable.');
    const ref = db.collection('introducer_terms').doc(idInput);
    const terms = (await ref.get()).data() as IntroducerTerms | undefined;
    if (!terms) throw new GrowthError('Version introuvable.', 404);
    await ref.delete();
    await audit(admin, 'INTRODUCER_TERMS_DELETED', idInput, `Apporteurs : version ${terms.ratePercent} % pendant ${terms.durationMonths} mois (à partir du ${terms.effectiveFrom}) supprimée.`);
    return termsVersions();
  }

  async function saveTerms(admin: AdminActorRef, input: Record<string, unknown>) {
    const ratePercent = Math.round(Number(input.ratePercent) * 10) / 10, durationMonths = Math.round(Number(input.durationMonths));
    const effectiveFrom = clean(input.effectiveFrom, 10);
    if (!(ratePercent > 0 && ratePercent <= 50)) throw new GrowthError('Part de l’apporteur entre 0,1 % et 50 % des frais Haven.');
    if (!(durationMonths >= 1 && durationMonths <= 60)) throw new GrowthError('Durée entre 1 et 60 mois.');
    if (!DAY.test(effectiveFrom) || effectiveFrom < parisDateKey()) throw new GrowthError('Date d’effet invalide : aujourd’hui ou plus tard.');
    const id = randomUUID();
    const terms: IntroducerTerms = { id, ratePercent, durationMonths, effectiveFrom, createdAt: new Date().toISOString(), createdBy: admin.name, note: clean(input.note, 200) };
    await db.collection('introducer_terms').doc(id).set(terms);
    await audit(admin, 'INTRODUCER_TERMS_SAVED', id, `Apporteurs : ${ratePercent} % des frais Haven pendant ${durationMonths} mois, pour les propriétaires rattachés à partir du ${effectiveFrom}.`);
    return termsVersions();
  }

  /** Terms given to a new owner of this introducer: a boost decided by Haven for their future owners, else the terms in force. */
  async function termsFor(introducerId: string): Promise<IntroducerTerms> {
    const override = (await db.collection('introducer_overrides').doc(introducerId).get()).data();
    if (override?.ratePercent) return { id: `boost-${introducerId}`, ratePercent: Number(override.ratePercent), durationMonths: Number(override.durationMonths), effectiveFrom: String(override.setAt || '').slice(0, 10) };
    return introducerTermsAt(await termsVersions(), parisDateKey());
  }

  /**
   * Boosting an introducer after the fact (Paul, 18 December 2026): a higher share and/or a longer duration for one owner
   * they brought, or all of them, and optionally their future owners. It counts for stays whose arrival comes after it;
   * earnings already computed do not change.
   */
  async function boostIntroducer(admin: AdminActorRef, input: Record<string, unknown>) {
    const introducerId = clean(input.introducerId, 160), ownerId = clean(input.ownerId, 160);
    const ratePercent = Math.round(Number(input.ratePercent) * 10) / 10, durationMonths = Math.round(Number(input.durationMonths));
    if (!ID.test(introducerId)) throw new GrowthError('Apporteur introuvable.');
    if (!(ratePercent > 0 && ratePercent <= 50)) throw new GrowthError('Part de l’apporteur entre 0,1 % et 50 % des frais Haven.');
    if (!(durationMonths >= 1 && durationMonths <= 60)) throw new GrowthError('Durée entre 1 et 60 mois.');
    const all = input.allOwners === true || !ownerId;
    const links = all ? (await db.collection('introducer_links').where('introducerId', '==', introducerId).get()).docs
      : [await db.collection('introducer_links').doc(ownerId).get()].filter(doc => doc.exists && doc.data()?.introducerId === introducerId);
    if (!links.length && input.future !== true) throw new GrowthError('Aucun propriétaire rattaché à cet apporteur.', 404);
    const at = new Date().toISOString();
    for (const doc of links) {
      const link = doc.data() as IntroducerLink;
      await doc.ref.update({ ratePercent, durationMonths, boostedAt: at, boostedBy: admin.name, before: link.before || { ratePercent: link.ratePercent, durationMonths: link.durationMonths },
        ...(link.firstPaidAt ? { endsAt: addMonths(link.firstPaidAt, durationMonths) } : {}) });
    }
    if (input.future === true) await db.collection('introducer_overrides').doc(introducerId).set({ introducerId, ratePercent, durationMonths, setAt: at, setBy: admin.name });
    const name = fullName((await db.collection('users').doc(introducerId).get()).data());
    await audit(admin, 'INTRODUCER_BOOSTED', introducerId, `Apporteur ${name} : ${ratePercent} % pendant ${durationMonths} mois pour ${all ? `ses ${links.length} propriétaire${links.length > 1 ? 's' : ''}` : 'un propriétaire'}${input.future === true ? ' et ses futurs propriétaires' : ''}.`);
    await notice(`introducer-boost-${introducerId}-${at}`, introducerId, 'Haven augmente votre rémunération d’apporteur', `Bonne nouvelle : votre part passe à ${ratePercent.toLocaleString('fr-FR')} % des frais Haven pendant ${durationMonths} mois, pour ${all ? 'les propriétaires que vous avez apportés' : 'un propriétaire que vous avez apporté'}${input.future === true ? ' et ceux que vous apporterez' : ''}. Elle s’applique aux séjours à venir.`);
    deps.notifyMail();
  }
  async function removeIntroducerOverride(admin: AdminActorRef, introducerIdInput: unknown) {
    const introducerId = clean(introducerIdInput, 160);
    if (!ID.test(introducerId)) throw new GrowthError('Apporteur introuvable.');
    await db.collection('introducer_overrides').doc(introducerId).delete();
    await audit(admin, 'INTRODUCER_BOOST_ENDED', introducerId, 'Boost des futurs propriétaires retiré : les conditions en vigueur s’appliquent de nouveau aux prochains rattachements.');
  }

  // ---- Codes ----
  async function ensureCodes(uid: string) {
    const referral = referralCodeOf(uid), introducer = introducerCodeOf(uid);
    const at = new Date().toISOString();
    await Promise.all([
      db.collection('referral_codes').doc(referral).set({ uid, createdAt: at }, { merge: true }),
      db.collection('introducer_codes').doc(introducer).set({ uid, createdAt: at }, { merge: true }),
    ]);
    return { referral, introducer };
  }
  async function setCodeBlocked(admin: AdminActorRef, codeInput: unknown, blocked: unknown) {
    const code = normalizeCode(codeInput);
    const kind = codeKind(code);
    if ((kind !== 'REFERRAL' && kind !== 'INTRODUCER') || typeof blocked !== 'boolean') throw new GrowthError('Code invalide.');
    const ref = db.collection(kind === 'REFERRAL' ? 'referral_codes' : 'introducer_codes').doc(code);
    if (!(await ref.get()).exists) throw new GrowthError('Ce code n’existe pas.', 404);
    await ref.update({ blocked, blockedAt: blocked ? new Date().toISOString() : FieldValue.delete(), blockedBy: blocked ? admin.name : FieldValue.delete() });
    await audit(admin, blocked ? 'CODE_BLOCKED' : 'CODE_UNBLOCKED', code, `Code ${code} ${blocked ? 'bloqué' : 'débloqué'}.`);
    return { code, blocked };
  }

  const hasPaidAsTenant = async (uid: string) => !(await db.collection('bookings').where('tenantId', '==', uid).where('paymentStatus', '==', 'PAID').limit(1).get()).empty;
  const hasPaidAsOwner = async (uid: string) => !(await db.collection('bookings').where('ownerId', '==', uid).where('paymentStatus', '==', 'PAID').limit(1).get()).empty;

  /**
   * Attaches a code to a member who has just created their account (invitation link or sign-up form). Someone who already
   * had an account is not a new customer: the code is refused.
   */
  async function attachCode(uid: string, codeInput: unknown) {
    const source = 'SIGNUP' as const;
    const code = normalizeCode(codeInput);
    const kind = codeKind(code);
    if ((kind === 'REFERRAL' || kind === 'INTRODUCER') && !await isNewAccount(uid)) throw new GrowthError(NOT_NEW);
    if (kind === 'REFERRAL') {
      const sponsor = (await db.collection('referral_codes').doc(code).get()).data();
      if (!sponsor || sponsor.blocked) throw new GrowthError('Ce code de parrainage n’est pas valable.');
      if (sponsor.uid === uid) throw new GrowthError('Vous ne pouvez pas utiliser votre propre code.');
      if (await hasPaidAsTenant(uid)) throw new GrowthError(NOT_NEW);
      const campaign = await currentCampaign();
      const link: ReferralLink = { tenantId: uid, sponsorId: String(sponsor.uid), code, attachedAt: new Date().toISOString(), source, campaignId: campaign.id, tenant: campaign.tenant, sponsor: campaign.sponsor };
      await db.collection('referral_links').doc(uid).create(link).catch(error => { if ((error as { code?: number }).code === 6) throw new GrowthError('Un code de parrainage est déjà enregistré sur votre compte.', 409); throw error; });
      return { kind: 'REFERRAL' as const, message: `Code enregistré : réduction de ${describeReward(campaign.tenant)} sur une prochaine réservation.` };
    }
    if (kind === 'INTRODUCER') {
      const introducer = (await db.collection('introducer_codes').doc(code).get()).data();
      if (!introducer || introducer.blocked) throw new GrowthError('Ce code apporteur n’est pas valable.');
      if (introducer.uid === uid) throw new GrowthError('Vous ne pouvez pas utiliser votre propre code apporteur.');
      if (await hasPaidAsOwner(uid) || !(await db.collection('listings').where('ownerId', '==', uid).limit(1).get()).empty) throw new GrowthError(NOT_NEW);
      const terms = await termsFor(String(introducer.uid));
      const link: IntroducerLink = { ownerId: uid, introducerId: String(introducer.uid), code, attachedAt: new Date().toISOString(), source, ratePercent: terms.ratePercent, durationMonths: terms.durationMonths, termsId: terms.id };
      await db.collection('introducer_links').doc(uid).create(link).catch(error => { if ((error as { code?: number }).code === 6) throw new GrowthError('Un apporteur est déjà enregistré pour votre compte.', 409); throw error; });
      return { kind: 'INTRODUCER' as const, message: 'Code apporteur enregistré : la personne qui vous a conseillé Haven est bien reconnue.' };
    }
    throw new GrowthError(code ? 'Ce code n’est ni un code de parrainage ni un code apporteur.' : 'Indiquez un code.');
  }

  /** Back office: attaches (or moves) an owner to an introducer, with the terms in force today. */
  async function adminAttachOwner(admin: AdminActorRef, ownerInput: unknown, codeInput: unknown) {
    const code = normalizeCode(codeInput);
    const owner = clean(ownerInput, 254).toLowerCase();
    if (codeKind(code) !== 'INTRODUCER') throw new GrowthError('Indiquez un code commençant par APPORT-.');
    const introducer = (await db.collection('introducer_codes').doc(code).get()).data();
    if (!introducer) throw new GrowthError('Ce code apporteur n’existe pas.', 404);
    const found = owner.includes('@') ? (await db.collection('users').where('email', '==', owner).limit(1).get()).docs[0] : ID.test(owner) ? await db.collection('users').doc(owner).get() : null;
    if (!found?.exists) throw new GrowthError('Propriétaire introuvable (adresse e-mail du compte).', 404);
    if (found.id === introducer.uid) throw new GrowthError('Un apporteur ne peut pas s’apporter lui-même.');
    const terms = await termsFor(String(introducer.uid));
    const previous = (await db.collection('introducer_links').doc(found.id).get()).data() as IntroducerLink | undefined;
    const link: IntroducerLink = { ownerId: found.id, introducerId: String(introducer.uid), code, attachedAt: new Date().toISOString(), source: 'ADMIN', attachedBy: admin.name,
      ratePercent: previous?.ratePercent ?? terms.ratePercent, durationMonths: previous?.durationMonths ?? terms.durationMonths, termsId: previous?.termsId ?? terms.id,
      ...(previous?.firstPaidAt ? { firstPaidAt: previous.firstPaidAt, endsAt: previous.endsAt } : {}) };
    await db.collection('introducer_links').doc(found.id).set(link);
    await audit(admin, 'INTRODUCER_ATTACHED', found.id, `${fullName(found.data())} rattaché à l’apporteur ${code}${previous ? ` (auparavant ${previous.code})` : ''}.`);
    return link;
  }

  // ---- Booking: one code (promo or referral), then the member's rewards and former credit ----
  async function rewardsOf(uid: string, transaction?: Transaction) {
    const query = db.collection('member_rewards').where('uid', '==', uid);
    const snapshot = transaction ? await transaction.get(query) : await query.get();
    return snapshot.docs.map(doc => doc.data() as MemberReward);
  }

  /** For the booking window (nothing is reserved): what the code and the rewards would give. */
  async function check(uid: string, codeInput: unknown) {
    const code = normalizeCode(codeInput);
    const now = new Date().toISOString();
    const [legacy, rewards, link] = await Promise.all([
      db.collection('member_credits').doc(uid).get(), rewardsOf(uid), db.collection('referral_links').doc(uid).get(),
    ]);
    const usable = rewards.filter(reward => isRewardUsable(reward, now));
    const amountRewards = usable.filter(item => item.kind === 'AMOUNT').sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).map(item => item.remainingCents ?? item.value);
    const legacyCents = Number(legacy.data()?.balanceCents) || 0;
    const creditCents = (Number(legacy.data()?.balanceCents) || 0) + usable.filter(item => item.kind === 'AMOUNT').reduce((sum, item) => sum + (item.remainingCents ?? item.value), 0);
    const percentReward = usable.filter(item => item.kind === 'PERCENT').reduce((best, item) => Math.max(best, item.value), 0);
    const base = { creditCents, percentReward, amountRewards, legacyCents };
    const linked = link.data() as ReferralLink | undefined;
    const open = Boolean(linked && referralOpen(linked, now));
    const referralLine = (reward: { kind: 'PERCENT' | 'AMOUNT'; value: number }) => reward.kind === 'PERCENT'
      ? `Parrainage : réduction de ${describeReward(reward)}.`
      : `Parrainage : réduction de ${describeReward(reward)}, si les frais de service de la réservation atteignent au moins ${formatEuros(reward.value / 100)}. Sinon, elle est gardée pour une prochaine réservation.`;
    if (!code) {
      if (open && linked) return { ok: true, ...base, referral: true, kind: linked.tenant.kind, value: linked.tenant.value, message: referralLine(linked.tenant) };
      return { ok: true, ...base, message: creditCents || percentReward ? 'Vos récompenses Haven seront déduites des frais Haven.' : '' };
    }
    const kind = codeKind(code);
    if (kind === 'INTRODUCER') return { ok: false, ...base, message: 'Ce code apporteur concerne les propriétaires : ajoutez-le dans « Mon compte ».' };
    // A referral code is recorded only when the account is created: at booking it is never accepted.
    if (kind === 'REFERRAL') return { ok: false, ...base, message: open ? 'Votre parrainage est déjà enregistré : la réduction s’applique sans rien saisir.' : 'Un code de parrainage s’enregistre à la création du compte, avec le lien d’invitation ou dans le formulaire d’inscription.' };
    const [promo, used] = await Promise.all([db.collection('promo_codes').doc(code).get(), db.collection('promo_redemptions').doc(`${code}_${uid}`).get()]);
    const problem = promoProblem(promo.data() as PromoCode | undefined, parisDateKey(), used.exists);
    if (problem) return { ok: false, ...base, message: problem };
    const data = promo.data() as PromoCode;
    return { ok: true, ...base, kind: data.kind, value: data.value, message: `Code ${code} : ${data.kind === 'PERCENT' ? `${data.value} % des frais Haven` : `${formatEuros(data.value / 100)} sur les frais Haven`} en moins.${open ? ' Il remplace la réduction de parrainage (un seul code par réservation).' : ''}` };
  }

  /**
   * Inside the booking transaction (reads only, before its writes). A wrong code never blocks the booking: it is not applied.
   * A promo code typed replaces the referral discount of this booking (one code per booking).
   */
  async function quote(transaction: Transaction, uid: string, codeInput: unknown, feeCents: number) {
    const code = normalizeCode(codeInput);
    const kind = codeKind(code);
    const now = new Date().toISOString();
    const [legacySnap, rewards, linkSnap] = await Promise.all([
      transaction.get(db.collection('member_credits').doc(uid)), rewardsOf(uid, transaction), transaction.get(db.collection('referral_links').doc(uid)),
    ]);
    const linked = linkSnap.data() as ReferralLink | undefined;
    let promo: PromoCode | null = null, referral: { sponsorId: string; code: string; reward: { kind: 'PERCENT' | 'AMOUNT'; value: number }; campaignId?: string } | null = null;
    if (kind === 'PROMO') {
      const [promoSnap, used] = await Promise.all([transaction.get(db.collection('promo_codes').doc(code)), transaction.get(db.collection('promo_redemptions').doc(`${code}_${uid}`))]);
      if (!promoProblem(promoSnap.data() as PromoCode | undefined, parisDateKey(), used.exists)) promo = promoSnap.data() as PromoCode;
    }
    // A referral code typed at booking is ignored: only the referral recorded when the account was created applies.
    // The filleul's discount: on the first booking whose Haven fee covers it (kept otherwise, for 12 months).
    if (!promo && !referral && linked && referralOpen(linked, now) && fitsFee(linked.tenant, feeCents)) referral = { sponsorId: linked.sponsorId, code: linked.code, reward: linked.tenant };
    const promoCents = promo ? rewardOnFee({ kind: promo.kind, value: promo.value }, feeCents) : 0;
    const referralCents = referral ? rewardOnFee(referral.reward, feeCents) : 0;
    const used = useRewards(feeCents - promoCents - referralCents, rewards, Number(legacySnap.data()?.balanceCents) || 0, now);
    return {
      promoCents, creditCents: used.totalCents, totalCents: promoCents + referralCents + used.totalCents,
      ...(promo ? { code: promo.code } : {}),
      ...(referral ? { referralSponsorId: referral.sponsorId, referralCode: referral.code, referralCents, ...(referral.campaignId ? { referralCampaignId: referral.campaignId } : {}) } : {}),
      ...(used.uses.length ? { rewardUses: used.uses } : {}), legacyCreditCents: used.legacyCents,
    };
  }

  /** Once a stay is paid: rewards used, and the referral link recorded when the code was typed at booking. */
  async function onPaid(bookingId: string) {
    const ref = db.collection('bookings').doc(bookingId);
    const campaign = await currentCampaign();
    await db.runTransaction(async transaction => {
      const booking = (await transaction.get(ref)).data() as Booking | undefined;
      const discount = booking?.discount;
      if (!booking || booking.paymentStatus !== 'PAID' || !discount || discount.rewardsSettledAt) return;
      const rewardRefs = (discount.rewardUses || []).map(use => db.collection('member_rewards').doc(use.id));
      const linkRef = db.collection('referral_links').doc(booking.tenantId);
      const [linkSnap, ...rewardSnaps] = await Promise.all([transaction.get(linkRef), ...rewardRefs.map(item => transaction.get(item))]);
      const at = new Date().toISOString();
      (discount.rewardUses || []).forEach((use, index) => {
        const reward = rewardSnaps[index].data() as MemberReward | undefined;
        if (!reward) return;
        const left = reward.kind === 'AMOUNT' ? Math.max(0, (reward.remainingCents ?? reward.value) - use.cents) : 0;
        transaction.update(rewardRefs[index], { ...(reward.kind === 'AMOUNT' ? { remainingCents: left } : {}), ...(left === 0 ? { usedAt: at } : {}), usedBookingIds: FieldValue.arrayUnion(bookingId) });
      });
      if (discount.referralSponsorId && !linkSnap.exists) {
        // Code typed at booking: the campaign of that day applies (the booking is the moment the code was attached).
        const link: ReferralLink = { tenantId: booking.tenantId, sponsorId: discount.referralSponsorId, code: discount.referralCode || '', attachedAt: at, source: 'BOOKING',
          campaignId: discount.referralCampaignId || campaign.id, tenant: discount.referralCampaignId === campaign.id ? campaign.tenant : { kind: 'AMOUNT', value: discount.referralCents || 0 }, sponsor: campaign.sponsor, usedBookingId: bookingId };
        transaction.create(linkRef, link);
      } else if (discount.referralSponsorId && linkSnap.exists && !linkSnap.data()?.usedBookingId) transaction.update(linkRef, { usedBookingId: bookingId });
      transaction.update(ref, { 'discount.rewardsSettledAt': at });
    });
  }

  /**
   * After a real arrival (entry inventory): the sponsor of a first stay is rewarded, and the introducer of the owner
   * earns their share of the Haven fee kept on this stay. Each happens once.
   */
  async function onArrival(bookingId: string) {
    const ref = db.collection('bookings').doc(bookingId);
    const booking = (await ref.get()).data() as Booking | undefined;
    if (!booking || booking.paymentStatus !== 'PAID' || !booking.checkInReportId || booking.status === 'CANCELLED' || (booking as { sponsorshipSettledAt?: string }).sponsorshipSettledAt) return;
    let sponsorNotice: { sponsorId: string; tenantId: string; text: string } | null = null;
    const now = new Date().toISOString();
    await db.runTransaction(async transaction => {
      const linkRef = db.collection('referral_links').doc(booking.tenantId);
      const link = (await transaction.get(linkRef)).data() as ReferralLink | undefined;
      if (!link || link.rewardedAt || link.sponsorId === booking.tenantId) return;
      const rewardRef = db.collection('member_rewards').doc();
      const reward: MemberReward = { id: rewardRef.id, uid: link.sponsorId, kind: link.sponsor.kind, value: link.sponsor.value, ...(link.sponsor.kind === 'AMOUNT' ? { remainingCents: link.sponsor.value } : {}),
        grantedAt: now, expiresAt: addMonths(now, REWARD_VALIDITY_MONTHS), reason: 'Parrainage : votre filleul est arrivé dans son logement', sourceId: booking.tenantId };
      transaction.create(rewardRef, reward);
      transaction.update(linkRef, { rewardedAt: now, rewardId: rewardRef.id, bookingId });
      sponsorNotice = { sponsorId: link.sponsorId, tenantId: booking.tenantId, text: describeReward(link.sponsor) };
    });
    const introducerRef = db.collection('introducer_links').doc(booking.ownerId);
    const introducer = (await introducerRef.get()).data() as IntroducerLink | undefined;
    if (introducer && introducer.introducerId !== booking.tenantId) {
      let firstPaidAt = introducer.firstPaidAt;
      if (!firstPaidAt) {
        const paid = await db.collection('bookings').where('ownerId', '==', booking.ownerId).where('paymentStatus', '==', 'PAID').get();
        firstPaidAt = paid.docs.map(doc => String(doc.data().paidAt || doc.data().createdAt || '')).filter(Boolean).sort()[0];
        if (firstPaidAt && firstPaidAt < introducer.attachedAt) firstPaidAt = introducer.attachedAt;
        if (firstPaidAt) await introducerRef.update({ firstPaidAt, endsAt: addMonths(firstPaidAt, introducer.durationMonths) });
      }
      const earning = earningFor(introducer, booking, firstPaidAt);
      if (earning && earning.cents > 0) {
        const record: IntroducerEarning = { id: bookingId, introducerId: introducer.introducerId, ownerId: booking.ownerId, bookingId, listingTitle: booking.listingTitle || '',
          keptFeeCents: earning.keptFeeCents, ratePercent: introducer.ratePercent, cents: earning.cents, arrivedAt: now, month: parisDateKey().slice(0, 7), status: 'DUE' };
        await db.collection('introducer_earnings').doc(bookingId).create(record).catch(() => undefined);
      }
    }
    await ref.update({ sponsorshipSettledAt: now });
    if (sponsorNotice) {
      const { sponsorId, tenantId, text } = sponsorNotice as { sponsorId: string; tenantId: string; text: string };
      await notice(`referral-reward-${tenantId}`, sponsorId, 'Votre parrainage vous rapporte une réduction', `La personne que vous avez parrainée vient d’arriver dans son logement. Vous bénéficiez d’une réduction de ${text} pour une prochaine réservation, valable ${REWARD_VALIDITY_MONTHS} mois. Elle s’applique automatiquement au moment de réserver.`);
      deps.notifyMail();
    }
  }

  /** Catches up arrivals of the last 30 days that were not handled (server restarted in between, for example). */
  async function sweepArrivals() {
    const today = parisDateKey();
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const recent = await db.collection('bookings').where('startDate', '>=', since).where('startDate', '<=', today).get();
    for (const doc of recent.docs) {
      const data = doc.data();
      if (data.paymentStatus === 'PAID' && data.checkInReportId && !data.sponsorshipSettledAt) await onArrival(doc.id).catch(error => console.error('Sponsorship arrival will be retried', error));
    }
  }

  // ---- Member: codes, follow-up, earnings, bank details ----
  async function mine(uid: string) {
    const codes = await ensureCodes(uid);
    const now = new Date().toISOString();
    const [campaign, terms, myLink, sponsored, rewards, legacy, introducerLink, owners, earnings, payout, payoutRequest] = await Promise.all([
      currentCampaign(), termsFor(uid), db.collection('referral_links').doc(uid).get(),
      db.collection('referral_links').where('sponsorId', '==', uid).get(), rewardsOf(uid), db.collection('member_credits').doc(uid).get(),
      db.collection('introducer_links').doc(uid).get(), db.collection('introducer_links').where('introducerId', '==', uid).get(),
      db.collection('introducer_earnings').where('introducerId', '==', uid).get(), db.collection('introducer_payout_details').doc(uid).get(),
      db.collection('introducer_payout_requests').doc(uid).get(),
    ]);
    const users = new Map<string, FirebaseFirestore.DocumentData | undefined>();
    const ids = [...sponsored.docs.map(doc => doc.id), ...owners.docs.map(doc => doc.id)];
    await Promise.all(ids.map(async id => users.set(id, (await db.collection('users').doc(id).get()).data())));
    const earningList = earnings.docs.map(doc => doc.data() as IntroducerEarning);
    const dueCents = earningList.filter(item => item.status === 'DUE').reduce((sum, item) => sum + item.cents, 0);
    const payoutData = payout.data();
    const link = myLink.data() as ReferralLink | undefined;
    const intro = introducerLink.data() as IntroducerLink | undefined;
    return {
      referral: {
        code: codes.referral, campaign: { tenant: campaign.tenant, sponsor: campaign.sponsor, endsAt: hasEnd(campaign.endsAt) ? campaign.endsAt : null },
        sponsored: sponsored.docs.map(doc => { const item = doc.data() as ReferralLink; return { name: firstName(users.get(doc.id)), attachedAt: item.attachedAt, status: item.rewardedAt ? 'REWARDED' : item.usedBookingId || item.bookingId ? 'BOOKED' : 'SIGNED_UP' }; })
          .sort((a, b) => b.attachedAt.localeCompare(a.attachedAt)),
        rewards: rewards.filter(reward => isRewardUsable(reward, now)).map(reward => ({ id: reward.id, kind: reward.kind, value: reward.value, remainingCents: reward.remainingCents, expiresAt: reward.expiresAt })),
        legacyCreditCents: Number(legacy.data()?.balanceCents) || 0,
        mine: link ? { tenant: link.tenant, used: Boolean(link.usedBookingId) } : null,
      },
      introducer: {
        code: codes.introducer, terms: { ratePercent: terms.ratePercent, durationMonths: terms.durationMonths },
        owners: owners.docs.map(doc => { const item = doc.data() as IntroducerLink; return { name: firstName(users.get(doc.id)), attachedAt: item.attachedAt, ratePercent: item.ratePercent, durationMonths: item.durationMonths, endsAt: item.endsAt || null }; }),
        earnings: earningList.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt)).slice(0, 50).map(item => ({ id: item.id, month: item.month, cents: item.cents, status: item.status, listingTitle: item.listingTitle })),
        dueCents, paidCents: earningList.filter(item => item.status === 'PAID').reduce((sum, item) => sum + item.cents, 0),
        payments: introducerPayments(earningList).map(item => ({ month: item.month, cents: item.cents, paidOn: item.paidOn })),
        payout: payoutData ? { status: payoutData.status, holder: payoutData.holder, iban: maskIban(String(payoutData.iban || '')), siret: payoutData.siret || '' } : null,
        payoutNeeded: earningList.length > 0 && !payoutData,
        payoutRequest: payoutRequest.data()?.status === 'OPEN' ? { amountCents: Number(payoutRequest.data()?.amountCents) || 0, requestedAt: String(payoutRequest.data()?.requestedAt || '') } : null,
        broughtBy: intro ? { attachedAt: intro.attachedAt } : null,
      },
    };
  }

  /**
   * The introducer asks Haven to pay what is due (18 December 2026): one request at a time, bank details first.
   * It appears in the back office « À traiter »; it closes once Haven records the transfer of everything due.
   */
  async function requestPayout(uid: string) {
    const [earnings, payout, current] = await Promise.all([
      db.collection('introducer_earnings').where('introducerId', '==', uid).where('status', '==', 'DUE').get(),
      db.collection('introducer_payout_details').doc(uid).get(), db.collection('introducer_payout_requests').doc(uid).get(),
    ]);
    const due = earnings.docs.reduce((sum, doc) => sum + (Number(doc.data().cents) || 0), 0);
    if (!due) throw new GrowthError('Vous n’avez pas encore de gains à recevoir.');
    if (!payout.exists) throw new GrowthError('Indiquez d’abord vos coordonnées bancaires, pour que Haven puisse vous faire le virement.');
    if (current.data()?.status === 'OPEN') throw new GrowthError('Votre demande est déjà en cours de traitement par l’équipe Haven.', 409);
    const request = { introducerId: uid, status: 'OPEN', amountCents: due, requestedAt: new Date().toISOString() };
    await db.collection('introducer_payout_requests').doc(uid).set(request);
    return request;
  }

  async function savePayoutDetails(uid: string, input: Record<string, unknown>) {
    const status = input.status === 'PROFESSIONNEL' ? 'PROFESSIONNEL' : input.status === 'PARTICULIER' ? 'PARTICULIER' : null;
    const holder = clean(input.holder, 120), iban = clean(input.iban, 50).replace(/\s+/g, '').toUpperCase(), siret = clean(input.siret, 20).replace(/\s+/g, '');
    if (!status) throw new GrowthError('Indiquez si vous êtes un particulier ou un professionnel.');
    if (!holder) throw new GrowthError('Indiquez le titulaire du compte.');
    if (!isValidIban(iban)) throw new GrowthError('IBAN invalide : vérifiez-le sur votre relevé d’identité bancaire.');
    if (status === 'PROFESSIONNEL' && !isValidSiret(siret)) throw new GrowthError('SIRET invalide (14 chiffres).');
    await db.collection('introducer_payout_details').doc(uid).set({ uid, status, holder, iban, ...(status === 'PROFESSIONNEL' ? { siret } : { siret: '' }), updatedAt: new Date().toISOString() });
    return { status, holder, iban: maskIban(iban), siret: status === 'PROFESSIONNEL' ? siret : '' };
  }

  // ---- Back office ----
  async function overview() {
    const [campaignList, versions, referralLinks, rewards, introducerLinks, earnings, payouts, blockedReferral, blockedIntroducer, payoutRequests, overrideDocs] = await Promise.all([
      campaigns(), termsVersions(), db.collection('referral_links').get(), db.collection('member_rewards').get(), db.collection('introducer_links').get(),
      db.collection('introducer_earnings').get(), db.collection('introducer_payout_details').get(),
      db.collection('referral_codes').where('blocked', '==', true).get(), db.collection('introducer_codes').where('blocked', '==', true).get(),
      db.collection('introducer_payout_requests').where('status', '==', 'OPEN').get(),
      db.collection('introducer_overrides').get(),
    ]);
    const overrides = new Map(overrideDocs.docs.map(doc => [doc.id, { ratePercent: Number(doc.data().ratePercent), durationMonths: Number(doc.data().durationMonths) }]));
    const ids = new Set<string>();
    referralLinks.docs.forEach(doc => { ids.add(doc.id); ids.add(String(doc.data().sponsorId)); });
    payoutRequests.docs.forEach(doc => ids.add(doc.id));
    introducerLinks.docs.forEach(doc => { ids.add(doc.id); ids.add(String(doc.data().introducerId)); });
    const users = new Map<string, FirebaseFirestore.DocumentData | undefined>();
    await Promise.all([...ids].map(async id => users.set(id, (await db.collection('users').doc(id).get()).data())));
    const who = (id: string) => ({ id, name: fullName(users.get(id)), email: clean(users.get(id)?.email, 254) });
    const payoutBy = new Map(payouts.docs.map(doc => [doc.id, doc.data()]));
    const earningList = earnings.docs.map(doc => doc.data() as IntroducerEarning);
    const now = new Date().toISOString();
    return {
      campaigns: campaignList, current: campaignAt(campaignList, parisDateKey(), currentRules().referralCreditCents), campaignStates: campaignStates(campaignList, parisDateKey()), termsStates: termsStates(versions, parisDateKey()),
      // What starts next, so that the summary says « today … from 31 December … ».
      nextCampaign: campaignList.filter(item => item.startsAt > parisDateKey() && item.endsAt >= item.startsAt).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] || null,
      nextTerms: versions.filter(item => item.effectiveFrom > parisDateKey()).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0] || null,
      terms: versions, currentTerms: introducerTermsAt(versions, parisDateKey()),
      referrals: referralLinks.docs.map(doc => { const item = doc.data() as ReferralLink; return { tenant: who(doc.id), sponsor: who(item.sponsorId), code: item.code, attachedAt: item.attachedAt, source: item.source, tenantReward: item.tenant, sponsorReward: item.sponsor, booked: Boolean(item.usedBookingId || item.bookingId), rewardedAt: item.rewardedAt || null }; })
        .sort((a, b) => b.attachedAt.localeCompare(a.attachedAt)),
      rewardsOutstanding: rewards.docs.map(doc => doc.data() as MemberReward).filter(item => isRewardUsable(item, now)).length,
      introducers: introducerLinks.docs.map(doc => { const item = doc.data() as IntroducerLink; return { owner: who(doc.id), introducer: who(item.introducerId), code: item.code, attachedAt: item.attachedAt, source: item.source, ratePercent: item.ratePercent, durationMonths: item.durationMonths, firstPaidAt: item.firstPaidAt || null, endsAt: item.endsAt || null, boostedAt: item.boostedAt || null, before: item.before || null, futureBoost: overrides.get(item.introducerId) || null }; })
        .sort((a, b) => b.attachedAt.localeCompare(a.attachedAt)),
      statements: introducerStatements(earningList).map(row => {
        const payout = payoutBy.get(row.introducerId);
        return { ...row, introducer: who(row.introducerId), payout: payout ? { status: payout.status, holder: payout.holder, iban: String(payout.iban || ''), siret: payout.siret || '' } : null };
      }),
      earnings: earningList.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt)).slice(0, 200).map(item => ({ ...item, introducerName: who(item.introducerId).name })),
      payments: introducerPayments(earningList).slice(0, 100).map(item => ({ ...item, introducer: who(item.introducerId) })),
      payoutRequests: payoutRequests.docs.map(doc => ({ introducer: who(doc.id), amountCents: Number(doc.data().amountCents) || 0, requestedAt: String(doc.data().requestedAt || ''), dueCents: earningList.filter(item => item.introducerId === doc.id && item.status === 'DUE').reduce((sum, item) => sum + item.cents, 0), hasPayout: payoutBy.has(doc.id) }))
        .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
      blockedCodes: [...blockedReferral.docs, ...blockedIntroducer.docs].map(doc => ({ code: doc.id, uid: doc.data().uid, blockedAt: doc.data().blockedAt })),
    };
  }

  /** Paul made the bank transfer outside the platform: he records its date and, if he wants, its bank reference. */
  async function markStatementPaid(admin: AdminActorRef, introducerId: unknown, month: unknown, paidOnInput?: unknown, referenceInput?: unknown) {
    if (typeof introducerId !== 'string' || !ID.test(introducerId) || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) throw new GrowthError('Relevé invalide.');
    const paidOn = clean(paidOnInput, 10) || parisDateKey();
    if (!DAY.test(paidOn) || paidOn > parisDateKey()) throw new GrowthError('Date du virement invalide (aujourd’hui ou avant).');
    const reference = clean(referenceInput, 80);
    const due = await db.collection('introducer_earnings').where('introducerId', '==', introducerId).where('month', '==', month).where('status', '==', 'DUE').get();
    if (due.empty) throw new GrowthError('Rien à payer pour ce relevé.', 404);
    const at = new Date().toISOString();
    const batch = db.batch();
    let cents = 0;
    for (const doc of due.docs) { cents += Number(doc.data().cents) || 0; batch.update(doc.ref, { status: 'PAID', paidAt: at, paidBy: admin.name, paidOn, ...(reference ? { paidReference: reference } : {}) }); }
    await batch.commit();
    // Everything due now paid: the introducer's request is closed.
    const left = await db.collection('introducer_earnings').where('introducerId', '==', introducerId).where('status', '==', 'DUE').get();
    const requestRef = db.collection('introducer_payout_requests').doc(introducerId);
    if (left.empty && (await requestRef.get()).data()?.status === 'OPEN') await requestRef.update({ status: 'PAID', closedAt: at, closedBy: admin.name });
    await audit(admin, 'INTRODUCER_PAID', `${introducerId}_${month}`, `Relevé apporteur ${month} payé par virement le ${paidOn} : ${formatEuros(cents / 100)} (${due.size} séjour${due.size > 1 ? 's' : ''})${reference ? `, référence ${reference}` : ''}.`);
    await notice(`introducer-paid-${introducerId}-${month}`, introducerId, 'Votre rémunération d’apporteur a été versée', `Haven vient de vous verser ${formatEuros(cents / 100)} pour les séjours de ${month} des propriétaires que vous avez apportés. Le virement arrive sur votre compte bancaire selon les délais de votre banque.`);
    deps.notifyMail();
    return overview();
  }
  async function cancelEarning(admin: AdminActorRef, idInput: unknown, reasonInput: unknown) {
    const reason = clean(reasonInput, 300);
    if (typeof idInput !== 'string' || !ID.test(idInput) || !reason) throw new GrowthError('Indiquez la raison de l’annulation.');
    const ref = db.collection('introducer_earnings').doc(idInput);
    const earning = (await ref.get()).data() as IntroducerEarning | undefined;
    if (!earning || earning.status !== 'DUE') throw new GrowthError('Seule une rémunération encore due peut être annulée.');
    await ref.update({ status: 'CANCELLED', cancelledAt: new Date().toISOString(), cancelledBy: admin.name, cancelReason: reason });
    await audit(admin, 'INTRODUCER_EARNING_CANCELLED', idInput, `Rémunération apporteur annulée (${formatEuros(earning.cents / 100)}) : ${reason}.`);
    return overview();
  }

  /** Public: what the referral and the introducer programme give today, for the explanation pages. */
  async function publicTerms() {
    const [campaign, terms] = await Promise.all([currentCampaign(), termsVersions().then(list => introducerTermsAt(list, parisDateKey()))]);
    return { tenant: campaign.tenant, sponsor: campaign.sponsor, campaignEndsAt: hasEnd(campaign.endsAt) ? campaign.endsAt : null, introducer: { ratePercent: terms.ratePercent, durationMonths: terms.durationMonths }, validityMonths: REWARD_VALIDITY_MONTHS };
  }

  return { boostIntroducer, removeIntroducerOverride, requestPayout, publicTerms, campaigns, saveCampaign, endCampaign, deleteCampaign, saveTerms, deleteTerms, ensureCodes, setCodeBlocked, attachCode, adminAttachOwner, check, quote, onPaid, onArrival, sweepArrivals, mine, savePayoutDetails, overview, markStatementPaid, cancelEarning };
}
