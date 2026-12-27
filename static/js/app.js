import { VoiceRTCManager } from "/static/js/rtc.js";

const SESSION_KEYS = {
  name: "vh_user_name",
  code: "vh_invite_code",
};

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
  peerStates: new Map(), // peerId -> 'connecting' | 'connected' | 'failed'
  remoteSpeakingLocal: new Set(),
};

// DOM elements
const el = {
  loginScreen: document.getElementById("login-screen"),
  loginForm: document.getElementById("login-form"),
  loginName: document.getElementById("login-name"),
  loginCode: document.getElementById("login-code"),
  loginCodeWrapper: document.getElementById("login-code-wrapper"),
  loginError: document.getElementById("login-error"),
  loginSubmit: document.getElementById("login-submit"),

  appShell: document.getElementById("app-shell"),
  sidebar: document.getElementById("sidebar"),
  chatPanel: document.getElementById("chat-panel"),
  channelList: document.getElementById("channel-list"),
  onlineList: document.getElementById("online-list"),
  onlineCount: document.getElementById("online-count"),

  voiceStatusPanel: document.getElementById("voice-status-panel"),
  voiceStatusLabel: document.getElementById("voice-status-label"),
  voiceStatusChannel: document.getElementById("voice-status-channel"),
  btnDisconnectBar: document.getElementById("btn-disconnect-bar"),

  selfAvatar: document.getElementById("self-avatar"),
  selfName: document.getElementById("self-name"),
  selfSubstatus: document.getElementById("self-substatus"),
  btnMuteDock: document.getElementById("btn-mute-dock"),
  btnSettingsDock: document.getElementById("btn-settings-dock"),
  btnLogout: document.getElementById("btn-logout"),
  btnInvite: document.getElementById("btn-invite"),
  btnNewChannel: document.getElementById("btn-new-channel"),

  stageTitle: document.getElementById("stage-title"),
  connectionPill: document.getElementById("connection-pill"),
  stageEmpty: document.getElementById("stage-empty"),
  stageActive: document.getElementById("stage-active"),
  participantsGrid: document.getElementById("participants-grid"),
  btnQuickJoin: document.getElementById("btn-quick-join"),
  btnQuickCreate: document.getElementById("btn-quick-create"),
  btnStageMute: document.getElementById("btn-stage-mute"),
  stageMuteLabel: document.getElementById("stage-mute-label"),
  btnStageSettings: document.getElementById("btn-stage-settings"),
  btnStageLeave: document.getElementById("btn-stage-leave"),

  btnMobileMenu: document.getElementById("btn-mobile-menu"),
  btnMobileChat: document.getElementById("btn-mobile-chat"),
  btnCloseChatMobile: document.getElementById("btn-close-chat-mobile"),

  chatMessages: document.getElementById("chat-messages"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),

  modalChannel: document.getElementById("modal-channel"),
  createChannelForm: document.getElementById("create-channel-form"),
  newChannelName: document.getElementById("new-channel-name"),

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

  audioSinkContainer: document.getElementById("audio-sink-container"),
  toastContainer: document.getElementById("toast-container"),
};

// Initialize WebRTC & Audio engine
const rtc = new VoiceRTCManager({
  sinkContainer: el.audioSinkContainer,
  onSignal: (payload) => sendWS(payload),
  onLocalSpeakingChange: (speaking) => {
    if (state.self) {
      state.self.speaking = speaking;
      updateUserVisualStatus(state.self.id, state.self.muted, speaking);
    }
    sendWS({ type: "set_speaking", speaking });
  },
  onRemoteSpeakingChange: (peerId, speaking) => {
    if (speaking) {
      state.remoteSpeakingLocal.add(peerId);
    } else {
      state.remoteSpeakingLocal.delete(peerId);
    }
    const user = findUserById(peerId);
    if (user) {
      updateUserVisualStatus(peerId, user.muted, speaking || user.speaking);
    }
  },
  onMicLevel: (percent) => {
    if (el.micMeterFill) {
      el.micMeterFill.style.width = `${percent}%`;
    }
  },
  onPeerConnectionState: (peerId, connState) => {
    state.peerStates.set(peerId, connState);
    updatePeerConnectionBadge(peerId, connState);
  },
  onToast: (message, kind) => showToast(message, kind),
});

