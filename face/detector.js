// A private canvas belongs to each detector. Only the current video frame is
// handed to MediaPipe; the renderer and camera stream keep their own lifetimes.
(() => {
  'use strict';
  const scriptURL = document.currentScript?.src;
  const projectURL = scriptURL ? new URL('../', scriptURL) : new URL('.', document.baseURI);
  const vendor = 'vendor/mediapipe/';
  let pendingCreation = Promise.resolve();

  function checkSignal(signal) {
    if (signal?.aborted) throw signal.reason || new DOMException('追踪启动已取消', 'AbortError');
  }

  function resolveAsset(path) {
    const embedded = window.PORTRAIT_CAPTURE_ASSETS;
    return embedded ? embedded.resolve(path) : new URL(path, projectURL).href;
  }

  async function modelBytes(file, signal) {
    const path = vendor + file;
    const embedded = window.PORTRAIT_CAPTURE_ASSETS;
    if (embedded) return embedded.bytes(path);
    const response = await fetch(resolveAsset(path), { signal });
    if (!response.ok) throw new Error(`无法读取本地追踪模型（HTTP ${response.status}）`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async function createDetector(spec, signal) {
    checkSignal(signal);
    const [sdk, model] = await Promise.all([import(await resolveAsset(vendor + 'vision_bundle.mjs')), modelBytes(spec.file, signal)]);
    checkSignal(signal);
    const wasm = vendor + 'wasm/vision_wasm_' + (await sdk.FilesetResolver.isSimdSupported() ? 'internal' : 'nosimd_internal');
    const [wasmLoaderPath, wasmBinaryPath] = await Promise.all([resolveAsset(wasm + '.js'), resolveAsset(wasm + '.wasm')]);
    checkSignal(signal);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) throw new Error(spec.label + '需要 WebGL，请在浏览器中启用图形加速');
    let task;
    let closed = false;
    let previousTimestamp = -1;
    function close() {
      if (closed) return;
      closed = true;
      signal?.removeEventListener('abort', close);
      try { task?.close(); }
      finally {
        task = null;
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.width = canvas.height = 1;
      }
    }
    try {
      task = await sdk[spec.task].createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
        canvas,
        baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
        runningMode: 'VIDEO', ...spec.options
      });
      checkSignal(signal);
      signal?.addEventListener('abort', close, { once: true });
      return {
        detect(frame, timestamp = performance.now()) {
          if (closed) throw new DOMException(spec.label + '已关闭', 'InvalidStateError');
          if (!Number.isFinite(timestamp)) throw new TypeError('检测帧时间必须为有限的毫秒数');
          // Camera restarts or seeking a video must not move the graph clock backwards.
          previousTimestamp = Math.max(0, Math.floor(timestamp), previousTimestamp + 1);
          return task.detectForVideo(frame, previousTimestamp);
        },
        close
      };
    } catch (error) {
      close();
      throw error;
    }
  }

  function detector(spec) {
    return {
      create({ signal } = {}) {
        // The official loader briefly installs ModuleFactory on window. Share
        // the queue across face and body, including cancelled starts.
        const ready = pendingCreation.then(() => createDetector(spec, signal));
        pendingCreation = ready.then(() => {}, () => {});
        return ready;
      }
    };
  }

  window.PortraitLandmarker = { detector };
  window.PortraitFaceDetector = detector({
    task: 'FaceLandmarker', file: 'face_landmarker.task', label: '面捕检测器',
    options: { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true }
  });
})();
