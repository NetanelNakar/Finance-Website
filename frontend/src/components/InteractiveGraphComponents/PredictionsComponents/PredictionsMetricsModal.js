import React, { useRef, useEffect, useState } from 'react';
import './PredictionsMetricsModal.css';

// Import logic helpers
import { calculateMetrics, ZERO_METRICS, getActualPctChange, calculateMetricsHistory } from './helpers/metricsLogic';

// Import UI and drawing helpers
import { 
  drawMetricsGraph, 
  drawLSTMLastWindowChart,
  MetricBox,
  ConfusionAndMSE
} from './helpers/MetricsUI';

export default function PredictionsMetricsModal({ data, showMetrics, threshold_num, onClose }) {
  const metricsCanvasRef = useRef(null);
  const lstmWindowCanvasRef = useRef(null);

  // --- UI STATE MANAGEMENT ---
  // Determines the "positive" class for metrics like Precision and Recall. 'Class 1' = Up, 'Class 0' = Down.
  const [classStats, setClassStats] = useState("Class 1"); 
  const [windowHours, setWindowHours] = useState(3);
  const [graphModel, setGraphModel] = useState('xgb'); // which model’s history graph to show

  // Pre-filter historical data
  const historicalData = data ? data.filter(p => !p.is_prediction) : [];

  // --- METRIC COMPUTATION ---
  
  const computeCurrent = (model) =>
    historicalData.length > 0
      ? calculateMetrics(data, historicalData.length - 1, threshold_num, windowHours, classStats, model)
      : { ...ZERO_METRICS };

  // Wrapper function to compute metrics over the entire dataset ("all-time average").
  // The large windowHours value (99999) ensures all historical data is included.
  const computeAverage = (model) =>
    calculateMetrics(data, historicalData.length - 1, threshold_num, 99999, classStats, model);

  // Current metrics
  const currentXGB = computeCurrent('xgb');
  const currentLSTM = computeCurrent('lstm');

  // Calculate and store the all-time average metrics for both models.
  const avgXGB = computeAverage('xgb');
  const avgLSTM = computeAverage('lstm');

  // --- SIDE EFFECTS FOR CANVAS DRAWING ---

  // This effect is responsible for drawing the main historical metrics graph.
  // It re-runs whenever the underlying data or any of the user-controlled settings change.
  useEffect(() => {
    if (!showMetrics || !historicalData.length) return;
    const canvas = metricsCanvasRef.current;
    if (!canvas) return;

    // History for the selected model: iterate through all historical points to build a time-series of metrics.
    const history = calculateMetricsHistory(
      data, 
      threshold_num, 
      windowHours, 
      classStats, 
      graphModel
    );

    canvas.width = 480;
    canvas.height = 300;
    drawMetricsGraph(canvas, history, graphModel === 'xgb' ? 'XGBoost' : 'LSTM');
  }, [data, showMetrics, threshold_num, windowHours, classStats, graphModel, historicalData.length]);

  // This effect draws the smaller chart comparing actual vs. predicted percentage change for the LSTM model.
  useEffect(() => {
    if (!showMetrics || !historicalData.length) return;
    const canvas = lstmWindowCanvasRef.current;
    if (!canvas) return;

    // Window points
    const windowPoints = Math.floor((windowHours * 60) / 5);
    const endIndex = historicalData.length - 1;
    const startIndex = Math.max(0, endIndex - windowPoints);
    const slice = historicalData.slice(startIndex, endIndex + 1);

    // Transform the data slice into a series of actual vs. predicted percentage changes.
    const windowSeries = slice.map(p => ({
      actualPct: getActualPctChange(p),
      predPct: (p.pct_prediction !== null && p.pct_prediction !== undefined) ? p.pct_prediction : null
    })).filter(row => row.actualPct !== null && row.predPct !== null);

    canvas.width = 480;
    canvas.height = 140;
    drawLSTMLastWindowChart(canvas, windowSeries);
  }, [data, showMetrics, windowHours, historicalData.length]);

  if (!showMetrics) return null;

  return (
    <div className="metrics-overlay" onClick={onClose}>
      <div className="metrics-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="metrics-header">
          <h3 className="metrics-header__title">Prediction Metrics ({windowHours}h Window)</h3>
          <div className="metrics-header__controls">
            <div className="control-group">
              {[{ label: 'Up', value: 'Class 1' }, { label: 'Down', value: 'Class 0' }].map(opt => (
                <button key={opt.value} onClick={() => setClassStats(opt.value)}
                  className={`control-group__button ${classStats === opt.value ? 'control-group__button--active' : ''}`}
                  style={{ '--active-bg': opt.value === 'Class 1' ? '#22c55e' : '#ef4444' }}
                > {opt.label} </button>
              ))}
            </div>
            <div className="control-group">
              {[1, 2, 3].map(hours => (
                <button key={hours} onClick={() => setWindowHours(hours)}
                  className={`control-group__button ${windowHours === hours ? 'control-group__button--active' : ''}`}
                  style={{ '--active-bg': '#3b82f6' }}
                >{hours}h</button>
              ))}
            </div>
            <div className="control-group">
              {[{ label: 'Graph: XGBoost', value: 'xgb' }, { label: 'Graph: LSTM', value: 'lstm' }].map(opt => (
                <button key={opt.value} onClick={() => setGraphModel(opt.value)}
                  className={`control-group__button ${graphModel === opt.value ? 'control-group__button--active' : ''}`}
                  style={{ '--active-bg': '#6366f1' }}
                > {opt.label} </button>
              ))}
            </div>
          </div>
          <button onClick={onClose} className="metrics-header__close-btn">×</button>
        </div>

        {/* Main Content Body */}
        <div className="metrics-body">
          {/* AVERAGE metrics */}
          <div className="metrics-grid">
            <div className="metrics-card">
              <div className="metrics-card__title">Average (All Time) — XGBoost</div>
              <div className="metrics-grid metrics-grid--cols-3">
                <MetricBox label="Avg Accuracy" value={avgXGB.accuracy} color="#10b981" />
                <MetricBox label="Avg Precision" value={avgXGB.precision} color="#3b82f6" />
                <MetricBox label="Avg Recall" value={avgXGB.recall} color="#f59e0b" />
              </div>
            </div>
            <div className="metrics-card">
              <div className="metrics-card__title">Average (All Time) — LSTM</div>
              <div className="metrics-grid metrics-grid--cols-3">
                <MetricBox label="Avg Accuracy" value={avgLSTM.accuracy} color="#10b981" />
                <MetricBox label="Avg Precision" value={avgLSTM.precision} color="#3b82f6" />
                <MetricBox label="Avg Recall" value={avgLSTM.recall} color="#f59e0b" />
              </div>
            </div>
          </div>

          {/* Confusion matrices + MSE */}
          <div className="metrics-grid">
            <ConfusionAndMSE title="All Time — XGBoost" metrics={avgXGB} showMSE={false} />
            <ConfusionAndMSE title="All Time — LSTM" metrics={avgLSTM} showMSE={true} />
          </div>

          {/* Graphs */}
          <div className="metrics-card">
            <canvas ref={metricsCanvasRef} className="metrics-canvas" />
          </div>
          <div className="metrics-card">
            <div className="metrics-card__title">Last Window: Real % Change vs LSTM Predicted % Change</div>
            <canvas ref={lstmWindowCanvasRef} className="metrics-canvas metrics-canvas--small" />
          </div>
        </div>

        <div className="metrics-footer">
          Metrics computed over a {windowHours}-hour sliding window. Total (all-time) predictions: XGB {avgXGB.totalPredictions}, LSTM {avgLSTM.totalPredictions}.
        </div>
      </div>
    </div>
  );
}