// ---------- Helpers ----------
function initials(name) {
  const parts = (name || "?").trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
}

function formatTime(ms) {
  const d = new Date(ms);
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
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
    // fallback to defaults
  }

  // Prefill nickname & invite code (from URL ?code=... or localStorage)
  const params = new URLSearchParams(window.location.search);
  const urlCode = params.get("code") || "";
  const savedName = localStorage.getItem(SESSION_KEYS.name) || "";
  const savedCode = urlCode || localStorage.getItem(SESSION_KEYS.code) || "";

  el.loginName.value = savedName;
  el.loginCode.value = savedCode;

  // Sync audio setting checkboxes
  el.toggleNoise.checked = rtc.noiseSuppression;
  el.toggleEcho.checked = rtc.echoCancellation;
  el.toggleSounds.checked = rtc.uiSoundsEnabled;

  // Auto-login if both saved and user didn't come via logout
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

    // Strip ?code= from URL bar after successful login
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
  state.ws = ws;

  ws.addEventListener("open", () => {
    setConnectionPill("Подключено", "ok");
    if (state.pingTimer) clearInterval(state.pingTimer);
    state.pingTimer = setInterval(() => sendWS({ type: "ping" }), 25000);
  });

  ws.addEventListener("message", async (event) => {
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
      showToast("Код приглашения недействителен.", "error");
      showLoginScreen();
      return;
    }

    setConnectionPill("Переподключение...", "reconnecting");
    if (state.currentChannelId) {
      rtc.leaveCall();
      state.currentChannelId = null;
      renderVoiceChrome();
      renderStage();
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
      renderSelfDock();
      renderSidebar();
      renderVoiceChrome();
      renderStage();
      renderAllMessages();
      break;
    }

    case "state_sync": {
      state.channels = data.channels || [];
      state.onlineUsers = data.online_users || [];
      if (state.self) {
        const updatedSelf = state.onlineUsers.find((u) => u.id === state.self.id);
        if (updatedSelf) {
          state.self = updatedSelf;
        }
      }
      renderSidebar();
      renderVoiceChrome();
      renderStage();
      break;
    }

    case "channel_joined": {
      state.currentChannelId = data.channel_id;
      state.peerStates.clear();
      state.remoteSpeakingLocal.clear();
      renderSidebar();
      renderVoiceChrome();
      renderStage();
      await rtc.startCall(data.peers || []);
      if (rtc.listenOnly) {
        el.voiceStatusLabel.textContent = "Только прослушивание";
      } else {
        el.voiceStatusLabel.textContent = "Голосовая связь";
      }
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
      rtc.handlePeerLeft(data.user_id);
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
      updateUserVisualStatus(data.user_id, data.muted, isSpeaking);
      break;
    }

    case "chat_message": {
      state.messages.push(data.message);
      if (state.messages.length > 150) state.messages.shift();
      appendMessageNode(data.message, true);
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
function joinChannel(channelId) {
  if (state.currentChannelId === channelId) return;
  rtc.ensureAudioContext();
  sendWS({ type: "join_channel", channel_id: channelId });
  el.sidebar.classList.remove("is-open");
}

function leaveChannel() {
  if (!state.currentChannelId) return;
  rtc.leaveCall();
  state.currentChannelId = null;
  state.peerStates.clear();
  state.remoteSpeakingLocal.clear();
  sendWS({ type: "leave_channel" });
  renderSidebar();
  renderVoiceChrome();
  renderStage();
}

function toggleMute() {
  const nextMuted = !rtc.muted;
  rtc.setMuted(nextMuted);
  if (state.self) {
    state.self.muted = nextMuted;
    if (nextMuted) state.self.speaking = false;
    updateUserVisualStatus(state.self.id, nextMuted, state.self.speaking);
  }
  sendWS({ type: "set_mute", muted: nextMuted });
  renderMuteButtons();
}

function logout() {
  state.intentionalLogout = true;
  if (state.currentChannelId) {
    rtc.leaveCall();
    state.currentChannelId = null;
  }
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  localStorage.removeItem(SESSION_KEYS.name);
  showLoginScreen();
  el.loginName.focus();
}

// ---------- Rendering ----------
function renderSelfDock() {
  if (!state.self) return;
  el.selfAvatar.textContent = initials(state.self.name);
  el.selfAvatar.style.background = state.self.color;
  el.selfAvatar.dataset.userAvatar = state.self.id;
  el.selfName.textContent = state.self.name;
  renderMuteButtons();
}

function renderMuteButtons() {
  const muted = rtc.muted;

  for (const btn of [el.btnMuteDock, el.btnStageMute]) {
    btn.classList.toggle("is-muted", muted);
    btn.querySelector(".icon-mic-on").classList.toggle("hidden", muted);
    btn.querySelector(".icon-mic-off").classList.toggle("hidden", !muted);
  }

  el.stageMuteLabel.textContent = muted ? "Микрофон выкл" : "Микрофон вкл";
  el.selfSubstatus.textContent = muted ? "Микрофон выкл" : "В сети";
}

function renderVoiceChrome() {
  const ch = state.currentChannelId ? findChannelById(state.currentChannelId) : null;
  if (ch) {
    el.voiceStatusPanel.classList.remove("hidden");
    el.voiceStatusChannel.textContent = ch.name;
    el.stageTitle.textContent = ch.name;
    el.stageEmpty.classList.add("hidden");
    el.stageActive.classList.remove("hidden");
  } else {
    el.voiceStatusPanel.classList.add("hidden");
    el.stageTitle.textContent = "Выберите голосовой канал";
    el.stageActive.classList.add("hidden");
    el.stageEmpty.classList.remove("hidden");
  }
}

function renderSidebar() {
  el.channelList.innerHTML = "";

  for (const ch of state.channels) {
    const block = document.createElement("div");
    block.className = "channel-block";

    const row = document.createElement("div");
    row.className = `channel-row ${ch.id === state.currentChannelId ? "is-active" : ""}`;
    row.addEventListener("click", () => joinChannel(ch.id));

    const speakerIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    speakerIcon.setAttribute("viewBox", "0 0 24 24");
    speakerIcon.setAttribute("width", "17");
    speakerIcon.setAttribute("height", "17");
    speakerIcon.setAttribute("fill", "none");
    speakerIcon.setAttribute("stroke", "currentColor");
    speakerIcon.setAttribute("stroke-width", "2");
    speakerIcon.setAttribute("stroke-linecap", "round");
    speakerIcon.setAttribute("stroke-linejoin", "round");
    speakerIcon.innerHTML =
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>';

    const nameSpan = document.createElement("span");
    nameSpan.className = "channel-row-name";
    nameSpan.textContent = ch.name;

    row.append(speakerIcon, nameSpan);

    if (ch.members.length > 0) {
      const count = document.createElement("span");
      count.className = "channel-count";
      count.textContent = String(ch.members.length);
      row.appendChild(count);
    }

    if (!ch.is_default && ch.members.length === 0) {
      const delBtn = document.createElement("button");
      delBtn.className = "channel-delete-btn";
      delBtn.title = "Удалить пустой канал";
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        sendWS({ type: "delete_channel", channel_id: ch.id });
      });
      row.appendChild(delBtn);
    }

    block.appendChild(row);

    if (ch.members.length > 0) {
      const membersWrap = document.createElement("div");
      membersWrap.className = "channel-members";

      for (const member of ch.members) {
        const mRow = document.createElement("div");
        mRow.className = "channel-member";
        mRow.dataset.sidebarUser = member.id;

        const av = document.createElement("div");
        av.className = "avatar avatar-xs";
        av.style.background = member.color;
        av.textContent = initials(member.name);
        av.dataset.userAvatar = member.id;
        const speaking =
          member.speaking || (!member.muted && state.remoteSpeakingLocal.has(member.id));
        if (speaking) av.classList.add("is-speaking");

        const mName = document.createElement("span");
        mName.className = "channel-member-name";
        mName.textContent = member.name;

        const mutedBadge = document.createElement("span");
        mutedBadge.className = `mini-muted-badge ${member.muted ? "" : "hidden"}`;
        mutedBadge.dataset.userMuted = member.id;
        mutedBadge.title = "Микрофон выключен";
        mutedBadge.innerHTML =
          '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="2" x2="22" y1="2" y2="22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/></svg>';

        mRow.append(av, mName, mutedBadge);
        membersWrap.appendChild(mRow);
      }

      block.appendChild(membersWrap);
    }

    el.channelList.appendChild(block);
  }

  // Online users list
  el.onlineCount.textContent = String(state.onlineUsers.length);
  el.onlineList.innerHTML = "";
  for (const user of state.onlineUsers) {
    const row = document.createElement("div");
    row.className = "online-user";

    const dot = document.createElement("span");
    dot.className = "online-dot";

    const nameSpan = document.createElement("span");
    nameSpan.className = "online-user-name";
    nameSpan.textContent =
      state.self && user.id === state.self.id ? `${user.name} (вы)` : user.name;

    row.append(dot, nameSpan);
    el.onlineList.appendChild(row);
  }
}

