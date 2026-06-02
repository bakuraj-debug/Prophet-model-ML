/**
 * Custom hooks for forecast data fetching with exponential backoff retry
 */

import { useRef, useCallback, useState, useEffect } from 'react';
import { getConfig } from '../config';

export interface ForecastData {
  history: any[];
  forecast: any[];
  combined: any[];
}

interface RetryConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  initialDelayMs: 1000,
  maxDelayMs: 10000,
  backoffMultiplier: 2
};

/**
 * Determine if error is retryable (transient failure)
 */
function isRetryableError(error: unknown): boolean {
  // Network errors
  if (error instanceof TypeError) {
    return !error.message.includes('Failed to fetch') ? false : true;
  }

  // HTTP status codes
  if (error instanceof Response) {
    const status = error.status;
    // 5xx server errors, 408 timeout, 429 rate limit
    return status >= 500 || status === 408 || status === 429;
  }

  return false;
}

/**
 * Custom hook: Fetch forecast data with exponential backoff retry
 */
export function useForecastAPI(retryConfig = DEFAULT_RETRY_CONFIG) {
  const [data, setData] = useState<ForecastData>({ history: [], forecast: [], combined: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  /**
   * Main fetch function with retry logic
   */
  const fetchForecast = useCallback(
    async (app: string) => {
      if (!mountedRef.current) return;

      // Cancel any in-flight request (prevents race condition)
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      setError(null);
      setRetryCount(0);

      let lastError: Error | null = null;

      for (let attempt = 1; attempt <= retryConfig.maxAttempts; attempt++) {
        try {
          if (!mountedRef.current) return;

          const { apiBaseUrl } = getConfig();
          const url = `${apiBaseUrl}/api/forecast?app=${app}`;

          const response = await fetch(url, {
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'X-Request-ID': `${Date.now()}-${Math.random().toString(36).slice(2)}`
            }
          });

          if (!response.ok) {
            const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
            if (isRetryableError(response.status)) {
              throw error; // Will retry
            } else {
              throw new Error(`Non-retryable error: ${response.status}`);
            }
          }

          const payload = await response.json();

          // Basic response structure check (not full validation per user preference)
          if (!payload.status || !Array.isArray(payload.history) || !Array.isArray(payload.forecast)) {
            throw new Error('Invalid API response structure');
          }

          if (!mountedRef.current) return;

          setData({
            history: payload.history,
            forecast: payload.forecast,
            combined: []
          });
          setError(null);
          setRetryCount(0);
          return;

        } catch (err) {
          lastError = err as Error;

          // Check if aborted (user navigated away or switched apps)
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }

          // Non-retryable or last attempt
          if (!isRetryableError(err) || attempt === retryConfig.maxAttempts) {
            if (mountedRef.current) {
              const errorMsg = err instanceof Error ? err.message : 'Unknown error';
              setError(errorMsg);
              setLoading(false);
            }
            return;
          }

          // Calculate exponential backoff
          const delayMs = Math.min(
            retryConfig.initialDelayMs * Math.pow(retryConfig.backoffMultiplier, attempt - 1),
            retryConfig.maxDelayMs
          );

          setRetryCount(attempt);
          if (mountedRef.current) {
            setError(
              `Connection failed. Retrying... (attempt ${attempt}/${retryConfig.maxAttempts})`
            );
          }

          await delay(delayMs);
        }
      }

      // All retries exhausted
      if (mountedRef.current) {
        const finalError = lastError?.message || 'Failed to fetch forecast after retries';
        setError(finalError);
        setLoading(false);
      }
    },
    [retryConfig]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return { data, loading, error, retryCount, fetchForecast };
}

/**
 * Custom hook: Resample data based on granularity
 * Memoized to prevent unnecessary recalculation
 */
export function useResampledData(
  data: ForecastData,
  granularity: 'hourly' | 'daily' | 'weekly',
  targetCi: string
) {
  return useCallback(() => {
    if (!data.history.length || !data.forecast.length) return [];

    // Combine history and forecast
    const combinedRaw = [
      ...data.history.map((item: any) => ({
        ds: item.ds,
        actual: item.y,
        cpu: item.sn_acc_cpu_util || 0,
        sessions: item.sw_db_active_sessions || 0,
        packetLoss: item.sevone_packet_loss_pct || 0,
        latency: item.appd_trace_latency_ms || 0,
        errors: item.log_elk_error_rate || 0,
        alert: item.event_critical_alert || 0,
        configuration_item: item.configuration_item || targetCi,
        type: 'History'
      })),
      ...data.forecast.map((item: any) => ({
        ds: item.ds,
        yhat: item.yhat,
        yhat_lower: item.yhat_lower,
        yhat_upper: item.yhat_upper,
        cpu: item.regressors?.sn_acc_cpu_util || 0,
        sessions: item.regressors?.sw_db_active_sessions || 0,
        packetLoss: item.regressors?.sevone_packet_loss_pct || 0,
        latency: item.regressors?.appd_trace_latency_ms || 0,
        errors: item.regressors?.log_elk_error_rate || 0,
        alert: item.regressors?.event_critical_alert || 0,
        configuration_item: item.configuration_item || targetCi,
        type: 'Forecast'
      }))
    ];

    if (granularity === 'hourly') {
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

    // Daily or Weekly aggregation
    const binned: Record<string, any> = {};

    combinedRaw.forEach((item: any) => {
      let binKey: string;
      const date = new Date(item.ds);

      if (granularity === 'daily') {
        binKey = date.toISOString().split('T')[0];
      } else {
        const firstJan = new Date(date.getFullYear(), 0, 1);
        const elapsedDays = Math.floor((date.getTime() - firstJan.getTime()) / (24 * 60 * 60 * 1000));
        const weekNum = Math.ceil((elapsedDays + firstJan.getDay() + 1) / 7);
        binKey = `${date.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
      }

      if (!binned[binKey]) {
        binned[binKey] = {
          key: binKey,
          rawDate: item.ds,
          formattedTime:
            granularity === 'daily'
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
        b.yhatLowerSum += item.yhat_lower || 0;
        b.yhatUpperSum += item.yhat_upper || 0;
        b.yhatCount += 1;
      }

      b.cpuSum += item.cpu || 0;
      b.sessionsSum += item.sessions || 0;
      b.packetLossSum += item.packetLoss || 0;
      b.latencySum += item.latency || 0;
      b.errorsSum += item.errors || 0;
      b.alertSum += item.alert || 0;
    });

    return Object.values(binned)
      .map(b => {
        const res: any = {
          ds: b.rawDate,
          formattedTime: b.formattedTime,
          cpu: b.count > 0 ? b.cpuSum / b.count : 0,
          sessions: b.count > 0 ? Math.round(b.sessionsSum / b.count) : 0,
          packetLoss: b.count > 0 ? b.packetLossSum / b.count : 0,
          latency: b.count > 0 ? b.latencySum / b.count : 0,
          errors: b.count > 0 ? b.errorsSum / b.count : 0,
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
      })
      .sort((a, b) => new Date(a.ds).getTime() - new Date(b.ds).getTime());
  }, [data, granularity, targetCi]);
}
