import { VoiceRTCManager } from "/static/js/rtc.js?v=24";
import { ScreenShareManager } from "/static/js/screen.js?v=24";
import { GamesController } from "/static/js/games.js?v=24";
import { NotebookSketchPad } from "/static/js/sketch.js?v=24";

const SESSION_KEYS = {
  name: "vh_user_name",
  code: "vh_invite_code",
  lanternLit: "vh_lantern_lit",
};

const VU_SEGMENTS = 14;
const NOTEBOOK_LINE_HEIGHT = 30;
const DIAL_POSITIONS = [12.5, 37.5, 62.5, 87.5];
const TUNING_ANGLES = [-55, -18, 18, 55];

const state = {
  ws: null,
  pingTimer: null,
  reconnectTimer: null,
  intentionalLogout: false,
  requiresCode: true,
  credentials: { name: "", code: "" },
  self: null,
  channels: [],
  onlineUsers: [],
  messages: [],
  currentChannelId: null,
  peerStates: new Map(), // peerId -> 'connecting' | 'connected' | 'relay' | 'failed'
  remoteSpeakingLocal: new Set(),

  // Notebook pagination state
  pages: [[]],
  currentPage: 0,
  hasUnreadLaterPage: false,

  // Active per-user volume popover
  volPopoverPeerId: null,
  volPopoverPeerName: "",

  // Retro TV window state
  tvTargetId: null,
  tvIsSelfPreview: false,
  tvMuted: false,
};

const el = {
  loginScreen: document.getElementById("login-screen"),
  loginForm: document.getElementById("login-form"),
  loginName: document.getElementById("login-name"),
  loginCode: document.getElementById("login-code"),
  loginCodeWrapper: document.getElementById("login-code-wrapper"),
  loginError: document.getElementById("login-error"),
  loginSubmit: document.getElementById("login-submit"),

  appShell: document.getElementById("app-shell"),
  connectionPill: document.getElementById("connection-pill"),
  onlineCount: document.getElementById("online-count"),
  selfDot: document.getElementById("self-dot"),
  selfName: document.getElementById("self-name"),
  btnInvite: document.getElementById("btn-invite"),
  btnSettingsTop: document.getElementById("btn-settings-top"),
  btnLogout: document.getElementById("btn-logout"),
  btnMobileNotebook: document.getElementById("btn-mobile-notebook"),
  btnLantern: document.getElementById("btn-lantern"),

  // Radio elements
  screenPowerLed: document.getElementById("screen-power-led"),
  screenFreqTitle: document.getElementById("screen-freq-title"),
  screenSubStatus: document.getElementById("screen-sub-status"),
  screenStandby: document.getElementById("screen-standby"),
  standbyOnlineNames: document.getElementById("standby-online-names"),
  radioUsersList: document.getElementById("radio-users-list"),

  knobVolume: document.getElementById("knob-volume"),
  masterVolReadout: document.getElementById("master-vol-readout"),
  knobTuning: document.getElementById("knob-tuning"),
  dialMarkers: document.getElementById("dial-markers"),
  dialNeedle: document.getElementById("dial-needle"),
  freqButtons: document.getElementById("freq-buttons"),

  btnRadioMute: document.getElementById("btn-radio-mute"),
  muteKeyLed: document.getElementById("mute-key-led"),
  muteKeyLabel: document.getElementById("mute-key-label"),
  btnRadioScreen: document.getElementById("btn-radio-screen"),
  screenKeyLed: document.getElementById("screen-key-led"),
  screenKeyLabel: document.getElementById("screen-key-label"),
  btnRadioLeave: document.getElementById("btn-radio-leave"),
  leaveKeyLed: document.getElementById("leave-key-led"),
  btnRadioAudio: document.getElementById("btn-radio-audio"),

  // Retro TV window & screen share modal
  tvWindow: document.getElementById("tv-window"),
  tvDragHeader: document.getElementById("tv-drag-header"),
  tvTitle: document.getElementById("tv-title"),
  tvQualityPill: document.getElementById("tv-quality-pill"),
  tvVolumeWrap: document.getElementById("tv-volume-wrap"),
  btnTvMute: document.getElementById("btn-tv-mute"),
  tvVolumeSlider: document.getElementById("tv-volume-slider"),
  btnTvStopShare: document.getElementById("btn-tv-stop-share"),
  btnTvFullscreen: document.getElementById("btn-tv-fullscreen"),
  btnTvClose: document.getElementById("btn-tv-close"),
  tvScreenFrame: document.getElementById("tv-screen-frame"),
  tvVideo: document.getElementById("tv-video"),
  tvStatusOverlay: document.getElementById("tv-status-overlay"),

  modalScreen: document.getElementById("modal-screen"),
  toggleScreenAudio: document.getElementById("toggle-screen-audio"),
  btnConfirmScreen: document.getElementById("btn-confirm-screen"),

  // Notebook elements
  notebookPanel: document.getElementById("notebook-panel"),
  notebookSpiral: document.getElementById("notebook-spiral"),
  notebookSheet: document.getElementById("notebook-sheet"),
  notebookPageArea: document.getElementById("notebook-page-area"),
  notebookLines: document.getElementById("notebook-lines"),
  notebookPageNum: document.getElementById("notebook-page-num"),
  btnPagePrev: document.getElementById("btn-page-prev"),
  btnPageNext: document.getElementById("btn-page-next"),
  unreadPageDot: document.getElementById("unread-page-dot"),
  btnCloseNotebookMobile: document.getElementById("btn-close-notebook-mobile"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  btnChatImage: document.getElementById("btn-chat-image"),
  chatImageInput: document.getElementById("chat-image-input"),
  imageLightbox: document.getElementById("image-lightbox"),
  lightboxImg: document.getElementById("lightbox-img"),
  btnLightboxClose: document.getElementById("btn-lightbox-close"),

  // User volume popover
  volPopover: document.getElementById("user-volume-popover"),
  volPopName: document.getElementById("vol-pop-name"),
  volPopSlider: document.getElementById("vol-pop-slider"),
  volPopValue: document.getElementById("vol-pop-value"),
  volPopClose: document.getElementById("vol-pop-close"),
  volPopMute: document.getElementById("vol-pop-mute"),
  volPopReset: document.getElementById("vol-pop-reset"),

  // Audio settings modal
  modalAudio: document.getElementById("modal-audio"),
  selectMic: document.getElementById("select-mic"),
  selectOutput: document.getElementById("select-output"),
  outputDeviceNote: document.getElementById("output-device-note"),
  micMeterFill: document.getElementById("mic-meter-fill"),
  micMeterStatus: document.getElementById("mic-meter-status"),
  btnTestMic: document.getElementById("btn-test-mic"),
  toggleNoise: document.getElementById("toggle-noise"),
  toggleEcho: document.getElementById("toggle-echo"),
  toggleSounds: document.getElementById("toggle-sounds"),
  sliderSettingMaster: document.getElementById("slider-setting-master"),
  valSettingMaster: document.getElementById("val-setting-master"),
  sliderSettingSfxRadio: document.getElementById("slider-setting-sfx-radio"),
  valSettingSfxRadio: document.getElementById("val-setting-sfx-radio"),
  sliderSettingSfxPage: document.getElementById("slider-setting-sfx-page"),
  valSettingSfxPage: document.getElementById("val-setting-sfx-page"),
  sliderSettingSfxNotify: document.getElementById("slider-setting-sfx-notify"),
  valSettingSfxNotify: document.getElementById("val-setting-sfx-notify"),

  audioSinkContainer: document.getElementById("audio-sink-container"),
  toastContainer: document.getElementById("toast-container"),
};

// Offscreen canvas for pixel-accurate notebook line wrapping
const measureCanvas = document.createElement("canvas");
const measureCtx = measureCanvas.getContext("2d");

// Initialize WebRTC + Relay Audio Engine
const rtc = new VoiceRTCManager({
  sinkContainer: el.audioSinkContainer,
  onSignal: (payload) => sendWS(payload),
  onBinaryAudio: (arrayBuffer) => sendWSBinary(arrayBuffer),
  onLocalSpeakingChange: (speaking) => {
    if (state.self) {
      state.self.speaking = speaking;
      updateRowSpeakingClass(state.self.id, state.self.muted, speaking);
    }
    sendWS({ type: "set_speaking", speaking });
  },
  onRemoteSpeakingChange: (peerId, speaking) => {
    if (speaking) state.remoteSpeakingLocal.add(peerId);
    else state.remoteSpeakingLocal.delete(peerId);
    const user = findUserById(peerId);
    if (user) {
      updateRowSpeakingClass(peerId, user.muted, speaking || user.speaking);
    }
  },
  onAudioLevels: ({ selfLevel, peerLevels }) => {
    if (state.self) {
      updateVuMeter(state.self.id, state.self.muted ? 0 : selfLevel);
    }
    for (const [peerId, lvl] of Object.entries(peerLevels)) {
      const u = findUserById(peerId);
      const effectiveLvl = u && u.muted ? 0 : lvl;
      updateVuMeter(peerId, effectiveLvl);
    }
  },
  onMicLevel: (percent) => {
    if (el.micMeterFill) el.micMeterFill.style.width = `${percent}%`;
  },
  onPeerConnectionState: (peerId, connState) => {
    state.peerStates.set(peerId, connState);
    updatePeerMetaLabel(peerId, connState);
    updateScreenSubStatus();
  },
  onToast: (message, kind) => showToast(message, kind),
});

// Initialize Screen Share Engine
const screenMgr = new ScreenShareManager({
  onSignal: (payload) => sendWS(payload),
  onBinaryChunk: (arrayBuffer) => sendWSScreenBinary(arrayBuffer),
  onShareStateChange: (sharing, meta, localStream) => {
    renderScreenButton();
    if (sharing && state.self) {
      openSelfPreviewTV(meta, localStream);
      showToast(`Демонстрация экрана запущена (${meta.label})`, "success");
    } else if (!sharing && state.tvIsSelfPreview) {
      closeTVWindow(false);
    }
  },
  onViewerStatus: (statusText) => {
    if (statusText === "В эфире") {
      el.tvStatusOverlay.classList.add("hidden");
    } else {
      el.tvStatusOverlay.textContent = statusText;
      el.tvStatusOverlay.classList.remove("hidden");
    }
  },
  onToast: (message, kind) => showToast(message, kind),
});

// Initialize Tabletop Paper Games (Sudoku, Tic-Tac-Toe, Battleship, Randomizer, Katana)
const gamesCtrl = new GamesController({
  sendWS: (payload) => sendWS(payload),
  playSound: (kind) => rtc.playTone(kind),
  onToast: (message, kind) => showToast(message, kind),
  getUserName: () => state.self?.name || localStorage.getItem(SESSION_KEYS.name) || "guest",
});

// Vintage Kerosene Lantern Theme Toggle (Lit = Warm Light Theme, Off = Cozy Dark Theme)
function applyLanternTheme(isLit, playSfx = false) {
  document.body.classList.toggle("theme-dark", !isLit);
  if (el.btnLantern) {
    el.btnLantern.classList.toggle("is-lit", isLit);
    el.btnLantern.title = isLit
      ? "Потушить фонарь (включить тёмную тему)"
      : "Зажечь фонарь (включить светлую тему)";
  }
  try {
    localStorage.setItem(SESSION_KEYS.lanternLit, isLit ? "1" : "0");
  } catch {
    // ignore
  }
  if (playSfx) {
    rtc.playTone(isLit ? "lantern_on" : "lantern_off");
  }
}

// ---------- Helpers ----------
function formatTime(ms) {
  return new Date(ms).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function findUserById(userId) {
  if (state.self && state.self.id === userId) return state.self;
  return state.onlineUsers.find((u) => u.id === userId) || null;
}

function findChannelById(channelId) {
  return state.channels.find((c) => c.id === channelId) || null;
}

function showToast(message, kind = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${kind === "error" ? "is-error" : kind === "success" ? "is-success" : ""}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.2s ease";
    setTimeout(() => toast.remove(), 220);
  }, 3400);
}

