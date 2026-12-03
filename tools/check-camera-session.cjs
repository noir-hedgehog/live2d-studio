// No camera hardware is opened. Exercise the shipped stream/detector coordinator
// with deterministic frame callbacks and permission / inference completions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const settle = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return {promise, resolve};
}
const code = fs.readFileSync(path.join(__dirname, '../camera-session.js'), 'utf8');

function fixture() {
  const tracks = [], slots = {face: [], pose: []}, calls = [], faults = {};
  const media = new EventTarget();
  let clock = 0, callback = null, permission = null;
  const makeStream = () => {
    const track = Object.assign(new EventTarget(), {readyState: 'live',
      getSettings: () => ({}), stop() { this.readyState = 'ended'; }});
    tracks.push(track);
    return {getTracks: () => [track], getVideoTracks: () => [track]};
  };
  media.getUserMedia = async () => {
    if (permission) await permission.promise;
    return makeStream();
  };
  const video = {readyState: 3, videoWidth: 640, videoHeight: 480, currentTime: 0,
    pause() {}, async play() {}, requestVideoFrameCallback(fn) { callback = fn; return 1; },
    cancelVideoFrameCallback() { callback = null; }};
  const window = {};
  for (const [kind, key] of [['face', 'PortraitFaceDetector'], ['pose', 'PortraitPoseDetector']]) {
    window[key] = {async create({signal}) {
      const slot = {closed: false, signal, result: kind === 'face' ? {faceLandmarks: [[]]} : {landmarks: [{}]}};
      slots[kind].push(slot);
      const wait = faults[kind + 'Load'];
      if (wait) await wait.promise;
      return {async detect(v) {
        assert.equal(v, video, 'Both detectors must consume the same video');
        if (faults[kind]) throw Error('fixture ' + kind + ' failure');
        return await slot.result;
      }, close() { slot.closed = true; }};
    }};
  }
  let visible = {torso: false, arms: false};
  const engine = {
    setBodyTrackingGroups(groups) { calls.push(['groups', {...groups}]); },
    setFaceLandmarks(face, options) { calls.push(['face', face, options.mirror]); return !!face; },
    setBodyLandmarks(pose, options) {
      calls.push(['pose', pose, options.torso, options.arms]);
      visible = {torso: !!pose && options.torso, arms: !!pose && options.arms};
    },
    getBodyTrackingStatus() { return visible; },
    calibrateFace() { calls.push(['faceCalibration']); return true; },
    calibrateBody() { calls.push(['poseCalibration']); return true; },
    stopFaceTracking() {}, stopBodyTracking() {},
  };
  vm.runInNewContext(code, {window, navigator: {mediaDevices: media}, AbortController,
    performance: {now: () => clock}, console: {warn() {}}});
  let status;
  const camera = new window.PortraitCameraSession(video, engine, {
    onState() {}, onDevices() {}, onReady() {}, onGroups(_enabled, next) { status = next; },
  });
  return {camera, tracks, slots, calls, faults, get status() { return status; },
    deferPermission() { return permission = deferred(); },
    async frame(dt = 100) { clock += dt; video.currentTime = clock / 1000; callback?.(clock); await settle(); }};
}

(async () => {
  const f = fixture(), {camera, slots, tracks} = f;
  assert.deepEqual([camera.groups.face, camera.groups.torso, camera.groups.arms], [true, true, true]);
  assert.equal(tracks.length, 0);
  camera.setGroup('face', false);
  await camera.start(); await settle();
  await f.frame();
  assert.equal(slots.face.length, 0, 'Body-only start must not load face assets');
  assert.equal(slots.pose.length, 1);
  assert.equal(f.status.torso, 'tracking'); assert.equal(f.status.arms, 'tracking');
  camera.calibrate();
  assert.equal(f.calls.filter(c => c[0] === 'poseCalibration').length, 1);
  assert.equal(f.calls.filter(c => c[0] === 'faceCalibration').length, 0);
  camera.setGroup('torso', false);
  await f.frame();
  assert.equal(slots.pose.length, 1, 'A single pose inference powers arms and torso');
  assert.deepEqual(f.calls.filter(c => c[0] === 'pose').at(-1).slice(2), [false, true]);
  camera.setGroup('face', true);
  await settle(); await f.frame();
  assert.equal(f.status.face, 'tracking'); assert.equal(f.status.arms, 'tracking');
  slots.face[0].result = {faceLandmarks: []};
  await f.frame(400);
  assert.equal(camera.state, 'tracking'); assert.equal(f.status.face, 'searching');
  assert.equal(f.status.arms, 'tracking');
  camera.setGroup('arms', false);
  assert(slots.pose[0].closed); assert.equal(tracks[0].readyState, 'live');
  camera.setGroup('face', false);
  assert(slots.face[0].closed); assert.equal(tracks[0].readyState, 'ended');
  assert.equal(camera.state, 'idle');

  const g = fixture(), delayed = deferred();
  g.faults.faceLoad = delayed;
  await g.camera.start(); await settle(); await g.frame();
  g.camera.setGroup('face', false); delete g.faults.faceLoad;
  g.camera.setGroup('face', true); await settle();
  delayed.resolve(); await settle();
  assert(g.slots.face[0].closed && !g.slots.face[1].closed, 'Late creation cannot replace a new detector');
  const inference = deferred();
  g.slots.pose[0].result = inference.promise;
  await g.frame(); g.camera.setGroup('torso', false); g.camera.setGroup('arms', false);
  const count = g.calls.filter(c => c[0] === 'pose').length;
  inference.resolve({landmarks: [{}]}); await settle();
  assert.equal(g.calls.filter(c => c[0] === 'pose').length, count, 'Ignore inference from a retired slot');
  g.camera.setGroup('arms', true); await settle(); g.faults.face = true; await g.frame();
  assert.equal(g.status.face, 'error'); assert.equal(g.status.arms, 'tracking');
  assert.equal(g.tracks[0].readyState, 'live');
  g.camera.setGroup('face', false); delete g.faults.face; g.camera.setGroup('face', true);
  await settle(); await g.frame(); assert.equal(g.status.face, 'tracking');
  g.camera.stop(); assert(g.slots.pose.every(s => s.closed) && g.slots.face.every(s => s.closed));

  const h = fixture(), grant = h.deferPermission();
  const pending = h.camera.start(); h.camera.stop(); grant.resolve(); await pending;
  assert.equal(h.tracks[0].readyState, 'ended'); assert.equal(h.slots.pose.length + h.slots.face.length, 0);
  console.log('Camera groups, shared pose inference, partial loss, partial errors, cancellation, retry and stream release passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
