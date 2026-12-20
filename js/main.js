import { ROI_CFG } from "./config.js";
import { dom, state, cam, target, view, clamp, normalizeAz, profileLabel } from "./state.js";
import { curRules } from "./rules/index.js";
import { torsoCenter, rotatePitch3D } from "./geometry.js";
import { drawGizmo, updateCameraUi, setGizmoOpen, updateAutoCamera } from "./camera.js";
import {
  resetMachine,
  resetTemporal,
  resetAnalysis,
  finalizeTopRule,
  enterTop,
  finishRep,
  phaseText,
  sampleAt,
  analyzeFrame,
  calibrateCurrentFrame,
  clearCalibration
} from "./analyzer.js";
import {
  ERR_TO_METRIC,
  renderMetricChips,
  setStatus,
  setTargetInfo,
  showError,
  clearError,
  setConf,
  updateLabels,
  render,
  drawGraph,
  graphSeek,
  updateErrBox,
  seekTo,
  renderTables,
  fitWrap,
  setRoiUi
} from "./ui.js";
import {
  initModel,
  applyThresholds,
  detectInRoi,
  pickTarget,
  lockTargetAt,
  resetTargetState,
  toVideoNorm,
  hitTestRoi
} from "./tracker.js";

// ====== ОБРОБКА КАДРУ ТА ГОЛОВНИЙ ЦИКЛ ======
function processFrame(previewOnly) {
  const W = dom.canvas.width;
  const H = dom.canvas.height;
  const { r, poses2D, poses3DRaw } = detectInRoi(W, H);

  view.poses = poses2D;
  view.centers = poses2D.map(torsoCenter);
  view.selPts = [];
  view.targetIndex = pickTarget(poses2D, view.centers, r);

  if (poses2D.length === 0) {
    view.targetWorldRot = null;
    setTargetInfo("Людину не знайдено. Спробуй інший ROI або іншу модель", "warn");
    setConf("");
    render();
    if (cam.gizmoOpen) drawGizmo();
    return;
  }

  if (view.targetIndex < 0) {
    view.targetWorldRot = null;
    if (!target.locked) {
      if (poses2D.length > 1) setTargetInfo("Клікни по собі на відео, щоб зафіксувати трекер", "hint");
      else setTargetInfo("Людину видно погано. Зміни зону або ракурс", "warn");
    } else {
      setTargetInfo("Пропуск кадру: різкий стрибок цілі (" + target.skipped + ")", "warn");
    }
    setConf("");
    render();
    if (cam.gizmoOpen) drawGizmo();
    return;
  }

  const pose2D = poses2D[view.targetIndex];
  const pose3DRaw = poses3DRaw[view.targetIndex] || null;

  updateAutoCamera(pose2D, pose3DRaw);

  const appliedPitch = dom.invertPitchInput.checked ? cam.el : -cam.el;
  const pose3DRot = pose3DRaw ? rotatePitch3D(pose3DRaw, appliedPitch) : null;
  view.targetWorldRot = pose3DRot;

  setTargetInfo(
    target.autoLocked
      ? "Ціль захоплено автоматично. Не та людина? Клікни по потрібній."
      : "Ціль зафіксовано вручну",
    ""
  );

  const t = dom.video.currentTime;
  const res = analyzeFrame(t, pose2D, pose3DRot, W, H, previewOnly);

  // Для вертикальної тяги велике число та назву веде активна вкладка (renderMetricChips у ui.js)
  const isPd = dom.exerciseSel.value === "pulldown";
  if (res.status === "ok" || res.status === "calib") {
    if (!isPd) dom.angleEl.textContent = Math.round(res.angle) + "°";
    dom.angleEl.style.color = "";
  } else if (res.angle === null) {
    if (!isPd) dom.angleEl.textContent = "—";
    dom.angleEl.style.color = "#ffa726";
  } else {
    dom.angleEl.style.color = "#ffa726";
  }
  setConf(res.status === "ok" ? "ok" : res.status);

  const sideLbl = res.sideMode === "both" ? "Обидві (симетрія)"
    : (res.sideMode === "left" ? "Ліва" : "Права");
  dom.sideInfoEl.textContent = "Сторона: " + sideLbl + (dom.sideSel.value === "auto" ? " (авто)" : "");
  dom.coordInfoEl.textContent = "Координати: " + (res.use3D ? "3D world" : "2D") +
    " · " + profileLabel(cam.profile) +
    (Math.abs(appliedPitch) >= 2 ? " · pitch " + (appliedPitch > 0 ? "+" : "") + Math.round(appliedPitch) + "°" : "");

  const smp = sampleAt(t);
  dom.phaseEl.textContent = smp ? smp.ph : (previewOnly && res.angle !== null ? phaseText(t, res.angle, curRules()) : "—");

  render();
  if (cam.gizmoOpen) drawGizmo();
}

