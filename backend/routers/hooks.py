import asyncio
import hashlib
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException

from ..database import connect, parse_expiry, utcnow
from ..realtime import broadcast_mobile
from ..schemas import PreToolUseRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1/hooks", tags=["hooks"])
log = logging.getLogger("copilot_remote_control.hooks")


def hook_log(stage: str, correlation_id: str | None = None, **fields: object) -> None:
    record = {"stage": stage, "correlation_id": correlation_id, **fields}
    log.info(json.dumps(record, sort_keys=True, default=str))


@router.post("/pre-tool-use")
async def pre_tool_use(request: PreToolUseRequest, authorization: str | None = Header(default=None)):
    uid = user_id(authorization)
    correlation_id = request.correlation_id
    hook_log("backend.request_received", correlation_id, tool_name=request.tool_name)
    canonical = json.dumps(request.arguments, sort_keys=True, separators=(",", ":"))
    arguments_hash = hashlib.sha256(canonical.encode()).hexdigest()
    approval_id = str(uuid.uuid4())
    expires = (datetime.now(timezone.utc) + timedelta(seconds=max(5, request.timeout_seconds))).isoformat()
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (request.session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        con.execute("INSERT INTO approvals(id,session_id,tool_name,arguments,arguments_hash,risk_level,status,expires_at,created_at,correlation_id) VALUES(?,?,?,?,?,?,?,?,?,?)", (approval_id, request.session_id, request.tool_name, canonical, arguments_hash, "medium", "pending", expires, utcnow(), correlation_id))

    hook_log("approval.record_created", correlation_id, approval_id=approval_id)
    approval = {"id": approval_id, "session_id": request.session_id, "tool_name": request.tool_name, "arguments": request.arguments, "arguments_hash": arguments_hash, "risk_level": "medium", "status": "pending", "expires_at": expires, "correlation_id": correlation_id}
    await broadcast_mobile(uid, {"type": "approval.created", "approval": approval})
    hook_log("mobile.event_dispatched", correlation_id, approval_id=approval_id, event_type="approval.created")

    deadline = asyncio.get_running_loop().time() + max(5, request.timeout_seconds)
    while asyncio.get_running_loop().time() < deadline:
        await asyncio.sleep(0.25)
        with connect() as con:
            row = con.execute("SELECT status,expires_at FROM approvals WHERE id=?", (approval_id,)).fetchone()
        if not row:
            break
        if parse_expiry(row["expires_at"]) <= datetime.now(timezone.utc):
            with connect() as con:
                con.execute("UPDATE approvals SET status='expired' WHERE id=?", (approval_id,))
            hook_log("decision.ready", correlation_id, approval_id=approval_id, decision="deny", reason="expired")
            return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval expired", "approval_id": approval_id, "correlation_id": correlation_id}
        if row["status"] == "approved":
            hook_log("decision.ready", correlation_id, approval_id=approval_id, decision="allow")
            return {"permissionDecision": "allow", "approval_id": approval_id, "correlation_id": correlation_id}
        if row["status"] in ("rejected", "expired"):
            hook_log("decision.ready", correlation_id, approval_id=approval_id, decision="deny", reason="rejected")
            return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval rejected", "approval_id": approval_id, "correlation_id": correlation_id}

    with connect() as con:
        con.execute("UPDATE approvals SET status='expired' WHERE id=? AND status='pending'", (approval_id,))
    await broadcast_mobile(uid, {"type": "approval.updated", "approval_id": approval_id, "status": "expired"})
    hook_log("decision.ready", correlation_id, approval_id=approval_id, decision="deny", reason="timeout")
    return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval timed out", "approval_id": approval_id, "correlation_id": correlation_id}
