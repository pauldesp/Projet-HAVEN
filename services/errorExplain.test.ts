import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainError, pageLabel } from './errorExplain';

test('technical errors get a plain explanation', () => {
  assert.equal(explainError('useLanguage must be used within a LanguageProvider', 'CLIENT').kind, 'CODE');
  assert.equal(explainError("null is not an object (evaluating 'dispatcher.useState')", 'CLIENT').kind, 'UPDATE');
  assert.equal(explainError('Importing a module script failed.', 'CLIENT').kind, 'UPDATE');
  const data = explainError("Cannot read properties of undefined (reading 'slice')", 'CLIENT');
  assert.equal(data.kind, 'DATA');
  assert.match(data.what, /« slice »/);
  assert.equal(explainError('Failed to fetch', 'CLIENT').kind, 'NETWORK');
  assert.equal(explainError('Missing or insufficient permissions.', 'CLIENT').kind, 'ACCESS');
  assert.equal(explainError('Something odd', 'SERVER').title, 'Erreur imprévue du serveur');
  assert.equal(pageLabel('#/payment/b-123'), 'la page de paiement');
  assert.equal(pageLabel('#/help'), 'la page Aide');
});
