import { useEffect, type RefObject } from 'react';
import type { Map } from 'maplibre-gl';
import { toast } from 'sonner';
import { measureGeometri } from '@/lib/geodesic-metrics';
import { fiturDekatKursor, koordinatTerdekat } from './kanvas';
import type { ModeDigitasi } from '../DigitasiPanel';

export function useKanvas({
  map,
  opened,
  forceDisableTools,
  drawRef,
  drawingFeatureIds,
  modeRef,
  snapEnabledRef,
  finishDrawing,
  setLiveAreaGeometry,
  setLiveMeasure,
  setDrawReady,
}: {
  map: Map | null;
  opened: boolean;
  forceDisableTools: boolean;
  drawRef: { current: any };
  drawingFeatureIds: RefObject<(string | number)[]>;
  modeRef: RefObject<ModeDigitasi>;
  snapEnabledRef: RefObject<boolean>;
  finishDrawing: (id: string | number) => void;
  setLiveAreaGeometry: (value: unknown) => void;
  setLiveMeasure: (m: { luasM2: number; kelilingM: number } | null) => void;
  setDrawReady: (ready: boolean) => void;
}) {
  useEffect(() => {
    if (!opened || forceDisableTools || !map || drawRef.current) return;
    let active = true;
    Promise.all([import('terra-draw'), import('terra-draw-maplibre-gl-adapter')])
      .then(([terra, adapter]) => {
        if (!active || drawRef.current) return;
        const draw = new terra.TerraDraw({
          adapter: new adapter.TerraDrawMapLibreGLAdapter({ map }),
          modes: [
            new terra.TerraDrawLineStringMode({
              modeName: 'draw-pipa',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) =>
                  snapEnabledRef.current
                    ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), true)
                    : undefined,
                showSnappingPoint: true,
              },
              styles: { lineStringColor: '#2563eb', lineStringWidth: 2 },
            }),
            new terra.TerraDrawLineStringMode({
              modeName: 'draw-split',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) =>
                  snapEnabledRef.current
                    ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), true)
                    : undefined,
                showSnappingPoint: true,
              },
              styles: { lineStringColor: '#dc2626', lineStringWidth: 1.5, lineStringDash: [4, 3] },
            }),
            new terra.TerraDrawPointMode({
              modeName: 'draw-aksesoris',
              styles: { pointColor: '#d97706', pointWidth: 10 },
            }),
            new terra.TerraDrawPolygonMode({
              modeName: 'draw-area',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) =>
                  snapEnabledRef.current
                    ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), false)
                    : undefined,
                showSnappingPoint: true,
              },
              styles: { fillColor: '#059669', fillOpacity: 0.2, outlineColor: '#047857', outlineWidth: 1.5 },
            }),
            new terra.TerraDrawSelectMode({
              modeName: 'edit-bentuk',
              flags: {
                'edit-bentuk': {
                  feature: {
                    draggable: true,
                    coordinates: { draggable: true, midpoints: { draggable: true }, deletable: true },
                  },
                },
              },
            }),
          ],
        });
        draw.on('finish', finishDrawing);
        draw.on('change', () => {
          const snapshots = draw.getSnapshot();
          const selected = (drawingFeatureIds.current ?? [])
            .map((featureId) => draw.getSnapshotFeature(featureId))
            .filter(Boolean);
          const modeName =
            modeRef.current === 'area' ? 'draw-area' : modeRef.current === 'potong' ? 'draw-split' : 'draw-pipa';
          const current = [...snapshots]
            .reverse()
            .find((feature: any) => feature.properties?.mode === modeName && feature.geometry?.type !== 'Point');
          const measuredFeatures = selected.length ? selected : current ? [current] : [];
          if (!measuredFeatures.length) {
            setLiveMeasure(null);
            setLiveAreaGeometry(null);
            return;
          }
          setLiveMeasure(
            measuredFeatures.reduce(
              (total, feature: any) => {
                const measure = measureGeometri(feature.geometry);
                return { luasM2: total.luasM2 + measure.luasM2, kelilingM: total.kelilingM + measure.kelilingM };
              },
              { luasM2: 0, kelilingM: 0 },
            ),
          );
          const polygonCoordinates = measuredFeatures.flatMap((feature: any) => {
            if (feature.geometry?.type === 'Polygon') return [feature.geometry.coordinates];
            if (feature.geometry?.type === 'MultiPolygon') return feature.geometry.coordinates;
            return [];
          });
          setLiveAreaGeometry(
            polygonCoordinates.length === 0
              ? null
              : polygonCoordinates.length === 1
                ? { type: 'Polygon', coordinates: polygonCoordinates[0] }
                : { type: 'MultiPolygon', coordinates: polygonCoordinates },
          );
        });
        draw.start();
        drawRef.current = draw;
        setDrawReady(true);
        draw.setMode('edit-bentuk');
      })
      .catch(() => toast.error('Alat digitasi gagal dimuat. Muat ulang halaman lalu coba lagi.'));
    return () => {
      active = false;
      if (drawRef.current) {
        drawRef.current.stop();
        drawRef.current = null;
        setDrawReady(false);
      }
    };
  }, [opened, forceDisableTools, map, finishDrawing]);
}
