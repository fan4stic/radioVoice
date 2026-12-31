export const SCREEN_PRESETS = {
  "720p60": {
    width: 1280,
    height: 720,
    fps: 60,
    videoBitsPerSecond: 2_200_000,
    label: "720p · 60 FPS",
  },
  "1080p60": {
    width: 1920,
    height: 1080,
    fps: 60,
    videoBitsPerSecond: 3_500_000,
    label: "1080p · 60 FPS",
  },
};

const textDecoder = new TextDecoder();

function pickRecorderMimeType(hasAudio) {
  // Prefer hardware-accelerated H.264 inside WebM for silky 60 FPS with minimal CPU load
  const candidates = hasAudio
    ? [
        "video/webm;codecs=h264,opus",
        "video/webm;codecs=avc1.42E01E,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9,opus",
        "video/webm",
      ]
    : [
        "video/webm;codecs=h264",
        "video/webm;codecs=avc1.42E01E",
        "video/webm;codecs=vp8",
        "video/webm;codecs=vp9",
        "video/webm",
      ];

  for (const mime of candidates) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(mime) &&
      (typeof MediaSource === "undefined" || MediaSource.isTypeSupported(mime))
    ) {
      return mime;
    }
  }
  return "video/webm";
}

function pickPlaybackMimeType(preferred, hasAudio) {
  if (typeof MediaSource === "undefined") return null;
  const list = [
    preferred,
    hasAudio ? "video/webm;codecs=h264,opus" : "video/webm;codecs=h264",
    hasAudio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8",
    hasAudio ? "video/webm;codecs=vp9,opus" : "video/webm;codecs=vp9",
    "video/webm",
  ].filter(Boolean);

  for (const mime of list) {
    if (MediaSource.isTypeSupported(mime)) return mime;
  }
  return null;
}

export class ScreenShareManager {
  constructor(options) {
    this.onSignal = options.onSignal;
    this.onBinaryChunk = options.onBinaryChunk;
    this.onShareStateChange = options.onShareStateChange;
    this.onViewerStatus = options.onViewerStatus;
    this.onToast = options.onToast;

    // Local sharer state
    this.isSharing = false;
    this.localStream = null;
    this.recorder = null;
    this.activePreset = SCREEN_PRESETS["720p60"];
    this.activeMimeType = "video/webm;codecs=h264";
    this.hasAudio = false;
    this.streamSeq = 0;
    this.restartTimer = null;

    // Remote viewer MSE playback state
    this.watchingSharerId = null;
    this.watchingMeta = null;
    this.videoEl = null;
    this.mediaSource = null;
    this.mediaSourceUrl = null;
    this.sourceBuffer = null;
    this.appendQueue = [];
    this.currentSeq = null;
    this.gotInit = false;
    this.catchupTimer = null;
  }