function renderStage() {
  const ch = state.currentChannelId ? findChannelById(state.currentChannelId) : null;
  if (!ch) {
    el.participantsGrid.innerHTML = "";
    return;
  }

  const memberIds = new Set(ch.members.map((m) => m.id));

  // Remove cards for users who left
  for (const card of Array.from(el.participantsGrid.children)) {
    const uid = card.dataset.cardUser;
    if (!memberIds.has(uid)) {
      card.remove();
    }
  }

  // Add or update cards without destroying active volume sliders
  for (const member of ch.members) {
    let card = el.participantsGrid.querySelector(`[data-card-user="${member.id}"]`);
    const isSelf = state.self && member.id === state.self.id;
    const isSpeaking =
      member.speaking || (!member.muted && state.remoteSpeakingLocal.has(member.id));

    if (!card) {
      card = document.createElement("div");
      card.className = "participant-card";
      card.dataset.cardUser = member.id;

      const badges = document.createElement("div");
      badges.className = "participant-badges";

      const muteChip = document.createElement("div");
      muteChip.className = `status-chip is-muted ${member.muted ? "" : "hidden"}`;
      muteChip.dataset.userMuted = member.id;
      muteChip.title = "Микрофон выключен";
      muteChip.innerHTML =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/></svg>';
      badges.appendChild(muteChip);

      const avatar = document.createElement("div");
      avatar.className = "avatar avatar-lg";
      avatar.style.background = member.color;
      avatar.textContent = initials(member.name);
      avatar.dataset.userAvatar = member.id;

      const nameRow = document.createElement("div");
      nameRow.className = "participant-name-row";

      const nameEl = document.createElement("span");
      nameEl.className = "participant-name";
      nameEl.textContent = member.name;
      nameRow.appendChild(nameEl);

      if (isSelf) {
        const tag = document.createElement("span");
        tag.className = "self-tag";
        tag.textContent = "Вы";
        nameRow.appendChild(tag);
      }

      const stateLabel = document.createElement("div");
      stateLabel.className = "participant-state";
      stateLabel.dataset.peerState = member.id;
      if (isSelf) {
        stateLabel.textContent = rtc.listenOnly ? "Без микрофона" : "В эфире";
        stateLabel.classList.add("is-connected");
      } else {
        applyPeerStateLabel(stateLabel, state.peerStates.get(member.id) || "connecting");
      }

      card.append(badges, avatar, nameRow, stateLabel);

      if (!isSelf) {
        const volWrap = document.createElement("div");
        volWrap.className = "volume-control";
        volWrap.title = "Громкость участника (двойной клик для сброса на 100%)";

        const volIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        volIcon.setAttribute("viewBox", "0 0 24 24");
        volIcon.setAttribute("width", "16");
        volIcon.setAttribute("height", "16");
        volIcon.setAttribute("fill", "none");
        volIcon.setAttribute("stroke", "currentColor");
        volIcon.setAttribute("stroke-width", "2");
        volIcon.setAttribute("stroke-linecap", "round");
        volIcon.innerHTML =
          '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>';

        const savedVol = rtc.getSavedPeerVolume(member.name);
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = "0";
        slider.max = "200";
        slider.step = "5";
        slider.value = String(savedVol);
        slider.className = "volume-slider";
        slider.setAttribute("aria-label", `Громкость ${member.name}`);

        const valLabel = document.createElement("span");
        valLabel.className = "volume-value";
        valLabel.textContent = `${savedVol}%`;

        slider.addEventListener("input", () => {
          const val = Number(slider.value);
          valLabel.textContent = `${val}%`;
          rtc.setPeerVolume(member.id, member.name, val);
        });

        slider.addEventListener("dblclick", () => {
          slider.value = "100";
          valLabel.textContent = "100%";
          rtc.setPeerVolume(member.id, member.name, 100);
        });

        volWrap.append(volIcon, slider, valLabel);
        card.appendChild(volWrap);
      }

      el.participantsGrid.appendChild(card);
    }

    updateUserVisualStatus(member.id, member.muted, isSpeaking);
  }
}

