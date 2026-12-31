/**
 * Vintage Wooden Mantel Clock (right next to the Kerosene Lantern)
 * - Syncs with PC local time by default
 * - Hands are locked until the top brass pin (#btn-clock-crown) is clicked & pulled up
 * - While pulled up: clock pauses and user can drag the hands around the dial (or use scroll wheel)
 * - Clicking the pin again pushes it back down and resumes ticking from the newly set time
 * - Double-clicking the pin resets back to exact PC time
 */

export class VintageClockController {
  constructor(options = {}) {
    this.playSound = options.playSound;
    this.onToast = options.onToast;

    this.root = document.getElementById("vintage-clock");
    this.crownBtn = document.getElementById("btn-clock-crown");
    this.dialArea = document.getElementById("clock-dial-hit");
    this.hourHand = document.getElementById("clock-hand-hour");
    this.minHand = document.getElementById("clock-hand-min");
    this.secHand = document.getElementById("clock-hand-sec");

    if (!this.root || !this.crownBtn || !this.dialArea) return;

    this.isSetting = false;
    this.offsetMs = 0; // 0 = exact PC time
    this.frozenTimeMs = Date.now();

    this.dragging = false;
    this.lastAngleDeg = 0;
    this.lastTickBucket = 0;

    this._bindEvents();
    this._tick();
    this.timerId = window.setInterval(() => this._tick(), 200);
  }

  _bindEvents() {
    this.crownBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleCrown();
    });

    this.crownBtn.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      this.offsetMs = 0;
      this.isSetting = false;
      this.dragging = false;
      this.root.classList.remove("is-setting", "is-dragging");
      this._updateCrownTitle();
      this._tick();
      this.playSound?.("knob");
      this.onToast?.("Часы синхронизированы со временем ПК.", "info");
    });

    this.dialArea.addEventListener("mousedown", (e) => {
      if (!this.isSetting || e.button !== 0) return;
      e.preventDefault();
      this.dragging = true;
      this.root.classList.add("is-dragging");
      this.lastAngleDeg = this._pointerAngleDeg(e.clientX, e.clientY);
      this.lastTickBucket = Math.floor(this.frozenTimeMs / (5 * 60 * 1000));
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.dragging || !this.isSetting) return;
      const ang = this._pointerAngleDeg(e.clientX, e.clientY);
      let delta = ang - this.lastAngleDeg;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      this.lastAngleDeg = ang;

      // 360 degrees of minute hand = 60 minutes (6 deg per minute)
      const deltaMinutes = delta / 6;
      this.frozenTimeMs += deltaMinutes * 60 * 1000;
      this._renderTime(new Date(this.frozenTimeMs));

      const bucket = Math.floor(this.frozenTimeMs / (5 * 60 * 1000));
      if (bucket !== this.lastTickBucket) {
        this.lastTickBucket = bucket;
        this.playSound?.("slot_tick");
      }
    });

    document.addEventListener("mouseup", () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.root.classList.remove("is-dragging");
    });

    this.dialArea.addEventListener(
      "wheel",
      (e) => {
        if (!this.isSetting) return;
        e.preventDefault();
        const stepMin = e.deltaY < 0 ? 1 : -1;
        this.frozenTimeMs += stepMin * 60 * 1000;
        this._renderTime(new Date(this.frozenTimeMs));
        this.playSound?.("slot_tick");
      },
      { passive: false }
    );

    this._updateCrownTitle();
  }

  toggleCrown() {
    if (!this.isSetting) {
      // Pull pin UP -> pause & unlock hands
      this.frozenTimeMs = Date.now() + this.offsetMs;
      this.isSetting = true;
      this.root.classList.add("is-setting");
      this.playSound?.("knob");
    } else {
      // Push pin DOWN -> lock hands & resume ticking from set time
      this.offsetMs = this.frozenTimeMs - Date.now();
      this.isSetting = false;
      this.dragging = false;
      this.root.classList.remove("is-setting", "is-dragging");
      this.playSound?.("knob");
      this._tick();
    }
    this._updateCrownTitle();
  }

  _updateCrownTitle() {
    if (this.isSetting) {
      this.crownBtn.title = "Нажмите на штырёк, чтобы опустить его и запустить часы (двойной клик — время ПК)";
      this.dialArea.style.cursor = "grab";
    } else {
      this.crownBtn.title = "Нажмите на штырёк сверху, чтобы перевести стрелки часов";
      this.dialArea.style.cursor = "default";
    }
  }

  _pointerAngleDeg(clientX, clientY) {
    const rect = this.dialArea.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // 0 deg at 12 o'clock, increasing clockwise
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90;
  }

  _tick() {
    if (this.isSetting) return;
    const d = new Date(Date.now() + this.offsetMs);
    this._renderTime(d);
  }

  _renderTime(date) {
    const h = date.getHours() % 12;
    const m = date.getMinutes();
    const s = date.getSeconds();

    const hourAngle = (h + m / 60 + s / 3600) * 30;
    const minAngle = (m + s / 60) * 6;
    const secAngle = s * 6;

    if (this.hourHand) this.hourHand.setAttribute("transform", `rotate(${hourAngle.toFixed(2)} 130 112)`);
    if (this.minHand) this.minHand.setAttribute("transform", `rotate(${minAngle.toFixed(2)} 130 112)`);
    if (this.secHand) this.secHand.setAttribute("transform", `rotate(${secAngle.toFixed(2)} 130 85)`);

    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(m).padStart(2, "0");
    this.root.setAttribute(
      "aria-label",
      this.isSetting ? `Настройка часов: ${hh}:${mm}` : `Настольные часы: ${hh}:${mm}`
    );
  }
}
