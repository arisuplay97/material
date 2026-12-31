export type KoordinatJaringan = [number, number];

export interface FiturJaringan {
  type?: string;
  id?: string | number;
  geometry?: {
    type?: string;
    coordinates?: any;
  } | null;
  properties?: Record<string, any>;
}

export interface TitikJaringan {
  id: string;
  nama: string;
  nodeId: string;
}

export interface RuasJaringan {
  id: number;
  pipaId: string;
  dari: string;
  ke: string;
  meter: number;
}

export interface SimpulJaringan {
  id: string;
  koordinat: KoordinatJaringan;
  sumber: TitikJaringan[];
  valve: TitikJaringan[];
}

export interface GrafJaringan {
  simpul: Map<string, SimpulJaringan>;
  ruas: RuasJaringan[];
  sambungan: Map<string, RuasJaringan[]>;
  sumber: TitikJaringan[];
  valve: TitikJaringan[];
}

export type StatusAnalisisJaringan = 'ok' | 'tanpa-sumber' | 'tidak-terhubung' | 'tidak-ditemukan';

export interface HasilAnalisisJaringan {
  status: StatusAnalisisJaringan;
  mode: 'valve' | 'pipa-putus';
  targetId: string;
  targetNama: string;
  pipaTerdampak: string[];
  valveDitutup: TitikJaringan[];
  sumberTerhubung: TitikJaringan[];
  ruasAreaIsolasi: string[];
  totalKm: number;
  alasan: string[];
  pesan: string;
}

interface TitikPeran extends TitikJaringan {
  koordinat: KoordinatJaringan;
  jenis: 'sumber' | 'valve';
}

interface Potongan {
  id: number;
  bagian: BagianPipa;
  jarak: number;
  koordinat: KoordinatJaringan;
  x: number;
  y: number;
  sumber: TitikJaringan[];
  valve: TitikJaringan[];
}

interface BagianPipa {
  id: number;
  pipaId: string;
  pipaNama: string;
  koordinat: KoordinatJaringan[];
  titikX: number[];
  titikY: number[];
  akumulasi: number[];
  potongan: Potongan[];
}

interface SegmenMentah {
  id: number;
  bagian: BagianPipa;
  indeks: number;
  awal: number;
  panjang: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lng1: number;
  lat1: number;
  lng2: number;
  lat2: number;
}

const SEL_SEGMENT = 10;
const TOLERANSI_TEMU = 1;
const TOLERANSI_SNAP_SALURAN = 30;
const TOLERANSI_SNAP_VALVE = 5;

function koordinatSah(value: unknown): value is KoordinatJaringan {
  if (!Array.isArray(value) || value.length < 2) return false;
  const [lng, lat] = value;
  return Number.isFinite(Number(lng)) && Number.isFinite(Number(lat))
    && Math.abs(Number(lng)) <= 180 && Math.abs(Number(lat)) <= 90;
}

function jarak(x1: number, y1: number, x2: number, y2: number) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function buatIdFitur(feature: FiturJaringan, index: number, prefixes: string[]) {
  for (const value of prefixes) {
    const candidate = feature.properties?.[value];
    if (candidate !== null && candidate !== undefined && String(candidate).trim()) return String(candidate);
  }
  if (feature.id !== null && feature.id !== undefined) return String(feature.id);
  return `fitur-${index + 1}`;
}

function namaFitur(feature: FiturJaringan, fallback: string) {
  return String(
    feature.properties?.nama_jalur
    ?? feature.properties?.nama_aksesoris
    ?? feature.properties?.nama
    ?? feature.properties?.kode_pipa
    ?? feature.properties?.kode_aksesoris
    ?? feature.properties?.kode
    ?? fallback,
  );
}

