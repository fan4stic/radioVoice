import { KatanaParryGame, KatanaPreviewStage, KATANA_SHOP } from "/static/js/katana.js?v=23";
import { DoomGame } from "/static/js/doom.js?v=23";
import { DOOM_LEVELS } from "/static/js/doom_levels.js?v=23";
import { createBoard8Svg, createChessPieceSvg, createCheckerPieceSvg } from "/static/js/board_svg.js?v=23";
import { renderDurakTable, CrocodileViewController } from "/static/js/party_ui.js?v=23";

const BS_COLS = ["А", "Б", "В", "Г", "Д", "Е", "Ж", "З", "И", "К"];
const BOARD8_COLS = ["a", "b", "c", "d", "e", "f", "g", "h"];
const GAME_TITLES = {
  tictactoe: "Крестики-нолики",
  battleship: "Морской бой",
  chess: "Шахматы",
  checkers: "Шашки",
  durak: "Дурак",
  crocodile: "Крокодил",
};
const GAME_ACCUSATIVE = {
  tictactoe: "крестики-нолики",
  battleship: "морской бой",
  chess: "шахматы",
  checkers: "шашки",
  durak: "Дурака",
  crocodile: "Крокодила",
};
const BS_FLEET_TEMPLATE = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
const RAND_SHAPES = ["star", "circle", "square", "triangle"];

