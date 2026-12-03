// A session owns a single video stream. Face and pose use independently
// cancellable detectors; torso and both arms share one pose inference.
(() => {
  "use strict";

  const names = ["face", "torso", "arms"];
  const labels = {face: "脸部", torso: "躯干", arms: "手臂"};
  const idleMessage = "摄像头已关闭，画面仅在本机处理。";
  const mediaErrors = {
    NotAllowedError: "摄像头访问被拒绝。请在浏览器网站设置中允许摄像头，再重新启动。",
    SecurityError: "浏览器阻止了摄像头访问。请检查此页面的摄像头权限。",
    NotFoundError: "没有找到摄像头。请连接设备后重新启动。",
    NotReadableError: "摄像头暂时无法读取。请检查设备是否被占用，再重新启动。",
    OverconstrainedError: "所选摄像头已不可用。重新启动可使用默认摄像头。",
    AbortError: "摄像头启动中断。请重新启动。",
  };

  class CameraSession {
    constructor(video, engine, {onState, onDevices, onReady, onGroups = () => {}}) {
      Object.assign(this, {video, engine, onState, onDevices, onReady, onGroups});
      this.groups = {face: true, torso: true, arms: true};
      this.run = null;
      this.state = "";
      this.message = "";
      this.setState("idle", idleMessage);
      this.publishGroups();
    }

    setState(state, message) {
      if (this.state === state && this.message === message) return;
      this.state = state;
      this.message = message;
      this.onState(state, message);
    }

    publishGroups() {
      const run = this.run, now = performance.now();
      const status = {};
      for (const name of names) {
        const slot = run?.slots[name === "face" ? "face" : "pose"];
        if (!this.groups[name]) status[name] = "off";
        else if (!run) status[name] = "idle";
        else if (slot?.error) status[name] = "error";
        else if (!slot?.detector) status[name] = "loading";
        else status[name] = now - run.seen[name] < 300 ? "tracking" : "searching";
      }
      const signature = names.map(name => status[name]).join("/");
      if (signature !== this.lastGroupSignature) {
        this.lastGroupSignature = signature;
        this.onGroups({...this.groups}, status);
      }
      return status;
    }

    summarize(run) {
      if (run !== this.run) return;
      const status = this.publishGroups();
      if (!run?.ready) return;
      const selected = names.filter(k => this.groups[k]);
      const fault = selected.find(k => status[k] === "error");
      if (fault && selected.every(k => status[k] === "error")) {
        this.fail(run, run.slots[fault === "face" ? "face" : "pose"].error);
        return;
      }
      const found = selected.filter(k => status[k] === "tracking");
      const loading = selected.some(k => status[k] === "loading");
      const state = found.length ? "tracking" : loading ? "loading" : "searching";
      let message;
      if (performance.now() < run.feedbackUntil) message = run.feedback;
      else if (fault) message = (fault === "face" ? "脸部" : "身体") + "识别异常，可关闭再开启对应跟随项重试。";
      else if (found.length) {
        const calibrated = names.filter(k => this.groups[k] && run.calibrated[k]);
        message = calibrated.length ? "正在跟随 · 已校准" + calibrated.map(k => labels[k]).join("、")
          : found.every(k => k === "arms") ? "正在跟随手臂的抬起和屈伸。"
          : "正在跟随，可正对镜头校准当前姿势。";
      } else if (loading) message = "正在载入所选捕捉模型…";
      else if (!this.groups.torso && !this.groups.arms) message = "正在寻找面部，请正对摄像头。";
      else if (this.groups.arms) message = "请让双肩、手肘和手腕进入画面。";
      else message = "请让双肩进入画面。拍到腰髋时也能跟随前后俯仰。";
      this.setState(state, message);
    }

    setGroup(name, enabled) {
      if (!names.includes(name) || this.groups[name] === enabled) return;
      this.groups[name] = enabled;
      const {torso, arms} = this.groups;
      this.engine.setBodyTrackingGroups({torso, arms});
      const run = this.run;
      if (!Object.values(this.groups).some(Boolean)) {
        this.stop("已关闭全部跟随项。选择跟随部位后可重新启动。");
        return;
      }
      if (!run) { this.setState("idle", idleMessage); this.publishGroups(); return; }
      run.seen[name] = -Infinity;
      run.calibrated[name] = false;
      run.feedbackUntil = 0;
      if (run.ready) {
        const kind = name === "face" ? "face" : "pose";
        if (enabled && run.slots[kind]?.error) this.dropSlot(run, kind);
        this.syncDetectors(run);
      }
      this.summarize(run);
    }

    dropSlot(run, kind) {
      const slot = run.slots[kind];
      if (!slot) return;
      run.slots[kind] = null;
      slot.controller.abort();
      try { slot.detector?.close(); } catch (error) { console.warn("捕捉模型释放失败", error); }
      if (kind === "face") this.engine.stopFaceTracking();
      else this.engine.stopBodyTracking();
    }

    closeRun() {
      this.engine.setCaptureActive?.(false);
      const run = this.run;
      if (!run) return;
      this.run = null;
      run.controller.abort();
      if (run.frame !== null) {
        if (run.videoFrames) this.video.cancelVideoFrameCallback(run.frame);
        else cancelAnimationFrame(run.frame);
      }
      for (const track of run.stream?.getTracks() || []) track.stop();
      this.video.pause();
      this.video.srcObject = null;
      this.dropSlot(run, "face");
      this.dropSlot(run, "pose");
      this.onDevices([], "");
    }

    stop(message = idleMessage) {
      this.closeRun();
      this.setState("idle", message);
      this.publishGroups();
    }

    fail(run, message) {
      if (this.run !== run) return;
      this.closeRun();
      this.setState("error", message);
      this.publishGroups();
    }

    async refreshDevices(run) {
      const media = navigator.mediaDevices;
      if (!media.enumerateDevices) return;
      try {
        const devices = await media.enumerateDevices();
        if (this.run !== run) return;
        this.onDevices(devices.filter(d => d.kind === "videoinput" && d.deviceId),
          run.stream.getVideoTracks()[0]?.getSettings().deviceId || "");
      } catch {
        // Browsers may allow capture while withholding device enumeration.
      }
    }

    async start(deviceId = "") {
      this.closeRun();
      if (!Object.values(this.groups).some(Boolean)) { this.stop("请先选择跟随部位。"); return; }
      const media = navigator.mediaDevices;
      if (!media?.getUserMedia) {
        this.setState("error", !window.isSecureContext
          ? "摄像头需要安全页面。请使用 localhost 或 HTTPS 打开。"
          : "此浏览器无法使用摄像头。请在支持摄像头的浏览器中打开。");
        this.publishGroups();
        return;
      }
      const run = {controller: new AbortController(), stream: null, slots: {face: null, pose: null}, frame: null,
        videoFrames: typeof this.video.requestVideoFrameCallback === "function", ready: false,
        seen: {face: -Infinity, torso: -Infinity, arms: -Infinity}, calibrated: {}, lastFrame: -1, feedbackUntil: 0};
      this.run = run;
      this.engine.setCaptureActive?.(true);
      const signal = run.controller.signal;
      this.setState("requesting", "请在浏览器提示中允许使用摄像头。");
      this.publishGroups();
      try {
        const video = {width: {ideal: 640}, height: {ideal: 480}, frameRate: {ideal: 24}};
        if (deviceId) video.deviceId = {exact: deviceId};
        else video.facingMode = {ideal: "user"};
        const stream = await media.getUserMedia({audio: false, video});
        if (this.run !== run) { for (const track of stream.getTracks()) track.stop(); return; }
        run.stream = stream;
        const track = stream.getVideoTracks()[0];
        if (!track || track.readyState === "ended") throw new DOMException("Camera ended", "NotReadableError");
        track.addEventListener("ended", () => this.fail(run, "摄像头连接已断开。请检查设备后重新启动。"), {signal});
        this.video.srcObject = stream;
        this.setState("loading", "摄像头已开启，正在读取画面…");
        void this.refreshDevices(run);
        media.addEventListener?.("devicechange", () => this.refreshDevices(run), {signal});
        await this.video.play();
        if (this.run !== run) return;
        run.ready = true;
        this.engine.setBodyTrackingGroups({torso: this.groups.torso, arms: this.groups.arms});
        this.syncDetectors(run);
        this.summarize(run);
        this.schedule(run);
      } catch (error) {
        if (this.run !== run) return;
        this.fail(run, mediaErrors[error.name] || "摄像头启动失败。请检查设备连接后再试。");
        console.warn("摄像头捕捉启动失败", error);
      }
    }

    syncDetectors(run) {
      for (const kind of ["face", "pose"]) {
        const wanted = kind === "face" ? this.groups.face : this.groups.torso || this.groups.arms;
        if (!wanted) this.dropSlot(run, kind);
        else if (!run.slots[kind]) void this.load(run, kind);
      }
    }

    async load(run, kind) {
      const slot = {controller: new AbortController(), detector: null, busy: false, lastSample: -Infinity};
      run.slots[kind] = slot;
      try {
        const api = kind === "face" ? window.PortraitFaceDetector : window.PortraitPoseDetector;
        const detector = await api.create({signal: slot.controller.signal});
        if (this.run !== run || run.slots[kind] !== slot) { detector.close(); return; }
        slot.detector = detector;
        if (!run.announced) { run.announced = true; this.onReady(); }
      } catch (error) {
        if (this.run !== run || run.slots[kind] !== slot) return;
        const label = kind === "face" ? "面部" : "身体";
        slot.error = /webgl/i.test(error.message) ? label + "识别需要 WebGL。请启用图形加速后重新启动。"
          : label + "识别模型载入失败。请重新启动，或通过本机预览服务打开。";
        console.warn(slot.error, error);
      }
      this.summarize(run);
    }

    schedule(run) {
      if (this.run !== run) return;
      const next = time => {
        run.frame = null;
        if (this.run !== run) return;
        const video = this.video;
        if (video.readyState >= 2 && video.videoWidth && video.currentTime !== run.lastFrame) {
          run.lastFrame = video.currentTime;
          for (const kind of ["face", "pose"]) {
            const slot = run.slots[kind];
            const interval = kind === "face" ? 50 : 65;
            if (slot?.detector && !slot.error && !slot.busy && time - slot.lastSample >= interval)
              void this.sample(run, kind, slot, time);
          }
        }
        this.schedule(run);
      };
      run.frame = run.videoFrames ? this.video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
    }

    async sample(run, kind, slot, time) {
      slot.busy = true;
      slot.lastSample = time;
      try {
        const result = await slot.detector.detect(this.video, time);
        if (this.run !== run || run.slots[kind] !== slot) return;
        const options = {width: this.video.videoWidth, height: this.video.videoHeight, mirror: true};
        const now = performance.now();
        if (kind === "face") {
          if (this.engine.setFaceLandmarks(result.faceLandmarks?.[0] || null, options)) run.seen.face = now;
        } else {
          Object.assign(options, {worldLandmarks: result.worldLandmarks?.[0], torso: this.groups.torso, arms: this.groups.arms});
          this.engine.setBodyLandmarks(result.landmarks?.[0] || null, options);
          const found = this.engine.getBodyTrackingStatus();
          if (this.groups.torso && found.torso) run.seen.torso = now;
          if (this.groups.arms && found.arms) run.seen.arms = now;
        }
      } catch (error) {
        if (this.run !== run || run.slots[kind] !== slot) return;
        this.dropSlot(run, kind);
        run.slots[kind] = {error: (kind === "face" ? "面部" : "身体") + "识别已中断。请重新启动捕捉。", controller: new AbortController()};
        console.warn(run.slots[kind].error, error);
      } finally {
        slot.busy = false;
      }
      this.summarize(run);
    }

    calibrate() {
      const run = this.run;
      if (!run || this.state !== "tracking") return;
      const status = this.publishGroups();
      const face = status.face === "tracking", torso = status.torso === "tracking";
      const good = [], missing = [];
      if (face) {
        if (this.engine.calibrateFace()) { good.push("脸部"); run.calibrated.face = true; }
        else missing.push("请正视镜头，睁眼并放松嘴唇");
      }
      if (torso) {
        if (this.engine.calibrateBody()) { good.push("躯干"); run.calibrated.torso = true; }
        else missing.push("请让双肩清楚入镜");
      }
      run.feedback = [good.length ? "已校准" + good.join("、") : "", ...missing].filter(Boolean).join("。");
      run.feedbackUntil = run.feedback ? performance.now() + 2400 : 0;
      this.summarize(run);
    }
  }

  window.PortraitCameraSession = CameraSession;
})();
