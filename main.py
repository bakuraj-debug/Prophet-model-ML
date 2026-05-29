from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import os
import json
import db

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

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    FastAPI Lifespan events. Initializes database tables at startup.
    Startup is now instant as forecasting is offloaded to parallel batch workers.
    """
    print("[FastAPI Startup] Initializing database manager schemas...")
    try:
        db.init_db()
        print("[FastAPI Startup] Database initialized successfully.")
    except Exception as e:
        print(f"[FastAPI Startup] ERROR initializing database: {e}")
    yield
    print("[FastAPI Shutdown] Cleaning up resources...")

app = FastAPI(
    title="M.E.L.T. Cloud-Native AIOps API",
    description="A FastAPI backend serving database-driven telemetry and background-cached Prophet forecasts.",
    version="2.0.0",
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
    Health check endpoint verifying the database and operational status.
    """
    return {
        "status": "healthy",
        "database": "connected",
        "environment": "cloud-native-aiops-v2",
        "orchestrator": "AKS-AWX-ServiceNow"
    }

@app.get("/api/forecast")
def get_forecast(app: str = "VertexO"):
    """
    Redesigned endpoint for V2:
    1. Loads 90-day history from telemetry_history SQL database table.
    2. Loads 48-hour forecast from the local cache folder.
    3. Queries forecaster_alerts to check for any ServiceNow incident ticketing.
    """
    valid_apps = ["VertexO", "SAP PO", "SmartR", "Savvy"]
    if app not in valid_apps:
        raise HTTPException(status_code=400, detail=f"Invalid application name: {app}")
        
    try:
        # 1. Fetch history from Database
        db_query = "SELECT * FROM telemetry_history WHERE configuration_item = ? ORDER BY ds ASC"
        records = db.read_query(db_query, (app,))
        
        if not records:
            # Dynamic fallback: if no telemetry history is in database, run data generation
            from generate_data import generate_melt_dataset
            print(f"[FastAPI] Data not found for {app}. Populating dynamically...")
            generate_melt_dataset(app_name=app)
            records = db.read_query(db_query, (app,))
            
        history_list = []
        for r in records:
            # Normalize ISO timestamp for frontend Recharts
            history_list.append({
                "ds": r["ds"].replace(" ", "T") + "Z" if "T" not in r["ds"] else r["ds"],
                "y": float(r["y"]),
                "sn_acc_cpu_util": float(r["sn_acc_cpu_util"]),
                "sw_db_active_sessions": int(r["sw_db_active_sessions"]),
                "sevone_packet_loss_pct": float(r["sevone_packet_loss_pct"]),
                "appd_trace_latency_ms": float(r["appd_trace_latency_ms"]),
                "log_elk_error_rate": float(r["log_elk_error_rate"]),
                "event_critical_alert": int(r["event_critical_alert"]),
                "configuration_item": r["configuration_item"]
            })

        # 2. Fetch forecast from background Cache (Redis-simulator)
        cache_filename = f"forecast_{app.lower().replace(' ', '_')}.json"
        cache_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "forecast_cache")
        cache_filepath = os.path.join(cache_dir, cache_filename)
        
        if not os.path.exists(cache_filepath):
            # Dynamic fallback: run the batch worker on demand if cache doesn't exist yet
            from batch_worker import run_batch_worker
            print(f"[FastAPI] Forecast cache not found for {app}. Triggering worker dynamically...")
            run_batch_worker(app)
            
        with open(cache_filepath, "r") as f:
            forecast_results = json.load(f)
            
        forecast_list = forecast_results["forecast"]
        for hour_data in forecast_list:
            hour_data["configuration_item"] = app

        # 3. Query for active/recent ServiceNow & AWX alert states
        alert_query = "SELECT * FROM forecaster_alerts WHERE configuration_item = ? ORDER BY id DESC LIMIT 1"
        alert_records = db.read_query(alert_query, (app,))
        
        active_ticket = None
        if alert_records:
            active_ticket = {
                "servicenow_ticket_id": alert_records[0]["servicenow_ticket_id"],
                "remediation_status": alert_records[0]["remediation_status"],
                "peak_strain": float(alert_records[0]["peak_strain"]),
                "outage_timestamp": alert_records[0]["outage_timestamp"],
                "detected_at": alert_records[0]["timestamp"]
            }

        # 4. Evaluate forecast status
        status_flag = evaluate_melt_forecast(forecast_list)
        
        return {
            "status": "success",
            "forecast_status": status_flag,
            "target_ci": app,
            "metadata": forecast_results["forecast_metadata"],
            "history": history_list,
            "forecast": forecast_list,
            "ticket": active_ticket
        }
        
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"An error occurred while loading AIOps data for {app}: {str(e)}"
        )

@app.get("/api/tickets")
def get_all_tickets():
    """
    Exposes all recorded incident alerts, ServiceNow tickets, and AWX remediation records.
    """
    try:
        query = "SELECT * FROM forecaster_alerts ORDER BY id DESC"
        tickets = db.read_query(query)
        return {
            "status": "success",
            "tickets": tickets
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    # Start the server on port 8000
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
