import json
import logging
from typing import Any

from fastapi import Query, WebSocket, WebSocketDisconnect

from .security import token_user_id


mobile_connections: dict[str, set[WebSocket]] = {}
log = logging.getLogger("copilot_remote_control.realtime")


async def mobile_socket(websocket: WebSocket, token: str = Query(...)):
    uid = token_user_id(token)
    if not uid:
        await websocket.close(code=4401)
        return
    await websocket.accept()
    mobile_connections.setdefault(uid, set()).add(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        connections = mobile_connections.get(uid)
        if connections:
            connections.discard(websocket)
            if not connections:
                mobile_connections.pop(uid, None)


async def broadcast_mobile(uid: str, message: dict[str, Any]) -> None:
    stale: list[WebSocket] = []
    approval_id = message.get("approval", {}).get("id") if isinstance(message.get("approval"), dict) else message.get("approval_id")
    correlation_id = message.get("approval", {}).get("correlation_id") if isinstance(message.get("approval"), dict) else None
    for websocket in mobile_connections.get(uid, set()):
        try:
            await websocket.send_json(message)
        except Exception:
            stale.append(websocket)
    log.info(json.dumps({"stage": "mobile.event_sent" if mobile_connections.get(uid) else "mobile.event_no_subscriber", "correlation_id": correlation_id, "approval_id": approval_id, "event_type": message.get("type")}, sort_keys=True))
    for websocket in stale:
        mobile_connections.get(uid, set()).discard(websocket)
