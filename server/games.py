from __future__ import annotations

import random
import uuid
from dataclasses import dataclass, field
from typing import Any, Optional

from server.party_games import (
    CrocodileSession,
    DurakSession,
    MultiGameInvite,
)

BATTLESHIP_FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1]
TTT_WIN_LINES = [
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 8),
    (0, 3, 6),
    (1, 4, 7),
    (2, 5, 8),
    (0, 4, 8),
    (2, 4, 6),
]

GAME_LABELS = {
    "tictactoe": "ХО",
    "battleship": "М.бой",
    "chess": "Шахматы",
    "checkers": "Шашки",
    "durak": "Дурак",
    "crocodile": "Крокодил",
}


def validate_battleship_ships(ships: Any) -> tuple[Optional[list[dict[str, Any]]], Optional[str]]:
    """Validate classic Russian 10x10 Battleship placement."""
    if not isinstance(ships, list) or len(ships) != len(BATTLESHIP_FLEET):
        return None, "Нужно расставить все 10 кораблей."

    normalized: list[dict[str, Any]] = []
    lengths: list[int] = []
    occupied: dict[tuple[int, int], int] = {}

    for idx, raw in enumerate(ships):
        if not isinstance(raw, dict):
            return None, "Некорректные данные корабля."
        try:
            r = int(raw["r"])
            c = int(raw["c"])
            length = int(raw["length"])
            horiz = bool(raw.get("horiz", True))
        except (KeyError, TypeError, ValueError):
            return None, "Некорректные координаты корабля."

        if length < 1 or length > 4:
            return None, "Некорректная длина корабля."

        cells: list[tuple[int, int]] = []
        for step in range(length):
            cr = r if horiz else r + step
            cc = c + step if horiz else c
            if cr < 0 or cr > 9 or cc < 0 or cc > 9:
                return None, "Корабль выходит за пределы поля."
            cells.append((cr, cc))

        for cr, cc in cells:
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    nb = (cr + dr, cc + dc)
                    if nb in occupied:
                        return None, "Корабли не должны касаться друг друга даже углами."

        for cell in cells:
            occupied[cell] = idx

        lengths.append(length)
        normalized.append(
            {
                "r": r,
                "c": c,
                "length": length,
                "horiz": horiz,
                "cells": [[cr, cc] for cr, cc in cells],
                "hits": [],
                "sunk": False,
            }
        )

    if sorted(lengths, reverse=True) != BATTLESHIP_FLEET:
        return None, "Состав флота должен быть: 1×4, 2×3, 3×2, 4×1."

    return normalized, None


# =========================================================
# CHESS RULES ENGINE (Full legal moves, castling, en passant, promotion, check/mate/stalemate)
# =========================================================
def make_initial_chess_board() -> list[list[Optional[str]]]:
    back = ["R", "N", "B", "Q", "K", "B", "N", "R"]
    board: list[list[Optional[str]]] = [[None] * 8 for _ in range(8)]
    for c in range(8):
        board[0][c] = f"b{back[c]}"
        board[1][c] = "bP"
        board[6][c] = "wP"
        board[7][c] = f"w{back[c]}"
    return board


def _chess_in_bounds(r: int, c: int) -> bool:
    return 0 <= r < 8 and 0 <= c < 8


def _chess_find_king(board: list[list[Optional[str]]], color: str) -> Optional[tuple[int, int]]:
    target = f"{color}K"
    for r in range(8):
        for c in range(8):
            if board[r][c] == target:
                return (r, c)
    return None


def _chess_is_square_attacked(
    board: list[list[Optional[str]]], r: int, c: int, by_color: str
) -> bool:
    # Pawn attacks
    pawn_dir = 1 if by_color == "w" else -1
    pr = r + pawn_dir
    for dc in (-1, 1):
        pc = c + dc
        if _chess_in_bounds(pr, pc) and board[pr][pc] == f"{by_color}P":
            return True

    # Knight attacks
    for dr, dc in ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)):
        nr, nc = r + dr, c + dc
        if _chess_in_bounds(nr, nc) and board[nr][nc] == f"{by_color}N":
            return True

    # King attacks
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            nr, nc = r + dr, c + dc
            if _chess_in_bounds(nr, nc) and board[nr][nc] == f"{by_color}K":
                return True

    # Sliding rook/queen (orthogonal)
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        nr, nc = r + dr, c + dc
        while _chess_in_bounds(nr, nc):
            p = board[nr][nc]
            if p:
                if p[0] == by_color and p[1] in ("R", "Q"):
                    return True
                break
            nr += dr
            nc += dc

    # Sliding bishop/queen (diagonal)
    for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        nr, nc = r + dr, c + dc
        while _chess_in_bounds(nr, nc):
            p = board[nr][nc]
            if p:
                if p[0] == by_color and p[1] in ("B", "Q"):
                    return True
                break
            nr += dr
            nc += dc

    return False


def _chess_is_in_check(board: list[list[Optional[str]]], color: str) -> bool:
    king_pos = _chess_find_king(board, color)
    if not king_pos:
        return False
    opp = "b" if color == "w" else "w"
    return _chess_is_square_attacked(board, king_pos[0], king_pos[1], opp)


def _chess_apply_on_copy(
    board: list[list[Optional[str]]],
    fr: int,
    fc: int,
    tr: int,
    tc: int,
    ep_target: Optional[tuple[int, int]],
) -> list[list[Optional[str]]]:
    b = [row[:] for row in board]
    piece = b[fr][fc]
    b[fr][fc] = None
    if piece and piece[1] == "P" and ep_target and (tr, tc) == ep_target and b[tr][tc] is None:
        # En passant capture removes adjacent pawn
        b[fr][tc] = None
    if piece and piece[1] == "K" and abs(tc - fc) == 2:
        # Castling rook shift
        if tc == 6:
            b[tr][5] = b[tr][7]
            b[tr][7] = None
        elif tc == 2:
            b[tr][3] = b[tr][0]
            b[tr][0] = None
    b[tr][tc] = piece
    return b


