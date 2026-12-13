import React from 'react';
import type { ScheduleLayer } from '../../types/board';

interface LayerToggleBarProps {
  layers: ScheduleLayer[];
  visibleLayerIds: Set<string>;
  onToggleLayer: (layerId: string) => void;
  onShowAllLayers: () => void;
}

export const LayerToggleBar: React.FC<LayerToggleBarProps> = ({
  layers,
  visibleLayerIds,
  onToggleLayer,
  onShowAllLayers,
}) => {
  const sortedLayers = layers.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const isAllVisible = sortedLayers.every((l) => visibleLayerIds.has(l.id));

  return (
    <footer className="legend-filter-bar" aria-label="색상 범례 및 필터">
      <button
        id="btn-layer-all"
        type="button"
        className={`legend-chip ${isAllVisible ? 'legend-chip--all-active' : ''}`}
        onClick={onShowAllLayers}
      >
        <span>전체</span>
      </button>

      {sortedLayers.map((layer) => {
        const active = visibleLayerIds.has(layer.id);
        return (
          <button
            key={layer.id}
            id={`btn-layer-${layer.id}`}
            type="button"
            onClick={() => onToggleLayer(layer.id)}
            className={`legend-chip ${!active ? 'legend-chip--off' : ''}`}
            style={active ? { borderColor: layer.colorHex } : undefined}
            title={`${layer.name}: ${layer.description}`}
          >
            <span
              className="legend-square-swatch"
              style={{ backgroundColor: layer.colorHex }}
            />
            <span>{layer.name}</span>
          </button>
        );
      })}
    </footer>
  );
};
