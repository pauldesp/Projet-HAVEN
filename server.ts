import { assignBookingReference, assignMissingBookingReferences } from './services/bookingReferenceServer';
import { currentRules, rulesAt, serviceFee, setCurrentRules, validateRules, RulesError, type RulesVersion } from './services/businessRules';
import { createStripeConnect, ConnectError } from './services/stripeConnectServer';
import { createRecurringSeries, SeriesError } from './services/recurringSeriesServer';
import { isLaterSeriesStay } from './services/recurringInstallments';
import { isTeamMailKind, teamAlertMailJob, teamMailDisposition, teamMailRecipient, teamNotificationEmail, teamReportMailJob, teamReportToAnnounce, type TeamMailData, type TeamMailJob } from './services/teamMail';
import { isOwnerMailKind, ownerMailDisposition, ownerMailId, ownerMailJob, ownerNotificationEmail, type OwnerMailData, type OwnerMailJob } from './services/ownerMail';
import { CONTENT_SECURITY_POLICY } from './services/contentSecurityPolicy';
import { createSystemHealth } from './services/systemHealth';
import { buildMemberFile } from './services/memberFile';
import { AdminFinanceError, createAdminFinances } from './services/adminFinancesServer';
import { createAdminModeration } from './services/adminModerationServer';
import { createErrorTracking } from './services/errorTrackingServer';
import { createRateGuard } from './services/errorTracking';
import { createAnalytics } from './services/analyticsServer';
import { ArticleError, createArticles, toSummary } from './services/articlesServer';
import { articlePageResponse, renderArticle, renderArticleList, renderFeed, renderNotFound, renderRobots, renderSitemap } from './services/articlePages';
import { ARTICLE_CATEGORIES } from './services/articles';
import { parisDayAndHour } from './services/analytics';
import { CONNECT_POLICY_VERSION, DEPOSIT_POLICY } from './services/stripeConnect';
import { normalizePlatformFeedback } from './services/platformFeedback';
import { normalizeRoomGuide, normalizeRoomGuides } from './services/roomGuide';
import { CLEANING_POLICY_VERSION, assertCleaningPolicyAccepted } from './services/cleaningPolicy';
import { normalizePracticalInfo, releasedStayGuide, formatStayGuide } from './services/stayGuide';
import { normalizeResidence, hasRequiredResidence, validResidenceDocument } from './services/residence';
import { publicTenantProfile, validateCommunityProfile } from './services/publicProfile';
import { nextAuthMailLimit, sendAuthActionMail, type AuthMailLimit } from './services/authMail';
import { resendTemplatesEnabled, reservationResendTemplate, tenantResendTemplate, ownerResendTemplate, teamResendTemplate, selectMailContent, type ResendTemplate, type AuthMailKind } from './services/resendTemplates';
import { accountDecisionMail, cancellationMail, reviewInvitationMail, isTenantMailKind, isSeriesMailKind, tenantMailDisposition, tenantNotificationEmail, type TenantMailJob, type SeriesMailContext } from './services/tenantMail';
import { canSendReservationRecipient, initialReservationMailJobs, isOccupantMailKind, occupantStayEmail, reservationMailJob, reservationMailDisposition, reservationLifecycleEmail, reservationEmailConfiguration, withLayout, type ReservationMailJob } from './services/reservationMail';
import { createOccupantToken, hashOccupantToken, isWellFormedOccupantToken, occupantAccessProblem, occupantAccessRecord, OCCUPANT_LINK_RESEND_MINUTES, type OccupantAccess } from './services/occupantAccess';
import { stayLocalDate } from './services/inventoryTiming';
import { createReservationConfirmation, canReleaseArrivalInstructions, type ReservationConfirmation } from './services/reservationFulfillment';
import { paymentReceiptPdf } from './services/paymentReceiptPdf';
import { getPaymentMode, getConnectConfiguration, PaymentConfigurationError } from './services/paymentConfiguration';
import { preparePaymentConfirmation, simulationSessionId, type PaymentReceipt } from './services/paymentCheckout';
import { isOwnerBookingVisible } from './services/bookingVisibility';
import { BookingLifecycleError, bookingDeadline, isBookingExpired, assertBookingPayable, prepareInventoryReport, recoverInventoryReport } from './services/bookingLifecycle';
import { hasVerificationException, hasTrustedVerificationException, prepareVerificationException, VerificationExceptionError } from './services/verificationException';
import { MAX_STAY_MESSAGE, MAX_STAY_NIGHTS, countNights, isBookableStay, longestContinuousNights, parisDateKey } from './services/stay';
import { getCancellationTerms } from './services/cancellationPolicy';
import { isStayReviewWindowOpen } from './services/reviewPolicy';
import { hasCompleteVerificationDetails, hasRequiredPhoneNumber, isVerificationReadyToSubmit } from './services/profileVerification';
import type { Booking, BookingAvailability, BookingSeries, Incident, Listing, Message, OwnerPayout, Report, Room } from './types';
import { createChatMessage } from './services/chatMessage';
import { isRoomAvailableForStay, publicAvailabilityItem } from './services/availability';
import { requiredNightsForStay } from './services/gapStay';
import { canConfirmEmailOwnership } from './services/emailOwnership';
import { preparePersonalDetails, preparePhoneForVerification } from './services/accountProfileMutation';
import { normalizeAccountIdentifier, resolveAccountEntry } from './services/accountEntry';
import { assertAccountTermsConsent, selectAccountTerms } from './services/accountTerms';
import { normalizePhoneForVerification } from './services/phoneVerification';
import { createApiRequestBodyParser } from './services/apiRequestBody';
import { MAIL_PROBLEM_STATUSES, MAIL_STATUSES } from './services/adminMonitoring';
import { HAVEN_TEAM, havenThreadKey, havenThreadMessage, teamFirstName } from './services/havenThread';
import { routeStayIssue, bindStayIssueToBooking, reportedHousemates, assertReportedAreHousemates } from './services/stayIssueRouting';
import { buildAuditTargetSnapshot } from './services/auditPresentation';
import { ReportFollowUpError, prepareReportFollowUp } from './services/reportFollowUp';
import { IncidentEscalationError, prepareIncidentEscalation } from './services/incidentMonitoring';
import { OwnerIncidentError, prepareOwnerIncidentUpdate } from './services/ownerIncident';
import { ListingReviewError, prepareListingReview } from './services/listingReview';
import { MemberApprovalError, prepareMemberApproval, prepareMemberModeration } from './services/memberApproval';
import { buildHousematePreviews, eligibleHousemateBookings, canViewBookingHousemates } from './services/housemates';
import type { HousemateProfile } from './services/housemates';
import { execSync } from 'child_process';
import express from "express";
import path from "path";
import { describeProductionConfiguration } from './services/productionConfiguration';
import { createDamageDeposit } from './services/damageDepositServer';
import { damageMailContent, damageMailDisposition, isDamageMailJob, type DamageMailJob } from './services/damageMail';
import { caseGuidance, pickPreviousStay, pickPreviousHomeStays, type CaseMember, type CaseSettlement, type ReportCase } from './services/reportCase';
import { DAMAGE_DEPOSIT_CONSENT_TEXT, DAMAGE_DEPOSIT_POLICY, DamageClaimError, assertDamageDepositAccepted } from './services/damageDeposit';
import { assertResidenceDeclared, residenceDeclarationRecord } from './services/residenceDeclaration';
import { OccupantError, guardianDeclarationRecord, normalizeOccupant, type Occupant } from './services/occupant';
import { Resend } from "resend";
import Stripe from "stripe";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { storeAvatarPhoto, storeListingPhoto } from "./services/listingPhotosServer";
import { isAvatarColor } from "./services/avatar";
import { ACCESS_REMINDER_FIELDS, accessReminderDue, accessReminderMessage } from "./services/accessReminder";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { backgroundTasksEnabled } from "./services/backgroundTasks";
import { checkinReminderDue, checkinReminderMessage } from './services/checkinReminder';
import { adminRoleOf, isAdminRole, roleCan, type AdminPermission, type AdminRole } from "./services/adminRoles";
import { acknowledge as acknowledgeNotifications, adminInbox } from './services/adminInboxServer';
import { createBookingChanges, isBookingChangeMailJob } from './services/bookingChangesServer';
import { BookingChangeError } from './services/bookingChanges';
import { createFinanceControl } from './services/financeControlServer';
import { InvoicingError } from './services/invoicing';
import { createSupport, isSupportMailJob, SupportError } from './services/supportServer';
import { createFlatshare, FlatshareError } from './services/flatshareServer';
import { ComplianceError, createCompliance } from './services/complianceServer';
import { createGrowth, GrowthError } from './services/growthServer';
import { createSponsorship } from './services/sponsorshipServer';
import { createOperations, OperationsError } from './services/operationsServer';
import { bookingContractPdf } from './services/bookingContractPdf';
import { AWAITING_PAYOUTS_MESSAGE, newPayoutWait, payoutWaitOutcome, type ListingPayoutWait } from "./services/listingPayoutWait";
import type { DocumentReference } from "firebase-admin/firestore";
import type { NextFunction, Request, Response } from "express";
import productionFirebaseConfig from "./firebase-applet-config.json" with { type: "json" };
import { readFileSync } from "node:fs";
// HAVEN_FIREBASE=dev points the Mac at a separate development Firebase project (firebase-applet-config.dev.json), so tests
// never touch real members, payments or identity documents. The live site always uses the production project.
const firebaseConfig: typeof productionFirebaseConfig = (() => {
  if (process.env.HAVEN_FIREBASE !== 'dev') return productionFirebaseConfig;
  if (process.env.NODE_ENV === 'production') throw new Error('HAVEN_FIREBASE=dev est réservé au Mac de développement.');
  try { return JSON.parse(readFileSync(new URL('./firebase-applet-config.dev.json', import.meta.url), 'utf8')); }
  catch { throw new Error('HAVEN_FIREBASE=dev : le fichier firebase-applet-config.dev.json est introuvable (voir docs/DEVELOPPEMENT-PRODUCTION.md).'); }
})();
import { createHash, randomUUID } from "node:crypto";
import helmet from "helmet";
import compression from "compression";
import { CONNECT_ON_BEHALF_POLICY, cancellationRefundBearer, onBehalfChargeData, refundOptionsFor } from './services/onBehalfPayments';
import { rateLimit } from "express-rate-limit";
import { TaxProfileError, hostStatusLabel, isTaxProfileComplete, maskedTaxProfile, normalizeTaxProfile, type OwnerTaxProfile } from './services/ownerTaxProfile';
import { dueReminder, newTaxRequest, type OwnerTaxRequest } from './services/ownerTaxRequest';
import { ownerTaxRequestEmail } from './services/ownerTaxMail';

let stripeClient: Stripe | null = null;
const adminApp = getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
/** Firebase Storage space of the site: Paris (europe-west9) since 15 December 2026, named in firebase-applet-config.json. */
const listingPhotoBucket = () => getStorage(adminApp).bucket(process.env.FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket || `${firebaseConfig.projectId}.firebasestorage.app`);
const normalizeEmail = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const verificationLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });
// Back-office routes have their own, wider limit (below): an administrator opening a few tabs easily makes 30 calls a
// minute, and every one of these routes also requires an administrator session with its second factor.
const isAdminApi = (req: Request) => req.originalUrl.startsWith('/api/admin/');
// Reading a member's file documents (identity, address, residence) is back-office work too: same wider limit.
// These routes still require a session and check the role; each identity opening is logged.
const MEMBER_DOCUMENT_READ = /^\/api\/users\/[^/]+\/(residence|identity-document|identity-document-back|proof-of-address)$/;
const isMemberDocumentRead = (req: Request) => req.method === 'GET' && MEMBER_DOCUMENT_READ.test(req.path);
const sensitiveApiLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, skip: req => isAdminApi(req) || isMemberDocumentRead(req) });
const adminApiLimiter = rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false });
const emailFrom = process.env.EMAIL_FROM?.trim() || "Haven <onboarding@resend.dev>";
const emailReplyTo = process.env.EMAIL_REPLY_TO?.trim() || undefined;
const isProduction = process.env.NODE_ENV === "production";

function getEmailProvider() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { error: "Le service d’envoi d’e-mails n’est pas configuré." } as const;
  if (isProduction && emailFrom.includes("onboarding@resend.dev")) {
    return { error: "L’expéditeur professionnel des e-mails n’est pas encore configuré." } as const;
  }
  return { resend: new Resend(apiKey) } as const;
}

interface AuthenticatedRequest extends Request { user?: { uid: string; email?: string; authTime?: number; token?: string; secondFactor?: string } }

type AdminActor = { uid: string; name: string; level: 'PRIMARY' | 'STANDARD'; role: AdminRole };

const sendApiError = (res: Response, status: number, message: string) => {
  res.status(status).json({ error: message, code: String(status) });
};

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return sendApiError(res, 401, "Authentification requise");
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const profile = await adminDb.collection('users').doc(decoded.uid).get();
    if (profile.data()?.status === 'BANNED') return sendApiError(res, 403, 'Ce compte est banni. Contactez Haven pour toute question.');
    req.user = { uid: decoded.uid, email: decoded.email, authTime: decoded.auth_time, token, secondFactor: decoded.firebase?.sign_in_second_factor };
    next();
  } catch {
    return sendApiError(res, 401, "Session invalide ou expirée");
  }
}

async function getAdminActor(req: AuthenticatedRequest): Promise<AdminActor | null> {
  if (!req.user?.uid) return null;
  const profile = await adminDb.collection('users').doc(req.user.uid).get();
  const data = profile.data();
  if (!profile.exists || data?.role !== 'ADMIN') return null;
  const name = [data.firstName, data.lastName].filter(Boolean).join(' ').trim() || data.email || 'Administrateur HAVEN';
  return { uid: req.user.uid, name, level: data.adminLevel === 'PRIMARY' ? 'PRIMARY' : 'STANDARD', role: adminRoleOf(data) || 'LECTURE' };
}

/** Sessions of an administrator whose access was withdrawn are refused at once (tokens revoked by the server). */
async function adminSessionIsLive(req: AuthenticatedRequest) {
  if (!req.user?.token) return false;
  try { await adminAuth.verifyIdToken(req.user.token, true); return true; } catch { return false; }
}

/** Every admin route names what it needs; the role of the administrator decides (services/adminRoles.ts). */
async function requireAdmin(req: AuthenticatedRequest, res: Response, permission: AdminPermission = 'admin.read'): Promise<AdminActor | null> {
  const actor = await getAdminActor(req);
  if (!actor) { sendApiError(res, 403, 'Accès administrateur requis'); return null; }
  if (!await adminSessionIsLive(req)) { sendApiError(res, 401, 'Session expirée ou révoquée. Reconnectez-vous.'); return null; }
  // Back office sessions must be opened with the authenticator code (second factor).
  if (!req.user?.secondFactor) { sendApiError(res, 403, 'Double authentification requise : reconnectez-vous avec le code de votre application.'); return null; }
  if (!roleCan(actor.role, permission)) { sendApiError(res, 403, 'Votre rôle d’administrateur ne permet pas cette action.'); return null; }
  return actor;
}

async function requirePrimaryAdmin(req: AuthenticatedRequest, res: Response): Promise<AdminActor | null> {
  return requireAdmin(req, res, 'governance');
}

const IDENTITY_FRONTS = 'identity_document_fronts';

/** An administrator opening a member's identity or supporting document: role checked, opening logged without the document itself. */
async function identityViewer(req: AuthenticatedRequest, res: Response, memberId: string, what: string): Promise<AdminActor | null> {
  const actor = await requireAdmin(req, res, 'identity.view');
  if (!actor) return null;
  await writeAdminAudit(actor, { action: 'IDENTITY_DOCUMENT_VIEWED', category: 'USER', targetType: 'USER', targetId: memberId, summary: `Consultation : ${what}.` });
  return actor;
}

/** For routes shared with members: the administrator if their role allows it, otherwise null (no answer sent). */
async function adminWith(req: AuthenticatedRequest, permission: AdminPermission): Promise<AdminActor | null> {
  const actor = await getAdminActor(req);
  return actor && req.user?.secondFactor && roleCan(actor.role, permission) && await adminSessionIsLive(req) ? actor : null;
}

async function writeAdminAudit(actor: AdminActor, input: {
  action: string;
  category: string;
  targetType: string;
  targetId: string;
  summary: string;
}) {
  const ref = adminDb.collection('admin_audit').doc();
  const collections: Record<string, string> = { USER: 'users', LISTING: 'listings', REPORT: 'reports', INCIDENT: 'incidents', CONTACT_REQUEST: 'contact_requests', LEGAL_DOCUMENT: 'settings' };
  let target = {};
  if (collections[input.targetType] && /^[a-zA-Z0-9_-]{1,200}$/.test(input.targetId)) {
    try {
      const snapshot = await adminDb.collection(collections[input.targetType]).doc(input.targetId).get();
      if (snapshot.exists) target = buildAuditTargetSnapshot(input.targetType, snapshot.data()!);
    } catch (error) { console.error('Audit target lookup unavailable', error); }
  }
  await ref.set({ id: ref.id, actorId: actor.uid, actorName: actor.name, ...input, ...target, createdAt: new Date().toISOString() });
}

const reviewIdForBooking = (bookingId: string) => `stay_${bookingId}`;

async function createAutomaticReviewIfExpired(bookingRef: DocumentReference, now = Date.now()) {
  const bookingSnap = await bookingRef.get();
  if (!bookingSnap.exists) return false;
  const booking = bookingSnap.data()!;
  if (booking.status !== 'COMPLETED' || isStayReviewWindowOpen(booking.completedAt, booking.endDate, now)) return false;

  const reviewRef = adminDb.collection('reviews').doc(reviewIdForBooking(bookingRef.id));
  const listingRef = adminDb.collection('listings').doc(booking.listingId);
  const tenantSnap = await adminDb.collection('users').doc(booking.tenantId).get();
  const tenant = tenantSnap.data() || {};
  return adminDb.runTransaction(async transaction => {
    const [freshBookingSnap, existingReview, listingSnap] = await Promise.all([
      transaction.get(bookingRef), transaction.get(reviewRef), transaction.get(listingRef)
    ]);
    if (!freshBookingSnap.exists || existingReview.exists) return false;
    const freshBooking = freshBookingSnap.data()!;
    if (freshBooking.status !== 'COMPLETED' || isStayReviewWindowOpen(freshBooking.completedAt, freshBooking.endDate, now)) return false;
    const createdAt = new Date(now).toISOString();
    const previousCount = Number(listingSnap.data()?.reviewsCount) || 0;
    const previousAverage = Number(listingSnap.data()?.rating) || 0;
    const newCount = previousCount + 1;
    transaction.create(reviewRef, {
      id: reviewRef.id,
      bookingId: bookingRef.id,
      authorId: freshBooking.tenantId,
      authorName: [tenant.firstName, tenant.lastName?.[0] ? `${tenant.lastName[0]}.` : ''].filter(Boolean).join(' ') || 'Locataire',
      authorAvatarUrl: tenant.avatarUrl || '',
      targetId: freshBooking.listingId,
      targetType: 'LISTING',
      rating: 5,
      comment: "Note attribuée automatiquement : aucun avis n'a été publié dans les 7 jours suivant le séjour.",
      isAutomatic: true,
      createdAt,
    });
    if (listingSnap.exists) transaction.update(listingRef, {
      rating: Number(((previousAverage * previousCount + 5) / newCount).toFixed(1)),
      reviewsCount: newCount,
    });
    return true;
  });
}

async function finalizeExpiredStayReviews() {
  try {
    const completed = await adminDb.collection('bookings').where('status', '==', 'COMPLETED').get();
    for (const booking of completed.docs) {
      try {
        await createAutomaticReviewIfExpired(booking.ref);
      } catch (error) {
        console.error(`Could not finalize stay review ${booking.id}`, error);
      }
    }
    await systemHealth.success('REVIEW_CLOSING');
  } catch (error) { await systemHealth.failure('REVIEW_CLOSING', error); throw error; }
}

function safeReturnUrl(req: Request, pathValue: unknown) {
  const path = typeof pathValue === "string" ? pathValue : "/#/dashboard";
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid return path");
  const configuredOrigin = process.env.APP_ORIGIN?.replace(/\/$/, "");
  const origin = configuredOrigin || `${req.protocol}://${req.get("host")}`;
  return `${origin}${path}`;
}

function getStripe(): Stripe {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY environment variable is required");
    }
    stripeClient = new Stripe(key);
  }
  return stripeClient;
}

const connectConfiguration = () => getConnectConfiguration();

const ownerConnect = createStripeConnect(adminDb, getStripe, connectConfiguration, { onAccountReady: ownerId => publishListingsAwaitingPayouts(ownerId) });

/** Health of the background tasks, shown in the back office; 3 failures in a row alert the Haven team. */
const systemHealth = createSystemHealth(adminDb, async health => {
  const job = teamAlertMailJob(health);
  await adminDb.collection('reservation_mail_outbox').doc(`${health.task}-${job.occurredAt.replace(/[^0-9]/g, '')}-HAVEN_ALERT`).set(job);
});

/** Same verification gate as a single booking. Reads only: call it before any transaction write. */
async function assertTenantCanBook(transaction: FirebaseFirestore.Transaction, uid: string) {
  const userSnap = await transaction.get(adminDb.collection('users').doc(uid));
  if (!userSnap.exists) throw new Error('COMPTE_INTRouvable');
  const user = userSnap.data()!;
  if (user.role === 'ADMIN') return;
  const identityDocument = typeof user.documents?.idCard === 'string' && user.documents.idCard.length > 0;
  const exceptionRecord = hasVerificationException(user) ? await transaction.get(adminDb.collection('verification_exceptions').doc(`USER_${uid}`)) : undefined;
  if (hasTrustedVerificationException(user, exceptionRecord?.data(), uid)) return;
  if (user.status !== 'APPROVED' || user.emailVerified !== true || !hasRequiredPhoneNumber(user) || user.identityVerified !== true || !identityDocument) throw new Error('VERIFICATION_REQUISE');
}

/** With real payments, a listing goes online only once its owner can receive payouts. */
async function assertOwnerPayoutsReady(ownerId: string) {
  if (getPaymentMode() !== 'STRIPE') return; // Simulation: no real payout to receive.
  try { await ownerConnect.readyAccount(ownerId); }
  catch (error) {
    if (error instanceof ConnectError) throw new ListingReviewError('Publication impossible : le propriétaire doit d’abord configurer ses versements Stripe (identité et compte bancaire vérifiés).', 409);
    throw error;
  }
}

/** The owner's Stripe account just became ready: listings Haven approved meanwhile go online, unless their content changed. */
async function publishListingsAwaitingPayouts(ownerId: string) {
  const waits = await adminDb.collection('listing_payout_waits').where('ownerId', '==', ownerId).get();
  for (const waitDoc of waits.docs) {
    await adminDb.runTransaction(async transaction => {
      const fresh = await transaction.get(waitDoc.ref);
      if (!fresh.exists) return;
      const wait = fresh.data() as ListingPayoutWait;
      const listingRef = adminDb.collection('listings').doc(wait.listingId);
      const listingSnap = await transaction.get(listingRef);
      const listing = listingSnap.exists ? { ...(listingSnap.data() as Listing), id: listingSnap.id } : undefined;
      const outcome = payoutWaitOutcome(listing, wait);
      transaction.delete(waitDoc.ref);
      if (!listing) return;
      const now = new Date().toISOString();
      if (outcome === 'PUBLISH') transaction.update(listingRef, { status: 'APPROVED', awaitingPayouts: FieldValue.delete(), rejectionReason: null, reviewedBy: wait.reviewedBy, reviewedAt: wait.reviewedAt });
      else transaction.update(listingRef, { awaitingPayouts: FieldValue.delete() });
      const auditRef = adminDb.collection('admin_audit').doc();
      transaction.create(auditRef, {
        id: auditRef.id, actorId: 'system', actorName: 'Haven (automatique)',
        action: outcome === 'PUBLISH' ? 'LISTING_APPROVED' : 'LISTING_PAYOUT_WAIT_STALE', category: 'LISTING', targetType: 'LISTING', targetId: wait.listingId,
        ...buildAuditTargetSnapshot('LISTING', listing as unknown as Record<string, unknown>), beforeStatus: listing.status, afterStatus: outcome === 'PUBLISH' ? 'APPROVED' : listing.status,
        summary: outcome === 'PUBLISH' ? 'Annonce mise en ligne : les versements Stripe du propriétaire sont configurés.' : 'Validation en attente abandonnée : l’annonce a changé depuis son contrôle, un nouvel examen est nécessaire.',
        createdAt: now
      });
    });
  }
}

const recurringSeries = createRecurringSeries({
  db: adminDb,
  paymentMode: () => getPaymentMode(),
  stripe: getStripe,
  isTestMode: () => connectConfiguration().isTest,
  ownerPayoutAccount: ownerId => ownerConnect.payoutAccount(ownerId),
  settle: (receipt, actorId) => settleBookingPayment(receipt, actorId),
  registerPayment: (booking, payment) => ownerConnect.registerPayment(booking, payment),
  assertTenantCanBook,
  notifyMail: () => void deliverReservationMail(),
});

const damageDeposit = createDamageDeposit({
  db: adminDb,
  stripe: getStripe,
  paymentMode: () => getPaymentMode(),
  isTestMode: () => connectConfiguration().isTest,
  payoutAccount: ownerId => ownerConnect.payoutAccount(ownerId),
  notifyMail: () => void deliverReservationMail(),
});

const adminModeration = createAdminModeration({ db: adminDb, notifyMail: () => void deliverReservationMail() });
// Local tests write to their own collection, never mixed with real visits.
const analytics = createAnalytics({ db: adminDb, collection: process.env.NODE_ENV === 'production' ? 'analytics_daily' : 'analytics_daily_dev' });
const articles = createArticles(adminDb);
// The version (short commit) and where the server runs are kept with each error, to find its cause quickly.
const appVersion = process.env.APP_VERSION || process.env.RENDER_GIT_COMMIT?.slice(0, 7) || (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })();
const errorTracking = createErrorTracking({ db: adminDb, notifyMail: () => void deliverReservationMail(), alertsEnabled: process.env.NODE_ENV === 'production', release: appVersion, environment: process.env.NODE_ENV === 'production' ? 'production' : 'development' });
const adminFinances = createAdminFinances({ db: adminDb, stripe: getStripe, sweepInstallments: () => recurringSeries.sweep() });
const financeControl = createFinanceControl({ db: adminDb, stripe: getStripe, isTest: () => connectConfiguration().isTest });
async function recordFraudSignal(event: Stripe.Event) {
  const tenantOf = async (bookingId?: string) => bookingId ? String((await adminDb.collection('bookings').doc(bookingId).get()).data()?.tenantId || '') : '';
  if (event.type === 'charge.dispute.created') {
    const dispute = event.data.object as Stripe.Dispute;
    const intentId = typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id;
    const intent = intentId ? await getStripe().paymentIntents.retrieve(intentId) : null;
    const bookingId = intent?.metadata?.bookingId;
    await support.recordDispute({ id: dispute.id, amount: dispute.amount, reason: dispute.reason, ...(bookingId ? { bookingId, tenantId: await tenantOf(bookingId) } : {}) });
    return;
  }
  const intent = event.data.object as Stripe.PaymentIntent;
  const userId = await tenantOf(intent.metadata?.bookingId);
  if (!userId) return;
  if (event.type === 'payment_intent.payment_failed') { await support.recordFailure(userId, intent.id); return; }
  const chargeId = typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.latest_charge?.id;
  const charge = chargeId ? await getStripe().charges.retrieve(chargeId) : null;
  const fingerprint = charge?.payment_method_details?.card?.fingerprint;
  if (fingerprint) await support.recordCard(userId, fingerprint);
}
const support = createSupport({ db: adminDb, notifyMail: () => void deliverReservationMail(), teamRecipient: () => teamMailRecipient(process.env) });
// Lot 8: business rules with a date of effect, read at start and every 5 minutes; new bookings keep a copy.
async function refreshBusinessRules() {
  const versions = (await adminDb.collection('business_rules').get()).docs.map(doc => doc.data() as RulesVersion);
  setCurrentRules(rulesAt(versions, parisDateKey()));
  return versions;
}
void refreshBusinessRules().catch(error => console.error('Business rules not loaded; original rules apply.', error));
setInterval(() => void refreshBusinessRules().catch(() => undefined), 5 * 60_000).unref?.();
// Set when the routes are registered: member erasure is shared by the RGPD routes and the retention sweep.
let eraseMemberHook: ((uid: string) => Promise<void>) | null = null;
const compliance = createCompliance({
  db: adminDb, notifyMail: () => void deliverReservationMail(),
  listAuthUsers: async () => {
    const users: { uid: string; lastSignInTime?: string; creationTime?: string }[] = [];
    let token: string | undefined;
    do { const page = await adminAuth.listUsers(1000, token); users.push(...page.users.map(user => ({ uid: user.uid, lastSignInTime: user.metadata.lastSignInTime, creationTime: user.metadata.creationTime }))); token = page.pageToken; } while (token);
    return users;
  },
  eraseMember: uid => { if (!eraseMemberHook) throw new Error('Effacement indisponible.'); return eraseMemberHook(uid); },
});
const growth = createGrowth({ db: adminDb, notifyMail: () => void deliverReservationMail(), appOrigin: () => process.env.APP_ORIGIN });
// Referral of tenants and introducers of owners (Paul, 17 December 2026).
const sponsorship = createSponsorship({ db: adminDb, notifyMail: () => void deliverReservationMail(), appOrigin: () => process.env.APP_ORIGIN,
  // Codes are recorded only for accounts that have just been created: the creation date kept by Firebase Authentication.
  accountCreatedAt: async uid => { const created = (await adminAuth.getUser(uid)).metadata.creationTime; return created ? new Date(created).toISOString() : undefined; } });
const operations = createOperations({ db: adminDb, raiseAlert: input => support.openAlert(input) });
const flatshare = createFlatshare({
  db: adminDb, notifyMail: () => void deliverReservationMail(),
  revokeSessions: uid => adminAuth.revokeRefreshTokens(uid),
  sendPasswordReset: async uid => {
    const account = await adminAuth.getUser(uid);
    if (!account.email) throw new FlatshareError('Ce compte n’a pas d’adresse e-mail.', 422);
    await deliverAuthAction('PASSWORD_RESET', account.email, account.displayName?.split(' ')[0] || 'à vous');
  },
  openSupportMessage: (admin, input) => support.openWithMessage(admin, input),
  declareShare: (bookingId, body, declaredBy, collective) => damageDeposit.declareCollective(bookingId, body, declaredBy, collective),
});
const bookingChanges = createBookingChanges({ db: adminDb, stripe: getStripe, notifyMail: () => void deliverReservationMail() });

async function synchronizeCheckout(session: Stripe.Checkout.Session) {
  if (session.livemode === connectConfiguration().isTest) throw new Error('Stripe mode mismatch.');
  const bookingId = session.metadata?.bookingId;
  if (!bookingId || session.payment_status !== 'paid') return;
  const result = await settleBookingPayment({ bookingId, sessionId: session.id, provider: 'STRIPE', amountCents: session.amount_total || 0, currency: session.currency || '', isTest: !session.livemode });
  if (result.disposition === 'REFUND') {
    const intent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!intent) throw new Error('Payment intent missing.');
    await getStripe().refunds.create({ payment_intent: intent, ...refundOptionsFor(session.metadata?.connectPolicy, 'FULL') }, { idempotencyKey: `stale-checkout-${session.id}` });
  } else {
    await ownerConnect.registerPayment(result.booking as Booking, session);
    await recurringSeries.savePaymentMethod(result.booking as Booking, session);
    await damageDeposit.saveCard(result.booking as Booking, session);
  }
}

async function synchronizeRefund(refundId: string) {
  const refund = await getStripe().refunds.retrieve(refundId);
  const bookingId = refund.metadata?.bookingId;
  if (!bookingId) return;
  const intentId = typeof refund.payment_intent === 'string' ? refund.payment_intent : refund.payment_intent?.id;
  if (!intentId || (await getStripe().paymentIntents.retrieve(intentId)).livemode === connectConfiguration().isTest) return;
  const ref = adminDb.collection('bookings').doc(bookingId);
  await adminDb.runTransaction(async transaction => {
    const saved = await transaction.get(ref), data = saved.data();
    if (data?.cancellation?.refundId !== refund.id) return;
    const refundStatus = refund.status === 'succeeded' ? 'COMPLETED' : ['failed', 'canceled'].includes(refund.status || '') ? 'FAILED' : 'PENDING';
    transaction.update(ref, { 'cancellation.refundStatus': refundStatus });
    transaction.set(adminDb.collection('payments').doc(refund.id), { status: refundStatus === 'COMPLETED' ? 'REFUNDED' : refundStatus === 'FAILED' ? 'FAILED' : 'PENDING' }, { merge: true });
  });
}

