import { Pelanggan, WilayahAcuan } from '@/types/pdam';
import { KECAMATAN_BOUNDS, boundsCenter, kecamatanName } from './pdamDataService';
import type { PelangganOutlierItem } from './pdfReportService';

// ── Geographic constants calibrated for Lombok Tengah (~ -8.7° S) ──
const REF_LAT = -8.7;
const REF_LNG = 116.28;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LNG = 111320 * Math.cos((REF_LAT * Math.PI) / 180); // ~110,039 m/deg

// Bounding box of Pulau Lombok for valid GPS filtering
const LOMBOK_MIN_LAT = -9.2;
const LOMBOK_MAX_LAT = -8.1;
const LOMBOK_MIN_LNG = 115.7;
const LOMBOK_MAX_LNG = 116.8;

export interface SpatialAnalysisConfig {
  /** DBSCAN neighborhood radius epsilon in meters (default: 350m). */
  dbscanEpsMeters?: number;
  /** Minimum points to form a dense DBSCAN cluster (default: 4). */
  dbscanMinPts?: number;
  /** Number of nearest neighbors for kNN majority voting (default: 15). */
  knnK?: number;
  /** Max radius (meters) for local kNN voting (default: 1200m). */
  knnMaxRadiusMeters?: number;
}

export interface SpatialAnalysisResult {
  items: PelangganOutlierItem[];
  clusterSummary: Map<
    string,
    {
      clusterCount: number;
      inlierCount: number;
      noiseCount: number;
      primaryCenter: { lat: number; lng: number };
    }
  >;
}

/** Exact Haversine distance in meters. */
export function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isEstimatedPoint(p: Pelanggan): boolean {
  return (p.flag_reasons || []).some((r) => {
    const low = r.toLowerCase();
    return low.includes('belum ada titik gps') || low.includes('estimasi');
  });
}

function isInLombok(lat: number, lng: number): boolean {
  return (
    lat >= LOMBOK_MIN_LAT &&
    lat <= LOMBOK_MAX_LAT &&
    lng >= LOMBOK_MIN_LNG &&
    lng <= LOMBOK_MAX_LNG
  );
}

interface ProjectedPoint {
  index: number; // index into validPoints array
  pelanggan: Pelanggan;
  x: number; // local meters east of REF_LNG
  y: number; // local meters north of REF_LAT
  kodeWilayah: string;
}

class SpatialGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<number, ProjectedPoint[]>();

  constructor(cellSizeMeters: number) {
    this.cellSize = Math.max(50, cellSizeMeters);
  }

  private hash(cx: number, cy: number): number {
    // Safe integer key for coordinates within +/- 10,000 km (well within 2^53)
    return (cx + 100000) * 200001 + (cy + 100000);
  }

  insert(pt: ProjectedPoint) {
    const cx = Math.floor(pt.x / this.cellSize);
    const cy = Math.floor(pt.y / this.cellSize);
    const key = this.hash(cx, cy);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(pt);
  }

  /** Returns all points within `radiusMeters` of `(x, y)` (optionally excluding `excludeIndex`). */
  queryRadius(
    x: number,
    y: number,
    radiusMeters: number,
    excludeIndex = -1,
  ): { pt: ProjectedPoint; distSq: number }[] {
    const rSq = radiusMeters * radiusMeters;
    const minCx = Math.floor((x - radiusMeters) / this.cellSize);
    const maxCx = Math.floor((x + radiusMeters) / this.cellSize);
    const minCy = Math.floor((y - radiusMeters) / this.cellSize);
    const maxCy = Math.floor((y + radiusMeters) / this.cellSize);

    const out: { pt: ProjectedPoint; distSq: number }[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(this.hash(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const pt = bucket[i];
          if (pt.index === excludeIndex) continue;
          const dx = pt.x - x;
          const dy = pt.y - y;
          const dSq = dx * dx + dy * dy;
          if (dSq <= rSq) {
            out.push({ pt, distSq: dSq });
          }
        }
      }
    }
    return out;
  }

  /**
   * Finds up to `k` nearest neighbors within `maxRadiusMeters` by expanding grid rings.
   * Runs in O(1) amortized time even on 50,000+ points.
   */
  queryKNearest(
    x: number,
    y: number,
    k: number,
    maxRadiusMeters: number,
    excludeIndex = -1,
  ): { pt: ProjectedPoint; dist: number }[] {
    const centerCx = Math.floor(x / this.cellSize);
    const centerCy = Math.floor(y / this.cellSize);
    const maxRing = Math.ceil(maxRadiusMeters / this.cellSize);
    const maxRSq = maxRadiusMeters * maxRadiusMeters;

    const candidates: { pt: ProjectedPoint; distSq: number }[] = [];

    for (let ring = 0; ring <= maxRing; ring++) {
      if (ring === 0) {
        this.collectCell(centerCx, centerCy, x, y, maxRSq, excludeIndex, candidates);
      } else {
        for (let cx = centerCx - ring; cx <= centerCx + ring; cx++) {
          this.collectCell(cx, centerCy - ring, x, y, maxRSq, excludeIndex, candidates);
          this.collectCell(cx, centerCy + ring, x, y, maxRSq, excludeIndex, candidates);
        }
        for (let cy = centerCy - ring + 1; cy <= centerCy + ring - 1; cy++) {
          this.collectCell(centerCx - ring, cy, x, y, maxRSq, excludeIndex, candidates);
          this.collectCell(centerCx + ring, cy, x, y, maxRSq, excludeIndex, candidates);
        }
      }

      // Stop expanding once we have >= k candidates guaranteed closer than the next unvisited ring
      if (candidates.length >= k) {
        const minGuaranteedDist = ring * this.cellSize;
        const minGuaranteedSq = minGuaranteedDist * minGuaranteedDist;
        let withinGuaranteed = 0;
        for (let i = 0; i < candidates.length; i++) {
          if (candidates[i].distSq <= minGuaranteedSq) withinGuaranteed++;
        }
        if (withinGuaranteed >= k) {
          break;
        }
      }
    }

    candidates.sort((a, b) => a.distSq - b.distSq);
    // Tetangga yang jaraknya sama dengan tetangga ke-k ikut dihitung semua. Tanpa ini, ratusan
    // pelanggan di satu koordinat dipotong menurut urutan baris dan hasilnya berubah-ubah.
    let limit = Math.min(k, candidates.length);
    while (limit < candidates.length && candidates[limit].distSq === candidates[limit - 1].distSq) {
      limit++;
    }
    const result: { pt: ProjectedPoint; dist: number }[] = new Array(limit);
    for (let i = 0; i < limit; i++) {
      result[i] = { pt: candidates[i].pt, dist: Math.sqrt(candidates[i].distSq) };
    }
    return result;
  }

  private collectCell(
    cx: number,
    cy: number,
    x: number,
    y: number,
    maxRSq: number,
    excludeIndex: number,
    out: { pt: ProjectedPoint; distSq: number }[],
  ) {
    const bucket = this.cells.get(this.hash(cx, cy));
    if (!bucket) return;
    for (let i = 0; i < bucket.length; i++) {
      const pt = bucket[i];
      if (pt.index === excludeIndex) continue;
      const dx = pt.x - x;
      const dy = pt.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= maxRSq) {
        out.push({ pt, distSq: dSq });
      }
    }
  }
}

interface DekadeDbscanState {
  /** Cluster ID per global ProjectedPoint.index (-1 = DBSCAN Noise, >=0 = valid cluster) */
  pointClusterId: Map<number, number>;
  /** Set of cluster IDs considered genuine/major clusters of this dekade */
  majorClusterIds: Set<number>;
  /** All points belonging to major DBSCAN clusters of this dekade (for fast distance-to-cluster) */
  majorInlierPoints: ProjectedPoint[];
  /** Spatial grid over majorInlierPoints for O(1) distance-to-own-cluster lookups */
  majorGrid: SpatialGrid;
  /** Centroid (median lat/lng) of the largest DBSCAN cluster */
  primaryCenter: { lat: number; lng: number };
  /** Total valid GPS points in this dekade */
  totalPoints: number;
  /** Number of genuine clusters found */
  clusterCount: number;
  /** Count of DBSCAN noise points */
  noiseCount: number;
}

