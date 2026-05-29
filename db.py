import os
import sqlite3

# Default local SQLite database file path
SQLITE_DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "melt_operational.db")

def get_connection():
    """
    Establishes a database connection. Attempts PostgreSQL first if credentials are
    provided in environment variables and psycopg2 is available; otherwise, falls back
    to SQLite.
    """
    db_host = os.environ.get("DB_HOST")
    db_name = os.environ.get("DB_NAME")
    db_user = os.environ.get("DB_USER")
    db_password = os.environ.get("DB_PASSWORD")
    db_port = os.environ.get("DB_PORT", "5432")

    if db_host and db_name and db_user:
        try:
            import psycopg2
            from psycopg2.extras import RealDictCursor
            conn = psycopg2.connect(
                host=db_host,
                database=db_name,
                user=db_user,
                password=db_password,
                port=db_port
            )
            # Ensure PostgreSQL behaves similarly to our sqlite dict-factory
            return conn, "postgresql"
        except ImportError:
            print("[Warning] DB_HOST is configured but 'psycopg2' is not installed. Falling back to SQLite.")
        except Exception as e:
            print(f"[Warning] PostgreSQL connection failed: {e}. Falling back to SQLite.")

    # SQLite Fallback
    conn = sqlite3.connect(SQLITE_DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn, "sqlite"

def init_db():
    """
    Initializes the database schemas if they don't already exist.
    Compatible with both SQLite and PostgreSQL.
    """
    conn, db_type = get_connection()
    cursor = conn.cursor()

    if db_type == "postgresql":
        # PostgreSQL schema creation
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS telemetry_history (
                ds TIMESTAMP NOT NULL,
                configuration_item VARCHAR(100) NOT NULL,
                sn_acc_cpu_util DOUBLE PRECISION,
                sw_db_active_sessions INTEGER,
                sevone_packet_loss_pct DOUBLE PRECISION,
                appd_trace_latency_ms DOUBLE PRECISION,
                log_elk_error_rate DOUBLE PRECISION,
                event_critical_alert INTEGER,
                y DOUBLE PRECISION,
                PRIMARY KEY (ds, configuration_item)
            );
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS forecaster_alerts (
                id SERIAL PRIMARY KEY,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                configuration_item VARCHAR(100) NOT NULL,
                outage_timestamp TIMESTAMP NOT NULL,
                peak_strain DOUBLE PRECISION NOT NULL,
                servicenow_ticket_id VARCHAR(50) NOT NULL,
                remediation_status VARCHAR(50) NOT NULL
            );
        """)
    else:
        # SQLite schema creation
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS telemetry_history (
                ds TEXT NOT NULL,
                configuration_item TEXT NOT NULL,
                sn_acc_cpu_util REAL,
                sw_db_active_sessions INTEGER,
                sevone_packet_loss_pct REAL,
                appd_trace_latency_ms REAL,
                log_elk_error_rate REAL,
                event_critical_alert INTEGER,
                y REAL,
                PRIMARY KEY (ds, configuration_item)
            );
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS forecaster_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                configuration_item TEXT NOT NULL,
                outage_timestamp TEXT NOT NULL,
                peak_strain REAL NOT NULL,
                servicenow_ticket_id TEXT NOT NULL,
                remediation_status TEXT NOT NULL
            );
        """)

    conn.commit()
    conn.close()
    print(f"[Info] Database initialized successfully using {db_type} database backend.")

def execute_query(query, params=None):
    """
    Executes a query (INSERT, UPDATE, DELETE).
    """
    conn, db_type = get_connection()
    cursor = conn.cursor()
    try:
        # Convert ? placeholders to %s for PostgreSQL compatibility if needed
        if db_type == "postgresql" and params:
            query = query.replace("?", "%s")
        
        cursor.execute(query, params or ())
        conn.commit()
    finally:
        conn.close()

def execute_many(query, params_list):
    """
    Executes an executemany query.
    """
    conn, db_type = get_connection()
    cursor = conn.cursor()
    try:
        if db_type == "postgresql":
            query = query.replace("?", "%s")
        cursor.executemany(query, params_list)
        conn.commit()
    finally:
        conn.close()

def read_query(query, params=None):
    """
    Reads records and returns them as a list of dicts.
    """
    conn, db_type = get_connection()
    cursor = conn.cursor()
    try:
        if db_type == "postgresql" and params:
            query = query.replace("?", "%s")
        
        cursor.execute(query, params or ())
        rows = cursor.fetchall()
        
        # Format as list of dictionaries
        if db_type == "postgresql":
            # For psycopg2 RealDictCursor or custom formatting
            results = [dict(row) for row in rows]
        else:
            results = [dict(row) for row in rows]
        return results
    finally:
        conn.close()

if __name__ == "__main__":
    init_db()
