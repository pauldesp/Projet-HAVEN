import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateOwnerEarnings, SIMULATOR_DEFAULTS } from './ownerSimulator';

test('les revenus suivent les chambres, le prix, l’occupation et le ménage', () => {
  const result = simulateOwnerEarnings({ rooms: 3, nightlyPrice: 25, occupancy: 100, cleaningFee: 14, averageStayNights: 7, classicRentPerRoom: 450 });
  assert.equal(result.nightsPerMonth, 91);
  assert.equal(result.lodging, 2280);
  assert.equal(result.cleaning, 182);
  assert.equal(result.monthly, 2462);
  assert.equal(result.classic, 1350);
  assert.equal(result.difference, 1112);
  assert.equal(result.weeklyPerRoom, 175);
});

test('le seuil d’occupation qui égale la colocation classique est donné, ou absent s’il est inatteignable', () => {
  assert.equal(simulateOwnerEarnings({ ...SIMULATOR_DEFAULTS, cleaningFee: 0 }).breakEvenOccupancy, 60);
  assert.equal(simulateOwnerEarnings({ ...SIMULATOR_DEFAULTS, nightlyPrice: 10, cleaningFee: 0 }).breakEvenOccupancy, null);
});
