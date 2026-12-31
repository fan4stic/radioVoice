/**
 * Hand-Drawn Tabletop UI for Party Games:
 * 1. Durak (Подкидной + Переводной разом, 36 cards 6..A)
 * 2. Crocodile (Word prompt -> Live Fountain-Pen Drawing w/ 14 colors & Flood Fill -> 3s Cooldown Fuzzy Guessing)
 */

const SUIT_GLYPH = { S: "♠", C: "♣", H: "♥", D: "♦" };
const RANK_TEXT = { 6: "6", 7: "7", 8: "8", 9: "9", 10: "10", 11: "В", 12: "Д", 13: "К", 14: "Т" };

export const DRAW_PALETTE = [
  { hex: "#16223e", label: "Чернила" },
  { hex: "#141414", label: "Чёрный" },
  { hex: "#7c7468", label: "Серый" },
  { hex: "#fbf5e6", label: "Белый" },
  { hex: "#a6221c", label: "Красный" },
  { hex: "#d96b27", label: "Оранжевый" },
  { hex: "#d9a726", label: "Жёлтый" },
  { hex: "#256638", label: "Тёмно-зелёный" },
  { hex: "#6ca644", label: "Салатовый" },
  { hex: "#2a689e", label: "Синий" },
  { hex: "#5ca2c7", label: "Голубой" },
  { hex: "#6e3c82", label: "Фиолетовый" },
  { hex: "#c95d84", label: "Розовый" },
  { hex: "#6b4426", label: "Коричневый" },
];

