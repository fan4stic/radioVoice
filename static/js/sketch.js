/**
 * Quick Fountain-Pen Ink Sketch Pad for the Notebook ("Журнал связи")
 * Includes 14 colors + Flood Fill ("Заливка") + Eraser + Undo -> pastes directly into Notebook!
 */

import { DRAW_PALETTE, floodFillCanvas } from "/static/js/party_ui.js?v=23";

export class NotebookSketchPad {
  constructor(options = {}) {
    this.onSubmitBlob = options.onSubmitBlob;
    this.playSound = options.playSound;

    this.win = document.getElementById("notebook-sketch-window");
    this.dragHandle = document.getElementById("notebook-sketch-drag");
    this.closeBtn = document.getElementById("btn-sketch-close");
    this.canvas = document.getElementById("notebook-sketch-canvas");
    this.colorsWrap = document.getElementById("sketch-colors");
    this.sizesWrap = document.getElementById("sketch-sizes");
    this.fillBtn = document.getElementById("btn-sketch-fill");
    this.eraserBtn = document.getElementById("btn-sketch-eraser");
    this.undoBtn = document.getElementById("btn-sketch-undo");
    this.clearBtn = document.getElementById("btn-sketch-clear");
    this.sendBtn = document.getElementById("btn-sketch-send");

    if (!this.win || !this.canvas) return;

    this.ctx = this.canvas.getContext("2d");
    this.w = 460;
    this.h = 300;
    this.color = DRAW_PALETTE[0].hex;
    this.size = 4.2;
    this.tool = "pen"; // "pen" | "fill" | "eraser"
    this.drawing = false;
    this.lastPt = null;
    this.hasInk = false;
    this.undoStack = [];

    this._initCanvas();
    this._buildToolbar();
    this._bindEvents();
  }

  _initCanvas() {
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this._clearPaper(false);
  }

  _clearPaper(saveUndo = true) {
    if (saveUndo) this._pushUndo();
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#f2e5c6";
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.restore();
    this.hasInk = false;
  }

  _pushUndo() {
    try {
      this.undoStack.push(this.ctx.getImageData(0, 0, this.w, this.h));
      if (this.undoStack.length > 25) this.undoStack.shift();
    } catch {
      // ignore
    }
  }

  _buildToolbar() {
    this.colorsWrap.innerHTML = "";
    for (const col of DRAW_PALETTE) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sketch-color-dot";
      btn.style.background = col.hex;
      btn.title = col.label;
      btn.addEventListener("click", () => {
        this.color = col.hex;
        if (this.tool === "eraser") this.tool = "pen";
        this._syncToolUI();
      });
      this.colorsWrap.appendChild(btn);
    }

    this.sizesWrap.innerHTML = "";
    for (const [sz, label] of [[2, "Тонко"], [4.2, "Средне"], [8.5, "Жирно"]]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sketch-size-btn";
      btn.dataset.sz = String(sz);
      btn.title = label;
      btn.innerHTML = `<span style="width:${Math.round(sz + 4)}px;height:${Math.round(sz + 4)}px"></span>`;
      btn.addEventListener("click", () => {
        this.size = sz;
        if (this.tool === "fill") this.tool = "pen";
        this._syncToolUI();
      });
      this.sizesWrap.appendChild(btn);
    }
    this._syncToolUI();
  }

  _syncToolUI() {
    this.colorsWrap.querySelectorAll(".sketch-color-dot").forEach((b, i) => {
      b.classList.toggle("is-active", this.tool !== "eraser" && DRAW_PALETTE[i].hex === this.color);
    });
    this.sizesWrap.querySelectorAll(".sketch-size-btn").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.sz) === this.size);
    });
    this.fillBtn?.classList.toggle("is-active", this.tool === "fill");
    this.eraserBtn?.classList.toggle("is-active", this.tool === "eraser");
    this.canvas.parentElement?.classList.toggle("is-fill-mode", this.tool === "fill");
  }

  _getCanvasPt(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.w,
      y: ((e.clientY - rect.top) / rect.height) * this.h,
    };
  }

  _bindEvents() {
    this.closeBtn.addEventListener("click", () => this.close());

    this.fillBtn?.addEventListener("click", () => {
      this.tool = this.tool === "fill" ? "pen" : "fill";
      this._syncToolUI();
    });

    this.eraserBtn.addEventListener("click", () => {
      this.tool = this.tool === "eraser" ? "pen" : "eraser";
      this._syncToolUI();
    });

    this.undoBtn.addEventListener("click", () => {
      if (!this.undoStack.length) return;
      const snap = this.undoStack.pop();
      this.ctx.putImageData(snap, 0, 0);
      this.playSound?.("knob");
    });

    this.clearBtn.addEventListener("click", () => {
      this._clearPaper(true);
      this.playSound?.("page");
    });

    this.sendBtn.addEventListener("click", () => this._submit());

    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this._pushUndo();
      this.hasInk = true;
      const pt = this._getCanvasPt(e);
      if (this.tool === "fill") {
        floodFillCanvas(this.ctx, this.w, this.h, pt.x, pt.y, this.color);
        this.playSound?.("knob");
        return;
      }
      this.drawing = true;
      this.lastPt = pt;
      this._drawSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
    });

    window.addEventListener("mousemove", (e) => {
      if (!this.drawing) return;
      const pt = this._getCanvasPt(e);
      this._drawSegment(this.lastPt, pt);
      this.lastPt = pt;
    });

    window.addEventListener("mouseup", () => {
      this.drawing = false;
      this.lastPt = null;
    });

    // Draggable header
    let draggingWin = false;
    let ox = 0;
    let oy = 0;
    this.dragHandle.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      draggingWin = true;
      const rect = this.win.getBoundingClientRect();
      this.win.style.transform = "rotate(-0.4deg)";
      this.win.style.left = `${rect.left}px`;
      this.win.style.top = `${rect.top}px`;
      ox = e.clientX - rect.left;
      oy = e.clientY - rect.top;
    });
    document.addEventListener("mousemove", (e) => {
      if (!draggingWin) return;
      this.win.style.left = `${Math.max(8, Math.min(window.innerWidth - 100, e.clientX - ox))}px`;
      this.win.style.top = `${Math.max(48, Math.min(window.innerHeight - 80, e.clientY - oy))}px`;
    });
    document.addEventListener("mouseup", () => {
      draggingWin = false;
    });
  }

  _drawSegment(a, b) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const isErase = this.tool === "eraser";
    ctx.strokeStyle = isErase ? "#f2e5c6" : this.color;
    ctx.lineWidth = isErase ? Math.max(12, this.size * 3.2) : this.size;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  open() {
    this.undoStack = [];
    this._clearPaper(false);
    this.win.classList.remove("hidden");
    this.playSound?.("page");
  }

  close() {
    this.drawing = false;
    this.win.classList.add("hidden");
  }

  async _submit() {
    if (!this.hasInk) return;
    this.sendBtn.disabled = true;
    try {
      const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, "image/png"));
      if (blob && this.onSubmitBlob) {
        await this.onSubmitBlob(blob);
        this.close();
      }
    } finally {
      this.sendBtn.disabled = false;
    }
  }
}
