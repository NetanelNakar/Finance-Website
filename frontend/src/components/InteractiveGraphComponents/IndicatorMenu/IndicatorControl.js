import React from 'react';
import { DEFAULT_COLORS } from '../../../utilities/consts';

// This is a generic control for a single indicator type
export const IndicatorControl = ({
  label,
  indicatorKey,
  activeConfigs,
  newParams,
  fields, // Array of field definitions: [{name: 'period', min: 1, max: 200, width: 60}]
  hasColor,
  newColor,
  onRemove,
  onAdd,
  onParamChange,
  onColorChange,
  onExistingColorChange
}) => {
  return (
    <div className="indicator-menu__item indicator-menu__item--complex">
      <div className="indicator-menu__item-title">{label}</div>
      <div className="indicator-menu__active-list">
        {activeConfigs.map((cfg, idx) => (
          <div key={idx} className="indicator-menu__active-item">
            {hasColor && (
              <div
                className="indicator-menu__color-swatch"
                style={{ backgroundColor: cfg.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length] }}
              />
            )}
            <span>
              {Object.entries(cfg)
                .filter(([key]) => key !== 'color')
                .map(([key, value]) => `${key.charAt(0).toUpperCase()}: ${value}`)
                .join(', ')}
            </span>
            {hasColor && (
              <input
                type="color"
                value={cfg.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                onChange={(e) => onExistingColorChange(indicatorKey, idx, e.target.value)}
                className="indicator-menu__color-picker indicator-menu__color-picker--small"
                title="Change color"
              />
            )}
            <button onClick={() => onRemove(indicatorKey, idx)} className="indicator-menu__remove-btn">×</button>
          </div>
        ))}
      </div>
      <div className="indicator-menu__add-form">
        {fields.map(field => (
           <input
              key={field.name}
              type="number"
              value={newParams[field.name]}
              onChange={e => onParamChange(indicatorKey, field.name, parseInt(e.target.value) || 1)}
              min={field.min} max={field.max}
              className={`indicator-menu__number-input indicator-menu__number-input--width-${field.width}`}
              placeholder={field.name.charAt(0).toUpperCase()}
            />
        ))}
        {hasColor && (
          <input
            type="color"
            value={newColor}
            onChange={(e) => onColorChange(indicatorKey, e.target.value)}
            className="indicator-menu__color-picker"
            title="Choose color"
          />
        )}
        <button onClick={() => onAdd(indicatorKey)} className="indicator-menu__add-btn">Add</button>
      </div>
    </div>
  );
};