function peranTitik(properties: Record<string, any>): 'sumber' | 'valve' | null {
  const teks = [
    properties.kategori,
    properties._kat,
    properties.jenis,
    properties.tipe,
    properties.type,
    properties.nama,
    properties.nama_aksesoris,
    properties.layer_source,
    properties.layer,
  ].map((value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ')).join(' ');
  if (/\breservoir\b|\bbpt\b|\bsumber\b|\bipa\b|\bintake\b|mata air|air baku|tandon|waduk/.test(teks)) {
    return 'sumber';
  }
  if (/\bvalve\b|\bkatup\b/.test(teks)) return 'valve';
  return null;
}

function idTitik(feature: FiturJaringan, index: number, jenis: 'sumber' | 'valve') {
  return buatIdFitur(
    feature,
    index,
    jenis === 'valve'
      ? ['kode_aksesoris', 'id', 'kode', 'nama_aksesoris', 'nama']
      : ['id', 'kode_aksesoris', 'kode', 'nama_aksesoris', 'nama'],
  );
}

function namaTitik(feature: FiturJaringan, fallback: string) {
  return String(
    feature.properties?.nama_aksesoris
    ?? feature.properties?.nama
    ?? feature.properties?.name
    ?? feature.properties?.kode_aksesoris
    ?? feature.properties?.kode
    ?? fallback,
  );
}

function buatIdSimpul(potongan: Potongan[]) {
  const parents = new Map<number, number>();
  for (const cut of potongan) parents.set(cut.id, cut.id);
  const find = (id: number): number => {
    const parent = parents.get(id);
    if (parent === undefined || parent === id) return id;
    const root = find(parent);
    parents.set(id, root);
    return root;
  };
  const gabung = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parents.set(rootB, rootA);
  };
  return { find, gabung };
}

export function bangunGrafJaringan(
  fiturPipa: FiturJaringan[],
  fiturTitik: FiturJaringan[],
): GrafJaringan {
  const koordSemua = fiturPipa.flatMap((feature) => {
    const geometry = feature.geometry;
    if (!geometry) return [];
    const parts = geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];
    return parts.flatMap((part: unknown) => Array.isArray(part) ? part.filter(koordinatSah) : []);
  });
  const lat0 = koordSemua.length
    ? koordSemua.reduce((sum, coord) => sum + coord[1], 0) / koordSemua.length
    : 0;
  const mx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const my = 110540;
  const keXY = ([lng, lat]: KoordinatJaringan): [number, number] => [lng * mx, lat * my];
  let idPotongan = 0;
  const bagianPipa: BagianPipa[] = [];

  const tambahPotongan = (
    bagian: BagianPipa,
    jarakSepanjang: number,
    koordinat: KoordinatJaringan,
  ) => {
    const sudahAda = bagian.potongan.find((cut) => Math.abs(cut.jarak - jarakSepanjang) < 0.02);
    if (sudahAda) return sudahAda;
    const [x, y] = keXY(koordinat);
    const cut: Potongan = {
      id: idPotongan++,
      bagian,
      jarak: jarakSepanjang,
      koordinat,
      x,
      y,
      sumber: [],
      valve: [],
    };
    bagian.potongan.push(cut);
    return cut;
  };

  let idBagian = 0;
  fiturPipa.forEach((feature, featureIndex) => {
    const geometry = feature.geometry;
    if (!geometry) return;
    const garis = geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];
    const pipaId = buatIdFitur(feature, featureIndex, ['id', 'kode_pipa', 'kode']);
    const pipaNama = namaFitur(feature, pipaId);
    for (const rawCoordinates of garis) {
      if (!Array.isArray(rawCoordinates)) continue;
      const coordinates = rawCoordinates.filter(koordinatSah)
        .map((coord) => [Number(coord[0]), Number(coord[1])] as KoordinatJaringan);
      if (coordinates.length < 2) continue;
      const xy = coordinates.map(keXY);
      const akumulasi = [0];
      for (let i = 1; i < xy.length; i++) {
        akumulasi.push(akumulasi[i - 1] + jarak(xy[i - 1][0], xy[i - 1][1], xy[i][0], xy[i][1]));
      }
      const bagian: BagianPipa = {
        id: idBagian++,
        pipaId,
        pipaNama,
        koordinat: coordinates,
        titikX: xy.map(([x]) => x),
        titikY: xy.map(([, y]) => y),
        akumulasi,
        potongan: [],
      };
      for (let i = 0; i < coordinates.length; i++) tambahPotongan(bagian, akumulasi[i], coordinates[i]);
      bagianPipa.push(bagian);
    }
  });

  let idSegmen = 0;
  const segmen: SegmenMentah[] = [];
  const indeksSegmen = new Map<string, Set<number>>();
  const tambahKeIndeks = (segment: SegmenMentah) => {
    const jumlahSampel = Math.max(1, Math.ceil(segment.panjang / (SEL_SEGMENT / 2)));
    for (let i = 0; i <= jumlahSampel; i++) {
      const t = i / jumlahSampel;
      const x = segment.x1 + (segment.x2 - segment.x1) * t;
      const y = segment.y1 + (segment.y2 - segment.y1) * t;
      const key = `${Math.floor(x / SEL_SEGMENT)}:${Math.floor(y / SEL_SEGMENT)}`;
      const isi = indeksSegmen.get(key) ?? new Set<number>();
      isi.add(segment.id);
      indeksSegmen.set(key, isi);
    }
  };
  for (const bagian of bagianPipa) {
    for (let i = 1; i < bagian.koordinat.length; i++) {
      const segment: SegmenMentah = {
        id: idSegmen++,
        bagian,
        indeks: i - 1,
        awal: bagian.akumulasi[i - 1],
        panjang: bagian.akumulasi[i] - bagian.akumulasi[i - 1],
        x1: bagian.titikX[i - 1],
        y1: bagian.titikY[i - 1],
        x2: bagian.titikX[i],
        y2: bagian.titikY[i],
        lng1: bagian.koordinat[i - 1][0],
        lat1: bagian.koordinat[i - 1][1],
        lng2: bagian.koordinat[i][0],
        lat2: bagian.koordinat[i][1],
      };
      segmen.push(segment);
      tambahKeIndeks(segment);
    }
  }
  const segmenDekat = (x: number, y: number, radius: number) => {
    const jarakSel = Math.ceil(radius / SEL_SEGMENT) + 1;
    const cx = Math.floor(x / SEL_SEGMENT);
    const cy = Math.floor(y / SEL_SEGMENT);
    const found = new Set<number>();
    for (let dx = -jarakSel; dx <= jarakSel; dx++) {
      for (let dy = -jarakSel; dy <= jarakSel; dy++) {
        for (const id of indeksSegmen.get(`${cx + dx}:${cy + dy}`) ?? []) found.add(id);
      }
    }
    return Array.from(found, (id) => segmen[id]);
  };
  const proyeksi = (segment: SegmenMentah, x: number, y: number) => {
    const dx = segment.x2 - segment.x1;
    const dy = segment.y2 - segment.y1;
    const panjangKuadrat = dx * dx + dy * dy;
    const t = panjangKuadrat === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - segment.x1) * dx + (y - segment.y1) * dy) / panjangKuadrat));
    const px = segment.x1 + t * dx;
    const py = segment.y1 + t * dy;
    return {
      t,
      x: px,
      y: py,
      meter: jarak(x, y, px, py),
      koordinat: [
        segment.lng1 + t * (segment.lng2 - segment.lng1),
        segment.lat1 + t * (segment.lat2 - segment.lat1),
      ] as KoordinatJaringan,
      jarak: segment.awal + t * segment.panjang,
    };
  };

  const pasanganGabung: Array<[number, number]> = [];
  const ujungBagian = bagianPipa.flatMap((bagian) => [
    bagian.potongan[0],
    bagian.potongan[bagian.potongan.length - 1],
  ]);
  const selUjung = new Map<string, Potongan[]>();
  for (const endpoint of ujungBagian) {
    const cx = Math.floor(endpoint.x / TOLERANSI_TEMU);
    const cy = Math.floor(endpoint.y / TOLERANSI_TEMU);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of selUjung.get(`${cx + dx}:${cy + dy}`) ?? []) {
          if (jarak(endpoint.x, endpoint.y, other.x, other.y) <= TOLERANSI_TEMU) {
            pasanganGabung.push([endpoint.id, other.id]);
          }
        }
      }
    }
    const key = `${cx}:${cy}`;
    const list = selUjung.get(key) ?? [];
    list.push(endpoint);
    selUjung.set(key, list);

    for (const segment of segmenDekat(endpoint.x, endpoint.y, TOLERANSI_TEMU)) {
      if (segment.bagian.id === endpoint.bagian.id) continue;
      const snap = proyeksi(segment, endpoint.x, endpoint.y);
      if (snap.meter > TOLERANSI_TEMU || snap.t <= 0.000001 || snap.t >= 0.999999) continue;
      const interior = tambahPotongan(segment.bagian, snap.jarak, snap.koordinat);
      pasanganGabung.push([endpoint.id, interior.id]);
    }
  }

  const peran: TitikPeran[] = [];
  fiturTitik.forEach((feature, index) => {
    if (feature.geometry?.type !== 'Point' || !koordinatSah(feature.geometry.coordinates)) return;
    const kind = peranTitik(feature.properties ?? {});
    if (!kind) return;
    const id = idTitik(feature, index, kind);
    peran.push({
      id,
      nama: namaTitik(feature, `${kind === 'valve' ? 'Valve' : 'Sumber'} ${id}`),
      nodeId: '',
      koordinat: [
        Number(feature.geometry.coordinates[0]),
        Number(feature.geometry.coordinates[1]),
      ],
      jenis: kind,
    });
  });
  for (const point of peran) {
    const [x, y] = keXY(point.koordinat);
    const batas = point.jenis === 'valve' ? TOLERANSI_SNAP_VALVE : TOLERANSI_SNAP_SALURAN;
    let nearest: { segment: SegmenMentah; snap: ReturnType<typeof proyeksi> } | null = null;
    for (const segment of segmenDekat(x, y, batas)) {
      const snap = proyeksi(segment, x, y);
      if (!nearest || snap.meter < nearest.snap.meter) nearest = { segment, snap };
    }
    if (!nearest || nearest.snap.meter > batas) continue;
    const cut = tambahPotongan(nearest.segment.bagian, nearest.snap.jarak, nearest.snap.koordinat);
    if (point.jenis === 'valve') cut.valve.push(point);
    else cut.sumber.push(point);
    point.nodeId = String(cut.id);
  }

  const semuaPotongan = bagianPipa.flatMap((bagian) => bagian.potongan);
  const disjoint = buatIdSimpul(semuaPotongan);
  for (const [a, b] of pasanganGabung) disjoint.gabung(a, b);
  const simpul = new Map<string, SimpulJaringan>();
  const idUntukPotongan = new Map<number, string>();
  for (const cut of semuaPotongan) {
    const id = `simpul-${disjoint.find(cut.id)}`;
    idUntukPotongan.set(cut.id, id);
    const node = simpul.get(id) ?? {
      id,
      koordinat: cut.koordinat,
      sumber: [],
      valve: [],
    };
    node.sumber.push(...cut.sumber);
    node.valve.push(...cut.valve);
    simpul.set(id, node);
  }
  for (const point of peran) {
    if (!point.nodeId) continue;
    point.nodeId = idUntukPotongan.get(Number(point.nodeId)) ?? '';
  }

  const ruas: RuasJaringan[] = [];
  for (const part of bagianPipa) {
    part.potongan.sort((a, b) => a.jarak - b.jarak);
    for (let i = 1; i < part.potongan.length; i++) {
      const left = part.potongan[i - 1];
      const right = part.potongan[i];
      const meter = Math.max(0, right.jarak - left.jarak);
      if (meter < 0.01) continue;
      ruas.push({
        id: ruas.length,
        pipaId: part.pipaId,
        dari: idUntukPotongan.get(left.id) ?? '',
        ke: idUntukPotongan.get(right.id) ?? '',
        meter,
      });
    }
  }
  const sambungan = new Map<string, RuasJaringan[]>();
  for (const edge of ruas) {
    const first = sambungan.get(edge.dari) ?? [];
    first.push(edge);
    sambungan.set(edge.dari, first);
    const second = sambungan.get(edge.ke) ?? [];
    second.push(edge);
    sambungan.set(edge.ke, second);
  }
  return {
    simpul,
    ruas,
    sambungan,
    sumber: peran.filter((point) => point.jenis === 'sumber' && point.nodeId),
    valve: peran.filter((point) => point.jenis === 'valve' && point.nodeId),
  };
}

