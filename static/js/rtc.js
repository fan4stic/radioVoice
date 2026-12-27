const STORAGE_KEYS = {
  inputDevice: "vh_input_device",
  outputDevice: "vh_output_device",
  noise: "vh_noise_suppression",
  echo: "vh_echo_cancellation",
  sounds: "vh_ui_sounds",
  peerVolumes: "vh_peer_volumes",
};

export class VoiceRTCManager {
  constructor(options) {
    this.sinkContainer = options.sinkContainer;
    this.onSignal = options.onSignal;
    this.onLocalSpeakingChange = options.onLocalSpeakingChange;
    this.onRemoteSpeakingChange = options.onRemoteSpeakingChange;
    this.onMicLevel = options.onMicLevel;
    this.onPeerConnectionState = options.onPeerConnectionState;
    this.onToast = options.onToast;

    this.iceServers = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ];

    this.audioCtx = null;
    this.localStream = null;
    this.localSource = null;
    this.localAnalyser = null;
    this.localTimeData = null;

    this.inCall = false;
    this.micTestActive = false;
    this.listenOnly = false;
    this.muted = false;
    this.localSpeaking = false;
    this.localLastSpokeAt = 0;

    this.monitorTimer = null;
    this.peers = new Map(); // peerId -> PeerEntry
    this.peerVolumes = {};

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
    try {
      this.peerVolumes = JSON.parse(localStorage.getItem(STORAGE_KEYS.peerVolumes) || "{}") || {};
    } catch {
      this.peerVolumes = {};
    }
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
      if (entry.gainNode && this.audioCtx) {
        entry.gainNode.gain.setTargetAtTime(clamped / 100, this.audioCtx.currentTime, 0.015);
      }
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
      // If a saved deviceId was unplugged, fall back to the system default mic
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
  }

  _releaseLocalStream() {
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
    this.playTone("join");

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
    };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else if (isInitiator) {
      // Allow listen-only users to still receive remote audio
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
      const remoteStream = event.streams[0] || new MediaStream([event.track]);
      this._setupRemoteAudio(entry, remoteStream);
    };

    pc.onconnectionstatechange = () => {
      this.onPeerConnectionState?.(peerId, pc.connectionState);
    };

    this.onPeerConnectionState?.(peerId, "connecting");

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
      }
    }

    return entry;
  }

  _setupRemoteAudio(entry, remoteStream) {
    this._cleanupPeerAudio(entry);

    // Chrome WebRTC bug workaround: remote MediaStream must be bound to an <audio>
    // element so Web Audio API receives audio frames.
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
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;

    const gain = ctx.createGain();
    gain.gain.value = entry.volume / 100;

    source.connect(analyser);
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

    entry.sourceNode = source;
    entry.analyserNode = analyser;
    entry.analyserData = new Uint8Array(analyser.fftSize);
  }

  _cleanupPeerAudio(entry) {
    for (const node of [entry.sourceNode, entry.analyserNode, entry.gainNode]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    }
    entry.sourceNode = null;
    entry.analyserNode = null;
    entry.analyserData = null;
    entry.gainNode = null;
    entry.destNode = null;

    for (const el of [entry.rawAudioEl, entry.playbackAudioEl]) {
      if (el) {
        el.srcObject = null;
        el.remove();
      }
    }
    entry.rawAudioEl = null;
    entry.playbackAudioEl = null;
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
    this._cleanupPeerAudio(entry);
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    this.peers.delete(peerId);
  }

  closeAllPeers() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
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

    // 1. Local microphone level + speaking detection
    if (this.localAnalyser && this.localTimeData && !this.muted) {
      const rms = this._computeRms(this.localAnalyser, this.localTimeData);
      const levelPercent = Math.min(100, Math.round(rms * 420));
      this.onMicLevel?.(levelPercent);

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

    // 2. Remote peer speaking detection (low-latency local feedback)
    for (const entry of this.peers.values()) {
      if (!entry.analyserNode || !entry.analyserData) continue;
      const rms = this._computeRms(entry.analyserNode, entry.analyserData);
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
  }

  playTone(kind) {
    if (!this.uiSoundsEnabled) return;
    try {
      const ctx = this.ensureAudioContext();
      const now = ctx.currentTime;
      const patterns = {
        join: [
          [440, 0, 0.08],
          [587.33, 0.075, 0.11],
        ],
        leave: [
          [493.88, 0, 0.08],
          [349.23, 0.075, 0.12],
        ],
        peer_join: [[523.25, 0, 0.09]],
        peer_leave: [[392.0, 0, 0.09]],
        mute: [[310, 0, 0.07]],
        unmute: [[520, 0, 0.07]],
      };
      const notes = patterns[kind];
      if (!notes) return;

      for (const [freq, offset, dur] of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.055, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      }
    } catch {
      // ignore autoplay blocks before gesture
    }
  }
}
