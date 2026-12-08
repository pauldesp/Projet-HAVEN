import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import type { BookingContract } from './compliance';

const logoPath = fileURLToPath(new URL('../public/logo.png', import.meta.url));
const C = { navy: '#0B245B', wine: '#9A073C', stone: '#64748B', cream: '#F8F6F3', line: '#E6E8EB' };

/**
 * Lot 7: the contract of a booking on a durable medium. Rendered from the snapshot frozen when the stay was paid,
 * so the same file comes out every time, whatever changes on the site afterwards.
 */
export async function bookingContractPdf(contract: BookingContract): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true, info: { Title: `Récapitulatif contractuel - réservation ${contract.reference || contract.bookingId}`, Author: 'Haven' } });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => { doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });
  const width = doc.page.width - 84;
  const money = (amount: number) => `${amount.toFixed(2).replace('.', ',')} €`;
  const date = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
  const ensure = (needed: number) => { if (doc.y + needed > doc.page.height - 70) doc.addPage(); };
  const heading = (value: string) => { ensure(60); doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10).fillColor(C.wine).text(value.toUpperCase(), { width }); doc.moveDown(0.3); };
  const para = (value: string, size = 10, color = C.navy) => { ensure(30); doc.font('Helvetica').fontSize(size).fillColor(color).text(value, { width, lineGap: 3 }); };
  const row = (label: string, value: string, bold = false) => { ensure(20); const top = doc.y; doc.font('Helvetica').fontSize(10).fillColor(C.stone).text(label, 42, top, { width: width * 0.6 }); doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(C.navy).text(value, 42 + width * 0.6, top, { width: width * 0.4, align: 'right' }); doc.moveDown(0.2); };

  doc.rect(0, 0, doc.page.width, 92).fill(C.cream);
  doc.image(logoPath, 42, 24, { width: 120 });
  doc.font('Helvetica').fontSize(9).fillColor(C.stone).text(`Figé le ${date(contract.frozenAt)} · réf. ${contract.reference || contract.bookingId}`, 300, 40, { width: doc.page.width - 342, align: 'right' });
  doc.y = 112;
  doc.font('Helvetica-Bold').fontSize(22).fillColor(C.navy).text('Récapitulatif contractuel de la réservation', 42, doc.y, { width });
  if (contract.isTest) para('TEST — réservation de simulation, sans valeur contractuelle.', 10, C.wine);
  para('Ce document reprend les conditions acceptées au moment du paiement. Il ne change plus ensuite.', 9, C.stone);

  heading('Les parties');
  row('Locataire', `${contract.tenant.name}${contract.tenant.email ? ` · ${contract.tenant.email}` : ''}`);
  if (contract.occupant) row('Occupant', `${contract.occupant.name}${contract.occupant.minor ? ' (mineur, autorisation parentale fournie)' : ''}`);
  row('Propriétaire', `${contract.owner.name} · ${contract.owner.status}`);
  row('Plateforme', 'Haven');

  heading('Le logement et le séjour');
  row('Logement', `${contract.home.title} · ${contract.home.room}`);
  if (contract.home.address) row('Adresse', contract.home.address);
  row('Arrivée', `${date(contract.stay.startDate)} à partir de ${contract.stay.checkInTime}`);
  row('Départ', `${date(contract.stay.endDate)} avant ${contract.stay.checkOutTime}`);
  row('Durée', `${contract.stay.nights} nuit${contract.stay.nights > 1 ? 's' : ''}`);
  if (contract.price.series) row('Série', contract.price.series);

  heading('Le prix');
  row('Hébergement (pour le propriétaire)', money(contract.price.lodging));
  row('Ménage (pour le propriétaire)', money(contract.price.cleaning));
  row('Frais de service Haven', money(contract.price.serviceFee));
  row('Total', money(contract.price.total), true);

  heading('Annulation');
  for (const item of contract.cancellation) para(`• ${item}`);
  heading('Caution');
  para(contract.deposit);
  heading('Ménage');
  para(contract.cleaning);
  if (contract.residence) { heading('Déclaration de résidence principale'); para(contract.residence); }

  heading('Documents acceptés (version en vigueur au paiement)');
  for (const item of contract.documents) para(`• ${item.title} — version du ${date(item.version)} (empreinte ${item.contentHash.slice(0, 12)})`, 9);
  if (!contract.documents.length) para('Les documents de référence n’étaient pas encore publiés.', 9, C.stone);

  const pages = doc.bufferedPageRange();
  for (let index = 0; index < pages.count; index++) {
    doc.switchToPage(index);
    doc.font('Helvetica').fontSize(8).fillColor(C.stone).text(`Haven · réservation ${contract.reference || contract.bookingId} · page ${index + 1}/${pages.count}`, 42, doc.page.height - 40, { width, align: 'center', lineBreak: false });
  }
  doc.end();
  return result;
}
