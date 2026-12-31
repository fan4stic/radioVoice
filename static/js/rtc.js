const STORAGE_KEYS = {
  inputDevice: "vh_input_device",
  outputDevice: "vh_output_device",
  noise: "vh_noise_suppression",
  echo: "vh_echo_cancellation",
  sounds: "vh_ui_sounds",
  peerVolumes: "vh_peer_volumes",
  masterVolume: "vh_master_volume",
  sfxRadioVolume: "vh_sfx_radio_vol",
  sfxPageVolume: "vh_sfx_page_vol",
  sfxNotifyVolume: "vh_sfx_notify_vol",
};

const RELAY_TARGET_RATE = 16000;
const P2P_FALLBACK_TIMEOUT_MS = 4500;
const textDecoder = new TextDecoder();

// Precomputed ITU-T G.711 mu-law decode table (uint8 -> float32 in [-1, 1])
const MULAW_DECODE_TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  MULAW_DECODE_TABLE[i] = (sign ? -sample : sample) / 32768;
}

function encodeMuLawSample(floatSample) {
  let s = Math.max(-1, Math.min(1, floatSample)) * 32767;
  let sign = 0;
  if (s < 0) {
    sign = 0x80;
    s = -s;
  }
  s = Math.min(32635, s | 0) + 0x84;
  let exponent = 7;
  for (let expMask = 0x4000; (s & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {
    // find highest bit
  }
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

export class VoiceRTCManager {
  constructor(options) {
    this.sinkContainer = options.sinkContainer;
    this.onSignal = options.onSignal;
    this.onBinaryAudio = options.onBinaryAudio;
    this.onLocalSpeakingChange = options.onLocalSpeakingChange;
    this.onRemoteSpeakingChange = options.onRemoteSpeakingChange;
    this.onAudioLevels = options.onAudioLevels;
    this.onMicLevel = options.onMicLevel;
    this.onPeerConnectionState = options.onPeerConnectionState;
    this.onToast = options.onToast;

    this.iceServers = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:global.stun.twilio.com:3478" },
    ];

    this.audioCtx = null;
    this.localStream = null;
    this.localSource = null;
    this.localAnalyser = null;
    this.localTimeData = null;

    // WebSocket audio relay capture nodes
    this.relayProcessor = null;
    this.relaySilentGain = null;
    this.relayLastVoiceAt = 0;

    this.inCall = false;
    this.micTestActive = false;
    this.listenOnly = false;
    this.muted = false;
    this.localSpeaking = false;
    this.localLastSpokeAt = 0;

    this.monitorTimer = null;
    this.peers = new Map(); // peerId -> PeerEntry
    this.peerVolumes = {};
    this.masterVolume = 100;
    this.sfxRadioVolume = 35;
    this.sfxPageVolume = 35;
    this.sfxNotifyVolume = 40;

    this.inputDeviceId = "default";
    this.outputDeviceId = "default";
    this.noiseSuppression = true;
    this.echoCancellation = true;
    this.uiSoundsEnabled = true;

    this.loadPreferences();
  }

  loadPreferences() {
    this.inputDeviceId = localStorage.getItem(STORAGE_KEYS.inputDevice) || "default";
    this.outputDeviceId = localStorage.getItem(STORAGE_KEYS.outputDevice) || "default";
    this.noiseSuppression = localStorage.getItem(STORAGE_KEYS.noise) !== "false";
    this.echoCancellation = localStorage.getItem(STORAGE_KEYS.echo) !== "false";
    this.uiSoundsEnabled = localStorage.getItem(STORAGE_KEYS.sounds) !== "false";
    const rawMaster = localStorage.getItem(STORAGE_KEYS.masterVolume);
    const parsedMaster = rawMaster !== null ? Number(rawMaster) : NaN;
    this.masterVolume =
      Number.isFinite(parsedMaster) && parsedMaster >= 0 && parsedMaster <= 150
        ? parsedMaster
        : 100;
    this.sfxRadioVolume = this._readPercentPref(STORAGE_KEYS.sfxRadioVolume, 35, 100);
    this.sfxPageVolume = this._readPercentPref(STORAGE_KEYS.sfxPageVolume, 35, 100);
    this.sfxNotifyVolume = this._readPercentPref(STORAGE_KEYS.sfxNotifyVolume, 40, 100);
    try {
      this.peerVolumes = JSON.parse(localStorage.getItem(STORAGE_KEYS.peerVolumes) || "{}") || {};
    } catch {
      this.peerVolumes = {};
    }
  }

  _readPercentPref(key, fallback, maxVal = 100) {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 && num <= maxVal ? num : fallback;
  }

  setSfxVolume(category, percent) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    if (category === "radio") {
      this.sfxRadioVolume = clamped;
      localStorage.setItem(STORAGE_KEYS.sfxRadioVolume, String(clamped));
    } else if (category === "page") {
      this.sfxPageVolume = clamped;
      localStorage.setItem(STORAGE_KEYS.sfxPageVolume, String(clamped));
    } else if (category === "notify") {
      this.sfxNotifyVolume = clamped;
      localStorage.setItem(STORAGE_KEYS.sfxNotifyVolume, String(clamped));
    }
    return clamped;
  }

  setIceServers(servers) {
    if (Array.isArray(servers) && servers.length > 0) {
      this.iceServers = servers;
    }
  }

  supportsSinkId() {
    return (
      typeof HTMLAudioElement !== "undefined" &&
      typeof HTMLAudioElement.prototype.setSinkId === "function"
    );
  }

  ensureAudioContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  async getDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return { inputs: [], outputs: [] };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      inputs: devices.filter((d) => d.kind === "audioinput"),
      outputs: devices.filter((d) => d.kind === "audiooutput"),
    };
  }

  getSavedPeerVolume(peerName) {
    const key = (peerName || "").toLowerCase();
    const saved = this.peerVolumes[key];
    return typeof saved === "number" ? Math.max(0, Math.min(200, saved)) : 100;
  }

  setPeerVolume(peerId, peerName, percent) {
    const clamped = Math.max(0, Math.min(200, Math.round(Number(percent) || 0)));
    if (peerName) {
      this.peerVolumes[peerName.toLowerCase()] = clamped;
      try {
        localStorage.setItem(STORAGE_KEYS.peerVolumes, JSON.stringify(this.peerVolumes));
      } catch {
        // ignore storage quota
      }
    }
    const entry = this.peers.get(peerId);
    if (entry) {
      entry.volume = clamped;
      this._applyPeerGain(entry);
    }
  }

  setMasterVolume(percent) {
    const clamped = Math.max(0, Math.min(150, Math.round(Number(percent) || 0)));
    this.masterVolume = clamped;
    try {
      localStorage.setItem(STORAGE_KEYS.masterVolume, String(clamped));
    } catch {
      // ignore
    }
    for (const entry of this.peers.values()) {
      this._applyPeerGain(entry);
    }
    return clamped;
  }

  _applyPeerGain(entry) {
    if (entry.gainNode && this.audioCtx) {
      const effective = (entry.volume / 100) * (this.masterVolume / 100);
      entry.gainNode.gain.setTargetAtTime(effective, this.audioCtx.currentTime, 0.015);
    }
  }

  async acquireMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        "Браузер заблокировал доступ к микрофону. Откройте сайт по HTTPS или через localhost."
      );
    }

    const baseAudio = {
      echoCancellation: this.echoCancellation,
      noiseSuppression: this.noiseSuppression,
      autoGainControl: true,
    };

    const constraints =
      this.inputDeviceId && this.inputDeviceId !== "default"
        ? { audio: { ...baseAudio, deviceId: { exact: this.inputDeviceId } }, video: false }
        : { audio: baseAudio, video: false };

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      if (
        this.inputDeviceId !== "default" &&
        (err.name === "OverconstrainedError" || err.name === "NotFoundError")
      ) {
        this.inputDeviceId = "default";
        localStorage.setItem(STORAGE_KEYS.inputDevice, "default");
        stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudio, video: false });
      } else {
        throw err;
      }
    }

    for (const track of stream.getAudioTracks()) {
      track.enabled = !this.muted;
    }

    this._attachLocalStream(stream);
    this.listenOnly = false;
    return stream;
  }

  _attachLocalStream(stream) {
    this._releaseLocalStream();
    this.localStream = stream;

    const ctx = this.ensureAudioContext();
    this.localSource = ctx.createMediaStreamSource(stream);
    this.localAnalyser = ctx.createAnalyser();
    this.localAnalyser.fftSize = 512;
    this.localAnalyser.smoothingTimeConstant = 0.55;
    this.localSource.connect(this.localAnalyser);
    this.localTimeData = new Uint8Array(this.localAnalyser.fftSize);

    this._syncRelayCapture();
  }

  _releaseLocalStream() {
    this._stopRelayCapture();

    if (this.localSource) {
      try {
        this.localSource.disconnect();
      } catch {
        // ignore
      }
      this.localSource = null;
    }
    this.localAnalyser = null;
    this.localTimeData = null;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
  }

  _hasAnyRelayPeer() {
    for (const entry of this.peers.values()) {
      if (entry.useRelay) return true;
    }
    return false;
  }

  _syncRelayCapture() {
    if (this.inCall && this.localSource && this._hasAnyRelayPeer()) {
      this._startRelayCapture();
    } else {
      this._stopRelayCapture();
    }
  }

  _startRelayCapture() {
    if (this.relayProcessor || !this.localSource) return;
    const ctx = this.ensureAudioContext();

    // 2048 samples @ 48kHz ~= 42.6ms frame
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (!this.inCall || this.muted || !this._hasAnyRelayPeer()) return;
      const input = event.inputBuffer.getChannelData(0);

      // Lightweight VAD gate to save bandwidth during silence
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) {
        sumSq += input[i] * input[i];
      }
      const rms = Math.sqrt(sumSq / input.length);
      const now = performance.now();
      if (rms > 0.008) {
        this.relayLastVoiceAt = now;
      }
      if (now - this.relayLastVoiceAt > 360) {
        return;
      }

      // Downsample cleanly to 16 kHz mono + encode mu-law (prefix 0x01 = voice frame)
      const ratio = ctx.sampleRate / RELAY_TARGET_RATE;
      const outLen = Math.max(1, Math.floor(input.length / ratio));
      const packet = new Uint8Array(2 + outLen);
      packet[0] = 0x01;
      packet[1] = Math.round(RELAY_TARGET_RATE / 100); // 160 => 16000 Hz

      for (let i = 0; i < outLen; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
        let acc = 0;
        for (let j = start; j < end; j++) {
          acc += input[j];
        }
        packet[2 + i] = encodeMuLawSample(acc / (end - start));
      }

      this.onBinaryAudio?.(packet.buffer);
    };

    this.localSource.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    this.relayProcessor = processor;
    this.relaySilentGain = silentGain;
  }

  _stopRelayCapture() {
    if (this.relayProcessor) {
      this.relayProcessor.onaudioprocess = null;
      try {
        this.relayProcessor.disconnect();
      } catch {
        // ignore
      }
      this.relayProcessor = null;
    }
    if (this.relaySilentGain) {
      try {
        this.relaySilentGain.disconnect();
      } catch {
        // ignore
      }
      this.relaySilentGain = null;
    }
  }

  async startCall(existingPeers) {
    this.ensureAudioContext();
    this.closeAllPeers();
    this.inCall = true;
    this.micTestActive = false;

    try {
      if (!this.localStream) {
        await this.acquireMicrophone();
      }
    } catch (err) {
      this.listenOnly = true;
      const reason =
        err.name === "NotAllowedError"
          ? "Доступ к микрофону запрещён — вы подключены в режиме прослушивания."
          : err.name === "NotFoundError"
            ? "Микрофон не найден — вы подключены в режиме прослушивания."
            : err.name === "NotReadableError"
              ? "Микрофон недоступен или занят — включён режим прослушивания."
              : err.message || "Не удалось открыть микрофон — включён режим прослушивания.";
      this.onToast?.(reason, "error");
    }

    this._startMonitorLoop();
    this.playTone("tune");

    for (const peer of existingPeers) {
      await this.createPeerConnection(peer.id, peer.name, true);
    }
  }

  leaveCall() {
    if (!this.inCall) return;
    this.inCall = false;
    this.closeAllPeers();

    if (this.localSpeaking) {
      this.localSpeaking = false;
      this.onLocalSpeakingChange?.(false);
    }

    if (!this.micTestActive) {
      this._releaseLocalStream();
      this._stopMonitorLoop();
      this.onMicLevel?.(0);
    } else {
      this._stopRelayCapture();
    }
    this.playTone("leave");
  }

  async startMicTest() {
    this.ensureAudioContext();
    this.micTestActive = true;
    if (!this.localStream) {
      await this.acquireMicrophone();
    }
    this._startMonitorLoop();
  }

  stopMicTest() {
    this.micTestActive = false;
    if (!this.inCall) {
      this._releaseLocalStream();
      this._stopMonitorLoop();
      this.onMicLevel?.(0);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    if (this.muted && this.localSpeaking) {
      this.localSpeaking = false;
      this.onLocalSpeakingChange?.(false);
    }
    this.playTone(this.muted ? "mute" : "unmute");
  }

  async switchInputDevice(deviceId) {
    this.inputDeviceId = deviceId || "default";
    localStorage.setItem(STORAGE_KEYS.inputDevice, this.inputDeviceId);

    if (this.inCall || this.micTestActive) {
      await this._reacquireAndReplaceTrack();
    }
  }

  async setAudioProcessing({ noiseSuppression, echoCancellation }) {
    if (typeof noiseSuppression === "boolean") {
      this.noiseSuppression = noiseSuppression;
      localStorage.setItem(STORAGE_KEYS.noise, String(noiseSuppression));
    }
    if (typeof echoCancellation === "boolean") {
      this.echoCancellation = echoCancellation;
      localStorage.setItem(STORAGE_KEYS.echo, String(echoCancellation));
    }
    if (this.inCall || this.micTestActive) {
      await this._reacquireAndReplaceTrack();
    }
  }

  async _reacquireAndReplaceTrack() {
    const newStream = await this.acquireMicrophone();
    const newTrack = newStream.getAudioTracks()[0];
    if (!newTrack) return;

    for (const entry of this.peers.values()) {
      const sender = entry.pc
        .getSenders()
        .find((s) => s.track && s.track.kind === "audio");
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
    }
  }

  async switchOutputDevice(deviceId) {
    this.outputDeviceId = deviceId || "default";
    localStorage.setItem(STORAGE_KEYS.outputDevice, this.outputDeviceId);

    if (!this.supportsSinkId()) return;

    for (const entry of this.peers.values()) {
      if (entry.playbackAudioEl) {
        try {
          await entry.playbackAudioEl.setSinkId(this.outputDeviceId);
        } catch (err) {
          console.warn("setSinkId error:", err);
        }
      }
    }
  }

  setUiSoundsEnabled(enabled) {
    this.uiSoundsEnabled = Boolean(enabled);
    localStorage.setItem(STORAGE_KEYS.sounds, String(this.uiSoundsEnabled));
  }

  async createPeerConnection(peerId, peerName, isInitiator) {
    this.closePeer(peerId);

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const entry = {
      id: peerId,
      name: peerName || "Участник",
      pc,
      pendingCandidates: [],
      rawAudioEl: null,
      playbackAudioEl: null,
      sourceNode: null,
      analyserNode: null,
      analyserData: null,
      gainNode: null,
      destNode: null,
      volume: this.getSavedPeerVolume(peerName),
      speaking: false,
      lastSpokeAt: 0,
      useRelay: false,
      relayTimer: null,
      nextPlayTime: 0,
    };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else if (isInitiator) {
      pc.addTransceiver("audio", { direction: "recvonly" });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.onSignal?.({
          type: "rtc_ice",
          target_id: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      if (entry.useRelay) return;
      const remoteStream = event.streams[0] || new MediaStream([event.track]);
      this._setupRemoteP2PAudio(entry, remoteStream);
    };

    const handleStateChange = () => {
      if (entry.useRelay) return;
      const st = pc.connectionState;
      const iceSt = pc.iceConnectionState;
      if (st === "connected") {
        if (entry.relayTimer) {
          clearTimeout(entry.relayTimer);
          entry.relayTimer = null;
        }
        this.onPeerConnectionState?.(peerId, "connected");
      } else if (st === "failed" || iceSt === "failed") {
        this.enablePeerRelay(peerId, true);
      } else if (st === "disconnected") {
        // Give ICE 2s to recover, otherwise fall back to server relay
        if (!entry.relayTimer) {
          entry.relayTimer = window.setTimeout(() => {
            if (this.peers.get(peerId) === entry && pc.connectionState !== "connected") {
              this.enablePeerRelay(peerId, true);
            }
          }, 2000);
        }
      }
    };

    pc.onconnectionstatechange = handleStateChange;
    pc.oniceconnectionstatechange = handleStateChange;

    this.onPeerConnectionState?.(peerId, "connecting");

    // Automatic fallback to server WebSocket audio relay if direct P2P cannot punch through NAT
    entry.relayTimer = window.setTimeout(() => {
      if (this.peers.get(peerId) === entry && !entry.useRelay && pc.connectionState !== "connected") {
        this.enablePeerRelay(peerId, true);
      }
    }, P2P_FALLBACK_TIMEOUT_MS);

    if (isInitiator) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.onSignal?.({
          type: "rtc_offer",
          target_id: peerId,
          sdp: pc.localDescription.toJSON(),
        });
      } catch (err) {
        console.error("Failed to create offer:", err);
        this.enablePeerRelay(peerId, true);
      }
    }

    return entry;
  }

  _ensurePeerAudioBus(entry) {
    if (entry.analyserNode && entry.gainNode) return;

    const ctx = this.ensureAudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;

    const gain = ctx.createGain();
    gain.gain.value = (entry.volume / 100) * (this.masterVolume / 100);

    analyser.connect(gain);

    if (this.supportsSinkId()) {
      const dest = ctx.createMediaStreamDestination();
      gain.connect(dest);

      const playback = document.createElement("audio");
      playback.autoplay = true;
      playback.playsInline = true;
      playback.srcObject = dest.stream;
      this.sinkContainer.appendChild(playback);

      if (this.outputDeviceId && this.outputDeviceId !== "default") {
        playback.setSinkId(this.outputDeviceId).catch(() => {});
      }
      playback.play().catch(() => {});

      entry.destNode = dest;
      entry.playbackAudioEl = playback;
    } else {
      gain.connect(ctx.destination);
    }

    entry.analyserNode = analyser;
    entry.analyserData = new Uint8Array(analyser.fftSize);
    entry.gainNode = gain;
  }

  _setupRemoteP2PAudio(entry, remoteStream) {
    this._disconnectP2PSource(entry);
    this._ensurePeerAudioBus(entry);

    // Chrome WebRTC workaround: bind remote stream to a muted <audio> element
    const rawAudio = document.createElement("audio");
    rawAudio.autoplay = true;
    rawAudio.playsInline = true;
    rawAudio.muted = true;
    rawAudio.srcObject = remoteStream;
    this.sinkContainer.appendChild(rawAudio);
    rawAudio.play().catch(() => {});
    entry.rawAudioEl = rawAudio;

    const ctx = this.ensureAudioContext();
    const source = ctx.createMediaStreamSource(remoteStream);
    source.connect(entry.analyserNode);
    entry.sourceNode = source;
  }

  _disconnectP2PSource(entry) {
    if (entry.sourceNode) {
      try {
        entry.sourceNode.disconnect();
      } catch {
        // ignore
      }
      entry.sourceNode = null;
    }
    if (entry.rawAudioEl) {
      entry.rawAudioEl.srcObject = null;
      entry.rawAudioEl.remove();
      entry.rawAudioEl = null;
    }
  }

  _cleanupPeerAudio(entry) {
    this._disconnectP2PSource(entry);

    for (const node of [entry.analyserNode, entry.gainNode]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    }
    entry.analyserNode = null;
    entry.analyserData = null;
    entry.gainNode = null;
    entry.destNode = null;

    if (entry.playbackAudioEl) {
      entry.playbackAudioEl.srcObject = null;
      entry.playbackAudioEl.remove();
      entry.playbackAudioEl = null;
    }
  }

  enablePeerRelay(peerId, notifyPeer = true) {
    const entry = this.peers.get(peerId);
    if (!entry) return;

    if (entry.relayTimer) {
      clearTimeout(entry.relayTimer);
      entry.relayTimer = null;
    }

    const wasRelay = entry.useRelay;
    entry.useRelay = true;
    entry.nextPlayTime = 0;

    // Disconnect P2P source so we never hear duplicate audio
    this._disconnectP2PSource(entry);
    this._ensurePeerAudioBus(entry);
    this._syncRelayCapture();

    this.onPeerConnectionState?.(peerId, "relay");

    if (notifyPeer && !wasRelay) {
      this.onSignal?.({
        type: "peer_relay_request",
        target_id: peerId,
      });
    }
  }

  handlePeerRelayRequest(fromId, fromName) {
    if (!this.inCall) return;
    if (!this.peers.has(fromId)) {
      this.createPeerConnection(fromId, fromName, false).then(() => {
        this.enablePeerRelay(fromId, false);
      });
      return;
    }
    this.enablePeerRelay(fromId, false);
  }

  handleRelayAudio(arrayBuffer) {
    if (!this.inCall) return;
    const bytes = new Uint8Array(arrayBuffer);
    // Format: [0x01][idLen][senderId...][srDiv100][mulaw...]
    if (bytes.length < 5 || bytes[0] !== 0x01) return;

    const idLen = bytes[1];
    if (bytes.length < 3 + idLen) return;

    const senderId = textDecoder.decode(bytes.subarray(2, 2 + idLen));
    const entry = this.peers.get(senderId);
    if (!entry || !entry.useRelay) return;

    const sampleRate = bytes[2 + idLen] * 100 || RELAY_TARGET_RATE;
    const payload = bytes.subarray(3 + idLen);
    if (payload.length === 0) return;

    const ctx = this.ensureAudioContext();
    this._ensurePeerAudioBus(entry);

    const audioBuffer = ctx.createBuffer(1, payload.length, sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < payload.length; i++) {
      channelData[i] = MULAW_DECODE_TABLE[payload[i]];
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(entry.analyserNode);

    const now = ctx.currentTime;
    // Jitter buffer: 60ms cushion on new speech burst, cap drift at 320ms
    if (entry.nextPlayTime < now + 0.01 || entry.nextPlayTime > now + 0.32) {
      entry.nextPlayTime = now + 0.06;
    }
    src.start(entry.nextPlayTime);
    entry.nextPlayTime += audioBuffer.duration;
  }

  handlePeerJoined() {
    this.playTone("peer_join");
  }

  handlePeerLeft(peerId) {
    if (this.peers.has(peerId)) {
      this.closePeer(peerId);
      this.playTone("peer_leave");
    }
  }

  async handleOffer(fromId, fromName, sdp) {
    if (!this.inCall) return;
    const entry = await this.createPeerConnection(fromId, fromName, false);
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this._flushCandidates(entry);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.onSignal?.({
        type: "rtc_answer",
        target_id: fromId,
        sdp: entry.pc.localDescription.toJSON(),
      });
    } catch (err) {
      console.error("handleOffer failed:", err);
      this.enablePeerRelay(fromId, true);
    }
  }

  async handleAnswer(fromId, sdp) {
    const entry = this.peers.get(fromId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this._flushCandidates(entry);
    } catch (err) {
      console.error("handleAnswer failed:", err);
    }
  }

  async handleIceCandidate(fromId, candidate) {
    const entry = this.peers.get(fromId);
    if (!entry || !candidate) return;
    if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    } else {
      entry.pendingCandidates.push(candidate);
    }
  }

  async _flushCandidates(entry) {
    while (entry.pendingCandidates.length > 0) {
      const candidate = entry.pendingCandidates.shift();
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore
      }
    }
  }

  closePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.relayTimer) {
      clearTimeout(entry.relayTimer);
      entry.relayTimer = null;
    }
    this._cleanupPeerAudio(entry);
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    this.peers.delete(peerId);
    this._syncRelayCapture();
  }

  closeAllPeers() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this._stopRelayCapture();
  }

  _startMonitorLoop() {
    if (this.monitorTimer) return;
    this.monitorTimer = window.setInterval(() => this._sampleAudioLevels(), 65);
  }

  _stopMonitorLoop() {
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  _computeRms(analyser, buffer) {
    analyser.getByteTimeDomainData(buffer);
    let sumSq = 0;
    for (let i = 0; i < buffer.length; i++) {
      const centered = (buffer[i] - 128) / 128;
      sumSq += centered * centered;
    }
    return Math.sqrt(sumSq / buffer.length);
  }

  _sampleAudioLevels() {
    const now = performance.now();
    let selfLevel = 0;
    const peerLevels = {};

    if (this.localAnalyser && this.localTimeData && !this.muted) {
      const rms = this._computeRms(this.localAnalyser, this.localTimeData);
      selfLevel = Math.min(100, Math.round(rms * 440));
      this.onMicLevel?.(selfLevel);

      if (this.inCall) {
        const threshold = this.localSpeaking ? 0.018 : 0.028;
        if (rms > threshold) {
          this.localLastSpokeAt = now;
          if (!this.localSpeaking) {
            this.localSpeaking = true;
            this.onLocalSpeakingChange?.(true);
          }
        } else if (this.localSpeaking && now - this.localLastSpokeAt > 240) {
          this.localSpeaking = false;
          this.onLocalSpeakingChange?.(false);
        }
      }
    } else {
      this.onMicLevel?.(0);
    }

    for (const entry of this.peers.values()) {
      if (!entry.analyserNode || !entry.analyserData) {
        peerLevels[entry.id] = 0;
        continue;
      }
      const rms = this._computeRms(entry.analyserNode, entry.analyserData);
      peerLevels[entry.id] = Math.min(100, Math.round(rms * 460));
      const threshold = entry.speaking ? 0.016 : 0.025;
      if (rms > threshold) {
        entry.lastSpokeAt = now;
        if (!entry.speaking) {
          entry.speaking = true;
          this.onRemoteSpeakingChange?.(entry.id, true);
        }
      } else if (entry.speaking && now - entry.lastSpokeAt > 240) {
        entry.speaking = false;
        this.onRemoteSpeakingChange?.(entry.id, false);
      }
    }

    this.onAudioLevels?.({ selfLevel, peerLevels });
  }

  playTone(kind) {
    if (!this.uiSoundsEnabled) return;
    try {
      const ctx = this.ensureAudioContext();
      const now = ctx.currentTime;

      const radioScale = this.sfxRadioVolume / 100;
      const pageScale = this.sfxPageVolume / 100;
      const notifyScale = this.sfxNotifyVolume / 100;

      // Retro radio static + click when tuning to a frequency (soft, subtle gain)
      if (kind === "tune" || kind === "join") {
        if (radioScale <= 0) return;
        const clickPeak = Math.max(0.0002, 0.02 * radioScale);
        const noisePeak = Math.max(0.0002, 0.014 * radioScale);

        const clickOsc = ctx.createOscillator();
        const clickGain = ctx.createGain();
        clickOsc.type = "triangle";
        clickOsc.frequency.setValueAtTime(220, now);
        clickOsc.frequency.exponentialRampToValueAtTime(75, now + 0.028);
        clickGain.gain.setValueAtTime(clickPeak, now);
        clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        clickOsc.connect(clickGain);
        clickGain.connect(ctx.destination);
        clickOsc.start(now);
        clickOsc.stop(now + 0.035);

        const len = Math.floor(ctx.sampleRate * 0.16);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;

        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1550, now + 0.018);
        filter.Q.value = 1.5;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now + 0.015);
        gain.gain.linearRampToValueAtTime(noisePeak, now + 0.048);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.175);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start(now + 0.015);
        noise.stop(now + 0.185);
        return;
      }

      // Soft papery rustle when flipping a notebook page
      if (kind === "page") {
        if (pageScale <= 0) return;
        const pagePeak = Math.max(0.0002, 0.013 * pageScale);

        const len = Math.floor(ctx.sampleRate * 0.13);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;

        const filter = ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.setValueAtTime(2400, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(pagePeak, now + 0.032);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start(now);
        noise.stop(now + 0.135);
        return;
      }

      // Vintage lantern ignite / extinguish puff
      if (kind === "lantern_on" || kind === "lantern_off") {
        if (radioScale <= 0) return;
        const peak = Math.max(0.0002, 0.024 * radioScale);
        const dur = kind === "lantern_on" ? 0.22 : 0.16;
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(kind === "lantern_on" ? 750 : 1200, now);
        filter.frequency.exponentialRampToValueAtTime(kind === "lantern_on" ? 1600 : 380, now + dur);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start(now);
        noise.stop(now + dur + 0.01);
        return;
      }

      // Katana parry SFX (telegraph glint, good deflect, EPIC perfect clang + shockwave boom)
      if (kind === "katana_perfect") {
        const s = Math.max(0.25, radioScale);
        // 1. Resonant metallic high-carbon steel clang harmonics
        const freqs = [1480, 2320, 3490, 4860];
        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = idx % 2 === 0 ? "triangle" : "sine";
          osc.frequency.setValueAtTime(f, now);
          osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.55);
          const pk = (0.095 / (idx + 1)) * s;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(pk, now + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52 - idx * 0.06);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.56);
        });
        // 2. Deep shockwave sub-bass boom
        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(118, now);
        sub.frequency.exponentialRampToValueAtTime(30, now + 0.42);
        subG.gain.setValueAtTime(0.0001, now);
        subG.gain.linearRampToValueAtTime(0.2 * s, now + 0.012);
        subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
        sub.connect(subG);
        subG.connect(ctx.destination);
        sub.start(now);
        sub.stop(now + 0.48);
        // 3. Sharp blade air-cut whoosh
        const wLen = Math.floor(ctx.sampleRate * 0.24);
        const wBuf = ctx.createBuffer(1, wLen, ctx.sampleRate);
        const wData = wBuf.getChannelData(0);
        for (let i = 0; i < wLen; i++) wData[i] = Math.random() * 2 - 1;
        const wSrc = ctx.createBufferSource();
        wSrc.buffer = wBuf;
        const wFilt = ctx.createBiquadFilter();
        wFilt.type = "bandpass";
        wFilt.frequency.setValueAtTime(3400, now);
        wFilt.frequency.exponentialRampToValueAtTime(700, now + 0.22);
        const wG = ctx.createGain();
        wG.gain.setValueAtTime(0.0001, now);
        wG.gain.linearRampToValueAtTime(0.08 * s, now + 0.015);
        wG.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
        wSrc.connect(wFilt);
        wFilt.connect(wG);
        wG.connect(ctx.destination);
        wSrc.start(now);
        wSrc.stop(now + 0.24);
        return;
      }

      if (kind === "katana_good") {
        const s = Math.max(0.2, radioScale);
        for (const [f, pk] of [
          [1650, 0.055 * s],
          [2680, 0.032 * s],
        ]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(f, now);
          osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.22);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(pk, now + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.24);
        }
        return;
      }

      if (kind === "katana_telegraph") {
        const s = Math.max(0.15, radioScale);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1100, now);
        osc.frequency.exponentialRampToValueAtTime(2400, now + 0.11);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.018 * s, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
        return;
      }

      if (kind === "katana_hit") {
        const s = Math.max(0.2, radioScale);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.065 * s, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.2);
        return;
      }

      const isNotify = kind === "peer_join" || kind === "peer_leave";
      const scale = isNotify ? notifyScale : radioScale;
      if (scale <= 0) return;
      const tonePeak = Math.max(0.0002, (isNotify ? 0.02 : 0.016) * scale);

      const patterns = {
        leave: [
          [240, 0, 0.035],
          [135, 0.03, 0.055],
        ],
        peer_join: [[500, 0, 0.065]],
        peer_leave: [[350, 0, 0.065]],
        mute: [[200, 0, 0.04]],
        unmute: [[360, 0, 0.04]],
        knob: [[290, 0, 0.028]],
        slot_tick: [[420, 0, 0.018]],
        slot_lock: [[230, 0, 0.045]],
        slot_win: [
          [523.25, 0, 0.09],
          [659.25, 0.08, 0.1],
          [783.99, 0.16, 0.16],
        ],
      };
      const notes = patterns[kind];
      if (!notes) return;

      for (const [freq, offset, dur] of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(tonePeak, now + offset + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.015);
      }
    } catch {
      // ignore autoplay blocks before gesture
    }
  }
}
