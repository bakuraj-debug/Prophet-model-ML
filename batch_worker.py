import argparse
import os
import json
import time
import random
from datetime import datetime
import db
from forecaster import MeltForecaster

# Create cache directory to simulate Redis
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "forecast_cache")
os.makedirs(CACHE_DIR, exist_ok=True)

def run_batch_worker(app_name):
    """
    Runs training and forecasting for a specific application.
    Caches forecast results to a JSON file.
    Triggers closed-loop ServiceNow + AWX workflow if future strain exceeds threshold.
    """
    print(f"==================================================")
    print(f"[AKS Worker] Starting Batch Worker Pod for: {app_name}")
    print(f"==================================================")
    
    # 1. Initialize and Train the model
    print(f"[AKS Worker] Initializing forecaster and querying database history...")
    forecaster = MeltForecaster(app_name=app_name)
    
    print(f"[AKS Worker] Fitting multivariate Prophet model (this takes a moment)...")
    start_time = time.time()
    forecaster.train()
    print(f"[AKS Worker] Model training completed in {time.time() - start_time:.2f}s.")
    
    # 2. Run forecast
    print(f"[AKS Worker] Generating 48-hour future forecast...")
    forecast_results = forecaster.forecast()
    
    # 3. Cache the output JSON payload (simulating Redis write)
    cache_filename = f"forecast_{app_name.lower().replace(' ', '_')}.json"
    cache_filepath = os.path.join(CACHE_DIR, cache_filename)
    
    with open(cache_filepath, "w") as f:
        json.dump(forecast_results, f, indent=2)
    print(f"[AKS Worker] Cached 48-hour forecast to {cache_filepath} [OK]")
    
    # 4. Closed-loop Anomaly / Outage Check
    print(f"[AKS Worker] Scanning forecasted timeline for anomalies (yhat > 85.0)...")
    outage_hour = None
    max_yhat = 0.0
    
    for hour_data in forecast_results["forecast"]:
        yhat = hour_data["yhat"]
        if yhat > max_yhat:
            max_yhat = yhat
        if yhat > 85.0 and outage_hour is None:
            outage_hour = hour_data
            
    if outage_hour:
        outage_ts = outage_hour["ds"]
        print(f"\n[ALERT] Projected critical system strain detected for {app_name}!")
        print(f"        First Outage Timestamp: {outage_ts}")
        print(f"        Peak Predicted Strain (yhat): {max_yhat:.2f}")
        
        # Check if an alert already exists for this app
        db.init_db()
        existing_alerts = db.read_query(
            "SELECT * FROM forecaster_alerts WHERE configuration_item = ? AND remediation_status LIKE 'RESOLVED%'",
            (app_name,)
        )
        
        if existing_alerts:
            print(f"[AIOps] A resolved alert already exists in history for {app_name}. Keeping history intact.")
        
        # Generate tickets and playbooks
        ticket_id = f"INC-2026-{random.randint(1000, 9999)}"
        print(f"[ServiceNow ITSM] Generating P1 Incident Ticket in ServiceNow...")
        print(f"                  Created Ticket: {ticket_id}")
        print(f"                  CMDB CI bound: {app_name}")
        print(f"                  Priority: P1 - CRITICAL")
        
        # Clear any unmitigated alerts for this app first
        db.execute_query(
            "DELETE FROM forecaster_alerts WHERE configuration_item = ? AND remediation_status NOT LIKE 'RESOLVED%'", 
            (app_name,)
        )
        
        # Step A: Log AWX Playbook Triggered state
        print(f"[AWX Orchestrator] AWX Webhook received. Launching Ansible self-healing playbook...")
        print(f"                  Playbook: playbooks/remediate_{app_name.lower()}_strain.yml")
        initial_status = f"TRIGGERED: AWX Playbook active - Mitigating runaway resource strain..."
        
        db.execute_query("""
            INSERT INTO forecaster_alerts (
                timestamp, configuration_item, outage_timestamp, peak_strain, servicenow_ticket_id, remediation_status
            ) VALUES (?, ?, ?, ?, ?, ?)
        """, (
            datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            app_name,
            outage_ts,
            max_yhat,
            ticket_id,
            initial_status
        ))
        
        # Simulate execution progression
        time.sleep(1.5)
        print(f"[AWX Orchestrator] Playbook Status: Mitigating CPU leak and db sessions...")
        time.sleep(1.0)
        
        # Step B: Log AWX Playbook Completed (Mitigation Successful)
        resolved_status = f"RESOLVED: CPU leak mitigated via AWX autoscaling playbook - System strain stabilized."
        db.execute_query("""
            UPDATE forecaster_alerts
            SET remediation_status = ?
            WHERE configuration_item = ? AND servicenow_ticket_id = ?
        """, (resolved_status, app_name, ticket_id))
        
        print(f"[AWX Orchestrator] Playbook mitigation completed. ServiceNow {ticket_id} updated to RESOLVED.")
        print(f"[AIOps] Closed-loop self-healing cycle successfully completed.\n")
    else:
        print(f"[AIOps] App {app_name} is stable. Peak predicted strain is {max_yhat:.2f} (Below warning limit).")
        # Clear any active, unmitigated alerts if the system has returned to normal
        db.execute_query(
            "DELETE FROM forecaster_alerts WHERE configuration_item = ? AND remediation_status NOT LIKE 'RESOLVED%'",
            (app_name,)
        )

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AKS Distributed Batch Worker Simulator")
    parser.add_argument(
        "--app", 
        type=str, 
        required=True, 
        choices=["VertexO", "SAP PO", "SmartR", "Savvy"], 
        help="Configuration Item / Application Name"
    )
    
    args = parser.parse_args()
    run_batch_worker(args.app)
