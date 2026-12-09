/**
 * Plain French for the codes the back office records (team actions, statuses), so that anyone helping Paul can read
 * a member's history without knowing the technical names. A code that is not listed is never shown raw.
 */
const ACTIONS: Record<string, string> = {
  USER_APPROVED: 'Dossier validé', USER_REJECTED: 'Dossier refusé', USER_BANNED: 'Compte banni', USER_SUSPENDED: 'Compte suspendu', USER_PENDING: 'Dossier remis à examiner',
  USER_CORRECTION_REQUESTED: 'Correction demandée au membre', USER_SIGNED_OUT: 'Membre déconnecté de ses appareils',
  IDENTITY_DOCUMENT_VIEWED: 'Justificatif consulté',
  HAVEN_MESSAGE_WITHDRAWN: 'Message de l’équipe retiré',
  MEMBER_DATA_EXPORTED: 'Données personnelles exportées', MEMBER_ERASED: 'Compte effacé et anonymisé', MEMBER_PASSWORD_RESET_SENT: 'Lien de mot de passe envoyé',
  MEMBER_SANCTION_LIFTED: 'Sanction levée', MEMBER_SIGNED_OUT: 'Membre déconnecté de ses appareils',
  ADMIN_GRANTED: 'Accès administrateur donné', ADMIN_REVOKED: 'Accès administrateur retiré', ADMIN_ROLE_CHANGED: 'Rôle d’administrateur modifié',
  BOOKING_CANCELLED_BY_HAVEN: 'Séjour annulé par Haven', BOOKING_MOVED_BY_HAVEN: 'Séjour déplacé par Haven', BOOKING_REFUNDED_BY_HAVEN: 'Remboursement par Haven',
  BOOKING_CHANGE_INCOMPLETE: 'Modification de séjour inachevée', BOOKING_MOVE: 'Séjour déplacé', BOOKING_EXTEND: 'Séjour prolongé', BOOKING_SHORTEN: 'Séjour raccourci',
  BOOKING_RELOCATE: 'Locataire relogé', BOOKING_NO_SHOW: 'Non-présentation déclarée', BOOKING_CREATE: 'Réservation créée par Haven', BOOKING_PARTIAL_REFUND: 'Remboursement partiel',
  LISTING_APPROVED: 'Annonce validée', LISTING_APPROVED_AWAITING_PAYOUTS: 'Annonce validée, en attente des versements', LISTING_REJECTED: 'Annonce refusée',
  LISTING_SUSPENDED: 'Annonce suspendue', LISTING_RESTORED: 'Annonce remise en ligne', LISTING_ARCHIVED: 'Annonce archivée', LISTING_UNARCHIVED: 'Annonce désarchivée',
  LISTING_CORRECTIONS_REQUESTED: 'Corrections demandées sur l’annonce',
  REVIEW_HIDDEN: 'Avis masqué', REVIEW_RESTORED: 'Avis de nouveau visible',
  REPORT_NEW: 'Signalement rouvert', REPORT_IN_PROGRESS: 'Signalement pris en charge', REPORT_RESOLVED: 'Signalement résolu', REPORT_DISMISSED: 'Signalement classé',
  CONTACT_NEW: 'Contact rouvert', CONTACT_IN_PROGRESS: 'Contact pris en charge', CONTACT_RESOLVED: 'Contact traité',
  DAMAGE_CLAIM_OPENED: 'Demande de caution ouverte', DAMAGE_CLAIM_APPROVED: 'Caution prélevée', DAMAGE_CLAIM_REJECTED: 'Demande de caution refusée', DAMAGE_CLAIM_RETRIED: 'Prélèvement de caution relancé',
  PAYOUT_HELD: 'Versement bloqué', PAYOUT_RELEASED: 'Versement débloqué', PAYOUT_RETRIED: 'Versement relancé',
  INSTALLMENT_POSTPONED: 'Prélèvement reporté', INSTALLMENT_RETRIED: 'Prélèvement relancé',
  MAIL_RETRIED: 'E-mail renvoyé', INVOICES_ISSUED: 'Factures émises', INVOICING_SETTINGS: 'Réglages de facturation modifiés',
  BUSINESS_RULES_CHANGED: 'Règles commerciales modifiées', DAC7_STATEMENTS_SENT: 'Relevés DAC7 envoyés', RETENTION_ENABLED: 'Suppression automatique activée', RETENTION_DISABLED: 'Suppression automatique arrêtée',
  LEGAL_PUBLISHED: 'Document juridique publié', HELP_UPDATED: 'Page Aide modifiée', CITY_OPENED: 'Ville ouverte', CITY_CLOSED: 'Ville fermée', PROMO_CREATED: 'Code promo créé', PROMO_UPDATED: 'Code promo modifié',
};

/** "Dossier validé" for USER_APPROVED; a readable fallback for any code not listed. */
export function adminActionLabel(code: string): string {
  if (ACTIONS[code]) return ACTIONS[code];
  if (code.includes('_TEST_')) return 'Validation exceptionnelle de test';
  if (code.startsWith('SANCTION') || code.startsWith('MEMBER_SANCTION')) return 'Avertissement ou sanction';
  if (code.startsWith('BOOKING_')) return 'Séjour modifié par Haven';
  if (code.startsWith('LISTING_')) return 'Annonce modifiée par Haven';
  if (code.startsWith('USER_') || code.startsWith('MEMBER_')) return 'Compte modifié par Haven';
  return 'Action de l’équipe Haven';
}

const STATUSES: Record<string, string> = {
  NEW: 'nouveau', IN_PROGRESS: 'en cours', INVESTIGATING: 'en cours', RESOLVED: 'résolu', DISMISSED: 'classé', OPEN: 'ouvert', CLOSED: 'clos',
  PENDING: 'en attente', APPROVED: 'accepté', CONFIRMED: 'confirmé', COMPLETED: 'terminé', CANCELLED: 'annulé', REJECTED: 'refusé', PAID: 'payé', FAILED: 'échoué',
  WAITING_MEMBER: 'réponse du membre attendue', DRAFT: 'brouillon', ARCHIVED: 'archivé', ACTIVE: 'actif', SUBMITTED: 'déclarée', CHARGING: 'prélèvement en cours',
  CHARGED: 'prélevée', CHARGE_FAILED: 'prélèvement échoué', PROCESSING: 'en cours', REVERSED: 'annulé',
};
/** Status words in plain French (lower case, to be used inside a sentence). */
export const statusWord = (status?: string) => (status && STATUSES[status]) || 'statut inconnu';
