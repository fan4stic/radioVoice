from __future__ import annotations

import asyncio
import base64
import json
import os
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Optional

KATANA_VALID_ITEMS = {
    "bg": {"default": 0, "village": 250, "street": 250, "forest": 250, "bridge": 250},
    "fx": {"default": 0, "dark": 250, "sakura": 250, "light": 250, "forest": 250},
    "skin": {"default": 0, "baggy": 250, "cloak": 250, "headless": 250, "crown": 250, "scarf": 250},
}


def default_user_profile(display_name: str = "") -> dict[str, Any]:
    return {
        "display_name": display_name,
        "updated_at": 0,
        "katana": {
            "totalPoints": 0,
            "bestScore": 0,
            "owned": {
                "bg": ["default"],
                "fx": ["default"],
                "skin": ["default"],
            },
            "equipped": {
                "bg": "default",
                "fx": "default",
                "skin": "default",
            },
        },
        "randomizer": {
            "score": 0,
        },
        "doom": {
            "beaten": [],
        },
    }


def _normalize_key(username: str) -> str:
    return " ".join((username or "guest").strip().lower().split())[:28] or "guest"


def _sanitize_profile(raw: Any, display_name: str = "") -> dict[str, Any]:
    base = default_user_profile(display_name)
    if not isinstance(raw, dict):
        return base
    base["display_name"] = str(raw.get("display_name") or display_name)[:28]
    base["updated_at"] = int(raw.get("updated_at") or 0)

    k = raw.get("katana") if isinstance(raw.get("katana"), dict) else {}
    base["katana"]["totalPoints"] = max(0, int(k.get("totalPoints") or 0))
    base["katana"]["bestScore"] = max(0, int(k.get("bestScore") or 0))

    raw_owned = k.get("owned") if isinstance(k.get("owned"), dict) else {}
    raw_eq = k.get("equipped") if isinstance(k.get("equipped"), dict) else {}
    for cat, valid_map in KATANA_VALID_ITEMS.items():
        items = raw_owned.get(cat) if isinstance(raw_owned.get(cat), list) else []
        clean_owned = ["default"]
        for item_id in items:
            sid = str(item_id)
            if sid in valid_map and sid not in clean_owned:
                clean_owned.append(sid)
        base["katana"]["owned"][cat] = clean_owned
        eq = str(raw_eq.get(cat) or "default")
        base["katana"]["equipped"][cat] = eq if eq in clean_owned else "default"

    r = raw.get("randomizer") if isinstance(raw.get("randomizer"), dict) else {}
    base["randomizer"]["score"] = max(0, int(r.get("score") or 0))

    d = raw.get("doom") if isinstance(raw.get("doom"), dict) else {}
    raw_beaten = d.get("beaten") if isinstance(d.get("beaten"), list) else []
    beaten_set = set()
    for lvl in raw_beaten:
        try:
            n = int(lvl)
            if 1 <= n <= 50:
                beaten_set.add(n)
        except (TypeError, ValueError):
            pass
    base["doom"]["beaten"] = sorted(beaten_set)
    return base