export function telusuri(
  graph: GrafJaringan,
  awal: Iterable<string>,
  simpulTertutup = new Set<string>(),
  pipaDihentikan = new Set<string>(),
) {
  const reached = new Set<string>();
  const queue: string[] = [];
  for (const nodeId of awal) {
    if (!simpulTertutup.has(nodeId) && !reached.has(nodeId)) {
      reached.add(nodeId);
      queue.push(nodeId);
    }
  }
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const nodeId = queue[cursor];
    for (const edge of graph.sambungan.get(nodeId) ?? []) {
      if (pipaDihentikan.has(edge.pipaId)) continue;
      const next = edge.dari === nodeId ? edge.ke : edge.dari;
      if (simpulTertutup.has(next) || reached.has(next)) continue;
      reached.add(next);
      queue.push(next);
    }
  }
  return reached;
}

function fiturKosong(
  mode: HasilAnalisisJaringan['mode'],
  status: Exclude<StatusAnalisisJaringan, 'ok'>,
  targetId: string,
  targetNama: string,
  pesan: string,
): HasilAnalisisJaringan {
  return {
    status,
    mode,
    targetId,
    targetNama,
    pipaTerdampak: [],
    valveDitutup: [],
    sumberTerhubung: [],
    ruasAreaIsolasi: [],
    totalKm: 0,
    alasan: [],
    pesan,
  };
}