def _chess_legal_moves_for_color(
    board: list[list[Optional[str]]],
    color: str,
    castling: dict[str, bool],
    ep_target: Optional[tuple[int, int]],
) -> dict[str, list[list[int]]]:
    opp = "b" if color == "w" else "w"
    moves_map: dict[str, list[list[int]]] = {}

    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if not piece or piece[0] != color:
                continue
            ptype = piece[1]
            pseudo: list[tuple[int, int]] = []

            if ptype == "P":
                step = -1 if color == "w" else 1
                start_row = 6 if color == "w" else 1
                nr = r + step
                if _chess_in_bounds(nr, c) and board[nr][c] is None:
                    pseudo.append((nr, c))
                    nr2 = r + step * 2
                    if r == start_row and board[nr2][c] is None:
                        pseudo.append((nr2, c))
                for dc in (-1, 1):
                    nc = c + dc
                    if not _chess_in_bounds(nr, nc):
                        continue
                    target = board[nr][nc]
                    if target and target[0] == opp:
                        pseudo.append((nr, nc))
                    elif ep_target and (nr, nc) == ep_target:
                        pseudo.append((nr, nc))

            elif ptype == "N":
                for dr, dc in ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)):
                    nr, nc = r + dr, c + dc
                    if _chess_in_bounds(nr, nc):
                        t = board[nr][nc]
                        if t is None or t[0] == opp:
                            pseudo.append((nr, nc))

            elif ptype in ("B", "R", "Q"):
                dirs: list[tuple[int, int]] = []
                if ptype in ("B", "Q"):
                    dirs += [(-1, -1), (-1, 1), (1, -1), (1, 1)]
                if ptype in ("R", "Q"):
                    dirs += [(-1, 0), (1, 0), (0, -1), (0, 1)]
                for dr, dc in dirs:
                    nr, nc = r + dr, c + dc
                    while _chess_in_bounds(nr, nc):
                        t = board[nr][nc]
                        if t is None:
                            pseudo.append((nr, nc))
                        else:
                            if t[0] == opp:
                                pseudo.append((nr, nc))
                            break
                        nr += dr
                        nc += dc

            elif ptype == "K":
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        if dr == 0 and dc == 0:
                            continue
                        nr, nc = r + dr, c + dc
                        if _chess_in_bounds(nr, nc):
                            t = board[nr][nc]
                            if t is None or t[0] == opp:
                                pseudo.append((nr, nc))
                # Castling
                home_r = 7 if color == "w" else 0
                if r == home_r and c == 4 and not _chess_is_square_attacked(board, home_r, 4, opp):
                    if (
                        castling.get(f"{color}K")
                        and board[home_r][5] is None
                        and board[home_r][6] is None
                        and board[home_r][7] == f"{color}R"
                        and not _chess_is_square_attacked(board, home_r, 5, opp)
                        and not _chess_is_square_attacked(board, home_r, 6, opp)
                    ):
                        pseudo.append((home_r, 6))
                    if (
                        castling.get(f"{color}Q")
                        and board[home_r][3] is None
                        and board[home_r][2] is None
                        and board[home_r][1] is None
                        and board[home_r][0] == f"{color}R"
                        and not _chess_is_square_attacked(board, home_r, 3, opp)
                        and not _chess_is_square_attacked(board, home_r, 2, opp)
                    ):
                        pseudo.append((home_r, 2))

            legal: list[list[int]] = []
            for tr, tc in pseudo:
                sim = _chess_apply_on_copy(board, r, c, tr, tc, ep_target)
                if not _chess_is_in_check(sim, color):
                    legal.append([tr, tc])
            if legal:
                moves_map[f"{r},{c}"] = legal

    return moves_map


def _chess_insufficient_material(board: list[list[Optional[str]]]) -> bool:
    pieces: list[str] = []
    for r in range(8):
        for c in range(8):
            p = board[r][c]
            if p and p[1] != "K":
                pieces.append(p[1])
    if not pieces:
        return True
    if len(pieces) == 1 and pieces[0] in ("B", "N"):
        return True
    return False


# =========================================================
# RUSSIAN CHECKERS (ШАШКИ) ENGINE
# - 8x8 dark squares (r + c) % 2 == 1
# - Men move 1 diag forward, capture forward OR backward
# - Flying Kings move/capture any distance along diagonals
# - Mandatory captures + multi-jump chains (including mid-chain promotion!)
# =========================================================
def make_initial_checkers_board() -> list[list[Optional[str]]]:
    board: list[list[Optional[str]]] = [[None] * 8 for _ in range(8)]
    for r in range(3):
        for c in range(8):
            if (r + c) % 2 == 1:
                board[r][c] = "b"
    for r in range(5, 8):
        for c in range(8):
            if (r + c) % 2 == 1:
                board[r][c] = "w"
    return board


def _checker_owner(piece: Optional[str]) -> Optional[str]:
    if not piece:
        return None
    return "w" if piece in ("w", "W") else "b"


def _checker_is_king(piece: Optional[str]) -> bool:
    return piece in ("W", "B")


