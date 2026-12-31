/**
 * Browser 1-to-1 HTML5 Canvas Port of DOOM-style-Game-main
 * Uses all original textures, enemy sprites, shotgun animation, map, BFS pathfinding & WAV/MP3 audio
 * served from /doom-assets/
 */

import { DOOM_LEVELS } from "/static/js/doom_levels.js?v=18";

const ASSET_BASE = "/doom-assets";

// Default map reference replaced dynamically by current level in DoomGame
const DEFAULT_LEVEL = DOOM_LEVELS[0];

const SPRITE_MANIFEST = {
  walls: {
    1: "textures/1.png",
    2: "textures/2.png",
    3: "textures/3.png",
    4: "textures/4.png",
    5: "textures/5.png",
  },
  sky: "textures/sky.png",
  blood: "textures/blood_screen.png",
  shotgun: [
    "sprites/weapon/shotgun/0.png",
    "sprites/weapon/shotgun/1.png",
    "sprites/weapon/shotgun/2.png",
    "sprites/weapon/shotgun/3.png",
    "sprites/weapon/shotgun/4.png",
    "sprites/weapon/shotgun/5.png",
  ],
  green_light: [
    "sprites/animated_sprites/green_light/0.png",
    "sprites/animated_sprites/green_light/1.png",
    "sprites/animated_sprites/green_light/3.png",
    "sprites/animated_sprites/green_light/4.png",
  ],
  red_light: [
    "sprites/animated_sprites/red_light/0.png",
    "sprites/animated_sprites/red_light/1.png",
    "sprites/animated_sprites/red_light/2.png",
    "sprites/animated_sprites/red_light/3.png",
  ],
  npc: {
    soldier: {
      scale: 0.6,
      shift: 0.38,
      animTime: 180,
      speed: 1.85,
      health: 100,
      damage: 10,
      accuracy: 0.15,
      attackDistRange: [3, 6],
      idle: ["0.png", "1.png", "2.png", "3.png", "4.png", "5.png", "6.png", "7.png"].map(
        (f) => `sprites/npc/soldier/idle/${f}`
      ),
      walk: ["0.png", "1.png", "2.png", "3.png"].map((f) => `sprites/npc/soldier/walk/${f}`),
      attack: ["0.png", "1.png"].map((f) => `sprites/npc/soldier/attack/${f}`),
      pain: ["sprites/npc/soldier/pain/0.png"],
      death: [
        "POSSM0.png", "POSSN0.png", "POSSO0.png", "POSSP0.png",
        "POSSQ0.png", "POSSR0.png", "POSSS0.png", "POSST0.png", "POSSU0.png",
      ].map((f) => `sprites/npc/soldier/death/${f}`),
    },
    caco_demon: {
      scale: 0.7,
      shift: 0.27,
      animTime: 250,
      speed: 2.8,
      health: 150,
      damage: 25,
      accuracy: 0.35,
      attackDistRange: [1.1, 1.3],
      idle: ["0.png", "1.png", "2.png", "3.png", "4.png", "5.png", "6.png", "7.png"].map(
        (f) => `sprites/npc/caco_demon/idle/${f}`
      ),
      walk: ["0.png", "1.png", "2.png"].map((f) => `sprites/npc/caco_demon/walk/${f}`),
      attack: ["0.png", "1.png", "2.png", "3.png", "4.png"].map(
        (f) => `sprites/npc/caco_demon/attack/${f}`
      ),
      pain: ["0.png", "1.png"].map((f) => `sprites/npc/caco_demon/pain/${f}`),
      death: ["0.png", "1.png", "2.png", "3.png", "4.png", "5.png"].map(
        (f) => `sprites/npc/caco_demon/death/${f}`
      ),
    },
    cyber_demon: {
      scale: 1.0,
      shift: 0.04,
      animTime: 210,
      speed: 3.0,
      health: 350,
      damage: 15,
      accuracy: 0.25,
      attackDistRange: [6, 6],
      idle: ["0.png", "1.png", "2.png", "3.png", "4.png", "5.png", "6.png", "7.png"].map(
        (f) => `sprites/npc/cyber_demon/idle/${f}`
      ),
      walk: ["0.png", "1.png", "3.png", "4.png"].map((f) => `sprites/npc/cyber_demon/walk/${f}`),
      attack: ["0.png", "1.png"].map((f) => `sprites/npc/cyber_demon/attack/${f}`),
      pain: ["0.png", "1.png"].map((f) => `sprites/npc/cyber_demon/pain/${f}`),
      death: ["0.png", "1.png", "2.png", "3.png", "4.png", "5.png", "6.png", "7.png", "8.png"].map(
        (f) => `sprites/npc/cyber_demon/death/${f}`
      ),
    },
  },
};