function runPausedPreview() {
  if (!dom.video.paused || !state.landmarker || !dom.video.videoWidth || dom.video.readyState < 2) return;
  try {
    processFrame(true);
  } catch (err) {
    showError("Помилка обробки кадру: " + (err && err.message ? err.message : err), err);
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  drawGraph();
  updateErrBox();
  renderMetricChips();
  // Оновлюємо мигання на паузі, якщо активний фокус помилки
  if (state.focusErrKey && now < state.focusErrUntil && dom.video.paused && view.poses.length > 0) {
    render();
  }
  if (state.uiDirty && now - state.lastUiT > 150) {
    renderTables();
    state.uiDirty = false;
    state.lastUiT = now;
  }
  if (!state.landmarker || !dom.video.videoWidth || dom.video.readyState < 2) return;
  if (dom.video.currentTime === state.lastVideoTime) return;
  state.lastVideoTime = dom.video.currentTime;
  try {
    processFrame(false);
  } catch (err) {
    showError("Помилка обробки відео: " + (err && err.message ? err.message : err), err);
  }
}

// ====== СПІЛЬНІ ОБРОБНИКИ ROI ТА КАМЕРИ ======
function notifyRoiUpdated() {
  state.relaxNext = true;
  target.skipped = 0;
  state.lastVideoTime = -1;
  setRoiUi();
  render();
  runPausedPreview();
}

function finishRoiEdit() {
  state.roiEditMode = false;
  state.roiDrag = null;
  setRoiUi();
  setStatus(dom.video.paused ? "Пауза" : "Аналіз...");
  notifyRoiUpdated();
}

function onCameraSettingChange() {
  resetTemporal();
  updateCameraUi();
  runPausedPreview();
}

function applyManualCamera(az, el) {
  cam.auto = false;
  if (az !== null && az !== undefined) cam.az = normalizeAz(az);
  if (el !== null && el !== undefined) cam.el = clamp(el, -65, 65);
  onCameraSettingChange();
}

// ====== ГЛОБАЛЬНІ ПОМИЛКИ ======
window.addEventListener("error", (e) => showError("Помилка: " + e.message, e.error));
window.addEventListener("unhandledrejection", (e) => {
  showError("Помилка: " + (e.reason && e.reason.message ? e.reason.message : e.reason), e.reason);
});

// ====== ГРАФІК, ЧІПИ ФОКУСУ, ФІЛЬТРИ, ЖУРНАЛ ======
dom.waveCanvas.addEventListener("pointerdown", (e) => {
  state.graphDrag = true;
  dom.waveCanvas.setPointerCapture(e.pointerId);
  graphSeek(e);
});
dom.waveCanvas.addEventListener("pointermove", (e) => { if (state.graphDrag) graphSeek(e); });
dom.waveCanvas.addEventListener("pointerup", () => { state.graphDrag = false; });
dom.waveCanvas.addEventListener("pointercancel", () => { state.graphDrag = false; });

dom.metricChipsEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-metric]");
  if (!btn) return;
  state.focusMetric = btn.dataset.metric;
  renderMetricChips();
  drawGraph();
});

