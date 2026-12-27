from __future__ import annotations

import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Optional

from fastapi import WebSocket

AVATAR_COLORS = [
    "#5865F2",  # Indigo
    "#23A55A",  # Emerald
    "#F0B232",  # Amber
    "#EB459E",  # Rose
    "#00A8FC",  # Sky
    "#9B59B6",  # Amethyst
    "#E67E22",  # Tangerine
    "#1ABC9C",  # Teal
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

    def to_public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "color": self.color,
            "channel_id": self.channel_id,
            "muted": self.muted,
            "speaking": self.speaking,
        }


@dataclass
class Channel:
    id: str
    name: str
    is_default: bool = False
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

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "user_name": self.user_name,
            "user_color": self.user_color,
            "text": self.text,
            "timestamp_ms": self.timestamp_ms,
            "system": self.system,
        }


class HubState:
    """In-memory state manager for voice channels, connected users, and chat."""

    def __init__(self) -> None:
        self.users: dict[str, User] = {}
        self.channels: dict[str, Channel] = {}
        self.messages: deque[ChatMessage] = deque(maxlen=150)
        self._color_cursor = 0

        # Create default voice channels
        for ch_id, ch_name in [
            ("general", "Общая"),
            ("gaming", "Игровая"),
            ("chill", "Чилл-зона"),
        ]:
            self.channels[ch_id] = Channel(id=ch_id, name=ch_name, is_default=True)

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
        prev_channel = user.channel_id
        if prev_channel and prev_channel in self.channels:
            ch = self.channels[prev_channel]
            if user_id in ch.member_ids:
                ch.member_ids.remove(user_id)
        return user, prev_channel

    def create_channel(self, name: str, created_by: str) -> tuple[Optional[Channel], Optional[str]]:
        clean = " ".join(name.strip().split())
        if not clean:
            return None, "Введите название канала."
        if len(clean) > 36:
            return None, "Название канала не должно превышать 36 символов."
        if len(self.channels) >= 25:
            return None, "Достигнут лимит голосовых каналов (25)."
        for existing in self.channels.values():
            if existing.name.lower() == clean.lower():
                return None, "Канал с таким названием уже существует."

        ch_id = f"ch-{uuid.uuid4().hex[:8]}"
        channel = Channel(id=ch_id, name=clean, is_default=False, created_by=created_by)
        self.channels[ch_id] = channel
        return channel, None

    def delete_channel(self, channel_id: str) -> tuple[bool, Optional[str]]:
        channel = self.channels.get(channel_id)
        if not channel:
            return False, "Канал не найден."
        if channel.is_default:
            return False, "Стандартный канал нельзя удалить."
        if channel.member_ids:
            return False, "Нельзя удалить канал, пока в нём есть участники."
        del self.channels[channel_id]
        return True, None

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
        return prev_channel_id

    def get_channel_members(self, channel_id: str) -> list[User]:
        ch = self.channels.get(channel_id)
        if not ch:
            return []
        return [self.users[uid] for uid in ch.member_ids if uid in self.users]

    def add_chat_message(self, user: User, text: str) -> Optional[ChatMessage]:
        clean = text.strip()
        if not clean:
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
