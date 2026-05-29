import subprocess
import time
import urllib.request
import json
import sys

def test_api_endpoints():
    print("==================================================")
    print("STARTING FASTAPI BACKEND API INTEGRATION TESTING")
    print("==================================================")

    # 1. Start uvicorn server in a subprocess
    server_cmd = [sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8002"]
    print("Launching FastAPI backend server on 127.0.0.1:8002...")
    
    server_process = subprocess.Popen(
        server_cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True
    )
    
    # Wait for the server to spin up and train the model (startup lifespan takes ~2-3 seconds)
    print("Waiting 6 seconds for model training and server startup...")
    time.sleep(6)
    
    # Check if the process died immediately
    if server_process.poll() is not None:
        print(f"Error: Server process exited early with code {server_process.returncode}")
        stdout, _ = server_process.communicate()
        print(stdout)
        sys.exit(1)
        
    try:
        # 2. Test GET /health
        print("\n--- Testing GET /health ---")
        health_url = "http://127.0.0.1:8002/health"
        req = urllib.request.Request(health_url)
        with urllib.request.urlopen(req) as response:
            health_data = json.loads(response.read().decode('utf-8'))
            print(f"Response: {json.dumps(health_data, indent=2)}")
            
            assert health_data["status"] == "healthy", "Expected healthy status"
            assert health_data["forecaster_ready"] is True, "Expected forecaster_ready to be True"
            print("[SUCCESS] GET /health validated.")

        # 3. Test GET /api/forecast
        print("\n--- Testing GET /api/forecast ---")
        forecast_url = "http://127.0.0.1:8002/api/forecast"
        req = urllib.request.Request(forecast_url)
        with urllib.request.urlopen(req) as response:
            res_data = json.loads(response.read().decode('utf-8'))
            
            print(f"Status Flag: {res_data['forecast_status']}")
            print(f"Historical rows returned: {len(res_data['history'])}")
            print(f"Forecasted hours returned: {len(res_data['forecast'])}")
            print(f"Metadata: {json.dumps(res_data['metadata'], indent=2)}")
            
            assert res_data["status"] == "success", "Expected status to be success"
            assert len(res_data["history"]) == 2160, f"Expected 2160 historical hours, got {len(res_data['history'])}"
            assert len(res_data["forecast"]) == 48, f"Expected 48 forecasted hours, got {len(res_data['forecast'])}"
            assert res_data["forecast_status"] in ["NORMAL", "CRITICAL_MELT_FAILURE"], "Unexpected forecast status"
            
            # Check structure of one forecast item
            item = res_data["forecast"][0]
            assert "ds" in item and "yhat" in item and "yhat_lower" in item and "yhat_upper" in item, "Missing forecast item keys"
            
            # Check structure of one history item
            hist_item = res_data["history"][0]
            assert "ds" in hist_item and "y" in hist_item and "sn_acc_cpu_util" in hist_item, "Missing history item keys"
            
            print("[SUCCESS] GET /api/forecast validated.")
            
    except Exception as e:
        print(f"\n[FAILURE] Test encountered an error: {e}")
        # Capture server outputs if there was an error
        print("\n--- Server Output ---")
        server_process.terminate()
        stdout, _ = server_process.communicate()
        print(stdout)
        sys.exit(1)
    finally:
        print("\nTerminating the server process...")
        server_process.terminate()
        server_process.wait()
        print("Server shutdown completed.")

    print("\n==================================================")
    print("ALL API ENDPOINT INTEGRATION TESTS PASSED SUCCESSFULLY!")
    print("==================================================")

if __name__ == "__main__":
    test_api_endpoints()