dom.logFiltersEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-filter]");
  if (!btn) return;
  state.logFilter = btn.dataset.filter;
  state.uiDirty = true;
});

dom.expandLogBtn.addEventListener("click", () => {
  const open = dom.logCardEl.classList.toggle("expanded");
  dom.expandLogBtn.textContent = open ? "Згорнути" : "Розгорнути";
});

dom.repsBody.addEventListener("click", (e) => {
  const tr = e.target.closest("tr");
  if (tr && tr.dataset.t !== undefined) seekTo(parseFloat(tr.dataset.t), false);
});

dom.logBox.addEventListener("click", (e) => {
  const row = e.target.closest(".logrow");
  if (!row || row.dataset.t === undefined) return;
  const key = row.dataset.key;
  const rep = Number(row.dataset.rep);
  if (ERR_TO_METRIC[key]) state.focusMetric = ERR_TO_METRIC[key];
  state.focusErrKey = key;
  state.focusErrRep = rep;
  state.focusErrUntil = performance.now() + 3500;
  seekTo(parseFloat(row.dataset.t), true);
  renderMetricChips();
  state.uiDirty = true;
});

// ====== ПОДІЇ ROI (8 РУЧОК) ======
dom.hit.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !dom.video.videoWidth) return;
  dom.hit.setPointerCapture(e.pointerId);
  const p = toVideoNorm(e);

  if (!state.roiEditMode) {
    state.roiDrag = { mode: "click", startX: e.clientX, startY: e.clientY, startNorm: p, moved: false };
    return;
  }

  const ht = hitTestRoi(e, state.roi);
  state.roiDrag = {
    mode: ht.mode === "outside" ? "new" : ht.mode,
    startX: e.clientX,
    startY: e.clientY,
    startNorm: p,
    orig: state.roi ? { ...state.roi } : null,
    moved: false,
    preview: null
  };
});

dom.hit.addEventListener("pointermove", (e) => {
  const d = state.roiDrag;
  if (!d) {
    if (state.roiEditMode) dom.hit.style.cursor = hitTestRoi(e, state.roi).cursor;
    return;
  }

  const distPx = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
  if (!d.moved && distPx > (d.mode === "new" ? ROI_CFG.newDragPx : 2)) {
    d.moved = true;
  }
  if (!state.roiEditMode || !d.moved) return;

  const p = toVideoNorm(e);
  if (d.mode === "new") {
    d.preview = {
      x: Math.min(d.startNorm.x, p.x),
      y: Math.min(d.startNorm.y, p.y),
      w: Math.abs(p.x - d.startNorm.x),
      h: Math.abs(p.y - d.startNorm.y)
    };
    render();
    return;
  }

  const o = d.orig;
  if (!o) return;
  const dx = p.x - d.startNorm.x;
  const dy = p.y - d.startNorm.y;

  if (d.mode === "move") {
    state.roi = {
      x: clamp(o.x + dx, 0, 1 - o.w),
      y: clamp(o.y + dy, 0, 1 - o.h),
      w: o.w,
      h: o.h
    };
    render();
    return;
  }

  let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
  const minS = ROI_CFG.minSize;
  if (d.mode.includes("w")) x0 = clamp(o.x + dx, 0, x1 - minS);
  if (d.mode.includes("e")) x1 = clamp(o.x + o.w + dx, x0 + minS, 1);
  if (d.mode.includes("n")) y0 = clamp(o.y + dy, 0, y1 - minS);
  if (d.mode.includes("s")) y1 = clamp(o.y + o.h + dy, y0 + minS, 1);
  state.roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  render();
});

