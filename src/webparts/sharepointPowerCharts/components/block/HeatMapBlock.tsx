import * as React from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
import {
  buildCustomGradient,
  buildGradient,
  formatWeight,
  GradientSpec,
  interpolateGradient,
  normalizeWeight,
  toLeafletGradient
} from '../../data/heatColor';
import { shapeHeatPoints, HeatPoint, weightDomain } from '../../data/heatGeo';
import { DataRow, HeatMapBlockConfig } from '../../data/types';
import styles from '../SharepointPowerCharts.module.scss';

/**
 * Geographic heat map block — the Leaflet boundary component.
 *
 * All shaping/colouring happens in the pure modules (data/heatGeo,
 * data/heatColor) before the map is touched; this component owns only the
 * Leaflet lifecycle (create/destroy on mount/unmount/config-change, the
 * ChartBlock precedent), the tile layer, the heat layer, hover markers with
 * tooltips, and the legend overlay.
 */

export interface HeatMapBlockProps {
  config: HeatMapBlockConfig;
  /** Rows already filtered (global + block + linked) for this source. */
  rows: DataRow[];
}

interface BasemapSpec {
  url: string;
  attribution: string;
  subdomains?: string[];
}

const BASEMAPS: { [key: string]: BasemapSpec } = {
  light: {
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: ['a', 'b', 'c', 'd']
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: ['a', 'b', 'c', 'd']
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }
};

const DEFAULT_HEIGHT = 420;
const DEFAULT_RADIUS = 25;
const DEFAULT_BLUR = 15;
const DEFAULT_MIN_OPACITY = 0.05;
const LEGEND_SAMPLES = 12;

/** Resolve the tile layer for the configured basemap; null when unusable. */
function resolveBasemap(config: HeatMapBlockConfig): BasemapSpec | null {
  const kind = config.basemap || 'light';
  if (kind === 'custom') {
    const url = (config.tileUrlTemplate || '').trim();
    if (!url) {
      return null;
    }
    return { url, attribution: config.attribution || '' };
  }
  const spec = BASEMAPS[kind] || BASEMAPS.light;
  return config.attribution ? { ...spec, attribution: config.attribution } : spec;
}

/** Fit the map to the points (or a sane world view when there are none). */
function fitBounds(map: L.Map, points: HeatPoint[]): void {
  if (points.length === 0) {
    return;
  }
  if (points.length === 1) {
    map.setView([points[0].lat, points[0].lon], Math.max(map.getZoom(), 10));
    return;
  }
  const latlngs = points.map((p) => L.latLng(p.lat, p.lon));
  map.fitBounds(L.latLngBounds(latlngs), { padding: [24, 24] });
}

export default class HeatMapBlock extends React.Component<HeatMapBlockProps, { tilesFailed: boolean }> {
  private containerRef: React.RefObject<HTMLDivElement>;
  private map: L.Map | undefined;
  private resizeHandler: (() => void) | undefined;
  private shape: { points: HeatPoint[]; skipped: number };

  constructor(props: HeatMapBlockProps) {
    super(props);
    this.containerRef = React.createRef<HTMLDivElement>();
    this.state = { tilesFailed: false };
    this.shape = this.computeShape();
  }

  public componentDidMount(): void {
    this.createMap();
    this.resizeHandler = () => {
      if (this.map) {
        this.map.invalidateSize();
      }
    };
    window.addEventListener('resize', this.resizeHandler);
  }

  public componentDidUpdate(): void {
    this.shape = this.computeShape();
    this.destroyMap();
    this.createMap();
  }

