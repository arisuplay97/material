import test from 'node:test';
import assert from 'node:assert/strict';
import { kunciNama, kunciSumber, petaWarna, sumberCocok } from '../src/lib/jaringan.ts';

test('kunciNama: mengabaikan huruf besar, spasi, dan tanda baca', () => {
  assert.equal(kunciNama('TN II & AB'), 'tniiab');
  assert.equal(kunciNama(' Aik  Bone '), 'aikbone');
  for (const v of [null, undefined, '', '-', ' - ']) assert.equal(kunciNama(v), '');
});

test('petaWarna: warna tetap per nilai, tidak bergantung urutan data', () => {
  const a = petaWarna(['Sesere', 'Aik Bone', 'Penujak', 'aik bone', '-']);
  const b = petaWarna(['Penujak', 'Sesere', 'AIK BONE']);
  assert.equal(a.size, 3);
  assert.deepEqual([...a], [...b]);
  assert.equal(new Set(a.values()).size, 3);
});

test('sumberCocok: reservoir bernomor cocok dengan nama sumber di pipa', () => {
  assert.equal(kunciSumber('Rsv. Gerunung II'), 'rsvgerunung');
  assert.ok(sumberCocok('Rsv. Gerunung I', 'Rsv. Gerunung'));
  assert.ok(sumberCocok('Rsv. Gerunung II', 'Rsv. Gerunung'));
  assert.ok(sumberCocok('Rsv. Barabali', 'Rsv. Barebali'));
  assert.ok(sumberCocok('BPT. Benang Stokel', 'BPT. Benang Stokel &'));
  assert.equal(sumberCocok('Rsv. Bajur Baru', 'Rsv. Bajur Lama'), false);
  assert.equal(sumberCocok('Rsv. Gerunung I', 'Rsv. Lendang Gocek'), false);
  assert.equal(sumberCocok('Rsv. Penujak', 'Rsv. Pengadang'), false);
  assert.equal(sumberCocok('Rsv. Layari', '-'), false);
  assert.equal(sumberCocok('', ''), false);
});
