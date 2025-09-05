import React from 'react';
import { DEFAULT_COLORS, INDICATOR_LABELS } from '../../../utilities/consts';
import './IndicatorLegend.css';

export default function IndicatorLegend({ activeIndicators, onColorChange, onRemove }) {
  const getIndicatorConfigs = () => {
    const configs = [];
    Object.entries(activeIndicators).forEach(([indicatorType, indicatorConfigs]) => {
      indicatorConfigs.forEach((config, index) => {
        configs.push({
          type: indicatorType,
          label: INDICATOR_LABELS[indicatorType],
          config: config,
          index: index,
          color: config.color || DEFAULT_COLORS[index % DEFAULT_COLORS.length]
        });
      });
    });
    return configs;
  };

  const handleColorChange = (indicatorType, index, newColor) => {
    onColorChange(indicatorType, index, newColor);
  };

  const getIndicatorDescription = (type, config) => {
    // ... (This function remains unchanged)
    switch (type) {
      case 'sma': return `(${config.period})`;
      case 'ema': return `(${config.period})`;
      case 'rsi': return `(${config.period})`;
      case 'macd': return `(${config.fastPeriod},${config.slowPeriod},${config.signalPeriod})`;
      case 'bollinger': return `(${config.period},${config.multiplier})`;
      case 'stochastic': return `(${config.kPeriod},${config.dPeriod})`;
      case 'atr': return `(${config.period})`;
      case 'ichimoku': return '';
      default: return '';
    }
  };

  const allConfigs = getIndicatorConfigs();

  if (allConfigs.length === 0) {
    return (
      <div className="indicator-legend">
        <div className="indicator-legend__empty-message">
          No indicators active
        </div>
      </div>
    );
  }

  return (
    <div className="indicator-legend">
      <div className="indicator-legend__title">
        Active Indicators
      </div>
      <div className="indicator-legend__list">
        {allConfigs.map((item) => (
          <div
            key={`${item.type}-${item.index}`}
            className="indicator-legend__item"
          >
            <div
              className="indicator-legend__item-color-swatch"
              // This is a dynamic style based on props, so it stays inline.
              style={{ backgroundColor: item.color }}
            />
            <span className="indicator-legend__item-label">
              {item.label} {getIndicatorDescription(item.type, item.config)}
            </span>
            {(item.type === 'sma' || item.type === 'ema') && (
              <input
                type="color"
                value={item.color}
                onChange={(e) => handleColorChange(item.type, item.index, e.target.value)}
                className="indicator-legend__item-color-picker"
                title="Change color"
              />
            )}
            {onRemove && (
              <button
                onClick={() => onRemove(item.type, item.index)}
                className="indicator-legend__item-remove-btn"
                title="Remove indicator"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}