def _checker_captures_from(
    board: list[list[Optional[str]]], r: int, c: int
) -> list[tuple[int, int, int, int]]:
    """Return list of (to_r, to_c, cap_r, cap_c) single-step captures from (r, c)."""
    piece = board[r][c]
    owner = _checker_owner(piece)
    if not owner:
        return []
    opp = "b" if owner == "w" else "w"
    results: list[tuple[int, int, int, int]] = []

    if not _checker_is_king(piece):
        # Russian draughts: regular men capture in ALL 4 diagonal directions!
        for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            mr, mc = r + dr, c + dc
            lr, lc = r + 2 * dr, c + 2 * dc
            if _chess_in_bounds(lr, lc):
                if _checker_owner(board[mr][mc]) == opp and board[lr][lc] is None:
                    results.append((lr, lc, mr, mc))
    else:
        # Flying king: slide to first enemy piece, then land on any empty square behind it
        for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            nr, nc = r + dr, c + dc
            enemy_pos: Optional[tuple[int, int]] = None
            landings_with_chain: list[tuple[int, int, int, int]] = []
            landings_all: list[tuple[int, int, int, int]] = []
            while _chess_in_bounds(nr, nc):
                cell = board[nr][nc]
                if enemy_pos is None:
                    if cell is None:
                        nr += dr
                        nc += dc
                        continue
                    if _checker_owner(cell) == owner:
                        break
                    enemy_pos = (nr, nc)
                    nr += dr
                    nc += dc
                    continue
                else:
                    if cell is not None:
                        break
                    er, ec = enemy_pos
                    entry = (nr, nc, er, ec)
                    landings_all.append(entry)
                    # Check if landing here permits a continuation jump
                    sim = [row[:] for row in board]
                    sim[r][c] = None
                    sim[er][ec] = None
                    sim[nr][nc] = piece
                    if _checker_has_further_capture(sim, nr, nc):
                        landings_with_chain.append(entry)
                    nr += dr
                    nc += dc
            # Per Russian draughts rules, if a landing allows continuing capture, prioritize those
            results.extend(landings_with_chain if landings_with_chain else landings_all)

    return results


def _checker_has_further_capture(board: list[list[Optional[str]]], r: int, c: int) -> bool:
    piece = board[r][c]
    owner = _checker_owner(piece)
    if not owner:
        return False
    opp = "b" if owner == "w" else "w"
    if not _checker_is_king(piece):
        for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            mr, mc = r + dr, c + dc
            lr, lc = r + 2 * dr, c + 2 * dc
            if _chess_in_bounds(lr, lc) and _checker_owner(board[mr][mc]) == opp and board[lr][lc] is None:
                return True
        return False
    for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        nr, nc = r + dr, c + dc
        found_enemy = False
        while _chess_in_bounds(nr, nc):
            cell = board[nr][nc]
            if not found_enemy:
                if cell is None:
                    nr += dr
                    nc += dc
                    continue
                if _checker_owner(cell) == owner:
                    break
                found_enemy = True
                nr += dr
                nc += dc
            else:
                if cell is None:
                    return True
                break
    return False


def _checker_quiet_moves_from(board: list[list[Optional[str]]], r: int, c: int) -> list[tuple[int, int]]:
    piece = board[r][c]
    owner = _checker_owner(piece)
    if not owner:
        return []
    moves: list[tuple[int, int]] = []
    if not _checker_is_king(piece):
        step = -1 if owner == "w" else 1
        for dc in (-1, 1):
            nr, nc = r + step, c + dc
            if _chess_in_bounds(nr, nc) and board[nr][nc] is None:
                moves.append((nr, nc))
    else:
        for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            nr, nc = r + dr, c + dc
            while _chess_in_bounds(nr, nc) and board[nr][nc] is None:
                moves.append((nr, nc))
                nr += dr
                nc += dc
    return moves


def _checkers_legal_moves(
    board: list[list[Optional[str]]],
    color: str,
    chain_pos: Optional[tuple[int, int]] = None,
) -> tuple[dict[str, list[list[int]]], bool]:
    """Return (legal_moves_map, must_capture)."""
    if chain_pos is not None:
        r, c = chain_pos
        caps = _checker_captures_from(board, r, c)
        if caps:
            return {f"{r},{c}": [[tr, tc] for tr, tc, _, _ in caps]}, True
        return {}, False

    cap_map: dict[str, list[list[int]]] = {}
    for r in range(8):
        for c in range(8):
            if _checker_owner(board[r][c]) == color:
                caps = _checker_captures_from(board, r, c)
                if caps:
                    cap_map[f"{r},{c}"] = [[tr, tc] for tr, tc, _, _ in caps]

    if cap_map:
        return cap_map, True

    quiet_map: dict[str, list[list[int]]] = {}
    for r in range(8):
        for c in range(8):
            if _checker_owner(board[r][c]) == color:
                qs = _checker_quiet_moves_from(board, r, c)
                if qs:
                    quiet_map[f"{r},{c}"] = [[tr, tc] for tr, tc in qs]
    return quiet_map, False


# =========================================================
# SESSION DATACLASSES (with Spectator Support!)
# =========================================================
@dataclass
class GameInvite:
    id: str
    game_type: str  # "tictactoe" | "battleship" | "chess" | "checkers"
    channel_id: str
    from_id: str
    from_name: str
    to_id: str
    to_name: str


@dataclass
class TicTacToeSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    marks: dict[str, str]  # user_id -> "X" | "O"
    board: list[Optional[str]] = field(default_factory=lambda: [None] * 9)
    turn_id: str = ""
    winner_id: Optional[str] = None
    is_draw: bool = False
    win_line: Optional[list[int]] = None
    spectators: set[str] = field(default_factory=set)

    def to_payload(self, viewer_id: str) -> dict[str, Any]:
        opp_id = self.players[1] if self.players[0] == viewer_id else self.players[0]
        outcome = None
        if self.winner_id is not None:
            outcome = "win" if self.winner_id == viewer_id else "lose"
        elif self.is_draw:
            outcome = "draw"
        return {
            "game_id": self.id,
            "game_type": "tictactoe",
            "your_mark": self.marks[viewer_id],
            "opponent_id": opp_id,
            "opponent_name": self.names.get(opp_id, "Соперник"),
            "board": list(self.board),
            "turn_id": self.turn_id,
            "is_your_turn": self.turn_id == viewer_id and outcome is None,
            "outcome": outcome,
            "win_line": self.win_line,
        }

    def to_spectate_payload(self) -> dict[str, Any]:
        return {
            "game_id": self.id,
            "game_type": "tictactoe",
            "spectating": True,
            "players_info": [
                {"id": pid, "name": self.names.get(pid, "Игрок"), "mark": self.marks[pid]}
                for pid in self.players
            ],
            "board": list(self.board),
            "turn_id": self.turn_id,
            "turn_name": self.names.get(self.turn_id, ""),
            "winner_id": self.winner_id,
            "winner_name": self.names.get(self.winner_id, "") if self.winner_id else None,
            "is_draw": self.is_draw,
            "win_line": self.win_line,
        }


