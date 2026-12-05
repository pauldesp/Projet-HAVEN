import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Booking, Listing } from '../types';
import { highDemand, inconsistencies, isBadReview, missingInventories, periodStats, priceAdvice, repeatedProblems } from './growth';
import { occupancy } from './flatshare';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 8, operations: switches for sensitive features and maintenance mode, the information banner (never on the
 * home page, which is locked), the editable help questions, automatic alerts to the team with a test mode and a
 * history, statistics by period, price advice per home.
 */
export class OperationsError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}
export interface SiteSwitches { bookingsOpen: boolean; paymentsOpen: boolean; listingSubmissionsOpen: boolean; maintenance: boolean; maintenanceMessage: string }
export interface SiteBanner { active: boolean; text: string; tone: 'INFO' | 'WARNING'; until: string | null }
export const DEFAULT_SWITCHES: SiteSwitches = { bookingsOpen: true, paymentsOpen: true, listingSubmissionsOpen: true, maintenance: false, maintenanceMessage: '' };

export type AlertRule = 'MISSING_INVENTORY' | 'REPEATED_PROBLEMS' | 'BAD_REVIEW' | 'INCONSISTENCY' | 'HIGH_DEMAND';
export const ALERT_RULES: Record<AlertRule, { label: string; every: string }> = {
  MISSING_INVENTORY: { label: 'État des lieux manquant 24 h après l’arrivée ou le départ', every: 'Toutes les heures' },
  REPEATED_PROBLEMS: { label: '3 incidents ou signalements en 30 jours sur un logement', every: 'Toutes les heures' },
  BAD_REVIEW: { label: 'Avis de 2/5 ou moins', every: 'Toutes les heures' },
  INCONSISTENCY: { label: 'Incohérences séjours, calendrier et paiements', every: 'Une fois par jour' },
  HIGH_DEMAND: { label: '10 recherches sans résultat ou plus en une semaine sur une ville', every: 'Une fois par jour' },
};

