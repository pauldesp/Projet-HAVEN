import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Mail, Phone, X } from 'lucide-react';
import { AdminMessageMember } from './AdminMessageMember';

/**
 * One frame for every file of the back office (Paul, 11 December 2026: « toutes les fiches avec le même style
 * d'organisation »): a panel on the right, the same header (type · reference, title, details, status), « Retour » when
 * opened from another file, the main actions just under the header, then sections in the same card style.
 *
 * Order of the sections, in every file: what needs doing → the facts → the people and the home → details → history.
 */
const openFiles: symbol[] = [];
/** Files stack from 90 upwards, each new one above the last, and always stay under the dialogs (120 and more). */
const FILE_LAYER = 90, LAYER_STEP = 2, LAYER_MAX = 118;

export function AdminFileShell({ kind, reference, title, subtitle, chips, actions, backLabel, onClose, leading, ariaLabel, children }: {
  kind: string; reference?: string; title: ReactNode; subtitle?: ReactNode; chips?: ReactNode; actions?: ReactNode;
  backLabel?: string; onClose: () => void; leading?: ReactNode; ariaLabel?: string; children: ReactNode;
}) {
  // The latest onClose, without re-registering (that would move this file back on top of the stack).
  const close = useRef(onClose); close.current = onClose;
  const [layer] = useState(() => Math.min(LAYER_MAX, FILE_LAYER + openFiles.length * LAYER_STEP));
  useEffect(() => {
    // Files can be stacked (a member file over an alert file): Escape closes only the one on top.
    const mark = Symbol('file'); openFiles.push(mark);
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && openFiles[openFiles.length - 1] === mark) { event.stopImmediatePropagation(); close.current(); } };
    document.addEventListener('keydown', key);
    // The page behind does not scroll while a file is open.
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { openFiles.splice(openFiles.indexOf(mark), 1); document.removeEventListener('keydown', key); document.body.style.overflow = overflow; };
  }, []);
  return createPortal(<div style={{ zIndex: layer }} className={`fixed inset-0 flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm`} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label={ariaLabel || kind} className="haven-admin flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl">
      <header className="shrink-0 border-b border-gray-100 px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
        {backLabel && <button type="button" onClick={onClose} className="mb-3 inline-flex min-h-9 items-center gap-1 rounded-full bg-gray-100 px-3 text-sm font-semibold text-haven-navy hover:bg-gray-200"><ArrowLeft size={15} aria-hidden="true" />{backLabel}</button>}
        <div className="flex items-start justify-between gap-3">
          {leading}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-haven-red">{kind}{reference ? ` · ${reference}` : ''}</p>
            <h2 className="mt-0.5 text-xl font-bold leading-tight text-haven-ink sm:text-2xl">{title}</h2>
            {subtitle && <div className="mt-1 text-sm text-gray-500">{subtitle}</div>}
          </div>
          <button type="button" aria-label="Fermer" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 p-2.5 hover:bg-gray-200"><X size={18} /></button>
        </div>
        {chips && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">{chips}</div>}
        {actions && <div className="mt-3 flex flex-wrap gap-2 text-sm">{actions}</div>}
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
    </aside>
  </div>, document.body);
}

/** A section of a file: same card, same title style everywhere. */
export function FileSection({ icon, title, aside, tone = 'plain', children, id }: { icon?: ReactNode; title: string; aside?: ReactNode; tone?: 'plain' | 'attention' | 'info'; children: ReactNode; id?: string }) {
  const tones = { plain: 'border-gray-200', attention: 'border-amber-200 bg-amber-50/40', info: 'border-blue-100 bg-blue-50/40' };
  return <section id={id} className={`rounded-2xl border p-4 sm:p-5 ${tones[tone]}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-haven-ink">{icon}{title}</h3>
      {aside}
    </div>
    {children}
  </section>;
}

/** A link to another file (member, home, stay…): the same pill everywhere. */
export function FileLink({ children, onClick, after }: { children: ReactNode; onClick?: () => void; after?: ReactNode }) {
  return <span className="inline-flex max-w-full items-center gap-1 rounded-xl border border-gray-200 p-1 pl-3 text-sm">
    <button type="button" disabled={!onClick} onClick={onClick} className="min-w-0 truncate py-1 pr-2 text-left font-semibold text-haven-ink disabled:cursor-default">{children}{onClick ? ' ↗' : ''}</button>
    {after}
  </span>;
}

export type FilePerson = { id: string; firstName?: string; lastName?: string; email?: string; phone?: string };

/** A person in a file (Paul, 11 December 2026): role, name, e-mail, phone, member file and « Écrire », the same everywhere. */
export function PersonCard({ label, member, onOpen, subject, bookingId, muted = false, alert = false, canWrite = true, children }: {
  label: string; member: FilePerson | null; onOpen?: (id: string) => void; subject?: string; bookingId?: string; muted?: boolean; alert?: boolean; canWrite?: boolean; children?: ReactNode;
}) {
  if (!member) return <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">{label} : inconnu</div>;
  const name = `${member.firstName || ''} ${member.lastName || ''}`.trim() || 'Membre';
  const chip = 'flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink';
  return <div className={`min-w-0 rounded-xl p-3 text-sm ${alert ? 'border border-red-200 bg-red-50/60' : muted ? 'border border-dashed border-gray-200 bg-white' : 'bg-gray-50'}`}>
    <p className={`text-xs ${alert ? 'font-semibold text-haven-red' : 'text-gray-500'}`}>{label}</p>
    <p className="mt-0.5 font-bold text-haven-ink">{name}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {member.email && <a href={`mailto:${member.email}`} title={member.email} className={`${chip} min-w-0 max-w-full`}><Mail size={12} className="shrink-0" /><span className="truncate">{member.email}</span></a>}
      {member.phone && <a href={`tel:${member.phone}`} className={chip}><Phone size={12} />{member.phone}</a>}
      {onOpen && <button type="button" onClick={() => onOpen(member.id)} className={chip}>Fiche 360°</button>}
      {canWrite && <AdminMessageMember compact memberId={member.id} memberName={name} subject={subject} bookingId={bookingId} />}
    </div>
    {children}
  </div>;
}

/** The home of a file: title, address or city, and its buttons. */
export function HomeCard({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return <div className="text-sm">
    <p className="font-semibold text-haven-ink">{title}</p>
    {detail && <p className="text-xs text-gray-500">{detail}</p>}
    {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
  </div>;
}