class PersistentStorage:
    """Server-side persistent database for game records/cosmetics + chat history,
    with optional GitHub Contents API sync and GitHub Master Kill-Switch (`control.json`).
    """

    def __init__(self, base_dir: Path) -> None:
        self.data_dir = base_dir / "data"
        self.db_file = self.data_dir / "db.json"
        self.lock = threading.Lock()

        # GitHub sync & kill-switch configuration from .env
        self.gh_repo = os.getenv("GITHUB_DB_REPO", "").strip()
        self.gh_token = os.getenv("GITHUB_TOKEN", "").strip()
        self.gh_branch = os.getenv("GITHUB_DB_BRANCH", "main").strip() or "main"
        self.gh_db_path = os.getenv("GITHUB_DB_PATH", "db.json").strip() or "db.json"
        self.gh_control_path = os.getenv("GITHUB_CONTROL_PATH", "control.json").strip() or "control.json"
        self.control_url = os.getenv("CONTROL_JSON_URL", "").strip()
        self.respect_kill_switch = os.getenv("RESPECT_KILL_SWITCH", "true").strip().lower() not in (
            "0",
            "false",
            "no",
            "off",
        )
        self.host_label = os.getenv("HOST_LABEL", "Основной").strip() or "Основной"

        self.db: dict[str, Any] = {
            "version": 1,
            "updated_at": 0,
            "profiles": {},
            "messages": [],
        }
        self._remote_sha: Optional[str] = None
        self._dirty = False
        self._sync_task: Optional[asyncio.Task[Any]] = None

        self._load_local()

    @property
    def github_enabled(self) -> bool:
        return bool(self.gh_repo and self.gh_token)

    # ---------------- Local Disk I/O ----------------
    def _load_local(self) -> None:
        if not self.db_file.exists():
            return
        try:
            raw = json.loads(self.db_file.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                profiles_raw = raw.get("profiles") if isinstance(raw.get("profiles"), dict) else {}
                clean_profiles = {
                    _normalize_key(k): _sanitize_profile(v, str(v.get("display_name") or k) if isinstance(v, dict) else k)
                    for k, v in profiles_raw.items()
                }
                msgs = raw.get("messages") if isinstance(raw.get("messages"), list) else []
                self.db = {
                    "version": 1,
                    "updated_at": int(raw.get("updated_at") or 0),
                    "profiles": clean_profiles,
                    "messages": msgs[-100:],
                }
        except Exception as exc:
            print(f"[Storage] Не удалось прочитать локальный db.json: {exc}")

    def _save_local_locked(self) -> None:
        try:
            self.data_dir.mkdir(parents=True, exist_ok=True)
            tmp = self.db_file.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(self.db, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.db_file)
        except Exception as exc:
            print(f"[Storage] Ошибка записи db.json: {exc}")

    def _mark_dirty_locked(self) -> None:
        self.db["updated_at"] = int(time.time())
        self._dirty = True
        self._save_local_locked()

    # ---------------- GitHub REST API Helpers ----------------
    def _gh_request(self, method: str, url: str, payload: Optional[dict[str, Any]] = None) -> tuple[int, Any]:
        headers = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "RadioVoice-Server/1.0",
        }
        if self.gh_token:
            headers["Authorization"] = f"Bearer {self.gh_token}"
        body = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            try:
                err_body = e.read().decode("utf-8")
            except Exception:
                err_body = ""
            return e.code, err_body
        except Exception as exc:
            return 0, str(exc)

    def _fetch_github_json_file(self, path: str) -> tuple[Optional[dict[str, Any]], Optional[str], int]:
        if not self.github_enabled:
            return None, None, 0
        url = f"https://api.github.com/repos/{self.gh_repo}/contents/{path}?ref={self.gh_branch}"
        status, data = self._gh_request("GET", url)
        if status == 200 and isinstance(data, dict) and data.get("content"):
            try:
                decoded = base64.b64decode(data["content"]).decode("utf-8")
                return json.loads(decoded), str(data.get("sha") or ""), 200
            except Exception:
                return None, str(data.get("sha") or ""), 200
        return None, None, status

    def _merge_remote_db_locked(self, remote: dict[str, Any]) -> None:
        if not isinstance(remote, dict):
            return
        remote_profiles = remote.get("profiles") if isinstance(remote.get("profiles"), dict) else {}
        for k, rv in remote_profiles.items():
            key = _normalize_key(k)
            rprof = _sanitize_profile(rv, str(rv.get("display_name") or k) if isinstance(rv, dict) else k)
            if key not in self.db["profiles"]:
                self.db["profiles"][key] = rprof
            else:
                lprof = self.db["profiles"][key]
                # Take newer timestamp's totalPoints/equipped, while unioning achievements & high scores
                if rprof["updated_at"] >= lprof["updated_at"]:
                    lprof["katana"]["totalPoints"] = rprof["katana"]["totalPoints"]
                    lprof["katana"]["equipped"] = dict(rprof["katana"]["equipped"])
                    lprof["updated_at"] = rprof["updated_at"]
                    if rprof["display_name"]:
                        lprof["display_name"] = rprof["display_name"]
                lprof["katana"]["bestScore"] = max(lprof["katana"]["bestScore"], rprof["katana"]["bestScore"])
                for cat in ("bg", "fx", "skin"):
                    merged_owned = list(dict.fromkeys(["default", *lprof["katana"]["owned"][cat], *rprof["katana"]["owned"][cat]]))
                    lprof["katana"]["owned"][cat] = merged_owned
                lprof["randomizer"]["score"] = max(lprof["randomizer"]["score"], rprof["randomizer"]["score"])
                lprof["doom"]["beaten"] = sorted(set(lprof["doom"]["beaten"]) | set(rprof["doom"]["beaten"]))

        # Merge text messages by timestamp & id if remote is newer or local is empty
        remote_msgs = remote.get("messages") if isinstance(remote.get("messages"), list) else []
        if remote_msgs:
            by_id: dict[str, dict[str, Any]] = {}
            for m in self.db.get("messages", []):
                if isinstance(m, dict) and m.get("id"):
                    by_id[str(m["id"])] = m
            for m in remote_msgs:
                if isinstance(m, dict) and m.get("id"):
                    by_id[str(m["id"])] = m
            merged_msgs = sorted(by_id.values(), key=lambda x: int(x.get("timestamp_ms") or 0))
            self.db["messages"] = merged_msgs[-100:]

    def pull_from_github(self) -> bool:
        if not self.github_enabled:
            return False
        remote, sha, status = self._fetch_github_json_file(self.gh_db_path)
        if status == 200 and remote is not None:
            with self.lock:
                self._remote_sha = sha
                self._merge_remote_db_locked(remote)
                self._save_local_locked()
            print(f"[GitHub Sync] База загружена из {self.gh_repo}/{self.gh_db_path} ({len(self.db['profiles'])} профилей).")
            return True
        if status == 404:
            print(f"[GitHub Sync] Файл {self.gh_db_path} ещё не создан в {self.gh_repo} — будет создан при первом сохранении.")
            return True
        print(f"[GitHub Sync] Не удалось загрузить базу (HTTP {status}). Работаем с локальной копией.")
        return False

    def push_to_github(self) -> bool:
        if not self.github_enabled:
            return False
        with self.lock:
            if not self._dirty:
                return True
            content_str = json.dumps(self.db, ensure_ascii=False, indent=2)
            sha = self._remote_sha

        url = f"https://api.github.com/repos/{self.gh_repo}/contents/{self.gh_db_path}"
        encoded = base64.b64encode(content_str.encode("utf-8")).decode("ascii")
        payload: dict[str, Any] = {
            "message": f"Sync db.json ({self.host_label})",
            "content": encoded,
            "branch": self.gh_branch,
        }
        if sha:
            payload["sha"] = sha

        status, resp = self._gh_request("PUT", url, payload)
        if status in (200, 201) and isinstance(resp, dict):
            new_sha = resp.get("content", {}).get("sha")
            with self.lock:
                if new_sha:
                    self._remote_sha = str(new_sha)
                self._dirty = False
            return True

        if status == 409:
            # Conflict: pull latest SHA, merge, retry once
            self.pull_from_github()
            with self.lock:
                self._dirty = True
                content_str = json.dumps(self.db, ensure_ascii=False, indent=2)
                sha = self._remote_sha
            payload["content"] = base64.b64encode(content_str.encode("utf-8")).decode("ascii")
            if sha:
                payload["sha"] = sha
            status2, resp2 = self._gh_request("PUT", url, payload)
            if status2 in (200, 201) and isinstance(resp2, dict):
                new_sha = resp2.get("content", {}).get("sha")
                with self.lock:
                    if new_sha:
                        self._remote_sha = str(new_sha)
                    self._dirty = False
                return True

        print(f"[GitHub Sync] Ошибка сохранения базы (HTTP {status}): {str(resp)[:160]}")
        return False

    # ---------------- Master Kill-Switch (`control.json`) ----------------
    def check_kill_switch(self) -> tuple[bool, str]:
        """Returns (enabled, message). Fails open on transient network errors."""
        if not self.respect_kill_switch:
            return True, ""

        data: Optional[dict[str, Any]] = None
        if self.control_url:
            status, parsed = self._gh_request("GET", self.control_url)
            if status == 200 and isinstance(parsed, dict):
                data = parsed
        elif self.github_enabled:
            parsed, _, status = self._fetch_github_json_file(self.gh_control_path)
            if status == 200 and isinstance(parsed, dict):
                data = parsed

        if not data:
            return True, ""

        enabled = bool(data.get("enabled", True))
        msg = str(data.get("message") or "Сервер временно выключен владельцем на обновление.").strip()
        return enabled, msg

    # ---------------- Public Profile & Chat Persistence API ----------------
    def get_persisted_messages(self) -> list[dict[str, Any]]:
        with self.lock:
            return list(self.db.get("messages", []))

    def record_chat_message(self, msg_dict: dict[str, Any]) -> None:
        # Persist text messages (images are ephemeral in RAM; skip image-only entries)
        if msg_dict.get("image_url") and not msg_dict.get("text"):
            return
        clean_copy = dict(msg_dict)
        clean_copy["image_url"] = None
        with self.lock:
            msgs = self.db.setdefault("messages", [])
            msgs.append(clean_copy)
            if len(msgs) > 100:
                self.db["messages"] = msgs[-100:]
            self._mark_dirty_locked()

    def get_profile(self, username: str) -> dict[str, Any]:
        key = _normalize_key(username)
        with self.lock:
            prof = self.db["profiles"].get(key)
            if not prof:
                prof = default_user_profile(username)
                self.db["profiles"][key] = prof
            return json.loads(json.dumps(prof))

    def sync_client_migration(self, username: str, local_data: Any) -> dict[str, Any]:
        """One-time safe merge of existing browser localStorage records into server DB."""
        key = _normalize_key(username)
        local = _sanitize_profile(local_data, username)
        with self.lock:
            existing = self.db["profiles"].get(key)
            changed = False
            if not existing or existing.get("updated_at", 0) == 0:
                # Brand new on server: adopt local data directly!
                local["display_name"] = username[:28]
                local["updated_at"] = int(time.time())
                self.db["profiles"][key] = local
                changed = True
            else:
                # Already exists on server: safely union achievements/high-scores without overwriting spent balance
                if local["katana"]["bestScore"] > existing["katana"]["bestScore"]:
                    existing["katana"]["bestScore"] = local["katana"]["bestScore"]
                    changed = True
                for cat in ("bg", "fx", "skin"):
                    for item_id in local["katana"]["owned"][cat]:
                        if item_id not in existing["katana"]["owned"][cat]:
                            existing["katana"]["owned"][cat].append(item_id)
                            changed = True
                if local["randomizer"]["score"] > existing["randomizer"]["score"]:
                    existing["randomizer"]["score"] = local["randomizer"]["score"]
                    changed = True
                before_doom = set(existing["doom"]["beaten"])
                after_doom = before_doom | set(local["doom"]["beaten"])
                if after_doom != before_doom:
                    existing["doom"]["beaten"] = sorted(after_doom)
                    changed = True
                if existing["katana"]["totalPoints"] == 0 and local["katana"]["totalPoints"] > 0:
                    existing["katana"]["totalPoints"] = local["katana"]["totalPoints"]
                    changed = True
                if changed:
                    existing["updated_at"] = int(time.time())
                    existing["display_name"] = username[:28]

            if changed:
                self._mark_dirty_locked()
            return json.loads(json.dumps(self.db["profiles"][key]))

    def katana_earn(self, username: str, delta: int, run_score: int) -> dict[str, Any]:
        key = _normalize_key(username)
        safe_delta = max(0, min(20, int(delta)))
        safe_run = max(0, int(run_score))
        with self.lock:
            prof = self.db["profiles"].setdefault(key, default_user_profile(username))
            prof["display_name"] = username[:28]
            prof["katana"]["totalPoints"] += safe_delta
            if safe_run > prof["katana"]["bestScore"]:
                prof["katana"]["bestScore"] = safe_run
            prof["updated_at"] = int(time.time())
            self._mark_dirty_locked()
            return json.loads(json.dumps(prof))

    def katana_buy(self, username: str, cat: str, item_id: str) -> tuple[Optional[dict[str, Any]], Optional[str]]:
        if cat not in KATANA_VALID_ITEMS or item_id not in KATANA_VALID_ITEMS[cat]:
            return None, "Неизвестный предмет магазина."
        price = KATANA_VALID_ITEMS[cat][item_id]
        key = _normalize_key(username)
        with self.lock:
            prof = self.db["profiles"].setdefault(key, default_user_profile(username))
            prof["display_name"] = username[:28]
            owned = prof["katana"]["owned"][cat]
            if item_id in owned:
                prof["katana"]["equipped"][cat] = item_id
                prof["updated_at"] = int(time.time())
                self._mark_dirty_locked()
                return json.loads(json.dumps(prof)), None
            if prof["katana"]["totalPoints"] < price:
                return None, "Недостаточно очков для покупки."
            prof["katana"]["totalPoints"] -= price
            owned.append(item_id)
            prof["katana"]["equipped"][cat] = item_id
            prof["updated_at"] = int(time.time())
            self._mark_dirty_locked()
            return json.loads(json.dumps(prof)), None

    def katana_equip(self, username: str, cat: str, item_id: str) -> tuple[Optional[dict[str, Any]], Optional[str]]:
        if cat not in KATANA_VALID_ITEMS or item_id not in KATANA_VALID_ITEMS[cat]:
            return None, "Неизвестный предмет."
        key = _normalize_key(username)
        with self.lock:
            prof = self.db["profiles"].setdefault(key, default_user_profile(username))
            if item_id not in prof["katana"]["owned"][cat]:
                return None, "Этот предмет ещё не куплен."
            prof["katana"]["equipped"][cat] = item_id
            prof["updated_at"] = int(time.time())
            self._mark_dirty_locked()
            return json.loads(json.dumps(prof)), None

    def randomizer_win(self, username: str) -> dict[str, Any]:
        key = _normalize_key(username)
        with self.lock:
            prof = self.db["profiles"].setdefault(key, default_user_profile(username))
            prof["display_name"] = username[:28]
            prof["randomizer"]["score"] += 1
            prof["updated_at"] = int(time.time())
            self._mark_dirty_locked()
            return json.loads(json.dumps(prof))

    def doom_mark_beaten(self, username: str, level_id: int) -> dict[str, Any]:
        key = _normalize_key(username)
        lvl = int(level_id)
        with self.lock:
            prof = self.db["profiles"].setdefault(key, default_user_profile(username))
            prof["display_name"] = username[:28]
            if 1 <= lvl <= 50 and lvl not in prof["doom"]["beaten"]:
                prof["doom"]["beaten"].append(lvl)
                prof["doom"]["beaten"].sort()
                prof["updated_at"] = int(time.time())
                self._mark_dirty_locked()
            return json.loads(json.dumps(prof))
