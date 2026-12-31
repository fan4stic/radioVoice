from __future__ import annotations

import time
import uuid
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from typing import Any, Optional

from fastapi import WebSocket

AVATAR_COLORS = [
    "#7D3F3F",  # Faded burgundy ink
    "#3E634D",  # Muted forest ink
    "#3F5674",  # Dusty indigo ink
    "#825E33",  # Warm ochre-sepia ink
    "#684B6E",  # Faded plum ink
    "#3C666B",  # Vintage slate-teal ink
    "#8A523B",  # Muted rust ink
    "#5B653B",  # Dusty olive ink
]


@dataclass
class User:
    id: str
    name: str
    color: str
    websocket: WebSocket
    channel_id: Optional[str] = None
    muted: bool = False
    speaking: bool = False
    relay_peers: set[str] = field(default_factory=set)
    screen_sharing: bool = False
    screen_meta: Optional[dict[str, Any]] = None
    screen_viewers: set[str] = field(default_factory=set)

    def to_public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "color": self.color,
            "channel_id": self.channel_id,
            "muted": self.muted,
            "speaking": self.speaking,
            "screen_sharing": self.screen_sharing,
            "screen_meta": self.screen_meta,
        }


@dataclass
class Channel:
    id: str
    name: str
    frequency: str = "88.5"
    is_default: bool = True
    created_by: Optional[str] = None
    member_ids: list[str] = field(default_factory=list)


@dataclass
class ChatMessage:
    id: str
    user_id: Optional[str]
    user_name: str
    user_color: str
    text: str
    timestamp_ms: int
    system: bool = False
    image_url: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "user_name": self.user_name,
            "user_color": self.user_color,
            "text": self.text,
            "timestamp_ms": self.timestamp_ms,
            "system": self.system,
            "image_url": self.image_url,
        }