function hexToRgba(hex) {
  const clean = (hex || "#16223e").replace("#", "");
  const full = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export function floodFillCanvas(ctx, w, h, startX, startY, hexColor, tolerance = 38) {
  const sx = Math.max(0, Math.min(w - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(startY)));
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const startIdx = (sy * w + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const [fr, fg, fb, fa] = hexToRgba(hexColor);

  if (Math.abs(sr - fr) <= 4 && Math.abs(sg - fg) <= 4 && Math.abs(sb - fb) <= 4) {
    return;
  }

  const visited = new Uint8Array(w * h);
  const matchAt = (p) => {
    const i = p * 4;
    return (
      Math.abs(data[i] - sr) <= tolerance &&
      Math.abs(data[i + 1] - sg) <= tolerance &&
      Math.abs(data[i + 2] - sb) <= tolerance
    );
  };

  const stack = [sy * w + sx];
  while (stack.length > 0) {
    let p = stack.pop();
    if (visited[p] || !matchAt(p)) continue;

    const y = Math.floor(p / w);
    let lx = p - y * w;
    while (lx > 0 && !visited[y * w + lx - 1] && matchAt(y * w + lx - 1)) {
      lx--;
    }

    let spanAbove = false;
    let spanBelow = false;
    let x = lx;
    while (x < w) {
      const idx = y * w + x;
      if (visited[idx] || !matchAt(idx)) break;
      visited[idx] = 1;
      const o = idx * 4;
      data[o] = fr;
      data[o + 1] = fg;
      data[o + 2] = fb;
      data[o + 3] = fa;

      if (y > 0) {
        const up = idx - w;
        const okUp = !visited[up] && matchAt(up);
        if (!spanAbove && okUp) {
          stack.push(up);
          spanAbove = true;
        } else if (spanAbove && !okUp) {
          spanAbove = false;
        }
      }
      if (y < h - 1) {
        const dn = idx + w;
        const okDn = !visited[dn] && matchAt(dn);
        if (!spanBelow && okDn) {
          stack.push(dn);
          spanBelow = true;
        } else if (spanBelow && !okDn) {
          spanBelow = false;
        }
      }
      x++;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function isRedSuit(suit) {
  return suit === "H" || suit === "D";
}

function canBeatClient(defCard, atkCard, trumpSuit) {
  if (!defCard || !atkCard) return false;
  if (defCard.suit === atkCard.suit) return defCard.rank > atkCard.rank;
  return defCard.suit === trumpSuit && atkCard.suit !== trumpSuit;
}

export function createDurakCardEl(card, opts = {}) {
  const el = document.createElement(opts.clickable ? "button" : "div");
  if (opts.clickable) el.type = "button";
  const red = isRedSuit(card.suit);
  el.className = [
    "durak-card",
    red ? "is-red" : "is-black",
    opts.small ? "is-small" : "",
    opts.trumpSuit === card.suit ? "is-trump" : "",
    opts.selected ? "is-selected" : "",
    opts.playable ? "is-playable" : "",
    opts.targetable ? "is-targetable" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const rank = RANK_TEXT[card.rank] || String(card.rank);
  const suit = SUIT_GLYPH[card.suit] || card.suit;

  el.innerHTML = `
    <span class="dc-corner dc-top">${rank}<small>${suit}</small></span>
    <span class="dc-center">${suit}</span>
    <span class="dc-corner dc-bot">${rank}<small>${suit}</small></span>
  `;
  return el;
}

export function renderDurakTable({
  container,
  state,
  selectedCardId,
  onSelectCard,
  onAction,
  showStamp,
  hideStamp,
}) {
  container.innerHTML = "";
  const g = state;
  const isSpec = Boolean(g.spectating);
  const myId = g.your_id;
  const isDefender = !isSpec && g.defender_id === myId;
  const hand = g.your_hand || [];
  const selectedCard = hand.find((c) => c.id === selectedCardId) || null;
  const canAttackSet = new Set(g.can_attack_ids || []);
  const canTransferSet = new Set(g.can_transfer_ids || []);

  // 1. Players bar at top
  const playersBar = document.createElement("div");
  playersBar.className = "durak-players-bar";
  for (const p of g.players_info || []) {
    const chip = document.createElement("div");
    chip.className = `durak-player-chip ${p.is_attacker ? "is-atk" : ""} ${p.is_defender ? "is-def" : ""} ${p.is_out ? "is-out" : ""}`;
    const role = p.is_out
      ? "Вышел ✓"
      : p.is_defender
        ? "Защита"
        : p.is_attacker
          ? "Атака"
          : p.passed_bito
            ? "Бито ✓"
            : "";
    chip.innerHTML = `
      <span class="dp-name"></span>
      <span class="dp-cards">🂠 ${p.card_count}</span>
      ${role ? `<span class="dp-role">${role}</span>` : ""}
    `;
    chip.querySelector(".dp-name").textContent = p.id === myId ? `${p.name} (вы)` : p.name;
    playersBar.appendChild(chip);
  }
  container.appendChild(playersBar);

  // 2. Status line
  const statusEl = document.createElement("div");
  statusEl.className = "hand-note durak-status-line";
  statusEl.textContent = g.last_event || "Дурак (подкидной + переводной)";
  container.appendChild(statusEl);

  // 3. Arena row: Left Deck + Trump | Center Table Pairs
  const arena = document.createElement("div");
  arena.className = "durak-arena";

  // Deck + Trump pile
  const deckCol = document.createElement("div");
  deckCol.className = "durak-deck-col";
  const trumpGlyph = SUIT_GLYPH[g.trump_suit] || "";
  const trumpRed = isRedSuit(g.trump_suit);

  const deckStack = document.createElement("div");
  deckStack.className = "durak-deck-stack";
  if (g.trump_card && g.deck_count > 0) {
    const tcEl = createDurakCardEl(g.trump_card, { small: true, trumpSuit: g.trump_suit });
    tcEl.classList.add("durak-trump-under");
    deckStack.appendChild(tcEl);
  }
  if (g.deck_count > 1) {
    const back = document.createElement("div");
    back.className = "durak-card-back";
    back.innerHTML = `<span>${g.deck_count}</span>`;
    deckStack.appendChild(back);
  } else if (g.deck_count === 0) {
    const emptyTrump = document.createElement("div");
    emptyTrump.className = `durak-empty-trump ${trumpRed ? "is-red" : ""}`;
    emptyTrump.textContent = trumpGlyph;
    emptyTrump.title = "Колода пуста · Козырь";
    deckStack.appendChild(emptyTrump);
  }

  const deckMeta = document.createElement("div");
  deckMeta.className = "durak-deck-meta";
  deckMeta.innerHTML = `Козырь: <strong class="${trumpRed ? "is-red" : ""}">${trumpGlyph}</strong> · Колода: ${g.deck_count}`;
  deckCol.append(deckStack, deckMeta);

  // Center table
  const tableEl = document.createElement("div");
  tableEl.className = "durak-table";
  const pairs = g.table || [];
  if (pairs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "hand-note";
    empty.textContent =
      !isSpec && g.attacker_id === myId
        ? "Нажмите на карту в руке, чтобы пойти"
        : "Стол пуст — ждём первый ход...";
    tableEl.appendChild(empty);
  } else {
    pairs.forEach((pair, idx) => {
      const slot = document.createElement("div");
      slot.className = "durak-pair";

      const canDefendHere =
        isDefender &&
        !pair.defense &&
        selectedCard &&
        canBeatClient(selectedCard, pair.attack, g.trump_suit);

      const atkEl = createDurakCardEl(pair.attack, {
        small: true,
        trumpSuit: g.trump_suit,
        clickable: Boolean(canDefendHere),
        targetable: Boolean(canDefendHere),
      });
      atkEl.classList.add("durak-pair-atk");
      if (canDefendHere) {
        atkEl.title = "Побить выбранной картой";
        atkEl.addEventListener("click", () => {
          onAction("defend", { card_id: selectedCard.id, pair_idx: idx });
        });
      }
      slot.appendChild(atkEl);

      if (pair.defense) {
        const defEl = createDurakCardEl(pair.defense, { small: true, trumpSuit: g.trump_suit });
        defEl.classList.add("durak-pair-def");
        slot.appendChild(defEl);
      }

      tableEl.appendChild(slot);
    });
  }

  arena.append(deckCol, tableEl);
  container.appendChild(arena);

  // 4. Controls + Player Hand (non-spectators only)
  if (!isSpec) {
    const controls = document.createElement("div");
    controls.className = "durak-controls";

    if (selectedCard && canTransferSet.has(selectedCard.id)) {
      const trBtn = document.createElement("button");
      trBtn.type = "button";
      trBtn.className = "hand-btn hand-btn-sm durak-btn-transfer";
      trBtn.textContent = `Перевести → ${g.transfer_target_name || "дальше"}`;
      trBtn.addEventListener("click", () => {
        onAction("transfer", { card_id: selectedCard.id });
      });
      controls.appendChild(trBtn);
    }

    if (g.can_bito) {
      const bitoBtn = document.createElement("button");
      bitoBtn.type = "button";
      bitoBtn.className = "hand-btn hand-btn-sm";
      bitoBtn.textContent = "Бито";
      bitoBtn.addEventListener("click", () => onAction("bito", {}));
      controls.appendChild(bitoBtn);
    }

    if (g.can_take) {
      const takeBtn = document.createElement("button");
      takeBtn.type = "button";
      takeBtn.className = "hand-btn hand-btn-sm";
      takeBtn.textContent = "Беру";
      takeBtn.addEventListener("click", () => onAction("take", {}));
      controls.appendChild(takeBtn);
    }

    if (controls.children.length > 0) {
      container.appendChild(controls);
    }

    // Player hand fan
    const handWrap = document.createElement("div");
    handWrap.className = "durak-hand";
    if (hand.length === 0) {
      const done = document.createElement("div");
      done.className = "hand-note";
      done.textContent = g.finished ? "Партия завершена" : "Вы вышли из игры!";
      handWrap.appendChild(done);
    } else {
      for (const card of hand) {
        const isAtkPlayable = canAttackSet.has(card.id);
        const isDefPlayable =
          isDefender &&
          (canTransferSet.has(card.id) ||
            pairs.some((p) => !p.defense && canBeatClient(card, p.attack, g.trump_suit)));
        const playable = isAtkPlayable || isDefPlayable;

        const cardEl = createDurakCardEl(card, {
          clickable: playable && !g.finished,
          playable: playable && !g.finished,
          selected: selectedCardId === card.id,
          trumpSuit: g.trump_suit,
        });

        if (playable && !g.finished) {
          cardEl.addEventListener("click", () => {
            if (isAtkPlayable) {
              onAction("attack", { card_id: card.id });
              return;
            }
            if (isDefender) {
              const canTransfer = canTransferSet.has(card.id);
              const beatableIndices = [];
              pairs.forEach((p, idx) => {
                if (!p.defense && canBeatClient(card, p.attack, g.trump_suit)) {
                  beatableIndices.push(idx);
                }
              });
              if (!canTransfer && beatableIndices.length === 1) {
                onAction("defend", { card_id: card.id, pair_idx: beatableIndices[0] });
              } else {
                onSelectCard(selectedCardId === card.id ? null : card.id);
              }
            }
          });
        }

        handWrap.appendChild(cardEl);
      }
    }
    container.appendChild(handWrap);

    if (g.outcome === "win") showStamp("ПОБЕДА");
    else if (g.outcome === "fool") showStamp("ДУРАК");
    else if (g.outcome === "draw") showStamp("НИЧЬЯ");
    else hideStamp();
  } else {
    hideStamp();
  }
}

// =========================================================
// CROCODILE LIVE CANVAS (14 COLORS + FLOOD FILL) + 3s COOLDOWN GUESSING
// =========================================================
export class CrocodileViewController {
  constructor({ sendWS, playSound }) {
    this.sendWS = sendWS;
    this.playSound = playSound;

    this.gameId = null;
    this.canvas = null;
    this.ctx = null;
    this.logEl = null;
    this.w = 460;
    this.h = 285;
    this.color = DRAW_PALETTE[0].hex;
    this.size = 4;
    this.tool = "pen"; // "pen" | "fill" | "eraser"
    this.drawing = false;
    this.lastPt = null;
    this.pendingSegs = [];
    this.flushTimer = null;
    this.countdownTimer = null;
    this.guessCooldownTimer = null;
    this.guessCooldownUntil = 0;
    this.roundEndsAt = null;
    this.timerEl = null;

    this._onMouseMove = (e) => {
      if (!this.drawing || !this.canvas || this.tool === "fill") return;
      const pt = this._getPt(e);
      const isErase = this.tool === "eraser";
      const seg = {
        x0: this.lastPt.x,
        y0: this.lastPt.y,
        x1: pt.x,
        y1: pt.y,
        color: this.color,
        size: isErase ? Math.max(14, this.size * 3.4) : this.size,
        erase: isErase,
      };
      this._drawSeg(seg);
      this.pendingSegs.push(seg);
      this.lastPt = pt;
    };

    this._onMouseUp = () => {
      if (!this.drawing) return;
      this.drawing = false;
      this.lastPt = null;
      this._flushStrokes();
    };

    window.addEventListener("mousemove", this._onMouseMove);
    window.addEventListener("mouseup", this._onMouseUp);
  }

  destroy() {
    this.drawing = false;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.guessCooldownTimer) {
      clearInterval(this.guessCooldownTimer);
      this.guessCooldownTimer = null;
    }
    this.canvas = null;
    this.ctx = null;
    this.logEl = null;
  }

  _getPt(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: Math.round((((e.clientX - rect.left) / rect.width) * this.w) * 10) / 10,
      y: Math.round((((e.clientY - rect.top) / rect.height) * this.h) * 10) / 10,
    };
  }

  _clearPaper() {
    if (!this.ctx) return;
    this.ctx.save();
    this.ctx.fillStyle = "#f2e5c6";
    this.ctx.fillRect(0, 0, this.w, this.h);
    this.ctx.restore();
  }

  _drawSeg(seg) {
    if (!this.ctx) return;
    if (seg.op === "fill") {
      floodFillCanvas(this.ctx, this.w, this.h, seg.x, seg.y, seg.color);
      return;
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = seg.erase ? "#f2e5c6" : (seg.color || "#16223e");
    ctx.lineWidth = seg.size || 4;
    ctx.beginPath();
    ctx.moveTo(seg.x0, seg.y0);
    ctx.lineTo(seg.x1, seg.y1);
    ctx.stroke();
    ctx.restore();
  }

  appendSegments(segments) {
    if (!Array.isArray(segments) || !this.ctx) return;
    for (const seg of segments) this._drawSeg(seg);
  }

  applyRemoteFill(op) {
    if (!this.ctx || !op) return;
    floodFillCanvas(this.ctx, this.w, this.h, op.x, op.y, op.color);
  }

  clearRemote() {
    this._clearPaper();
  }

  // Appends a single guess line WITHOUT touching canvas or input focus!
  appendGuess(item) {
    if (!this.logEl || !item) return;
    const ph = this.logEl.querySelector(".croc-empty-ph");
    if (ph) ph.remove();
    const row = document.createElement("div");
    row.className = `croc-guess-row ${item.correct ? "is-correct" : ""}`;
    const who = document.createElement("strong");
    who.textContent = `${item.user_name}: `;
    const txt = document.createElement("span");
    txt.textContent = item.correct ? `${item.text} ✓` : item.text;
    row.append(who, txt);
    this.logEl.appendChild(row);
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  _flushStrokes() {
    if (!this.pendingSegs.length || !this.gameId) return;
    const batch = this.pendingSegs.splice(0, this.pendingSegs.length);
    this.sendWS?.({ type: "game_croc_draw", game_id: this.gameId, segments: batch });
  }

  render(container, g) {
    this.destroy();
    this.gameId = g.game_id;
    container.innerHTML = "";

    const isSpec = Boolean(g.spectating);
    const isDrawer = !isSpec && Boolean(g.is_drawer);

    // 1. Scoreboard + Round + Timer bar
    const topBar = document.createElement("div");
    topBar.className = "croc-top-bar";

    const scoresWrap = document.createElement("div");
    scoresWrap.className = "croc-scores";
    for (const sc of g.scores || []) {
      const chip = document.createElement("span");
      chip.className = `croc-score-chip ${sc.is_drawer ? "is-drawer" : ""}`;
      chip.textContent = `${sc.is_drawer ? "✎ " : ""}${sc.name}: ${sc.score}`;
      scoresWrap.appendChild(chip);
    }

    const timerEl = document.createElement("span");
    timerEl.className = "croc-timer";
    this.timerEl = timerEl;
    this.roundEndsAt = g.round_ends_at_ms || null;
    if (this.roundEndsAt) {
      const updateTimer = () => {
        const left = Math.max(0, Math.ceil((this.roundEndsAt - Date.now()) / 1000));
        timerEl.textContent = `Раунд ${g.round_num} · ${left}с`;
      };
      updateTimer();
      this.countdownTimer = window.setInterval(updateTimer, 500);
    } else {
      timerEl.textContent = `Раунд ${g.round_num}`;
    }

    topBar.append(scoresWrap, timerEl);
    container.appendChild(topBar);

    // 2. Phase: CHOOSING WORD
    if (g.phase === "choosing") {
      if (isDrawer) {
        const heading = document.createElement("div");
        heading.className = "hand-heading";
        heading.textContent = "Ваша очередь рисовать! Напишите слово:";
        container.appendChild(heading);

        const form = document.createElement("form");
        form.className = "croc-word-form";
        form.autocomplete = "off";

        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 42;
        input.className = "croc-input";
        input.placeholder = "Например: ёжик, маяк, ракета...";
        input.required = true;

        const goBtn = document.createElement("button");
        goBtn.type = "submit";
        goBtn.className = "hand-btn hand-btn-sm";
        goBtn.textContent = "Начать рисовать";

        form.append(input, goBtn);
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const w = input.value.trim();
          if (!w) return;
          this.sendWS?.({ type: "game_croc_word", game_id: g.game_id, word: w });
        });
        container.appendChild(form);

        if (g.suggestions?.length) {
          const sugRow = document.createElement("div");
          sugRow.className = "croc-suggestions";
          const lbl = document.createElement("span");
          lbl.className = "hand-note";
          lbl.textContent = "Или выберите идею:";
          sugRow.appendChild(lbl);
          for (const w of g.suggestions) {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "katana-preview-pill";
            chip.textContent = w;
            chip.addEventListener("click", () => {
              input.value = w;
              input.focus();
            });
            sugRow.appendChild(chip);
          }
          container.appendChild(sugRow);
        }

        requestAnimationFrame(() => input.focus());
      } else {
        const heading = document.createElement("div");
        heading.className = "hand-heading";
        heading.textContent = `${g.drawer_name} загадывает слово...`;
        const note = document.createElement("div");
        note.className = "hand-note";
        note.textContent = "Как только слово будет введено, начнётся рисование!";
        container.append(heading, note);
      }
      return;
    }

    // 3. Phase: DRAWING or ROUND_END
    const wordBanner = document.createElement("div");
    wordBanner.className = "croc-word-banner";
    if (g.phase === "round_end") {
      wordBanner.textContent = g.round_winner_name
        ? `${g.round_winner_name} угадал(а)! Слово: «${g.secret_word}»`
        : `Раунд окончен! Слово было: «${g.secret_word}»`;
    } else if (isDrawer) {
      wordBanner.textContent = `Рисуйте: «${g.secret_word}»`;
    } else {
      wordBanner.textContent = `${g.drawer_name} рисует: ${g.word_mask} (${g.word_len} букв)`;
    }
    container.appendChild(wordBanner);

    const mainSplit = document.createElement("div");
    mainSplit.className = "croc-main-split";

    // Left: Canvas + (if drawer) rich 14-color ink toolbar + Flood Fill
    const leftCol = document.createElement("div");
    leftCol.className = "croc-canvas-col";

    if (isDrawer && g.phase === "drawing") {
      const tbWrap = document.createElement("div");
      tbWrap.className = "sketch-toolbar-stack";

      const colorsBox = document.createElement("div");
      colorsBox.className = "sketch-colors";

      const controlsRow = document.createElement("div");
      controlsRow.className = "sketch-toolbar";

      const sizesBox = document.createElement("div");
      sizesBox.className = "sketch-sizes";

      const fillBtn = document.createElement("button");
      fillBtn.type = "button";
      fillBtn.className = "hand-btn hand-btn-sm";
      fillBtn.textContent = "Заливка";
      fillBtn.title = "Залить замкнутую область выбранным цветом";

      const eraserBtn = document.createElement("button");
      eraserBtn.type = "button";
      eraserBtn.className = "hand-btn hand-btn-sm";
      eraserBtn.textContent = "Ластик";

      const clrBtn = document.createElement("button");
      clrBtn.type = "button";
      clrBtn.className = "hand-btn hand-btn-sm";
      clrBtn.textContent = "Очистить";

      const syncTools = () => {
        colorsBox.querySelectorAll(".sketch-color-dot").forEach((n, idx) => {
          n.classList.toggle("is-active", this.tool !== "eraser" && DRAW_PALETTE[idx].hex === this.color);
        });
        sizesBox.querySelectorAll(".sketch-size-btn").forEach((n) => {
          n.classList.toggle("is-active", Number(n.dataset.sz) === this.size);
        });
        fillBtn.classList.toggle("is-active", this.tool === "fill");
        eraserBtn.classList.toggle("is-active", this.tool === "eraser");
        wrap.classList.toggle("is-fill-mode", this.tool === "fill");
      };

      for (const col of DRAW_PALETTE) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "sketch-color-dot";
        b.style.background = col.hex;
        b.title = col.label;
        b.addEventListener("click", () => {
          this.color = col.hex;
          if (this.tool === "eraser") this.tool = "pen";
          syncTools();
        });
        colorsBox.appendChild(b);
      }

      for (const sz of [2.5, 5, 9.5]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "sketch-size-btn";
        b.dataset.sz = String(sz);
        b.innerHTML = `<span style="width:${Math.round(sz + 4)}px;height:${Math.round(sz + 4)}px"></span>`;
        b.addEventListener("click", () => {
          this.size = sz;
          if (this.tool === "fill") this.tool = "pen";
          syncTools();
        });
        sizesBox.appendChild(b);
      }

      fillBtn.addEventListener("click", () => {
        this.tool = this.tool === "fill" ? "pen" : "fill";
        syncTools();
      });

      eraserBtn.addEventListener("click", () => {
        this.tool = this.tool === "eraser" ? "pen" : "eraser";
        syncTools();
      });

      clrBtn.addEventListener("click", () => {
        this._clearPaper();
        this.sendWS?.({ type: "game_croc_clear", game_id: g.game_id });
      });

      controlsRow.append(sizesBox, fillBtn, eraserBtn, clrBtn);
      tbWrap.append(colorsBox, controlsRow);
      leftCol.appendChild(tbWrap);

      // Deferred initial tool sync after `wrap` is created below
      this._pendingSyncTools = syncTools;
    }

    const wrap = document.createElement("div");
    wrap.className = `croc-canvas-wrap ${isDrawer && g.phase === "drawing" ? "is-drawable" : ""}`;
    const canvas = document.createElement("canvas");
    canvas.className = "croc-canvas";
    canvas.width = this.w;
    canvas.height = this.h;
    wrap.appendChild(canvas);
    leftCol.appendChild(wrap);

    if (this._pendingSyncTools) {
      this._pendingSyncTools();
      this._pendingSyncTools = null;
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this._clearPaper();
    this.appendSegments(g.strokes || []);

    if (isDrawer && g.phase === "drawing") {
      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const pt = this._getPt(e);
        if (this.tool === "fill") {
          this._flushStrokes();
          const fx = Math.round(pt.x);
          const fy = Math.round(pt.y);
          floodFillCanvas(this.ctx, this.w, this.h, fx, fy, this.color);
          this.sendWS?.({
            type: "game_croc_fill",
            game_id: g.game_id,
            x: fx,
            y: fy,
            color: this.color,
          });
          this.playSound?.("knob");
          return;
        }
        this.drawing = true;
        this.lastPt = pt;
        const isErase = this.tool === "eraser";
        const dot = {
          x0: pt.x,
          y0: pt.y,
          x1: pt.x + 0.1,
          y1: pt.y + 0.1,
          color: this.color,
          size: isErase ? Math.max(14, this.size * 3.4) : this.size,
          erase: isErase,
        };
        this._drawSeg(dot);
        this.pendingSegs.push(dot);
      });
      this.flushTimer = window.setInterval(() => this._flushStrokes(), 45);
    }

    // Right: Guesses log + guess input with 3-second cooldown
    const rightCol = document.createElement("div");
    rightCol.className = "croc-guess-col";

    const log = document.createElement("div");
    log.className = "croc-guess-log";
    this.logEl = log;
    for (const item of g.guesses || []) {
      this.appendGuess(item);
    }
    if (!g.guesses?.length) {
      const ph = document.createElement("div");
      ph.className = "hand-note croc-empty-ph";
      ph.textContent = "Пока нет догадок...";
      log.appendChild(ph);
    }
    rightCol.appendChild(log);
    requestAnimationFrame(() => {
      log.scrollTop = log.scrollHeight;
    });

    if (!isSpec && !isDrawer && g.phase === "drawing") {
      const gForm = document.createElement("form");
      gForm.className = "croc-guess-form";
      gForm.autocomplete = "off";

      const gInput = document.createElement("input");
      gInput.type = "text";
      gInput.maxLength = 60;
      gInput.className = "croc-input";
      gInput.placeholder = "Что это?..";

      const gBtn = document.createElement("button");
      gBtn.type = "submit";
      gBtn.className = "hand-btn hand-btn-sm croc-send-btn";
      gBtn.textContent = "→";

      const updateCooldownUI = () => {
        const remMs = this.guessCooldownUntil - Date.now();
        if (remMs > 0) {
          gBtn.disabled = true;
          gBtn.textContent = `${Math.ceil(remMs / 1000)}с`;
        } else {
          gBtn.disabled = false;
          gBtn.textContent = "→";
          if (this.guessCooldownTimer) {
            clearInterval(this.guessCooldownTimer);
            this.guessCooldownTimer = null;
          }
        }
      };

      const startCooldown = () => {
        this.guessCooldownUntil = Date.now() + 3000;
        updateCooldownUI();
        if (this.guessCooldownTimer) clearInterval(this.guessCooldownTimer);
        this.guessCooldownTimer = window.setInterval(updateCooldownUI, 150);
      };

      gForm.append(gInput, gBtn);
      gForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (Date.now() < this.guessCooldownUntil) return;
        const val = gInput.value.trim();
        if (!val) return;
        gInput.value = "";
        startCooldown();
        this.sendWS?.({ type: "game_croc_guess", game_id: g.game_id, text: val });
      });
      rightCol.appendChild(gForm);
      requestAnimationFrame(() => gInput.focus());
    }

    if (!isSpec && g.phase === "round_end") {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "hand-btn hand-btn-sm";
      nextBtn.textContent = "Следующий раунд →";
      nextBtn.addEventListener("click", () => {
        this.sendWS?.({ type: "game_croc_next", game_id: g.game_id });
      });
      rightCol.appendChild(nextBtn);
    } else if (isDrawer && g.phase === "drawing") {
      const skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "hand-btn hand-btn-sm";
      skipBtn.textContent = "Сменить раунд";
      skipBtn.addEventListener("click", () => {
        this.sendWS?.({ type: "game_croc_next", game_id: g.game_id });
      });
      rightCol.appendChild(skipBtn);
    }

    mainSplit.append(leftCol, rightCol);
    container.appendChild(mainSplit);
  }
}
