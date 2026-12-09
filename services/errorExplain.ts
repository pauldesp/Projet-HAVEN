/**
 * Plain-French reading of a technical error, for the back office: what happened, what the visitor saw, and what
 * to do. The technical message stays available below it for the person who fixes the code.
 */
export type ErrorAdvice = { title: string; what: string; impact: string; todo: string; kind: 'UPDATE' | 'NETWORK' | 'CODE' | 'DATA' | 'ACCESS' | 'UNKNOWN' };

const PAGES: [RegExp, string][] = [
  [/^#?\/?$/, 'l’accueil'], [/#\/search/, 'la recherche'], [/#\/listing\//, 'une fiche logement'], [/#\/payment\//, 'la page de paiement'],
  [/#\/login|#\/register/, 'la connexion'], [/#\/help|#\/faq/, 'la page Aide'], [/#\/owner\/dashboard/, 'l’espace propriétaire'], [/#\/owner\/edit|#\/owner\/new/, 'l’édition d’une annonce'],
  [/#\/dashboard/, 'l’espace locataire'], [/#\/account/, 'Mon compte'], [/#\/admin/, 'le back-office'], [/#\/messages|#\/inbox/, 'la messagerie'], [/#\/support/, 'Mes demandes'],
];

/** "la page de paiement" from "#/payment/b-123". */
export function pageLabel(path?: string) {
  if (!path) return '';
  const found = PAGES.find(([pattern]) => pattern.test(path));
  return found ? found[1] : `la page ${path}`;
}

export function explainError(message: string, source: 'CLIENT' | 'SERVER' | string): ErrorAdvice {
  const text = message || '';
  if (/importing a module script failed|failed to fetch dynamically imported module|error loading dynamically imported module|chunkloaderror|loading chunk \d+ failed/i.test(text)) return {
    kind: 'UPDATE', title: 'Une partie du site n’a pas pu se charger',
    what: 'Le navigateur n’a pas réussi à télécharger un morceau du site. Cela arrive surtout juste après une mise à jour (la page était ouverte sur l’ancienne version) ou avec une connexion instable.',
    impact: 'Le visiteur a vu une page incomplète ou une erreur ; recharger la page suffit en général.',
    todo: 'Rien à corriger si cela reste rare après une mise en ligne. Si elle revient souvent, signalez-la.',
  };
  if (/dispatcher\.use|invalid hook call|null is not an object \(evaluating '.*use(State|Context|Ref|Effect)|reading 'use(State|Context|Ref|Effect|Memo|Callback|Reducer)'/i.test(text)) return {
    kind: 'UPDATE', title: 'Page restée ouverte pendant une mise à jour',
    what: 'Le navigateur mélangeait l’ancienne et la nouvelle version du site (fréquent pendant le développement ou juste après une mise en ligne).',
    impact: 'L’écran du visiteur s’est figé ou affiché en erreur ; un rechargement règle le problème.',
    todo: 'Marquez-la résolue si elle ne revient pas ; à signaler si elle réapparaît sans mise à jour récente.',
  };
  if (/must be used within a? ?\w*Provider/i.test(text)) return {
    kind: 'CODE', title: 'Un élément de la page s’est affiché sans ses réglages',
    what: `Un composant (${text.match(/use\w+/)?.[0] || 'du site'}) a été affiché en dehors de la partie du site qui lui fournit ses réglages (langue, compte…). C’est une erreur de programmation.`,
    impact: 'La page concernée n’a pas pu s’afficher pour le visiteur.',
    todo: 'À corriger dans le code : demandez la correction en indiquant la page.',
  };
  const field = text.match(/reading '([^']+)'|evaluating '[^']*\.([a-zA-Z_]+)'|undefined is not an object/);
  if (/cannot read propert|undefined is not an object|null is not an object|is not a function|is undefined/i.test(text)) return {
    kind: 'DATA', title: 'Une information attendue manquait',
    what: `La page attendait une donnée qui était vide${field?.[1] || field?.[2] ? ` (« ${field[1] || field[2]} »)` : ''}. Souvent un enregistrement ancien ou incomplet (annonce, réservation, profil) que l’écran ne savait pas lire.`,
    impact: 'Le visiteur a vu un écran en erreur à cet endroit.',
    todo: 'À corriger dans le code pour qu’il supporte les données incomplètes ; vérifiez aussi l’enregistrement concerné si la page l’indique.',
  };
  if (/failed to fetch|networkerror|load failed|network request failed|err_internet|timeout|timed out|unavailable/i.test(text)) return {
    kind: 'NETWORK', title: 'Connexion interrompue',
    what: 'Le site n’a pas pu joindre le serveur ou la base de données (réseau du visiteur, coupure passagère).',
    impact: 'Une action n’a pas abouti ; le visiteur a pu réessayer.',
    todo: 'Rien à faire si c’est isolé. Si beaucoup d’erreurs arrivent en même temps, vérifiez l’état du serveur dans Surveillance.',
  };
  if (/permission[- ]denied|missing or insufficient permissions|unauthorized|403/i.test(text)) return {
    kind: 'ACCESS', title: 'Accès refusé par la base de données',
    what: 'Une lecture ou une écriture a été refusée par les règles de sécurité. Soit le visiteur n’avait pas le droit (normal), soit une règle est trop stricte.',
    impact: 'L’action du visiteur a échoué.',
    todo: 'À vérifier si l’action aurait dû être permise : signalez-la avec la page indiquée.',
  };
  if (/quota|resource[- ]exhausted/i.test(text)) return {
    kind: 'ACCESS', title: 'Limite de la base de données atteinte',
    what: 'Le quota d’utilisation de la base a été dépassé.',
    impact: 'Le site peut ne plus répondre tant que la limite est atteinte.',
    todo: 'Vérifiez le paiement à l’usage et le budget dans la console Firebase.',
  };
  return {
    kind: 'UNKNOWN', title: source === 'SERVER' ? 'Erreur imprévue du serveur' : 'Erreur imprévue sur le site',
    what: 'Une erreur technique non reconnue s’est produite.',
    impact: source === 'SERVER' ? 'Une action ou une tâche automatique du serveur a échoué.' : 'Le visiteur a pu voir un message d’erreur.',
    todo: 'À transmettre pour analyse avec le message technique ci-dessous.',
  };
}
