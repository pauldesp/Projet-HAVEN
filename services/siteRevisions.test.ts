import test from 'node:test';
import assert from 'node:assert/strict';
import { OWNER_LOGIN_PATH, needsOwnerSwitch, ownerPayoutExample, ownerPublishTarget } from './ownerEntry';
import { legalSections } from './legalToc';
import { cancellationAudience, helpMatches, helpQueryWords, shortcutTargets } from './helpSearch';
import { HELP_QUESTIONS } from '../pages/HelpPage';
import { SIMULATOR_DEFAULTS, earningsBreakdown, simulateOwnerEarnings } from './ownerSimulator';
import { recurringExample } from './recurringExample';
import { articlePageResponse, renderArticleList } from './articlePages';
import { UserRole } from '../types';

// Paul's instructions of 16 December 2026 (27 changes to the site).

test('un seul point d’entrée pour publier, et le changement de mode proposé au locataire connecté', () => {
  assert.equal(ownerPublishTarget(null), OWNER_LOGIN_PATH);
  assert.equal(ownerPublishTarget({ role: UserRole.TENANT }), OWNER_LOGIN_PATH);
  assert.equal(ownerPublishTarget({ role: UserRole.OWNER }), '/owner/publish');
  assert.equal(ownerPublishTarget({ role: UserRole.ADMIN }), '/owner/publish');
  assert.equal(OWNER_LOGIN_PATH, '/login?redirect=/owner/publish&role=OWNER');
  assert.equal(needsOwnerSwitch({ role: UserRole.TENANT }, 'OWNER', '/owner/publish'), true);
  assert.equal(needsOwnerSwitch({ role: UserRole.OWNER }, 'OWNER', '/owner/publish'), false);
  assert.equal(needsOwnerSwitch({ role: UserRole.TENANT }, null, '/owner/publish'), false);
  assert.equal(needsOwnerSwitch({ role: UserRole.TENANT }, 'OWNER', '/dashboard'), false);
  assert.equal(needsOwnerSwitch(null, 'OWNER', '/owner/publish'), false);
});

test('l’exemple propriétaire suit le taux de frais en vigueur', () => {
  assert.deepEqual(ownerPayoutExample(6, 22, 15, 0.15), { nights: 6, nightly: 22, cleaning: 15, lodging: 132, owner: 147, fee: 20, tenant: 167 });
  assert.equal(ownerPayoutExample(6, 22, 15, 0.2).fee, 26);
  assert.equal(ownerPayoutExample(6, 22, 15, 0.2).owner, 147);
});

test('le simulateur détaille nuits + ménage = total, sans changer le calcul', () => {
  const result = simulateOwnerEarnings(SIMULATOR_DEFAULTS);
  assert.deepEqual(earningsBreakdown(result), { nights: 1710, cleaning: 147, monthly: 1857 });
  for (const occupancy of [30, 55, 80, 100]) for (const nightlyPrice of [15, 33, 60]) {
    const other = simulateOwnerEarnings({ ...SIMULATOR_DEFAULTS, occupancy, nightlyPrice });
    const parts = earningsBreakdown(other);
    assert.equal(parts.nights + parts.cleaning, other.monthly);
    assert.ok(Math.abs(parts.nights - other.lodging) <= 1);
  }
});

test('sommaire des documents : ancres sur les titres numérotés, texte inchangé', () => {
  const html = '<h2><strong>Conditions à respecter</strong></h2><h3><strong>1. Objet</strong></h3><p>Texte</p><h2 id="x">2. Définitions</h2><h2></h2><h3>3) Rôle de&nbsp;HAVEN</h3><h3>1. Doublon</h3>';
  const { html: out, sections } = legalSections(html);
  assert.deepEqual(sections.map(section => [section.id, section.label]), [['section-1', '1. Objet'], ['section-2', '2. Définitions'], ['section-3', '3) Rôle de HAVEN']]);
  assert.match(out, /<h3 id="section-1" tabindex="-1"><strong>1\. Objet<\/strong><\/h3>/);
  assert.match(out, /<h2 id="section-2" tabindex="-1">2\. Définitions<\/h2>/);
  assert.equal(out.replace(/ id="section-\d+" tabindex="-1"/g, '').replace('<h2>2. Définitions', '<h2 id="x">2. Définitions'), html);
});

test('aide : synonymes et accents, raccourcis vers les bonnes réponses', () => {
  assert.deepEqual(helpQueryWords('Dépôt de garantie'), ['caution']);
  assert.deepEqual(helpQueryWords('code d’entrée'), ['acces']);
  assert.deepEqual(helpQueryWords("code d'entree"), ['acces']);
  const deposit = HELP_QUESTIONS.find(item => /caution/.test(item.q))!;
  const access = HELP_QUESTIONS.find(item => /codes d’accès/.test(item.q))!;
  assert.ok(helpMatches(deposit, 'depot de garantie'));
  assert.ok(helpMatches(deposit, 'DÉPÔT DE GARANTIE'));
  assert.ok(helpMatches(access, 'code d entrée'));
  assert.ok(helpMatches(access, 'Code d’entree'));
  assert.ok(!helpMatches(access, 'depot de garantie'));
  assert.deepEqual(shortcutTargets(HELP_QUESTIONS, 'deposit'), [deposit]);
  assert.deepEqual(shortcutTargets(HELP_QUESTIONS, 'access'), [access]);
  const cancel = shortcutTargets(HELP_QUESTIONS, 'cancel');
  assert.ok(cancel.length >= 3);
  assert.deepEqual(cancel.map(cancellationAudience), ['Locataire', 'Propriétaire', 'Propriétaire']);
});

test('guide récurrent : exemple fictif calculé avec l’échéancier réel', () => {
  const example = recurringExample();
  assert.equal(example.bookedOn, '2 mars 2027');
  assert.deepEqual(example.now.map(item => item.amount), [150, 150]);
  assert.equal(example.dueNow, 300);
  assert.deepEqual(example.later.map(item => [item.amount, item.date]), [[150, '21 mars 2027']]);
  assert.equal(example.now[1].date, '2 mars 2027');
});

test('articles : panne de lecture (503), erreur de rendu (500), liste vide avec un retour', async () => {
  const failed = await articlePageResponse(async () => { throw new Error('read'); }, () => ({ html: 'never' }), 'https://haven.test', '/articles');
  assert.equal(failed.status, 503);
  for (const text of ['Réessayer', 'Centre d’aide', 'Retour à Haven', 'href="/articles"']) assert.ok(failed.html.includes(text), text);
  let logged = 0;
  const broken = await articlePageResponse(async () => [], () => { throw new Error('render'); }, 'https://haven.test', '/articles', () => { logged += 1; });
  assert.equal(broken.status, 500);
  assert.equal(logged, 1);
  assert.ok(broken.html.includes('Retour à Haven'));
  const ok = await articlePageResponse(async () => [], () => ({ html: renderArticleList([], 'https://haven.test', []) }), 'https://haven.test', '/articles');
  assert.equal(ok.status, 200);
  assert.ok(ok.html.includes('Aucun article publié pour le moment'));
  assert.ok(ok.html.includes('Retour à Haven'));
  const notFound = await articlePageResponse(async () => [], () => ({ html: 'absent', status: 404 }), 'https://haven.test', '/articles/x');
  assert.equal(notFound.status, 404);
});
