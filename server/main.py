from __future__ import annotations

import hmac
import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from server.state import HubState, User

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

load_dotenv(BASE_DIR / ".env")

INVITE_CODE = os.getenv("INVITE_CODE", "friends2026").strip()
DEFAULT_ICE_SERVERS = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
]


def load_ice_servers() -> list[dict[str, Any]]:
    raw = os.getenv("ICE_SERVERS_JSON", "").strip()
    if not raw:
        return DEFAULT_ICE_SERVERS
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list) and parsed:
            return parsed
    except json.JSONDecodeError:
        pass
    return DEFAULT_ICE_SERVERS


ICE_SERVERS = load_ice_servers()

app = FastAPI(title="VoiceHub", version="1.0.0")
hub = HubState()


class VerifyRequest(BaseModel):
    code: str
    name: str


def verify_code(code: str) -> bool:
    if not INVITE_CODE:
        return True
    return hmac.compare_digest(code.strip(), INVITE_CODE)


def sanitize_name(name: str) -> str:
    clean = " ".join(name.strip().split())
    return clean[:28]


async def safe_send(user: User, payload: dict[str, Any]) -> None:
    try:
        await user.websocket.send_json(payload)
    except Exception:
        pass


async def broadcast(payload: dict[str, Any], exclude_id: str | None = None) -> None:
    for uid, user in list(hub.users.items()):
        if exclude_id and uid == exclude_id:
            continue
        await safe_send(user, payload)


async def broadcast_state() -> None:
    snap = hub.snapshot()
    await broadcast({"type": "state_sync", **snap})


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/config")
async def api_config() -> dict[str, Any]:
    return {
        "app_name": "VoiceHub",
        "requires_code": bool(INVITE_CODE),
    }


@app.post("/api/verify")
async def api_verify(body: VerifyRequest) -> dict[str, Any]:
    name = sanitize_name(body.name)
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Никнейм должен содержать минимум 2 символа.")
    if not verify_code(body.code):
        raise HTTPException(status_code=401, detail="Неверный код приглашения.")
    return {"ok": True, "name": name}


@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    name: str = Query(default=""),
    code: str = Query(default=""),
) -> None:
    clean_name = sanitize_name(name)
    if len(clean_name) < 2 or not verify_code(code):
        await websocket.close(code=4001, reason="Unauthorized")
        return

    await websocket.accept()
    user = hub.add_user(clean_name, websocket)

    # Send welcome snapshot to the newly connected user
    await safe_send(
        user,
        {
            "type": "welcome",
            "self": user.to_public(),
            "ice_servers": ICE_SERVERS,
            "state": hub.snapshot(),
            "messages": hub.messages_snapshot(),
        },
    )

    sys_msg = hub.add_system_message(f"{user.name} зашёл(а) на сервер")
    await broadcast({"type": "chat_message", "message": sys_msg.to_dict()})
    await broadcast_state()

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue
            msg_type = data.get("type")

            if msg_type == "ping":
                await safe_send(user, {"type": "pong"})

            elif msg_type == "create_channel":
                channel_name = str(data.get("name", ""))
                channel, err = hub.create_channel(channel_name, user.name)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                else:
                    await broadcast_state()

            elif msg_type == "delete_channel":
                channel_id = str(data.get("channel_id", ""))
                ok, err = hub.delete_channel(channel_id)
                if not ok and err:
                    await safe_send(user, {"type": "error", "message": err})
                else:
                    await broadcast_state()

            elif msg_type == "join_channel":
                channel_id = str(data.get("channel_id", ""))
                prev_ch_id, existing_members, err = hub.join_channel(user.id, channel_id)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                    continue

                # Notify peers in the previous channel that this user left
                if prev_ch_id:
                    for member in hub.get_channel_members(prev_ch_id):
                        await safe_send(
                            member,
                            {
                                "type": "peer_left",
                                "channel_id": prev_ch_id,
                                "user_id": user.id,
                            },
                        )

                # Notify existing peers in the new channel
                for member in existing_members:
                    await safe_send(
                        member,
                        {
                            "type": "peer_joined",
                            "channel_id": channel_id,
                            "user": user.to_public(),
                        },
                    )

                # Confirm join to the caller with existing peers to initiate WebRTC offers
                await safe_send(
                    user,
                    {
                        "type": "channel_joined",
                        "channel_id": channel_id,
                        "peers": [m.to_public() for m in existing_members],
                    },
                )
                await broadcast_state()

            elif msg_type == "leave_channel":
                prev_ch_id = hub.leave_channel(user.id)
                if prev_ch_id:
                    for member in hub.get_channel_members(prev_ch_id):
                        await safe_send(
                            member,
                            {
                                "type": "peer_left",
                                "channel_id": prev_ch_id,
                                "user_id": user.id,
                            },
                        )
                    await broadcast_state()

            elif msg_type in ("rtc_offer", "rtc_answer", "rtc_ice"):
                target_id = str(data.get("target_id", ""))
                target = hub.users.get(target_id)
                if not target or not user.channel_id or target.channel_id != user.channel_id:
                    continue
                forward_payload: dict[str, Any] = {
                    "type": msg_type,
                    "from_id": user.id,
                }
                if msg_type in ("rtc_offer", "rtc_answer"):
                    forward_payload["sdp"] = data.get("sdp")
                else:
                    forward_payload["candidate"] = data.get("candidate")
                await safe_send(target, forward_payload)

            elif msg_type == "set_mute":
                user.muted = bool(data.get("muted", False))
                if user.muted:
                    user.speaking = False
                await broadcast(
                    {
                        "type": "user_status",
                        "user_id": user.id,
                        "muted": user.muted,
                        "speaking": user.speaking,
                    }
                )

            elif msg_type == "set_speaking":
                speaking = bool(data.get("speaking", False)) and not user.muted
                if speaking != user.speaking:
                    user.speaking = speaking
                    await broadcast(
                        {
                            "type": "user_status",
                            "user_id": user.id,
                            "muted": user.muted,
                            "speaking": user.speaking,
                        }
                    )

            elif msg_type == "chat_message":
                text = str(data.get("text", ""))
                chat_msg = hub.add_chat_message(user, text)
                if chat_msg:
                    await broadcast({"type": "chat_message", "message": chat_msg.to_dict()})

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        removed_user, prev_ch_id = hub.remove_user(user.id)
        if removed_user:
            if prev_ch_id:
                for member in hub.get_channel_members(prev_ch_id):
                    await safe_send(
                        member,
                        {
                            "type": "peer_left",
                            "channel_id": prev_ch_id,
                            "user_id": removed_user.id,
                        },
                    )
            leave_msg = hub.add_system_message(f"{removed_user.name} вышел(а) с сервера")
            await broadcast({"type": "chat_message", "message": leave_msg.to_dict()})
            await broadcast_state()


# Serve static frontend
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    print(f"\n  VoiceHub запущен: http://localhost:{port}")
    print(f"  Код приглашения:  {INVITE_CODE}\n")
    uvicorn.run("server.main:app", host=host, port=port, reload=False)