/**
 * Runs Spatial-Grid DBSCAN for a single dekade's points.
 * Discovers arbitrarily shaped clusters (elongated roads, multi-hamlet dusun)
 * while isolating stray outliers as DBSCAN Noise (clusterId = -1).
 */
function runDekadeDbscan(
  pts: ProjectedPoint[],
  epsMeters: number,
  baseMinPts: number,
): DekadeDbscanState {
  const n = pts.length;
  const grid = new SpatialGrid(epsMeters);
  for (let i = 0; i < n; i++) {
    grid.insert(pts[i]);
  }

  // Adaptive minPts for small dekades while keeping standard minPts >= 4 for normal dekades
  const minPts = n >= 10 ? baseMinPts : n >= 5 ? 3 : n >= 3 ? 2 : 2;

  const visited = new Uint8Array(n);
  const clusterOf = new Int32Array(n).fill(-1); // -1 = noise
  const localIndexByGlobal = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    localIndexByGlobal.set(pts[i].index, i);
  }

  let currentClusterId = 0;

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    visited[i] = 1;

    const neighbors = grid.queryRadius(pts[i].x, pts[i].y, epsMeters);
    if (neighbors.length < minPts) {
      // Marked as noise (-1) for now; may still become a border point of a core cluster
      continue;
    }

    const cid = currentClusterId++;
    clusterOf[i] = cid;

    const queue: number[] = [];
    for (let j = 0; j < neighbors.length; j++) {
      const localIdx = localIndexByGlobal.get(neighbors[j].pt.index);
      if (localIdx !== undefined && localIdx !== i) {
        queue.push(localIdx);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const qIdx = queue[head++];
      if (!visited[qIdx]) {
        visited[qIdx] = 1;
        const qNeighbors = grid.queryRadius(pts[qIdx].x, pts[qIdx].y, epsMeters);
        if (qNeighbors.length >= minPts) {
          for (let j = 0; j < qNeighbors.length; j++) {
            const nLocal = localIndexByGlobal.get(qNeighbors[j].pt.index);
            if (nLocal !== undefined && !visited[nLocal]) {
              queue.push(nLocal);
            }
          }
        }
      }
      if (clusterOf[qIdx] === -1) {
        clusterOf[qIdx] = cid;
      }
    }
  }

  // Group points by discovered DBSCAN cluster ID & count distinct geographic spots (~15m grid)
  // so 5 colocated broken points at the exact same GPS don't pretend to be a real hamlet.
  const clusterBuckets = new Map<number, { pts: ProjectedPoint[]; distinctSpots: Set<string> }>();
  for (let i = 0; i < n; i++) {
    const cid = clusterOf[i];
    if (cid === -1) continue;
    let bucket = clusterBuckets.get(cid);
    if (!bucket) {
      bucket = { pts: [], distinctSpots: new Set() };
      clusterBuckets.set(cid, bucket);
    }
    bucket.pts.push(pts[i]);
    bucket.distinctSpots.add(`${Math.round(pts[i].x / 15)},${Math.round(pts[i].y / 15)}`);
  }

  // Find largest cluster to establish primary dekade center & threshold for valid secondary hamlets
  let largestCid = -1;
  let largestSize = 0;
  for (const [cid, b] of clusterBuckets.entries()) {
    if (b.pts.length > largestSize) {
      largestSize = b.pts.length;
      largestCid = cid;
    }
  }

  const majorClusterIds = new Set<number>();
  for (const [cid, b] of clusterBuckets.entries()) {
    const share = b.pts.length / n;
    const distinctCount = b.distinctSpots.size;
    // A cluster is a genuine dekade cluster (or secondary dusun/hamlet) if:
    // - It is the largest cluster of the dekade, OR
    // - It has >= 8 distinct customer locations, OR
    // - It represents >= 12% of the dekade AND spans at least 3 distinct locations (>15m apart).
    // Tiny stray micro-clusters (e.g. 4-5 stray points < 10% of dekade) stay non-major so kNN can verify them!
    if (
      cid === largestCid ||
      distinctCount >= 8 ||
      (share >= 0.12 && distinctCount >= 3)
    ) {
      majorClusterIds.add(cid);
    }
  }

  const pointClusterId = new Map<number, number>();
  const majorInlierPoints: ProjectedPoint[] = [];
  const majorGrid = new SpatialGrid(Math.max(250, epsMeters));
  let noiseCount = 0;

  for (let i = 0; i < n; i++) {
    const cid = clusterOf[i];
    pointClusterId.set(pts[i].index, cid);
    if (cid !== -1 && majorClusterIds.has(cid)) {
      majorInlierPoints.push(pts[i]);
      majorGrid.insert(pts[i]);
    } else {
      noiseCount++;
    }
  }

  // Primary center = median coordinate of the largest DBSCAN cluster (fallback: median of all points)
  const centerSource =
    largestCid !== -1 && clusterBuckets.get(largestCid)
      ? clusterBuckets.get(largestCid)!.pts
      : pts;
  const sortedLats = centerSource.map((p) => p.pelanggan.latitude).sort((a, b) => a - b);
  const sortedLngs = centerSource.map((p) => p.pelanggan.longitude).sort((a, b) => a - b);
  const mid = Math.floor(centerSource.length / 2);

  return {
    pointClusterId,
    majorClusterIds,
    majorInlierPoints,
    majorGrid,
    primaryCenter: {
      lat: sortedLats[mid],
      lng: sortedLngs[mid],
    },
    totalPoints: n,
    clusterCount: majorClusterIds.size,
    noiseCount,
  };
}

