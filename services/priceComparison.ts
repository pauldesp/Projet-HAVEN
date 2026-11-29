/**
 * Price comparison on the home page (comparative advertising, Code de la consommation L122-1 to L122-7).
 * Every figure must come from a dated survey kept as proof (screenshots with address, dates and total price
 * including all mandatory fees). Update this object, and only this object, after each new survey.
 * A `null` field is left out of the notice: fill it in before going live.
 * Survey of 29 November 2026 for a stay in June 2027: proofs in `preuves-comparaison/` (kept out of Git).
 */
export const PRICE_COMPARISON = {
  /** Day the prices were read (YYYY-MM-DD). */
  surveyedOn: '2026-11-29' as string | null,
  stay: { city: 'La Rochelle', startDate: '2027-06-20', endDate: '2027-06-25', nights: 5, guests: 1 },
  // Cheapest rate in La Rochelle on Booking.com for 1 adult, taxes and fees included (non-refundable, Black Friday offer; 347 € without it).
  hotel: { priceEuros: 243, label: 'Appart’hôtel', example: 'appart’hôtel aux Minimes', establishment: 'Séjours & Affaires La Rochelle Les Minimes' as string | null, description: 'Studio de 21 m² avec kitchenette' },
  // Two examples chosen by Haven (not the cheapest offers): total price with taxes and fees for 1 traveller.
  airbnbStudio: { priceEuros: 359, label: 'studio entier', listing: 'T1 Bis Cosy & Chaleureux tout confort' },
  airbnbRoom: { priceEuros: 259, label: 'Chambre chez l’habitant', listing: 'Chambre Oléron (1)' },
  // Read on Haven for the same dates (test listing: replace with a real listing before going live). Null hides the figure and the badge.
  haven: { priceEuros: 193 as number | null, example: 'Coloc Jeanne-d’Arc' as string | null, description: 'Chambre privée en colocation' },
} as const;

/** The "cheapest" badge is shown only when Haven really is below every other offer of the survey. */
export function havenIsCheapest(data = PRICE_COMPARISON) {
  const haven = data.haven.priceEuros;
  return haven !== null && [data.hotel.priceEuros, data.airbnbStudio.priceEuros, data.airbnbRoom.priceEuros].every(price => haven < price);
}

const longDate = (value: string, withWeekday = false) => new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { ...(withWeekday ? { weekday: 'long' } : {}), day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The stay compared, as shown above the cards. */
export function comparisonStayLabel(data = PRICE_COMPARISON) {
  const { stay } = data;
  return `Séjour de ${stay.nights} nuits à ${stay.city} pour ${stay.guests} personne, du ${longDate(stay.startDate, true).replace(/ \d{4}$/, '')} au ${longDate(stay.endDate, true)}`;
}

/** "du 22 au 27 novembre 2026" (months repeated only when they differ). */
function stayDates(start: string, end: string) {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const from = sameMonth ? String(Number(start.slice(8, 10))) : longDate(start).replace(/ \d{4}$/, '');
  return `du ${from} au ${longDate(end)}`;
}

/** The notice under the cards, kept to the strict minimum: stay, survey date, scope of the prices, sources. */
export function comparisonNotice(data = PRICE_COMPARISON) {
  const { stay } = data;
  const hotel = (data.hotel.establishment || data.hotel.example).split(',')[0];
  const parts = [
    `${stay.nights} nuits à ${stay.city} ${stayDates(stay.startDate, stay.endDate)}, ${stay.guests} personne : prix totaux, frais inclus${data.surveyedOn ? `, relevés le ${longDate(data.surveyedOn)}` : ''}.`,
    `Hôtel : ${hotel}. Airbnb : exemples d’annonces, « ${data.airbnbStudio.listing} » et « ${data.airbnbRoom.listing} ».`,
    'Prix indicatifs. Haven n’est lié à aucune des offres comparées.',
  ];
  return parts.join(' ');
}
