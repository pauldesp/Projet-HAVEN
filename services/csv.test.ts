import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, toCsv } from './csv';

test('CSV cells are quoted only when needed and never run as formulas', () => {
  assert.equal(csvCell('Coloc Martin'), 'Coloc Martin');
  assert.equal(csvCell('Dupont; Jean'), '"Dupont; Jean"');
  assert.equal(csvCell('Il a dit "oui"'), '"Il a dit ""oui"""');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('-12.5'), '-12.5', 'a negative amount stays a number');
  assert.equal(csvCell(null), '');
});

test('a CSV starts with the byte-order mark and uses semicolons', () => {
  assert.equal(toCsv(['Nom', 'Ville'], [['Alice', 'Niort']]), '﻿Nom;Ville\r\nAlice;Niort');
});
