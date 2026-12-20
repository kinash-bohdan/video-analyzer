import { WASM_URL, BUNDLE_URL, MODELS, TRACK, ROI_CFG } from "./config.js";
import { dom, state, target, view, clamp } from "./state.js";
import { torsoVisibility, nearest, getRoiPixels, roiHandlesOf } from "./geometry.js";
import { resetAnalysis } from "./analyzer.js";
import { setStatus, setTargetInfo, showError } from "./ui.js";

const roiCanvas = document.createElement("canvas");
const roiCtx = roiCanvas.getContext("2d");

function readOptions() {
  const num = (input) => {
    const v = parseFloat(input.value);
    return isNaN(v) ? 0.5 : clamp(v, 0, 1);
  };
  return {
    numPoses: 3,
    minPoseDetectionConfidence: num(dom.detInput),
    minPosePresenceConfidence: num(dom.presInput),
    minTrackingConfidence: num(dom.trackInput)
  };
}

export async function initModel() {
  const token = ++state.initToken;
  const old = state.landmarker;
  state.landmarker = null;
  if (old) {
    try { old.close(); } catch (e) { console.error(e); }
  }
  setStatus("Завантажую модель...");
  try {
    if (!state.mp) {
      state.mp = await import(BUNDLE_URL);
      state.fileset = await state.mp.FilesetResolver.forVisionTasks(WASM_URL);
    }
    const opts = readOptions();
    const create = (delegate) => state.mp.PoseLandmarker.createFromOptions(state.fileset, {
      baseOptions: { modelAssetPath: MODELS[dom.modelSel.value], delegate },
      runningMode: "VIDEO",
      numPoses: opts.numPoses,
      minPoseDetectionConfidence: opts.minPoseDetectionConfidence,
      minPosePresenceConfidence: opts.minPosePresenceConfidence,
      minTrackingConfidence: opts.minTrackingConfidence
    });
    let lm;
    try {
      lm = await create("GPU");
    } catch (gpuErr) {
      console.error("GPU не спрацював, пробую CPU", gpuErr);
      lm = await create("CPU");
    }
    if (token !== state.initToken) { lm.close(); return; }
    state.landmarker = lm;
    state.lastVideoTime = -1;
    if (dom.video.videoWidth) setStatus(dom.video.paused ? "Модель готова, натисни Play" : "Аналіз...");
    else setStatus("Модель готова, обери відео");
  } catch (err) {
    if (token !== state.initToken) return;
    setStatus("Модель не завантажилась");
    showError("Не вдалося завантажити модель: " + (err && err.message ? err.message : err), err);
  }
}

export async function applyThresholds() {
  if (!state.landmarker) return;
  try {
    await state.landmarker.setOptions(readOptions());
    state.lastVideoTime = -1;
  } catch (err) {
    console.error("setOptions не спрацював, перестворюю модель", err);
    initModel();
  }
}

export function detectInRoi(W, H) {
  const r = getRoiPixels(W, H);
  if (roiCanvas.width !== r.sw) roiCanvas.width = r.sw;
  if (roiCanvas.height !== r.sh) roiCanvas.height = r.sh;
  roiCtx.drawImage(dom.video, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);

  state.lastTimestampMs = Math.max(state.lastTimestampMs + 1, Math.round(performance.now()));
  const result = state.landmarker.detectForVideo(roiCanvas, state.lastTimestampMs);

  const poses2D = result.landmarks.map((pose) => pose.map((p) => ({
    x: r.sx + p.x * r.sw,
    y: r.sy + p.y * r.sh,
    z: p.z === undefined ? 0 : p.z,
    v: p.visibility === undefined ? 1 : p.visibility,
    pr: p.presence === undefined ? 1 : p.presence
  })));

  const poses3DRaw = (result.worldLandmarks || []).map((pose, pi) => pose.map((p, ji) => {
    const p2 = poses2D[pi] && poses2D[pi][ji];
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      v: p.visibility !== undefined ? p.visibility : (p2 ? p2.v : 1),
      pr: p.presence !== undefined ? p.presence : (p2 ? p2.pr : 1)
    };
  }));

  return { r, poses2D, poses3DRaw };
}

export function pickTarget(poses, centers, r) {
  if (poses.length === 0) return -1;
  if (!target.locked) {
    if (poses.length === 1 && torsoVisibility(poses[0]) >= TRACK.autoLockMinVis) {
      target.locked = true;
      target.autoLocked = true;
      target.center = centers[0];
      target.skipped = 0;
      state.relaxNext = false;
      return 0;
    }
    return -1;
  }
  const res = nearest(centers, target.center);
  const limit = TRACK.jumpFraction * Math.max(r.sw, r.sh);
  const accept = res.dist <= limit || (state.relaxNext && poses.length === 1) || target.skipped >= TRACK.maxSkip;
  state.relaxNext = false;
  if (!accept) {
    target.skipped++;
    return -1;
  }
  target.skipped = 0;
  target.center = centers[res.idx];
  return res.idx;
}

export function lockTargetAt(p) {
  if (view.centers.length === 0) {
    setTargetInfo("Немає поз для фіксації", "warn");
    return false;
  }
  const pt = { x: p.x * dom.canvas.width, y: p.y * dom.canvas.height };
  const res = nearest(view.centers, pt);
  target.locked = true;
  target.autoLocked = false;
  target.center = view.centers[res.idx];
  target.skipped = 0;
  state.relaxNext = false;
  resetAnalysis();
  view.targetIndex = res.idx;
  setTargetInfo("Ціль зафіксовано вручну", "");
  return true;
}

export function resetTargetState() {
  target.locked = false;
  target.autoLocked = false;
  target.center = null;
  target.skipped = 0;
  state.relaxNext = false;
  view.targetIndex = -1;
  view.targetWorldRot = null;
}

export function toVideoNorm(e) {
  const rect = dom.wrap.getBoundingClientRect();
  return {
    x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
    y: clamp((e.clientY - rect.top) / rect.height, 0, 1)
  };
}

export function hitTestRoi(e, box) {
  if (!box) return { mode: "outside", cursor: "crosshair" };
  const rect = dom.wrap.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;

  for (const h of roiHandlesOf(box)) {
    const hx = h.x * rect.width;
    const hy = h.y * rect.height;
    if (Math.hypot(px - hx, py - hy) <= ROI_CFG.handleRadiusPx) {
      return { mode: h.id, cursor: h.cursor };
    }
  }
  const nx = px / rect.width;
  const ny = py / rect.height;
  if (nx >= box.x && nx <= box.x + box.w && ny >= box.y && ny <= box.y + box.h) {
    return { mode: "move", cursor: "move" };
  }
  return { mode: "outside", cursor: "crosshair" };
}