dom.hit.addEventListener("pointerup", () => {
  const d = state.roiDrag;
  if (!d) return;
  state.roiDrag = null;

  if (!state.roiEditMode) {
    if (!d.moved && lockTargetAt(d.startNorm)) runPausedPreview();
    return;
  }

  if (d.mode === "new") {
    if (d.moved && d.preview) {
      if (d.preview.w >= ROI_CFG.minSize && d.preview.h >= ROI_CFG.minSize) {
        state.roi = d.preview;
        notifyRoiUpdated();
      } else {
        setTargetInfo("Зона занадто мала (мінімум 10% × 10%)", "warn");
        render();
      }
    }
    return;
  }

  if (d.moved) notifyRoiUpdated();
});

dom.hit.addEventListener("pointercancel", () => {
  state.roiDrag = null;
  render();
});

dom.roiBtn.addEventListener("click", () => {
  if (state.roiEditMode) { finishRoiEdit(); return; }
  state.roiEditMode = true;
  setRoiUi();
  setStatus(state.roi
    ? "Редагування ROI: тягни за ручки або переміщуй рамку"
    : "Зона (ROI): протягни рамку навколо себе");
  render();
});

dom.roiDoneBtn.addEventListener("click", finishRoiEdit);

dom.clearRoiBtn.addEventListener("click", () => {
  state.roi = null;
  state.roiEditMode = false;
  state.roiDrag = null;
  setStatus(dom.video.paused ? "Пауза" : "Аналіз...");
  notifyRoiUpdated();
});

// ====== ПОДІЇ 3D-ГІЗМО КАМЕРИ ======
dom.camBtn.addEventListener("click", () => setGizmoOpen(!cam.gizmoOpen));
dom.gizmoDoneBtn.addEventListener("click", () => setGizmoOpen(false));

dom.gizmoViewMannequinBtn.addEventListener("click", () => {
  cam.gizmoView = "mannequin";
  dom.gizmoViewMannequinBtn.classList.add("is-active");
  dom.gizmoViewLiveBtn.classList.remove("is-active");
  drawGizmo();
});

dom.gizmoViewLiveBtn.addEventListener("click", () => {
  cam.gizmoView = "live";
  dom.gizmoViewLiveBtn.classList.add("is-active");
  dom.gizmoViewMannequinBtn.classList.remove("is-active");
  drawGizmo();
});

dom.gizmoCanvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  dom.gizmoCanvas.setPointerCapture(e.pointerId);
  cam.gizmoDrag = { x: e.clientX, y: e.clientY, az: cam.az, el: cam.el };
  if (cam.auto) { cam.auto = false; updateCameraUi(); }
});

dom.gizmoCanvas.addEventListener("pointermove", (e) => {
  if (!cam.gizmoDrag) return;
  cam.az = normalizeAz(cam.gizmoDrag.az + (e.clientX - cam.gizmoDrag.x) * 0.65);
  cam.el = clamp(cam.gizmoDrag.el + (e.clientY - cam.gizmoDrag.y) * 0.48, -65, 65);
  updateCameraUi();
});

function endGizmoDrag() {
  if (!cam.gizmoDrag) return;
  cam.gizmoDrag = null;
  resetTemporal();
  runPausedPreview();
}
dom.gizmoCanvas.addEventListener("pointerup", endGizmoDrag);
dom.gizmoCanvas.addEventListener("pointercancel", endGizmoDrag);

for (const btn of dom.gizmoPresetBtns) {
  btn.addEventListener("click", () => {
    if (btn.dataset.reset) { applyManualCamera(0, 0); return; }
    const az = btn.dataset.az !== undefined ? Number(btn.dataset.az) : null;
    const el = btn.dataset.el !== undefined ? Number(btn.dataset.el) : null;
    applyManualCamera(az, el);
  });
}