function updateUserVisualStatus(userId, muted, speaking) {
  const showSpeaking = Boolean(speaking) && !muted;

  document.querySelectorAll(`[data-user-avatar="${userId}"]`).forEach((node) => {
    node.classList.toggle("is-speaking", showSpeaking);
  });

  const card = el.participantsGrid.querySelector(`[data-card-user="${userId}"]`);
  if (card) {
    card.classList.toggle("is-speaking", showSpeaking);
  }

  document.querySelectorAll(`[data-user-muted="${userId}"]`).forEach((node) => {
    node.classList.toggle("hidden", !muted);
  });
}

function applyPeerStateLabel(node, connState) {
  node.classList.remove("is-connected", "is-connecting", "is-failed");
  if (connState === "connected") {
    node.textContent = "Голос подключён";
    node.classList.add("is-connected");
  } else if (connState === "failed" || connState === "disconnected") {
    node.textContent = "Проблема со связью";
    node.classList.add("is-failed");
  } else {
    node.textContent = "Подключение...";
    node.classList.add("is-connecting");
  }
}

function updatePeerConnectionBadge(peerId, connState) {
  const node = el.participantsGrid.querySelector(`[data-peer-state="${peerId}"]`);
  if (node) {
    applyPeerStateLabel(node, connState);
  }
}

