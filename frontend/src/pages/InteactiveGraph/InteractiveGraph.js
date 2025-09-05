import React, { useState, useRef, useEffect, useMemo, use } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import './InteractiveGraph.css';
import { fetchStockData, fetchDatesRange, fetchUser, getScheduleStatus, startServerSchedule, stopServerSchedule } from '../../utilities/fetchApi';
import {
  MIN_DATE,
  MAX_DATE,
  MAX_CANDLES,
  INDICATOR_LABELS,
  update_request_accepted_string,
  update_request_error_string,
  update_request_pending_string,
  data_update_complete_string,
  data_update_failed_string
} from '../../utilities/consts';
import { stringToDate, dateToString, addPredictions, toBackendDateFormat } from '../../utilities/helpers';
import { useSockets } from '../../utilities/SocketContext';
import IndicatorMenu from '../../components/InteractiveGraphComponents/IndicatorMenu/IndicatorMenu';
import ChartCanvas from '../../components/ChartCanvas/ChartCanvas';
import SettingsButton from '../../components/InteractiveGraphComponents/SettingsComponents/SettingsButton';
import SettingsMenu from '../../components/InteractiveGraphComponents/SettingsComponents/SettingsMenu';
import IndicatorLegend from '../../components/InteractiveGraphComponents/IndicatorLegend/IndicatorLegend';
import PredictionsButton from '../../components/InteractiveGraphComponents/PredictionsComponents/PredictionsButton';
import PredictionsMetricsModal from '../../components/InteractiveGraphComponents/PredictionsComponents/PredictionsMetricsModal';
import UpdateModal from '../../components/InteractiveGraphComponents/UpdataModal/UpdateModal';

/**
 * Main container component for the interactive charting application.
 * It is responsible for:
 * - Managing all application state (selected stock, date ranges, indicators, etc.).
 * - Handling data fetching and API calls for stock data and scheduling.
 * - Managing the WebSocket connection for real-time updates from the model server.
 * - Rendering all child UI components (menus, modals, the chart canvas itself).
 */

