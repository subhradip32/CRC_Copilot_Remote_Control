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


def test_hook_endpoint_approval_reaches_decision():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Hook", "root_hash": "hook"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    result = {}

    def wait_for_hook():
        result["response"] = client.post(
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

    thread = threading.Thread(target=wait_for_hook)
    thread.start()
    deadline = time.time() + 3
    approval_id = None
    while time.time() < deadline and approval_id is None:
        approvals = client.get("/api/v1/approvals", headers=headers).json()
        match = next((item for item in approvals if item.get("correlation_id") == "test-correlation-1"), None)
        approval_id = match["id"] if match else None
        if approval_id is None:
            time.sleep(0.05)
    assert approval_id is not None
    decision = client.post(
        f"/api/v1/approvals/{approval_id}/decision",
        headers=headers,
        json={"decision": "approved", "idempotency_key": "test-correlation-1-approved"},
    )
    assert decision.status_code == 200
    thread.join(timeout=3)
    assert result["response"].status_code == 200
    assert result["response"].json()["permissionDecision"] == "allow"


def test_hook_timeout_and_unauthorized_session():
    headers = auth_headers()
    workspace = client.post("/api/v1/workspaces", headers=headers, json={"name": "Timeout", "root_hash": "timeout"})
    session = client.post("/api/v1/sessions", headers=headers, json={"workspace_id": workspace.json()["id"]})
    timed_out = client.post(
        "/api/v1/hooks/pre-tool-use",
        headers=headers,
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {}, "timeout_seconds": 5},
    )
    assert timed_out.status_code == 200
    assert timed_out.json()["permissionDecision"] == "deny"
    assert timed_out.json()["permissionDecisionReason"] in ("Remote approval timed out", "Remote approval expired")

    unauthorized = client.post(
        "/api/v1/hooks/pre-tool-use",
        headers={"Authorization": "Bearer invalid"},
        json={"session_id": session.json()["id"], "tool_name": "bash", "arguments": {}},
    )
    assert unauthorized.status_code == 401