  public componentWillUnmount(): void {
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
    }
    this.destroyMap();
  }

  private computeShape() {
    const config = this.props.config;
    return shapeHeatPoints(this.props.rows, {
      latColumn: config.latColumn,
      lonColumn: config.lonColumn,
      labelColumn: config.labelColumn,
      groupByColumn: config.groupByColumn,
      measure: config.measure
    });
  }

  private gradientSpec(): GradientSpec {
    const color = this.props.config.color || {};
    const custom = buildCustomGradient(color.stops);
    return custom || buildGradient(color.preset || 'blueRed');
  }

  private domain(): [number, number] {
    const color = this.props.config.color || {};
    const [dMin, dMax] = weightDomain(this.shape.points);
    const min = isFinite(color.min as number) ? (color.min as number) : dMin;
    const max = isFinite(color.max as number) ? (color.max as number) : dMax;
    return [min, max];
  }

  private destroyMap(): void {
    if (this.map) {
      this.map.remove();
      this.map = undefined;
    }
  }

  private createMap(): void {
    const el = this.containerRef.current;
    if (!el || this.shape.points.length === 0) {
      return;
    }
    const config = this.props.config;
    const map = L.map(el, {
      scrollWheelZoom: false,
      attributionControl: true
    });
    this.map = map;

    // Page-scroll courtesy: the map captures the wheel only after a click.
    map.on('click', () => {
      map.scrollWheelZoom.enable();
    });
    map.on('mouseout', () => {
      map.scrollWheelZoom.disable();
    });

    const basemap = resolveBasemap(config);
    if (basemap) {
      L.tileLayer(basemap.url, {
        attribution: basemap.attribution,
        subdomains: basemap.subdomains || 'abc',
        maxZoom: 19
      })
        .on('tileerror', () => {
          if (!this.state.tilesFailed) {
            this.setState({ tilesFailed: true });
          }
        })
        .addTo(map);
    } else {
      // Custom basemap without a URL: render the heat over a plain background.
      this.setState({ tilesFailed: true });
    }

    const [dMin, dMax] = this.domain();
    const spec = this.gradientSpec();
    const colorOpts = {
      min: dMin,
      max: dMax,
      logScale: !!(config.color && config.color.logScale)
    };

    const latlngs: [number, number, number][] = this.shape.points.map((p) => {
      const t = normalizeWeight(p.weight, dMin, dMax, colorOpts);
      // leaflet.heat intensity is 0..1; the gradient supplies the colour.
      return [p.lat, p.lon, Math.max(0.05, Math.min(1, t))];
    });

    const heat = L.heatLayer(latlngs, {
      radius: config.radius || DEFAULT_RADIUS,
      blur: config.blur === undefined ? DEFAULT_BLUR : config.blur,
      minOpacity: config.minOpacity === undefined ? DEFAULT_MIN_OPACITY : config.minOpacity,
      max: config.maxIntensity || 1.0,
      maxZoom: 17,
      gradient: toLeafletGradient(spec)
    });
    heat.addTo(map);

    if (config.showPoints !== false) {
      const group = L.layerGroup();
      for (let i = 0; i < this.shape.points.length; i++) {
        const p = this.shape.points[i];
        const t = normalizeWeight(p.weight, dMin, dMax, colorOpts);
        const marker = L.circleMarker([p.lat, p.lon], {
          radius: 4 + t * 4,
          color: interpolateGradient(spec, t),
          weight: 1,
          fillColor: interpolateGradient(spec, t),
          fillOpacity: 0.85
        });
        marker.bindTooltip(
          '<strong>' + this.escapeHtml(p.label) + '</strong><br/>' + formatWeight(p.weight),
          { direction: 'top', sticky: true }
        );
        group.addLayer(marker);
      }
      group.addTo(map);
    }

    fitBounds(map, this.shape.points);

    // Leaflet needs a non-zero container at init; in SharePoint edit mode /
    // hidden tabs the container can be 0x0 (review R4).
    window.requestAnimationFrame(() => {
      if (this.map) {
        this.map.invalidateSize();
        fitBounds(this.map, this.shape.points);
      }
    });
  }

  private escapeHtml(s: string): string {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private renderLegend(): React.ReactElement | null {
    const config = this.props.config;
    if (config.showLegend === false || this.shape.points.length === 0) {
      return null;
    }
    const [dMin, dMax] = this.domain();
    const spec = this.gradientSpec();
    const samples: string[] = [];
    for (let i = 0; i < LEGEND_SAMPLES; i++) {
      const t = i / (LEGEND_SAMPLES - 1);
      samples.push(interpolateGradient(spec, t));
    }
    const gradientCss = 'linear-gradient(to right, ' + samples.join(', ') + ')';
    return (
      <div className={styles.heatLegend}>
        <div className={styles.heatLegendBar} style={{ background: gradientCss }} />
        <div className={styles.heatLegendLabels}>
          <span>{formatWeight(dMin)}</span>
          <span>{formatWeight(dMax)}</span>
        </div>
      </div>
    );
  }

  public render(): React.ReactElement<{}> {
    const config = this.props.config;
    const height = config.height || DEFAULT_HEIGHT;
    const { points, skipped } = this.shape;

    if (points.length === 0) {
      return (
        <div className={styles.heatEmpty} style={{ height }}>
          <div className={styles.heatEmptyTitle}>No valid coordinates in this data</div>
          <div className={styles.heatEmptyHint}>
            Check the {config.latColumn} / {config.lonColumn} columns
            {skipped > 0 ? `; ${skipped} row${skipped === 1 ? '' : 's'} were skipped.` : '.'}
          </div>
        </div>
      );
    }

    return (
      <div className={styles.heatMap} style={{ height }}>
        <div className={styles.heatMapCanvas} ref={this.containerRef} />
        {this.renderLegend()}
        {this.state.tilesFailed ? (
          <div className={styles.heatTilesNote}>Basemap tiles unavailable</div>
        ) : null}
        {skipped > 0 ? (
          <div className={styles.heatSkippedNote}>
            {skipped} row{skipped === 1 ? '' : 's'} skipped (invalid coordinates)
          </div>
        ) : null}
      </div>
    );
  }
}