import {
  cloneInstance,
  emptyBlock,
  parseInstanceConfig,
  serializeInstanceConfig,
  validateInstanceConfig,
  INSTANCE_SCHEMA_VERSION
} from '../src/webparts/sharepointPowerCharts/config/instanceConfig';
import { BlockConfig, HeatMapBlockConfig, InstanceConfig } from '../src/webparts/sharepointPowerCharts/data/types';

/** Narrow a BlockConfig to the heat-map variant for assertions. */
function asHeat(block: BlockConfig | undefined): HeatMapBlockConfig {
  return block as HeatMapBlockConfig;
}

/**
 * instanceConfig: heat-map block config validates through AJV and round-trips
 * parse/serialize; invalid heat-map configs (bad basemap enum, bad gradient
 * preset, non-numeric domain) are rejected with useful errors.
 */

function viewerWithHeatMap(overrides: Record<string, unknown> = {}): InstanceConfig {
  const block = emptyBlock('heat-map', 'demo') as unknown as Record<string, unknown>;
  return {
    schemaVersion: INSTANCE_SCHEMA_VERSION,
    instanceId: 'inst-hm-test',
    role: 'viewer',
    sources: [{ id: 'demo', kind: 'demo', name: 'Demo' }],
    useLinkedFilters: false,
    block: { ...block, ...overrides }
  } as unknown as InstanceConfig;
}

describe('instanceConfig: heat-map defaults', () => {
  it('emptyBlock produces a valid heat-map block with sensible defaults', () => {
    const block = asHeat(emptyBlock('heat-map', 'src-1'));
    expect(block.type).toBe('heat-map');
    expect(block.latColumn).toBe('Latitude');
    expect(block.lonColumn).toBe('Longitude');
    expect(block.measure).toEqual({ column: 'Value', agg: 'sum' });
    expect(block.color && block.color.preset).toBe('blueRed');
    expect(block.basemap).toBe('light');
    expect(block.height).toBe(420);
    expect(block.showLegend).toBe(true);
    expect(block.showPoints).toBe(true);
  });

  it('the default heat-map config validates', () => {
    const result = validateInstanceConfig(viewerWithHeatMap());
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });
});

describe('instanceConfig: heat-map round-trip', () => {
  it('parse(serialize(config)) preserves the heat-map block', () => {
    const config = viewerWithHeatMap({
      title: 'Incidents',
      latColumn: 'Lat',
      lonColumn: 'Lon',
      labelColumn: 'Site',
      groupByColumn: 'Region',
      measure: { column: 'Count', agg: 'sum' },
      color: { preset: 'turbo', logScale: true, min: 0, max: 100 },
      basemap: 'dark',
      radius: 30,
      blur: 20,
      maxIntensity: 1.5,
      height: 500,
      showLegend: false,
      showPoints: true
    });
    const text = serializeInstanceConfig(config);
    const parsed = parseInstanceConfig(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toBeDefined();
    const block = asHeat(parsed.config!.block);
    expect(block.type).toBe('heat-map');
    expect(block.latColumn).toBe('Lat');
    expect(block.lonColumn).toBe('Lon');
    expect(block.labelColumn).toBe('Site');
    expect(block.groupByColumn).toBe('Region');
    expect(block.measure).toEqual({ column: 'Count', agg: 'sum' });
    expect(block.color).toEqual({ preset: 'turbo', logScale: true, min: 0, max: 100 });
    expect(block.basemap).toBe('dark');
    expect(block.radius).toBe(30);
    expect(block.blur).toBe(20);
    expect(block.maxIntensity).toBe(1.5);
    expect(block.height).toBe(500);
    expect(block.showLegend).toBe(false);
    expect(block.showPoints).toBe(true);
  });

  it('custom colour stops round-trip', () => {
    const config = viewerWithHeatMap({
      color: {
        stops: [
          { t: 0, color: '#2c7bb6' },
          { t: 0.5, color: '#ffffbf' },
          { t: 1, color: '#d7191c' }
        ]
      }
    });
    const parsed = parseInstanceConfig(serializeInstanceConfig(config));
    expect(parsed.errors).toEqual([]);
    expect(asHeat(parsed.config!.block).color && asHeat(parsed.config!.block).color!.stops).toHaveLength(3);
  });

  it('cloneInstance deep-copies the heat-map config', () => {
    const config = viewerWithHeatMap();
    const clone = cloneInstance(config);
    asHeat(clone.block).color!.preset = 'viridis';
    expect(asHeat(config.block).color && asHeat(config.block).color!.preset).toBe('blueRed');
  });
});

describe('instanceConfig: heat-map validation rejects bad configs', () => {
  it('rejects an unknown basemap', () => {
    const result = validateInstanceConfig(viewerWithHeatMap({ basemap: 'satellite-hd' }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/basemap/);
  });

  it('rejects an unknown gradient preset', () => {
    const result = validateInstanceConfig(viewerWithHeatMap({ color: { preset: 'rainbow-deluxe' } }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/preset/);
  });

  it('rejects a non-numeric colour domain', () => {
    const result = validateInstanceConfig(viewerWithHeatMap({ color: { min: 'low' } }));
    expect(result.valid).toBe(false);
  });

  it('rejects a non-numeric radius', () => {
    const result = validateInstanceConfig(viewerWithHeatMap({ radius: 'big' }));
    expect(result.valid).toBe(false);
  });

  it('rejects a negative minOpacity', () => {
    const result = validateInstanceConfig(viewerWithHeatMap({ minOpacity: -0.5 }));
    expect(result.valid).toBe(false);
  });

  it('parseInstanceConfig surfaces schema errors for a bad heat-map config', () => {
    const text = serializeInstanceConfig(viewerWithHeatMap({ basemap: 'nope' }));
    const parsed = parseInstanceConfig(text);
    expect(parsed.config).toBeUndefined();
    expect(parsed.errors.join(' ')).toMatch(/Schema errors/);
  });
});