function setConnectionPill(text, mode = "ok") {
  el.connectionPill.textContent = text;
  el.connectionPill.classList.remove("is-reconnecting", "is-offline");
  if (mode === "reconnecting") el.connectionPill.classList.add("is-reconnecting");
  if (mode === "offline") el.connectionPill.classList.add("is-offline");
}

function sendWS(payload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  }
}

function sendWSBinary(arrayBuffer) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN && state.ws.bufferedAmount < 65536) {
    state.ws.send(arrayBuffer);
  }
}

function sendWSScreenBinary(arrayBuffer) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN && state.ws.bufferedAmount < 8_000_000) {
    state.ws.send(arrayBuffer);
  }
}

// ---------- Auth & WebSocket ----------
async function initApp() {
  try {
    const res = await fetch("/api/config");
    const cfg = await res.json();
    state.requiresCode = Boolean(cfg.requires_code);
    if (!state.requiresCode) {
      el.loginCodeWrapper.classList.add("hidden");
      el.loginCode.required = false;
    }
  } catch {
    // fallback
  }

  const params = new URLSearchParams(window.location.search);
  const urlCode = params.get("code") || "";
  const savedName = localStorage.getItem(SESSION_KEYS.name) || "";
  const savedCode = urlCode || localStorage.getItem(SESSION_KEYS.code) || "";

  el.loginName.value = savedName;
  el.loginCode.value = savedCode;

  el.toggleNoise.checked = rtc.noiseSuppression;
  el.toggleEcho.checked = rtc.echoCancellation;
  el.toggleSounds.checked = rtc.uiSoundsEnabled;
  syncVolumeSettingsUI();
  renderMasterVolumeKnob();
  applyLanternTheme(localStorage.getItem(SESSION_KEYS.lanternLit) !== "0", false);

  if (savedName && (!state.requiresCode || savedCode)) {
    attemptLogin(savedName, savedCode, true);
  } else {
    el.loginName.focus();
  }
}

async function attemptLogin(name, code, silent = false) {
  el.loginError.classList.add("hidden");
  el.loginSubmit.disabled = true;

  try {
    const res = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, code }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (!silent) {
        el.loginError.textContent = data.detail || "Ошибка входа.";
        el.loginError.classList.remove("hidden");
      }
      el.loginSubmit.disabled = false;
      return;
    }

    state.credentials = { name: data.name, code };
    localStorage.setItem(SESSION_KEYS.name, data.name);
    if (code) localStorage.setItem(SESSION_KEYS.code, code);

    if (window.location.search.includes("code=")) {
      window.history.replaceState({}, "", window.location.pathname);
    }

    state.intentionalLogout = false;
    connectWebSocket();
  } catch {
    if (!silent) {
      el.loginError.textContent = "Нет связи с сервером. Попробуйте ещё раз.";
      el.loginError.classList.remove("hidden");
    }
  } finally {
    el.loginSubmit.disabled = false;
  }
}

function connectWebSocket() {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  if (state.ws) {
    try {
      state.ws.close();
    } catch {
      // ignore
    }
  }

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const qs = new URLSearchParams({
    name: state.credentials.name,
    code: state.credentials.code,
  });
  const ws = new WebSocket(`${proto}//${window.location.host}/ws?${qs.toString()}`);
  ws.binaryType = "arraybuffer";
  state.ws = ws;

  ws.addEventListener("open", () => {
    setConnectionPill("В сети", "ok");
    if (state.pingTimer) clearInterval(state.pingTimer);
    state.pingTimer = setInterval(() => sendWS({ type: "ping" }), 25000);
  });

  ws.addEventListener("message", async (event) => {
    if (event.data instanceof ArrayBuffer) {
      dispatchBinaryPacket(event.data);
      return;
    }
    if (event.data instanceof Blob) {
      dispatchBinaryPacket(await event.data.arrayBuffer());
      return;
    }
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    await handleServerEvent(data);
  });

  ws.addEventListener("close", (event) => {
    if (state.pingTimer) {
      clearInterval(state.pingTimer);
      state.pingTimer = null;
    }
    if (state.intentionalLogout) return;

    if (event.code === 4001) {
      showToast("Код доступа недействителен.", "error");
      showLoginScreen();
      return;
    }

    setConnectionPill("Переподключение...", "reconnecting");
    if (state.currentChannelId) {
      screenMgr.stopSharing(false);
      closeTVWindow(false);
      rtc.leaveCall();
      state.currentChannelId = null;
      closeVolumePopover();
      renderRadio();
    }

    state.reconnectTimer = setTimeout(() => {
      if (!state.intentionalLogout) connectWebSocket();
    }, 2500);
  });
}

