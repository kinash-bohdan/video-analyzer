import { FILTER, TRACK, JOINT, jointIdx } from "./config.js";
import { dom, state, autoSide, clamp } from "./state.js";

export function calcAngle2D(a, b, c) {
  const angA = Math.atan2(a.y - b.y, a.x - b.x);
  const angC = Math.atan2(c.y - b.y, c.x - b.x);
  let deg = Math.abs(angA - angC) * 180 / Math.PI;
  if (deg > 180) deg = 360 - deg;
  return deg;
}

export function calcAngle3D(a, b, c) {
  const ux = a.x - b.x, uy = a.y - b.y, uz = a.z - b.z;
  const vx = c.x - b.x, vy = c.y - b.y, vz = c.z - b.z;
  const lu = Math.hypot(ux, uy, uz);
  const lv = Math.hypot(vx, vy, vz);
  if (lu < 1e-6 || lv < 1e-6) return 0;
  const cos = clamp((ux * vx + uy * vy + uz * vz) / (lu * lv), -1, 1);
  return Math.acos(cos) * 180 / Math.PI;
}

export function rotatePitch3D(pose3, pitchDeg) {
  if (!pose3) return null;
  const rad = pitchDeg * Math.PI / 180;
  if (Math.abs(rad) < 1e-4) return pose3;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return pose3.map((p) => ({
    x: p.x,
    y: p.y * c - p.z * s,
    z: p.y * s + p.z * c,
    v: p.v,
    pr: p.pr
  }));
}

export function torsoCenter(pose) {
  const ids = [11, 12, 23, 24];
  let sx = 0, sy = 0;
  for (const i of ids) { sx += pose[i].x; sy += pose[i].y; }
  return { x: sx / ids.length, y: sy / ids.length };
}

export function torsoVisibility(pose) {
  const ids = [11, 12, 23, 24];
  let s = 0;
  for (const i of ids) s += pose[i].v;
  return s / ids.length;
}

export function nearest(centers, pt) {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = Math.hypot(centers[i].x - pt.x, centers[i].y - pt.y);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { idx: best, dist: bestDist };
}

export function getRoiPixels(W, H) {
  const roi = state.roi;
  if (!roi) return { sx: 0, sy: 0, sw: W, sh: H };
  const sx = clamp(Math.round(roi.x * W), 0, W - 32);
  const sy = clamp(Math.round(roi.y * H), 0, H - 32);
  const sw = clamp(Math.round(roi.w * W), 32, W - sx);
  const sh = clamp(Math.round(roi.h * H), 32, H - sy);
  return { sx, sy, sw, sh };
}

export function roiHandlesOf(box) {
  const x0 = box.x, y0 = box.y, x1 = box.x + box.w, y1 = box.y + box.h;
  const mx = x0 + box.w * 0.5, my = y0 + box.h * 0.5;
  return [
    { id: "nw", x: x0, y: y0, cursor: "nwse-resize" },
    { id: "n",  x: mx, y: y0, cursor: "ns-resize" },
    { id: "ne", x: x1, y: y0, cursor: "nesw-resize" },
    { id: "e",  x: x1, y: my, cursor: "ew-resize" },
    { id: "se", x: x1, y: y1, cursor: "nwse-resize" },
    { id: "s",  x: mx, y: y1, cursor: "ns-resize" },
    { id: "sw", x: x0, y: y1, cursor: "nesw-resize" },
    { id: "w",  x: x0, y: my, cursor: "ew-resize" }
  ];
}

export function pointOk2D(p, W, H) {
  if (!p) return false;
  if (p.v < FILTER.minVisibility || p.pr < FILTER.minPresence) return false;
  const mx = W * 0.05;
  const my = H * 0.05;
  return p.x >= -mx && p.x <= W + mx && p.y >= -my && p.y <= H + my;
}

export function pointOk3D(p) {
  if (!p) return false;
  return p.v >= FILTER.minVisibility && p.pr >= FILTER.minPresence;
}

export function pointOk(p, use3D, W, H) {
  return use3D ? pointOk3D(p) : pointOk2D(p, W, H);
}

