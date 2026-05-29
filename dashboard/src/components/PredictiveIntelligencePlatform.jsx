import React, { useState, useEffect } from 'react';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  ReferenceLine,
  Area,
  Line,
  ComposedChart
} from 'recharts';
import { 
  Activity, 
  AlertTriangle, 
  Cpu, 
  Database, 
  ShieldAlert, 
  RefreshCw, 
  TrendingUp, 
  Clock, 
  CheckCircle2, 
  Server,
  Zap,
  Info,
  X,
  BookOpen,
  Calendar,
  Layers,
  ArrowRight
} from 'lucide-react';

export default function PredictiveIntelligencePlatform() {
  const [data, setData] = useState({ history: [], forecast: [], combined: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("NORMAL"); // 'NORMAL' or 'CRITICAL_MELT_FAILURE'
  const [metadata, setMetadata] = useState(null);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [targetCi, setTargetCi] = useState("VertexO");
  const [selectedApp, setSelectedApp] = useState("VertexO");
  const [activeTicket, setActiveTicket] = useState(null);
  
  // New features for Fortune 5 Company grade requirements:
  const [granularity, setGranularity] = useState("hourly"); // 'hourly', 'daily', 'weekly'
  const [isLexiconOpen, setIsLexiconOpen] = useState(false);
  const [activeLexiconTerm, setActiveLexiconTerm] = useState(null);

  // System Lexicon Glossary data
  const glossary = {
    outage_banner: {
      title: "Outage Blast Radius Warning",
      badge: "Incident Response",
      icon: <ShieldAlert className="text-red-400" size={18} />,
      summary: "Impending Outage Detection",
      details: "A critical alarm triggered by the backend evaluation engine. If the Facebook Prophet forecasting model projects an Aggregate System Strain Index (yhat) exceeding the absolute failure threshold of 85 within the next 48 hours, the platform fires a P1 outage flag. This activates the Blast Radius banner, prompting site reliability teams to review the detrended telemetry leak outside of maintenance windows."
    },
    app_selector: {
      title: "Active App & CMDB Integration",
      badge: "CMDB Configuration",
      icon: <Server className="text-indigo-400" size={18} />,
      summary: "Multi-Service Cluster Diagnostics",
      details: "Integrates directly with the enterprise Configuration Management Database (CMDB) to target specific application nodes. Dynamic pre-training fits separate multivariate time-series models for each cluster (VertexO, SAP PO, SmartR, Savvy) on startup. VertexO serves as a healthy baseline, while SmartR is configured to simulate an impending CPU leakage and cascading resource degradation to demonstrate alert propagation."
    },
    strain_kpis: {
      title: "Aggregate Strain Index & KPIs",
      badge: "Metrics & KPIs",
      icon: <Activity className="text-blue-400" size={18} />,
      summary: "Telemetry Index Calculation",
      details: "Calculates the real-time physical workload and software load factor. The KPIs display current telemetry metrics (sn_acc_cpu_util, sw_db_active_sessions, latency, and log error rate). Aggregate System Strain (y) is computed via a non-linear regression weight matrix, applying a -75.0 mitigation offset during scheduled weekend maintenance windows to suppress false-positive alarms."
    },
    granularity_chart: {
      title: "Time-Series Forecasting & Granularities",
      badge: "Temporal Analysis",
      icon: <Calendar className="text-emerald-400" size={18} />,
      summary: "Adaptive Temporal Resampling",
      details: "Exhibits time-series historical data and forecasts on a single Composed Chart. The options permit shifting between: 1) Hourly: detailed 14-day telemetry showing exact planned maintenance valleys, 2) Daily: resampled YYYY-MM-DD means displaying macro trend shifts over 90 days, 3) Weekly: aggregated Year-Week averages for executive-level capacity planning and review."
    },
    telemetry_inspector: {
      title: "Interactive Telemetry Inspector",
      badge: "Deep Diagnostics",
      icon: <Layers className="text-cyan-400" size={18} />,
      summary: "Hover Detrend Diagnostics",
      details: "An interactive, hovering inspection card displaying specific detrended M.E.L.T. metrics (Metrics, Events, Logs, Traces) corresponding to the exact timeframe selected on the chart. On hover, the sidebar maps physical CPU percentages, database locks, response latency ms, and logs/sec error frequencies to explain the underlying vectors driving system strain."
    }
  };

  // Open Lexicon to a specific term
  const openLexicon = (termKey) => {
    setActiveLexiconTerm(termKey);
    setIsLexiconOpen(true);
  };

  // Fetch forecast data from FastAPI backend
  const fetchForecast = async (app = selectedApp) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`http://127.0.0.1:8000/api/forecast?app=${app}`);
      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }
      const payload = await response.json();
      
      if (payload.status === "success") {
        setData({
          history: payload.history,
          forecast: payload.forecast,
          combined: [] // We dynamically calculate combined inside our resampling logic!
        });
        setStatus(payload.forecast_status);
        setMetadata(payload.metadata);
        setTargetCi(payload.target_ci || app);
        setActiveTicket(payload.ticket);
      } else {
        throw new Error("API returned failure status");
      }
    } catch (err) {
      console.error(err);
      setError(`Failed to connect to FastAPI backend: ${err.message}. Make sure main.py is running on http://127.0.0.1:8000.`);
    } finally {
      setLoading(false);
    }
  };

  // Fetch forecast whenever selectedApp changes
  useEffect(() => {
    fetchForecast(selectedApp);
  }, [selectedApp]);

  // Dynamic Frontend Resampling (Hourly, Daily, Weekly)
  const getResampledData = () => {
    if (!data.history.length || !data.forecast.length) return [];
    
    // Combine raw history and forecast data
    const combinedRaw = [
      ...data.history.map(item => ({
        ds: item.ds,
        actual: item.y,
        cpu: item.sn_acc_cpu_util,
        sessions: item.sw_db_active_sessions,
        packetLoss: item.sevone_packet_loss_pct,
        latency: item.appd_trace_latency_ms,
        errors: item.log_elk_error_rate,
        alert: item.event_critical_alert,
        configuration_item: item.configuration_item || targetCi,
        type: 'History'
      })),
      ...data.forecast.map(item => ({
        ds: item.ds,
        yhat: item.yhat,
        yhat_lower: item.yhat_lower,
        yhat_upper: item.yhat_upper,
        cpu: item.regressors.sn_acc_cpu_util,
        sessions: item.regressors.sw_db_active_sessions,
        packetLoss: item.regressors.sevone_packet_loss_pct,
        latency: item.regressors.appd_trace_latency_ms,
        errors: item.regressors.log_elk_error_rate,
        alert: item.regressors.event_critical_alert,
        configuration_item: item.configuration_item || targetCi,
        type: 'Forecast'
      }))
    ];

    if (granularity === 'hourly') {
      // For hourly, show the last 14 days of history (336 hours) + 48 hours forecast
      // to keep the visual responsive and extremely clear!
      const histPart = combinedRaw.filter(i => i.type === 'History').slice(-336);
      const forePart = combinedRaw.filter(i => i.type === 'Forecast');
      
      return [...histPart, ...forePart].map(item => ({
        ...item,
        formattedTime: new Date(item.ds).toLocaleString('en-US', { 
          month: 'short', 
          day: 'numeric', 
          hour: '2-digit', 
          minute: '2-digit' 
        })
      }));
    }

    // Daily or Weekly Aggregations (resampling on the fly)
    const binned = {};
    combinedRaw.forEach(item => {
      let binKey;
      const date = new Date(item.ds);
      
      if (granularity === 'daily') {
        // Bin by Date String: YYYY-MM-DD
        binKey = date.toISOString().split('T')[0];
      } else {
        // Bin by Year-Week Number
        const firstJan = new Date(date.getFullYear(), 0, 1);
        const elapsedDays = Math.floor((date - firstJan) / (24 * 60 * 60 * 1000));
        const weekNum = Math.ceil((elapsedDays + firstJan.getDay() + 1) / 7);
        binKey = `${date.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
      }

      if (!binned[binKey]) {
        binned[binKey] = {
          key: binKey,
          rawDate: item.ds,
          formattedTime: granularity === 'daily'
            ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : `Week of ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
          actualSum: 0,
          actualCount: 0,
          yhatSum: 0,
          yhatLowerSum: 0,
          yhatUpperSum: 0,
          yhatCount: 0,
          cpuSum: 0,
          sessionsSum: 0,
          packetLossSum: 0,
          latencySum: 0,
          errorsSum: 0,
          alertSum: 0,
          count: 0,
          type: item.type
        };
      }

      const b = binned[binKey];
      b.count += 1;
      
      if (item.actual !== undefined) {
        b.actualSum += item.actual;
        b.actualCount += 1;
      }
      if (item.yhat !== undefined) {
        b.yhatSum += item.yhat;
        b.yhatLowerSum += item.yhat_lower;
        b.yhatUpperSum += item.yhat_upper;
        b.yhatCount += 1;
      }

      b.cpuSum += item.cpu;
      b.sessionsSum += item.sessions;
      b.packetLossSum += item.packetLoss;
      b.latencySum += item.latency;
      b.errorsSum += item.errors;
      b.alertSum += item.alert;
    });

    return Object.values(binned).map(b => {
      const res = {
        ds: b.rawDate,
        formattedTime: b.formattedTime,
        cpu: b.cpuSum / b.count,
        sessions: Math.round(b.sessionsSum / b.count),
        packetLoss: b.packetLossSum / b.count,
        latency: b.latencySum / b.count,
        errors: b.errorsSum / b.count,
        alert: b.alertSum > 0 ? 1 : 0,
        configuration_item: targetCi,
        type: b.type
      };

      if (b.actualCount > 0) {
        res.actual = b.actualSum / b.actualCount;
      }
      if (b.yhatCount > 0) {
        res.yhat = b.yhatSum / b.yhatCount;
        res.yhat_lower = b.yhatLowerSum / b.yhatCount;
        res.yhat_upper = b.yhatUpperSum / b.yhatCount;
        res.yhat_range = [res.yhat_lower, res.yhat_upper];
      }

      return res;
    }).sort((a, b) => new Date(a.ds) - new Date(b.ds));
  };

  const chartData = getResampledData();

  // Auto-update Telemetry Inspector selection when chart data changes
  useEffect(() => {
    if (chartData.length > 0) {
      // Find the first forecast element in binned data, or show last item
      const forecastStart = chartData.find(i => i.type === 'Forecast');
      setSelectedPoint(forecastStart || chartData[chartData.length - 1]);
    }
  }, [granularity, data]);

  // Format chart ticks based on temporal granularity
  const formatXAxisTick = (tickItem) => {
    try {
      const date = new Date(tickItem);
      if (granularity === 'hourly') {
        const month = date.toLocaleDateString('en-US', { month: 'short' });
        const day = date.getDate();
        const hr = String(date.getHours()).padStart(2, '0');
        const min = String(date.getMinutes()).padStart(2, '0');
        return `${month} ${day}, ${hr}:${min}`; // e.g., "Aug 17, 12:00"
      } else if (granularity === 'daily') {
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      } else {
        const month = date.toLocaleDateString('en-US', { month: 'short' });
        const day = date.getDate();
        return `Wk of ${month} ${day}`; // e.g., "Wk of Aug 17"
      }
    } catch (e) {
      return tickItem;
    }
  };

  // Custom tool-tip component
  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const dataPoint = payload[0].payload;
      return (
        <div className="glass-panel p-4 rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl text-slate-100 min-w-[260px]">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-2">
            <span className="text-xs text-slate-400 font-semibold">{dataPoint.formattedTime}</span>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              dataPoint.type === 'History' ? 'bg-blue-900/40 text-blue-400' : 'bg-purple-900/40 text-purple-400'
            }`}>
              {dataPoint.type}
            </span>
          </div>
          <div className="text-[10px] text-indigo-400 font-bold mb-2 flex items-center gap-1">
            <Server size={10} /> {dataPoint.configuration_item || targetCi}
          </div>
          
          <div className="space-y-1.5 text-sm">
            {dataPoint.actual !== undefined && (
              <div className="flex justify-between items-center">
                <span className="text-slate-400 font-medium flex items-center gap-1.5">
                  <Activity size={14} className="text-blue-400" /> Mean Strain (y):
                </span>
                <span className="font-semibold text-blue-400">{dataPoint.actual.toFixed(2)}</span>
              </div>
            )}
            
            {dataPoint.yhat !== undefined && (
              <>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-medium flex items-center gap-1.5">
                    <TrendingUp size={14} className="text-purple-400" /> Forecast (yhat):
                  </span>
                  <span className="font-semibold text-purple-400">{dataPoint.yhat.toFixed(2)}</span>
                </div>
                {dataPoint.yhat_lower !== undefined && (
                  <div className="flex justify-between items-center text-xs text-slate-500">
                    <span>95% Bounds:</span>
                    <span>[{dataPoint.yhat_lower.toFixed(1)} - {dataPoint.yhat_upper.toFixed(1)}]</span>
                  </div>
                )}
              </>
            )}

            <div className="border-t border-slate-800/80 my-2 pt-2 space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span className="flex items-center gap-1"><Cpu size={12} /> Mean CPU:</span>
                <span className="text-slate-200">{dataPoint.cpu.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span className="flex items-center gap-1"><Database size={12} /> Mean Sessions:</span>
                <span className="text-slate-200">{dataPoint.sessions}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span className="flex items-center gap-1"><Clock size={12} /> Mean Latency:</span>
                <span className="text-slate-200">{dataPoint.latency.toFixed(0)}ms</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span className="flex items-center gap-1"><AlertTriangle size={12} /> Log Errors:</span>
                <span className="text-slate-200">{dataPoint.errors.toFixed(2)}/s</span>
              </div>
            </div>
            
            {dataPoint.alert === 1 && (
              <div className="mt-2 bg-red-950/40 border border-red-900/60 rounded px-2 py-1 text-[10px] text-red-400 flex items-center gap-1.5 font-semibold">
                <ShieldAlert size={12} /> Alarm Suppressions Active
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  // Stats calculation
  const currentStrain = data.history.length > 0 ? data.history[data.history.length - 1].y : 0;
  const currentCPU = data.history.length > 0 ? data.history[data.history.length - 1].sn_acc_cpu_util : 0;
  const currentSessions = data.history.length > 0 ? data.history[data.history.length - 1].sw_db_active_sessions : 0;
  const peakForecastStrain = data.forecast.length > 0 ? Math.max(...data.forecast.map(i => i.yhat)) : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col bg-grid-pattern relative">
      
      {/* 3. DYNAMIC BLAST RADIUS ALERT BANNER */}
      {status === 'CRITICAL_MELT_FAILURE' && (
        <div className="w-full bg-red-600 text-white font-bold py-3 px-4 shadow-lg border-b border-red-500 z-40 flex items-center justify-between glow-red">
          <div className="flex items-center gap-3">
            <div className="bg-red-800 p-1.5 rounded-full animate-bounce">
              <ShieldAlert className="text-white" size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm md:text-base uppercase tracking-wider">CRITICAL MELT DOWN WARNING</p>
                <button 
                  onClick={() => openLexicon('outage_banner')}
                  className="hover:text-slate-200 transition-all"
                  aria-label="Blast radius lexicon"
                >
                  <Info size={14} />
                </button>
              </div>
              <p className="text-xs font-normal text-red-100 mt-0.5">
                Prophet model has projected Aggregate System Strain exceeding the failure threshold (yhat &gt; 85) within the next 48 hours.
              </p>
              {activeTicket && (
                <div className="mt-2 text-xs font-semibold bg-red-950/70 border border-red-400/40 p-2 rounded-lg flex flex-col sm:flex-row gap-x-4 gap-y-1 text-red-200">
                  <span>ServiceNow Incident: <strong className="text-white underline">{activeTicket.servicenow_ticket_id}</strong> (P1 - Critical)</span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>Remediation Status: {activeTicket.remediation_status}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
          <span className="hidden md:inline-block bg-red-900/60 border border-red-400 text-xs px-3 py-1 rounded-md uppercase font-bold text-red-200 animate-pulse">
            AWX Self-Healing Orchestration
          </span>
        </div>
      )}

      {/* Main Body */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto p-4 md:p-6 space-y-6 flex flex-col relative">
        
        {/* Header Section */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-900/30 p-5 rounded-2xl border border-slate-900 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600/10 p-2.5 rounded-xl border border-indigo-500/20 text-indigo-400">
              <Zap size={28} className="animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-slate-100 to-slate-400 bg-clip-text text-transparent">
                  M.E.L.T. Predictive Intelligence
                </h1>
                <button 
                  onClick={() => openLexicon('app_selector')}
                  className="text-slate-500 hover:text-slate-300 transition-all"
                  aria-label="App selector lexicon"
                >
                  <Info size={16} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <p className="text-xs text-slate-400 font-medium mr-2">
                  Facebook Prophet Multivariate Forecasting Engine &bull; Outage Prevention
                </p>
                <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 px-2 py-0.5 rounded text-[10px] font-bold text-slate-300">
                  <Server size={10} className="text-indigo-400" />
                  <span className="text-slate-500 font-semibold">Target CI:</span>
                  <span>{targetCi}</span>
                </div>
              </div>
            </div>
          </div>
          
          {/* 1. RUN FORECAST AND MULTI-APP SELECTION PANEL */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full md:w-auto">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-bold uppercase tracking-wider hidden sm:inline">Active App:</span>
              <select
                value={selectedApp}
                onChange={(e) => setSelectedApp(e.target.value)}
                disabled={loading}
                className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-bold py-2.5 px-3 rounded-xl focus:outline-none focus:border-indigo-500 shadow-md cursor-pointer transition-all disabled:opacity-50 min-w-[170px]"
              >
                <option value="VertexO">VertexO (Healthy)</option>
                <option value="SAP PO">SAP PO (Gateway)</option>
                <option value="SmartR">SmartR (CPU Leak Outage)</option>
                <option value="Savvy">Savvy (Quiet)</option>
              </select>
            </div>

            <button
              onClick={() => fetchForecast(selectedApp)}
              disabled={loading}
              className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-all shadow-md ${
                loading 
                  ? 'bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-700' 
                  : 'bg-indigo-600 text-white hover:bg-indigo-500 border border-indigo-400/20 active:scale-[0.98]'
              }`}
            >
              <RefreshCw size={14} className={`${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Re-calculating...' : 'Refresh Forecast'}
            </button>
          </div>
        </header>

        {/* Dashboard Error Alert */}
        {error && (
          <div className="bg-amber-950/30 border border-amber-900/60 p-4 rounded-xl text-sm text-amber-400 flex items-start gap-3">
            <AlertTriangle className="shrink-0 mt-0.5" size={18} />
            <div>
              <span className="font-semibold">Backend Connection Issue:</span> {error}
            </div>
          </div>
        )}

        {/* KPI Cards Panel */}
        <section className="relative">
          <div className="absolute -top-3 right-0 flex items-center gap-1 text-[10px] text-slate-500">
            <span>Metric Dictionary</span>
            <button 
              onClick={() => openLexicon('strain_kpis')}
              className="hover:text-slate-300 transition-all"
            >
              <Info size={12} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-2">
            <div className="glass-panel glow-indigo p-5 rounded-2xl flex items-center gap-4 transition-all hover:border-slate-800/80">
              <div className="bg-blue-500/10 p-3 rounded-xl border border-blue-500/20 text-blue-400">
                <Activity size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Current Strain (y)</p>
                <h3 className="text-2xl font-bold text-blue-400 mt-1">{currentStrain ? currentStrain.toFixed(1) : '--'}</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">Telemetry active</p>
              </div>
            </div>

            <div className="glass-panel p-5 rounded-2xl flex items-center gap-4 transition-all hover:border-slate-800/80">
              <div className="bg-purple-500/10 p-3 rounded-xl border border-purple-500/20 text-purple-400">
                <TrendingUp size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Peak Project Strain (yhat)</p>
                <h3 className={`text-2xl font-bold mt-1 ${peakForecastStrain > 85 ? 'text-red-400' : 'text-purple-400'}`}>
                  {peakForecastStrain ? peakForecastStrain.toFixed(1) : '--'}
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5">Next 48 hours</p>
              </div>
            </div>

            <div className="glass-panel p-5 rounded-2xl flex items-center gap-4 transition-all hover:border-slate-800/80">
              <div className="bg-cyan-500/10 p-3 rounded-xl border border-cyan-500/20 text-cyan-400">
                <Cpu size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Current CPU Util</p>
                <h3 className="text-2xl font-bold text-cyan-400 mt-1">{currentCPU ? `${currentCPU.toFixed(1)}%` : '--'}</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">sn_acc_cpu_util</p>
              </div>
            </div>

            <div className="glass-panel p-5 rounded-2xl flex items-center gap-4 transition-all hover:border-slate-800/80">
              <div className="bg-teal-500/10 p-3 rounded-xl border border-teal-500/20 text-teal-400">
                <Database size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Database Active Sessions</p>
                <h3 className="text-2xl font-bold text-teal-400 mt-1">{currentSessions ? currentSessions : '--'}</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">sw_db_active_sessions</p>
              </div>
            </div>
          </div>
        </section>

        {/* Primary Chart Area & Diagnostics */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 items-stretch">
          
          {/* 2. LARGE LINE CHART */}
          <div className="glass-panel glow-indigo p-5 rounded-2xl border border-slate-900 lg:col-span-2 flex flex-col">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  Time-Series Strain Forecasting
                  <button 
                    onClick={() => openLexicon('granularity_chart')}
                    className="text-slate-500 hover:text-slate-300 transition-all"
                  >
                    <Info size={15} />
                  </button>
                </h2>
                <p className="text-xs text-slate-500">Historical actuals vs multivariate projected confidence intervals</p>
              </div>

              {/* GRANULARITY SEGMENTED CONTROL */}
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <div className="bg-slate-950/80 p-0.5 border border-slate-800 rounded-lg flex items-center">
                  <button
                    onClick={() => setGranularity("hourly")}
                    className={`px-3 py-1 text-[10px] font-bold rounded transition-all uppercase tracking-wide ${
                      granularity === 'hourly' 
                        ? 'bg-indigo-600 text-white shadow-sm' 
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hourly
                  </button>
                  <button
                    onClick={() => setGranularity("daily")}
                    className={`px-3 py-1 text-[10px] font-bold rounded transition-all uppercase tracking-wide ${
                      granularity === 'daily' 
                        ? 'bg-indigo-600 text-white shadow-sm' 
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Daily
                  </button>
                  <button
                    onClick={() => setGranularity("weekly")}
                    className={`px-3 py-1 text-[10px] font-bold rounded transition-all uppercase tracking-wide ${
                      granularity === 'weekly' 
                        ? 'bg-indigo-600 text-white shadow-sm' 
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Weekly
                  </button>
                </div>

                <div className="hidden sm:flex gap-3 text-[10px] font-semibold">
                  <span className="flex items-center gap-1 text-slate-400">
                    <span className="w-2.5 h-0.5 bg-blue-500 inline-block"></span> Actual
                  </span>
                  <span className="flex items-center gap-1 text-slate-400">
                    <span className="w-2.5 h-0.5 bg-purple-500 border-t border-dashed inline-block"></span> Forecast
                  </span>
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-[380px] w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                    onMouseMove={(state) => {
                      if (state.activePayload && state.activePayload.length) {
                        setSelectedPoint(state.activePayload[0].payload);
                      }
                    }}
                  >
                    <defs>
                      <linearGradient id="forecastGlow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#a855f7" stopOpacity={0.15} />
                        <stop offset="100%" stopColor="#a855f7" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b/60" vertical={false} />
                    <XAxis 
                      dataKey="ds" 
                      tickFormatter={formatXAxisTick} 
                      stroke="#475569" 
                      tickLine={false} 
                      tick={{ fontSize: 10 }}
                      minTickGap={granularity === 'hourly' ? 60 : granularity === 'daily' ? 10 : 2}
                    />
                    <YAxis 
                      stroke="#475569" 
                      tickLine={false} 
                      tick={{ fontSize: 10 }}
                      domain={[0, 100]}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    
                    {/* Failure threshold reference line at 85 */}
                    <ReferenceLine 
                      y={85} 
                      stroke="#ef4444" 
                      strokeWidth={1.5} 
                      strokeDasharray="6 4"
                      label={{ 
                        value: "FAILURE THRESHOLD (85)", 
                        fill: "#ef4444", 
                        fontSize: 9, 
                        fontWeight: "bold",
                        position: "top",
                        offset: 6
                      }} 
                    />
                    
                    {/* Shaded confidence interval area (between yhat_lower and yhat_upper) */}
                    {granularity !== 'weekly' && (
                      <Area
                        dataKey="yhat_range"
                        stroke="none"
                        fill="url(#forecastGlow)"
                        fillOpacity={1.0}
                        name="Confidence Interval"
                      />
                    )}

                    {/* Historical Actual System Strain (y) as solid line */}
                    <Line 
                      type="monotone" 
                      dataKey="actual" 
                      stroke="#3b82f6" 
                      strokeWidth={2.5} 
                      dot={granularity === 'weekly'}
                      activeDot={{ r: 4, stroke: '#1d4ed8', strokeWidth: 2 }}
                      name="Actual Strain"
                    />

                    {/* Forecasted System Strain (yhat) as dotted line */}
                    <Line 
                      type="monotone" 
                      dataKey="yhat" 
                      stroke="#a855f7" 
                      strokeWidth={2.5} 
                      strokeDasharray="5 5"
                      dot={granularity === 'weekly'}
                      activeDot={{ r: 4, stroke: '#7e22ce', strokeWidth: 2 }}
                      name="Forecasted yhat"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="w-full h-full flex flex-col justify-center items-center text-slate-500 gap-3 border border-dashed border-slate-800 rounded-2xl">
                  <Activity className="animate-pulse" size={32} />
                  <span>No forecast data loaded. Click 'Refresh Forecast'.</span>
                </div>
              )}
            </div>
          </div>

          {/* Timeframe Inspector & Regressors Diagnosis */}
          <div className="glass-panel p-5 rounded-2xl border border-slate-900 flex flex-col justify-between">
            <div>
              <div className="border-b border-slate-800 pb-3 mb-4 flex justify-between items-center">
                <div>
                  <h3 className="font-bold flex items-center gap-2">
                    <Layers size={18} className="text-indigo-400" /> Telemetry Inspector
                  </h3>
                  <p className="text-xs text-slate-500">Examine details of the selected timeframe</p>
                </div>
                <button 
                  onClick={() => openLexicon('telemetry_inspector')}
                  className="text-slate-500 hover:text-slate-300 transition-all"
                >
                  <Info size={15} />
                </button>
              </div>

              {selectedPoint ? (
                <div className="space-y-4">
                  <div className="flex justify-between items-center bg-slate-950/60 p-3 rounded-xl border border-slate-900">
                    <span className="text-xs text-slate-400 font-semibold">Selected Stamp:</span>
                    <span className="text-xs font-bold text-slate-200 text-right">{selectedPoint.formattedTime}</span>
                  </div>

                  <div className="flex justify-between items-center bg-slate-950/30 px-3 py-2 rounded-xl border border-slate-900/60 text-xs">
                    <span className="text-slate-500 font-semibold">Asset (CMDB CI):</span>
                    <span className="font-bold text-slate-300 text-right">{selectedPoint.configuration_item || targetCi}</span>
                  </div>

                  {activeTicket && (
                    <div className="bg-slate-950/60 p-3 rounded-xl border border-red-950/30 space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-red-400 font-bold flex items-center gap-1">
                          <ShieldAlert size={14} /> ServiceNow Ticket
                        </span>
                        <span className="text-white font-bold bg-red-950/60 border border-red-900/50 px-2 py-0.5 rounded text-[10px]">
                          {activeTicket.servicenow_ticket_id}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium">
                        Remediation Status:
                        <span className="text-slate-200 block font-bold mt-1 pl-2 border-l border-indigo-500">
                          {activeTicket.remediation_status}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-900/60">
                      <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Strain Value</span>
                      <span className={`text-xl font-extrabold mt-1 block ${
                        selectedPoint.actual !== undefined 
                          ? 'text-blue-400' 
                          : selectedPoint.yhat > 85 
                          ? 'text-red-400 animate-pulse' 
                          : 'text-purple-400'
                      }`}>
                        {selectedPoint.actual !== undefined 
                          ? selectedPoint.actual.toFixed(2) 
                          : selectedPoint.yhat.toFixed(2)
                        }
                      </span>
                      <span className="text-[9px] text-slate-500 mt-1 block font-medium">
                        {selectedPoint.type === 'History' ? 'Mean Telemetry' : 'Predicted yhat'}
                      </span>
                    </div>

                    <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-900/60 flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Alert Status</span>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded mt-2 inline-block ${
                          selectedPoint.alert === 1 
                            ? 'bg-red-950/40 text-red-400 border border-red-900/50' 
                            : 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/50'
                        }`}>
                          {selectedPoint.alert === 1 ? 'TRIGGERED' : 'CLEAR'}
                        </span>
                      </div>
                      <span className="text-[9px] text-slate-500 mt-1 block font-medium">event_critical_alert</span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <span className="text-xs text-slate-500 font-bold uppercase tracking-wider block mb-2">Multivariate Regressors</span>
                    
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center bg-slate-900/20 px-3 py-2 rounded-lg border border-slate-900/60 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5"><Cpu size={14} className="text-cyan-400" /> CPU Utilization</span>
                        <span className="font-bold text-slate-200">{selectedPoint.cpu.toFixed(1)}%</span>
                      </div>
                      <div className="flex justify-between items-center bg-slate-900/20 px-3 py-2 rounded-lg border border-slate-900/60 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5"><Database size={14} className="text-teal-400" /> Active DB Sessions</span>
                        <span className="font-bold text-slate-200">{selectedPoint.sessions}</span>
                      </div>
                      <div className="flex justify-between items-center bg-slate-900/20 px-3 py-2 rounded-lg border border-slate-900/60 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5"><Clock size={14} className="text-indigo-400" /> Response Latency</span>
                        <span className="font-bold text-slate-200">{selectedPoint.latency.toFixed(0)} ms</span>
                      </div>
                      <div className="flex justify-between items-center bg-slate-900/20 px-3 py-2 rounded-lg border border-slate-900/60 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5"><AlertTriangle size={14} className="text-amber-400" /> Log Error Rate</span>
                        <span className="font-bold text-slate-200">{selectedPoint.errors.toFixed(2)}/s</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-500 text-xs py-10">
                  Hover over the chart to inspect telemetry
                </div>
              )}
            </div>

            <div className="border-t border-slate-800/80 mt-6 pt-4 space-y-2 text-[10px] text-slate-500 font-medium">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={12} className="text-emerald-400" />
                <span>Weekly maintenance spike suppression active</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={12} className="text-emerald-400" />
                <span>Confidence bands computed at 95% interval</span>
              </div>
            </div>
          </div>
        </div>
        
        {/* Footer */}
        <footer className="text-center py-4 border-t border-slate-900 text-xs text-slate-600 font-medium flex justify-between items-center">
          <span>&copy; 2026 M.E.L.T. Predictive Intelligence Platform</span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-ping"></span> Live Integration Active
          </span>
        </footer>

      </div>

      {/* FORTUNE 5 EXECUTIVE LEXICON DICTIONARY DRAWER */}
      <div 
        className={`fixed inset-y-0 right-0 w-full sm:w-[480px] bg-slate-950/95 border-l border-slate-800 shadow-2xl backdrop-blur-xl z-50 transition-all duration-300 transform flex flex-col ${
          isLexiconOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="flex justify-between items-center p-5 border-b border-slate-800 bg-slate-900/40">
          <div className="flex items-center gap-2 text-indigo-400">
            <BookOpen size={20} />
            <span className="font-bold text-sm tracking-wider uppercase">System Lexicon & CMDB Glossary</span>
          </div>
          <button 
            onClick={() => setIsLexiconOpen(false)}
            className="text-slate-500 hover:text-slate-200 transition-all p-1 hover:bg-slate-900 rounded-lg"
            aria-label="Close glossary"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <p className="text-xs text-slate-400 font-medium leading-relaxed border-b border-slate-900 pb-4">
            Welcome to the **M.E.L.T. Predictive Intelligence Lexicon**. This dictionary outlines the mathematical modeling, asset mapping, and failure detection vectors driving our Fortune 5-level capacity planning and operations dashboard.
          </p>

          <div className="space-y-6">
            {Object.entries(glossary).map(([key, term]) => {
              const isActive = activeLexiconTerm === key;
              return (
                <div 
                  key={key} 
                  id={`lexicon-${key}`}
                  className={`p-4 rounded-2xl border transition-all duration-300 ${
                    isActive 
                      ? 'bg-indigo-950/20 border-indigo-500/80 shadow-[0_0_25px_-5px_rgba(99,102,241,0.25)] scale-[1.01]' 
                      : 'bg-slate-900/20 border-slate-900 hover:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="px-2 py-0.5 text-[9px] font-extrabold bg-slate-800 text-slate-400 rounded uppercase tracking-wider">
                      {term.badge}
                    </span>
                    {isActive && (
                      <span className="text-[9px] font-bold text-indigo-400 flex items-center gap-1">
                        Selected <ArrowRight size={10} />
                      </span>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2 mb-1.5">
                    {term.icon}
                    <h4 className="font-extrabold text-sm text-slate-100">{term.title}</h4>
                  </div>
                  
                  <p className="text-xs text-indigo-300 font-bold mb-2">{term.summary}</p>
                  <p className="text-xs text-slate-400 font-medium leading-relaxed">{term.details}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="p-5 border-t border-slate-800 bg-slate-900/40 text-center text-[10px] text-slate-500 font-bold tracking-wider uppercase">
          Predictive Outage Avoidance &bull; CMDB v2.4
        </div>
      </div>
      
      {/* Backdrop overlay for drawer */}
      {isLexiconOpen && (
        <div 
          onClick={() => setIsLexiconOpen(false)}
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 transition-all duration-300"
        />
      )}

    </div>
  );
}
