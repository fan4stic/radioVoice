from __future__ import annotations

import asyncio
import hmac
import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from server.games import GamesManager
from server.state import HubState, User
from server.storage import PersistentStorage

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
DOOM_RESOURCES_DIR = BASE_DIR / "DOOM-style-Game-main" / "resources"

load_dotenv(BASE_DIR / ".env")

INVITE_CODE = os.getenv("INVITE_CODE", "friends2026").strip()
DEFAULT_ICE_SERVERS = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
    {"urls": "stun:stun.cloudflare.com:3478"},
    {"urls": "stun:global.stun.twilio.com:3478"},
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
app.add_middleware(GZipMiddleware, minimum_size=500)
hub = HubState()
games = GamesManager()
storage = PersistentStorage(BASE_DIR)
_bg_maintenance_task: asyncio.Task[Any] | None = None

ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_IMAGE_BYTES = 4 * 1024 * 1024


async def _maintenance_loop() -> None:
    """Periodic GitHub DB sync (every 5s if dirty) & Master Kill-Switch poll (every 30s)."""
    tick = 0
    while True:
        await asyncio.sleep(5)
        tick += 1
        if storage.github_enabled and storage._dirty:
            await asyncio.to_thread(storage.push_to_github)

        # Poll master kill-switch every 30 seconds
        if tick % 6 == 0 and storage.respect_kill_switch and (storage.github_enabled or storage.control_url):
            enabled, msg = await asyncio.to_thread(storage.check_kill_switch)
            if not enabled:
                print("\n" + "=" * 64)
                print(f"  [ГЛАВНЫЙ РУБИЛЬНИК] Сервер остановлен: {msg}")
                print("=" * 64 + "\n")
                await broadcast({"type": "server_shutdown", "message": msg})
                if storage.github_enabled:
                    await asyncio.to_thread(storage.push_to_github)
                await asyncio.sleep(1.5)
                os._exit(0)


@app.on_event("startup")
async def on_startup() -> None:
    global _bg_maintenance_task
    # 1. Check Master Kill-Switch before accepting any connections
    enabled, msg = await asyncio.to_thread(storage.check_kill_switch)
    if not enabled:
        print("\n" + "=" * 64)
        print(f"  [ГЛАВНЫЙ РУБИЛЬНИК] Запуск заблокирован владельцем:")
        print(f"  {msg}")
        print("=" * 64 + "\n")
        os._exit(2)

    # 2. Pull shared DB (records, skins, DOOM progress, notebook history) from GitHub if configured
    if storage.github_enabled:
        await asyncio.to_thread(storage.pull_from_github)
    hub.load_persisted_messages(storage.get_persisted_messages())

    # 3. Start background sync & kill-switch watcher
    _bg_maintenance_task = asyncio.create_task(_maintenance_loop())


@app.on_event("shutdown")
async def on_shutdown() -> None:
    if _bg_maintenance_task:
        _bg_maintenance_task.cancel()
    if storage.github_enabled and storage._dirty:
        storage.push_to_github()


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


async def safe_send_bytes(user: User, data: bytes) -> None:
    try:
        await user.websocket.send_bytes(data)
    except Exception:
        pass


async def broadcast(payload: dict[str, Any], exclude_id: str | None = None) -> None:
    for uid, user in list(hub.users.items()):
        if exclude_id and uid == exclude_id:
            continue
        await safe_send(user, payload)


def build_state_snapshot() -> dict[str, Any]:
    snap = hub.snapshot()
    for ch in snap["channels"]:
        for m in ch["members"]:
            m["active_game"] = games.get_user_active_game(m["id"])
    for u in snap["online_users"]:
        u["active_game"] = games.get_user_active_game(u["id"])
    return snap


async def broadcast_state() -> None:
    snap = build_state_snapshot()
    await broadcast({"type": "state_sync", **snap})


async def broadcast_game_session(session: Any) -> None:
    for pid in session.players:
        p = hub.users.get(pid)
        if p:
            await safe_send(p, {"type": "game_state", **session.to_payload(pid)})
    if session.spectators:
        spec_payload = {"type": "game_spectate_state", **session.to_spectate_payload()}
        for sid in list(session.spectators):
            s = hub.users.get(sid)
            if s:
                await safe_send(s, spec_payload)


