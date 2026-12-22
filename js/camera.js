import { GIZMO_POSE_LINKS, MANNEQUIN } from "./config.js";
import { dom, cam, view, clamp, normalizeAz, profileFromAz, profileLabel, shouldUse3D, syncCoordUsed } from "./state.js";

function matRotY(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
}

function matRotX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [[1, 0, 0], [0, c, -s], [0, s, c]];
}

function matMul(A, B) {
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    }
  }
  return out;
}

function matMulVec(M, v) {
  return {
    x: M[0][0] * v.x + M[0][1] * v.y + M[0][2] * v.z,
    y: M[1][0] * v.x + M[1][1] * v.y + M[1][2] * v.z,
    z: M[2][0] * v.x + M[2][1] * v.y + M[2][2] * v.z
  };
}

function projectPoint(v, cx, cy, scale, camDist) {
  const denom = Math.max(0.4, camDist - v.z);
  const k = scale / denom;
  return { x: cx + v.x * k, y: cy - v.y * k, z: v.z, k };
}

function getLiveGizmoPoints() {
  const wp = view.targetWorldRot;
  if (!wp || wp.length < 29) return null;
  const hipMidX = (wp[23].x + wp[24].x) * 0.5;
  const hipMidY = (wp[23].y + wp[24].y) * 0.5;
  const hipMidZ = (wp[23].z + wp[24].z) * 0.5;
  let maxR = 0.45;
  const usedIds = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  for (const id of usedIds) {
    const p = wp[id];
    if (!p) continue;
    const d = Math.hypot(p.x - hipMidX, p.y - hipMidY, p.z - hipMidZ);
    if (d > maxR) maxR = d;
  }
  const s = 0.92 / maxR;
  return wp.map((p) => ({
    x: (p.x - hipMidX) * s,
    y: -(p.y - hipMidY) * s,
    z: -(p.z - hipMidZ) * s,
    v: p.v === undefined ? 1 : p.v
  }));
}

function drawMiniCameraSphere(g, x, y, r, azDeg, elDeg) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = "rgba(10, 14, 20, 0.72)";
  g.fill();
  g.strokeStyle = "rgba(130, 165, 205, 0.35)";
  g.lineWidth = 1;
  g.stroke();

  const obsMat = matMul(matRotX(22 * Math.PI / 180), matRotY(-28 * Math.PI / 180));
  const proj = (p) => {
    const v = matMulVec(obsMat, p);
    return { x: x + v.x * (r * 0.78), y: y - v.y * (r * 0.78), z: v.z };
  };

  g.beginPath();
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const pt = proj({ x: Math.cos(a), y: 0, z: Math.sin(a) });
    if (i === 0) g.moveTo(pt.x, pt.y);
    else g.lineTo(pt.x, pt.y);
  }
  g.strokeStyle = "rgba(120, 150, 185, 0.3)";
  g.stroke();

  const o = proj({ x: 0, y: 0, z: 0 });
  const fwd = proj({ x: 0, y: 0, z: 0.75 });
  g.beginPath();
  g.moveTo(o.x, o.y);
  g.lineTo(fwd.x, fwd.y);
  g.strokeStyle = "rgba(102, 187, 106, 0.65)";
  g.lineWidth = 1.4;
  g.stroke();

  const az = azDeg * Math.PI / 180;
  const el = elDeg * Math.PI / 180;
  const cp = proj({
    x: -Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: Math.cos(az) * Math.cos(el)
  });

  g.setLineDash([2.5, 2.5]);
  g.beginPath();
  g.moveTo(cp.x, cp.y);
  g.lineTo(o.x, o.y);
  g.strokeStyle = "#4fc3f7";
  g.lineWidth = 1.3;
  g.stroke();
  g.setLineDash([]);

  g.beginPath();
  g.arc(o.x, o.y, 2.5, 0, Math.PI * 2);
  g.fillStyle = "#eef1f5";
  g.fill();

  g.beginPath();
  g.arc(cp.x, cp.y, 4.2, 0, Math.PI * 2);
  g.fillStyle = "#4fc3f7";
  g.fill();
  g.strokeStyle = "#0e1013";
  g.lineWidth = 1.2;
  g.stroke();

  g.fillStyle = "rgba(190, 215, 240, 0.75)";
  g.font = "9px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText("орбіта", x, y + r + 9);
  g.restore();
}

