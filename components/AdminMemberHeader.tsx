import { Check, Clock, Mail, Phone, IdCard, House, Send, XCircle } from 'lucide-react';
import { UserRole, type User, type Booking } from '../types';
import { AdminMessageMember } from './AdminMessageMember';

/**
 * Visual top of a member file in the back office: who the person is at a glance (photo or initials, role, status),
 * then the verification path as five steps, so the administrator sees what is done and what is missing before reading
 * the details below.
 */
type Tone = 'green' | 'blue' | 'amber' | 'red' | 'gray';
const TONES: Record<Tone, string> = {
  green: 'bg-green-50 text-green-700 ring-green-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  gray: 'bg-gray-100 text-gray-600 ring-gray-200',
};

export function memberStatus(user: User): { label: string; tone: Tone } {
  const status = user.status || 'PENDING';
  if (user.role === UserRole.ADMIN) return { label: 'Administrateur', tone: 'blue' };
  if (status === 'APPROVED') return { label: 'Validé', tone: 'green' };
  if (status === 'PENDING') return user.verificationSubmittedAt ? { label: 'À examiner', tone: 'blue' } : user.correctionRequest ? { label: 'Correction demandée', tone: 'amber' } : { label: 'À compléter', tone: 'amber' };
  if (status === 'BANNED') return { label: 'Banni', tone: 'red' };
  if (status === 'SUSPENDED') return { label: 'Suspendu', tone: 'red' };
  if (status === 'REJECTED') return { label: 'Refusé', tone: 'red' };
  return { label: 'En attente', tone: 'gray' };
}

const roleLabel = (role: UserRole) => role === UserRole.ADMIN ? 'Administrateur' : role === UserRole.OWNER ? 'Propriétaire' : 'Locataire';
const initials = (user: User) => `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || '?';
const frenchDate = (value?: string) => value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

export function AdminMemberHeader({ user, onClose }: { user: User; onClose: () => void }) {
  const status = memberStatus(user);
  const hasPhoto = Boolean(user.avatarUrl) && !/ui-avatars|placeholder/i.test(user.avatarUrl || '');
  const age = user.birthDate ? Math.floor((Date.now() - Date.parse(`${user.birthDate}T12:00:00`)) / (365.25 * 86_400_000)) : null;
  // Phone: one compact band (small photo, name, status, Écrire) so the documents to check get the screen.
  return <div className="relative shrink-0 overflow-hidden border-b border-gray-100 bg-gradient-to-br from-haven-navy to-[#24345f] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white sm:px-8 sm:py-6">
    <div className="flex items-center gap-3 pr-10 sm:gap-4">
      {hasPhoto
        ? <img src={user.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover ring-2 ring-white/30 sm:h-20 sm:w-20 sm:rounded-2xl" />
        : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-base font-bold ring-2 ring-white/20 sm:h-20 sm:w-20 sm:rounded-2xl sm:text-2xl">{initials(user)}</div>}
      <div className="min-w-0 flex-1">
        <p className="hidden text-[11px] font-bold uppercase tracking-widest text-white/60 sm:block">Fiche membre</p>
        <h3 className="truncate font-heading text-xl font-normal leading-tight sm:text-3xl">{user.firstName} {user.lastName}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] sm:mt-2 sm:gap-2 sm:text-xs">
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold sm:px-3 sm:py-1">{roleLabel(user.role)}</span>
          <span className={`rounded-full px-2.5 py-0.5 font-bold ring-1 sm:px-3 sm:py-1 ${TONES[status.tone]}`}>{status.label}</span>
          {age !== null && <span className="text-white/70">{age} ans</span>}
          {user.createdAt && <span className="hidden text-white/70 sm:inline">· membre depuis le {frenchDate(user.createdAt)}</span>}
          {user.role !== UserRole.ADMIN && <span className="sm:hidden"><AdminMessageMember memberId={user.id} memberName={`${user.firstName} ${user.lastName}`.trim()} buttonClassName="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 font-semibold text-white" /></span>}
        </div>
        {user.role !== UserRole.ADMIN && <div className="mt-3 hidden sm:block"><AdminMessageMember memberId={user.id} memberName={`${user.firstName} ${user.lastName}`.trim()} /></div>}
      </div>
    </div>
    <button type="button" onClick={onClose} aria-label="Fermer la fiche" className="absolute right-2 top-[max(0.5rem,env(safe-area-inset-top))] rounded-full p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white sm:right-5 sm:top-5"><XCircle size={24} /></button>
  </div>;
}

type Step = { label: string; detail: string; done: boolean; icon: typeof Mail };

export function AdminVerificationSteps({ user, residenceLabel }: { user: User; residenceLabel: string }) {
  if (user.role === UserRole.ADMIN) return null;
  const documents = (user.documents || {}) as Record<string, unknown>;
  const hasIdentity = Boolean(documents.idCard);
  const hasResidence = Boolean(documents.proofOfAddress) || Boolean(residenceLabel);
  const steps: Step[] = [
    { label: 'E-mail', icon: Mail, done: Boolean(user.emailVerified), detail: user.emailVerified ? 'Confirmé' : 'À confirmer' },
    { label: 'Téléphone', icon: Phone, done: Boolean(user.phone), detail: user.phone || 'Manquant' },
    { label: 'Pièce d’identité', icon: IdCard, done: Boolean(user.identityVerified), detail: user.identityVerified ? `Validée${user.idVerifiedAt ? ` le ${new Date(user.idVerifiedAt).toLocaleDateString('fr-FR')}` : ''}` : hasIdentity ? 'À contrôler' : 'Non fournie' },
    { label: 'Domicile', icon: House, done: hasResidence, detail: residenceLabel || (hasResidence ? 'Justificatif fourni' : 'Non renseigné') },
    { label: 'Dossier', icon: Send, done: user.status === 'APPROVED', detail: user.status === 'APPROVED' ? 'Validé' : user.verificationSubmittedAt ? `Transmis le ${new Date(user.verificationSubmittedAt).toLocaleDateString('fr-FR')}` : 'Pas encore transmis' },
  ];
  const doneCount = steps.filter(step => step.done).length;
  return <section aria-label="Parcours de vérification" className="rounded-3xl border border-gray-100 bg-white p-4 sm:p-5">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h4 className="font-bold text-haven-ink">Vérification</h4>
      <span className="text-xs font-semibold text-gray-500">{doneCount} / {steps.length} étapes</span>
    </div>
    <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${doneCount / steps.length * 100}%` }} /></div>
    <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-3">
      {steps.map(step => {
        const Icon = step.icon;
        return <li key={step.label} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3 py-2.5 sm:block sm:py-3 ${step.done ? 'border-green-100 bg-green-50/60' : 'border-amber-100 bg-amber-50/60'}`}>
          <div className="flex shrink-0 items-center gap-2">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${step.done ? 'bg-green-600 text-white' : 'bg-amber-100 text-amber-700'}`}>{step.done ? <Check size={15} strokeWidth={3} /> : <Clock size={14} />}</span>
            <span className="flex min-w-0 items-center gap-1 text-sm font-bold text-haven-ink"><Icon size={14} className="shrink-0 text-gray-400" aria-hidden="true" /><span className="sm:truncate">{step.label}</span></span>
          </div>
          <p className={`ml-auto min-w-0 break-words text-right text-xs sm:ml-0 sm:mt-1.5 sm:text-left ${step.done ? 'text-green-800' : 'text-amber-800'}`}>{step.detail}</p>
        </li>;
      })}
    </ol>
  </section>;
}

