from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import pandas as pd
import numpy as np
import os
from forecaster import MeltForecaster

# Standalone function to evaluate the forecast for critical system strain
def evaluate_melt_forecast(forecast_list: list) -> str:
    """
    Evaluates the 48-hour forecast and returns 'CRITICAL_MELT_FAILURE' if
    any predicted yhat exceeds 85.0. Otherwise, returns 'NORMAL'.
    """
    for hour_data in forecast_list:
        if hour_data.get("yhat", 0.0) > 85.0:
            return "CRITICAL_MELT_FAILURE"
    return "NORMAL"

# Global forecasters dictionary
forecasters = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    FastAPI Lifespan events. Instantiates and pre-trains all four app forecasting models
    at application startup so that API endpoints respond instantly.
    """
    global forecasters
    apps = ["VertexO", "SAP PO", "SmartR", "Savvy"]
    for name in apps:
        print(f"[FastAPI Startup] Instantiating and pre-training {name} MeltForecaster...")
        try:
            forecasters[name] = MeltForecaster(app_name=name)
            forecasters[name].train()
            print(f"[FastAPI Startup] {name} MeltForecaster trained successfully!")
        except Exception as e:
            print(f"[FastAPI Startup] ERROR training model for {name}: {e}")
    yield
    print("[FastAPI Shutdown] Cleaning up resources...")

app = FastAPI(
    title="M.E.L.T. Predictive Intelligence API",
    description="A FastAPI backend serving multivariate forecasts of system strain from a M.E.L.T. pipeline.",
    version="1.0.0",
    lifespan=lifespan
)

# Set up CORS middleware for local React frontends
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    """
    Health check endpoint to verify that the server is active and the forecasters are loaded.
    """
    ready = len(forecasters) > 0 and all(f.is_trained for f in forecasters.values())
    return {
        "status": "healthy",
        "forecaster_ready": ready,
        "environment": "development",
        "loaded_apps": list(forecasters.keys())
    }

@app.get("/api/forecast")
def get_forecast(app: str = "VertexO"):
    """
    API Endpoint that returns historical data and the 48-hour future forecast.
    Also returns an evaluated status flag in the payload.
    Supports selecting between multiple applications ('VertexO', 'SAP PO', 'SmartR', 'Savvy').
    """
    global forecasters
    
    if app not in forecasters or not forecasters[app].is_trained:
        raise HTTPException(
            status_code=503,
            detail=f"Forecasting model for app '{app}' is still training or failed to initialize."
        )
        
    try:
        app_forecaster = forecasters[app]
        
        # 1. Run the 48-hour forecast using the pre-trained MeltForecaster for this app
        forecast_results = app_forecaster.forecast()
        forecast_list = forecast_results["forecast"]
        
        # 2. Evaluate the forecast for critical failures using our standalone function
        status_flag = evaluate_melt_forecast(forecast_list)
        
        # 3. Format the historical data to be returned in the response
        history_list = []
        df_hist = app_forecaster.df
        for _, row in df_hist.iterrows():
            history_list.append({
                "ds": row["ds"].strftime('%Y-%m-%dT%H:%M:%SZ'),
                "y": float(row["y"]),
                "sn_acc_cpu_util": float(row["sn_acc_cpu_util"]),
                "sw_db_active_sessions": int(row["sw_db_active_sessions"]),
                "sevone_packet_loss_pct": float(row["sevone_packet_loss_pct"]),
                "appd_trace_latency_ms": float(row["appd_trace_latency_ms"]),
                "log_elk_error_rate": float(row["log_elk_error_rate"]),
                "event_critical_alert": int(row["event_critical_alert"]),
                "configuration_item": str(row["configuration_item"]) if "configuration_item" in row else app
            })
            
        # Add configuration_item to forecast list items
        for hour_data in forecast_list:
            hour_data["configuration_item"] = app
            
        return {
            "status": "success",
            "forecast_status": status_flag,
            "target_ci": app,
            "metadata": forecast_results["forecast_metadata"],
            "history": history_list,
            "forecast": forecast_list
        }
        
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"An error occurred while generating the forecast for {app}: {str(e)}"
        )

if __name__ == "__main__":
    import uvicorn
    # Start the server on port 8000
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