export function drawGizmo() {
  const c = dom.gizmoCanvas;
  const dpr = window.devicePixelRatio || 1;
  const cssW = c.clientWidth || 316;
  const cssH = c.clientHeight || 240;
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (c.width !== pw || c.height !== ph) {
    c.width = pw;
    c.height = ph;
  }
  const g = dom.gizmoCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);

  const cx = cssW * 0.5;
  const cy = cssH * 0.47;
  const scale = Math.min(cssW, cssH) * 1.48;
  const camDist = 4.6;

  const rotMat = matMul(matRotX(cam.el * Math.PI / 180), matRotY(cam.az * Math.PI / 180));
  const tr = (p) => projectPoint(matMulVec(rotMat, p), cx, cy, scale, camDist);

  function drawRing(fn, stroke, dash) {
    g.save();
    g.beginPath();
    g.strokeStyle = stroke;
    g.lineWidth = 1;
    if (dash) g.setLineDash(dash);
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const p = tr(fn(a));
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.stroke();
    g.restore();
  }

  const sphR = 1.46;
  drawRing((a) => ({ x: Math.cos(a) * sphR, y: 0, z: Math.sin(a) * sphR }), "rgba(79, 195, 247, 0.24)");
  drawRing((a) => ({ x: 0, y: Math.sin(a) * sphR, z: Math.cos(a) * sphR }), "rgba(180, 200, 225, 0.14)", [4, 4]);
  drawRing((a) => ({ x: Math.cos(a) * sphR, y: Math.sin(a) * sphR, z: 0 }), "rgba(180, 200, 225, 0.14)", [4, 4]);

  g.save();
  g.strokeStyle = "rgba(140, 160, 185, 0.2)";
  g.lineWidth = 1;
  for (let i = -2; i <= 2; i++) {
    const t = i * 0.5;
    let a = tr({ x: t, y: -1, z: -1 });
    let b = tr({ x: t, y: -1, z: 1 });
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    a = tr({ x: -1, y: -1, z: t });
    b = tr({ x: 1, y: -1, z: t });
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }
  g.restore();

  const cubeVerts = [
    { x: -1, y: -1, z: -1 }, { x: 1, y: -1, z: -1 },
    { x: 1, y: 1, z: -1 },   { x: -1, y: 1, z: -1 },
    { x: -1, y: -1, z: 1 },  { x: 1, y: -1, z: 1 },
    { x: 1, y: 1, z: 1 },    { x: -1, y: 1, z: 1 }
  ].map(tr);
  const cubeEdges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];
  g.save();
  for (const [i, j] of cubeEdges) {
    const p1 = cubeVerts[i];
    const p2 = cubeVerts[j];
    const front = (p1.z + p2.z) * 0.5 > 0;
    g.strokeStyle = front ? "rgba(180, 210, 240, 0.45)" : "rgba(120, 140, 165, 0.22)";
    g.lineWidth = front ? 1.2 : 0.9;
    g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
  }
  g.restore();

  const f0 = tr({ x: 0, y: -0.99, z: 0 });
  const f1 = tr({ x: 0, y: -0.99, z: 1.18 });
  g.save();
  g.strokeStyle = "#66bb6a";
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(f0.x, f0.y); g.lineTo(f1.x, f1.y); g.stroke();
  const ang = Math.atan2(f1.y - f0.y, f1.x - f0.x);
  g.beginPath();
  g.moveTo(f1.x, f1.y);
  g.lineTo(f1.x - 6 * Math.cos(ang - 0.5), f1.y - 6 * Math.sin(ang - 0.5));
  g.lineTo(f1.x - 6 * Math.cos(ang + 0.5), f1.y - 6 * Math.sin(ang + 0.5));
  g.closePath();
  g.fillStyle = "#66bb6a";
  g.fill();
  g.restore();

  const livePts = cam.gizmoView === "live" ? getLiveGizmoPoints() : null;
  if (livePts) {
    g.save();
    g.lineCap = "round";
    for (const [i, j] of GIZMO_POSE_LINKS) {
      if (!livePts[i] || !livePts[j] || livePts[i].v < 0.35 || livePts[j].v < 0.35) continue;
      const a = tr(livePts[i]);
      const b = tr(livePts[j]);
      g.strokeStyle = "#4fc3f7";
      g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    for (const id of [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      const p = livePts[id];
      if (!p || p.v < 0.35) continue;
      const pp = tr(p);
      g.beginPath();
      g.arc(pp.x, pp.y, id === 0 ? 5.5 : 3.1, 0, Math.PI * 2);
      g.fillStyle = id === 0 ? "#80deea" : "#eef1f5";
      g.fill();
    }
    g.restore();
  } else {
    g.save();
    const tor = ["shL", "shR", "hipR", "hipL"].map((k) => tr(MANNEQUIN.pts[k]));
    g.beginPath();
    g.moveTo(tor[0].x, tor[0].y);
    for (let i = 1; i < tor.length; i++) g.lineTo(tor[i].x, tor[i].y);
    g.closePath();
    g.fillStyle = "rgba(79, 195, 247, 0.22)";
    g.fill();

    g.lineCap = "round";
    for (const [k1, k2] of MANNEQUIN.links) {
      const a = tr(MANNEQUIN.pts[k1]);
      const b = tr(MANNEQUIN.pts[k2]);
      const isLeft = k1.endsWith("L") || k2.endsWith("L");
      const isRight = k1.endsWith("R") || k2.endsWith("R");
      g.strokeStyle = isLeft ? "#66bb6a" : (isRight ? "#ffa726" : "#88d4f7");
      g.lineWidth = (k1 === "neck" || k1 === "chest") ? 3.5 : 2.8;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }

    const hd = tr(MANNEQUIN.head);
    const ns = tr(MANNEQUIN.nose);
    g.beginPath();
    g.arc(hd.x, hd.y, Math.max(7, 0.14 * hd.k), 0, Math.PI * 2);
    g.fillStyle = "rgba(210, 232, 250, 0.9)";
    g.fill();
    g.strokeStyle = "#2b4257";
    g.lineWidth = 1.4;
    g.stroke();

    g.beginPath(); g.moveTo(hd.x, hd.y); g.lineTo(ns.x, ns.y);
    g.strokeStyle = "#0e1013"; g.lineWidth = 1.8; g.stroke();
    g.beginPath(); g.arc(ns.x, ns.y, 2.3, 0, Math.PI * 2);
    g.fillStyle = "#66bb6a"; g.fill();

    for (const [k, pt] of Object.entries(MANNEQUIN.pts)) {
      if (k === "toeL" || k === "toeR" || k === "chest" || k === "pelv") continue;
      const pp = tr(pt);
      g.beginPath(); g.arc(pp.x, pp.y, 2.6, 0, Math.PI * 2);
      g.fillStyle = "#eef1f5"; g.fill();
    }

    if (cam.gizmoView === "live") {
      g.fillStyle = "rgba(255, 200, 120, 0.85)";
      g.font = "10.5px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText("Немає 3D-кадру — показую манекен", cx, 16);
    }
    g.restore();
  }

  const faces = [
    { txt: "ПЕРЕД", p: { x: 0, y: 0, z: 1.09 }, col: "#66bb6a" },
    { txt: "СПИНА", p: { x: 0, y: 0, z: -1.09 }, col: "#b0bec5" },
    { txt: "ЛІВО",  p: { x: 1.11, y: 0, z: 0 }, col: "#81c784" },
    { txt: "ПРАВО", p: { x: -1.11, y: 0, z: 0 }, col: "#ffb74d" },
    { txt: "ВЕРХ",  p: { x: 0, y: 1.11, z: 0 }, col: "#4fc3f7" },
    { txt: "НИЗ",   p: { x: 0, y: -1.11, z: 0 }, col: "#90a4ae" }
  ].map((f) => ({ txt: f.txt, col: f.col, pr: tr(f.p) }))
   .sort((a, b) => a.pr.z - b.pr.z);

  g.save();
  g.font = "600 10px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const f of faces) {
    g.globalAlpha = f.pr.z > 0.25 ? 0.96 : (f.pr.z > -0.25 ? 0.6 : 0.3);
    g.fillStyle = "rgba(12, 16, 22, 0.72)";
    const tw = g.measureText(f.txt).width + 8;
    g.fillRect(f.pr.x - tw * 0.5, f.pr.y - 7.5, tw, 15);
    g.fillStyle = f.col;
    g.fillText(f.txt, f.pr.x, f.pr.y + 0.5);
  }
  g.restore();

  drawMiniCameraSphere(g, cssW - 38, 36, 26, cam.az, cam.el);
}