/** French label and colour of a booking status, for the lists of the member file. */
export function bookingStatusChip(status: string) {
  const known: Record<string, { label: string; tone: Tone }> = {
    CONFIRMED: { label: 'Confirmée', tone: 'green' }, COMPLETED: { label: 'Terminée', tone: 'gray' }, PENDING: { label: 'En attente', tone: 'amber' }, APPROVED: { label: 'Acceptée', tone: 'green' },
    PENDING_PAYMENT: { label: 'Paiement en attente', tone: 'amber' }, CANCELLED: { label: 'Annulée', tone: 'red' }, REJECTED: { label: 'Refusée', tone: 'red' }, EXPIRED: { label: 'Expirée', tone: 'gray' },
  };
  const chip = known[status] || { label: status, tone: 'gray' as Tone };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ring-1 ${TONES[chip.tone]}`}>{chip.label}</span>;
}

/** One line under a cancelled stay: when, by whom, why, and what was refunded. */
export function bookingCancellationLine(booking: Pick<Booking, 'cancellation'>) {
  const c = booking.cancellation;
  if (!c?.cancelledAt) return null;
  const when = new Date(c.cancelledAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const who = { TENANT: 'par le locataire', OWNER: 'par le propriétaire', HAVEN: 'par Haven' }[c.cancelledBy] || '';
  const refund = c.refundStatus === 'NOT_REQUIRED' ? 'rien à rembourser'
    : `${c.refundAmount.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} remboursés (${c.refundPercent} %)${c.refundStatus === 'PENDING' ? ', en cours' : c.refundStatus === 'FAILED' ? ', échec du remboursement' : ''}`;
  return <p className="mt-1 text-xs text-red-700">Annulée le {when} {who} · {refund}{c.reason ? <span className="block text-gray-500">« {c.reason} »</span> : null}</p>;
}