async def notify_user_game_cleanup(user_id: str, reason: str) -> bool:
    player_notify, spec_notify = games.cleanup_user(user_id)
    for opp_id, gid, gtype in player_notify:
        opp = hub.users.get(opp_id)
        if opp:
            await safe_send(
                opp,
                {
                    "type": "game_closed",
                    "game_id": gid,
                    "game_type": gtype,
                    "reason": reason,
                },
            )
    for sid, gid, gtype in spec_notify:
        spec = hub.users.get(sid)
        if spec:
            await safe_send(
                spec,
                {
                    "type": "game_spectate_closed",
                    "game_id": gid,
                    "game_type": gtype,
                    "reason": reason,
                },
            )
    return bool(player_notify or spec_notify)


@app.get("/health")
async def health() -> JSONResponse:
    return JSONResponse(
        content={
            "status": "ok",
            "host": storage.host_label,
            "online": len(hub.users),
            "github_sync": storage.github_enabled,
        },
        headers={"Access-Control-Allow-Origin": "*"},
    )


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


@app.post("/api/upload-image")
async def api_upload_image(
    request: Request,
    x_invite_code: str = Header(default=""),
) -> dict[str, str]:
    if not verify_code(x_invite_code):
        raise HTTPException(status_code=401, detail="Неверный код доступа.")
    content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Поддерживаются только PNG, JPG, WEBP и GIF.")
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="Пустой файл.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Картинка слишком большая (макс. 4 МБ).")
    img_id = hub.store_image(content_type, data)
    return {"url": f"/api/image/{img_id}"}


