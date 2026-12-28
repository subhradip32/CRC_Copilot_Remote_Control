import hashlib
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException

from ..database import connect, parse_expiry, row_dict, utcnow
from ..realtime import broadcast_mobile
from ..schemas import ApprovalRequest, DecisionRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1", tags=["approvals"])
log = logging.getLogger("copilot_remote_control.approvals")


@router.post("/approvals", status_code=201)
async def create_approval(body: ApprovalRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    canonical = json.dumps(body.arguments, sort_keys=True, separators=(",", ":"))
    arguments_hash = hashlib.sha256(canonical.encode()).hexdigest()
    aid = str(uuid.uuid4())
    expires = (datetime.now(timezone.utc) + timedelta(seconds=body.timeout_seconds)).isoformat()
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (body.session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        con.execute("INSERT INTO approvals(id,session_id,tool_name,arguments,arguments_hash,risk_level,status,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)", (aid, body.session_id, body.tool_name, canonical, arguments_hash, body.risk_level, "pending", expires, utcnow()))
    approval = {"id": aid, "session_id": body.session_id, "tool_name": body.tool_name, "arguments": body.arguments, "arguments_hash": arguments_hash, "risk_level": body.risk_level, "status": "pending", "expires_at": expires}
    await broadcast_mobile(uid, {"type": "approval.created", "approval": approval})
    return {"id": aid, "arguments_hash": arguments_hash, "expires_at": expires}


@router.get("/approvals")
def approvals(uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        pending = con.execute(
            """SELECT a.id,a.expires_at FROM approvals a
               JOIN sessions s ON s.id=a.session_id
               JOIN workspaces w ON w.id=s.workspace_id
               WHERE w.user_id=? AND a.status='pending'""",
            (uid,),
        ).fetchall()
        for approval in pending:
            if parse_expiry(approval["expires_at"]) <= datetime.now(timezone.utc):
                con.execute("UPDATE approvals SET status='expired' WHERE id=?", (approval["id"],))
        rows = con.execute("SELECT a.* FROM approvals a JOIN sessions s ON s.id=a.session_id JOIN workspaces w ON w.id=s.workspace_id WHERE w.user_id=? ORDER BY a.created_at DESC", (uid,)).fetchall()
    return [row_dict(r) for r in rows]


@router.post("/approvals/{approval_id}/decision")
async def decide_approval(approval_id: str, body: DecisionRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    log.info(json.dumps({"stage": "mobile.decision_received", "approval_id": approval_id, "decision": body.decision}))
    if body.decision not in ("approved", "rejected"):
        raise HTTPException(422, "Decision must be approved or rejected")
    with connect() as con:
        approval = con.execute("SELECT a.* FROM approvals a JOIN sessions s ON s.id=a.session_id JOIN workspaces w ON w.id=s.workspace_id WHERE a.id=? AND w.user_id=?", (approval_id, uid)).fetchone()
        if not approval:
            raise HTTPException(404, "Approval not found")
        if approval["status"] != "pending":
            return {"id": approval_id, "status": approval["status"], "idempotent": True}
        if parse_expiry(approval["expires_at"]) <= datetime.now(timezone.utc):
            con.execute("UPDATE approvals SET status='expired' WHERE id=?", (approval_id,))
            raise HTTPException(409, "Approval expired")
        con.execute("UPDATE approvals SET status=? WHERE id=?", (body.decision, approval_id))
    correlation_id = approval["correlation_id"] if "correlation_id" in approval.keys() else None
    log.info(json.dumps({"stage": "decision.persisted", "correlation_id": correlation_id, "approval_id": approval_id, "decision": body.decision}))
    await broadcast_mobile(uid, {"type":"approval.updated","approval_id":approval_id,"status":body.decision})
    return {"id": approval_id, "status": body.decision}