@dataclass
class BattleshipSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    phase: str = "placement"  # "placement" | "battle" | "finished"
    ships: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    ready: set[str] = field(default_factory=set)
    shots_by: dict[str, dict[str, str]] = field(default_factory=dict)
    turn_id: str = ""
    winner_id: Optional[str] = None
    last_shot: Optional[dict[str, Any]] = None
    spectators: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        for pid in self.players:
            self.shots_by.setdefault(pid, {})

    def to_payload(self, viewer_id: str) -> dict[str, Any]:
        opp_id = self.players[1] if self.players[0] == viewer_id else self.players[0]
        outcome = None
        if self.winner_id is not None:
            outcome = "win" if self.winner_id == viewer_id else "lose"

        enemy_ships_visible = []
        for ship in self.ships.get(opp_id, []):
            if ship["sunk"] or self.phase == "finished":
                enemy_ships_visible.append(
                    {
                        "r": ship["r"],
                        "c": ship["c"],
                        "length": ship["length"],
                        "horiz": ship["horiz"],
                        "cells": ship["cells"],
                        "sunk": ship["sunk"],
                    }
                )

        return {
            "game_id": self.id,
            "game_type": "battleship",
            "phase": self.phase,
            "opponent_id": opp_id,
            "opponent_name": self.names.get(opp_id, "Соперник"),
            "your_ready": viewer_id in self.ready,
            "opponent_ready": opp_id in self.ready,
            "your_ships": self.ships.get(viewer_id, []),
            "enemy_ships_revealed": enemy_ships_visible,
            "your_shots": self.shots_by.get(viewer_id, {}),
            "enemy_shots": self.shots_by.get(opp_id, {}),
            "turn_id": self.turn_id,
            "is_your_turn": self.phase == "battle" and self.turn_id == viewer_id,
            "outcome": outcome,
            "last_shot": self.last_shot,
        }

    def to_spectate_payload(self) -> dict[str, Any]:
        p1, p2 = self.players[0], self.players[1]
        return {
            "game_id": self.id,
            "game_type": "battleship",
            "spectating": True,
            "phase": self.phase,
            "turn_id": self.turn_id,
            "turn_name": self.names.get(self.turn_id, ""),
            "winner_id": self.winner_id,
            "winner_name": self.names.get(self.winner_id, "") if self.winner_id else None,
            "last_shot": self.last_shot,
            "boards": [
                {
                    "player_id": p1,
                    "player_name": self.names.get(p1, "Игрок 1"),
                    "ready": p1 in self.ready,
                    "ships": self.ships.get(p1, []),
                    "incoming_shots": self.shots_by.get(p2, {}),
                },
                {
                    "player_id": p2,
                    "player_name": self.names.get(p2, "Игрок 2"),
                    "ready": p2 in self.ready,
                    "ships": self.ships.get(p2, []),
                    "incoming_shots": self.shots_by.get(p1, {}),
                },
            ],
        }


@dataclass
class ChessSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    colors: dict[str, str]  # user_id -> "w" | "b"
    board: list[list[Optional[str]]] = field(default_factory=make_initial_chess_board)
    turn_color: str = "w"
    castling: dict[str, bool] = field(
        default_factory=lambda: {"wK": True, "wQ": True, "bK": True, "bQ": True}
    )
    ep_target: Optional[tuple[int, int]] = None
    halfmove_clock: int = 0
    captured: dict[str, list[str]] = field(default_factory=lambda: {"w": [], "b": []})
    last_move: Optional[dict[str, Any]] = None
    in_check: Optional[str] = None
    winner_id: Optional[str] = None
    is_draw: bool = False
    end_reason: Optional[str] = None
    spectators: set[str] = field(default_factory=set)

    def _player_by_color(self, color: str) -> str:
        for pid, col in self.colors.items():
            if col == color:
                return pid
        return self.players[0]

    def to_payload(self, viewer_id: str) -> dict[str, Any]:
        opp_id = self.players[1] if self.players[0] == viewer_id else self.players[0]
        my_color = self.colors[viewer_id]
        outcome = None
        if self.winner_id is not None:
            outcome = "win" if self.winner_id == viewer_id else "lose"
        elif self.is_draw:
            outcome = "draw"

        is_my_turn = outcome is None and self.turn_color == my_color
        legal_moves = (
            _chess_legal_moves_for_color(self.board, my_color, self.castling, self.ep_target)
            if is_my_turn
            else {}
        )

        return {
            "game_id": self.id,
            "game_type": "chess",
            "your_color": my_color,
            "opponent_id": opp_id,
            "opponent_name": self.names.get(opp_id, "Соперник"),
            "board": [row[:] for row in self.board],
            "turn_color": self.turn_color,
            "is_your_turn": is_my_turn,
            "legal_moves": legal_moves,
            "in_check": self.in_check,
            "captured": {"w": list(self.captured["w"]), "b": list(self.captured["b"])},
            "last_move": self.last_move,
            "outcome": outcome,
            "end_reason": self.end_reason,
        }

    def to_spectate_payload(self) -> dict[str, Any]:
        w_id = self._player_by_color("w")
        b_id = self._player_by_color("b")
        turn_id = w_id if self.turn_color == "w" else b_id
        return {
            "game_id": self.id,
            "game_type": "chess",
            "spectating": True,
            "white_id": w_id,
            "white_name": self.names.get(w_id, "Белые"),
            "black_id": b_id,
            "black_name": self.names.get(b_id, "Чёрные"),
            "board": [row[:] for row in self.board],
            "turn_color": self.turn_color,
            "turn_name": self.names.get(turn_id, ""),
            "in_check": self.in_check,
            "captured": {"w": list(self.captured["w"]), "b": list(self.captured["b"])},
            "last_move": self.last_move,
            "winner_id": self.winner_id,
            "winner_name": self.names.get(self.winner_id, "") if self.winner_id else None,
            "is_draw": self.is_draw,
            "end_reason": self.end_reason,
        }


