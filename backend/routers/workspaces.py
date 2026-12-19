import uuid

from fastapi import APIRouter, Header

from ..database import connect, row_dict, utcnow
from ..schemas import WorkspaceRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1", tags=["workspaces"])


@router.post("/workspaces", status_code=201)
def create_workspace(body: WorkspaceRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    wid = str(uuid.uuid4())
    with connect() as con:
        con.execute("INSERT INTO workspaces(id,user_id,name,root_hash,status,created_at) VALUES(?,?,?,?,?,?)", (wid, uid, body.name, body.root_hash, "active", utcnow()))
    return {"id": wid}


@router.get("/workspaces")
def workspaces(uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        rows = con.execute("SELECT * FROM workspaces WHERE user_id=?", (uid,)).fetchall()
    return [row_dict(r) for r in rows]
