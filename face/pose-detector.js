// MediaPipe's detector and landmark graphs share one video timeline. Keep only
// the 33 screen/world points; this portrait does not consume segmentation masks.
(() => {
  'use strict';
  window.PortraitPoseDetector = window.PortraitLandmarker.detector({
    task: 'PoseLandmarker', file: 'pose_landmarker_lite.task', label: '身体追踪检测器',
    options: { numPoses: 1, outputSegmentationMasks: false }
  });
})();
