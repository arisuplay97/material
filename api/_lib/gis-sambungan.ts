// Perubahan titik dan seluruh ruasnya wajib satu pernyataan, termasuk riwayat.
// Baris dikunci menurut id supaya dua petugas tidak membelah pipa yang sama.
type Petugas = { id: number; name: string };
type Induk = { id: number; versi: string };
export async function sambung(
  sql: any,
  res: any,
  user: Petugas,
  induk: Induk[],
  pos: unknown,
  aset: Record<string, unknown> | null,
) {
  const ids = induk.map((p) => p.id);
  if (
    ![1, 2].includes(ids.length) ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !Number.isSafeInteger(id) || id < 1)
  ) {
    return res.status(400).json({ ok: false, error: 'Pilih satu pipa atau dua pipa yang berpotongan.' });
  }
  const result = await sql.query(
    `
 WITH daftar AS (
   SELECT * FROM jsonb_to_recordset($1::jsonb) x(id int,versi timestamptz)
 ), asli AS MATERIALIZED (
   SELECT p.* FROM gis_pipa p JOIN daftar d ON d.id=p.id
   WHERE p.updated_at=d.versi ORDER BY p.id FOR UPDATE OF p
 ), klik AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2),4326) AS geom),
 target AS (
    SELECT CASE WHEN (SELECT count(*) FROM daftar)=1 THEN ST_ClosestPoint(a.geom,k.geom)
       ELSE ST_ClosestPoint(ST_CollectionExtract(ST_Intersection(a.geom,b.geom),1),k.geom) END AS geom
    FROM (SELECT * FROM asli ORDER BY id LIMIT 1) a
    CROSS JOIN (SELECT * FROM asli ORDER BY id DESC LIMIT 1) b CROSS JOIN klik k
    WHERE (SELECT count(*) FROM asli)=(SELECT count(*) FROM daftar)
 ), titik AS (
    SELECT t.geom FROM target t CROSS JOIN klik k
    WHERE NOT ST_IsEmpty(t.geom) AND ST_DWithin(t.geom::geography,k.geom::geography,5)
 ), posisi AS (
    SELECT a.*,ST_LineLocatePoint(a.geom,t.geom) f FROM asli a CROSS JOIN titik t
 ), ruas AS (
    SELECT p.*, ST_LineSubstring(geom,0,f) kiri, ST_LineSubstring(geom,f,1) kanan
    FROM posisi p WHERE f>0 AND f<1
 ), layak AS (
    SELECT t.geom FROM titik t WHERE NOT EXISTS(
      SELECT 1 FROM ruas WHERE ST_Length(kiri::geography)<0.05 OR ST_Length(kanan::geography)<0.05
    ) AND (EXISTS(SELECT 1 FROM ruas) OR $3::jsonb IS NOT NULL)
 ), potong AS (
    UPDATE gis_pipa p SET geom=r.kiri, panjang_m=ST_Length(r.kiri::geography)
    FROM ruas r,layak WHERE p.id=r.id RETURNING p.*
 ), cabang AS (
    INSERT INTO gis_pipa (kode_pipa,nama_jalur,kategori,material,diameter_mm,panjang_m,tekanan_bar,status,tahun_pasang,zona_dma,sumber_air,atribut,geom)
    SELECT 'PIPA-WEB-'||nextval(pg_get_serial_sequence('gis_pipa','id')),r.nama_jalur,r.kategori,r.material,r.diameter_mm,
      ST_Length(r.kanan::geography),r.tekanan_bar,r.status,r.tahun_pasang,r.zona_dma,r.sumber_air,
      (COALESCE(r.atribut,'{}')-'referensi_aset'-'nomor_seri'-'pemeliharaan') || jsonb_build_object('induk_pipa',r.kode_pipa),r.kanan
    FROM ruas r JOIN potong p USING(id) RETURNING *
 ), input AS (SELECT $3::jsonb a),
 alat AS (
    INSERT INTO gis_aksesoris(kode_aksesoris,nama_aksesoris,kategori,tipe,kondisi,atribut,geom)
    SELECT COALESCE(a->>'kode_aksesoris','AKS-WEB-'||nextval(pg_get_serial_sequence('gis_aksesoris','id'))),
      a->>'nama_aksesoris',a->>'kategori',a->>'tipe',a->>'kondisi',(a->>'atribut')::jsonb,t.geom
    FROM input,layak t WHERE a IS NOT NULL RETURNING *
 ), sesudah AS (
   SELECT to_jsonb(p)-'geom'||jsonb_build_object('geom',ST_AsGeoJSON(p.geom,15)::jsonb,'peran','asal') item FROM potong p
   UNION ALL SELECT to_jsonb(c)-'geom'||jsonb_build_object('geom',ST_AsGeoJSON(c.geom,15)::jsonb,'peran','baru') FROM cabang c
   UNION ALL SELECT to_jsonb(a)-'geom'||jsonb_build_object('geom',ST_AsGeoJSON(a.geom,15)::jsonb,'peran','alat') FROM alat a
 ), log AS (
    INSERT INTO gis_edit_log(user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
    SELECT $4,$5,'gis_pipa',ARRAY(SELECT id FROM potong UNION ALL SELECT id FROM cabang),'sambung',
      COALESCE((SELECT jsonb_agg(to_jsonb(a)-'geom'||jsonb_build_object('geom',ST_AsGeoJSON(a.geom,15)::jsonb))
        FROM asli a JOIN potong USING(id)),'[]'),jsonb_agg(item) FROM sesudah HAVING count(*)>0 RETURNING id
 )
 SELECT (SELECT count(*) FROM asli)::int jumlah,(SELECT id FROM log) log_id,
    (SELECT id FROM alat) alat_id, ARRAY(SELECT id FROM cabang) ruas_baru,
    (SELECT ST_AsGeoJSON(geom)::json FROM layak) posisi
 `,
    [JSON.stringify(induk), JSON.stringify(pos), aset ? JSON.stringify(aset) : null, user.id, user.name],
  );
  const r = result[0];
  if (r.jumlah !== ids.length)
    return res.status(409).json({ ok: false, error: 'Pipa berubah. Periksa kembali lokasi sambungan.' });
  if (!r.log_id)
    return res
      .status(400)
      .json({ ok: false, error: 'Pilih titik pada pipa atau persimpangan dalam 5 m. Sisakan minimal 5 cm per ruas.' });
  return res.status(200).json({ ok: true, ...r });
}

