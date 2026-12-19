import sqlite3
import uuid

from fastapi import APIRouter, Header, HTTPException, Query

from ..database import connect, row_dict, utcnow
from ..schemas import EventRequest, InstructionRequest, SessionRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1", tags=["sessions"])


@router.post("/sessions", status_code=201)
def create_session(body: SessionRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    sid = str(uuid.uuid4())
    with connect() as con:
        owned = con.execute("SELECT 1 FROM workspaces WHERE id=? AND user_id=?", (body.workspace_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Workspace not found")
        con.execute("INSERT INTO sessions(id,workspace_id,external_session_id,status,started_at) VALUES(?,?,?,?,?)", (sid, body.workspace_id, body.external_session_id, "active", utcnow()))
    return {"id": sid}


@router.get("/sessions")
def sessions(uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        rows = con.execute("SELECT s.* FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE w.user_id=?", (uid,)).fetchall()
    return [row_dict(r) for r in rows]


@router.post("/sessions/{session_id}/events", status_code=201)
def publish_event(session_id: str, body: EventRequest, uid: str = Header(..., alias="Authorization")):
    import json
    uid = user_id(uid)
    eid = str(uuid.uuid4())
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        try:
            con.execute("INSERT INTO events(id,session_id,sequence_number,event_type,payload,created_at) VALUES(?,?,?,?,?,?)", (eid, session_id, body.sequence_number, body.event_type, json.dumps(body.payload), utcnow()))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Duplicate sequence")
    return {"id": eid}


@router.get("/sessions/{session_id}/events")
def session_events(session_id: str, uid: str = Header(..., alias="Authorization"), after: int = Query(0)):
    uid = user_id(uid)
    with connect() as con:
        rows = con.execute("SELECT e.* FROM events e JOIN sessions s ON s.id=e.session_id JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=? AND e.sequence_number>? ORDER BY e.sequence_number", (session_id, uid, after)).fetchall()
    return [row_dict(r) for r in rows]


@router.get("/sessions/{session_id}")
def session_detail(session_id: str, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        row = con.execute("SELECT s.* FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (session_id, uid)).fetchone()
    if not row:
        raise HTTPException(404, "Session not found")
    return row_dict(row)


@router.post("/sessions/{session_id}/stop")
def stop_session(session_id: str, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        row = con.execute("SELECT s.id FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (session_id, uid)).fetchone()
        if not row:
            raise HTTPException(404, "Session not found")
        con.execute("UPDATE sessions SET status='stop_requested' WHERE id=?", (session_id,))
    return {"status": "stop_requested"}


@router.get("/sessions/{session_id}/summary")
def session_summary(session_id: str, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        events = con.execute("SELECT COUNT(*) AS count FROM events WHERE session_id=?", (session_id,)).fetchone()["count"]
        approvals = con.execute("SELECT COUNT(*) AS count FROM approvals WHERE session_id=?", (session_id,)).fetchone()["count"]
    return {"session_id": session_id, "event_count": events, "approval_count": approvals}


@router.post("/sessions/{session_id}/instructions", status_code=201)
def create_instruction(session_id: str, body: InstructionRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    iid = str(uuid.uuid4())
    with connect() as con:
        owned = con.execute("SELECT 1 FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.id=? AND w.user_id=?", (session_id, uid)).fetchone()
        if not owned:
            raise HTTPException(404, "Session not found")
        con.execute("INSERT INTO instructions(id,session_id,instruction,status,created_at) VALUES(?,?,?,?,?)", (iid, session_id, body.instruction, "queued", utcnow()))
    return {"id": iid, "status": "queued"}


@router.get("/sessions/{session_id}/instructions")
def instruction_list(session_id: str, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        rows = con.execute(
            """SELECT i.* FROM instructions i JOIN sessions s ON s.id=i.session_id
               JOIN workspaces w ON w.id=s.workspace_id
               WHERE i.session_id=? AND w.user_id=? ORDER BY i.created_at""",
            (session_id, uid),
        ).fetchall()
    return [row_dict(r) for r in rows]
