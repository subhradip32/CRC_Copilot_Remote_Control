import uuid

from fastapi import APIRouter, Header

from ..database import connect, row_dict, utcnow
from ..schemas import DeviceRequest
from ..security import user_id


router = APIRouter(prefix="/api/v1", tags=["devices"])


@router.post("/devices", status_code=201)
def register_device(body: DeviceRequest, uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    did = str(uuid.uuid4())
    with connect() as con:
        con.execute("INSERT INTO devices(id,user_id,name,platform,status,created_at) VALUES(?,?,?,?,?,?)", (did, uid, body.name, body.platform, "online", utcnow()))
    return {"id": did}


@router.get("/devices")
def devices(uid: str = Header(..., alias="Authorization")):
    uid = user_id(uid)
    with connect() as con:
        rows = con.execute("SELECT * FROM devices WHERE user_id=?", (uid,)).fetchall()
    return [row_dict(r) for r in rows]