function createRandomizerShapeSvg(shape) {
  const svg = svgEl("svg", {
    viewBox: "0 0 90 90",
    width: 84,
    height: 84,
    fill: "none",
    stroke: "#16223e",
    "stroke-width": "3.6",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  if (shape === "star") {
    svg.appendChild(
      svgEl("path", {
        d: "M 46 10 L 55 34 L 80 35 L 60 51 L 67 77 L 45 61 L 23 76 L 31 50 L 11 36 L 36 34 Z",
      })
    );
  } else if (shape === "circle") {
    svg.appendChild(
      svgEl("path", {
        d: "M 46 13 C 68 12, 80 29, 76 51 C 72 72, 49 80, 29 73 C 12 66, 10 38, 22 23 C 30 14, 39 12, 49 14",
      })
    );
  } else if (shape === "square") {
    svg.appendChild(
      svgEl("path", {
        d: "M 16 17 C 37 15, 57 17, 74 16 C 75 38, 73 58, 74 74 C 52 75, 34 73, 15 74 C 17 54, 15 35, 16 17 Z",
      })
    );
  } else {
    svg.appendChild(
      svgEl("path", {
        d: "M 46 13 C 58 34, 68 54, 78 74 C 55 75, 33 73, 12 75 C 23 54, 34 34, 46 13 Z",
      })
    );
  }
  return svg;
}

function createRandomizerFrameSvg() {
  const svg = svgEl("svg", {
    viewBox: "0 0 460 160",
    class: "rand-frame-svg",
    fill: "none",
    stroke: "#16223e",
    "stroke-width": "3.4",
    "stroke-linecap": "round",
  });
  svg.appendChild(svgEl("path", { d: "M 8 14 C 150 10, 310 17, 452 12" }));
  svg.appendChild(svgEl("path", { d: "M 10 146 C 154 150, 306 142, 450 148" }));
  svg.appendChild(svgEl("path", { d: "M 155 12 C 152 56, 158 104, 154 148" }));
  svg.appendChild(svgEl("path", { d: "M 306 13 C 309 58, 303 102, 307 147" }));
  return svg;
}

// ---------- Hand-Drawn Fountain-Pen Ink SVG Helpers ----------
function svgEl(tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function wobblyLinePath(x1, y1, x2, y2, seed) {
  const wobble = ((seed * 37) % 5) - 2;
  const mx = (x1 + x2) / 2 + (y1 === y2 ? 0 : wobble * 0.65);
  const my = (y1 + y2) / 2 + (x1 === x2 ? 0 : wobble * 0.65);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function createHandGridSvg(size, divisions, thickEvery = 0) {
  const svg = svgEl("svg", {
    viewBox: `0 0 ${size} ${size}`,
    class: "sudoku-svg-lines",
    fill: "none",
    "stroke-linecap": "round",
  });
  const step = size / divisions;
  for (let i = 0; i <= divisions; i++) {
    const isOuter = i === 0 || i === divisions;
    const isThick = isOuter || (thickEvery > 0 && i % thickEvery === 0);
    const pos = Math.max(1.5, Math.min(size - 1.5, i * step));

    // Horizontal
    svg.appendChild(
      svgEl("path", {
        d: wobblyLinePath(1.5, pos, size - 1.5, pos, i + 1),
        stroke: isThick ? "#141e38" : "rgba(22, 34, 62, 0.5)",
        "stroke-width": isThick ? "2.6" : "1.2",
      })
    );
    // Vertical
    svg.appendChild(
      svgEl("path", {
        d: wobblyLinePath(pos, 1.5, pos, size - 1.5, i + 17),
        stroke: isThick ? "#141e38" : "rgba(22, 34, 62, 0.5)",
        "stroke-width": isThick ? "2.6" : "1.2",
      })
    );
  }
  return svg;
}

function createTttGridSvg() {
  const svg = svgEl("svg", {
    viewBox: "0 0 282 282",
    class: "sudoku-svg-lines",
    fill: "none",
    stroke: "#16223e",
    "stroke-width": "3.4",
    "stroke-linecap": "round",
  });
  svg.appendChild(svgEl("path", { d: "M 94 10 C 91 96, 97 188, 93 272" }));
  svg.appendChild(svgEl("path", { d: "M 188 12 C 191 98, 185 186, 189 270" }));
  svg.appendChild(svgEl("path", { d: "M 10 95 C 96 92, 188 97, 272 93" }));
  svg.appendChild(svgEl("path", { d: "M 12 188 C 98 191, 186 185, 270 189" }));
  return svg;
}

function createInkMarkSvg(mark, size = 56) {
  const svg = svgEl("svg", {
    viewBox: "0 0 60 60",
    width: size,
    height: size,
    fill: "none",
    stroke: "#16223e",
    "stroke-width": "4.2",
    "stroke-linecap": "round",
  });
  if (mark === "X") {
    svg.appendChild(svgEl("path", { d: "M 12 13 C 24 25, 36 37, 48 48" }));
    svg.appendChild(svgEl("path", { d: "M 47 11 C 35 24, 24 36, 13 49" }));
  } else {
    svg.appendChild(
      svgEl("path", {
        d: "M 31 11 C 45 10, 52 24, 48 37 C 44 50, 26 53, 16 44 C 7 35, 11 16, 26 12 C 30 11, 33 11, 35 12",
      })
    );
  }
  return svg;
}

function createBsMarkSvg(kind) {
  const isHit = kind === "hit";
  const svg = svgEl("svg", {
    viewBox: "0 0 30 30",
    width: 24,
    height: 24,
    fill: "none",
    class: `bs-mark-svg ${isHit ? "is-hit" : "is-miss"}`,
    "stroke-linecap": "round",
  });
  if (isHit) {
    svg.appendChild(svgEl("path", { d: "M 6 6 C 12 12, 18 18, 24 24", "stroke-width": "3.2" }));
    svg.appendChild(svgEl("path", { d: "M 24 6 C 18 12, 12 18, 6 24", "stroke-width": "3.2" }));
  } else {
    svg.appendChild(svgEl("circle", { cx: 15, cy: 15, r: 3.8 }));
  }
  return svg;
}

// ---------- Randomized Classic 9x9 Sudoku Generator ----------
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateSudokuPuzzle() {
  const board = Array.from({ length: 9 }, () => Array(9).fill(0));

  function canPlace(r, c, num) {
    for (let i = 0; i < 9; i++) {
      if (board[r][i] === num || board[i][c] === num) return false;
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        if (board[br + dr][bc + dc] === num) return false;
      }
    }
    return true;
  }

  function solve(pos = 0) {
    if (pos === 81) return true;
    const r = Math.floor(pos / 9);
    const c = pos % 9;
    for (const num of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
      if (canPlace(r, c, num)) {
        board[r][c] = num;
        if (solve(pos + 1)) return true;
        board[r][c] = 0;
      }
    }
    return false;
  }

  solve(0);
  const solution = board.map((row) => row.slice());
  const puzzle = board.map((row) => row.slice());

  // Remove 44 random cells -> ~37 randomized clues every launch
  const indices = shuffle(Array.from({ length: 81 }, (_, i) => i));
  for (let i = 0; i < 44; i++) {
    const idx = indices[i];
    puzzle[Math.floor(idx / 9)][idx % 9] = 0;
  }

  return { puzzle, solution };
}

// ---------- Battleship Placement Helpers ----------
function canPlaceShip(placedShips, r, c, length, horiz, ignoreId = null) {
  const occupied = new Set();
  for (const s of placedShips) {
    if (ignoreId !== null && s.id === ignoreId) continue;
    for (let k = 0; k < s.length; k++) {
      const sr = s.horiz ? s.r : s.r + k;
      const sc = s.horiz ? s.c + k : s.c;
      occupied.add(`${sr},${sc}`);
    }
  }
  for (let k = 0; k < length; k++) {
    const cr = horiz ? r : r + k;
    const cc = horiz ? c + k : c;
    if (cr < 0 || cr > 9 || cc < 0 || cc > 9) return false;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (occupied.has(`${cr + dr},${cc + dc}`)) return false;
      }
    }
  }
  return true;
}

function autoPlaceFleet() {
  for (let attempt = 0; attempt < 60; attempt++) {
    const placed = [];
    let ok = true;
    for (let i = 0; i < BS_FLEET_TEMPLATE.length; i++) {
      const length = BS_FLEET_TEMPLATE[i];
      let found = false;
      for (let t = 0; t < 120; t++) {
        const horiz = Math.random() < 0.5;
        const r = Math.floor(Math.random() * 10);
        const c = Math.floor(Math.random() * 10);
        if (canPlaceShip(placed, r, c, length, horiz)) {
          placed.push({ id: i, length, r, c, horiz });
          found = true;
          break;
        }
      }
      if (!found) {
        ok = false;
        break;
      }
    }
    if (ok) return placed;
  }
  return [];
}

// ---------- Main Tabletop Paper Games Manager ----------
export class GamesController {
  constructor(options) {
    this.sendWS = options.sendWS;
    this.playSound = options.playSound;
    this.onToast = options.onToast;
    this.getUserName = options.getUserName || (() => "guest");

    this.channelId = null;
    this.members = [];
    this.selfId = null;

    // Active game sheet state
    this.mode = null; // null | 'sudoku' | 'randomizer' | 'katana' | 'pick_opponent' | 'waiting_invite' | 'tictactoe' | 'battleship'
    this.pendingGameType = null;
    this.pendingInviteId = null;
    this.activeGameId = null;
    this.incomingInvite = null;

    // Sudoku state
    this.sudoku = null;

    // Randomizer state
    this.randSpinning = false;
    this.randTimers = [];
    this.randReels = ["star", "square", "triangle"];

    // Katana parry & DOOM game instances
    this.katanaGame = null;
    this.katanaPreview = null;
    this.doomGame = null;

    // Tic-Tac-Toe state
    this.tttState = null;

    // Chess state
    this.chessState = null;
    this.chessSelected = null; // { r, c }
    this.chessPromoPending = null; // { fr, fc, tr, tc }

    // Checkers state
    this.checkersState = null;
    this.checkersSelected = null; // { r, c }

    // Durak & Crocodile & Multi-invite state
    this.durakState = null;
    this.durakSelectedCardId = null;
    this.crocState = null;
    this.crocView = new CrocodileViewController({
      sendWS: (p) => this.sendWS?.(p),
      playSound: (k) => this.playSound?.(k),
    });
    this.multiSelectedIds = new Set();

    // Spectate state
    this.spectateGameId = null;
    this.spectateState = null;

    // Server-synced persistent player profile (records, cosmetics, DOOM, randomizer)
    this.serverProfile = null;
    this._migratedProfile = false;

    // Battleship state
    this.bsState = null;
    this.bsPlaced = []; // [{ id, length, r, c, horiz }]
    this.bsDock = [];   // [{ id, length }]
    this.bsDrag = null; // { id, length, horiz, fromGrid, prevPos, ghostEl, hoverCell }
    this.bsTurnDelayTimer = null;
    this.bsForcedView = null; // 'enemy' | 'self' | null (brief beat after miss)

    this.el = {
      pile: document.getElementById("game-papers-pile"),
      pickerOverlay: document.getElementById("game-picker-overlay"),
      sheetWindow: document.getElementById("game-sheet-window"),
      sheetDrag: document.getElementById("game-sheet-drag"),
      sheetTitle: document.getElementById("game-sheet-title"),
      sheetClose: document.getElementById("btn-game-sheet-close"),
      sheetBody: document.getElementById("game-sheet-body"),
      stamp: document.getElementById("game-stamp"),
      stampText: document.getElementById("game-stamp-text"),
      inviteWindow: document.getElementById("game-invite-window"),
      inviteDrag: document.getElementById("game-invite-drag"),
      inviteBody: document.getElementById("game-invite-body"),
      spectateSecondWin: document.getElementById("game-spectate-bs-second"),
      spectateSecondDrag: document.getElementById("game-spectate-second-drag"),
      spectateSecondTitle: document.getElementById("game-spectate-second-title"),
      spectateSecondClose: document.getElementById("btn-game-spectate-second-close"),
      spectateSecondBody: document.getElementById("game-spectate-second-body"),
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.el.pile.addEventListener("click", () => {
      if (!this.channelId) return;
      this.openPicker();
    });

    // Click outside the 3 sheets -> fly back to pile
    this.el.pickerOverlay.addEventListener("click", (e) => {
      if (e.target === this.el.pickerOverlay || e.target.classList.contains("picker-cards-row")) {
        this.closePicker();
      }
    });

    this.el.pickerOverlay.querySelectorAll("[data-pick-game]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const game = btn.dataset.pickGame;
        this.closePicker(true);
        if (game === "sudoku") {
          this.openSudoku();
        } else if (game === "randomizer") {
          this.openRandomizer();
        } else if (game === "katana") {
          this.openKatana();
        } else if (game === "doom") {
          this.openDoom();
        } else {
          this.openOpponentPicker(game);
        }
      });
    });

    this.el.sheetClose.addEventListener("click", () => this.closeActiveSheet(true));
    if (this.el.spectateSecondClose) {
      this.el.spectateSecondClose.addEventListener("click", () => this.closeActiveSheet(true));
    }

    // Drag-to-move for main sheet, incoming invite sheet, and paired Battleship spectate sheet
    this._makeDraggable(this.el.sheetWindow, this.el.sheetDrag);
    this._makeDraggable(this.el.inviteWindow, this.el.inviteDrag);
    if (this.el.spectateSecondWin && this.el.spectateSecondDrag) {
      this._makeDraggable(this.el.spectateSecondWin, this.el.spectateSecondDrag);
    }

    // Keyboard: Sudoku digits & Battleship 'R' rotation
    document.addEventListener("keydown", (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "Escape") {
        if (!this.el.pickerOverlay.classList.contains("hidden")) {
          this.closePicker();
          return;
        }
      }

      // Rotate ship with R (works on both EN 'R' and RU 'К' via e.code)
      if (e.code === "KeyR" && this.bsDrag) {
        e.preventDefault();
        this.bsDrag.horiz = !this.bsDrag.horiz;
        this._updateBsDragGhost();
        this._updateBsHoverPreview();
        return;
      }

      // Sudoku keyboard input (pen + pencil notes mode, N/Space toggles notes, Shift+digit toggles note)
      if (this.mode === "sudoku" && this.sudoku && !this.sudoku.won) {
        if (e.code === "KeyN" || e.code === "Space") {
          e.preventDefault();
          this.sudoku.notesMode = !this.sudoku.notesMode;
          this._renderSudoku();
          return;
        }
        if (this.sudoku.selected) {
          const digitMatch = e.code.match(/^Digit([1-9])$/) || e.code.match(/^Numpad([1-9])$/);
          if (digitMatch) {
            e.preventDefault();
            const d = Number(digitMatch[1]);
            const asNote = this.sudoku.notesMode || e.shiftKey;
            this._applySudokuInput(this.sudoku.selected.r, this.sudoku.selected.c, d, asNote);
          } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
            e.preventDefault();
            this._clearSudokuCell(this.sudoku.selected.r, this.sudoku.selected.c);
          }
        }
      }
    });

    // Global mouse move / up for Battleship ship drag-and-drop
    document.addEventListener("mousemove", (e) => this._onBsMouseMove(e));
    document.addEventListener("mouseup", (e) => this._onBsMouseUp(e));
  }

  _makeDraggable(winEl, handleEl) {
    let dragging = false;
    let ox = 0;
    let oy = 0;

    handleEl.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      const rect = winEl.getBoundingClientRect();
      winEl.style.transform = "rotate(-0.5deg)";
      winEl.style.left = `${rect.left}px`;
      winEl.style.top = `${rect.top}px`;
      ox = e.clientX - rect.left;
      oy = e.clientY - rect.top;
    });

    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const left = Math.max(8, Math.min(window.innerWidth - 100, e.clientX - ox));
      const top = Math.max(48, Math.min(window.innerHeight - 80, e.clientY - oy));
      winEl.style.left = `${left}px`;
      winEl.style.top = `${top}px`;
    });

    document.addEventListener("mouseup", () => {
      dragging = false;
    });
  }

  setServerProfile(profile, allowMigrate = false) {
    if (!profile || typeof profile !== "object") return;
    this.serverProfile = profile;
    // Mirror server profile to localStorage cache so UI & offline fallback stay in sync
    if (profile.katana) {
      this._saveKatanaProfileLocal(profile.katana);
    }
    if (profile.randomizer && typeof profile.randomizer.score === "number") {
      try {
        localStorage.setItem(this._getRandScoreKey(), String(profile.randomizer.score));
      } catch {
        // ignore
      }
    }
    if (profile.doom && Array.isArray(profile.doom.beaten)) {
      try {
        localStorage.setItem(this._doomBeatenKey(), JSON.stringify(profile.doom.beaten));
      } catch {
        // ignore
      }
    }

    // One-time safe migration: if this browser already had local records before server DB was added, upload them once!
    if (allowMigrate && !this._migratedProfile) {
      this._migratedProfile = true;
      const localKatana = this._readKatanaLocalRaw();
      const localRand = Number(localStorage.getItem(this._getRandScoreKey()) || 0) || 0;
      let localDoom = [];
      try {
        const parsed = JSON.parse(localStorage.getItem(this._doomBeatenKey()) || "[]");
        if (Array.isArray(parsed)) localDoom = parsed;
      } catch {
        localDoom = [];
      }
      const hasLocalData =
        localKatana.bestScore > 0 ||
        localKatana.totalPoints > 0 ||
        localRand > 0 ||
        localDoom.length > 0;
      if (hasLocalData) {
        this.sendWS?.({
          type: "profile_migrate",
          profile: {
            katana: localKatana,
            randomizer: { score: localRand },
            doom: { beaten: localDoom },
          },
        });
      }
    }

    // Live-refresh Randomizer score banner if open
    const randDisp = document.getElementById("rand-score-display");
    if (randDisp && this.mode === "randomizer") {
      randDisp.textContent = `Счёт: ${this._loadRandScore()}`;
    }
  }

  setFrequencyContext(channelId, members, selfId) {
    const prevChannel = this.channelId;
    this.channelId = channelId;
    this.members = members || [];
    this.selfId = selfId;

    const active = Boolean(channelId);
    this.el.pile.disabled = !active;
    this.el.pile.classList.toggle("is-active", active);
    this.el.pile.title = active
      ? "Открыть листки с играми (Крестики-нолики, Морской бой, Судоку)"
      : "Зайдите на частоту, чтобы открыть листки с играми";

    if (prevChannel && prevChannel !== channelId) {
      this.closePicker(true);
      this.closeActiveSheet(false);
      this.closeIncomingInvite();
    } else if (this.mode === "pick_opponent") {
      this._renderOpponentPicker();
    }
  }

  openPicker() {
    this.el.pickerOverlay.classList.remove("hidden", "is-closing");
    this.playSound?.("page");
  }

  closePicker(instant = false) {
    if (this.el.pickerOverlay.classList.contains("hidden")) return;
    if (instant) {
      this.el.pickerOverlay.classList.add("hidden");
      this.el.pickerOverlay.classList.remove("is-closing");
      return;
    }
    this.el.pickerOverlay.classList.add("is-closing");
    this.playSound?.("page");
    setTimeout(() => {
      this.el.pickerOverlay.classList.add("hidden");
      this.el.pickerOverlay.classList.remove("is-closing");
    }, 210);
  }

  _showSheetWindow(title) {
    this.el.sheetTitle.textContent = title;
    this.el.stamp.classList.add("hidden");
    this.el.sheetWindow.classList.remove("hidden");
    this.playSound?.("page");
  }

  _showStamp(text) {
    this.el.stampText.textContent = text;
    this.el.stamp.classList.remove("hidden");
    this.playSound?.("knob");
  }

  closeActiveSheet(notifyServer = true) {
    this._cancelBsDrag();
    this._stopRandomizerTimers();
    if (this.katanaGame) {
      this.katanaGame.destroy();
      this.katanaGame = null;
    }
    if (this.katanaPreview) {
      this.katanaPreview.destroy();
      this.katanaPreview = null;
    }
    if (this.doomGame) {
      this.doomGame.destroy();
      this.doomGame = null;
    }
    this.crocView?.destroy();
    this.el.sheetWindow.classList.remove("is-wide-sheet", "is-spectate-bs-left");
    this.el.sheetWindow.style.left = "";
    this.el.sheetWindow.style.top = "";
    this.el.sheetWindow.style.transform = "";
    if (this.el.spectateSecondWin) {
      this.el.spectateSecondWin.classList.add("hidden");
      this.el.spectateSecondWin.style.left = "";
      this.el.spectateSecondWin.style.top = "";
      this.el.spectateSecondWin.style.transform = "";
      this.el.spectateSecondBody.innerHTML = "";
    }
    if (this.bsTurnDelayTimer) {
      clearTimeout(this.bsTurnDelayTimer);
      this.bsTurnDelayTimer = null;
    }

    if (notifyServer) {
      if (this.spectateGameId) {
        this.sendWS?.({ type: "game_spectate_stop", game_id: this.spectateGameId });
      }
      const gid = this.activeGameId || this.pendingInviteId;
      if (gid) {
        this.sendWS?.({ type: "game_close", game_id: gid });
      }
    }

    this.mode = null;
    this.pendingGameType = null;
    this.pendingInviteId = null;
    this.activeGameId = null;
    this.spectateGameId = null;
    this.spectateState = null;
    this.sudoku = null;
    this.randSpinning = false;
    this.tttState = null;
    this.chessState = null;
    this.chessSelected = null;
    this.chessPromoPending = null;
    this.checkersState = null;
    this.checkersSelected = null;
    this.durakState = null;
    this.durakSelectedCardId = null;
    this.crocState = null;
    this.multiSelectedIds.clear();
    this.bsState = null;
    this.bsForcedView = null;
    this.el.stamp.classList.add("hidden");
    this.el.sheetWindow.classList.add("hidden");
    this.el.sheetBody.innerHTML = "";
  }

  closeIncomingInvite() {
    this.incomingInvite = null;
    this.el.inviteWindow.classList.add("hidden");
    this.el.inviteBody.innerHTML = "";
  }

  // ==================== SERVER GAME EVENTS ====================
  handleServerMessage(data) {
    switch (data.type) {
      case "game_invite_sent": {
        this.pendingInviteId = data.invite_id;
        this.mode = "waiting_invite";
        this._renderWaitingInvite(data.to_name, data.game_type);
        break;
      }

      case "game_invite_received": {
        this.incomingInvite = data;
        this._renderIncomingInvite(data);
        break;
      }

      case "game_invite_declined": {
        if (data.partial) {
          this.onToast?.(`${data.by_name} отказался(ась) от игры.`, "info");
          break;
        }
        if (this.pendingInviteId === data.invite_id) {
          this.pendingInviteId = null;
          this.onToast?.(`${data.by_name} отказался(ась) от игры.`, "info");
          this.closeActiveSheet(false);
        }
        break;
      }

      case "game_lobby_update": {
        this.closeIncomingInvite();
        this.pendingInviteId = data.invite_id;
        this.mode = "waiting_invite";
        this._renderMultiLobby(data);
        break;
      }

      case "game_croc_draw": {
        if (this.activeGameId === data.game_id || this.spectateGameId === data.game_id) {
          this.crocView?.appendSegments(data.segments);
        }
        break;
      }

      case "game_croc_fill": {
        if (this.activeGameId === data.game_id || this.spectateGameId === data.game_id) {
          this.crocView?.applyRemoteFill(data);
        }
        break;
      }

      case "game_croc_guess_added": {
        if (this.activeGameId === data.game_id || this.spectateGameId === data.game_id) {
          this.crocView?.appendGuess(data.guess);
        }
        break;
      }

      case "game_croc_clear": {
        if (this.activeGameId === data.game_id || this.spectateGameId === data.game_id) {
          this.crocView?.clearRemote();
        }
        break;
      }

      case "game_state": {
        this.closeIncomingInvite();
        if (this.spectateGameId) {
          this.sendWS?.({ type: "game_spectate_stop", game_id: this.spectateGameId });
          this.spectateGameId = null;
          this.spectateState = null;
          this.el.sheetWindow.classList.remove("is-spectate-bs-left");
          this.el.spectateSecondWin?.classList.add("hidden");
        }
        this.pendingInviteId = null;
        this.activeGameId = data.game_id;
        if (data.game_type === "tictactoe") {
          this.mode = "tictactoe";
          this.tttState = data;
          this._renderTicTacToe();
        } else if (data.game_type === "battleship") {
          const prevPhase = this.bsState?.phase;
          const prevTurn = this.bsState?.is_your_turn;
          this.mode = "battleship";
          this.bsState = data;

          if (data.phase === "placement" && prevPhase !== "placement") {
            this.bsPlaced = [];
            this.bsDock = BS_FLEET_TEMPLATE.map((length, idx) => ({ id: idx, length }));
          }

          if (
            prevPhase === "battle" &&
            data.phase === "battle" &&
            prevTurn !== data.is_your_turn &&
            data.last_shot?.result === "miss"
          ) {
            this.bsForcedView = prevTurn ? "enemy" : "self";
            this._renderBattleship();
            if (this.bsTurnDelayTimer) clearTimeout(this.bsTurnDelayTimer);
            this.bsTurnDelayTimer = window.setTimeout(() => {
              this.bsTurnDelayTimer = null;
              this.bsForcedView = null;
              if (this.mode === "battleship") {
                this.playSound?.("page");
                this._renderBattleship();
              }
            }, 750);
          } else {
            this.bsForcedView = null;
            this._renderBattleship();
          }
        } else if (data.game_type === "chess") {
          this.mode = "chess";
          this.chessState = data;
          this.chessSelected = null;
          this.chessPromoPending = null;
          this._renderChess();
        } else if (data.game_type === "checkers") {
          this.mode = "checkers";
          this.checkersState = data;
          this.checkersSelected = data.chain_pos
            ? { r: data.chain_pos[0], c: data.chain_pos[1] }
            : null;
          this._renderCheckers();
        } else if (data.game_type === "durak") {
          this.mode = "durak";
          this.durakState = data;
          this.durakSelectedCardId = null;
          this._renderDurak();
        } else if (data.game_type === "crocodile") {
          this.mode = "crocodile";
          this.crocState = data;
          this._renderCrocodile();
        }
        break;
      }

      case "game_spectate_state": {
        if (!this.spectateGameId || this.spectateGameId === data.game_id) {
          this.mode = "spectate";
          this.spectateGameId = data.game_id;
          this.spectateState = data;
          this._renderSpectate();
        }
        break;
      }

      case "game_spectate_closed": {
        if (this.spectateGameId === data.game_id) {
          this.onToast?.(data.reason || "Партия завершена.", "info");
          this.closeActiveSheet(false);
        }
        break;
      }

      case "game_closed": {
        if (this.incomingInvite && this.incomingInvite.invite_id === data.game_id) {
          this.closeIncomingInvite();
        }
        if (this.activeGameId === data.game_id || this.pendingInviteId === data.game_id) {
          this.onToast?.(data.reason || "Игра закрыта.", "info");
          this.closeActiveSheet(false);
        }
        break;
      }

      default:
        break;
    }
  }

  // ==================== OPPONENT PICKER & INVITE ====================
  openOpponentPicker(gameType) {
    this.closeActiveSheet(true);
    this.mode = "pick_opponent";
    this.pendingGameType = gameType;
    this._renderOpponentPicker();
  }

  _renderOpponentPicker() {
    const title = GAME_TITLES[this.pendingGameType] || "Игра";
    const isMulti = this.pendingGameType === "durak" || this.pendingGameType === "crocodile";
    this._showSheetWindow(title);
    this.el.sheetBody.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    heading.textContent = isMulti
      ? "Выберите друзей на частоте (можно нескольких):"
      : "Выберите соперника на частоте:";
    this.el.sheetBody.appendChild(heading);

    const others = this.members.filter((m) => m.id !== this.selfId);
    if (others.length === 0) {
      const note = document.createElement("div");
      note.className = "hand-note";
      note.textContent = "На этой частоте пока никого нет. Позовите друга на ту же частоту!";
      this.el.sheetBody.appendChild(note);
      return;
    }

    if (isMulti) {
      const maxPick = this.pendingGameType === "durak" ? 5 : 7;
      // Keep only currently present friends in multiSelectedIds
      const validIds = new Set(others.map((o) => o.id));
      for (const id of [...this.multiSelectedIds]) {
        if (!validIds.has(id)) this.multiSelectedIds.delete(id);
      }

      const list = document.createElement("div");
      list.className = "hand-opponent-list";
      for (const friend of others) {
        const checked = this.multiSelectedIds.has(friend.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `hand-opponent-btn ${checked ? "is-checked" : ""}`;
        btn.innerHTML = `<span></span><span class="multi-check-mark">${checked ? "✓" : "○"}</span>`;
        btn.firstChild.textContent = friend.name;
        btn.addEventListener("click", () => {
          if (this.multiSelectedIds.has(friend.id)) {
            this.multiSelectedIds.delete(friend.id);
          } else if (this.multiSelectedIds.size < maxPick) {
            this.multiSelectedIds.add(friend.id);
          }
          this._renderOpponentPicker();
        });
        list.appendChild(btn);
      }
      this.el.sheetBody.appendChild(list);

      const inviteBtn = document.createElement("button");
      inviteBtn.type = "button";
      inviteBtn.className = "hand-btn";
      inviteBtn.disabled = this.multiSelectedIds.size === 0;
      inviteBtn.textContent = `Пригласить (${this.multiSelectedIds.size})`;
      inviteBtn.addEventListener("click", () => {
        if (this.multiSelectedIds.size === 0) return;
        this.sendWS?.({
          type: "game_invite",
          game_type: this.pendingGameType,
          target_ids: [...this.multiSelectedIds],
        });
      });
      this.el.sheetBody.appendChild(inviteBtn);
      return;
    }

    const list = document.createElement("div");
    list.className = "hand-opponent-list";
    for (const friend of others) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hand-opponent-btn";
      btn.innerHTML = `<span></span><span>→</span>`;
      btn.firstChild.textContent = friend.name;
      btn.addEventListener("click", () => {
        this.sendWS?.({
          type: "game_invite",
          game_type: this.pendingGameType,
          target_id: friend.id,
        });
      });
      list.appendChild(btn);
    }
    this.el.sheetBody.appendChild(list);
  }

  _renderMultiLobby(lobby) {
    const title = GAME_TITLES[lobby.game_type] || "Игра";
    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetTitle.textContent = title;
    if (wasHidden) this._showSheetWindow(title);
    this.el.sheetBody.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    heading.textContent = "Ждём, пока все игроки согласятся...";
    this.el.sheetBody.appendChild(heading);

    const list = document.createElement("div");
    list.className = "hand-opponent-list";
    for (const m of lobby.members || []) {
      const row = document.createElement("div");
      row.className = "hand-opponent-btn is-static";
      const nameSpan = document.createElement("span");
      nameSpan.textContent = m.name;
      const stSpan = document.createElement("span");
      stSpan.textContent = m.status === "host" ? "Организатор ✓" : m.status === "accepted" ? "Готов ✓" : "Ждём...";
      row.append(nameSpan, stSpan);
      list.appendChild(row);
    }
    this.el.sheetBody.appendChild(list);
  }

  _renderWaitingInvite(targetName, gameType) {
    const title = GAME_TITLES[gameType] || "Игра";
    this._showSheetWindow(title);
    this.el.sheetBody.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    heading.textContent = `Ждём ответа от ${targetName}...`;

    const note = document.createElement("div");
    note.className = "hand-note";
    note.textContent = "Листок с приглашением уже у него на столе.";

    this.el.sheetBody.append(heading, note);
  }

  _renderIncomingInvite(inv) {
    const gameLabel = GAME_ACCUSATIVE[inv.game_type] || "игру";
    this.el.inviteBody.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    const countSuffix = inv.player_count && inv.player_count > 2 ? ` (${inv.player_count} чел.)` : "";
    heading.textContent = `${inv.from_name} зовёт сыграть в ${gameLabel}${countSuffix}!`;

    const row = document.createElement("div");
    row.className = "hand-yesno-row";

    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "hand-btn";
    yesBtn.textContent = "Да";
    yesBtn.addEventListener("click", () => {
      this.closeActiveSheet(true);
      this.sendWS?.({ type: "game_invite_response", invite_id: inv.invite_id, accepted: true });
      this.closeIncomingInvite();
    });

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "hand-btn";
    noBtn.textContent = "Нет";
    noBtn.addEventListener("click", () => {
      this.sendWS?.({ type: "game_invite_response", invite_id: inv.invite_id, accepted: false });
      this.closeIncomingInvite();
    });

    row.append(yesBtn, noBtn);
    this.el.inviteBody.append(heading, row);
    this.el.inviteWindow.classList.remove("hidden");
    this.playSound?.("page");
  }

  // ==================== GAME 1: SUDOKU ====================
  openSudoku() {
    this.closeActiveSheet(true);
    this.mode = "sudoku";
    const { puzzle } = generateSudokuPuzzle();
    this.sudoku = {
      given: puzzle.map((row) => row.map((v) => v !== 0)),
      values: puzzle.map((row) => row.slice()),
      notes: Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set())),
      notesMode: false,
      selected: null,
      won: false,
    };
    this._showSheetWindow("Судоку");
    this._renderSudoku();
  }

  _hasSudokuConflict(r, c) {
    const val = this.sudoku.values[r][c];
    if (!val) return false;
    for (let i = 0; i < 9; i++) {
      if (i !== c && this.sudoku.values[r][i] === val) return true;
      if (i !== r && this.sudoku.values[i][c] === val) return true;
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        const rr = br + dr;
        const cc = bc + dc;
        if ((rr !== r || cc !== c) && this.sudoku.values[rr][cc] === val) return true;
      }
    }
    return false;
  }

  _prunePeerNotes(r, c, digit) {
    for (let i = 0; i < 9; i++) {
      this.sudoku.notes[r][i].delete(digit);
      this.sudoku.notes[i][c].delete(digit);
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        this.sudoku.notes[br + dr][bc + dc].delete(digit);
      }
    }
  }

  _applySudokuInput(r, c, digit, asNote) {
    if (!this.sudoku || this.sudoku.won || this.sudoku.given[r][c]) return;

    if (asNote) {
      // Pencil note mode: only toggle candidates on empty cells (clear ink value first if needed)
      if (this.sudoku.values[r][c] !== 0) {
        this.sudoku.values[r][c] = 0;
      }
      const cellNotes = this.sudoku.notes[r][c];
      if (cellNotes.has(digit)) cellNotes.delete(digit);
      else cellNotes.add(digit);
      this._renderSudoku();
      return;
    }

    this.sudoku.values[r][c] = digit;
    this.sudoku.notes[r][c].clear();
    this._prunePeerNotes(r, c, digit);

    let allFilled = true;
    let anyConflict = false;
    for (let rr = 0; rr < 9; rr++) {
      for (let cc = 0; cc < 9; cc++) {
        if (!this.sudoku.values[rr][cc]) allFilled = false;
        else if (this._hasSudokuConflict(rr, cc)) anyConflict = true;
      }
    }

    if (allFilled && !anyConflict) {
      this.sudoku.won = true;
      this.sudoku.selected = null;
      this._renderSudoku();
      this._showStamp("ПОБЕДА");
      return;
    }

    this._renderSudoku();
  }

  _clearSudokuCell(r, c) {
    if (!this.sudoku || this.sudoku.won || this.sudoku.given[r][c]) return;
    if (this.sudoku.values[r][c] !== 0) {
      this.sudoku.values[r][c] = 0;
    } else {
      this.sudoku.notes[r][c].clear();
    }
    this._renderSudoku();
  }

  _renderSudoku() {
    this.el.sheetBody.innerHTML = "";

    const wrap = document.createElement("div");
    wrap.className = "sudoku-wrap";
    wrap.appendChild(createHandGridSvg(432, 9, 3));

    const grid = document.createElement("div");
    grid.className = "sudoku-grid";

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sudoku-cell";
        const val = this.sudoku.values[r][c];
        const isGiven = this.sudoku.given[r][c];
        if (isGiven) btn.classList.add("is-given");
        if (
          this.sudoku.selected &&
          this.sudoku.selected.r === r &&
          this.sudoku.selected.c === c
        ) {
          btn.classList.add("is-selected");
        }
        if (val && !isGiven && this._hasSudokuConflict(r, c)) {
          btn.classList.add("is-conflict");
        }

        if (val) {
          btn.textContent = String(val);
        } else {
          const cellNotes = this.sudoku.notes[r][c];
          if (cellNotes && cellNotes.size > 0) {
            const notesGrid = document.createElement("div");
            notesGrid.className = "sudoku-notes-grid";
            for (let d = 1; d <= 9; d++) {
              const span = document.createElement("span");
              span.className = "sudoku-note-digit";
              span.textContent = cellNotes.has(d) ? String(d) : "";
              notesGrid.appendChild(span);
            }
            btn.appendChild(notesGrid);
          }
        }

        btn.addEventListener("click", () => {
          if (isGiven || this.sudoku.won) return;
          this.sudoku.selected = { r, c };
          this._renderSudoku();
        });
        grid.appendChild(btn);
      }
    }

    wrap.appendChild(grid);
    this.el.sheetBody.appendChild(wrap);

    // Mode toggle bar: Ink vs Pencil Notes
    const toolbar = document.createElement("div");
    toolbar.className = "sudoku-toolbar";

    const modeBtn = document.createElement("button");
    modeBtn.type = "button";
    modeBtn.className = `sudoku-mode-btn ${this.sudoku.notesMode ? "is-notes-on" : ""}`;
    modeBtn.title = "Переключить карандашные заметки (клавиша N или Пробел)";
    modeBtn.textContent = this.sudoku.notesMode
      ? "✎ Карандаш (заметки: ВКЛ)"
      : "✎ Заметки (карандаш)";
    modeBtn.addEventListener("click", () => {
      this.sudoku.notesMode = !this.sudoku.notesMode;
      this._renderSudoku();
    });
    toolbar.appendChild(modeBtn);
    this.el.sheetBody.appendChild(toolbar);

    // Handwritten digit input strip (works for both ink & pencil notes)
    const pad = document.createElement("div");
    pad.className = "sudoku-pad";
    for (let d = 1; d <= 9; d++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `sudoku-pad-btn ${this.sudoku.notesMode ? "is-pencil-pad" : ""}`;
      b.textContent = String(d);
      b.addEventListener("click", () => {
        if (this.sudoku.selected) {
          this._applySudokuInput(
            this.sudoku.selected.r,
            this.sudoku.selected.c,
            d,
            this.sudoku.notesMode
          );
        }
      });
      pad.appendChild(b);
    }
    const erase = document.createElement("button");
    erase.type = "button";
    erase.className = "sudoku-pad-btn";
    erase.textContent = "⌫";
    erase.title = "Стереть цифру или заметки";
    erase.addEventListener("click", () => {
      if (this.sudoku.selected) {
        this._clearSudokuCell(this.sudoku.selected.r, this.sudoku.selected.c);
      }
    });
    pad.appendChild(erase);
    this.el.sheetBody.appendChild(pad);

    const hint = document.createElement("div");
    hint.className = "hand-note";
    hint.textContent = this.sudoku.notesMode
      ? "Режим карандаша: нажимайте 1–9 для пометок кандидатов (N — обратно к чернилам)"
      : "1–9 — вписать чернилами · N или Shift+цифра — карандашные заметки";
    this.el.sheetBody.appendChild(hint);
  }

  // ==================== GAME 2: TIC-TAC-TOE ====================
  _renderTicTacToe() {
    const g = this.tttState;
    if (!g) return;

    if (this.el.sheetWindow.classList.contains("hidden")) {
      this._showSheetWindow("Крестики-нолики");
    } else {
      this.el.sheetTitle.textContent = "Крестики-нолики";
    }
    this.el.sheetBody.innerHTML = "";

    const status = document.createElement("div");
    status.className = "hand-heading";
    if (g.outcome === "win") status.textContent = `Вы обыграли ${g.opponent_name}!`;
    else if (g.outcome === "lose") status.textContent = `${g.opponent_name} победил(а)`;
    else if (g.outcome === "draw") status.textContent = "Ничья!";
    else status.textContent = g.is_your_turn ? "Твой ход!" : `Ход: ${g.opponent_name}`;
    this.el.sheetBody.appendChild(status);

    const wrap = document.createElement("div");
    wrap.className = "ttt-wrap";
    wrap.appendChild(createTttGridSvg());

    const grid = document.createElement("div");
    grid.className = "ttt-grid";
    for (let i = 0; i < 9; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ttt-cell";
      const val = g.board[i];
      if (val) {
        btn.appendChild(createInkMarkSvg(val, 72));
      }
      btn.disabled = !g.is_your_turn || Boolean(val) || Boolean(g.outcome);
      btn.addEventListener("click", () => {
        this.sendWS?.({ type: "game_ttt_move", game_id: g.game_id, cell: i });
      });
      grid.appendChild(btn);
    }
    wrap.appendChild(grid);
    this.el.sheetBody.appendChild(wrap);

    // Bottom-left: player's own hand-drawn figure
    const footer = document.createElement("div");
    footer.className = "ttt-footer";

    const myFig = document.createElement("div");
    myFig.className = "ttt-my-figure";
    const lbl = document.createElement("span");
    lbl.textContent = "Твоя фигура:";
    myFig.append(lbl, createInkMarkSvg(g.your_mark, 28));

    const vs = document.createElement("div");
    vs.className = "hand-note";
    vs.textContent = `против ${g.opponent_name}`;

    footer.append(myFig, vs);
    this.el.sheetBody.appendChild(footer);

    if (g.outcome === "win") this._showStamp("ПОБЕДА");
    else if (g.outcome === "lose") this._showStamp("ПОРАЖЕНИЕ");
    else if (g.outcome === "draw") this._showStamp("НИЧЬЯ");
    else this.el.stamp.classList.add("hidden");
  }

  // ==================== GAME 3: BATTLESHIP (10x10 CLASSIC) ====================
  _renderBattleship() {
    const g = this.bsState;
    if (!g) return;

    if (this.el.sheetWindow.classList.contains("hidden")) {
      this._showSheetWindow("Морской бой");
    } else {
      this.el.sheetTitle.textContent = "Морской бой";
    }
    this.el.sheetBody.innerHTML = "";

    if (g.phase === "placement") {
      this._renderBattleshipPlacement(g);
    } else {
      this._renderBattleshipBattle(g);
    }
  }

  _createBsBoardShell() {
    const wrap = document.createElement("div");
    wrap.className = "bs-board-wrap";

    const colBar = document.createElement("div");
    colBar.className = "bs-col-labels";
    for (const ch of BS_COLS) {
      const s = document.createElement("span");
      s.textContent = ch;
      colBar.appendChild(s);
    }

    const rowBar = document.createElement("div");
    rowBar.className = "bs-row-labels";
    for (let r = 1; r <= 10; r++) {
      const s = document.createElement("span");
      s.textContent = String(r);
      rowBar.appendChild(s);
    }

    const gridBox = document.createElement("div");
    gridBox.className = "bs-grid-box";
    gridBox.appendChild(createHandGridSvg(380, 10, 0));

    const grid = document.createElement("div");
    grid.className = "bs-grid";
    gridBox.appendChild(grid);

    wrap.append(colBar, rowBar, gridBox);
    return { wrap, grid };
  }

  _renderBattleshipPlacement(g) {
    this.el.stamp.classList.add("hidden");

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (g.your_ready) {
      heading.textContent = `Ждём, пока ${g.opponent_name} расставит корабли...`;
    } else {
      heading.textContent = "Расставьте флот (тащите мышкой, R — поворот)";
    }
    this.el.sheetBody.appendChild(heading);

    const { wrap, grid } = this._createBsBoardShell();

    // Map occupied cells -> ship object
    const cellToShip = new Map();
    for (const s of this.bsPlaced) {
      for (let k = 0; k < s.length; k++) {
        const sr = s.horiz ? s.r : s.r + k;
        const sc = s.horiz ? s.c + k : s.c;
        cellToShip.set(`${sr},${sc}`, s);
      }
    }

    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const cell = document.createElement("div");
        cell.className = "bs-cell";
        cell.dataset.bsR = String(r);
        cell.dataset.bsC = String(c);

        const ship = cellToShip.get(`${r},${c}`);
        if (ship) {
          cell.classList.add("is-ship");
          if (!g.your_ready) {
            cell.classList.add("is-ship-draggable");
            cell.title = "Перетащить корабль (R — повернуть)";
            cell.addEventListener("mousedown", (e) => {
              e.preventDefault();
              this._startBsDrag(ship, true, e);
            });
          }
        }
        grid.appendChild(cell);
      }
    }

    this.el.sheetBody.appendChild(wrap);

    if (!g.your_ready) {
      // Bottom dock of unplaced ships
      const dock = document.createElement("div");
      dock.className = "bs-dock";
      if (this.bsDock.length === 0) {
        const doneNote = document.createElement("span");
        doneNote.className = "hand-note";
        doneNote.textContent = "Все 10 кораблей расставлены!";
        dock.appendChild(doneNote);
      } else {
        for (const ship of this.bsDock) {
          const item = document.createElement("div");
          item.className = "bs-dock-ship";
          item.title = `Корабль ${ship.length}-палубный — перетащите на поле (R — поворот)`;
          for (let k = 0; k < ship.length; k++) {
            const seg = document.createElement("span");
            seg.className = "bs-dock-seg";
            item.appendChild(seg);
          }
          item.addEventListener("mousedown", (e) => {
            e.preventDefault();
            this._startBsDrag({ ...ship, horiz: true }, false, e);
          });
          dock.appendChild(item);
        }
      }
      this.el.sheetBody.appendChild(dock);

      const ctrlRow = document.createElement("div");
      ctrlRow.className = "bs-controls-row";

      const autoBtn = document.createElement("button");
      autoBtn.type = "button";
      autoBtn.className = "hand-btn hand-btn-sm";
      autoBtn.textContent = "Случайно";
      autoBtn.addEventListener("click", () => {
        this.bsPlaced = autoPlaceFleet();
        this.bsDock = [];
        this._renderBattleship();
      });

      const readyBtn = document.createElement("button");
      readyBtn.type = "button";
      readyBtn.className = "hand-btn";
      readyBtn.textContent = "Готово";
      readyBtn.disabled = this.bsPlaced.length !== BS_FLEET_TEMPLATE.length;
      readyBtn.addEventListener("click", () => {
        this.sendWS?.({
          type: "game_bs_ready",
          game_id: g.game_id,
          ships: this.bsPlaced.map((s) => ({
            r: s.r,
            c: s.c,
            length: s.length,
            horiz: s.horiz,
          })),
        });
      });

      ctrlRow.append(autoBtn, readyBtn);
      this.el.sheetBody.appendChild(ctrlRow);
    }
  }

  _startBsDrag(ship, fromGrid, mouseEvent) {
    this._cancelBsDrag();

    let prevPos = null;
    if (fromGrid) {
      prevPos = { r: ship.r, c: ship.c, horiz: ship.horiz };
      this.bsPlaced = this.bsPlaced.filter((s) => s.id !== ship.id);
    } else {
      this.bsDock = this.bsDock.filter((s) => s.id !== ship.id);
    }

    const ghost = document.createElement("div");
    ghost.className = `bs-drag-ghost ${ship.horiz ? "" : "is-vert"}`;
    for (let k = 0; k < ship.length; k++) {
      ghost.appendChild(document.createElement("span"));
    }
    document.body.appendChild(ghost);

    this.bsDrag = {
      id: ship.id,
      length: ship.length,
      horiz: ship.horiz,
      fromGrid,
      prevPos,
      ghostEl: ghost,
      hoverCell: null,
    };

    this._renderBattleship();
    this._positionBsGhost(mouseEvent.clientX, mouseEvent.clientY);
  }

  _updateBsDragGhost() {
    if (!this.bsDrag?.ghostEl) return;
    this.bsDrag.ghostEl.classList.toggle("is-vert", !this.bsDrag.horiz);
  }

  _positionBsGhost(cx, cy) {
    if (!this.bsDrag?.ghostEl) return;
    this.bsDrag.ghostEl.style.left = `${cx - 14}px`;
    this.bsDrag.ghostEl.style.top = `${cy - 14}px`;
  }

  _onBsMouseMove(e) {
    if (!this.bsDrag) return;
    this._positionBsGhost(e.clientX, e.clientY);

    const elUnder = document.elementFromPoint(e.clientX, e.clientY);
    const cell = elUnder?.closest?.("[data-bs-r]");
    if (cell) {
      this.bsDrag.hoverCell = {
        r: Number(cell.dataset.bsR),
        c: Number(cell.dataset.bsC),
      };
    } else {
      this.bsDrag.hoverCell = null;
    }
    this._updateBsHoverPreview();
  }

  _updateBsHoverPreview() {
    this.el.sheetBody
      .querySelectorAll(".is-preview-ok, .is-preview-bad")
      .forEach((n) => n.classList.remove("is-preview-ok", "is-preview-bad"));

    if (!this.bsDrag?.hoverCell) return;
    const { r, c } = this.bsDrag.hoverCell;
    const { length, horiz } = this.bsDrag;
    const ok = canPlaceShip(this.bsPlaced, r, c, length, horiz);

    for (let k = 0; k < length; k++) {
      const cr = horiz ? r : r + k;
      const cc = horiz ? c + k : c;
      const target = this.el.sheetBody.querySelector(
        `[data-bs-r="${cr}"][data-bs-c="${cc}"]`
      );
      if (target) target.classList.add(ok ? "is-preview-ok" : "is-preview-bad");
    }
  }

  _onBsMouseUp() {
    if (!this.bsDrag) return;
    const d = this.bsDrag;
    this.bsDrag = null;
    if (d.ghostEl) d.ghostEl.remove();

    if (d.hoverCell && canPlaceShip(this.bsPlaced, d.hoverCell.r, d.hoverCell.c, d.length, d.horiz)) {
      this.bsPlaced.push({
        id: d.id,
        length: d.length,
        r: d.hoverCell.r,
        c: d.hoverCell.c,
        horiz: d.horiz,
      });
    } else if (d.fromGrid && d.prevPos && canPlaceShip(this.bsPlaced, d.prevPos.r, d.prevPos.c, d.length, d.prevPos.horiz)) {
      // Return to dock if dropped off-grid so user can reorganize easily
      this.bsDock.push({ id: d.id, length: d.length });
      this.bsDock.sort((a, b) => b.length - a.length || a.id - b.id);
    } else {
      this.bsDock.push({ id: d.id, length: d.length });
      this.bsDock.sort((a, b) => b.length - a.length || a.id - b.id);
    }

    if (this.mode === "battleship") {
      this._renderBattleship();
    }
  }

  _cancelBsDrag() {
    if (!this.bsDrag) return;
    if (this.bsDrag.ghostEl) this.bsDrag.ghostEl.remove();
    this.bsDrag = null;
  }

  _renderBattleshipBattle(g) {
    // Show enemy board on YOUR turn, your fleet on OPPONENT'S turn (with 750ms beat on miss)
    const showEnemy =
      g.phase === "finished"
        ? g.outcome === "win"
        : this.bsForcedView
          ? this.bsForcedView === "enemy"
          : g.is_your_turn;

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (g.outcome === "win") {
      heading.textContent = `Флот ${g.opponent_name} потоплен!`;
    } else if (g.outcome === "lose") {
      heading.textContent = `${g.opponent_name} потопил(а) ваш флот`;
    } else if (showEnemy) {
      heading.textContent = `Поле ${g.opponent_name} — твой ход!`;
    } else {
      heading.textContent = `Твой флот — ход ${g.opponent_name}`;
    }
    this.el.sheetBody.appendChild(heading);

    const { wrap, grid } = this._createBsBoardShell();

    const visibleShips = showEnemy ? g.enemy_ships_revealed || [] : g.your_ships || [];
    const shotsMap = showEnemy ? g.your_shots || {} : g.enemy_shots || {};

    const shipCells = new Set();
    for (const s of visibleShips) {
      for (const [sr, sc] of s.cells || []) {
        shipCells.add(`${sr},${sc}`);
      }
    }

    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "bs-cell";

        if (shipCells.has(key)) {
          cell.classList.add("is-ship");
        }

        const shotResult = shotsMap[key];
        if (shotResult) {
          cell.appendChild(createBsMarkSvg(shotResult));
        }

        if (
          g.last_shot &&
          g.last_shot.r === r &&
          g.last_shot.c === c &&
          ((showEnemy && g.last_shot.shooter_id === this.selfId) ||
            (!showEnemy && g.last_shot.shooter_id !== this.selfId))
        ) {
          cell.classList.add("is-last-shot");
        }

        const canShoot =
          showEnemy && g.phase === "battle" && g.is_your_turn && !this.bsForcedView && !shotResult;
        if (canShoot) {
          cell.classList.add("is-targetable");
          cell.addEventListener("click", () => {
            this.sendWS?.({ type: "game_bs_fire", game_id: g.game_id, r, c });
          });
        } else {
          cell.disabled = true;
        }

        grid.appendChild(cell);
      }
    }

    this.el.sheetBody.appendChild(wrap);

    const sub = document.createElement("div");
    sub.className = "hand-note";
    if (g.last_shot && g.phase === "battle") {
      const coord = `${BS_COLS[g.last_shot.c]}${g.last_shot.r + 1}`;
      const resLabel =
        g.last_shot.result === "sunk"
          ? "Потопил!"
          : g.last_shot.result === "hit"
            ? "Попал!"
            : "Мимо";
      sub.textContent = `Последний выстрел (${coord}): ${resLabel}`;
    } else if (g.phase === "battle") {
      sub.textContent = showEnemy ? "Нажмите клетку, чтобы выстрелить" : "Ожидаем выстрел соперника...";
    }
    this.el.sheetBody.appendChild(sub);

    if (g.outcome === "win") this._showStamp("ПОБЕДА");
    else if (g.outcome === "lose") this._showStamp("ПОРАЖЕНИЕ");
    else this.el.stamp.classList.add("hidden");
  }

  // ==================== GAME 4: RANDOMIZER (3 REELS, ~2.5% WIN) ====================
  _getRandScoreKey() {
    const uname = (this.getUserName() || "guest").trim().toLowerCase();
    return `vh_rand_score_${uname}`;
  }

  _loadRandScore() {
    if (this.serverProfile?.randomizer && typeof this.serverProfile.randomizer.score === "number") {
      return Math.max(0, Math.floor(this.serverProfile.randomizer.score));
    }
    const n = Number(localStorage.getItem(this._getRandScoreKey()) || 0);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  _saveRandScore(val) {
    if (this.serverProfile?.randomizer) {
      this.serverProfile.randomizer.score = val;
    }
    try {
      localStorage.setItem(this._getRandScoreKey(), String(val));
    } catch {
      // ignore
    }
  }

  _stopRandomizerTimers() {
    for (const id of this.randTimers) {
      clearInterval(id);
      clearTimeout(id);
    }
    this.randTimers = [];
    this.randSpinning = false;
  }

  openRandomizer() {
    this.closeActiveSheet(true);
    this.mode = "randomizer";
    this.randSpinning = false;
    this._showSheetWindow("Рандомайзер");
    this._renderRandomizer();
  }

  _renderRandomizer() {
    this.el.sheetBody.innerHTML = "";

    const scoreBanner = document.createElement("div");
    scoreBanner.className = "rand-score-banner";
    scoreBanner.id = "rand-score-display";
    scoreBanner.textContent = `Счёт: ${this._loadRandScore()}`;
    this.el.sheetBody.appendChild(scoreBanner);

    const machine = document.createElement("div");
    machine.className = "rand-machine";
    machine.appendChild(createRandomizerFrameSvg());

    const row = document.createElement("div");
    row.className = "rand-reels-row";

    for (let i = 0; i < 3; i++) {
      const win = document.createElement("div");
      win.className = "rand-reel-window";
      win.dataset.randReel = String(i);

      const sym = document.createElement("div");
      sym.className = "rand-reel-symbol";
      sym.appendChild(createRandomizerShapeSvg(this.randReels[i]));
      win.appendChild(sym);
      row.appendChild(win);
    }

    machine.appendChild(row);
    this.el.sheetBody.appendChild(machine);

    const spinBtn = document.createElement("button");
    spinBtn.type = "button";
    spinBtn.id = "btn-rand-spin";
    spinBtn.className = "hand-btn rand-spin-btn";
    spinBtn.textContent = "Кнопка";
    spinBtn.disabled = this.randSpinning;
    spinBtn.addEventListener("click", () => this._spinRandomizer());
    this.el.sheetBody.appendChild(spinBtn);

    const note = document.createElement("div");
    note.className = "hand-note";
    note.id = "rand-status-note";
    note.textContent = "Выбей 3 одинаковые фигуры, чтобы получить +1 очко";
    this.el.sheetBody.appendChild(note);
  }

  _spinRandomizer() {
    if (this.randSpinning || this.mode !== "randomizer") return;
    this.randSpinning = true;
    this.el.stamp.classList.add("hidden");

    const spinBtn = document.getElementById("btn-rand-spin");
    const statusNote = document.getElementById("rand-status-note");
    if (spinBtn) spinBtn.disabled = true;
    if (statusNote) statusNote.textContent = "Крутится...";

    // Roll outcome upfront: 5% chance for all 3 identical
    const isWin = Math.random() < 0.05;
    let finalReels;
    if (isWin) {
      const shape = RAND_SHAPES[Math.floor(Math.random() * RAND_SHAPES.length)];
      finalReels = [shape, shape, shape];
    } else {
      do {
        finalReels = [
          RAND_SHAPES[Math.floor(Math.random() * RAND_SHAPES.length)],
          RAND_SHAPES[Math.floor(Math.random() * RAND_SHAPES.length)],
          RAND_SHAPES[Math.floor(Math.random() * RAND_SHAPES.length)],
        ];
      } while (finalReels[0] === finalReels[1] && finalReels[1] === finalReels[2]);
    }

    // Staggered stop times totaling 3 seconds
    const stopTimes = [1500, 2250, 3000];
    const startAt = performance.now();

    for (let i = 0; i < 3; i++) {
      const reelWin = this.el.sheetBody.querySelector(`[data-rand-reel="${i}"]`);
      const symWrap = reelWin?.querySelector(".rand-reel-symbol");
      if (!reelWin || !symWrap) continue;

      reelWin.classList.remove("is-locked");
      reelWin.classList.add("is-spinning");

      let stepIdx = Math.floor(Math.random() * RAND_SHAPES.length);
      const tick = () => {
        if (!this.randSpinning || this.mode !== "randomizer") return;
        const elapsed = performance.now() - startAt;
        const remaining = stopTimes[i] - elapsed;

        if (remaining <= 0) {
          this.randReels[i] = finalReels[i];
          symWrap.innerHTML = "";
          symWrap.appendChild(createRandomizerShapeSvg(finalReels[i]));
          reelWin.classList.remove("is-spinning");
          reelWin.classList.add("is-locked");
          this.playSound?.("slot_lock");

          if (i === 2) {
            this.randSpinning = false;
            if (spinBtn) spinBtn.disabled = false;
            if (isWin) {
              const nextScore = this._loadRandScore() + 1;
              this._saveRandScore(nextScore);
              this.sendWS?.({ type: "profile_rand_win" });
              const disp = document.getElementById("rand-score-display");
              if (disp) disp.textContent = `Счёт: ${nextScore}`;
              if (statusNote) statusNote.textContent = "Невероятная удача! Все 3 совпали (+1 очко)!";
              this.playSound?.("slot_win");
              this._showStamp("+1 ОЧКО!");
            } else if (statusNote) {
              statusNote.textContent = "Не совпало — попробуй ещё раз!";
            }
          }
          return;
        }

        stepIdx = (stepIdx + 1) % RAND_SHAPES.length;
        symWrap.innerHTML = "";
        symWrap.appendChild(createRandomizerShapeSvg(RAND_SHAPES[stepIdx]));
        if (i === 2) this.playSound?.("slot_tick");

        // Gradually slow down during the last 0.85s of each reel
        const nextDelay = remaining < 850 ? Math.round(70 + (1 - remaining / 850) * 165) : 68;
        const tid = window.setTimeout(tick, nextDelay);
        this.randTimers.push(tid);
      };

      const startTid = window.setTimeout(tick, i * 35);
      this.randTimers.push(startTid);
    }
  }

  // ==================== GAME 5: KATANA PARRY (MENU, SHOP, TOTAL POINTS + GAMEPLAY) ====================
  _katanaProfileKey() {
    const uname = (this.getUserName() || "guest").trim().toLowerCase();
    return `vh_katana_profile_${uname}`;
  }

  _katanaLegacyBestKey() {
    const uname = (this.getUserName() || "guest").trim().toLowerCase();
    return `vh_katana_best_${uname}`;
  }

  _readKatanaLocalRaw() {
    const fallback = {
      totalPoints: 0,
      bestScore: 0,
      owned: { bg: ["default"], fx: ["default"], skin: ["default"] },
      equipped: { bg: "default", fx: "default", skin: "default" },
    };
    const legacyBest = Number(localStorage.getItem(this._katanaLegacyBestKey()) || 0) || 0;
    try {
      const raw = localStorage.getItem(this._katanaProfileKey());
      if (!raw) {
        return { ...fallback, bestScore: legacyBest, totalPoints: legacyBest };
      }
      const parsed = JSON.parse(raw);
      return {
        totalPoints: Math.max(0, Number(parsed.totalPoints) || 0),
        bestScore: Math.max(legacyBest, Number(parsed.bestScore) || 0),
        owned: {
          bg: Array.isArray(parsed.owned?.bg) ? [...new Set(["default", ...parsed.owned.bg])] : ["default"],
          fx: Array.isArray(parsed.owned?.fx) ? [...new Set(["default", ...parsed.owned.fx])] : ["default"],
          skin: Array.isArray(parsed.owned?.skin) ? [...new Set(["default", ...parsed.owned.skin])] : ["default"],
        },
        equipped: {
          bg: parsed.equipped?.bg || "default",
          fx: parsed.equipped?.fx || "default",
          skin: parsed.equipped?.skin || "default",
        },
      };
    } catch {
      return { ...fallback, bestScore: legacyBest, totalPoints: legacyBest };
    }
  }

  _loadKatanaProfile() {
    if (this.serverProfile?.katana) {
      const k = this.serverProfile.katana;
      return {
        totalPoints: Math.max(0, Number(k.totalPoints) || 0),
        bestScore: Math.max(0, Number(k.bestScore) || 0),
        owned: {
          bg: Array.isArray(k.owned?.bg) ? [...new Set(["default", ...k.owned.bg])] : ["default"],
          fx: Array.isArray(k.owned?.fx) ? [...new Set(["default", ...k.owned.fx])] : ["default"],
          skin: Array.isArray(k.owned?.skin) ? [...new Set(["default", ...k.owned.skin])] : ["default"],
        },
        equipped: {
          bg: k.equipped?.bg || "default",
          fx: k.equipped?.fx || "default",
          skin: k.equipped?.skin || "default",
        },
      };
    }
    return this._readKatanaLocalRaw();
  }

  _saveKatanaProfileLocal(profile) {
    try {
      localStorage.setItem(this._katanaProfileKey(), JSON.stringify(profile));
      localStorage.setItem(this._katanaLegacyBestKey(), String(profile.bestScore || 0));
    } catch {
      // ignore quota errors
    }
  }

  _saveKatanaProfile(profile) {
    if (this.serverProfile) {
      this.serverProfile.katana = JSON.parse(JSON.stringify(profile));
    }
    this._saveKatanaProfileLocal(profile);
  }

  _stopKatanaInstances() {
    if (this.katanaGame) {
      this.katanaGame.destroy();
      this.katanaGame = null;
    }
    if (this.katanaPreview) {
      this.katanaPreview.destroy();
      this.katanaPreview = null;
    }
  }

  openKatana() {
    this.closeActiveSheet(true);
    this.mode = "katana";
    this._showSheetWindow("Парирование");
    this._renderKatanaMenu();
  }

  _renderKatanaMenu() {
    this._stopKatanaInstances();
    this.el.sheetTitle.textContent = "Парирование";
    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    const profile = this._loadKatanaProfile();

    const statsRow = document.createElement("div");
    statsRow.className = "katana-menu-stats";
    statsRow.innerHTML = `
      <span>Всего: <strong>${profile.totalPoints}</strong></span>
      <span>Рекорд: <strong>${profile.bestScore}</strong></span>
    `;
    this.el.sheetBody.appendChild(statsRow);

    const previewWrap = document.createElement("div");
    previewWrap.className = "katana-canvas-wrap katana-menu-preview";
    const previewCanvas = document.createElement("canvas");
    previewCanvas.className = "katana-canvas";
    previewWrap.appendChild(previewCanvas);
    this.el.sheetBody.appendChild(previewWrap);

    this.katanaPreview = new KatanaPreviewStage(previewCanvas, profile.equipped);
    this.katanaPreview.start();

    // Clicking the menu preview triggers a live parry slash demo!
    previewWrap.title = "Нажмите, чтобы увидеть эффект парирования";
    previewWrap.addEventListener("click", () => {
      this.katanaPreview?.triggerEffectDemo(profile.equipped.fx);
      this.playSound?.("katana_good");
    });

    const actions = document.createElement("div");
    actions.className = "katana-menu-actions";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.id = "btn-katana-play";
    playBtn.className = "hand-btn katana-menu-btn";
    playBtn.textContent = "Играть";
    playBtn.addEventListener("click", () => this._renderKatana());

    const shopBtn = document.createElement("button");
    shopBtn.type = "button";
    shopBtn.id = "btn-katana-shop";
    shopBtn.className = "hand-btn katana-menu-btn";
    shopBtn.textContent = "Магазин";
    shopBtn.addEventListener("click", () => this._renderKatanaShop("backgrounds"));

    actions.append(playBtn, shopBtn);
    this.el.sheetBody.appendChild(actions);
  }

  _renderKatanaShop(activeTab = "backgrounds") {
    this._stopKatanaInstances();
    this.el.sheetTitle.textContent = "Парирование — Магазин";
    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    const profile = this._loadKatanaProfile();
    const tabMap = [
      { key: "backgrounds", cat: "bg", label: "Фоны" },
      { key: "effects", cat: "fx", label: "Эффекты" },
      { key: "skins", cat: "skin", label: "Персонаж" },
    ];
    const currentMeta = tabMap.find((t) => t.key === activeTab) || tabMap[0];

    const head = document.createElement("div");
    head.className = "katana-shop-head";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "hand-btn hand-btn-sm";
    backBtn.textContent = "← Меню";
    backBtn.addEventListener("click", () => this._renderKatanaMenu());

    const balanceEl = document.createElement("div");
    balanceEl.className = "katana-shop-balance";
    balanceEl.id = "katana-shop-balance";
    balanceEl.textContent = `Очки: ${profile.totalPoints}`;

    head.append(backBtn, balanceEl);
    this.el.sheetBody.appendChild(head);

    // Live interactive preview canvas in shop
    const previewWrap = document.createElement("div");
    previewWrap.className = "katana-canvas-wrap katana-shop-preview";
    const previewCanvas = document.createElement("canvas");
    previewCanvas.className = "katana-canvas";
    previewWrap.appendChild(previewCanvas);
    this.el.sheetBody.appendChild(previewWrap);

    const preview = new KatanaPreviewStage(previewCanvas, profile.equipped);
    preview.start();
    this.katanaPreview = preview;

    // Category tabs
    const tabsRow = document.createElement("div");
    tabsRow.className = "katana-shop-tabs";
    for (const t of tabMap) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `katana-shop-tab ${t.key === currentMeta.key ? "is-active" : ""}`;
      btn.dataset.shopTab = t.key;
      btn.textContent = t.label;
      btn.addEventListener("click", () => this._renderKatanaShop(t.key));
      tabsRow.appendChild(btn);
    }
    this.el.sheetBody.appendChild(tabsRow);

    // Items grid
    const grid = document.createElement("div");
    grid.className = "katana-shop-grid";
    const items = KATANA_SHOP[currentMeta.key] || [];
    const cat = currentMeta.cat;

    for (const item of items) {
      const isOwned = profile.owned[cat].includes(item.id);
      const isEquipped = profile.equipped[cat] === item.id;
      const canAfford = profile.totalPoints >= item.price;

      const card = document.createElement("div");
      card.className = `katana-shop-card ${isEquipped ? "is-equipped" : isOwned ? "is-owned" : ""}`;
      card.dataset.shopItem = `${cat}:${item.id}`;

      const info = document.createElement("div");
      info.className = "katana-shop-card-info";

      const title = document.createElement("div");
      title.className = "katana-shop-card-name";
      title.textContent = item.name;

      const desc = document.createElement("div");
      desc.className = "katana-shop-card-desc";
      desc.textContent = item.desc;

      info.append(title, desc);

      const btnRow = document.createElement("div");
      btnRow.className = "katana-shop-card-actions";

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "katana-preview-pill";
      previewBtn.title = "Примерить на превью";
      previewBtn.textContent = "Примерка";
      previewBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        preview.setConfig({
          bg: cat === "bg" ? item.id : profile.equipped.bg,
          skin: cat === "skin" ? item.id : profile.equipped.skin,
          fx: cat === "fx" ? item.id : profile.equipped.fx,
        });
        if (cat === "fx") {
          preview.triggerEffectDemo(item.id);
          this.playSound?.("katana_good");
        } else {
          this.playSound?.("knob");
        }
      });

      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "hand-btn hand-btn-sm katana-shop-buy-btn";

      if (isEquipped) {
        actionBtn.textContent = "Выбрано ✓";
        actionBtn.disabled = true;
      } else if (isOwned) {
        actionBtn.textContent = "Надеть";
        actionBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const fresh = this._loadKatanaProfile();
          fresh.equipped[cat] = item.id;
          this._saveKatanaProfile(fresh);
          this.sendWS?.({ type: "profile_katana_equip", category: cat, item_id: item.id });
          this.playSound?.("knob");
          this._renderKatanaShop(currentMeta.key);
          if (cat === "fx") {
            this.katanaPreview?.triggerEffectDemo(item.id);
          }
        });
      } else {
        actionBtn.textContent = `Купить · ${item.price}`;
        actionBtn.disabled = !canAfford;
        actionBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const fresh = this._loadKatanaProfile();
          if (fresh.totalPoints < item.price) return;
          fresh.totalPoints -= item.price;
          if (!fresh.owned[cat].includes(item.id)) fresh.owned[cat].push(item.id);
          fresh.equipped[cat] = item.id;
          this._saveKatanaProfile(fresh);
          this.sendWS?.({ type: "profile_katana_buy", category: cat, item_id: item.id });
          this.playSound?.("slot_win");
          this.onToast?.(`Куплено: ${item.name}!`, "success");
          this._renderKatanaShop(currentMeta.key);
          if (cat === "fx") {
            this.katanaPreview?.triggerEffectDemo(item.id);
          }
        });
      }

      btnRow.append(previewBtn, actionBtn);
      card.append(info, btnRow);

      // Clicking the card itself also previews the item live
      card.addEventListener("click", () => {
        preview.setConfig({
          bg: cat === "bg" ? item.id : profile.equipped.bg,
          skin: cat === "skin" ? item.id : profile.equipped.skin,
          fx: cat === "fx" ? item.id : profile.equipped.fx,
        });
        if (cat === "fx") {
          preview.triggerEffectDemo(item.id);
          this.playSound?.("katana_good");
        }
      });

      grid.appendChild(card);
    }

    this.el.sheetBody.appendChild(grid);
  }

  _renderKatana() {
    this._stopKatanaInstances();
    this.el.sheetTitle.textContent = "Парирование";
    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    const profile = this._loadKatanaProfile();

    const hud = document.createElement("div");
    hud.className = "katana-hud";

    const hearts = document.createElement("div");
    hearts.className = "katana-hearts";
    hearts.id = "katana-hearts";

    const scoreEl = document.createElement("span");
    scoreEl.id = "katana-score";
    scoreEl.textContent = "Очки: 0";

    const rightStats = document.createElement("div");
    rightStats.className = "katana-hud-right";

    const totalEl = document.createElement("span");
    totalEl.id = "katana-total";
    totalEl.textContent = `Всего: ${profile.totalPoints}`;

    const bestEl = document.createElement("span");
    bestEl.id = "katana-best";
    bestEl.textContent = `Рекорд: ${profile.bestScore}`;

    rightStats.append(totalEl, bestEl);
    hud.append(hearts, scoreEl, rightStats);
    this.el.sheetBody.appendChild(hud);

    const wrap = document.createElement("div");
    wrap.className = "katana-canvas-wrap";

    const canvas = document.createElement("canvas");
    canvas.className = "katana-canvas";
    wrap.appendChild(canvas);
    this.el.sheetBody.appendChild(wrap);

    const footerRow = document.createElement("div");
    footerRow.className = "bs-controls-row";

    const hint = document.createElement("div");
    hint.className = "hand-note";
    hint.textContent = "ЛКМ или Пробел в момент схождения кольца · 5 подряд = +♥";

    const btnGroup = document.createElement("div");
    btnGroup.className = "katana-footer-btns";

    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "hand-btn hand-btn-sm";
    menuBtn.textContent = "Меню";
    menuBtn.addEventListener("click", () => this._renderKatanaMenu());

    const restartBtn = document.createElement("button");
    restartBtn.type = "button";
    restartBtn.id = "btn-katana-restart";
    restartBtn.className = "hand-btn hand-btn-sm hidden";
    restartBtn.textContent = "Ещё раз";
    restartBtn.addEventListener("click", () => {
      this.el.stamp.classList.add("hidden");
      restartBtn.classList.add("hidden");
      this.katanaGame?.destroy();
      this._bootKatanaInstance(canvas, hearts, scoreEl, totalEl, bestEl, restartBtn);
    });

    btnGroup.append(menuBtn, restartBtn);
    footerRow.append(hint, btnGroup);
    this.el.sheetBody.appendChild(footerRow);

    this._bootKatanaInstance(canvas, hearts, scoreEl, totalEl, bestEl, restartBtn);
  }

  _bootKatanaInstance(canvas, heartsEl, scoreEl, totalEl, bestEl, restartBtn) {
    const profile = this._loadKatanaProfile();
    this.katanaGame = new KatanaParryGame({
      canvas,
      storageKey: this._katanaLegacyBestKey(),
      initialBest: profile.bestScore,
      initialTotal: profile.totalPoints,
      bgId: profile.equipped.bg,
      fxId: profile.equipped.fx,
      skinId: profile.equipped.skin,
      playSound: (kind) => this.playSound?.(kind),
      onPointsEarned: ({ delta, score, best }) => {
        const fresh = this._loadKatanaProfile();
        fresh.totalPoints += delta;
        if (best > fresh.bestScore) fresh.bestScore = best;
        this._saveKatanaProfile(fresh);
        this.sendWS?.({ type: "profile_katana_earn", delta, run_score: score });
      },
      onHudUpdate: ({ score, perfectStreak, perfectMult, overdrive, lives, best, totalPoints }) => {
        heartsEl.innerHTML = "";
        for (let i = 0; i < 3; i++) {
          const h = document.createElement("span");
          h.textContent = "♥";
          if (i >= lives) h.classList.add("is-lost");
          heartsEl.appendChild(h);
        }
        scoreEl.innerHTML = "";
        scoreEl.appendChild(document.createTextNode(`Очки: ${score}`));
        if (perfectStreak >= 1) {
          const badge = document.createElement("span");
          badge.className = `katana-mult-badge ${overdrive > 0 ? "is-overdrive" : ""}`;
          badge.title = overdrive > 0
            ? `Серия идеальных: ${perfectStreak} (противник усилен +${overdrive})`
            : `Серия идеальных парирований: ${perfectStreak}`;
          badge.textContent = overdrive > 0 ? `×${perfectMult} ⚡` : `×${perfectMult}`;
          scoreEl.appendChild(badge);
        }
        totalEl.textContent = `Всего: ${totalPoints}`;
        bestEl.textContent = `Рекорд: ${best}`;
      },
      onGameOver: () => {
        restartBtn.classList.remove("hidden");
        this._showStamp("ПОРАЖЕНИЕ");
      },
    });
    this.katanaGame.start();
  }

  // ==================== GAME 6: DOOM 3D RAYCASTER (11 LEVELS + VOLUME) ====================
  _doomBeatenKey() {
    const uname = (this.getUserName() || "guest").trim().toLowerCase();
    return `vh_doom_beaten_${uname}`;
  }

  _loadDoomBeaten() {
    if (this.serverProfile?.doom && Array.isArray(this.serverProfile.doom.beaten)) {
      return new Set(this.serverProfile.doom.beaten);
    }
    try {
      const raw = localStorage.getItem(this._doomBeatenKey());
      const arr = JSON.parse(raw || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  _markDoomLevelBeaten(levelId) {
    const set = this._loadDoomBeaten();
    set.add(levelId);
    const list = [...set].sort((a, b) => a - b);
    if (this.serverProfile?.doom) {
      this.serverProfile.doom.beaten = list;
    }
    this.sendWS?.({ type: "profile_doom_beaten", level_id: levelId });
    try {
      localStorage.setItem(this._doomBeatenKey(), JSON.stringify(list));
    } catch {
      // ignore storage quota errors
    }
  }

  _loadDoomVol(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
    } catch {
      return fallback;
    }
  }

  _saveDoomVol(key, val) {
    try {
      localStorage.setItem(key, String(Math.max(0, Math.min(100, Math.round(val)))));
    } catch {
      // ignore
    }
  }

  _createDoomVolumeBar(onMusicChange, onSfxChange) {
    const bar = document.createElement("div");
    bar.className = "doom-vol-bar";

    const initMusic = this._loadDoomVol("vh_doom_music_vol", 15);
    const initSfx = this._loadDoomVol("vh_doom_sfx_vol", 35);

    const makeItem = (labelText, initVal, idSuffix, onChange) => {
      const item = document.createElement("label");
      item.className = "doom-vol-item";

      const title = document.createElement("span");
      title.className = "doom-vol-label";
      title.textContent = labelText;

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.step = "1";
      slider.value = String(initVal);
      slider.id = `doom-vol-${idSuffix}`;
      slider.className = "doom-vol-slider";

      const readout = document.createElement("span");
      readout.className = "doom-vol-val";
      readout.textContent = `${initVal}%`;

      slider.addEventListener("input", () => {
        const v = Number(slider.value);
        readout.textContent = `${v}%`;
        onChange(v);
      });

      item.append(title, slider, readout);
      return item;
    };

    const musicItem = makeItem("♪ Музыка", initMusic, "music", (v) => {
      this._saveDoomVol("vh_doom_music_vol", v);
      onMusicChange?.(v / 100);
    });

    const sfxItem = makeItem("Звуки", initSfx, "sfx", (v) => {
      this._saveDoomVol("vh_doom_sfx_vol", v);
      onSfxChange?.(v / 100);
    });

    bar.append(musicItem, sfxItem);
    return { bar, initMusic, initSfx };
  }

  openDoom() {
    this.closeActiveSheet(true);
    this.mode = "doom";
    this.el.sheetWindow.classList.add("is-wide-sheet");
    this._showSheetWindow("DOOM — Выбор уровня");
    this._renderDoomLevelMenu();
  }

  _renderDoomLevelMenu() {
    if (this.doomGame) {
      this.doomGame.destroy();
      this.doomGame = null;
    }
    this.el.sheetTitle.textContent = "DOOM — Выбор уровня";
    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    const beaten = this._loadDoomBeaten();

    const header = document.createElement("div");
    header.className = "doom-menu-head";

    const subtitle = document.createElement("div");
    subtitle.className = "hand-note";
    subtitle.textContent = `Пройдено уровней: ${beaten.size} из ${DOOM_LEVELS.length}`;
    header.appendChild(subtitle);

    const { bar } = this._createDoomVolumeBar(null, null);
    header.appendChild(bar);
    this.el.sheetBody.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "doom-level-grid";

    DOOM_LEVELS.forEach((lvl, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "doom-level-card";
      card.dataset.doomLevel = String(lvl.id);

      const isDone = beaten.has(lvl.id);
      if (isDone) card.classList.add("is-beaten");

      const topRow = document.createElement("div");
      topRow.className = "doom-level-top";

      const num = document.createElement("span");
      num.className = "doom-level-num";
      num.textContent = `Ур. ${lvl.id}`;

      const badge = document.createElement("span");
      badge.className = "doom-level-meta";
      badge.textContent = isDone ? `✓ · ${lvl.enemies} вр.` : `${lvl.enemies} вр.`;

      topRow.append(num, badge);

      const nameEl = document.createElement("div");
      nameEl.className = "doom-level-name";
      nameEl.textContent = lvl.name;

      card.append(topRow, nameEl);
      card.addEventListener("click", () => this._startDoomLevel(idx));
      grid.appendChild(card);
    });

    this.el.sheetBody.appendChild(grid);
  }

  _startDoomLevel(levelIndex) {
    const level = DOOM_LEVELS[levelIndex] || DOOM_LEVELS[0];
    if (this.doomGame) {
      this.doomGame.destroy();
      this.doomGame = null;
    }

    this.el.sheetTitle.textContent = `DOOM — Ур. ${level.id}: ${level.name}`;
    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    const hud = document.createElement("div");
    hud.className = "doom-hud";

    const stats = document.createElement("div");
    stats.className = "doom-hud-stats";

    const hpEl = document.createElement("span");
    hpEl.textContent = "HP: 100";

    const enemiesEl = document.createElement("span");
    enemiesEl.textContent = `Враги: ${level.enemies}`;

    stats.append(hpEl, enemiesEl);

    const actions = document.createElement("div");
    actions.className = "doom-hud-actions";

    const levelsBtn = document.createElement("button");
    levelsBtn.type = "button";
    levelsBtn.className = "hand-btn hand-btn-sm";
    levelsBtn.textContent = "Уровни";

    const fsBtn = document.createElement("button");
    fsBtn.type = "button";
    fsBtn.className = "hand-btn hand-btn-sm";
    fsBtn.title = "На весь экран";
    fsBtn.textContent = "⛶";

    const restartBtn = document.createElement("button");
    restartBtn.type = "button";
    restartBtn.className = "hand-btn hand-btn-sm";
    restartBtn.textContent = "Заново";

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "hand-btn hand-btn-sm hidden";
    nextBtn.textContent = "Дальше →";

    actions.append(levelsBtn, fsBtn, restartBtn, nextBtn);
    hud.append(stats, actions);
    this.el.sheetBody.appendChild(hud);

    let doom = null;
    const { bar: volBar, initMusic, initSfx } = this._createDoomVolumeBar(
      (v01) => doom?.setMusicVolume(v01),
      (v01) => doom?.setSfxVolume(v01)
    );
    this.el.sheetBody.appendChild(volBar);

    const wrap = document.createElement("div");
    wrap.className = "doom-canvas-wrap";

    const canvas = document.createElement("canvas");
    canvas.className = "doom-canvas";
    wrap.appendChild(canvas);
    this.el.sheetBody.appendChild(wrap);

    const hint = document.createElement("div");
    hint.className = "hand-note";
    hint.textContent = "WASD — ход · Клик — мышь и выстрел · ←/→ — поворот · Esc — курсор";
    this.el.sheetBody.appendChild(hint);

    doom = new DoomGame({
      canvas,
      level,
      musicVolume: initMusic / 100,
      sfxVolume: initSfx / 100,
      onHudUpdate: ({ hp, enemies }) => {
        hpEl.textContent = `HP: ${hp}`;
        hpEl.classList.toggle("doom-hp-low", hp <= 30);
        enemiesEl.textContent = `Враги: ${enemies}`;
      },
      onStateEnd: (result) => {
        if (result === "win") {
          this._markDoomLevelBeaten(level.id);
          this._showStamp("ПОБЕДА");
          if (levelIndex < DOOM_LEVELS.length - 1) {
            nextBtn.classList.remove("hidden");
          }
        } else {
          this._showStamp("ПОРАЖЕНИЕ");
        }
      },
    });
    this.doomGame = doom;

    levelsBtn.addEventListener("click", () => {
      if (document.fullscreenElement === wrap) {
        document.exitFullscreen().catch(() => {});
      }
      this._renderDoomLevelMenu();
    });

    fsBtn.addEventListener("click", () => {
      if (document.fullscreenElement === wrap) {
        document.exitFullscreen().catch(() => {});
      } else {
        wrap.requestFullscreen?.().catch(() => {});
      }
    });

    restartBtn.addEventListener("click", () => {
      this.el.stamp.classList.add("hidden");
      nextBtn.classList.add("hidden");
      doom.restart();
    });

    nextBtn.addEventListener("click", () => {
      if (levelIndex < DOOM_LEVELS.length - 1) {
        this._startDoomLevel(levelIndex + 1);
      }
    });

    doom.initAndStart();
  }

  // ==================== GAME 7: CHESS (MULTIPLAYER, FULL RULES) ====================
  _createBoard8Shell(flipped) {
    const wrap = document.createElement("div");
    wrap.className = "board8-wrap";

    const colBar = document.createElement("div");
    colBar.className = "board8-col-labels";
    const cols = flipped ? [...BOARD8_COLS].reverse() : BOARD8_COLS;
    for (const ch of cols) {
      const s = document.createElement("span");
      s.textContent = ch;
      colBar.appendChild(s);
    }

    const rowBar = document.createElement("div");
    rowBar.className = "board8-row-labels";
    for (let i = 0; i < 8; i++) {
      const s = document.createElement("span");
      s.textContent = String(flipped ? i + 1 : 8 - i);
      rowBar.appendChild(s);
    }

    const gridBox = document.createElement("div");
    gridBox.className = "board8-grid-box";
    gridBox.appendChild(createBoard8Svg());

    const grid = document.createElement("div");
    grid.className = "board8-grid";
    gridBox.appendChild(grid);

    wrap.append(colBar, rowBar, gridBox);
    return { wrap, grid };
  }

  _renderChess() {
    const g = this.chessState;
    if (!g) return;
    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetTitle.textContent = "Шахматы";
    if (wasHidden) this._showSheetWindow("Шахматы");

    this.el.sheetBody.innerHTML = "";
    const flipped = g.your_color === "b";
    const myColorLabel = g.your_color === "w" ? "Белые" : "Чёрные";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (g.outcome === "win") {
      heading.textContent = g.end_reason ? `${g.end_reason} Вы победили ${g.opponent_name}!` : `Победа над ${g.opponent_name}!`;
    } else if (g.outcome === "lose") {
      heading.textContent = g.end_reason ? `${g.end_reason} Победил(а) ${g.opponent_name}` : `${g.opponent_name} победил(а)`;
    } else if (g.outcome === "draw") {
      heading.textContent = g.end_reason || "Ничья!";
    } else if (g.is_your_turn) {
      heading.textContent = g.in_check === g.your_color ? "ШАХ! Твой ход!" : "Твой ход";
    } else {
      heading.textContent = g.in_check && g.in_check !== g.your_color
        ? `Шах! Ход ${g.opponent_name}...`
        : `Ход соперника (${g.opponent_name})...`;
    }
    this.el.sheetBody.appendChild(heading);

    // Opponent captured strip (pieces opponent captured from us)
    const oppColor = g.your_color === "w" ? "b" : "w";
    const oppCaptured = g.captured?.[oppColor] || [];
    if (oppCaptured.length) {
      const strip = document.createElement("div");
      strip.className = "chess-captured-strip";
      for (const p of oppCaptured) strip.appendChild(createChessPieceSvg(p, 20));
      this.el.sheetBody.appendChild(strip);
    }

    const { wrap, grid } = this._createBoard8Shell(flipped);
    const selKey = this.chessSelected ? `${this.chessSelected.r},${this.chessSelected.c}` : null;
    const legalTargets = selKey ? (g.legal_moves?.[selKey] || []) : [];
    const targetSet = new Set(legalTargets.map(([tr, tc]) => `${tr},${tc}`));

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        const key = `${r},${c}`;
        const piece = g.board[r][c];
        const isDark = (r + c) % 2 === 1;

        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `board8-cell ${isDark ? "is-dark" : "is-light"}`;

        if (selKey === key) cell.classList.add("is-selected");
        if (
          g.last_move &&
          ((g.last_move.from[0] === r && g.last_move.from[1] === c) ||
            (g.last_move.to[0] === r && g.last_move.to[1] === c))
        ) {
          cell.classList.add("is-last-move");
        }
        if (g.in_check && piece === `${g.in_check}K`) {
          cell.classList.add("is-in-check");
        }

        if (piece) {
          cell.appendChild(createChessPieceSvg(piece, 38));
        }

        const isLegalTarget = targetSet.has(key);
        if (isLegalTarget) {
          cell.classList.add(piece ? "is-legal-capture" : "is-legal-move");
        }

        const canSelectOwn = g.is_your_turn && piece && piece[0] === g.your_color && (g.legal_moves?.[key]?.length > 0);
        if (canSelectOwn || isLegalTarget) {
          cell.classList.add("is-interactive");
          cell.addEventListener("click", () => {
            if (isLegalTarget && this.chessSelected) {
              const movingPiece = g.board[this.chessSelected.r][this.chessSelected.c];
              const isPromo =
                movingPiece &&
                movingPiece[1] === "P" &&
                ((g.your_color === "w" && r === 0) || (g.your_color === "b" && r === 7));
              if (isPromo) {
                this.chessPromoPending = {
                  fr: this.chessSelected.r,
                  fc: this.chessSelected.c,
                  tr: r,
                  tc: c,
                };
                this._renderChess();
                return;
              }
              this.sendWS?.({
                type: "game_chess_move",
                game_id: g.game_id,
                from_r: this.chessSelected.r,
                from_c: this.chessSelected.c,
                to_r: r,
                to_c: c,
              });
              this.chessSelected = null;
            } else if (canSelectOwn) {
              this.chessSelected =
                this.chessSelected && this.chessSelected.r === r && this.chessSelected.c === c
                  ? null
                  : { r, c };
              this.chessPromoPending = null;
              this._renderChess();
            }
          });
        } else {
          cell.addEventListener("click", () => {
            if (this.chessSelected || this.chessPromoPending) {
              this.chessSelected = null;
              this.chessPromoPending = null;
              this._renderChess();
            }
          });
        }

        grid.appendChild(cell);
      }
    }

    this.el.sheetBody.appendChild(wrap);

    // Inline pawn promotion bar if pending
    if (this.chessPromoPending) {
      const promoBar = document.createElement("div");
      promoBar.className = "chess-promo-bar";
      const lbl = document.createElement("span");
      lbl.textContent = "Превратить пешку:";
      promoBar.appendChild(lbl);

      for (const pType of ["Q", "R", "B", "N"]) {
        const pBtn = document.createElement("button");
        pBtn.type = "button";
        pBtn.className = "chess-promo-btn";
        pBtn.appendChild(createChessPieceSvg(`${g.your_color}${pType}`, 30));
        pBtn.addEventListener("click", () => {
          const mv = this.chessPromoPending;
          this.chessPromoPending = null;
          this.chessSelected = null;
          this.sendWS?.({
            type: "game_chess_move",
            game_id: g.game_id,
            from_r: mv.fr,
            from_c: mv.fc,
            to_r: mv.tr,
            to_c: mv.tc,
            promotion: pType,
          });
        });
        promoBar.appendChild(pBtn);
      }
      this.el.sheetBody.appendChild(promoBar);
    }

    // Bottom footer: your color + pieces you captured
    const footer = document.createElement("div");
    footer.className = "ttt-footer";

    const sideLabel = document.createElement("div");
    sideLabel.className = "ttt-my-figure";
    sideLabel.appendChild(createChessPieceSvg(`${g.your_color}K`, 26));
    const sideTxt = document.createElement("span");
    sideTxt.textContent = `Вы: ${myColorLabel}`;
    sideLabel.appendChild(sideTxt);

    const myCaptured = g.captured?.[g.your_color] || [];
    const capWrap = document.createElement("div");
    capWrap.className = "chess-captured-strip";
    for (const p of myCaptured) capWrap.appendChild(createChessPieceSvg(p, 20));

    footer.append(sideLabel, capWrap);
    this.el.sheetBody.appendChild(footer);

    if (g.outcome === "win") this._showStamp("ПОБЕДА");
    else if (g.outcome === "lose") this._showStamp("ПОРАЖЕНИЕ");
    else if (g.outcome === "draw") this._showStamp("НИЧЬЯ");
    else this.el.stamp.classList.add("hidden");
  }

  // ==================== GAME 8: RUSSIAN CHECKERS (ШАШКИ) ====================
  _renderCheckers() {
    const g = this.checkersState;
    if (!g) return;
    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetTitle.textContent = "Шашки";
    if (wasHidden) this._showSheetWindow("Шашки");

    this.el.sheetBody.innerHTML = "";
    const flipped = g.your_color === "b";
    const myColorLabel = g.your_color === "w" ? "Белые" : "Чёрные";

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (g.outcome === "win") {
      heading.textContent = `Вы победили ${g.opponent_name}!`;
    } else if (g.outcome === "lose") {
      heading.textContent = `${g.opponent_name} победил(а)`;
    } else if (g.is_your_turn) {
      heading.textContent = g.chain_pos
        ? "Продолжай рубить!"
        : g.must_capture
          ? "Твой ход — нужно рубить!"
          : "Твой ход";
    } else {
      heading.textContent = `Ход соперника (${g.opponent_name})...`;
    }
    this.el.sheetBody.appendChild(heading);

    const { wrap, grid } = this._createBoard8Shell(flipped);
    const selKey = this.checkersSelected ? `${this.checkersSelected.r},${this.checkersSelected.c}` : null;
    const legalTargets = selKey ? (g.legal_moves?.[selKey] || []) : [];
    const targetSet = new Set(legalTargets.map(([tr, tc]) => `${tr},${tc}`));

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        const key = `${r},${c}`;
        const piece = g.board[r][c];
        const isDark = (r + c) % 2 === 1;

        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `board8-cell ${isDark ? "is-dark" : "is-light"}`;

        if (selKey === key) cell.classList.add("is-selected");
        if (
          g.last_move &&
          ((g.last_move.from[0] === r && g.last_move.from[1] === c) ||
            (g.last_move.to[0] === r && g.last_move.to[1] === c))
        ) {
          cell.classList.add("is-last-move");
        }

        const hasMoves = g.is_your_turn && Boolean(g.legal_moves?.[key]?.length);
        if (hasMoves && g.must_capture) {
          cell.classList.add("is-must-capture");
        }

        if (piece) {
          cell.appendChild(createCheckerPieceSvg(piece, 38));
        }

        const isLegalTarget = targetSet.has(key);
        if (isLegalTarget) {
          cell.classList.add(g.must_capture ? "is-legal-capture" : "is-legal-move");
        }

        if (hasMoves || isLegalTarget) {
          cell.classList.add("is-interactive");
          cell.addEventListener("click", () => {
            if (isLegalTarget && this.checkersSelected) {
              this.sendWS?.({
                type: "game_checkers_move",
                game_id: g.game_id,
                from_r: this.checkersSelected.r,
                from_c: this.checkersSelected.c,
                to_r: r,
                to_c: c,
              });
              this.checkersSelected = null;
            } else if (hasMoves) {
              this.checkersSelected =
                this.checkersSelected && this.checkersSelected.r === r && this.checkersSelected.c === c && !g.chain_pos
                  ? null
                  : { r, c };
              this._renderCheckers();
            }
          });
        } else {
          cell.addEventListener("click", () => {
            if (this.checkersSelected && !g.chain_pos) {
              this.checkersSelected = null;
              this._renderCheckers();
            }
          });
        }

        grid.appendChild(cell);
      }
    }

    this.el.sheetBody.appendChild(wrap);

    const footer = document.createElement("div");
    footer.className = "ttt-footer";
    const sideLabel = document.createElement("div");
    sideLabel.className = "ttt-my-figure";
    sideLabel.appendChild(createCheckerPieceSvg(g.your_color, 26));
    const sideTxt = document.createElement("span");
    sideTxt.textContent = `Вы: ${myColorLabel}`;
    sideLabel.appendChild(sideTxt);

    const ruleHint = document.createElement("span");
    ruleHint.className = "hand-note";
    ruleHint.textContent = "Русские шашки · бой обязателен";
    footer.append(sideLabel, ruleHint);
    this.el.sheetBody.appendChild(footer);

    if (g.outcome === "win") this._showStamp("ПОБЕДА");
    else if (g.outcome === "lose") this._showStamp("ПОРАЖЕНИЕ");
    else this.el.stamp.classList.add("hidden");
  }

  // ==================== SPECTATING (TTT, CHESS, CHECKERS, DUAL-SHEET BATTLESHIP) ====================
  startSpectating(gameId) {
    if (!gameId) return;
    if (this.spectateGameId === gameId) return;
    this.closeActiveSheet(true);
    this.mode = "spectate";
    this.spectateGameId = gameId;
    this.sendWS?.({ type: "game_spectate_start", game_id: gameId });
  }

  _renderSpectate() {
    const s = this.spectateState;
    if (!s) return;

    if (s.game_type === "battleship") {
      this._renderSpectateBattleshipDual(s);
      return;
    }

    // Single-sheet spectating for Tic-Tac-Toe, Chess, Checkers
    this.el.sheetWindow.classList.remove("is-spectate-bs-left");
    this.el.spectateSecondWin?.classList.add("hidden");

    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    const label = GAME_TITLES[s.game_type] || "Игра";
    this.el.sheetTitle.textContent = `Наблюдение: ${label}`;
    if (wasHidden) this._showSheetWindow(`Наблюдение: ${label}`);

    this.el.sheetBody.innerHTML = "";
    this.el.stamp.classList.add("hidden");

    if (s.game_type === "tictactoe") {
      this._renderSpectateTtt(s);
    } else if (s.game_type === "chess") {
      this._renderSpectateChess(s);
    } else if (s.game_type === "checkers") {
      this._renderSpectateCheckers(s);
    } else if (s.game_type === "durak") {
      this.el.sheetWindow.classList.add("is-wide-sheet");
      renderDurakTable({
        container: this.el.sheetBody,
        state: s,
        selectedCardId: null,
        onSelectCard: () => {},
        onAction: () => {},
        showStamp: (t) => this._showStamp(t),
        hideStamp: () => this.el.stamp.classList.add("hidden"),
      });
    } else if (s.game_type === "crocodile") {
      this.el.sheetWindow.classList.add("is-wide-sheet");
      this.crocView.render(this.el.sheetBody, s);
    }
  }

  // ==================== GAME 9: DURAK (ПОДКИДНОЙ + ПЕРЕВОДНОЙ) ====================
  _renderDurak() {
    const g = this.durakState;
    if (!g) return;
    this.el.sheetWindow.classList.add("is-wide-sheet");
    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetTitle.textContent = "Дурак (подкидной + переводной)";
    if (wasHidden) this._showSheetWindow("Дурак (подкидной + переводной)");

    renderDurakTable({
      container: this.el.sheetBody,
      state: g,
      selectedCardId: this.durakSelectedCardId,
      onSelectCard: (cid) => {
        this.durakSelectedCardId = cid;
        this._renderDurak();
      },
      onAction: (action, extra) => {
        this.durakSelectedCardId = null;
        this.sendWS?.({
          type: "game_durak_action",
          game_id: g.game_id,
          action,
          ...extra,
        });
      },
      showStamp: (txt) => this._showStamp(txt),
      hideStamp: () => this.el.stamp.classList.add("hidden"),
    });
  }

  // ==================== GAME 10: CROCODILE (КРОКОДИЛ) ====================
  _renderCrocodile() {
    const g = this.crocState;
    if (!g) return;
    this.el.sheetWindow.classList.add("is-wide-sheet");
    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetTitle.textContent = "Крокодил";
    this.el.stamp.classList.add("hidden");
    if (wasHidden) this._showSheetWindow("Крокодил");

    this.crocView.render(this.el.sheetBody, g);
  }

  _renderSpectateTtt(s) {
    const p1 = s.players_info?.[0];
    const p2 = s.players_info?.[1];

    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (s.winner_name) heading.textContent = `Победил(а): ${s.winner_name}!`;
    else if (s.is_draw) heading.textContent = "Ничья!";
    else heading.textContent = `Ходит: ${s.turn_name}`;
    this.el.sheetBody.appendChild(heading);

    const vsNote = document.createElement("div");
    vsNote.className = "hand-note";
    vsNote.textContent = `${p1?.name || "?"} (${p1?.mark}) против ${p2?.name || "?"} (${p2?.mark})`;
    this.el.sheetBody.appendChild(vsNote);

    const wrap = document.createElement("div");
    wrap.className = "ttt-wrap";
    wrap.appendChild(createTttGridSvg());

    const grid = document.createElement("div");
    grid.className = "ttt-grid";
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement("div");
      cell.className = "ttt-cell";
      if (s.board[i]) {
        cell.appendChild(createInkMarkSvg(s.board[i], 68));
      }
      grid.appendChild(cell);
    }
    wrap.appendChild(grid);
    this.el.sheetBody.appendChild(wrap);
  }

  _renderSpectateChess(s) {
    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (s.winner_name) heading.textContent = `${s.end_reason || ""} Победил(а): ${s.winner_name}!`.trim();
    else if (s.is_draw) heading.textContent = s.end_reason || "Ничья!";
    else heading.textContent = `Ход: ${s.turn_name} (${s.turn_color === "w" ? "белые" : "чёрные"})${s.in_check ? " · ШАХ!" : ""}`;
    this.el.sheetBody.appendChild(heading);

    const topNote = document.createElement("div");
    topNote.className = "hand-note";
    topNote.textContent = `Чёрные: ${s.black_name} · Белые: ${s.white_name}`;
    this.el.sheetBody.appendChild(topNote);

    const { wrap, grid } = this._createBoard8Shell(false);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = s.board[r][c];
        const cell = document.createElement("div");
        cell.className = `board8-cell ${(r + c) % 2 === 1 ? "is-dark" : "is-light"}`;
        if (
          s.last_move &&
          ((s.last_move.from[0] === r && s.last_move.from[1] === c) ||
            (s.last_move.to[0] === r && s.last_move.to[1] === c))
        ) {
          cell.classList.add("is-last-move");
        }
        if (s.in_check && piece === `${s.in_check}K`) cell.classList.add("is-in-check");
        if (piece) cell.appendChild(createChessPieceSvg(piece, 38));
        grid.appendChild(cell);
      }
    }
    this.el.sheetBody.appendChild(wrap);
  }

  _renderSpectateCheckers(s) {
    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (s.winner_name) heading.textContent = `Победил(а): ${s.winner_name}!`;
    else heading.textContent = `Ход: ${s.turn_name} (${s.turn_color === "w" ? "белые" : "чёрные"})`;
    this.el.sheetBody.appendChild(heading);

    const topNote = document.createElement("div");
    topNote.className = "hand-note";
    topNote.textContent = `Чёрные: ${s.black_name} · Белые: ${s.white_name}`;
    this.el.sheetBody.appendChild(topNote);

    const { wrap, grid } = this._createBoard8Shell(false);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = s.board[r][c];
        const cell = document.createElement("div");
        cell.className = `board8-cell ${(r + c) % 2 === 1 ? "is-dark" : "is-light"}`;
        if (
          s.last_move &&
          ((s.last_move.from[0] === r && s.last_move.from[1] === c) ||
            (s.last_move.to[0] === r && s.last_move.to[1] === c))
        ) {
          cell.classList.add("is-last-move");
        }
        if (piece) cell.appendChild(createCheckerPieceSvg(piece, 38));
        grid.appendChild(cell);
      }
    }
    this.el.sheetBody.appendChild(wrap);
  }

  _renderSpectateBattleshipBoardInto(container, boardInfo, s) {
    container.innerHTML = "";
    const heading = document.createElement("div");
    heading.className = "hand-heading";
    if (s.phase === "placement") {
      heading.textContent = boardInfo.ready ? "Флот готов" : "Расставляет корабли...";
    } else if (s.winner_id) {
      heading.textContent = s.winner_id === boardInfo.player_id ? "Победитель!" : "Флот потоплен";
    } else if (s.turn_id === boardInfo.player_id) {
      heading.textContent = "Сейчас стреляет →";
    } else {
      heading.textContent = "Под обстрелом";
    }
    container.appendChild(heading);

    const { wrap, grid } = this._createBsBoardShell();
    const shipCells = new Set();
    for (const sh of boardInfo.ships || []) {
      for (const [sr, sc] of sh.cells || []) {
        shipCells.add(`${sr},${sc}`);
      }
    }
    const shots = boardInfo.incoming_shots || {};

    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement("div");
        cell.className = "bs-cell";
        if (shipCells.has(key)) cell.classList.add("is-ship");
        if (shots[key]) cell.appendChild(createBsMarkSvg(shots[key]));
        if (
          s.last_shot &&
          s.last_shot.r === r &&
          s.last_shot.c === c &&
          s.last_shot.shooter_id !== boardInfo.player_id
        ) {
          cell.classList.add("is-last-shot");
        }
        grid.appendChild(cell);
      }
    }
    container.appendChild(wrap);
  }

  _renderSpectateBattleshipDual(s) {
    const b1 = s.boards?.[0];
    const b2 = s.boards?.[1];
    if (!b1 || !b2) return;

    const wasHidden = this.el.sheetWindow.classList.contains("hidden");
    this.el.sheetWindow.classList.add("is-spectate-bs-left");
    this.el.sheetTitle.textContent = `Флот: ${b1.player_name}`;
    this.el.stamp.classList.add("hidden");
    if (wasHidden) this._showSheetWindow(`Флот: ${b1.player_name}`);

    this._renderSpectateBattleshipBoardInto(this.el.sheetBody, b1, s);

    if (this.el.spectateSecondWin) {
      this.el.spectateSecondTitle.textContent = `Флот: ${b2.player_name}`;
      this._renderSpectateBattleshipBoardInto(this.el.spectateSecondBody, b2, s);
      this.el.spectateSecondWin.classList.remove("hidden");
    }
  }
}
