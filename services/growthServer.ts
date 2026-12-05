import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { Booking, BookingAvailability, Listing } from '../types';
import { isRoomAvailableForStay } from './availability';
import { currentRules, rulesOf } from './businessRules';
import { citySlug, discountOnFee, normalizeCode, promoProblem, waitlistMatches, type PromoCode } from './growth';
import { formatEuros } from './money';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 8, growth: promo codes and referral (always taken from Haven's fee), member credits, open cities and the
 * "Prévenez-moi" waiting list, prospects of the business development, marketing consent and campaigns.
 */
export class GrowthError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}
const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ').slice(0, max) : '';
export const referralCodeOf = (uid: string) => `PARRAIN-${createHash('sha256').update(uid).digest('hex').slice(0, 6).toUpperCase()}`;
const emailOk = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;

export function createGrowth(deps: { db: Firestore; notifyMail: () => void; appOrigin: () => string | undefined }) {
  const { db } = deps;
  const audit = async (admin: AdminActorRef, action: string, targetId: string, summary: string) => {
    const ref = db.collection('admin_audit').doc();
    await ref.set({ id: ref.id, actorId: admin.uid, actorName: admin.name, action, category: 'GROWTH', targetType: 'GROWTH', targetId, summary, createdAt: new Date().toISOString() });
  };
  const notice = async (key: string, userId: string, subject: string, text: string) => {
    const at = new Date().toISOString();
    await db.collection('reservation_mail_outbox').doc(key).create({ kind: 'MEMBER_NOTICE', userId, subject, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
  };

  // ---- Promo codes ----
  async function promos() { return (await db.collection('promo_codes').get()).docs.map(doc => doc.data() as PromoCode).sort((a, b) => b.startsAt.localeCompare(a.startsAt)); }
  async function savePromo(admin: AdminActorRef, input: Record<string, unknown>) {
    const code = normalizeCode(input.code);
    if (code.length < 3 || code.startsWith('PARRAIN-')) throw new GrowthError('Code de 3 à 24 caractères (lettres, chiffres, tirets), sans « PARRAIN- ».');
    const kind = input.kind === 'AMOUNT' ? 'AMOUNT' : 'PERCENT';
    const value = Number(input.value);
    if (!(kind === 'PERCENT' ? value > 0 && value <= 100 : value >= 100 && value <= 100_000)) throw new GrowthError(kind === 'PERCENT' ? 'Pourcentage entre 1 et 100.' : 'Montant entre 1 € et 1 000 €.');
    const startsAt = clean(input.startsAt, 10), endsAt = clean(input.endsAt, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startsAt) || !/^\d{4}-\d{2}-\d{2}$/.test(endsAt) || endsAt < startsAt) throw new GrowthError('Dates de validité invalides.');
    const maxUses = input.maxUses === '' || input.maxUses === null || input.maxUses === undefined ? null : Math.max(1, Math.floor(Number(input.maxUses)));
    const ref = db.collection('promo_codes').doc(code);
    const existing = (await ref.get()).data() as PromoCode | undefined;
    const promo: PromoCode = { code, kind, value: Math.round(value), startsAt, endsAt, maxUses, uses: existing?.uses || 0, active: input.active !== false, ...(clean(input.partnerId, 160) ? { partnerId: clean(input.partnerId, 160) } : {}), note: clean(input.note, 300) };
    await ref.set(promo);
    await audit(admin, existing ? 'PROMO_UPDATED' : 'PROMO_CREATED', code, `Code ${code} : ${kind === 'PERCENT' ? `${promo.value} %` : formatEuros(promo.value / 100)} sur les frais Haven, du ${startsAt} au ${endsAt}${maxUses ? `, ${maxUses} utilisations` : ''}${promo.active ? '' : ' (désactivé)'}.`);
    return promos();
  }

  async function credit(uid: string) { return Number((await db.collection('member_credits').doc(uid).get()).data()?.balanceCents) || 0; }

  /** What a code would give, for the booking window (nothing is reserved). */
  async function check(uid: string, codeInput: unknown) {
    const code = normalizeCode(codeInput);
    const [balance, paid] = await Promise.all([credit(uid), db.collection('bookings').where('tenantId', '==', uid).where('paymentStatus', '==', 'PAID').limit(1).get()]);
    if (!code) return { ok: true, creditCents: balance, message: balance ? `Votre crédit de ${formatEuros(balance / 100)} sera déduit des frais Haven.` : '' };
    if (code.startsWith('PARRAIN-')) {
      const sponsor = (await db.collection('referral_codes').doc(code).get()).data();
      if (!sponsor || sponsor.uid === uid) return { ok: false, creditCents: balance, message: 'Ce code de parrainage n’est pas valable.' };
      if (!paid.empty) return { ok: false, creditCents: balance, message: 'Le parrainage concerne un premier séjour.' };
      return { ok: true, referral: true, creditCents: balance, message: `Code de parrainage reconnu : après ce premier séjour, vous et votre parrain recevrez chacun ${formatEuros(currentRules().referralCreditCents / 100)} de crédit.` };
    }
    const [promo, used] = await Promise.all([db.collection('promo_codes').doc(code).get(), db.collection('promo_redemptions').doc(`${code}_${uid}`).get()]);
    const problem = promoProblem(promo.data() as PromoCode | undefined, parisDateKey(), used.exists);
    if (problem) return { ok: false, creditCents: balance, message: problem };
    const data = promo.data() as PromoCode;
    return { ok: true, creditCents: balance, kind: data.kind, value: data.value, message: `Code ${code} : ${data.kind === 'PERCENT' ? `${data.value} % des frais Haven` : `${formatEuros(data.value / 100)} sur les frais Haven`} en moins.` };
  }

  /**
   * Inside the booking transaction (reads only, before its writes): the discount on Haven's fee for this booking.
   * A wrong code never blocks the booking: it is simply not applied.
   */
  async function quote(transaction: Transaction, uid: string, codeInput: unknown, feeCents: number) {
    const code = normalizeCode(codeInput);
    const [creditSnap] = await Promise.all([transaction.get(db.collection('member_credits').doc(uid))]);
    const balance = Number(creditSnap.data()?.balanceCents) || 0;
    let promo: PromoCode | null = null, sponsorId: string | undefined;
    if (code.startsWith('PARRAIN-')) {
      const [sponsor, paid] = await Promise.all([transaction.get(db.collection('referral_codes').doc(code)), transaction.get(db.collection('bookings').where('tenantId', '==', uid).where('paymentStatus', '==', 'PAID').limit(1))]);
      if (sponsor.exists && sponsor.data()?.uid !== uid && paid.empty) sponsorId = String(sponsor.data()?.uid);
    } else if (code) {
      const [promoSnap, used] = await Promise.all([transaction.get(db.collection('promo_codes').doc(code)), transaction.get(db.collection('promo_redemptions').doc(`${code}_${uid}`))]);
      if (!promoProblem(promoSnap.data() as PromoCode | undefined, parisDateKey(), used.exists)) promo = promoSnap.data() as PromoCode;
    }
    const discount = discountOnFee(feeCents, promo, balance);
    return { ...discount, ...(promo ? { code: promo.code } : {}), ...(sponsorId ? { referralSponsorId: sponsorId } : {}) };
  }

  /** Once a stay is paid: the code is counted, the credit used, and a first stay brought by a sponsor rewards both. */
  async function onPaid(bookingId: string) {
    const ref = db.collection('bookings').doc(bookingId);
    let reward: { sponsorId: string; tenantId: string; cents: number } | null = null;
    await db.runTransaction(async transaction => {
      const booking = (await transaction.get(ref)).data() as Booking | undefined;
      const discount = booking?.discount;
      if (!booking || booking.paymentStatus !== 'PAID' || !discount || discount.settledAt) return;
      const creditRef = db.collection('member_credits').doc(booking.tenantId);
      const [creditSnap, promoSnap, earlier] = await Promise.all([
        transaction.get(creditRef), discount.code ? transaction.get(db.collection('promo_codes').doc(discount.code)) : Promise.resolve(null),
        discount.referralSponsorId ? transaction.get(db.collection('bookings').where('tenantId', '==', booking.tenantId).where('paymentStatus', '==', 'PAID')) : Promise.resolve(null),
      ]);
      const at = new Date().toISOString();
      if (discount.code && promoSnap?.exists) {
        transaction.update(promoSnap.ref, { uses: FieldValue.increment(1) });
        transaction.set(db.collection('promo_redemptions').doc(`${discount.code}_${booking.tenantId}`), { code: discount.code, uid: booking.tenantId, bookingId, cents: discount.promoCents, at });
      }
      if (discount.creditCents) {
        const balance = Number(creditSnap.data()?.balanceCents) || 0;
        transaction.set(creditRef, { balanceCents: Math.max(0, balance - discount.creditCents), history: FieldValue.arrayUnion({ at, cents: -discount.creditCents, reason: `Utilisé pour la réservation ${bookingId}` }) }, { merge: true });
      }
      const firstPaid = earlier && earlier.docs.every(doc => doc.id === bookingId);
      if (discount.referralSponsorId && firstPaid) {
        const cents = rulesOf(booking).referralCreditCents;
        for (const uid of [discount.referralSponsorId, booking.tenantId]) {
          const balanceRef = db.collection('member_credits').doc(uid);
          transaction.set(balanceRef, { balanceCents: FieldValue.increment(cents), history: FieldValue.arrayUnion({ at, cents, reason: uid === booking.tenantId ? 'Parrainage : votre premier séjour' : 'Parrainage : premier séjour de votre filleul' }) }, { merge: true });
        }
        transaction.set(db.collection('referrals').doc(booking.tenantId), { sponsorId: discount.referralSponsorId, tenantId: booking.tenantId, bookingId, cents, at });
        reward = { sponsorId: discount.referralSponsorId, tenantId: booking.tenantId, cents };
      }
      transaction.update(ref, { 'discount.settledAt': at });
    });
    if (reward) {
      const { sponsorId, tenantId, cents } = reward as { sponsorId: string; tenantId: string; cents: number };
      await notice(`referral-${tenantId}-sponsor`, sponsorId, `${formatEuros(cents / 100)} de crédit Haven pour vous`, `La personne que vous avez parrainée vient de payer son premier séjour. ${formatEuros(cents / 100)} de crédit vous attendent : ils seront déduits des frais Haven de votre prochaine réservation.`);
      await notice(`referral-${tenantId}-tenant`, tenantId, `${formatEuros(cents / 100)} de crédit Haven pour votre prochain séjour`, `Merci pour votre premier séjour avec Haven ! Grâce à votre parrainage, ${formatEuros(cents / 100)} de crédit seront déduits des frais Haven de votre prochaine réservation.`);
      deps.notifyMail();
    }
  }

  /** The member's referral code (created the first time it is asked for) and credit. */
  async function myReferral(uid: string) {
    const code = referralCodeOf(uid);
    await db.collection('referral_codes').doc(code).set({ uid, createdAt: new Date().toISOString() }, { merge: true });
    const [balance, referred] = await Promise.all([credit(uid), db.collection('referrals').where('sponsorId', '==', uid).get()]);
    return { code, creditCents: balance, referred: referred.size, rewardCents: currentRules().referralCreditCents };
  }

  // ---- Cities and waiting list ----
  async function cities() {
    const [settings, listings, waitlist, demand] = await Promise.all([db.collection('cities').get(), db.collection('listings').where('status', '==', 'APPROVED').get(), db.collection('waitlist').get(), db.collection('search_demand').get()]);
    const rows = new Map<string, { slug: string; name: string; open: boolean; homes: number; rooms: number; waiting: number; emptySearches: number }>();
    const row = (name: string) => { const slug = citySlug(name); if (!slug) return null; if (!rows.has(slug)) rows.set(slug, { slug, name, open: true, homes: 0, rooms: 0, waiting: 0, emptySearches: 0 }); return rows.get(slug)!; };
    for (const doc of listings.docs) { const item = row(doc.data().city); if (item) { item.homes += 1; item.rooms += (doc.data().rooms || []).length; } }
    for (const doc of waitlist.docs) { if (doc.data().notifiedAt || doc.data().unsubscribedAt) continue; const item = row(doc.data().city); if (item) item.waiting += 1; }
    const since = new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);
    for (const doc of demand.docs) { if (String(doc.data().week) < since) continue; const item = row(doc.data().city); if (item) item.emptySearches += Number(doc.data().count) || 0; }
    for (const doc of settings.docs) { const item = row(doc.data().name || doc.id); if (item) { item.open = doc.data().open !== false; item.name = doc.data().name || item.name; } }
    return [...rows.values()].sort((a, b) => b.homes - a.homes || b.waiting - a.waiting || a.name.localeCompare(b.name, 'fr'));
  }
  async function setCity(admin: AdminActorRef, nameInput: unknown, open: unknown) {
    const name = clean(nameInput, 80), slug = citySlug(name);
    if (!slug || typeof open !== 'boolean') throw new GrowthError('Ville invalide.');
    await db.collection('cities').doc(slug).set({ name, open, updatedAt: new Date().toISOString(), updatedBy: admin.name }, { merge: true });
    await audit(admin, open ? 'CITY_OPENED' : 'CITY_CLOSED', slug, `${name} ${open ? 'ouverte' : 'fermée (« bientôt disponible »)'}.`);
    return cities();
  }
  /** Public: is a city open (closed cities show "bientôt disponible" and the waiting list). */
  async function cityStatus(name: unknown) {
    const slug = citySlug(name);
    if (!slug) return { open: true };
    const doc = await db.collection('cities').doc(slug).get();
    return { open: !doc.exists || doc.data()?.open !== false };
  }

  /** Counted once per week and city, without any personal data. */
  async function recordEmptySearch(cityInput: unknown) {
    const slug = citySlug(cityInput);
    if (!slug) return;
    const now = new Date();
    const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
    await db.collection('search_demand').doc(`${slug}_${monday}`).set({ city: clean(cityInput, 80), slug, week: monday, count: FieldValue.increment(1) }, { merge: true });
  }

  async function joinWaitlist(input: Record<string, unknown>) {
    const email = clean(input.email, 254).toLowerCase(), city = clean(input.city, 80);
    if (!emailOk(email) || !citySlug(city)) throw new GrowthError('Indiquez une adresse e-mail et une ville.');
    if (input.consent !== true) throw new GrowthError('Cochez la case pour accepter d’être prévenu par e-mail.');
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(input.startDate)) ? String(input.startDate) : '', endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(input.endDate)) ? String(input.endDate) : '';
    const id = createHash('sha256').update(`${email}|${citySlug(city)}|${startDate}|${endDate}`).digest('hex').slice(0, 32);
    await db.collection('waitlist').doc(id).set({ id, email, city, startDate, endDate, consentAt: new Date().toISOString(), token: randomBytes(16).toString('hex'), createdAt: new Date().toISOString() }, { merge: true });
    return { ok: true };
  }
  async function leaveWaitlist(token: unknown) {
    if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return false;
    const found = await db.collection('waitlist').where('token', '==', token).get();
    await Promise.all(found.docs.map(doc => doc.ref.update({ unsubscribedAt: new Date().toISOString() })));
    return !found.empty;
  }
  /** Each entry is told once, as soon as a published home of its city (free for its dates) exists. */
  async function notifyWaitlist() {
    const [entries, listings, availability] = await Promise.all([db.collection('waitlist').get(), db.collection('listings').where('status', '==', 'APPROVED').get(), db.collection('booking_availability').get()]);
    const homes = listings.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Listing);
    const taken = availability.docs.map(doc => doc.data() as BookingAvailability);
    const isFree = (listingId: string, start: string, end: string) => { const listing = homes.find(item => item.id === listingId); return Boolean(listing?.rooms?.some(room => isRoomAvailableForStay(room, listing, taken, start, end))); };
    const origin = deps.appOrigin();
    let sent = 0;
    for (const doc of entries.docs) {
      const entry = doc.data();
      if (entry.notifiedAt || entry.unsubscribedAt) continue;
      if (entry.endDate && entry.endDate < parisDateKey()) { await doc.ref.update({ notifiedAt: 'EXPIRED' }); continue; }
      const matches = waitlistMatches(entry as { city: string; startDate?: string; endDate?: string }, homes, isFree);
      if (!matches.length) continue;
      const at = new Date().toISOString();
      const link = origin ? `${origin}/#/search?city=${encodeURIComponent(entry.city)}${entry.startDate ? `&start=${entry.startDate}&end=${entry.endDate}` : ''}` : '';
      const stop = origin ? `${origin}/api/waitlist/unsubscribe?token=${entry.token}` : '';
      await db.collection('reservation_mail_outbox').doc(`waitlist-${doc.id}`).create({ kind: 'DIRECT_MAIL', to: entry.email, subject: `Une chambre est disponible à ${entry.city}`,
        text: `Bonjour,\n\nVous nous aviez demandé de vous prévenir : ${matches.length > 1 ? `${matches.length} logements sont disponibles` : 'un logement est disponible'} à ${entry.city}${entry.startDate ? ` pour vos dates (du ${entry.startDate} au ${entry.endDate})` : ''}.\n\n${link ? `Voir les chambres : ${link}\n\n` : ''}Nous ne vous écrirons plus pour cette demande.${stop ? `\nNe plus être prévenu : ${stop}` : ''}\n\nL’équipe Haven`,
        occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
      await doc.ref.update({ notifiedAt: at });
      sent += 1;
    }
    if (sent) deps.notifyMail();
    return sent;
  }

  // ---- Business development: prospects and partners ----
  const STAGES = ['A_CONTACTER', 'CONTACTE', 'INTERESSE', 'INSCRIT', 'PERDU'] as const;
  async function prospects() { return (await db.collection('prospects').get()).docs.map(doc => doc.data()).sort((a, b) => String(a.nextActionAt || '9').localeCompare(String(b.nextActionAt || '9'))); }
  async function saveProspect(admin: AdminActorRef, input: Record<string, unknown>) {
    const id = typeof input.id === 'string' && ID.test(input.id) ? input.id : randomUUID();
    const name = clean(input.name, 120);
    if (name.length < 2) throw new GrowthError('Indiquez un nom.');
    const stage = (STAGES as readonly string[]).includes(String(input.stage)) ? String(input.stage) : 'A_CONTACTER';
    const ref = db.collection('prospects').doc(id);
    const before = (await ref.get()).data();
    const note = clean(input.note, 1000);
    await ref.set({ id, type: input.type === 'PARTNER' ? 'PARTNER' : 'OWNER', name, company: clean(input.company, 120), city: clean(input.city, 80), email: clean(input.email, 254), phone: clean(input.phone, 30), stage,
      nextActionAt: /^\d{4}-\d{2}-\d{2}$/.test(String(input.nextActionAt)) ? input.nextActionAt : null, partnerCode: normalizeCode(input.partnerCode) || null,
      createdAt: before?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), updatedBy: admin.name,
      ...(note ? { notes: FieldValue.arrayUnion({ at: new Date().toISOString(), by: admin.name, text: note }) } : {}) }, { merge: true });
    return prospects();
  }
  /** Partner requests of the contact form become prospects (once each). */
  async function importPartnerContacts(admin: AdminActorRef) {
    const contacts = await db.collection('contact_requests').get();
    let added = 0;
    for (const doc of contacts.docs) {
      const contact = doc.data();
      if (!/partenaire|partner/i.test(`${contact.subject || ''} ${contact.type || ''}`)) continue;
      const ref = db.collection('prospects').doc(`contact_${doc.id}`);
      if ((await ref.get()).exists) continue;
      await ref.set({ id: ref.id, type: 'PARTNER', name: contact.name || 'Partenaire', company: contact.company || '', city: contact.city || '', email: contact.email || '', phone: contact.phone || '', stage: 'A_CONTACTER', nextActionAt: null, partnerCode: null,
        createdAt: contact.timestamp || new Date().toISOString(), updatedAt: new Date().toISOString(), updatedBy: admin.name, notes: [{ at: contact.timestamp || '', by: 'Formulaire', text: String(contact.message || '').slice(0, 1000) }] });
      added += 1;
    }
    return { added, prospects: await prospects() };
  }

  // ---- Marketing consent and campaigns ----
  async function secret() {
    const ref = db.collection('system_secrets').doc('marketing');
    const existing = (await ref.get()).data()?.value;
    if (existing) return String(existing);
    const value = randomBytes(32).toString('hex');
    await ref.set({ value }, { merge: true });
    return value;
  }
  const unsubscribeLink = async (uid: string) => {
    const origin = deps.appOrigin();
    if (!origin) return '';
    const token = createHmac('sha256', await secret()).update(uid).digest('hex').slice(0, 32);
    return `${origin}/api/marketing/unsubscribe?u=${encodeURIComponent(uid)}&t=${token}`;
  };
  async function setConsent(uid: string, granted: unknown) {
    if (typeof granted !== 'boolean') throw new GrowthError('Choix invalide.');
    await db.collection('users').doc(uid).set({ marketingConsent: { granted, at: new Date().toISOString(), source: 'Mon compte' } }, { merge: true });
    return { granted };
  }
  async function unsubscribe(uid: unknown, token: unknown) {
    if (typeof uid !== 'string' || !ID.test(uid) || typeof token !== 'string') return false;
    const expected = createHmac('sha256', await secret()).update(uid).digest('hex').slice(0, 32);
    if (token !== expected) return false;
    await db.collection('users').doc(uid).set({ marketingConsent: { granted: false, at: new Date().toISOString(), source: 'Lien de désinscription' } }, { merge: true });
    return true;
  }

  type Segment = 'ALL' | 'TENANTS' | 'OWNERS';
  /** Members a campaign goes to: marketing campaigns only to members who agreed; service messages to every active member. */
  async function audience(segment: Segment, city: string, service: boolean) {
    const [users, listings, bookings] = await Promise.all([db.collection('users').where('status', 'in', ['APPROVED', 'PENDING']).get(), db.collection('listings').get(), db.collection('bookings').where('paymentStatus', '==', 'PAID').get()]);
    const owners = new Set(listings.docs.map(doc => doc.data().ownerId));
    const tenants = new Set(bookings.docs.map(doc => doc.data().tenantId));
    const slug = citySlug(city);
    return users.docs.filter(doc => doc.data().role !== 'ADMIN' && doc.data().email && (service || doc.data().marketingConsent?.granted === true)
      && (segment === 'ALL' || (segment === 'OWNERS' ? owners.has(doc.id) : tenants.has(doc.id))) && (!slug || citySlug(doc.data().city || doc.data().residenceCity) === slug)).map(doc => doc.id);
  }
  async function campaignPreview(input: Record<string, unknown>) {
    const recipients = await audience((['ALL', 'TENANTS', 'OWNERS'].includes(String(input.segment)) ? input.segment : 'ALL') as Segment, clean(input.city, 80), input.service === true);
    return { recipients: recipients.length };
  }
  async function sendCampaign(admin: AdminActorRef, input: Record<string, unknown>, test: boolean) {
    const subject = clean(input.subject, 150), text = typeof input.text === 'string' ? input.text.trim().slice(0, 8000) : '';
    if (subject.length < 3 || text.length < 20) throw new GrowthError('Objet et message requis.');
    const service = input.service === true;
    const recipients = test ? [admin.uid] : await audience((['ALL', 'TENANTS', 'OWNERS'].includes(String(input.segment)) ? input.segment : 'ALL') as Segment, clean(input.city, 80), service);
    const id = randomUUID();
    for (const uid of recipients) {
      const stop = service || test ? '' : await unsubscribeLink(uid);
      await notice(`campaign-${id}-${uid}`, uid, `${test ? '[TEST] ' : ''}${subject}`, `${text}${stop ? `\n\nVous recevez ce message car vous avez accepté les nouvelles de Haven. Se désinscrire : ${stop}` : ''}`);
    }
    if (!test) {
      await db.collection('campaigns').doc(id).set({ id, subject, text, segment: input.segment || 'ALL', city: clean(input.city, 80), service, recipients: recipients.length, sentAt: new Date().toISOString(), sentBy: admin.name });
      await audit(admin, service ? 'SERVICE_MESSAGE_SENT' : 'CAMPAIGN_SENT', id, `« ${subject} » envoyé à ${recipients.length} membre(s).`);
    }
    deps.notifyMail();
    return { sent: recipients.length };
  }
  async function campaigns() { return (await db.collection('campaigns').get()).docs.map(doc => doc.data()).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt))); }

  /** Reminder for a booking that expired unpaid in the last day, to members who accepted Haven's news (once). */
  async function remindAbandoned() {
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const expired = await db.collection('bookings').where('expiredAt', '>=', since).get();
    let sent = 0;
    for (const doc of expired.docs) {
      const booking = doc.data() as Booking;
      const user = (await db.collection('users').doc(booking.tenantId).get()).data();
      if (user?.marketingConsent?.granted !== true) continue;
      const stop = await unsubscribeLink(booking.tenantId);
      await db.collection('reservation_mail_outbox').doc(`abandon-${doc.id}`).create({ kind: 'MEMBER_NOTICE', userId: booking.tenantId, subject: `Votre réservation à « ${booking.listingTitle || 'Haven'} » n’est pas finalisée`,
        text: `Votre réservation du ${booking.startDate} au ${booking.endDate} n’a pas été réglée à temps et la chambre a été libérée. Elle est peut-être encore disponible : retrouvez-la sur Haven.${stop ? `\n\nSe désinscrire des nouvelles de Haven : ${stop}` : ''}`,
        occurredAt: new Date().toISOString(), status: 'PENDING', attempts: 0, nextAttemptAt: new Date().toISOString() }).then(() => { sent += 1; }).catch(() => undefined);
    }
    if (sent) deps.notifyMail();
    return sent;
  }

  return { promos, savePromo, check, quote, onPaid, myReferral, credit, cities, setCity, cityStatus, recordEmptySearch, joinWaitlist, leaveWaitlist, notifyWaitlist, prospects, saveProspect, importPartnerContacts, setConsent, unsubscribe, campaignPreview, sendCampaign, campaigns, remindAbandoned };
}