function sumberDalamKomponen(graph: GrafJaringan, simpul: Set<string>) {
  return graph.sumber.filter((point) => simpul.has(point.nodeId));
}

function pipaUnik(edges: RuasJaringan[]) {
  return Array.from(new Set(edges.map((edge) => edge.pipaId)));
}

export function analisisValveDitutup(graph: GrafJaringan, valveId: string | number): HasilAnalisisJaringan {
  const id = String(valveId);
  const target = graph.valve.find((point) => point.id === id);
  if (!target) {
    return fiturKosong('valve', 'tidak-ditemukan', id, id, 'Valve tidak tersambung ke jaringan dalam jarak 5 m.');
  }
  const komponen = telusuri(graph, [target.nodeId]);
  const sumber = sumberDalamKomponen(graph, komponen);
  if (sumber.length === 0) {
    return fiturKosong('valve', 'tanpa-sumber', id, target.nama, 'Reservoir/sumber belum terhubung ke jaringan ini');
  }
  const reachable = telusuri(graph, sumber.map((point) => point.nodeId), new Set([target.nodeId]));
  const edges = graph.ruas.filter((edge) =>
    komponen.has(edge.dari)
    && komponen.has(edge.ke)
    && !reachable.has(edge.dari)
    && !reachable.has(edge.ke));
  const pipaTerdampak = pipaUnik(edges);
  const sumberNama = sumber.map((point) => point.nama).join(', ');
  return {
    status: 'ok',
    mode: 'valve',
    targetId: id,
    targetNama: target.nama,
    pipaTerdampak,
    valveDitutup: [target],
    sumberTerhubung: sumber,
    ruasAreaIsolasi: pipaTerdampak,
    totalKm: edges.reduce((sum, edge) => sum + edge.meter, 0) / 1000,
    alasan: pipaTerdampak.map((pipeId) => `Pipa ${pipeId} terputus dari ${sumberNama} setelah ${target.nama} ditutup.`),
    pesan: pipaTerdampak.length ? 'Penutupan valve mengisolasi bagian jaringan.' : 'Tidak ada bagian jaringan yang terisolasi; aliran masih tersambung melalui jalur lain.',
  };
}

