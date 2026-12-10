import { askText } from './HavenDialogs';
import { useEffect, useState } from 'react';
import { Eye, Expand, FileText, Loader2, Lock, UserCheck, Ban, Check, X } from 'lucide-react';
import { UserRole, type User } from '../types';
import { Button } from './Button';
import { PhotoLightbox } from './PhotoLightbox';

/**
 * Identity check of a member, as one screen: on the left what the member declared, on the right the documents opened
 * inline next to it (each opening is logged by the server), any of them enlargeable full screen. The decision sits
 * under the comparison: the administrator confirms that both match, then validates or refuses.
 */
export type DossierDocument = 'FRONT' | 'BACK' | 'ADDRESS';

const DOCUMENT_TYPES: Record<string, string> = { ID_CARD: 'Carte d’identité', RESIDENCE_PERMIT: 'Titre de séjour', PASSPORT: 'Passeport' };

export function AdminMemberDossier({ user, residenceLabel, canIdentity, loadDocument, reviewConfirmed, onReviewConfirmed, canApprove, processing,
  onApprove, onRefuse, onRequestCorrection, onBan, onException }: {
  user: User; residenceLabel: string; canIdentity: boolean;
  loadDocument: (kind: DossierDocument) => Promise<string>;
  reviewConfirmed: boolean; onReviewConfirmed: (value: boolean) => void; canApprove: boolean; processing: boolean;
  onApprove: () => void; onRefuse: (reason?: string) => void; onRequestCorrection: (message: string) => Promise<void>; onBan: () => void; onException?: () => void;
}) {
  const [opened, setOpened] = useState<Partial<Record<DossierDocument, string>>>({});
  const [loading, setLoading] = useState<DossierDocument | null>(null);
  const [failed, setFailed] = useState<DossierDocument | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const documents = (user.documents || {}) as Record<string, unknown>;
  const documentType = String(documents.idDocumentType || '');
  const twoSided = documentType !== 'PASSPORT';
  const slots: { kind: DossierDocument; label: string; present: boolean }[] = [
    { kind: 'FRONT', label: `${DOCUMENT_TYPES[documentType] || 'Pièce d’identité'}${twoSided ? ' · recto' : ''}`, present: Boolean(documents.idCard) },
    ...(twoSided ? [{ kind: 'BACK' as const, label: 'Verso', present: Boolean(documents.idCardBack) || Boolean(documents.idCard) }] : []),
    { kind: 'ADDRESS', label: 'Justificatif de domicile', present: Boolean(documents.proofOfAddress) },
  ];
  const open = async (kind: DossierDocument) => {
    setLoading(kind); setFailed(null);
    try { const url = await loadDocument(kind); setOpened(previous => ({ ...previous, [kind]: url })); }
    catch { setFailed(kind); }
    finally { setLoading(null); }
  };
  const bothOpened = Boolean(opened.FRONT && opened.ADDRESS);
  // Three separate checks instead of one global box: each declared value is compared on its own document.
  type CheckId = 'NAME' | 'BIRTH' | 'ADDRESS';
  const [checks, setChecks] = useState<Partial<Record<CheckId, 'OK' | 'KO'>>>({});
  const birth = user.birthDate ? new Date(`${user.birthDate}T12:00:00`) : null;
  const age = birth ? Math.floor((Date.now() - birth.getTime()) / (365.25 * 86_400_000)) : null;
  const declared: [string, string][] = [
    ['Nom', `${user.firstName || ''} ${user.lastName || ''}`.trim() || '—'],
    ['Date de naissance', birth ? `${birth.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}${age !== null ? ` (${age} ans)` : ''}` : 'Non renseignée'],
    ['Domicile', residenceLabel || 'Non renseigné'],
    ['Téléphone', user.phone || 'Non renseigné'],
    ['E-mail', `${user.email || '—'}${user.emailVerified ? ' · confirmé' : ' · à confirmer'}`],
  ];
  const comparisons: { id: CheckId; label: string; value: string; where: string; mismatch: string; ready: boolean }[] = [
    { id: 'NAME', label: 'Nom et prénom déclarés', value: declared[0][1], where: 'sur la pièce d’identité', mismatch: 'le nom ne correspond pas à votre pièce d’identité', ready: Boolean(opened.FRONT) },
    { id: 'BIRTH', label: 'Date de naissance déclarée', value: birth ? birth.toLocaleDateString('fr-FR') : 'Non renseignée', where: 'sur la pièce d’identité', mismatch: 'la date de naissance ne correspond pas à votre pièce d’identité', ready: Boolean(opened.FRONT) },
    { id: 'ADDRESS', label: 'Adresse déclarée', value: residenceLabel || 'Non renseignée', where: 'sur le justificatif de domicile', mismatch: 'l’adresse ne correspond pas à votre justificatif de domicile', ready: Boolean(opened.ADDRESS) },
  ];
  const mark = (id: CheckId, value: 'OK' | 'KO') => setChecks(previous => ({ ...previous, [id]: previous[id] === value ? undefined : value }));
  const allIdentical = comparisons.every(item => checks[item.id] === 'OK');
  useEffect(() => { onReviewConfirmed(allIdentical); }, [allIdentical, onReviewConfirmed]);
  const mismatches = comparisons.filter(item => checks[item.id] === 'KO');
  // A difference is usually a typing mistake: the default outcome is a request for correction, not a refusal.
  const correctionMessage = mismatches.length ? `Bonjour ${user.firstName || ''},\n\nEn vérifiant votre dossier, nous avons remarqué que ${mismatches.length > 1 ? `${mismatches.slice(0, -1).map(item => item.mismatch).join(', que ')} et que ${mismatches[mismatches.length - 1].mismatch}` : mismatches[0].mismatch}. ${mismatches.length > 1 ? 'Pouvez-vous corriger ces informations pour qu’elles soient identiques à vos justificatifs ?' : 'Pouvez-vous corriger cette information pour qu’elle soit identique à votre justificatif ?'}` : '';
  const askCorrection = async () => {
    const message = await askText({ title: 'Demander une correction', label: 'Message envoyé au membre (modifiable)', defaultValue: correctionMessage, multiline: true, minLength: 10, confirmLabel: 'Envoyer la demande',
      consequences: ['Le dossier revient au membre, sans être refusé.', 'Il reçoit ce message dans « Mes demandes », avec un e-mail, et peut vous répondre.', 'Il corrige, renvoie son dossier, et celui-ci revient dans « À examiner ».'] });
    if (message) await onRequestCorrection(message.trim());
  };
  const refusalReason = mismatches.length ? `Votre dossier ne peut pas être validé : ${mismatches.map(item => item.mismatch).join(' ; ')}. Corrigez vos informations ou transmettez un justificatif à jour, puis renvoyez votre dossier.` : undefined;
  const isAdmin = user.role === UserRole.ADMIN;
  const status = user.status || 'PENDING';
  const pdf = (url?: string) => Boolean(url?.startsWith('data:application/pdf'));

  return <section aria-label="Contrôle du dossier" className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
    <div className="grid lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="border-b border-gray-100 bg-gray-50/70 p-5 lg:border-b-0 lg:border-r">
        <h4 className="text-[11px] font-bold uppercase tracking-widest text-gray-400">Déclaré par le membre</h4>
        <dl className="mt-3 space-y-3">{declared.map(([label, value]) => <div key={label}><dt className="text-xs text-gray-500">{label}</dt><dd className="break-words font-semibold text-haven-ink">{value}</dd></div>)}</dl>
        {user.bio && <p className="mt-4 border-t border-gray-200 pt-3 text-sm italic text-gray-600">« {user.bio} »</p>}
      </div>

      <div className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-[11px] font-bold uppercase tracking-widest text-gray-400">Justificatifs</h4>
          {canIdentity && <p className="flex items-center gap-1 text-xs text-gray-500"><Lock size={12} />Chaque ouverture est inscrite au journal</p>}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {slots.map(slot => { const url = opened[slot.kind]; return <figure key={slot.kind} className="overflow-hidden rounded-2xl border border-gray-100">
            <div className="relative flex aspect-[4/3] items-center justify-center bg-gray-100">
              {url ? (pdf(url)
                ? <iframe src={url} title={slot.label} className="h-full w-full" />
                : <button type="button" onClick={() => setZoom(url)} className="group h-full w-full" aria-label={`Agrandir : ${slot.label}`}><img src={url} alt="" className="h-full w-full object-contain" /><Expand size={16} className="absolute right-2 top-2 text-gray-600 opacity-70 group-hover:opacity-100" /></button>)
                : !slot.present ? <span className="text-sm text-gray-400">Non fourni</span>
                : !canIdentity ? <span className="px-4 text-center text-xs text-gray-500">Réservé aux rôles Principal et Opérations</span>
                : <Button variant="outline" size="sm" onClick={() => void open(slot.kind)} disabled={loading !== null}>{loading === slot.kind ? <Loader2 size={14} className="mr-2 animate-spin" /> : <Eye size={14} className="mr-2" />}Ouvrir</Button>}
            </div>
            <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-haven-ink">
              <span className="flex items-center gap-1.5"><FileText size={14} className="text-gray-400" />{slot.label}</span>
              {url && <span className="flex items-center gap-1 text-green-700"><Check size={12} />Consulté</span>}
              {failed === slot.kind && <span className="text-red-600">Indisponible</span>}
            </figcaption>
          </figure>; })}
        </div>

        {!isAdmin && status !== 'APPROVED' && <div className="mt-5 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
          <h5 className="font-bold text-haven-ink">Comparer, point par point</h5>
          {!bothOpened && <p className="mt-1 text-xs text-gray-500">Ouvrez la pièce d’identité et le justificatif de domicile ci-dessus pour comparer.</p>}
          <ul className="mt-3 space-y-2">{comparisons.map(item => <li key={item.id} className={`rounded-xl border bg-white p-3 ${checks[item.id] === 'OK' ? 'border-green-200' : checks[item.id] === 'KO' ? 'border-red-200' : 'border-gray-100'}`}>
            <p className="text-xs text-gray-500">{item.label} — à retrouver {item.where}</p>
            <p className="mt-0.5 break-words text-lg font-bold text-haven-ink">{item.value}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={!item.ready} onClick={() => mark(item.id, 'OK')} aria-pressed={checks[item.id] === 'OK'} className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold disabled:opacity-40 ${checks[item.id] === 'OK' ? 'border-green-600 bg-green-600 text-white' : 'border-gray-200 text-haven-ink'}`}><Check size={14} />Identique</button>
              <button type="button" disabled={!item.ready} onClick={() => mark(item.id, 'KO')} aria-pressed={checks[item.id] === 'KO'} className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold disabled:opacity-40 ${checks[item.id] === 'KO' ? 'border-red-600 bg-red-600 text-white' : 'border-gray-200 text-haven-ink'}`}><X size={14} />Différent</button>
            </div>
          </li>)}</ul>
          {/* Phone: decisions as full-width buttons, easy to reach with a thumb. */}
          <div className="mt-4 flex flex-wrap gap-2 [&>*]:w-full sm:[&>*]:w-auto">
            {mismatches.length
              ? <>
                <Button onClick={() => void askCorrection()} disabled={processing} className="bg-haven-navy text-white">Demander une correction ({mismatches.length} point{mismatches.length > 1 ? 's' : ''})</Button>
                <Button variant="outline" onClick={() => onRefuse(refusalReason)} disabled={processing} className="text-red-700">Refuser le dossier</Button>
              </>
              : <Button onClick={onApprove} disabled={processing || !canApprove || !reviewConfirmed} className="bg-green-600 text-white hover:bg-green-700">{processing ? <Loader2 size={16} className="mr-2 animate-spin" /> : <UserCheck size={16} className="mr-2" />}Valider le profil</Button>}
            {status === 'PENDING' && !mismatches.length && <Button variant="outline" onClick={() => onRefuse()} disabled={processing} className="text-orange-700">Refuser le dossier</Button>}
          </div>
        </div>}

        {!isAdmin && <div className="mt-4 flex flex-wrap gap-2 [&>*]:w-full sm:[&>*]:w-auto">
          {status !== 'BANNED' && <Button variant="ghost" size="sm" onClick={onBan} disabled={processing} className="text-red-600"><Ban size={14} className="mr-1.5" />Bannir</Button>}
          {onException && <Button variant="ghost" size="sm" onClick={onException} className="text-amber-700">{user.verificationException ? 'Retirer la dérogation de test' : 'Validation exceptionnelle (test)'}</Button>}
        </div>}
        {user.verificationException && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Dérogation de test : {user.verificationException.reason}</p>}
      </div>
    </div>
    {zoom && <PhotoLightbox photos={[zoom]} initialIndex={0} onClose={() => setZoom(null)} />}
  </section>;
}
