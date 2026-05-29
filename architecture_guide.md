# Enterprise Architecture Guide: AWX + AKS Distributed M.E.L.T. Platform

This document details the Fortune-5 grade, cloud-native distributed architecture designed to scale the M.E.L.T. (Metrics, Events, Logs, Traces) Predictive Intelligence Platform to **millions of endpoints simultaneously** using your specific toolchain: **AWX Community Version** as the data ingestion broker, **PostgreSQL** as the operational database, **AKS (Azure Kubernetes Service)** for parallel containerized compute, and **ServiceNow** for closed-loop ticketing and automation.

---

## 1. High-Level Architectural Diagram (Closed-Loop AIOps)

```mermaid
graph TD
    %% Users and Presentation
    User([SRE / Executive User]) -->|HTTPS| CDN[Azure CDN / Static Web App]
    CDN -->|Load React App| User
    User -->|Interactive Dashboard| API[FastAPI Serving Layer on AKS]

    %% Telemetry Ingestion Layer (AWX Broker)
    subgraph Telemetry Sources
        AppD[AppDynamics]
        SN_ITOM[ServiceNow ITOM]
        SN_ACC[ServiceNow ACC]
        SevOne[SevOne Network]
        SolarWinds[SolarWinds]
        ELK[Elasticsearch Log Logstash]
    end

    AWX_Broker[AWX Ingestion Broker] -->|Pull Telemetry APIs| Telemetry Sources
    AWX_Broker -->|Write Telemetry & CMDB CIs| Postgres[(PostgreSQL Database)]

    %% Distributed Batch Compute Layer (AKS)
    AWX_Scheduler[AWX Job Scheduler] -->|1. Run Batch Playbook| K8s_API[AKS kube-apiserver]
    K8s_API -->|2. Spin Up Batch Workers| Spot_Pool[AKS Spot Node Pool - Autoscaled]
    Spot_Pool -->|Worker Pod 001| Pod1[Worker Pod 001]
    Spot_Pool -->|Worker Pod 100| PodN[Worker Pod 100]

    %% Parallel Compute Reads
    Pod1 -->|3. Pull Host Chunks| Postgres
    PodN -->|Pull Host Chunks| Postgres

    %% Caching and Writing
    Pod1 -->|4. Write 48h Forecast JSON| Redis[(Azure Cache for Redis)]
    PodN -->|Write 48h Forecast JSON| Redis
    
    Pod1 -->|5. Log Impending Outages| Postgres
    PodN -->|Log Impending Outages| Postgres

    %% Live Inference Reads
    API -->|6. Fast Get <5ms| Redis

    %% Closed-Loop Ticketing & Remediation
    AWX_Remediation[AWX Remediation Broker] -->|7. Poll Alerts| Postgres
    AWX_Remediation -->|8. Create P1 Ticket via ITSM API| ServiceNow[ServiceNow Ticketing]
    AWX_Remediation -->|9. Execute Self-Healing Playbook| Outage_Target[Outage Target / AKS / Infra]
```

---

## 2. Platform Core Layers

### A. Data Ingestion Broker (AWX Community Version)
* **Role**: Aggregating raw telemetry from scattered monitoring sources and syncing it into a unified PostgreSQL schema.
* **Mechanism**: 
  - AWX executes scheduled Ansible playbooks every 5 to 15 minutes.
  - The playbooks utilize Ansible’s highly optimized REST integrations (`ansible.builtin.uri` module) and specialized collections to pull metrics:
    * **AppDynamics**: Pulls trace latency and transactional metrics.
    * **ELK Stack**: Pulls error-rate counts and log anomalies using Elasticsearch search queries.
    * **SolarWinds / SevOne**: Hips their APIs to pull CPU utilization, memory footprints, and network packet loss percentages.
    * **ServiceNow ITOM & ACC (Agent Client Collector)**: Fetches Configuration Item (CI) relationships and telemetry maps.
  - AWX aggregates these records, maps them to their respective CMDB CIs, and writes them directly to the **PostgreSQL** database using the `community.postgresql` collection.