export function allOk(names, J, use3D, W, H) {
  for (const n of names) {
    if (!pointOk(J[n], use3D, W, H)) return false;
  }
  return true;
}

export function jointsOf(pose, side) {
  const J = {};
  for (const name of Object.keys(JOINT)) J[name] = pose[jointIdx(name, side)];
  return J;
}

export function computeSideFeatures(pose2D, poseCalc, side, use3D, W, H) {
  const J = jointsOf(poseCalc, side);
  const J2 = jointsOf(pose2D, side);
  const angFn = use3D ? calcAngle3D : calcAngle2D;
  const f = {
    hip: null, knee: null, elbow: null, shoulder: null, neck: null,
    lean: null, backLean: null, hipY: null, shY: null,
    depth: null, forearmTilt: null, forearmTiltX: null,
    wristBelowShFrac: null, torsoLen: null
  };

  if (allOk(["shoulder", "hip", "knee"], J, use3D, W, H)) f.hip = angFn(J.shoulder, J.hip, J.knee);
  if (allOk(["hip", "knee", "ankle"], J, use3D, W, H)) f.knee = angFn(J.hip, J.knee, J.ankle);
  if (allOk(["shoulder", "elbow", "wrist"], J, use3D, W, H)) f.elbow = angFn(J.shoulder, J.elbow, J.wrist);
  // Кут у плечі (лікоть – плече – таз): показує реальне приведення плеча до корпусу (роботу широчайших)
  if (allOk(["elbow", "shoulder", "hip"], J, use3D, W, H)) f.shoulder = angFn(J.elbow, J.shoulder, J.hip);
  if (allOk(["ear", "shoulder", "hip"], J, use3D, W, H)) f.neck = angFn(J.ear, J.shoulder, J.hip);

  if (allOk(["shoulder", "hip"], J, use3D, W, H)) {
    const dx = J.shoulder.x - J.hip.x;
    const dy = J.hip.y - J.shoulder.y;
    const dz = use3D ? (J.shoulder.z - J.hip.z) : 0;
    f.torsoLen = use3D ? Math.hypot(dx, dy, dz) : Math.hypot(dx, dy);
    f.lean = Math.atan2(use3D ? Math.hypot(dx, dz) : Math.abs(dx), dy) * 180 / Math.PI;
    f.hipY = J.hip.y;
    f.shY = J.shoulder.y;

    if (pointOk(J.knee, use3D, W, H)) {
      if (use3D) {
        const fx = J.knee.x - J.hip.x;
        const fz = J.knee.z - J.hip.z;
        const fl = Math.hypot(fx, fz);
        if (fl > 0.08) {
          const backComp = -(dx * fx + dz * fz) / fl;
          f.backLean = backComp > 0 ? Math.atan2(backComp, Math.max(0.01, dy)) * 180 / Math.PI : 0;
        }
      } else {
        const dir = J.knee.x - J.hip.x;
        if (Math.abs(dir) > 12) {
          const backComp = -(dx * Math.sign(dir));
          f.backLean = backComp > 0 ? Math.atan2(backComp, Math.max(1, dy)) * 180 / Math.PI : 0;
        }
      }
    }
  }

  if (allOk(["hip", "knee"], J, use3D, W, H)) {
    const thigh = use3D
      ? Math.hypot(J.hip.x - J.knee.x, J.hip.y - J.knee.y, J.hip.z - J.knee.z)
      : Math.hypot(J.hip.x - J.knee.x, J.hip.y - J.knee.y);
    if (thigh > 0) f.depth = (J.hip.y - J.knee.y) / thigh;
  }

  if (allOk(["elbow", "wrist"], J, use3D, W, H)) {
    const dx = J.wrist.x - J.elbow.x;
    const dy = Math.abs(J.wrist.y - J.elbow.y);
    const dz = use3D ? (J.wrist.z - J.elbow.z) : 0;
    f.forearmTilt = Math.atan2(use3D ? Math.hypot(dx, dz) : Math.abs(dx), dy) * 180 / Math.PI;
  }

  if (allOk(["elbow", "wrist"], J2, false, W, H)) {
    const dx2 = Math.abs(J2.wrist.x - J2.elbow.x);
    const dy2 = Math.max(1, Math.abs(J2.wrist.y - J2.elbow.y));
    f.forearmTiltX = Math.atan2(dx2, dy2) * 180 / Math.PI;
  }

  if (allOk(["shoulder", "wrist"], J, use3D, W, H) && f.torsoLen && f.torsoLen > 0) {
    f.wristBelowShFrac = (J.wrist.y - J.shoulder.y) / f.torsoLen;
  }
  return f;
}

