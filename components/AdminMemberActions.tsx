import { statusWord } from '../services/adminLabels';
import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { SANCTION_LABELS, type SanctionKind } from '../services/flatshare';
import { askConfirm, askText } from './HavenDialogs';

/**
 * Lot 6, in the member file: sanctions (warning, suspension of 7 or 30 days lifted by itself, permanent ban) with
 * their history, account actions (sign out everywhere, password reset link), and a read-only view of what the
 * member sees in their space.
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const day = (value?: string) => value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
type Sanction = { id: string; kind: SanctionKind | 'LIFTED'; reason: string; at: string; adminName: string; until?: string };
type Preview = { stays: { id: string; listingTitle: string; roomName: string; startDate: string; endDate: string; status: string; paymentStatus?: string; totalPrice: number }[]; listings: { id: string; title: string; city: string; status: string; rejectionReason: string | null }[]; requests: { id: string; number: string; title: string; status: string }[]; deposits: { bookingId: string; listingTitle: string; requestedCents: number; status: string }[] };

const CONSEQUENCES: Record<SanctionKind, string[]> = {
  WARNING: ['Le membre reçoit un avertissement écrit avec le motif, dans « Mes demandes » et par e-mail.', 'Son compte reste actif ; il peut répondre pour contester.'],
  SUSPEND_7: ['Le membre est déconnecté partout et ne peut ni réserver ni publier pendant 7 jours.', 'Ses séjours déjà réservés ne sont pas annulés ; le compte se réactive tout seul.', 'Il reçoit le motif et peut contester en répondant.'],
  SUSPEND_30: ['Le membre est déconnecté partout et ne peut ni réserver ni publier pendant 30 jours.', 'Ses séjours déjà réservés ne sont pas annulés ; le compte se réactive tout seul.', 'Il reçoit le motif et peut contester en répondant.'],
  BAN: ['Le compte est fermé définitivement : le membre est déconnecté et ne peut plus se connecter.', 'Il reçoit le motif par e-mail et peut contester par le formulaire de contact.', 'Les séjours en cours ne sont pas annulés automatiquement : vérifiez-les dans Réservations.'],
};

export function AdminMemberActions({ userId, status, suspendedUntil, canWrite }: { userId: string; status?: string; suspendedUntil?: string; canWrite: boolean }) {
  const [history, setHistory] = useState<Sanction[] | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setHistory((await call(`/api/admin/users/${encodeURIComponent(userId)}/sanctions`)).sanctions); } catch { setHistory([]); } }, [userId]);
  useEffect(() => { void load(); }, [load]);
  const sanction = async (kind: SanctionKind) => {
    const reason = await askText({ title: SANCTION_LABELS[kind], label: 'Motif (transmis au membre)', multiline: true, minLength: 3, confirmLabel: 'Confirmer', danger: kind !== 'WARNING', consequences: CONSEQUENCES[kind] });
    if (!reason) return;
    setBusy(kind);
    try { setHistory((await call(`/api/admin/users/${encodeURIComponent(userId)}/sanctions`, { kind, reason })).sanctions); toast.success(`${SANCTION_LABELS[kind]} enregistré${kind === 'WARNING' ? '' : 'e'}.`); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const lift = async () => {
    const reason = await askText({ title: 'Lever la sanction', label: 'Motif (journal)', confirmLabel: 'Lever', consequences: ['Le compte retrouve son état d’avant la sanction.', 'Le membre n’est pas prévenu automatiquement : répondez-lui dans son dossier de recours si besoin.'] });
    if (!reason) return;
    setBusy('lift');
    try { setHistory((await call(`/api/admin/users/${encodeURIComponent(userId)}/sanctions`, { lift: true, reason })).sanctions); toast.success('Sanction levée.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const account = async (action: 'SIGN_OUT' | 'PASSWORD_RESET') => {
    if (!await askConfirm(action === 'SIGN_OUT'
      ? { title: 'Déconnecter ce membre partout ?', confirmLabel: 'Déconnecter', consequences: ['Toutes ses sessions (téléphone, ordinateur) sont fermées ; il devra se reconnecter.', 'Utile en cas de doute sur l’accès à son compte.'] }
      : { title: 'Envoyer un lien de réinitialisation ?', confirmLabel: 'Envoyer', consequences: ['Le membre reçoit un e-mail pour choisir un nouveau mot de passe.', 'Rien ne change tant qu’il n’utilise pas le lien.'] })) return;
    setBusy(action);
    try { await call(`/api/admin/users/${encodeURIComponent(userId)}/account-action`, { action }); toast.success(action === 'SIGN_OUT' ? 'Membre déconnecté de tous ses appareils.' : 'Lien envoyé.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const sanctioned = status === 'SUSPENDED' || status === 'BANNED';
  return <div className="space-y-4">
    <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
      <h5 className="font-bold text-haven-ink">Sanctions</h5>
      {status === 'SUSPENDED' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Compte suspendu jusqu’au {day(suspendedUntil)}.</p>}
      {status === 'BANNED' && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Compte banni.</p>}
      {canWrite && <div className="flex flex-wrap gap-2">
        {(['WARNING', 'SUSPEND_7', 'SUSPEND_30', 'BAN'] as SanctionKind[]).filter(kind => kind === 'WARNING' || !sanctioned).map(kind => <button key={kind} type="button" disabled={!!busy} onClick={() => void sanction(kind)}
          className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${kind === 'BAN' ? 'border-red-100 text-haven-red' : 'border-gray-200 text-haven-ink'}`}>{busy === kind && <Loader2 size={14} className="mr-1 inline animate-spin" />}{SANCTION_LABELS[kind]}</button>)}
        {sanctioned && <button type="button" disabled={!!busy} onClick={() => void lift()} className="min-h-11 rounded-xl bg-haven-navy px-3 text-sm font-semibold text-white">Lever la sanction</button>}
      </div>}
      {history && (history.length ? <ul className="space-y-1 text-sm">{[...history].sort((a, b) => String(b.at).localeCompare(String(a.at))).map(item => <li key={item.id}><span className="text-gray-500">{day(item.at)} · {item.adminName} · </span>{item.kind === 'LIFTED' ? 'Sanction levée' : SANCTION_LABELS[item.kind]}{item.until ? ` (jusqu’au ${day(item.until)})` : ''} : {item.reason}</li>)}</ul>
        : <p className="text-sm text-gray-500">Aucune sanction.</p>)}
      <p className="text-xs text-gray-500">Le recours passe par le support : l’avertissement ou la suspension ouvre un dossier dans « Mes demandes », où le membre peut répondre.</p>
    </div>
    {canWrite && <div className="space-y-2 rounded-2xl border border-gray-100 p-4">
      <h5 className="font-bold text-haven-ink">Accès au compte</h5>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => void account('SIGN_OUT')} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Déconnecter de tous les appareils</button>
        <button type="button" disabled={!!busy} onClick={() => void account('PASSWORD_RESET')} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Envoyer un lien de réinitialisation</button>
      </div>
    </div>}
    <div className="space-y-2 rounded-2xl border border-gray-100 p-4">
      <h5 className="font-bold text-haven-ink">Ce que le membre voit dans son espace</h5>
      {!preview ? <button type="button" onClick={() => void call(`/api/admin/users/${encodeURIComponent(userId)}/preview`).then(setPreview).catch(cause => toast.error(cause.message))} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Afficher (lecture seule)</button>
        : <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><p className="font-semibold text-haven-ink">Mes séjours ({preview.stays.length})</p><ul className="text-xs text-gray-600">{preview.stays.slice(0, 8).map(item => <li key={item.id}>{item.listingTitle} · {item.startDate} → {item.endDate} · {item.status === 'CANCELLED' ? 'annulé' : item.paymentStatus === 'PAID' ? 'payé' : 'à payer'}</li>)}</ul></div>
          <div><p className="font-semibold text-haven-ink">Mes annonces ({preview.listings.length})</p><ul className="text-xs text-gray-600">{preview.listings.map(item => <li key={item.id}>{item.title} · {statusWord(item.status)}{item.rejectionReason ? ` · ${item.rejectionReason}` : ''}</li>)}</ul></div>
          <div><p className="font-semibold text-haven-ink">Mes demandes ({preview.requests.length})</p><ul className="text-xs text-gray-600">{preview.requests.map(item => <li key={item.id}>{item.number} · {item.title} · {statusWord(item.status)}</li>)}</ul></div>
          <div><p className="font-semibold text-haven-ink">Cautions ({preview.deposits.length})</p><ul className="text-xs text-gray-600">{preview.deposits.map(item => <li key={item.bookingId}>{item.listingTitle} · {formatEuros(item.requestedCents / 100)} · {statusWord(item.status)}</li>)}</ul></div>
        </div>}
    </div>
  </div>;
}
