import test from 'node:test';
import assert from 'node:assert/strict';
import { bahanPipa, kelasPipa, kunciBarisPipa, kunciBarisTitik, LABEL_TANPA_DATA, WARNA_TANPA_DATA, kunciNama, kunciSumber, legendaPipa, petaWarna, sumberCocok } from '../src/lib/jaringan.ts';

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

test('legendaPipa: menjumlah per nilai, warna sama dengan petaWarna, "Tanpa data" paling akhir', () => {
  const pipa = [
    { nilai: '', km: 50 },
    { nilai: 'Aik Bone', km: 2 },
    { nilai: 'TN II & AB', km: 5 },
    { nilai: 'aik bone', km: 1.5 },
  ];
  const baris = legendaPipa(pipa);
  const warna = petaWarna(pipa.map((p) => p.nilai));
  assert.deepEqual(
    baris.map((b) => [b.label, b.ruas, b.km, b.warna]),
    [
      ['TN II & AB', 1, 5, warna.get('tniiab')],
      ['Aik Bone', 2, 3.5, warna.get('aikbone')],
      [LABEL_TANPA_DATA, 1, 50, WARNA_TANPA_DATA],
    ],
  );
  assert.deepEqual(legendaPipa([]), []);
});

test('bahanPipa: melewati kelas jaringan dan "-", menyatukan huruf besar-kecil', () => {
  assert.equal(bahanPipa([undefined, '-', 'PVC']), 'PVC');
  assert.equal(bahanPipa(['Ductile']), bahanPipa(['DUCTILE']));
  assert.equal(bahanPipa(['-', 'Distribusi']), '');
  assert.equal(bahanPipa([]), '');
});

test('kelasPipa dan kunci baris legenda', () => {
  assert.equal(kelasPipa('', 200), 'transmisi');
  assert.equal(kelasPipa('', 110), 'distribusi');
  assert.equal(kelasPipa('', 90), 'retikulasi');
  assert.equal(kelasPipa('Pipa Transmisi', 50), 'transmisi');
  assert.equal(kunciBarisPipa('bawaan', 'transmisi', 'Aik Bone'), 'pipa:bawaan:transmisi');
  assert.equal(kunciBarisPipa('spam', 'transmisi', 'TN II & AB'), 'pipa:spam:tniiab');
  assert.equal(kunciBarisPipa('spam', 'distribusi', ''), 'pipa:spam:');
  assert.equal(kunciBarisTitik('reservoir'), 'titik:reservoir');
});