### B. Storage Layer (PostgreSQL)
* **Role**: Operational data store for raw telemetry, CMDB CI maps, model parameters, and prediction histories.
* **Database Schema**:
  - `telemetry_history`: Hostname, timestamp (`ds`), metric values (CPU, active sessions, latency, error rate, packet loss), and `configuration_item` (CMDB CI tag).
  - `forecaster_alerts`: Stores any flagged `yhat > 85` critical system strain forecasts including timestamp, CI target name, and severity flag (`CRITICAL_MELT_FAILURE`).

### C. Distributed Compute Layer (AKS Batch Jobs)
* **Role**: Horizontal batch computing to fit 1,000,000 Prophet models.
* **Mechanism**:
  1. Every 6 hours, AWX triggers an Ansible playbook deploying a Kubernetes Batch Job to AKS.
  2. The Batch Job launches **100 concurrent worker Pods** on an **autoscaled AKS Spot Node Pool** (saving up to 90% in VM compute costs).
  3. The 1,000,000 hosts are divided into **1,000 partitions (chunks of 1,000 hosts each)**.
  4. Each Pod fetches its assigned partition’s raw historical telemetry from **PostgreSQL**, loops through the 1,000 hosts to fit and forecast, writes the 48-hour forecasts to **Azure Cache for Redis** (for the UI) and logs any forecasted outage thresholds (`yhat > 85`) back to the `forecaster_alerts` table in **PostgreSQL**.

### D. Closed-Loop Ticketing & Remediation Layer (AWX & ServiceNow)
* **Role**: Proactive incident ticketing and self-healing infrastructure.
* **Mechanism**:
  1. An AWX polling job runs continuously (e.g. every 5 minutes), querying the `forecaster_alerts` table in **PostgreSQL**.
  2. The moment a new `"CRITICAL_MELT_FAILURE"` alert is detected:
     * **P1 Ticket Creation**: AWX invokes the **`servicenow.itsm.incident`** Ansible module to automatically open a **P1 (Critical) Incident Ticket** in ServiceNow.
     * **CMDB CI Binding**: The ticket is automatically linked to the exact CMDB Configuration Item associated with the alert (e.g., `SmartR`), ensuring it routes to the correct SRE team immediately.
     * **ServiceNow Worklog Update**: The ticket includes the exact forecast timeline and the underlying metric triggers (e.g., CPU runaway trends or active session leaks).
  3. **Automated Self-Healing Playbook**:
     * Simultaneously, AWX launches an automated **remediation playbook** targeted at the specific CMDB CI (e.g., restarting application pods in AKS, clearing database locks in PostgreSQL, or adjusting load balancers) to proactively *prevent* the forecasted outage before users are ever affected.

---

## 3. High-Speed API & UI Delivery Layer

* **Azure Cache for Redis**: Worker pods write the 48-hour forecasts directly to Redis.
* **FastAPI Serving Layer (AKS)**: FastAPI pods serve `GET /api/forecast?app={host_id}` by reading from Redis in **under 5 milliseconds**, keeping API delivery separated from database reads.
* **Vite React Dashboard (Azure CDN)**: Renders the premium, dark-mode dashboard showcasing real-time select dropdowns (`VertexO`, `SAP PO`, `SmartR`, `Savvy`), segmented granularities, and the Lexicon slide-out drawer.

---

## 4. Key Architectural Advantages

1. **AIOps Closed-Loop Automation**: Moves from passive monitoring to active, closed-loop predictive self-healing. By combining predictive forecasting with AWX automation and ServiceNow ITSM, incidents are detected, ticketed, and resolved **before they cause system outages**.
2. **Leveraging Existing Assets**: Zero licensing costs for new compute clusters. You leverage **AWX Community Version** as the primary integration broker and **AKS** as the transient scale-out engine.
3. **Database Separation**: Heavy read/write operational histories are kept in **PostgreSQL**, while ultra-low latency dashboard requests are served via **Azure Cache for Redis**, guaranteeing instant page loads.
