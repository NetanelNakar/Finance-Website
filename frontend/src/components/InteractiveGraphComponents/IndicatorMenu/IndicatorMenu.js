import React, { useState } from 'react';
import { INDICATOR_DEFAULTS, DEFAULT_COLORS, indicatorControlsConfig } from '../../../utilities/consts';
import { IndicatorControl } from './IndicatorControl'; 
import './IndicatorMenu.css'; 

export default function IndicatorMenu({ activeIndicators, setActiveIndicators, showPredictions, setShowPredictions }) {
  
  // Holds the temporary parameter values for NEW indicators before they are added to the chart.
  // Each key (e.g., 'sma') corresponds to the input fields for that indicator type.
  const [newParams, setNewParams] = useState({
    sma: { ...INDICATOR_DEFAULTS.sma },
    ema: { ...INDICATOR_DEFAULTS.ema },
    rsi: { ...INDICATOR_DEFAULTS.rsi },
    macd: { ...INDICATOR_DEFAULTS.macd },
    bollinger: { ...INDICATOR_DEFAULTS.bollinger },
    stochastic: { ...INDICATOR_DEFAULTS.stochastic },
    atr: { ...INDICATOR_DEFAULTS.atr },
    ichimoku: { ...INDICATOR_DEFAULTS.ichimoku },
  });

  // Holds the temporary color selection for NEW indicators (only those with color pickers).
  const [newColors, setNewColors] = useState({
    sma: DEFAULT_COLORS[0],
    ema: DEFAULT_COLORS[1],
  });

  // --- EVENT HANDLERS ---

  /** Adds a new indicator configuration to the parent's state. */
  const handleAdd = (key) => {
    let newConfig;
    // For indicators with color, combine params and the selected color.
    if (key === 'sma' || key === 'ema') {
      const colorIndex = activeIndicators[key].length;
      newConfig = { 
        ...newParams[key], 
        color: newColors[key] || DEFAULT_COLORS[colorIndex % DEFAULT_COLORS.length]
      };
    } else {
      newConfig = { ...newParams[key] };
    }
    
    setActiveIndicators(prev => ({
      ...prev,
      [key]: [...prev[key], newConfig]
    }));
  };

  /** Removes an existing indicator from the parent's state by its type and index. */
  const handleRemove = (key, idx) => {
    setActiveIndicators(prev => ({
      ...prev,
      [key]: prev[key].filter((_, i) => i !== idx)
    }));
  };

  /** Updates the local `newParams` state as the user types in an input field for a new indicator. */
  const handleParamChange = (key, param, value) => {
    setNewParams(prev => ({
      ...prev,
      [key]: { ...prev[key], [param]: value }
    }));
  };

  /** Updates the local `newColors` state when the user changes a color picker for a new indicator. */
  const handleColorChange = (key, newColor) => {
    setNewColors(prev => ({
      ...prev,
      [key]: newColor
    }));
  };

  /** Updates the color of an *already active* indicator in the parent's state. */
  const handleExistingColorChange = (key, idx, newColor) => {
    setActiveIndicators(prev => ({
      ...prev,
      [key]: prev[key].map((config, i) => 
        i === idx ? { ...config, color: newColor } : config
      )
    }));
  };

  return (
    <div className="indicator-menu">
      <h3 className="indicator-menu__title">Technical Indicators</h3>
      <div className="indicator-menu__list">
        <div className="indicator-menu__item">
          <label className="indicator-menu__toggle-label">
            <input type="checkbox" checked={showPredictions} onChange={() => setShowPredictions(!showPredictions)} />
            Predictions
          </label>
        </div>

        {/* --- Dynamic Indicator Controls --- */}
        {/* This is the core of the component's architecture. It maps over a configuration array
            to render a generic `IndicatorControl` for each indicator, passing all necessary
            state and handlers. This avoids repeating JSX for every single indicator. */}
        {indicatorControlsConfig.map(config => (
          <IndicatorControl
            key={config.key}
            label={config.label}
            indicatorKey={config.key}
            activeConfigs={activeIndicators[config.key]}
            newParams={newParams[config.key]}
            fields={config.fields}
            hasColor={config.hasColor}
            newColor={newColors[config.key]}
            onAdd={handleAdd}
            onRemove={handleRemove}
            onParamChange={handleParamChange}
            onColorChange={handleColorChange}
            onExistingColorChange={handleExistingColorChange}
          />
        ))}

        {/* --- Special Case for Ichimoku --- */}
        {/* Ichimoku is handled separately because it has no input parameters, so it doesn't fit
            the generic `IndicatorControl` component which is designed for configurable fields. */}
        <div className="indicator-menu__item indicator-menu__item--complex">
            <div className="indicator-menu__item-title">Ichimoku</div>
            <div className="indicator-menu__active-list">
                {activeIndicators.ichimoku.map((cfg, idx) => (
                    <div key={idx} className="indicator-menu__active-item">
                        <span>Enabled</span>
                        <button onClick={() => handleRemove('ichimoku', idx)} className="indicator-menu__remove-btn">×</button>
                    </div>
                ))}
            </div>
            {activeIndicators.ichimoku.length === 0 && (
              <button onClick={() => handleAdd('ichimoku')} className="indicator-menu__add-btn">Add</button>
            )}
        </div>

      </div>
    </div>
  );
} 