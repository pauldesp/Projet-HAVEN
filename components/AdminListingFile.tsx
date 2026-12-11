import { AdminDayPicker } from './AdminDayPicker';
import { AdminFileShell, FileSection } from './AdminFileShell';
import { adminActionLabel, statusWord } from '../services/adminLabels';
import { ListingSuspendButton } from './AdminModeration';
import { openInViewer } from './AdminViewer';
import { AdminMessageMember } from './AdminMessageMember';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Archive, BarChart3, CalendarDays, Copy, History, Home, Images, Loader2, Star, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, Listing, User } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { localDateKey } from '../services/stay';
import { AdminBookingsCalendar } from './AdminBookingsCalendar';
import { askConfirm, askText } from './HavenDialogs';

/**
 * Lot 6: everything about one home in one place: owner, rooms and prices, calendar and blocked dates, stays,
 * money, occupancy, incidents, reviews, history, possible duplicates, who lives there on a date, and the photos
 * of the common areas at each arrival and departure. Corrections and archiving are decided here.
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const day = (value?: string) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
type FileData = {
  listing: Listing; owner: { id: string; name: string; email: string; phone: string; status: string } | null; stays: Booking[];
  money: { paidCents: number; ownerCents: number; feeCents: number; marginCents: number };
  occupancy: { past90: { bookedNights: number; openNights: number; rate: number }; next90: { bookedNights: number; openNights: number; rate: number } };
  reports: Record<string, any>[]; incidents: Record<string, any>[]; reviews: Record<string, any>[]; history: Record<string, any>[];
  duplicates: { id: string; title: string; city: string; status: string; reasons: string[] }[];
};
type CommonStay = { bookingId: string; roomName: string; startDate: string; endDate: string; arrival: { at: string | null; photos: string[]; comment: string }; departure: { at: string | null; kitchen: string[]; commons: string[]; bathroom: string[] } };

const Block = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => <FileSection icon={icon} title={title}>{children}</FileSection>;

export function AdminListingFile({ listingId, users, canWrite, onClose, onOpenBooking, onOpenMember, onReview, backLabel }: { backLabel?: string; listingId: string; users: User[]; canWrite: boolean; onClose: () => void; onOpenBooking: (id: string) => void; onOpenMember: (id: string) => void; onReview?: () => void }) {
  const [data, setData] = useState<FileData | null>(null);
  const [date, setDate] = useState(() => localDateKey(new Date()));
  const [occupants, setOccupants] = useState<{ bookingId: string; roomName: string; tenantName: string; tenantId: string; startDate: string; endDate: string; occupant: string | null }[] | null>(null);
  const [commons, setCommons] = useState<CommonStay[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setData(await call(`/api/admin/listings/${encodeURIComponent(listingId)}/file`)); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Fiche indisponible.'); onClose(); } }, [listingId, onClose]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void call(`/api/admin/listings/${encodeURIComponent(listingId)}/occupants?date=${date}`).then(result => setOccupants(result.occupants)).catch(() => setOccupants([])); }, [listingId, date]);
  const name = (id: string) => { const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : 'Locataire'; };
  const run = async (key: string, action: () => Promise<unknown>, success: string) => { setBusy(key); try { await action(); toast.success(success); await load(); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); } finally { setBusy(''); } };
  const listing = data?.listing;
  const status = String(listing?.status || '');
  const today = localDateKey(new Date());

  return <AdminFileShell kind="Fiche du logement" title={listing?.title || 'Chargement…'} backLabel={backLabel} onClose={onClose}
    subtitle={listing ? <>{listing.city}{data?.owner ? ` · propriétaire ${data.owner.name}` : ''}</> : undefined}
    chips={listing ? <span className={`rounded-full px-2.5 py-1 font-semibold ${status === 'APPROVED' ? 'bg-green-50 text-green-800' : status === 'PENDING' ? 'bg-blue-50 text-blue-800' : 'bg-gray-100 text-gray-700'}`}>{status === 'ARCHIVED' ? 'Archivée' : status === 'APPROVED' ? 'En ligne' : status === 'PENDING' ? 'À examiner' : status === 'REJECTED' ? 'Refusée ou à corriger' : 'Brouillon'}</span> : undefined}
    actions={data && listing ? <>
          <button type="button" onClick={() => openInViewer({ kind: 'PAGE', title: listing.title, path: `/listing/${listing.id}` })} className="min-h-9 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink">Voir l’annonce</button>
          <button type="button" onClick={() => openInViewer({ kind: 'PAGE', title: `Modifier · ${listing.title}`, path: `/owner/edit/${listing.id}` })} className="min-h-9 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink">Modifier ou bloquer des dates</button>
          {data.owner && <button type="button" onClick={() => onOpenMember(data.owner!.id)} className="min-h-9 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink">Fiche du propriétaire</button>}
          {data.owner && <AdminMessageMember memberId={data.owner.id} memberName={data.owner.name} subject={`Votre logement ${listing.title}`} buttonClassName="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink" />}
          {canWrite && <ListingSuspendButton listing={listing} onDone={() => void load()} />}
          {canWrite && status === 'PENDING' && <button type="button" disabled={!!busy} onClick={async () => { const message = await askText({ title: 'Demander des corrections', label: 'Ce qu’il faut corriger (envoyé au propriétaire)', multiline: true, minLength: 10, confirmLabel: 'Envoyer', consequences: ['L’annonce revient au propriétaire avec votre message, par e-mail et dans son espace.', 'Il la corrige puis la renvoie : elle repasse en examen.'] }); if (message) void run('corrections', () => call(`/api/admin/listings/${listing.id}/corrections`, { message }), 'Corrections demandées au propriétaire.'); }} className="min-h-9 rounded-lg bg-haven-navy px-3 font-semibold text-white">Demander des corrections</button>}
          {canWrite && status !== 'ARCHIVED' && <button type="button" disabled={!!busy} onClick={async () => { const reason = await askText({ title: 'Archiver cette annonce ?', label: 'Motif (journal)', confirmLabel: 'Archiver', consequences: ['L’annonce disparaît de la recherche ; elle reste consultable ici avec tout son historique.', 'Impossible tant qu’un séjour est en cours ou à venir.'] }); if (reason) void run('archive', () => call(`/api/admin/listings/${listing.id}/archive`, { archived: true, reason }), 'Annonce archivée.'); }} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink"><Archive size={14} />Archiver</button>}
          {canWrite && status === 'ARCHIVED' && <button type="button" disabled={!!busy} onClick={async () => { if (await askConfirm({ title: 'Désarchiver ?', confirmLabel: 'Désarchiver', consequences: ['L’annonce repasse « à examiner » : elle ne revient en ligne qu’après validation.'] })) void run('unarchive', () => call(`/api/admin/listings/${listing.id}/archive`, { archived: false }), 'Annonce à réexaminer.'); }} className="min-h-9 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink">Désarchiver</button>}
    </> : undefined}>
      {!data || !listing ? <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Rassemblement de la fiche…</p> : <>
        {status === 'PENDING' && canWrite && onReview && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
          <span>Cette annonce attend votre examen : photos, textes et cahier des charges, puis validation ou refus.</span>
          <button type="button" onClick={onReview} className="min-h-11 rounded-xl bg-haven-navy px-4 font-bold text-white">Examiner et décider</button>
        </div>}

        {data.duplicates.length > 0 && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><Copy size={16} className="mt-0.5 shrink-0" />Doublon possible : {data.duplicates.map(item => `« ${item.title} » (${item.reasons.join(', ')})`).join(' ; ')}</p>}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Payé par les locataires', formatEuros(data.money.paidCents / 100)], ['Part des propriétaires', formatEuros(data.money.ownerCents / 100)], ['Frais Haven', formatEuros(data.money.feeCents / 100)], ['Marge Haven', formatEuros(data.money.marginCents / 100)],
            ['Occupation, 90 derniers jours', `${data.occupancy.past90.rate} %`], ['Réservé, 90 prochains jours', `${data.occupancy.next90.rate} %`], ['Séjours', String(data.stays.filter(item => item.paymentStatus === 'PAID').length)], ['Avis', String(data.reviews.length)]].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-gray-100 p-3"><dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 font-bold text-haven-ink">{value}</dd></div>))}
        </dl>

        <Rooms listingId={listing.id} rooms={listing.rooms} today={today} />

        <Block icon={<CalendarDays size={16} />} title="Calendrier">
          <AdminBookingsCalendar bookings={data.stays} listings={[listing]} users={users} listingFilter={listing.id} onOpen={onOpenBooking} />
        </Block>

        <Block icon={<Users size={16} />} title="Qui habite le logement à une date">
          <AdminDayPicker value={date} onChange={setDate} />
          {occupants && (occupants.length ? <ul className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-100">{occupants.map(item => <li key={item.bookingId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span><span className="font-semibold text-haven-ink">{item.roomName} · {item.tenantName}</span>{item.occupant ? <span className="text-gray-500"> (occupant : {item.occupant})</span> : null}<span className="block text-xs text-gray-500">{day(item.startDate)} → {day(item.endDate)}</span></span>
            <button type="button" onClick={() => onOpenBooking(item.bookingId)} className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink">Fiche du séjour</button>
          </li>)}</ul> : <p className="mt-3 text-sm text-gray-500">Personne ce jour-là.</p>)}
        </Block>

        <Block icon={<Images size={16} />} title="Parties communes : photos d’entrée et de sortie">
          {!commons ? <button type="button" onClick={() => void call(`/api/admin/listings/${listing.id}/common-areas`).then(result => setCommons(result.stays)).catch(cause => toast.error(cause.message))} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Afficher les photos des derniers séjours</button>
            : commons.length ? <ol className="space-y-4">{commons.map(item => <li key={item.bookingId} className="rounded-xl bg-gray-50 p-3 text-sm">
              <p className="font-semibold text-haven-ink">{item.roomName} · {day(item.startDate)} → {day(item.endDate)}</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div><p className="text-xs font-semibold text-gray-500">Arrivée {item.arrival.at ? `(${day(item.arrival.at)})` : '— non faite'}</p>{item.arrival.comment && <p className="text-xs text-gray-600">{item.arrival.comment}</p>}<Photos list={item.arrival.photos} /></div>
                <div><p className="text-xs font-semibold text-gray-500">Départ {item.departure.at ? `(${day(item.departure.at)})` : '— non fait'}</p><Photos list={[...item.departure.kitchen, ...item.departure.commons, ...item.departure.bathroom]} /></div>
              </div>
            </li>)}</ol> : <p className="text-sm text-gray-500">Aucun état des lieux pour ce logement.</p>}
          <p className="mt-2 text-xs text-gray-500">La sortie d’un locataire se compare à l’entrée du suivant. Une dégradation sans responsable se déclare dans Finances › Cautions › Parties communes.</p>
        </Block>

        <Block icon={<BarChart3 size={16} />} title="Séjours">
          <ul className="divide-y divide-gray-100">{data.stays.slice(0, 30).map(stay => <li key={stay.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{stay.roomName} · {name(stay.tenantId)} · {day(stay.startDate)} → {day(stay.endDate)}</span>
            <button type="button" onClick={() => onOpenBooking(stay.id)} className="text-xs font-semibold underline">{stay.status === 'CANCELLED' ? 'Annulé' : formatEuros(stay.totalPrice)}</button>
          </li>)}{!data.stays.length && <li className="text-sm text-gray-500">Aucun séjour.</li>}</ul>
        </Block>

        <div className="grid gap-4 lg:grid-cols-2">
          <Block icon={<Star size={16} />} title="Incidents et signalements">
            <ul className="space-y-2 text-sm">{[...data.incidents.map(item => ({ at: item.createdAt, text: `Incident : ${item.title}`, status: item.status })), ...data.reports.map(item => ({ at: item.timestamp, text: `Signalement : ${item.supportCategory || item.reason}`, status: item.status }))]
              .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 20).map((item, index) => <li key={index} className="rounded-lg bg-gray-50 p-2">{item.text}<span className="block text-xs text-gray-500">{day(item.at)} · {statusWord(item.status)}</span></li>)}
              {!data.incidents.length && !data.reports.length && <li className="text-gray-500">Rien à signaler.</li>}</ul>
          </Block>
          <Block icon={<Star size={16} />} title="Avis">
            <ul className="space-y-2 text-sm">{data.reviews.slice(0, 20).map(item => <li key={item.id} className="rounded-lg bg-gray-50 p-2">{item.rating}/5{item.hiddenByHaven ? ' · masqué' : ''}<span className="block text-xs text-gray-600">{String(item.comment || '').slice(0, 200)}</span></li>)}
              {!data.reviews.length && <li className="text-gray-500">Aucun avis.</li>}</ul>
          </Block>
        </div>

        <Block icon={<History size={16} />} title="Historique des décisions">
          <ul className="space-y-1 text-sm">{data.history.slice(0, 40).map(item => <li key={item.id}><span className="text-gray-500">{day(item.createdAt)} · {item.actorName} · </span>{item.summary || adminActionLabel(item.action)}</li>)}
            {!data.history.length && <li className="text-gray-500">Aucune décision enregistrée.</li>}</ul>
        </Block>
      </>}
  </AdminFileShell>;
}

function Photos({ list }: { list: string[] }) {
  if (!list.length) return <p className="text-xs text-gray-400">Pas de photo.</p>;
  return <div className="mt-1 flex flex-wrap gap-2">{list.map((photo, index) => <img key={index} src={photo} alt={`Photo ${index + 1}`} className="h-24 w-24 rounded-lg object-cover" />)}</div>;
}

/** Rooms, prices and the comparison with the city in one block (Paul, 11 December 2026: no duplicate price list). */
function Rooms({ listingId, rooms, today }: { listingId: string; rooms: { id: string; name: string; pricePerDay: number; blockedDates?: string[] }[]; today: string }) {
  const [advice, setAdvice] = useState<{ occupancy: number; rooms: { roomId: string; roomName: string; price: number; cityMedian: number | null; gap: number | null; advice: string }[] } | null>(null);
  useEffect(() => { void call(`/api/admin/listings/${encodeURIComponent(listingId)}/price-advice`).then(setAdvice).catch(() => setAdvice(null)); }, [listingId]);
  const compared = advice?.rooms.some(room => room.cityMedian !== null);
  return <Block icon={<Home size={16} />} title={`Chambres · ${rooms.length}`}>
    <ul className="grid gap-2 sm:grid-cols-2">{rooms.map(room => {
      const blocked = (room.blockedDates || []).filter(date => date >= today).length;
      const city = advice?.rooms.find(item => item.roomId === room.id);
      return <li key={room.id} className="rounded-xl bg-gray-50 p-3 text-sm">
        <p className="font-semibold text-haven-ink">{room.name}</p>
        <p className="text-haven-ink">{formatEuros(room.pricePerDay)} / nuit{city && city.cityMedian !== null && <span className={city.gap! > 10 ? 'text-amber-700' : city.gap! < -10 ? 'text-blue-700' : 'text-gray-500'}> · ville {formatEuros(city.cityMedian)} ({city.gap! > 0 ? '+' : ''}{city.gap} %)</span>}</p>
        {city && city.cityMedian !== null && <p className="mt-1 text-xs text-gray-600">{city.advice}</p>}
        {blocked > 0 && <p className="mt-1 text-xs text-gray-500">{blocked} date{blocked > 1 ? 's' : ''} bloquée{blocked > 1 ? 's' : ''} à venir</p>}
      </li>; })}</ul>
    {advice && <p className="mt-3 text-xs text-gray-500">Occupation des 90 derniers jours : {advice.occupancy} %. {compared ? 'Conseils de prix à transmettre au propriétaire, qui reste libre de son prix.' : 'Pas encore d’autre logement dans cette ville pour comparer les prix.'}</p>}
  </Block>;
}
