import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import type { ErrorGroup } from '../services/errorTracking';
import { explainError, pageLabel } from '../services/errorExplain';
import { copyText } from '../services/share';

const when = (value?: string) => value ? new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

/** Everything needed to find the cause, in one block to paste in a message (no personal data: it is masked at recording). */
export function errorSummary(item: ErrorGroup) {
  return [`Erreur Haven ${item.id} (${item.source === 'CLIENT' ? 'site' : 'serveur'}, ${item.environment === 'development' ? 'développement' : item.environment || 'environnement inconnu'})`,
    `Message : ${item.message}`, item.context && `Contexte : ${item.context}`, item.path && `Page : ${item.path}`, item.where && `Code : ${item.where}`,
    item.release && `Version : ${item.release}`, item.browser && `Navigateur : ${item.browser}`, `Occurrences : ${item.count} (première ${item.firstAt}, dernière ${item.lastAt})`,
    item.stack && `Trace :\n${item.stack}`].filter(Boolean).join('\n');
}

/** Unexpected errors seen on the site and on the server, grouped; the team marks them resolved once fixed. */
export function AdminErrors() {
  const [errors, setErrors] = useState<ErrorGroup[] | null>(null);
  const [failed, setFailed] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [open, setOpen] = useState('');
  const load = useCallback(async () => {
    setFailed('');
    try {
      const response = await authenticatedFetch('/api/admin/errors');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Erreurs indisponibles.');
      setErrors(payload.errors);
    } catch (cause) { setFailed(cause instanceof Error ? cause.message : 'Erreurs indisponibles.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const resolve = async (id: string, resolved: boolean) => {
    try {
      const response = await authenticatedFetch(`/api/admin/errors/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify({ resolved }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Action impossible.');
      await load();
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
  };

  const visible = (errors || []).filter(item => showResolved || item.status === 'OPEN');
  const openCount = (errors || []).filter(item => item.status === 'OPEN').length;
  return <section className="space-y-3">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="font-bold text-haven-ink">Erreurs de l’application {openCount > 0 && <span className="ml-1 rounded-full bg-haven-red px-2 py-0.5 text-xs text-white">{openCount}</span>}</h3>
        <p className="text-sm text-gray-500">Erreurs imprévues sur le site (navigateurs des visiteurs) et sur le serveur, regroupées. En ligne, la première apparition d’une erreur envoie une alerte à l’équipe. Aucune donnée personnelle n’est conservée.</p>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={showResolved} onChange={event => setShowResolved(event.target.checked)} /> Afficher les résolues</label>
    </div>
    {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{failed}</p>}
    <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
      {visible.map(item => <li key={item.id} className="p-4 text-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <button type="button" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? '' : item.id)} className="min-w-0 text-left">
            {(() => { const advice = explainError(item.message, item.source); const page = pageLabel(item.path); return <>
              <p className="font-semibold text-haven-ink"><span className={item.status === 'OPEN' ? 'text-haven-red' : 'text-green-700'}>{item.status === 'OPEN' ? 'À traiter' : 'Résolue'}</span> · {advice.title}</p>
              <p className="text-xs text-gray-500">{item.source === 'CLIENT' ? 'Sur le site' : 'Sur le serveur'}{page ? `, ${page}` : ''} · {item.count} fois · dernière le {when(item.lastAt)}{item.count > 1 ? ` (première le ${when(item.firstAt)})` : ''}{item.browser ? ` · ${item.browser}` : ''}</p>
              <p className="mt-2 text-gray-700">{advice.what}</p>
              <p className="mt-1 text-gray-600"><span className="font-semibold text-haven-ink">Pour le visiteur : </span>{advice.impact}</p>
              <p className="mt-1 text-gray-600"><span className="font-semibold text-haven-ink">À faire : </span>{advice.todo}</p>
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
                {item.environment === 'development' && <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">Développement · n’existe pas sur le site en ligne</span>}
                <span>Référence <strong className="font-mono">{item.id}</strong></span>
                {item.where && <span>Code : <strong className="font-mono">{item.where}</strong></span>}
                {item.path && <span>Page : <span className="font-mono">{item.path}</span></span>}
                {item.release && <span>Version : <span className="font-mono">{item.release}</span></span>}
              </p>
              <p className="mt-2 break-words font-mono text-[11px] text-gray-400">{item.message}{item.context ? ` · ${item.context}` : ''}{open !== item.id && item.stack ? ' · détails techniques en cliquant' : ''}</p>
            </>; })()}
          </button>
          <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
          <button type="button" onClick={() => void copyText(errorSummary(item)).then(copied => copied ? toast.success('Détails copiés : collez-les dans votre message à Claude.') : toast.error('Copie impossible : faites plutôt une capture d’écran.'))} className="min-h-11 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink">Copier les détails</button>
          <button type="button" onClick={() => void resolve(item.id, item.status === 'OPEN')} className="min-h-11 shrink-0 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink">{item.status === 'OPEN' ? 'Marquer résolue' : 'Rouvrir'}</button>
          </div>
        </div>
        {open === item.id && item.stack && <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-gray-50 p-3 text-xs text-gray-600">{item.stack}</pre>}
      </li>)}
      {errors && !visible.length && <li className="p-8 text-center text-sm text-gray-500">Aucune erreur {showResolved ? 'enregistrée' : 'à traiter'}.</li>}
      {!errors && !failed && <li className="p-8 text-center text-sm text-gray-500">Chargement…</li>}
    </ul>
  </section>;
}