export function computeBilateralSnapshot(pose, use3D, W, H, profile) {
  const JL = jointsOf(pose, "left");
  const JR = jointsOf(pose, "right");
  const shOk = pointOk(JL.shoulder, use3D, W, H) && pointOk(JR.shoulder, use3D, W, H);
  const shW = shOk ? Math.hypot(JL.shoulder.x - JR.shoulder.x, JL.shoulder.y - JR.shoulder.y) : 0;
  const minShW = use3D ? 0.12 : 24;
  if (!shOk || shW < minShW) return null;

  const snap = {
    shW,
    shDeltaY: (JL.shoulder.y - JR.shoulder.y) / shW,
    hipDeltaY: null,
    hipShiftX: null,
    kneeToAnkleRatio: null,
    wristDeltaY: null,
    earShDistAvg: null,
    wristAboveNoseFrac: null
  };

  if (pointOk(JL.hip, use3D, W, H) && pointOk(JR.hip, use3D, W, H)) {
    snap.hipDeltaY = (JL.hip.y - JR.hip.y) / shW;
    if (pointOk(JL.ankle, use3D, W, H) && pointOk(JR.ankle, use3D, W, H)) {
      const midHipX = (JL.hip.x + JR.hip.x) * 0.5;
      const midAnkX = (JL.ankle.x + JR.ankle.x) * 0.5;
      snap.hipShiftX = (midHipX - midAnkX) / shW;
    }
  }

  if (pointOk(JL.knee, use3D, W, H) && pointOk(JR.knee, use3D, W, H) &&
      pointOk(JL.ankle, use3D, W, H) && pointOk(JR.ankle, use3D, W, H)) {
    const kDist = Math.abs(JL.knee.x - JR.knee.x);
    const aDist = Math.abs(JL.ankle.x - JR.ankle.x);
    if (aDist > shW * 0.22) snap.kneeToAnkleRatio = kDist / aDist;
  }

  if (pointOk(JL.wrist, use3D, W, H) && pointOk(JR.wrist, use3D, W, H)) {
    snap.wristDeltaY = (JL.wrist.y - JR.wrist.y) / shW;
    const nose = pose[0];
    if (profile === "front" && pointOk(nose, use3D, W, H) && pointOk(JL.hip, use3D, W, H) && pointOk(JR.hip, use3D, W, H)) {
      const midWristY = (JL.wrist.y + JR.wrist.y) * 0.5;
      const midShY = (JL.shoulder.y + JR.shoulder.y) * 0.5;
      const midHipY = (JL.hip.y + JR.hip.y) * 0.5;
      const tLen = Math.max(use3D ? 0.15 : 25, Math.abs(midHipY - midShY));
      snap.wristAboveNoseFrac = (nose.y - midWristY) / tLen;
    }
  }

  let eSum = 0, eN = 0;
  if (pointOk(JL.ear, use3D, W, H)) { eSum += Math.abs(JL.shoulder.y - JL.ear.y) / shW; eN++; }
  if (pointOk(JR.ear, use3D, W, H)) { eSum += Math.abs(JR.shoulder.y - JR.ear.y) / shW; eN++; }
  if (eN > 0) snap.earShDistAvg = eSum / eN;

  return snap;
}

