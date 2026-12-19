from typing import Any

from fastapi import Query, WebSocket, WebSocketDisconnect

from .security import token_user_id


mobile_connections: dict[str, set[WebSocket]] = {}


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
    for websocket in mobile_connections.get(uid, set()):
        try:
            await websocket.send_json(message)
        except Exception:
            stale.append(websocket)
    for websocket in stale:
        mobile_connections.get(uid, set()).discard(websocket)
