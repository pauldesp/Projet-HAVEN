/**
 * Help search (Paul's instructions of 16 December 2026, points 22 and 23): accents and case are ignored, and the
 * words visitors use are matched with Haven's own: "dépôt de garantie" finds the deposit ("caution"),
 * "code d'entrée" finds the access instructions.
 */
export const normalizeHelpText = (text: string) => text.toLocaleLowerCase('fr').normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[’'`´-]/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

const SYNONYMS: [RegExp, string][] = [
  [/\bdepots? de garantie\b/g, 'caution'],
  [/\bdepots?\b/g, 'caution'],
  [/\bcodes? d entree\b/g, 'acces'],
  [/\bcodes? (de la porte|d acces|de la boite a cles)\b/g, 'acces'],
  [/\bconsignes? d (acces|entree|arrivee)\b/g, 'acces'],
  [/\bcles\b/g, 'acces'],
];

/** The words of a query, after the synonyms are applied. */
export function helpQueryWords(query: string): string[] {
  let text = normalizeHelpText(query);
  for (const [pattern, word] of SYNONYMS) text = text.replace(pattern, word);
  return text.split(' ').filter(Boolean);
}

export function helpMatches(item: { q: string; a: string }, query: string): boolean {
  const words = helpQueryWords(query);
  const text = normalizeHelpText(`${item.q} ${item.a}`);
  return words.every(word => text.includes(word));
}

/** The three shortcuts under the search field, each opening the answers it targets. */
export type HelpShortcut = { id: 'cancel' | 'access' | 'deposit'; label: string };
export const HELP_SHORTCUTS: HelpShortcut[] = [
  { id: 'cancel', label: 'Annuler un séjour' },
  { id: 'access', label: 'Retrouver mes accès' },
  { id: 'deposit', label: 'Comprendre la caution' },
];

/** Questions a shortcut opens: found by their wording, so that questions edited in the back office still match. */
export function shortcutTargets<T extends { theme: string; q: string }>(questions: T[], shortcut: HelpShortcut['id']): T[] {
  const q = (item: T) => normalizeHelpText(item.q);
  if (shortcut === 'cancel') return questions.filter(item => /annul/.test(q(item)));
  if (shortcut === 'access') return questions.filter(item => /\bacces\b|code/.test(q(item))).slice(0, 1);
  return questions.filter(item => /caution|depot/.test(q(item))).slice(0, 1);
}

/** Who a cancellation question is about: the tenant's own cancellation, or the owner's. */
export function cancellationAudience(item: { theme: string; q: string }): 'Locataire' | 'Propriétaire' | null {
  const q = normalizeHelpText(item.q);
  if (!/annul/.test(q)) return null;
  return item.theme === 'OWNER' ? 'Propriétaire' : /proprietaire annule/.test(q) ? 'Propriétaire' : 'Locataire';
}