class HubState:
    """In-memory state manager for voice channels, connected users, and chat."""

    def __init__(self) -> None:
        self.users: dict[str, User] = {}
        self.channels: dict[str, Channel] = {}
        self.messages: deque[ChatMessage] = deque(maxlen=150)
        self.images: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
        self._color_cursor = 0

        # Fixed 4 radio frequencies
        for ch_id, freq, ch_name in [
            ("freq-01", "88.5", "Частота 01"),
            ("freq-02", "94.2", "Частота 02"),
            ("freq-03", "101.6", "Частота 03"),
            ("freq-04", "107.8", "Частота 04"),
        ]:
            self.channels[ch_id] = Channel(
                id=ch_id,
                name=ch_name,
                frequency=freq,
                is_default=True,
            )

    def _next_color(self) -> str:
        color = AVATAR_COLORS[self._color_cursor % len(AVATAR_COLORS)]
        self._color_cursor += 1
        return color

    def add_user(self, name: str, websocket: WebSocket) -> User:
        user_id = uuid.uuid4().hex[:10]
        user = User(
            id=user_id,
            name=name,
            color=self._next_color(),
            websocket=websocket,
        )
        self.users[user_id] = user
        return user

    def remove_user(self, user_id: str) -> tuple[Optional[User], Optional[str]]:
        user = self.users.pop(user_id, None)
        if not user:
            return None, None
        for other in self.users.values():
            other.relay_peers.discard(user_id)
            other.screen_viewers.discard(user_id)
        user.screen_sharing = False
        user.screen_meta = None
        user.screen_viewers.clear()
        prev_channel = user.channel_id
        if prev_channel and prev_channel in self.channels:
            ch = self.channels[prev_channel]
            if user_id in ch.member_ids:
                ch.member_ids.remove(user_id)
        return user, prev_channel

    def create_channel(self, name: str, created_by: str) -> tuple[Optional[Channel], Optional[str]]:
        return None, "Доступны только 4 фиксированные частоты."

    def delete_channel(self, channel_id: str) -> tuple[bool, Optional[str]]:
        return False, "Фиксированные частоты нельзя удалять."

    def join_channel(
        self, user_id: str, channel_id: str
    ) -> tuple[Optional[str], list[User], Optional[str]]:
        """Move user into channel_id.

        Returns (previous_channel_id, existing_members_in_new_channel, error_message).
        """
        user = self.users.get(user_id)
        channel = self.channels.get(channel_id)
        if not user or not channel:
            return None, [], "Канал не найден."

        prev_channel_id = user.channel_id
        if prev_channel_id == channel_id:
            return None, [], None

        if prev_channel_id and prev_channel_id in self.channels:
            prev_ch = self.channels[prev_channel_id]
            if user_id in prev_ch.member_ids:
                prev_ch.member_ids.remove(user_id)

        for other_id in list(user.relay_peers):
            other = self.users.get(other_id)
            if other:
                other.relay_peers.discard(user_id)
        user.relay_peers.clear()
        for other in self.users.values():
            other.screen_viewers.discard(user_id)
        user.screen_sharing = False
        user.screen_meta = None
        user.screen_viewers.clear()

        existing_members = [
            self.users[uid] for uid in channel.member_ids if uid in self.users
        ]
        channel.member_ids.append(user_id)
        user.channel_id = channel_id
        user.speaking = False
        return prev_channel_id, existing_members, None

    def leave_channel(self, user_id: str) -> Optional[str]:
        user = self.users.get(user_id)
        if not user or not user.channel_id:
            return None
        prev_channel_id = user.channel_id
        ch = self.channels.get(prev_channel_id)
        if ch and user_id in ch.member_ids:
            ch.member_ids.remove(user_id)
        user.channel_id = None
        user.speaking = False
        for other_id in list(user.relay_peers):
            other = self.users.get(other_id)
            if other:
                other.relay_peers.discard(user_id)
        user.relay_peers.clear()
        for other in self.users.values():
            other.screen_viewers.discard(user_id)
        user.screen_sharing = False
        user.screen_meta = None
        user.screen_viewers.clear()
        return prev_channel_id

    def get_channel_members(self, channel_id: str) -> list[User]:
        ch = self.channels.get(channel_id)
        if not ch:
            return []
        return [self.users[uid] for uid in ch.member_ids if uid in self.users]

    def store_image(self, content_type: str, data: bytes) -> str:
        img_id = uuid.uuid4().hex[:12]
        self.images[img_id] = (content_type, data)
        while len(self.images) > 60:
            self.images.popitem(last=False)
        return img_id

    def get_image(self, img_id: str) -> Optional[tuple[str, bytes]]:
        return self.images.get(img_id)

    def add_chat_message(
        self, user: User, text: str, image_url: Optional[str] = None
    ) -> Optional[ChatMessage]:
        clean = text.strip()
        clean_img = image_url.strip() if isinstance(image_url, str) and image_url.strip() else None
        if clean_img and not clean_img.startswith("/api/image/"):
            clean_img = None
        if not clean and not clean_img:
            return None
        if len(clean) > 1000:
            clean = clean[:1000]
        msg = ChatMessage(
            id=uuid.uuid4().hex[:10],
            user_id=user.id,
            user_name=user.name,
            user_color=user.color,
            text=clean,
            timestamp_ms=int(time.time() * 1000),
            system=False,
            image_url=clean_img,
        )
        self.messages.append(msg)
        return msg

    def add_system_message(self, text: str) -> ChatMessage:
        msg = ChatMessage(
            id=uuid.uuid4().hex[:10],
            user_id=None,
            user_name="Система",
            user_color="#8E9297",
            text=text,
            timestamp_ms=int(time.time() * 1000),
            system=True,
        )
        self.messages.append(msg)
        return msg

    def snapshot(self) -> dict[str, Any]:
        channels_payload = []
        for ch in self.channels.values():
            members = [
                self.users[uid].to_public()
                for uid in ch.member_ids
                if uid in self.users
            ]
            channels_payload.append(
                {
                    "id": ch.id,
                    "name": ch.name,
                    "frequency": ch.frequency,
                    "is_default": ch.is_default,
                    "created_by": ch.created_by,
                    "members": members,
                }
            )
        online_users = [u.to_public() for u in self.users.values()]
        return {
            "channels": channels_payload,
            "online_users": online_users,
        }

    def messages_snapshot(self) -> list[dict[str, Any]]:
        return [m.to_dict() for m in self.messages]

    def load_persisted_messages(self, raw_messages: list[dict[str, Any]]) -> None:
        self.messages.clear()
        for m in raw_messages[-100:]:
            if not isinstance(m, dict):
                continue
            self.messages.append(
                ChatMessage(
                    id=str(m.get("id") or uuid.uuid4().hex[:10]),
                    user_id=m.get("user_id"),
                    user_name=str(m.get("user_name") or "Система"),
                    user_color=str(m.get("user_color") or "#8E9297"),
                    text=str(m.get("text") or ""),
                    timestamp_ms=int(m.get("timestamp_ms") or int(time.time() * 1000)),
                    system=bool(m.get("system", False)),
                    image_url=None,
                )
            )