@dataclass
class CheckersSession:
    id: str
    channel_id: str
    players: list[str]
    names: dict[str, str]
    colors: dict[str, str]  # user_id -> "w" | "b"
    board: list[list[Optional[str]]] = field(default_factory=make_initial_checkers_board)
    turn_color: str = "w"
    chain_pos: Optional[tuple[int, int]] = None
    last_move: Optional[dict[str, Any]] = None
    winner_id: Optional[str] = None
    spectators: set[str] = field(default_factory=set)

    def _player_by_color(self, color: str) -> str:
        for pid, col in self.colors.items():
            if col == color:
                return pid
        return self.players[0]

    def to_payload(self, viewer_id: str) -> dict[str, Any]:
        opp_id = self.players[1] if self.players[0] == viewer_id else self.players[0]
        my_color = self.colors[viewer_id]
        outcome = None
        if self.winner_id is not None:
            outcome = "win" if self.winner_id == viewer_id else "lose"

        is_my_turn = outcome is None and self.turn_color == my_color
        legal_moves, must_capture = (
            _checkers_legal_moves(self.board, my_color, self.chain_pos)
            if is_my_turn
            else ({}, False)
        )

        return {
            "game_id": self.id,
            "game_type": "checkers",
            "your_color": my_color,
            "opponent_id": opp_id,
            "opponent_name": self.names.get(opp_id, "Соперник"),
            "board": [row[:] for row in self.board],
            "turn_color": self.turn_color,
            "is_your_turn": is_my_turn,
            "legal_moves": legal_moves,
            "must_capture": must_capture,
            "chain_pos": list(self.chain_pos) if self.chain_pos else None,
            "last_move": self.last_move,
            "outcome": outcome,
        }

    def to_spectate_payload(self) -> dict[str, Any]:
        w_id = self._player_by_color("w")
        b_id = self._player_by_color("b")
        turn_id = w_id if self.turn_color == "w" else b_id
        return {
            "game_id": self.id,
            "game_type": "checkers",
            "spectating": True,
            "white_id": w_id,
            "white_name": self.names.get(w_id, "Белые"),
            "black_id": b_id,
            "black_name": self.names.get(b_id, "Чёрные"),
            "board": [row[:] for row in self.board],
            "turn_color": self.turn_color,
            "turn_name": self.names.get(turn_id, ""),
            "last_move": self.last_move,
            "winner_id": self.winner_id,
            "winner_name": self.names.get(self.winner_id, "") if self.winner_id else None,
        }


