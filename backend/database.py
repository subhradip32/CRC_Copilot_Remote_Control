import sqlite3
from typing import Any

from .config import DATABASE


def utcnow() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


def parse_expiry(value: str):
    from datetime import datetime, timezone
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DATABASE)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db() -> None:
    with connect() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,platform TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'offline',last_seen_at TEXT,created_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,root_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,external_session_id TEXT,status TEXT NOT NULL DEFAULT 'active',current_prompt TEXT,started_at TEXT NOT NULL,ended_at TEXT);
            CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY,session_id TEXT NOT NULL,sequence_number INTEGER NOT NULL,event_type TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(session_id,sequence_number));
            CREATE TABLE IF NOT EXISTS approvals (id TEXT PRIMARY KEY,session_id TEXT NOT NULL,tool_name TEXT NOT NULL,arguments TEXT NOT NULL,arguments_hash TEXT NOT NULL,risk_level TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS instructions (id TEXT PRIMARY KEY,session_id TEXT NOT NULL,instruction TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',created_at TEXT NOT NULL,acknowledged_at TEXT);
            """
        )
        approval_columns = {row["name"] for row in con.execute("PRAGMA table_info(approvals)").fetchall()}
        if "correlation_id" not in approval_columns:
            con.execute("ALTER TABLE approvals ADD COLUMN correlation_id TEXT")
        con.execute("CREATE INDEX IF NOT EXISTS idx_approvals_correlation_id ON approvals(correlation_id)")
        user_columns = {row["name"] for row in con.execute("PRAGMA table_info(users)").fetchall()}
        if "kill_switch" not in user_columns:
            con.execute("ALTER TABLE users ADD COLUMN kill_switch INTEGER NOT NULL DEFAULT 0")


def row_dict(row: sqlite3.Row) -> dict[str, Any]:
    import json
    result = dict(row)
    for key in ("arguments", "payload"):
        if key in result and isinstance(result[key], str):
            try:
                result[key] = json.loads(result[key])
            except json.JSONDecodeError:
                pass
    return result