// Shared asset cache across game restarts so textures load only once
const imageCache = new Map();

function loadImg(relPath) {
  if (imageCache.has(relPath)) return imageCache.get(relPath);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `${ASSET_BASE}/${relPath}`;
  });
  imageCache.set(relPath, p);
  return p;
}

const WIDTH = 640;
const HEIGHT = 360;
const HALF_W = WIDTH / 2;
const HALF_H = HEIGHT / 2;
const FOV = Math.PI / 3;
const HALF_FOV = FOV / 2;
const NUM_RAYS = 320;
const SCALE = WIDTH / NUM_RAYS;
const DELTA_ANGLE = FOV / NUM_RAYS;
const SCREEN_DIST = HALF_W / Math.tan(HALF_FOV);
const MAX_DEPTH = 20;

function isWallAt(mapGrid, ix, iy) {
  if (iy < 0 || iy >= mapGrid.length || ix < 0 || ix >= mapGrid[0].length) return 1;
  return mapGrid[iy][ix] || 0;
}

// Fast BFS pathfinding (port of pathfinding.py)
function bfsNextStep(mapGrid, startX, startY, goalX, goalY, blockedSet) {
  if (startX === goalX && startY === goalY) return [startX, startY];
  const queue = [[startX, startY]];
  const visited = new Map();
  const startKey = `${startX},${startY}`;
  visited.set(startKey, null);

  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [1, 1], [-1, 1],
  ];

  let head = 0;
  let found = false;
  while (head < queue.length && head < 500) {
    const [cx, cy] = queue[head++];
    if (cx === goalX && cy === goalY) {
      found = true;
      break;
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (isWallAt(mapGrid, nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (isWallAt(mapGrid, cx + dx, cy) || isWallAt(mapGrid, cx, cy + dy))) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      if (blockedSet.has(key) && !(nx === goalX && ny === goalY)) continue;
      visited.set(key, `${cx},${cy}`);
      queue.push([nx, ny]);
    }
  }

  if (!found) return [startX, startY];
  let cur = `${goalX},${goalY}`;
  let prev = visited.get(cur);
  while (prev && prev !== startKey) {
    cur = prev;
    prev = visited.get(cur);
  }
  const [rx, ry] = cur.split(",").map(Number);
  return [rx, ry];
}

