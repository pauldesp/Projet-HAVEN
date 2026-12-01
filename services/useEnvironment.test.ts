import { test } from 'node:test';
import assert from 'node:assert/strict';
import { environmentLabel } from './useEnvironment';

test('only production with live Stripe keys is shown as real', () => {
  assert.deepEqual(environmentLabel({ env: 'production', paymentMode: 'STRIPE', stripeTest: false }), { live: true, label: 'Production · paiements réels' });
  assert.equal(environmentLabel({ env: 'production', paymentMode: 'STRIPE', stripeTest: true }).live, false);
  assert.equal(environmentLabel({ env: 'development', paymentMode: 'STRIPE', stripeTest: true }).label, 'Environnement de test · Stripe en mode test');
  assert.equal(environmentLabel({}).label, 'Environnement de test · paiements simulés');
});