function showLoginScreen() {
  el.appShell.classList.add("hidden");
  el.loginScreen.classList.remove("hidden");
}

function showAppShell() {
  el.loginScreen.classList.add("hidden");
  el.appShell.classList.remove("hidden");
  requestAnimationFrame(() => {
    renderNotebookSpiral();
    rebuildNotebookPages(true, false);
  });
}

// ---------- Server Events ----------
async function handleServerEvent(data) {
  switch (data.type) {
    case "welcome": {
      state.self = data.self;
      state.channels = data.state.channels || [];
      state.onlineUsers = data.state.online_users || [];
      state.messages = data.messages || [];
      state.currentChannelId = null;
      state.peerStates.clear();
      state.remoteSpeakingLocal.clear();

      rtc.setIceServers(data.ice_servers);
      if (rtc.muted) {
        state.self.muted = true;
        sendWS({ type: "set_mute", muted: true });
      }

      showAppShell();
      if (data.profile) {
        gamesCtrl.setServerProfile(data.profile, true);
      }
      renderTopbar();
      renderRadio();
      renderMuteControls();
      rebuildNotebookPages(true, false);
      break;
    }

    case "profile_update": {
      if (data.profile) {
        gamesCtrl.setServerProfile(data.profile, false);
      }
      break;
    }

    case "server_shutdown": {
      showToast(data.message || "Сервер остановлен владельцем на обновление.", "error");
      break;
    }

    case "state_sync": {
      state.channels = data.channels || [];
      state.onlineUsers = data.online_users || [];
      if (state.self) {
        const updatedSelf = state.onlineUsers.find((u) => u.id === state.self.id);
        if (updatedSelf) state.self = updatedSelf;
      }
      renderTopbar();
      renderRadio();
      break;
    }

    case "channel_joined": {
      screenMgr.stopSharing(false);
      closeTVWindow(false);
      state.currentChannelId = data.channel_id;
      state.peerStates.clear();
      state.remoteSpeakingLocal.clear();
      closeVolumePopover();
      renderRadio();
      await rtc.startCall(data.peers || []);
      updateScreenSubStatus();
      break;
    }

    case "peer_joined": {
      if (data.channel_id === state.currentChannelId) {
        rtc.handlePeerJoined(data.user);
      }
      break;
    }

    case "peer_left": {
      state.peerStates.delete(data.user_id);
      state.remoteSpeakingLocal.delete(data.user_id);
      if (state.volPopoverPeerId === data.user_id) closeVolumePopover();
      if (state.tvTargetId === data.user_id) closeTVWindow(false);
      rtc.handlePeerLeft(data.user_id);
      updateScreenSubStatus();
      break;
    }

    case "rtc_offer": {
      const peer = findUserById(data.from_id);
      await rtc.handleOffer(data.from_id, peer?.name || "Участник", data.sdp);
      break;
    }

    case "rtc_answer": {
      await rtc.handleAnswer(data.from_id, data.sdp);
      break;
    }

    case "rtc_ice": {
      await rtc.handleIceCandidate(data.from_id, data.candidate);
      break;
    }

    case "peer_relay_request": {
      const peer = findUserById(data.from_id);
      rtc.handlePeerRelayRequest(data.from_id, peer?.name || "Участник");
      break;
    }

    case "screen_started": {
      showToast(`${data.user_name} включил(а) демонстрацию экрана — нажмите «ТВ» на экране радио`, "info");
      break;
    }

    case "screen_meta_update": {
      screenMgr.updateWatchingMeta(data.user_id, data.meta);
      if (state.tvTargetId === data.user_id && data.meta?.label) {
        el.tvQualityPill.textContent = data.meta.label;
      }
      break;
    }

    case "screen_stopped": {
      if (state.tvTargetId === data.user_id) {
        closeTVWindow(false);
        showToast("Демонстрация экрана завершена.", "info");
      }
      break;
    }

    case "screen_viewer_joined": {
      screenMgr.handleViewerJoined();
      break;
    }

    case "game_invite_sent":
    case "game_invite_received":
    case "game_invite_declined":
    case "game_lobby_update":
    case "game_state":
    case "game_closed":
    case "game_spectate_state":
    case "game_spectate_closed":
    case "game_croc_draw":
    case "game_croc_fill":
    case "game_croc_guess_added":
    case "game_croc_clear": {
      gamesCtrl.handleServerMessage(data);
      break;
    }

    case "user_status": {
      const user = findUserById(data.user_id);
      if (user) {
        user.muted = data.muted;
        user.speaking = data.speaking;
      }
      for (const ch of state.channels) {
        const m = ch.members.find((u) => u.id === data.user_id);
        if (m) {
          m.muted = data.muted;
          m.speaking = data.speaking;
        }
      }
      const isSpeaking =
        data.speaking || (!data.muted && state.remoteSpeakingLocal.has(data.user_id));
      updateRowSpeakingClass(data.user_id, data.muted, isSpeaking);
      if (data.muted) updateVuMeter(data.user_id, 0);
      break;
    }

    case "chat_message": {
      const wasAtLast = state.currentPage >= state.pages.length - 1;
      const prevTotal = state.pages.length;
      state.messages.push(data.message);
      if (state.messages.length > 150) state.messages.shift();
      rebuildNotebookPages(wasAtLast, wasAtLast && state.pages.length > prevTotal);
      if (!wasAtLast) {
        state.hasUnreadLaterPage = true;
        updateNotebookCorners();
      }
      break;
    }

    case "error": {
      showToast(data.message || "Произошла ошибка.", "error");
      break;
    }

    default:
      break;
  }
}

// ---------- Actions ----------
function tuneChannel(channelId) {
  if (!channelId || state.currentChannelId === channelId) return;
  rtc.ensureAudioContext();
  sendWS({ type: "join_channel", channel_id: channelId });
}

function stepFrequency(delta) {
  if (!state.channels.length) return;
  const idx = state.channels.findIndex((c) => c.id === state.currentChannelId);
  let nextIdx;
  if (idx === -1) {
    nextIdx = delta >= 0 ? 0 : state.channels.length - 1;
  } else {
    nextIdx = (idx + delta + state.channels.length) % state.channels.length;
  }
  tuneChannel(state.channels[nextIdx].id);
}

function leaveChannel() {
  if (!state.currentChannelId) return;
  screenMgr.stopSharing(true);
  closeTVWindow(true);
  rtc.leaveCall();
  state.currentChannelId = null;
  state.peerStates.clear();
  state.remoteSpeakingLocal.clear();
  closeVolumePopover();
  sendWS({ type: "leave_channel" });
  renderRadio();
}

function toggleMute() {
  const nextMuted = !rtc.muted;
  rtc.setMuted(nextMuted);
  if (state.self) {
    state.self.muted = nextMuted;
    if (nextMuted) {
      state.self.speaking = false;
      updateVuMeter(state.self.id, 0);
    }
    updateRowSpeakingClass(state.self.id, nextMuted, state.self.speaking);
  }
  sendWS({ type: "set_mute", muted: nextMuted });
  renderMuteControls();
}

function logout() {
  state.intentionalLogout = true;
  screenMgr.stopSharing(false);
  closeTVWindow(false);
  if (state.currentChannelId) {
    rtc.leaveCall();
    state.currentChannelId = null;
  }
  closeVolumePopover();
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  localStorage.removeItem(SESSION_KEYS.name);
  showLoginScreen();
  el.loginName.focus();
}

// ---------- Topbar & Radio Rendering ----------
function renderTopbar() {
  el.onlineCount.textContent = String(state.onlineUsers.length);
  if (state.self) {
    el.selfName.textContent = state.self.name;
    el.selfDot.style.background = state.self.color;
  }
}