class GamesManager:
    def __init__(self) -> None:
        self.invites: dict[str, GameInvite] = {}
        self.multi_invites: dict[str, MultiGameInvite] = {}
        self.ttt_games: dict[str, TicTacToeSession] = {}
        self.bs_games: dict[str, BattleshipSession] = {}
        self.chess_games: dict[str, ChessSession] = {}
        self.checkers_games: dict[str, CheckersSession] = {}
        self.durak_games: dict[str, DurakSession] = {}
        self.crocodile_games: dict[str, CrocodileSession] = {}

    def _all_sessions(self) -> list[tuple[str, Any, str]]:
        out: list[tuple[str, Any, str]] = []
        for gid, g in self.ttt_games.items():
            out.append((gid, g, "tictactoe"))
        for gid, g in self.bs_games.items():
            out.append((gid, g, "battleship"))
        for gid, g in self.chess_games.items():
            out.append((gid, g, "chess"))
        for gid, g in self.checkers_games.items():
            out.append((gid, g, "checkers"))
        for gid, g in self.durak_games.items():
            out.append((gid, g, "durak"))
        for gid, g in self.crocodile_games.items():
            out.append((gid, g, "crocodile"))
        return out

    def get_game(self, game_id: str) -> tuple[Optional[Any], Optional[str]]:
        if game_id in self.ttt_games:
            return self.ttt_games[game_id], "tictactoe"
        if game_id in self.bs_games:
            return self.bs_games[game_id], "battleship"
        if game_id in self.chess_games:
            return self.chess_games[game_id], "chess"
        if game_id in self.checkers_games:
            return self.checkers_games[game_id], "checkers"
        if game_id in self.durak_games:
            return self.durak_games[game_id], "durak"
        if game_id in self.crocodile_games:
            return self.crocodile_games[game_id], "crocodile"
        return None, None

    def get_user_active_game(self, user_id: str) -> Optional[dict[str, Any]]:
        for gid, g, gtype in self._all_sessions():
            if user_id in g.players:
                return {
                    "game_id": gid,
                    "game_type": gtype,
                    "label": GAME_LABELS.get(gtype, "Игра"),
                    "players": list(g.players),
                }
        return None

    def add_spectator(
        self, game_id: str, user_id: str, user_channel_id: Optional[str]
    ) -> tuple[Optional[Any], Optional[str]]:
        self.remove_spectator(user_id)
        session, _ = self.get_game(game_id)
        if not session:
            return None, "Игра уже завершена или не найдена."
        if not user_channel_id or session.channel_id != user_channel_id:
            return None, "Наблюдать можно только за играми на вашей частоте."
        if user_id in session.players:
            return None, "Вы уже участвуете в этой игре."
        session.spectators.add(user_id)
        return session, None

    def remove_spectator(self, user_id: str, game_id: Optional[str] = None) -> None:
        if game_id:
            session, _ = self.get_game(game_id)
            if session:
                session.spectators.discard(user_id)
            return
        for _, g, _ in self._all_sessions():
            g.spectators.discard(user_id)

    def create_invite(
        self,
        game_type: str,
        channel_id: str,
        from_id: str,
        from_name: str,
        to_id: str,
        to_name: str,
    ) -> GameInvite:
        for inv_id, inv in list(self.invites.items()):
            if inv.from_id == from_id:
                del self.invites[inv_id]

        inv_id = f"inv-{uuid.uuid4().hex[:8]}"
        inv = GameInvite(
            id=inv_id,
            game_type=game_type,
            channel_id=channel_id,
            from_id=from_id,
            from_name=from_name,
            to_id=to_id,
            to_name=to_name,
        )
        self.invites[inv_id] = inv
        return inv

    def pop_invite(self, invite_id: str) -> Optional[GameInvite]:
        return self.invites.pop(invite_id, None)

    def create_multi_invite(
        self,
        game_type: str,
        channel_id: str,
        host_id: str,
        names: dict[str, str],
        invited_ids: list[str],
    ) -> MultiGameInvite:
        for mid, minv in list(self.multi_invites.items()):
            if minv.host_id == host_id:
                del self.multi_invites[mid]
        inv_id = f"minv-{uuid.uuid4().hex[:8]}"
        inv = MultiGameInvite(
            id=inv_id,
            game_type=game_type,
            channel_id=channel_id,
            host_id=host_id,
            names=dict(names),
            invited_ids=list(invited_ids),
        )
        self.multi_invites[inv_id] = inv
        return inv

    def get_multi_invite(self, invite_id: str) -> Optional[MultiGameInvite]:
        return self.multi_invites.get(invite_id)

    def pop_multi_invite(self, invite_id: str) -> Optional[MultiGameInvite]:
        return self.multi_invites.pop(invite_id, None)

    # -------- Durak & Crocodile Start/Actions --------
    def start_durak(self, inv: MultiGameInvite) -> DurakSession:
        game_id = f"drk-{uuid.uuid4().hex[:8]}"
        players = inv.active_participants()
        names = {pid: inv.names.get(pid, "Игрок") for pid in players}
        session = DurakSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names=names,
        )
        self.durak_games[game_id] = session
        return session

    def start_crocodile(self, inv: MultiGameInvite) -> CrocodileSession:
        game_id = f"crc-{uuid.uuid4().hex[:8]}"
        players = inv.active_participants()
        names = {pid: inv.names.get(pid, "Игрок") for pid in players}
        session = CrocodileSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names=names,
        )
        self.crocodile_games[game_id] = session
        return session

    # -------- Tic-Tac-Toe --------
    def start_tictactoe(self, inv: GameInvite) -> TicTacToeSession:
        game_id = f"ttt-{uuid.uuid4().hex[:8]}"
        players = [inv.from_id, inv.to_id]
        x_player = random.choice(players)
        o_player = inv.to_id if x_player == inv.from_id else inv.from_id
        session = TicTacToeSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names={inv.from_id: inv.from_name, inv.to_id: inv.to_name},
            marks={x_player: "X", o_player: "O"},
            turn_id=x_player,
        )
        self.ttt_games[game_id] = session
        return session

    def play_tictactoe_move(
        self, game_id: str, user_id: str, cell: int
    ) -> tuple[Optional[TicTacToeSession], Optional[str]]:
        game = self.ttt_games.get(game_id)
        if not game or user_id not in game.players:
            return None, "Игра не найдена."
        if game.winner_id is not None or game.is_draw:
            return None, "Игра уже завершена."
        if game.turn_id != user_id:
            return None, "Сейчас ход соперника."
        if not isinstance(cell, int) or cell < 0 or cell > 8:
            return None, "Неверная клетка."
        if game.board[cell] is not None:
            return None, "Клетка уже занята."

        mark = game.marks[user_id]
        game.board[cell] = mark

        for a, b, c in TTT_WIN_LINES:
            if game.board[a] == mark and game.board[b] == mark and game.board[c] == mark:
                game.winner_id = user_id
                game.win_line = [a, b, c]
                return game, None

        if all(v is not None for v in game.board):
            game.is_draw = True
            return game, None

        opp_id = game.players[1] if game.players[0] == user_id else game.players[0]
        game.turn_id = opp_id
        return game, None

    # -------- Battleship --------
    def start_battleship(self, inv: GameInvite) -> BattleshipSession:
        game_id = f"bs-{uuid.uuid4().hex[:8]}"
        players = [inv.from_id, inv.to_id]
        session = BattleshipSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names={inv.from_id: inv.from_name, inv.to_id: inv.to_name},
            phase="placement",
        )
        self.bs_games[game_id] = session
        return session

    def set_battleship_ready(
        self, game_id: str, user_id: str, raw_ships: Any
    ) -> tuple[Optional[BattleshipSession], Optional[str]]:
        game = self.bs_games.get(game_id)
        if not game or user_id not in game.players:
            return None, "Игра не найдена."
        if game.phase != "placement":
            return None, "Расстановка уже завершена."

        ships, err = validate_battleship_ships(raw_ships)
        if err or ships is None:
            return None, err

        game.ships[user_id] = ships
        game.ready.add(user_id)

        if len(game.ready) == 2:
            game.phase = "battle"
            game.turn_id = random.choice(game.players)

        return game, None

    def fire_battleship(
        self, game_id: str, user_id: str, r: int, c: int
    ) -> tuple[Optional[BattleshipSession], Optional[str]]:
        game = self.bs_games.get(game_id)
        if not game or user_id not in game.players:
            return None, "Игра не найдена."
        if game.phase != "battle":
            return None, "Сейчас нельзя стрелять."
        if game.turn_id != user_id:
            return None, "Сейчас ход соперника."
        if not (0 <= r <= 9 and 0 <= c <= 9):
            return None, "Неверные координаты."

        key = f"{r},{c}"
        shots = game.shots_by[user_id]
        if key in shots:
            return None, "В эту клетку уже стреляли."

        opp_id = game.players[1] if game.players[0] == user_id else game.players[0]
        opp_ships = game.ships.get(opp_id, [])

        hit_ship = None
        for ship in opp_ships:
            if [r, c] in ship["cells"]:
                hit_ship = ship
                break

        if hit_ship is None:
            shots[key] = "miss"
            game.turn_id = opp_id
            game.last_shot = {
                "shooter_id": user_id,
                "r": r,
                "c": c,
                "result": "miss",
            }
            return game, None

        shots[key] = "hit"
        if [r, c] not in hit_ship["hits"]:
            hit_ship["hits"].append([r, c])

        sunk_now = len(hit_ship["hits"]) >= hit_ship["length"]
        if sunk_now:
            hit_ship["sunk"] = True
            for sr, sc in hit_ship["cells"]:
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        nr, nc = sr + dr, sc + dc
                        if 0 <= nr <= 9 and 0 <= nc <= 9:
                            hkey = f"{nr},{nc}"
                            if hkey not in shots:
                                shots[hkey] = "miss"

        all_sunk = all(s["sunk"] for s in opp_ships)
        if all_sunk:
            game.phase = "finished"
            game.winner_id = user_id

        game.last_shot = {
            "shooter_id": user_id,
            "r": r,
            "c": c,
            "result": "sunk" if sunk_now else "hit",
        }
        return game, None

    # -------- Chess --------
    def start_chess(self, inv: GameInvite) -> ChessSession:
        game_id = f"ch-{uuid.uuid4().hex[:8]}"
        players = [inv.from_id, inv.to_id]
        white_player = random.choice(players)
        black_player = inv.to_id if white_player == inv.from_id else inv.from_id
        session = ChessSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names={inv.from_id: inv.from_name, inv.to_id: inv.to_name},
            colors={white_player: "w", black_player: "b"},
        )
        self.chess_games[game_id] = session
        return session

    def play_chess_move(
        self,
        game_id: str,
        user_id: str,
        fr: int,
        fc: int,
        tr: int,
        tc: int,
        promotion: str = "Q",
    ) -> tuple[Optional[ChessSession], Optional[str]]:
        game = self.chess_games.get(game_id)
        if not game or user_id not in game.players:
            return None, "Игра не найдена."
        if game.winner_id is not None or game.is_draw:
            return None, "Партия уже завершена."
        my_color = game.colors[user_id]
        if game.turn_color != my_color:
            return None, "Сейчас ход соперника."

        legal = _chess_legal_moves_for_color(game.board, my_color, game.castling, game.ep_target)
        allowed = legal.get(f"{fr},{fc}", [])
        if [tr, tc] not in allowed:
            return None, "Невозможный ход."

        piece = game.board[fr][fc]
        if not piece:
            return None, "Фигура не найдена."
        target = game.board[tr][tc]
        opp_color = "b" if my_color == "w" else "w"

        # Handle en passant capture
        captured_piece = target
        if piece[1] == "P" and game.ep_target and (tr, tc) == game.ep_target and target is None:
            captured_piece = game.board[fr][tc]
            game.board[fr][tc] = None

        if captured_piece:
            game.captured[my_color].append(captured_piece)

        # Move piece
        game.board[fr][fc] = None
        if piece[1] == "P" and (tr == 0 or tr == 7):
            promo = promotion if promotion in ("Q", "R", "B", "N") else "Q"
            game.board[tr][tc] = f"{my_color}{promo}"
        else:
            game.board[tr][tc] = piece

        # Castling rook movement
        if piece[1] == "K" and abs(tc - fc) == 2:
            if tc == 6:
                game.board[tr][5] = game.board[tr][7]
                game.board[tr][7] = None
            elif tc == 2:
                game.board[tr][3] = game.board[tr][0]
                game.board[tr][0] = None

        # Update castling rights
        if piece == "wK":
            game.castling["wK"] = False
            game.castling["wQ"] = False
        elif piece == "bK":
            game.castling["bK"] = False
            game.castling["bQ"] = False
        if (fr, fc) == (7, 7) or (tr, tc) == (7, 7):
            game.castling["wK"] = False
        if (fr, fc) == (7, 0) or (tr, tc) == (7, 0):
            game.castling["wQ"] = False
        if (fr, fc) == (0, 7) or (tr, tc) == (0, 7):
            game.castling["bK"] = False
        if (fr, fc) == (0, 0) or (tr, tc) == (0, 0):
            game.castling["bQ"] = False

        # Update en passant target
        if piece[1] == "P" and abs(tr - fr) == 2:
            game.ep_target = ((fr + tr) // 2, fc)
        else:
            game.ep_target = None

        # Halfmove clock
        if piece[1] == "P" or captured_piece is not None:
            game.halfmove_clock = 0
        else:
            game.halfmove_clock += 1

        game.last_move = {"from": [fr, fc], "to": [tr, tc]}
        game.turn_color = opp_color

        opp_in_check = _chess_is_in_check(game.board, opp_color)
        game.in_check = opp_color if opp_in_check else None
        opp_moves = _chess_legal_moves_for_color(game.board, opp_color, game.castling, game.ep_target)

        if not opp_moves:
            if opp_in_check:
                game.winner_id = user_id
                game.end_reason = "Мат!"
            else:
                game.is_draw = True
                game.end_reason = "Пат — ничья."
        elif _chess_insufficient_material(game.board):
            game.is_draw = True
            game.end_reason = "Недостаточно фигур — ничья."
        elif game.halfmove_clock >= 100:
            game.is_draw = True
            game.end_reason = "Правило 50 ходов — ничья."

        return game, None

    # -------- Russian Checkers (Шашки) --------
    def start_checkers(self, inv: GameInvite) -> CheckersSession:
        game_id = f"ck-{uuid.uuid4().hex[:8]}"
        players = [inv.from_id, inv.to_id]
        white_player = random.choice(players)
        black_player = inv.to_id if white_player == inv.from_id else inv.from_id
        session = CheckersSession(
            id=game_id,
            channel_id=inv.channel_id,
            players=players,
            names={inv.from_id: inv.from_name, inv.to_id: inv.to_name},
            colors={white_player: "w", black_player: "b"},
        )
        self.checkers_games[game_id] = session
        return session

    def play_checkers_move(
        self, game_id: str, user_id: str, fr: int, fc: int, tr: int, tc: int
    ) -> tuple[Optional[CheckersSession], Optional[str]]:
        game = self.checkers_games.get(game_id)
        if not game or user_id not in game.players:
            return None, "Игра не найдена."
        if game.winner_id is not None:
            return None, "Партия уже завершена."
        my_color = game.colors[user_id]
        if game.turn_color != my_color:
            return None, "Сейчас ход соперника."

        legal_map, must_capture = _checkers_legal_moves(game.board, my_color, game.chain_pos)
        allowed = legal_map.get(f"{fr},{fc}", [])
        if [tr, tc] not in allowed:
            return None, "Нужно рубить!" if must_capture else "Невозможный ход."

        piece = game.board[fr][fc]
        if not piece:
            return None, "Шашка не найдена."

        opp_color = "b" if my_color == "w" else "w"
        did_capture = False

        if must_capture:
            caps = _checker_captures_from(game.board, fr, fc)
            matched = next((c for c in caps if c[0] == tr and c[1] == tc), None)
            if not matched:
                return None, "Некорректное взятие."
            _, _, cap_r, cap_c = matched
            game.board[cap_r][cap_c] = None
            did_capture = True

        game.board[fr][fc] = None
        # Promotion to King on last rank (even mid-capture chain in Russian draughts!)
        if piece == "w" and tr == 0:
            piece = "W"
        elif piece == "b" and tr == 7:
            piece = "B"
        game.board[tr][tc] = piece
        game.last_move = {"from": [fr, fc], "to": [tr, tc]}

        if did_capture and _checker_captures_from(game.board, tr, tc):
            # Continue mandatory multi-jump with the same piece
            game.chain_pos = (tr, tc)
            return game, None

        game.chain_pos = None
        game.turn_color = opp_color

        # Check win condition: opponent has no pieces or no legal moves
        opp_moves, _ = _checkers_legal_moves(game.board, opp_color, None)
        if not opp_moves:
            game.winner_id = user_id

        return game, None

    # -------- Closing & Cleanup --------
    def close_game(self, game_id: str, user_id: str) -> tuple[list[str], Optional[str], list[str]]:
        """Close an active game and return (other_player_ids, game_type, spectator_ids)."""
        stores = [
            (self.ttt_games, "tictactoe"),
            (self.bs_games, "battleship"),
            (self.chess_games, "chess"),
            (self.checkers_games, "checkers"),
            (self.durak_games, "durak"),
            (self.crocodile_games, "crocodile"),
        ]
        for store, gtype in stores:
            if game_id in store:
                g = store[game_id]
                if user_id in g.players:
                    store.pop(game_id)
                    others = [pid for pid in g.players if pid != user_id]
                    return others, gtype, list(g.spectators)
        return [], None, []

    def cleanup_user(self, user_id: str) -> tuple[list[tuple[str, str, str]], list[tuple[str, str, str]]]:
        """Remove invites, games, and spectator memberships involving user_id.

        Returns (player_notifications, spectator_notifications) as lists of (target_id, game_id, game_type).
        """
        player_notify: list[tuple[str, str, str]] = []
        spectator_notify: list[tuple[str, str, str]] = []

        for inv_id, inv in list(self.invites.items()):
            if inv.from_id == user_id or inv.to_id == user_id:
                del self.invites[inv_id]
                other = inv.to_id if inv.from_id == user_id else inv.from_id
                player_notify.append((other, inv_id, "invite_cancelled"))

        for mid, minv in list(self.multi_invites.items()):
            if user_id == minv.host_id:
                del self.multi_invites[mid]
                for other in minv.all_involved_ids():
                    if other != user_id:
                        player_notify.append((other, mid, "invite_cancelled"))
            elif user_id in minv.invited_ids:
                minv.accepted.discard(user_id)
                minv.declined.add(user_id)
                if len(minv.pending_ids()) == 0 and len(minv.active_participants()) < 2:
                    del self.multi_invites[mid]
                    for other in minv.all_involved_ids():
                        if other != user_id:
                            player_notify.append((other, mid, "invite_cancelled"))

        stores = [
            (self.ttt_games, "tictactoe"),
            (self.bs_games, "battleship"),
            (self.chess_games, "chess"),
            (self.checkers_games, "checkers"),
            (self.durak_games, "durak"),
            (self.crocodile_games, "crocodile"),
        ]
        for store, gtype in stores:
            for gid, g in list(store.items()):
                g.spectators.discard(user_id)
                if user_id in g.players:
                    del store[gid]
                    for other in g.players:
                        if other != user_id:
                            player_notify.append((other, gid, gtype))
                    for sid in g.spectators:
                        spectator_notify.append((sid, gid, gtype))

        return player_notify, spectator_notify
