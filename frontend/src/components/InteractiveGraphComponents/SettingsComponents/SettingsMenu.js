import React from 'react';
import { CHART_TYPES, STOCKS } from '../../../utilities/consts';
import { useNavigate } from 'react-router-dom';
import './SettingsMenu.css'; 

export default function SettingsMenu({ 
  openPanel, 
  setOpenPanel, 
  onClose, 
  chartType, 
  setChartType, 
  selectedStock, 
  setSelectedStock,
  riskLevel,
  setRiskLevel 
 }) {
  const navigate = useNavigate();

  const handlePanelClick = (panel) => {
    setOpenPanel(panel);
    onClose();
  };
  
  return (
    <div className="settings-menu-dropdown">
      {/* Stock selector */}
      <div className="settings-menu__section">
        <div className="settings-menu__section-title">Stock</div>
        <div className="settings-menu__button-group">
          {STOCKS.map(stock => (
            <button
              key={stock.value}
              onClick={() => setSelectedStock(stock.value)}
              className={`settings-menu__choice-btn ${selectedStock === stock.value ? 'settings-menu__choice-btn--active' : ''}`}
            >
              {stock.value}
            </button>
          ))}
        </div>
      </div>
      
      {/* Chart type selector */}
      <div className="settings-menu__section">
        <div className="settings-menu__section-title">Chart Type</div>
        <div className="settings-menu__button-group">
          {CHART_TYPES.map(type => (
            <button
              key={type.value}
              onClick={() => setChartType(type.value)}
              className={`settings-menu__choice-btn ${chartType === type.value ? 'settings-menu__choice-btn--active' : ''}`}
            >
              {type.label}
            </button>
          ))}
        </div>
      </div>
      
      {/* Risk Level Slider */}
      <div className="settings-menu__section">
        <div className="settings-menu__section-header">
          <span className="settings-menu__section-title">Risk Level</span>
          <span className="settings-menu__risk-value">{riskLevel}</span>
        </div>
        <input
          type="range"
          min="1"
          max="9"
          step="1"
          value={riskLevel}
          onChange={(e) => setRiskLevel(Number(e.target.value))}
          className="risk-slider"
        />
        <div className="settings-menu__risk-labels">
          <span>Most Risk (1)</span>
          <span>Least Risk (9)</span>
        </div>
      </div>

      <button
        className={`settings-menu-btn ${openPanel === 'indicators' ? 'active' : ''}`}
        onClick={() => handlePanelClick('indicators')}
      >
        Indicators
      </button>
      <button
        className={`settings-menu-btn ${openPanel === 'dates' ? 'active' : ''}`}
        onClick={() => handlePanelClick('dates')}
      >
        Dates
      </button>
      <button
        className="settings-menu-btn"
        onClick={() => navigate('/')}
      >
        Go Back Home
      </button>
      <button
        className="settings-menu-close"
        onClick={onClose}
      >
        Close
      </button>
    </div>
  );
}