let checkoutReconciliationRunning = false;
async function reconcileStripe() {
  if (!connectConfiguration().enabled || checkoutReconciliationRunning) return;
  checkoutReconciliationRunning = true;
  try {
    // Rebuild missing settlement records even if a webhook was lost after a crash.
    const bookings = await adminDb.collection('bookings').where('paymentProvider', '==', 'STRIPE').get();
    const settled = new Set((await adminDb.collection('owner_settlements').select().get()).docs.map(doc => doc.id));
    for (const doc of bookings.docs) {
      const data = doc.data(), sessionId = data.checkoutSessionId || data.stripeSessionId;
      if (!sessionId || data.paymentIsTest === !connectConfiguration().isTest) continue;
      if (data.cancellation?.refundId?.startsWith('re_')) try { await synchronizeRefund(data.cancellation.refundId); } catch { console.error('Stripe refund reconciliation requires a retry.'); }
      if (data.paymentStatus === 'PAID' && settled.has(doc.id)) continue;
      try {
        if (String(sessionId).startsWith('pi_')) await recurringSeries.synchronizeIntent(await getStripe().paymentIntents.retrieve(sessionId));
        else await synchronizeCheckout(await getStripe().checkout.sessions.retrieve(sessionId));
      }
      catch { console.error('Stripe checkout reconciliation requires a retry.'); }
    }
    await ownerConnect.reconcileAll();
    await damageDeposit.sweep();
    await systemHealth.success('STRIPE_RECONCILIATION');
  } catch (error) { console.error('Stripe reconciliation unavailable; retry scheduled.'); await systemHealth.failure('STRIPE_RECONCILIATION', error); }
  finally { checkoutReconciliationRunning = false; }
}