export function createOperations(deps: {
  db: Firestore;
  /** Opens an alert file in the support (urgent task, e-mail to the team), once per key. */
  raiseAlert: (input: { id: string; title: string; detail: string; bookingId?: string; memberIds?: string[] }) => Promise<boolean>;
}) {
  const { db } = deps;
  const switchesRef = db.collection('site_settings').doc('switches');
  const bannerRef = db.collection('site_settings').doc('banner');
  const audit = async (admin: AdminActorRef, action: string, summary: string) => {
    const ref = db.collection('admin_audit').doc();
    await ref.set({ id: ref.id, actorId: admin.uid, actorName: admin.name, action, category: 'SETTINGS', targetType: 'SETTINGS', targetId: action, summary, createdAt: new Date().toISOString() });
  };

  // ---- Switches, maintenance and banner ----
  let cache: { at: number; switches: SiteSwitches; banner: SiteBanner | null } | null = null;
  async function siteStatus() {
    if (cache && Date.now() - cache.at < 30_000) return cache;
    const [switches, banner] = await Promise.all([switchesRef.get(), bannerRef.get()]);
    const current = banner.data() as SiteBanner | undefined;
    const live = current?.active && current.text && (!current.until || current.until >= parisDateKey()) ? current : null;
    cache = { at: Date.now(), switches: { ...DEFAULT_SWITCHES, ...(switches.data() || {}) }, banner: live };
    return cache;
  }
  async function assertOpen(feature: 'bookingsOpen' | 'paymentsOpen' | 'listingSubmissionsOpen') {
    const { switches } = await siteStatus();
    if (switches.maintenance) throw new OperationsError(switches.maintenanceMessage || 'Haven est en maintenance pour quelques instants. Réessayez un peu plus tard.', 503);
    if (!switches[feature]) throw new OperationsError(feature === 'paymentsOpen' ? 'Les paiements sont momentanément suspendus. Réessayez un peu plus tard.' : feature === 'bookingsOpen' ? 'Les réservations sont momentanément suspendues. Réessayez un peu plus tard.' : 'La publication d’annonces est momentanément suspendue.', 503);
  }
  async function setSwitches(admin: AdminActorRef, input: Partial<SiteSwitches>) {
    const next: SiteSwitches = { ...DEFAULT_SWITCHES, ...(await siteStatus()).switches };
    for (const key of ['bookingsOpen', 'paymentsOpen', 'listingSubmissionsOpen', 'maintenance'] as const) if (typeof input[key] === 'boolean') next[key] = input[key]!;
    if (typeof input.maintenanceMessage === 'string') next.maintenanceMessage = input.maintenanceMessage.trim().slice(0, 300);
    await switchesRef.set({ ...next, updatedAt: new Date().toISOString(), updatedBy: admin.name });
    cache = null;
    await audit(admin, 'SITE_SWITCHES', `Réservations ${next.bookingsOpen ? 'ouvertes' : 'suspendues'}, paiements ${next.paymentsOpen ? 'ouverts' : 'suspendus'}, publications ${next.listingSubmissionsOpen ? 'ouvertes' : 'suspendues'}, maintenance ${next.maintenance ? 'ACTIVE' : 'arrêtée'}.`);
    return (await siteStatus()).switches;
  }
  async function setBanner(admin: AdminActorRef, input: Partial<SiteBanner>) {
    const banner: SiteBanner = { active: input.active === true, text: String(input.text || '').trim().slice(0, 240), tone: input.tone === 'WARNING' ? 'WARNING' : 'INFO', until: /^\d{4}-\d{2}-\d{2}$/.test(String(input.until)) ? String(input.until) : null };
    if (banner.active && banner.text.length < 5) throw new OperationsError('Écrivez le message du bandeau.');
    await bannerRef.set({ ...banner, updatedAt: new Date().toISOString(), updatedBy: admin.name });
    cache = null;
    await audit(admin, 'SITE_BANNER', banner.active ? `Bandeau affiché : « ${banner.text} »${banner.until ? ` jusqu’au ${banner.until}` : ''}.` : 'Bandeau retiré.');
    return banner;
  }
  async function bannerSettings() { return { ...((await bannerRef.get()).data() || { active: false, text: '', tone: 'INFO', until: null }) } as SiteBanner; }

  // ---- Help questions ----
  const helpRef = db.collection('help_content').doc('faq');
  async function help() { const data = (await helpRef.get()).data(); return data?.questions ? { questions: data.questions as { theme: string; q: string; a: string }[], updatedAt: data.updatedAt as string, updatedBy: data.updatedBy as string } : null; }
  async function saveHelp(admin: AdminActorRef, questions: unknown) {
    if (!Array.isArray(questions) || questions.length > 200) throw new OperationsError('Liste de questions invalide.');
    const clean = questions.map(item => ({ theme: String(item?.theme || '').slice(0, 20), q: String(item?.q || '').trim().slice(0, 300), a: String(item?.a || '').trim().slice(0, 4000) })).filter(item => item.q && item.a);
    await helpRef.set({ questions: clean, updatedAt: new Date().toISOString(), updatedBy: admin.name });
    await audit(admin, 'HELP_UPDATED', `Centre d’aide : ${clean.length} questions publiées.`);
    return help();
  }

  // ---- Automatic alerts ----
  const rulesRef = db.collection('site_settings').doc('alert_rules');
  async function alertSettings(): Promise<Record<AlertRule, boolean>> {
    const data = (await rulesRef.get()).data() || {};
    return Object.fromEntries((Object.keys(ALERT_RULES) as AlertRule[]).map(rule => [rule, data[rule] !== false])) as Record<AlertRule, boolean>;
  }
  async function setAlert(admin: AdminActorRef, rule: unknown, enabled: unknown) {
    if (!(String(rule) in ALERT_RULES) || typeof enabled !== 'boolean') throw new OperationsError('Règle invalide.');
    await rulesRef.set({ [String(rule)]: enabled }, { merge: true });
    await audit(admin, 'ALERT_RULE', `${ALERT_RULES[rule as AlertRule].label} : ${enabled ? 'activée' : 'désactivée'}.`);
    return alertSettings();
  }

  /** What each rule finds now. In test mode nothing is opened and nobody is warned. */
  async function findAlerts(rules: AlertRule[]) {
    const needs = (rule: AlertRule) => rules.includes(rule);
    const [bookings, incidents, reports, reviews, availability, demand] = await Promise.all([
      needs('MISSING_INVENTORY') || needs('INCONSISTENCY') ? db.collection('bookings').where('paymentStatus', '==', 'PAID').get() : null,
      needs('REPEATED_PROBLEMS') ? db.collection('incidents').where('createdAt', '>=', new Date(Date.now() - 31 * 86_400_000).toISOString()).get() : null,
      needs('REPEATED_PROBLEMS') ? db.collection('reports').where('timestamp', '>=', new Date(Date.now() - 31 * 86_400_000).toISOString()).get() : null,
      needs('BAD_REVIEW') ? db.collection('reviews').where('createdAt', '>=', new Date(Date.now() - 14 * 86_400_000).toISOString()).get() : null,
      needs('INCONSISTENCY') ? db.collection('booking_availability').get() : null,
      needs('HIGH_DEMAND') ? db.collection('search_demand').where('week', '>=', new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)).get() : null,
    ]);
    const stays = (bookings?.docs || []).map(doc => ({ ...doc.data(), id: doc.id }) as Booking);
    const found: { rule: AlertRule; id: string; title: string; detail: string; bookingId?: string; memberIds?: string[] }[] = [];
    if (needs('MISSING_INVENTORY')) for (const item of missingInventories(stays)) {
      const booking = stays.find(stay => stay.id === item.bookingId)!;
      found.push({ rule: 'MISSING_INVENTORY', id: `ALERT_INVENTORY_${item.kind}_${item.bookingId}`, title: `État des lieux ${item.kind === 'IN' ? 'd’entrée' : 'de sortie'} manquant`, detail: `${booking.listingTitle || 'Logement'} · ${booking.roomName || 'Chambre'} · ${item.kind === 'IN' ? `arrivée le ${booking.startDate}` : `départ le ${booking.endDate}`}`, bookingId: item.bookingId, memberIds: [booking.tenantId] });
    }
    if (needs('REPEATED_PROBLEMS')) for (const item of repeatedProblems([...(incidents?.docs || []).map(doc => ({ listingId: doc.data().listingId, at: doc.data().createdAt })), ...(reports?.docs || []).map(doc => ({ listingId: doc.data().listingId, at: doc.data().timestamp }))])) {
      found.push({ rule: 'REPEATED_PROBLEMS', id: `ALERT_REPEATED_${item.listingId}_${parisDateKey().slice(0, 7)}`, title: 'Problèmes répétés sur un logement', detail: `${item.count} incidents ou signalements en 30 jours (logement ${item.listingId}).` });
    }
    if (needs('BAD_REVIEW')) for (const doc of reviews?.docs || []) if (isBadReview(doc.data())) found.push({ rule: 'BAD_REVIEW', id: `ALERT_REVIEW_${doc.id}`, title: `Avis de ${doc.data().rating}/5`, detail: String(doc.data().comment || '').slice(0, 300) });
    if (needs('INCONSISTENCY')) for (const item of inconsistencies(stays, (availability?.docs || []).map(doc => doc.data() as never))) found.push({ rule: 'INCONSISTENCY', id: `ALERT_${item.kind}_${item.bookingId}`, title: 'Incohérence à vérifier', detail: item.detail, bookingId: item.bookingId });
    if (needs('HIGH_DEMAND')) {
      const byCity: Record<string, number> = {};
      for (const doc of demand?.docs || []) byCity[doc.data().city] = (byCity[doc.data().city] || 0) + (Number(doc.data().count) || 0);
      for (const item of highDemand(byCity)) found.push({ rule: 'HIGH_DEMAND', id: `ALERT_DEMAND_${item.city.replace(/[^a-zA-Z0-9]/g, '')}_${parisDateKey().slice(0, 8)}`, title: `Forte demande à ${item.city}`, detail: `${item.count} recherches sans résultat cette semaine : pensez à démarcher des propriétaires.` });
    }
    return found;
  }

  async function testAlerts(rules: unknown) {
    const list = Array.isArray(rules) ? rules.filter(rule => String(rule) in ALERT_RULES) as AlertRule[] : Object.keys(ALERT_RULES) as AlertRule[];
    return { found: await findAlerts(list) };
  }

  /** Runs the switched-on rules; each finding opens one alert file (never twice) and is kept in the history. */
  async function runAlerts(kind: 'HOURLY' | 'DAILY') {
    const settings = await alertSettings();
    const rules = (Object.keys(ALERT_RULES) as AlertRule[]).filter(rule => settings[rule] && (kind === 'DAILY' ? ['INCONSISTENCY', 'HIGH_DEMAND'].includes(rule) : !['INCONSISTENCY', 'HIGH_DEMAND'].includes(rule)));
    if (!rules.length) return 0;
    const found = await findAlerts(rules);
    let opened = 0;
    for (const item of found) if (await deps.raiseAlert(item)) opened += 1;
    const id = randomUUID();
    await db.collection('automation_runs').doc(id).set({ id, kind, rules, found: found.length, opened, at: new Date().toISOString() });
    return opened;
  }
  async function runs() { return (await db.collection('automation_runs').orderBy('at', 'desc').limit(30).get()).docs.map(doc => doc.data()); }

  // ---- Statistics and price advice ----
  async function stats(from: string, to: string, includeTests = true) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to <= from || Date.parse(to) - Date.parse(from) > 400 * 86_400_000) throw new OperationsError('Période invalide (13 mois au plus).');
    const [bookings, listings] = await Promise.all([db.collection('bookings').get(), db.collection('listings').get()]);
    return periodStats(bookings.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking).filter(item => includeTests || !(item.paymentIsTest || item.paymentProvider === 'SIMULATION')), listings.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Listing), from, to);
  }
  async function advice(listingId: string) {
    const [listingSnap, all, bookings] = await Promise.all([db.collection('listings').doc(listingId).get(), db.collection('listings').get(), db.collection('bookings').where('listingId', '==', listingId).get()]);
    if (!listingSnap.exists) throw new OperationsError('Logement introuvable.', 404);
    const listing = { ...listingSnap.data(), id: listingId } as Listing;
    const today = parisDateKey();
    const rate = occupancy(listing, bookings.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking), new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10), today).rate;
    return { occupancy: rate, rooms: priceAdvice(listing, all.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Listing), rate) };
  }

  return { siteStatus, assertOpen, setSwitches, setBanner, bannerSettings, help, saveHelp, alertSettings, setAlert, testAlerts, runAlerts, runs, stats, advice };
}