function meterKeRuas(graph: GrafJaringan, edge: RuasJaringan, point: KoordinatJaringan) {
  const first = graph.simpul.get(edge.dari)?.koordinat;
  const second = graph.simpul.get(edge.ke)?.koordinat;
  if (!first || !second) return Number.POSITIVE_INFINITY;
  const mx = 111320 * Math.cos((point[1] * Math.PI) / 180);
  const x2 = (second[0] - first[0]) * mx;
  const y2 = (second[1] - first[1]) * 110540;
  const px = (point[0] - first[0]) * mx;
  const py = (point[1] - first[1]) * 110540;
  const lengthSquared = x2 * x2 + y2 * y2;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (px * x2 + py * y2) / lengthSquared));
  return jarak(px, py, t * x2, t * y2);
}

export function analisisPipaPutus(
  graph: GrafJaringan,
  pipaId: string | number,
  titikKlik?: KoordinatJaringan,
): HasilAnalisisJaringan {
  const id = String(pipaId);
  const ruasPipa = graph.ruas.filter((edge) => edge.pipaId === id);
  if (ruasPipa.length === 0) {
    return fiturKosong('pipa-putus', 'tidak-ditemukan', id, id, 'Pipa tidak ditemukan di jaringan.');
  }
  const ruasDipilih = titikKlik
    ? [ruasPipa.reduce((nearest, edge) =>
      meterKeRuas(graph, edge, titikKlik) < meterKeRuas(graph, nearest, titikKlik) ? edge : nearest)]
    : ruasPipa;
  const simpulAwal = new Set(ruasDipilih.flatMap((edge) => [edge.dari, edge.ke]));
  const komponen = telusuri(graph, simpulAwal);
  const sumber = sumberDalamKomponen(graph, komponen);
  if (sumber.length === 0) {
    return fiturKosong('pipa-putus', 'tanpa-sumber', id, id, 'Reservoir/sumber belum terhubung ke jaringan ini');
  }

  const edgeById = new Map(graph.ruas.map((edge) => [edge.id, edge]));
  const ruasIsolasi = new Set(ruasDipilih.map((edge) => edge.id));
  const valveBoundary = new Map<string, TitikJaringan>();
  const queue = Array.from(simpulAwal);
  const visited = new Set<string>();
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const nodeId = queue[cursor];
    if (visited.has(nodeId)) continue;
    visited.add(nodeId);
    const node = graph.simpul.get(nodeId);
    if (node?.valve.length) {
      for (const valve of node.valve) valveBoundary.set(valve.id, valve);
      continue;
    }
    for (const edge of graph.sambungan.get(nodeId) ?? []) {
      if (edge.pipaId === id || !komponen.has(edge.dari) || !komponen.has(edge.ke)) continue;
      ruasIsolasi.add(edge.id);
      const next = edge.dari === nodeId ? edge.ke : edge.dari;
      const nextNode = graph.simpul.get(next);
      if (nextNode?.valve.length) {
        for (const valve of nextNode.valve) valveBoundary.set(valve.id, valve);
      } else if (!visited.has(next)) {
        queue.push(next);
      }
    }
  }
  const valveDitutup = Array.from(valveBoundary.values());
  const reachable = telusuri(
    graph,
    sumber.map((point) => point.nodeId),
    new Set(valveDitutup.map((point) => point.nodeId)),
    new Set([id]),
  );
  const edges = graph.ruas.filter((edge) =>
    komponen.has(edge.dari)
    && komponen.has(edge.ke)
    && (edge.pipaId === id || (!reachable.has(edge.dari) && !reachable.has(edge.ke))));
  const pipaTerdampak = pipaUnik(edges);
  const valveNama = valveDitutup.map((point) => point.nama);
  const sumberNama = sumber.map((point) => point.nama).join(', ');
  const alasan = pipaTerdampak.map((pipeId) => pipeId === id
    ? `Pipa ${pipeId} rusak.`
    : valveNama.length
      ? `Pipa ${pipeId} terisolasi dari ${sumberNama} setelah ${valveNama.join(', ')} ditutup.`
      : `Pipa ${pipeId} terputus dari ${sumberNama} karena Pipa ${id} rusak.`);
  return {
    status: 'ok',
    mode: 'pipa-putus',
    targetId: id,
    targetNama: ruasPipa[0].pipaId,
    pipaTerdampak,
    valveDitutup,
    sumberTerhubung: sumber,
    ruasAreaIsolasi: pipaUnik(Array.from(ruasIsolasi, (edgeId) => edgeById.get(edgeId)).filter((edge): edge is RuasJaringan => Boolean(edge))),
    totalKm: edges.reduce((sum, edge) => sum + edge.meter, 0) / 1000,
    alasan,
    pesan: valveDitutup.length
      ? `Tutup ${valveDitutup.length} valve untuk mengisolasi bagian yang rusak.`
      : 'Tidak ditemukan valve pembatas; hasil mengikuti ruas yang kehilangan sumber setelah pipa putus.',
  };
}

