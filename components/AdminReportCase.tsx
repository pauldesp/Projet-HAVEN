import { bookingReference } from '../services/bookingReference';
import { htmlTitle, openInViewer } from './AdminViewer';
import { AdminMessageMember } from './AdminMessageMember';
import { askText } from './HavenDialogs';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ClipboardCheck, History, Home, Info, Loader2, Mail, Phone, Repeat, UserRound, X, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, InventoryReport, Listing, ReportStatus, User } from '../types';
import { AdminBookingChange, BookingChangeHistory, SeriesStays, changeOptions } from './AdminBookingChange';
import { downloadBookingContract } from './ReservationInformation';
import type { CaseMember, CaseStay, ReportCase } from '../services/reportCase';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { inventoryDocumentHtml } from '../services/inventoryDocument';
import { isCleaningIssue } from '../services/reportCase';
import { SupportFollowUp } from './AdminSupport';
import { settlementLabel } from '../services/stripeConnect';
import { prepareImageForStorage } from '../services/images';
import { DAMAGE_DEPOSIT_POLICY, DAMAGE_STATUS_LABELS } from '../services/damageDeposit';

const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const day = (value?: string) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const STATUS: Record<string, string> = { NEW: 'Nouveau', INVESTIGATING: 'En cours', WAITING_OWNER: 'En attente du propriétaire', RESOLVED: 'Résolu', DISMISSED: 'Classé', CONFIRMED: 'Confirmé', COMPLETED: 'Terminé', CANCELLED: 'Annulé', PENDING: 'En attente', RESOLVED_INCIDENT: 'Résolu' };

const OPEN_STATUSES = ['NEW', 'INVESTIGATING', 'WAITING_OWNER', 'PENDING'];
/**
 * Other reports and incidents of the same stay (Paul, 10 Dec: important but hard to read). Folded to one line that says
 * how many and how many are still open; unfolded, one line each, open ones first, newest first.
 */
