/**
 * Ambient types for the leaflet.heat plugin (Leaflet/Leaflet.heat v1.x).
 *
 * The plugin ships no TypeScript declarations. `declare module 'leaflet'`
 * here would REPLACE @types/leaflet's module (ambient module declarations
 * merge by replacement for the same specifier), so instead we extend the
 * real Leaflet namespace via `declare global` and keep the heat helpers on
 * the default-exported `leaflet` object that the plugin attaches to it.
 */
import * as L from 'leaflet';

declare module 'leaflet' {
  interface HeatLayerOptions {
    minOpacity?: number;
    maxZoom?: number;
    radius?: number;
    blur?: number;
    gradient?: Record<number, string>;
    /** leaflet.heat v1: max intensity (1.0 default). */
    max?: number;
  }

  type HeatPointLatLng = [number, number] | [number, number, number];

  interface HeatLayer extends L.Layer {
    setLatLngs(latlngs: HeatPointLatLng[]): HeatLayer;
    setOptions(options: HeatLayerOptions): HeatLayer;
    redraw(): HeatLayer;
  }

  /**
   * The leaflet.heat plugin attaches this factory to the leaflet object at
   * runtime (`import 'leaflet.heat'`).
   */
  function heatLayer(latlngs: HeatPointLatLng[], options?: HeatLayerOptions): HeatLayer;
}

export {};