export default function InteractiveGraph() {
  // --- STATE MANAGEMENT ---

  // Chart and Indicator State
  const [activeIndicators, setActiveIndicators] = useState({
    sma: [], ema: [], rsi: [], macd: [], bollinger: [], stochastic: [], atr: [], ichimoku: []
  });
  const [showPredictions, setShowPredictions] = useState(false);
  const [chartType, setChartType] = useState('candlestick');
  const [riskLevel, setRiskLevel] = useState(5);

  // Data and Date State
  const [selectedStock, setSelectedStock] = useState('BTC');
  const [stockData, setStockData] = useState([]);
  const [startDate, setStartDate] = useState(stringToDate(MIN_DATE));
  const [endDate, setEndDate] = useState(stringToDate(MAX_DATE));
  const [minDate, setMinDate] = useState(stringToDate(MIN_DATE)); // Earliest available date from server
  const [maxDate, setMaxDate] = useState(stringToDate(MAX_DATE)); // Latest available date from server

  // UI State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [openPanel, setOpenPanel] = useState(null); // Tracks which panel ('indicators' or 'dates') is open
  const [showMetrics, setShowMetrics] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);

  // Server Interaction State
  // Manages the UI status for data update requests for EACH stock symbol individually.
  const [stockUpdateStatus, setStockUpdateStatus] = useState({});
  const [scheduleStatus, setScheduleStatus] = useState({ is_active: false, interval: 0 });
  const [isScheduleLoading, setIsScheduleLoading] = useState(true);

  // User Role State
  const [isAdmin, setIsAdmin] = useState(false);

  // --- REFS AND CONTEXT ---
  const { sockets, connectionStatus } = useSockets();
  const socket = sockets.model;
  const { isConnected } = connectionStatus.model || { isConnected: false };
  const sid = socket ? socket.id : null;
  const menuRef = useRef();
  const panelRef = useRef();

  // --- SIDE EFFECTS (useEffect) ---

  // Only admin users can see the Update Now Button.
  useEffect(() => {
    // Check if the user is an admin
    const isAdmin = localStorage.getItem('isAdmin');
    setIsAdmin(isAdmin || false);
  }, []);

  // --- WebSocket Event Listeners ---
  // This effect sets up listeners for real-time updates from the model server.
  // The return function is crucial for cleanup, preventing memory leaks by removing listeners when the component unmounts.
  useEffect(() => {
    if (!socket) {
      return;
    }

    // This will be called when the Model Server recived the update request
    const handleUpdateRequestAccepted = (data) => {
      const stockSymbol = data.stock;
      console.log('Server accepted update request:', data.message);
      setStockUpdateStatus(prev => ({
        ...prev,
        [stockSymbol]: { isUpdating: true, message: 'Request sent. Waiting for completion...', error: null }
      }));
    };

    // This will be called when there is already an update ongoing
    const handleUpdatePending = (data) => {
      const stockSymbol = data.stock;
      console.log('Server reports update already pending:', data.message);
      setStockUpdateStatus(prev => ({
        ...prev,
        [stockSymbol]: { isUpdating: true, message: 'An update is already in progress. Waiting for completion...', error: null }
      }));
    };

    // This will be called when there was an error with the request
    const handleUpdateRequestError = (data) => {
      console.error('Server reported an error with the request:', data.message);
      setError(`Request failed: ${data.message}`);
      setStockUpdateStatus(prev => ({
        ...prev,
        [selectedStock]: { isUpdating: false, message: null, error: `Request failed: ${data.message}` }
      }));
    };

    // This will be called when the Model Server finished his update, everyone will get this update
    const handleDataUpdateComplete = (data) => {
      const stockSymbol = data.stock;
      console.log('Received data_update_complete event:', data);

      fetchDatesRange(stockSymbol)
        .then(dataFetched => {
          if (stockSymbol === selectedStock) {
            setMinDate(stringToDate(dataFetched.start));
            setMaxDate(stringToDate(dataFetched.end));
          }
          setStockUpdateStatus(prev => ({
            ...prev,
            [stockSymbol]: { isUpdating: false, message: `Success! Data for ${stockSymbol} is up to date.`, error: null }
          }));
        })
        .catch(err => {
          console.error("Failed to fetch new date range:", err);
          setError('Data updated, but failed to fetch new date range.');
          setStockUpdateStatus(prev => ({
            ...prev,
            [selectedStock]: { isUpdating: false, message: null, error: `Request failed: ${data.message}` }
          }));
        });
    };

    // This will be called when there was an error with the update
    const handleDataUpdateFailed = (data) => {
      const stockSymbol = data.stock;
      console.error(`Received data_update_failed for ${stockSymbol}:`, data);
      setError(`Update failed: ${data.message || 'Unknown error'}`);
      setStockUpdateStatus(prev => ({
        ...prev,
        [stockSymbol]: { isUpdating: false, message: null, error: `Update failed for ${stockSymbol}: ${data.message || 'Unknown error'}` }
      }));
    };

    socket.on(update_request_accepted_string, handleUpdateRequestAccepted);
    socket.on(update_request_pending_string, handleUpdatePending);
    socket.on(update_request_error_string, handleUpdateRequestError);
    socket.on(data_update_complete_string, handleDataUpdateComplete);
    socket.on(data_update_failed_string, handleDataUpdateFailed);

    // Clean up connections on component unmount
    return () => {
      socket.off(update_request_accepted_string, handleUpdateRequestAccepted);
      socket.off(update_request_pending_string, handleUpdatePending);
      socket.off(update_request_error_string, handleUpdateRequestError);
      socket.off(data_update_complete_string, handleDataUpdateComplete);
      socket.off(data_update_failed_string, handleDataUpdateFailed);
    };
  }, [socket, selectedStock]);

  // Fetches the current server-side schedule status whenever the selected stock changes.
  useEffect(() => {
    setIsScheduleLoading(true);
    getScheduleStatus(selectedStock)
      .then(data => {
        console.log('Fetched schedule status:', data);
        setScheduleStatus(data);
      })
      .catch(err => console.error("Could not fetch schedule status", err))
      .finally(() => setIsScheduleLoading(false));
  }, [selectedStock]);

  // Fetches the primary OHLC and prediction data from the API whenever the user changes the date range or selected stock
  useEffect(() => {
    setLoading(true);
    setError(null);
    const startStringForAPI = dateToString(startDate);
    const endStringForAPI = dateToString(endDate);

    fetchStockData(toBackendDateFormat(startStringForAPI), toBackendDateFormat(endStringForAPI), selectedStock)
      .then(dataFetched => {
        setStockData(dataFetched.data || []);
        setLoading(false);
      })
      .catch(err => {
        setError('Failed to fetch stock data');
        setLoading(false);
      });
  }, [startDate, endDate, selectedStock]);

  // Fetches the available min/max date range from the server when the stock symbol changes.
  // This updates the limits of the DatePicker component.
  useEffect(() => {
    fetchDatesRange(selectedStock)
      .then(dataFetched => {
        setMinDate(stringToDate(dataFetched.start));
        setMaxDate(stringToDate(dataFetched.end));
      })
      .catch(err => {
        setError('Failed to fetch dates ranges');
      });
  }, [selectedStock]);

  // Handles closing the settings menu or panels when the user clicks outside of them.
  useEffect(() => {
    function handleClick(e) {
      if (
        (showSettingsMenu && menuRef.current && !menuRef.current.contains(e.target)) ||
        (openPanel && panelRef.current && !panelRef.current.contains(e.target))
      ) {
        setShowSettingsMenu(false);
        setOpenPanel(null);
      }
    }
    if (showSettingsMenu || openPanel) {
      document.addEventListener('mousedown', handleClick);
    }
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showSettingsMenu, openPanel]);

  // --- DATA PROCESSING PIPELINE (useMemo) ---

  // Here we define save for each point the closing price hour to the future
  // This will be used to calculate prediction performance
  // Using useMemo to improve efficiency, useMemo will not calculate processed again if stockData didnt change.
  const processedDataFull = useMemo(() => {
    let processed = stockData.map((d, index) => {
      let oneHourLaterPrice = null;
      if (index < stockData.length - 12 && d.close !== null && stockData[index + 12].close !== null) {
        oneHourLaterPrice = stockData[index + 12].close;
      }
      return { ...d, oneHourLaterPrice };
    });
    return addPredictions(processed);
  }, [stockData]);

  const downsampled = processedDataFull.length > MAX_CANDLES;

  // Here we down sample the data so it will have at most MAX_CANDLES.
  // The reason is that if there is to much candles, the graph will react much slower.
  const filteredData = useMemo(() => {
    if (processedDataFull.length > MAX_CANDLES) {
      const step = Math.floor(processedDataFull.length / MAX_CANDLES);
      const filtered = processedDataFull.filter((_, i) => i % step === 0);
      if (filtered.length > 0 && filtered[filtered.length - 1] !== processedDataFull[processedDataFull.length - 1]) {
        filtered.push(processedDataFull[processedDataFull.length - 1]);
      }
      return filtered;
    }
    return processedDataFull;
  }, [processedDataFull]);

  // --- EVENT HANDLERS ---

  // Those function handle the indicator panel in the top of the screen
  // Handlers for the IndicatorLegend component.
  const handleIndicatorColorChange = (type, idx, color) => {
    setActiveIndicators(prev => ({ ...prev, [type]: prev[type].map((cfg, i) => i === idx ? { ...cfg, color } : cfg) }));
  };

  const handleIndicatorRemove = (type, idx) => {
    setActiveIndicators(prev => ({ ...prev, [type]: prev[type].filter((_, i) => i !== idx) }));
  };

  // The below functions handle the data updating logic 
  // data updating = fetching new information and saving it in the data base

  // Save if the current stock is being updated or not
  const currentStockStatus = useMemo(() => {
    return stockUpdateStatus[selectedStock] || { isUpdating: false, message: null, error: null };
  }, [stockUpdateStatus, selectedStock]);

  // These just tells the Model Server to start an one time update
  const handleUpdateData = () => {
    if (!sid) {
      setError("Not connected to server. Please wait and try again.");
      return;
    }

    setStockUpdateStatus(prev => ({
      ...prev,
      [selectedStock]: { isUpdating: true, message: 'Sending update request...', error: null }
    }));
    setError(null);

    // Instead of fetch, we now emit a socket event.
    // We no longer need to pass the sid, as the server knows it.
    socket.emit('start_update_process', {
      stock: selectedStock
    });
  };

  const handleOneTimeUpdate = () => {
    handleUpdateData();
    setIsUpdateModalOpen(false);
  };

  // These handles the user request to create a schedular for selectedStock
  const handleStartScheduledUpdates = (intervals) => {
    startServerSchedule(selectedStock, intervals)
      .then(() => {
        // Update UI state immediately for responsiveness
        setScheduleStatus({ is_active: true, interval: intervals });
        setIsUpdateModalOpen(false);

        // Use the new state object to show a temporary message
        const message = `Server schedule set for every ${intervals * 5} minutes.`;
        setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { ...prev[selectedStock], isUpdating: false, message: message } }));

        // Clear the message after 5 seconds
        setTimeout(() => {
          setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { ...prev[selectedStock], message: null } }));
        }, 5000);
      })
      .catch(err => {
        setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { isUpdating: false, error: `Failed to set schedule: ${err.message}` } }));
        setError(`Failed to set schedule: ${err.message}`);
      });
  };

  // These handles the user request to delete the schedular for selectedStock
  const handleStopScheduledUpdates = () => {
    stopServerSchedule(selectedStock)
      .then(() => {
        // Update UI state immediately
        setScheduleStatus({ is_active: false, interval: 0 });
        setIsUpdateModalOpen(false);

        // Use the new state object to show a temporary message
        const message = "Server schedule stopped.";
        setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { ...prev[selectedStock], isUpdating: false, message: message } }));

        // Clear the message after 5 seconds
        setTimeout(() => {
          setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { ...prev[selectedStock], message: null } }));
        }, 5000);
      })
      .catch(err => {
        setError(`Failed to stop schedule: ${err.message}`);
        setStockUpdateStatus(prev => ({ ...prev, [selectedStock]: { isUpdating: false, error: `Failed to stop schedule: ${err.message}` } }));
      });
  };

  return (
    <div className="chart-app">
      {isAdmin && (
        <UpdateModal
          isOpen={isUpdateModalOpen}
          onClose={() => setIsUpdateModalOpen(false)}
          onUpdateNow={handleOneTimeUpdate}
          onStartScheduled={handleStartScheduledUpdates}
          onStopScheduled={handleStopScheduledUpdates}
          isScheduled={scheduleStatus}
          isUpdatingData={currentStockStatus.isUpdating}
        />
      )}
      <div className="container">
        <div className="top-menu">
          {/* --- ADMIN-ONLY UPDATE BUTTON --- */}
          {isAdmin && (
            <button
              className="update-data-btn"
              onClick={() => setIsUpdateModalOpen(true)}
              disabled={!sid || isScheduleLoading || currentStockStatus.isUpdating}
              title={!sid ? "Connecting..." : isScheduleLoading ? "Loading schedule..." : currentStockStatus.isUpdating ? `Update for ${selectedStock} in progress...` : "Update Data"}
            >
              {isScheduleLoading ? 'Loading...' : currentStockStatus.isUpdating ? 'Updating...' : 'Update Data'}
            </button>
          )}

          <div className="right-menu-group">
            <PredictionsButton onClick={() => setShowMetrics(!showMetrics)} is_active={showMetrics} />
            <div ref={menuRef} className="settings-menu-wrapper">
              <SettingsButton onClick={() => setShowSettingsMenu(v => !v)} />
              {showSettingsMenu && (
                <SettingsMenu
                  openPanel={openPanel}
                  setOpenPanel={panel => { setShowSettingsMenu(false); setOpenPanel(panel); }}
                  onClose={() => setShowSettingsMenu(false)}
                  chartType={chartType} setChartType={setChartType}
                  selectedStock={selectedStock} setSelectedStock={setSelectedStock}
                  riskLevel={riskLevel} setRiskLevel={setRiskLevel}
                />
              )}
            </div>
          </div>
        </div>

        {currentStockStatus.message && (
          <div className="status-message status-message--info">
            {currentStockStatus.message}
          </div>
        )}
        {currentStockStatus.error && (
          <div className="status-message status-message--error">
            {currentStockStatus.error}
          </div>
        )}

        <PredictionsMetricsModal data={processedDataFull} showMetrics={showMetrics} threshold_num={riskLevel} onClose={() => setShowMetrics(false)} />
        <IndicatorLegend activeIndicators={activeIndicators} onColorChange={handleIndicatorColorChange} onRemove={handleIndicatorRemove} />

        {openPanel === 'indicators' && (
          <div ref={panelRef} className="settings-panel">
            <IndicatorMenu activeIndicators={activeIndicators} setActiveIndicators={setActiveIndicators} showPredictions={showPredictions} setShowPredictions={setShowPredictions} />
          </div>
        )}
        {openPanel === 'dates' && (
          <div ref={panelRef} className="settings-panel">
            <div className="date-range-controls">
              <label>Start Date: <DatePicker selected={startDate} onChange={date => setStartDate(date)} minDate={minDate} maxDate={endDate} showTimeSelect timeIntervals={5} dateFormat="yyyy-MM-dd HH:mm" className="date-picker-input" /></label>
              <label>End Date: <DatePicker selected={endDate} onChange={date => setEndDate(date)} minDate={startDate} maxDate={maxDate} showTimeSelect timeIntervals={5} dateFormat="yyyy-MM-dd HH:mm" className="date-picker-input" /></label>
            </div>
          </div>
        )}

        {loading && <div className="status-message status-message--info">Loading...</div>}
        {error && <div className="status-message status-message--error">{error}</div>}
        {downsampled && (<div className="status-message status-message--warning">Too many candles selected. Displaying a downsampled chart for performance.</div>)}

        <div className="main-wrapper">
          <div className="chart-container">
            <ChartCanvas sampleData={filteredData} fullData={processedDataFull} activeIndicators={activeIndicators} showPredictions={showPredictions} chartType={chartType} />
            <div className="active-indicators-list">
              {Object.entries(activeIndicators).flatMap(([key, arr]) =>
                arr.map((cfg, idx) => (
                  <span key={key + idx} className="indicator-pill">
                    {INDICATOR_LABELS[key]}{cfg.period ? `(${cfg.period})` : ''}
                    <button className="indicator-pill-remove-btn"
                      onClick={() => { setActiveIndicators(prev => ({ ...prev, [key]: prev[key].filter((_, i) => i !== idx) })); }} title="Remove indicator"
                    >×</button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}