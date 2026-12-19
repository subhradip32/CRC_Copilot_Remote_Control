from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import init_db
from .realtime import mobile_socket
from .routers.approvals import router as approvals_router
from .routers.auth import router as auth_router
from .routers.devices import router as devices_router
from .routers.hooks import router as hooks_router
from .routers.sessions import router as sessions_router
from .routers.workspaces import router as workspaces_router


app = FastAPI(title="Copilot Remote Control API", version="1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

app.add_api_websocket_route("/ws/v1/mobile", mobile_socket)
app.include_router(auth_router)
app.include_router(devices_router)
app.include_router(workspaces_router)
app.include_router(sessions_router)
app.include_router(approvals_router)
app.include_router(hooks_router)


@app.get("/api/v1/health")
def health():
    return {"status": "ok"}
