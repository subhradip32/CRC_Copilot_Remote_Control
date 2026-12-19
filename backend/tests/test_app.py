import os
import tempfile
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
    assert decision.json()["status"] == "approved"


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
    assert next(item for item in listed if item["id"] == approval.json()["id"])["status"] == "expired"
