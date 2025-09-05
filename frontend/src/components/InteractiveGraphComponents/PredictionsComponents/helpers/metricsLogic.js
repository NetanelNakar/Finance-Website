/**
 * This file contains all the pure logic for calculating performance metrics
 * for the prediction models. These functions are decoupled from React and
 * focus solely on data transformation and calculation.
 */

// --- DATA EXTRACTION HELPERS ---

/**
 * Extracts the binary (0/1) prediction from an XGBoost model's output.
 * @param {object} point - A single data point object.
 * @param {number} threshold_num - The risk level/threshold index to use.
 * @returns {0 | 1 | null} The binary prediction or null if not available.
 */
export const extractPredictionXGB = (point, threshold_num) => {
  if (point.binary_predictions && point.binary_predictions[`threshold_${threshold_num - 1}`] !== undefined) {
    return point.binary_predictions[`threshold_${threshold_num - 1}`];
  }
  return null;
};

/**
 * Extracts a binary (0/1) class prediction from an LSTM model's percentage prediction.
 * @param {object} point - A single data point object.
 * @returns {0 | 1 | null} 1 for a positive prediction (>0), 0 for non-positive (<=0), or null.
 */
export const extractPredictionLSTMClass = (point) => {
  if (point.pct_prediction !== undefined && point.pct_prediction !== null) {
    return point.pct_prediction > 0 ? 1 : 0;
  }
  return null;
};

/**
 * Determines the actual direction of price movement ('up' or 'down').
 * @param {object} point - A single data point object.
 * @returns {'up' | 'down' | null} The actual direction or null if it cannot be determined.
 */
export const getActualDirection = (point) => {
  if (point.oneHourLaterPrice !== null && point.oneHourLaterPrice !== undefined && point.close !== undefined && point.close !== null) {
    return point.oneHourLaterPrice >= point.close ? 'up' : 'down';
  }
  return null;
};

/**
 * Calculates the actual percentage change in price.
 * @param {object} point - A single data point object.
 * @returns {number | null} The percentage change (e.g., 0.01 for 1%) or null.
 */
export const getActualPctChange = (point) => {
  if (point.oneHourLaterPrice !== null && point.oneHourLaterPrice !== undefined && point.close !== undefined && point.close !== null) {
    return (point.oneHourLaterPrice - point.close) / point.close;
  }
  return null;
};

/** A constant object representing a zero-value state for all metrics. */
export const ZERO_METRICS = {
  accuracy: 0, precision: 0, recall: 0,
  truePositives: 0, falsePositives: 0, trueNegatives: 0, falseNegatives: 0,
  totalPredictions: 0, mse: 0
};

// --- CORE CLASSIFICATION LOGIC ---

/**
 * Classifies a single data point into 'tp', 'fp', 'fn', or 'tn' based on its
 * prediction and actual outcome. This is the single source of truth for the confusion matrix logic.
 * @param {object} point - The data point to classify.
 * @param {'xgb' | 'lstm'} model - The model type to use for prediction extraction.
 * @param {number} threshold_num - The risk threshold for the XGBoost model.
 * @param {'Class 1' | 'Class 0'} classStats - Defines the "positive" class ('Class 1' for 'up', 'Class 0' for 'down').
 * @returns {'tp' | 'fp' | 'fn' | 'tn' | null} The classification type or null if it cannot be determined.
 */
const getPointType = (point, model, threshold_num, classStats) => {
  const actualDir = getActualDirection(point);
  let pred = null;
  if (model === 'xgb') {
    pred = extractPredictionXGB(point, threshold_num);
  } else if (model === 'lstm') {
    pred = extractPredictionLSTMClass(point);
  }

  // If we can't determine prediction or actual, we can't classify it.
  if (pred === null || actualDir === null) return null;

  if (classStats === 'Class 1') { // Positive class is "Up"
    if (pred === 1 && actualDir === 'up') return 'tp';
    if (pred === 1 && actualDir === 'down') return 'fp';
    if (pred === 0 && actualDir === 'up') return 'fn';
    if (pred === 0 && actualDir === 'down') return 'tn';
  } else { // Positive class is "Down"
    if (pred === 0 && actualDir === 'down') return 'tp';
    if (pred === 0 && actualDir === 'up') return 'fp';
    if (pred === 1 && actualDir === 'down') return 'fn';
    if (pred === 1 && actualDir === 'up') return 'tn';
  }
  return null; // Should not be reached, but good for safety
};

// --- METRIC CALCULATION FUNCTIONS ---

/**
 * Calculates a full suite of metrics for a SINGLE window of data.
 * This is used for calculating "all-time" averages by providing a very large window.
 * It is less efficient for calculating a history of metrics.
 * @param {Array} data - The full dataset from the parent component.
 * @param {number} currentTimeIndex - The index in the data array to calculate up to.
 * @param {number} windowHours - The size of the lookback window in hours.
 * @returns {object} An object containing all calculated metrics.
 */
