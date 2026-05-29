import pandas as pd
import numpy as np
import os
import db

def generate_melt_dataset(app_name="VertexO", filename=None, seed=42):
    """
    Generates a 90-day hourly synthetic M.E.L.T. dataset tailored for a specific application.
    Bakes in a gradual trend (summer campaign) and weekend maintenance spikes.
    Calculates the Aggregate System Strain (y) with a mitigation factor during maintenance.
    """
    # Map app_name to a distinct random seed and profile characteristics
    if app_name == "VertexO":
        seed = 101
        trend_growth = 0.18
        cpu_baseline_shift = 32
    elif app_name == "SAP PO":
        seed = 202
        trend_growth = 0.22
        cpu_baseline_shift = 42
    elif app_name == "SmartR":
        seed = 303
        trend_growth = 0.35  # Steeper trend simulating resource footprint inflation
        cpu_baseline_shift = 48
    elif app_name == "Savvy":
        seed = 404
        trend_growth = 0.12
        cpu_baseline_shift = 26
    else:
        seed = 42
        trend_growth = 0.25
        cpu_baseline_shift = 40

    if filename is None:
        filename = f"melt_90day_{app_name.lower().replace(' ', '_')}_prototype.csv"

    np.random.seed(seed)
    
    # 1. Create a datetime range of 90 days of hourly data (90 * 24 = 2160 hours)
    start_date = '2026-06-01 00:00:00'
    dates = pd.date_range(start=start_date, periods=90*24, freq='h')
    df = pd.DataFrame({'ds': dates})
    
    # Hour index from 0 to 2159
    t = np.arange(len(df))
    
    # 2. Gradual upward trend over 90 days to simulate a summer campaign
    # The trend multiplier starts at 1.0 and increases linearly by the trend_growth
    trend = 1.0 + trend_growth * (t / len(df))
    
    # 3. Identify weekend maintenance windows
    is_maintenance = (
        ((df['ds'].dt.dayofweek == 5) & (df['ds'].dt.hour >= 22)) |
        ((df['ds'].dt.dayofweek == 6) & (df['ds'].dt.hour <= 4))
    )
    
    # Daily seasonality (sinusoidal wave peaking at 15:00)
    daily_seasonality = np.sin(2 * np.pi * (df['ds'].dt.hour - 9) / 24)
    
    # Weekly seasonality (lower traffic on weekends, except for maintenance)
    weekly_mult = np.where(df['ds'].dt.dayofweek < 5, 1.0, 0.75)
    
    # Initialize metric columns
    # A. CPU Utilization (%)
    cpu_noise = np.random.normal(0, 2.5, size=len(df))
    cpu_base = cpu_baseline_shift + 12 * daily_seasonality
    cpu_normal = cpu_base * weekly_mult * trend + cpu_noise
    df['sn_acc_cpu_util'] = np.where(is_maintenance, 85 + np.random.normal(0, 2, size=len(df)), cpu_normal)
    df['sn_acc_cpu_util'] = df['sn_acc_cpu_util'].clip(10, 98)
    
    # B. DB Active Sessions
    db_noise = np.random.normal(0, 2.0, size=len(df))
    db_base = 25 + 8 * daily_seasonality
    db_normal = db_base * weekly_mult * trend + db_noise
    df['sw_db_active_sessions'] = np.where(is_maintenance, 115 + np.random.normal(0, 4, size=len(df)), db_normal)
    df['sw_db_active_sessions'] = df['sw_db_active_sessions'].clip(5, 150).astype(int)
    
    # C. Packet Loss (%)
    # Packet loss is mostly quiet (baseline ~0.02%) with exponential noise and occasional random spikes
    pl_base = 0.02 + np.random.exponential(0.04, size=len(df))
    # Add occasional random network hiccups (0.8% chance per hour, up to 2.5%)
    pl_spikes = np.where(np.random.rand(len(df)) < 0.008, np.random.uniform(0.5, 2.5, size=len(df)), 0.0)
    df['sevone_packet_loss_pct'] = pl_base + pl_spikes
    df['sevone_packet_loss_pct'] = df['sevone_packet_loss_pct'].clip(0, 10)
    
    # D. Trace Latency (ms)
    # Normal latency tracks active sessions, plus some daily seasonality and noise
    lat_noise = np.random.normal(0, 8.0, size=len(df))
    lat_normal = 90 + 1.3 * df['sw_db_active_sessions'] + 15 * daily_seasonality + lat_noise
    df['appd_trace_latency_ms'] = np.where(is_maintenance, 780 + np.random.normal(0, 25, size=len(df)), lat_normal)
    df['appd_trace_latency_ms'] = df['appd_trace_latency_ms'].clip(20, 1000)
    
    # E. Log Error Rate (errors/sec)
    # Log error rate has a small base related to CPU, plus log-normal noise
    err_base = 0.05 + 0.001 * df['sn_acc_cpu_util'] + np.random.exponential(0.08, size=len(df))
    df['log_elk_error_rate'] = np.where(is_maintenance, 6.2 + np.random.normal(0, 0.4, size=len(df)), err_base)
    df['log_elk_error_rate'] = df['log_elk_error_rate'].clip(0, 15)
    
    # F. Critical Alert (Event, 0 or 1)
    # Triggered by high CPU (> 75%) or high active sessions (> 55) in normal operation.
    # Scheduled maintenance windows DO NOT trigger critical alerts (suppressed).
    alert_condition = (
        (df['sn_acc_cpu_util'] > 75) | 
        (df['sw_db_active_sessions'] > 55)
    ) & (~is_maintenance)
    
    # Add minor random alerts (0.3% chance) for unexpected incidents
    random_alerts = np.random.rand(len(df)) < 0.003
    df['event_critical_alert'] = np.where(alert_condition | random_alerts, 1, 0)
    
    # 4. Calculate Aggregate System Strain (y)
    # Normal strain formula: weighted sum of metrics
    y_raw = (
        0.35 * df['sn_acc_cpu_util'] +
        0.25 * df['sw_db_active_sessions'] +
        0.05 * df['appd_trace_latency_ms'] +
        2.5 * df['log_elk_error_rate'] +
        15.0 * df['sevone_packet_loss_pct']
    )
    
    # During scheduled maintenance, a mitigation factor of 75 is applied since it is a controlled environment
    # and does not represent production/customer-facing failure strain.
    df['y'] = y_raw - 75.0 * is_maintenance + np.random.normal(0, 1.5, size=len(df))
    
    # Clip y to a realistic aggregate scale, say 10 to 100
    df['y'] = df['y'].clip(10, 95)
    
    # 4.5 Add Configuration Item (CI) column for CMDB integration
    df['configuration_item'] = app_name
    
    # 5. Save dataset (Dual-Write: Save to flat CSV file)
    df.to_csv(filename, index=False)
    print(f"Dataset successfully generated and saved to CSV: {filename}")
    
    # 6. Dual-Write: Populate SQL database table (telemetry_history)
    print(f"Dual-Writing dataset for {app_name} to database telemetry_history table...")
    records = []
    for idx, row in df.iterrows():
        records.append((
            row['ds'].strftime('%Y-%m-%d %H:%M:%S'),
            row['configuration_item'],
            float(row['sn_acc_cpu_util']),
            int(row['sw_db_active_sessions']),
            float(row['sevone_packet_loss_pct']),
            float(row['appd_trace_latency_ms']),
            float(row['log_elk_error_rate']),
            int(row['event_critical_alert']),
            float(row['y'])
        ))
    
    db.execute_query("DELETE FROM telemetry_history WHERE configuration_item = ?", (app_name,))
    db.execute_many("""
        INSERT INTO telemetry_history (
            ds, configuration_item, sn_acc_cpu_util, sw_db_active_sessions,
            sevone_packet_loss_pct, appd_trace_latency_ms, log_elk_error_rate,
            event_critical_alert, y
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, records)
    print(f"Database write completed for {app_name} ({len(records)} records).")
    
    print(f"Total Rows: {len(df)}")
    print(f"Maintenance hours: {is_maintenance.sum()} out of {len(df)}")
    print(f"Critical alert count: {df['event_critical_alert'].sum()}")
    print(f"Mean y: {df['y'].mean():.2f}, Max y: {df['y'].max():.2f}, Min y: {df['y'].min():.2f}")
    
    return df

if __name__ == "__main__":
    # Ensure tables are initialized first
    db.init_db()
    for app in ["VertexO", "SAP PO", "SmartR", "Savvy"]:
        generate_melt_dataset(app_name=app)