function titikDalamRing(point: KoordinatJaringan, ring: KoordinatJaringan[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const cross = (point[1] - yi) * (xj - xi) - (point[0] - xi) * (yj - yi);
    const within = Math.min(xi, xj) - 1e-10 <= point[0]
      && point[0] <= Math.max(xi, xj) + 1e-10
      && Math.min(yi, yj) - 1e-10 <= point[1]
      && point[1] <= Math.max(yi, yj) + 1e-10;
    if (Math.abs(cross) < 1e-10 && within) return true;
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function segmenMemotong(
  a: KoordinatJaringan,
  b: KoordinatJaringan,
  c: KoordinatJaringan,
  d: KoordinatJaringan,
) {
  const orient = (p: KoordinatJaringan, q: KoordinatJaringan, r: KoordinatJaringan) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const diRentang = (p: KoordinatJaringan, q: KoordinatJaringan, r: KoordinatJaringan) =>
    Math.min(p[0], r[0]) - 1e-10 <= q[0] && q[0] <= Math.max(p[0], r[0]) + 1e-10
    && Math.min(p[1], r[1]) - 1e-10 <= q[1] && q[1] <= Math.max(p[1], r[1]) + 1e-10;
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0))
    && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  return (Math.abs(o1) < 1e-10 && diRentang(a, c, b))
    || (Math.abs(o2) < 1e-10 && diRentang(a, d, b))
    || (Math.abs(o3) < 1e-10 && diRentang(c, a, d))
    || (Math.abs(o4) < 1e-10 && diRentang(c, b, d));
}

