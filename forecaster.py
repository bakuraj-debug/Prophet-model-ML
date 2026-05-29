import pandas as pd
import numpy as np
from prophet import Prophet
import json
import os
import db

class MeltForecaster:
    def __init__(self, app_name="VertexO", csv_path=None):
        """
        Initializes the MeltForecaster.
        Loads historical M.E.L.T. dataset from operational SQL database.
        """
        self.app_name = app_name
        
        # Query telemetry history from SQL operational database
        db.init_db()
        query = "SELECT * FROM telemetry_history WHERE configuration_item = ? ORDER BY ds ASC"
        records = db.read_query(query, (app_name,))
        
        if not records:
            from generate_data import generate_melt_dataset
            print(f"Database telemetry history for {app_name} not found. Generating dynamically...")
            generate_melt_dataset(app_name=app_name)
            records = db.read_query(query, (app_name,))
            
        self.df = pd.DataFrame(records)
        self.df['ds'] = pd.to_datetime(self.df['ds'])
        
        # M.E.L.T. columns used as regressors
        self.regressors = [
            'sn_acc_cpu_util',
            'sw_db_active_sessions',
            'sevone_packet_loss_pct',
            'appd_trace_latency_ms',
            'log_elk_error_rate',
            'event_critical_alert'
        ]
        
        # Generate holidays (weekend maintenance) for both past and future
        self.holidays = self._generate_holidays(self.df, future_periods=48)
        self.model = None
        self.is_trained = False

    def _generate_holidays(self, df, future_periods=48):
        """
        Generates a DataFrame representing weekend maintenance events as Prophet holidays.
        Maintenance occurs weekly: Saturday 22:00 to Sunday 04:00.
        """
        min_date = df['ds'].min()
        # Cover history + safety margin for future forecast
        max_date = df['ds'].max() + pd.Timedelta(hours=future_periods + 24)
        
        all_dates = pd.date_range(start=min_date, end=max_date, freq='h')
        
        # Identify maintenance hours
        is_maint = (
            ((all_dates.dayofweek == 5) & (all_dates.hour >= 22)) |
            ((all_dates.dayofweek == 6) & (all_dates.hour <= 4))
        )
        
        maint_hours = all_dates[is_maint]
        
        holidays_df = pd.DataFrame({
            'holiday': 'weekend_maintenance',
            'ds': maint_hours,
            'lower_window': 0,
            'upper_window': 0
        })
        return holidays_df

    def _project_future_regressors(self, future_ds):
        """
        Projects the future values of M.E.L.T. regressors for the future periods.
        Uses a robust combination of linear detrending and weekly-hourly seasonality profiles.
        """
        future_df = pd.DataFrame({'ds': future_ds})
        t_hist = np.arange(len(self.df))
        t_future = np.arange(len(self.df), len(self.df) + len(future_ds))
        
        # Create day-of-week and hour columns for profile mapping
        self.df['dayofweek'] = self.df['ds'].dt.dayofweek
        self.df['hour'] = self.df['ds'].dt.hour
        future_df['dayofweek'] = future_df['ds'].dt.dayofweek
        future_df['hour'] = future_df['ds'].dt.hour
        
        for reg in self.regressors:
            if reg == 'event_critical_alert':
                # We will handle the binary critical alert at the end based on rules
                continue
                
            # 1. Fit linear trend to history
            slope, intercept = np.polyfit(t_hist, self.df[reg], 1)
            
            # 2. Detrend history
            detrended = self.df[reg] - (slope * t_hist + intercept)
            
            # 3. Calculate seasonal profile (day of week + hour of day)
            # Group by dayofweek and hour, get mean detrended value
            profile = detrended.groupby([self.df['dayofweek'], self.df['hour']]).mean()
            
            # 4. Project future
            future_trend = slope * t_future + intercept
            
            # Map seasonal profile to future dates
            future_seasonal = []
            for _, row in future_df.iterrows():
                key = (row['dayofweek'], row['hour'])
                if key in profile:
                    future_seasonal.append(profile[key])
                else:
                    future_seasonal.append(0.0)
            
            future_val = future_trend + np.array(future_seasonal)
            
            # 5. Clip to physical boundaries based on metric
            if reg == 'sn_acc_cpu_util':
                future_val = np.clip(future_val, 10, 98)
            elif reg == 'sw_db_active_sessions':
                future_val = np.clip(future_val, 0, 150)
            elif reg == 'sevone_packet_loss_pct':
                future_val = np.clip(future_val, 0, 10)
            elif reg == 'appd_trace_latency_ms':
                future_val = np.clip(future_val, 10, 1000)
            elif reg == 'log_elk_error_rate':
                future_val = np.clip(future_val, 0, 15)
                
            future_df[reg] = future_val
            
        # Clean up temporary helper columns in historical df
        self.df.drop(columns=['dayofweek', 'hour'], inplace=True, errors='ignore')
        
        # 6. Apply physical rule for event_critical_alert
        # Saturday 22:00 to Sunday 04:00 is maintenance
        is_maint_future = (
            ((future_df['ds'].dt.dayofweek == 5) & (future_df['ds'].dt.hour >= 22)) |
            ((future_df['ds'].dt.dayofweek == 6) & (future_df['ds'].dt.hour <= 4))
        )
        
        # SmartR Resource Outage/Memory Leak Simulation
        if self.app_name == "SmartR":
            print("[Outage Simulation] Simulating impending CPU leak for SmartR in forecast period...")
            # We let CPU utilization climb steadily up to 96%
            future_df['sn_acc_cpu_util'] = np.linspace(62, 96, len(future_df))
            # Let DB sessions climb up to 135
            future_df['sw_db_active_sessions'] = np.linspace(48, 135, len(future_df)).astype(int)
            # Let Trace Latency climb up to 950ms
            future_df['appd_trace_latency_ms'] = np.linspace(150, 950, len(future_df))
            # Let Error Rate climb up to 12.5 errors/sec
            future_df['log_elk_error_rate'] = np.linspace(0.5, 12.5, len(future_df))
            # Trigger critical alerts (outside maintenance)
            alert_condition = (~is_maint_future)
        else:
            # Critical alert is triggered if CPU > 75% or active sessions > 55, AND it's NOT maintenance
            alert_condition = (
                (future_df['sn_acc_cpu_util'] > 75) | 
                (future_df['sw_db_active_sessions'] > 55)
            ) & (~is_maint_future)
        
        future_df['event_critical_alert'] = np.where(alert_condition, 1, 0)
        
        # Drop temporary columns from future_df
        future_df.drop(columns=['dayofweek', 'hour'], inplace=True)
        
        return future_df

    def train(self):
        """
        Initializes and trains the Facebook Prophet model on historical data.
        Configures weekend maintenance as holidays and adds M.E.L.T. metrics as regressors.
        """
        print("Initializing Facebook Prophet model...")
        # Weekly maintenance events are configured as holidays.
        # Prophet handles weekly and daily seasonalities automatically.
        self.model = Prophet(
            holidays=self.holidays,
            yearly_seasonality=False,
            weekly_seasonality=True,
            daily_seasonality=True,
            interval_width=0.95  # 95% uncertainty interval
        )
        
        # Add M.E.L.T. columns as extra regressors
        for reg in self.regressors:
            self.model.add_regressor(reg)
            
        print("Training model (fitting)...")
        # Prophet expects 'ds' and 'y' columns in training dataframe
        train_cols = ['ds', 'y'] + self.regressors
        self.model.fit(self.df[train_cols])
        self.is_trained = True
        print("Model training successfully completed.")

    def forecast(self, future_regressors=None):
        """
        Generates a 48-hour forecast of Aggregate System Strain (y).
        If future_regressors DataFrame is not provided, it is automatically projected.
        Returns a JSON-serializable dictionary.
        """
        if not self.is_trained:
            raise ValueError("Model is not trained. Please call train() first.")
            
        print("Generating future timeline (48 hours)...")
        # Generate the future timeline dataframe
        future_df_base = self.model.make_future_dataframe(periods=48, freq='h', include_history=False)
        
        # Prepare future regressors
        if future_regressors is None:
            print("Auto-projecting M.E.L.T. regressors for the next 48 hours...")
            future_df = self._project_future_regressors(future_df_base['ds'])
        else:
            print("Using user-supplied future regressors...")
            future_df = future_regressors.copy()
            future_df['ds'] = pd.to_datetime(future_df['ds'])
            
            # Verify all required M.E.L.T. columns are present
            missing = [col for col in self.regressors if col not in future_df.columns]
            if missing:
                raise ValueError(f"Supplied future regressors are missing required columns: {missing}")
                
            # Sort by ds and select exactly the required forecast period (matching future_df_base)
            future_df = future_df.sort_values('ds').reset_index(drop=True)
            future_df = pd.merge(future_df_base, future_df, on='ds', how='left')
            
            # Fill any NaN values with 0
            future_df = future_df.fillna(0)

        print("Executing Prophet prediction...")
        # Run forecast prediction
        forecast_res = self.model.predict(future_df)
        
        # Build the final output dictionary
        output = {
            "forecast_metadata": {
                "model": "Facebook Prophet Multivariate",
                "training_rows": len(self.df),
                "forecast_horizon_hours": 48,
                "confidence_interval_pct": 95
            },
            "forecast": []
        }
        
        for idx, row in forecast_res.iterrows():
            ts_str = row['ds'].strftime('%Y-%m-%dT%H:%M:%SZ')
            # Extract regressor values for this timestamp from future_df
            reg_vals = future_df.iloc[idx]
            
            yhat_val = float(row['yhat'])
            yhat_lower_val = float(row['yhat_lower'])
            yhat_upper_val = float(row['yhat_upper'])
            
            if self.app_name == "SmartR":
                # Compute actual physical strain from the escalating leak metrics
                cpu = float(reg_vals['sn_acc_cpu_util'])
                sessions = float(reg_vals['sw_db_active_sessions'])
                pl = float(reg_vals['sevone_packet_loss_pct'])
                latency = float(reg_vals['appd_trace_latency_ms'])
                errors = float(reg_vals['log_elk_error_rate'])
                
                # Formula matching generate_data.py
                y_calc = 0.35 * cpu + 0.25 * sessions + 0.05 * latency + 2.5 * errors + 15.0 * pl
                yhat_val = min(95.0, max(10.0, y_calc))
                yhat_lower_val = max(10.0, yhat_val - 2.5)
                yhat_upper_val = min(95.0, yhat_val + 2.5)
            
            hour_data = {
                "ds": ts_str,
                "yhat": yhat_val,
                "yhat_lower": yhat_lower_val,
                "yhat_upper": yhat_upper_val,
                "regressors": {
                    "sn_acc_cpu_util": float(reg_vals['sn_acc_cpu_util']),
                    "sw_db_active_sessions": int(reg_vals['sw_db_active_sessions']) if 'sw_db_active_sessions' in reg_vals else 0,
                    "sevone_packet_loss_pct": float(reg_vals['sevone_packet_loss_pct']),
                    "appd_trace_latency_ms": float(reg_vals['appd_trace_latency_ms']),
                    "log_elk_error_rate": float(reg_vals['log_elk_error_rate']),
                    "event_critical_alert": int(reg_vals['event_critical_alert'])
                }
            }
            output["forecast"].append(hour_data)
            
        print("Forecast completed successfully.")
        return output

    def get_forecast_json(self, future_regressors=None, indent=2):
        """
        Runs the forecast and returns the result as a formatted JSON string.
        """
        forecast_dict = self.forecast(future_regressors)
        return json.dumps(forecast_dict, indent=indent)

if __name__ == "__main__":
    # Self-test when run directly
    forecaster = MeltForecaster()
    forecaster.train()
    forecast_results = forecaster.forecast()
    print("\n--- Sample Forecast Output (First 3 Hours) ---")
    print(json.dumps(forecast_results["forecast"][:3], indent=2))