export class DoomGame {
  constructor(options) {
    this.canvas = options.canvas;
    this.ctx = this.canvas.getContext("2d", { alpha: false });
    this.onHudUpdate = options.onHudUpdate;
    this.onStateEnd = options.onStateEnd;
    this.onReady = options.onReady;

    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;

    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.destroyed = false;

    this.assets = null;
    this.sounds = {};
    this.musicEl = null;
    this.musicVolume = typeof options.musicVolume === "number" ? options.musicVolume : 0.15;
    this.sfxVolume = typeof options.sfxVolume === "number" ? options.sfxVolume : 0.3;

    this.level = options.level || DEFAULT_LEVEL;
    this.mapGrid = this.level.map;
    this.mapRows = this.mapGrid.length;
    this.mapCols = this.mapGrid[0].length;

    this.keys = new Set();
    this.pointerLocked = false;
    this.status = "loading"; // 'loading' | 'playing' | 'win' | 'gameover'

    this.player = null;
    this.weapon = null;
    this.lights = [];
    this.npcs = [];
    this.zBuffer = new Float32Array(NUM_RAYS);
    this.bloodAlpha = 0;
    this.skyOffset = 0;

    this._onKeyDown = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === "Space" && this.status === "playing") {
        this._fireShotgun();
      }
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onMouseDown = (e) => {
      if (e.button !== 0 || this.status !== "playing") return;
      if (this.musicEl && this.musicVolume > 0.005 && this.musicEl.paused) {
        this.musicEl.play().catch(() => {});
      }
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
      }
      this._fireShotgun();
    };

    this._onMouseMove = (e) => {
      if (document.pointerLockElement !== this.canvas || this.status !== "playing") return;
      const rel = Math.max(-45, Math.min(45, e.movementX || 0));
      this.player.angle = (this.player.angle + rel * 0.0028 + Math.PI * 2) % (Math.PI * 2);
      this.skyOffset = (this.skyOffset + rel * 1.8) % WIDTH;
    };

    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    };
  }

  async initAndStart() {
    this._drawLoadingScreen("Загрузка текстур и спрайтов DOOM...");
    await this._loadAllAssets();
    if (this.destroyed) return;

    this._initAudio();
    this.onReady?.();

    document.addEventListener("keydown", this._onKeyDown);
    document.addEventListener("keyup", this._onKeyUp);
    this.canvas.addEventListener("mousedown", this._onMouseDown);
    document.addEventListener("mousemove", this._onMouseMove);
    document.addEventListener("pointerlockchange", this._onPointerLockChange);

    this.restart();
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  async _loadAllAssets() {
    const walls = {};
    const promises = [];

    for (const [id, path] of Object.entries(SPRITE_MANIFEST.walls)) {
      promises.push(loadImg(path).then((img) => { walls[Number(id)] = img; }));
    }

    let sky = null;
    let blood = null;
    promises.push(loadImg(SPRITE_MANIFEST.sky).then((img) => { sky = img; }));
    promises.push(loadImg(SPRITE_MANIFEST.blood).then((img) => { blood = img; }));

    const shotgun = new Array(SPRITE_MANIFEST.shotgun.length);
    SPRITE_MANIFEST.shotgun.forEach((p, i) => {
      promises.push(loadImg(p).then((img) => { shotgun[i] = img; }));
    });

    const green_light = new Array(SPRITE_MANIFEST.green_light.length);
    SPRITE_MANIFEST.green_light.forEach((p, i) => {
      promises.push(loadImg(p).then((img) => { green_light[i] = img; }));
    });

    const red_light = new Array(SPRITE_MANIFEST.red_light.length);
    SPRITE_MANIFEST.red_light.forEach((p, i) => {
      promises.push(loadImg(p).then((img) => { red_light[i] = img; }));
    });

    const npc = {};
    for (const [type, cfg] of Object.entries(SPRITE_MANIFEST.npc)) {
      npc[type] = { idle: [], walk: [], attack: [], pain: [], death: [] };
      for (const stateName of ["idle", "walk", "attack", "pain", "death"]) {
        const list = cfg[stateName];
        npc[type][stateName] = new Array(list.length);
        list.forEach((p, idx) => {
          promises.push(loadImg(p).then((img) => { npc[type][stateName][idx] = img; }));
        });
      }
    }

    await Promise.all(promises);
    this.assets = { walls, sky, blood, shotgun, green_light, red_light, npc };
  }

  _initAudio() {
    const soundFiles = {
      shotgun: "sound/shotgun.wav",
      npc_pain: "sound/npc_pain.wav",
      npc_death: "sound/npc_death.wav",
      npc_attack: "sound/npc_attack.wav",
      player_pain: "sound/player_pain.wav",
    };
    for (const [key, rel] of Object.entries(soundFiles)) {
      const a = new Audio(`${ASSET_BASE}/${rel}`);
      a.preload = "auto";
      this.sounds[key] = a;
    }

    this.musicEl = new Audio(`${ASSET_BASE}/sound/theme.mp3`);
    this.musicEl.loop = true;
    this.musicEl.volume = this.musicVolume;
    if (this.musicVolume > 0.005) {
      this.musicEl.play().catch(() => {});
    }
  }

  _playSfx(name) {
    if (this.sfxVolume <= 0.005) return;
    const src = this.sounds[name];
    if (!src) return;
    try {
      const clone = src.cloneNode();
      clone.volume = Math.max(0, Math.min(1, this.sfxVolume));
      clone.play().catch(() => {});
    } catch {
      // ignore autoplay
    }
  }

  setSfxVolume(vol01) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(vol01) || 0));
  }

  setMusicVolume(vol01) {
    this.musicVolume = Math.max(0, Math.min(1, Number(vol01) || 0));
    if (this.musicEl) {
      this.musicEl.volume = this.musicVolume;
      if (this.musicVolume > 0.005) {
        if (this.musicEl.paused) this.musicEl.play().catch(() => {});
      } else {
        this.musicEl.pause();
      }
    }
  }

  loadLevel(level) {
    this.level = level || DEFAULT_LEVEL;
    this.mapGrid = this.level.map;
    this.mapRows = this.mapGrid.length;
    this.mapCols = this.mapGrid[0].length;
    this.restart();
  }

  restart() {
    this.status = "playing";
    this.bloodAlpha = 0;
    this.skyOffset = 0;

    const [px, py] = this.level.playerPos || [1.5, 5.0];
    this.player = {
      x: px,
      y: py,
      angle: this.level.playerAngle || 0,
      health: 100,
      shot: false,
      lastHealAt: performance.now(),
    };

    this.weapon = {
      reloading: false,
      frame: 0,
      frameTimer: 0,
      damage: 50,
    };

    // Animated torch/light sprites for current level
    this.lights = [];
    for (const [x, y] of this.level.greenLights || []) {
      this.lights.push({ kind: "green_light", x, y, scale: 0.8, shift: 0.16, frame: 0, timer: 0 });
    }
    for (const [x, y] of this.level.redLights || []) {
      this.lights.push({ kind: "red_light", x, y, scale: 0.8, shift: 0.16, frame: 0, timer: 0 });
    }

    // Collect all open reachable tiles outside the player's safe start radius
    const safeR = this.level.safeRadius || 4.8;
    const validTiles = [];
    const fallbackTiles = [];
    for (let ty = 1; ty < this.mapRows - 1; ty++) {
      for (let tx = 1; tx < this.mapCols - 1; tx++) {
        if (isWallAt(this.mapGrid, tx, ty)) continue;
        const d = Math.hypot(tx + 0.5 - px, ty + 0.5 - py);
        if (d >= safeR) validTiles.push([tx, ty]);
        else if (d >= 2.5) fallbackTiles.push([tx, ty]);
      }
    }

    // Shuffle candidate tiles so every run has fresh spawns without overlaps
    const pool = validTiles.length >= this.level.enemies ? validTiles : validTiles.concat(fallbackTiles);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const [wSol, wCaco] = this.level.weights || [70, 20, 10];
    this.npcs = [];
    const count = Math.min(this.level.enemies || 16, pool.length);
    for (let i = 0; i < count; i++) {
      const roll = Math.random() * 100;
      const type = roll < wSol ? "soldier" : roll < wSol + wCaco ? "caco_demon" : "cyber_demon";
      const cfg = SPRITE_MANIFEST.npc[type];
      const [gx, gy] = pool[i];

      const [minD, maxD] = cfg.attackDistRange;
      const attackDist = minD + Math.random() * (maxD - minD);

      this.npcs.push({
        type,
        x: gx + 0.5,
        y: gy + 0.5,
        scale: cfg.scale,
        shift: cfg.shift,
        animTime: cfg.animTime,
        speed: cfg.speed,
        health: cfg.health,
        damage: cfg.damage,
        accuracy: cfg.accuracy,
        attackDist,
        alive: true,
        pain: false,
        alerted: false,
        state: "idle",
        frame: 0,
        animTimer: 0,
        deathDone: false,
        screenX: 0,
        spriteHalfW: 0,
        dist: 10,
        normDist: 10,
        theta: 0,
        visible: false,
        los: false,
      });
    }

    this._emitHud();
  }

  destroy() {
    this.destroyed = true;
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl = null;
    }
    document.removeEventListener("keydown", this._onKeyDown);
    document.removeEventListener("keyup", this._onKeyUp);
    this.canvas.removeEventListener("mousedown", this._onMouseDown);
    document.removeEventListener("mousemove", this._onMouseMove);
    document.removeEventListener("pointerlockchange", this._onPointerLockChange);
  }

  _emitHud() {
    const aliveCount = this.npcs.filter((n) => n.alive).length;
    this.onHudUpdate?.({
      hp: Math.max(0, Math.round(this.player.health)),
      enemies: aliveCount,
      total: this.npcs.length,
    });
  }

  _fireShotgun() {
    if (this.weapon.reloading || this.player.shot) return;
    this.player.shot = true;
    this.weapon.reloading = true;
    this.weapon.frame = 1;
    this.weapon.frameTimer = 0;
    this._playSfx("shotgun");
  }

  _drawLoadingScreen(msg) {
    const ctx = this.ctx;
    ctx.fillStyle = "#140f0b";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#f2cf88";
    ctx.font = '700 26px Caveat, "Segoe Print", cursive';
    ctx.textAlign = "center";
    ctx.fillText(msg, HALF_W, HALF_H);
  }

  _loop(now) {
    if (!this.running || this.destroyed) return;
    const dtMs = Math.min(50, now - this.lastTime);
    const dt = dtMs / 1000;
    this.lastTime = now;

    if (this.status === "playing") {
      this._updatePlayer(dt, dtMs, now);
      this._updateWeapon(dtMs);
      this._updateLights(dtMs);
      this._updateNpcs(dt, dtMs);
    }

    if (this.bloodAlpha > 0) {
      this.bloodAlpha = Math.max(0, this.bloodAlpha - dt * 1.9);
    }

    this._renderFrame();
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _updatePlayer(dt, dtMs, now) {
    const p = this.player;

    // Keyboard turn fallback (ArrowLeft / ArrowRight)
    const rotSpeed = 2.1 * dt;
    if (this.keys.has("ArrowLeft")) {
      p.angle = (p.angle - rotSpeed + Math.PI * 2) % (Math.PI * 2);
      this.skyOffset = (this.skyOffset - rotSpeed * 220 + WIDTH) % WIDTH;
    }
    if (this.keys.has("ArrowRight")) {
      p.angle = (p.angle + rotSpeed) % (Math.PI * 2);
      this.skyOffset = (this.skyOffset + rotSpeed * 220) % WIDTH;
    }

    const sinA = Math.sin(p.angle);
    const cosA = Math.cos(p.angle);
    let dx = 0;
    let dy = 0;
    const speed = 3.8 * dt;

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) {
      dx += cosA;
      dy += sinA;
    }
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) {
      dx -= cosA;
      dy -= sinA;
    }
    if (this.keys.has("KeyA")) {
      dx += sinA;
      dy -= cosA;
    }
    if (this.keys.has("KeyD")) {
      dx -= sinA;
      dy += cosA;
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 0) {
      dx = (dx / mag) * speed;
      dy = (dy / mag) * speed;
      const margin = 0.24;
      if (!isWallAt(this.mapGrid, Math.floor(p.x + dx + Math.sign(dx) * margin), Math.floor(p.y))) {
        p.x += dx;
      }
      if (!isWallAt(this.mapGrid, Math.floor(p.x), Math.floor(p.y + dy + Math.sign(dy) * margin))) {
        p.y += dy;
      }
    }

    // Slow health recovery (+1 HP every 700ms like player.py)
    if (p.health < 100 && now - p.lastHealAt > 700) {
      p.lastHealAt = now;
      p.health = Math.min(100, p.health + 1);
      this._emitHud();
    }
  }

  _updateWeapon(dtMs) {
    if (!this.weapon.reloading) return;
    this.weapon.frameTimer += dtMs;
    if (this.weapon.frameTimer >= 85) {
      this.weapon.frameTimer = 0;
      this.weapon.frame += 1;
      if (this.weapon.frame >= this.assets.shotgun.length) {
        this.weapon.frame = 0;
        this.weapon.reloading = false;
      }
    }
  }

  _updateLights(dtMs) {
    for (const l of this.lights) {
      l.timer += dtMs;
      if (l.timer >= 120) {
        l.timer = 0;
        const frames = this.assets[l.kind];
        l.frame = (l.frame + 1) % frames.length;
      }
    }
  }

  _hasLineOfSight(npc) {
    const px = this.player.x;
    const py = this.player.y;
    const dx = npc.x - px;
    const dy = npc.y - py;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.25) return true;
    const steps = Math.ceil(dist * 10);
    const stepX = dx / steps;
    const stepY = dy / steps;
    for (let i = 1; i < steps; i++) {
      const tx = Math.floor(px + stepX * i);
      const ty = Math.floor(py + stepY * i);
      if (isWallAt(this.mapGrid, tx, ty)) return false;
    }
    return true;
  }

  _updateNpcs(dt, dtMs) {
    const p = this.player;
    const occupied = new Set();
    for (const n of this.npcs) {
      if (n.alive) occupied.add(`${Math.floor(n.x)},${Math.floor(n.y)}`);
    }

    // Check shotgun hit (closest visible enemy in crosshair takes the hit!)
    let shotConsumed = false;
    const sortedForHit = this.npcs
      .filter((n) => n.alive)
      .sort((a, b) => a.dist - b.dist);

    for (const n of this.npcs) {
      const dx = n.x - p.x;
      const dy = n.y - p.y;
      n.dist = Math.hypot(dx, dy);
      n.theta = Math.atan2(dy, dx);
      let delta = n.theta - p.angle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      n.normDist = n.dist * Math.cos(delta);
      const deltaRays = delta / DELTA_ANGLE;
      n.screenX = (NUM_RAYS / 2 + deltaRays) * SCALE;

      const curImg = this._getNpcImage(n);
      const ratio = curImg && curImg.height ? curImg.width / curImg.height : 1;
      const projH = n.normDist > 0.2 ? (SCREEN_DIST / n.normDist) * n.scale : 0;
      n.spriteHalfW = (projH * ratio) / 2;
      n.los = n.alive ? this._hasLineOfSight(n) : false;
    }

    if (p.shot) {
      for (const n of sortedForHit) {
        if (
          n.los &&
          n.normDist > 0.3 &&
          Math.abs(n.screenX - HALF_W) < Math.max(20, n.spriteHalfW * 0.72)
        ) {
          shotConsumed = true;
          n.pain = true;
          n.state = "pain";
          n.frame = 0;
          n.animTimer = 0;
          n.health -= this.weapon.damage;
          this._playSfx("npc_pain");
          if (n.health <= 0) {
            n.alive = false;
            n.state = "death";
            n.frame = 0;
            n.animTimer = 0;
            this._playSfx("npc_death");
            this._emitHud();
          }
          break;
        }
      }
      if (shotConsumed || this.weapon.frame >= 1) {
        p.shot = false;
      }
    }

    let aliveCount = 0;
    for (const n of this.npcs) {
      if (!n.alive) {
        if (!n.deathDone) {
          n.animTimer += dtMs;
          if (n.animTimer >= 95) {
            n.animTimer = 0;
            const deathFrames = this.assets.npc[n.type].death;
            if (n.frame < deathFrames.length - 1) n.frame += 1;
            else n.deathDone = true;
          }
        }
        continue;
      }

      aliveCount += 1;
      n.animTimer += dtMs;
      const tick = n.animTimer >= n.animTime;
      if (tick) n.animTimer = 0;

      if (n.pain) {
        if (tick) {
          n.pain = false;
          n.state = "walk";
          n.frame = 0;
        }
        continue;
      }

      if (n.los) {
        n.alerted = true;
        if (n.dist < n.attackDist) {
          n.state = "attack";
          if (tick) {
            const frames = this.assets.npc[n.type].attack;
            n.frame = (n.frame + 1) % frames.length;
            this._playSfx("npc_attack");
            if (Math.random() < n.accuracy) {
              p.health -= n.damage;
              this.bloodAlpha = 0.72;
              this._playSfx("player_pain");
              this._emitHud();
              if (p.health <= 0) {
                this.status = "gameover";
                if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
                this.onStateEnd?.("gameover");
                return;
              }
            }
          }
        } else {
          n.state = "walk";
          if (tick) {
            const frames = this.assets.npc[n.type].walk;
            n.frame = (n.frame + 1) % frames.length;
          }
          this._moveNpcTowardPlayer(n, dt, occupied);
        }
      } else if (n.alerted) {
        n.state = "walk";
        if (tick) {
          const frames = this.assets.npc[n.type].walk;
          n.frame = (n.frame + 1) % frames.length;
        }
        this._moveNpcTowardPlayer(n, dt, occupied);
      } else {
        n.state = "idle";
        if (tick) {
          const frames = this.assets.npc[n.type].idle;
          n.frame = (n.frame + 1) % frames.length;
        }
      }
    }

    if (aliveCount === 0 && this.status === "playing") {
      this.status = "win";
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
      this.onStateEnd?.("win");
    }
  }

  _moveNpcTowardPlayer(n, dt, occupied) {
    const sx = Math.floor(n.x);
    const sy = Math.floor(n.y);
    const gx = Math.floor(this.player.x);
    const gy = Math.floor(this.player.y);
    const [nx, ny] = bfsNextStep(this.mapGrid, sx, sy, gx, gy, occupied);
    const ang = Math.atan2(ny + 0.5 - n.y, nx + 0.5 - n.x);
    const step = n.speed * dt;
    const dx = Math.cos(ang) * step;
    const dy = Math.sin(ang) * step;
    const r = 0.25;
    if (!isWallAt(this.mapGrid, Math.floor(n.x + dx + Math.sign(dx) * r), Math.floor(n.y))) n.x += dx;
    if (!isWallAt(this.mapGrid, Math.floor(n.x), Math.floor(n.y + dy + Math.sign(dy) * r))) n.y += dy;
  }

  _getNpcImage(n) {
    const pack = this.assets.npc[n.type];
    const frames = pack[n.state] || pack.idle;
    return frames[Math.min(n.frame, frames.length - 1)] || frames[0];
  }

  _renderFrame() {
    const ctx = this.ctx;
    const p = this.player;

    // 1. Skybox & floor
    if (this.assets.sky) {
      const off = ((this.skyOffset % WIDTH) + WIDTH) % WIDTH;
      ctx.drawImage(this.assets.sky, -off, 0, WIDTH, HALF_H);
      ctx.drawImage(this.assets.sky, WIDTH - off, 0, WIDTH, HALF_H);
    } else {
      ctx.fillStyle = "#1d222b";
      ctx.fillRect(0, 0, WIDTH, HALF_H);
    }
    ctx.fillStyle = "#1e1e1e";
    ctx.fillRect(0, HALF_H, WIDTH, HALF_H);

    // 2. Raycast walls (DDA)
    const ox = p.x;
    const oy = p.y;
    const xMap = Math.floor(ox);
    const yMap = Math.floor(oy);
    let rayAngle = p.angle - HALF_FOV + 0.0001;

    for (let ray = 0; ray < NUM_RAYS; ray++) {
      const sinA = Math.sin(rayAngle);
      const cosA = Math.cos(rayAngle);

      // Horizontal intersections
      let yHor = sinA > 0 ? yMap + 1 : yMap - 1e-6;
      const dyH = sinA > 0 ? 1 : -1;
      let depthHor = (yHor - oy) / sinA;
      let xHor = ox + depthHor * cosA;
      const deltaDepthH = dyH / sinA;
      const dxH = deltaDepthH * cosA;
      let texHor = 1;

      for (let i = 0; i < MAX_DEPTH; i++) {
        const w = isWallAt(this.mapGrid, Math.floor(xHor), Math.floor(yHor));
        if (w) {
          texHor = w;
          break;
        }
        xHor += dxH;
        yHor += dyH;
        depthHor += deltaDepthH;
      }

      // Vertical intersections
      let xVert = cosA > 0 ? xMap + 1 : xMap - 1e-6;
      const dxV = cosA > 0 ? 1 : -1;
      let depthVert = (xVert - ox) / cosA;
      let yVert = oy + depthVert * sinA;
      const deltaDepthV = dxV / cosA;
      const dyV = deltaDepthV * sinA;
      let texVert = 1;

      for (let i = 0; i < MAX_DEPTH; i++) {
        const w = isWallAt(this.mapGrid, Math.floor(xVert), Math.floor(yVert));
        if (w) {
          texVert = w;
          break;
        }
        xVert += dxV;
        yVert += dyV;
        depthVert += deltaDepthV;
      }

      let depth;
      let textureId;
      let offset;
      if (depthVert < depthHor) {
        depth = depthVert;
        textureId = texVert;
        const yMod = ((yVert % 1) + 1) % 1;
        offset = cosA > 0 ? yMod : 1 - yMod;
      } else {
        depth = depthHor;
        textureId = texHor;
        const xMod = ((xHor % 1) + 1) % 1;
        offset = sinA > 0 ? 1 - xMod : xMod;
      }

      // Remove fishbowl distortion
      depth *= Math.cos(p.angle - rayAngle);
      depth = Math.max(0.05, depth);
      this.zBuffer[ray] = depth;

      const projH = SCREEN_DIST / depth;
      const texImg = this.assets.walls[textureId] || this.assets.walls[1];
      const screenX = ray * SCALE;
      const drawY = HALF_H - projH / 2;

      if (texImg && texImg.width) {
        const sx = Math.min(texImg.width - 1, Math.floor(offset * texImg.width));
        ctx.drawImage(texImg, sx, 0, 1, texImg.height, screenX, drawY, SCALE + 0.5, projH);
      } else {
        ctx.fillStyle = "#555";
        ctx.fillRect(screenX, drawY, SCALE + 0.5, projH);
      }

      // Subtle atmospheric depth fog
      const fog = Math.min(0.75, depth / 15);
      if (fog > 0.04) {
        ctx.fillStyle = `rgba(10, 8, 6, ${fog.toFixed(2)})`;
        ctx.fillRect(screenX, drawY, SCALE + 0.5, projH);
      }

      rayAngle += DELTA_ANGLE;
    }

    // 3. Collect & depth-sort all sprites (lights + NPCs) and clip against zBuffer
    const renderSprites = [];

    for (const l of this.lights) {
      const dx = l.x - ox;
      const dy = l.y - oy;
      let delta = Math.atan2(dy, dx) - p.angle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const normDist = Math.hypot(dx, dy) * Math.cos(delta);
      if (normDist <= 0.4) continue;
      const screenX = (NUM_RAYS / 2 + delta / DELTA_ANGLE) * SCALE;
      const img = this.assets[l.kind][l.frame];
      if (img) renderSprites.push({ normDist, screenX, img, scale: l.scale, shift: l.shift });
    }

    for (const n of this.npcs) {
      if (n.normDist <= 0.4) continue;
      const img = this._getNpcImage(n);
      if (img) renderSprites.push({ normDist: n.normDist, screenX: n.screenX, img, scale: n.scale, shift: n.shift });
    }

    renderSprites.sort((a, b) => b.normDist - a.normDist);

    for (const sp of renderSprites) {
      if (!sp.img || !sp.img.height) continue;
      const ratio = sp.img.width / sp.img.height;
      const projH = (SCREEN_DIST / sp.normDist) * sp.scale;
      const projW = projH * ratio;
      const left = sp.screenX - projW / 2;
      const top = HALF_H - projH / 2 + projH * sp.shift;

      if (left + projW < 0 || left >= WIDTH) continue;

      const startRay = Math.max(0, Math.floor(left / SCALE));
      const endRay = Math.min(NUM_RAYS - 1, Math.ceil((left + projW) / SCALE));

      for (let r = startRay; r <= endRay; r++) {
        if (sp.normDist >= this.zBuffer[r]) continue;
        const u = (r * SCALE - left) / projW;
        if (u < 0 || u >= 1) continue;
        const sx = Math.floor(u * sp.img.width);
        const sw = Math.max(1, Math.ceil((SCALE / projW) * sp.img.width));
        ctx.drawImage(sp.img, sx, 0, sw, sp.img.height, r * SCALE, top, SCALE + 0.5, projH);
      }
    }

    // 4. Shotgun weapon overlay
    const gunImg = this.assets.shotgun[this.weapon.frame] || this.assets.shotgun[0];
    if (gunImg && gunImg.width) {
      const gunH = HEIGHT * 0.43;
      const gunW = gunH * (gunImg.width / gunImg.height);
      ctx.drawImage(gunImg, HALF_W - gunW / 2, HEIGHT - gunH + 6, gunW, gunH);
    }

    // 5. Crisp retro crosshair
    ctx.strokeStyle = "rgba(255, 240, 200, 0.78)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(HALF_W - 7, HALF_H);
    ctx.lineTo(HALF_W + 7, HALF_H);
    ctx.moveTo(HALF_W, HALF_H - 7);
    ctx.lineTo(HALF_W, HALF_H + 7);
    ctx.stroke();

    // 6. Blood flash when taking damage
    if (this.bloodAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = this.bloodAlpha;
      if (this.assets.blood) {
        ctx.drawImage(this.assets.blood, 0, 0, WIDTH, HEIGHT);
      } else {
        ctx.fillStyle = "rgba(180, 20, 20, 0.5)";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }
      ctx.restore();
    }

    // 7. Pointer lock prompt hint (only when not locked & playing)
    if (!this.pointerLocked && this.status === "playing") {
      ctx.fillStyle = "rgba(14, 10, 6, 0.58)";
      ctx.fillRect(HALF_W - 165, 10, 330, 24);
      ctx.fillStyle = "#f2cf88";
      ctx.font = "600 12px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("Кликни по экрану для мыши · WASD · ЛКМ выстрел", HALF_W, 26);
    }
  }
}