// ---------- Text Chat ----------
function renderAllMessages() {
  el.chatMessages.innerHTML = "";
  if (state.messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    empty.textContent = "Здесь пока тихо. Напишите первое сообщение друзьям!";
    el.chatMessages.appendChild(empty);
    return;
  }
  for (const msg of state.messages) {
    appendMessageNode(msg, false);
  }
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function appendMessageNode(msg, shouldAutoScroll) {
  const empty = el.chatMessages.querySelector(".chat-empty");
  if (empty) empty.remove();

  const nearBottom =
    el.chatMessages.scrollHeight - el.chatMessages.scrollTop - el.chatMessages.clientHeight < 90;

  if (msg.system) {
    const sys = document.createElement("div");
    sys.className = "chat-system";
    sys.textContent = `${msg.text} · ${formatTime(msg.timestamp_ms)}`;
    el.chatMessages.appendChild(sys);
  } else {
    const row = document.createElement("div");
    row.className = "chat-msg";

    const av = document.createElement("div");
    av.className = "avatar avatar-sm";
    av.style.background = msg.user_color || "#5865F2";
    av.textContent = initials(msg.user_name);

    const body = document.createElement("div");
    body.className = "chat-msg-body";

    const head = document.createElement("div");
    head.className = "chat-msg-head";

    const author = document.createElement("span");
    author.className = "chat-msg-author";
    author.style.color = msg.user_color || "var(--text-primary)";
    author.textContent = msg.user_name;

    const time = document.createElement("span");
    time.className = "chat-msg-time";
    time.textContent = formatTime(msg.timestamp_ms);

    const text = document.createElement("div");
    text.className = "chat-msg-text";
    text.textContent = msg.text;

    head.append(author, time);
    body.append(head, text);
    row.append(av, body);
    el.chatMessages.appendChild(row);
  }

  if (shouldAutoScroll && nearBottom) {
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  }
}

// ---------- Modals & Audio Settings ----------
function openModal(modalEl) {
  modalEl.classList.remove("hidden");
}

function closeModal(modalEl) {
  modalEl.classList.add("hidden");
  if (modalEl === el.modalAudio) {
    rtc.stopMicTest();
    el.btnTestMic.textContent = "Проверить микрофон";
    el.micMeterStatus.textContent = "Подключитесь к каналу или нажмите «Проверить»";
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
  await populateAudioDevices();
  if (rtc.inCall) {
    el.micMeterStatus.textContent = rtc.muted
      ? "Микрофон выключен (нажмите M, чтобы включить)"
      : "Активен в голосовом канале";
  }
  openModal(el.modalAudio);
}

// ---------- Event Listeners ----------
el.loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  attemptLogin(el.loginName.value.trim(), el.loginCode.value.trim(), false);
});

