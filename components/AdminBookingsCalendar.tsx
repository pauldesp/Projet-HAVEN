import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Booking, Listing, User } from '../types';
import { localDateKey } from '../services/stay';

/**
 * Lot 3: global calendar, one line per room, four weeks at a time. Stays held (paid, or reserved in a series),
 * stays offered by Haven waiting for payment, and dates blocked by the owner. A stay opens its file.
 */
const DAYS = 28;
const DAY = 86_400_000;
const keyOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const timeOf = (key: string) => Date.parse(`${key.slice(0, 10)}T00:00:00Z`);
const monday = (key: string) => { const time = timeOf(key); const weekday = (new Date(time).getUTCDay() + 6) % 7; return keyOf(time - weekday * DAY); };

const tone = (booking: Booking) => booking.noShow ? 'bg-gray-300 text-gray-700'
  : booking.status === 'APPROVED' ? 'border border-dashed border-haven-navy bg-white text-haven-navy'
  : booking.status === 'PENDING' ? 'bg-amber-200 text-amber-900'
  : booking.status === 'COMPLETED' ? 'bg-gray-200 text-gray-700'
  : 'bg-haven-navy text-white';

export function AdminBookingsCalendar({ bookings, listings, users, listingFilter, onOpen }: { bookings: Booking[]; listings: Listing[]; users: User[]; listingFilter: string; onOpen: (bookingId: string) => void }) {
  const [start, setStart] = useState(() => monday(localDateKey(new Date())));
  const today = localDateKey(new Date());
  const days = useMemo(() => Array.from({ length: DAYS }, (_, index) => keyOf(timeOf(start) + index * DAY)), [start]);
  const end = days[DAYS - 1];
  const names = useMemo(() => new Map(users.map(user => [user.id, `${user.firstName} ${user.lastName?.slice(0, 1) || ''}.`.trim()])), [users]);
  const shownListings = useMemo(() => listings.filter(listing => (!listingFilter || listing.id === listingFilter) && listing.status !== 'DRAFT').sort((a, b) => a.title.localeCompare(b.title, 'fr')), [listings, listingFilter]);
  const stays = useMemo(() => bookings.filter(booking => booking.status !== 'CANCELLED' && (booking.status !== 'PENDING' || booking.seriesScheduled) && booking.startDate <= end && booking.endDate > start), [bookings, start, end]);
  const shift = (weeks: number) => setStart(keyOf(timeOf(start) + weeks * 7 * DAY));
  const column = (key: string) => Math.round((timeOf(key) - timeOf(start)) / DAY);
  const grid = { gridTemplateColumns: `var(--calendar-room, 11rem) repeat(${DAYS}, minmax(1.75rem, 1fr))` };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Semaines précédentes" onClick={() => shift(-4)} className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200"><ChevronLeft size={16} /></button>
        <button type="button" onClick={() => setStart(monday(today))} className="h-11 whitespace-nowrap rounded-xl border border-gray-200 px-3 text-sm font-semibold">Aujourd’hui</button>
        <button type="button" aria-label="Semaines suivantes" onClick={() => shift(4)} className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200"><ChevronRight size={16} /></button>
        <p className="basis-full text-sm font-semibold text-haven-ink sm:basis-auto">{new Date(`${start}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })} – {new Date(`${end}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
      </div>
      <ul className="flex flex-wrap gap-3 text-xs text-gray-600">
        <li className="flex items-center gap-1"><span className="h-3 w-5 rounded bg-haven-navy" />Payé</li>
        <li className="flex items-center gap-1"><span className="h-3 w-5 rounded bg-amber-200" />Série, prélèvement à venir</li>
        <li className="flex items-center gap-1"><span className="h-3 w-5 rounded border border-dashed border-haven-navy" />Proposé, à régler</li>
        <li className="flex items-center gap-1"><span className="h-3 w-5 rounded bg-[repeating-linear-gradient(45deg,#e5e7eb_0,#e5e7eb_3px,#fff_3px,#fff_6px)]" />Dates bloquées</li>
      </ul>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
      {/* Phone: a narrow room column that stays in place while the days scroll. */}
      <div className="min-w-[60rem] [--calendar-room:6.5rem] sm:[--calendar-room:11rem]">
        <div className="sticky top-0 z-10 grid border-b border-gray-100 bg-gray-50 text-[11px] text-gray-500" style={grid}>
          <div className="sticky left-0 z-[3] bg-gray-50 p-2 font-bold uppercase tracking-wide">Chambre</div>
          {days.map(key => { const date = new Date(`${key}T12:00:00Z`); return <div key={key} className={`border-l border-gray-100 py-1 text-center ${key === today ? 'bg-haven-red/10 font-bold text-haven-red' : date.getUTCDay() === 0 || date.getUTCDay() === 6 ? 'bg-gray-100/60' : ''}`}>
            <span className="block">{date.toLocaleDateString('fr-FR', { weekday: 'narrow', timeZone: 'UTC' })}</span><span className="block">{date.getUTCDate()}</span>
          </div>; })}
        </div>
        {shownListings.map(listing => <div key={listing.id}>
          <p className="border-b border-gray-100 bg-gray-50/60 px-2 py-1.5 text-xs font-bold text-haven-ink"><span className="sticky left-2">{listing.title}</span></p>
          {listing.rooms.map(room => {
            const blocked = new Set([...(room.blockedDates || []), ...(listing.blockedDates || [])]);
            const roomStays = stays.filter(booking => booking.listingId === listing.id && booking.roomId === room.id);
            return <div key={room.id} className="relative grid min-h-10 border-b border-gray-100" style={grid}>
              <div className="sticky left-0 z-[2] truncate bg-white p-2 text-xs text-gray-600 shadow-[1px_0_0_#f1f2f4]" style={{ gridRow: 1, gridColumn: 1 }} title={room.name}>{room.name}</div>
              {days.map((key, index) => <div key={key} aria-hidden="true" className={`border-l border-gray-100 ${blocked.has(key) ? 'bg-[repeating-linear-gradient(45deg,#e5e7eb_0,#e5e7eb_3px,#fff_3px,#fff_6px)]' : ''}`} style={{ gridRow: 1, gridColumn: index + 2 }} />)}
              {roomStays.map(booking => {
                const from = Math.max(0, column(booking.startDate)), to = Math.min(DAYS, column(booking.endDate));
                if (to <= from) return null;
                return <button key={booking.id} type="button" onClick={() => onOpen(booking.id)}
                  title={`${names.get(booking.tenantId) || 'Locataire'} · ${booking.startDate} → ${booking.endDate}`}
                  className={`z-[1] my-1.5 truncate rounded-md px-1.5 text-left text-[11px] font-semibold ${tone(booking)}`} style={{ gridRow: 1, gridColumn: `${from + 2} / ${to + 2}` }}>
                  {names.get(booking.tenantId) || 'Locataire'}{booking.seriesId ? ` · S${(booking.seriesIndex ?? 0) + 1}` : ''}
                </button>;
              })}
            </div>;
          })}
        </div>)}
        {!shownListings.length && <p className="p-6 text-center text-sm text-gray-500">Aucun logement à afficher.</p>}
      </div>
    </div>
    <p className="text-xs text-gray-500">Un séjour s’étend de son arrivée à la veille de son départ (nuits occupées). Cliquez pour ouvrir son dossier.</p>
  </div>;
}
