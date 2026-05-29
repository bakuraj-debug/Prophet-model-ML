# M.E.L.T. Predictive Intelligence Platform

A high-performance full-stack predictive intelligence platform that simulates, analyzes, and forecasts complex infrastructure telemetry using a **multivariate Facebook Prophet model** on the backend and a sleek, dark-mode **React + Vite + Recharts** dashboard on the frontend.

The platform monitors **M.E.L.T.** (Metrics, Events, Logs, Traces) data, recognizes scheduled weekend maintenance windows to suppress false-positive alerts, and evaluates forecasted system strain to flag impending outages before they occur.

---

## System Architecture

```mermaid
graph TD
    A[generate_data.py] -- generates --> B[(melt_90day_prototype.csv)]
    B -- loads & pre-trains --> C[MeltForecaster Class]
    D[main.py: FastAPI Server] -- instantiates & exposes --> C
    E[React Frontend: Vite Dashboard] -- fetches via CORS --> D
    D -- GET /api/forecast --> E
```

### Key Components:
1. **M.E.L.T. Generator** (`generate_data.py`): Creates a 90-day hourly synthetic dataset modeling linear trends, daily/weekly seasonality, and scheduled maintenance windows.
2. **Prophet Forecaster** (`forecaster.py`): Encapsulates a multivariate Facebook Prophet time-series model utilizing M.E.L.T. metrics as extra regressors and planned maintenance events as holidays.
3. **FastAPI Backend** (`main.py`): Exposes a startup-optimized API that trains the forecasting model in-memory and serves combined history and predictions.
4. **Vite React Dashboard** (`dashboard/`): Sleek dark-mode dashboard showcasing interactive Recharts line-plots, shaded uncertainty intervals, and a dynamic blast radius outage banner.

---

## Project Structure

```text
ML Forcasting model/
│
├── generate_data.py         # Synthetic M.E.L.T. dataset generator
├── forecaster.py            # MeltForecaster Prophet wrapper class
├── main.py                  # FastAPI Backend API server
├── test_pipeline.py         # Backend model and pipeline integration test
├── test_api.py              # Backend API endpoints validation suite
│
├── melt_90day_prototype.csv # Generated 90-day hourly dataset (after generation)
├── forecast_output.json     # Sample serialized API forecast payload
│
└── dashboard/               # React + Vite frontend application
    ├── src/
    │   ├── components/
    │   │   └── PredictiveIntelligencePlatform.jsx  # Main Dashboard
    │   ├── App.jsx          # Dashboard root entry point
    │   ├── index.css        # Tailwind and custom premium dark-mode styling
    │   └── main.jsx
    ├── tailwind.config.js   # Tailwind CSS configuration
    ├── postcss.config.js    # PostCSS configuration
    └── package.json
```

---

## Step-by-Step Installation & Setup

Ensure you have **Python 3.8+** and **Node.js 16+** installed on your system.

### 1. Backend Setup & Dependency Installation

Open a terminal window and navigate to the project root directory:

```bash
# Navigate to root directory
cd "c:\Users\bakur\Documents\ML Forcasting model"

# Install all backend dependencies via pip
pip install pandas numpy prophet scikit-learn fastapi uvicorn
```

### 2. Generate the M.E.L.T. Dataset

Before starting the server, run the synthetic dataset generator script:

```bash
# Generates melt_90day_prototype.csv
python generate_data.py
```

### 3. Frontend Setup & Dependency Installation

Open a **separate** terminal window (or navigate inside the dashboard folder):

```bash
# Navigate to the dashboard directory
cd "c:\Users\bakur\Documents\ML Forcasting model\dashboard"

# Install Vite React base packages and custom dependencies
npm install

# Install Tailwind and styling packages
npm install -D tailwindcss@3.4.17 postcss autoprefixer
```

---

## Running the Platform (Concurrent Startup)

For testing and local development, you must run both the FastAPI backend and the Vite frontend concurrently.

### Terminal 1: Launch FastAPI Backend Server

Run the Python backend on its default port **8000**:

```bash
cd "c:\Users\bakur\Documents\ML Forcasting model"
python main.py
```
*The server will start up, automatically compile and fit the Prophet model on the 90-day historical dataset (takes ~1-2 seconds), and listen at `http://127.0.0.1:8000`.*

### Terminal 2: Launch Vite React Development Server

Run the React development server:

```bash
cd "c:\Users\bakur\Documents\ML Forcasting model\dashboard"
npm run dev
```
*Vite will launch the development server and print the active address (typically `http://localhost:5173`). Open this URL in your web browser.*

---

## Verification & Testing Scripts

We have provided comprehensive test suites to verify your backend setup:

### Pipeline Logic Verification
Validates dataset shape, M.E.L.T. columns, model training, and serializability:
```bash
cd "c:\Users\bakur\Documents\ML Forcasting model"
python test_pipeline.py
```

### API Endpoint Verification
Launches a test server in a subprocess, hits `/health` and `/api/forecast` to verify JSON structures and CORS headers, and shuts down cleanly:
```bash
cd "c:\Users\bakur\Documents\ML Forcasting model"
python test_api.py
```

---

## M.E.L.T. Telemetry Formula Reference

* **sn_acc_cpu_util** (CPU utilization): Daily seasonality + gradual $+25\%$ trend. Spikes to $85\% \pm 2\%$ during maintenance.
* **sw_db_active_sessions** (Database active sessions): Correlates with daily seasonality. Spikes to $115 \pm 4$ during maintenance.
* **appd_trace_latency_ms** (Trace latency): Correlates with DB sessions. Spikes to $780\text{ ms} \pm 25\text{ ms}$ during maintenance.
* **log_elk_error_rate** (ELK log error rate): Low base, spikes to $6.2 \pm 0.4$ errors/sec during maintenance due to service restarts.
* **event_critical_alert** (Critical incidents): Raised during high CPU/Sessions, but **suppressed** during maintenance windows (alert blackouts).
* **Aggregate System Strain (y)**:
  $$y = 0.35 \times \text{CPU} + 0.25 \times \text{Sessions} + 0.05 \times \text{Latency} + 2.5 \times \text{Errors} + 15 \times \text{PacketLoss} - \text{Mitigation}$$
  *During weekly planned maintenance (Saturdays 22:00 to Sundays 04:00), a **mitigation factor of -75** is applied. This successfully keeps system strain steady ($35-45$) and prevents scheduled operations from triggering outage alarms.*
* **Outage Threshold Flag**:
  The platform evaluates forecasted strain ($\hat{y}$). If any predicted hour in the next 48 hours exceeds **`85`**, the backend flags the payload with `"forecast_status": "CRITICAL_MELT_FAILURE"`, triggering the red Outage Banner on the frontend.