el.btnMuteDock.addEventListener("click", toggleMute);
el.btnStageMute.addEventListener("click", toggleMute);
el.btnDisconnectBar.addEventListener("click", leaveChannel);
el.btnStageLeave.addEventListener("click", leaveChannel);
el.btnSettingsDock.addEventListener("click", openAudioSettings);
el.btnStageSettings.addEventListener("click", openAudioSettings);
el.btnLogout.addEventListener("click", logout);

el.btnInvite.addEventListener("click", async () => {
  const url = new URL(window.location.href);
  if (state.credentials.code) {
    url.searchParams.set("code", state.credentials.code);
  }
  try {
    await navigator.clipboard.writeText(url.toString());
    showToast("Ссылка-приглашение скопирована!", "success");
  } catch {
    showToast(`Код приглашения: ${state.credentials.code || "не требуется"}`, "info");
  }
});

function openCreateChannelModal() {
  el.newChannelName.value = "";
  openModal(el.modalChannel);
  setTimeout(() => el.newChannelName.focus(), 30);
}

el.btnNewChannel.addEventListener("click", openCreateChannelModal);
el.btnQuickCreate.addEventListener("click", openCreateChannelModal);

el.btnQuickJoin.addEventListener("click", () => {
  const first = state.channels[0];
  if (first) joinChannel(first.id);
});

el.createChannelForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = el.newChannelName.value.trim();
  if (!name) return;
  sendWS({ type: "create_channel", name });
  closeModal(el.modalChannel);
});

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  sendWS({ type: "chat_message", text });
  el.chatInput.value = "";
});

// Audio settings controls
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

// Close modals via buttons, backdrop click, or Escape
document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = document.getElementById(btn.dataset.closeModal);
    if (target) closeModal(target);
  });
});

for (const backdrop of [el.modalChannel, el.modalAudio]) {
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal(backdrop);
  });
}

// Mobile drawers
el.btnMobileMenu.addEventListener("click", () => {
  el.sidebar.classList.toggle("is-open");
  el.chatPanel.classList.remove("is-open");
});

el.btnMobileChat.addEventListener("click", () => {
  el.chatPanel.classList.toggle("is-open");
  el.sidebar.classList.remove("is-open");
});

el.btnCloseChatMobile.addEventListener("click", () => {
  el.chatPanel.classList.remove("is-open");
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeModal(el.modalChannel);
    closeModal(el.modalAudio);
    el.sidebar.classList.remove("is-open");
    el.chatPanel.classList.remove("is-open");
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

if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener("devicechange", () => {
    if (!el.modalAudio.classList.contains("hidden")) {
      populateAudioDevices();
    }
  });
}

initApp();
