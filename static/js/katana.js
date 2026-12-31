/**
 * Hand-drawn Sumi-e Fountain-Pen Katana Parry Game
 * - Parry via Left Mouse Click (LMB) or Spacebar
 * - Supports 5 hand-drawn vintage backgrounds, 5 epic parry VFX themes, and 6 samurai skins
 * - Good Parry: crisp themed blade slash & particles bursting slightly outside the paper sheet
 * - Perfect Parry: hit-stop freeze, epic sound, full-viewport expanding shockwave & themed VFX across the desk!
 */

const TARGET_RING_R = 28;
const PERFECT_WINDOW_MS = 72;
const GOOD_WINDOW_MS = 165;
const PERFECT_RING_PX = 7;
const GOOD_RING_PX = 16;
const WHIFF_COOLDOWN_MS = 220;

export const KATANA_SHOP = {
  backgrounds: [
    { id: "default", name: "Обычный", desc: "Холмы на горизонте", price: 0 },
    { id: "village", name: "Деревня", desc: "Старые крыши и пагоды", price: 250 },
    { id: "street", name: "У стены дома", desc: "Тихая улочка с окнами", price: 250 },
    { id: "forest", name: "В лесу", desc: "Густые деревья на фоне", price: 250 },
    { id: "bridge", name: "На мосту", desc: "Деревянный мост над рекой", price: 250 },
  ],
  effects: [
    { id: "default", name: "Обычный", desc: "Классический росчерк клинка", price: 0 },
    { id: "dark", name: "Тёмный", desc: "Теневой разлом и чернильные молнии", price: 250 },
    { id: "sakura", name: "Цветки сакуры", desc: "Вихрь лепестков и розовая дуга", price: 250 },
    { id: "light", name: "Светлый", desc: "Золотое сияние и лучи света", price: 250 },
    { id: "forest", name: "Лесной", desc: "Изумрудный ветер и кружащиеся листья", price: 250 },
  ],
  skins: [
    { id: "default", name: "Обычный", desc: "Ронин в шляпе каса", price: 0 },
    { id: "baggy", name: "Мешковатая одежда", desc: "Свободная накидка до земли", price: 250 },
    { id: "cloak", name: "С плащом", desc: "Развевающийся за спиной плащ", price: 250 },
    { id: "headless", name: "Без головы", desc: "Шляпа парит сама по себе", price: 250 },
    { id: "crown", name: "С короной", desc: "Корона вместо шляпы", price: 250 },
    { id: "scarf", name: "С шарфом", desc: "Длинный шарф на ветру", price: 250 },
  ],
};

function getInkPalette() {
  const dark = document.body.classList.contains("theme-dark");
  return {
    dark,
    ink: dark ? "#e2d6be" : "#15203a",
    inkSoft: dark ? "rgba(226, 214, 190, 0.45)" : "rgba(21, 32, 58, 0.38)",
    inkBg: dark ? "rgba(226, 214, 190, 0.36)" : "rgba(21, 32, 58, 0.34)",
    inkBgStrong: dark ? "rgba(226, 214, 190, 0.54)" : "rgba(21, 32, 58, 0.52)",
    bladeCore: dark ? "#fff5db" : "#fff9ea",
    gold: dark ? "#e8bd6a" : "#c78622",
    crimson: dark ? "#d9645d" : "#9c251f",
    steel: dark ? "#c9d7ea" : "#22467c",
  };
}

function getEffectColors(fxId, pal) {
  if (fxId === "dark") {
    return {
      flash: pal.dark ? "rgba(20, 10, 32, 0.42)" : "rgba(18, 12, 30, 0.24)",
      waveMain: pal.dark ? "#7d5ca8" : "#231438",
      waveOuter: "#0b0714",
      slashOuter: "#0f091b",
      slashCore: pal.dark ? "#b794e6" : "#6c489c",
      sparkA: "#160d26",
      sparkB: pal.dark ? "#c7a4f2" : "#5e3c8c",
      bladeGood: pal.dark ? "#b794e6" : "#3a225c",
    };
  }
  if (fxId === "sakura") {
    return {
      flash: "rgba(248, 206, 218, 0.24)",
      waveMain: pal.dark ? "#e8a0b6" : "#c95b7d",
      waveOuter: pal.dark ? "#f5cad8" : "#8f3250",
      slashOuter: pal.dark ? "#d47392" : "#9c3959",
      slashCore: "#fff0f5",
      sparkA: "#f2a7be",
      sparkB: "#d66084",
      bladeGood: pal.dark ? "#f2a7be" : "#b8486c",
    };
  }
  if (fxId === "light") {
    return {
      flash: "rgba(255, 244, 208, 0.34)",
      waveMain: pal.dark ? "#f5d78c" : "#d99d2b",
      waveOuter: "#fff6dc",
      slashOuter: pal.dark ? "#e0b354" : "#b87f19",
      slashCore: "#fffdf2",
      sparkA: "#ffe7a8",
      sparkB: "#d49828",
      bladeGood: pal.dark ? "#f7dc94" : "#c78b1e",
    };
  }
  if (fxId === "forest") {
    return {
      flash: "rgba(182, 224, 188, 0.2)",
      waveMain: pal.dark ? "#7db883" : "#2f6e3f",
      waveOuter: pal.dark ? "#b2d9a8" : "#1d4a29",
      slashOuter: pal.dark ? "#4c8a57" : "#245732",
      slashCore: pal.dark ? "#d8f0c8" : "#8ec985",
      sparkA: pal.dark ? "#9cd498" : "#3a7d44",
      sparkB: pal.dark ? "#c7e09f" : "#6b9944",
      bladeGood: pal.dark ? "#8dc992" : "#2c6b3a",
    };
  }
  return {
    flash: "rgba(255, 240, 200, 0.16)",
    waveMain: pal.gold,
    waveOuter: pal.ink,
    slashOuter: pal.ink,
    slashCore: pal.bladeCore,
    sparkA: pal.gold,
    sparkB: pal.bladeCore,
    bladeGood: pal.gold,
  };
}

