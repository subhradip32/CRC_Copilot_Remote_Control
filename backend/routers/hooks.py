import asyncio
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException

from ..database import connect, parse_expiry, utcnow
from ..realtime import broadcast_mobile
from ..schemas import PreToolUseRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1/hooks", tags=["hooks"])


@router.post("/pre-tool-use")
async def pre_tool_use(request: PreToolUseRequest, authorization: str | None = Header(default=None)):
    uid = user_id(authorization)
    canonical = json.dumps(request.arguments, sort_keys=True, separators=(",", ":"))
    arguments_hash = hashlib.sha256(canonical.encode()).hexdigest()
    approval_id = str(uuid.uuid4())
    expires = (datetime.now(timezone.utc) + timedelta(seconds=max(5, request.timeout_seconds))).isoformat()
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (request.session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        con.execute("INSERT INTO approvals(id,session_id,tool_name,arguments,arguments_hash,risk_level,status,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)", (approval_id, request.session_id, request.tool_name, canonical, arguments_hash, "medium", "pending", expires, utcnow()))

    approval = {"id": approval_id, "session_id": request.session_id, "tool_name": request.tool_name, "arguments": request.arguments, "arguments_hash": arguments_hash, "risk_level": "medium", "status": "pending", "expires_at": expires}
    await broadcast_mobile(uid, {"type": "approval.created", "approval": approval})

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
            return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval expired"}
        if row["status"] == "approved":
            return {"permissionDecision": "allow"}
        if row["status"] in ("rejected", "expired"):
            return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval rejected"}

    with connect() as con:
        con.execute("UPDATE approvals SET status='expired' WHERE id=? AND status='pending'", (approval_id,))
    await broadcast_mobile(uid, {"type": "approval.updated", "approval_id": approval_id, "status": "expired"})
    return {"permissionDecision": "deny", "permissionDecisionReason": "Remote approval timed out"}