  // ==================== SENDER (SHARING) ====================
  async startSharing(presetKey = "720p60", wantAudio = true) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      this.onToast?.(
        "Ваш браузер не поддерживает демонстрацию экрана (или сайт открыт не по HTTPS).",
        "error"
      );
      return false;
    }

    const preset = SCREEN_PRESETS[presetKey] || SCREEN_PRESETS["720p60"];

    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: preset.fps, max: preset.fps },
        },
        audio: wantAudio
          ? {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            }
          : false,
      });
    } catch (err) {
      if (err.name !== "NotAllowedError" && err.name !== "AbortError") {
        this.onToast?.("Не удалось запустить демонстрацию экрана.", "error");
      }
      return false;
    }

    this.stopSharing(false);

    this.localStream = stream;
    this.activePreset = preset;
    this.hasAudio = stream.getAudioTracks().length > 0;
    this.activeMimeType = pickRecorderMimeType(this.hasAudio);
    this.isSharing = true;
    this.streamSeq = (this.streamSeq + 1) & 0xff;

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      // Tell browser encoder to prioritize smooth 60 FPS motion
      if ("contentHint" in videoTrack) {
        try {
          videoTrack.contentHint = "motion";
        } catch {
          // ignore
        }
      }
      videoTrack.addEventListener("ended", () => {
        if (this.isSharing) this.stopSharing(true);
      });
    }

    this._startRecorder();

    const meta = {
      mime_type: this.activeMimeType,
      has_audio: this.hasAudio,
      label: this.activePreset.label,
      seq: this.streamSeq,
    };

    this.onSignal?.({
      type: "screen_start",
      ...meta,
    });
    this.onShareStateChange?.(true, meta, stream);

    if (wantAudio && !this.hasAudio) {
      this.onToast?.(
        "Экран запущен без звука — чтобы передать звук, отметьте «Поделиться аудио» в окне выбора.",
        "info"
      );
    }

    return true;
  }

  _startRecorder() {
    this._stopRecorderOnly();
    if (!this.localStream || !this.isSharing) return;

    const seq = this.streamSeq;
    let isFirst = true;

    let recorder;
    try {
      recorder = new MediaRecorder(this.localStream, {
        mimeType: this.activeMimeType,
        videoBitsPerSecond: this.activePreset.videoBitsPerSecond,
        audioBitsPerSecond: this.hasAudio ? 128_000 : undefined,
      });
    } catch {
      recorder = new MediaRecorder(this.localStream);
      this.activeMimeType = recorder.mimeType || "video/webm";
    }

    recorder.ondataavailable = async (event) => {
      if (!this.isSharing || this.recorder !== recorder) return;
      if (!event.data || event.data.size === 0) return;

      const flags = isFirst ? 1 : 0;
      isFirst = false;

      const buf = await event.data.arrayBuffer();
      const chunkBytes = new Uint8Array(buf);
      const packet = new Uint8Array(3 + chunkBytes.length);
      packet[0] = 0x02;
      packet[1] = seq & 0xff;
      packet[2] = flags;
      packet.set(chunkBytes, 3);

      this.onBinaryChunk?.(packet.buffer);
    };

    this.recorder = recorder;
    // 100ms timeslice gives steadier frame pacing & lower glass-to-glass latency
    recorder.start(100);
  }

  _stopRecorderOnly() {
    if (this.recorder) {
      const old = this.recorder;
      this.recorder = null;
      old.ondataavailable = null;
      try {
        if (old.state !== "inactive") old.stop();
      } catch {
        // ignore
      }
    }
  }

  handleViewerJoined() {
    if (!this.isSharing || !this.localStream) return;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      if (!this.isSharing || !this.localStream) return;
      this.streamSeq = (this.streamSeq + 1) & 0xff;
      this.onSignal?.({
        type: "screen_meta_update",
        mime_type: this.activeMimeType,
        has_audio: this.hasAudio,
        label: this.activePreset.label,
        seq: this.streamSeq,
      });
      this._startRecorder();
    }, 120);
  }

  stopSharing(notifyServer = true) {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this._stopRecorderOnly();

    const wasSharing = this.isSharing;
    this.isSharing = false;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (wasSharing) {
      if (notifyServer) {
        this.onSignal?.({ type: "screen_stop" });
      }
      this.onShareStateChange?.(false, null, null);
    }
  }

  // ==================== VIEWER (PLAYBACK) ====================
  watchSharer(sharerId, meta, videoEl) {
    this.stopWatching(false);

    this.watchingSharerId = sharerId;
    this.watchingMeta = meta || { mime_type: "video/webm;codecs=h264", has_audio: false };
    this.videoEl = videoEl;
    this.currentSeq = null;
    this.gotInit = false;

    this._initMediaSource(this.watchingMeta);
    this.onViewerStatus?.("Подключение к трансляции...");
    this.onSignal?.({ type: "screen_watch", sharer_id: sharerId });
  }

  updateWatchingMeta(sharerId, meta) {
    if (this.watchingSharerId !== sharerId) return;
    this.watchingMeta = meta || this.watchingMeta;
  }

  _initMediaSource(meta) {
    this._teardownMediaSource();
    if (!this.videoEl) return;

    const mime = pickPlaybackMimeType(meta?.mime_type, Boolean(meta?.has_audio));
    if (!mime) {
      this.onToast?.("Ваш браузер не поддерживает воспроизведение WebM-трансляции.", "error");
      return;
    }

    const ms = new MediaSource();
    const url = URL.createObjectURL(ms);
    this.mediaSource = ms;
    this.mediaSourceUrl = url;
    this.appendQueue = [];
    this.gotInit = false;

    ms.addEventListener("sourceopen", () => {
      if (this.mediaSource !== ms) return;
      try {
        // Use native "segments" mode (preserves exact MediaRecorder PTS -> zero cluster stutter!)
        const sb = ms.addSourceBuffer(mime);
        sb.addEventListener("updateend", () => this._onSourceBufferUpdateEnd());
        sb.addEventListener("error", () => {
          if (this.watchingSharerId) {
            this.onSignal?.({ type: "screen_watch", sharer_id: this.watchingSharerId });
          }
        });
        this.sourceBuffer = sb;
        this._flushQueue();
      } catch (err) {
        console.error("Failed to create SourceBuffer:", err);
      }
    });

    this.videoEl.playbackRate = 1.0;
    this.videoEl.srcObject = null;
    this.videoEl.src = url;
    this.videoEl.play().catch(() => {});

    // Smooth drift regulation every 400ms (uses playbackRate instead of jarring seeks)
    this.catchupTimer = window.setInterval(() => this._maintainLiveEdge(), 400);
  }

  _teardownMediaSource() {
    if (this.catchupTimer) {
      clearInterval(this.catchupTimer);
      this.catchupTimer = null;
    }
    this.appendQueue = [];
    this.sourceBuffer = null;
    if (this.mediaSource) {
      try {
        if (this.mediaSource.readyState === "open") {
          this.mediaSource.endOfStream();
        }
      } catch {
        // ignore
      }
      this.mediaSource = null;
    }
    if (this.mediaSourceUrl) {
      URL.revokeObjectURL(this.mediaSourceUrl);
      this.mediaSourceUrl = null;
    }
    if (this.videoEl) {
      this.videoEl.playbackRate = 1.0;
      this.videoEl.removeAttribute("src");
      this.videoEl.load();
    }
  }

  handleBinaryChunk(arrayBuffer) {
    if (!this.watchingSharerId || !this.videoEl) return;
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 6 || bytes[0] !== 0x02) return;

    const idLen = bytes[1];
    if (bytes.length < 4 + idLen) return;

    const senderId = textDecoder.decode(bytes.subarray(2, 2 + idLen));
    if (senderId !== this.watchingSharerId) return;

    const seq = bytes[2 + idLen];
    const flags = bytes[3 + idLen];
    const isInit = (flags & 1) === 1;
    const payload = bytes.slice(4 + idLen);
    if (payload.length === 0) return;

    if (isInit) {
      if (this.currentSeq !== null && seq !== this.currentSeq) {
        this.currentSeq = seq;
        this._initMediaSource(this.watchingMeta);
      } else {
        this.currentSeq = seq;
      }
      this.gotInit = true;
      this.onViewerStatus?.("В эфире");
    } else if (!this.gotInit || (this.currentSeq !== null && seq !== this.currentSeq)) {
      return;
    }

    // Never slice mid-GOP chunks — if queue grows huge (tab backgrounded), request a clean keyframe restart
    if (this.appendQueue.length > 80) {
      this.appendQueue = [];
      this.gotInit = false;
      this.onSignal?.({ type: "screen_watch", sharer_id: this.watchingSharerId });
      return;
    }

    this.appendQueue.push(payload);
    this._flushQueue();
  }

  _flushQueue() {
    if (!this.sourceBuffer || this.sourceBuffer.updating || this.appendQueue.length === 0) return;
    const next = this.appendQueue.shift();
    try {
      this.sourceBuffer.appendBuffer(next);
    } catch (err) {
      if (err.name === "QuotaExceededError") {
        this.appendQueue.unshift(next);
        this._evictOldBuffer(true);
      }
    }
  }

  _onSourceBufferUpdateEnd() {
    this._evictOldBuffer(false);
    this._maintainLiveEdge();
    this._flushQueue();
  }

  _evictOldBuffer(force) {
    if (!this.sourceBuffer || this.sourceBuffer.updating) return;
    const buf = this.sourceBuffer.buffered;
    if (buf.length === 0) return;
    const start = buf.start(0);
    const end = buf.end(buf.length - 1);
    const keepSeconds = force ? 2 : 6;
    if (end - start > (force ? 4 : 18)) {
      try {
        this.sourceBuffer.remove(start, Math.max(start, end - keepSeconds));
      } catch {
        // ignore
      }
    }
  }

  _maintainLiveEdge() {
    if (!this.videoEl || !this.sourceBuffer) return;
    const buf = this.sourceBuffer.buffered;
    if (buf.length === 0) return;

    const start = buf.start(0);
    const end = buf.end(buf.length - 1);

    // If playback fell behind an evicted start boundary, snap gently inside buffered range
    if (this.videoEl.currentTime < start) {
      try {
        this.videoEl.currentTime = start + 0.02;
      } catch {
        // ignore
      }
    }

    if (this.videoEl.paused) {
      this.videoEl.play().catch(() => {});
    }

    const lag = end - this.videoEl.currentTime;
    if (lag > 2.2) {
      // Only hard-seek on extreme drift (e.g. tab was minimized)
      try {
        this.videoEl.currentTime = Math.max(start, end - 0.25);
        this.videoEl.playbackRate = 1.0;
      } catch {
        // ignore
      }
    } else if (lag > 0.65) {
      this.videoEl.playbackRate = 1.12;
    } else if (lag > 0.35) {
      this.videoEl.playbackRate = 1.06;
    } else {
      this.videoEl.playbackRate = 1.0;
    }
  }

  stopWatching(notifyServer = true) {
    const prevId = this.watchingSharerId;
    this.watchingSharerId = null;
    this.watchingMeta = null;
    this.currentSeq = null;
    this.gotInit = false;
    this._teardownMediaSource();
    this.videoEl = null;

    if (notifyServer && prevId) {
      this.onSignal?.({ type: "screen_unwatch", sharer_id: prevId });
    }
  }
}
