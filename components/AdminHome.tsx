import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle, Users, Flag, Mail, AlertTriangle, Download, Newspaper, AlertCircle } from 'lucide-react';
import type { Booking, Listing, User } from '../types';
import { collectedTrend, dailyCollected, recentBookings, waitingSummary } from '../services/adminHome';

type Section = 'LISTINGS' | 'USERS' | 'REPORTS' | 'CONTACTS' | 'INCIDENTS' | 'FINANCES' | 'ARTICLES' | 'MONITORING' | 'BOOKINGS';

const euros = (amount: number) => amount.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: amount % 1 ? 2 : 0 });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const STATUS: Record<Booking['status'], { label: string; tone: string }> = {
  PENDING: { label: 'En attente', tone: 'bg-amber-50 text-amber-700' },
  APPROVED: { label: 'À payer', tone: 'bg-amber-50 text-amber-700' },
  CONFIRMED: { label: 'Confirmée', tone: 'bg-green-50 text-green-700' },
  COMPLETED: { label: 'Terminée', tone: 'bg-gray-100 text-gray-600' },
  CANCELLED: { label: 'Annulée', tone: 'bg-red-50 text-haven-red' },
};

/**
 * Back office home: what is waiting today, shortcuts to the usual tasks, money collected over 30 days and the
 * latest bookings. Everything comes from data the back office already loads; each tile opens its section.
 */