export function updateCameraUi(skipGizmoDraw = false) {
  cam.profile = profileFromAz(cam.az);
  syncCoordUsed();
  const azR = Math.round(cam.az);
  const elR = Math.round(cam.el);
  const pLabel = profileLabel(cam.profile);

  if (cam.auto) {
    const suffix = cam.autoHasData ? pLabel : "Спереду";
    dom.camBtn.textContent = "Камера: Авто (" + suffix + ")";
  } else {
    const parts = [];
    if (Math.abs(azR) <= 4) parts.push("0° спереду");
    else if (Math.abs(azR) >= 175) parts.push("180° ззаду");
    else if (azR > 0) parts.push(azR + "° справа");
    else parts.push(Math.abs(azR) + "° зліва");

    if (elR <= -3) parts.push(elR + "° знизу");
    else if (elR >= 3) parts.push("+" + elR + "° зверху");
    dom.camBtn.textContent = "Камера: " + parts.join(", ");
  }

  dom.gizmoAnglesEl.textContent = azR + "° / " + (elR > 0 ? "+" : "") + elR + "°";
  dom.camAutoInput.checked = cam.auto;

  const use3D = shouldUse3D();
  const pitchTxt = Math.abs(elR) >= 3
    ? (elR < 0 ? " + поправка знизу" : " + поправка зверху")
    : "";
  let modeLine = "";
  if (cam.profile === "front") {
    modeLine = "Спереду" + pitchTxt + " → симетрія, вальгус, перекіс таза/плечей (" + (use3D ? "3D" : "2D") + ")";
  } else if (cam.profile === "back") {
    modeLine = "Ззаду" + pitchTxt + " → дзеркальна симетрія плечей/таза/колін (" + (use3D ? "3D" : "2D") + ")";
  } else if (cam.profile === "diag") {
    modeLine = "Діагональ" + pitchTxt + " → " + (use3D ? "3D-кути" : "2D-кути") + " й базовий контроль глибини/симетрії";
    if (Math.abs(elR) > 35) modeLine += " (можлива похибка при |нахил| > 35°)";
  } else {
    modeLine = "Збоку" + pitchTxt + " → " + (use3D ? "3D-кути" : "2D-кути") + ", найточніша глибина й нахил корпусу";
  }
  dom.gizmoModeInfoEl.textContent = "Режим: " + modeLine;

  for (const btn of dom.gizmoPresetBtns) {
    if (btn.dataset.reset) {
      btn.classList.toggle("is-active", !cam.auto && azR === 0 && elR === 0);
      continue;
    }
    const hasAz = btn.dataset.az !== undefined;
    const hasEl = btn.dataset.el !== undefined;
    let active = false;
    if (!cam.auto) {
      if (hasAz && hasEl) active = Math.abs(azR - Number(btn.dataset.az)) <= 3 && Math.abs(elR - Number(btn.dataset.el)) <= 3;
      else if (hasEl) active = Math.abs(elR - Number(btn.dataset.el)) <= 3;
    }
    btn.classList.toggle("is-active", active);
  }

  if (Math.abs(cam.el) > 30) {
    dom.camWarnEl.hidden = false;
    dom.camWarnEl.textContent = "Камера сильно під кутом (нахил " + (elR > 0 ? "+" : "") + elR +
      "°): застосовано поправку вертикалі, але глибина/завал можуть мати похибку";
  } else {
    dom.camWarnEl.hidden = true;
  }

  const showDepthHint = dom.exerciseSel.value === "squat" && (cam.profile === "front" || cam.profile === "back");
  dom.depthHintEl.hidden = !showDepthHint;
  if (showDepthHint) {
    dom.depthHintEl.textContent = "Для точної оцінки глибини краще знімати збоку або під 45°";
  }

  const effPitch = dom.invertPitchInput.checked ? cam.el : -cam.el;
  dom.pitchDebugEl.textContent = (effPitch > 0 ? "+" : "") + Math.round(effPitch) + "°";
  dom.profileDebugEl.textContent = pLabel;

  if (cam.gizmoOpen && !skipGizmoDraw) drawGizmo();
}