// ---------- Hand-Drawn Backgrounds ----------
export function drawKatanaBackground(ctx, w, h, bgId, pal, now) {
  const groundY = 266;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (bgId === "village") {
    // Japanese village with curved pagoda roofs (inspired by user sketch!)
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.1;

    // Left pagoda house (upper tier)
    ctx.beginPath();
    ctx.moveTo(22, 108);
    ctx.quadraticCurveTo(64, 100, 82, 54);
    ctx.quadraticCurveTo(88, 96, 134, 108);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(38, 107);
    ctx.lineTo(38, 152);
    ctx.moveTo(116, 107);
    ctx.lineTo(114, 152);
    ctx.moveTo(30, 152);
    ctx.lineTo(122, 150);
    ctx.stroke();

    // Lower porch / eaves on far left
    ctx.beginPath();
    ctx.moveTo(10, 198);
    ctx.quadraticCurveTo(46, 188, 62, 166);
    ctx.quadraticCurveTo(72, 190, 114, 196);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 197);
    ctx.lineTo(30, groundY - 2);
    ctx.moveTo(92, 195);
    ctx.lineTo(94, groundY - 2);
    ctx.stroke();

    // Middle distant pagoda house
    ctx.strokeStyle = pal.inkBg;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(176, 132);
    ctx.quadraticCurveTo(212, 122, 228, 86);
    ctx.quadraticCurveTo(238, 122, 282, 132);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(192, 131);
    ctx.lineTo(194, 174);
    ctx.lineTo(268, 174);
    ctx.lineTo(266, 131);
    ctx.stroke();

    // Right large curved roof / archway house behind rival
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(324, 162);
    ctx.quadraticCurveTo(400, 140, 442, 62);
    ctx.quadraticCurveTo(460, 134, 522, 156);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(356, 156);
    ctx.lineTo(360, groundY - 2);
    ctx.moveTo(494, 150);
    ctx.lineTo(498, groundY - 2);
    // Arch beam
    ctx.moveTo(356, 158);
    ctx.quadraticCurveTo(426, 148, 494, 152);
    ctx.stroke();
  } else if (bgId === "street") {
    // Narrow street along an old timber wall with sloped tiled roof & windows (user sketch!)
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.2;

    // Long horizontal roof eaves line
    ctx.beginPath();
    ctx.moveTo(12, 118);
    ctx.quadraticCurveTo(w * 0.5, 114, w - 12, 120);
    ctx.stroke();

    // Sloped roof tile ribs above the eaves
    const ribs = [36, 78, 146, 206, 266, 336, 396, 444, 492];
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = pal.inkBg;
    for (let i = 0; i < ribs.length; i++) {
      const rx = ribs[i];
      const tilt = i < 4 ? 18 - i * 4 : -(i - 4) * 5;
      ctx.beginPath();
      ctx.moveTo(rx + tilt, 24);
      ctx.quadraticCurveTo(rx + tilt * 0.4, 70, rx, 116);
      ctx.stroke();
    }

    // Vertical wooden wall pillars
    ctx.strokeStyle = pal.inkBg;
    ctx.lineWidth = 2;
    for (const px of [154, 344]) {
      ctx.beginPath();
      ctx.moveTo(px, 120);
      ctx.lineTo(px + 2, groundY - 1);
      ctx.stroke();
    }

    // Hand-drawn rectangular shoji windows along the wall
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2;
    const windows = [
      { x: 24, y: 142, ww: 54, wh: 78 },
      { x: 214, y: 144, ww: 64, wh: 74 },
      { x: 432, y: 142, ww: 64, wh: 76 },
    ];
    for (const win of windows) {
      ctx.beginPath();
      ctx.moveTo(win.x, win.y);
      ctx.lineTo(win.x + win.ww, win.y + 2);
      ctx.lineTo(win.x + win.ww - 2, win.y + win.wh);
      ctx.lineTo(win.x + 1, win.y + win.wh - 2);
      ctx.closePath();
      ctx.stroke();

      // Subtle shoji cross lattice
      ctx.save();
      ctx.strokeStyle = pal.inkBg;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(win.x + win.ww * 0.5, win.y + 2);
      ctx.lineTo(win.x + win.ww * 0.5, win.y + win.wh - 2);
      ctx.moveTo(win.x + 2, win.y + win.wh * 0.5);
      ctx.lineTo(win.x + win.ww - 2, win.y + win.wh * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  } else if (bgId === "forest") {
    // Hand-drawn forest with trunks, leafy canopies & gentle swaying leaves (user sketch!)
    const sway = Math.sin(now * 0.0018) * 3;
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.1;

    const trees = [
      { x: 84, topY: 98, trunkW: 22, canopyR: 62 },
      { x: 242, topY: 84, trunkW: 26, canopyR: 72 },
      { x: 422, topY: 112, trunkW: 24, canopyR: 64 },
    ];

    // Distant treeline silhouette
    ctx.save();
    ctx.strokeStyle = pal.inkBg;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(12, 132);
    ctx.quadraticCurveTo(50, 74, 118, 92);
    ctx.quadraticCurveTo(182, 46, 266, 76);
    ctx.quadraticCurveTo(336, 44, 412, 92);
    ctx.quadraticCurveTo(474, 70, 518, 128);
    ctx.stroke();
    ctx.restore();

    for (const tr of trees) {
      // Trunk
      ctx.strokeStyle = pal.inkBgStrong;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(tr.x - tr.trunkW * 0.5, groundY);
      ctx.quadraticCurveTo(tr.x - tr.trunkW * 0.35, (groundY + tr.topY) * 0.55, tr.x - tr.trunkW * 0.45 + sway * 0.3, tr.topY + 34);
      ctx.moveTo(tr.x + tr.trunkW * 0.5, groundY);
      ctx.quadraticCurveTo(tr.x + tr.trunkW * 0.28, (groundY + tr.topY) * 0.55, tr.x + tr.trunkW * 0.4 + sway * 0.3, tr.topY + 34);
      ctx.stroke();

      // Puffy irregular hand-drawn canopy
      const cx = tr.x + sway;
      const cy = tr.topY + 6;
      const r = tr.canopyR;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.78, cy + r * 0.36);
      ctx.quadraticCurveTo(cx - r * 1.05, cy - r * 0.1, cx - r * 0.55, cy - r * 0.56);
      ctx.quadraticCurveTo(cx - r * 0.1, cy - r * 0.92, cx + r * 0.45, cy - r * 0.58);
      ctx.quadraticCurveTo(cx + r * 1.04, cy - r * 0.18, cx + r * 0.76, cy + r * 0.34);
      ctx.quadraticCurveTo(cx + r * 0.22, cy + r * 0.62, cx - r * 0.22, cy + r * 0.46);
      ctx.quadraticCurveTo(cx - r * 0.55, cy + r * 0.56, cx - r * 0.78, cy + r * 0.36);
      ctx.stroke();
    }

    // Subtle drifting forest leaves
    ctx.strokeStyle = pal.inkBg;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const lx = ((now * (0.02 + i * 0.004) + i * 135) % (w - 40)) + 20;
      const ly = 135 + Math.sin(now * 0.002 + i * 1.9) * 32 + i * 18;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 5, 2.3, Math.sin(now * 0.003 + i) * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (bgId === "bridge") {
    // Traditional arched wooden bridge over calm ink water
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.1;

    // Upper & middle bridge handrails behind fighters
    ctx.beginPath();
    ctx.moveTo(16, 206);
    ctx.quadraticCurveTo(w * 0.5, 184, w - 16, 206);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.inkBg;
    ctx.beginPath();
    ctx.moveTo(16, 232);
    ctx.quadraticCurveTo(w * 0.5, 212, w - 16, 232);
    ctx.stroke();

    // Vertical railing posts + giboshi ornamental caps
    const posts = [34, 132, 265, 398, 496];
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2;
    for (const px of posts) {
      const norm = (px - w * 0.5) / (w * 0.5);
      const railY = 195 + norm * norm * 11;
      ctx.beginPath();
      ctx.moveTo(px - 4, railY - 6);
      ctx.lineTo(px - 4, groundY + 2);
      ctx.moveTo(px + 4, railY - 6);
      ctx.lineTo(px + 4, groundY + 2);
      ctx.stroke();

      // Finial cap (giboshi)
      ctx.beginPath();
      ctx.arc(px, railY - 9, 5, Math.PI, 0);
      ctx.closePath();
      ctx.stroke();
    }

    // Bridge deck side beam & support arch below groundY
    ctx.strokeStyle = pal.inkBgStrong;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(18, groundY + 11);
    ctx.quadraticCurveTo(w * 0.5, groundY + 4, w - 18, groundY + 11);
    ctx.stroke();

    // Calm ink water ripples flowing under the bridge
    const drift = (now * 0.018) % 60;
    ctx.strokeStyle = pal.inkBg;
    ctx.lineWidth = 1.4;
    for (let row = 0; row < 2; row++) {
      const wy = groundY + 28 + row * 16;
      for (let x = -40 + drift + row * 28; x < w; x += 84) {
        ctx.beginPath();
        ctx.moveTo(x, wy);
        ctx.quadraticCurveTo(x + 18, wy - 4, x + 38, wy);
        ctx.stroke();
      }
    }
  } else {
    // Default: subtle distant sumi-e ink hills
    ctx.strokeStyle = pal.inkSoft;
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.moveTo(28, 265);
    ctx.quadraticCurveTo(130, 195, 230, 264);
    ctx.quadraticCurveTo(360, 178, 495, 266);
    ctx.stroke();
  }

  // Hand-drawn ground / deck line
  ctx.globalAlpha = 1;
  ctx.strokeStyle = pal.inkSoft;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(20, groundY);
  if (bgId === "bridge") {
    ctx.quadraticCurveTo(w * 0.5, groundY - 5, w - 20, groundY);
  } else {
    ctx.quadraticCurveTo(w * 0.5, groundY - 4, w - 20, groundY + 2);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------- Hand-Drawn Samurai with 6 Skins ----------
export function drawKatanaSamurai(ctx, x, groundY, pal, now, { pose = "ready", skinId = "default", fxId = "default" } = {}) {
  const breath = Math.sin(now * 0.004) * 2.1;
  const recoil = pose === "hurt" ? -14 : pose === "perfect" ? 12 : pose === "good" ? 6 : 0;
  const sx = x + recoil;
  const fxCol = getEffectColors(fxId, pal);

  ctx.save();
  ctx.strokeStyle = pose === "hurt" ? pal.crimson : pal.ink;
  ctx.fillStyle = pose === "hurt" ? pal.crimson : pal.ink;
  ctx.lineWidth = 3.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const shoulderY = groundY - 94 + breath;

  // ---- 1. Body, Legs & Outfit by Skin ----
  if (skinId === "baggy") {
    // Wide loose haori/robe flaring down toward ankles + short legs below (sketch 2 top-left)
    ctx.beginPath();
    ctx.moveTo(sx - 12, shoulderY);
    ctx.lineTo(sx + 13, shoulderY + 1);
    ctx.lineTo(sx + 25, groundY - 18);
    ctx.lineTo(sx - 23, groundY - 18);
    ctx.closePath();
    ctx.stroke();

    // Short legs peeking under the baggy robe
    ctx.beginPath();
    ctx.moveTo(sx - 12, groundY - 18);
    ctx.lineTo(sx - 15, groundY);
    ctx.moveTo(sx + 12, groundY - 18);
    ctx.lineTo(sx + 15, groundY);
    ctx.stroke();
  } else {
    // Standard legs
    ctx.beginPath();
    ctx.moveTo(sx - 19, groundY);
    ctx.lineTo(sx - 7, groundY - 46);
    ctx.lineTo(sx + 10, groundY - 46);
    ctx.lineTo(sx + 21, groundY);
    ctx.stroke();

    // Standard slender torso
    ctx.beginPath();
    ctx.moveTo(sx - 7, groundY - 46);
    ctx.lineTo(sx - 11, shoulderY);
    ctx.lineTo(sx + 13, shoulderY + 1);
    ctx.lineTo(sx + 10, groundY - 46);
    ctx.stroke();
  }

  // Back balancing arm
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(sx - 11, shoulderY + 5);
  ctx.quadraticCurveTo(sx - 26, shoulderY + 9, sx - 38, shoulderY + 24);
  ctx.stroke();

  // ---- 2. Flowing Accessories (Cloak or Scarf) ----
  if (skinId === "cloak") {
    // Flowing wavy cloak hanging down behind the torso (sketch 2 top-2nd)
    const wave = Math.sin(now * 0.007) * 5;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sx - 11, shoulderY + 3);
    ctx.bezierCurveTo(
      sx - 24, shoulderY + 14 + wave * 0.5,
      sx - 14 + wave * 0.4, shoulderY + 34,
      sx - 26 - wave * 0.5, groundY - 42
    );
    ctx.quadraticCurveTo(sx - 18, groundY - 36, sx - 11, groundY - 46);
    ctx.stroke();
  } else if (skinId === "scarf") {
    // Collar wrap + long fluttering scarf streaming behind (sketch 2 bottom-left)
    const wave = Math.sin(now * 0.0085) * 6;
    ctx.lineWidth = 2.4;
    // Neck collar band
    ctx.beginPath();
    ctx.moveTo(sx - 11, shoulderY + 1);
    ctx.lineTo(sx + 13, shoulderY + 1);
    ctx.moveTo(sx - 11, shoulderY - 5);
    ctx.lineTo(sx + 12, shoulderY - 5);
    ctx.stroke();

    // Long wavy scarf ribbon
    ctx.beginPath();
    ctx.moveTo(sx - 11, shoulderY - 5);
    ctx.bezierCurveTo(
      sx - 30, shoulderY - 12 + wave,
      sx - 46, shoulderY - 2 - wave,
      sx - 66, shoulderY - 7 + wave * 0.6
    );
    ctx.lineTo(sx - 65, shoulderY + 3 + wave * 0.6);
    ctx.bezierCurveTo(
      sx - 46, shoulderY + 8 - wave,
      sx - 30, shoulderY - 2 + wave,
      sx - 11, shoulderY + 1
    );
    ctx.stroke();
  }

  // ---- 3. Head & Headgear (with head by default! + headless & crown skins) ----
  ctx.lineWidth = 3;
  if (skinId === "headless") {
    // Floating kasa hat with empty gap where head would be (sketch 2 top-3rd)
    const hover = Math.sin(now * 0.0055) * 2.5;
    ctx.beginPath();
    ctx.moveTo(sx - 27, shoulderY - 18 + hover);
    ctx.quadraticCurveTo(sx + 1, shoulderY - 42 + hover, sx + 29, shoulderY - 16 + hover);
    ctx.closePath();
    ctx.stroke();
  } else if (skinId === "crown") {
    // Visible head + 3-point royal crown instead of hat (sketch 2 top-4th)
    ctx.beginPath();
    ctx.arc(sx + 1, shoulderY - 10, 9.5, 0, Math.PI * 2);
    ctx.stroke();

    // Hand-drawn jagged crown + central gem dot
    const cy = shoulderY - 19;
    ctx.beginPath();
    ctx.moveTo(sx - 10, cy);
    ctx.lineTo(sx - 12, cy - 14);
    ctx.lineTo(sx - 4, cy - 7);
    ctx.lineTo(sx + 1, cy - 16);
    ctx.lineTo(sx + 6, cy - 7);
    ctx.lineTo(sx + 13, cy - 14);
    ctx.lineTo(sx + 11, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx + 1, cy - 5, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Default, baggy, cloak, scarf: visible head tucked right beneath the kasa hat (sketch 3!)
    ctx.beginPath();
    ctx.arc(sx + 1, shoulderY - 9, 9, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();

    // Conical straw kasa hat sitting cleanly atop the head
    ctx.beginPath();
    ctx.moveTo(sx - 27, shoulderY - 12);
    ctx.quadraticCurveTo(sx + 1, shoulderY - 36, sx + 29, shoulderY - 11);
    ctx.closePath();
    ctx.stroke();
  }

  // ---- 4. Katana Blade Pose ----
  let bx1 = sx + 10;
  let by1 = groundY - 70 + breath;
  let bx2 = sx + 74;
  let by2 = groundY - 116 + breath;

  if (pose === "perfect" || pose === "good") {
    bx1 = sx + 14;
    by1 = groundY - 64;
    bx2 = sx + 94;
    by2 = groundY - 134;
  } else if (pose === "whiff") {
    bx1 = sx + 10;
    by1 = groundY - 70;
    bx2 = sx + 62;
    by2 = groundY - 34;
  }

  // Hilt
  ctx.lineWidth = 4;
  ctx.strokeStyle = pose === "hurt" ? pal.crimson : pal.ink;
  ctx.beginPath();
  ctx.moveTo(bx1 - 12, by1 + 9);
  ctx.lineTo(bx1, by1);
  ctx.stroke();

  // Curved Katana Blade
  ctx.lineWidth = pose === "perfect" ? 4.4 : 3.1;
  ctx.strokeStyle = pose === "perfect" || pose === "good" ? fxCol.bladeGood : pal.ink;
  ctx.beginPath();
  ctx.moveTo(bx1, by1);
  ctx.quadraticCurveTo((bx1 + bx2) / 2 + 4, (by1 + by2) / 2 - 8, bx2, by2);
  ctx.stroke();
  ctx.restore();
}

function drawRivalFigure(ctx, x, groundY, progress, pal) {
  ctx.save();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const lean = progress * 18;
  ctx.beginPath();
  ctx.moveTo(x - 16, groundY);
  ctx.lineTo(x, groundY - 46);
  ctx.lineTo(x + 18, groundY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x, groundY - 46);
  ctx.lineTo(x - lean, groundY - 96);
  ctx.stroke();

  // Rival head
  ctx.beginPath();
  ctx.arc(x - lean, groundY - 108, 11, 0, Math.PI * 2);
  ctx.stroke();

  // Rival katana lunging forward
  const bladeTipX = x - lean - 48 - progress * 46;
  const bladeTipY = groundY - 92 + progress * 20;
  ctx.strokeStyle = progress > 0.72 ? pal.crimson : pal.ink;
  ctx.lineWidth = progress > 0.72 ? 3.8 : 2.8;
  ctx.beginPath();
  ctx.moveTo(x - lean - 8, groundY - 78);
  ctx.quadraticCurveTo((x - lean + bladeTipX) / 2, bladeTipY - 14, bladeTipX, bladeTipY);
  ctx.stroke();

  // Motion streaks
  if (progress > 0.15) {
    ctx.strokeStyle = pal.inkSoft;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const ly = groundY - 95 + i * 24;
      ctx.beginPath();
      ctx.moveTo(x + 18, ly);
      ctx.lineTo(x + 48 + progress * 30, ly);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- Themed Particle Drawing (Sakura Petals, Forest Leaves, Dark Bolts, Light Stars, Sparks) ----------
function drawThemedParticle(ctx, sp, fxId, fxCol) {
  const t = Math.min(1, sp.age / sp.life);
  const alpha = Math.pow(1 - t, 1.15);
  ctx.save();
  ctx.globalAlpha = alpha;

  if (fxId === "sakura" && sp.shape === "petal") {
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.rot);
    const sz = sp.len * 0.55;
    ctx.fillStyle = sp.alt ? fxCol.sparkB : fxCol.sparkA;
    ctx.strokeStyle = fxCol.waveOuter;
    ctx.lineWidth = 1;
    // Hand-drawn notched cherry blossom petal
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.bezierCurveTo(sz * 0.9, -sz * 0.6, sz * 0.85, sz * 0.6, 0, sz);
    ctx.bezierCurveTo(-sz * 0.85, sz * 0.6, -sz * 0.9, -sz * 0.6, 0, -sz);
    ctx.fill();
    ctx.stroke();
  } else if (fxId === "forest" && sp.shape === "leaf") {
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.rot);
    const sz = sp.len * 0.62;
    ctx.fillStyle = sp.alt ? fxCol.sparkB : fxCol.sparkA;
    ctx.strokeStyle = fxCol.waveOuter;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-sz, 0);
    ctx.quadraticCurveTo(0, -sz * 0.72, sz, 0);
    ctx.quadraticCurveTo(0, sz * 0.72, -sz, 0);
    ctx.fill();
    ctx.stroke();
    // Leaf midrib
    ctx.beginPath();
    ctx.moveTo(-sz * 0.7, 0);
    ctx.lineTo(sz * 0.7, 0);
    ctx.stroke();
  } else if (fxId === "dark" && sp.shape === "blot") {
    // Ink splatter / dark shadow spark
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.rot);
    ctx.fillStyle = sp.alt ? fxCol.sparkB : fxCol.sparkA;
    ctx.beginPath();
    ctx.ellipse(0, 0, sp.len * 0.45, sp.len * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (fxId === "light" && sp.shape === "star") {
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.rot);
    const r = sp.len * 0.52;
    ctx.fillStyle = sp.alt ? "#fffef2" : fxCol.sparkA;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 === 0 ? r : r * 0.26;
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    // Classic speed-streak spark
    const ang = Math.atan2(sp.vy, sp.vx);
    ctx.strokeStyle = sp.alt ? fxCol.sparkB : fxCol.sparkA;
    ctx.lineWidth = sp.epic ? 3.1 : 2.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x - Math.cos(ang) * sp.len, sp.y - Math.sin(ang) * sp.len);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Live Preview Controller for Menu & Shop ----------
export class KatanaPreviewStage {
  constructor(canvas, initial = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.bgId = initial.bg || "default";
    this.skinId = initial.skin || "default";
    this.fxId = initial.fx || "default";
    this.w = 530;
    this.h = 310;
    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.pose = "ready";
    this.poseTimer = 0;
    this.demoWaves = [];
    this.demoSlashes = [];
    this.demoParticles = [];
  }

  setConfig({ bg, skin, fx }) {
    if (bg !== undefined) this.bgId = bg;
    if (skin !== undefined) this.skinId = skin;
    if (fx !== undefined) this.fxId = fx;
  }

  triggerEffectDemo(fxId) {
    if (fxId) this.fxId = fxId;
    this.pose = "perfect";
    this.poseTimer = 420;
    const x = this.w * 0.42;
    const y = this.h * 0.56;

    this.demoWaves.push({ x, y, r: 14, maxR: 220, age: 0, life: 560, fxId: this.fxId });
    this.demoWaves.push({ x, y, r: 6, maxR: 155, age: -50, life: 520, fxId: this.fxId });
    this.demoSlashes.push({ x, y, angle: -0.44, length: 360, thickness: 24, age: 0, life: 460, fxId: this.fxId });
    this.demoSlashes.push({ x, y, angle: 0.32, length: 230, thickness: 13, age: -25, life: 400, fxId: this.fxId });

    const count = this.fxId === "sakura" || this.fxId === "forest" ? 28 : 22;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * 270;
      const shape =
        this.fxId === "sakura" ? "petal"
          : this.fxId === "forest" ? "leaf"
          : this.fxId === "dark" ? (i % 2 === 0 ? "blot" : "spark")
          : this.fxId === "light" ? (i % 2 === 0 ? "star" : "spark")
          : "spark";
      this.demoParticles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (shape === "petal" || shape === "leaf" ? 45 : 0),
        len: 10 + Math.random() * 14,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        age: 0,
        life: 520 + Math.random() * 340,
        epic: true,
        shape,
        alt: i % 2 === 0,
        fxId: this.fxId,
      });
    }
  }

  start() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  destroy() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min(50, now - this.lastTime);
    this.lastTime = now;

    if (this.poseTimer > 0) {
      this.poseTimer = Math.max(0, this.poseTimer - dt);
      if (this.poseTimer === 0) this.pose = "ready";
    }

    for (const w of this.demoWaves) {
      w.age += dt;
      if (w.age > 0) {
        const t = Math.min(1, w.age / w.life);
        w.r = 12 + (w.maxR - 12) * (1 - Math.pow(1 - t, 3));
      }
    }
    this.demoWaves = this.demoWaves.filter((w) => w.age < w.life);

    for (const s of this.demoSlashes) s.age += dt;
    this.demoSlashes = this.demoSlashes.filter((s) => s.age < s.life);

    for (const sp of this.demoParticles) {
      sp.age += dt;
      const step = dt / 1000;
      sp.x += sp.vx * step;
      sp.y += sp.vy * step;
      if (sp.shape === "petal" || sp.shape === "leaf") {
        sp.vy += 85 * step;
        sp.vx *= 0.96;
      } else {
        sp.vx *= 0.93;
        sp.vy *= 0.93;
      }
      sp.rot += sp.vrot * step;
    }
    this.demoParticles = this.demoParticles.filter((sp) => sp.age < sp.life);

    const ctx = this.ctx;
    const pal = getInkPalette();
    ctx.clearRect(0, 0, this.w, this.h);

    drawKatanaBackground(ctx, this.w, this.h, this.bgId, pal, now);
    drawKatanaSamurai(ctx, 136, 264, pal, now, {
      pose: this.pose,
      skinId: this.skinId,
      fxId: this.fxId,
    });
    drawRivalFigure(ctx, this.w - 92, 264, 0, pal);

    // Demo effect waves, slashes & particles
    for (const w of this.demoWaves) {
      if (w.age < 0) continue;
      const fxCol = getEffectColors(w.fxId, pal);
      const t = Math.min(1, w.age / w.life);
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = fxCol.waveMain;
      ctx.lineWidth = 8 * (1 - t * 0.7);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = fxCol.waveOuter;
      ctx.lineWidth = 2.6 * (1 - t * 0.7);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const s of this.demoSlashes) {
      if (s.age < 0) continue;
      const fxCol = getEffectColors(s.fxId, pal);
      const t = Math.min(1, s.age / s.life);
      const halfLen = (s.length * 0.5) * Math.min(1, t * 5);
      const thick = s.thickness * (1 - t * 0.65);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = Math.pow(1 - t, 1.35);

      ctx.fillStyle = fxCol.slashOuter;
      ctx.beginPath();
      ctx.moveTo(-halfLen, 0);
      ctx.quadraticCurveTo(0, -thick, halfLen, 0);
      ctx.quadraticCurveTo(0, thick * 0.55, -halfLen, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = fxCol.slashCore;
      ctx.beginPath();
      ctx.moveTo(-halfLen * 0.9, 0);
      ctx.quadraticCurveTo(0, -thick * 0.45, halfLen * 0.9, 0);
      ctx.quadraticCurveTo(0, thick * 0.25, -halfLen * 0.9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const sp of this.demoParticles) {
      drawThemedParticle(ctx, sp, sp.fxId, getEffectColors(sp.fxId, pal));
    }

    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }
}

// ---------- Main Katana Parry Gameplay Class ----------
export class KatanaParryGame {
  constructor(options) {
    this.canvas = options.canvas;
    this.ctx = this.canvas.getContext("2d");
    this.fxCanvas = document.getElementById("katana-fx-overlay");
    this.fxCtx = this.fxCanvas.getContext("2d");
    this.deskShell = document.getElementById("app-shell");

    this.playSound = options.playSound;
    this.onHudUpdate = options.onHudUpdate;
    this.onPointsEarned = options.onPointsEarned;
    this.onGameOver = options.onGameOver;
    this.storageKey = options.storageKey || "vh_katana_best";

    this.bgId = options.bgId || "default";
    this.fxId = options.fxId || "default";
    this.skinId = options.skinId || "default";

    this.bestScore = typeof options.initialBest === "number"
      ? options.initialBest
      : (Number(localStorage.getItem(this.storageKey) || 0) || 0);
    this.totalPoints = typeof options.initialTotal === "number" ? options.initialTotal : 0;

    this.running = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    // Gameplay state
    this.score = 0;
    this.combo = 0;
    this.perfectStreak = 0;
    this.lives = 3;
    this.gameOver = false;
    this.hitStopMs = 0;
    this.parryCooldownMs = 0;

    // Samurai pose animation
    this.pose = "ready"; // 'ready' | 'good' | 'perfect' | 'hurt' | 'whiff'
    this.poseTimer = 0;

    // Attack scheduling
    this.activeAttack = null;
    this.nextSpawnAt = 0;

    // Sheet-local popups
    this.localPopups = [];

    // Full-viewport overflow VFX
    this.fxWaves = [];
    this.fxSlashes = [];
    this.fxSparks = [];
    this.fxRays = [];
    this.fxBolts = [];
    this.fxFlash = 0;

    this._onKeyDown = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat || this.gameOver) return;
        this.triggerParry();
      }
    };

    this._onMouseDown = (e) => {
      if (e.button !== 0 || this.gameOver) return;
      e.preventDefault();
      this.triggerParry();
    };

    this._onResize = () => this._resizeFxCanvas();
  }

  start() {
    this.score = 0;
    this.combo = 0;
    this.perfectStreak = 0;
    this.lives = 3;
    this.gameOver = false;
    this.hitStopMs = 0;
    this.parryCooldownMs = 0;
    this.pose = "ready";
    this.poseTimer = 0;
    this.activeAttack = null;
    this.localPopups = [];
    this.fxWaves = [];
    this.fxSlashes = [];
    this.fxSparks = [];
    this.fxRays = [];
    this.fxBolts = [];
    this.fxFlash = 0;

    this._resizeCanvas();
    this._resizeFxCanvas();
    this.fxCanvas.classList.remove("hidden");

    this._emitHud();

    const now = performance.now();
    this.lastFrameTime = now;
    this.nextSpawnAt = now + 900;
    this.running = true;

    document.addEventListener("keydown", this._onKeyDown);
    this.canvas.addEventListener("mousedown", this._onMouseDown);
    window.addEventListener("resize", this._onResize);

    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  destroy() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    document.removeEventListener("keydown", this._onKeyDown);
    this.canvas.removeEventListener("mousedown", this._onMouseDown);
    window.removeEventListener("resize", this._onResize);
    this.fxCtx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
    this.fxCanvas.classList.add("hidden");
  }

  _resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 530;
    const h = 330;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
  }

  _resizeFxCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fxCanvas.width = Math.round(window.innerWidth * dpr);
    this.fxCanvas.height = Math.round(window.innerHeight * dpr);
    this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _getClashViewportPoint() {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.36,
      y: rect.top + rect.height * 0.56,
      rect,
    };
  }

  _getPerfectPoints(streak) {
    if (streak <= 2) return 2;
    if (streak <= 4) return 3;
    if (streak <= 6) return 4;
    if (streak <= 8) return 5;
    return 6;
  }

  _getOverdriveStacks() {
    // Once multiplier hits 4 points/parry (perfectStreak >= 5), every stacked perfect parry ramps difficulty!
    return Math.max(0, this.perfectStreak - 4);
  }

  _spawnAttack(now) {
    const chaos = Math.min(1, this.score / 22);
    const overdrive = this._getOverdriveStacks();
    const od = Math.min(1, overdrive * 0.14);

    const pool = ["linear", "accel", "decel"];
    if (this.score >= 3 || overdrive >= 1) pool.push("feint", "accel");
    if (this.score >= 6 || overdrive >= 1) pool.push("snap", "feint", "decel");
    if (overdrive >= 1) pool.push("feint", "snap", "double_feint", "accel");
    if (overdrive >= 3) pool.push("snap", "double_feint", "accel");
    const curve = pool[Math.floor(Math.random() * pool.length)];

    // Base speed range + progressive speedup & wider tempo traps with each stacked parry at ×4+
    const minDur = Math.max(320, Math.round(740 - chaos * 280 - overdrive * 18));
    const maxDur = Math.round(1080 + chaos * 440 + od * 220);

    let duration;
    const roll = Math.random();
    const fastChance = 0.34 + od * 0.22;
    if (roll < fastChance) {
      duration = minDur + Math.random() * ((maxDur - minDur) * (0.28 - od * 0.08));
    } else if (roll < 0.7) {
      duration = minDur + (0.26 + Math.random() * 0.42) * (maxDur - minDur);
    } else {
      duration = minDur + (0.68 + Math.random() * 0.32) * (maxDur - minDur);
    }
    if (curve === "feint" || curve === "snap" || curve === "double_feint") {
      const curveFloor = Math.max(540, 760 - overdrive * 22);
      duration = Math.max(duration, curveFloor);
    }
    duration = Math.round(duration);

    this.activeAttack = {
      spawnAt: now,
      impactAt: now + duration,
      duration,
      curve,
      resolved: false,
      telegraphed: false,
    };
  }

  _evalMotionCurve(p, curve) {
    const t = Math.max(0, Math.min(1, p));
    if (curve === "accel") return Math.pow(t, 2.2);
    if (curve === "decel") return 1 - Math.pow(1 - t, 1.75);
    if (curve === "feint") {
      if (t < 0.35) return (t / 0.35) * 0.46;
      if (t < 0.62) return 0.46 + ((t - 0.35) / 0.27) * 0.05;
      const tail = (t - 0.62) / 0.38;
      return 0.51 + Math.pow(tail, 1.55) * 0.49;
    }
    if (curve === "double_feint") {
      if (t < 0.25) return (t / 0.25) * 0.3;
      if (t < 0.42) return 0.3 + ((t - 0.25) / 0.17) * 0.03;
      if (t < 0.58) return 0.33 + ((t - 0.42) / 0.16) * 0.24;
      if (t < 0.74) return 0.57 + ((t - 0.58) / 0.16) * 0.03;
      const tail = (t - 0.74) / 0.26;
      return 0.6 + Math.pow(tail, 1.45) * 0.4;
    }
    if (curve === "snap") {
      if (t < 0.48) return (t / 0.48) * 0.14;
      const burst = (t - 0.48) / 0.52;
      return 0.14 + Math.pow(burst, 1.85) * 0.86;
    }
    return t;
  }

  // Single source of truth for BOTH rendering the ring and judging parry hits!
  // Guarantees that whenever the ring visually touches/enters the target circle, parry ALWAYS registers.
  _getAttackState(a, now) {
    const rawProgress = Math.max(0, (now - a.spawnAt) / a.duration);
    const motionP = rawProgress <= 1 ? this._evalMotionCurve(rawProgress, a.curve) : 1;
    const timeToHit = a.impactAt - now;
    const ringRadius =
      rawProgress <= 1
        ? TARGET_RING_R + (1 - motionP) * 96
        : Math.max(6, TARGET_RING_R + (timeToHit / Math.max(540, a.duration)) * 96);

    const ringDist = Math.abs(ringRadius - TARGET_RING_R);
    const isPastWindow = timeToHit < -GOOD_WINDOW_MS && ringRadius < TARGET_RING_R - GOOD_RING_PX;
    const inPerfect = !isPastWindow && (Math.abs(timeToHit) <= PERFECT_WINDOW_MS || ringDist <= PERFECT_RING_PX);
    const inGood = !isPastWindow && (Math.abs(timeToHit) <= GOOD_WINDOW_MS || ringDist <= GOOD_RING_PX);

    return { rawProgress, motionP, timeToHit, ringRadius, isPastWindow, inPerfect, inGood };
  }

  _awardPoints(delta) {
    this.score += delta;
    this.totalPoints += delta;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem(this.storageKey, String(this.bestScore));
    }
    this.onPointsEarned?.({ delta, score: this.score, best: this.bestScore, totalPoints: this.totalPoints });
  }

  triggerParry() {
    if (!this.running || this.gameOver || this.parryCooldownMs > 0) return;
    const now = performance.now();

    if (!this.activeAttack || this.activeAttack.resolved) {
      this.pose = "whiff";
      this.poseTimer = 190;
      this.parryCooldownMs = WHIFF_COOLDOWN_MS;
      this.playSound?.("knob");
      return;
    }

    const st = this._getAttackState(this.activeAttack, now);

    if (st.inPerfect) {
      this.activeAttack.resolved = true;
      this.perfectStreak += 1;
      const pts = this._getPerfectPoints(this.perfectStreak);
      this._awardPoints(pts);
      this.combo += 1;
      if (this.combo > 0 && this.combo % 5 === 0 && this.lives < 3) {
        this.lives += 1;
      }

      this.pose = "perfect";
      this.poseTimer = 340;
      this.hitStopMs = 78;
      this.playSound?.("katana_perfect");

      const popupTxt = pts >= 4 ? `ИДЕАЛЬНО! +${pts}!!` : `ИДЕАЛЬНО! +${pts}`;
      this._addLocalPopup(popupTxt, pts >= 4 ? "#9c251f" : "#1e4b8f", pts >= 4 ? 40 : 37);
      this._spawnPerfectOverflowFx();
      this._triggerScreenShake();
      this._scheduleNext(now, true);
      this._emitHud();
    } else if (st.inGood) {
      this.activeAttack.resolved = true;
      this.perfectStreak = 0;
      this._awardPoints(1);
      this.combo += 1;

      this.pose = "good";
      this.poseTimer = 260;
      this.hitStopMs = 26;
      this.playSound?.("katana_good");

      this._addLocalPopup("ХОРОШО! +1", "#1b3161", 31);
      this._spawnGoodOverflowFx();
      this._scheduleNext(now, false);
      this._emitHud();
    } else {
      this.activeAttack.resolved = true;
      this.lives -= 1;
      this.combo = 0;
      this.perfectStreak = 0;
      this.pose = "hurt";
      this.poseTimer = 300;
      this.parryCooldownMs = WHIFF_COOLDOWN_MS;
      this.playSound?.("katana_hit");
      this._addLocalPopup("РАНО! -♥", "#9c251f", 30);
      this._emitHud();

      if (this.lives <= 0) {
        this.gameOver = true;
        this.onGameOver?.({ score: this.score, best: this.bestScore, totalPoints: this.totalPoints });
      } else {
        this._scheduleNext(now, false);
      }
    }
  }

  _scheduleNext(now, wasPerfect) {
    const chaos = Math.min(1, this.score / 20);
    const overdrive = this._getOverdriveStacks();
    const od = Math.min(1, overdrive * 0.14);
    let gap;
    const r = Math.random();
    if ((this.score >= 3 || overdrive >= 1) && r < 0.35 + chaos * 0.15 + od * 0.18) {
      gap = Math.max(155, 420 - chaos * 180 - overdrive * 18) + Math.random() * 140;
    } else if (r > 0.72) {
      gap = 860 + Math.random() * (460 + chaos * 400);
    } else {
      gap = Math.max(280, 460 - overdrive * 16) + Math.random() * 380;
    }
    this.nextSpawnAt = now + gap + (wasPerfect ? Math.max(25, 70 - overdrive * 8) : 0);
  }

  _emitHud() {
    const nextMult = this.perfectStreak > 0 ? this._getPerfectPoints(this.perfectStreak) : 2;
    this.onHudUpdate?.({
      score: this.score,
      combo: this.combo,
      perfectStreak: this.perfectStreak,
      perfectMult: nextMult,
      overdrive: this._getOverdriveStacks(),
      lives: this.lives,
      best: this.bestScore,
      totalPoints: this.totalPoints,
    });
  }

  _addLocalPopup(text, color, size) {
    this.localPopups.push({
      text,
      color,
      size,
      x: this.w * 0.4,
      y: this.h * 0.34,
      age: 0,
      life: 720,
    });
  }

  _triggerScreenShake() {
    if (!this.deskShell) return;
    this.deskShell.classList.remove("is-shake");
    void this.deskShell.offsetWidth;
    this.deskShell.classList.add("is-shake");
  }

  _makeBolt(x, y, maxLen) {
    const pts = [{ x, y }];
    let cx = x;
    let cy = y;
    let ang = Math.random() * Math.PI * 2;
    const steps = 6;
    const segLen = maxLen / steps;
    for (let i = 0; i < steps; i++) {
      ang += (Math.random() - 0.5) * 1.05;
      cx += Math.cos(ang) * segLen;
      cy += Math.sin(ang) * segLen;
      pts.push({ x: cx, y: cy });
    }
    return { pts, age: 0, life: 320 + Math.random() * 140 };
  }

  _spawnThemedParticles(x, y, count, speedMin, speedRange, epic) {
    for (let i = 0; i < count; i++) {
      const ang = epic
        ? Math.random() * Math.PI * 2
        : (Math.random() - 0.5) * Math.PI * 1.45 - 0.35;
      const spd = speedMin + Math.random() * speedRange;
      const shape =
        this.fxId === "sakura" ? "petal"
          : this.fxId === "forest" ? "leaf"
          : this.fxId === "dark" ? (i % 2 === 0 ? "blot" : "spark")
          : this.fxId === "light" ? (i % 2 === 0 ? "star" : "spark")
          : "spark";

      this.fxSparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (shape === "petal" || shape === "leaf" ? 70 : 0),
        len: (epic ? 14 : 10) + Math.random() * (epic ? 24 : 14),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        age: 0,
        life: (shape === "petal" || shape === "leaf" ? 680 : 360) + Math.random() * (epic ? 360 : 200),
        epic,
        shape,
        alt: i % 2 === 0,
      });
    }
  }

  _spawnGoodOverflowFx() {
    const { x, y, rect } = this._getClashViewportPoint();
    const reach = Math.max(rect.width * 0.58, 300);
    this.fxSlashes.push({
      x,
      y,
      angle: -0.58 + (Math.random() - 0.5) * 0.25,
      length: reach,
      thickness: 15,
      age: 0,
      life: 330,
      epic: false,
    });
    this.fxWaves.push({
      x,
      y,
      r: 18,
      maxR: Math.max(rect.width * 0.64, 320),
      age: 0,
      life: 340,
      epic: false,
    });

    const pCount = this.fxId === "sakura" || this.fxId === "forest" ? 22 : 16;
    this._spawnThemedParticles(x, y, pCount, 200, 340, false);

    if (this.fxId === "dark") {
      for (let i = 0; i < 3; i++) this.fxBolts.push(this._makeBolt(x, y, 210));
    } else if (this.fxId === "light") {
      this.fxRays.push({ x, y, r: 220, count: 6, rot: Math.random(), age: 0, life: 320, epic: false });
    }
  }

  _spawnPerfectOverflowFx() {
    const { x, y } = this._getClashViewportPoint();
    const screenDiag = Math.hypot(window.innerWidth, window.innerHeight);

    this.fxFlash = 1.0;

    // Dual expanding shockwaves across almost the entire viewport
    this.fxWaves.push({
      x,
      y,
      r: 22,
      maxR: screenDiag * 0.68,
      age: 0,
      life: 640,
      epic: true,
    });
    this.fxWaves.push({
      x,
      y,
      r: 10,
      maxR: screenDiag * 0.52,
      age: -55,
      life: 590,
      epic: true,
    });
    if (this.fxId === "forest" || this.fxId === "light") {
      this.fxWaves.push({
        x,
        y,
        r: 8,
        maxR: screenDiag * 0.38,
        age: -115,
        life: 540,
        epic: true,
      });
    }

    // Sweeping dramatic katana arcs ripping far across the desk
    this.fxSlashes.push({
      x,
      y,
      angle: -0.46,
      length: Math.min(window.innerWidth * 0.94, 1200),
      thickness: 36,
      age: 0,
      life: 540,
      epic: true,
    });
    this.fxSlashes.push({
      x,
      y,
      angle: 0.34,
      length: Math.min(window.innerWidth * 0.64, 780),
      thickness: 18,
      age: -25,
      life: 450,
      epic: true,
    });

    // Extra theme-specific signature epic bursts!
    if (this.fxId === "dark") {
      this.fxSlashes.push({
        x,
        y,
        angle: -1.18,
        length: Math.min(window.innerWidth * 0.54, 620),
        thickness: 22,
        age: -40,
        life: 440,
        epic: true,
      });
      for (let i = 0; i < 8; i++) {
        this.fxBolts.push(this._makeBolt(x, y, Math.min(window.innerWidth * 0.42, 460)));
      }
      this._spawnThemedParticles(x, y, 42, 320, 740, true);
    } else if (this.fxId === "sakura") {
      this._spawnThemedParticles(x, y, 56, 220, 620, true);
    } else if (this.fxId === "light") {
      this.fxRays.push({
        x,
        y,
        r: Math.min(window.innerWidth * 0.72, 920),
        count: 12,
        rot: 0.2,
        age: 0,
        life: 540,
        epic: true,
      });
      this._spawnThemedParticles(x, y, 44, 300, 720, true);
    } else if (this.fxId === "forest") {
      this._spawnThemedParticles(x, y, 52, 240, 640, true);
    } else {
      this._spawnThemedParticles(x, y, 36, 340, 780, true);
    }
  }

  _loop(now) {
    if (!this.running) return;
    const rawDt = Math.min(50, now - this.lastFrameTime);
    this.lastFrameTime = now;

    if (this.hitStopMs > 0) {
      this.hitStopMs = Math.max(0, this.hitStopMs - rawDt);
      this._updateOverflowFx(rawDt * 0.35);
      this._renderArena(now);
      this._renderOverflowFx();
      this.rafId = requestAnimationFrame((t) => this._loop(t));
      return;
    }

    this._update(now, rawDt);
    this._updateOverflowFx(rawDt);
    this._renderArena(now);
    this._renderOverflowFx();

    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _update(now, dt) {
    if (this.parryCooldownMs > 0) this.parryCooldownMs = Math.max(0, this.parryCooldownMs - dt);
    if (this.poseTimer > 0) {
      this.poseTimer = Math.max(0, this.poseTimer - dt);
      if (this.poseTimer === 0) this.pose = "ready";
    }

    if (!this.gameOver) {
      if (!this.activeAttack && now >= this.nextSpawnAt) {
        this._spawnAttack(now);
      }

      if (this.activeAttack && !this.activeAttack.resolved) {
        const st = this._getAttackState(this.activeAttack, now);
        if (!this.activeAttack.telegraphed && st.timeToHit <= 260) {
          this.activeAttack.telegraphed = true;
          this.playSound?.("katana_telegraph");
        }
        if (st.isPastWindow) {
          this.activeAttack.resolved = true;
          this.lives -= 1;
          this.combo = 0;
          this.perfectStreak = 0;
          this.pose = "hurt";
          this.poseTimer = 320;
          this.playSound?.("katana_hit");
          this._addLocalPopup("УДАР!", "#9c251f", 32);
          this._emitHud();

          if (this.lives <= 0) {
            this.gameOver = true;
            this.onGameOver?.({ score: this.score, best: this.bestScore, totalPoints: this.totalPoints });
          } else {
            this._scheduleNext(now, false);
          }
        }
      } else if (this.activeAttack && this.activeAttack.resolved && now >= this.nextSpawnAt) {
        this.activeAttack = null;
      }
    }

    for (const p of this.localPopups) {
      p.age += dt;
      p.y -= dt * 0.045;
    }
    this.localPopups = this.localPopups.filter((p) => p.age < p.life);
  }

  _updateOverflowFx(dt) {
    if (this.fxFlash > 0) this.fxFlash = Math.max(0, this.fxFlash - dt * 0.0052);
    for (const w of this.fxWaves) {
      w.age += dt;
      if (w.age > 0) {
        const t = Math.min(1, w.age / w.life);
        const eased = 1 - Math.pow(1 - t, 3);
        w.r = 16 + (w.maxR - 16) * eased;
      }
    }
    this.fxWaves = this.fxWaves.filter((w) => w.age < w.life);

    for (const s of this.fxSlashes) s.age += dt;
    this.fxSlashes = this.fxSlashes.filter((s) => s.age < s.life);

    for (const r of this.fxRays) {
      r.age += dt;
      r.rot += dt * 0.0007;
    }
    this.fxRays = this.fxRays.filter((r) => r.age < r.life);

    for (const b of this.fxBolts) b.age += dt;
    this.fxBolts = this.fxBolts.filter((b) => b.age < b.life);

    const step = dt / 1000;
    for (const sp of this.fxSparks) {
      sp.age += dt;
      sp.x += sp.vx * step;
      sp.y += sp.vy * step;
      if (sp.shape === "petal" || sp.shape === "leaf") {
        // Gentle flutter & gravity drift
        sp.vy += 120 * step;
        sp.vx *= 0.965;
        sp.vx += Math.sin(sp.age * 0.012) * 18 * step;
      } else {
        sp.vx *= 0.94;
        sp.vy *= 0.94;
      }
      sp.rot = (sp.rot || 0) + (sp.vrot || 0) * step;
    }
    this.fxSparks = this.fxSparks.filter((sp) => sp.age < sp.life);
  }

  _renderArena(now) {
    const ctx = this.ctx;
    const pal = getInkPalette();
    ctx.clearRect(0, 0, this.w, this.h);

    // Draw selected hand-drawn background
    drawKatanaBackground(ctx, this.w, this.h, this.bgId, pal, now);

    const clashX = this.w * 0.36;
    const clashY = this.h * 0.56;

    // Draw player samurai with selected skin
    drawKatanaSamurai(ctx, 118, 264, pal, now, {
      pose: this.pose,
      skinId: this.skinId,
      fxId: this.fxId,
    });

    // Draw incoming rival & attack timing ring
    if (this.activeAttack && !this.activeAttack.resolved) {
      const a = this.activeAttack;
      const { motionP, ringRadius, inPerfect, inGood } = this._getAttackState(a, now);
      const enemyX = this.w - 84 - motionP * (this.w - 84 - (clashX + 64));
      drawRivalFigure(ctx, enemyX, 264, motionP, pal);

      ctx.save();
      ctx.strokeStyle = inPerfect ? pal.gold : pal.inkSoft;
      ctx.lineWidth = inPerfect ? 3.5 : 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(clashX, clashY, TARGET_RING_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = inPerfect ? pal.gold : inGood ? pal.steel : pal.ink;
      ctx.lineWidth = inPerfect ? 4 : 2.6;
      ctx.beginPath();
      ctx.arc(clashX, clashY, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      if (inGood) {
        const starR = inPerfect ? 26 : 15;
        ctx.fillStyle = inPerfect ? pal.gold : pal.bladeCore;
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? starR : starR * 0.28;
          const ang = (i * Math.PI) / 4;
          const px = clashX + Math.cos(ang) * r;
          const py = clashY + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else {
      drawRivalFigure(ctx, this.w - 84, 264, 0, pal);
    }

    // Popups
    for (const p of this.localPopups) {
      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${p.size}px Caveat, "Segoe Print", cursive`;
      ctx.textAlign = "center";
      ctx.fillStyle = pal.dark ? "#f2cf88" : p.color;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  _renderOverflowFx() {
    const ctx = this.fxCtx;
    const pal = getInkPalette();
    const fxCol = getEffectColors(this.fxId, pal);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // Impact Flash / Shadow Eclipse
    if (this.fxFlash > 0) {
      ctx.save();
      ctx.globalAlpha = this.fxFlash;
      ctx.fillStyle = fxCol.flash;
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.restore();
    }

    // Radiant Light Beams (Light theme signature)
    for (const r of this.fxRays) {
      const t = Math.min(1, r.age / r.life);
      const alpha = Math.pow(1 - t, 1.3) * (r.epic ? 0.55 : 0.35);
      const radius = r.r * (0.35 + t * 0.8);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.globalAlpha = alpha;
      for (let i = 0; i < r.count; i++) {
        const ang = (i * Math.PI * 2) / r.count;
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = i % 2 === 0 ? fxCol.slashCore : fxCol.waveMain;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(radius, -radius * 0.045);
        ctx.lineTo(radius, radius * 0.045);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Expanding Shockwave Rings across almost the entire screen
    for (const w of this.fxWaves) {
      if (w.age < 0) continue;
      const t = Math.min(1, w.age / w.life);
      const alpha = (1 - t) * (w.epic ? 0.88 : 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = fxCol.waveMain;
      ctx.lineWidth = (w.epic ? 13 : 4.5) * (1 - t * 0.72);
      if (this.fxId === "forest") {
        // Swirling wind arcs
        ctx.setLineDash([42, 18, 22, 14]);
      }
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (w.epic) {
        ctx.strokeStyle = fxCol.waveOuter;
        ctx.lineWidth = 4.2 * (1 - t * 0.7);
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r + 11, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Dark Ink Lightning Bolts (Dark theme signature)
    for (const b of this.fxBolts) {
      const t = Math.min(1, b.age / b.life);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = fxCol.slashOuter;
      ctx.lineWidth = 5 * (1 - t * 0.6);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      b.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      ctx.strokeStyle = fxCol.slashCore;
      ctx.lineWidth = 2 * (1 - t * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    // Sweeping Katana Blade Slashes tearing far outside the paper sheet
    for (const s of this.fxSlashes) {
      if (s.age < 0) continue;
      const t = Math.min(1, s.age / s.life);
      const alpha = Math.pow(1 - t, 1.38);
      const halfLen = (s.length * 0.5) * Math.min(1, t * 5.2);
      const thick = s.thickness * (1 - t * 0.65);

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = alpha;

      ctx.fillStyle = s.epic ? fxCol.slashOuter : fxCol.waveMain;
      ctx.beginPath();
      ctx.moveTo(-halfLen, 0);
      ctx.quadraticCurveTo(0, -thick, halfLen, 0);
      ctx.quadraticCurveTo(0, thick * 0.55, -halfLen, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = fxCol.slashCore;
      ctx.beginPath();
      ctx.moveTo(-halfLen * 0.92, 0);
      ctx.quadraticCurveTo(0, -thick * 0.45, halfLen * 0.92, 0);
      ctx.quadraticCurveTo(0, thick * 0.25, -halfLen * 0.92, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Flying themed particles (petals, leaves, ink blots, light stars, sparks)
    for (const sp of this.fxSparks) {
      drawThemedParticle(ctx, sp, this.fxId, fxCol);
    }
  }
}