export const calculateMetrics = (data, currentTimeIndex, threshold_num, windowHours, classStats, model) => {
  if (!data || data.length === 0) return { ...ZERO_METRICS };

  // Only past/known points (no future predictions)
  const historicalData = data.filter(p => !p.is_prediction);
  if (historicalData.length === 0) return { ...ZERO_METRICS };

  // Convert hours → points (5-minute bars)
  const windowPoints = Math.floor((windowHours * 60) / 5);
  const startIndex = Math.max(0, currentTimeIndex - windowPoints);
  const endIndex = Math.min(currentTimeIndex, historicalData.length - 1);
  const windowData = historicalData.slice(startIndex, endIndex + 1);

  const counts = { tp: 0, fp: 0, tn: 0, fn: 0 };
  let total = 0;
  let squaredErrorSum = 0;
  let mseCount = 0;

  windowData.forEach(point => {
    // Get the classification for the current point.
    const type = getPointType(point, model, threshold_num, classStats);

    // If the point was classifiable, increment the appropriate counter.
    if (type) {
      counts[type]++;
      total++;
    }

    // Only compute MSE where pct_prediction exists (LSTM)
    if (model === 'lstm' && point.pct_prediction !== null && point.pct_prediction !== undefined) {
      const actualPct = getActualPctChange(point);
      if (actualPct !== null) {
        const err = actualPct - point.pct_prediction;
        squaredErrorSum += err * err;
        mseCount++;
      }
    }
  });

  const { tp, fp, tn, fn } = counts;

  const accuracy = total > 0 ? (tp + tn) / total : 0;
  let precision = 0, recall = 0;

  precision = (tp + fp) > 0 ? tp / (tp + fp) : 0;
  recall = (tp + fn) > 0 ? tp / (tp + fn) : 0;

  const mse = mseCount > 0 ? squaredErrorSum / mseCount : 0;

  const tpPct = total > 0 ? (tp / total) * 100 : 0;
  const fpPct = total > 0 ? (fp / total) * 100 : 0;
  const tnPct = total > 0 ? (tn / total) * 100 : 0;
  const fnPct = total > 0 ? (fn / total) * 100 : 0;

  return {
    accuracy: +(accuracy * 100).toFixed(2),
    precision: +(precision * 100).toFixed(2),
    recall: +(recall * 100).toFixed(2),

    // counts
    totalPredictions: total,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,

    // percentages
    truePositivesPct: +tpPct.toFixed(2),
    falsePositivesPct: +fpPct.toFixed(2),
    trueNegativesPct: +tnPct.toFixed(2),
    falseNegativesPct: +fnPct.toFixed(2),

    mse,
  };
};

/**
 * Calculates a time-series of metrics with high efficiency using a sliding window algorithm.
 * This is the primary function for generating data for the historical metrics graph.
 * @returns {Array<object>} An array of metrics objects ({accuracy, precision, recall}), one for each historical data point.
 */
export const calculateMetricsHistory = (data, threshold_num, windowHours, classStats, model) => {
  const historicalData = data.filter(p => !p.is_prediction);
  if (historicalData.length === 0) return [];

  const windowPoints = Math.floor((windowHours * 60) / 5);
  const history = [];
  
  // Live counters for the current window
  let counts = { tp: 0, fp: 0, tn: 0, fn: 0 };
  let total = 0;

  // Iterate through all historical data once
  for (let i = 0; i < historicalData.length; i++) {
    // ADD the "entering" point on the right side of the window
    const enteringPoint = historicalData[i];
    const enteringType = getPointType(enteringPoint, model, threshold_num, classStats);
    if (enteringType) {
      counts[enteringType]++;
      total++;
    }

    // SUBTRACT the "leaving" point from the left side of the window
    // This only starts happening after the window is full.
    if (i >= windowPoints) {
      const leavingPoint = historicalData[i - windowPoints];
      const leavingType = getPointType(leavingPoint, model, threshold_num, classStats);
      if (leavingType) {
        counts[leavingType]--;
        total--;
      }
    }

    // Now, calculate metrics based on the current state of the counts
    const { tp, fp, tn, fn } = counts;
    const accuracy = total > 0 ? (tp + tn) / total : 0;
    const precision = (tp + fp) > 0 ? tp / (tp + fp) : 0;
    const recall = (tp + fn) > 0 ? tp / (tp + fn) : 0;

    // Push the calculated metrics for the current point `i` into the history.
    history.push({
      accuracy: +(accuracy * 100).toFixed(2),
      precision: +(precision * 100).toFixed(2),
      recall: +(recall * 100).toFixed(2),
    });
  }

  return history;
};