function renderMasterVolumeKnob() {
  const vol = rtc.masterVolume;
  el.masterVolReadout.textContent = `${vol}%`;
  // Map 0..150% -> -130deg..+130deg
  const angle = -130 + (vol / 150) * 260;
  el.knobVolume.style.transform = `rotate(${angle.toFixed(1)}deg)`;
  if (el.sliderSettingMaster) {
    el.sliderSettingMaster.value = String(vol);
    el.valSettingMaster.textContent = `${vol}%`;
  }
}

function syncVolumeSettingsUI() {
  el.sliderSettingMaster.value = String(rtc.masterVolume);
  el.valSettingMaster.textContent = `${rtc.masterVolume}%`;

  el.sliderSettingSfxRadio.value = String(rtc.sfxRadioVolume);
  el.valSettingSfxRadio.textContent = `${rtc.sfxRadioVolume}%`;

  el.sliderSettingSfxPage.value = String(rtc.sfxPageVolume);
  el.valSettingSfxPage.textContent = `${rtc.sfxPageVolume}%`;

  el.sliderSettingSfxNotify.value = String(rtc.sfxNotifyVolume);
  el.valSettingSfxNotify.textContent = `${rtc.sfxNotifyVolume}%`;
}

function renderMuteControls() {
  const muted = rtc.muted;
  el.btnRadioMute.classList.toggle("is-muted", muted);
  el.muteKeyLed.className = `key-led ${muted ? "key-led-red" : "key-led-green"}`;
  el.muteKeyLabel.textContent = muted ? "МИКР. ВЫКЛ" : "МИКРОФОН";

  if (state.self) {
    const selfBtn = el.radioUsersList.querySelector(`[data-vol-btn="${state.self.id}"]`);
    if (selfBtn) selfBtn.classList.toggle("is-muted", muted);
  }
}