export function AdminHome({ firstName, counts, bookings, listings, users, onOpen, tasks, taskCount = 0 }: {
  firstName?: string;
  /** Tasks of « À traiter maintenant » that the counts below do not cover (tax data, payouts…). */
  taskCount?: number;
  /** "À traiter maintenant" (lot 2), shown right under the greeting. */
  tasks?: ReactNode;
  counts: { listings: number; users: number; reports: number; contacts: number };
  bookings: Booking[]; listings: Listing[]; users: User[];
  onOpen: (section: Section) => void;
}) {
  const now = Date.now();
  const days = dailyCollected(bookings, now);
  const trend = collectedTrend(bookings, now);
  const peak = Math.max(...days.map(day => day.amount), 1);
  const change = trend.previous > 0 ? Math.round(((trend.current - trend.previous) / trend.previous) * 100) : null;
  const names = new Map(users.map(user => [user.id, [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Membre']));
  const titles = new Map(listings.map(listing => [listing.id, listing.title]));
  const hour = new Date().getHours();

  const tiles: { section: Section; label: string; detail: string; icon: typeof CheckCircle; count?: number }[] = [
    { section: 'LISTINGS', label: 'Examiner les annonces', detail: 'Annonces transmises par les propriétaires', icon: CheckCircle, count: counts.listings },
    { section: 'USERS', label: 'Valider les comptes', detail: 'Identités et justificatifs à contrôler', icon: Users, count: counts.users },
    { section: 'REPORTS', label: 'Traiter les signalements', detail: 'Signalements nouveaux', icon: Flag, count: counts.reports },
    { section: 'CONTACTS', label: 'Répondre aux contacts', detail: 'Demandes de partenaires et visiteurs', icon: Mail, count: counts.contacts },
    { section: 'INCIDENTS', label: 'Suivre les incidents', detail: 'Incidents de séjour ouverts', icon: AlertTriangle },
    { section: 'FINANCES', label: 'Exporter la comptabilité', detail: 'Export CSV du mois, versements, remboursements', icon: Download },
    { section: 'ARTICLES', label: 'Rédiger un article', detail: 'Pages publiées pour le référencement', icon: Newspaper },
    { section: 'MONITORING', label: 'Surveiller le site', detail: 'Tâches, mails et erreurs de l’application', icon: AlertCircle },
  ];

  return <div className="space-y-6">
    <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-haven-stone">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2 className="mt-2 font-heading text-3xl font-normal text-haven-ink sm:text-4xl">{hour < 18 ? 'Bonjour' : 'Bonsoir'}{firstName ? `, ${firstName}` : ''}</h2>
      <p className="mt-2 text-haven-stone">{waitingSummary([
        { count: counts.listings, one: 'annonce à examiner', many: 'annonces à examiner' },
        { count: counts.users, one: 'compte à valider', many: 'comptes à valider' },
        { count: counts.reports, one: 'signalement à traiter', many: 'signalements à traiter' },
        { count: counts.contacts, one: 'contact en attente', many: 'contacts en attente' },
        { count: Math.max(0, taskCount - counts.listings - counts.users - counts.reports - counts.contacts), one: 'tâche à traiter ci-dessous', many: 'tâches à traiter ci-dessous' },
      ])}</p>
    </section>

    {/* What waits comes first (on a phone, before the shortcuts). */}
    {tasks}

    <section className="rounded-3xl border border-gray-100 bg-white p-4 shadow-card sm:p-6">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {tiles.map(({ section, label, detail, icon: Icon, count }) => <button key={section} type="button" onClick={() => onOpen(section)}
          className="group flex flex-col items-start gap-2 rounded-2xl border border-gray-100 bg-haven-sand/60 p-3 text-left sm:flex-row sm:gap-3 sm:p-4 transition-colors hover:border-gray-200 hover:bg-haven-sand">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-haven-red sm:h-10 sm:w-10"><Icon size={18} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold leading-snug text-haven-ink sm:text-base">{label}{count ? <span className="rounded-full bg-haven-red px-2 py-0.5 text-[11px] font-bold text-white">{count}</span> : null}</span>
            <span className="mt-0.5 hidden text-xs leading-snug text-haven-stone sm:block">{detail}</span>
          </span>
        </button>)}
      </div>
    </section>

    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-haven-stone">Encaissé · 30 derniers jours</p>
            <p className="mt-1 font-heading text-4xl text-haven-ink">{euros(trend.current)}</p>
            <p className="mt-1 text-sm text-haven-stone">{change === null ? 'Rien à comparer sur les 30 jours précédents' : `${change >= 0 ? '+' : ''}${change} % par rapport aux 30 jours précédents (${euros(trend.previous)})`}</p>
          </div>
          <button type="button" onClick={() => onOpen('FINANCES')} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gray-200 px-4 text-sm font-semibold text-haven-ink hover:bg-haven-sand">Finances <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <div className="mt-6 flex h-44 items-end gap-1" role="img" aria-label={`Montants encaissés par jour sur 30 jours, ${euros(trend.current)} au total`}>
          {days.map(day => <div key={day.day} className="group relative flex h-full flex-1 items-end">
            <div className={`w-full rounded-t ${day.amount ? 'bg-haven-navy' : 'bg-gray-100'}`} style={{ height: `${day.amount ? Math.max(6, (day.amount / peak) * 100) : 3}%` }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-haven-ink px-2 py-1 text-[11px] text-white group-hover:block">{shortDate(day.day)} · {euros(day.amount)}</span>
          </div>)}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-haven-stone"><span>{shortDate(days[0].day)}</span><span>Aujourd’hui</span></div>
        <p className="mt-4 text-xs text-haven-stone">Séjours payés, par jour de paiement, annulations exclues. Les paiements de test sont inclus tant que le site n’est pas en ligne.</p>
      </section>

      <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-haven-ink">Dernières réservations</h3>
          <button type="button" onClick={() => onOpen('BOOKINGS')} className="text-sm font-semibold text-haven-stone hover:text-haven-ink">Tout voir</button>
        </div>
        <ul className="mt-4 divide-y divide-gray-100">
          {recentBookings(bookings).map(booking => <li key={booking.id} className="py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold text-haven-ink"><span className="block truncate">{names.get(booking.tenantId) || 'Locataire'}</span>
                <span className="block truncate text-xs font-normal text-haven-stone">{booking.listingTitle || titles.get(booking.listingId) || 'Logement'}{booking.roomName ? ` · ${booking.roomName}` : ''}</span></p>
              <span className="shrink-0 text-sm font-semibold text-haven-ink">{euros(Number(booking.totalPrice) || 0)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-3 text-xs text-haven-stone">
              <span>{shortDate(booking.paidAt || booking.createdAt)}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS[booking.status]?.tone || 'bg-gray-100 text-gray-600'}`}>{STATUS[booking.status]?.label || booking.status}</span>
            </div>
          </li>)}
          {!bookings.length && <li className="py-6 text-center text-sm text-haven-stone">Aucune réservation pour le moment.</li>}
        </ul>
      </section>
    </div>
  </div>;
}
