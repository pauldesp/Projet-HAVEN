import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFromAddress } from '../components/FrenchAddressAutocomplete';

test('an address from the national base fills street, postcode and city', () => {
  const place = placeFromAddress({ properties: { id: '79191_3000_00004', label: '4 Rue Jeanne d’Arc 79000 Niort', name: '4 Rue Jeanne d’Arc', postcode: '79000', city: 'Niort', citycode: '79191' } });
  assert.deepEqual(place, { cityCode: '79191', fullAddress: '4 Rue Jeanne d’Arc 79000 Niort', address: '4 Rue Jeanne d’Arc', city: 'Niort', zipCode: '79000', country: 'France' });
});