function renderRadio() {
  const activeIdx = state.channels.findIndex((c) => c.id === state.currentChannelId);
  const activeCh = activeIdx >= 0 ? state.channels[activeIdx] : null;

  // 1. Update illuminated FM dial markers + sliding needle + tuning knob rotation
  el.dialMarkers.innerHTML = "";
  state.channels.forEach((ch, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dial-freq-mark ${ch.id === state.currentChannelId ? "is-active" : ""}`;
    btn.textContent = ch.frequency || `0${idx + 1}`;
    btn.title = `${ch.name} (${ch.frequency} FM)`;
    btn.addEventListener("click", () => tuneChannel(ch.id));
    el.dialMarkers.appendChild(btn);
  });

  if (activeIdx >= 0) {
    const needleLeft = DIAL_POSITIONS[activeIdx] ?? (12.5 + activeIdx * 25);
    el.dialNeedle.classList.remove("is-parked");
    el.dialNeedle.style.left = `${needleLeft}%`;
    el.knobTuning.style.transform = `rotate(${TUNING_ANGLES[activeIdx] ?? 0}deg)`;
  } else {
    el.dialNeedle.classList.add("is-parked");
    el.dialNeedle.style.left = "3%";
    el.knobTuning.style.transform = "rotate(-72deg)";
  }

  // 2. Render 4 physical cream frequency keys with live friend counters
  el.freqButtons.innerHTML = "";
  state.channels.forEach((ch) => {
    const key = document.createElement("button");
    key.type = "button";
    const isPressed = ch.id === state.currentChannelId;
    key.className = `ivory-key ${isPressed ? "is-pressed" : ""}`;
    key.addEventListener("click", () => tuneChannel(ch.id));

    const top = document.createElement("span");
    top.className = "freq-key-top";

    const led = document.createElement("span");
    led.className = `key-led ${isPressed ? "key-led-amber" : ch.members.length > 0 ? "key-led-green" : "key-led-off"}`;

    const nameSpan = document.createElement("span");
    nameSpan.textContent = ch.name;
    top.append(led, nameSpan);

    const mhz = document.createElement("span");
    mhz.className = "freq-key-mhz";
    mhz.textContent = `${ch.frequency || "88.5"} FM`;

    key.append(top, mhz);

    if (ch.members.length > 0) {
      const badge = document.createElement("span");
      badge.className = "freq-count-pill";
      badge.textContent = String(ch.members.length);
      badge.title = `На частоте: ${ch.members.map((m) => m.name).join(", ")}`;
      key.appendChild(badge);
    }

    el.freqButtons.appendChild(key);
  });

  // 3. Leave & Screen Share button states + Games pile activation
  el.btnRadioLeave.disabled = !activeCh;
  el.leaveKeyLed.className = `key-led ${activeCh ? "key-led-red" : "key-led-off"}`;
  renderScreenButton();
  gamesCtrl.setFrequencyContext(
    activeCh ? activeCh.id : null,
    activeCh ? activeCh.members : [],
    state.self ? state.self.id : null
  );

  // 4. Upper radio screen display
  if (!activeCh) {
    el.screenPowerLed.classList.remove("is-on");
    el.screenFreqTitle.textContent = "РЕЖИМ ОЖИДАНИЯ";
    el.screenSubStatus.textContent = "НЕТ СИГНАЛА";
    el.screenStandby.classList.remove("hidden");
    el.radioUsersList.classList.add("hidden");
    el.radioUsersList.innerHTML = "";

    const others = state.onlineUsers.filter((u) => !state.self || u.id !== state.self.id);
    if (others.length > 0) {
      el.standbyOnlineNames.textContent = `На связи: ${others.map((u) => u.name).join(", ")}`;
    } else {
      el.standbyOnlineNames.textContent = "Пока на сервере только вы";
    }
    return;
  }

  el.screenPowerLed.classList.add("is-on");
  el.screenFreqTitle.textContent = `FM ${activeCh.frequency} · ${activeCh.name.toUpperCase()}`;
  el.screenStandby.classList.add("hidden");
  el.radioUsersList.classList.remove("hidden");
  updateScreenSubStatus();

  // Reconcile participant rows without resetting VU meters or popovers
  const memberIds = new Set(activeCh.members.map((m) => m.id));
  for (const row of Array.from(el.radioUsersList.children)) {
    if (!memberIds.has(row.dataset.radioUser)) {
      row.remove();
    }
  }

  for (const member of activeCh.members) {
    let row = el.radioUsersList.querySelector(`[data-radio-user="${member.id}"]`);
    const isSelf = state.self && member.id === state.self.id;

    if (!row) {
      row = document.createElement("div");
      row.className = "screen-user-row";
      row.dataset.radioUser = member.id;

      // Left tactile button: opens volume popover for friends, toggles mute for self
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "user-vol-btn";
      leftBtn.dataset.volBtn = member.id;
      if (isSelf) {
        leftBtn.title = "Включить / выключить микрофон (M)";
        leftBtn.innerHTML =
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>';
        leftBtn.addEventListener("click", toggleMute);
      } else {
        leftBtn.title = `Громкость: ${member.name}`;
        leftBtn.innerHTML =
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
        leftBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openVolumePopover(member.id, member.name, leftBtn);
        });
      }

      // Name + status block
      const info = document.createElement("div");
      info.className = "screen-user-info";

      const nameLine = document.createElement("div");
      nameLine.className = "screen-user-name-line";

      const nameSpan = document.createElement("span");
      nameSpan.className = "screen-user-name";
      nameSpan.textContent = member.name;
      nameLine.appendChild(nameSpan);

      if (isSelf) {
        const selfTag = document.createElement("span");
        selfTag.className = "screen-self-tag";
        selfTag.textContent = "ВЫ";
        nameLine.appendChild(selfTag);
      }

      const mutedTag = document.createElement("span");
      mutedTag.className = `screen-muted-tag ${member.muted ? "" : "hidden"}`;
      mutedTag.dataset.mutedTag = member.id;
      mutedTag.textContent = "ТИХО";
      nameLine.appendChild(mutedTag);

      const watchBtn = document.createElement("button");
      watchBtn.type = "button";
      watchBtn.className = `screen-watch-btn ${member.screen_sharing ? "" : "hidden"}`;
      watchBtn.dataset.watchBtn = member.id;
      watchBtn.title = isSelf ? "Открыть предпросмотр своего экрана" : `Смотреть экран: ${member.name}`;
      watchBtn.textContent = "ТВ";
      watchBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const latestUser = findUserById(member.id) || member;
        if (isSelf) {
          if (screenMgr.isSharing && screenMgr.localStream) {
            openSelfPreviewTV(latestUser.screen_meta, screenMgr.localStream);
          }
        } else if (latestUser.screen_sharing) {
          openRemoteTV(latestUser);
        }
      });
      nameLine.appendChild(watchBtn);

      const spectateBtn = document.createElement("button");
      spectateBtn.type = "button";
      spectateBtn.className = "screen-spectate-btn hidden";
      spectateBtn.dataset.spectateBtn = member.id;
      spectateBtn.title = "Наблюдать за игрой";
      spectateBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z"/><circle cx="12" cy="12" r="3"/></svg><span data-spectate-label></span>';
      spectateBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const latestUser = findUserById(member.id) || member;
        if (latestUser.active_game?.game_id) {
          gamesCtrl.startSpectating(latestUser.active_game.game_id);
        }
      });
      nameLine.appendChild(spectateBtn);

      const meta = document.createElement("div");
      meta.className = "screen-user-meta";
      meta.dataset.peerMeta = member.id;
      if (isSelf) {
        meta.textContent = rtc.listenOnly ? "ТОЛЬКО ПРОСЛУШИВАНИЕ" : "В ЭФИРЕ";
        meta.classList.add("is-ok");
      } else {
        applyPeerMetaText(meta, state.peerStates.get(member.id) || "connecting");
      }

      info.append(nameLine, meta);

      // Right live segmented VU meter
      const vu = document.createElement("div");
      vu.className = "vu-meter";
      vu.dataset.vuMeter = member.id;
      for (let s = 0; s < VU_SEGMENTS; s++) {
        const seg = document.createElement("span");
        seg.className = `vu-seg ${s >= VU_SEGMENTS - 2 ? "is-peak" : s >= VU_SEGMENTS - 5 ? "is-high" : ""}`;
        vu.appendChild(seg);
      }

      row.append(leftBtn, info, vu);
      el.radioUsersList.appendChild(row);
    }

    const watchBtn = row.querySelector(`[data-watch-btn="${member.id}"]`);
    if (watchBtn) {
      watchBtn.classList.toggle("hidden", !member.screen_sharing);
    }

    const spectateBtn = row.querySelector(`[data-spectate-btn="${member.id}"]`);
    if (spectateBtn) {
      const ag = member.active_game;
      const canSpectate =
        Boolean(ag && ag.game_id) &&
        !isSelf &&
        !(Array.isArray(ag.players) && state.self && ag.players.includes(state.self.id));
      spectateBtn.classList.toggle("hidden", !canSpectate);
      if (canSpectate) {
        const lbl = spectateBtn.querySelector("[data-spectate-label]");
        if (lbl) lbl.textContent = ag.label || "Игра";
        spectateBtn.title = `Наблюдать: ${ag.label || "Игра"} (${member.name})`;
      }
    }

    const isSpeaking =
      member.speaking || (!member.muted && state.remoteSpeakingLocal.has(member.id));
    updateRowSpeakingClass(member.id, member.muted, isSpeaking);
  }
}

function applyPeerMetaText(node, connState) {
  node.classList.remove("is-ok");
  if (connState === "connected") {
    node.textContent = "СИГНАЛ P2P";
    node.classList.add("is-ok");
  } else if (connState === "relay") {
    node.textContent = "РЕТРАНСЛЯТОР";
    node.classList.add("is-ok");
  } else {
    node.textContent = "НАСТРОЙКА...";
  }
}

function updatePeerMetaLabel(peerId, connState) {
  const node = el.radioUsersList.querySelector(`[data-peer-meta="${peerId}"]`);
  if (node) applyPeerMetaText(node, connState);
}

function updateScreenSubStatus() {
  if (!state.currentChannelId) {
    el.screenSubStatus.textContent = "НЕТ СИГНАЛА";
    return;
  }
  if (rtc.listenOnly) {
    el.screenSubStatus.textContent = "ПРОСЛУШИВАНИЕ";
    return;
  }
  const vals = Array.from(state.peerStates.values());
  if (vals.includes("relay")) {
    el.screenSubStatus.textContent = "ЭФИР · РЕТРАНСЛЯТОР";
  } else if (vals.includes("connected")) {
    el.screenSubStatus.textContent = "ЭФИР · P2P";
  } else {
    el.screenSubStatus.textContent = "В ЭФИРЕ";
  }
}

function updateRowSpeakingClass(userId, muted, speaking) {
  const row = el.radioUsersList.querySelector(`[data-radio-user="${userId}"]`);
  if (row) {
    row.classList.toggle("is-speaking", Boolean(speaking) && !muted);
  }
  const mutedTag = el.radioUsersList.querySelector(`[data-muted-tag="${userId}"]`);
  if (mutedTag) {
    mutedTag.classList.toggle("hidden", !muted);
  }
  if (state.self && userId === state.self.id) {
    const selfBtn = el.radioUsersList.querySelector(`[data-vol-btn="${userId}"]`);
    if (selfBtn) selfBtn.classList.toggle("is-muted", Boolean(muted));
  }
}

function updateVuMeter(userId, levelPercent) {
  const vu = el.radioUsersList.querySelector(`[data-vu-meter="${userId}"]`);
  if (!vu) return;
  const litCount =
    levelPercent <= 3 ? 0 : Math.min(VU_SEGMENTS, Math.ceil((levelPercent / 100) * VU_SEGMENTS));
  const segs = vu.children;
  for (let i = 0; i < segs.length; i++) {
    segs[i].classList.toggle("is-lit", i < litCount);
  }
}

function dispatchBinaryPacket(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (!bytes.length) return;
  if (bytes[0] === 0x01) {
    rtc.handleRelayAudio(arrayBuffer);
  } else if (bytes[0] === 0x02) {
    screenMgr.handleBinaryChunk(arrayBuffer);
  }
}

// ---------- Retro Wooden TV Window & Screen Sharing ----------
function renderScreenButton() {
  const onAir = Boolean(state.currentChannelId);
  el.btnRadioScreen.disabled = !onAir;
  const sharing = screenMgr.isSharing;
  el.btnRadioScreen.classList.toggle("is-streaming", sharing);
  el.screenKeyLed.className = `key-led ${sharing ? "key-led-amber" : onAir ? "key-led-green" : "key-led-off"}`;
  el.screenKeyLabel.textContent = sharing ? "СТОП ТВ" : "ЭКРАН";
}

function openSelfPreviewTV(meta, localStream) {
  screenMgr.stopWatching(true);
  state.tvTargetId = state.self?.id || "self";
  state.tvIsSelfPreview = true;

  el.tvTitle.textContent = "ВАШ ЭКРАН (ПРЕДПРОСМОТР)";
  el.tvQualityPill.textContent = meta?.label || "720p · 60 FPS";
  el.tvVolumeWrap.classList.add("hidden");
  el.btnTvStopShare.classList.remove("hidden");
  el.tvStatusOverlay.classList.add("hidden");

  el.tvVideo.muted = true;
  el.tvVideo.removeAttribute("src");
  el.tvVideo.srcObject = localStream;
  el.tvVideo.play().catch(() => {});

  el.tvWindow.classList.remove("hidden");
}

function openRemoteTV(user) {
  state.tvTargetId = user.id;
  state.tvIsSelfPreview = false;

  el.tvTitle.textContent = `ЭКРАН: ${user.name.toUpperCase()}`;
  el.tvQualityPill.textContent = user.screen_meta?.label || "ТВ-ЭФИР";
  el.tvVolumeWrap.classList.remove("hidden");
  el.btnTvStopShare.classList.add("hidden");

  el.tvVideo.muted = state.tvMuted;
  el.tvVideo.volume = Number(el.tvVolumeSlider.value) / 100;
  el.tvWindow.classList.remove("hidden");

  screenMgr.watchSharer(user.id, user.screen_meta, el.tvVideo);
  rtc.playTone("knob");
}

function closeTVWindow(notifyServer = true) {
  if (document.fullscreenElement === el.tvScreenFrame) {
    document.exitFullscreen().catch(() => {});
  }
  if (!state.tvIsSelfPreview && state.tvTargetId) {
    screenMgr.stopWatching(notifyServer);
  }
  el.tvVideo.srcObject = null;
  el.tvWindow.classList.add("hidden");
  state.tvTargetId = null;
  state.tvIsSelfPreview = false;
}

// ---------- Per-User Volume Popover ----------
function openVolumePopover(peerId, peerName, anchorBtn) {
  if (state.volPopoverPeerId === peerId && !el.volPopover.classList.contains("hidden")) {
    closeVolumePopover();
    return;
  }
  state.volPopoverPeerId = peerId;
  state.volPopoverPeerName = peerName;

  const vol = rtc.getSavedPeerVolume(peerName);
  el.volPopName.textContent = peerName;
  el.volPopSlider.value = String(vol);
  el.volPopValue.textContent = `${vol}%`;

  el.volPopover.classList.remove("hidden");

  // Position neatly beside the clicked button, clamped to viewport
  const rect = anchorBtn.getBoundingClientRect();
  const popW = el.volPopover.offsetWidth || 230;
  const popH = el.volPopover.offsetHeight || 110;
  let left = rect.right + 10;
  if (left + popW > window.innerWidth - 12) {
    left = Math.max(12, rect.left - popW - 10);
  }
  let top = rect.top - 14;
  if (top + popH > window.innerHeight - 12) {
    top = window.innerHeight - popH - 12;
  }
  top = Math.max(54, top);

  el.volPopover.style.left = `${left}px`;
  el.volPopover.style.top = `${top}px`;
}

function closeVolumePopover() {
  state.volPopoverPeerId = null;
  state.volPopoverPeerName = "";
  el.volPopover.classList.add("hidden");
}

function applyPopoverVolume(val) {
  const clamped = Math.max(0, Math.min(200, Math.round(Number(val) || 0)));
  el.volPopSlider.value = String(clamped);
  el.volPopValue.textContent = `${clamped}%`;
  if (state.volPopoverPeerId) {
    rtc.setPeerVolume(state.volPopoverPeerId, state.volPopoverPeerName, clamped);
  }
}

// ---------- Spiral-Bound Ruled Paginated Notebook ----------
function renderNotebookSpiral() {
  const h = el.notebookSpiral.clientHeight || 540;
  const ringCount = Math.max(10, Math.floor(h / 26));
  el.notebookSpiral.innerHTML = "";
  for (let i = 0; i < ringCount; i++) {
    const ring = document.createElement("span");
    ring.className = "spiral-ring";
    el.notebookSpiral.appendChild(ring);
  }
}

function measureTextWidth(text, font) {
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

function wrapIntoLines(text, firstLineMaxW, contLineMaxW, font) {
  const lines = [];
  const paragraphs = String(text || "").split(/\r?\n/);

  paragraphs.forEach((para, pIdx) => {
    let maxW = pIdx === 0 && lines.length === 0 ? firstLineMaxW : contLineMaxW;
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      return;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWidth(candidate, font) <= maxW) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          maxW = contLineMaxW;
          current = "";
        }
        // Handle extra-long unbroken words cleanly
        if (measureTextWidth(word, font) <= maxW) {
          current = word;
        } else {
          let chunk = "";
          for (const ch of word) {
            if (measureTextWidth(chunk + ch, font) <= maxW) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              maxW = contLineMaxW;
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  });

  return lines.length ? lines : [""];
}

function appendLinkedText(container, text) {
  const urlRegex = /(https?:\/\/[^\s<>"']+)/gi;
  let lastIndex = 0;
  let match;
  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    let rawUrl = match[0];
    let trailing = "";
    while (/[.,!?;:)\]]$/.test(rawUrl)) {
      trailing = rawUrl.slice(-1) + trailing;
      rawUrl = rawUrl.slice(0, -1);
    }
    const a = document.createElement("a");
    a.className = "nb-link";
    a.href = rawUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = rawUrl;
    container.appendChild(a);
    if (trailing) {
      container.appendChild(document.createTextNode(trailing));
    }
    lastIndex = urlRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function openImageLightbox(url) {
  el.lightboxImg.src = url;
  el.imageLightbox.classList.remove("hidden");
}

function closeImageLightbox() {
  el.imageLightbox.classList.add("hidden");
  el.lightboxImg.removeAttribute("src");
}

async function prepareImageBlob(file) {
  // Keep GIFs untouched so animations stay intact
  if (file.type === "image/gif" || file.size <= 550_000) {
    return { blob: file, mime: file.type || "image/png" };
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxDim = 1280;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve({ blob, mime: "image/jpeg" });
          else resolve({ blob: file, mime: file.type || "image/png" });
        },
        "image/jpeg",
        0.84
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve({ blob: file, mime: file.type || "image/png" });
    };
    img.src = objUrl;
  });
}

async function uploadAndSendImage(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Выберите картинку (PNG, JPG, WEBP или GIF).", "error");
    return;
  }
  el.btnChatImage.disabled = true;
  try {
    const { blob, mime } = await prepareImageBlob(file);
    if (blob.size > 4 * 1024 * 1024) {
      showToast("Картинка слишком большая (макс. 4 МБ).", "error");
      return;
    }
    const res = await fetch("/api/upload-image", {
      method: "POST",
      headers: {
        "Content-Type": mime,
        "X-Invite-Code": state.credentials.code || "",
      },
      body: blob,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "Не удалось загрузить картинку.", "error");
      return;
    }
    const caption = el.chatInput.value.trim();
    el.chatInput.value = "";
    sendWS({ type: "chat_message", text: caption, image_url: data.url });
  } catch {
    showToast("Ошибка загрузки картинки.", "error");
  } finally {
    el.btnChatImage.disabled = false;
  }
}

function rebuildNotebookPages(jumpToLast = false, playFlipSound = false) {
  const areaHeight = el.notebookPageArea.clientHeight;
  const areaWidth = el.notebookPageArea.clientWidth;
  if (!areaHeight || !areaWidth) return;

  const linesPerPage = Math.max(6, Math.floor(areaHeight / NOTEBOOK_LINE_HEIGHT));
  const usableWidth = Math.max(140, areaWidth - 10);

  const regularFont = '14.5px Georgia, "Times New Roman", serif';
  const boldFont = '700 14.5px Georgia, "Times New Roman", serif';
  const timeFont = '11px Consolas, monospace';
  const sysFont = 'italic 12.5px Georgia, "Times New Roman", serif';

  const allVisualItems = [];

  for (const msg of state.messages) {
    if (msg.system) {
      const fullSys = `${msg.text} · ${formatTime(msg.timestamp_ms)}`;
      const wrapped = wrapIntoLines(fullSys, usableWidth, usableWidth, sysFont);
      for (const lineText of wrapped) {
        allVisualItems.push({ kind: "system", text: lineText, span: 1 });
      }
      continue;
    }

    const timeStr = formatTime(msg.timestamp_ms);
    const authorLabel = `${msg.user_name}:`;
    const prefixW =
      measureTextWidth(timeStr, timeFont) + 6 + measureTextWidth(authorLabel, boldFont) + 6;
    const firstAvail = Math.max(60, usableWidth - prefixW);

    if (msg.text) {
      const wrapped = wrapIntoLines(msg.text, firstAvail, usableWidth, regularFont);
      wrapped.forEach((lineText, idx) => {
        if (idx === 0) {
          allVisualItems.push({
            kind: "user-first",
            time: timeStr,
            author: authorLabel,
            color: msg.user_color || "#5c4230",
            text: lineText,
            span: 1,
          });
        } else {
          allVisualItems.push({
            kind: "user-cont",
            text: lineText,
            span: 1,
          });
        }
      });
    } else if (msg.image_url) {
      allVisualItems.push({
        kind: "user-first",
        time: timeStr,
        author: authorLabel,
        color: msg.user_color || "#5c4230",
        text: "",
        span: 1,
      });
    }

    if (msg.image_url) {
      allVisualItems.push({
        kind: "image",
        imageUrl: msg.image_url,
        span: Math.min(4, linesPerPage),
      });
    }
  }

  // Split into pages respecting each item's line span (1 for text, 4 for images)
  const pages = [];
  if (allVisualItems.length === 0) {
    pages.push([]);
  } else {
    let curPage = [];
    let usedLines = 0;
    for (const item of allVisualItems) {
      const span = item.span || 1;
      if (curPage.length > 0 && usedLines + span > linesPerPage) {
        pages.push(curPage);
        curPage = [];
        usedLines = 0;
      }
      curPage.push(item);
      usedLines += span;
    }
    if (curPage.length > 0) pages.push(curPage);
  }

  state.pages = pages;
  if (jumpToLast) {
    state.currentPage = pages.length - 1;
    state.hasUnreadLaterPage = false;
  } else {
    state.currentPage = Math.min(state.currentPage, pages.length - 1);
  }

  renderCurrentNotebookPage(playFlipSound ? "next" : null);
}

function renderCurrentNotebookPage(flipDirection = null) {
  const total = state.pages.length;
  const pageLines = state.pages[state.currentPage] || [];

  el.notebookLines.innerHTML = "";

  if (pageLines.length === 0 && total === 1) {
    const hint = document.createElement("div");
    hint.className = "nb-line nb-placeholder";
    hint.textContent = "Блокнот чист. Напишите первую заметку друзьям...";
    el.notebookLines.appendChild(hint);
  } else {
    for (const item of pageLines) {
      if (item.kind === "image") {
        const block = document.createElement("div");
        block.className = "nb-image-block";
        const img = document.createElement("img");
        img.className = "nb-image-thumb";
        img.src = item.imageUrl;
        img.alt = "Картинка";
        img.loading = "lazy";
        img.addEventListener("click", () => openImageLightbox(item.imageUrl));
        block.appendChild(img);
        el.notebookLines.appendChild(block);
        continue;
      }

      const row = document.createElement("div");
      row.className = "nb-line";

      if (item.kind === "system") {
        const span = document.createElement("span");
        span.className = "nb-system";
        span.textContent = item.text;
        row.appendChild(span);
      } else if (item.kind === "user-first") {
        const timeEl = document.createElement("span");
        timeEl.className = "nb-time";
        timeEl.textContent = item.time;

        const authorEl = document.createElement("span");
        authorEl.className = "nb-author";
        authorEl.style.color = item.color;
        authorEl.textContent = item.author;

        const textEl = document.createElement("span");
        textEl.className = "nb-text";
        appendLinkedText(textEl, item.text);

        row.append(timeEl, authorEl, textEl);
      } else {
        const textEl = document.createElement("span");
        textEl.className = "nb-text";
        appendLinkedText(textEl, item.text);
        row.appendChild(textEl);
      }

      el.notebookLines.appendChild(row);
    }
  }

  el.notebookPageNum.textContent = `Стр. ${state.currentPage + 1} / ${total}`;
  updateNotebookCorners();

  if (flipDirection) {
    el.notebookSheet.classList.remove("is-flip-next", "is-flip-prev");
    void el.notebookSheet.offsetWidth;
    el.notebookSheet.classList.add(flipDirection === "next" ? "is-flip-next" : "is-flip-prev");
    rtc.playTone("page");
  }
}

function updateNotebookCorners() {
  const hasPrev = state.currentPage > 0;
  const hasNext = state.currentPage < state.pages.length - 1;
  el.btnPagePrev.classList.toggle("hidden", !hasPrev);
  el.btnPageNext.classList.toggle("hidden", !hasNext);
  el.unreadPageDot.classList.toggle("hidden", !(hasNext && state.hasUnreadLaterPage));
}

function goToPage(delta) {
  const next = state.currentPage + delta;
  if (next < 0 || next >= state.pages.length) return;
  state.currentPage = next;
  if (state.currentPage === state.pages.length - 1) {
    state.hasUnreadLaterPage = false;
  }
  renderCurrentNotebookPage(delta > 0 ? "next" : "prev");
}

// ---------- Audio Settings Modal ----------
function openModal(modalEl) {
  modalEl.classList.remove("hidden");
}

function closeModal(modalEl) {
  modalEl.classList.add("hidden");
  if (modalEl === el.modalAudio) {
    rtc.stopMicTest();
    el.btnTestMic.textContent = "Проверить микрофон";
    el.micMeterStatus.textContent = "Нажмите «Проверить» или выйдите на частоту";
  }
}

async function populateAudioDevices() {
  const { inputs, outputs } = await rtc.getDevices();

  el.selectMic.innerHTML = "";
  const defaultIn = document.createElement("option");
  defaultIn.value = "default";
  defaultIn.textContent = "По умолчанию (системный микрофон)";
  el.selectMic.appendChild(defaultIn);

  inputs.forEach((dev, idx) => {
    if (!dev.deviceId || dev.deviceId === "default") return;
    const opt = document.createElement("option");
    opt.value = dev.deviceId;
    opt.textContent = dev.label || `Микрофон ${idx + 1}`;
    el.selectMic.appendChild(opt);
  });
  el.selectMic.value = rtc.inputDeviceId;
  if (el.selectMic.selectedIndex === -1) el.selectMic.value = "default";

  el.selectOutput.innerHTML = "";
  const defaultOut = document.createElement("option");
  defaultOut.value = "default";
  defaultOut.textContent = "По умолчанию (системный вывод)";
  el.selectOutput.appendChild(defaultOut);

  outputs.forEach((dev, idx) => {
    if (!dev.deviceId || dev.deviceId === "default") return;
    const opt = document.createElement("option");
    opt.value = dev.deviceId;
    opt.textContent = dev.label || `Устройство вывода ${idx + 1}`;
    el.selectOutput.appendChild(opt);
  });
  el.selectOutput.value = rtc.outputDeviceId;
  if (el.selectOutput.selectedIndex === -1) el.selectOutput.value = "default";

  const canSink = rtc.supportsSinkId();
  el.selectOutput.disabled = !canSink;
  el.outputDeviceNote.classList.toggle("hidden", canSink);
}

async function openAudioSettings() {
  closeVolumePopover();
  syncVolumeSettingsUI();
  await populateAudioDevices();
  if (rtc.inCall) {
    el.micMeterStatus.textContent = rtc.muted
      ? "Микрофон выключен (нажмите M)"
      : "Активен на частоте";
  }
  openModal(el.modalAudio);
}

// ---------- Event Listeners ----------
el.loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  attemptLogin(el.loginName.value.trim(), el.loginCode.value.trim(), false);
});

el.btnRadioMute.addEventListener("click", toggleMute);
el.btnRadioScreen.addEventListener("click", () => {
  if (!state.currentChannelId) return;
  if (screenMgr.isSharing) {
    screenMgr.stopSharing(true);
    showToast("Демонстрация экрана остановлена.", "info");
    return;
  }
  closeVolumePopover();
  openModal(el.modalScreen);
});

el.btnConfirmScreen.addEventListener("click", async () => {
  const checked = document.querySelector('input[name="screen-preset"]:checked');
  const presetKey = checked ? checked.value : "720p60";
  const wantAudio = el.toggleScreenAudio.checked;
  closeModal(el.modalScreen);
  await screenMgr.startSharing(presetKey, wantAudio);
});

el.btnTvClose.addEventListener("click", () => closeTVWindow(true));
el.btnTvStopShare.addEventListener("click", () => {
  screenMgr.stopSharing(true);
  closeTVWindow(false);
  showToast("Демонстрация экрана остановлена.", "info");
});

el.btnTvFullscreen.addEventListener("click", () => {
  if (document.fullscreenElement === el.tvScreenFrame) {
    document.exitFullscreen().catch(() => {});
  } else {
    el.tvScreenFrame.requestFullscreen?.().catch(() => {});
  }
});

el.tvVideo.addEventListener("dblclick", () => {
  el.btnTvFullscreen.click();
});

el.tvVolumeSlider.addEventListener("input", () => {
  const v = Number(el.tvVolumeSlider.value) / 100;
  el.tvVideo.volume = v;
  state.tvMuted = v === 0;
  el.tvVideo.muted = state.tvMuted;
});

el.btnTvMute.addEventListener("click", () => {
  state.tvMuted = !state.tvMuted;
  el.tvVideo.muted = state.tvMuted;
  el.btnTvMute.style.opacity = state.tvMuted ? "0.5" : "1";
});

// Make the retro TV draggable by its wooden top bezel
(() => {
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  el.tvDragHeader.addEventListener("mousedown", (e) => {
    if (e.target.closest("button, input")) return;
    dragging = true;
    const rect = el.tvWindow.getBoundingClientRect();
    el.tvWindow.style.transform = "none";
    el.tvWindow.style.left = `${rect.left}px`;
    el.tvWindow.style.top = `${rect.top}px`;
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const left = Math.max(8, Math.min(window.innerWidth - 120, e.clientX - offsetX));
    const top = Math.max(48, Math.min(window.innerHeight - 80, e.clientY - offsetY));
    el.tvWindow.style.left = `${left}px`;
    el.tvWindow.style.top = `${top}px`;
  });

  document.addEventListener("mouseup", () => {
    dragging = false;
  });
})();

el.btnRadioLeave.addEventListener("click", leaveChannel);
el.btnRadioAudio.addEventListener("click", openAudioSettings);
el.btnSettingsTop.addEventListener("click", openAudioSettings);
el.btnLogout.addEventListener("click", logout);
el.btnLantern?.addEventListener("click", () => {
  const currentlyLit = !document.body.classList.contains("theme-dark");
  applyLanternTheme(!currentlyLit, true);
});

el.btnInvite.addEventListener("click", async () => {
  const url = new URL(window.location.href);
  if (state.credentials.code) url.searchParams.set("code", state.credentials.code);
  try {
    await navigator.clipboard.writeText(url.toString());
    showToast("Ссылка-приглашение скопирована!", "success");
  } catch {
    showToast(`Код доступа: ${state.credentials.code || "не требуется"}`, "info");
  }
});

// TUNING rotary knob (click or mouse wheel cycles frequencies)
el.knobTuning.addEventListener("click", () => stepFrequency(1));
el.knobTuning.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    stepFrequency(e.deltaY > 0 ? 1 : -1);
  },
  { passive: false }
);

// VOLUME rotary knob (click cycles presets, wheel adjusts master volume smoothly)
el.knobVolume.addEventListener("click", () => {
  const steps = [0, 50, 100, 125, 150];
  const next = steps.find((v) => v > rtc.masterVolume) ?? steps[0];
  rtc.setMasterVolume(next);
  renderMasterVolumeKnob();
  rtc.playTone("knob");
});

el.knobVolume.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 10 : -10;
    rtc.setMasterVolume(rtc.masterVolume + delta);
    renderMasterVolumeKnob();
  },
  { passive: false }
);

// Notebook page turning via dog-eared top corners
el.btnPagePrev.addEventListener("click", () => goToPage(-1));
el.btnPageNext.addEventListener("click", () => goToPage(1));

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  sendWS({ type: "chat_message", text });
  el.chatInput.value = "";
});

el.btnChatImage.addEventListener("click", () => el.chatImageInput.click());

const sketchPad = new NotebookSketchPad({
  playSound: (kind) => rtc.playTone(kind),
  onSubmitBlob: async (blob) => {
    await uploadAndSendImage(blob);
  },
});

const btnNotebookSketch = document.getElementById("btn-notebook-sketch");
btnNotebookSketch?.addEventListener("click", () => sketchPad.open());
el.chatImageInput.addEventListener("change", () => {
  const file = el.chatImageInput.files?.[0];
  el.chatImageInput.value = "";
  if (file) uploadAndSendImage(file);
});

el.chatInput.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        uploadAndSendImage(file);
        return;
      }
    }
  }
});

el.btnLightboxClose.addEventListener("click", closeImageLightbox);
el.imageLightbox.addEventListener("click", (e) => {
  if (e.target === el.imageLightbox) closeImageLightbox();
});

// Per-user volume popover events
el.volPopSlider.addEventListener("input", () => applyPopoverVolume(el.volPopSlider.value));
el.volPopMute.addEventListener("click", () => applyPopoverVolume(0));
el.volPopReset.addEventListener("click", () => applyPopoverVolume(100));
el.volPopClose.addEventListener("click", closeVolumePopover);

document.addEventListener("click", (e) => {
  if (el.volPopover.classList.contains("hidden")) return;
  if (el.volPopover.contains(e.target)) return;
  if (e.target.closest("[data-vol-btn]")) return;
  closeVolumePopover();
});

// Audio settings events
el.selectMic.addEventListener("change", async () => {
  try {
    await rtc.switchInputDevice(el.selectMic.value);
    showToast("Микрофон переключён.", "success");
  } catch {
    showToast("Не удалось переключить микрофон.", "error");
  }
});

el.selectOutput.addEventListener("change", async () => {
  await rtc.switchOutputDevice(el.selectOutput.value);
  showToast("Устройство вывода обновлено.", "success");
});

el.btnTestMic.addEventListener("click", async () => {
  if (rtc.micTestActive) {
    rtc.stopMicTest();
    el.btnTestMic.textContent = "Проверить микрофон";
    el.micMeterStatus.textContent = "Проверка остановлена";
    return;
  }
  try {
    await rtc.startMicTest();
    await populateAudioDevices();
    el.btnTestMic.textContent = "Остановить проверку";
    el.micMeterStatus.textContent = "Говорите в микрофон...";
  } catch (err) {
    showToast(err.message || "Нет доступа к микрофону.", "error");
  }
});

el.toggleNoise.addEventListener("change", () => {
  rtc.setAudioProcessing({ noiseSuppression: el.toggleNoise.checked }).catch(() => {});
});

el.toggleEcho.addEventListener("change", () => {
  rtc.setAudioProcessing({ echoCancellation: el.toggleEcho.checked }).catch(() => {});
});

el.toggleSounds.addEventListener("change", () => {
  rtc.setUiSoundsEnabled(el.toggleSounds.checked);
});

el.sliderSettingMaster.addEventListener("input", () => {
  rtc.setMasterVolume(el.sliderSettingMaster.value);
  renderMasterVolumeKnob();
});

el.sliderSettingSfxRadio.addEventListener("input", () => {
  const v = rtc.setSfxVolume("radio", el.sliderSettingSfxRadio.value);
  el.valSettingSfxRadio.textContent = `${v}%`;
});
el.sliderSettingSfxRadio.addEventListener("change", () => rtc.playTone("tune"));

el.sliderSettingSfxPage.addEventListener("input", () => {
  const v = rtc.setSfxVolume("page", el.sliderSettingSfxPage.value);
  el.valSettingSfxPage.textContent = `${v}%`;
});
el.sliderSettingSfxPage.addEventListener("change", () => rtc.playTone("page"));

el.sliderSettingSfxNotify.addEventListener("input", () => {
  const v = rtc.setSfxVolume("notify", el.sliderSettingSfxNotify.value);
  el.valSettingSfxNotify.textContent = `${v}%`;
});
el.sliderSettingSfxNotify.addEventListener("change", () => rtc.playTone("peer_join"));

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = document.getElementById(btn.dataset.closeModal);
    if (target) closeModal(target);
  });
});

el.modalAudio.addEventListener("click", (e) => {
  if (e.target === el.modalAudio) closeModal(el.modalAudio);
});

el.modalScreen.addEventListener("click", (e) => {
  if (e.target === el.modalScreen) closeModal(el.modalScreen);
});

// Mobile notebook drawer
el.btnMobileNotebook.addEventListener("click", () => {
  el.notebookPanel.classList.toggle("is-open");
  requestAnimationFrame(() => {
    renderNotebookSpiral();
    rebuildNotebookPages(false, false);
  });
});

el.btnCloseNotebookMobile.addEventListener("click", () => {
  el.notebookPanel.classList.remove("is-open");
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeImageLightbox();
    closeModal(el.modalAudio);
    closeModal(el.modalScreen);
    closeVolumePopover();
    el.notebookPanel.classList.remove("is-open");
    return;
  }

  const tag = (e.target?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (!el.loginScreen.classList.contains("hidden")) return;

  if (e.code === "KeyM" && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    toggleMute();
  }
});

let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!el.appShell.classList.contains("hidden")) {
      renderNotebookSpiral();
      rebuildNotebookPages(false, false);
    }
  }, 120);
});

if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener("devicechange", () => {
    if (!el.modalAudio.classList.contains("hidden")) {
      populateAudioDevices();
    }
  });
}

initApp();
