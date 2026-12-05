import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import type { PeriodStats } from '../services/growth';
import type { Booking, Listing } from '../types';
import { countNights } from '../services/stay';
import { ExportButton } from './AdminListKit';

/**
 * Lot 8: figures for a chosen period (week, month, year or free dates): Haven's fees, lodging collected, occupancy
 * and revenue per available room-night (RevPAR) by home and by city, loyalty and the average size of series.
 */
const iso = (date: Date) => date.toISOString().slice(0, 10);
function preset(kind: 'WEEK' | 'MONTH' | 'YEAR') {
  const now = new Date();
  if (kind === 'WEEK') { const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * 86_400_000); return { from: iso(monday), to: iso(new Date(monday.getTime() + 7 * 86_400_000)) }; }
  if (kind === 'MONTH') return { from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), to: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))) };
  return { from: `${now.getUTCFullYear()}-01-01`, to: `${now.getUTCFullYear() + 1}-01-01` };
}

export function AdminPeriodStats({ bookings, listings, includeTests }: { bookings: Booking[]; listings: Listing[]; includeTests: boolean }) {
  const [period, setPeriod] = useState(() => preset('MONTH'));
  const [stats, setStats] = useState<PeriodStats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setStats(null); setError('');
    void authenticatedFetch(`/api/admin/operations/stats?from=${period.from}&to=${period.to}${includeTests ? '' : '&tests=0'}`).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); setStats(data); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Statistiques indisponibles.'));
  }, [period.from, period.to, includeTests]);
  const euros = (cents: number) => formatEuros(cents / 100);
  // Figures of the stays arriving in the period, from the bookings the back office already has (same switch for test data).
  const inScope = bookings.filter(booking => (includeTests || !(booking.paymentIsTest || booking.paymentProvider === 'SIMULATION')) && booking.paymentStatus === 'PAID' && booking.startDate >= period.from && booking.startDate < period.to);
  const kept = inScope.filter(booking => booking.status !== 'CANCELLED');
  const nights = kept.map(booking => countNights(booking.startDate, booking.endDate));
  const cityOf = (booking: Booking) => listings.find(listing => listing.id === booking.listingId)?.city || 'Autre';
  const cityTotals = new Map<string, { stays: number; paid: number; fee: number }>();
  for (const booking of kept) { const row = cityTotals.get(cityOf(booking)) || { stays: 0, paid: 0, fee: 0 }; row.stays += 1; row.paid += booking.totalPrice; row.fee += booking.platformFee; cityTotals.set(cityOf(booking), row); }
  const extra = {
    online: listings.filter(listing => listing.status === 'APPROVED'),
    cancellation: inScope.length ? Math.round((inScope.length - kept.length) / inScope.length * 100) : 0,
    recurring: kept.length ? Math.round(kept.filter(booking => booking.seriesId).length / kept.length * 100) : 0,
    averageNights: nights.length ? Math.round(nights.reduce((sum, value) => sum + value, 0) / nights.length * 10) / 10 : 0,
  };
  return <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-xl font-bold text-haven-ink">Chiffres</h2>
      <div className="flex flex-wrap items-end gap-2">
        {(['WEEK', 'MONTH', 'YEAR'] as const).map(kind => <button key={kind} type="button" onClick={() => setPeriod(preset(kind))} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">{kind === 'WEEK' ? 'Semaine' : kind === 'MONTH' ? 'Mois' : 'Année'}</button>)}
        <label className="text-xs font-semibold text-haven-ink">Du<input type="date" value={period.from} onChange={event => setPeriod({ ...period, from: event.target.value })} className="ml-1 h-11 rounded-xl border border-gray-200 px-2" /></label>
        <label className="text-xs font-semibold text-haven-ink">au<input type="date" value={period.to} onChange={event => setPeriod({ ...period, to: event.target.value })} className="ml-1 h-11 rounded-xl border border-gray-200 px-2" /></label>
      </div>
    </div>
    {error && <p className="text-sm text-red-600">{error}</p>}
    {!stats && !error && <Loader2 size={16} className="animate-spin text-gray-400" />}
    {stats && <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Frais Haven', euros(stats.feeCents)], ['Hébergement encaissé', euros(stats.lodgingCents)], ['Occupation', `${stats.occupancy} %`], ['Revenu par chambre disponible', euros(stats.revparCents)],
          ['Nuits réservées', String(stats.nightsBooked)], ['Séjours', String(stats.stays)], ['Durée moyenne', extra.averageNights ? `${extra.averageNights} nuits` : '—'], ['Taux d’annulation', `${extra.cancellation} %`],
          ['Part des séjours récurrents', `${extra.recurring} %`], ['Séjours par série en moyenne', String(stats.averageSeriesStays || '—')], ['Locataires fidèles (2 séjours ou plus)', `${stats.loyalty} %`], ['Annonces en ligne', `${extra.online.length} (${extra.online.reduce((sum, listing) => sum + listing.rooms.length, 0)} chambres)`]].map(([label, value]) =>
          <div key={label} className="rounded-xl border border-gray-100 p-3"><dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 font-bold text-haven-ink">{value}</dd></div>)}
      </dl>
      <div className="flex justify-end"><ExportButton filename={`stats-${period.from}`} what="logements" header={['Logement', 'Ville', 'Nuits réservées', 'Nuits ouvertes', 'Occupation (%)', 'Hébergement (€)', 'Frais Haven (€)', 'Revenu par chambre disponible (€)']}
        rows={stats.byListing.map(row => [row.title, row.city, row.nightsBooked, row.nightsOpen, row.occupancy, (row.lodgingCents / 100).toFixed(2), (row.feeCents / 100).toFixed(2), (row.revparCents / 100).toFixed(2)])} /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <table className="w-full text-sm"><thead className="text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-2">Ville</th><th className="p-2">Séjours</th><th className="p-2">Encaissé</th><th className="p-2">Occupation</th><th className="p-2">Frais Haven</th></tr></thead>
          <tbody className="divide-y divide-gray-100">{stats.byCity.map(row => { const totals = cityTotals.get(row.city); return <tr key={row.city}><td className="p-2 font-semibold text-haven-ink">{row.city}</td><td className="p-2">{totals?.stays || 0}</td><td className="p-2">{formatEuros(totals?.paid || 0)}</td><td className="p-2">{row.occupancy} %</td><td className="p-2">{euros(row.feeCents)}</td></tr>; })}</tbody></table>
        <table className="w-full text-sm"><thead className="text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-2">Logement</th><th className="p-2">Occupation</th><th className="p-2">Rev./chambre</th></tr></thead>
          <tbody className="divide-y divide-gray-100">{stats.byListing.slice(0, 15).map(row => <tr key={row.listingId}><td className="p-2 font-semibold text-haven-ink">{row.title}</td><td className="p-2">{row.occupancy} %</td><td className="p-2">{euros(row.revparCents)}</td></tr>)}</tbody></table>
      </div>
      <p className="text-xs text-gray-500">Visites et conversion : onglet Audience. Séjours payés, comptés au prorata des nuits comprises dans la période (séjours, durée, annulations et villes : arrivées de la période). Revenu par chambre disponible = hébergement encaissé ÷ nuits-chambres ouvertes (hors dates bloquées).</p>
    </>}
  </section>;
}
