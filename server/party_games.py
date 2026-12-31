from __future__ import annotations

import math
import random
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Optional

DURAK_SUITS = ["S", "C", "H", "D"]
DURAK_RANKS = [6, 7, 8, 9, 10, 11, 12, 13, 14]  # 11=J, 12=Q, 13=K, 14=A
DURAK_RANK_LABEL = {6: "6", 7: "7", 8: "8", 9: "9", 10: "10", 11: "В", 12: "Д", 13: "К", 14: "Т"}

CROCODILE_SUGGESTIONS = [
    "ёжик", "самолёт", "маяк", "пингвин", "гитара", "кактус", "вертолёт",
    "черепаха", "компас", "зонтик", "паровоз", "медведь", "костёр", "замок",
    "динозавр", "мороженое", "подлодка", "телескоп", "сова", "корона",
    "ракета", "самовар", "якорь", "дракон", "велосипед", "аквариум", "фонарь",
    "будильник", "снеговик", "осьминог", "парусник", "карусель", "медуза",
    "рюкзак", "песочные часы", "барабан", "крокодил", "воздушный шар",
]


def _normalize_word(raw: str, soft_j: bool = False) -> str:
    s = raw.strip().lower().replace("ё", "е")
    if soft_j:
        s = s.replace("й", "и")
    s = re.sub(r"[^a-zа-я0-9\s]", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def is_crocodile_match(guess: str, secret: str) -> bool:
    """Fuzzy Russian word match: tolerates е/ё, й/и, case, punctuation, and minor typos."""
    g_norm = _normalize_word(guess, soft_j=False)
    s_norm = _normalize_word(secret, soft_j=False)
    if not g_norm or not s_norm:
        return False
    if g_norm == s_norm:
        return True

    g_soft = _normalize_word(guess, soft_j=True)
    s_soft = _normalize_word(secret, soft_j=True)
    if g_soft == s_soft:
        return True

    dist = _levenshtein(g_soft, s_soft)
    n = len(s_soft)
    if n <= 3:
        return dist == 0
    if n <= 6:
        return dist <= 1
    return dist <= 2


# =========================================================
# MULTI-PLAYER GAME INVITE LOBBY (for Durak & Crocodile)
# =========================================================
@dataclass
class MultiGameInvite:
    id: str
    game_type: str  # "durak" | "crocodile"
    channel_id: str
    host_id: str
    names: dict[str, str]
    invited_ids: list[str]
    accepted: set[str] = field(default_factory=set)
    declined: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        self.accepted.add(self.host_id)

    def pending_ids(self) -> list[str]:
        return [uid for uid in self.invited_ids if uid not in self.accepted and uid not in self.declined]

    def active_participants(self) -> list[str]:
        out = [self.host_id]
        for uid in self.invited_ids:
            if uid in self.accepted and uid not in out:
                out.append(uid)
        return out

    def is_ready_to_start(self) -> bool:
        return len(self.pending_ids()) == 0 and len(self.active_participants()) >= 2

    def all_involved_ids(self) -> list[str]:
        out = [self.host_id]
        for uid in self.invited_ids:
            if uid not in self.declined and uid not in out:
                out.append(uid)
        return out

    def to_lobby_payload(self) -> dict[str, Any]:
        members = [
            {
                "id": self.host_id,
                "name": self.names.get(self.host_id, "Организатор"),
                "status": "host",
            }
        ]
        for uid in self.invited_ids:
            if uid in self.declined:
                continue
            members.append(
                {
                    "id": uid,
                    "name": self.names.get(uid, "Игрок"),
                    "status": "accepted" if uid in self.accepted else "pending",
                }
            )
        return {
            "invite_id": self.id,
            "game_type": self.game_type,
            "host_id": self.host_id,
            "host_name": self.names.get(self.host_id, "Организатор"),
            "members": members,
        }


# =========================================================
# DURAK ENGINE (Подкидной + Переводной разом, 36 карт 6..A, без джокеров)
# =========================================================
def _make_durak_deck() -> list[dict[str, Any]]:
    deck = [
        {"id": f"{rank}{suit}", "rank": rank, "suit": suit}
        for suit in DURAK_SUITS
        for rank in DURAK_RANKS
    ]
    random.shuffle(deck)
    return deck


def _durak_can_beat(def_card: dict[str, Any], atk_card: dict[str, Any], trump_suit: str) -> bool:
    if def_card["suit"] == atk_card["suit"]:
        return def_card["rank"] > atk_card["rank"]
    return def_card["suit"] == trump_suit and atk_card["suit"] != trump_suit


@dataclass
class DurakSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    deck: list[dict[str, Any]] = field(default_factory=_make_durak_deck)
    trump_suit: str = ""
    trump_card: Optional[dict[str, Any]] = None
    hands: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    out_order: list[str] = field(default_factory=list)
    table: list[dict[str, Any]] = field(default_factory=list)
    attacker_id: str = ""
    defender_id: str = ""
    defender_initial_cards: int = 6
    passed_bito: set[str] = field(default_factory=set)
    discard_count: int = 0
    last_event: str = ""
    finished: bool = False
    fool_id: Optional[str] = None
    is_draw: bool = False
    spectators: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        if not self.trump_suit:
            self.trump_card = dict(self.deck[0])
            self.trump_suit = self.trump_card["suit"]
            for pid in self.players:
                self.hands[pid] = []
                for _ in range(6):
                    if self.deck:
                        self.hands[pid].append(self.deck.pop())
                self._sort_hand(pid)

            # First attacker: lowest trump in hand
            best_pid = None
            best_rank = 99
            for pid in self.players:
                for c in self.hands[pid]:
                    if c["suit"] == self.trump_suit and c["rank"] < best_rank:
                        best_rank = c["rank"]
                        best_pid = pid
            self.attacker_id = best_pid or random.choice(self.players)
            self.defender_id = self._next_active_after(self.attacker_id)
            self.defender_initial_cards = len(self.hands[self.defender_id])
            self.last_event = f"Ход: {self.names.get(self.attacker_id, 'Игрок')}"

    def _sort_hand(self, pid: str) -> None:
        suit_order = {s: i for i, s in enumerate(DURAK_SUITS)}
        self.hands[pid].sort(
            key=lambda c: (1 if c["suit"] == self.trump_suit else 0, suit_order.get(c["suit"], 0), c["rank"])
        )

    def active_players(self) -> list[str]:
        return [pid for pid in self.players if pid not in self.out_order]

    def _next_active_after(self, pid: str) -> str:
        active = self.active_players()
        if not active:
            return pid
        if pid in active:
            idx = active.index(pid)
            return active[(idx + 1) % len(active)]
        # Find next active clockwise from original seating order
        n = len(self.players)
        start = self.players.index(pid) if pid in self.players else 0
        for step in range(1, n + 1):
            cand = self.players[(start + step) % n]
            if cand in active:
                return cand
        return active[0]

    def _table_ranks(self) -> set[int]:
        ranks: set[int] = set()
        for pair in self.table:
            ranks.add(pair["attack"]["rank"])
            if pair["defense"]:
                ranks.add(pair["defense"]["rank"])
        return ranks

    def _unbeaten_count(self) -> int:
        return sum(1 for p in self.table if p["defense"] is None)

    def _bout_limit(self) -> int:
        return min(6, max(1, self.defender_initial_cards))

    def _can_transfer_card(self, user_id: str, card: dict[str, Any]) -> bool:
        if self.finished or user_id != self.defender_id:
            return False
        if not self.table:
            return False
        if any(p["defense"] is not None for p in self.table):
            return False
        if len(self.table) >= 6:
            return False
        atk_ranks = {p["attack"]["rank"] for p in self.table}
        if card["rank"] not in atk_ranks:
            return False
        nxt = self._next_active_after(self.defender_id)
        if nxt == self.defender_id:
            return False
        return len(self.hands[nxt]) >= len(self.table) + 1

    def _can_attack_card(self, user_id: str, card: dict[str, Any]) -> bool:
        if self.finished or user_id in self.out_order or user_id == self.defender_id:
            return False
        if not self.table:
            return user_id == self.attacker_id
        if len(self.table) >= self._bout_limit():
            return False
        if self._unbeaten_count() >= len(self.hands[self.defender_id]):
            return False
        return card["rank"] in self._table_ranks()

    def _refill_hands(self, order_start_id: str, defender_id: str) -> None:
        active = self.active_players()
        if not active:
            return
        # Classic order: attacker first, then clockwise active non-defenders, defender last
        order: list[str] = []
        n = len(self.players)
        start = self.players.index(order_start_id) if order_start_id in self.players else 0
        for step in range(n):
            cand = self.players[(start + step) % n]
            if cand in active and cand != defender_id:
                order.append(cand)
        if defender_id in active:
            order.append(defender_id)

        for pid in order:
            while len(self.hands[pid]) < 6 and self.deck:
                self.hands[pid].append(self.deck.pop())
            self._sort_hand(pid)

    def _update_winners_and_check_end(self) -> None:
        if self.deck:
            return
        for pid in self.players:
            if pid not in self.out_order and len(self.hands[pid]) == 0:
                self.out_order.append(pid)

        rem = self.active_players()
        if len(rem) <= 1:
            self.finished = True
            if len(rem) == 1:
                self.fool_id = rem[0]
                self.last_event = f"Дурак: {self.names.get(self.fool_id, 'Игрок')}!"
            else:
                self.is_draw = True
                self.last_event = "Ничья — все вышли одновременно!"

    def _finish_bout_bito(self) -> None:
        old_attacker = self.attacker_id
        old_defender = self.defender_id
        self.discard_count += sum(2 if p["defense"] else 1 for p in self.table)
        self.table = []
        self.passed_bito.clear()
        self._refill_hands(old_attacker, old_defender)
        self._update_winners_and_check_end()
        if self.finished:
            return
        # Defender becomes next attacker (or next active clockwise if defender went out)
        self.attacker_id = (
            old_defender if old_defender not in self.out_order else self._next_active_after(old_defender)
        )
        self.defender_id = self._next_active_after(self.attacker_id)
        self.defender_initial_cards = len(self.hands[self.defender_id])
        self.last_event = f"Бито! Теперь ходит {self.names.get(self.attacker_id, 'Игрок')}"

    def _check_auto_bito(self) -> None:
        if self.finished or not self.table:
            return
        if self._unbeaten_count() > 0:
            return
        # Auto-bito if defender has 0 cards left OR table hit bout limit OR all non-defenders passed
        non_defenders = [p for p in self.active_players() if p != self.defender_id]
        if (
            len(self.hands[self.defender_id]) == 0
            or len(self.table) >= self._bout_limit()
            or (non_defenders and all(p in self.passed_bito for p in non_defenders))
        ):
            self._finish_bout_bito()

    def play_attack(self, user_id: str, card_id: str) -> Optional[str]:
        if self.finished:
            return "Партия уже завершена."
        hand = self.hands.get(user_id, [])
        card = next((c for c in hand if c["id"] == card_id), None)
        if not card:
            return "Карта не найдена."
        if not self._can_attack_card(user_id, card):
            return "Эту карту сейчас нельзя подкинуть."
        hand.remove(card)
        self.table.append({"attack": card, "defense": None})
        self.passed_bito.clear()
        self.last_event = f"{self.names.get(user_id, 'Игрок')} ходит картой"
        self._update_winners_and_check_end()
        return None

    def play_defend(self, user_id: str, card_id: str, pair_idx: int) -> Optional[str]:
        if self.finished:
            return "Партия уже завершена."
        if user_id != self.defender_id:
            return "Сейчас защищается другой игрок."
        if pair_idx < 0 or pair_idx >= len(self.table):
            return "Неверная карта на столе."
        pair = self.table[pair_idx]
        if pair["defense"] is not None:
            return "Эта карта уже побита."
        hand = self.hands.get(user_id, [])
        card = next((c for c in hand if c["id"] == card_id), None)
        if not card:
            return "Карта не найдена."
        if not _durak_can_beat(card, pair["attack"], self.trump_suit):
            return "Эта карта не бьёт атакующую."
        hand.remove(card)
        pair["defense"] = card
        self.last_event = f"{self.names.get(user_id, 'Игрок')} отбивается"
        self._check_auto_bito()
        return None

    def play_transfer(self, user_id: str, card_id: str) -> Optional[str]:
        if self.finished:
            return "Партия уже завершена."
        hand = self.hands.get(user_id, [])
        card = next((c for c in hand if c["id"] == card_id), None)
        if not card:
            return "Карта не найдена."
        if not self._can_transfer_card(user_id, card):
            return "Нельзя перевести этой картой."
        old_def = self.defender_id
        new_def = self._next_active_after(old_def)
        hand.remove(card)
        self.table.append({"attack": card, "defense": None})
        self.attacker_id = old_def
        self.defender_id = new_def
        self.defender_initial_cards = len(self.hands[new_def])
        self.passed_bito.clear()
        self.last_event = f"{self.names.get(old_def, 'Игрок')} перевёл(а) на {self.names.get(new_def, 'Игрок')}!"
        self._update_winners_and_check_end()
        return None

    def play_take(self, user_id: str) -> Optional[str]:
        if self.finished:
            return "Партия уже завершена."
        if user_id != self.defender_id or not self.table:
            return "Сейчас нельзя брать карты."
        old_attacker = self.attacker_id
        old_defender = self.defender_id
        for pair in self.table:
            self.hands[old_defender].append(pair["attack"])
            if pair["defense"]:
                self.hands[old_defender].append(pair["defense"])
        self.table = []
        self.passed_bito.clear()
        self._refill_hands(old_attacker, old_defender)
        self._sort_hand(old_defender)
        self._update_winners_and_check_end()
        if self.finished:
            return None
        # Defender skips turn; next attacker is next active player after old_defender
        self.attacker_id = self._next_active_after(old_defender)
        self.defender_id = self._next_active_after(self.attacker_id)
        self.defender_initial_cards = len(self.hands[self.defender_id])
        self.last_event = f"{self.names.get(old_defender, 'Игрок')} взял(а) карты · Ход: {self.names.get(self.attacker_id, 'Игрок')}"
        return None

    def play_bito(self, user_id: str) -> Optional[str]:
        if self.finished:
            return "Партия уже завершена."
        if user_id == self.defender_id or user_id in self.out_order:
            return "Вы не можете объявить «Бито»."
        if not self.table or self._unbeaten_count() > 0:
            return "На столе ещё есть непобитые карты."
        self.passed_bito.add(user_id)
        self.last_event = f"{self.names.get(user_id, 'Игрок')}: бито"
        self._check_auto_bito()
        return None

    def _players_summary(self) -> list[dict[str, Any]]:
        out = []
        for pid in self.players:
            out.append(
                {
                    "id": pid,
                    "name": self.names.get(pid, "Игрок"),
                    "card_count": len(self.hands.get(pid, [])),
                    "is_out": pid in self.out_order,
                    "is_attacker": pid == self.attacker_id and not self.finished,
                    "is_defender": pid == self.defender_id and not self.finished,
                    "passed_bito": pid in self.passed_bito,
                }
            )
        return out

    def to_payload(self, viewer_id: str) -> dict[str, Any]:
        hand = self.hands.get(viewer_id, [])
        can_attack_ids = [c["id"] for c in hand if self._can_attack_card(viewer_id, c)]
        can_transfer_ids = [c["id"] for c in hand if self._can_transfer_card(viewer_id, c)]
        next_def = self._next_active_after(self.defender_id) if viewer_id == self.defender_id else None

        can_bito = (
            not self.finished
            and viewer_id != self.defender_id
            and viewer_id not in self.out_order
            and bool(self.table)
            and self._unbeaten_count() == 0
            and viewer_id not in self.passed_bito
        )
        can_take = (
            not self.finished
            and viewer_id == self.defender_id
            and bool(self.table)
        )

        outcome = None
        if self.finished:
            if self.is_draw:
                outcome = "draw"
            elif self.fool_id == viewer_id:
                outcome = "fool"
            else:
                outcome = "win"
        elif viewer_id in self.out_order:
            outcome = "win"

        return {
            "game_id": self.id,
            "game_type": "durak",
            "your_id": viewer_id,
            "your_hand": list(hand),
            "trump_suit": self.trump_suit,
            "trump_card": self.trump_card if self.deck else None,
            "deck_count": len(self.deck),
            "discard_count": self.discard_count,
            "table": [dict(p) for p in self.table],
            "attacker_id": self.attacker_id,
            "defender_id": self.defender_id,
            "players_info": self._players_summary(),
            "can_attack_ids": can_attack_ids,
            "can_transfer_ids": can_transfer_ids,
            "transfer_target_name": self.names.get(next_def, "") if next_def else "",
            "can_bito": can_bito,
            "can_take": can_take,
            "last_event": self.last_event,
            "finished": self.finished,
            "fool_id": self.fool_id,
            "fool_name": self.names.get(self.fool_id, "") if self.fool_id else None,
            "is_draw": self.is_draw,
            "outcome": outcome,
        }

    def to_spectate_payload(self) -> dict[str, Any]:
        return {
            "game_id": self.id,
            "game_type": "durak",
            "spectating": True,
            "trump_suit": self.trump_suit,
            "trump_card": self.trump_card if self.deck else None,
            "deck_count": len(self.deck),
            "discard_count": self.discard_count,
            "table": [dict(p) for p in self.table],
            "attacker_id": self.attacker_id,
            "defender_id": self.defender_id,
            "players_info": self._players_summary(),
            "last_event": self.last_event,
            "finished": self.finished,
            "fool_name": self.names.get(self.fool_id, "") if self.fool_id else None,
            "is_draw": self.is_draw,
        }


# =========================================================
# CROCODILE ENGINE (Крокодил: загадывание слова -> рисование -> нечёткое угадывание)
# =========================================================
@dataclass
class CrocodileSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    scores: dict[str, int] = field(default_factory=dict)
    drawer_idx: int = 0
    phase: str = "choosing"  # "choosing" | "drawing" | "round_end"
    secret_word: str = ""
    strokes: list[dict[str, Any]] = field(default_factory=list)
    guesses: list[dict[str, Any]] = field(default_factory=list)
    round_num: int = 1
    round_ends_at_ms: Optional[int] = None
    round_winner_id: Optional[str] = None
    round_winner_name: Optional[str] = None
    last_guess_at: dict[str, float] = field(default_factory=dict)
    spectators: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        for pid in self.players:
            self.scores.setdefault(pid, 0)
        self.drawer_idx = random.randrange(len(self.players))

    @property
    def drawer_id(self) -> str:
        return self.players[self.drawer_idx % len(self.players)]

    def set_word(self, user_id: str, word: str) -> Optional[str]:
        if self.phase != "choosing":
            return "Слово уже выбрано."
        if user_id != self.drawer_id:
            return "Сейчас слово загадывает другой игрок."
        clean = " ".join(word.strip().split())[:42]
        if len(_normalize_word(clean)) < 2:
            return "Напишите слово минимум из 2 букв."
        self.secret_word = clean
        self.strokes = []
        self.guesses = []
        self.last_guess_at.clear()
        self.round_winner_id = None
        self.round_winner_name = None
        self.phase = "drawing"
        self.round_ends_at_ms = int((time.time() + 100) * 1000)
        return None

    def add_fill(self, user_id: str, x: Any, y: Any, color: str) -> Optional[dict[str, Any]]:
        if self.phase != "drawing" or user_id != self.drawer_id:
            return None
        try:
            fx = max(0, min(459, int(round(float(x)))))
            fy = max(0, min(284, int(round(float(y)))))
        except (TypeError, ValueError):
            return None
        col = str(color or "#16223e")[:20]
        op = {"op": "fill", "x": fx, "y": fy, "color": col}
        if len(self.strokes) < 2500:
            self.strokes.append(op)
        return op

    def add_strokes(self, user_id: str, segs: Any) -> list[dict[str, Any]]:
        if self.phase != "drawing" or user_id != self.drawer_id or not isinstance(segs, list):
            return []
        added: list[dict[str, Any]] = []
        for s in segs[:40]:
            if not isinstance(s, dict):
                continue
            try:
                seg = {
                    "x0": round(float(s["x0"]), 1),
                    "y0": round(float(s["y0"]), 1),
                    "x1": round(float(s["x1"]), 1),
                    "y1": round(float(s["y1"]), 1),
                    "color": str(s.get("color", "#16223e"))[:20],
                    "size": max(1.0, min(28.0, float(s.get("size", 3.0)))),
                    "erase": bool(s.get("erase", False)),
                }
            except (KeyError, TypeError, ValueError):
                continue
            if len(self.strokes) < 2500:
                self.strokes.append(seg)
            added.append(seg)
        return added

    def clear_canvas(self, user_id: str) -> bool:
        if self.phase != "drawing" or user_id != self.drawer_id:
            return False
        self.strokes = []
        return True

    def submit_guess(self, user_id: str, text: str) -> tuple[bool, Optional[str], Optional[dict[str, Any]]]:
        if self.phase != "drawing":
            return False, "Сейчас нельзя угадывать.", None
        if user_id == self.drawer_id:
            return False, "Художник не может писать догадки.", None
        clean = " ".join(text.strip().split())[:60]
        if not clean:
            return False, None, None

        now = time.time()
        elapsed = now - self.last_guess_at.get(user_id, 0.0)
        if elapsed < 3.0:
            wait_sec = max(1, int(math.ceil(3.0 - elapsed)))
            return False, f"Подождите {wait_sec} сек. перед следующей попыткой.", None
        self.last_guess_at[user_id] = now

        matched = is_crocodile_match(clean, self.secret_word)
        entry = {
            "user_id": user_id,
            "user_name": self.names.get(user_id, "Игрок"),
            "text": clean,
            "correct": matched,
        }
        self.guesses.append(entry)
        if len(self.guesses) > 35:
            self.guesses = self.guesses[-35:]

        if matched:
            self.phase = "round_end"
            self.round_winner_id = user_id
            self.round_winner_name = self.names.get(user_id, "Игрок")
            self.scores[user_id] = self.scores.get(user_id, 0) + 1
            self.scores[self.drawer_id] = self.scores.get(self.drawer_id, 0) + 1
            self.round_ends_at_ms = None
            return True, None, entry
        return False, None, entry

    def next_round(self, user_id: str) -> Optional[str]:
        if user_id not in self.players:
            return "Вы не участвуете в игре."
        if self.phase == "choosing":
            return None
        # If someone guessed, they draw next; otherwise next player clockwise
        if self.round_winner_id and self.round_winner_id in self.players:
            self.drawer_idx = self.players.index(self.round_winner_id)
        else:
            self.drawer_idx = (self.drawer_idx + 1) % len(self.players)
        self.round_num += 1
        self.phase = "choosing"
        self.secret_word = ""
        self.strokes = []
        self.guesses = []
        self.last_guess_at.clear()
        self.round_winner_id = None
        self.round_winner_name = None
        self.round_ends_at_ms = None
        return None

    def _masked_word(self) -> str:
        if not self.secret_word:
            return ""
        return " ".join("_" if ch.isalnum() else ch for ch in self.secret_word)

    def _scores_list(self) -> list[dict[str, Any]]:
        return [
            {
                "id": pid,
                "name": self.names.get(pid, "Игрок"),
                "score": self.scores.get(pid, 0),
                "is_drawer": pid == self.drawer_id,
            }
            for pid in self.players
        ]

    def to_payload(self, viewer_id: str, include_strokes: bool = True) -> dict[str, Any]:
        is_drawer = viewer_id == self.drawer_id
        reveal = is_drawer or self.phase == "round_end"
        payload: dict[str, Any] = {
            "game_id": self.id,
            "game_type": "crocodile",
            "phase": self.phase,
            "round_num": self.round_num,
            "drawer_id": self.drawer_id,
            "drawer_name": self.names.get(self.drawer_id, "Художник"),
            "is_drawer": is_drawer,
            "secret_word": self.secret_word if reveal else None,
            "word_mask": self._masked_word(),
            "word_len": len(_normalize_word(self.secret_word)) if self.secret_word else 0,
            "guesses": list(self.guesses),
            "scores": self._scores_list(),
            "round_ends_at_ms": self.round_ends_at_ms,
            "round_winner_id": self.round_winner_id,
            "round_winner_name": self.round_winner_name,
            "suggestions": random.sample(CROCODILE_SUGGESTIONS, 3) if is_drawer and self.phase == "choosing" else [],
        }
        if include_strokes:
            payload["strokes"] = list(self.strokes)
        return payload

    def to_spectate_payload(self, include_strokes: bool = True) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "game_id": self.id,
            "game_type": "crocodile",
            "spectating": True,
            "phase": self.phase,
            "round_num": self.round_num,
            "drawer_id": self.drawer_id,
            "drawer_name": self.names.get(self.drawer_id, "Художник"),
            "secret_word": self.secret_word if self.phase == "round_end" else None,
            "word_mask": self._masked_word(),
            "word_len": len(_normalize_word(self.secret_word)) if self.secret_word else 0,
            "guesses": list(self.guesses),
            "scores": self._scores_list(),
            "round_ends_at_ms": self.round_ends_at_ms,
            "round_winner_name": self.round_winner_name,
        }
        if include_strokes:
            payload["strokes"] = list(self.strokes)
        return payload
