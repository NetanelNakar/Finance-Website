/* ---------- UI Helpers---------- */

// Single-model history graph for Accuracy/Precision/Recall
export  const drawMetricsGraph = (canvas, metricsHistory, modelLabel = 'Model') => {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;

  // Clear
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, width, height);

  if (!metricsHistory || metricsHistory.length === 0) return;

  const padding = { top: 20, right: 20, bottom: 40, left: 60 };
  const gw = width - padding.left - padding.right;
  const gh = height - padding.top - padding.bottom;

  const allValues = metricsHistory.flatMap(m => [m.accuracy, m.precision, m.recall]).filter(v => Number.isFinite(v));
  const minValue = Math.min(...allValues);
  const maxValue = Math.max(...allValues);
  const valueRange = (maxValue - minValue) || 1;

  // grid
  ctx.strokeStyle = '#21262d';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding.top + (i * gh) / 4;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + gw, y);
    ctx.stroke();

    const value = maxValue - (i * valueRange) / 4;
    ctx.fillStyle = '#8b949e';
    ctx.font = '10px Segoe UI';
    ctx.textAlign = 'right';
    ctx.fillText(`${value.toFixed(1)}%`, padding.left - 5, y + 3);
  }

  const colors = {
    accuracy: '#10b981',
    precision: '#3b82f6',
    recall: '#f59e0b'
  };

  Object.entries(colors).forEach(([metric, color]) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();

    metricsHistory.forEach((point, i) => {
      const x = padding.left + (i * gw) / (metricsHistory.length - 1 || 1);
      const y = padding.top + gh - ((point[metric] - minValue) / valueRange) * gh;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });

    ctx.stroke();
  });

  // legend
  const legendY = height - 15;
  let i = 0;
  Object.entries(colors).forEach(([metric, color]) => {
    const x = padding.left + (i * 110);
    ctx.fillStyle = color;
    ctx.fillRect(x, legendY - 8, 12, 2);
    ctx.fillStyle = '#f0f6fc';
    ctx.font = '10px Segoe UI';
    ctx.textAlign = 'left';
    ctx.fillText(`${metric.charAt(0).toUpperCase() + metric.slice(1)} (${modelLabel})`, x + 15, legendY);
    i++;
  });
};

// Mini chart: last window real % change vs LSTM predicted % change
export  const drawLSTMLastWindowChart = (canvas, windowSeries) => {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;

  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, width, height);

  if (!windowSeries || windowSeries.length === 0) return;

  const padding = { top: 10, right: 15, bottom: 25, left: 45 };
  const gw = width - padding.left - padding.right;
  const gh = height - padding.top - padding.bottom;

  const ys = windowSeries.flatMap(p => [p.actualPct, p.predPct]).filter(v => Number.isFinite(v));
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return;
  if (minY === maxY) { minY -= 0.0001; maxY += 0.0001; } // avoid 0 range

  const yToPx = (v) => padding.top + (maxY - v) * (gh / (maxY - minY));
  const xToPx = (i) => padding.left + (i * gw) / (windowSeries.length - 1 || 1);

  // Grid + y ticks (in bps for readability)
  ctx.strokeStyle = '#21262d';
  ctx.lineWidth = 1;
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const yv = maxY - (i * (maxY - minY)) / ticks;
    const y = yToPx(yv);
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + gw, y);
    ctx.stroke();

    ctx.fillStyle = '#8b949e';
    ctx.font = '10px Segoe UI';
    ctx.textAlign = 'right';
    // show as bp (×10⁴) or %; here % with 2 dp
    ctx.fillText(`${(yv * 100).toFixed(2)}%`, padding.left - 5, y + 3);
  }

  // Zero line
  if (minY < 0 && maxY > 0) {
    const y0 = yToPx(0);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, y0);
    ctx.lineTo(padding.left + gw, y0);
    ctx.stroke();
  }

  // Plot actual (line)
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2;
  ctx.beginPath();
  windowSeries.forEach((p, i) => {
    const x = xToPx(i);
    const y = yToPx(p.actualPct);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Plot predicted (line)
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  windowSeries.forEach((p, i) => {
    const x = xToPx(i);
    const y = yToPx(p.predPct);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Legend
  const ly = height - 8;
  let lx = padding.left;
  const legend = [
    { label: 'Actual % Change', color: '#eab308' },
    { label: 'LSTM Pred % Change', color: '#3b82f6' }
  ];
  legend.forEach(item => {
    ctx.fillStyle = item.color;
    ctx.fillRect(lx, ly - 6, 12, 2);
    ctx.fillStyle = '#f0f6fc';
    ctx.font = '10px Segoe UI';
    ctx.textAlign = 'left';
    ctx.fillText(item.label, lx + 15, ly);
    lx += 120;
  });
};

/* ---------- Small UI Components helpers ---------- */

export  function MetricBox({ label, value, color }) {
  return (
    <div className="metric-box">
      <div className="metric-box__label">{label}</div>
      <div className="metric-box__value" style={{ color }}>
        {Number.isFinite(value) ? value.toFixed(1) + '%' : '—'}
      </div>
    </div>
  );
}

export  function ConfusionAndMSE({ title, metrics, showMSE }) {
  return (
    <div className="metrics-card">
      <div className="metrics-card__title">{title}</div>
      <div className={`metrics-grid ${showMSE ? 'metrics-grid--cols-2' : 'metrics-grid--cols-1'}`}>
        <div className="metrics-grid metrics-grid--cols-2">
          <SquareStat label="True Positive" value={metrics.truePositivesPct} color="#10b981" />
          <SquareStat label="False Positive" value={metrics.falsePositivesPct} color="#f87171" />
          <SquareStat label="False Negative" value={metrics.falseNegativesPct} color="#f59e0b" />
          <SquareStat label="True Negative" value={metrics.trueNegativesPct} color="#3b82f6" />
        </div>
        {showMSE && (
          <div className="mse-box">
            <div className="mse-box__label">Mean Squared Error (LSTM)</div>
            <div className="mse-box__value">{(metrics.mse * 1e6).toFixed(4)}</div>
            <div className="mse-box__unit">(×10⁻⁶)</div>
          </div>
        )}
      </div>
    </div>
  );
}

export  function SquareStat({ label, value, color }) {
  return (
    <div className="square-stat">
      <div className="square-stat__label">{label}</div>
      <div className="square-stat__value" style={{ color }}>
        {Number.isFinite(value) ? `${value.toFixed(2)}%` : '—'}
      </div>
    </div>
  );
}