function RelatedOnStay({ items, also }: { items: ReportCase['related']; also: boolean }) {
  const open = items.filter(item => OPEN_STATUSES.includes(item.status));
  const sorted = [...items].sort((a, b) => Number(OPEN_STATUSES.includes(b.status)) - Number(OPEN_STATUSES.includes(a.status)) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const date = (value: string) => value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
  return <details className="group rounded-2xl border border-amber-200 bg-amber-50/70 text-sm">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
      <AlertTriangle size={16} className="shrink-0 text-amber-700" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-amber-950">{items.length} {items.length > 1 ? 'autres problèmes' : 'autre problème'} {also ? 'aussi ' : ''}sur ce séjour</span>
        <span className="block text-xs text-amber-900">{open.length ? <strong>{open.length} en cours</strong> : 'Tous traités'} · <span className="underline group-open:hidden">voir le détail</span><span className="hidden underline group-open:inline">masquer</span></span>
      </span>
      <ChevronDown size={18} className="shrink-0 text-amber-800 transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    <ul className="divide-y divide-amber-100 border-t border-amber-200 px-4">
      {sorted.map(item => { const [category, detail] = item.title.split(' - '); const isOpen = OPEN_STATUSES.includes(item.status); return <li key={`${item.kind}-${item.id}`} className="flex items-start gap-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-haven-ink">{detail || category}</span>
          <span className="block text-xs text-gray-600">{item.kind === 'INCIDENT' ? 'Incident (propriétaire)' : 'Signalement (Haven)'}{detail ? ` · ${category}` : ''}{item.createdAt ? ` · ${date(item.createdAt)}` : ''}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${isOpen ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-600'}`}>{STATUS[item.status] || item.status}</span>
      </li>; })}
    </ul>
  </details>;
}

/** Shrinks a report photo to the size accepted for a deposit claim. */
async function claimPhoto(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  return prepareImageForStorage(new File([blob], 'photo', { type: blob.type || 'image/jpeg' }), 20 * 1024 * 1024);
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-gray-200 p-4 sm:p-5">
    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-haven-ink">{icon}{title}</h3>
    {children}
  </section>;
}

function Person({ label, member, onOpen, subject, bookingId, muted = false }: { label: string; member: CaseMember | null; onOpen: (id: string) => void; subject?: string; bookingId?: string; muted?: boolean }) {
  if (!member) return <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">{label} : inconnu</div>;
  return <div className={`rounded-xl p-3 text-sm ${muted ? 'border border-dashed border-gray-200 bg-white' : 'bg-gray-50'}`}>
    <p className="text-xs text-gray-500">{label}</p>
    <p className="mt-0.5 font-bold text-haven-ink">{member.firstName} {member.lastName}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {member.email && <a href={`mailto:${member.email}`} title={member.email} className="flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink"><Mail size={12} /><span className="truncate">{member.email}</span></a>}
      {member.phone && <a href={`tel:${member.phone}`} className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink"><Phone size={12} />{member.phone}</a>}
      <button type="button" onClick={() => onOpen(member.id)} className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink">Fiche 360°</button>
      <AdminMessageMember compact memberId={member.id} memberName={`${member.firstName} ${member.lastName}`.trim()} subject={subject} bookingId={bookingId} />
    </div>
  </div>;
}

function openInventory(report: InventoryReport, stay: CaseStay, title: string) {
  const html = inventoryDocumentHtml(report, title, { booking: stay.booking, tenant: stay.tenant ? { id: stay.tenant.id, firstName: stay.tenant.firstName, lastName: stay.tenant.lastName, email: stay.tenant.email, phone: stay.tenant.phone } : undefined });
  openInViewer({ kind: 'HTML', title: htmlTitle(html, title), html });
}

function StayBlock({ stay, label }: { stay: CaseStay; label: string }) {
  const { booking } = stay;
  return <div className="space-y-2 text-sm">
    <p className="font-semibold text-haven-ink">{label} · {day(booking.startDate)} → {day(booking.endDate)} · {booking.roomName || 'Chambre'}</p>
    <p className="text-xs text-gray-500">{STATUS[booking.status] || booking.status} · {formatEuros(booking.totalPrice)}{booking.paymentIsTest ? ' · test' : ''} · {bookingReference(booking)}</p>
    <div className="flex flex-wrap gap-2">
      {(['checkIn', 'checkOut'] as const).map(key => {
        const report = stay[key];
        const text = key === 'checkIn' ? 'État des lieux d’entrée' : 'État des lieux de sortie';
        return report
          ? <button key={key} type="button" onClick={() => openInventory(report, stay, `${text} – ${booking.listingTitle || ''}`)} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-haven-ink hover:bg-gray-50"><ClipboardCheck size={14} />{text} ({day(report.date)})</button>
          : <span key={key} className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">{text} : non fait</span>;
      })}
    </div>
  </div>;
}

/** Report file: everything needed to settle it, the reading of the situation and the tools to act. */
export function AdminReportCase({ reportId, bookingId, onClose, onOpenMember, onStatus, onOpenFinances, bookings = [], listings = [], users = [], onOpenBooking }: {
  /** Opened from a report, or from a booking (then without the report part). */
  reportId?: string; bookingId?: string; onClose: () => void; onOpenMember: (userId: string) => void; onStatus?: (status: ReportStatus, note: string) => Promise<void>; onOpenFinances: () => void;
  /** Lot 3: the series of the stay, its changes and the change window need the back office's lists. */
  bookings?: Booking[]; listings?: Listing[]; users?: User[]; onOpenBooking?: (bookingId: string) => void;
}) {
  const [changing, setChanging] = useState<Booking | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [file, setFile] = useState<ReportCase | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [tellReporter, setTellReporter] = useState(true);
  const [claimAmount, setClaimAmount] = useState('');
  const [claimOpen, setClaimOpen] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const path = reportId ? `/api/admin/reports/${encodeURIComponent(reportId)}/case` : `/api/admin/bookings/${encodeURIComponent(bookingId || '')}/case`;
    try { setFile(await call(path)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Dossier indisponible.'); }
  }, [reportId, bookingId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', keydown);
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', keydown); document.body.style.overflow = overflow; };
  }, [onClose]);

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try { await action(); toast.success(success); await load(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const close = (status: ReportStatus) => run(status, async () => {
    await onStatus?.(status, conclusion.trim());
    if (status !== 'INVESTIGATING' && tellReporter && file?.reporter) await call(`/api/admin/members/${encodeURIComponent(file.reporter.id)}/chat`, { content: `À propos de votre signalement « ${file.report?.supportCategory || 'signalement'} »\n\n${conclusion.trim()}`, ...(file.stay ? { bookingId: file.stay.booking.id } : {}) });
    window.dispatchEvent(new Event('haven-support-reload'));
  }, status === 'RESOLVED' ? 'Signalement résolu.' : status === 'DISMISSED' ? 'Signalement classé.' : 'Examen en cours.');
  const hold = async () => {
    const reason = await askText({ title: 'Bloquer le versement', consequences: ['Le versement de ce séjour au propriétaire est suspendu jusqu’au déblocage.', 'Le locataire n’est ni débité ni remboursé par ce blocage.', 'Le motif est inscrit au journal des actions.'], label: 'Motif', defaultValue: `Signalement à l’arrivée : ${file?.report?.supportCategory || 'examen en cours'}`, minLength: 3, multiline: true, confirmLabel: 'Bloquer', danger: true });
    if (reason && file?.stay) void run('hold', () => call(`/api/admin/settlements/${file.stay!.booking.id}/hold`, { hold: true, reason }), 'Versement bloqué.');
  };
  const openClaim = () => {
    if (!file?.previousStay) return;
    const amountCents = Math.round(Number(claimAmount.replace(',', '.')) * 100);
    void run('claim', async () => {
      const photos = await Promise.all((file.report?.photos || []).slice(0, 6).map(claimPhoto));
      const description = `Constaté à l’arrivée du locataire suivant le ${day(file.stay?.booking.startDate)} : ${file.report?.supportCategory || ''} — ${file.report?.description || ''}`.slice(0, 2000);
      await call(`/api/admin/bookings/${file.previousStay!.booking.id}/damage-claim`, { amountCents, description, photos, reportId: file.report?.id });
      setClaimOpen(false);
    }, 'Demande ouverte : à décider dans Finances › Cautions, après la réponse du locataire.');
  };

  const report = file?.report;
  const cleaning = isCleaningIssue(report || null);
  const closed = report && ['RESOLVED', 'DISMISSED'].includes(report.status);
  const claimCents = Math.round(Number(claimAmount.replace(',', '.')) * 100);
  return <div className="fixed inset-0 z-[90] flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label="Dossier du signalement" className="flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl">
      <header className="flex items-center justify-between gap-4 border-b border-gray-100 p-5">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-haven-red">{reportId ? 'Dossier du signalement' : 'Dossier du séjour'}{file?.stay?.booking ? ` · ${bookingReference(file.stay.booking)}` : ''}</p>
          {report && onStatus && !['RESOLVED', 'DISMISSED'].includes(report.status) && <button type="button" onClick={() => document.getElementById('report-conclusion')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="float-right mr-2 mt-1 rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-bold text-green-800">Conclure ↓</button>}
          <h2 className="truncate text-xl font-bold text-haven-ink">{report ? `${report.supportCategory || report.reason}` : file?.stay ? `${file.stay.booking.listingTitle || file.listing?.title || 'Séjour'}${file.stay.booking.roomName ? ` · ${file.stay.booking.roomName}` : ''}` : 'Chargement…'}</h2>
        </div>
        <button type="button" aria-label="Fermer le dossier" onClick={onClose} className="rounded-full bg-gray-100 p-3"><X size={20} /></button>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!file && !error && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Rassemblement du dossier…</p>}
        {file && <>
          {report && <Section icon={<AlertTriangle size={16} />} title={`Signalement · ${STATUS[report.status] || report.status}`}>
            <p className="text-xs text-gray-500">Le {new Date(report.timestamp).toLocaleString('fr-FR')}</p>
            <p className="mt-2 whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{report.description}</p>
            {!!report.photos?.length && <div className="mt-3 flex flex-wrap gap-2">{report.photos.map((photo, index) => <button key={index} type="button" onClick={() => openInViewer({ kind: 'FILE', title: `Photo ${index + 1} du signalement`, url: photo })}><img src={photo} alt={`Photo ${index + 1} du signalement`} className="h-28 w-28 rounded-xl object-cover" /></button>)}</div>}
            {report.adminNotes && <p className="mt-3 text-sm text-gray-600"><span className="font-semibold text-haven-ink">Note Haven : </span>{report.adminNotes}</p>}
          </Section>}
          {reportId && <Section icon={<History size={16} />} title="Suivi du dossier"><SupportFollowUp caseId={`REPORT_${reportId}`} /></Section>}
          {cleaning && file.stay && <Section icon={<ClipboardCheck size={16} />} title="À comparer : sorties d’avant / entrée signalée">
            <div className="space-y-4">
              {file.previousStay && <div className="rounded-xl border border-gray-100 p-3"><StayBlock stay={file.previousStay} label={`Locataire précédent dans la chambre · ${[file.previousStay.tenant?.firstName, file.previousStay.tenant?.lastName].filter(Boolean).join(' ') || 'inconnu'}`} /></div>}
              {(file.previousHomeStays || []).map(item => <div key={item.booking.id} className="rounded-xl border border-gray-100 p-3"><StayBlock stay={item} label={`Parti d’une autre chambre · ${[item.tenant?.firstName, item.tenant?.lastName].filter(Boolean).join(' ') || 'inconnu'}`} /></div>)}
              {!file.previousStay && !(file.previousHomeStays || []).length && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">Aucun locataire Haven n’est parti de ce logement dans les 7 jours avant cette arrivée : la préparation du logement relevait du propriétaire.</p>}
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3"><StayBlock stay={file.stay} label={`Arrivée signalée · ${[file.stay.tenant?.firstName, file.stay.tenant?.lastName].filter(Boolean).join(' ') || 'locataire'}`} /></div>
              <p className="text-xs text-gray-500">Ouvrez l’état des lieux de sortie du ou des locataires précédents et l’état des lieux d’entrée signalé : les photos et commentaires datés permettent de savoir qui a laissé le logement dans cet état.</p>
            </div>
          </Section>}
          {!!file.related.length && <RelatedOnStay items={file.related} also={Boolean(report)} />}

          <Section icon={<UserRound size={16} />} title="Personnes">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-gray-400">{report ? 'Concernés par le signalement' : 'Ce séjour'}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {report ? <Person label="Locataire qui signale" member={file.reporter} onOpen={onOpenMember} subject="Votre signalement" bookingId={file.stay?.booking.id} />
                : <Person label="Locataire" member={file.stay?.tenant || null} onOpen={onOpenMember} subject={file.listing ? `Votre séjour à ${file.listing.title}` : 'Votre séjour'} bookingId={file.stay?.booking.id} />}
              <Person label="Propriétaire" member={file.owner} onOpen={onOpenMember} subject={file.listing ? `Votre logement ${file.listing.title}` : 'Votre logement'} bookingId={file.stay?.booking.id} />
            </div>
            {!!file.reported?.length && <>
              <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-widest text-haven-red">{file.reported.length > 1 ? 'Personnes signalées' : 'Personne signalée'} · ne citez pas l’auteur du signalement</p>
              <div className="grid gap-3 sm:grid-cols-2">{file.reported.map(person => <Person key={person.id} label="Signalé par le locataire" member={person} onOpen={onOpenMember} subject="Votre séjour avec Haven" />)}</div>
            </>}
            {!!file.housemates?.filter(person => !file.reported?.some(item => item.id === person.id)).length && <>
              <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-widest text-gray-400">Colocataires présents pendant ce séjour</p>
              <div className="grid gap-3 sm:grid-cols-2">{file.housemates.filter(person => !file.reported?.some(item => item.id === person.id)).map(person => <Person key={person.id} muted label={`${person.roomName} · ${day(person.startDate)} → ${day(person.endDate)}`} member={person} onOpen={onOpenMember} subject="Votre séjour avec Haven" />)}</div>
            </>}
            {file.previousStay && <>
              <p className="mb-2 mt-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-gray-400"><History size={12} aria-hidden="true" />Avant ce séjour, dans la même chambre</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Person muted label={`Locataire précédent · parti le ${day(file.previousStay.booking.endDate)}`} member={file.previousStay.tenant} onOpen={onOpenMember} subject={file.listing ? `Votre séjour à ${file.listing.title}` : 'Votre séjour précédent'} bookingId={file.previousStay.booking.id} />
              </div>
            </>}
            {!!file.previousHomeStays?.length && <>
              <p className="mb-2 mt-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-gray-400"><History size={12} aria-hidden="true" />Partis d’une autre chambre juste avant</p>
              <div className="grid gap-3 sm:grid-cols-2">{file.previousHomeStays.map(item => <Person key={item.booking.id} muted label={`${item.booking.roomName || 'Autre chambre'} · parti le ${day(item.booking.endDate)}`} member={item.tenant} onOpen={onOpenMember} subject={file.listing ? `Votre séjour à ${file.listing.title}` : 'Votre séjour précédent'} bookingId={item.booking.id} />)}</div>
            </>}
          </Section>

          {file.listing && <Section icon={<Home size={16} />} title="Logement">
            <p className="text-sm font-semibold text-haven-ink">{file.listing.title}{file.listing.roomName ? ` · ${file.listing.roomName}` : ''}</p>
            <p className="text-xs text-gray-500">{file.listing.address || file.listing.city}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => openInViewer({ kind: 'PAGE', title: file.listing!.title, path: `/listing/${file.listing!.id}` })} className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-haven-ink">Voir l’annonce</button>
              <button type="button" onClick={() => openInViewer({ kind: 'PAGE', title: `Corriger · ${file.listing!.title}`, path: `/owner/edit/${file.listing!.id}` })} className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-haven-ink">Corriger l’annonce</button>
            </div>
          </Section>}

          {file.stay && <Section icon={<ClipboardCheck size={16} />} title="Séjours et états des lieux">
            <div className="space-y-4">
              {file.previousStay ? <StayBlock stay={file.previousStay} label="Séjour précédent" /> : <p className="text-sm text-gray-500">Aucun séjour Haven avant celui-ci dans cette chambre.</p>}
              {file.previousStay?.damageClaim && <p className="text-xs text-gray-600">Caution du locataire précédent : {DAMAGE_STATUS_LABELS[file.previousStay.damageClaim.status]} ({formatEuros(file.previousStay.damageClaim.requestedCents / 100)} demandés).</p>}
              {file.stay && <StayBlock stay={file.stay} label={report ? 'Séjour signalé' : 'Ce séjour'} />}
              {file.settlement && <p className="text-xs text-gray-600">Versement au propriétaire : {settlementLabel(file.settlement.state).replace('votre solde', 'son solde').replace('Compte Stripe à compléter', 'Son compte Stripe est à compléter')} · {formatEuros(file.settlement.amountCents / 100)}{file.settlement.adminHold ? ` · bloqué (${file.settlement.holdReason || 'sans motif'})` : ''}</p>}
            </div>
          </Section>}

          {file.stay?.booking.seriesId && bookings.length > 0 && <Section icon={<Repeat size={16} />} title={`Série de ${file.stay.booking.seriesCount} séjours`}>
            <SeriesStays booking={file.stay.booking} bookings={bookings} onModify={stay => setChanging(stay)} onOpen={id => onOpenBooking?.(id)} />
          </Section>}

          {file.stay && <Section icon={<History size={16} />} title="Modifications par Haven">
            <BookingChangeHistory bookingId={file.stay.booking.id} refresh={historyRefresh} />
          </Section>}

          {/* Hints come after the facts: people, home, stays come first. */}
          {!!file.guidance.length && <Section icon={<Zap size={16} />} title="Lecture du dossier">
            <ul className="space-y-2 text-sm">{file.guidance.map((item, index) => <li key={index} className={`flex gap-2 rounded-xl p-3 ${item.tone === 'ACTION' ? 'bg-blue-50 text-blue-900' : item.tone === 'WARNING' ? 'bg-amber-50 text-amber-900' : 'bg-gray-50 text-gray-700'}`}><Info size={16} className="mt-0.5 shrink-0" />{item.text}</li>)}</ul>
          </Section>}
          <Section icon={<Zap size={16} />} title="Agir">
            <div className="flex flex-wrap gap-2">
              {file.stay && changeOptions(file.stay.booking).length > 0 && listings.length > 0 &&
                <button type="button" onClick={() => setChanging(file.stay!.booking)} className="min-h-11 rounded-xl bg-haven-navy px-3 text-sm font-semibold text-white">Modifier le séjour</button>}
              {file.settlement && !file.settlement.adminHold && !['TRANSFERRED', 'REVERSED', 'PARTIALLY_REVERSED', 'CANCELLED'].includes(file.settlement.state) &&
                <button type="button" disabled={busy === 'hold'} onClick={hold} className="min-h-11 rounded-xl border border-red-100 px-3 text-sm font-semibold text-haven-red">Bloquer le versement au propriétaire</button>}
              {report && file.previousStay && !file.previousStay.damageClaim && file.previousStay.booking.depositConsent &&
                <button type="button" onClick={() => setClaimOpen(value => !value)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Demande sur la caution du locataire précédent</button>}
              <button type="button" onClick={onOpenFinances} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Rembourser le locataire (Finances › Paiements)</button>
              {file.stay?.booking.paymentStatus === 'PAID' && <button type="button" onClick={() => void downloadBookingContract(file.stay!.booking.id).catch(cause => toast.error(cause instanceof Error ? cause.message : 'Récapitulatif indisponible.'))} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Récapitulatif contractuel (PDF)</button>}
            </div>
            {claimOpen && <div className="mt-3 space-y-2 rounded-xl bg-gray-50 p-3 text-sm">
              <p className="text-gray-600">La demande reprend la description et les photos du signalement. Le locataire précédent pourra y répondre ; vous déciderez ensuite dans Finances › Cautions.</p>
              <label className="block font-semibold text-haven-ink">Montant demandé (€, au plus {DAMAGE_DEPOSIT_POLICY.amountCents / 100})<input inputMode="decimal" value={claimAmount} onChange={event => setClaimAmount(event.target.value)} placeholder="Ex. 40 (une heure de ménage)" className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 font-normal" /></label>
              <button type="button" disabled={!(claimCents >= 100 && claimCents <= DAMAGE_DEPOSIT_POLICY.amountCents) || !report?.photos?.length || busy === 'claim'} onClick={openClaim} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-40">{busy === 'claim' && <Loader2 size={16} className="animate-spin" />}Ouvrir la demande</button>
              {!report?.photos?.length && <p className="text-xs text-haven-red">Le signalement n’a pas de photo : demandez-en une au locataire ou au propriétaire.</p>}
            </div>}
            {report && onStatus && !closed && <div id="report-conclusion" className="mt-4 space-y-2">
              <label className="block text-sm font-semibold text-haven-ink">Conclusion (enregistrée au journal)<textarea value={conclusion} onChange={event => setConclusion(event.target.value)} rows={3} maxLength={2000} placeholder="Ex. : ménage refait par le propriétaire le jour même, demande ouverte sur la caution du locataire précédent." className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" /></label>
              <div className="flex flex-wrap gap-2">
                {file.reporter && <label className="flex w-full items-start gap-2 text-sm text-gray-700"><input type="checkbox" checked={tellReporter} onChange={event => setTellReporter(event.target.checked)} className="mt-0.5 h-4 w-4 accent-haven-navy" />Envoyer aussi cette conclusion à {file.reporter.firstName} dans sa messagerie Haven</label>}
                <button type="button" disabled={!!busy || conclusion.trim().length < 3} onClick={() => void close('RESOLVED')} className="min-h-11 rounded-xl bg-green-600 px-4 text-sm font-bold text-white disabled:opacity-40">Marquer résolu</button>
                <button type="button" disabled={!!busy || conclusion.trim().length < 3} onClick={() => void close('DISMISSED')} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-600 disabled:opacity-40">Classer sans suite</button>
              </div>
            </div>}
          </Section>
        </>}
      </div>
    </aside>
    {changing && <AdminBookingChange booking={changing} listings={listings} users={users} onClose={() => { setChanging(null); setHistoryRefresh(value => value + 1); void load(); }} />}
  </div>;
}
