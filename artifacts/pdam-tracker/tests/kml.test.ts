import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAreaKml } from '../src/lib/kml.ts';

test('KML meng-escape nama dan atribut XML', () => {
  const output = generateAreaKml([{
    geometry: { type: 'Polygon', coordinates: [[[116, -8], [116.1, -8], [116.1, -8.1], [116, -8]]] },
    properties: { nama: 'Zona <A> & "B"', kode: "A&B'1" },
  }]);
  assert.match(output, /Zona &lt;A&gt; &amp; &quot;B&quot;/);
  assert.match(output, /<Data name="kode"><value>A&amp;B&apos;1<\/value><\/Data>/);
  assert.match(output, /<Polygon>/);
});

test('KML mengekspor MultiPolygon sebagai MultiGeometry', () => {
  const output = generateAreaKml([{
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[116, -8], [116.1, -8], [116.1, -8.1], [116, -8]]],
        [[[116.2, -8], [116.3, -8], [116.3, -8.1], [116.2, -8]]],
      ],
    },
    properties: { nama: 'Wilayah' },
  }]);
  assert.match(output, /<MultiGeometry><Polygon>/);
  assert.equal((output.match(/<Polygon>/g) || []).length, 2);
});

test('KML mengabaikan geometri yang bukan poligon', () => {
  const output = generateAreaKml([{ geometry: null, properties: { nama: 'Kosong' } }]);
  assert.doesNotMatch(output, /Placemark/);
});
