import sqlite3
import uuid

from fastapi import APIRouter, HTTPException

from ..database import connect, utcnow
from ..schemas import AuthRequest
from ..security import password_hash, password_ok, token


router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/register")
def register(body: AuthRequest):
    uid = str(uuid.uuid4())
    try:
        with connect() as con:
            con.execute("INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)", (uid, body.email.lower(), password_hash(body.password), utcnow()))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Account already exists")
    return {"access_token": token(uid), "token_type": "bearer"}


@router.post("/login")
def login(body: AuthRequest):
    with connect() as con:
        user = con.execute("SELECT * FROM users WHERE email=?", (body.email.lower(),)).fetchone()
    if not user or not password_ok(body.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    return {"access_token": token(user["id"]), "token_type": "bearer"}
