import os
import tempfile
import threading
import time
from pathlib import Path


db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
db.close()
os.environ["DATABASE_PATH"] = db.name

from fastapi.testclient import TestClient
from backend.app import app


client = TestClient(app)


def auth_headers():
    response = client.post("/api/v1/auth/register", json={"email": "developer@example.com", "password": "test-password"})
    if response.status_code == 409:
        response = client.post("/api/v1/auth/login", json={"email": "developer@example.com", "password": "test-password"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_health():
    assert client.get("/api/v1/health").json() == {"status": "ok"}


def test_register_workspace_session_and_approval():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Example", "root_hash": "abc"})
    assert workspace.status_code == 201
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    assert session.status_code == 201
    approval = client.post(
        "/api/v1/approvals",
        headers=headers,
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {"command": "pytest"}, "risk_level": "high"},
    )
    assert approval.status_code == 201
    decision = client.post(
        f"/api/v1/approvals/{approval.json()['id']}/decision",
        headers=headers,
        json={"decision": "approved", "idempotency_key": "decision-1"},
    )
    assert decision.status_code == 200
    assert decision.json()["status"] == "APPROVED"


def test_expired_approvals_are_marked_expired():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Expiry", "root_hash": "expiry"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    approval = client.post(
        "/api/v1/approvals",
        headers=headers,
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {"command": "pytest"}, "timeout_seconds": 0},
    )
    listed = client.get("/api/v1/approvals", headers=headers).json()
    assert approval.status_code == 201
    assert next(item for item in listed if item["id"] == approval.json()["id"])["status"] == "EXPIRED"


def test_hook_endpoint_approval_reaches_decision():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Hook", "root_hash": "hook"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    created = client.post(
        "/api/v1/hooks/pre-tool-use",
        headers=headers,
        json={
            "session_id": session.json()["id"],
            "tool_name": "bash",
            "arguments": {"command": "npm test"},
            "timeout_seconds": 5,
            "correlation_id": "test-correlation-1",
        },
    )
    assert created.status_code == 200
    approval_id = created.json()["approval_id"]
    assert client.get(f"/api/v1/approvals/{approval_id}", headers=headers).json()["status"] == "PENDING"
    decision = client.post(
        f"/api/v1/approvals/{approval_id}/decision",
        headers=headers,
        json={"decision": "approved", "idempotency_key": "test-correlation-1-approved"},
    )
    assert decision.status_code == 200
    assert client.get(f"/api/v1/approvals/{approval_id}", headers=headers).json()["status"] == "APPROVED"


def test_hook_timeout_and_unauthorized_session():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Timeout", "root_hash": "timeout"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    created = client.post(
        "/api/v1/hooks/pre-tool-use",
        headers=headers,
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {}, "timeout_seconds": 5},
    )
    assert created.status_code == 200
    assert created.json()["approval_id"]
    assert created.json()["status"] == "PENDING"

    unauthorized = client.post(
        "/api/v1/hooks/pre-tool-use",
        headers={"Authorization": "Bearer invalid"},
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {}},
    )
    assert unauthorized.status_code == 401


def test_kill_switch_denies_pending_approvals():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Kill", "root_hash": "kill"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    approval = client.post(
        "/api/v1/approvals",
        headers=headers,
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {"command": "danger"}, "timeout_seconds": 30},
    )
    assert approval.status_code == 201
    activated = client.post("/api/v1/kill-switch", headers=headers, json={"active": True})
    assert activated.status_code == 200
    assert activated.json()["active"] is True
    listed = client.get("/api/v1/approvals", headers=headers).json()
    assert next(item for item in listed if item["id"] == approval.json()["id"])["status"] == "CANCELLED"
