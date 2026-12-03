(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const preview = byId("preview");
  const canvas = byId("portrait");
  const playback = byId("playback");
  const tracking = byId("tracking");
  const strength = byId("strength");
  const fullscreen = byId("fullscreen");
  const reset = byId("reset");
  const actions = [...document.querySelectorAll("[data-action]")];
  const views = [...document.querySelectorAll("[data-view]")];
  const tabs = [...document.querySelectorAll(".mode-tabs [role=tab]")];
  const postureButtons = [...document.querySelectorAll("[data-posture]")];
  const supportButtons = [...document.querySelectorAll("[data-support]")];
  const posture = {release: 0, lowerFar: 0, lowerNear: 0, support: 0};
  const upperWindow = new URLSearchParams(location.search).get("window") === "upper";
  const cameraPanel = byId("camera-panel");
  let camera;
  let microphone, apiBinding;
  if (upperWindow) {
    document.documentElement.classList.add("upper-window");
    document.title = "白裙少女 · 半身预览";
    preview.append(cameraPanel);
    byId("return-studio").hidden = false;
    preview.querySelector(".stage-label").lastChild.textContent = "半身预览";
  }
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const defaultStrength = 65;
  let engine;
  let playing;
  let firing;
  let actionTimer;

  function setIcon(button, id) {
    button.querySelector("use").setAttribute("href", "#" + id);
  }

  function reflectPlayback(value) {
    if (playing === value) return;
    playing = value;
    setIcon(playback, value ? "i-pause" : "i-play");
    const label = value ? "暂停动画" : "播放动画";
    playback.setAttribute("aria-label", label);
    playback.title = label + "（空格键）";
    byId("playback-label").textContent = value ? "播放中" : "已暂停";
  }

  function play(value) {
    engine.setPlaying(value);
    reflectPlayback(value);
  }

  function setStrength(value) {
    strength.value = String(value);
    byId("strength-value").value = value + "%";
    strength.style.setProperty("--fill", value + "%");
    engine.setStrength(value / 100);
  }

  function setTracking(value) {
    tracking.setAttribute("aria-checked", String(value));
    engine.setTracking(value);
  }

  function frameUpperWindow() {
    if (!upperWindow || !engine || engine.viewName !== "upper") return;
    const box = canvas.getBoundingClientRect();
    const upper = window.PortraitRig.views.upper;
    if (box.width && box.height) engine.setZoom(Math.max(1, upper.width * box.height / (upper.height * box.width)));
  }

  function setView(id) {
    preview.classList.toggle("close-up", id !== "full");
    for (const view of views) {
      view.setAttribute("aria-pressed", String(view.dataset.view === id));
    }
    engine.setView(id);
    frameUpperWindow();
  }

  const axisDefinitions = {
    head: [
      ["headYaw", "左右转向", "向左看", "向右看"],
      ["headPitch", "俯仰", "抬头", "低头"],
      ["headRoll", "侧倾", "向左倾", "向右倾"],
    ],
    waist: [
      ["chestYaw", "胸廓转向", "向左转", "向右转", 10],
      ["waistYaw", "左右转体", "向左转", "向右转"],
      ["waistPitch", "前后俯仰", "后仰", "前倾"],
      ["waistRoll", "左右侧倾", "向左倾", "向右倾"],
    ],
    far: [
      ["clavicleFar", "右肩升降", "沉肩", "耸肩", [6, 11]],
      ["shoulderFar", "右臂摆动", "逆时针", "顺时针"],
      ["shoulderTwistFar", "右肩旋转", "内旋", "外旋", 32],
      ["elbowFar", "右肘屈伸", "伸直", "屈曲"],
      ["wristFar", "右腕偏转", "逆时针", "顺时针"],
    ],
    near: [
      ["clavicleNear", "左肩升降", "沉肩", "耸肩", [6, 11]],
      ["shoulderNear", "左臂摆动", "逆时针", "顺时针"],
      ["shoulderTwistNear", "左肩旋转", "内旋", "外旋", 32],
      ["elbowNear", "左肘屈伸", "伸直", "屈曲"],
      ["wristNear", "左腕偏转", "逆时针", "顺时针"],
    ],
    legFar: [
      ["hipYawFar", "右髋旋转", "内旋", "外旋", 14],
      ["kneeFlexFar", "右膝屈伸", "伸直", "屈膝"],
      ["anklePitchFar", "右踝俯仰", "落踵", "提踵"],
    ],
    legNear: [
      ["hipYawNear", "左髋旋转", "内旋", "外旋", 14],
      ["kneeFlexNear", "左膝屈伸", "伸直", "屈膝"],
      ["anklePitchNear", "左踝俯仰", "落踵", "提踵"],
    ],
  };
  const jointGroups = [...document.querySelectorAll("[data-joint-group]")];
  const axes = [];
  let activeGroup = "head";

  function createAxes() {
    const container = byId("joint-controls");
    for (const [group, definitions] of Object.entries(axisDefinitions)) {
      for (const [name, title, negative, positive, rangeDegrees] of definitions) {
        const row = byId("axis-template").content.firstElementChild.cloneNode(true);
        const range = row.querySelector("input");
        const label = row.querySelector("label");
        const readout = row.querySelector("output");
        const clear = row.querySelector("button");
        const [left, right] = row.querySelectorAll(".axis-directions span");
        const degrees = rangeDegrees ?? window.PortraitSpine?.manualDegrees?.[name];
        const [negativeDegrees, positiveDegrees] = Array.isArray(degrees) ? degrees : [degrees, degrees];
        const groupLabel = jointGroups.find(button => button.dataset.jointGroup === group).textContent;
        left.textContent = negative + (negativeDegrees ? " " + negativeDegrees + "°" : " −100%");
        right.textContent = positive + (positiveDegrees ? " " + positiveDegrees + "°" : " +100%");
        range.dataset.joint = name;
        range.id = "joint-" + name;
        label.htmlFor = range.id;
        label.textContent = title;
        readout.setAttribute("for", range.id);
        range.setAttribute("aria-label", group === "head" || group === "waist" ? groupLabel + title : title);
        clear.setAttribute("aria-label", title + "归零");
        function reflect() {
          const value = Number(range.value);
          const fill = (value + 100) / 2;
          range.style.setProperty("--low", Math.min(50, fill) + "%");
          range.style.setProperty("--high", Math.max(50, fill) + "%");
          const limit = value < 0 ? negativeDegrees : positiveDegrees;
          const magnitude = limit ? Number((Math.abs(value) * limit / 100).toFixed(1)) + "°" : Math.abs(value) + "%";
          readout.value = (value > 0 ? "+" : value < 0 ? "−" : "") + magnitude;
          range.setAttribute("aria-valuetext", value ? (value < 0 ? negative : positive) + magnitude : "原位");
          clear.disabled = value === 0;
        }
        function apply() {
          engine.setJoint(name, Number(range.value) / 100);
          reflect();
        }
        range.addEventListener("input", apply);
        clear.addEventListener("click", () => { range.value = "0"; apply(); });
        reflect();
        row.hidden = group !== activeGroup;
        container.appendChild(row);
        axes.push({group, row, range, reflect});
      }
    }
  }

  function reflectGripLimit() {
    const visible = !posture.release && activeGroup === "near";
    byId("grip-limit").hidden = !visible;
    for (const axis of axes) {
      if (axis.group === "near" && visible) axis.range.setAttribute("aria-describedby", "grip-limit");
      else axis.range.removeAttribute("aria-describedby");
    }
  }

  function selectGroup(group) {
    activeGroup = group;
    for (const button of jointGroups) button.setAttribute("aria-pressed", String(button.dataset.jointGroup === group));
    for (const axis of axes) axis.row.hidden = axis.group !== group;
    reflectGripLimit();
  }

  createAxes();
  for (const button of jointGroups) button.addEventListener("click", () => selectGroup(button.dataset.jointGroup));

  const partSelect = byId("part-select");
  const partRange = byId("part-pose");
  const partClear = byId("part-clear");
  const partValues = new Map();
  function reflectPart() {
    const value = partValues.get(partSelect.value) || 0;
    const percent = value + "%";
    partRange.value = String(value);
    partRange.style.setProperty("--fill", percent);
    byId("part-pose-label").textContent = partSelect.selectedOptions[0].textContent + "幅度";
    partRange.setAttribute("aria-valuetext", percent);
    byId("part-readout").value = percent;
    partClear.disabled = value === 0;
  }
  const openHandParts = ["nearOffer", "nearOpen", "nearTurn"];
  function setPart(value) {
    const option = partSelect.selectedOptions[0];
    if (value > 0 && openHandParts.includes(option.value) && !posture.release) {
      setPosture("release", 1);
    }
    engine.setPart(option.value, value / 100);
    partValues.set(option.value, value);
    if (value) option.label = option.textContent + " · " + value + "%";
    else option.removeAttribute("label");
    reflectPart();
  }
  partSelect.addEventListener("change", reflectPart);
  partRange.addEventListener("input", () => setPart(Number(partRange.value)));
  partClear.addEventListener("click", () => setPart(0));

  function selectTab(active) {
    for (const tab of tabs) {
      const selected = tab === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = !selected;
    }
  }

  function reflectPosture() {
    const labels = {
      release: posture.release ? ["松开", "重新提起"] : ["提起", "松开裙摆"],
      lowerFar: posture.lowerFar ? ["垂下", "恢复伸手"] : ["伸出", "垂下右臂"],
      lowerNear: posture.lowerNear ? ["垂下", "抬回左臂"] : [posture.release ? "抬起" : "提裙", "垂下左臂"],
    };
    for (const button of postureButtons) {
      const name = button.dataset.posture;
      const [state, action] = labels[name];
      byId("state-" + name).textContent = state;
      button.textContent = action;
      button.dataset.active = String(Boolean(posture[name]));
    }
    for (const button of supportButtons) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.support) === posture.support));
    }
    byId("support-study").dataset.side = String(posture.support);
    byId("study-caption").textContent = posture.support === 0
      ? "从左到右依次为左腿承重、右脚点地、右腿承重、左脚点地。"
      : (posture.support < 0 ? "画面左腿承重" : "画面右腿承重") + "。左图放松站立，右图由另一只脚提踵点地。";
    reflectGripLimit();
  }

  function writePosture(name, value) {
    if (posture[name] === value) return;
    engine.setPosture(name, value);
    posture[name] = value;
  }

  function setPosture(name, value) {
    if (name === 'support') {
      // A support button chooses a complete standing pose. Individual arm
      // and hem controls may then be adjusted on top of that pose.
      engine.setPosture(name,value);
      Object.assign(posture,engine.motion.posture);
      if (!value) {
        clearAction();
        partValues.clear();
        for (const option of partSelect.options) option.removeAttribute("label");
        reflectPart();
        for (const axis of axes) {axis.range.value="0";axis.reflect();}
      }
      reflectPosture();
      return;
    }
    // Lowering the gripping hand first releases the hem. Re-gripping brings the
    // same arm up, without changing the outstretched arm or the supporting leg.
    if (name === "lowerNear" && value) writePosture("release", 1);
    if (name === "release" && !value) {
      writePosture("lowerNear", 0);
      for (const name of openHandParts) {
        partValues.delete(name);
        partSelect.querySelector('option[value="' + name + '"]').removeAttribute("label");
      }
      reflectPart();
    }
    writePosture(name, value);
    reflectPosture();
  }

  const takeReview=byId("take-review"),takeFrame=byId("take-frame"),marks=byId("take-marks");
  let reviewName=null,shownFrame=-1;
  function reflectTake(take) {
    takeReview.hidden=!take;
    if(!take) {reviewName=null;shownFrame=-1;return;}
    const clip=window.PortraitActions.clips[take.name];
    const max=Math.round(clip.duration*window.PortraitActions.fps);
    if(reviewName!==take.name) {
      reviewName=take.name;
      shownFrame=-1;
      takeFrame.max=max;
      const action=actions.find(button=>button.dataset.action===take.name);
      byId("take-label").textContent=action.querySelector("span").textContent+"分镜";
      marks.replaceChildren(...clip.markers.map(({frame,label})=>{
        const button=document.createElement("button");
        button.type="button";button.textContent=label;button.dataset.frame=frame;
        button.title=label+" · 第 "+frame+" 帧";
        button.addEventListener("click",()=>engine.seekFrame(frame));
        return button;
      }));
    }
    const frame=Math.round(take.age*window.PortraitActions.fps);
    const playLabel=frame>=max?"重播":playing?"暂停":"播放";
    if(byId("take-play").textContent!==playLabel) byId("take-play").textContent=playLabel;
    if(frame===shownFrame) return;
    shownFrame=frame;
    takeFrame.value=frame;
    byId("take-readout").value=frame+" / "+max+" 帧";
    const current=clip.markers.filter(m=>m.frame<=frame).at(-1);
    takeFrame.setAttribute("aria-valuetext",current.label+"，第 "+frame+" 帧");
    for(const button of marks.children) button.setAttribute("aria-current",String(Number(button.dataset.frame)===current.frame));
    byId("frame-back").disabled=frame<=0;
    byId("frame-next").disabled=frame>=max;
  }
  byId("take-play").addEventListener("click",()=>{
    if(shownFrame>=Number(takeFrame.max)) { engine.seekFrame(0); play(true); }
    else play(!playing);
  });
  byId("frame-back").addEventListener("click",()=>engine.seekFrame(shownFrame-1));
  byId("frame-next").addEventListener("click",()=>engine.seekFrame(shownFrame+1));
  takeFrame.addEventListener("input",()=>engine.seekFrame(Number(takeFrame.value)));

  function clearAction() {
    clearTimeout(actionTimer);
    if (firing) delete firing.dataset.firing;
    firing = null;
  }

  function trigger(button) {
    if (!engine) return;
    clearAction();
    if (!playing) play(true);
    engine.trigger(button.dataset.action);
    firing = button;
    button.dataset.firing = "true";
    byId("announcement").textContent = "已触发" + button.querySelector("span").textContent;
    actionTimer = setTimeout(clearAction, 700);
  }

  function setDefaults() {
    clearAction();
    setStrength(defaultStrength);
    setTracking(true);
    // Called only on a fresh player or after engine.reset() cleared its pose.
    for (const name of Object.keys(posture)) posture[name] = 0;
    reflectPosture();
    partValues.clear();
    for (const option of partSelect.options) option.removeAttribute("label");
    partSelect.value = "mouthOpen";
    reflectPart();
    for (const axis of axes) {
      axis.range.value = "0";
      axis.reflect();
    }
    selectGroup("head");
    setView(upperWindow ? "upper" : "full");
    play(!reducedMotion.matches);
  }

  function openReviewLink(search) {
    const query=new URLSearchParams(search);
    const name=query.get("action");
    const button=actions.find(item=>item.dataset.action===name);
    const side=query.get("support");
    const hasStance=side==="left" || side==="right" || side==="original";
    const axis=axes.find(item=>item.range.dataset.joint===query.get("joint"));
    const value=Number(query.get("value"));
    const hasAxis=axis && query.has("value") && Number.isFinite(value);
    const editSkeleton=query.get("edit")==="1";
    const view=query.get("view");
    if(!upperWindow && views.some(item=>item.dataset.view===view)) setView(view);
    if(!button && !hasStance && !hasAxis && !editSkeleton) return;
    if(hasStance || hasAxis) play(false);
    if(hasStance) {
      setPosture("support",side==="left"?-1:side==="right"?1:0);
      if(query.get("reference")==="1") byId("support-study").open=true;
    }
    if(hasAxis){
      selectGroup(axis.group);
      axis.range.value=String(Math.max(-100,Math.min(100,value)));
      axis.range.dispatchEvent(new Event("input"));
    }
    selectTab(byId(button?"tab-actions":hasAxis?"tab-adjust":"tab-postures"));
    if(query.get("skeleton")==="1") byId("support-toggle").click();
    if(editSkeleton) byId("handle-toggle").click();
    if(!button) return;
    trigger(button);
    if(query.has("frame")) {
      const frame=Number(query.get("frame"));
      if(Number.isFinite(frame)) engine.seekFrame(frame);
    }
  }

  function isExpanded() {
    return document.fullscreenElement === preview || preview.classList.contains("expanded");
  }

  function reflectFullscreen() {
    const expanded = isExpanded();
    const label = expanded ? "退出全屏" : "全屏预览";
    setIcon(fullscreen, expanded ? "i-leave" : "i-full");
    fullscreen.setAttribute("aria-label", label);
    fullscreen.title = label;
  }

  function expandInPage(expanded) {
    preview.classList.toggle("expanded", expanded);
    document.body.classList.toggle("has-expanded", expanded);
    reflectFullscreen();
  }

  async function toggleFullscreen() {
    if (preview.classList.contains("expanded")) {
      expandInPage(false);
    } else if (document.fullscreenElement === preview) {
      await document.exitFullscreen();
    } else if (preview.requestFullscreen && document.fullscreenEnabled) {
      try {
        await preview.requestFullscreen();
      } catch {
        expandInPage(true);
      }
    } else {
      expandInPage(true);
    }
  }

  fullscreen.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", reflectFullscreen);
  playback.addEventListener("click", () => play(!playing));
  tracking.addEventListener("click", () => setTracking(tracking.getAttribute("aria-checked") !== "true"));
  strength.addEventListener("input", () => setStrength(Number(strength.value)));
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      const next = {ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
        Home: 0, End: tabs.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      tabs[next].focus();
      selectTab(tabs[next]);
    });
  }
  for (const button of postureButtons) {
    const name = button.dataset.posture;
    button.addEventListener("click", () => setPosture(name, posture[name] ? 0 : 1));
  }
  for (const button of supportButtons) {
    button.addEventListener("click", () => setPosture("support", Number(button.dataset.support)));
  }
  for (const view of views) view.addEventListener("click", () => setView(view.dataset.view));
  for (const button of actions) button.addEventListener("click", () => trigger(button));
  reset.addEventListener("click", () => {
    camera?.stop();
    engine.reset();
    setDefaults();
    byId("announcement").textContent = "已恢复默认设置";
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && preview.classList.contains("expanded")) {
      expandInPage(false);
      return;
    }
    if (!engine || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.target.closest("input, textarea, select, [contenteditable='true']")) return;
    if (event.code === "Space" && !event.target.closest("button, a")) {
      event.preventDefault();
      play(!playing);
    } else {
      const button = actions.find((item) => item.getAttribute("aria-keyshortcuts").toLowerCase() === event.key.toLowerCase());
      if (button) {
        event.preventDefault();
        trigger(button);
      }
    }
  });

  byId("retry").addEventListener("click", () => window.location.reload());
  byId("show-alignment").addEventListener("click", () => byId("alignment-dialog").showModal());

  const cameraStart = byId("camera-start"), cameraStop = byId("camera-stop");
  const cameraCalibrate = byId("camera-calibrate"), cameraDevice = byId("camera-device");
  const captureGroups = [...document.querySelectorAll("[data-capture]")];
  const groupStatusLabels = {idle: "", off: "", loading: "准备中", tracking: "跟随中", searching: "寻找中", error: "异常"};
  function reflectCalibration(state) {
    const face = byId("camera-face"), torso = byId("camera-torso");
    const running = state === "tracking" || state === "searching";
    cameraCalibrate.hidden = !running || (!face.checked && !torso.checked);
    cameraCalibrate.disabled = !running || (face.parentElement.dataset.status !== "tracking" && torso.parentElement.dataset.status !== "tracking");
    cameraCalibrate.textContent = face.checked && torso.checked ? "校准姿势" : face.checked ? "校准正脸" : "校准躯干";
  }
  function reflectCaptureGroups(groups, statuses) {
    for (const checkbox of captureGroups) {
      const key = checkbox.dataset.capture;
      checkbox.checked = groups[key];
      checkbox.parentElement.dataset.status = statuses[key];
      byId("camera-" + key + "-state").textContent = groupStatusLabels[statuses[key]];
    }
    cameraStart.disabled = !Object.values(groups).some(Boolean);
    reflectCalibration(cameraPanel.dataset.state);
  }
  for (const checkbox of captureGroups) {
    checkbox.addEventListener("change", () => camera?.setGroup(checkbox.dataset.capture, checkbox.checked));
  }
  function reflectCamera(state, message) {
    cameraPanel.dataset.state = state;
    byId("camera-status").textContent = message;
    const off = state === "idle" || state === "error";
    cameraStart.hidden = !off;
    cameraStart.textContent = state === "error" ? "重新启动" : "启动捕捉";
    reflectCalibration(state);
    cameraStop.hidden = off;
    cameraStop.textContent = state === "requesting" || state === "loading" ? "取消启动" : "停止捕捉";
    cameraDevice.disabled = state === "requesting";
  }
  function listCameras(devices, activeId) {
    cameraDevice.replaceChildren(...devices.map((item, index) => {
      const option = document.createElement("option");
      option.value = item.deviceId;
      option.textContent = item.label || "摄像头 " + (index + 1);
      return option;
    }));
    if (activeId) cameraDevice.value = activeId;
    byId("camera-device-row").hidden = devices.length < 2;
  }
  cameraStart.addEventListener("click", () => camera?.start());
  cameraStop.addEventListener("click", () => { camera?.stop(); cameraStart.focus(); });
  cameraCalibrate.addEventListener("click", () => camera?.calibrate());
  cameraDevice.addEventListener("change", () => camera?.start(cameraDevice.value));
  window.addEventListener("pagehide", () => { camera?.stop();microphone?.stop();apiBinding?.dispose(); });
  window.addEventListener("pageshow", event => {
    if(event.persisted&&engine)apiBinding=window.PortraitAPI.install(engine,{changed:reflectPerformance});
  });
  let savedIdleAmplitude;
  function reflectPerformance() {
    byId("idle-motion").checked=engine.idleEnabled;
    const amplitude=Math.round(engine.idleAmplitude*100);
    byId("idle-amplitude").value=String(amplitude);
    byId("idle-amplitude-value").value=amplitude+"%";
    if(savedIdleAmplitude!==amplitude) {
      savedIdleAmplitude=amplitude;
      try { localStorage.setItem("live2d.idleAmplitude",String(engine.idleAmplitude)); } catch {}
    }
    byId("expression-select").value=engine.liveFace?.expression?.name||"";
  }
  byId("idle-amplitude").addEventListener("input",event=>{
    engine?.setIdleAmplitude(Number(event.target.value)/100);if(engine)reflectPerformance();
  });
  byId("idle-motion").addEventListener("change",event=>engine?.setIdle(event.target.checked));
  byId("expression-select").addEventListener("change",event=>{
    if(event.target.value)engine?.setExpression(event.target.value);
    else engine?.clearExpression();
  });
  byId("microphone-start").addEventListener("click",()=>microphone?.start());
  byId("microphone-stop").addEventListener("click",()=>microphone?.stop());
  byId("microphone-gain").addEventListener("input",event=>microphone?.setGain(Number(event.target.value)));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && camera?.run) camera.stop("页面已转到后台，摄像头已关闭。");
  });
  byId("open-upper").addEventListener("click", event => {
    if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const popup = window.open(event.currentTarget.href, "portrait-upper", "popup,width=760,height=820,resizable=yes");
    if (popup) {
      popup.opener = null;
      popup.focus();
      event.preventDefault();
    }
  });

  async function initialize() {
    const firstTexture = window.CHARACTER_MODEL?.parts?.[0]?.src;
    if (location.protocol === "file:" && firstTexture && !/^[a-z][a-z\d+.-]*:/i.test(firstTexture)) {
      const offlinePage = new URL("preview.html", location.href);
      if (offlinePage.pathname !== location.pathname) {
        offlinePage.search = location.search;
        offlinePage.hash = location.hash;
        location.replace(offlinePage.href);
        return;
      }
    }
    try {
      engine = await window.PortraitEngine.create(canvas, {
        onFrame: (frame) => {
          if (engine) window.PortraitSupportView.draw(engine);
          if (engine && typeof frame.playing === "boolean") { reflectPlayback(frame.playing); reflectTake(frame.take); }
          if(engine)reflectPerformance();
        },
      });
      try {
        const saved=localStorage.getItem("live2d.idleAmplitude");
        if(saved!==null&&Number.isFinite(Number(saved))&&Number(saved)>=0&&Number(saved)<=1)engine.setIdleAmplitude(Number(saved));
      } catch {}
      window.PortraitSupportView.attach(engine);
      camera = new window.PortraitCameraSession(byId("camera-input"), engine, {
        onState: reflectCamera,
        onDevices: listCameras,
        onGroups: reflectCaptureGroups,
        onReady: () => {
          if (engine.viewName === "full") setView("upper");
        },
      });
      setDefaults();
      microphone=new window.PortraitMicrophone.Microphone(engine,(state,message)=>{
        const running=state==="requesting"||state==="listening";
        byId("microphone-start").hidden=running;byId("microphone-stop").hidden=!running;
        byId("microphone-stop").textContent=state==="requesting"?"取消启动":"关闭麦克风";
        byId("microphone-status").textContent=message;
      },level=>{byId("microphone-level").value=level;});
      apiBinding=window.PortraitAPI.install(engine,{changed:reflectPerformance});
      if (upperWindow) new ResizeObserver(frameUpperWindow).observe(canvas);
      const controls = [playback, tracking, strength, reset, cameraStart, byId("idle-amplitude"),byId("idle-motion"),byId("expression-select"),byId("microphone-start"), ...captureGroups, partSelect, partRange, ...axes.map(axis => axis.range),
        ...views, ...actions, ...postureButtons, ...supportButtons];
      for (const control of controls) control.disabled = false;
      byId("engine-state").dataset.state = "ready";
      byId("engine-label").textContent = "引擎就绪";
      openReviewLink(location.search);
    } catch (error) {
      console.error("模型载入失败", error);
      byId("engine-state").dataset.state = "error";
      byId("engine-label").textContent = "载入失败";
      byId("playback-label").textContent = "未就绪";
      byId("error-detail").textContent = "请确认模型和引擎文件可正常读取。";
      byId("load-error").hidden = false;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