export function setGizmoOpen(open) {
  cam.gizmoOpen = open;
  dom.gizmoPanel.hidden = !open;
  dom.camBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    updateCameraUi(true);
    drawGizmo();
  }
}

// Стан стабілізації авто-ракурсу (скидається коли cam.autoHasData === false)
let autoFrames = 0;
let lockedProfile = null;
let candProfile = null;
let candFrames = 0;

export function updateAutoCamera(pose2D, pose3DRaw) {
  if (!cam.auto || !pose2D) return;
  const lSh = pose2D[11], rSh = pose2D[12], lHip = pose2D[23], rHip = pose2D[24];
  if (!lSh || !rSh || !lHip || !rHip) return;
  if (Math.min(lSh.v, rSh.v, lHip.v, rHip.v) < 0.45) return;

  // Ігноруємо крупний план / вихід з кадру (людина підійшла впритул або таз обрізаний знизу)
  const W = dom.canvas.width || 1;
  const H = dom.canvas.height || 1;
  const shW = Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y);
  if (shW > W * 0.55 || lHip.y > H * 0.96 || rHip.y > H * 0.96) return;

  const torsoLen = Math.hypot(
    (lSh.x + rSh.x) * 0.5 - (lHip.x + rHip.x) * 0.5,
    (lSh.y + rSh.y) * 0.5 - (lHip.y + rHip.y) * 0.5
  );
  if (torsoLen < 20) return;

  const ratio = shW / torsoLen;
  let absAz;
  if (ratio >= 0.56) absAz = 0;
  else if (ratio <= 0.31) absAz = 90;
  else absAz = ((0.56 - ratio) / (0.56 - 0.31)) * 90;

  // MediaPipe інколи завищує видимість обличчя навіть на потилиці — для спини краще ставити «Ззаду» вручну
  const faceVis = (pose2D[0].v + pose2D[2].v + pose2D[5].v) / 3;
  let isBack = faceVis < 0.42;
  if (pose3DRaw && pose3DRaw[0] && pose3DRaw[7] && pose3DRaw[8]) {
    const earMidZ = (pose3DRaw[7].z + pose3DRaw[8].z) * 0.5;
    if (pose3DRaw[0].z > earMidZ + 0.02) isBack = true;
    else if (pose3DRaw[0].z < earMidZ - 0.025 && faceVis >= 0.55) isBack = false;
  }

  let targetAz = 0;
  if (isBack && absAz < 30) {
    targetAz = 180;
  } else if (absAz > 20) {
    const lZ = pose3DRaw ? pose3DRaw[11].z : lSh.z;
    const rZ = pose3DRaw ? pose3DRaw[12].z : rSh.z;
    const sign = (rZ !== undefined && lZ !== undefined && rZ < lZ) ? 1 : -1;
    targetAz = sign * (isBack ? 180 - Math.min(absAz, 60) : absAz);
  }

  if (!cam.autoHasData) {
    cam.autoAzSmoothed = targetAz;
    cam.autoHasData = true;
    autoFrames = 1;
    lockedProfile = profileFromAz(targetAz);
    candProfile = null;
    candFrames = 0;
  } else {
    autoFrames++;
    let diff = targetAz - cam.autoAzSmoothed;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    // Після перших ~0.7 с плавніше тримаємо статичний ракурс, щоб відхилення корпуса не крутило гізмо щоповтору
    const alpha = autoFrames < 20 ? 0.08 : 0.03;
    cam.autoAzSmoothed = normalizeAz(cam.autoAzSmoothed + diff * alpha);

    // Жорсткий гістерезис зміни profile: перемикаємо лише якщо новий ракурс тримається стабільно (~1.5 с)
    const rawProf = profileFromAz(cam.autoAzSmoothed);
    if (autoFrames < 25) {
      lockedProfile = rawProf;
      cam.az = cam.autoAzSmoothed;
      candProfile = null;
      candFrames = 0;
    } else if (rawProf !== lockedProfile) {
      if (candProfile === rawProf) candFrames++;
      else { candProfile = rawProf; candFrames = 1; }
      if (candFrames >= 45) {
        lockedProfile = rawProf;
        cam.az = cam.autoAzSmoothed;
        candProfile = null;
        candFrames = 0;
      }
    } else {
      candProfile = null;
      candFrames = 0;
    }
  }

  if (autoFrames <= 1) cam.az = cam.autoAzSmoothed;
  cam.el = 0;
  updateCameraUi(true); // гізмо перемалюється один раз наприкінці processFrame
  // Зафіксуємо стабілізований profile, щоб updateCameraUi не перемикав 2D↔3D на межі зон посеред повтору
  if (lockedProfile) cam.profile = lockedProfile;
}
