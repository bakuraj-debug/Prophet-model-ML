import os
import json
import pandas as pd
import numpy as np
from generate_data import generate_melt_dataset
from forecaster import MeltForecaster

def test_pipeline():
    print("==================================================")
    print("STARTING END-TO-END PIPELINE TESTING")
    print("==================================================")
    
    # 1. Test Data Generation
    csv_file = "melt_90day_prototype.csv"
    if os.path.exists(csv_file):
        os.remove(csv_file)
        
    print("\n--- Step 1: Testing Data Generation ---")
    df = generate_melt_dataset(filename=csv_file, seed=123)
    
    # Asserts for dataset shape and columns
    assert os.path.exists(csv_file), "CSV file was not created!"
    assert len(df) == 2160, f"Expected 2160 rows, got {len(df)}"
    
    required_cols = [
        'ds', 'sn_acc_cpu_util', 'sw_db_active_sessions', 
        'sevone_packet_loss_pct', 'appd_trace_latency_ms', 
        'log_elk_error_rate', 'event_critical_alert', 'y'
    ]
    for col in required_cols:
        assert col in df.columns, f"Missing required column: {col}"
        
    print("[SUCCESS] Data generation validated.")
    
    # 2. Test Model Encapsulation (MeltForecaster)
    print("\n--- Step 2: Testing MeltForecaster Class ---")
    forecaster = MeltForecaster(csv_path=csv_file)
    
    # Train the model
    print("Fitting the Prophet model...")
    forecaster.train()
    assert forecaster.is_trained, "Model state should be trained"
    print("[SUCCESS] Model trained.")
    
    # 3. Test Forecast (Auto-projected regressors)
    print("\n--- Step 3: Testing 48-Hour Forecast (Auto-projected Regressors) ---")
    forecast_results = forecaster.forecast()
    
    # Validation assertions
    assert isinstance(forecast_results, dict), "Forecast results must be a dictionary"
    assert "forecast" in forecast_results, "Forecast dictionary must contain 'forecast' list"
    assert len(forecast_results["forecast"]) == 48, f"Expected 48-hour forecast, got {len(forecast_results['forecast'])}"
    
    first_hour = forecast_results["forecast"][0]
    assert "ds" in first_hour, "Forecast item must contain 'ds' timestamp"
    assert "yhat" in first_hour, "Forecast item must contain 'yhat'"
    assert "yhat_lower" in first_hour, "Forecast item must contain 'yhat_lower'"
    assert "yhat_upper" in first_hour, "Forecast item must contain 'yhat_upper'"
    assert "regressors" in first_hour, "Forecast item must contain 'regressors' values"
    
    # Verify the values are JSON-serializable by trying to serialize
    try:
        serialized = json.dumps(forecast_results, indent=2)
        # Write sample output file
        with open("forecast_output.json", "w") as f:
            f.write(serialized)
        print("Sample forecast written to 'forecast_output.json'")
    except Exception as e:
        raise AssertionError(f"Forecast output is not JSON-serializable: {e}")
        
    print("[SUCCESS] Auto-projected forecast validated.")
    
    # 4. Test Forecast (User-supplied regressors)
    print("\n--- Step 4: Testing Forecast with User-Supplied Regressors ---")
    # Generate mock user-supplied regressors for the next 48 hours
    future_dates = pd.date_range(start=df['ds'].max() + pd.Timedelta(hours=1), periods=48, freq='h')
    mock_regressors = pd.DataFrame({
        'ds': future_dates,
        'sn_acc_cpu_util': np.random.uniform(40, 50, size=48),
        'sw_db_active_sessions': np.random.randint(20, 35, size=48),
        'sevone_packet_loss_pct': np.zeros(48),
        'appd_trace_latency_ms': np.random.uniform(100, 150, size=48),
        'log_elk_error_rate': np.random.uniform(0.1, 0.5, size=48),
        'event_critical_alert': np.zeros(48, dtype=int)
    })
    
    custom_forecast = forecaster.forecast(future_regressors=mock_regressors)
    assert len(custom_forecast["forecast"]) == 48, f"Expected 48 hours forecast, got {len(custom_forecast['forecast'])}"
    print("[SUCCESS] User-supplied regressors forecast validated.")
    
    print("\n==================================================")
    print("ALL TESTS PASSED SUCCESSFULLY! PIPELINE IS 100% ROBUST")
    print("==================================================")

if __name__ == "__main__":
    test_pipeline()
