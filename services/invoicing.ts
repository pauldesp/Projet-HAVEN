/**
 * Lot 4: Haven's invoices (its service fee only) and credit notes. Numbering decided by Paul on 4 December 2026:
 * continuous, without gaps, per calendar year (HAV-2027-000001, AV-2027-000001); an issued document is never changed,
 * a correction is a credit note.
 *
 * VAT is NOT decided yet (to be validated with the accountant): while the regime is 'UNSET', nothing can be issued
 * and no number is consumed. Only previews exist, clearly marked as such.
 */
export type VatRegime = 'UNSET' | 'FRANCHISE' | 'VAT_20';
export type InvoiceKind = 'INVOICE' | 'CREDIT_NOTE';

export const VAT_REGIME_LABELS: Record<VatRegime, string> = {
  UNSET: 'À confirmer avec le comptable',
  FRANCHISE: 'Franchise en base (TVA non applicable)',
  VAT_20: 'TVA à 20 % comprise dans les frais',
};

export class InvoicingError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

export const canIssue = (regime: VatRegime) => regime === 'FRANCHISE' || regime === 'VAT_20';

export function invoiceNumber(kind: InvoiceKind, year: number, sequence: number) {
  if (!Number.isInteger(year) || year < 2026 || !Number.isInteger(sequence) || sequence < 1 || sequence > 999_999) throw new InvoicingError('Numéro de facture invalide.', 422);
  return `${kind === 'INVOICE' ? 'HAV' : 'AV'}-${year}-${String(sequence).padStart(6, '0')}`;
}

/** Amounts of a document from the fee actually paid (fees are charged all taxes included). */
export function invoiceAmounts(totalCents: number, regime: VatRegime) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new InvoicingError('Montant invalide.', 422);
  if (regime === 'UNSET') return { regime, netCents: null, vatCents: null, totalCents, mention: 'Régime de TVA à confirmer : aperçu sans valeur de facture.' };
  if (regime === 'FRANCHISE') return { regime, netCents: totalCents, vatCents: 0, totalCents, mention: 'TVA non applicable, art. 293 B du CGI.' };
  const netCents = Math.round(totalCents / 1.2);
  return { regime, netCents, vatCents: totalCents - netCents, totalCents, mention: 'TVA 20 % incluse.' };
}

export function assertCanIssue(regime: VatRegime) {
  if (!canIssue(regime)) throw new InvoicingError('Le régime de TVA n’est pas encore choisi : aucune facture ne peut être émise. Faites-le valider par le comptable, puis choisissez-le dans Finances › Factures.');
}
