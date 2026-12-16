import test from 'node:test';
import assert from 'node:assert/strict';
import { mapDbfFieldNames } from '../src/lib/dbf-fields.ts';

test('pemetaan kolom DBF deterministik, unik, dan maksimal sepuluh karakter', () => {
  const keys = ['kode_wilayah', 'kode_kecamatan', 'nama-area', 'nama_area'];
  const first = mapDbfFieldNames(keys);
  const second = mapDbfFieldNames([...keys].reverse());
  assert.deepEqual([...first], [...second]);
  assert.equal(new Set(first.values()).size, keys.length);
  assert.ok([...first.values()].every((field) => field.length <= 10));
});