/**
 * Runs hybrid DBSCAN + Inverse-Distance Weighted k-Nearest Neighbor (kNN) spatial outlier
 * and wrong-dekade detection across the full customer dataset.
 */
export function analyzeSpatialOutliersDbscanKnn(
  pelangganMasuk: Pelanggan[],
  wilayahList: WilayahAcuan[],
  config: SpatialAnalysisConfig = {},
): SpatialAnalysisResult {
  // DBSCAN dan pemungutan suara kNN peka terhadap urutan masukan, sedangkan urutan baris dari
  // cloud berubah setiap data disimpan ulang. Urutan baku membuat data yang sama selalu
  // menghasilkan temuan yang sama.
  const pelanggan = [...pelangganMasuk].sort(
    (a, b) =>
      (a.kode_pelanggan < b.kode_pelanggan ? -1 : a.kode_pelanggan > b.kode_pelanggan ? 1 : 0) ||
      a.latitude - b.latitude ||
      a.longitude - b.longitude,
  );
  const dbscanEps = config.dbscanEpsMeters ?? 350;
  const dbscanMinPts = config.dbscanMinPts ?? 4;
  const knnK = config.knnK ?? 15;
  const knnMaxRadius = config.knnMaxRadiusMeters ?? 1200;

  const wilayahMap = new Map<string, WilayahAcuan>();
  for (const w of wilayahList) wilayahMap.set(w.kode, w);

  // ── 1. Project all valid non-estimated Lombok GPS points into Global Spatial Grid ──
  const validPoints: ProjectedPoint[] = [];
  const projectedByPelangganIdx = new Map<number, ProjectedPoint>();
  const pointsByWilayah = new Map<string, ProjectedPoint[]>();
  const globalGrid = new SpatialGrid(250);

  for (let i = 0; i < pelanggan.length; i++) {
    const p = pelanggan[i];
    if (
      !Number.isFinite(p.latitude) ||
      !Number.isFinite(p.longitude) ||
      (p.latitude === 0 && p.longitude === 0)
    ) {
      continue;
    }
    if (isEstimatedPoint(p)) continue;
    if (!isInLombok(p.latitude, p.longitude)) continue;

    const proj: ProjectedPoint = {
      index: validPoints.length,
      pelanggan: p,
      x: (p.longitude - REF_LNG) * METERS_PER_DEG_LNG,
      y: (p.latitude - REF_LAT) * METERS_PER_DEG_LAT,
      kodeWilayah: p.kode_wilayah,
    };
    validPoints.push(proj);
    projectedByPelangganIdx.set(i, proj);

    let list = pointsByWilayah.get(p.kode_wilayah);
    if (!list) {
      list = [];
      pointsByWilayah.set(p.kode_wilayah, list);
    }
    list.push(proj);
  }

  // ── 2. Run DBSCAN independently per Dekade & build clean kNN reference grid from genuine inliers ──
  const dbscanByWilayah = new Map<string, DekadeDbscanState>();
  const clusterSummary: SpatialAnalysisResult['clusterSummary'] = new Map();

  for (const [kode, pts] of pointsByWilayah.entries()) {
    const state = runDekadeDbscan(pts, dbscanEps, dbscanMinPts);
    dbscanByWilayah.set(kode, state);
    clusterSummary.set(kode, {
      clusterCount: state.clusterCount,
      inlierCount: state.majorInlierPoints.length,
      noiseCount: state.noiseCount,
      primaryCenter: state.primaryCenter,
    });

    // Insert only genuine DBSCAN cluster inliers (or tiny <4 dekades) into the kNN voting index
    // so noise/colocated broken points never pollute neighbor votes.
    if (state.totalPoints < 4) {
      for (let j = 0; j < pts.length; j++) globalGrid.insert(pts[j]);
    } else {
      for (let j = 0; j < state.majorInlierPoints.length; j++) {
        globalGrid.insert(state.majorInlierPoints[j]);
      }
    }
  }

  // Helper: resolve a WilayahAcuan object for any kode_wilayah
  const getWilayahObj = (kode: string): WilayahAcuan => {
    const ref = wilayahMap.get(kode);
    const db = dbscanByWilayah.get(kode);
    if (ref) {
      return db
        ? { ...ref, centerLat: db.primaryCenter.lat, centerLng: db.primaryCenter.lng }
        : ref;
    }
    const sample = pointsByWilayah.get(kode)?.[0]?.pelanggan;
    const kodeKec = sample?.kode_kecamatan || kode.slice(0, 2);
    return {
      kode,
      nama: sample?.nama_wilayah || `Wilayah ${kode}`,
      kodeKecamatan: kodeKec,
      namaKecamatan: kecamatanName(kodeKec),
      warna: '#0284c7',
      centerLat: db?.primaryCenter.lat ?? 0,
      centerLng: db?.primaryCenter.lng ?? 0,
    };
  };

  // Helper: distance from (lat, lng, x, y) to nearest major DBSCAN cluster member of `kodeWilayah`
  const distanceToOwnDbscanCluster = (
    lat: number,
    lng: number,
    x: number,
    y: number,
    ownDb: DekadeDbscanState | undefined,
    excludeIndex: number,
  ): number | null => {
    if (!ownDb || ownDb.majorInlierPoints.length === 0) return null;

    // Fast path: check spatial grid up to 3 km first
    const nearby = ownDb.majorGrid.queryKNearest(x, y, 1, 3000, excludeIndex);
    if (nearby.length > 0) {
      return haversineDistance(
        lat,
        lng,
        nearby[0].pt.pelanggan.latitude,
        nearby[0].pt.pelanggan.longitude,
      );
    }

    // Fallback: linear scan over own dekade's major inliers (typically 20–800 points, very fast)
    let bestSq = Infinity;
    let bestPt: ProjectedPoint | null = null;
    const inliers = ownDb.majorInlierPoints;
    for (let j = 0; j < inliers.length; j++) {
      const q = inliers[j];
      if (q.index === excludeIndex) continue;
      const dx = q.x - x;
      const dy = q.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestPt = q;
      }
    }
    if (!bestPt) return null;
    return haversineDistance(lat, lng, bestPt.pelanggan.latitude, bestPt.pelanggan.longitude);
  };

  // ── 3. Evaluate EVERY customer using DBSCAN cluster status + IDW kNN Voting ──
  const items: PelangganOutlierItem[] = [];

  for (let i = 0; i < pelanggan.length; i++) {
    const p = pelanggan[i];
    if (
      !Number.isFinite(p.latitude) ||
      !Number.isFinite(p.longitude) ||
      (p.latitude === 0 && p.longitude === 0)
    ) {
      continue;
    }

    const isEst = isEstimatedPoint(p);
    const inLombok = isInLombok(p.latitude, p.longitude);
    const proj = projectedByPelangganIdx.get(i);
    const ownDb = dbscanByWilayah.get(p.kode_wilayah);
    const wRef = wilayahMap.get(p.kode_wilayah);
    const ownObj = getWilayahObj(p.kode_wilayah);

    const x = proj ? proj.x : (p.longitude - REF_LNG) * METERS_PER_DEG_LNG;
    const y = proj ? proj.y : (p.latitude - REF_LAT) * METERS_PER_DEG_LAT;

    // Determine primary reference center for display
    let wilayahCenter: { lat: number; lng: number } | null = null;
    let wilayahNamaAcuan = ownObj.nama;
    let distanceToPrimaryCenter = 0;

    if (ownDb && ownDb.totalPoints > 0) {
      wilayahCenter = ownDb.primaryCenter;
      distanceToPrimaryCenter = haversineDistance(
        p.latitude,
        p.longitude,
        ownDb.primaryCenter.lat,
        ownDb.primaryCenter.lng,
      );
    } else if (wRef && Number.isFinite(wRef.centerLat) && Number.isFinite(wRef.centerLng)) {
      wilayahCenter = { lat: wRef.centerLat, lng: wRef.centerLng };
      distanceToPrimaryCenter = haversineDistance(p.latitude, p.longitude, wRef.centerLat, wRef.centerLng);
    } else if (p.kode_kecamatan && KECAMATAN_BOUNDS[p.kode_kecamatan]) {
      const [cLat, cLng] = boundsCenter(KECAMATAN_BOUNDS[p.kode_kecamatan]);
      wilayahCenter = { lat: cLat, lng: cLng };
      wilayahNamaAcuan = `Kec. ${kecamatanName(p.kode_kecamatan)} (Estimasi Pusat)`;
      distanceToPrimaryCenter = haversineDistance(p.latitude, p.longitude, cLat, cLng);
    }

    // ── Estimated points (no real GPS) are never flagged as wrong dekade ──
    if (isEst) {
      items.push({
        ...p,
        distanceToCenter: distanceToPrimaryCenter,
        wilayahCenter,
        wilayahNamaAcuan,
        detectedWilayah: ownObj,
        distanceToDetectedCenter: 0,
        isWrongDekade: false,
        ownNaturalRadius: dbscanEps,
        dbscanStatus: 'estimated',
        knnConfidence: 0,
        knnMatchCount: 0,
        knnTotalCount: 0,
        distToOwnCluster: distanceToPrimaryCenter,
        analysisReason: 'Titik estimasi sementara (belum memiliki koordinat GPS lapangan).',
      });
      continue;
    }

    // ── Points completely outside Pulau Lombok (e.g. ocean / other island) ──
    if (!inLombok) {
      items.push({
        ...p,
        distanceToCenter: distanceToPrimaryCenter,
        wilayahCenter,
        wilayahNamaAcuan,
        detectedWilayah: null,
        distanceToDetectedCenter: 0,
        isWrongDekade: false,
        ownNaturalRadius: dbscanEps,
        dbscanStatus: 'noise',
        knnConfidence: 0,
        knnMatchCount: 0,
        knnTotalCount: 0,
        distToOwnCluster: distanceToPrimaryCenter,
        analysisReason: 'Koordinat GPS berada di luar Pulau Lombok (DBSCAN Noise ekstrem).',
      });
      continue;
    }

    // ── Determine DBSCAN membership of this point in its own dekade ──
    const clusterId = proj && ownDb ? ownDb.pointClusterId.get(proj.index) ?? -1 : -1;
    const isMajorInlier = clusterId !== -1 && Boolean(ownDb?.majorClusterIds.has(clusterId));
    const isMinorCluster = clusterId !== -1 && !isMajorInlier;
    const isSmallDekade = !ownDb || ownDb.totalPoints < 4;

    // Distance to nearest point in own dekade's valid major DBSCAN cluster (0m if already a major inlier!)
    const distToOwnCluster = isMajorInlier
      ? 0
      : distanceToOwnDbscanCluster(p.latitude, p.longitude, x, y, ownDb, proj ? proj.index : -1) ??
        distanceToPrimaryCenter;

    // ── Run Global kNN (Inverse-Distance Weighted Voting) ──
    const knnNeighbors = globalGrid.queryKNearest(
      x,
      y,
      knnK,
      knnMaxRadius,
      proj ? proj.index : -1,
    );

    const voteCounts = new Map<string, number>();
    const voteWeights = new Map<string, number>();
    const nearestDistByDekade = new Map<string, number>();
    let totalWeight = 0;

    for (let j = 0; j < knnNeighbors.length; j++) {
      const nb = knnNeighbors[j];
      const wCode = nb.pt.kodeWilayah;
      const weight = 1 / Math.max(nb.dist, 20);
      totalWeight += weight;
      voteCounts.set(wCode, (voteCounts.get(wCode) || 0) + 1);
      voteWeights.set(wCode, (voteWeights.get(wCode) || 0) + weight);
      if (!nearestDistByDekade.has(wCode)) {
        nearestDistByDekade.set(wCode, nb.dist);
      }
    }

    const effectiveK = Array.from(voteCounts.values()).reduce((a, b) => a + b, 0);
    const ownCount = voteCounts.get(p.kode_wilayah) || 0;
    const ownWeightRatio = totalWeight > 0 ? (voteWeights.get(p.kode_wilayah) || 0) / totalWeight : 0;
    const nearestSameDist = nearestDistByDekade.get(p.kode_wilayah) ?? Infinity;

    // Find top-voted candidate dekade from kNN
    let topDekade: string | null = null;
    let topWeight = 0;
    let topCount = 0;
    for (const [wCode, wScore] of voteWeights.entries()) {
      if (wScore > topWeight || (wScore === topWeight && topDekade !== null && wCode < topDekade)) {
        topWeight = wScore;
        topDekade = wCode;
        topCount = voteCounts.get(wCode) || 0;
      }
    }
    const topWeightRatio = totalWeight > 0 ? topWeight / totalWeight : 0;
    const nearestTopDist = topDekade ? nearestDistByDekade.get(topDekade) ?? Infinity : Infinity;

    // ── Hybrid DBSCAN + kNN Wrong-Dekade Decision ──
    let isWrongDekade = false;
    let dbscanStatus: 'inlier' | 'minor_cluster' | 'noise' = isMajorInlier
      ? 'inlier'
      : isMinorCluster
      ? 'minor_cluster'
      : 'noise';

    const hasStrongForeignKnn =
      Boolean(topDekade && topDekade !== p.kode_wilayah) &&
      effectiveK >= 3 &&
      topCount >= 3 &&
      nearestTopDist <= Math.max(500, dbscanEps * 1.6);

    if (hasStrongForeignKnn && topDekade) {
      if (isSmallDekade) {
        // Extra guard for tiny dekades (<4 total points): only flag if overwhelmingly inside another dekade
        // AND far from its own static reference center (> 1.2 km)
        const distRef = wRef
          ? haversineDistance(p.latitude, p.longitude, wRef.centerLat, wRef.centerLng)
          : Infinity;
        if (topCount >= 5 && topWeightRatio >= 0.85 && ownCount === 0 && distRef > 1200) {
          isWrongDekade = true;
          dbscanStatus = 'noise';
        }
      } else if (!isMajorInlier) {
        // Point is DBSCAN Noise OR tiny suspicious micro-cluster outside main dekade clusters!
        // Require clear foreign majority (>= 65% weighted) AND weak/absent own neighbors (<= 20% weighted)
        // AND clearly separated from own dekade's real houses (>= max(150m, eps * 0.5)) so border houses stay clean.
        const minSeparation = Math.max(150, dbscanEps * 0.5);
        if (
          topWeightRatio >= 0.65 &&
          ownWeightRatio <= 0.2 &&
          distToOwnCluster >= minSeparation &&
          nearestSameDist >= 100
        ) {
          isWrongDekade = true;
        }
      } else {
        // Point was weakly connected to a major cluster (e.g., long bridge chain in dense urban grid),
        // ONLY flag as wrong dekade if it has ZERO same-dekade neighbors within 200m
        // AND is overwhelmingly surrounded (>= 85% weight, >= 6 neighbors within 180m) by ONE foreign dekade.
        if (
          ownCount === 0 &&
          nearestSameDist > 200 &&
          topCount >= 6 &&
          topWeightRatio >= 0.85 &&
          nearestTopDist <= 180
        ) {
          isWrongDekade = true;
          dbscanStatus = 'noise';
        }
      }
    }

    const detectedWilayah: WilayahAcuan | null = isWrongDekade && topDekade
      ? getWilayahObj(topDekade)
      : isMajorInlier || (ownCount > 0 && ownWeightRatio >= 0.35)
      ? ownObj
      : topDekade && topCount >= 3 && nearestTopDist <= knnMaxRadius
      ? getWilayahObj(topDekade)
      : null;

    const distanceToDetectedCenter = detectedWilayah
      ? haversineDistance(p.latitude, p.longitude, detectedWilayah.centerLat, detectedWilayah.centerLng)
      : 0;

    // Distance displayed in table & used for "Titik Mencar" threshold:
    // Use distance to nearest valid DBSCAN cluster of own dekade (0m when safely inside own cluster!).
    // This completely eliminates false positives on elongated roads and multi-hamlet dekades!
    const effectiveDistance = isMajorInlier && !isWrongDekade ? 0 : distToOwnCluster;

    // Hitung keyakinan kNN konsisten terhadap dekade yang ditampilkan pada `detectedWilayah`
    // agar baik baris "Beda Dekade" maupun "Titik Mencar" selalu menampilkan persentase yang selaras.
    const detectedIsTopForeign = Boolean(detectedWilayah && topDekade && detectedWilayah.kode === topDekade && topDekade !== p.kode_wilayah);
    const knnConfidence = !detectedWilayah || effectiveK === 0
      ? 0
      : detectedIsTopForeign
      ? Math.round(topWeightRatio * 100)
      : Math.round(ownWeightRatio * 100);
    const knnMatchCount = !detectedWilayah || effectiveK === 0
      ? 0
      : detectedIsTopForeign
      ? topCount
      : ownCount;

    let analysisReason = 'Berada di dalam klaster DBSCAN dekade terdaftar.';
    if (isWrongDekade && detectedWilayah) {
      analysisReason = `DBSCAN: ${
        dbscanStatus === 'minor_cluster' ? 'Klaster mikro terisolasi' : 'Outlier/Noise'
      } (${Math.round(distToOwnCluster)} m dari klaster ${ownObj.nama}) • kNN: ${topCount}/${effectiveK} tetangga terdekat (${Math.round(
        topWeightRatio * 100,
      )}%) adalah ${detectedWilayah.kode} ${detectedWilayah.nama}.`;
    } else if (!isMajorInlier && !isSmallDekade) {
      analysisReason = `DBSCAN: Noise/mencar (${Math.round(distToOwnCluster)} m dari klaster terdekat ${ownObj.nama})${
        effectiveK > 0
          ? detectedIsTopForeign && detectedWilayah
            ? ` • kNN: ${topCount}/${effectiveK} (${Math.round(topWeightRatio * 100)}%) mengarah ke ${detectedWilayah.kode} ${detectedWilayah.nama} (di bawah ambang beda dekade 65%)`
            : ` • kNN: ${ownCount}/${effectiveK} (${Math.round(ownWeightRatio * 100)}%) tetangga se-dekade`
          : ' • Tidak ada tetangga dalam radius 1,2 km'
      }.`;
    }

    items.push({
      ...p,
      distanceToCenter: effectiveDistance,
      wilayahCenter,
      wilayahNamaAcuan,
      detectedWilayah,
      distanceToDetectedCenter,
      isWrongDekade,
      ownNaturalRadius: dbscanEps,
      dbscanStatus,
      knnConfidence,
      knnMatchCount,
      knnTotalCount: effectiveK,
      distToOwnCluster,
      analysisReason,
    });
  }

  return { items, clusterSummary };
}