async function settleBookingPayment(receipt: PaymentReceipt, actorId?: string) {
  const ref = adminDb.collection('bookings').doc(receipt.bookingId);
  const result = await adminDb.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new BookingLifecycleError('Réservation introuvable.', 404);
    const booking = { ...snapshot.data(), id: snapshot.id } as Booking;
    let candidate = booking;
    if (receipt.provider === 'SIMULATION') {
      if (getPaymentMode() !== 'SIMULATION') throw new BookingLifecycleError('La simulation est désactivée.', 403);
      if (actorId !== booking.tenantId) throw new BookingLifecycleError('Accès refusé.', 403);
      if (booking.paymentProvider === 'STRIPE' || booking.stripeSessionId?.startsWith('cs_')) throw new BookingLifecycleError('Cette réservation utilise déjà Stripe.');
      candidate = { ...booking, paymentProvider: 'SIMULATION', checkoutSessionId: simulationSessionId(booking.id) };
    }
    const prepared = preparePaymentConfirmation(candidate, receipt);
    if (prepared.disposition === 'REFUND') return { disposition: 'REFUND' as const, booking };
    if (prepared.disposition === 'DUPLICATE') return { disposition: 'DUPLICATE' as const, booking };
    const [listingSnapshot, tenantSnapshot, accessSnapshot] = await Promise.all([
      transaction.get(adminDb.collection('listings').doc(booking.listingId)),
      transaction.get(adminDb.collection('users').doc(booking.tenantId)),
      transaction.get(adminDb.collection('listing_access').doc(booking.listingId))
    ]);
    const confirmed = { ...booking, ...prepared.bookingUpdate };
    const confirmation = createReservationConfirmation(confirmed, listingSnapshot.data() || {}, tenantSnapshot.data() || {}, accessSnapshot.data()?.timeZone || 'Europe/Paris');
    transaction.create(adminDb.collection('reservation_confirmations').doc(booking.id), confirmation);
    transaction.create(adminDb.collection('documents').doc(confirmation.id), {
      id: confirmation.id, receiptId: booking.id, bookingId: booking.id, userId: booking.tenantId,
      title: confirmation.isTest ? 'Justificatif de simulation du paiement' : 'Justificatif de paiement',
      type: 'RENT_RECEIPT', url: '', createdAt: confirmation.paidAt, listingTitle: confirmation.listingTitle
    });
    // Booking for someone else: a personal stay space link for the occupant (only its hash is stored).
    const occupantToken = confirmed.occupant ? createOccupantToken() : undefined;
    if (occupantToken) transaction.create(adminDb.collection('occupant_access').doc(hashOccupantToken(occupantToken)), occupantAccessRecord(confirmed, confirmation.paidAt));
    for (const job of initialReservationMailJobs(confirmation, occupantToken)) {
      transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${booking.id}-${job.kind}`), job);
    }
    // The owner hears about a single stay now; a recurring series is announced once, at its activation.
    if (!booking.seriesId) {
      const ownerJob = ownerMailJob('OWNER_BOOKING', booking.ownerId, confirmation.paidAt, { bookingId: booking.id });
      transaction.create(adminDb.collection('reservation_mail_outbox').doc(ownerMailId(ownerJob)), ownerJob);
    }
    transaction.update(ref, prepared.bookingUpdate);
    transaction.create(adminDb.collection('payments').doc(prepared.payment.id), prepared.payment);
    transaction.set(adminDb.collection('booking_availability').doc(booking.id), prepared.availability);
    transaction.create(adminDb.collection('messages').doc(prepared.message.id), prepared.message);
    return { disposition: 'CONFIRM' as const, booking: { ...booking, ...prepared.bookingUpdate } };
  });
  if (result.disposition === 'CONFIRM') {
    // Lot 7: the contract of the stay is frozen as soon as it is paid.
    void compliance.freezeContract(receipt.bookingId).catch(error => console.error('Contract not frozen yet', error));
    // Lot 8: the promo code is counted, the credit used, and a referred first stay rewards both members.
    void growth.onPaid(receipt.bookingId).catch(error => console.error('Discount settlement will be retried', error));
    // Referral and rewards: rewards used on this stay, referral link recorded when the code was typed at booking.
    void sponsorship.onPaid(receipt.bookingId).catch(error => console.error('Reward settlement will be retried', error));
    // Money collected for this owner: the right moment to ask for their status and tax details, never earlier.
    void startOwnerTaxRequest(result.booking.ownerId).catch(() => console.error('Owner tax request will be retried.'));
    void deliverReservationMail();
    if (result.booking.seriesId && result.booking.seriesIndex === 0) void recurringSeries.activate(result.booking.seriesId).catch(() => console.error('Series activation requires a retry.'));
  }
  return result;
}

/** First paid booking of an owner without tax details: open the 60-day request and send the first mail. */
async function startOwnerTaxRequest(ownerId: string) {
  const requestRef = adminDb.collection('owner_tax_requests').doc(ownerId);
  const at = new Date().toISOString();
  await adminDb.runTransaction(async transaction => {
    const [request, profile] = await Promise.all([transaction.get(requestRef), transaction.get(adminDb.collection('owner_tax_profiles').doc(ownerId))]);
    if (request.exists || isTaxProfileComplete(profile.data())) return;
    transaction.create(requestRef, newTaxRequest(ownerId, at));
    transaction.create(adminDb.collection('reservation_mail_outbox').doc(`tax-request-${ownerId}-0`), { kind: 'OWNER_TAX_REQUEST', ownerId, reminder: 0, status: 'PENDING', attempts: 0, nextAttemptAt: at });
  });
  void deliverReservationMail();
}

/** Hourly: two reminders while the details are missing; a completed request is closed. */
async function remindOwnerTaxRequests() {
  const pending = await adminDb.collection('owner_tax_requests').where('status', '==', 'PENDING').get();
  for (const item of pending.docs) {
    await adminDb.runTransaction(async transaction => {
      const [fresh, profile] = await Promise.all([transaction.get(item.ref), transaction.get(adminDb.collection('owner_tax_profiles').doc(item.id))]);
      const request = fresh.data() as OwnerTaxRequest | undefined;
      if (!request || request.status !== 'PENDING') return;
      if (isTaxProfileComplete(profile.data())) { transaction.update(item.ref, { status: 'DONE', completedAt: new Date().toISOString() }); return; }
      const due = dueReminder(request);
      if (!due) return;
      transaction.update(item.ref, due.update);
      transaction.create(adminDb.collection('reservation_mail_outbox').doc(`tax-request-${item.id}-${due.reminder}`), { kind: 'OWNER_TAX_REQUEST', ownerId: item.id, reminder: due.reminder, status: 'PENDING', attempts: 0, nextAttemptAt: new Date().toISOString() });
    }).catch(() => console.error('Owner tax reminder will be retried.'));
  }
  void deliverReservationMail();
}

async function deliverAuthAction(kind: AuthMailKind, email: string, name: string, previousEmail?: string) {
  const provider = getEmailProvider();
  if ('error' in provider || !resendTemplatesEnabled(process.env)) throw new Error('AUTH_MAIL_UNAVAILABLE');
  if (!canSendReservationRecipient(emailFrom, email, process.env.RESEND_TEST_EMAIL_TO)) throw new Error('AUTH_MAIL_DOMAIN');
  const limitRef = adminDb.collection('auth_mail_limits').doc(createHash('sha256').update(`${kind}:${email}`).digest('hex'));
  return sendAuthActionMail(kind, name, firebaseConfig.authDomain, {
    claim: () => adminDb.runTransaction(async transaction => {
      const current = await transaction.get(limitRef);
      const update = nextAuthMailLimit(current.data() as AuthMailLimit | undefined, Date.now());
      if (!update) return false;
      transaction.set(limitRef, { ...update, expiresAt: new Date(Date.now() + 86400_000) });
      return true;
    }),
    generate: () => previousEmail ? adminAuth.generateVerifyAndChangeEmailLink(previousEmail, email) : kind === 'EMAIL_VERIFICATION' ? adminAuth.generateEmailVerificationLink(email) : adminAuth.generatePasswordResetLink(email),
    send: async content => {
      const result = await provider.resend.emails.send({ from: emailFrom, to: email, ...(emailReplyTo ? { replyTo: emailReplyTo } : {}), ...content }, { idempotencyKey: `auth-${kind}-${randomUUID()}` });
      // Do not log provider payloads or Firebase action links.
      if (result.error) throw new Error('AUTH_MAIL_SEND_FAILED');
    }
  });
}

async function resolveTenantMail(job: TenantMailJob, startAt: string) {
  const [userSnapshot, bookingSnapshot, reviewSnapshot] = await Promise.all([
    adminDb.collection('users').doc(job.userId).get(),
    job.bookingId ? adminDb.collection('bookings').doc(job.bookingId).get() : undefined,
    job.kind === 'REVIEW_INVITE' && job.bookingId ? adminDb.collection('reviews').doc(reviewIdForBooking(job.bookingId)).get() : undefined
  ]);
  const profile = userSnapshot.exists ? userSnapshot.data() : undefined;
  const booking = bookingSnapshot?.exists ? { ...bookingSnapshot.data(), id: bookingSnapshot.id } as Booking : undefined;
  const disposition = tenantMailDisposition(job, profile, booking, reviewSnapshot?.exists === true, startAt);
  if (disposition !== 'SEND') return { disposition };
  if (!profile?.email) throw new Error('Adresse e-mail du locataire manquante.');
  const listing = booking && !booking.listingTitle ? await adminDb.collection('listings').doc(booking.listingId).get() : undefined;
  let context: SeriesMailContext | undefined;
  if (isSeriesMailKind(job.kind) && booking?.seriesId) {
    const series = (await adminDb.collection('booking_series').doc(booking.seriesId).get()).data() as BookingSeries | undefined;
    if (series) context = { series, stays: (await Promise.all(series.bookingIds.map(id => adminDb.collection('bookings').doc(id).get()))).filter(item => item.exists).map(item => ({ ...item.data(), id: item.id }) as Booking) };
  }
  return { disposition, to: String(profile.email), mail: tenantNotificationEmail(job, profile, booking, listing?.data()?.title, process.env.APP_ORIGIN, context),
    selectedTemplate: resendTemplatesEnabled(process.env) ? tenantResendTemplate(job, profile, booking, listing?.data()?.title, process.env.APP_ORIGIN, context) : undefined };
}

/** Reads what an owner notification needs just before sending: owner, booking or series, incident or payout. */
async function resolveOwnerMail(job: OwnerMailJob, startAt: string) {
  const read = async <T,>(collection: string, id?: string) => {
    if (!id) return undefined;
    const snapshot = await adminDb.collection(collection).doc(id).get();
    return snapshot.exists ? { ...snapshot.data(), id: snapshot.id } as T : undefined;
  };
  const incident = await read<Incident>('incidents', job.incidentId);
  const payout = await read<OwnerPayout>('owner_payouts', job.payoutId);
  const series = await read<BookingSeries>('booking_series', job.seriesId);
  const booking = await read<Booking>('bookings', job.bookingId || incident?.bookingId || series?.bookingIds.find(Boolean));
  const stays = series ? (await Promise.all(series.bookingIds.map(id => read<Booking>('bookings', id)))).filter((item): item is Booking => Boolean(item)) : undefined;
  const firstStay = stays?.find(stay => stay.seriesIndex === 0) || booking;
  const [owner, tenant, listing] = await Promise.all([
    read<{ firstName?: string; email?: string }>('users', job.userId),
    read<{ firstName?: string; lastName?: string }>('users', firstStay?.tenantId || incident?.reporterId),
    read<Listing>('listings', firstStay?.listingId || incident?.listingId),
  ]);
  const data: OwnerMailData = { owner, tenant, booking: firstStay, stays, incident, payout, listingTitle: firstStay?.listingTitle || listing?.title };
  const disposition = ownerMailDisposition(job, data, startAt);
  if (disposition !== 'SEND') return { disposition };
  return { disposition, to: String(owner!.email), mail: ownerNotificationEmail(job, data, process.env.APP_ORIGIN),
    selectedTemplate: resendTemplatesEnabled(process.env) ? ownerResendTemplate(job, data, process.env.APP_ORIGIN) : undefined };
}

async function resolveTeamMail(job: TeamMailJob) {
  const report = job.reportId ? (await adminDb.collection('reports').doc(job.reportId).get()).data() as Report | undefined : undefined;
  const listingId = report?.listingId || (report?.targetType === 'LISTING' ? report.targetId : undefined);
  const [reporter, listing] = await Promise.all([
    report?.reporterId ? adminDb.collection('users').doc(report.reporterId).get() : undefined,
    listingId ? adminDb.collection('listings').doc(listingId).get() : undefined,
  ]);
  const data: TeamMailData = { report, reporter: reporter?.data() as TeamMailData['reporter'], listingTitle: listing?.data()?.title };
  const to = teamMailRecipient(process.env);
  const disposition = teamMailDisposition(job, data, to);
  if (disposition !== 'SEND') return { disposition };
  return { disposition, to, mail: teamNotificationEmail(job, data, process.env.APP_ORIGIN),
    selectedTemplate: resendTemplatesEnabled(process.env) ? teamResendTemplate(job, data, process.env.APP_ORIGIN) : undefined };
}

/** Queues one mail to the Haven team for each new report (listing, stay issue or escalation). */
let teamAlertsRunning = false;
async function queueTeamReportMails() {
  if (teamAlertsRunning || !reservationEmailConfiguration(process.env).enabled) return;
  teamAlertsRunning = true;
  try {
    const fresh = await adminDb.collection('reports').where('status', '==', 'NEW').get();
    for (const item of fresh.docs.filter(doc => teamReportToAnnounce(doc.data() as Report))) {
      await adminDb.runTransaction(async transaction => {
        const current = (await transaction.get(item.ref)).data() as (Report & { teamMailQueuedAt?: string }) | undefined;
        if (!current || !teamReportToAnnounce(current)) return;
        const at = new Date().toISOString();
        transaction.update(item.ref, { teamMailQueuedAt: at });
        transaction.set(adminDb.collection('reservation_mail_outbox').doc(`${item.id}-HAVEN_REPORT`), teamReportMailJob({ ...current, id: item.id }, at));
      });
    }
    await systemHealth.success('TEAM_ALERTS');
  } catch (error) { console.error('Team report alerts unavailable; retry scheduled.'); await systemHealth.failure('TEAM_ALERTS', error); }
  finally { teamAlertsRunning = false; }
}

// A durable outbox survives restarts. A transaction lease prevents concurrent workers
// from dispatching the same message; the provider also receives a stable idempotency key.
let mailSweepRunning = false;
async function deliverReservationMail() {
  if (mailSweepRunning) return;
  const configuration = reservationEmailConfiguration(process.env);
  if (!configuration.enabled) return;
  const provider = getEmailProvider();
  if ('error' in provider) { await systemHealth.failure('MAIL_DELIVERY', 'Fournisseur d’e-mails non configuré : les messages restent en attente.'); return; }
  mailSweepRunning = true;
  try {
    const due = await adminDb.collection('reservation_mail_outbox').where('nextAttemptAt', '<=', new Date().toISOString()).limit(25).get();
    for (const item of due.docs) {
      const job = await adminDb.runTransaction(async transaction => {
        const fresh = await transaction.get(item.ref);
        const data = fresh.data();
        if (!data?.nextAttemptAt || data.nextAttemptAt > new Date().toISOString()) return null;
        transaction.update(item.ref, { status: 'SENDING', nextAttemptAt: new Date(Date.now() + 5 * 60_000).toISOString() });
        return data;
      });
      if (!job) continue;
      try {
        if (job.firstSendAttemptAt && Date.now() - Date.parse(job.firstSendAttemptAt) >= 20 * 3600_000) {
          await item.ref.update({ status: 'REVIEW_REQUIRED', nextAttemptAt: FieldValue.delete() }); continue;
        }
        let mail: { subject: string; text: string; html: string };
        let recipient: string;
        let selectedTemplate: ResendTemplate | undefined;
        let receiptAttachment: ReservationConfirmation | undefined;
        if (isTeamMailKind(job.kind)) {
          const resolved = await resolveTeamMail(job as TeamMailJob);
          if (resolved.disposition !== 'SEND') {
            await item.ref.update({ status: resolved.disposition, nextAttemptAt: FieldValue.delete() }); continue;
          }
          mail = resolved.mail!; recipient = resolved.to!; selectedTemplate = resolved.selectedTemplate;
        } else if (isOwnerMailKind(job.kind)) {
          const resolved = await resolveOwnerMail(job as OwnerMailJob, configuration.startAt);
          if (resolved.disposition !== 'SEND') {
            await item.ref.update({ status: resolved.disposition, nextAttemptAt: FieldValue.delete() }); continue;
          }
          mail = resolved.mail!; recipient = resolved.to!; selectedTemplate = resolved.selectedTemplate;
        } else if (isTenantMailKind(job.kind)) {
          const resolved = await resolveTenantMail(job as TenantMailJob, configuration.startAt);
          if (resolved.disposition !== 'SEND') {
            await item.ref.update({ status: resolved.disposition === 'WAIT' ? 'PENDING' : resolved.disposition, nextAttemptAt: resolved.disposition === 'WAIT' ? new Date(Date.now() + 60_000).toISOString() : FieldValue.delete() }); continue;
          }
          mail = resolved.mail!; recipient = resolved.to!; selectedTemplate = resolved.selectedTemplate;
        } else if (job.kind === 'DIRECT_MAIL') {
          // Lot 8: to an address without an account (waiting list).
          if (typeof job.to !== 'string' || !job.to.includes('@')) { await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue; }
          recipient = job.to;
          mail = withLayout(String(job.subject), String(job.text), { listingTitle: 'Haven' }, process.env.APP_ORIGIN, 'Voir Haven', '/');
        } else if (job.kind === 'LISTING_CORRECTIONS' || job.kind === 'MEMBER_NOTICE') {
          // Plain Haven mails of lot 6: corrections asked on a listing, notice of an account closure.
          const person = (await adminDb.collection('users').doc(String(job.kind === 'LISTING_CORRECTIONS' ? job.ownerId : job.userId)).get()).data();
          if (!person?.email) { await item.ref.update({ status: 'CANCELLED', lastError: 'Adresse e-mail manquante.', nextAttemptAt: FieldValue.delete() }); continue; }
          recipient = String(person.email);
          const hello = `Bonjour${person.firstName ? ` ${person.firstName}` : ''},\n\n`;
          mail = job.kind === 'LISTING_CORRECTIONS'
            ? withLayout('Votre annonce : quelques corrections avant sa mise en ligne', `${hello}Haven a relu votre annonce et vous demande les corrections suivantes avant de la mettre en ligne :\n\n${String(job.text)}\n\nModifiez-la depuis votre espace propriétaire puis renvoyez-la : elle sera examinée de nouveau.\n\nL’équipe Haven`, { listingTitle: 'Haven' }, process.env.APP_ORIGIN, 'Mon espace propriétaire', '/owner/dashboard')
            : withLayout(String(job.subject), `${hello}${String(job.text)}\n\nL’équipe Haven`, { listingTitle: 'Haven' }, process.env.APP_ORIGIN, 'Nous contacter', '/contact');
        } else if (job.kind === 'OWNER_TAX_REQUEST') {
          const [requestSnap, profileSnap, ownerSnap] = await Promise.all(['owner_tax_requests', 'owner_tax_profiles', 'users'].map(name => adminDb.collection(name).doc(String(job.ownerId)).get()));
          const request = requestSnap.data() as OwnerTaxRequest | undefined;
          if (!request || request.status !== 'PENDING' || isTaxProfileComplete(profileSnap.data()) || !ownerSnap.data()?.email) {
            await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue;
          }
          recipient = String(ownerSnap.data()!.email);
          mail = ownerTaxRequestEmail(Number(job.reminder) || 0, String(ownerSnap.data()?.firstName || ''), request, process.env.APP_ORIGIN);
        } else if (isSupportMailJob(job)) {
          const resolved = await support.mailFor(job, process.env.APP_ORIGIN);
          if (!resolved) { await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue; }
          recipient = resolved.to; mail = resolved.mail;
        } else if (isBookingChangeMailJob(job)) {
          const resolved = await bookingChanges.mailFor(job, process.env.APP_ORIGIN);
          if (!resolved) { await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue; }
          recipient = resolved.to; mail = resolved.mail;
        } else if (isDamageMailJob(job)) {
          const claim = (await adminDb.collection('damage_claims').doc(String(job.claimId)).get()).data() as import('./types').DamageClaim | undefined;
          const disposition = damageMailDisposition(job as DamageMailJob, claim);
          if (disposition !== 'SEND') {
            await item.ref.update({ status: disposition, nextAttemptAt: FieldValue.delete() }); continue;
          }
          const event = (job as DamageMailJob).event;
          if (event === 'TEAM_NEW_CLAIM') {
            recipient = teamMailRecipient(process.env);
            if (!recipient) { await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue; }
            mail = damageMailContent(event, claim!, '', process.env.APP_ORIGIN);
          } else {
            const person = (await adminDb.collection('users').doc(event === 'DECISION_OWNER' ? claim!.ownerId : claim!.tenantId).get()).data();
            if (!person?.email) { await item.ref.update({ status: 'CANCELLED', lastError: 'Adresse e-mail manquante.', nextAttemptAt: FieldValue.delete() }); continue; }
            recipient = String(person.email);
            mail = damageMailContent(event, claim!, String(person.firstName || ''), process.env.APP_ORIGIN);
          }
        } else {
          const [bookingSnap, receiptSnap] = await Promise.all([
            adminDb.collection('bookings').doc(job.bookingId).get(),
            adminDb.collection('reservation_confirmations').doc(job.bookingId).get()
          ]);
          const booking = bookingSnap.data() as Booking | undefined;
          const receipt = receiptSnap.data() as ReservationConfirmation | undefined;
          const disposition = reservationMailDisposition(job as ReservationMailJob, booking, receipt, configuration.startAt);
          if (disposition !== 'SEND') {
            await item.ref.update({ status: disposition === 'WAIT' ? 'PENDING' : disposition, nextAttemptAt: disposition === 'WAIT' ? new Date(Date.now() + 60_000).toISOString() : FieldValue.delete() }); continue;
          }
          if (!receipt?.email || !booking) throw new Error('Adresse e-mail du locataire manquante.');
          if (isOccupantMailKind(job.kind)) {
            // The occupant has no account: plain Haven mail (no Resend template) carrying the stay space link.
            if (!booking.occupant?.email || !isWellFormedOccupantToken(job.accessToken)) { await item.ref.update({ status: 'CANCELLED', lastError: 'Occupant ou lien manquant.', nextAttemptAt: FieldValue.delete() }); continue; }
            let occupantInstructions = '';
            if (job.kind === 'OCCUPANT_ARRIVAL') {
              const access = await adminDb.collection('listing_access').doc(booking.listingId).get();
              const room = await adminDb.collection('listing_access').doc(booking.listingId).collection('room_guides').doc(booking.roomId).get();
              occupantInstructions = formatStayGuide(access.data(), room.exists ? normalizeRoomGuide(room.data()) : undefined);
            }
            mail = occupantStayEmail(job.kind, receipt, booking.occupant, job.accessToken, { instructions: occupantInstructions, appOrigin: process.env.APP_ORIGIN });
            recipient = booking.occupant.email;
          } else {
          if (job.kind === 'CHECKIN' || job.kind === 'CHECKOUT') {
            const saved = await adminDb.collection('inventory').doc(job.reportId).get();
            const inspection = saved.data();
            if (!inspection || inspection.bookingId !== job.bookingId || inspection.tenantId !== booking.tenantId || inspection.type !== (job.kind === 'CHECKIN' ? 'IN' : 'OUT')) {
              await item.ref.update({ status: 'CANCELLED', nextAttemptAt: FieldValue.delete() }); continue;
            }
          }
          let instructions = '';
          if (job.kind === 'ARRIVAL') {
            const access = await adminDb.collection('listing_access').doc(booking.listingId).get();
            const room = await adminDb.collection('listing_access').doc(booking.listingId).collection('room_guides').doc(booking.roomId).get();
            instructions = formatStayGuide(access.data(), room.exists ? normalizeRoomGuide(room.data()) : undefined);
          }
          mail = reservationLifecycleEmail(job.kind, receipt, { instructions, occurredAt: job.occurredAt, appOrigin: process.env.APP_ORIGIN });
          selectedTemplate = resendTemplatesEnabled(process.env) ? reservationResendTemplate(job.kind, receipt, { instructions, occurredAt: job.occurredAt, appOrigin: process.env.APP_ORIGIN }) : undefined;
          recipient = receipt.email;
          if (job.kind === 'CONFIRMATION') receiptAttachment = receipt;
          }
        }
        if (!canSendReservationRecipient(emailFrom, recipient, process.env.RESEND_TEST_EMAIL_TO)) {
          await item.ref.update({ status: 'WAITING_DOMAIN', lastError: 'Un domaine Resend validé est nécessaire pour ce destinataire.', nextAttemptAt: new Date(Date.now() + 3600_000).toISOString() }); continue;
        }
        // Freeze the exact provider request before the first attempt. PDF metadata,
        // changed instructions or settings must not change a retry's idempotent body.
        const payloadRef = adminDb.collection('reservation_mail_payloads').doc(item.id);
        let payloadSnapshot = await payloadRef.get();
        if (!payloadSnapshot.exists) {
          const payload = { from: emailFrom, to: recipient, ...(emailReplyTo ? { replyTo: emailReplyTo } : {}), ...selectMailContent(mail, selectedTemplate),
            ...(receiptAttachment ? { attachments: [{ filename: `${receiptAttachment.id}.pdf`, content: (await paymentReceiptPdf(receiptAttachment)).toString('base64') },
              // Lot 7: the contract of the stay on a durable medium, frozen at payment.
              ...await compliance.contractFor(receiptAttachment.bookingId, { uid: '', admin: true }).then(async contract => [{ filename: `Haven-recapitulatif-${receiptAttachment!.bookingId}.pdf`, content: (await bookingContractPdf(contract)).toString('base64') }]).catch(() => [])] } : {}) };
          try { await payloadRef.create(payload); } catch (error) { if ((error as { code?: number }).code !== 6) throw error; }
          payloadSnapshot = await payloadRef.get();
        }
        if (!job.firstSendAttemptAt) {
          job.firstSendAttemptAt = new Date().toISOString();
          await item.ref.update({ firstSendAttemptAt: job.firstSendAttemptAt });
        }
        const payload = payloadSnapshot.data() as Parameters<Resend['emails']['send']>[0];
        if (!payload.from || !canSendReservationRecipient(payload.from, String(payload.to), process.env.RESEND_TEST_EMAIL_TO)) {
          await item.ref.update({ status: 'REVIEW_REQUIRED', nextAttemptAt: FieldValue.delete() }); continue;
        }
        const sent = await provider.resend.emails.send(payload, { idempotencyKey: `reservation-${item.id}` });
        if (sent.error) throw new Error(sent.error.message);
        await item.ref.update({ status: 'SENT', sentAt: new Date().toISOString(), providerMessageId: sent.data?.id || '', lastError: FieldValue.delete(), nextAttemptAt: FieldValue.delete() });
      } catch (error) {
        const attempts = (job.attempts || 0) + 1;
        await item.ref.update({ status: 'RETRY', attempts, lastError: error instanceof Error ? error.message : 'Envoi indisponible.', nextAttemptAt: new Date(Date.now() + Math.min(3600_000, 60_000 * 2 ** Math.min(attempts, 6))).toISOString() });
      }
    }
    await systemHealth.success('MAIL_DELIVERY');
  } catch (error) { console.error('Reservation mail outbox unavailable', error); await systemHealth.failure('MAIL_DELIVERY', error); }
  finally { mailSweepRunning = false; }
}

async function expireBooking(bookingId: string) {
  const ref = adminDb.collection('bookings').doc(bookingId);
  const pending = (await ref.get()).data() as Booking | undefined;
  // A first payment may have landed just before the activation sweep: activate before releasing later stays.
  if (pending?.seriesId && isLaterSeriesStay(pending) && !pending.seriesActivatedAt) await recurringSeries.activate(pending.seriesId).catch(() => undefined);
  const expired = await adminDb.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists || !isBookingExpired(snapshot.data() as Booking)) return null;
    const booking = { ...snapshot.data(), id: snapshot.id } as Booking;
    const now = new Date().toISOString();
    transaction.update(ref, { status: 'CANCELLED', expiredAt: now });
    recurringSeries.unpaidCancellationWrites(transaction, booking, now);
    transaction.set(adminDb.collection('booking_availability').doc(bookingId), {
      id: bookingId, bookingId, listingId: booking.listingId, roomId: booking.roomId,
      startDate: booking.startDate, endDate: booking.endDate, status: 'CANCELLED', updatedAt: now
    });
    return booking;
  });
  if (expired?.seriesId && expired.seriesIndex === 0) await recurringSeries.releaseInactive(expired.seriesId);
  if (expired?.unpaidCancelledAt || (expired && isLaterSeriesStay(expired) && expired.seriesActivatedAt)) void deliverReservationMail();
}
// Unpaid holds last 30 minutes: the minute run only reads bookings created in the last two hours.
// Series stays waiting for their installment expire on their own deadline: a full pass every 15 minutes covers them.
let lastFullExpiryPass = 0;
async function expireBookings() {
  try {
    const full = Date.now() - lastFullExpiryPass >= 15 * 60_000;
    const pending = full
      ? await adminDb.collection('bookings').where('status', 'in', ['PENDING', 'APPROVED']).get()
      : await adminDb.collection('bookings').where('createdAt', '>=', new Date(Date.now() - 2 * 3600_000).toISOString()).get();
    if (full) lastFullExpiryPass = Date.now();
    await Promise.all(pending.docs.filter(item => ['PENDING', 'APPROVED'].includes(item.data().status) && isBookingExpired(item.data() as Booking)).map(item => expireBooking(item.id)));
    await systemHealth.success('BOOKING_EXPIRY');
  } catch (error) { console.error('Booking expiration unavailable', error); await systemHealth.failure('BOOKING_EXPIRY', error); }
}

async function getHousematesForStay(listingId: string, stay: { viewerId: string; roomId: string; startDate: string; endDate: string }) {
  const bookingsSnapshot = await adminDb.collection("bookings").where("listingId", "==", listingId).get();
  const candidates = eligibleHousemateBookings(bookingsSnapshot.docs.map(item => item.data()), stay);

  const uniqueTenantIds = [...new Set(candidates.map(booking => String(booking.tenantId)))];
  const profiles = await Promise.all(uniqueTenantIds.map(async (tenantId): Promise<HousemateProfile | null> => {
    // A stale or malformed profile must not make the whole listing page fail.
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tenantId)) return null;
    try {
      const snapshot = await adminDb.collection("users").doc(tenantId).get();
      return snapshot.exists ? { ...snapshot.data(), id: tenantId } : null;
    } catch (error) {
      console.warn("Skipping unavailable housemate profile", tenantId, error);
      return null;
    }
  }));
  const profilesById = new Map<string, HousemateProfile>(profiles.filter((profile): profile is HousemateProfile => Boolean(profile))
    .map(profile => [profile.id, profile]));
  return buildHousematePreviews(candidates, profilesById, stay);

}

async function startServer() {
  console.log("Starting server...");
  const app = express();
  // The host (Cloud Run) chooses the port; 3000 stays the local default.
  const PORT = Number(process.env.PORT) || 3000;
  // Behind the host's proxy, the visitor's address and HTTPS come from X-Forwarded-* headers.
  // Without this, every visitor would share one rate-limit counter (the proxy's address).
  if (isProduction) app.set('trust proxy', 1);
  if (isProduction) {
    const { missing, warnings } = describeProductionConfiguration(process.env);
    for (const item of missing) console.error(`Production configuration missing: ${item}`);
    for (const item of warnings) console.warn(`Production configuration: ${item}`);
  }

  // Tailwind is compiled and the page has no inline script: the built site runs under a CSP.
  // Vite's development server injects an inline preamble, so CSP stays off while developing.
  app.use(helmet({ contentSecurityPolicy: isProduction ? { useDefaults: false, directives: CONTENT_SECURITY_POLICY } : false }));
  // Pages, code and API answers are compressed (gzip): the home page's code goes from about 1 MB to about 300 KB.
  app.use(compression());

  for (const [route, secretName] of [['/api/stripe/webhook', 'STRIPE_WEBHOOK_SECRET'], ['/api/stripe/connect-webhook', 'STRIPE_CONNECT_WEBHOOK_SECRET']]) {
    app.post(route, express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
      try { if (getPaymentMode() !== 'STRIPE') return sendApiError(res, 503, 'Stripe est désactivé.'); }
      catch { return sendApiError(res, 503, 'Stripe n’est pas configuré.'); }
      const secret = process.env[secretName];
      if (!secret) return sendApiError(res, 503, 'Webhook non configuré.');
      let event: Stripe.Event;
      try { event = getStripe().webhooks.constructEvent(req.body, req.headers['stripe-signature'] as string, secret); }
      catch { return sendApiError(res, 400, 'Signature Stripe invalide.'); }
      void systemHealth.success('STRIPE_WEBHOOK');
      // A Connect endpoint can receive both test/live events. Never mix ledgers.
      if (event.livemode === connectConfiguration().isTest) return res.json({ received: true, ignored: true });
      try {
        if (!event.account && (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded')) await synchronizeCheckout(event.data.object as Stripe.Checkout.Session);
        if (!event.account && ['refund.created', 'refund.updated', 'refund.failed'].includes(event.type)) await synchronizeRefund((event.data.object as Stripe.Refund).id);
        if (!event.account && event.type === 'payment_intent.succeeded') await recurringSeries.synchronizeIntent(event.data.object as Stripe.PaymentIntent);
        // Fraud signals (lot 5): the card used, refused payments and bank disputes are kept for the fraud scan.
        if (!event.account && ['payment_intent.succeeded', 'payment_intent.payment_failed', 'charge.dispute.created'].includes(event.type)) await recordFraudSignal(event).catch(error => console.error('Fraud signal not recorded', error));
        await ownerConnect.handleEvent(event);
        return res.json({ received: true });
      } catch {
        console.error('Stripe webhook processing failed; provider retry required.', event.id);
        return sendApiError(res, 500, 'Synchronisation en attente de nouvelle tentative.');
      }
    });
  }

  app.use(createApiRequestBodyParser());
  app.use('/api/admin', adminApiLimiter);
  app.use((req, res, next) => isMemberDocumentRead(req) ? adminApiLimiter(req, res, next) : next());

  app.post('/api/auth/identify', verificationLimiter, async (req, res) => {
    try {
      normalizeAccountIdentifier(req.body?.identifier);
    } catch (error) {
      return sendApiError(res, 422, (error as Error).message);
    }
    try {
      const result = await resolveAccountEntry(req.body.identifier, {
        email: value => adminAuth.getUserByEmail(value),
        phone: value => adminAuth.getUserByPhoneNumber(value)
      });
      // Never return an email, phone or profile belonging to an existing user.
      res.set('Cache-Control', 'no-store');
      return res.json(result);
    } catch (error) {
      console.error('Account identification failed', (error as { code?: string }).code || 'unavailable');
      return sendApiError(res, 503, 'Impossible de vérifier le compte pour le moment. Réessayez dans quelques instants.');
    }
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    let paymentMode: string = 'UNAVAILABLE';
    try { paymentMode = getPaymentMode(); } catch { /* Invalid configuration disables payment. */ }
    res.json({ status: 'ok', env: process.env.NODE_ENV, paymentMode, stripeTest: process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') === true, emailConfigured: !('error' in getEmailProvider()), reservationEmailsEnabled: reservationEmailConfiguration(process.env).enabled, resendTemplatesEnabled: resendTemplatesEnabled(process.env) });
  });

  // Public calendar only: never expose booking participants, contact data or payment details.
  // Every open search or listing page asks for the calendars every minute. The server keeps a live copy of the
  // current calendars: Firestore sends only the changes, so these requests cost no reads at all.
  const availabilityMirror = new Map<string, Record<string, unknown>>();
  let availabilityMirrorReady = false;
  const startAvailabilityMirror = () => {
    const since = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
    adminDb.collection('booking_availability').where('endDate', '>=', since).onSnapshot(snapshot => {
      for (const change of snapshot.docChanges()) {
        if (change.type === 'removed') availabilityMirror.delete(change.doc.id);
        else availabilityMirror.set(change.doc.id, change.doc.data());
      }
      availabilityMirrorReady = true;
    }, () => {
      // Listener stopped (network, quota): answer from Firestore directly and try again in a minute.
      availabilityMirrorReady = false; availabilityMirror.clear();
      setTimeout(startAvailabilityMirror, 60_000).unref();
    });
  };
  startAvailabilityMirror();
  app.get('/api/availability', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    try {
      const listingId = req.query.listingId;
      if (listingId !== undefined && (typeof listingId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(listingId))) return sendApiError(res, 422, 'Logement invalide.');
      const cutoff = new Date(Date.now() - 24 * 3600_000).toISOString().slice(0, 10);
      const entries: [string, Record<string, unknown>][] = availabilityMirrorReady
        ? [...availabilityMirror].filter(([, value]) => !listingId || value.listingId === listingId)
        : (await (listingId ? adminDb.collection('booking_availability').where('listingId', '==', listingId) : adminDb.collection('booking_availability').where('endDate', '>=', cutoff)).get()).docs.map(item => [item.id, item.data()]);
      const availability = entries.flatMap(([id, value]) => {
        const calendar = publicAvailabilityItem(id, value);
        return calendar && calendar.endDate >= cutoff ? [calendar] : [];
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ availability });
    } catch { return sendApiError(res, 503, 'Impossible de vérifier les disponibilités.'); }
  });

  app.post('/api/bookings', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      try { await operations.assertOpen('bookingsOpen'); await compliance.assertAcceptedForBooking(req.user!.uid); } catch (error) { if (error instanceof ComplianceError || error instanceof OperationsError) return sendApiError(res, error.status, error.message); throw error; }
      const { id, listingId, roomId, startDate, endDate } = req.body || {};
      if (![id, listingId, roomId].every(value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)) ||
          typeof startDate !== 'string' || typeof endDate !== 'string' || !isBookableStay(startDate, endDate)) {
        return sendApiError(res, 422, 'Les informations ou les dates du séjour sont invalides');
      }
      // Booking for someone else: the account pays and stays responsible, the occupant is checked here.
      const forSomeoneElse = req.body?.forSomeoneElse === true;
      let occupant: Occupant | undefined;
      try {
        assertCleaningPolicyAccepted(req.body?.cleaningPolicyVersion); assertDamageDepositAccepted(req.body?.depositPolicyVersion); assertResidenceDeclared(req.body?.residenceDeclarationVersion, forSomeoneElse);
        if (forSomeoneElse) occupant = normalizeOccupant(req.body?.occupant, startDate, { guardianDeclarationVersion: req.body?.guardianDeclarationVersion, parentalAuthorization: req.body?.parentalAuthorization });
      } catch (error) { return sendApiError(res, 422, (error as Error).message); }
      const userRef = adminDb.collection('users').doc(req.user!.uid);
      const listingRef = adminDb.collection('listings').doc(listingId);
      const bookingRef = adminDb.collection('bookings').doc(id);
      const availabilityRef = adminDb.collection('booking_availability').doc(id);
      const createdAt = new Date().toISOString();
      const roomLockRef = adminDb.collection('room_booking_locks').doc(`${listingId}_${roomId}`);
      let createdBooking: Record<string, unknown> | null = null;

      await adminDb.runTransaction(async transaction => {
        const [userSnap, listingSnap, existingBooking, existingAvailability, availabilityQuery, , ownStays] = await Promise.all([
          transaction.get(userRef), transaction.get(listingRef), transaction.get(bookingRef), transaction.get(availabilityRef),
          transaction.get(adminDb.collection('booking_availability').where('listingId', '==', listingId)),
          transaction.get(roomLockRef),
          // The tenant's other stays in this home: one that follows them without a night off extends the same stay.
          transaction.get(adminDb.collection('bookings').where('tenantId', '==', req.user!.uid).where('listingId', '==', listingId)),
        ]);
        if (!userSnap.exists) throw new Error('COMPTE_INTRouvable');
        const user = userSnap.data()!;
        const isAdminAccount = user.role === 'ADMIN';
        if (occupant && typeof user.email === 'string' && user.email.trim().toLowerCase() === occupant.email) throw new OccupantError('Indiquez l’adresse e-mail de l’occupant, différente de la vôtre.');
        const identityDocument = typeof user.documents?.idCard === 'string' && user.documents.idCard.length > 0;
        const exceptionRecord = hasVerificationException(user) ? await transaction.get(adminDb.collection('verification_exceptions').doc(`USER_${req.user!.uid}`)) : undefined;
        const testException = hasTrustedVerificationException(user, exceptionRecord?.data(), req.user!.uid);
        if (user.status === 'SUSPENDED') throw new Error('COMPTE_SUSPENDU');
        if (!isAdminAccount && !testException && (user.status !== 'APPROVED' || user.emailVerified !== true || !hasRequiredPhoneNumber(user) || user.identityVerified !== true || !identityDocument)) {
          throw new Error('VERIFICATION_REQUISE');
        }
        if (!listingSnap.exists || listingSnap.data()?.status !== 'APPROVED') throw new Error('LOGEMENT_INDISPONIBLE');
        const listing = listingSnap.data() as import('./types').Listing;
        if (listing.ownerId === req.user!.uid) throw new Error('PROPRE_LOGEMENT');
        const room = listing.rooms?.find((item: Room) => item.id === roomId);
        if (!room || !Number.isFinite(room.pricePerDay) || room.pricePerDay <= 0) throw new Error('CHAMBRE_INVALIDE');
        const nights = countNights(startDate, endDate);
        const availability = availabilityQuery.docs.map(item => item.data() as BookingAvailability);
        // The minimum may be lowered to a gap the stay exactly fills between two occupations of the room.
        if (nights < requiredNightsForStay(room, listing, availability, startDate, endDate)) throw new Error('DATES_INVALIDES');
        const activeOwnStays = ownStays.docs.map(item => item.data() as Booking).filter(item => item.status !== 'CANCELLED');
        if (nights > MAX_STAY_NIGHTS || longestContinuousNights([...activeOwnStays, { startDate, endDate }]) > MAX_STAY_NIGHTS) throw new Error('SEJOUR_TROP_LONG');
        if (!isRoomAvailableForStay(room, listing, availability, startDate, endDate)) throw new Error('DATES_INDISPONIBLES');
        if (existingBooking.exists || existingAvailability.exists) throw new Error('RESERVATION_EXISTANTE');

        const basePrice = room.pricePerDay * nights;
        const cleaningFee = Number.isFinite(Number(listing.cleaningFee)) ? Math.max(0, Number(listing.cleaningFee)) : 0;
        const fullFee = serviceFee(basePrice);
        // Lot 8: a promo code or the member's credit lowers Haven's fee only; the owner's share never changes.
        const discount = await sponsorship.quote(transaction, req.user!.uid, req.body?.promoCode, Math.round(fullFee * 100));
        const platformFee = Math.round(fullFee * 100 - discount.totalCents) / 100;
        const access = await transaction.get(adminDb.collection('listing_access').doc(listingId));
        const booking: Booking = {
          timeZone: access.data()?.timeZone || 'Europe/Paris',
          id, listingId, listingTitle: listing.title, roomId, roomName: room.name || 'Chambre', tenantId: req.user!.uid,
          ownerId: listing.ownerId, startDate, endDate, status: 'PENDING', basePrice, cleaningFee,
          platformFee, totalPrice: basePrice + cleaningFee + platformFee, createdAt, rules: currentRules(), ...(discount.totalCents || discount.referralSponsorId ? { discount } : {}),
          paymentStatus: 'PENDING', bookingMode: 'INSTANT', cleaningPolicyVersion: CLEANING_POLICY_VERSION, cleaningPolicyAcceptedAt: createdAt,
          depositConsent: { version: DAMAGE_DEPOSIT_POLICY.version, text: DAMAGE_DEPOSIT_CONSENT_TEXT, amountCents: DAMAGE_DEPOSIT_POLICY.amountCents, acceptedAt: createdAt },
          residenceDeclaration: residenceDeclarationRecord(createdAt, forSomeoneElse),
          ...(occupant ? { occupant: { ...occupant, ...(occupant.minor ? { parentalAuthorizationId: id } : {}) } } : {}),
          ...(occupant?.minor ? { guardianDeclaration: guardianDeclarationRecord(createdAt) } : {}),
          checkInTime: listing.checkInTime || '15:00', checkOutTime: listing.checkOutTime || '11:00',
        };
        if (occupant?.minor) transaction.set(adminDb.collection('occupant_documents').doc(id), { bookingIds: [id], tenantId: req.user!.uid, dataUrl: req.body.parentalAuthorization, uploadedAt: createdAt });
        transaction.set(roomLockRef, { updatedAt: createdAt });
        transaction.create(bookingRef, booking);
        transaction.create(availabilityRef, {
          id, bookingId: id, listingId, roomId, startDate, endDate, status: 'PENDING', updatedAt: createdAt,
        });
        createdBooking = booking as unknown as Record<string, unknown>;
      });
      // Short reference for people (« R-2026-0042 »); the long identifier stays the only key to the booking.
      const reference = await assignBookingReference(adminDb, id).catch(error => { console.error('Booking reference failed', error); return null; });
      if (reference && createdBooking) createdBooking = { ...createdBooking, reference };
      return res.status(201).json({ booking: createdBooking });
    } catch (error) {
      if (error instanceof OccupantError) return sendApiError(res, error.status, error.message);
      const reason = error instanceof Error ? error.message : '';
      if (reason === 'COMPTE_SUSPENDU') return sendApiError(res, 403, 'Votre compte est suspendu : vous ne pouvez pas réserver pour le moment. Vos demandes à Haven restent accessibles.');
      if (reason === 'VERIFICATION_REQUISE') return sendApiError(res, 403, 'La validation manuelle de votre compte et de votre pièce d’identité est requise pour réserver');
      if (reason === 'LOGEMENT_INDISPONIBLE' || reason === 'CHAMBRE_INVALIDE') return sendApiError(res, 404, 'Ce logement ou cette chambre n’est plus disponible');
      if (reason === 'PROPRE_LOGEMENT') return sendApiError(res, 403, 'Vous ne pouvez pas réserver votre propre logement');
      if (reason === 'DATES_INVALIDES') return sendApiError(res, 422, 'Ces dates ne respectent pas la durée minimale du séjour');
      if (reason === 'SEJOUR_TROP_LONG') return sendApiError(res, 422, MAX_STAY_MESSAGE);
      if (reason === 'DATES_INDISPONIBLES' || reason === 'RESERVATION_EXISTANTE') return sendApiError(res, 409, 'Ces dates viennent d’être réservées. Choisissez une autre période');
      console.error('Booking request creation failed', error);
      return sendApiError(res, 500, 'La demande de réservation n’a pas pu être enregistrée. Réessayez dans quelques instants');
    }
  });

  app.post('/api/booking-series', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      try { await operations.assertOpen('bookingsOpen'); await compliance.assertAcceptedForBooking(req.user!.uid); } catch (error) { if (error instanceof ComplianceError || error instanceof OperationsError) return sendApiError(res, error.status, error.message); throw error; }
      try { assertCleaningPolicyAccepted(req.body?.cleaningPolicyVersion); assertDamageDepositAccepted(req.body?.depositPolicyVersion); } catch (error) { return sendApiError(res, 422, (error as Error).message); }
      const created = await recurringSeries.create(req.user!.uid, req.body || {});
      return res.status(201).json(created);
    } catch (error) {
      if (error instanceof SeriesError) return sendApiError(res, error.status, error.message);
      if (error instanceof PaymentConfigurationError) return sendApiError(res, error.status, error.message);
      if (error instanceof Error && error.message === 'VERIFICATION_REQUISE') return sendApiError(res, 403, 'La validation manuelle de votre compte et de votre pièce d’identité est requise pour réserver');
      console.error('Recurring series creation failed', error);
      return sendApiError(res, 500, 'Votre série de séjours n’a pas pu être enregistrée. Réessayez dans quelques instants');
    }
  });

  /**
   * Records an arrival or departure inventory. The account that booked does it, or the occupant from the stay
   * space when the booking was made for someone else (the report stays attached to the account that booked).
   */
  async function recordInventory(id: string, body: any, actor: { uid: string } | { occupantBookingId: string }) {
      const ref = adminDb.collection('bookings').doc(id);
      const report = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new BookingLifecycleError('Réservation introuvable', 404);
        const booking = { ...snapshot.data(), id } as Booking;
        const byOccupant = 'occupantBookingId' in actor;
        if (byOccupant ? actor.occupantBookingId !== id || !booking.occupant : booking.tenantId !== actor.uid) throw new BookingLifecycleError('Accès refusé.', 403);
        const actorUid = booking.tenantId;
        const req = { user: { uid: actorUid }, body };
        const input = req.body.report as import('./types').InventoryReport;
        const linkedId = input.type === 'IN' ? booking.checkInReportId : input.type === 'OUT' ? booking.checkOutReportId : undefined;
        if (linkedId && linkedId === input.id) {
          const saved = await transaction.get(adminDb.collection('inventory').doc(linkedId));
          if (!saved.exists) throw new BookingLifecycleError('Le document est momentanément indisponible. Contactez Haven.', 503);
          return recoverInventoryReport(booking, req.user!.uid, input, saved.data() as import('./types').InventoryReport);
        }
        const listingSnap = await transaction.get(adminDb.collection('listings').doc(booking.listingId));
        if (!listingSnap.exists) throw new BookingLifecycleError('Logement introuvable', 404);
        const listing = listingSnap.data() as Listing;
        const now = new Date();
        const report = prepareInventoryReport(booking, listing, req.user!.uid, req.body.report, now);
        const tenantSnapshot = await transaction.get(adminDb.collection('users').doc(booking.tenantId));
        const tenant = tenantSnapshot.data() || {};
        if (byOccupant) Object.assign(report, { submittedBy: 'OCCUPANT' as const });
        report.stay = { listingTitle: booking.listingTitle || listing.title, roomName: booking.roomName || 'Chambre', startDate: booking.startDate, endDate: booking.endDate, tenantName: byOccupant && booking.occupant ? `${booking.occupant.firstName} ${booking.occupant.lastName} (occupant, réservé par ${[tenant.firstName, tenant.lastName].filter(Boolean).join(' ') || 'le locataire'})` : [tenant.firstName, tenant.lastName].filter(Boolean).join(' ') || 'Locataire', timeZone: booking.timeZone || 'Europe/Paris' };
        let details: any = {};
        try { details = JSON.parse(report.comments) || {}; } catch { /* Older forms use plain text. */ }
        const issues: { category: string; subCategory: string; description: string; photo?: string }[] = [];
        if (report.type === 'OUT' && details.incident?.subCategory) issues.push(details.incident);
        if (report.type === 'IN' && Array.isArray(details.nonConformities)) for (const item of details.nonConformities) {
          issues.push({ category: 'État du logement', subCategory: item.clean === false ? 'Ménage non fait' : 'Non-conformité à l’arrivée', description: `${item.area === 'ROOM' ? 'Chambre' : 'Espaces communs'} : ${String(item.comment || 'Non-conformité signalée à l’arrivée').slice(0, 4500)}`, photo: details.assessments?.[item.area]?.photos?.[0] || item.photos?.[0] || '' });
        }
        if (issues.length > 3) throw new BookingLifecycleError('Trop de problèmes dans cet état des lieux.', 422);
        const routedIssues = issues.map((issue, index) => routeStayIssue({ ...issue, id: `inc-${report.id}-${index}`, bookingId: id, listingId: booking.listingId, ownerId: booking.ownerId, reporterId: booking.tenantId, createdAt: now.toISOString() }));
        transaction.create(adminDb.collection('inventory').doc(report.id), report);
        if (report.type === 'IN') transaction.create(adminDb.collection('owner_arrivals').doc(id), { reportId: report.id, tenantId: booking.tenantId, arrivedAt: now.toISOString() });
        const mailKind = report.type === 'IN' ? 'CHECKIN' : 'CHECKOUT';
        transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${id}-${mailKind}`), reservationMailJob(id, mailKind, report.date, report.id));
        for (const issue of routedIssues) {
          if (issue.destination === 'OWNER') transaction.create(adminDb.collection('incidents').doc(issue.incident.id), issue.incident);
          else transaction.create(adminDb.collection('reports').doc(issue.report.id), issue.report);
        }
        const documentId = `doc-${report.id}`;
        transaction.create(adminDb.collection('documents').doc(documentId), {
          id: documentId, userId: booking.tenantId, bookingId: id,
          title: `${report.type === 'IN' ? 'État des lieux d’entrée' : 'État des lieux de sortie'} - ${listing.title}`,
          type: report.type === 'IN' ? 'INVENTORY_IN' : 'INVENTORY_OUT',
          url: '', reportId: report.id, createdAt: now.toISOString(), listingTitle: listing.title
        });
        transaction.update(ref, report.type === 'IN' ? { checkInReportId: report.id } : { checkOutReportId: report.id, status: 'COMPLETED', completedAt: now.toISOString() });
        if (report.type === 'OUT') {
          const invitation = reviewInvitationMail({ ...booking, status: 'COMPLETED', completedAt: now.toISOString(), checkOutReportId: report.id });
          if (invitation) transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${id}-REVIEW_INVITE`), invitation);
        }
        if (report.type === 'OUT') transaction.set(adminDb.collection('booking_availability').doc(id), {
          id, bookingId: id, listingId: booking.listingId, roomId: booking.roomId,
          startDate: booking.startDate, endDate: booking.endDate, status: 'COMPLETED', updatedAt: now.toISOString()
        });
        return report;
      });
      void deliverReservationMail();
      if (report.type === 'IN') void ownerConnect.releaseArrivedBookings().catch(() => console.error('Arrival transfer queued for retry.'));
      // A real arrival: the sponsor of a first stay is rewarded, the owner's introducer earns their share.
      if (report.type === 'IN') void sponsorship.onArrival(id).catch(error => console.error('Sponsorship arrival will be retried', error));
      return report;
  }

  app.post('/api/bookings/:bookingId/inventory', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !req.body?.report) return sendApiError(res, 422, 'État des lieux invalide');
      const report = await recordInventory(id, req.body, { uid: req.user!.uid });
      return res.status(201).json({ report });
    } catch (error) {
      if (error instanceof BookingLifecycleError) return sendApiError(res, error.status, error.message);
      console.error('Inventory submission failed', error);
      return sendApiError(res, 503, 'L’état des lieux n’a pas pu être enregistré. Réessayez.');
    }
  });

  // ---- Stay space of an occupant without an account (booking made for someone else), opened by a personal link. ----
  async function openOccupantStay(token: unknown) {
    if (!isWellFormedOccupantToken(token)) throw new BookingLifecycleError('Ce lien n’est pas valide. Demandez à la personne qui a réservé de vous renvoyer votre lien.', 404);
    const access = (await adminDb.collection('occupant_access').doc(hashOccupantToken(token)).get()).data() as OccupantAccess | undefined;
    const snapshot = access ? await adminDb.collection('bookings').doc(access.bookingId).get() : undefined;
    const booking = snapshot?.exists ? { ...snapshot.data(), id: snapshot.id } as Booking : undefined;
    const problem = occupantAccessProblem(access, booking);
    if (problem) throw new BookingLifecycleError(problem, 403);
    return booking!;
  }
  const occupantRoute = (handler: (req: Request, res: Response, booking: Booking) => Promise<unknown>) => async (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const booking = await openOccupantStay(req.params.token);
      return await handler(req, res, booking);
    } catch (error) {
      if (error instanceof BookingLifecycleError) return sendApiError(res, error.status, error.message);
      console.error('Occupant stay space failed', error);
      return sendApiError(res, 503, error instanceof Error && error.message ? error.message : 'Votre espace séjour est momentanément indisponible.');
    }
  };

  app.get('/api/stay/:token', sensitiveApiLimiter, occupantRoute(async (_req, res, booking) => {
    const [receiptSnap, tenantSnap, ownerSnap, listingSnap] = await Promise.all([
      adminDb.collection('reservation_confirmations').doc(booking.id).get(), adminDb.collection('users').doc(booking.tenantId).get(),
      adminDb.collection('users').doc(booking.ownerId).get(), adminDb.collection('listings').doc(booking.listingId).get(),
    ]);
    const receipt = receiptSnap.data() as ReservationConfirmation | undefined;
    if (!receipt) throw new BookingLifecycleError('Les informations du séjour sont en cours de préparation. Réessayez dans quelques minutes.', 503);
    const listing = listingSnap.data() as Listing | undefined;
    const guideAvailable = canReleaseArrivalInstructions(booking, receipt.instructionsDueAt);
    const access = guideAvailable ? (await adminDb.collection('listing_access').doc(booking.listingId).get()).data() : undefined;
    const roomGuide = guideAvailable ? await adminDb.collection('listing_access').doc(booking.listingId).collection('room_guides').doc(booking.roomId).get() : undefined;
    const guide = releasedStayGuide(booking, receipt.instructionsDueAt, access, Date.now(), roomGuide?.exists ? normalizeRoomGuide(roomGuide.data()) : undefined);
    const room = listing?.rooms?.find(item => item.id === booking.roomId);
    return res.json({
      stay: {
        id: booking.id, listingId: booking.listingId, roomId: booking.roomId, tenantId: booking.tenantId, ownerId: booking.ownerId,
        listingTitle: receipt.listingTitle, roomName: receipt.roomName, startDate: booking.startDate, endDate: booking.endDate,
        checkInTime: receipt.checkInTime, checkOutTime: receipt.checkOutTime, timeZone: receipt.timeZone, status: booking.status, paymentStatus: booking.paymentStatus,
        checkInReportId: booking.checkInReportId || null, checkOutReportId: booking.checkOutReportId || null, cleaningPolicyVersion: booking.cleaningPolicyVersion || null,
      },
      occupant: { firstName: booking.occupant!.firstName, lastName: booking.occupant!.lastName },
      bookerName: receipt.tenantName, ownerFirstName: String(ownerSnap.data()?.firstName || 'Le propriétaire'), bookerFirstName: String(tenantSnap.data()?.firstName || ''),
      address: receipt.address, rules: receipt.rules,
      room: room ? { id: room.id, name: room.name || receipt.roomName } : null,
      instructionsDueAt: receipt.instructionsDueAt, ...guide,
    });
  }));

  app.post('/api/stay/:token/inventory', sensitiveApiLimiter, occupantRoute(async (req, res, booking) => {
    if (!req.body?.report) return sendApiError(res, 422, 'État des lieux invalide');
    const report = await recordInventory(booking.id, req.body, { occupantBookingId: booking.id });
    return res.status(201).json({ report });
  }));

  app.post('/api/stay/:token/issues', sensitiveApiLimiter, occupantRoute(async (req, res, booking) => {
    const input = req.body;
    if (!input || !/^[a-zA-Z0-9_-]{1,160}$/.test(input.id || '')) return sendApiError(res, 422, 'Signalement invalide.');
    const destination = await adminDb.runTransaction(async transaction => {
      // Reported on behalf of the account that booked, which stays responsible for the stay.
      const bound = { ...bindStayIssueToBooking(booking, booking.tenantId, { ...input, reportedUserIds: undefined, bookingId: booking.id, createdAt: new Date().toISOString() }), reportedByOccupant: `${booking.occupant!.firstName} ${booking.occupant!.lastName}` };
      const routed = routeStayIssue(bound);
      const record = { ...(routed.destination === 'OWNER' ? routed.incident : routed.report), reportedByOccupant: bound.reportedByOccupant };
      const ref = adminDb.collection(routed.destination === 'OWNER' ? 'incidents' : 'reports').doc(input.id);
      const existing = await transaction.get(ref);
      if (existing.exists) {
        if (existing.data()?.bookingId !== booking.id) throw new BookingLifecycleError('Identifiant déjà utilisé.', 409);
      } else {
        transaction.create(ref, record);
        if (routed.destination === 'OWNER') {
          const ownerJob = ownerMailJob('OWNER_INCIDENT', routed.incident.ownerId, routed.incident.createdAt, { incidentId: routed.incident.id });
          transaction.set(adminDb.collection('reservation_mail_outbox').doc(ownerMailId(ownerJob)), ownerJob);
        }
      }
      return routed.destination;
    });
    return res.json({ destination });
  }));

  // Messages: the occupant writes in the conversation of the booking, shown to the owner and to the account that booked.
  app.get('/api/stay/:token/messages', sensitiveApiLimiter, occupantRoute(async (_req, res, booking) => {
    const snapshot = await adminDb.collection('messages').where('bookingId', '==', booking.id).get();
    const messages = snapshot.docs.map(item => item.data() as Message & { sentByOccupant?: boolean })
      .filter(message => [booking.tenantId, booking.ownerId].includes(message.senderId))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map(message => ({ id: message.id, content: message.content, timestamp: message.timestamp, from: message.senderId === booking.ownerId ? 'OWNER' : message.sentByOccupant ? 'OCCUPANT' : 'BOOKER' }));
    return res.json({ messages });
  }));
  app.post('/api/stay/:token/messages', sensitiveApiLimiter, occupantRoute(async (req, res, booking) => {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length >= 5000) return sendApiError(res, 422, 'Le message doit contenir entre 1 et 4 999 caractères.');
    const message = { ...createChatMessage(content, booking.tenantId, booking.ownerId, booking.id), sentByOccupant: true, occupantName: `${booking.occupant!.firstName} ${booking.occupant!.lastName}` };
    await adminDb.collection('messages').doc(message.id).create(message);
    return res.status(201).json({ message: { id: message.id, content: message.content, timestamp: message.timestamp, from: 'OCCUPANT' } });
  }));

  // The account that booked can send the occupant a new link (also valid until 7 days after departure).
  app.post('/api/bookings/:bookingId/occupant-link', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Réservation invalide.');
      const ref = adminDb.collection('bookings').doc(id);
      const sentAt = new Date().toISOString();
      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const booking = snapshot.exists ? { ...snapshot.data(), id } as Booking & { occupantLinkSentAt?: string } : undefined;
        if (!booking || booking.tenantId !== req.user!.uid) throw new BookingLifecycleError('Accès refusé.', 403);
        if (!booking.occupant) throw new BookingLifecycleError('Cette réservation n’a pas d’occupant à prévenir.', 409);
        const problem = occupantAccessProblem(occupantAccessRecord(booking, sentAt), booking);
        if (problem) throw new BookingLifecycleError(problem, 409);
        if (booking.occupantLinkSentAt && Date.now() - Date.parse(booking.occupantLinkSentAt) < OCCUPANT_LINK_RESEND_MINUTES * 60_000) throw new BookingLifecycleError(`Un lien vient d’être envoyé. Réessayez dans ${OCCUPANT_LINK_RESEND_MINUTES} minutes.`, 429);
        const token = createOccupantToken();
        transaction.create(adminDb.collection('occupant_access').doc(hashOccupantToken(token)), occupantAccessRecord(booking, sentAt));
        transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${id}-OCCUPANT_INVITE-${Date.now()}`), { ...reservationMailJob(id, 'OCCUPANT_INVITE', sentAt), accessToken: token });
        transaction.update(ref, { occupantLinkSentAt: sentAt });
      });
      void deliverReservationMail();
      return res.json({ sentAt });
    } catch (error) {
      if (error instanceof BookingLifecycleError) return sendApiError(res, error.status, error.message);
      return sendApiError(res, 503, 'Le lien n’a pas pu être renvoyé. Réessayez.');
    }
  });

  app.post('/api/bookings/:bookingId/complete', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bookingId = String(req.params.bookingId);
      const bookingRef = adminDb.collection('bookings').doc(bookingId);
      const bookingSnap = await bookingRef.get();
      if (!bookingSnap.exists) return sendApiError(res, 404, 'Réservation introuvable');
      const booking = bookingSnap.data()!;
      if (booking.tenantId !== req.user?.uid) return sendApiError(res, 403, 'Seul le locataire peut terminer ce séjour');
      if (booking.status === 'COMPLETED' && booking.completedAt) return res.json({ completedAt: booking.completedAt });
      if (booking.status !== 'CONFIRMED') return sendApiError(res, 409, 'Seul un séjour confirmé peut être terminé');
      const reportId = typeof booking.checkOutReportId === 'string' ? booking.checkOutReportId : '';
      if (!reportId || (req.body?.checkOutReportId && req.body.checkOutReportId !== reportId)) {
        return sendApiError(res, 409, 'Terminez d’abord l’état des lieux de sortie');
      }
      const reportSnap = await adminDb.collection('inventory').doc(reportId).get();
      const report = reportSnap.data();
      if (!reportSnap.exists || report?.bookingId !== bookingId || report?.tenantId !== req.user.uid || report?.type !== 'OUT') {
        return sendApiError(res, 409, 'L’état des lieux de sortie doit être validé avant de terminer le séjour');
      }
      const completedAt = new Date().toISOString();
      await adminDb.runTransaction(async transaction => {
        const current = await transaction.get(bookingRef);
        if (!current.exists || current.data()?.tenantId !== req.user?.uid) throw new Error('Réservation introuvable ou accès refusé');
        if (current.data()?.status === 'COMPLETED' && current.data()?.completedAt) return;
        if (current.data()?.status !== 'CONFIRMED' || current.data()?.checkOutReportId !== reportId) throw new Error('Le séjour ne peut plus être terminé');
        transaction.update(bookingRef, { status: 'COMPLETED', completedAt });
      });
      const refreshed = await bookingRef.get();
      return res.json({ completedAt: refreshed.data()?.completedAt || completedAt });
    } catch (error) {
      console.error('Booking completion failed', error);
      return sendApiError(res, 500, 'Impossible de terminer le séjour');
    }
  });

  app.post('/api/bookings/:bookingId/review', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bookingId = String(req.params.bookingId);
      const bookingRef = adminDb.collection('bookings').doc(bookingId);
      const reviewRef = adminDb.collection('reviews').doc(reviewIdForBooking(bookingId));
      const rating = req.body?.rating;
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
      let platformFeedback;
      try { platformFeedback = normalizePlatformFeedback(req.body?.platformFeedback); }
      catch (error) { return sendApiError(res, 422, error instanceof Error ? error.message : 'Avis Haven invalide.'); }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 2000) {
        return sendApiError(res, 422, 'La note ou le commentaire est invalide');
      }
      const [bookingSnap, tenantSnap] = await Promise.all([
        bookingRef.get(), adminDb.collection('users').doc(req.user!.uid).get()
      ]);
      if (!bookingSnap.exists) return sendApiError(res, 404, 'Réservation introuvable');
      const booking = bookingSnap.data()!;
      if (booking.tenantId !== req.user?.uid) return sendApiError(res, 403, 'Seul le locataire peut noter ce séjour');
      if (booking.status !== 'COMPLETED' || !booking.completedAt) return sendApiError(res, 409, 'Le séjour doit être terminé avant de pouvoir être noté');
      if (!isStayReviewWindowOpen(booking.completedAt, booking.endDate)) return sendApiError(res, 409, 'Le délai de 7 jours pour noter ce séjour est écoulé');

      const createdAt = new Date().toISOString();
      const tenant = tenantSnap.data() || {};
      const listingRef = adminDb.collection('listings').doc(booking.listingId);
      await adminDb.runTransaction(async transaction => {
        const [currentBooking, existingReview, listingSnap] = await Promise.all([
          transaction.get(bookingRef), transaction.get(reviewRef), transaction.get(listingRef)
        ]);
        if (!currentBooking.exists || currentBooking.data()?.tenantId !== req.user?.uid || currentBooking.data()?.status !== 'COMPLETED') {
          throw new Error('Séjour non admissible');
        }
        const current = currentBooking.data()!;
        if (!isStayReviewWindowOpen(current.completedAt, current.endDate)) throw new Error('Délai de notation écoulé');
        if (existingReview.exists) throw new Error('Un avis définitif existe déjà pour ce séjour');
        const previousCount = Number(listingSnap.data()?.reviewsCount) || 0;
        const previousAverage = Number(listingSnap.data()?.rating) || 0;
        const newCount = previousCount + 1;
        transaction.create(reviewRef, {
          id: reviewRef.id,
          bookingId,
          authorId: req.user!.uid,
          authorName: [tenant.firstName, tenant.lastName?.[0] ? `${tenant.lastName[0]}.` : ''].filter(Boolean).join(' ') || 'Locataire',
          authorAvatarUrl: tenant.avatarUrl || '',
          targetId: current.listingId,
          targetType: 'LISTING',
          rating,
          comment,
          isAutomatic: false,
          createdAt,
        });
        if (platformFeedback) transaction.create(adminDb.collection('platform_feedback').doc(reviewRef.id), {
          id: reviewRef.id, bookingId, authorId: req.user!.uid, authorName: tenant.firstName || 'Locataire',
          rating: platformFeedback.rating, comment: platformFeedback.comment, createdAt,
        });
        if (listingSnap.exists) transaction.update(listingRef, {
          rating: Number(((previousAverage * previousCount + rating) / newCount).toFixed(1)),
          reviewsCount: newCount,
        });
      });
      return res.status(201).json({ id: reviewRef.id, bookingId, rating, comment, createdAt, isAutomatic: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('définitif') || message.includes('écoulé') || message.includes('admissible')) return sendApiError(res, 409, message);
      console.error('Stay review creation failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer cet avis');
    }
  });

  app.get('/api/admin/platform-feedback', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!await requireAdmin(req, res, 'content.read')) return;
    try {
      let query = adminDb.collection('platform_feedback').orderBy('createdAt', 'desc').limit(50);
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
      if (cursor) {
        if (!/^[a-zA-Z0-9_-]{1,200}$/.test(cursor)) return sendApiError(res, 422, 'Pagination invalide.');
        const previous = await adminDb.collection('platform_feedback').doc(cursor).get();
        if (!previous.exists) return sendApiError(res, 422, 'Pagination invalide.');
        query = query.startAfter(previous);
      }
      const snapshot = await query.get();
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ feedback: snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })), nextCursor: snapshot.size === 50 ? snapshot.docs[snapshot.size - 1].id : null });
    } catch { return sendApiError(res, 503, 'Les retours Haven sont indisponibles.'); }
  });

  app.post('/api/reviews/finalize-expired', sensitiveApiLimiter, requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      await finalizeExpiredStayReviews();
      return res.json({ finalized: true });
    } catch (error) {
      console.error('Expired stay reviews finalization failed', error);
      return sendApiError(res, 500, 'Impossible de finaliser les avis arrivés à échéance');
    }
  });

  // Administrative accounts are managed server-side so that elevation,
  // revocation and every related decision have a durable audit trail.
  app.get('/api/admin/audit', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requirePrimaryAdmin(req, res);
      if (!actor) return;
      const snapshot = await adminDb.collection('admin_audit').orderBy('createdAt', 'desc').limit(250).get();
      return res.json({ entries: snapshot.docs.map(item => item.data()) });
    } catch (error) {
      console.error('Admin audit list failed', error);
      return sendApiError(res, 500, 'Impossible de charger le journal administratif');
    }
  });

  app.post('/api/stay-issues', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const input = req.body;
    if (!input || !/^[a-zA-Z0-9_-]{1,160}$/.test(input.id || '') || !/^[a-zA-Z0-9_-]{1,160}$/.test(input.bookingId || '')) return sendApiError(res, 422, 'Séjour ou identifiant invalide.');
    try {
      // Housemates named in the report must really share this stay: checked here, never trusted from the form.
      const named = reportedHousemates(input.reportedUserIds, req.user!.uid);
      if (named.length) {
        const stay = (await adminDb.collection('bookings').doc(input.bookingId).get()).data() as Booking | undefined;
        if (!stay || stay.tenantId !== req.user!.uid) throw new Error('Séjour introuvable.');
        const sameHome = await adminDb.collection('bookings').where('listingId', '==', stay.listingId).get();
        assertReportedAreHousemates(named, eligibleHousemateBookings(sameHome.docs.map(item => item.data()), { viewerId: stay.tenantId, roomId: stay.roomId, startDate: stay.startDate, endDate: stay.endDate }).map(item => item.tenantId));
      }
      const destination = await adminDb.runTransaction(async transaction => {
        const booking = await transaction.get(adminDb.collection('bookings').doc(input.bookingId));
        if (!booking.exists) throw new Error('Séjour introuvable.');
        const bound = bindStayIssueToBooking(booking.data() as import('./types').Booking, req.user!.uid, { ...input, createdAt: new Date().toISOString() });
        const routed = routeStayIssue(bound);
        const record = routed.destination === 'OWNER' ? routed.incident : routed.report;
        const ref = adminDb.collection(routed.destination === 'OWNER' ? 'incidents' : 'reports').doc(input.id);
        const existing = await transaction.get(ref);
        if (existing.exists) {
          if (existing.data()?.reporterId !== req.user!.uid || existing.data()?.bookingId !== input.bookingId) throw new Error('Identifiant déjà utilisé.');
        } else {
          transaction.create(ref, record);
          if (routed.destination === 'OWNER') {
            const ownerJob = ownerMailJob('OWNER_INCIDENT', routed.incident.ownerId, routed.incident.createdAt, { incidentId: routed.incident.id });
            transaction.set(adminDb.collection('reservation_mail_outbox').doc(ownerMailId(ownerJob)), ownerJob);
          }
        }
        return routed.destination;
      });
      return res.json({ destination });
    } catch (error) {
      console.error('Stay issue submission failed', error);
      return sendApiError(res, 422, error instanceof Error ? error.message : 'Impossible de transmettre le problème.');
    }
  });

  app.post('/api/incidents/:incidentId/escalate', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.incidentId);
      if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return sendApiError(res, 422, 'Incident invalide.');
      const incidentRef = adminDb.collection('incidents').doc(id);
      const reportRef = adminDb.collection('reports').doc(`incident_${id}`);
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(incidentRef);
        if (!snapshot.exists) throw new IncidentEscalationError('Incident introuvable.', 404);
        const incident = { ...snapshot.data(), id } as import('./types').Incident;
        if (incident.reporterId !== req.user!.uid) throw new IncidentEscalationError('Seul l’auteur de l’incident peut demander l’intervention de Haven.', 403);
        if (incident.escalationReportId) return { reportId: incident.escalationReportId, alreadySent: true };
        const prepared = prepareIncidentEscalation(incident, req.user!.uid, req.body?.reason, reportRef.id);
        const existing = await transaction.get(reportRef);
        if (existing.exists && (existing.data()?.reporterId !== req.user!.uid || existing.data()?.incidentId !== id)) throw new IncidentEscalationError('Un signalement utilise déjà cet identifiant.', 409);
        if (!existing.exists) transaction.create(reportRef, prepared.report);
        transaction.update(incidentRef, prepared.update);
        return { reportId: reportRef.id, alreadySent: existing.exists };
      });
      return res.json(result);
    } catch (error) {
      if (error instanceof IncidentEscalationError) return sendApiError(res, error.status, error.message);
      console.error('Incident escalation failed', error);
      return sendApiError(res, 500, 'Impossible de transmettre la demande à Haven.');
    }
  });

  app.post('/api/incidents/:incidentId/status', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.incidentId);
      if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return sendApiError(res, 422, 'Incident invalide.');
      const ref = adminDb.collection('incidents').doc(id);
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new OwnerIncidentError('Incident introuvable.', 404);
        const update = prepareOwnerIncidentUpdate(snapshot.data() as import('./types').Incident, req.user!.uid, req.body?.status, req.body?.ownerNotes ?? '');
        transaction.update(ref, update);
        return update;
      });
      return res.json(result);
    } catch (error) {
      if (error instanceof OwnerIncidentError) return sendApiError(res, error.status, error.message);
      console.error('Owner incident update failed', error);
      return sendApiError(res, 500, 'Impossible de mettre à jour cet incident.');
    }
  });

  app.post('/api/admin/verification-exceptions/:targetType/:targetId', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requirePrimaryAdmin(req, res); if (!actor) return;
      const type = String(req.params.targetType); const id = String(req.params.targetId);
      if (!['USER', 'LISTING'].includes(type) || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Élément invalide.');
      const ref = adminDb.collection(type === 'USER' ? 'users' : 'listings').doc(id);
      const exceptionRef = adminDb.collection('verification_exceptions').doc(`${type}_${id}`);
      const auditRef = adminDb.collection('admin_audit').doc();
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new VerificationExceptionError('Élément introuvable.', 404);
        const before = snapshot.data()!;
        const update = prepareVerificationException(type, before, actor, req.body?.mode, req.body?.reason, auditRef.id);
        if (type === 'USER' && req.body.mode === 'GRANT' && update.verificationException) {
          const job = accountDecisionMail(id, before, 'ACCOUNT_APPROVED', update.verificationException.grantedAt, auditRef.id);
          if (job) transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${id}-ACCOUNT_APPROVED-${auditRef.id}`), job);
        }
        transaction.update(ref, update);
        transaction.set(exceptionRef, { active: req.body.mode === 'GRANT', subjectId: id, decisionId: auditRef.id, actorId: actor.uid, reason: req.body.reason.trim(), updatedAt: new Date().toISOString() });
        transaction.create(auditRef, {
          id: auditRef.id, actorId: actor.uid, actorName: actor.name,
          action: `${type}_TEST_${req.body.mode === 'GRANT' ? 'APPROVED' : 'REVOKED'}`,
          category: type === 'USER' ? 'ACCOUNT' : 'LISTING', targetType: type, targetId: id,
          ...buildAuditTargetSnapshot(type, before), beforeStatus: before.status || 'PENDING', afterStatus: update.status,
          summary: `${req.body.mode === 'GRANT' ? 'Validation exceptionnelle de test accordée' : 'Dérogation de test retirée'} par l’administrateur principal. Motif : ${req.body.reason.trim()}`,
          createdAt: new Date().toISOString()
        });
        return update;
      });
      void deliverReservationMail();
      return res.json(result);
    } catch (error) {
      if (error instanceof VerificationExceptionError) return sendApiError(res, error.status, error.message);
      console.error('Verification exception failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer cette dérogation.');
    }
  });

  app.post('/api/listings/test-create', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const input = req.body?.listing;
      if (!input || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.id || '')) return sendApiError(res, 422, 'Annonce invalide.');
      const ownerRef = adminDb.collection('users').doc(req.user!.uid);
      const listingRef = adminDb.collection('listings').doc(input.id);
      const saved = await adminDb.runTransaction(async transaction => {
        const [profile, exception] = await Promise.all([
          transaction.get(ownerRef), transaction.get(adminDb.collection('verification_exceptions').doc(`USER_${req.user!.uid}`))
        ]);
        if (!profile.exists || !hasTrustedVerificationException(profile.data()!, exception.data(), req.user!.uid)) throw new VerificationExceptionError('Dérogation de test absente ou retirée.', 403);
        const fields = ['id', 'title', 'description', 'city', 'address', 'postalCode', 'country', 'neighborhood', 'arrivalMethod', 'coordinates', 'type', 'totalRooms', 'availableRooms', 'surface', 'amenities', 'mainPhotoUrl', 'galleryUrls', 'rooms', 'bathrooms', 'minStay', 'allowGapStays', 'cleaningFee', 'cleaningPolicyVersion', 'bookingMode', 'checkInTime', 'checkOutTime', 'blockedDates'];
        const listing = { ...Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]])), ownerId: req.user!.uid, bookingMode: 'INSTANT', status: 'PENDING', rating: 0, reviewsCount: 0, verificationException: null } as import('./types').Listing;
        prepareListingReview(listing, profile.data() as import('./types').User, 'APPROVED', true, undefined, req.user!.uid, undefined, true);
        transaction.create(listingRef, listing);
        return listing;
      });
      return res.status(201).json(saved);
    } catch (error) {
      if (error instanceof VerificationExceptionError || error instanceof ListingReviewError) return sendApiError(res, error.status, error.message);
      console.error('Test listing creation failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer cette annonce.');
    }
  });

  // Case file: the stay, the people, the listing, the previous stay in the same room and its check-out.
  // Opened from a report (with the report) or from a booking in the Reservations tab (without).
  async function buildCaseFile(report: import('./types').Report | null, bookingId?: string): Promise<ReportCase> {
    const safeId = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(value) ? value : null;
    const read = async <T,>(collection: string, docId: unknown) => { const key = safeId(docId); if (!key) return null; const snap = await adminDb.collection(collection).doc(key).get(); return snap.exists ? { ...snap.data(), id: snap.id } as T : null; };
    const member = async (uid: unknown): Promise<CaseMember | null> => {
      const user = await read<Record<string, unknown>>('users', uid);
      return user ? { id: String(user.id), firstName: String(user.firstName || ''), lastName: String(user.lastName || ''), email: String(user.email || ''), phone: String(user.phone || ''), role: String(user.role || ''), status: String(user.status || '') } : null;
    };
    const booking = await read<Booking>('bookings', report?.bookingId || bookingId);
    const listingId = report?.listingId || booking?.listingId || (report?.targetType === 'LISTING' ? report.targetId : undefined);
    const listing = await read<Listing>('listings', listingId);
    const stayOf = async (item: Booking) => ({ booking: item, tenant: await member(item.tenantId),
      checkIn: await read<import('./types').InventoryReport>('inventory', item.checkInReportId), checkOut: await read<import('./types').InventoryReport>('inventory', item.checkOutReportId) });
    const stay = booking ? await stayOf(booking) : null;
    let previousStay: ReportCase['previousStay'] = null;
    let previousHomeStays: NonNullable<ReportCase['previousHomeStays']> = [];
    const housemates: NonNullable<ReportCase['housemates']> = [];
    if (booking) {
      const roomBookings = (await adminDb.collection('bookings').where('listingId', '==', booking.listingId).get()).docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking);
      const previous = pickPreviousStay(roomBookings, booking);
      if (previous) previousStay = { ...await stayOf(previous), damageClaim: await read<import('./types').DamageClaim>('damage_claims', previous.id) };
      previousHomeStays = await Promise.all(pickPreviousHomeStays(roomBookings, booking).map(stayOf));
      for (const item of eligibleHousemateBookings(roomBookings as never[], { viewerId: booking.tenantId, roomId: booking.roomId, startDate: booking.startDate, endDate: booking.endDate }) as unknown as Booking[]) {
        const person = await member(item.tenantId);
        if (person && !housemates.some(existing => existing.id === person.id)) housemates.push({ ...person, roomName: item.roomName || 'Autre chambre', startDate: item.startDate, endDate: item.endDate });
      }
    }
    const settlementData = booking ? await read<Record<string, unknown>>('owner_settlements', booking.id) : null;
    const settlement: CaseSettlement | null = settlementData ? { state: String(settlementData.state || ''), amountCents: Number(settlementData.amountCents || 0), adminHold: settlementData.adminHold === true, holdReason: typeof settlementData.holdReason === 'string' ? settlementData.holdReason : undefined } : null;
    const related: ReportCase['related'] = [];
    if (booking) {
      const [otherReports, incidents] = await Promise.all([adminDb.collection('reports').where('bookingId', '==', booking.id).get(), adminDb.collection('incidents').where('bookingId', '==', booking.id).get()]);
      for (const doc of otherReports.docs) if (doc.id !== report?.id) related.push({ id: doc.id, kind: 'REPORT', title: String(doc.data().supportCategory || doc.data().reason || 'Signalement'), status: String(doc.data().status || ''), createdAt: String(doc.data().timestamp || '') });
      for (const doc of incidents.docs) related.push({ id: doc.id, kind: 'INCIDENT', title: String(doc.data().title || 'Incident'), status: String(doc.data().status || ''), createdAt: String(doc.data().createdAt || '') });
    }
    const room = listing?.rooms?.find(item => item.id === booking?.roomId);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return {
      report, reporter: report ? await member(report.reporterId) : null, owner: await member(report?.ownerId || booking?.ownerId || listing?.ownerId),
      listing: listing ? { id: listing.id, title: listing.title, city: listing.city, address: [listing.address, listing.postalCode, listing.city].filter(Boolean).join(', '), status: String(listing.status || ''), roomName: room?.name || booking?.roomName || '' } : null,
      stay, settlement, previousStay, previousHomeStays, related, housemates,
      reported: (await Promise.all((report?.reportedUserIds || []).map(member))).filter((item): item is CaseMember => Boolean(item)),
      guidance: caseGuidance({ report, stay, previousStay, settlement, today }),
    };
  }
  const caseRoute = (load: (id: string) => Promise<ReportCase | null>) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      const actor = await requireAdmin(req, res, 'support.read'); if (!actor) return;
      const id = String(req.params.id);
      if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return sendApiError(res, 422, 'Référence invalide.');
      const file = await load(id);
      if (!file) return sendApiError(res, 404, 'Dossier introuvable.');
      res.setHeader('Cache-Control', 'no-store');
      return res.json(file);
    } catch (error) {
      console.error('Case file unavailable', error);
      return sendApiError(res, 503, 'Le dossier est momentanément indisponible.');
    }
  };
  app.get('/api/admin/reports/:id/case', sensitiveApiLimiter, requireAuth, caseRoute(async id => {
    const snap = await adminDb.collection('reports').doc(id).get();
    return snap.exists ? buildCaseFile({ ...snap.data(), id } as import('./types').Report) : null;
  }));
  app.get('/api/admin/bookings/:id/case', sensitiveApiLimiter, requireAuth, caseRoute(async id => {
    const snap = await adminDb.collection('bookings').doc(id).get();
    return snap.exists ? buildCaseFile(null, id) : null;
  }));

  app.post('/api/admin/reports/:reportId/status', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res, 'support.write'); if (!actor) return;
      const id = String(req.params.reportId);
      if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return sendApiError(res, 422, 'Signalement invalide.');
      const ref = adminDb.collection('reports').doc(id);
      const auditRef = adminDb.collection('admin_audit').doc();
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new ReportFollowUpError('Signalement introuvable.', 404);
        const report = snapshot.data() as import('./types').Report;
        const incidentRef = typeof report.incidentId === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(report.incidentId)
          ? adminDb.collection('incidents').doc(report.incidentId) : null;
        const incidentSnap = incidentRef ? await transaction.get(incidentRef) : undefined;
        const incident = incidentSnap?.exists ? { ...incidentSnap.data(), id: incidentSnap.id } as import('./types').Incident : undefined;
        if (incident && (incident.listingId !== report.targetId || incident.reporterId !== report.reporterId)) throw new ReportFollowUpError('Le signalement ne correspond pas à cet incident.');
        const prepared = prepareReportFollowUp(report, incident, req.body?.status, req.body?.note, req.body?.reviewDate, actor.uid);
        transaction.update(ref, prepared.reportUpdate);
        if (incidentRef && prepared.incidentUpdate) transaction.update(incidentRef, prepared.incidentUpdate);
        transaction.create(auditRef, {
          id: auditRef.id, actorId: actor.uid, actorName: actor.name,
          action: `REPORT_${prepared.reportUpdate.status}`, category: 'REPORT', targetType: 'REPORT', targetId: id,
          ...buildAuditTargetSnapshot('REPORT', report as unknown as Record<string, unknown>), beforeStatus: report.status, afterStatus: prepared.reportUpdate.status,
          summary: `Signalement : ${prepared.reportUpdate.status}.${prepared.reportUpdate.adminNotes ? ` Note : ${prepared.reportUpdate.adminNotes}` : ''}`,
          createdAt: prepared.reportUpdate.updatedAt
        });
        return prepared.reportUpdate;
      });
      return res.json(result);
    } catch (error) {
      if (error instanceof ReportFollowUpError) return sendApiError(res, error.status, error.message);
      console.error('Report follow-up failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer le suivi du signalement.');
    }
  });

  // Money tools of the back office: overview, refunds, payout holds, transfers to review, installments.
  const financeRoute = (permission: AdminPermission, handler: (admin: AdminActor, req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      const admin = await requireAdmin(req, res, permission);
      if (!admin) return;
      res.setHeader('Cache-Control', 'no-store');
      return res.json(await handler(admin, req) ?? { success: true });
    } catch (error) {
      if (error instanceof AdminFinanceError || error instanceof DamageClaimError || error instanceof BookingChangeError || error instanceof InvoicingError || error instanceof SupportError || error instanceof FlatshareError || error instanceof ComplianceError || error instanceof RulesError || error instanceof GrowthError || error instanceof OperationsError) return sendApiError(res, error.status, error.message);
      console.error('Admin finance action failed', error);
      return sendApiError(res, 503, 'L’action n’a pas pu aboutir. Réessayez dans quelques instants.');
    }
  };
  const damageRoute = (handler: (req: AuthenticatedRequest) => Promise<unknown>, status = 200) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(String(req.params.bookingId ?? 'list'))) return sendApiError(res, 422, 'Réservation invalide.');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(status).json(await handler(req) ?? { success: true });
    } catch (error) {
      if (error instanceof DamageClaimError) return sendApiError(res, error.status, error.message);
      console.error('Damage claim action failed', error);
      return sendApiError(res, 503, 'L’action n’a pas pu aboutir. Réessayez dans quelques instants.');
    }
  };
  // Caution: the owner declares damage, the tenant answers, Haven decides and charges.
  app.get('/api/me/damage-claims', sensitiveApiLimiter, requireAuth, damageRoute(async req => ({ claims: await damageDeposit.listForMember(req.user!.uid) })));
  app.post('/api/bookings/:bookingId/damage-claim', sensitiveApiLimiter, requireAuth, damageRoute(async req => ({ claim: await damageDeposit.declare(req.user!.uid, String(req.params.bookingId), req.body || {}) }), 201));
  app.post('/api/bookings/:bookingId/damage-claim/response', sensitiveApiLimiter, requireAuth, damageRoute(async req => ({ claim: await damageDeposit.respond(req.user!.uid, String(req.params.bookingId), req.body?.text) })));
  app.get('/api/admin/damage-claims', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async () => ({ claims: await damageDeposit.listAll() })));
  app.post('/api/admin/damage-claims/:bookingId/decision', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => {
    const id = String(req.params.bookingId);
    const claim = await damageDeposit.decide(admin, id, req.body || {});
    await writeAdminAudit(admin, { action: claim.status === 'REJECTED' ? 'DAMAGE_CLAIM_REJECTED' : 'DAMAGE_CLAIM_APPROVED', category: 'FINANCE', targetType: 'BOOKING', targetId: id,
      summary: claim.status === 'REJECTED' ? `Dégradation refusée : ${claim.decision?.note}` : `Dégradation retenue (${(claim.decision!.amountCents / 100).toFixed(2)} €) : ${claim.decision?.note}` });
    return { claim };
  }));
  app.post('/api/admin/damage-claims/:bookingId/retry', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => {
    const claim = await damageDeposit.retry(String(req.params.bookingId));
    await writeAdminAudit(admin, { action: 'DAMAGE_CLAIM_RETRIED', category: 'FINANCE', targetType: 'BOOKING', targetId: String(req.params.bookingId), summary: 'Prélèvement ou versement de caution relancé.' });
    return { claim };
  }));
  // Haven opens a claim on a stay's deposit for its owner (e.g. the next tenant found the room dirty).
  app.post('/api/admin/bookings/:bookingId/damage-claim', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => {
    const bookingId = String(req.params.bookingId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) throw new DamageClaimError('Réservation invalide.');
    const booking = (await adminDb.collection('bookings').doc(bookingId).get()).data() as Booking | undefined;
    if (!booking) throw new DamageClaimError('Réservation introuvable.', 404);
    const reportId = typeof req.body?.reportId === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(req.body.reportId) ? req.body.reportId : undefined;
    const claim = await damageDeposit.declare(booking.ownerId, bookingId, req.body || {}, { adminId: admin.uid, adminName: admin.name, ...(reportId ? { reportId } : {}) });
    await writeAdminAudit(admin, { action: 'DAMAGE_CLAIM_OPENED', category: 'FINANCE', targetType: 'BOOKING', targetId: bookingId, summary: `Demande sur la caution ouverte par Haven (${(claim.requestedCents / 100).toFixed(2)} €)${reportId ? ` après le signalement ${reportId}` : ''}.` });
    return { claim };
  }));

  // Lot 2: tasks to deal with and recent notifications, filtered by the administrator's role.
  app.get('/api/admin/inbox', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const actor = await requireAdmin(req, res, 'admin.read'); if (!actor) return;
    try { res.json(await adminInbox(adminDb, actor.role)); }
    catch (error) { console.error('Admin inbox failed', error); sendApiError(res, 500, 'Impossible de charger les tâches pour le moment.'); }
  });
  // Lot 8: business rules. Public (prices shown on the site), and changed by a Principal with a date of effect.
  app.get('/api/business-rules', (_req, res) => { res.setHeader('Cache-Control', 'public, max-age=60'); return res.json(currentRules()); });
  app.get('/api/admin/business-rules', sensitiveApiLimiter, requireAuth, financeRoute('admin.read', async () => ({ current: currentRules(), versions: (await refreshBusinessRules()).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)) })));
  app.post('/api/admin/business-rules', sensitiveApiLimiter, requireAuth, financeRoute('governance', async (admin, req) => {
    const rules = validateRules(req.body?.rules || {});
    const effectiveFrom = String(req.body?.effectiveFrom || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) || effectiveFrom < parisDateKey()) throw new RulesError('La date d’effet doit être aujourd’hui ou plus tard.');
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    if (note.length < 3) throw new RulesError('Indiquez le motif du changement.');
    const ref = adminDb.collection('business_rules').doc();
    const version: RulesVersion = { id: ref.id, rules, effectiveFrom, createdAt: new Date().toISOString(), createdBy: admin.name, note };
    await ref.set(version);
    const audit = adminDb.collection('admin_audit').doc();
    await audit.set({ id: audit.id, actorId: admin.uid, actorName: admin.name, action: 'BUSINESS_RULES_CHANGED', category: 'SETTINGS', targetType: 'SETTINGS', targetId: ref.id, summary: `Paramètres métier au ${effectiveFrom} : commission ${Math.round(rules.commissionRate * 1000) / 10} %, annulation ${rules.tenantFullRefundAfterDays}/${rules.tenantHalfRefundFromDays}/${rules.ownerCancellationDays} j, caution ${rules.depositCents / 100} €, ${rules.maxNights} nuits. ${note}`, createdAt: version.createdAt });
    const versions = await refreshBusinessRules();
    return { current: currentRules(), versions: versions.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)) };
  }));
  // Lot 8: growth (promo codes, referral, cities, waiting list, prospects, campaigns) and operations (switches, banner, help, alerts, statistics).
  app.get('/api/site-status', async (_req, res) => { try { const status = await operations.siteStatus(); res.setHeader('Cache-Control', 'public, max-age=30'); return res.json({ switches: status.switches, banner: status.banner }); } catch { return res.json({ switches: null, banner: null }); } });
  app.get('/api/help-content', async (_req, res) => { try { res.setHeader('Cache-Control', 'public, max-age=60'); return res.json(await operations.help() || { questions: null }); } catch { return res.json({ questions: null }); } });
  app.get('/api/cities/status', async (req, res) => { try { return res.json(await growth.cityStatus(req.query.city)); } catch { return res.json({ open: true }); } });
  app.post('/api/search-demand', sensitiveApiLimiter, async (req, res) => { await growth.recordEmptySearch(req.body?.city).catch(() => undefined); return res.status(204).end(); });
  app.post('/api/waitlist', sensitiveApiLimiter, async (req, res) => { try { return res.json(await growth.joinWaitlist(req.body || {})); } catch (error) { if (error instanceof GrowthError) return sendApiError(res, error.status, error.message); return sendApiError(res, 503, 'Inscription impossible pour le moment.'); } });
  app.get('/api/waitlist/unsubscribe', async (req, res) => { const ok = await growth.leaveWaitlist(req.query.token).catch(() => false); res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Haven</title><body style="font-family:Arial;max-width:520px;margin:60px auto;color:#0B245B"><h1>Haven</h1><p>${ok ? 'C’est noté : vous ne serez plus prévenu pour cette recherche.' : 'Ce lien n’est plus valable.'}</p></body>`); });
  app.get('/api/marketing/unsubscribe', async (req, res) => { const ok = await growth.unsubscribe(req.query.u, req.query.t).catch(() => false); res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Haven</title><body style="font-family:Arial;max-width:520px;margin:60px auto;color:#0B245B"><h1>Haven</h1><p>${ok ? 'C’est noté : vous ne recevrez plus les nouvelles de Haven. Les e-mails liés à vos séjours continuent.' : 'Ce lien n’est plus valable.'}</p></body>`); });
  const memberGrowth = (handler: (uid: string, req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try { res.setHeader('Cache-Control', 'no-store'); return res.json(await handler(req.user!.uid, req)); }
    catch (error) { if (error instanceof GrowthError) return sendApiError(res, error.status, error.message); console.error('Growth request failed', error); return sendApiError(res, 503, 'Momentanément indisponible.'); }
  };
  // Lot 8: the owner of a home (or the member) a review is about contests it; it becomes a report handled by the support.
  app.post('/api/reviews/:reviewId/contest', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const reviewId = String(req.params.reviewId);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 2000) : '';
      if (!/^[a-zA-Z0-9_-]{1,160}$/.test(reviewId) || reason.length < 20) return sendApiError(res, 422, 'Expliquez votre contestation (20 caractères au moins).');
      const review = (await adminDb.collection('reviews').doc(reviewId).get()).data();
      if (!review) return sendApiError(res, 404, 'Avis introuvable.');
      const about = review.targetType === 'LISTING' ? (await adminDb.collection('listings').doc(review.targetId).get()).data()?.ownerId : review.targetId;
      if (about !== req.user!.uid) return sendApiError(res, 403, 'Seule la personne concernée par l’avis peut le contester.');
      const id = `contest_${reviewId}`;
      await adminDb.collection('reports').doc(id).create({ id, reporterId: req.user!.uid, targetId: reviewId, targetType: 'OTHER', reason: 'OTHER', supportCategory: 'Contestation d’un avis',
        description: `Avis ${review.rating}/5 : « ${String(review.comment || '').slice(0, 500)} »\n\nContestation : ${reason}`, status: 'NEW', timestamp: new Date().toISOString(), ...(review.targetType === 'LISTING' ? { listingId: review.targetId } : {}) })
        .catch(error => { if ((error as { code?: number }).code === 6) throw new GrowthError('Vous avez déjà contesté cet avis : Haven l’examine.', 409); throw error; });
      return res.status(201).json({ ok: true });
    } catch (error) { if (error instanceof GrowthError) return sendApiError(res, error.status, error.message); console.error('Review contest failed', error); return sendApiError(res, 503, 'Envoi impossible pour le moment.'); }
  });
  app.get('/api/promo/check', sensitiveApiLimiter, requireAuth, memberGrowth((uid, req) => sponsorship.check(uid, req.query.code)));
  // Referral and introducers (17 December 2026): the member's codes and follow-up, attaching a code, bank details for payouts.
  app.get('/api/sponsorship/terms', async (_req, res) => { try { res.setHeader('Cache-Control', 'public, max-age=60'); return res.json(await sponsorship.publicTerms()); } catch { return sendApiError(res, 503, 'Momentanément indisponible.'); } });
  app.get('/api/me/sponsorship', sensitiveApiLimiter, requireAuth, memberGrowth(uid => sponsorship.mine(uid)));
  app.post('/api/me/sponsorship/attach', sensitiveApiLimiter, requireAuth, memberGrowth((uid, req) => sponsorship.attachCode(uid, req.body?.code)));
  app.post('/api/me/introducer/payout', sensitiveApiLimiter, requireAuth, memberGrowth((uid, req) => sponsorship.savePayoutDetails(uid, req.body || {})));
  app.post('/api/me/introducer/payout-request', sensitiveApiLimiter, requireAuth, memberGrowth(uid => sponsorship.requestPayout(uid)));
  app.get('/api/admin/sponsorship', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', () => sponsorship.overview()));
  app.post('/api/admin/sponsorship/campaigns', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.saveCampaign(admin, req.body || {}); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/campaigns/:id/end', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.endCampaign(admin, req.params.id); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/campaigns/:id/delete', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.deleteCampaign(admin, req.params.id); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/terms/:id/delete', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.deleteTerms(admin, req.params.id); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/terms', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.saveTerms(admin, req.body || {}); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/boost', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.boostIntroducer(admin, req.body || {}); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/boost/:introducerId/remove', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.removeIntroducerOverride(admin, req.params.introducerId); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/attach-owner', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.adminAttachOwner(admin, req.body?.owner, req.body?.code); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/codes/block', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => { await sponsorship.setCodeBlocked(admin, req.body?.code, req.body?.blocked); return sponsorship.overview(); }));
  app.post('/api/admin/sponsorship/statements/paid', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => sponsorship.markStatementPaid(admin, req.body?.introducerId, req.body?.month, req.body?.paidOn, req.body?.reference)));
  app.post('/api/admin/sponsorship/earnings/:id/cancel', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => sponsorship.cancelEarning(admin, req.params.id, req.body?.reason)));
  app.get('/api/me/referral', sensitiveApiLimiter, requireAuth, memberGrowth(uid => growth.myReferral(uid)));
  app.post('/api/me/marketing', sensitiveApiLimiter, requireAuth, memberGrowth((uid, req) => growth.setConsent(uid, req.body?.granted)));
  app.get('/api/admin/growth/promos', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async () => ({ promos: await growth.promos() })));
  app.post('/api/admin/growth/promos', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (admin, req) => ({ promos: await growth.savePromo(admin, req.body || {}) })));
  app.get('/api/admin/growth/cities', sensitiveApiLimiter, requireAuth, financeRoute('listings.read', async () => ({ cities: await growth.cities() })));
  app.post('/api/admin/growth/cities', sensitiveApiLimiter, requireAuth, financeRoute('listings.write', async (admin, req) => ({ cities: await growth.setCity(admin, req.body?.name, req.body?.open) })));
  // Prospection and campaigns were removed from the back office (9 Dec 2026): their former routes answer « 410 Gone »
  // for every administrator, so nothing can be read, created, imported or sent through them. Data stays in the database.
  const removedFeature = (_req: express.Request, res: express.Response) => sendApiError(res, 410, 'Cette fonction a été retirée du back-office.');
  app.all(['/api/admin/growth/prospects', '/api/admin/growth/campaigns', '/api/admin/growth/campaigns/preview'], sensitiveApiLimiter, requireAuth, removedFeature);
  app.get('/api/admin/operations/settings', sensitiveApiLimiter, requireAuth, financeRoute('admin.read', async () => ({ switches: (await operations.siteStatus()).switches, banner: await operations.bannerSettings(), alerts: await operations.alertSettings(), runs: await operations.runs() })));
  app.post('/api/admin/operations/switches', sensitiveApiLimiter, requireAuth, financeRoute('governance', (admin, req) => operations.setSwitches(admin, req.body || {})));
  app.post('/api/admin/operations/banner', sensitiveApiLimiter, requireAuth, financeRoute('content.write', (admin, req) => operations.setBanner(admin, req.body || {})));
  app.post('/api/admin/operations/help', sensitiveApiLimiter, requireAuth, financeRoute('content.write', (admin, req) => operations.saveHelp(admin, req.body?.questions)));
  app.post('/api/admin/operations/alerts', sensitiveApiLimiter, requireAuth, financeRoute('monitoring.write', async (admin, req) => req.body?.test === true ? operations.testAlerts(req.body?.rules) : { alerts: await operations.setAlert(admin, req.body?.rule, req.body?.enabled) }));
  app.get('/api/admin/listings/:id/price-advice', sensitiveApiLimiter, requireAuth, financeRoute('listings.read', (_admin, req) => operations.advice(String(req.params.id))));
  // Lot 7: legal versions and acceptances, contract of each booking, retention, registers, DAC7.
  app.get('/api/admin/legal/versions', sensitiveApiLimiter, requireAuth, financeRoute('content.read', async () => ({ versions: await compliance.versions(), stats: await compliance.acceptanceStats() })));
  app.get('/api/admin/legal/versions/:key', sensitiveApiLimiter, requireAuth, financeRoute('content.read', (_admin, req) => compliance.versionContent(String(req.params.key))));
  app.post('/api/admin/legal/publish', sensitiveApiLimiter, requireAuth, financeRoute('content.write', (admin, req) => compliance.publish(admin, req.body || {})));
  app.get('/api/admin/compliance/retention', sensitiveApiLimiter, requireAuth, financeRoute('members.rgpd', async () => { const plan = await compliance.retentionPlan(); return { ...plan, details: undefined }; }));
  app.post('/api/admin/compliance/retention', sensitiveApiLimiter, requireAuth, financeRoute('governance', async (admin, req) => { const plan = await compliance.setRetention(admin, req.body?.enabled); return { ...plan, details: undefined }; }));
  app.get('/api/admin/compliance/register', sensitiveApiLimiter, requireAuth, financeRoute('members.rgpd', async (_admin, req) => ({ entries: await compliance.register(req.query.kind === 'AUTHORITY' ? 'AUTHORITY' : 'BREACH') })));
  app.post('/api/admin/compliance/register', sensitiveApiLimiter, requireAuth, financeRoute('members.rgpd', async (admin, req) => ({ entries: await compliance.addToRegister(admin, req.body || {}) })));
  app.get('/api/admin/compliance/dac7', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async (_admin, req) => ({ lines: await compliance.dac7(Number(req.query.year)) })));
  app.post('/api/admin/compliance/dac7/statements', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => compliance.sendDac7Statements(admin, Number(req.body?.year))));
  app.get('/api/legal/pending', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); return res.json(await compliance.pendingFor(req.user!.uid)); }
    catch { return sendApiError(res, 503, 'Les conditions sont momentanément indisponibles.'); }
  });
  app.get('/api/legal/versions/:key', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try { return res.json(await compliance.versionContent(String(req.params.key))); }
    catch (error) { if (error instanceof ComplianceError) return sendApiError(res, error.status, error.message); return sendApiError(res, 503, 'Document indisponible.'); }
  });
  app.post('/api/legal/accept', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try { return res.json(await compliance.accept(req.user!.uid, req.body?.documentId, req.body?.version)); }
    catch (error) { if (error instanceof ComplianceError) return sendApiError(res, error.status, error.message); return sendApiError(res, 503, 'Acceptation non enregistrée. Réessayez.'); }
  });
  // The contract of a stay, for the tenant, the owner, or an administrator allowed to read bookings.
  app.get('/api/bookings/:bookingId/contract', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const admin = await adminWith(req, 'bookings.read');
      const contract = await compliance.contractFor(String(req.params.bookingId), { uid: req.user!.uid, admin: Boolean(admin) });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Haven-recapitulatif-${contract.bookingId}.pdf"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(await bookingContractPdf(contract));
    } catch (error) { if (error instanceof ComplianceError) return sendApiError(res, error.status, error.message); console.error('Contract failed', error); return sendApiError(res, 503, 'Le récapitulatif est momentanément indisponible.'); }
  });
  // Lot 6: listing 360° file, corrections, archiving, occupants, common areas; member sanctions and account actions; collective damage.
  app.get('/api/admin/listings/:id/file', sensitiveApiLimiter, requireAuth, financeRoute('listings.read', (_admin, req) => flatshare.listingFile(String(req.params.id))));
  app.get('/api/admin/listings/:id/common-areas', sensitiveApiLimiter, requireAuth, financeRoute('listings.read', async (_admin, req) => ({ stays: await flatshare.commonAreaPhotos(String(req.params.id)) })));
  app.get('/api/admin/listings/:id/occupants', sensitiveApiLimiter, requireAuth, financeRoute('listings.read', async (_admin, req) => ({ occupants: await flatshare.occupantsOn(String(req.params.id), String(req.query.date || '')) })));
  app.post('/api/admin/listings/:id/corrections', sensitiveApiLimiter, requireAuth, financeRoute('listings.write', (admin, req) => flatshare.requestCorrections(admin, String(req.params.id), req.body?.message)));
  app.post('/api/admin/listings/:id/archive', sensitiveApiLimiter, requireAuth, financeRoute('listings.write', (admin, req) => flatshare.archive(admin, String(req.params.id), req.body?.archived, req.body?.reason)));
  app.get('/api/admin/users/:id/sanctions', sensitiveApiLimiter, requireAuth, financeRoute('members.read', async (_admin, req) => ({ sanctions: await flatshare.sanctions(String(req.params.id)) })));
  app.post('/api/admin/users/:id/sanctions', sensitiveApiLimiter, requireAuth, financeRoute('members.write', async (admin, req) => ({ sanctions: req.body?.lift === true ? await flatshare.lift(admin, String(req.params.id), req.body?.reason) : await flatshare.sanction(admin, String(req.params.id), req.body?.kind, req.body?.reason) })));
  app.post('/api/admin/users/:id/account-action', sensitiveApiLimiter, requireAuth, financeRoute('members.write', (admin, req) => flatshare.accountAction(admin, String(req.params.id), req.body?.action)));
  app.get('/api/admin/users/:id/preview', sensitiveApiLimiter, requireAuth, financeRoute('members.read', (_admin, req) => flatshare.memberPreview(String(req.params.id))));
  app.post('/api/admin/collective-damage/simulate', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', async (_admin, req) => ({ lines: await flatshare.collectivePlan(String(req.body?.listingId || ''), req.body?.date, req.body?.amountCents) })));
  app.post('/api/admin/collective-damage', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => flatshare.declareCollective(admin, req.body || {})));
  // Lot 5: support files over reports, incidents and contacts, fraud alerts, conversation with the member.
  app.get('/api/admin/support', sensitiveApiLimiter, requireAuth, financeRoute('support.read', async () => ({ cases: await support.list() })));
  app.get('/api/admin/support/templates', sensitiveApiLimiter, requireAuth, financeRoute('support.read', async () => ({ templates: await support.templates() })));
  app.post('/api/admin/support/templates', sensitiveApiLimiter, requireAuth, financeRoute('support.write', async (admin, req) => ({ templates: await support.saveTemplate(admin, req.body || {}) })));
  app.get('/api/admin/support/attachments/:id', sensitiveApiLimiter, requireAuth, financeRoute('support.read', (_admin, req) => support.attachment(String(req.params.id), { uid: '', admin: true })));
  app.get('/api/admin/support/:id', sensitiveApiLimiter, requireAuth, financeRoute('support.read', (_admin, req) => support.detail(String(req.params.id))));
  app.post('/api/admin/support/:id/action', sensitiveApiLimiter, requireAuth, financeRoute('support.write', (admin, req) => support.change(admin, String(req.params.id), req.body || {})));
  // Haven ↔ member conversations in « Messages » (any subject). Written by the server: the member's side has no booking.
  app.post('/api/messages/haven', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.user!.uid;
      const profile = (await adminDb.collection('users').doc(uid).get()).data();
      if (!profile) return sendApiError(res, 404, 'Profil introuvable.');
      const message = havenThreadMessage({ id: `m-${randomUUID()}`, memberId: uid, fromHaven: false, content: String(req.body?.content ?? ''), authorId: uid,
        authorName: `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || 'Membre', at: new Date().toISOString() });
      await adminDb.collection('messages').doc(message.id).set(message);
      return res.status(201).json(message);
    } catch (error) { return sendApiError(res, 422, error instanceof Error ? error.message : 'Message non envoyé.'); }
  });
  app.post('/api/admin/members/:id/chat', sensitiveApiLimiter, requireAuth, financeRoute('support.write', async (admin, req) => {
    const memberId = String(req.params.id);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(memberId)) throw new SupportError('Membre invalide.', 422);
    if (!(await adminDb.collection('users').doc(memberId).get()).exists) throw new SupportError('Membre introuvable.', 404);
    let message;
    try { message = havenThreadMessage({ id: `m-${randomUUID()}`, memberId, fromHaven: true, content: String(req.body?.content ?? ''), authorId: admin.uid, authorName: teamFirstName(admin.name), at: new Date().toISOString() }); }
    catch (error) { throw new SupportError(error instanceof Error ? error.message : 'Message invalide.', 422); }
    await adminDb.collection('messages').doc(message.id).set(message);
    return message;
  }));
  app.post('/api/admin/members/:id/chat/read', sensitiveApiLimiter, requireAuth, financeRoute('support.read', async (_admin, req) => {
    const memberId = String(req.params.id);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(memberId)) throw new SupportError('Membre invalide.', 422);
    const unread = await adminDb.collection('messages').where('bookingId', '==', havenThreadKey(memberId)).where('receiverId', '==', HAVEN_TEAM).where('isRead', '==', false).get();
    await Promise.all(unread.docs.map(doc => doc.ref.update({ isRead: true })));
    return { read: unread.size };
  }));
  // A team message sent by mistake (wrong member, wrong text) is withdrawn: it disappears for the member too, and the
  // withdrawal stays in the administrative log with an excerpt.
  app.delete('/api/admin/members/:id/chat/:messageId', sensitiveApiLimiter, requireAuth, financeRoute('support.write', async (admin, req) => {
    const memberId = String(req.params.id), messageId = String(req.params.messageId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(memberId) || !/^[a-zA-Z0-9_-]{1,160}$/.test(messageId)) throw new SupportError('Message invalide.', 422);
    const ref = adminDb.collection('messages').doc(messageId);
    const message = (await ref.get()).data();
    if (!message || message.bookingId !== havenThreadKey(memberId) || message.senderId !== HAVEN_TEAM) throw new SupportError('Seuls les messages de l’équipe dans cette conversation peuvent être retirés.', 404);
    await ref.delete();
    await writeAdminAudit(admin as AdminActor, { action: 'HAVEN_MESSAGE_WITHDRAWN', category: 'SUPPORT', targetType: 'USER', targetId: memberId, summary: `Message retiré${message.isRead ? ' (déjà lu par le membre)' : ''} : « ${String(message.content || '').slice(0, 160)} »` });
    return { withdrawn: true, wasRead: Boolean(message.isRead) };
  }));
  // « Marquer non lu »: the member's last message to the team becomes unread again (opened but not handled yet).
  app.post('/api/admin/members/:id/chat/unread', sensitiveApiLimiter, requireAuth, financeRoute('support.read', async (_admin, req) => {
    const memberId = String(req.params.id);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(memberId)) throw new SupportError('Membre invalide.', 422);
    const received = await adminDb.collection('messages').where('bookingId', '==', havenThreadKey(memberId)).where('receiverId', '==', HAVEN_TEAM).get();
    const last = received.docs.sort((a, b) => String(b.data().timestamp).localeCompare(String(a.data().timestamp)))[0];
    if (!last) throw new SupportError('Ce membre ne vous a encore rien écrit : rien à marquer non lu.', 409);
    await last.ref.update({ isRead: false });
    return { unread: 1 };
  }));
  app.post('/api/admin/members/:id/message', sensitiveApiLimiter, requireAuth, financeRoute('support.write', (admin, req) => support.messageMember(admin, String(req.params.id), req.body || {})));
  app.post('/api/admin/support/:id/reply', sensitiveApiLimiter, requireAuth, financeRoute('support.write', (admin, req) => support.reply(admin, String(req.params.id), req.body || {})));
  // The member's side: their requests to Haven, without internal notes.
  const memberSupport = (handler: (uid: string, req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try { res.setHeader('Cache-Control', 'no-store'); return res.json(await handler(req.user!.uid, req)); }
    catch (error) { if (error instanceof SupportError) return sendApiError(res, error.status, error.message); console.error('Support request failed', error); return sendApiError(res, 503, 'Votre demande n’a pas pu aboutir. Réessayez dans un instant.'); }
  };
  app.get('/api/support/cases', sensitiveApiLimiter, requireAuth, memberSupport(async uid => ({ cases: await support.memberCases(uid) })));
  app.get('/api/support/cases/:id', sensitiveApiLimiter, requireAuth, memberSupport((uid, req) => support.memberCase(uid, String(req.params.id))));
  app.post('/api/support/cases/:id/reply', sensitiveApiLimiter, requireAuth, memberSupport((uid, req) => support.memberReply(uid, String(req.params.id), req.body || {})));
  app.get('/api/support/attachments/:id', sensitiveApiLimiter, requireAuth, memberSupport((uid, req) => support.attachment(String(req.params.id), { uid, admin: false })));
  app.post('/api/admin/inbox/acknowledge', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const actor = await requireAdmin(req, res, 'admin.read'); if (!actor) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string') : [];
    if (!ids.length) { sendApiError(res, 400, 'Aucune notification indiquée.'); return; }
    await acknowledgeNotifications(adminDb, ids, actor);
    res.json({ ok: true });
  });
  app.get('/api/admin/finances', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', () => adminFinances.overview()));
  // Lot 4: reconciliation with Stripe, disputes, invoicing settings and invoices (issued only once VAT is decided).
  app.get('/api/admin/finances/reconciliation', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', (_admin, req) => financeControl.reconcile(String(req.query.month || ''))));
  app.get('/api/admin/finances/last-check', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async () => ({ reconciliation: await financeControl.lastReconciliation() })));
  app.get('/api/admin/finances/disputes', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async () => ({ disputes: await financeControl.disputes() })));
  app.get('/api/admin/finances/invoicing', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async () => ({ settings: await financeControl.settings(), invoices: await financeControl.invoices() })));
  app.post('/api/admin/finances/invoicing/settings', sensitiveApiLimiter, requireAuth, financeRoute('governance', (admin, req) => financeControl.saveSettings(admin, req.body || {})));
  app.post('/api/admin/finances/invoices/issue', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', admin => financeControl.issueDue(admin)));
  app.get('/api/admin/finances/invoices/preview/:bookingId', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async (_admin, req) => ({ html: await financeControl.preview(String(req.params.bookingId)) })));
  app.get('/api/admin/finances/invoices/:number', sensitiveApiLimiter, requireAuth, financeRoute('finances.read', async (_admin, req) => ({ html: await financeControl.documentFor(String(req.params.number)) })));
  app.post('/api/admin/bookings/:bookingId/refund', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => adminFinances.refund(admin, String(req.params.bookingId), req.body?.amountCents, req.body?.reason)));
  app.post('/api/admin/settlements/:bookingId/hold', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => adminFinances.hold(admin, String(req.params.bookingId), req.body?.hold, req.body?.reason)));
  app.post('/api/admin/settlements/:bookingId/retry', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => adminFinances.retryTransfer(admin, String(req.params.bookingId))));
  app.post('/api/admin/installments/:bookingId', sensitiveApiLimiter, requireAuth, financeRoute('finances.write', (admin, req) => adminFinances.installment(admin, String(req.params.bookingId), req.body?.action, req.body?.dueDate)));

  // Monitoring: background tasks, mail queue (with recipients) and manual re-sending.
  app.get('/api/admin/system', sensitiveApiLimiter, requireAuth, financeRoute('monitoring.read', async (_admin, req) => {
    // Only what is shown: counts per status (aggregations, not one read per e-mail) and the latest e-mails, 10 by default.
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const problemsOnly = req.query.filter !== 'ALL';
    const outbox = adminDb.collection('reservation_mail_outbox');
    const [health, countSnaps, listSnap] = await Promise.all([
      adminDb.collection('system_health').get(),
      Promise.all(MAIL_STATUSES.map(status => outbox.where('status', '==', status).count().get())),
      problemsOnly ? outbox.where('status', 'in', MAIL_PROBLEM_STATUSES).get() : outbox.orderBy('occurredAt', 'desc').limit(limit + 1).get(),
    ]);
    const counts: Record<string, number> = {};
    MAIL_STATUSES.forEach((status, index) => { const count = countSnaps[index].data().count; if (count) counts[status] = count; });
    const sorted = listSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Record<string, any>))
      .sort((a, b) => String(b.sentAt || b.nextAttemptAt || b.occurredAt || '').localeCompare(String(a.sentAt || a.nextAttemptAt || a.occurredAt || '')));
    const jobs = sorted.slice(0, limit);
    const payloads = jobs.length ? await adminDb.getAll(...jobs.map(job => adminDb.collection('reservation_mail_payloads').doc(job.id))) : [];
    return {
      tasks: health.docs.map(doc => doc.data()),
      // On the development Mac the sweeps are paused (services/backgroundTasks.ts): the screen says so instead of « late ».
      backgroundPaused: !backgroundTasksEnabled(),
      counts,
      hasMore: sorted.length > limit,
      mails: jobs.map((job, index) => ({ id: job.id, kind: job.kind, status: job.status, attempts: job.attempts || 0, lastError: job.lastError || '', occurredAt: job.occurredAt || '',
        nextAttemptAt: job.nextAttemptAt || '', sentAt: job.sentAt || '', to: payloads[index]?.data()?.to ? String(payloads[index].data()!.to) : '' })),
      mailConfigured: !('error' in getEmailProvider()), emailFrom, teamRecipient: Boolean(teamMailRecipient(process.env)),
    };
  }));
  // Audience: daily totals of the period and of the one before, with the paid stays of both.
  app.get('/api/admin/analytics', sensitiveApiLimiter, requireAuth, financeRoute('stats.read', async (_admin, req) => {
    await analytics.flush().catch(() => undefined); // include the last minute
    const shift = (date: string, offset: number) => { const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + offset); return value.toISOString().slice(0, 10); };
    const today = parisDayAndHour().date;
    // Statistiques (9 Dec): any period of the back office, both days included, 400 days at most. `days` still works.
    const dateQuery = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';
    let from = dateQuery(req.query.from), to = dateQuery(req.query.to);
    if (!from || !to || to < from) { const days = Math.min(365, Math.max(7, Number(req.query.days) || 30)); from = shift(today, -(days - 1)); to = today; }
    if (Date.parse(to) - Date.parse(from) > 400 * 86_400_000) throw new AdminFinanceError('Période trop longue (400 jours au plus).', 400);
    const [current, paidSnapshot] = await Promise.all([
      analytics.read(from, to),
      adminDb.collection('bookings').where('paidAt', '>=', `${shift(from, -1)}T00:00:00`).get(),
    ]);
    const paid = paidSnapshot.docs.map(doc => doc.data() as Booking).filter(booking => booking.paymentStatus === 'PAID' && booking.paidAt)
      .map(booking => ({ date: parisDayAndHour(new Date(booking.paidAt!)).date, amount: Number(booking.totalPrice) || 0, commission: Number(booking.platformFee) || 0, isTest: booking.paymentIsTest === true || booking.paymentProvider === 'SIMULATION' }))
      .filter(item => item.date >= from && item.date <= to);
    return { from, to, current, paid };
  }));

  // Articles management (admins): list, create, update, delete, upload an image.
  const articleRoute = (permission: AdminPermission, handler: (admin: AdminActor, req: AuthenticatedRequest) => Promise<unknown>) => financeRoute(permission, async (admin, req) => {
    try { return await handler(admin, req); }
    catch (error) { if (error instanceof ArticleError) throw new AdminFinanceError(error.message, error.status); throw error; }
  });
  app.get('/api/admin/articles', sensitiveApiLimiter, requireAuth, articleRoute('content.read', async () => ({ articles: await articles.all() })));
  app.post('/api/admin/articles', sensitiveApiLimiter, requireAuth, articleRoute('content.write', (admin, req) => articles.save(null, req.body, admin.name)));
  app.put('/api/admin/articles/:articleId', sensitiveApiLimiter, requireAuth, articleRoute('content.write', (admin, req) => {
    const id = String(req.params.articleId);
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(id)) throw new AdminFinanceError('Article invalide.', 422);
    return articles.save(id, req.body, admin.name);
  }));
  app.delete('/api/admin/articles/:articleId', sensitiveApiLimiter, requireAuth, articleRoute('content.write', async (_admin, req) => {
    const id = String(req.params.articleId);
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(id)) throw new AdminFinanceError('Article invalide.', 422);
    await articles.remove(id);
  }));
  app.post('/api/admin/article-images', sensitiveApiLimiter, requireAuth, articleRoute('content.write', (_admin, req) => articles.saveImage(req.body?.dataUrl)));

  // Application errors grouped by fingerprint (browsers and server).
  app.get('/api/admin/errors', sensitiveApiLimiter, requireAuth, financeRoute('monitoring.read', async () => ({ errors: await errorTracking.list() })));
  app.post('/api/admin/errors/:errorId/resolve', sensitiveApiLimiter, requireAuth, financeRoute('monitoring.write', async (_admin, req) => {
    if (!await errorTracking.setResolved(String(req.params.errorId), req.body?.resolved !== false)) throw new AdminFinanceError('Erreur introuvable.', 404);
  }));
  app.post('/api/admin/mail-outbox/:jobId/retry', sensitiveApiLimiter, requireAuth, financeRoute('monitoring.write', async (admin, req) => {
    const id = String(req.params.jobId);
    if (!/^[a-zA-Z0-9_.:-]{1,200}$/.test(id)) throw new AdminFinanceError('Message invalide.', 422);
    const ref = adminDb.collection('reservation_mail_outbox').doc(id);
    await adminDb.runTransaction(async transaction => {
      const current = await transaction.get(ref);
      if (!current.exists) throw new AdminFinanceError('Message introuvable.', 404);
      if (current.data()?.status === 'SENT') throw new AdminFinanceError('Ce message est déjà envoyé.');
      transaction.update(ref, { status: 'PENDING', attempts: 0, nextAttemptAt: new Date().toISOString(), firstSendAttemptAt: FieldValue.delete(), lastError: FieldValue.delete() });
      const auditRef = adminDb.collection('admin_audit').doc();
      transaction.create(auditRef, { id: auditRef.id, actorId: admin.uid, actorName: admin.name, action: 'MAIL_RETRIED', category: 'ADMINISTRATION', targetType: 'MAIL', targetId: id, summary: `Nouvel essai d’envoi du message ${current.data()?.kind}.`, createdAt: new Date().toISOString() });
    });
    void deliverReservationMail();
  }));

  // Member file: everything about one member in a single timeline, and internal notes of the team.
  app.get('/api/admin/users/:userId/file', sensitiveApiLimiter, requireAuth, financeRoute('members.read', async (_admin, req) => {
    const id = String(req.params.userId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new AdminFinanceError('Membre invalide.', 422);
    const by = (collection: string, field: string) => adminDb.collection(collection).where(field, '==', id).get().then(snap => snap.docs.map(doc => ({ ...doc.data(), id: doc.id }) as any));
    const unique = <T extends { id: string }>(...lists: T[][]) => [...new Map(lists.flat().map(item => [item.id, item])).values()];
    const [tb, ob, tp, op, payouts, rr, rt, ro, ir, io, ra, rtg, mails, audit, notes] = await Promise.all([
      by('bookings', 'tenantId'), by('bookings', 'ownerId'), by('payments', 'tenantId'), by('payments', 'ownerId'), by('owner_payouts', 'ownerId'),
      by('reports', 'reporterId'), by('reports', 'targetId'), by('reports', 'ownerId'), by('incidents', 'reporterId'), by('incidents', 'ownerId'),
      by('reviews', 'authorId'), by('reviews', 'targetId'), by('reservation_mail_outbox', 'userId'), by('admin_audit', 'targetId'), by('admin_notes', 'userId'),
    ]);
    return buildMemberFile({ userId: id, bookings: unique(tb, ob), payments: unique(tp, op), payouts, reports: unique(rr, rt, ro), incidents: unique(ir, io), reviews: unique(ra, rtg), mails, audit, notes });
  }));
  app.post('/api/admin/users/:userId/notes', sensitiveApiLimiter, requireAuth, financeRoute('members.write', async (admin, req) => {
    const id = String(req.params.userId);
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new AdminFinanceError('Membre invalide.', 422);
    if (text.length < 2 || text.length > 2000) throw new AdminFinanceError('La note doit faire entre 2 et 2000 caractères.', 422);
    const ref = adminDb.collection('admin_notes').doc();
    const note = { id: ref.id, userId: id, text, authorId: admin.uid, authorName: admin.name, createdAt: new Date().toISOString() };
    await ref.create(note);
    return note;
  }));

  // Moderation: suspend a listing, hide a review, move a stay.
  app.post('/api/admin/listings/:listingId/suspend', sensitiveApiLimiter, requireAuth, financeRoute('listings.write', (admin, req) => adminModeration.suspendListing(admin, String(req.params.listingId), req.body?.suspend, req.body?.reason)));
  app.post('/api/admin/reviews/:reviewId/hide', sensitiveApiLimiter, requireAuth, financeRoute('content.write', (admin, req) => adminModeration.hideReview(admin, String(req.params.reviewId), req.body?.hide, req.body?.reason)));
  app.post('/api/admin/bookings/:bookingId/move', sensitiveApiLimiter, requireAuth, financeRoute('bookings.write', (admin, req) => adminModeration.moveBooking(admin, String(req.params.bookingId), req.body || {})));
  // Lot 3: every change of a stay is simulated first (nothing written), then applied after checking everything again.
  app.post('/api/admin/booking-changes/simulate', sensitiveApiLimiter, requireAuth, financeRoute('bookings.write', (admin, req) => bookingChanges.simulate(admin, req.body || {})));
  app.post('/api/admin/booking-changes/apply', sensitiveApiLimiter, requireAuth, financeRoute('bookings.write', (admin, req) => bookingChanges.apply(admin, req.body || {})));
  app.get('/api/admin/bookings/:bookingId/changes', sensitiveApiLimiter, requireAuth, financeRoute('bookings.read', async (_admin, req) => ({ changes: await bookingChanges.history(String(req.params.bookingId)) })));

  // GDPR: export everything about a member, or erase and anonymise the account (accounting records are kept).
  // Shared by the back office and by the member's own account page.
  const recordGdprAudit = async (actor: { uid: string; name: string }, action: string, targetId: string, summary: string) => {
    const auditRef = adminDb.collection('admin_audit').doc();
    await auditRef.create({ id: auditRef.id, actorId: actor.uid, actorName: actor.name, action, category: 'ACCOUNT', targetType: 'USER', targetId, summary, createdAt: new Date().toISOString() });
  };
  const exportMemberData = async (id: string) => {
    const by = (collection: string, field: string, op: FirebaseFirestore.WhereFilterOp = '==') => adminDb.collection(collection).where(field, op, id).get().then(snap => snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    const [profile, residence, identityBack, tb, ob, tp, op, payouts, reports, incidents, reviews, messages, documents, inventoryT, inventoryO, listings] = await Promise.all([
      adminDb.collection('users').doc(id).get().then(doc => doc.data() || null),
      adminDb.collection('user_residences').doc(id).get().then(doc => doc.data() || null),
      adminDb.collection('identity_documents').doc(id).get().then(doc => doc.data() || null),
      by('bookings', 'tenantId'), by('bookings', 'ownerId'), by('payments', 'tenantId'), by('payments', 'ownerId'), by('owner_payouts', 'ownerId'),
      by('reports', 'reporterId'), by('incidents', 'reporterId'), by('reviews', 'authorId'), by('messages', 'participants', 'array-contains'),
      by('documents', 'userId'), by('inventory', 'tenantId'), by('inventory', 'ownerId'), by('listings', 'ownerId'),
    ]);
    return { exportedAt: new Date().toISOString(), profile, identityDocumentBack: identityBack, residence, listings, bookings: { asTenant: tb, asOwner: ob }, payments: [...tp, ...op], payouts, reports, incidents, reviews, messages, documents, inventory: [...inventoryT, ...inventoryO] };
  };
  /** Refuses while stays are under way or listings online; then anonymises the profile, deletes personal documents and the login. */
  const eraseMember = async (id: string, self: boolean) => {
    const userRef = adminDb.collection('users').doc(id);
    const user = (await userRef.get()).data();
    if (!user) throw new AdminFinanceError('Compte introuvable.', 404);
    if (user.role === 'ADMIN') throw new AdminFinanceError(self ? 'Un compte administrateur ne peut pas être supprimé depuis cette page.' : 'Retirez d’abord ce compte de l’équipe d’administration.');
    const today = parisDateKey();
    const active = (await Promise.all(['tenantId', 'ownerId'].map(field => adminDb.collection('bookings').where(field, '==', id).get())))
      .flatMap(snap => snap.docs.map(doc => doc.data() as Booking))
      .filter(booking => booking.endDate >= today && (booking.status === 'CONFIRMED' || (booking.status === 'PENDING' && booking.seriesScheduled)));
    if (active.length) throw new AdminFinanceError(self
      ? `Vous avez ${active.length} séjour${active.length > 1 ? 's' : ''} à venir ou en cours. Annulez-les ou attendez leur fin avant de supprimer votre compte.`
      : `Ce membre a ${active.length} séjour(s) à venir ou en cours : annulez-les ou attendez leur fin avant l’effacement.`);
    const online = await adminDb.collection('listings').where('ownerId', '==', id).where('status', '==', 'APPROVED').get();
    if (!online.empty) throw new AdminFinanceError(self ? 'Vous avez des annonces en ligne. Retirez-les avant de supprimer votre compte.' : 'Ce membre a des annonces en ligne : suspendez-les avant l’effacement.');
    const at = new Date().toISOString();
    // Bookings, payments, inventories and invoices stay for accounting and legal obligations; the person behind them is anonymised.
    await userRef.set({ id, role: user.role, status: 'BANNED', firstName: 'Membre', lastName: 'supprimé', email: `supprime-${id}@haven.invalid`, avatarUrl: '', erasedAt: at, createdAt: user.createdAt || at });
    // Identity and address documents are deleted outright.
    const personal = await adminDb.collection('documents').where('userId', '==', id).get();
    await Promise.all([
      ...personal.docs.map(doc => doc.ref.delete()),
      adminDb.collection('user_residences').doc(id).delete(),
      adminDb.collection('residence_documents').doc(id).delete(),
      adminDb.collection('identity_documents').doc(id).delete(),
    ]);
    await adminAuth.deleteUser(id).catch(error => { if ((error as { code?: string }).code !== 'auth/user-not-found') throw error; });
  };
  eraseMemberHook = uid => eraseMember(uid, false);

  app.get('/api/admin/users/:userId/export', sensitiveApiLimiter, requireAuth, financeRoute('members.rgpd', async (admin, req) => {
    const id = String(req.params.userId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new AdminFinanceError('Membre invalide.', 422);
    const data = await exportMemberData(id);
    await recordGdprAudit(admin, 'MEMBER_DATA_EXPORTED', id, 'Export des données personnelles (RGPD).');
    return data;
  }));
  app.post('/api/admin/users/:userId/erase', sensitiveApiLimiter, requireAuth, financeRoute('members.rgpd', async (admin, req) => {
    const id = String(req.params.userId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new AdminFinanceError('Membre invalide.', 422);
    if (req.body?.confirm !== 'EFFACER') throw new AdminFinanceError('Tapez EFFACER pour confirmer.', 422);
    if (id === admin.uid) throw new AdminFinanceError('Vous ne pouvez pas effacer votre propre compte.');
    await eraseMember(id, false);
    await recordGdprAudit(admin, 'MEMBER_ERASED', id, 'Compte effacé et anonymisé (RGPD) ; données comptables conservées.');
  }));

  // The member's own GDPR rights, from "Mon compte": download everything, or delete the account.
  const memberRoute = (handler: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json(await handler(req) ?? { success: true });
    } catch (error) {
      if (error instanceof AdminFinanceError) return sendApiError(res, error.status, error.message);
      console.error('Member data request failed', (error as { code?: unknown })?.code ?? '');
      return sendApiError(res, 503, 'La demande n’a pas pu aboutir. Réessayez dans quelques instants.');
    }
  };
  app.get('/api/me/export', sensitiveApiLimiter, requireAuth, memberRoute(async req => {
    const data = await exportMemberData(req.user!.uid);
    await recordGdprAudit({ uid: req.user!.uid, name: 'Le membre lui-même' }, 'MEMBER_DATA_EXPORTED', req.user!.uid, 'Export de ses données par le membre (RGPD).');
    return data;
  }));
  app.post('/api/me/erase', sensitiveApiLimiter, requireAuth, memberRoute(async req => {
    if (req.body?.confirm !== 'SUPPRIMER') throw new AdminFinanceError('Tapez SUPPRIMER pour confirmer.', 422);
    // A deletion needs a fresh sign-in (less than 10 minutes), like an e-mail change.
    if (!req.user!.authTime || Date.now() / 1000 - req.user!.authTime > 600) throw new AdminFinanceError('Pour votre sécurité, reconnectez-vous puis recommencez la suppression.', 401);
    await eraseMember(req.user!.uid, true);
    await recordGdprAudit({ uid: req.user!.uid, name: 'Le membre lui-même' }, 'MEMBER_ERASED', req.user!.uid, 'Compte supprimé par le membre (RGPD) ; données comptables conservées.');
  }));

  // Blocking dates changes only the dates: it must work even if the listing is not complete enough to be re-published.
  // Profile picture (16 December 2026): an uploaded photo, checked and stored in Storage, or initials on a chosen colour.
  app.post('/api/users/me/avatar', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.user!.uid;
      if (typeof req.body?.photo === 'string') {
        const avatarUrl = await storeAvatarPhoto(listingPhotoBucket(), uid, req.body.photo);
        await adminDb.collection('users').doc(uid).update({ avatarUrl });
        return res.json({ avatarUrl, avatarColor: null });
      }
      if (!isAvatarColor(req.body?.color)) return sendApiError(res, 422, 'Choisissez une couleur.');
      await adminDb.collection('users').doc(uid).update({ avatarUrl: '', avatarColor: req.body.color });
      return res.json({ avatarUrl: '', avatarColor: req.body.color });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/^Photo /.test(message)) return sendApiError(res, 422, message);
      console.error('Avatar could not be saved.', error);
      return sendApiError(res, 503, 'La vignette n’a pas pu être enregistrée. Réessayez dans un instant.');
    }
  });

  // Listing photos go to Firebase Storage, one at a time; the listing keeps only their addresses (services/listingPhotos.ts).
  app.post('/api/listing-photos', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const listingId = String(req.body?.listingId || '');
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingId)) return sendApiError(res, 422, 'Logement invalide.');
      // A new listing has no document yet: any signed-in member may prepare its photos. An existing one: its owner or an administrator.
      const existing = (await adminDb.collection('listings').doc(listingId).get()).data() as Listing | undefined;
      if (existing && existing.ownerId !== req.user!.uid && !(await adminWith(req, 'listings.write'))) return sendApiError(res, 403, 'Accès refusé.');
      const url = await storeListingPhoto(listingPhotoBucket(), listingId, req.body?.photo);
      return res.json({ url });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/^Photo |^Logement /.test(message)) return sendApiError(res, 422, message);
      console.error('Listing photo could not be stored.', error);
      return sendApiError(res, 503, 'La photo n’a pas pu être enregistrée. Réessayez dans un instant.');
    }
  });

  app.post('/api/listings/:listingId/blocked-dates', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const listingId = String(req.params.listingId);
      const target = String(req.body?.target || '');
      const dates = req.body?.dates;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingId) || !/^[a-zA-Z0-9_-]{1,160}$/.test(target)) return sendApiError(res, 422, 'Demande invalide.');
      if (!Array.isArray(dates) || dates.length > 800 || dates.some(date => typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) return sendApiError(res, 422, 'Dates invalides.');
      const clean = [...new Set(dates as string[])].sort();
      const ref = adminDb.collection('listings').doc(listingId);
      const admin = await adminWith(req, 'listings.write');
      await adminDb.runTransaction(async transaction => {
        const listing = (await transaction.get(ref)).data() as Listing | undefined;
        if (!listing) throw new AdminFinanceError('Logement introuvable.', 404);
        if (listing.ownerId !== req.user!.uid && !admin) throw new AdminFinanceError('Accès refusé.', 403);
        if (target === 'LISTING') transaction.update(ref, { blockedDates: clean });
        else {
          if (!listing.rooms?.some(room => room.id === target)) throw new AdminFinanceError('Chambre introuvable.', 404);
          transaction.update(ref, { rooms: listing.rooms.map(room => room.id === target ? { ...room, blockedDates: clean } : room) });
        }
      });
      return res.json({ target, dates: clean });
    } catch (error) {
      if (error instanceof AdminFinanceError) return sendApiError(res, error.status, error.message);
      console.error('Blocked dates update failed', error);
      return sendApiError(res, 503, 'Les dates n’ont pas pu être enregistrées. Réessayez.');
    }
  });

  app.post('/api/admin/listings/:listingId/review', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res, 'listings.write');
      if (!actor) return;
      const listingId = String(req.params.listingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingId)) return sendApiError(res, 422, 'Annonce invalide.');
      const listingRef = adminDb.collection('listings').doc(listingId);
      const auditRef = adminDb.collection('admin_audit').doc();
      const waitRef = adminDb.collection('listing_payout_waits').doc(listingId);
      // Haven may approve before the owner sets up Stripe: the listing then waits, unbookable, and goes online by itself.
      let waitForPayouts = false;
      if (req.body?.status === 'APPROVED') {
        const ownerId = (await listingRef.get()).data()?.ownerId;
        if (typeof ownerId === 'string' && ownerId) {
          try { await assertOwnerPayoutsReady(ownerId); }
          catch (error) { if (error instanceof ListingReviewError && error.status === 409) waitForPayouts = true; else throw error; }
        }
      }
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(listingRef);
        if (!snapshot.exists) throw new ListingReviewError('Annonce introuvable.', 404);
        const listing = snapshot.data() as import('./types').Listing;
        const owner = typeof listing.ownerId === 'string' && listing.ownerId && !listing.ownerId.includes('/')
          ? await transaction.get(adminDb.collection('users').doc(listing.ownerId)) : undefined;
        const ownerData = owner?.data() as import('./types').User | undefined;
        const ownerException = ownerData && hasVerificationException(ownerData) ? await transaction.get(adminDb.collection('verification_exceptions').doc(`USER_${listing.ownerId}`)) : undefined;
        const update = prepareListingReview(listing, ownerData, req.body?.status, req.body?.reviewed, req.body?.reason, actor.uid, undefined, Boolean(ownerData && hasTrustedVerificationException(ownerData, ownerException?.data(), listing.ownerId)));
        const waits = waitForPayouts && update.status === 'APPROVED';
        if (waits) {
          transaction.update(listingRef, { ...update, status: 'PENDING', awaitingPayouts: true });
          transaction.set(waitRef, newPayoutWait({ ...listing, id: listingId }, actor.uid, update.reviewedAt));
        } else {
          transaction.update(listingRef, { ...update, awaitingPayouts: FieldValue.delete() });
          transaction.delete(waitRef);
        }
        transaction.create(auditRef, {
          id: auditRef.id, actorId: actor.uid, actorName: actor.name,
          action: waits ? 'LISTING_APPROVED_AWAITING_PAYOUTS' : `LISTING_${update.status}`, category: 'LISTING', targetType: 'LISTING', targetId: listingId,
          ...buildAuditTargetSnapshot('LISTING', listing as unknown as Record<string, unknown>), beforeStatus: listing.status, afterStatus: waits ? 'PENDING' : update.status,
          summary: waits ? 'Annonce validée, mise en ligne dès que les versements Stripe du propriétaire seront configurés.' : update.status === 'APPROVED' ? 'Annonce validée après contrôle de la fiche et des photos.' : `Annonce refusée : ${update.rejectionReason}`,
          createdAt: update.reviewedAt
        });
        return waits ? { ...update, status: 'PENDING', awaitingPayouts: true, message: AWAITING_PAYOUTS_MESSAGE } : update;
      });
      return res.json(result);
    } catch (error) {
      if (error instanceof ListingReviewError) return sendApiError(res, error.status, error.message);
      console.error('Listing review failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer la décision sur cette annonce.');
    }
  });

  // A softer outcome than a refusal: the file goes back to the member with a message asking for a correction
  // (for example a birth date that does not match the identity document). The message also opens a conversation in
  // « Mes demandes », with an e-mail, so the member can answer.
  app.post('/api/admin/users/:userId/request-correction', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res, 'members.write');
      if (!actor) return;
      const userId = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) return sendApiError(res, 422, 'Utilisateur invalide.');
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (message.length < 10 || message.length > 2000) return sendApiError(res, 422, 'Le message doit faire entre 10 et 2 000 caractères.');
      const ref = adminDb.collection('users').doc(userId);
      const at = new Date().toISOString();
      const update = { status: 'PENDING', verificationSubmittedAt: null, rejectionReason: null, identityVerified: false, isVerified: false, correctionRequest: { message, at, by: actor.name } };
      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new MemberApprovalError('Profil introuvable.', 404);
        if (snapshot.data()?.role === 'ADMIN') throw new MemberApprovalError('Action indisponible pour un administrateur.', 422);
        transaction.update(ref, update);
        const auditRef = adminDb.collection('admin_audit').doc();
        transaction.create(auditRef, { id: auditRef.id, actorId: actor.uid, actorName: actor.name, action: 'USER_CORRECTION_REQUESTED', category: 'ACCOUNT', targetType: 'USER', targetId: userId,
          ...buildAuditTargetSnapshot('USER', snapshot.data()!), beforeStatus: snapshot.data()?.status || 'PENDING', afterStatus: 'PENDING', summary: `Correction demandée : ${message}`, createdAt: at });
      });
      await support.messageMember(actor, userId, { subject: 'Une correction est demandée sur votre dossier', text: `${message}\n\nCorrigez l’information dans « Mon compte », puis renvoyez votre dossier : nous le vérifierons de nouveau.` });
      return res.json(update);
    } catch (error) {
      if (error instanceof MemberApprovalError) return sendApiError(res, error.status, error.message);
      console.error('Correction request failed', error);
      return sendApiError(res, 500, 'Impossible d’envoyer la demande de correction.');
    }
  });

  app.post('/api/admin/users/:userId/moderate', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res, 'members.write');
      if (!actor) return;
      const userId = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) return sendApiError(res, 422, 'Utilisateur invalide.');
      const ref = adminDb.collection('users').doc(userId);
      const auditRef = adminDb.collection('admin_audit').doc();
      const result = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new MemberApprovalError('Profil introuvable.', 404);
        const update = prepareMemberModeration(snapshot.data()!, req.body?.status, req.body?.reason, actor.uid);
        const before = snapshot.data()!;
        if (before.status === update.status && before.rejectionReason === update.rejectionReason) return { ...update, moderatedAt: before.moderatedAt };
        if (update.status === 'REJECTED') {
          const job = accountDecisionMail(userId, before, 'ACCOUNT_CORRECTION', update.moderatedAt);
          if (job) transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${userId}-ACCOUNT_CORRECTION-${auditRef.id}`), job);
        }
        transaction.update(ref, update);
        transaction.set(adminDb.collection('verification_exceptions').doc(`USER_${userId}`), { active: false }, { merge: true });
        transaction.create(auditRef, {
          id: auditRef.id, actorId: actor.uid, actorName: actor.name,
          action: `USER_${update.status}`, category: 'ACCOUNT', targetType: 'USER', targetId: userId,
          ...buildAuditTargetSnapshot('USER', snapshot.data()!), beforeStatus: snapshot.data()?.status || 'PENDING', afterStatus: update.status,
          summary: `${update.status === 'BANNED' ? 'Compte banni' : 'Dossier refusé'} : ${update.rejectionReason}`, createdAt: update.moderatedAt
        });
        return update;
      });
      void deliverReservationMail();
      // A banned member is signed out everywhere at once.
      if ((result as { status?: string })?.status === 'BANNED') await adminAuth.revokeRefreshTokens(userId);
      return res.json(result);
    } catch (error) {
      if (error instanceof MemberApprovalError) return sendApiError(res, error.status, error.message);
      console.error('Member moderation failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer la décision.');
    }
  });

  app.post('/api/admin/users/:userId/approve', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res, 'members.write');
      if (!actor) return;
      const userId = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) return sendApiError(res, 422, 'Utilisateur invalide.');
      if (req.body?.identityReviewed !== true || req.body?.residenceReviewed !== true) return sendApiError(res, 422, 'Examinez la pièce d’identité et le justificatif de domicile avant de valider le profil.');
      const userRef = adminDb.collection('users').doc(userId);
      const auditRef = adminDb.collection('admin_audit').doc();
      const approval = await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(userRef);
        if (!snapshot.exists) throw new MemberApprovalError('Profil introuvable.', 404);
        const update = prepareMemberApproval(snapshot.data()!, actor.uid);
        const before = snapshot.data()!;
        if (before.status === 'APPROVED' && before.identityVerified === true && before.isVerified === true && !before.verificationException) return { ...update, approvedAt: before.approvedAt, idVerifiedAt: before.idVerifiedAt };
        const job = accountDecisionMail(userId, before, 'ACCOUNT_APPROVED', update.approvedAt);
        if (job) transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${userId}-ACCOUNT_APPROVED-${auditRef.id}`), job);
        transaction.update(userRef, update);
        transaction.set(adminDb.collection('verification_exceptions').doc(`USER_${userId}`), { active: false }, { merge: true });
        transaction.create(auditRef, {
          id: auditRef.id, actorId: actor.uid, actorName: actor.name,
          action: 'USER_APPROVED', category: 'ACCOUNT', targetType: 'USER', targetId: userId,
          ...buildAuditTargetSnapshot('USER', snapshot.data()!), beforeStatus: snapshot.data()?.status || 'PENDING', afterStatus: update.status,
          summary: 'Profil et identité validés après examen du dossier par un administrateur.', createdAt: update.approvedAt
        });
        return update;
      });
      void deliverReservationMail();
      return res.json(approval);
    } catch (error) {
      if (error instanceof MemberApprovalError) return sendApiError(res, error.status, error.message);
      console.error('Member approval failed', error);
      return sendApiError(res, 500, 'Impossible de valider le profil pour le moment.');
    }
  });

  app.post('/api/admin/audit', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requireAdmin(req, res);
      if (!actor) return;
      const { action, category, targetType, targetId, summary } = req.body || {};
      if (![action, category, targetType, targetId, summary].every(value => typeof value === 'string' && value.trim().length > 0)) {
        return sendApiError(res, 422, 'Entrée de journal invalide');
      }
      await writeAdminAudit(actor, {
        action: action.trim().slice(0, 80),
        category: category.trim().slice(0, 40),
        targetType: targetType.trim().slice(0, 80),
        targetId: targetId.trim().slice(0, 160),
        summary: summary.trim().slice(0, 500)
      });
      return res.status(201).json({ recorded: true });
    } catch (error) {
      console.error('Admin audit write failed', error);
      return sendApiError(res, 500, 'Impossible d’enregistrer l’action administrative');
    }
  });

  app.post('/api/admin/staff', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requirePrimaryAdmin(req, res);
      if (!actor) return;
      const email = normalizeEmail(req.body?.email);
      const firstName = typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
      const lastName = typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
      if (!email || !firstName || !lastName) return sendApiError(res, 422, 'Prénom, nom et adresse e-mail sont requis');
      const adminRole = req.body?.adminRole === undefined ? 'OPERATIONS' : req.body.adminRole;
      if (!isAdminRole(adminRole) || adminRole === 'PRINCIPAL') return sendApiError(res, 422, 'Choisissez le rôle : Opérations, Finances, Contenu ou Lecture seule');

      const candidates = await adminDb.collection('users').where('email', '==', email).limit(2).get();
      if (candidates.empty) return sendApiError(res, 404, 'Ce compte HAVEN doit d’abord être créé par son titulaire');
      const target = candidates.docs[0];
      if (target.id === actor.uid) return sendApiError(res, 409, 'Votre compte est déjà administrateur principal');
      if (target.data().adminLevel === 'PRIMARY') return sendApiError(res, 409, 'Un administrateur principal ne peut pas être modifié ici');

      const now = new Date().toISOString();
      await target.ref.update({
        firstName,
        lastName,
        role: 'ADMIN',
        status: 'APPROVED',
        isVerified: true,
        adminLevel: 'STANDARD',
        adminRole,
        adminCreatedBy: actor.uid,
        adminCreatedAt: now
      });
      // Sessions opened before the grant carry no admin rights in their token: the next sign-in starts clean.
      await adminAuth.revokeRefreshTokens(target.id);
      await writeAdminAudit(actor, {
        action: 'ADMIN_GRANTED', category: 'ADMINISTRATION', targetType: 'USER', targetId: target.id,
        summary: `Accès administrateur (${adminRole}) accordé à ${firstName} ${lastName} (${email}).`
      });
      return res.status(201).json({ user: { id: target.id, ...target.data(), firstName, lastName, role: 'ADMIN', adminLevel: 'STANDARD', adminRole } });
    } catch (error) {
      console.error('Admin creation failed', error);
      return sendApiError(res, 500, 'Impossible de créer l’accès administrateur');
    }
  });

  // Changing an administrator's role: logged with the role before and after; open sessions are revoked so it applies at once.
  app.patch('/api/admin/staff/:userId', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requirePrimaryAdmin(req, res);
      if (!actor) return;
      const target = await adminDb.collection('users').doc(String(req.params.userId)).get();
      if (!target.exists || target.data()?.role !== 'ADMIN') return sendApiError(res, 404, 'Compte administrateur introuvable');
      if (target.data()?.adminLevel === 'PRIMARY' || target.id === actor.uid) return sendApiError(res, 409, 'Le rôle de l’administrateur principal ne change pas ici');
      const adminRole = req.body?.adminRole;
      if (!isAdminRole(adminRole) || adminRole === 'PRINCIPAL') return sendApiError(res, 422, 'Choisissez le rôle : Opérations, Finances, Contenu ou Lecture seule');
      const before = adminRoleOf(target.data());
      if (before === adminRole) return res.json({ adminRole });
      await target.ref.update({ adminRole });
      await adminAuth.revokeRefreshTokens(target.id);
      await writeAdminAudit(actor, {
        action: 'ADMIN_ROLE_CHANGED', category: 'ADMINISTRATION', targetType: 'USER', targetId: target.id,
        summary: `Rôle changé de ${before} à ${adminRole} pour ${[target.data()?.firstName, target.data()?.lastName].filter(Boolean).join(' ')}.`
      });
      return res.json({ adminRole });
    } catch (error) {
      console.error('Admin role change failed', error);
      return sendApiError(res, 500, 'Impossible de changer le rôle');
    }
  });

  app.delete('/api/admin/staff/:userId', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = await requirePrimaryAdmin(req, res);
      if (!actor) return;
      const target = await adminDb.collection('users').doc(String(req.params.userId)).get();
      if (!target.exists) return sendApiError(res, 404, 'Compte administrateur introuvable');
      const data = target.data()!;
      if (data.adminLevel === 'PRIMARY' || target.id === actor.uid) return sendApiError(res, 409, 'L’administrateur principal ne peut pas retirer son propre accès');
      if (data.role !== 'ADMIN') return sendApiError(res, 409, 'Ce compte n’est pas administrateur');
      await target.ref.update({ role: 'TENANT', adminLevel: null, adminRole: null, adminCreatedBy: null, adminCreatedAt: null });
      // Withdrawal takes effect at once: every open session of that account is revoked.
      await adminAuth.revokeRefreshTokens(target.id);
      await writeAdminAudit(actor, {
        action: 'ADMIN_REVOKED', category: 'ADMINISTRATION', targetType: 'USER', targetId: target.id,
        summary: `Accès administrateur retiré à ${data.firstName || ''} ${data.lastName || ''}`.trim()
      });
      return res.json({ revoked: true });
    } catch (error) {
      console.error('Admin revocation failed', error);
      return sendApiError(res, 500, 'Impossible de retirer l’accès administrateur');
    }
  });

  // Shows only the limited public profiles of confirmed tenants whose stay
  // overlaps the dates requested by a signed-in prospective housemate. Contacts,
  // legal identity and payment information never leave the server here.
  app.patch('/api/users/me/community-profile', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    let fields;
    try { fields = validateCommunityProfile(req.body || {}); }
    catch (error) { return sendApiError(res, 422, error instanceof Error ? error.message : 'Profil invalide.'); }
    try {
      await adminDb.collection('users').doc(req.user!.uid).update(fields);
      return res.json(fields);
    } catch { return sendApiError(res, 500, 'Impossible d’enregistrer votre profil.'); }
  });

  app.get('/api/users/:userId/public-profile', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Profil indisponible.');
      const snapshot = await adminDb.collection('users').doc(id).get();
      const user = snapshot.exists ? { ...snapshot.data(), id } as import('./types').User : undefined;
      if (!user || user.role === 'ADMIN' || user.status === 'BANNED') return sendApiError(res, 404, 'Profil indisponible.');
      // The full last name is shared only between a tenant and an owner who have a booking together.
      const viewer = req.user!.uid;
      const [asTenant, asOwner] = viewer === id ? [{ empty: false }, { empty: true }] : await Promise.all([
        adminDb.collection('bookings').where('tenantId', '==', viewer).where('ownerId', '==', id).limit(1).get(),
        adminDb.collection('bookings').where('tenantId', '==', id).where('ownerId', '==', viewer).limit(1).get(),
      ]);
      const related = !asTenant.empty || !asOwner.empty;
      const identity = { avatarUrl: user.avatarUrl || '', avatarColor: user.avatarColor || '', lastName: related ? user.lastName || '' : '' };
      if (user.role === 'TENANT') {
        // Trust markers on the tenant card (16 December 2026): stays made, rating, membership date.
        const today = new Date().toISOString().slice(0, 10);
        const stays = (await adminDb.collection('bookings').where('tenantId', '==', id).get()).docs.map(doc => doc.data() as Booking)
          .filter(stay => stay.status === 'COMPLETED' || (stay.status === 'CONFIRMED' && stay.paymentStatus === 'PAID' && String(stay.endDate).slice(0, 10) <= today)).length;
        return res.json({ ...publicTenantProfile(user), ...identity, staysCount: stays, rating: user.rating || 0, reviewsCount: user.reviewsCount || 0, createdAt: user.createdAt || '' });
      }
      return res.json({ id, firstName: user.firstName, ...identity, role: user.role, bio: user.bio || '', createdAt: user.createdAt || '', status: user.status || '', rating: user.rating || 0, reviewsCount: user.reviewsCount || 0 });
    } catch { return sendApiError(res, 500, 'Profil indisponible.'); }
  });

  app.get('/api/bookings/:bookingId/housemates', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Réservation invalide.');
      const snapshot = await adminDb.collection('bookings').doc(id).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Réservation introuvable.');
      const booking = snapshot.data() as Booking;
      if (!canViewBookingHousemates(booking, req.user!.uid, stayLocalDate(new Date(), booking.timeZone || 'Europe/Paris'))) return sendApiError(res, 403, 'Ces profils sont réservés au locataire d’un séjour confirmé à venir ou en cours.');
      const housemates = await getHousematesForStay(booking.listingId, { viewerId: booking.tenantId, roomId: booking.roomId, startDate: booking.startDate, endDate: booking.endDate });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ housemates });
    } catch { return sendApiError(res, 503, 'Les profils sont momentanément indisponibles.'); }
  });

  app.get("/api/listings/:listingId/housemates", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const listingId = String(req.params.listingId || "");
      const startDate = typeof req.query.start === "string" ? req.query.start : "";
      const endDate = typeof req.query.end === "string" ? req.query.end : "";
      const roomId = typeof req.query.roomId === "string" ? req.query.roomId : "";
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingId) || !isBookableStay(startDate, endDate)) {
        return sendApiError(res, 422, "Dates ou logement invalides");
      }

      const listingSnap = await adminDb.collection("listings").doc(listingId).get();
      if (!listingSnap.exists || listingSnap.data()?.status !== "APPROVED") {
        return sendApiError(res, 404, "Logement introuvable");
      }
      if (!roomId || !listingSnap.data()?.rooms?.some((room: { id?: string }) => room.id === roomId)) {
        return sendApiError(res, 422, "Chambre invalide");
      }

      const stay = { viewerId: req.user!.uid, roomId, startDate, endDate };
      const housemates = await getHousematesForStay(listingId, stay);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ housemates });
    } catch (error) {
      console.error("Housemate preview failed", error);
      return sendApiError(res, 500, "Impossible de charger les futurs colocataires");
    }
  });

  // The signed-in member's own profile over plain HTTPS: fallback when Firestore's live channel
  // is slow to open (seen in Safari after returning from Stripe).
  // ---- Articles (blog): real, server-rendered pages for search engines, edited from the back office. ----
  const siteOrigin = (req: Request) => (process.env.APP_ORIGIN?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`);
  const sendPage = (res: Response, html: string, status = 200) => res.status(status).type('html').set('Cache-Control', 'public, max-age=300').send(html);
  const fontFiles: Record<string, string> = {
    'manrope.woff2': path.join(process.cwd(), 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
    'newsreader.woff2': path.join(process.cwd(), 'node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2'),
  };
  app.get('/fonts/:file', (req, res) => {
    const file = fontFiles[String(req.params.file)];
    if (!file) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(file);
  });
  app.get('/robots.txt', (req, res) => res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(renderRobots(siteOrigin(req))));
  app.get('/sitemap.xml', async (req, res) => {
    try { res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(renderSitemap(await articles.published(), siteOrigin(req))); }
    catch { res.status(503).end(); }
  });
  app.get('/articles/feed.xml', async (req, res) => {
    try { res.type('application/rss+xml').set('Cache-Control', 'public, max-age=1800').send(renderFeed(await articles.published(), siteOrigin(req))); }
    catch { res.status(503).end(); }
  });
  app.get('/articles/images/:imageId', async (req, res) => {
    try {
      const image = await articles.image(String(req.params.imageId));
      if (!image) return res.status(404).end();
      return res.type(image.contentType).set('Cache-Control', 'public, max-age=31536000, immutable').send(image.bytes);
    } catch { return res.status(503).end(); }
  });
  // A read failure (503) and a rendering error (500) are told apart, both on a Haven page with a way out.
  const articleRenderError = (req: Request) => (error: unknown) => {
    const cause = error as { message?: unknown; stack?: unknown };
    void errorTracking.record({ source: 'SERVER', message: typeof cause?.message === 'string' ? cause.message : String(error), stack: typeof cause?.stack === 'string' ? cause.stack : '', context: `GET ${req.path.replace(/^\/articles\/.+/, '/articles/:slug')}` });
  };
  const sendArticlePage = (res: Response, page: { status: number; html: string }) => page.status === 200 ? sendPage(res, page.html) : res.status(page.status).type('html').set('Cache-Control', 'no-store').send(page.html);
  app.get('/articles', async (req, res) => {
    const requested = typeof req.query.categorie === 'string' ? req.query.categorie : '';
    const category = (ARTICLE_CATEGORIES as readonly string[]).includes(requested) ? requested : undefined;
    const page = await articlePageResponse(() => articles.published(), published => {
      const list = published.map(toSummary);
      const categories = ARTICLE_CATEGORIES.filter(item => list.some(article => article.category === item));
      return { html: renderArticleList(list, siteOrigin(req), categories, category) };
    }, siteOrigin(req), req.originalUrl, articleRenderError(req));
    return sendArticlePage(res, page);
  });
  app.get('/articles/:slug', async (req, res) => {
    const slug = String(req.params.slug);
    const page = await articlePageResponse(() => articles.published(), published => {
      const article = published.find(item => item.slug === slug);
      if (!article) return { html: renderNotFound(siteOrigin(req)), status: 404 };
      const others = published.filter(item => item.id !== article.id);
      // Same category first, then the most recent ones: internal links help both readers and search engines.
      const related = [...others.filter(item => item.category === article.category), ...others.filter(item => item.category !== article.category)].slice(0, 3).map(toSummary);
      return { html: renderArticle(article, related, siteOrigin(req)) };
    }, siteOrigin(req), req.originalUrl, articleRenderError(req));
    return sendArticlePage(res, page);
  });

  // Anonymous audience measurement (CNIL-exempt): a few events per visit, added up in memory, daily totals only.
  app.post('/api/analytics', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }), (req, res) => {
    analytics.record(req.body?.events);
    res.status(204).end();
  });

  // Unexpected errors seen in visitors' browsers. Anonymous on purpose (a crash may happen before sign-in); cleaned server-side.
  app.post('/api/client-errors', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false }), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    void errorTracking.record({ source: 'CLIENT', message: body.message, stack: body.stack, context: body.context, path: body.path, userAgent: req.get('user-agent') || '', release: body.release, environment: body.environment });
    res.status(204).end();
  });

  app.get('/api/me/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const snapshot = await adminDb.collection('users').doc(req.user!.uid).get();
      res.setHeader('Cache-Control', 'no-store');
      if (!snapshot.exists) return sendApiError(res, 404, 'Profil introuvable.');
      return res.json(snapshot.data());
    } catch { return sendApiError(res, 503, 'Profil momentanément indisponible.'); }
  });

  app.get('/api/users/:userId/residence', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Domicile introuvable.');
      if (id !== req.user!.uid && !await requireAdmin(req, res, 'members.read')) return;
      const snapshot = await adminDb.collection('user_residences').doc(id).get();
      res.setHeader('Cache-Control', 'no-store');
      return res.json(snapshot.data() || {});
    } catch { return sendApiError(res, 500, 'Impossible de charger le domicile.'); }
  });
  // Front of an identity document: its owner, or an administrator allowed to see identity documents (logged).
  app.get('/api/users/:userId/identity-document', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Document introuvable.');
      if (id !== req.user!.uid && !await identityViewer(req, res, id, 'recto de la pièce d’identité')) return;
      const stored = await adminDb.collection(IDENTITY_FRONTS).doc(id).get();
      // Accounts not yet moved by scripts/move-identity-fronts.mjs still hold the image in their profile.
      const legacy = stored.exists ? null : (await adminDb.collection('users').doc(id).get()).data()?.documents?.idCard;
      const dataUrl = stored.data()?.front || (typeof legacy === 'string' && legacy.startsWith('data:') ? legacy : null);
      if (!dataUrl) return sendApiError(res, 404, 'Document introuvable.');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ dataUrl });
    } catch { return sendApiError(res, 500, 'Impossible de charger la pièce d’identité.'); }
  });
  app.get('/api/users/:userId/identity-document-back', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Document introuvable.');
      if (id !== req.user!.uid && !await identityViewer(req, res, id, 'verso de la pièce d’identité')) return;
      const snapshot = await adminDb.collection('identity_documents').doc(id).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Document introuvable.');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ dataUrl: snapshot.data()!.back });
    } catch { return sendApiError(res, 500, 'Impossible de charger le verso.'); }
  });
  // ---- Owner status (private / professional) and DAC7 tax details: private, server-only collection. ----
  app.get('/api/owners/me/tax-profile', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [profileSnap, requestSnap, userSnap, residenceSnap] = await Promise.all(['owner_tax_profiles', 'owner_tax_requests', 'users', 'user_residences'].map(name => adminDb.collection(name).doc(req.user!.uid).get()));
      const saved = profileSnap.data() as OwnerTaxProfile | undefined;
      const request = requestSnap.data() as OwnerTaxRequest | undefined;
      // Pre-filled from the profile and home address the owner already gave: only the status and tax number remain.
      const residence = residenceSnap.data();
      const prefill = { birthDate: typeof userSnap.data()?.birthDate === 'string' ? userSnap.data()!.birthDate : '',
        address: residence ? { street: String(residence.address || ''), postalCode: String(residence.postalCode || ''), city: String(residence.city || ''), country: /^france$/i.test(String(residence.country || '')) || !residence.country ? 'FR' : String(residence.country).slice(0, 2).toUpperCase() } : null };
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ profile: saved ? maskedTaxProfile(saved) : null, complete: isTaxProfileComplete(saved), prefill,
        // Nothing fiscal is shown to an owner before money has been collected for them.
        requested: Boolean(request), deadlineAt: request?.status === 'PENDING' ? request.deadlineAt : null });
    } catch { return sendApiError(res, 503, 'Vos informations fiscales sont momentanément indisponibles.'); }
  });
  app.put('/api/owners/me/tax-profile', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = (await adminDb.collection('users').doc(req.user!.uid).get()).data();
      if (!user || !['OWNER', 'ADMIN'].includes(String(user.role))) return sendApiError(res, 403, 'Réservé aux propriétaires.');
      const ref = adminDb.collection('owner_tax_profiles').doc(req.user!.uid);
      const previous = (await ref.get()).data() as OwnerTaxProfile | undefined;
      const input = { ...(req.body || {}) };
      // The tax number comes back masked: an unchanged field keeps the saved number.
      if (typeof input.nif === 'string' && input.nif.includes('•') && previous?.nif) input.nif = previous.nif;
      const profile = normalizeTaxProfile(input);
      await ref.set(profile);
      // Details complete: no more reminders, and payouts held after the deadline start again at the next sweep.
      const request = adminDb.collection('owner_tax_requests').doc(req.user!.uid);
      if ((await request.get()).exists) await request.update({ status: 'DONE', completedAt: new Date().toISOString() });
      return res.json({ profile: maskedTaxProfile(profile), complete: true });
    } catch (error) {
      if (error instanceof TaxProfileError) return sendApiError(res, 422, error.message);
      return sendApiError(res, 503, 'Vos informations fiscales n’ont pas pu être enregistrées.');
    }
  });
  app.get('/api/admin/owners/:userId/tax-profile', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!await requireAdmin(req, res, 'finances.read')) return;
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Membre introuvable.');
      const saved = (await adminDb.collection('owner_tax_profiles').doc(id).get()).data() as OwnerTaxProfile | undefined;
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ profile: saved || null, complete: isTaxProfileComplete(saved) });
    } catch { return sendApiError(res, 503, 'Informations fiscales indisponibles.'); }
  });
  // Public: the listing page says whether the host rents privately or professionally (L111-7 Code de la consommation).
  app.get('/api/listings/:listingId/host-status', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    try {
      const id = String(req.params.listingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Logement introuvable.');
      const listing = (await adminDb.collection('listings').doc(id).get()).data();
      if (!listing || listing.status !== 'APPROVED') return sendApiError(res, 404, 'Logement introuvable.');
      const profile = (await adminDb.collection('owner_tax_profiles').doc(String(listing.ownerId)).get()).data() as OwnerTaxProfile | undefined;
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json({ status: profile?.status || null, label: hostStatusLabel(profile?.status) });
    } catch { return sendApiError(res, 503, 'Statut de l’hôte indisponible.'); }
  });

  // Parental authorization of a minor occupant: the account that booked and Haven only (never the owner).
  app.get('/api/bookings/:bookingId/parental-authorization', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Document introuvable.');
      const booking = await adminDb.collection('bookings').doc(id).get();
      const documentId = booking.data()?.occupant?.parentalAuthorizationId;
      if (!booking.exists || typeof documentId !== 'string') return sendApiError(res, 404, 'Document introuvable.');
      if (booking.data()!.tenantId !== req.user!.uid && !await identityViewer(req, res, String(booking.data()!.tenantId), 'autorisation parentale')) return;
      const snapshot = await adminDb.collection('occupant_documents').doc(documentId).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Document introuvable.');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ dataUrl: snapshot.data()!.dataUrl });
    } catch { return sendApiError(res, 500, 'Impossible de charger l’autorisation parentale.'); }
  });
  app.get('/api/users/:userId/proof-of-address', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.userId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 404, 'Document introuvable.');
      if (id !== req.user!.uid && !await identityViewer(req, res, id, 'justificatif de domicile')) return;
      const snapshot = await adminDb.collection('residence_documents').doc(id).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Document introuvable.');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ dataUrl: snapshot.data()!.dataUrl });
    } catch { return sendApiError(res, 500, 'Impossible de charger le justificatif.'); }
  });
  app.put('/api/users/me/residence', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const residence = normalizeResidence(req.body?.residence);
      const proof = req.body?.documentDataUrl;
      if (proof !== undefined && !validResidenceDocument(proof)) return sendApiError(res, 422, 'Justificatif de domicile invalide ou trop volumineux.');
      const userRef = adminDb.collection('users').doc(req.user!.uid);
      const residenceRef = adminDb.collection('user_residences').doc(req.user!.uid);
      const proofRef = adminDb.collection('residence_documents').doc(req.user!.uid);
      await adminDb.runTransaction(async transaction => {
        const [user, previous] = await Promise.all([transaction.get(userRef), transaction.get(residenceRef)]);
        if (!user.exists || user.data()!.role === 'ADMIN') throw new Error('Profil de membre requis.');
        const changed = Object.entries(residence).some(([key, value]) => previous.data()?.[key] !== value);
        if (!changed && !proof) return;
        transaction.set(residenceRef, { ...residence, updatedAt: new Date().toISOString() });
        if (proof) transaction.set(proofRef, { dataUrl: proof, uploadedAt: new Date().toISOString() });
        else if (changed) transaction.delete(proofRef);
        transaction.update(userRef, { residenceProvided: true, residenceVerified: false, 'documents.proofOfAddress': proof ? `/api/users/${req.user!.uid}/proof-of-address` : '', status: 'PENDING', isVerified: false, verificationException: null, verificationSubmittedAt: null, rejectionReason: null });
      });
      return res.json({ saved: true });
    } catch (error) { return sendApiError(res, 422, error instanceof Error ? error.message : 'Impossible d’enregistrer le domicile.'); }
  });

  // Personal verification details are written by the authenticated server.
  // The deployed client rules may lag the form, and a member must never be
  // able to set their own approval or verification flags.
  app.post("/api/users/me/personal-details", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const ref = adminDb.collection("users").doc(req.user!.uid);
      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new Error("Profil introuvable.");
        if (snapshot.data()?.role === "ADMIN") throw new Error("Action indisponible pour un administrateur.");
        const update = preparePersonalDetails(snapshot.data()!, req.body || {});
        if (update) transaction.update(ref, update);
      });
      return res.json({ saved: true });
    } catch (error) {
      if (error instanceof Error && /invalide|confirmé|confirmée|introuvable|administrateur/i.test(error.message)) {
        return sendApiError(res, 422, error.message);
      }
      console.error("Personal details update failed", error);
      return sendApiError(res, 500, "Impossible d’enregistrer les coordonnées pour le moment.");
    }
  });

  app.post("/api/users/me/phone-for-verification", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const ref = adminDb.collection("users").doc(req.user!.uid);
      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new Error("Profil introuvable.");
        if (snapshot.data()?.role === "ADMIN") throw new Error("Action indisponible pour un administrateur.");
        const update = preparePhoneForVerification(snapshot.data()!, req.body?.phone);
        if (update) transaction.update(ref, update);
      });
      return res.json({ saved: true });
    } catch (error) {
      if (error instanceof Error && /valide|confirmé|introuvable|administrateur/i.test(error.message)) {
        return sendApiError(res, 422, error.message);
      }
      console.error("Phone preparation failed", error);
      return sendApiError(res, 500, "Impossible d’enregistrer le numéro pour le moment.");
    }
  });

  const authMailLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
    handler: (_req, res) => sendApiError(res, 429, 'Trop de demandes. Réessayez dans quelques minutes.') });
  app.post('/api/users/me/request-email-verification', authMailLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [account, profile] = await Promise.all([adminAuth.getUser(req.user!.uid), adminDb.collection('users').doc(req.user!.uid).get()]);
      const email = normalizeEmail(account.email);
      if (account.disabled) return sendApiError(res, 403, 'Ce compte est désactivé.');
      if (!email || !profile.exists || normalizeEmail(profile.data()?.email) !== email || normalizeEmail(req.user?.email) !== email) return sendApiError(res, 409, 'Votre session ne correspond pas à cette adresse. Reconnectez-vous puis réessayez.');
      if (account.emailVerified) return res.json({ alreadyVerified: true });
      const sent = await deliverAuthAction('EMAIL_VERIFICATION', email, String(profile.data()?.firstName || 'à vous'));
      if (!sent) return sendApiError(res, 429, 'Un lien a déjà été demandé. Réessayez dans quelques minutes ou utilisez le lien reçu.');
      return res.json({ sent: true });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'AUTH_MAIL_DOMAIN') return sendApiError(res, 503, 'L’expéditeur Resend est en mode test. Un domaine validé est nécessaire pour envoyer à cette adresse.');
      return sendApiError(res, 503, 'Impossible d’envoyer le lien pour le moment. Réessayez dans quelques instants.');
    }
  });
  app.post('/api/users/me/request-email-change', authMailLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendApiError(res, 422, 'Adresse e-mail invalide.');
    if (!req.user!.authTime || Date.now() / 1000 - req.user!.authTime > 300) return sendApiError(res, 401, 'Reconnectez-vous puis réessayez pour modifier votre e-mail.');
    try {
      const [account, profile] = await Promise.all([adminAuth.getUser(req.user!.uid), adminDb.collection('users').doc(req.user!.uid).get()]);
      if (!account.email || account.disabled || !profile.exists || normalizeEmail(req.user!.email) !== normalizeEmail(account.email)) return sendApiError(res, 409, 'Reconnectez-vous avant de modifier votre e-mail.');
      if (email === normalizeEmail(account.email)) return sendApiError(res, 422, 'Cette adresse est déjà celle du compte.');
      await adminDb.collection('email_changes').doc(req.user!.uid).set({ previousEmail: normalizeEmail(account.email), email, expiresAt: Date.now() + 86400_000 });
      const sent = await deliverAuthAction('EMAIL_VERIFICATION', email, String(profile.data()!.firstName || 'à vous'), account.email);
      if (!sent) return sendApiError(res, 429, 'Patientez avant de demander un nouveau lien.');
      return res.json({ sent: true });
    } catch (error) {
      return sendApiError(res, 503, error instanceof Error && error.message === 'AUTH_MAIL_DOMAIN' ? 'Resend est en mode test : un domaine validé est nécessaire pour envoyer à cette nouvelle adresse.' : 'Impossible d’envoyer ce lien. Vérifiez l’adresse et réessayez.');
    }
  });

  app.post('/api/auth/request-password-reset', authMailLimiter, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendApiError(res, 422, 'Adresse e-mail invalide.');
    // A public reset response never discloses account existence or delivery status.
    const provider = getEmailProvider();
    if ('error' in provider || !resendTemplatesEnabled(process.env)) return sendApiError(res, 503, 'Le service d’envoi d’e-mails est momentanément indisponible.');
    try {
      if (canSendReservationRecipient(emailFrom, email, process.env.RESEND_TEST_EMAIL_TO)) {
        const account = await adminAuth.getUserByEmail(email);
        if (!account.disabled) await deliverAuthAction('PASSWORD_RESET', email, account.displayName?.split(' ')[0] || 'à vous');
      }
    } catch { /* No tokens, recipient identifiers or account existence in public errors. */ }
    return res.status(202).json({ accepted: true });
  });

  // Complete email ownership verification after Firebase confirms its action link.
  app.post("/api/users/me/confirm-email", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const email = normalizeEmail(req.user?.email);
      const authUser = await adminAuth.getUser(req.user!.uid);
      if (normalizeEmail(authUser.email) !== email) return sendApiError(res, 403, "L’adresse e-mail du compte ne correspond pas à celle vérifiée.");
      if (!canConfirmEmailOwnership(email, authUser.email, authUser.emailVerified)) {
        return sendApiError(res, 400, "Confirmez votre adresse à l’aide du lien reçu par e-mail.");
      }
      const userRef = adminDb.collection("users").doc(req.user!.uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) return sendApiError(res, 404, "Profil introuvable");
      const profile = userSnap.data()!;
      if (normalizeEmail(profile.email) !== email) {
        const pendingRef = adminDb.collection('email_changes').doc(req.user!.uid);
        await adminDb.runTransaction(async transaction => {
          const [pending, fresh] = await Promise.all([transaction.get(pendingRef), transaction.get(userRef)]);
          const change = pending.data();
          if (!change || change.email !== email || change.previousEmail !== normalizeEmail(fresh.data()?.email) || change.expiresAt < Date.now()) throw new Error('Changement d’e-mail non autorisé ou expiré.');
          transaction.update(userRef, { email, emailVerified: true, emailVerifiedAt: new Date().toISOString() });
          transaction.delete(pendingRef);
        });
      }
      const emailVerifiedAt = new Date().toISOString();
      await userRef.update({
        emailVerified: true,
        emailVerifiedAt,
        isVerified: hasRequiredPhoneNumber(profile) && profile.identityVerified === true
      });
      return res.json({ emailVerified: true, emailVerifiedAt });
    } catch (error) {
      console.error("Email verification completion failed", error);
      return sendApiError(res, 500, "Impossible de confirmer l’adresse e-mail pour le moment.");
    }
  });

  // Firebase Phone Auth links the SMS-verified number to the signed-in
  // account. The server independently checks that Firebase holds that number.
  app.post("/api/users/me/confirm-phone", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [authUser, userSnap] = await Promise.all([
        adminAuth.getUser(req.user!.uid),
        adminDb.collection("users").doc(req.user!.uid).get()
      ]);
      if (!userSnap.exists) return sendApiError(res, 404, "Profil introuvable");
      const profile = userSnap.data()!;
      const normalizePhone = (value: unknown) => typeof value === "string" ? normalizePhoneForVerification(value) : "";
      if (!authUser.phoneNumber || normalizePhone(authUser.phoneNumber) !== normalizePhone(profile.phone)) {
        return sendApiError(res, 403, "Le numéro confirmé ne correspond pas au numéro du profil.");
      }
      const phoneVerifiedAt = new Date().toISOString();
      await userSnap.ref.update({
        phoneVerified: true,
        phoneVerifiedAt,
        isVerified: profile.emailVerified === true && profile.identityVerified === true
      });
      return res.json({ phoneVerified: true, phoneVerifiedAt });
    } catch (error) {
      console.error("Phone verification completion failed", error);
      return sendApiError(res, 500, "Impossible de confirmer le numéro de téléphone pour le moment.");
    }
  });

  // Uploading or replacing an identity document always returns the account to
  // manual review. A previously approved account must not stay approved after
  // the evidence supporting that decision changes.
  app.post("/api/users/me/identity-document", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const dataUrl = typeof req.body?.documentDataUrl === "string" ? req.body.documentDataUrl : "";
      if (!/^data:(image\/(jpeg|png)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
        return sendApiError(res, 422, "Le fichier de pièce d’identité est invalide");
      }
      if (Buffer.byteLength(dataUrl, "utf8") > 850 * 1024) {
        return sendApiError(res, 413, "Le fichier optimisé dépasse la taille autorisée");
      }
      const side = req.body?.side === 'BACK' ? 'BACK' : 'FRONT';
      const documentType = ['ID_CARD', 'RESIDENCE_PERMIT', 'PASSPORT'].includes(req.body?.documentType) ? req.body.documentType as string : 'ID_CARD';
      if (side === 'BACK' && documentType === 'PASSPORT') return sendApiError(res, 422, "Un passeport ne demande que la page avec la photo");
      const userRef = adminDb.collection("users").doc(req.user!.uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) return sendApiError(res, 404, "Profil introuvable");
      if (userSnap.data()?.role === "ADMIN") return sendApiError(res, 403, "Un compte administrateur ne peut pas transmettre de dossier de membre");

      // Both sides are kept apart from the profile, in server-only collections: administrators read the profile,
      // but only the roles allowed to see identity documents can open them, and each opening is logged.
      const backRef = adminDb.collection('identity_documents').doc(req.user!.uid);
      const frontRef = adminDb.collection(IDENTITY_FRONTS).doc(req.user!.uid);
      const documentFields = side === 'BACK'
        ? { "documents.idCardBack": 'STORED', "documents.idDocumentType": documentType }
        : documentType === 'PASSPORT'
          ? { "documents.idCard": 'STORED', "documents.idDocumentType": documentType, "documents.idCardBack": FieldValue.delete() }
          : { "documents.idCard": 'STORED', "documents.idDocumentType": documentType };
      if (side === 'BACK') await backRef.set({ back: dataUrl, documentType, updatedAt: new Date().toISOString() });
      else {
        await frontRef.set({ front: dataUrl, documentType, updatedAt: new Date().toISOString() });
        if (documentType === 'PASSPORT') await backRef.delete();
      }
      await userRef.update({
        ...documentFields,
        status: "PENDING",
        identityVerified: false,
        verificationException: null,
        isVerified: false,
        idVerifiedAt: null,
        verificationSubmittedAt: null,
        rejectionReason: null
      });
      return res.json({ status: "PENDING", identityVerified: false });
    } catch (error) {
      console.error("Identity document upload failed", error);
      return sendApiError(res, 500, "Impossible d’enregistrer la pièce d’identité");
    }
  });

  // Submitting a dossier only queues it for review. Approval remains an
  // explicit back-office action and cannot be granted by a browser client.
  app.post("/api/users/me/submit-verification", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const role = req.body?.role;
      if (role !== "TENANT" && role !== "OWNER") {
        return sendApiError(res, 422, "Type de dossier invalide");
      }
      const userRef = adminDb.collection("users").doc(req.user!.uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) return sendApiError(res, 404, "Profil introuvable");

      const profile = userSnap.data()!;
      let termsAcceptance: Record<string, unknown> = {};
      if (profile.legalAccepted !== true) {
        const documents = await adminDb.collection('settings').get();
        const terms = selectAccountTerms(documents.docs.map(document => ({ ...document.data(), id: document.id })) as import('./types').LegalDocument[]);
        try {
          assertAccountTermsConsent(req.body?.acceptTerms, req.body?.termsVersion, terms);
        } catch (error) {
          return sendApiError(res, 422, (error as Error).message);
        }
        termsAcceptance = { legalAccepted: true, legalAcceptedAt: new Date().toISOString(), legalDocumentId: terms!.id, legalVersion: terms!.lastUpdated, legalContentHash: createHash('sha256').update(terms!.content).digest('hex') };
      }
      if (!hasRequiredResidence(profile)) return sendApiError(res, 422, 'Renseignez votre adresse de résidence et transmettez un justificatif de domicile dans Mon compte.');
      if (!isVerificationReadyToSubmit(profile)) {
        if (profile.emailVerified !== true) {
          return sendApiError(res, 422, "Confirmez votre adresse e-mail avant d’envoyer le dossier.");
        }
        if (!hasCompleteVerificationDetails(profile)) {
          return sendApiError(res, 422, "Complétez votre prénom, votre nom, votre date de naissance et votre téléphone avant d’envoyer le dossier.");
        }
        return sendApiError(res, 422, "La pièce d’identité doit être transmise");
      }

      const verificationSubmittedAt = new Date().toISOString();
      await userRef.update({ status: "PENDING", verificationException: null, verificationSubmittedAt, rejectionReason: null, correctionRequest: null, ...termsAcceptance });
      return res.json({ status: "PENDING", verificationSubmittedAt });
    } catch (error) {
      console.error("Verification submission error", error);
      return sendApiError(res, 500, "Impossible de transmettre le dossier");
    }
  });

  // Cancellations are deliberately handled by the server: the applicable
  // policy, refund and release of availability must form one audited action.
  app.post("/api/bookings/:bookingId/cancel", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bookingId = String(req.params.bookingId || "");
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().replace(/\s+/g, " ") : "";
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) return sendApiError(res, 422, "Réservation invalide");
      if (reason.length < 3 || reason.length > 500) return sendApiError(res, 422, "Indiquez un motif d’annulation entre 3 et 500 caractères");

      const bookingRef = adminDb.collection("bookings").doc(bookingId);
      const bookingSnap = await bookingRef.get();
      if (!bookingSnap.exists) return sendApiError(res, 404, "Réservation introuvable");
      const booking = bookingSnap.data()!;
      const participant = booking.tenantId === req.user?.uid ? "TENANT" : booking.ownerId === req.user?.uid ? "OWNER" : null;
      // An administrator who is not part of the stay cancels on behalf of Haven (exceptional cases, full refund).
      const admin = participant ? null : await adminWith(req, 'bookings.write');
      const actor = participant || (admin ? "HAVEN" : null);
      if (!actor || (actor === "OWNER" && !isOwnerBookingVisible(booking as Booking))) return sendApiError(res, 403, "Accès refusé");

      const terms = getCancellationTerms(booking as Booking, actor);
      if (!terms.canCancel) return sendApiError(res, 409, terms.detail);

      let refundStatus: "NOT_REQUIRED" | "SIMULATED" | "COMPLETED" | "PENDING" | "FAILED" = "NOT_REQUIRED";
      let refundId: string | undefined;
      const shouldRefund = booking.paymentStatus === "PAID" && terms.refundAmount > 0;
      if (shouldRefund) {
        const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
        const isStripeConfigured = Boolean(stripeKey && stripeKey !== "YOUR_STRIPE_SECRET_KEY" && !stripeKey.includes("***") && stripeKey.length >= 15);
        if (booking.paymentProvider === "SIMULATION" || booking.stripeSessionId?.startsWith("mock_")) {
          refundStatus = "SIMULATED";
          refundId = `mock_refund_${bookingId}_${Date.now()}`;
        } else if (!isStripeConfigured) {
          return sendApiError(res, 503, "Le remboursement Stripe est indisponible. Votre réservation reste active.");
        } else if (!booking.stripeSessionId) {
          return sendApiError(res, 503, "Le paiement d’origine est introuvable. Contactez HAVEN avec la référence de réservation.");
        } else {
          const session = booking.stripeSessionId.startsWith("pi_") ? null : await getStripe().checkout.sessions.retrieve(booking.stripeSessionId);
          const paymentIntent = !session ? booking.stripeSessionId : typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
          if (!paymentIntent) return sendApiError(res, 503, "Le paiement d’origine est introuvable. Contactez HAVEN avec la référence de réservation.");
          const refund = await getStripe().refunds.create({
            payment_intent: paymentIntent,
            amount: Math.round(terms.refundAmount * 100),
            // Paid on the owner's behalf: a full refund returns the fee too; a partial one is taken from the owner's share.
            ...refundOptionsFor(booking.connectPolicy, cancellationRefundBearer(terms.refundPercent)),
            metadata: { bookingId, cancelledBy: actor },
          }, { idempotencyKey: `haven-cancellation-refund-${bookingId}` });
          if (["failed", "canceled"].includes(refund.status || "")) return sendApiError(res, 503, "Le remboursement Stripe a échoué. Votre réservation reste active. Contactez Haven.");
          refundStatus = refund.status === "succeeded" ? "COMPLETED" : "PENDING";
          refundId = refund.id;
        }
      }

      const cancelledAt = new Date().toISOString();
      const messageId = `m-cancel-${bookingId}-${Date.now()}`;
      const cancellation = {
        cancelledAt,
        cancelledBy: actor,
        reason,
        refundPercent: terms.refundPercent,
        refundAmount: terms.refundAmount,
        refundStatus,
        ...(refundId ? { refundId } : {}),
      };

      await adminDb.runTransaction(async transaction => {
        const freshSnap = await transaction.get(bookingRef);
        if (!freshSnap.exists || freshSnap.data()?.status !== booking.status) throw new Error("BOOKING_STATUS_CHANGED");
        transaction.update(bookingRef, { status: "CANCELLED", cancellation });
        const job = cancellationMail({ ...booking, id: bookingId, status: 'CANCELLED', cancellation } as Booking);
        if (job) transaction.create(adminDb.collection('reservation_mail_outbox').doc(`${bookingId}-CANCELLED`), job);
        // The owner is told when the tenant cancels a stay that was reserved for him (paid, or scheduled in a series).
        if (actor !== 'OWNER' && (booking.paymentStatus === 'PAID' || booking.seriesScheduled === true)) {
          const ownerJob = ownerMailJob('OWNER_CANCELLED', booking.ownerId, cancelledAt, { bookingId });
          transaction.set(adminDb.collection('reservation_mail_outbox').doc(ownerMailId(ownerJob)), ownerJob);
        }
        transaction.set(adminDb.collection("booking_availability").doc(bookingId), {
          id: bookingId,
          bookingId,
          listingId: booking.listingId,
          roomId: booking.roomId,
          startDate: booking.startDate,
          endDate: booking.endDate,
          status: "CANCELLED",
          updatedAt: cancelledAt,
        });
        if (terms.refundAmount > 0) {
          const paymentId = (refundId || `refund_${bookingId}_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
          transaction.set(adminDb.collection("payments").doc(paymentId), {
            id: paymentId,
            bookingId,
            listingId: booking.listingId,
            ownerId: booking.ownerId,
            tenantId: booking.tenantId,
            amount: terms.refundAmount,
            ...(booking.paymentProvider ? { provider: booking.paymentProvider } : {}),
            isTest: booking.paymentIsTest === true || booking.paymentProvider === 'SIMULATION',
            currency: 'EUR',
            status: refundStatus === "PENDING" ? "PENDING" : "REFUNDED",
            type: "REFUND",
            createdAt: cancelledAt,
          });
        }
        const receiverId = actor === "TENANT" ? booking.ownerId : booking.tenantId;
        const refundText = terms.refundAmount > 0
          ? ` Le remboursement prévu est de ${terms.refundAmount} € (${terms.refundPercent} %).`
          : " Aucun remboursement n’est prévu selon les conditions d’annulation.";
        if (admin) {
          const auditRef = adminDb.collection('admin_audit').doc();
          transaction.create(auditRef, { id: auditRef.id, actorId: admin.uid, actorName: admin.name, action: 'BOOKING_CANCELLED_BY_HAVEN', category: 'BOOKING', targetType: 'BOOKING', targetId: bookingId,
            beforeStatus: booking.status, afterStatus: 'CANCELLED', summary: `Réservation annulée par Haven : ${reason}. Remboursement : ${terms.refundAmount} €.`, createdAt: cancelledAt });
        }
        if (booking.paymentStatus === "PAID" && actor !== "HAVEN") transaction.set(adminDb.collection("messages").doc(messageId), {
          id: messageId,
          automatic: true,
          senderId: req.user!.uid,
          receiverId,
          bookingId,
          content: `La réservation de la chambre \"${booking.roomName || "Chambre"}\" a été annulée. Motif : ${reason}.${refundText}`,
          timestamp: cancelledAt,
          isRead: false,
          participants: [booking.tenantId, booking.ownerId],
        });
      });

      // Cancelling the unpaid first stay of a series releases the dates held for the other stays.
      if (booking.seriesId && booking.seriesIndex === 0 && booking.paymentStatus !== "PAID") await recurringSeries.releaseInactive(booking.seriesId);
      void deliverReservationMail();
      return res.json({ success: true, cancellation, status: "CANCELLED" });
    } catch (error) {
      if (error instanceof Error && error.message === "BOOKING_STATUS_CHANGED") return sendApiError(res, 409, "Cette réservation vient d’être modifiée. Actualisez la page avant de réessayer.");
      console.error("Booking cancellation failed", error);
      return sendApiError(res, 503, "L’annulation n’a pas pu être finalisée. Vos données n’ont pas été modifiées.");
    }
  });

  app.get('/api/bookings/:bookingId/confirmation', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Réservation invalide.');
      const [snapshot, bookingSnapshot] = await Promise.all([adminDb.collection('reservation_confirmations').doc(id).get(), adminDb.collection('bookings').doc(id).get()]);
      const booking = bookingSnapshot.data() as Booking | undefined;
      if (!booking || ![booking.tenantId, booking.ownerId].includes(req.user!.uid)) return sendApiError(res, 403, 'Accès refusé.');
      if (!snapshot.exists) return sendApiError(res, 404, 'Le justificatif est disponible pour les paiements confirmés après cette mise à jour.');
      const receipt = snapshot.data() as ReservationConfirmation;
      res.setHeader('Cache-Control', 'no-store');
      if (req.query.format === 'pdf') {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${receipt.id}.pdf"`);
        return res.send(await paymentReceiptPdf(receipt));
      }
      const jobs = await Promise.all(['CONFIRMATION', 'ARRIVAL'].map(kind => adminDb.collection('reservation_mail_outbox').doc(`${id}-${kind}`).get()));
      const guideAvailable = canReleaseArrivalInstructions(booking, receipt.instructionsDueAt);
      const access = guideAvailable ? (await adminDb.collection('listing_access').doc(booking.listingId).get()).data() : undefined;
      const room = guideAvailable ? await adminDb.collection('listing_access').doc(booking.listingId).collection('room_guides').doc(booking.roomId).get() : undefined;
      const guide = releasedStayGuide(booking, receipt.instructionsDueAt, access, Date.now(), room?.exists ? normalizeRoomGuide(room.data()) : undefined);
      return res.json({ ...receipt, bookingStatus: booking.status, ...guide, emailStatus: jobs[0].data()?.status || 'PENDING', arrivalEmailStatus: jobs[1].data()?.status || 'PENDING', emailConfigured: !('error' in getEmailProvider()), reservationEmailsEnabled: reservationEmailConfiguration(process.env).enabled, resendTemplatesEnabled: resendTemplatesEnabled(process.env) });
    } catch { return sendApiError(res, 503, 'Les informations du séjour sont indisponibles.'); }
  });

  // Access codes and key handover details never belong in publicly readable listings.
  app.all('/api/listings/:listingId/access-instructions', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.listingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Logement invalide.');
      const listing = await adminDb.collection('listings').doc(id).get();
      if (!listing.exists || (listing.data()?.ownerId !== req.user!.uid && !await adminWith(req, 'bookings.write'))) return sendApiError(res, 403, 'Accès refusé.');
      const ref = adminDb.collection('listing_access').doc(id);
      res.setHeader('Cache-Control', 'no-store');
      const rooms = (listing.data()?.rooms || []) as { id: string; name: string }[];
      if (req.method === 'GET') {
        const [saved, guides] = await Promise.all([ref.get(), ref.collection('room_guides').get()]);
        const data = saved.data();
        return res.json({ instructions: data?.instructions || '', timeZone: data?.timeZone || 'Europe/Paris', practicalInfo: normalizePracticalInfo(data?.practicalInfo), rooms: rooms.map(({ id, name }) => ({ id, name })), roomGuides: Object.fromEntries(guides.docs.filter(doc => rooms.some(room => room.id === doc.id)).map(doc => [doc.id, normalizeRoomGuide(doc.data())])) });
      }
      if (req.method !== 'PUT') return sendApiError(res, 405, 'Méthode non autorisée.');
      if (typeof req.body.instructions !== 'string' || req.body.instructions.length > 6000) return sendApiError(res, 422, 'Consignes invalides (6 000 caractères maximum).');
      let practicalInfo;
      let roomGuides;
      try {
        practicalInfo = req.body.practicalInfo === undefined ? undefined : normalizePracticalInfo(req.body.practicalInfo);
        roomGuides = req.body.roomGuides === undefined ? undefined : normalizeRoomGuides(req.body.roomGuides, rooms.map(room => room.id));
      }
      catch (error) { return sendApiError(res, 422, error instanceof Error ? error.message : 'Informations pratiques invalides.'); }
      const timeZone = req.body.timeZone || 'Europe/Paris';
      try { new Intl.DateTimeFormat('fr-FR', { timeZone }).format(); } catch { return sendApiError(res, 422, 'Fuseau horaire invalide.'); }
      const batch = adminDb.batch();
      batch.set(ref, { timeZone, instructions: req.body.instructions.trim(), ...(practicalInfo ? { practicalInfo } : {}), updatedAt: new Date().toISOString(), updatedBy: req.user!.uid }, { merge: true });
      for (const [roomId, guide] of Object.entries(roomGuides || {})) batch.set(ref.collection('room_guides').doc(roomId), guide);
      await batch.commit();
      return res.json({ success: true });
    } catch { return sendApiError(res, 503, 'Impossible d’enregistrer les consignes.'); }
  });

  app.get('/api/owner/connect', requireAuth, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const account = await ownerConnect.syncAccount(req.user!.uid);
      const snapshot = await adminDb.collection('owner_settlements').where('ownerId', '==', req.user!.uid).get();
      return res.json({ account, deposit: DEPOSIT_POLICY, settlements: snapshot.docs.filter(doc => doc.data().isTest === account.isTest).map(doc => {
        const data = doc.data();
        return { bookingId: doc.id, amountCents: data.amountCents, state: data.state, isTest: data.isTest, updatedAt: data.updatedAt, error: data.error || null };
      }) });
    } catch { return sendApiError(res, 503, 'Impossible de vérifier votre compte Stripe. Réessayez.'); }
  });
  for (const action of ['onboarding', 'dashboard'] as const) app.post(`/api/owner/connect/${action}`, sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      return res.json(action === 'onboarding' ? await ownerConnect.onboarding(req.user!.uid, req.user!.email, new URL(process.env.APP_ORIGIN || '').origin) : await ownerConnect.dashboard(req.user!.uid));
    } catch (error) {
      return sendApiError(res, error instanceof ConnectError ? error.status : 503, error instanceof ConnectError ? error.message : 'Le service de configuration des versements est indisponible.');
    }
  });

  // Only provider/server output belongs here. Clients cannot create or mark payouts paid.
  app.get('/api/owner/payouts', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ownerConnect.reconcileOwner(req.user!.uid);
      const snapshot = await adminDb.collection('owner_payouts').where('ownerId', '==', req.user!.uid).get();
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ payouts: snapshot.docs.map(doc => {
        const data = doc.data();
        return { id: doc.id, ownerId: req.user!.uid, amountCents: data.amountCents, currency: data.currency, provider: data.provider, isTest: data.isTest,
          status: data.status, createdAt: data.createdAt, paidAt: data.paidAt, expectedArrivalAt: data.expectedArrivalAt, providerPayoutId: data.providerPayoutId };
      }) });
    } catch { return sendApiError(res, 503, 'Impossible de charger les virements. Réessayez dans un instant.'); }
  });

  app.get('/api/payments/:bookingId', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Réservation invalide.');
      const snapshot = await adminDb.collection('bookings').doc(id).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Réservation introuvable.');
      const booking = { ...snapshot.data(), id } as Booking;
      if (booking.tenantId !== req.user!.uid) return sendApiError(res, 403, 'Ce paiement est réservé au locataire de la réservation.');
      const mode = getPaymentMode();
      if (booking.status === 'CANCELLED') throw new BookingLifecycleError('Cette réservation a été annulée.');
      if (booking.paymentStatus !== 'PAID') assertBookingPayable(booking, req.user!.uid);
      const [listing, customer] = await Promise.all([
        adminDb.collection('listings').doc(booking.listingId).get(), adminDb.collection('users').doc(booking.tenantId).get()
      ]);
      const profile = customer.data();
      res.set('Cache-Control', 'no-store');
      return res.json({ mode, isTest: mode === 'SIMULATION' || connectConfiguration().isTest, booking, expiresAt: bookingDeadline(booking), listing: { title: booking.listingTitle || listing.data()?.title || 'Votre logement', city: listing.data()?.city || '', image: listing.data()?.mainPhotoUrl || '' }, customer: { name: [profile?.firstName, profile?.lastName].filter(Boolean).join(' '), email: profile?.email || '' } });
    } catch (error) {
      if (error instanceof BookingLifecycleError || error instanceof PaymentConfigurationError || error instanceof ConnectError) return sendApiError(res, error.status, error.message);
      console.error('Checkout details failed', error);
      return sendApiError(res, 503, 'Le récapitulatif du paiement est momentanément indisponible.');
    }
  });

  app.post('/api/payments/:bookingId/simulate', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      try { await operations.assertOpen('paymentsOpen'); } catch (error) { if (error instanceof OperationsError) return sendApiError(res, error.status, error.message); throw error; }
      if (getPaymentMode() !== 'SIMULATION') return sendApiError(res, 403, 'La simulation de paiement est désactivée.');
      const id = String(req.params.bookingId);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return sendApiError(res, 422, 'Réservation invalide.');
      const snapshot = await adminDb.collection('bookings').doc(id).get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Réservation introuvable.');
      const booking = snapshot.data() as Booking;
      if (booking.tenantId !== req.user!.uid) return sendApiError(res, 403, 'Accès refusé.');
      if (booking.havenOffer && !(booking.residenceDeclaration && booking.depositConsent && booking.cleaningPolicyAcceptedAt)) return sendApiError(res, 409, 'Confirmez d’abord les conditions du séjour.');
      const result = await settleBookingPayment({ bookingId: id, sessionId: simulationSessionId(id), provider: 'SIMULATION', amountCents: Math.round(booking.totalPrice * 100), currency: 'eur', isTest: true }, req.user!.uid);
      if (result.disposition === 'REFUND') return sendApiError(res, 409, 'Cette réservation ne peut plus être confirmée. Recommencez votre réservation.');
      return res.json({ bookingId: id, status: result.booking.status, paidAt: result.booking.paidAt, mode: 'SIMULATION', isTest: true });
    } catch (error) {
      if (error instanceof BookingLifecycleError || error instanceof PaymentConfigurationError || error instanceof ConnectError) return sendApiError(res, error.status, error.message);
      console.error('Payment simulation failed', error);
      return sendApiError(res, 503, 'La simulation n’a pas pu aboutir. Vous pouvez réessayer sans créer de doublon.');
    }
  });

  /** A stay offered by Haven: the tenant confirms the cleaning, deposit and residence conditions before paying. */
  app.post('/api/bookings/:bookingId/accept-offer', sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bookingId = String(req.params.bookingId || '');
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) return sendApiError(res, 422, 'Réservation invalide.');
      try { assertCleaningPolicyAccepted(req.body?.cleaningPolicyVersion); assertDamageDepositAccepted(req.body?.depositPolicyVersion); assertResidenceDeclared(req.body?.residenceDeclarationVersion, false); }
      catch (error) { return sendApiError(res, 422, (error as Error).message); }
      const ref = adminDb.collection('bookings').doc(bookingId);
      await adminDb.runTransaction(async transaction => {
        const booking = (await transaction.get(ref)).data() as Booking | undefined;
        if (!booking || booking.tenantId !== req.user!.uid) throw new BookingLifecycleError('Réservation introuvable.', 404);
        if (!booking.havenOffer) throw new BookingLifecycleError('Cette réservation n’attend pas de confirmation.');
        assertBookingPayable(booking, req.user!.uid);
        const at = new Date().toISOString();
        transaction.update(ref, { cleaningPolicyVersion: CLEANING_POLICY_VERSION, cleaningPolicyAcceptedAt: at,
          depositConsent: { version: DAMAGE_DEPOSIT_POLICY.version, text: DAMAGE_DEPOSIT_CONSENT_TEXT, amountCents: DAMAGE_DEPOSIT_POLICY.amountCents, acceptedAt: at },
          residenceDeclaration: residenceDeclarationRecord(at, false) });
      });
      return res.json({ ok: true });
    } catch (error) {
      if (error instanceof BookingLifecycleError) return sendApiError(res, error.status, error.message);
      console.error('Offer acceptance failed', error);
      return sendApiError(res, 503, 'La confirmation n’a pas pu être enregistrée. Réessayez dans un instant.');
    }
  });

  app.post("/api/create-checkout-session", sensitiveApiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      try { await operations.assertOpen('paymentsOpen'); } catch (error) { if (error instanceof OperationsError) return sendApiError(res, error.status, error.message); throw error; }
      const { bookingId } = req.body || {};
      if (typeof bookingId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) return sendApiError(res, 422, 'Réservation invalide.');
      const mode = getPaymentMode();
      await expireBooking(bookingId);
      const bookingRef = adminDb.collection('bookings').doc(bookingId);
      const snapshot = await bookingRef.get();
      if (!snapshot.exists) return sendApiError(res, 404, 'Réservation introuvable.');
      const booking = snapshot.data() as Booking;
      assertBookingPayable(booking, req.user!.uid);
      if (!isBookableStay(booking.startDate, booking.endDate)) return sendApiError(res, 422, 'La date d’arrivée ne peut pas être antérieure à aujourd’hui.');
      if (mode === 'SIMULATION') return res.json({ mode, url: safeReturnUrl(req, `/#/payment/${encodeURIComponent(bookingId)}`) });
      if (booking.paymentProvider === 'SIMULATION') throw new BookingLifecycleError('Cette réservation appartient au mode simulation. Créez une nouvelle réservation pour utiliser Stripe.');
      const stripe = getStripe();
      const { accountId: ownerAccountId, onBehalf } = await ownerConnect.paymentAccount(booking.ownerId);
      // A stay offered by Haven: the tenant first confirms the conditions themself, on the payment page.
      if (booking.havenOffer && !(booking.residenceDeclaration && booking.depositConsent && booking.cleaningPolicyAcceptedAt)) return sendApiError(res, 409, 'Confirmez d’abord les conditions du séjour.');
      const laterStay = isLaterSeriesStay(booking);
      // Laterstays and Haven offers stay payable until their own deadline: a fresh Stripe page may be opened.
      const reopenable = laterStay || Boolean(booking.havenOffer);
      const series = booking.seriesId ? (await adminDb.collection('booking_series').doc(booking.seriesId).get()).data() as BookingSeries | undefined : undefined;
      if (laterStay && series?.status !== 'ACTIVE') return sendApiError(res, 409, 'Payez d’abord le premier séjour de votre série.');
      const previousSession = booking.checkoutSessionId || booking.stripeSessionId;
      let checkoutAttempt = 0;
      if (previousSession && laterStay && !previousSession.startsWith('cs_')) checkoutAttempt = 1;
      else if (!previousSession && booking.havenOffer) checkoutAttempt = 0;
      else if (previousSession) {
        const existing = await stripe.checkout.sessions.retrieve(previousSession);
        if (existing.status === 'open' && existing.url) {
          if (![CONNECT_POLICY_VERSION, CONNECT_ON_BEHALF_POLICY].includes(String(existing.metadata?.connectPolicy)) || existing.metadata?.ownerAccountId !== ownerAccountId) return sendApiError(res, 409, 'Recommencez votre réservation pour utiliser les versements sécurisés.');
          return res.json({ mode, id: existing.id, url: existing.url });
        }
        if (existing.payment_status === 'paid') return sendApiError(res, 409, 'Le paiement a déjà été effectué. Sa confirmation est en cours.');
        // An installment stays payable by hand until its deadline: open a fresh session.
        if (!reopenable) return sendApiError(res, 409, 'Cette session de paiement est terminée. Recommencez votre réservation.');
        checkoutAttempt = Math.floor((Date.now() - Date.parse(booking.createdAt)) / 60_000);
      }
      if (laterStay && series?.paymentProvider !== 'STRIPE') return sendApiError(res, 409, 'Cette série appartient au mode simulation.');
      const listingSnap = await adminDb.collection('listings').doc(booking.listingId).get();
      const listing = listingSnap.data();
      if (!listingSnap.exists) return sendApiError(res, 404, 'Logement introuvable.');
      // The tenant is signed in: prefill Stripe's e-mail field with the account address (profile address for phone sign-ins).
      const accountEmail = req.user!.email || (await adminDb.collection('users').doc(req.user!.uid).get()).data()?.email;
      const tenantEmail = typeof accountEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountEmail) ? accountEmail.trim().toLowerCase() : undefined;
      const successUrl = safeReturnUrl(req, `/?booking=pending&id=${encodeURIComponent(bookingId)}#/dashboard`);
      const cancelUrl = safeReturnUrl(req, `/#/payment/${encodeURIComponent(bookingId)}?cancelled=1`);
      const session = await stripe.checkout.sessions.create({
        mode: 'payment', payment_method_types: ['card'], locale: 'fr', client_reference_id: bookingId,
        // Stable across retries with the same idempotency key. The checkout starts within the initial 30-minute hold.
        expires_at: reopenable ? Math.floor(Date.now() / 1000) + 60 * 60 : Math.floor(Date.parse(booking.createdAt) / 1000) + 60 * 60,
        // The first stay of a series saves the card so the next installments are charged automatically.
        // A single stay with a deposit keeps the card too, for a damage charge validated by Haven.
        ...(booking.seriesId ? laterStay && series?.stripeCustomerId ? { customer: series.stripeCustomerId } : { customer_creation: 'always' as const } : booking.depositConsent ? { customer_creation: 'always' as const } : {}),
        // A saved Stripe customer already carries its e-mail; Stripe refuses both at once.
        ...(tenantEmail && !(laterStay && series?.stripeCustomerId) ? { customer_email: tenantEmail } : {}),
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: Math.round(booking.totalPrice * 100), product_data: { name: String(booking.listingTitle || listing?.title || 'Séjour HAVEN').slice(0, 200), description: `${booking.roomName || 'Chambre'} · ${booking.startDate} → ${booking.endDate}` } } }],
        success_url: successUrl, cancel_url: cancelUrl,
        // On the owner's behalf when their account accepts cards: the owner is the merchant, Haven takes its service fee.
        payment_intent_data: { transfer_group: `haven_${bookingId}`, ...(booking.seriesId || booking.depositConsent ? { setup_future_usage: 'off_session' as const } : {}),
          ...(onBehalf ? onBehalfChargeData(ownerAccountId, Math.round(booking.platformFee * 100)) : {}),
          metadata: { bookingId, connectPolicy: onBehalf ? CONNECT_ON_BEHALF_POLICY : CONNECT_POLICY_VERSION, ownerAccountId } },
        metadata: { bookingId, listingId: booking.listingId, tenantId: booking.tenantId, connectPolicy: onBehalf ? CONNECT_ON_BEHALF_POLICY : CONNECT_POLICY_VERSION, ownerAccountId }
      }, { idempotencyKey: booking.havenOffer ? `checkout-${bookingId}-offer-${Math.floor(Date.now() / 3_600_000)}-${checkoutAttempt}` : checkoutAttempt ? `checkout-${bookingId}-${checkoutAttempt}` : `checkout-${bookingId}` });
      await adminDb.runTransaction(async transaction => {
        const fresh = await transaction.get(bookingRef);
        if (!fresh.exists) throw new BookingLifecycleError('Réservation introuvable.', 404);
        assertBookingPayable(fresh.data() as Booking, req.user!.uid);
        transaction.update(bookingRef, { paymentProvider: 'STRIPE', checkoutSessionId: session.id, stripeSessionId: session.id, checkoutExpiresAt: new Date(session.expires_at * 1000).toISOString() });
      });
      return res.json({ mode, id: session.id, url: session.url });
    } catch (error) {
      if (error instanceof BookingLifecycleError || error instanceof PaymentConfigurationError || error instanceof ConnectError) return sendApiError(res, error.status, error.message);
      console.error('Stripe checkout failed', (error as { type?: string }).type || 'unavailable');
      return sendApiError(res, 503, 'Le paiement est momentanément indisponible. Aucun paiement simulé n’a été effectué.');
    }
  });

  // Last resort for errors no route handled: recorded for the back office, generic answer to the visitor.
  app.use((error: unknown, req: Request, res: Response, next: (error?: unknown) => void) => {
    if (res.headersSent) return next(error);
    const cause = error as { message?: unknown; stack?: unknown; status?: unknown; type?: unknown };
    // Malformed JSON or oversized bodies are the client's doing, not a Haven bug.
    if (typeof cause?.status === 'number' && cause.status >= 400 && cause.status < 500) return sendApiError(res, cause.status, 'Requête invalide.');
    void errorTracking.record({ source: 'SERVER', message: typeof cause?.message === 'string' ? cause.message : String(error), stack: typeof cause?.stack === 'string' ? cause.stack : '', context: `${req.method} ${req.path.replace(/\/[a-zA-Z0-9_-]{12,}/g, '/:id')}` });
    return sendApiError(res, 500, 'Une erreur inattendue est survenue.');
  });

  // Bookings made before short references existed get theirs once, oldest first (then nothing is left to do).
  void assignMissingBookingReferences(adminDb).then(count => { if (count) console.log(`Short references given to ${count} booking(s).`); })
    .catch(error => console.error('Booking references backfill failed', error));
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  // Database sweeps: always on in production, paused while developing to save reads (services/backgroundTasks.ts).
  if (backgroundTasksEnabled()) {
    // Run a catch-up sweep at startup and hourly. The authenticated history read
    // also triggers the same idempotent sweep so downtime never loses a rating.
    void reconcileStripe();
    // Webhooks carry payments as they happen; this rebuild is a safety net for lost events.
    const connectSweep = setInterval(() => void reconcileStripe(), 30 * 60_000);
    connectSweep.unref();
    // Arrival report reminders (Paul, 11 Dec): e-mail and Haven message to the tenant, 3 h after arrival then at 21:00.
    const remindMissingCheckins = async () => {
      const now = new Date();
      const days = [-1, 0, 1].map(offset => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10));
      const snapshot = await adminDb.collection('bookings').where('startDate', 'in', days).get();
      for (const doc of snapshot.docs) {
        const kind = checkinReminderDue(doc.data() as Booking, now);
        if (!kind) continue;
        const field = kind === 'FIRST' ? 'first' : 'last';
        const at = now.toISOString();
        // Claimed in a transaction: a reminder is sent once, even with two servers.
        const claimed = await adminDb.runTransaction(async transaction => {
          const fresh = await transaction.get(doc.ref);
          if (!fresh.exists || checkinReminderDue(fresh.data() as Booking, now) !== kind) return false;
          transaction.update(doc.ref, { [`checkinReminders.${field}`]: at });
          return true;
        });
        if (!claimed) continue;
        const booking = { ...doc.data(), id: doc.id } as Booking;
        const tenant = (await adminDb.collection('users').doc(booking.tenantId).get()).data();
        const { subject, text } = checkinReminderMessage(kind, booking, String(tenant?.firstName || ''));
        await adminDb.collection('reservation_mail_outbox').doc(`checkin-${doc.id}-${field}`).create({ kind: 'MEMBER_NOTICE', userId: booking.tenantId, subject, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
        const message = havenThreadMessage({ id: `m-checkin-${doc.id}-${field}`, memberId: booking.tenantId, fromHaven: true, content: text, authorId: 'HAVEN', authorName: 'Rappel automatique', at });
        await adminDb.collection('messages').doc(message.id).set(message);
      }
    };
    // Access instructions not filled in before an arrival (16 December 2026): owner reminders, then a team alert.
    const remindMissingAccess = async () => {
      const now = new Date();
      const from = now.toISOString().slice(0, 10), to = new Date(now.getTime() + 8 * 86_400_000).toISOString().slice(0, 10);
      const snapshot = await adminDb.collection('bookings').where('startDate', '>=', from).where('startDate', '<=', `${to}\uf8ff`).get();
      const instructionsOf = new Map<string, boolean>();
      for (const doc of snapshot.docs) {
        const booking = { ...doc.data(), id: doc.id } as Booking;
        if (booking.status !== 'CONFIRMED' || booking.paymentStatus !== 'PAID') continue;
        if (!instructionsOf.has(booking.listingId)) {
          const access = (await adminDb.collection('listing_access').doc(booking.listingId).get()).data();
          instructionsOf.set(booking.listingId, typeof access?.instructions === 'string' && access.instructions.trim().length > 0);
        }
        const kind = accessReminderDue(booking, instructionsOf.get(booking.listingId)!, now);
        if (!kind) continue;
        const field = ACCESS_REMINDER_FIELDS[kind];
        const at = now.toISOString();
        // Claimed in a transaction: each step happens once, even with two servers.
        const claimed = await adminDb.runTransaction(async transaction => {
          const fresh = await transaction.get(doc.ref);
          if (!fresh.exists || accessReminderDue({ ...fresh.data(), id: doc.id } as Booking, instructionsOf.get(booking.listingId)!, now) !== kind) return false;
          transaction.update(doc.ref, { [`accessReminders.${field}`]: at });
          return true;
        });
        if (!claimed) continue;
        if (kind === 'TEAM') {
          await support.openAlert({ id: `ACCESS_MISSING_${doc.id}`, title: `Consignes d’accès manquantes : ${booking.listingTitle || 'logement'}`, bookingId: doc.id, listingId: booking.listingId,
            detail: `Le locataire arrive le ${booking.startDate.slice(0, 10)} et le propriétaire n’a toujours pas renseigné ses consignes d’accès (rappels envoyés à 7 et 4 jours quand la réservation le permettait). Le locataire a reçu un message l’invitant à contacter le propriétaire. Appelez le propriétaire pour organiser la remise des clés.` });
          continue;
        }
        const owner = (await adminDb.collection('users').doc(booking.ownerId).get()).data();
        const { subject, text } = accessReminderMessage(kind, booking, String(owner?.firstName || ''));
        await adminDb.collection('reservation_mail_outbox').doc(`access-${doc.id}-${field}`).create({ kind: 'MEMBER_NOTICE', userId: booking.ownerId, subject, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
        const message = havenThreadMessage({ id: `m-access-${doc.id}-${field}`, memberId: booking.ownerId, fromHaven: true, content: text, authorId: 'HAVEN', authorName: 'Rappel automatique', at });
        await adminDb.collection('messages').doc(message.id).set(message);
      }
    };
    void remindMissingAccess().catch(error => console.error('Access instruction reminders failed', error));
    const accessReminderSweep = setInterval(() => void remindMissingAccess().catch(error => console.error('Access instruction reminders failed', error)), 30 * 60_000);
    accessReminderSweep.unref?.();
    void remindMissingCheckins().catch(error => console.error('Arrival report reminders failed', error));
    const checkinReminderSweep = setInterval(() => void remindMissingCheckins().catch(error => console.error('Arrival report reminders failed', error)), 5 * 60_000);
    checkinReminderSweep.unref();
    // Every sweep also runs once at startup, so the back office never shows a task « en retard » after a restart.
    void systemHealth.track('OWNER_TRANSFERS', () => ownerConnect.releaseArrivedBookings());
    const arrivalSweep = setInterval(() => void systemHealth.track('OWNER_TRANSFERS', () => ownerConnect.releaseArrivedBookings()), 2 * 60_000);
    arrivalSweep.unref();
    void queueTeamReportMails().then(() => deliverReservationMail());
    const reservationMailSweep = setInterval(() => void deliverReservationMail(), 30_000);
    reservationMailSweep.unref();
    // New reports are announced to the team within two minutes.
    const teamAlertSweep = setInterval(() => void queueTeamReportMails().then(() => deliverReservationMail()), 2 * 60_000);
    teamAlertSweep.unref();
    void systemHealth.track('INSTALLMENTS', () => recurringSeries.sweep());
    // Installments are due by the day: every five minutes is plenty.
    const installmentSweep = setInterval(() => void systemHealth.track('INSTALLMENTS', () => recurringSeries.sweep()), 5 * 60_000);
    installmentSweep.unref();
    // Arrivals missed by the immediate handling (restart, network): sponsor rewards and introducer earnings, hourly.
    const sponsorshipSweep = setInterval(() => void sponsorship.sweepArrivals().catch(error => console.error('Sponsorship sweep failed', error)), 60 * 60_000);
    sponsorshipSweep.unref();
    void expireBookings();
    const bookingSweep = setInterval(() => void expireBookings(), 60_000);
    // Support (lot 5): files kept in step with their sources, missed targets sent up, fraud signals scanned.
    void systemHealth.track('SUPPORT', async () => { await support.sweep(); await flatshare.liftExpired(); });
    const supportSweep = setInterval(() => void systemHealth.track('SUPPORT', async () => { await support.sweep(); await flatshare.liftExpired(); }), 5 * 60_000);
    supportSweep.unref?.();
    bookingSweep.unref();
    void finalizeExpiredStayReviews().catch(() => undefined);
    void remindOwnerTaxRequests().catch(() => undefined);
    const taxReminderSweep = setInterval(() => void remindOwnerTaxRequests().catch(() => undefined), 60 * 60 * 1000);
    taxReminderSweep.unref();
    // Lot 7: retention periods, only once a Principal administrator has switched them on.
    // Lot 8: alerts to the team (hourly and daily), waiting list, reminders of unfinished bookings.
    const hourlyGrowth = setInterval(() => void (async () => { await operations.runAlerts('HOURLY'); await growth.notifyWaitlist(); await growth.remindAbandoned(); })().catch(error => console.error('Hourly growth tasks failed', error)), 3600_000);
    hourlyGrowth.unref?.();
    // Daily tasks: checked every hour and run when the last daily run is more than 23 hours old. A plain 24-hour timer
    // restarted with every deployment and could never fire on a site updated more than once a day.
    const runDailyIfDue = async () => {
      const marker = adminDb.collection('automation_state').doc('daily');
      const lastAt = Date.parse(String((await marker.get()).data()?.lastRunAt || '')) || 0;
      if (Date.now() - lastAt < 23 * 3600_000) return;
      await marker.set({ lastRunAt: new Date().toISOString() }, { merge: true });
      await operations.runAlerts('DAILY').catch(error => console.error('Daily alerts failed', error));
      await compliance.applyRetention().catch(error => console.error('Retention sweep failed', error));
    };
    void runDailyIfDue().catch(error => console.error('Daily tasks failed', error));
    const dailyAlerts = setInterval(() => void runDailyIfDue().catch(error => console.error('Daily tasks failed', error)), 3600_000);
    dailyAlerts.unref?.();
    const reviewSweep = setInterval(() => void finalizeExpiredStayReviews().catch(() => undefined), 60 * 60 * 1000);
    reviewSweep.unref();
  } else {
    console.log('Tâches automatiques en pause (développement). Lancez « npm run dev:jobs » pour les activer.');
  }
  const analyticsSweep = setInterval(() => void analytics.flush().catch(() => console.error('Audience totals will be written on the next run.')), 60_000);
  analyticsSweep.unref();
  const analyticsPurge = setInterval(() => void analytics.purgeOld().catch(() => undefined), 24 * 3600_000);
  analyticsPurge.unref();
  // Totals of the last minute are written before the server stops (deployments).
  process.once('SIGTERM', () => { void analytics.flush().finally(() => process.exit(0)); });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    console.log("Initializing Vite middleware...");
    try {
      // Loaded only while developing: the production image installs no development tools.
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { 
          middlewareMode: true,
          fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.stripe-local/**'] },
          hmr: false, // Disable HMR as per guidelines
        },
        appType: "spa",
      });
      // Same as production: an unknown /api address is a 404, never the site's page.
      app.all('/api/*all', (_req, res) => sendApiError(res, 404, 'Adresse inconnue.'));
      app.use(vite.middlewares);
      console.log("Vite middleware initialized successfully.");
    } catch (e) {
      console.error("Failed to initialize Vite middleware:", e);
    }
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // File names under /assets change with their content: browsers may keep them a year.
    app.use('/assets', express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '1y', index: false }));
    // Everything else (index.html, images of public/) is checked again so a release shows at once.
    app.use(express.static(distPath, { index: false, setHeaders: res => res.setHeader('Cache-Control', 'no-cache') }));
    app.all('/api/*all', (_req, res) => sendApiError(res, 404, 'Adresse inconnue.'));
    app.get('*all', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(distPath, 'index.html'));
    });
  }
}

// A brief network loss (Wi-Fi switch, sleep) makes background Firestore/Stripe calls fail.
// Every sweep retries on its next run, so log the failure instead of stopping the whole server.
// The log is capped too: when Firestore is unreachable, thousands of identical lines would hide everything else.
const backgroundFailureLog = createRateGuard(20, 60_000);
process.on('unhandledRejection', reason => {
  const error = reason as { code?: unknown; message?: unknown; stack?: unknown } | undefined;
  if (backgroundFailureLog.allow()) {
    const hidden = backgroundFailureLog.takeSkipped();
    console.error('Background task failed; it will be retried.', error?.code ?? '', typeof error?.message === 'string' ? error.message.slice(0, 200) : '', hidden ? `(${hidden} similar failures not shown)` : '');
  }
  // Network losses are filtered out by the tracker; anything else is shown in the back office.
  void errorTracking.record({ source: 'SERVER', message: typeof error?.message === 'string' ? error.message : String(reason), stack: typeof error?.stack === 'string' ? error.stack : '', context: 'Tâche de fond' });
});

startServer().catch(err => {
  console.error("Failed to start server:", err);
});