function garisBertemuArea(
  coordinates: KoordinatJaringan[],
  polygons: KoordinatJaringan[][][],
) {
  for (const polygon of polygons) {
    const rings = Array.isArray(polygon) ? polygon : [];
    for (const coord of coordinates) {
      if (rings.length > 0
        && titikDalamRing(coord, rings[0])
        && !rings.slice(1).some((ring) => titikDalamRing(coord, ring))) return true;
    }
    for (let i = 1; i < coordinates.length; i++) {
      for (const ring of rings) {
        for (let j = 1; j < ring.length; j++) {
          if (segmenMemotong(coordinates[i - 1], coordinates[i], ring[j - 1], ring[j])) return true;
        }
      }
    }
  }
  return false;
}

export function cariAreaTerdampak(
  features: FiturJaringan[],
  pipaTerdampak: Iterable<string>,
): FiturJaringan[] {
  const affected = new Set(pipaTerdampak);
  if (affected.size === 0) return [];
  const lines = features.filter((feature, index) => {
    if (!['LineString', 'MultiLineString'].includes(feature.geometry?.type ?? '')) return false;
    return affected.has(buatIdFitur(feature, index, ['id', 'kode_pipa', 'kode']));
  });
  const areas = features.filter((feature) =>
    feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon');
  return areas.filter((area) => {
    const geometry = area.geometry;
    if (!geometry) return false;
    const polygons: KoordinatJaringan[][][] = geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.coordinates;
    for (const pipe of lines) {
      const coordinates = pipe.geometry?.type === 'LineString'
        ? [pipe.geometry.coordinates]
        : pipe.geometry?.coordinates ?? [];
      for (const part of coordinates) {
        const line = Array.isArray(part) ? part.filter(koordinatSah) : [];
        if (line.length > 0 && garisBertemuArea(line, polygons)) return true;
      }
    }
    return false;
  });
}