dom.camAutoInput.addEventListener("change", () => {
  cam.auto = dom.camAutoInput.checked;
  if (cam.auto) cam.autoHasData = false;
  onCameraSettingChange();
});
dom.coordModeSel.addEventListener("change", onCameraSettingChange);
dom.invertPitchInput.addEventListener("change", onCameraSettingChange);

// ====== КАЛІБРУВАННЯ, СКИД, КЛАВІШІ, РЕСАЙЗ ======
dom.calibBtn.addEventListener("click", () => calibrateCurrentFrame(setTargetInfo));

dom.resetTrackerBtn.addEventListener("click", () => {
  resetTargetState();
  resetAnalysis();
  clearCalibration();
  view.poses = [];
  view.centers = [];
  view.selPts = [];
  updateLabels();
  setTargetInfo("Трекер і статистику скинуто", "");
  render();
  if (cam.gizmoOpen) drawGizmo();
});

document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
  if (e.key === "Escape" && cam.gizmoOpen) { setGizmoOpen(false); return; }
  if (e.key === "Enter" && state.roiEditMode && tag !== "input" && tag !== "select" && tag !== "textarea") {
    e.preventDefault();
    finishRoiEdit();
  }
});

window.addEventListener("resize", () => {
  fitWrap();
  render();
  if (cam.gizmoOpen) drawGizmo();
});

// ====== ВІДЕО ТА ПЕРЕМИКАЧІ ======
dom.fileInput.addEventListener("change", () => {
  const file = dom.fileInput.files[0];
  if (!file) return;
  clearError();
  if (state.currentUrl) URL.revokeObjectURL(state.currentUrl);
  state.currentUrl = URL.createObjectURL(file);

  state.roi = null;
  state.roiEditMode = false;
  state.roiDrag = null;
  cam.autoHasData = false;
  resetTargetState();
  resetAnalysis();
  clearCalibration();
  view.poses = [];
  view.centers = [];
  view.selPts = [];
  updateLabels();
  setRoiUi();
  setTargetInfo("", "");
  render();

  dom.video.src = state.currentUrl;
  dom.video.load();
});

dom.video.addEventListener("loadedmetadata", () => {
  dom.canvas.width = dom.video.videoWidth;
  dom.canvas.height = dom.video.videoHeight;
  fitWrap();
  state.lastVideoTime = -1;
  setStatus(state.landmarker ? "Відео завантажено, натисни Play" : "Відео завантажено, чекаю модель...");
});

dom.video.addEventListener("play", () => { if (state.landmarker && !state.roiEditMode) setStatus("Аналіз..."); });
dom.video.addEventListener("pause", () => { if (state.landmarker && !state.roiEditMode) setStatus("Пауза"); });
dom.video.addEventListener("ended", () => {
  const M = state.M;
  const rules = curRules();
  if (M.state === "ASCENT" && M.ascMax - M.repMin >= rules.minRange) {
    finishRep(rules, true);
    enterTop(M.tAscMax, M.ascMax);
  }
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, rules);
  }
  state.uiDirty = true;
});

dom.video.addEventListener("seeked", () => {
  resetTemporal();
  state.lastVideoTime = -1;
  state.relaxNext = true;
});

dom.video.addEventListener("error", () => {
  const code = dom.video.error ? dom.video.error.code : "?";
  showError("Не вдалося відкрити відео (код " + code + "). Спробуй mp4 (H.264).");
});

dom.exerciseSel.addEventListener("change", () => {
  clearCalibration();
  resetAnalysis();
  updateLabels();
  render();
});
dom.sideSel.addEventListener("change", () => { resetAnalysis(); updateLabels(); render(); });
dom.modelSel.addEventListener("change", initModel);
dom.detInput.addEventListener("change", applyThresholds);
dom.presInput.addEventListener("change", applyThresholds);
dom.trackInput.addEventListener("change", applyThresholds);

// ====== СТАРТ ======
resetMachine();
updateLabels();
setRoiUi();
fitWrap();
requestAnimationFrame(loop);
initModel();
