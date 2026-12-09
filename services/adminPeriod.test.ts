import test from 'node:test';
import assert from 'node:assert/strict';
import { periodPresets, shiftPeriod } from '../components/AdminPeriodPicker';

test('ready-made periods end the day after their last day', () => {
  const byId = Object.fromEntries(periodPresets('2026-12-09').map(item => [item.id, item.period]));
  assert.deepEqual(byId.D7, { from: '2026-12-03', to: '2026-12-10' });
  assert.deepEqual(byId.LAST_MONTH, { from: '2026-11-01', to: '2026-12-01' });
  assert.deepEqual(byId.QUARTER, { from: '2026-10-01', to: '2027-01-01' });
  assert.deepEqual(byId.LAST_WEEK, { from: '2026-11-30', to: '2026-12-07' });
  assert.deepEqual(byId.M12, { from: '2026-01-01', to: '2027-01-01' });
});

test('arrows move to the previous or next period of the same length', () => {
  assert.deepEqual(shiftPeriod({ from: '2026-12-01', to: '2027-01-01' }, -1), { from: '2026-11-01', to: '2026-12-01' });
  assert.deepEqual(shiftPeriod({ from: '2026-01-01', to: '2027-01-01' }, 1), { from: '2027-01-01', to: '2028-01-01' });
  assert.deepEqual(shiftPeriod({ from: '2026-12-03', to: '2026-12-10' }, -1), { from: '2026-11-26', to: '2026-12-03' });
});
