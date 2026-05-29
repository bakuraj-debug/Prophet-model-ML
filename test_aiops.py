import os
import json
import sqlite3
import unittest
from datetime import datetime

# Import AIOps files
import db
import generate_data
import forecaster
import batch_worker
import main

class TestCloudNativeAIOpsPipeline(unittest.TestCase):
    
    @classmethod
    def setUpClass(cls):
        """
        Runs the full dual-write telemetry population and batch worker forecast
        tasks to set up the environment for integration verification.
        """
        print("\n=== Initializing End-to-End AIOps Verification ===")
        # 1. Initialize operational database
        db.init_db()
        
        # 2. Run data generation for VertexO and SmartR to test history populating
        print("[Test] Running dual-write data generation...")
        generate_data.generate_melt_dataset(app_name="VertexO")
        generate_data.generate_melt_dataset(app_name="SmartR")
        
        # 3. Run background batch forecasting workers
        print("[Test] Running parallel batch worker simulators...")
        batch_worker.run_batch_worker("VertexO")
        batch_worker.run_batch_worker("SmartR")
        
    def test_database_telemetry_history(self):
        """
        Verifies that M.E.L.T. historical logs are properly populated in the database.
        """
        print("[Test] Verifying database telemetry history...")
        records_vertex = db.read_query("SELECT count(*) as count FROM telemetry_history WHERE configuration_item = 'VertexO'")
        records_smart = db.read_query("SELECT count(*) as count FROM telemetry_history WHERE configuration_item = 'SmartR'")
        
        self.assertGreater(records_vertex[0]["count"], 0)
        self.assertGreater(records_smart[0]["count"], 0)
        print(f"       Database contains {records_vertex[0]['count']} history rows for VertexO and {records_smart[0]['count']} for SmartR.")

    def test_dual_write_csv_files(self):
        """
        Verifies that flat CSV datasets are generated alongside database inserts.
        """
        print("[Test] Verifying dual-write CSV physical file creation...")
        csv_vertex = "melt_90day_vertexo_prototype.csv"
        csv_smart = "melt_90day_smartr_prototype.csv"
        
        self.assertTrue(os.path.exists(csv_vertex))
        self.assertTrue(os.path.exists(csv_smart))
        print("       Dual-write physical CSV files exist in the workspace root.")

    def test_forecast_cache_creation(self):
        """
        Verifies that forecast results are correctly cached as JSON files.
        """
        print("[Test] Verifying background forecast caching (simulated Redis)...")
        cache_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "forecast_cache")
        cache_vertex = os.path.join(cache_dir, "forecast_vertexo.json")
        cache_smart = os.path.join(cache_dir, "forecast_smartr.json")
        
        self.assertTrue(os.path.exists(cache_vertex))
        self.assertTrue(os.path.exists(cache_smart))
        
        # Verify JSON properties
        with open(cache_smart, "r") as f:
            data = json.load(f)
            self.assertIn("forecast", data)
            self.assertEqual(len(data["forecast"]), 48)
        print("       48-hour forecast JSON payloads are correctly cached.")

    def test_closed_loop_ticketing_and_remediation(self):
        """
        Verifies that yhat > 85 triggers ServiceNow Incident P1 tickets
        and logs AWX self-healing remediation playbook states.
        """
        print("[Test] Verifying closed-loop ServiceNow + AWX self-healing telemetry logs...")
        alerts = db.read_query("SELECT * FROM forecaster_alerts WHERE configuration_item = 'SmartR' ORDER BY id DESC")
        
        self.assertGreater(len(alerts), 0)
        active_alert = alerts[0]
        
        # Assert ServiceNow ticket exists
        self.assertTrue(active_alert["servicenow_ticket_id"].startswith("INC-2026-"))
        # Assert AWX self-healing successfully completed
        self.assertIn("RESOLVED", active_alert["remediation_status"])
        self.assertIn("AWX", active_alert["remediation_status"])
        
        print(f"       ServiceNow P1 Ticket: {active_alert['servicenow_ticket_id']}")
        print(f"       Remediation Action: {active_alert['remediation_status']}")

    def test_fastapi_endpoints_payload(self):
        """
        Verifies that FastAPI serialization includes SQL history, cached forecast,
        and ServiceNow incident ticket payloads.
        """
        print("[Test] Verifying FastAPI route responses...")
        # Since we use FastAPI, we can test main.get_forecast directly
        response = main.get_forecast("SmartR")
        
        self.assertEqual(response["status"], "success")
        self.assertEqual(response["target_ci"], "SmartR")
        self.assertEqual(response["forecast_status"], "CRITICAL_MELT_FAILURE")
        self.assertGreater(len(response["history"]), 0)
        self.assertEqual(len(response["forecast"]), 48)
        
        # Assert ServiceNow ticketing metadata is returned in the API payload
        self.assertIsNotNone(response["ticket"])
        self.assertTrue(response["ticket"]["servicenow_ticket_id"].startswith("INC-2026-"))
        self.assertIn("RESOLVED", response["ticket"]["remediation_status"])
        
        print("       FastAPI API payload contains database history, forecasts, and live incident metadata.")

if __name__ == "__main__":
    unittest.main()
