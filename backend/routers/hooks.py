import hashlib
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException

from ..database import connect, parse_expiry, utcnow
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
    approval_seconds = max(5, min(request.timeout_seconds, 20))
    expires = (datetime.now(timezone.utc) + timedelta(seconds=approval_seconds)).isoformat()
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (request.session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        kill_switch = con.execute("SELECT kill_switch FROM users WHERE id=?", (uid,)).fetchone()
        if kill_switch and kill_switch["kill_switch"]:
            hook_log("approval.blocked_by_kill_switch", correlation_id)
            raise HTTPException(423, "Remote approval kill switch is active")
        con.execute("INSERT INTO approvals(id,session_id,tool_name,arguments,arguments_hash,risk_level,status,expires_at,created_at,correlation_id) VALUES(?,?,?,?,?,?,?,?,?,?)", (approval_id, request.session_id, request.tool_name, canonical, arguments_hash, "medium", "pending", expires, utcnow(), correlation_id))

    hook_log("approval.record_created", correlation_id, approval_id=approval_id)
    hook_log("approval.available_for_mobile", correlation_id, approval_id=approval_id)
    return {
        "approval_id": approval_id,
        "status": "PENDING",
        "expires_at": expires,
        "correlation_id": correlation_id,
    }