export async function batalSambung(sql: any, res: any, user: Petugas, logId: number) {
  const rows = await sql.query(
    `
 WITH log AS MATERIALIZED (
    SELECT * FROM gis_edit_log WHERE id=$1 AND aksi='sambung' AND dibatalkan_pada IS NULL FOR UPDATE
 ), akhir AS (
    SELECT (j->>'id')::int id,j->>'peran' peran,(j->>'updated_at')::timestamptz versi FROM log,jsonb_array_elements(sesudah) j
 ), terkunci AS MATERIALIZED (
    SELECT p.id FROM gis_pipa p JOIN akhir a ON p.id=a.id WHERE a.peran<>'alat' AND a.versi=p.updated_at ORDER BY p.id FOR UPDATE OF p
 ), alat AS MATERIALIZED (
    SELECT v.id FROM gis_aksesoris v JOIN akhir a ON v.id=a.id WHERE a.peran='alat' AND a.versi=v.updated_at FOR UPDATE OF v
 ), layak AS (
    SELECT * FROM log WHERE (SELECT count(*) FROM terkunci)+(SELECT count(*) FROM alat) = (SELECT count(*) FROM akhir)
 ), pulih AS (
    UPDATE gis_pipa p SET geom=ST_SetSRID(ST_GeomFromGeoJSON(j->>'geom'),4326),panjang_m=(j->>'panjang_m')::numeric
    FROM layak,jsonb_array_elements(sebelum) j WHERE p.id=(j->>'id')::int RETURNING p.id
 ), hapus AS (
    DELETE FROM gis_pipa p USING akhir a,layak WHERE a.peran='baru' AND p.id=a.id RETURNING p.id
 ), lepas AS (
    DELETE FROM gis_aksesoris v USING alat,layak WHERE v.id=alat.id RETURNING v.id
 ), selesai AS (
    UPDATE gis_edit_log l SET dibatalkan_pada=now() FROM layak x WHERE l.id=x.id RETURNING l.*
 )
 INSERT INTO gis_edit_log(user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
 SELECT $2,$3,tabel,fitur_ids,'batal',sesudah,sebelum FROM selesai RETURNING id
 `,
    [logId, user.id, user.name],
  );
  if (!rows.length)
    return res
      .status(409)
      .json({ ok: false, error: 'Sambungan sudah berubah atau dibatalkan. Tidak ada ruas yang dihapus.' });
  return res.status(200).json({ ok: true });
}