export function buildFrameFeatures(pose2D, poseCalc, mode, use3D, W, H, rules) {
  if (mode !== "both") {
    const f = computeSideFeatures(pose2D, poseCalc, mode, use3D, W, H);
    f.kneeDiff = null;
    f.elbowDiff = null;
    f.weakElbow = null;
    f.weakElbowSide = null;
    return { f, ok: allOk(rules.needed, jointsOf(poseCalc, mode), use3D, W, H) };
  }

  const fL = computeSideFeatures(pose2D, poseCalc, "left", use3D, W, H);
  const fR = computeSideFeatures(pose2D, poseCalc, "right", use3D, W, H);
  const avg = (a, b) => (a !== null && b !== null) ? (a + b) * 0.5 : (a !== null ? a : b);
  const maxOrOne = (a, b) => (a !== null && b !== null) ? Math.max(a, b) : avg(a, b);

  const f = {
    hip: avg(fL.hip, fR.hip),
    knee: avg(fL.knee, fR.knee),
    elbow: avg(fL.elbow, fR.elbow),
    shoulder: avg(fL.shoulder, fR.shoulder),
    neck: avg(fL.neck, fR.neck),
    lean: avg(fL.lean, fR.lean),
    backLean: avg(fL.backLean, fR.backLean),
    hipY: avg(fL.hipY, fR.hipY),
    shY: avg(fL.shY, fR.shY),
    depth: avg(fL.depth, fR.depth),
    forearmTilt: maxOrOne(fL.forearmTilt, fR.forearmTilt),
    forearmTiltX: maxOrOne(fL.forearmTiltX, fR.forearmTiltX),
    wristBelowShFrac: avg(fL.wristBelowShFrac, fR.wristBelowShFrac),
    torsoLen: avg(fL.torsoLen, fR.torsoLen),
    kneeDiff: (fL.knee !== null && fR.knee !== null) ? Math.abs(fL.knee - fR.knee) : null,
    elbowDiff: (fL.elbow !== null && fR.elbow !== null) ? Math.abs(fL.elbow - fR.elbow) : null,
    weakElbow: null,
    weakElbowSide: null
  };

  if (fL.elbow !== null && fR.elbow !== null) {
    if (fL.elbow <= fR.elbow) { f.weakElbow = fL.elbow; f.weakElbowSide = "left"; }
    else { f.weakElbow = fR.elbow; f.weakElbowSide = "right"; }
  }

  return { f, ok: f[rules.mainAngle] !== null };
}

export function getCalibBase(use3D) {
  const c = state.calib;
  if (!c || c.exercise !== dom.exerciseSel.value) return null;
  return use3D ? (c.d3 || c.d2) : (c.d2 || c.d3);
}

export function smoothVal(key, v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  const prev = state.emaFeat[key];
  state.emaFeat[key] = (prev === undefined) ? v : FILTER.emaAlpha * v + (1 - FILTER.emaAlpha) * prev;
  return state.emaFeat[key];
}

export function velocities() {
  if (state.hist.length < 2 || state.bodyScale <= 0) return null;
  const last = state.hist[state.hist.length - 1];
  let ref = null;
  for (const e of state.hist) {
    if (last.t - e.t <= 0.3) { ref = e; break; }
  }
  if (!ref) return null;
  const dt = last.t - ref.t;
  if (dt < 0.12) return null;
  return {
    hipUp: (ref.hipY - last.hipY) / dt / state.bodyScale,
    shUp: (ref.shY - last.shY) / dt / state.bodyScale,
    leanRate: (last.lean - ref.lean) / dt
  };
}

export function chooseSideMode(pose2D, rules, profile) {
  const sel = dom.sideSel.value;
  if (sel === "both") return { mode: "both", ready: true };
  if (sel === "left" || sel === "right") return { mode: sel, ready: true };
  if (profile === "front" || profile === "back") return { mode: "both", ready: true };
  if (autoSide.chosen) return { mode: autoSide.chosen, ready: true };

  function vis(s) {
    let sum = 0;
    for (const n of rules.needed) sum += pose2D[jointIdx(n, s)].v;
    return sum / rules.needed.length;
  }
  autoSide.sumL += vis("left");
  autoSide.sumR += vis("right");
  autoSide.n++;
  const mL = autoSide.sumL / autoSide.n;
  const mR = autoSide.sumR / autoSide.n;
  const provisional = mL >= mR ? "left" : "right";
  if (autoSide.n >= TRACK.sideCalibFrames || Math.abs(mL - mR) > 0.3) {
    autoSide.chosen = provisional;
    return { mode: provisional, ready: true };
  }
  return { mode: provisional, ready: false };
}
