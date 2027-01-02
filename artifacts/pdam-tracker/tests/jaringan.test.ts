import test from 'node:test';
import assert from 'node:assert/strict';
import { lengkapiDiameterQgis, bahanPipa, kelasPipa, kunciBarisPipa, kunciBarisTitik, LABEL_TANPA_DATA, WARNA_TANPA_DATA, kunciNama, kunciSumber, legendaPipa, petaWarna, sumberCocok, tempelPelanggan, ringkasAset, LABEL_BELUM_DIDATA } from '../src/lib/jaringan.ts';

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

test('tempelPelanggan: pipa terdekat, jarak ke garis, ragu, jauh, dan koordinat tidak sah', () => {
  // 0,001 derajat bujur di lintang -8,7 sekitar 110 m; 0,001 derajat lintang sekitar 110,5 m.
  const pipa = [
    { garis: [[116.300, -8.700], [116.310, -8.700]], spam: 'Aik Bone', sumber: 'Rsv. Gerunung' },
    { garis: [[116.300, -8.702], [116.310, -8.702]], spam: 'Sesere', sumber: 'BPT. Sade' },
    { garis: [[116.300, -8.7001], [116.310, -8.7001]], spam: ' aik bone ', sumber: 'Rsv. Gerunung' },
  ];
  const [dekat, tengahGaris, tengah, jauh, kosong, nol] = tempelPelanggan(
    [
      { lat: -8.7002, lng: 116.305 },
      { lat: -8.6995, lng: 116.305 },
      { lat: -8.7010, lng: 116.305 },
      { lat: -8.7100, lng: 116.305 },
      { lat: NaN, lng: 116.305 },
      { lat: 0, lng: 0 },
    ],
    pipa,
  );
  // Pipa ketiga (11 m) lebih dekat dari yang pertama (22 m); SPAM yang sama tidak membuat ragu.
  assert.equal(dekat!.status, 'yakin');
  assert.equal(dekat!.spam, 'aik bone');
  assert.ok(Math.abs(dekat!.jarak! - 11.05) < 0.5, String(dekat!.jarak));
  // Jarak dihitung ke garis, bukan ke ujung pipa yang berjarak lebih dari 500 m.
  assert.ok(Math.abs(tengahGaris!.jarak! - 55.3) < 1, String(tengahGaris!.jarak));
  assert.equal(tengahGaris!.sumber, 'Rsv. Gerunung');
  // Titik kaki ada di garis pipa yang ditunjuk, sejauh jarak yang dilaporkan dari pelanggan.
  assert.equal(dekat!.pipa, 2);
  const [kLng, kLat] = dekat!.kaki!;
  const jarakKaki = Math.hypot((kLng - 116.305) * 111320 * Math.cos((-8.7 * Math.PI) / 180), (kLat - -8.7002) * 110540);
  assert.ok(Math.abs(jarakKaki - dekat!.jarak!) < 0.5, String(jarakKaki));
  // Di tengah dua SPAM: tetap ditempelkan, tapi ditandai ragu.
  assert.equal(tengah!.status, 'ragu');
  assert.deepEqual(jauh, { status: 'jauh', spam: '', sumber: '', jarak: null, pipa: -1, kaki: null });
  assert.equal(kosong, null);
  assert.equal(nol, null);
  assert.equal(tempelPelanggan([{ lat: -8.7, lng: 116.305 }], [])[0]!.status, 'jauh');
});

test('ringkasAset: per SPAM, bahan, kondisi, dan kolom kosong tidak ditebak', () => {
  const r = ringkasAset(
    [
      { spam: 'Aik Bone', bahan: 'PVC', kelas: 'retikulasi', km: 1.5, kondisi: 'Baik', tahun: 2016 },
      { spam: 'aik bone', bahan: '', kelas: 'transmisi', km: 2, kondisi: '', tahun: null },
      { spam: '', bahan: 'HDPE', kelas: 'distribusi', km: 0.5, kondisi: '-', tahun: null },
    ],
    [
      { kategori: 'valve', label: 'Katup Valve (Gate)', spam: 'Aik Bone', kondisi: 'baik', kapasitas: null },
      { kategori: 'valve', label: 'Katup Valve (Gate)', spam: 'Aik Bone', kondisi: 'Baik', kapasitas: null },
      { kategori: 'valve', label: 'Katup Valve (Gate)', spam: '', kondisi: '', kapasitas: null },
      { kategori: 'reservoir', label: 'Reservoir Air', spam: 'Aik Bone', kondisi: 'Rusak', kapasitas: 75 },
      { kategori: 'reservoir', label: 'Reservoir Air', spam: 'Sesere', kondisi: 'Baik', kapasitas: null },
    ],
    new Map([['Aik Bone', 40], ['Penujak', 3]]),
  );
  assert.deepEqual(r.spam.map((s) => s.nama), ['Aik Bone', 'Sesere', 'Penujak', LABEL_TANPA_DATA]);
  assert.deepEqual(r.spam[0], { nama: 'Aik Bone', ruas: 2, km: 3.5, valve: 2, reservoir: 1, kapasitas: 75, pelanggan: 40 });
  assert.equal(r.spam[3].valve, 1);
  assert.deepEqual(r.kelas.transmisi, { ruas: 1, km: 2 });
  assert.deepEqual(r.bahan.map((b) => b.label), ['PVC', 'HDPE', LABEL_TANPA_DATA]);
  assert.deepEqual(r.kondisiValve, [{ label: 'Baik', jumlah: 2 }, { label: LABEL_BELUM_DIDATA, jumlah: 1 }]);
  assert.deepEqual(r.kondisiReservoir.map((b) => b.label).sort(), ['Baik', 'Rusak']);
  assert.deepEqual(r.kosong, { spam: 1, bahan: 1, kondisi: 2, tahun: 2 });
  assert.equal(r.ruas, 3);
  assert.equal(r.km, 4);
});

test('impor pipa lokal menyamakan inci QGIS, mempertahankan mm dan mengabaikan aksesori', () => {
  const data: Array<Record<string, unknown>> = [
    { diameter: '12' }, { diameter: '1,5' }, { dia: '0,75' }, { diameter: '4' },
    { diameter: '4', diameter_mm: 63 }, { diameter: '250' }, { diameter: '32 mm' }, { diameter: '-' },
  ];
  const fitur = data.map((properties, i) => ({
    geometry: { type: i % 2 ? 'MultiLineString' : 'LineString' }, properties,
  }));
  const valve = { geometry: { type: 'Point' }, properties: { diameter: '4' } };
  lengkapiDiameterQgis([...fitur, valve, { geometry: null }]);
  lengkapiDiameterQgis(fitur);
  assert.deepEqual(data.map(p => p.diameter_mm), [305, 38, 19, 102, 63, 250, 32, undefined]);
  assert.deepEqual(valve.properties, { diameter: '4' });
});