@app.get("/api/image/{img_id}")
async def api_get_image(img_id: str) -> Response:
    found = hub.get_image(img_id)
    if not found:
        raise HTTPException(status_code=404, detail="Картинка не найдена.")
    content_type, data = found
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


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

    # Send welcome snapshot to the newly connected user (including server-synced game profile!)
    await safe_send(
        user,
        {
            "type": "welcome",
            "self": user.to_public(),
            "ice_servers": ICE_SERVERS,
            "state": build_state_snapshot(),
            "messages": hub.messages_snapshot(),
            "profile": storage.get_profile(user.name),
        },
    )

    sys_msg = hub.add_system_message(f"{user.name} зашёл(а) на сервер")
    await broadcast({"type": "chat_message", "message": sys_msg.to_dict()})
    await broadcast_state()

    try:
        sender_id_bytes = user.id.encode("utf-8")
        sender_prefix = bytes([len(sender_id_bytes)]) + sender_id_bytes

        while True:
            incoming = await websocket.receive()
            if incoming.get("type") == "websocket.disconnect":
                break

            raw_bytes = incoming.get("bytes")
            if raw_bytes is not None:
                if not raw_bytes or not user.channel_id:
                    continue
                kind = raw_bytes[0]
                if kind == 0x01:
                    # Binary voice audio relay frame: [0x01][srDiv100][mulaw...]
                    if user.muted or not user.relay_peers or len(raw_bytes) > 8192:
                        continue
                    packet = b"\x01" + sender_prefix + raw_bytes[1:]
                    for peer_id in list(user.relay_peers):
                        peer = hub.users.get(peer_id)
                        if peer and peer.channel_id == user.channel_id:
                            await safe_send_bytes(peer, packet)
                elif kind == 0x02:
                    # Binary screen share WebM chunk: [0x02][streamSeq][flags][webm...]
                    if not user.screen_sharing or not user.screen_viewers or len(raw_bytes) > 2_500_000:
                        continue
                    packet = b"\x02" + sender_prefix + raw_bytes[1:]
                    targets = [
                        hub.users[vid]
                        for vid in list(user.screen_viewers)
                        if vid in hub.users and hub.users[vid].channel_id == user.channel_id
                    ]
                    if targets:
                        await asyncio.gather(*(safe_send_bytes(v, packet) for v in targets))
                continue

            raw_text = incoming.get("text")
            if raw_text is None:
                continue
            try:
                data = json.loads(raw_text)
            except json.JSONDecodeError:
                continue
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

                if prev_ch_id:
                    await notify_user_game_cleanup(user.id, f"{user.name} сменил(а) частоту.")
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
                    await notify_user_game_cleanup(user.id, f"{user.name} вышел(а) с частоты.")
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

            elif msg_type == "peer_relay_request":
                target_id = str(data.get("target_id", ""))
                target = hub.users.get(target_id)
                if not target or not user.channel_id or target.channel_id != user.channel_id:
                    continue
                user.relay_peers.add(target.id)
                target.relay_peers.add(user.id)
                await safe_send(
                    target,
                    {"type": "peer_relay_request", "from_id": user.id},
                )

            elif msg_type == "peer_relay_stop":
                target_id = str(data.get("target_id", ""))
                target = hub.users.get(target_id)
                user.relay_peers.discard(target_id)
                if target:
                    target.relay_peers.discard(user.id)

            elif msg_type == "screen_start":
                if not user.channel_id:
                    continue
                user.screen_sharing = True
                user.screen_meta = {
                    "mime_type": str(data.get("mime_type", "video/webm;codecs=vp8"))[:80],
                    "has_audio": bool(data.get("has_audio", False)),
                    "label": str(data.get("label", "720p · 30 FPS"))[:40],
                    "seq": int(data.get("seq", 1)),
                }
                for member in hub.get_channel_members(user.channel_id):
                    if member.id != user.id:
                        await safe_send(
                            member,
                            {
                                "type": "screen_started",
                                "user_id": user.id,
                                "user_name": user.name,
                                "meta": user.screen_meta,
                            },
                        )
                await broadcast_state()

            elif msg_type == "screen_meta_update":
                if not user.channel_id or not user.screen_sharing:
                    continue
                user.screen_meta = {
                    "mime_type": str(data.get("mime_type", "video/webm;codecs=vp8"))[:80],
                    "has_audio": bool(data.get("has_audio", False)),
                    "label": str(data.get("label", "720p · 30 FPS"))[:40],
                    "seq": int(data.get("seq", 1)),
                }
                for viewer_id in list(user.screen_viewers):
                    viewer = hub.users.get(viewer_id)
                    if viewer and viewer.channel_id == user.channel_id:
                        await safe_send(
                            viewer,
                            {
                                "type": "screen_meta_update",
                                "user_id": user.id,
                                "meta": user.screen_meta,
                            },
                        )

            elif msg_type == "screen_stop":
                was_sharing = user.screen_sharing
                ch_id = user.channel_id
                user.screen_sharing = False
                user.screen_meta = None
                user.screen_viewers.clear()
                if was_sharing and ch_id:
                    for member in hub.get_channel_members(ch_id):
                        if member.id != user.id:
                            await safe_send(
                                member,
                                {"type": "screen_stopped", "user_id": user.id},
                            )
                    await broadcast_state()

            elif msg_type == "screen_watch":
                sharer_id = str(data.get("sharer_id", ""))
                sharer = hub.users.get(sharer_id)
                if (
                    not sharer
                    or not user.channel_id
                    or sharer.channel_id != user.channel_id
                    or not sharer.screen_sharing
                ):
                    continue
                # Stop watching any other sharer first
                for other in hub.users.values():
                    if other.id != sharer.id:
                        other.screen_viewers.discard(user.id)
                sharer.screen_viewers.add(user.id)
                await safe_send(
                    sharer,
                    {"type": "screen_viewer_joined", "viewer_id": user.id},
                )

            elif msg_type == "screen_unwatch":
                sharer_id = str(data.get("sharer_id", ""))
                if sharer_id and sharer_id in hub.users:
                    hub.users[sharer_id].screen_viewers.discard(user.id)
                else:
                    for other in hub.users.values():
                        other.screen_viewers.discard(user.id)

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
                image_url = data.get("image_url")
                chat_msg = hub.add_chat_message(user, text, image_url=image_url)
                if chat_msg:
                    msg_dict = chat_msg.to_dict()
                    storage.record_chat_message(msg_dict)
                    await broadcast({"type": "chat_message", "message": msg_dict})

            # -------- Server-Synced User Game Profiles (Records, Skins, DOOM, Randomizer) --------
            elif msg_type == "profile_migrate":
                prof = storage.sync_client_migration(user.name, data.get("profile"))
                await safe_send(user, {"type": "profile_update", "profile": prof})

            elif msg_type == "profile_katana_earn":
                try:
                    delta = int(data.get("delta", 0))
                    run_score = int(data.get("run_score", 0))
                except (TypeError, ValueError):
                    continue
                prof = storage.katana_earn(user.name, delta, run_score)
                await safe_send(user, {"type": "profile_update", "profile": prof})

            elif msg_type == "profile_katana_buy":
                cat = str(data.get("category", ""))
                item_id = str(data.get("item_id", ""))
                prof, err = storage.katana_buy(user.name, cat, item_id)
                if err or not prof:
                    await safe_send(user, {"type": "error", "message": err or "Ошибка покупки."})
                    continue
                await safe_send(user, {"type": "profile_update", "profile": prof})

            elif msg_type == "profile_katana_equip":
                cat = str(data.get("category", ""))
                item_id = str(data.get("item_id", ""))
                prof, err = storage.katana_equip(user.name, cat, item_id)
                if err or not prof:
                    await safe_send(user, {"type": "error", "message": err or "Ошибка выбора."})
                    continue
                await safe_send(user, {"type": "profile_update", "profile": prof})

            elif msg_type == "profile_rand_win":
                prof = storage.randomizer_win(user.name)
                await safe_send(user, {"type": "profile_update", "profile": prof})

            elif msg_type == "profile_doom_beaten":
                try:
                    lvl_id = int(data.get("level_id", 0))
                except (TypeError, ValueError):
                    continue
                prof = storage.doom_mark_beaten(user.name, lvl_id)
                await safe_send(user, {"type": "profile_update", "profile": prof})

            # -------- Tabletop Paper Games (same frequency only) --------
            elif msg_type == "game_invite":
                game_type = str(data.get("game_type", ""))
                if game_type in ("durak", "crocodile"):
                    raw_targets = data.get("target_ids")
                    if not isinstance(raw_targets, list):
                        tid = str(data.get("target_id", ""))
                        raw_targets = [tid] if tid else []
                    max_others = 5 if game_type == "durak" else 7
                    targets: list[User] = []
                    seen_ids: set[str] = set()
                    for raw_tid in raw_targets:
                        tid = str(raw_tid)
                        if tid in seen_ids or tid == user.id:
                            continue
                        t = hub.users.get(tid)
                        if t and user.channel_id and t.channel_id == user.channel_id:
                            seen_ids.add(tid)
                            targets.append(t)
                        if len(targets) >= max_others:
                            break
                    if not targets:
                        await safe_send(user, {"type": "error", "message": "Выберите хотя бы одного друга на вашей частоте."})
                        continue
                    names_map = {user.id: user.name, **{t.id: t.name for t in targets}}
                    minv = games.create_multi_invite(
                        game_type=game_type,
                        channel_id=user.channel_id,
                        host_id=user.id,
                        names=names_map,
                        invited_ids=[t.id for t in targets],
                    )
                    await safe_send(user, {"type": "game_lobby_update", **minv.to_lobby_payload()})
                    total_cnt = len(targets) + 1
                    for t in targets:
                        await safe_send(
                            t,
                            {
                                "type": "game_invite_received",
                                "invite_id": minv.id,
                                "game_type": minv.game_type,
                                "from_id": user.id,
                                "from_name": user.name,
                                "player_count": total_cnt,
                            },
                        )
                    continue

                target_id = str(data.get("target_id", ""))
                if game_type not in ("tictactoe", "battleship", "chess", "checkers"):
                    continue
                target = hub.users.get(target_id)
                if not target or not user.channel_id or target.channel_id != user.channel_id or target.id == user.id:
                    await safe_send(user, {"type": "error", "message": "Соперник должен быть на вашей частоте."})
                    continue
                inv = games.create_invite(
                    game_type=game_type,
                    channel_id=user.channel_id,
                    from_id=user.id,
                    from_name=user.name,
                    to_id=target.id,
                    to_name=target.name,
                )
                await safe_send(
                    user,
                    {
                        "type": "game_invite_sent",
                        "invite_id": inv.id,
                        "game_type": inv.game_type,
                        "to_id": target.id,
                        "to_name": target.name,
                    },
                )
                await safe_send(
                    target,
                    {
                        "type": "game_invite_received",
                        "invite_id": inv.id,
                        "game_type": inv.game_type,
                        "from_id": user.id,
                        "from_name": user.name,
                    },
                )

            elif msg_type == "game_invite_response":
                invite_id = str(data.get("invite_id", ""))
                accepted = bool(data.get("accepted", False))

                if invite_id.startswith("minv-"):
                    minv = games.get_multi_invite(invite_id)
                    if not minv or user.id not in minv.invited_ids:
                        continue
                    if not user.channel_id or user.channel_id != minv.channel_id:
                        await safe_send(user, {"type": "error", "message": "Вы покинули частоту игры."})
                        continue

                    if accepted:
                        minv.accepted.add(user.id)
                    else:
                        minv.declined.add(user.id)
                        minv.accepted.discard(user.id)
                        for pid in list(minv.accepted):
                            p = hub.users.get(pid)
                            if p:
                                await safe_send(
                                    p,
                                    {
                                        "type": "game_invite_declined",
                                        "invite_id": invite_id,
                                        "by_name": user.name,
                                        "partial": True,
                                    },
                                )

                    if minv.is_ready_to_start():
                        games.pop_multi_invite(invite_id)
                        for pid in minv.active_participants():
                            games.remove_spectator(pid)
                        session = (
                            games.start_durak(minv)
                            if minv.game_type == "durak"
                            else games.start_crocodile(minv)
                        )
                        await broadcast_game_session(session)
                        await broadcast_state()
                    elif len(minv.pending_ids()) == 0 and len(minv.active_participants()) < 2:
                        games.pop_multi_invite(invite_id)
                        host = hub.users.get(minv.host_id)
                        if host:
                            await safe_send(
                                host,
                                {
                                    "type": "game_closed",
                                    "game_id": invite_id,
                                    "game_type": "invite_cancelled",
                                    "reason": "Никто не смог присоединиться к игре.",
                                },
                            )
                    else:
                        lobby_payload = {"type": "game_lobby_update", **minv.to_lobby_payload()}
                        for pid in list(minv.accepted):
                            p = hub.users.get(pid)
                            if p:
                                await safe_send(p, lobby_payload)
                    continue

                inv = games.pop_invite(invite_id)
                if not inv or inv.to_id != user.id:
                    continue
                challenger = hub.users.get(inv.from_id)
                if not challenger or challenger.channel_id != user.channel_id:
                    await safe_send(user, {"type": "error", "message": "Игрок уже покинул частоту."})
                    continue
                if not accepted:
                    await safe_send(
                        challenger,
                        {
                            "type": "game_invite_declined",
                            "invite_id": invite_id,
                            "by_name": user.name,
                        },
                    )
                    continue

                # Clean up any prior spectating for both players
                games.remove_spectator(inv.from_id)
                games.remove_spectator(inv.to_id)

                session = None
                if inv.game_type == "tictactoe":
                    session = games.start_tictactoe(inv)
                elif inv.game_type == "battleship":
                    session = games.start_battleship(inv)
                elif inv.game_type == "chess":
                    session = games.start_chess(inv)
                elif inv.game_type == "checkers":
                    session = games.start_checkers(inv)

                if session:
                    await broadcast_game_session(session)
                    await broadcast_state()

            elif msg_type == "game_ttt_move":
                game_id = str(data.get("game_id", ""))
                try:
                    cell = int(data.get("cell", -1))
                except (TypeError, ValueError):
                    continue
                session, err = games.play_tictactoe_move(game_id, user.id, cell)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_bs_ready":
                game_id = str(data.get("game_id", ""))
                ships_raw = data.get("ships")
                session, err = games.set_battleship_ready(game_id, user.id, ships_raw)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_bs_fire":
                game_id = str(data.get("game_id", ""))
                try:
                    r = int(data.get("r", -1))
                    c = int(data.get("c", -1))
                except (TypeError, ValueError):
                    continue
                session, err = games.fire_battleship(game_id, user.id, r, c)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_chess_move":
                game_id = str(data.get("game_id", ""))
                try:
                    fr = int(data.get("from_r", -1))
                    fc = int(data.get("from_c", -1))
                    tr = int(data.get("to_r", -1))
                    tc = int(data.get("to_c", -1))
                except (TypeError, ValueError):
                    continue
                promo = str(data.get("promotion", "Q")).upper()[:1]
                session, err = games.play_chess_move(game_id, user.id, fr, fc, tr, tc, promo)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_checkers_move":
                game_id = str(data.get("game_id", ""))
                try:
                    fr = int(data.get("from_r", -1))
                    fc = int(data.get("from_c", -1))
                    tr = int(data.get("to_r", -1))
                    tc = int(data.get("to_c", -1))
                except (TypeError, ValueError):
                    continue
                session, err = games.play_checkers_move(game_id, user.id, fr, fc, tr, tc)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_durak_action":
                game_id = str(data.get("game_id", ""))
                action = str(data.get("action", ""))
                session = games.durak_games.get(game_id)
                if not session or user.id not in session.players:
                    continue
                err = None
                if action == "attack":
                    err = session.play_attack(user.id, str(data.get("card_id", "")))
                elif action == "defend":
                    try:
                        pair_idx = int(data.get("pair_idx", -1))
                    except (TypeError, ValueError):
                        continue
                    err = session.play_defend(user.id, str(data.get("card_id", "")), pair_idx)
                elif action == "transfer":
                    err = session.play_transfer(user.id, str(data.get("card_id", "")))
                elif action == "take":
                    err = session.play_take(user.id)
                elif action == "bito":
                    err = session.play_bito(user.id)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_croc_word":
                game_id = str(data.get("game_id", ""))
                word = str(data.get("word", ""))
                session = games.crocodile_games.get(game_id)
                if not session or user.id not in session.players:
                    continue
                err = session.set_word(user.id, word)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_croc_draw":
                game_id = str(data.get("game_id", ""))
                session = games.crocodile_games.get(game_id)
                if not session or user.id != session.drawer_id:
                    continue
                added = session.add_strokes(user.id, data.get("segments"))
                if not added:
                    continue
                draw_msg = {"type": "game_croc_draw", "game_id": game_id, "segments": added}
                for pid in session.players:
                    if pid != user.id:
                        p = hub.users.get(pid)
                        if p:
                            await safe_send(p, draw_msg)
                for sid in list(session.spectators):
                    s = hub.users.get(sid)
                    if s:
                        await safe_send(s, draw_msg)

            elif msg_type == "game_croc_fill":
                game_id = str(data.get("game_id", ""))
                session = games.crocodile_games.get(game_id)
                if not session or user.id != session.drawer_id:
                    continue
                op = session.add_fill(user.id, data.get("x"), data.get("y"), str(data.get("color", "#16223e")))
                if not op:
                    continue
                fill_msg = {"type": "game_croc_fill", "game_id": game_id, **op}
                for pid in session.players:
                    if pid != user.id:
                        p = hub.users.get(pid)
                        if p:
                            await safe_send(p, fill_msg)
                for sid in list(session.spectators):
                    s = hub.users.get(sid)
                    if s:
                        await safe_send(s, fill_msg)

            elif msg_type == "game_croc_clear":
                game_id = str(data.get("game_id", ""))
                session = games.crocodile_games.get(game_id)
                if not session or not session.clear_canvas(user.id):
                    continue
                clr_msg = {"type": "game_croc_clear", "game_id": game_id}
                for pid in session.players:
                    p = hub.users.get(pid)
                    if p:
                        await safe_send(p, clr_msg)
                for sid in list(session.spectators):
                    s = hub.users.get(sid)
                    if s:
                        await safe_send(s, clr_msg)

            elif msg_type == "game_croc_guess":
                game_id = str(data.get("game_id", ""))
                text = str(data.get("text", ""))
                session = games.crocodile_games.get(game_id)
                if not session or user.id not in session.players:
                    continue
                matched, err, entry = session.submit_guess(user.id, text)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                    continue
                if not entry:
                    continue
                if matched:
                    await broadcast_game_session(session)
                else:
                    # Send incremental guess event so drawer's live strokes & other guessers' typing are NEVER interrupted!
                    g_msg = {"type": "game_croc_guess_added", "game_id": game_id, "guess": entry}
                    for pid in session.players:
                        p = hub.users.get(pid)
                        if p:
                            await safe_send(p, g_msg)
                    for sid in list(session.spectators):
                        s = hub.users.get(sid)
                        if s:
                            await safe_send(s, g_msg)

            elif msg_type == "game_croc_next":
                game_id = str(data.get("game_id", ""))
                session = games.crocodile_games.get(game_id)
                if not session or user.id not in session.players:
                    continue
                err = session.next_round(user.id)
                if err:
                    await safe_send(user, {"type": "error", "message": err})
                    continue
                await broadcast_game_session(session)

            elif msg_type == "game_spectate_start":
                game_id = str(data.get("game_id", ""))
                session, err = games.add_spectator(game_id, user.id, user.channel_id)
                if err or not session:
                    if err:
                        await safe_send(user, {"type": "error", "message": err})
                    continue
                await safe_send(user, {"type": "game_spectate_state", **session.to_spectate_payload()})

            elif msg_type == "game_spectate_stop":
                game_id = str(data.get("game_id", "")) or None
                games.remove_spectator(user.id, game_id)

            elif msg_type == "game_close":
                game_id = str(data.get("game_id", ""))
                if game_id.startswith("inv-"):
                    inv = games.pop_invite(game_id)
                    if inv:
                        other_id = inv.to_id if inv.from_id == user.id else inv.from_id
                        other = hub.users.get(other_id)
                        if other:
                            await safe_send(
                                other,
                                {
                                    "type": "game_closed",
                                    "game_id": game_id,
                                    "game_type": "invite_cancelled",
                                    "reason": f"{user.name} отменил(а) приглашение.",
                                },
                            )
                elif game_id.startswith("minv-"):
                    minv = games.get_multi_invite(game_id)
                    if minv:
                        if user.id == minv.host_id:
                            games.pop_multi_invite(game_id)
                            for other_id in minv.all_involved_ids():
                                if other_id != user.id:
                                    other = hub.users.get(other_id)
                                    if other:
                                        await safe_send(
                                            other,
                                            {
                                                "type": "game_closed",
                                                "game_id": game_id,
                                                "game_type": "invite_cancelled",
                                                "reason": f"{user.name} отменил(а) сбор игры.",
                                            },
                                        )
                        elif user.id in minv.invited_ids:
                            minv.accepted.discard(user.id)
                            minv.declined.add(user.id)
                            if minv.is_ready_to_start():
                                games.pop_multi_invite(game_id)
                                session = (
                                    games.start_durak(minv)
                                    if minv.game_type == "durak"
                                    else games.start_crocodile(minv)
                                )
                                await broadcast_game_session(session)
                                await broadcast_state()
                            elif len(minv.pending_ids()) == 0 and len(minv.active_participants()) < 2:
                                games.pop_multi_invite(game_id)
                                host = hub.users.get(minv.host_id)
                                if host:
                                    await safe_send(
                                        host,
                                        {
                                            "type": "game_closed",
                                            "game_id": game_id,
                                            "game_type": "invite_cancelled",
                                            "reason": f"{user.name} вышел(а) из ожидания.",
                                        },
                                    )
                            else:
                                lobby_payload = {"type": "game_lobby_update", **minv.to_lobby_payload()}
                                for pid in list(minv.accepted):
                                    p = hub.users.get(pid)
                                    if p:
                                        await safe_send(p, lobby_payload)
                else:
                    other_ids, gtype, spec_ids = games.close_game(game_id, user.id)
                    if other_ids or gtype:
                        for opp_id in other_ids:
                            opp = hub.users.get(opp_id)
                            if opp:
                                await safe_send(
                                    opp,
                                    {
                                        "type": "game_closed",
                                        "game_id": game_id,
                                        "game_type": gtype,
                                        "reason": f"{user.name} закрыл(а) листок с игрой.",
                                    },
                                )
                        for sid in spec_ids:
                            spec = hub.users.get(sid)
                            if spec:
                                await safe_send(
                                    spec,
                                    {
                                        "type": "game_spectate_closed",
                                        "game_id": game_id,
                                        "game_type": gtype,
                                        "reason": "Игроки завершили партию.",
                                    },
                                )
                        await broadcast_state()

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await notify_user_game_cleanup(user.id, f"{user.name} отключился(ась).")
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


# Serve static frontend & DOOM game assets
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
if DOOM_RESOURCES_DIR.exists():
    app.mount("/doom-assets", StaticFiles(directory=str(DOOM_RESOURCES_DIR)), name="doom_assets")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(
        STATIC_DIR / "index.html",
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    print(f"\n  VoiceHub запущен: http://localhost:{port}")
    print(f"  Код приглашения:  {INVITE_CODE}\n")
    uvicorn.run("server.main:app", host=host, port=port, reload=False)
