// ============================================================
// 1. КОНФІГ ТА ПОРОГИ ПРАВИЛ
// ============================================================
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const MODEL_BASE = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/";
const MODELS = {
  lite:  MODEL_BASE + "pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  full:  MODEL_BASE + "pose_landmarker_full/float16/1/pose_landmarker_full.task",
  heavy: MODEL_BASE + "pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task"
};

const FILTER = {
  emaAlpha: 0.3,        // коефіцієнт EMA-згладжування кутів
  minVisibility: 0.55,  // нижче цього visibility/presence точку ігноруємо
  maxJumpDeg: 35,       // макс. стрибок кута за кадр...
  maxJumpDt: 0.1,       // ...якщо минуло менше цієї кількості секунд
  gapSec: 0.5,          // розрив між кадрами > 0.5 с = м'який скид стейт-машини
  holdSec: 0.25,        // дебаунс «живих» помилок (сек)
  topGraceSec: 0.65     // скільки секунд після входу у «Вгорі» чекаємо фінальне випрямлення
};

const TRACK = {
  jumpFraction: 0.15,   // макс. стрибок центру тулуба (частка більшої сторони ROI)
  maxSkip: 90,          // після 90 пропусків підряд перезахоплюємо ціль
  autoLockMinVis: 0.6,  // мін. видимість тулуба для автозахоплення єдиної людини
  sideCalibFrames: 12   // скільки кадрів калібруємо сторону в режимі «Авто»
};

const ROI_CFG = {
  minSize: 0.10,        // мін. ширина й висота ROI (10% кадру)
  newDragPx: 8,         // мін. зсув для малювання нової рамки поза старою
  handleRadiusPx: 11    // радіус хіт-тесту ручок (у CSS-пікселях)
};

// ------------------------------------------------------------
// EXERCISE_RULES: усі пороги правил в одному місці.
// phases: підписи фаз і заголовки колонок таблиці повторів.
// rules: пороги для подієвих (на розвороті / завершенні) і «живих» правил.
// ------------------------------------------------------------
const EXERCISE_RULES = {
  rdl: {
    angleName: "Кут у тазі",
    mainAngle: "hip",
    needed: ["shoulder", "hip", "knee"],
    top: { enter: 168, exit: 153 },
    turnDelta: 8,
    minRepSec: 0.8,
    minRange: 30,
    bottomBand: 6,
    graphTop: 175,
    graphBottom: 90,
    headers: { down: "Вниз, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Опускання", bottom: "Внизу", up: "Підйом" },
    rules: {
      fastDown:   { maxSec: 1.2, segs: [["shoulder", "hip"], ["hip", "knee"]] },
      shallow:    { maxTurnAngle: 125, segs: [["shoulder", "hip"], ["hip", "knee"]] },
      notFullTop: { minTopAngle: 165, segs: [["shoulder", "hip"], ["hip", "knee"]] },
      kneeBend:   { minKnee: 140, segs: [["hip", "knee"], ["knee", "ankle"]] },
      tooDeep:    { minHip: 65, segs: [["shoulder", "hip"]] },
      neck:       { maxDeviation: 40, segs: [["ear", "shoulder"], ["shoulder", "hip"]] },
      jerk:       { hipVsShoulderSpeed: 0.6, leanRateDegPerSec: 45, segs: [["shoulder", "hip"]] }
    }
  },
  squat: {
    angleName: "Кут у коліні",
    mainAngle: "knee",
    needed: ["hip", "knee", "ankle"],
    top: { enter: 172, exit: 172 },
    turnDelta: 8,
    minRepSec: 0.8,
    minRange: 30,
    bottomBand: 6,
    graphTop: 172,
    graphBottom: 90,
    headers: { down: "Вниз, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Опускання", bottom: "Внизу", up: "Підйом" },
    rules: {
      fastDown:     { maxSec: 1.0, segs: [["hip", "knee"], ["knee", "ankle"]] },
      shallow:      { maxTurnAngle: 105, maxTurnAngleFront: 112, hipAboveKneeMax: 0.10, segs: [["hip", "knee"], ["knee", "ankle"]] },
      notFullTop:   { minTopAngle: 162, minHipTopSide: 160, segs: [["hip", "knee"], ["knee", "ankle"]] },
      lean:         { hipVsShoulderSpeed: 0.6, maxLeanDeg: 60, segs: [["shoulder", "hip"]] },
      valgus:       { minKneeToAnkleRatio: 0.78, activeBelowKnee: 145, segs: [["hip", "knee"], ["knee", "ankle"]] },
      pelvisShift:  { maxHeightFrac: 0.06, maxShiftFrac: 0.06, segs: [["hip", "knee"]] },
      shoulderTilt: { maxHeightFrac: 0.06, segs: [["shoulder", "hip"]] },
      legAsym:      { maxDiffDeg: 12, segs: [["hip", "knee"], ["knee", "ankle"]] }
    }
  },
  bench: {
    angleName: "Кут у лікті",
    mainAngle: "elbow",
    needed: ["shoulder", "elbow", "wrist"],
    top: { enter: 160, exit: 145 },
    turnDelta: 8,
    minRepSec: 0.8,
    minRange: 30,
    bottomBand: 6,
    graphTop: 170,
    graphBottom: 85,
    headers: { down: "Вниз, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Опускання", bottom: "Внизу", up: "Підйом" },
    rules: {
      fastDown:    { maxSec: 0.9, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shallow:     { maxTurnAngle: 95, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      notFullTop:  { minTopAngle: 155, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      wristOffset: { maxTiltDeg: 20, segs: [["elbow", "wrist"]] }
    }
  },
  pulldown: {
    angleName: "Кут у лікті",
    mainAngle: "elbow",
    needed: ["shoulder", "elbow", "wrist"],
    top: { enter: 155, exit: 142 },
    turnDelta: 8,
    minRepSec: 0.9,
    minRange: 35,
    bottomBand: 7,
    graphTop: 170,
    graphBottom: 65,
    headers: { down: "Тяга, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Тяга вниз", bottom: "Пауза внизу", up: "Повернення вгору" },
    rules: {
      notFullTop:  { minTopAngle: 150, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shallow:     { maxTurnAngle: 95, wristAboveNoseTorsoFrac: 0.05, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      fastUp:      { minSec: 1.2, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      leanBack:    { maxLeanDeg: 28, activeBelowElbow: 120, segs: [["shoulder", "hip"]] },
      swing:       { maxDeltaDeg: 15, segs: [["shoulder", "hip"]] },
      tooLow:      { minElbow: 45, maxWristBelowShFrac: 0.48, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      headForward: { maxDeviation: 35, segs: [["ear", "shoulder"], ["shoulder", "hip"]] },
      armAsym:     { maxDiffDeg: 12, maxWristHeightFrac: 0.08, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shrug:       { maxDropFrac: 0.18, activeAboveElbow: 128, segs: [["ear", "shoulder"]] },
      elbowFlare:  { maxTiltDeg: 26, activeBelowElbow: 140, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] }
    }
  }
};

// Індекси точок MediaPipe Pose: [ліва, права]
const JOINT = {
  nose: [0, 0],
  eye: [2, 5],
  ear: [7, 8],
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28]
};
function jointIdx(name, side) {
  return JOINT[name][side === "left" ? 0 : 1];
}

// З'єднання для малювання живого 3D-скелета всередині гізмо
const GIZMO_POSE_LINKS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [7, 8], [0, 7], [0, 8]
];

// ============================================================
// 2. ЕЛЕМЕНТИ DOM ТА СТАН
// ============================================================
const fileInput = document.getElementById("file");
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const wrap = document.getElementById("wrap");
const hit = document.getElementById("hit");
const roiHintEl = document.getElementById("roiHint");
const waveCanvas = document.getElementById("wave");
const waveCtx = waveCanvas.getContext("2d");

const exerciseSel = document.getElementById("exercise");
const sideSel = document.getElementById("side");
const camBtn = document.getElementById("camBtn");
const roiBtn = document.getElementById("roiBtn");
const roiDoneBtn = document.getElementById("roiDoneBtn");
const clearRoiBtn = document.getElementById("clearRoi");
const calibBtn = document.getElementById("calibBtn");
const resetTrackerBtn = document.getElementById("resetTracker");

const gizmoPanel = document.getElementById("gizmoPanel");
const gizmoAnglesEl = document.getElementById("gizmoAngles");
const gizmoDoneBtn = document.getElementById("gizmoDone");
const gizmoViewMannequinBtn = document.getElementById("gizmoViewMannequin");
const gizmoViewLiveBtn = document.getElementById("gizmoViewLive");
const gizmoCanvas = document.getElementById("gizmoCanvas");
const gizmoCtx = gizmoCanvas.getContext("2d");
const gizmoPresetBtns = Array.from(document.querySelectorAll(".gizmo-preset"));
const camAutoInput = document.getElementById("camAuto");
const gizmoModeInfoEl = document.getElementById("gizmoModeInfo");

const statusEl = document.getElementById("status");
const targetInfoEl = document.getElementById("targetInfo");
const calibInfoEl = document.getElementById("calibInfo");
const camWarnEl = document.getElementById("camWarn");
const depthHintEl = document.getElementById("depthHint");
const errorEl = document.getElementById("error");

const angleNameEl = document.getElementById("angleName");
const angleEl = document.getElementById("angle");
const phaseEl = document.getElementById("phase");
const sideInfoEl = document.getElementById("sideInfo");
const coordInfoEl = document.getElementById("coordInfo");
const confEl = document.getElementById("conf");
const errBoxEl = document.getElementById("errBox");
const summaryEl = document.getElementById("summary");
const thDownEl = document.getElementById("thDown");
const thPauseEl = document.getElementById("thPause");
const thUpEl = document.getElementById("thUp");
const repsBody = document.getElementById("repsBody");
const logBox = document.getElementById("logBox");

const modelSel = document.getElementById("model");
const detInput = document.getElementById("detConf");
const presInput = document.getElementById("presConf");
const trackInput = document.getElementById("trackConf");
const coordModeSel = document.getElementById("coordMode");
const invertPitchInput = document.getElementById("invertPitch");
const torsoVertDebugEl = document.getElementById("torsoVertDebug");
const pitchDebugEl = document.getElementById("pitchDebug");
const profileDebugEl = document.getElementById("profileDebug");

// Прихований canvas для вирізки ROI
const roiCanvas = document.createElement("canvas");
const roiCtx = roiCanvas.getContext("2d");

let mp = null;
let fileset = null;
let landmarker = null;
let initToken = 0;

let lastVideoTime = -1;
let lastTimestampMs = 0;
let currentUrl = null;

// Стан камери та 3D-гізмо
const cam = {
  auto: true,
  az: 0,                  // -180..+180° (0 = спереду, +90 = справа від атлета, -90 = зліва)
  el: 0,                  // -65..+65° (мінус = знизу вгору, плюс = зверху вниз)
  autoAzSmoothed: 0,
  autoHasData: false,
  profile: "front",       // "front" | "diag" | "side" | "back"
  gizmoOpen: false,
  gizmoView: "mannequin", // "mannequin" | "live"
  gizmoDrag: null,
  coordUsed: "2d",
  torsoVertDeg: null,
  appliedPitchDeg: 0
};

// Нормалізований ROI { x, y, w, h } у частках 0..1 відносно реального відео
let roi = null;
let roiEditMode = false;
let roiDrag = null;

let relaxNext = false;
let target = { locked: false, autoLocked: false, center: null, skipped: 0 };
let autoSide = { sumL: 0, sumR: 0, n: 0, chosen: null };

// Індивідуальне калібрування базової пози (2D, 3D та кут верху)
let calib = null;

// Стан малювання на відео й у гізмо
const view = {
  poses: [],            // 2D res.landmarks у пікселях повного кадру
  worldPoses: [],       // сирі 3D res.worldLandmarks
  centers: [],
  targetIndex: -1,
  targetWorldRot: null, // 3D точки цілі після компенсації cameraPitch (для гізмо)
  selPts: [],           // жовті/оранжеві точки основного кута (1 або 2 набори)
  selLow: false,
  sideMode: "left",     // "left" | "right" | "both"
  activeSideForDraw: "left"
};

// Аналітика підходу
let samples = [];
let reps = [];
let errors = [];
let allWins = [];
let liveState = {};
let analysisT = -1;
let M = null;
let bodyScale = 0;
let autoEarShBase = null; // плаваючий базовий орієнтир відстані вухо–плече без ручного калібрування

// Тимчасові стани фільтрів
let lastRaw = null;
let lastAcceptedT = null;
let emaFeat = {};
let hist = [];

let uiDirty = true;
let lastUiT = 0;
let lastErrKey = null;

// ============================================================
// 3. ДОПОМІЖНІ ФУНКЦІЇ ТА ПРОФІЛЬ КАМЕРИ
// ============================================================
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeAz(az) {
  let a = ((az + 180) % 360 + 360) % 360 - 180;
  if (a === -180 && az > 0) a = 180;
  return a;
}

function setStatus(text) {
  statusEl.textContent = text;
}

function setTargetInfo(text, kind) {
  targetInfoEl.textContent = text;
  targetInfoEl.style.color = kind === "hint" ? "#4fc3f7" : (kind === "warn" ? "#ffa726" : "");
}

function showError(text, err) {
  if (errorEl.textContent === text) return;
  errorEl.textContent = text;
  console.error(text, err || "");
}

function clearError() {
  errorEl.textContent = "";
}

function curRules() {
  return EXERCISE_RULES[exerciseSel.value];
}

// Ефективні пороги верху з урахуванням калібрування «Мій верх» та заниження 3D спереду/ззаду
function getEffectiveTop(rules) {
  const ex = exerciseSel.value;
  if (
    calib &&
    typeof calib.topAngle === "number" &&
    calib.exercise === ex &&
    calib.coordUsed === cam.coordUsed
  ) {
    return {
      enter: calib.topAngle - 3,
      exit: calib.topAngle - 14,
      minTop: calib.topAngle - 6
    };
  }
  // Для Присіду в 3D спереду/ззаду MediaPipe зазвичай занижує верх на ~15°
  if (ex === "squat" && cam.coordUsed === "3d" && (cam.profile === "front" || cam.profile === "back")) {
    return { enter: 148, exit: 136, minTop: 144 };
  }
  return {
    enter: rules.top.enter,
    exit: rules.top.exit,
    minTop: rules.rules.notFullTop ? rules.rules.notFullTop.minTopAngle : rules.top.enter
  };
}

function fmtTime(t) {
  const s = Math.max(0, Math.floor(t));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
}

function fmtDegSmart(val, thr) {
  if (val === null || val === undefined || isNaN(val)) return "—";
  const r = Math.round(val);
  if (thr !== undefined && r === Math.round(thr) && Math.abs(val - thr) > 0.01) {
    return val.toFixed(1) + "°";
  }
  return r + "°";
}

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => (
    ch === "&" ? "&amp;" :
    ch === "<" ? "&lt;" :
    ch === ">" ? "&gt;" :
    ch === '"' ? "&quot;" : "&#39;"
  ));
}

// --- (2) Мапінг |azimuth| на профіль правил та вибір 2D/3D ---
function profileFromAz(az) {
  const absAz = Math.abs(az);
  if (absAz <= 28) return "front";
  if (absAz <= 64) return "diag";
  if (absAz <= 115) return "side";
  return "back";
}

function profileLabel(p) {
  if (p === "front") return "Спереду";
  if (p === "diag") return "45° (Діагональ)";
  if (p === "side") return "Збоку";
  return "Ззаду";
}

function shouldUse3D() {
  const mode = coordModeSel.value;
  if (mode === "2d") return false;
  if (mode === "3d") return true;
  // У режимі «Авто»: 2D збоку з малим нахилом, 3D для 45° / Спереду / Ззаду або помітного нахилу
  if (cam.profile === "side" && Math.abs(cam.el) <= 15) return false;
  return true;
}

function updateCameraUi() {
  cam.profile = profileFromAz(cam.az);
  const azR = Math.round(cam.az);
  const elR = Math.round(cam.el);
  const pLabel = profileLabel(cam.profile);

  if (cam.auto) {
    const suffix = cam.autoHasData ? pLabel : "Спереду";
    camBtn.textContent = "Камера: Авто (" + suffix + ")";
  } else {
    const parts = [];
    if (Math.abs(azR) <= 4) parts.push("0° спереду");
    else if (Math.abs(azR) >= 175) parts.push("180° ззаду");
    else if (azR > 0) parts.push(azR + "° справа");
    else parts.push(Math.abs(azR) + "° зліва");

    if (elR <= -3) parts.push(elR + "° знизу");
    else if (elR >= 3) parts.push("+" + elR + "° зверху");
    camBtn.textContent = "Камера: " + parts.join(", ");
  }

  gizmoAnglesEl.textContent = azR + "° / " + (elR > 0 ? "+" : "") + elR + "°";
  camAutoInput.checked = cam.auto;

  // Опис активного режиму аналізу під кубом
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
  gizmoModeInfoEl.textContent = "Режим: " + modeLine;

  // Підсвітка активних пресетів
  for (const btn of gizmoPresetBtns) {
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

  // Попередження при сильному вертикальному куті
  if (Math.abs(cam.el) > 30) {
    camWarnEl.hidden = false;
    camWarnEl.textContent = "Камера сильно під кутом (нахил " + (elR > 0 ? "+" : "") + elR +
      "°): застосовано поправку вертикалі, але глибина/завал можуть мати похибку";
  } else {
    camWarnEl.hidden = true;
  }

  // Підказка глибини для Присіду спереду/ззаду
  const showDepthHint = exerciseSel.value === "squat" && (cam.profile === "front" || cam.profile === "back");
  depthHintEl.hidden = !showDepthHint;
  if (showDepthHint) {
    depthHintEl.textContent = "Для точної оцінки глибини краще знімати збоку або під 45°";
  }

  // Debug індикатори
  const effPitch = invertPitchInput.checked ? cam.el : -cam.el;
  pitchDebugEl.textContent = (effPitch > 0 ? "+" : "") + Math.round(effPitch) + "°";
  profileDebugEl.textContent = pLabel;

  if (cam.gizmoOpen) drawGizmo();
}

window.addEventListener("error", (e) => showError("Помилка: " + e.message, e.error));
window.addEventListener("unhandledrejection", (e) => {
  showError("Помилка: " + (e.reason && e.reason.message ? e.reason.message : e.reason), e.reason);
});

// ============================================================
// 4. МОДЕЛЬ MEDIAPIPE
// ============================================================
function readOptions() {
  function num(input) {
    const v = parseFloat(input.value);
    if (isNaN(v)) return 0.5;
    return clamp(v, 0, 1);
  }
  return {
    numPoses: 3,
    minPoseDetectionConfidence: num(detInput),
    minPosePresenceConfidence: num(presInput),
    minTrackingConfidence: num(trackInput)
  };
}

async function initModel() {
  const token = ++initToken;
  const old = landmarker;
  landmarker = null;
  if (old) {
    try { old.close(); } catch (e) { console.error(e); }
  }
  setStatus("Завантажую модель...");
  try {
    if (!mp) {
      mp = await import(BUNDLE_URL);
      fileset = await mp.FilesetResolver.forVisionTasks(WASM_URL);
    }
    const opts = readOptions();
    async function create(delegate) {
      return mp.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELS[modelSel.value], delegate: delegate },
        runningMode: "VIDEO",
        numPoses: opts.numPoses,
        minPoseDetectionConfidence: opts.minPoseDetectionConfidence,
        minPosePresenceConfidence: opts.minPosePresenceConfidence,
        minTrackingConfidence: opts.minTrackingConfidence
      });
    }
    let lm;
    try {
      lm = await create("GPU");
    } catch (gpuErr) {
      console.error("GPU не спрацював, пробую CPU", gpuErr);
      lm = await create("CPU");
    }
    if (token !== initToken) { lm.close(); return; }
    landmarker = lm;
    lastVideoTime = -1;
    if (video.videoWidth) setStatus(video.paused ? "Модель готова, натисни Play" : "Аналіз...");
    else setStatus("Модель готова, обери відео");
  } catch (err) {
    if (token !== initToken) return;
    setStatus("Модель не завантажилась");
    showError("Не вдалося завантажити модель: " + (err && err.message ? err.message : err), err);
  }
}

async function applyThresholds() {
  if (!landmarker) return;
  try {
    await landmarker.setOptions(readOptions());
    lastVideoTime = -1;
  } catch (err) {
    console.error("setOptions не спрацював, перестворюю модель", err);
    initModel();
  }
}

// ============================================================
// 5. (1) 3D-ГІЗМО КАМЕРИ: МАТРИЦІ ПОВОРОТУ ТА ПРОЄКЦІЯ НА 2D CANVAS
// ============================================================
// У просторі гізмо (права система, +Y вгору, +Z уперед до обличчя атлета):
//   +X = ліва сторона атлета (ЛІВО), -X = права сторона атлета (ПРАВО).
// Щоб перевести 3D-точку в систему спостерігача (камера на орбіті azimuth, elevation),
// спершу крутимо навколо осі Y на +az, потім навколо осі X на +el.
function matRotY(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [ c, 0, s],
    [ 0, 1, 0],
    [-s, 0, c]
  ];
}

function matRotX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [1,  0,  0],
    [0,  c, -s],
    [0,  s,  c]
  ];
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

// Перспективна проєкція точки (вже повернутої матрицею) на 2D-полотно
function projectPoint(v, cx, cy, scale, camDist) {
  const denom = Math.max(0.4, camDist - v.z);
  const k = scale / denom;
  return { x: cx + v.x * k, y: cy - v.y * k, z: v.z, k: k };
}

// Силует стилізованого манекена обличчям уперед (+Z) у кубі [-1..1]
const MANNEQUIN = {
  head: { x: 0, y: 0.72, z: 0.02 },
  nose: { x: 0, y: 0.72, z: 0.22 },
  pts: {
    neck:  { x: 0, y: 0.52, z: 0 },
    shL:   { x: 0.24, y: 0.45, z: 0 },
    shR:   { x: -0.24, y: 0.45, z: 0 },
    elL:   { x: 0.30, y: 0.14, z: 0.04 },
    elR:   { x: -0.30, y: 0.14, z: 0.04 },
    wrL:   { x: 0.28, y: -0.14, z: 0.14 },
    wrR:   { x: -0.28, y: -0.14, z: 0.14 },
    chest: { x: 0, y: 0.24, z: 0.02 },
    pelv:  { x: 0, y: -0.05, z: 0 },
    hipL:  { x: 0.14, y: -0.06, z: 0 },
    hipR:  { x: -0.14, y: -0.06, z: 0 },
    knL:   { x: 0.15, y: -0.52, z: 0.04 },
    knR:   { x: -0.15, y: -0.52, z: 0.04 },
    ftL:   { x: 0.15, y: -0.96, z: 0.02 },
    ftR:   { x: -0.15, y: -0.96, z: 0.02 },
    toeL:  { x: 0.15, y: -0.96, z: 0.18 },
    toeR:  { x: -0.15, y: -0.96, z: 0.18 }
  },
  links: [
    ["shL", "shR"], ["shL", "hipL"], ["shR", "hipR"], ["hipL", "hipR"],
    ["neck", "chest"], ["chest", "pelv"],
    ["shL", "elL"], ["elL", "wrL"], ["shR", "elR"], ["elR", "wrR"],
    ["hipL", "knL"], ["knL", "ftL"], ["ftL", "toeL"],
    ["hipR", "knR"], ["knR", "ftR"], ["ftR", "toeR"]
  ]
};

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
  function proj(p) {
    const v = matMulVec(obsMat, p);
    return { x: x + v.x * (r * 0.78), y: y - v.y * (r * 0.78), z: v.z };
  }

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
  const camVec = {
    x: -Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: Math.cos(az) * Math.cos(el)
  };
  const cp = proj(camVec);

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

function drawGizmo() {
  const dpr = window.devicePixelRatio || 1;
  const cssW = gizmoCanvas.clientWidth || 316;
  const cssH = gizmoCanvas.clientHeight || 240;
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (gizmoCanvas.width !== pw || gizmoCanvas.height !== ph) {
    gizmoCanvas.width = pw;
    gizmoCanvas.height = ph;
  }
  const g = gizmoCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);

  const cx = cssW * 0.5;
  const cy = cssH * 0.47;
  const scale = Math.min(cssW, cssH) * 1.48;
  const camDist = 4.6;

  // Зведена матриця повороту R = Rx(el) * Ry(az)
  const rotMat = matMul(matRotX(cam.el * Math.PI / 180), matRotY(cam.az * Math.PI / 180));
  const tr = (p) => projectPoint(matMulVec(rotMat, p), cx, cy, scale, camDist);

  // 1) Напівпрозора орбітальна сфера (кільця екватора й двох меридіанів)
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

  // 2) Підлога-сітка на рівні y = -1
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

  // 3) Прозорий каркасний куб [-1..1]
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
    g.beginPath();
    g.moveTo(p1.x, p1.y);
    g.lineTo(p2.x, p2.y);
    g.stroke();
  }
  g.restore();

  // Стрілка напряму погляду манекена (+Z ПЕРЕД) на підлозі
  const f0 = tr({ x: 0, y: -0.99, z: 0 });
  const f1 = tr({ x: 0, y: -0.99, z: 1.18 });
  g.save();
  g.strokeStyle = "#66bb6a";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(f0.x, f0.y);
  g.lineTo(f1.x, f1.y);
  g.stroke();
  const ang = Math.atan2(f1.y - f0.y, f1.x - f0.x);
  g.beginPath();
  g.moveTo(f1.x, f1.y);
  g.lineTo(f1.x - 6 * Math.cos(ang - 0.5), f1.y - 6 * Math.sin(ang - 0.5));
  g.lineTo(f1.x - 6 * Math.cos(ang + 0.5), f1.y - 6 * Math.sin(ang + 0.5));
  g.closePath();
  g.fillStyle = "#66bb6a";
  g.fill();
  g.restore();

  // 4) Силует: Манекен або Живий 3D-скелет із відео
  const livePts = cam.gizmoView === "live" ? getLiveGizmoPoints() : null;
  if (livePts) {
    g.save();
    g.lineCap = "round";
    for (const [i, j] of GIZMO_POSE_LINKS) {
      if (!livePts[i] || !livePts[j]) continue;
      if (livePts[i].v < 0.35 || livePts[j].v < 0.35) continue;
      const a = tr(livePts[i]);
      const b = tr(livePts[j]);
      g.strokeStyle = "#4fc3f7";
      g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    const drawIds = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    for (const id of drawIds) {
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

    g.beginPath();
    g.moveTo(hd.x, hd.y);
    g.lineTo(ns.x, ns.y);
    g.strokeStyle = "#0e1013";
    g.lineWidth = 1.8;
    g.stroke();
    g.beginPath();
    g.arc(ns.x, ns.y, 2.3, 0, Math.PI * 2);
    g.fillStyle = "#66bb6a";
    g.fill();

    for (const [k, pt] of Object.entries(MANNEQUIN.pts)) {
      if (k === "toeL" || k === "toeR" || k === "chest" || k === "pelv") continue;
      const pp = tr(pt);
      g.beginPath();
      g.arc(pp.x, pp.y, 2.6, 0, Math.PI * 2);
      g.fillStyle = "#eef1f5";
      g.fill();
    }

    if (cam.gizmoView === "live") {
      g.fillStyle = "rgba(255, 200, 120, 0.85)";
      g.font = "10.5px system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText("Немає 3D-кадру — показую манекен", cx, 16);
    }
    g.restore();
  }

  // 5) Підписи 6 граней куба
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
    const alpha = f.pr.z > 0.25 ? 0.96 : (f.pr.z > -0.25 ? 0.6 : 0.3);
    g.globalAlpha = alpha;
    g.fillStyle = "rgba(12, 16, 22, 0.72)";
    const tw = g.measureText(f.txt).width + 8;
    g.fillRect(f.pr.x - tw * 0.5, f.pr.y - 7.5, tw, 15);
    g.fillStyle = f.col;
    g.fillText(f.txt, f.pr.x, f.pr.y + 0.5);
  }
  g.restore();

  // 6) Міні-сфера орбіти в правому верхньому куті
  drawMiniCameraSphere(g, cssW - 38, 36, 26, cam.az, cam.el);
}

function setGizmoOpen(open) {
  cam.gizmoOpen = open;
  gizmoPanel.hidden = !open;
  camBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    updateCameraUi();
    drawGizmo();
  }
}

function applyManualCamera(az, el) {
  cam.auto = false;
  if (az !== null && az !== undefined) cam.az = normalizeAz(az);
  if (el !== null && el !== undefined) cam.el = clamp(el, -65, 65);
  resetTemporal();
  updateCameraUi();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
}

// ============================================================
// 6. ГЕОМЕТРІЯ, КОМПЕНСАЦІЯ PITCH ТА ВИЗНАЧЕННЯ АВТО-РАКУРСУ
// ============================================================
function calcAngle2D(a, b, c) {
  const angA = Math.atan2(a.y - b.y, a.x - b.x);
  const angC = Math.atan2(c.y - b.y, c.x - b.x);
  let deg = Math.abs(angA - angC) * 180 / Math.PI;
  if (deg > 180) deg = 360 - deg;
  return deg;
}

function calcAngle3D(a, b, c) {
  const ux = a.x - b.x, uy = a.y - b.y, uz = a.z - b.z;
  const vx = c.x - b.x, vy = c.y - b.y, vz = c.z - b.z;
  const lu = Math.hypot(ux, uy, uz);
  const lv = Math.hypot(vx, vy, vz);
  if (lu < 1e-6 || lv < 1e-6) return 0;
  const cos = clamp((ux * vx + uy * vy + uz * vz) / (lu * lv), -1, 1);
  return Math.acos(cos) * 180 / Math.PI;
}

// --- (2) Компенсація нахилу камери (cameraPitch) у 3D worldLandmarks ---
// У MediaPipe worldLandmarks вісь Y напрямлена вниз. Коли телефон стоїть
// на підлозі (el < 0) чи високо зверху (el > 0), робимо зворотний поворот
// навколо горизонтальної осі X на кут pitchDeg = (invert ? +el : -el).
function rotatePitch3D(pose3, pitchDeg) {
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

function torsoCenter(pose) {
  const ids = [11, 12, 23, 24];
  let sx = 0, sy = 0;
  for (const i of ids) { sx += pose[i].x; sy += pose[i].y; }
  return { x: sx / ids.length, y: sy / ids.length };
}

function torsoVisibility(pose) {
  const ids = [11, 12, 23, 24];
  let s = 0;
  for (const i of ids) s += pose[i].v;
  return s / ids.length;
}

function nearest(centers, pt) {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = Math.hypot(centers[i].x - pt.x, centers[i].y - pt.y);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { idx: best, dist: bestDist };
}

function getRoiPixels(W, H) {
  if (!roi) return { sx: 0, sy: 0, sw: W, sh: H };
  const sx = clamp(Math.round(roi.x * W), 0, W - 32);
  const sy = clamp(Math.round(roi.y * H), 0, H - 32);
  const sw = clamp(Math.round(roi.w * W), 32, W - sx);
  const sh = clamp(Math.round(roi.h * H), 32, H - sy);
  return { sx: sx, sy: sy, sw: sw, sh: sh };
}

function pointOk2D(p, W, H) {
  if (!p) return false;
  if (p.v < FILTER.minVisibility || p.pr < FILTER.minVisibility) return false;
  const mx = W * 0.05;
  const my = H * 0.05;
  return p.x >= -mx && p.x <= W + mx && p.y >= -my && p.y <= H + my;
}

function pointOk3D(p) {
  if (!p) return false;
  return p.v >= FILTER.minVisibility && p.pr >= FILTER.minVisibility;
}

function pointOk(p, use3D, W, H) {
  return use3D ? pointOk3D(p) : pointOk2D(p, W, H);
}

function allOk(names, J, use3D, W, H) {
  for (const n of names) {
    if (!pointOk(J[n], use3D, W, H)) return false;
  }
  return true;
}

function jointsOf(pose, side) {
  const J = {};
  for (const name of Object.keys(JOINT)) J[name] = pose[jointIdx(name, side)];
  return J;
}

function updateAutoCamera(pose2D, pose3DRaw) {
  if (!cam.auto || !pose2D) return;
  const lSh = pose2D[11], rSh = pose2D[12], lHip = pose2D[23], rHip = pose2D[24];
  if (!lSh || !rSh || !lHip || !rHip) return;
  if (Math.min(lSh.v, rSh.v, lHip.v, rHip.v) < 0.45) return;

  const shW = Math.hypot(lSh.x - rSh.x, lSh.y - rSh.y);
  const shMidX = (lSh.x + rSh.x) * 0.5, shMidY = (lSh.y + rSh.y) * 0.5;
  const hipMidX = (lHip.x + rHip.x) * 0.5, hipMidY = (lHip.y + rHip.y) * 0.5;
  const torsoLen = Math.hypot(shMidX - hipMidX, shMidY - hipMidY);
  if (torsoLen < 20) return;

  const ratio = shW / torsoLen;
  let absAz;
  if (ratio >= 0.56) absAz = 0;
  else if (ratio <= 0.31) absAz = 90;
  else absAz = ((0.56 - ratio) / (0.56 - 0.31)) * 90;

  const nose = pose2D[0], lEye = pose2D[2], rEye = pose2D[5];
  const faceVis = (nose.v + lEye.v + rEye.v) / 3;
  let isBack = faceVis < 0.42;
  if (pose3DRaw && pose3DRaw[0] && pose3DRaw[7] && pose3DRaw[8]) {
    const earMidZ = (pose3DRaw[7].z + pose3DRaw[8].z) * 0.5;
    if (pose3DRaw[0].z > earMidZ + 0.025 && faceVis < 0.62) isBack = true;
    else if (pose3DRaw[0].z < earMidZ - 0.02 && faceVis >= 0.48) isBack = false;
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
  } else {
    let diff = targetAz - cam.autoAzSmoothed;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    cam.autoAzSmoothed = normalizeAz(cam.autoAzSmoothed + diff * 0.08);
  }
  cam.az = cam.autoAzSmoothed;
  cam.el = 0;
  updateCameraUi();
}

// ============================================================
// 7. ОБЧИСЛЕННЯ КУТІВ, СИМЕТРІЇ ТА БАЗОВОЇ ПОЗИ
// ============================================================
function computeSideFeatures(pose, side, use3D, W, H) {
  const J = jointsOf(pose, side);
  const angFn = use3D ? calcAngle3D : calcAngle2D;
  const f = {
    hip: null, knee: null, elbow: null, neck: null,
    lean: null, backLean: null, hipY: null, shY: null,
    depth: null, forearmTilt: null, earShDist: null,
    wristBelowShFrac: null, elbowY: null, wristY: null, torsoLen: null
  };

  if (allOk(["shoulder", "hip", "knee"], J, use3D, W, H)) f.hip = angFn(J.shoulder, J.hip, J.knee);
  if (allOk(["hip", "knee", "ankle"], J, use3D, W, H)) f.knee = angFn(J.hip, J.knee, J.ankle);
  if (allOk(["shoulder", "elbow", "wrist"], J, use3D, W, H)) f.elbow = angFn(J.shoulder, J.elbow, J.wrist);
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
    f.elbowY = J.elbow.y;
    f.wristY = J.wrist.y;
  }

  if (allOk(["shoulder", "wrist"], J, use3D, W, H) && f.torsoLen && f.torsoLen > 0) {
    f.wristBelowShFrac = (J.wrist.y - J.shoulder.y) / f.torsoLen;
  }

  if (allOk(["ear", "shoulder"], J, use3D, W, H)) {
    f.earShDist = Math.abs(J.shoulder.y - J.ear.y);
  }
  return f;
}

function computeBilateralSnapshot(pose, use3D, W, H) {
  const JL = jointsOf(pose, "left");
  const JR = jointsOf(pose, "right");
  const shOk = pointOk(JL.shoulder, use3D, W, H) && pointOk(JR.shoulder, use3D, W, H);
  const shW = shOk ? Math.hypot(JL.shoulder.x - JR.shoulder.x, JL.shoulder.y - JR.shoulder.y) : 0;
  const minShW = use3D ? 0.12 : 24;
  if (!shOk || shW < minShW) return null;

  const snap = {
    shW: shW,
    shDeltaY: (JL.shoulder.y - JR.shoulder.y) / shW,
    hipDeltaY: null,
    hipShiftX: null,
    kneeToAnkleRatio: null,
    wristDeltaY: null,
    earShDistL: null,
    earShDistR: null,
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
    if (cam.profile === "front" && pointOk(nose, use3D, W, H) && pointOk(JL.hip, use3D, W, H) && pointOk(JR.hip, use3D, W, H)) {
      const midWristY = (JL.wrist.y + JR.wrist.y) * 0.5;
      const midShY = (JL.shoulder.y + JR.shoulder.y) * 0.5;
      const midHipY = (JL.hip.y + JR.hip.y) * 0.5;
      const tLen = Math.max(use3D ? 0.15 : 25, Math.abs(midHipY - midShY));
      snap.wristAboveNoseFrac = (nose.y - midWristY) / tLen;
    }
  }

  let eSum = 0, eN = 0;
  if (pointOk(JL.ear, use3D, W, H)) {
    snap.earShDistL = Math.abs(JL.shoulder.y - JL.ear.y) / shW;
    eSum += snap.earShDistL; eN++;
  }
  if (pointOk(JR.ear, use3D, W, H)) {
    snap.earShDistR = Math.abs(JR.shoulder.y - JR.ear.y) / shW;
    eSum += snap.earShDistR; eN++;
  }
  if (eN > 0) snap.earShDistAvg = eSum / eN;

  return snap;
}

function getCalibBase(use3D) {
  if (!calib) return null;
  return use3D ? (calib.d3 || calib.d2) : (calib.d2 || calib.d3);
}

function calibrateCurrentFrame() {
  if (view.targetIndex < 0 || !view.poses[view.targetIndex]) {
    setTargetInfo("Немає зафіксованої пози для калібрування", "warn");
    return;
  }
  const W = canvas.width;
  const H = canvas.height;
  const p2 = view.poses[view.targetIndex];
  const p3 = view.targetWorldRot;
  const d2 = computeBilateralSnapshot(p2, false, W, H);
  const d3 = p3 ? computeBilateralSnapshot(p3, true, W, H) : null;
  if (!d2 && !d3) {
    setTargetInfo("Недостатньо видимих точок (плечі/таз) для калібрування", "warn");
    return;
  }

  const rules = curRules();
  const use3D = shouldUse3D() && !!p3;
  const built = buildFrameFeatures(use3D ? p3 : p2, view.sideMode, use3D, W, H);
  const topAngle = (built && built.ok && built.f[rules.mainAngle] !== null) ? built.f[rules.mainAngle] : null;

  calib = {
    d2: d2,
    d3: d3,
    topAngle: topAngle,
    exercise: exerciseSel.value,
    coordUsed: use3D ? "3d" : "2d",
    time: video.currentTime || 0
  };
  calibBtn.classList.add("calibrated");
  calibBtn.textContent = "Перекалібрувати верх (OK)";
  calibInfoEl.textContent = "Базову позу зафіксовано на " + fmtTime(calib.time) +
    (topAngle !== null ? " (верх " + Math.round(topAngle) + "°)" : " (плечі, стегна, вухо–плече)");
}

function clearCalibration() {
  calib = null;
  autoEarShBase = null;
  calibBtn.classList.remove("calibrated");
  calibBtn.textContent = "Поточний кадр = Мій верх (калібрування)";
  calibInfoEl.textContent = "";
}

function smoothVal(key, v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  const prev = emaFeat[key];
  emaFeat[key] = (prev === undefined) ? v : FILTER.emaAlpha * v + (1 - FILTER.emaAlpha) * prev;
  return emaFeat[key];
}

function velocities() {
  if (hist.length < 2 || bodyScale <= 0) return null;
  const last = hist[hist.length - 1];
  let ref = null;
  for (const e of hist) {
    if (last.t - e.t <= 0.3) { ref = e; break; }
  }
  if (!ref) return null;
  const dt = last.t - ref.t;
  if (dt < 0.12) return null;
  return {
    hipUp: (ref.hipY - last.hipY) / dt / bodyScale,
    shUp: (ref.shY - last.shY) / dt / bodyScale,
    leanRate: (last.lean - ref.lean) / dt
  };
}

function chooseSideMode(pose2D, rules) {
  const sel = sideSel.value;
  if (sel === "both") return { mode: "both", ready: true };
  if (sel === "left" || sel === "right") return { mode: sel, ready: true };
  if (cam.profile === "front" || cam.profile === "back") {
    return { mode: "both", ready: true };
  }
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

// ============================================================
// 8. ТРЕКЕР ЛЮДИНИ (LOCK TARGET)
// ============================================================
function pickTarget(poses, centers, r) {
  if (poses.length === 0) return -1;
  if (!target.locked) {
    if (poses.length === 1 && torsoVisibility(poses[0]) >= TRACK.autoLockMinVis) {
      target.locked = true;
      target.autoLocked = true;
      target.center = centers[0];
      target.skipped = 0;
      relaxNext = false;
      return 0;
    }
    return -1;
  }
  const res = nearest(centers, target.center);
  const limit = TRACK.jumpFraction * Math.max(r.sw, r.sh);
  const accept = res.dist <= limit || (relaxNext && poses.length === 1) || target.skipped >= TRACK.maxSkip;
  relaxNext = false;
  if (!accept) {
    target.skipped++;
    return -1;
  }
  target.skipped = 0;
  target.center = centers[res.idx];
  return res.idx;
}

function lockTargetAt(p) {
  if (view.centers.length === 0) {
    setTargetInfo("Немає поз для фіксації", "warn");
    return;
  }
  const pt = { x: p.x * canvas.width, y: p.y * canvas.height };
  const res = nearest(view.centers, pt);
  target.locked = true;
  target.autoLocked = false;
  target.center = view.centers[res.idx];
  target.skipped = 0;
  relaxNext = false;
  resetAnalysis();
  view.targetIndex = res.idx;
  setTargetInfo("Ціль зафіксовано вручну", "");
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
}

function resetTargetState() {
  target = { locked: false, autoLocked: false, center: null, skipped: 0 };
  relaxNext = false;
  view.targetIndex = -1;
  view.targetWorldRot = null;
}

// ============================================================
// 9. (3) АНАЛІТИКА, ФІКС topMaxAngle ТА ПРАВИЛА ВЕРТИКАЛЬНОЇ ТЯГИ
// ============================================================
function resetMachine() {
  M = {
    state: "INIT",
    topPeak: 0,
    lastNearTop: 0,
    t0: 0,
    repMin: 0,
    tMin: 0,
    minFeat: null,
    minSnap: null,
    ascMax: 0,
    tAscMax: 0,
    ascFeat: null,
    repMinLean: Infinity,
    repMaxLean: -Infinity,
    repLeanPeakT: 0,
    repSamples: [],
    curRepNo: 1,
    activeTopRep: null
  };
}

function resetTemporal() {
  lastRaw = null;
  lastAcceptedT = null;
  emaFeat = {};
  hist = [];
  liveState = {};
}

function resetAnalysis() {
  samples = [];
  reps = [];
  errors = [];
  allWins = [];
  analysisT = -1;
  bodyScale = 0;
  autoEarShBase = null;
  autoSide = { sumL: 0, sumR: 0, n: 0, chosen: null };
  resetMachine();
  resetTemporal();
  lastVideoTime = -1;
  uiDirty = true;
  lastErrKey = null;
}

function rebuildWins() {
  allWins = [];
  for (const e of errors) {
    for (const w of e.wins) allWins.push(w);
  }
}

function dropRepErrors(n) {
  errors = errors.filter((e) => e.rep !== n);
  rebuildWins();
  uiDirty = true;
}

function dropRepErrorByKey(n, key) {
  const before = errors.length;
  errors = errors.filter((e) => !(e.rep === n && e.key === key));
  if (errors.length !== before) {
    rebuildWins();
    uiDirty = true;
  }
}

function getEntry(key, segs, rep, text, short) {
  let e = errors.find((x) => x.key === key && x.rep === rep);
  if (!e) {
    e = { key: key, rep: rep, text: text, short: short, segs: segs, wins: [], severity: -Infinity };
    errors.push(e);
  }
  return e;
}

function addWindow(e, t0, t1) {
  const w = [Math.max(0, t0), t1];
  e.wins.push(w);
  allWins.push(w);
  uiDirty = true;
  return w;
}

function addEvent(key, t0, t1, text, short, repNo) {
  const rule = curRules().rules[key];
  const rNo = repNo !== undefined ? repNo : M.curRepNo;
  const e = getEntry(key, rule.segs, rNo, text, short);
  e.text = text;
  e.short = short;
  addWindow(e, t0, t1);
}

function live(key, cond, t, text, short, severity) {
  const rule = curRules().rules[key];
  let st = liveState[key];
  if (!st) { st = { since: null, win: null, entry: null }; liveState[key] = st; }
  if (!cond) { st.since = null; st.win = null; st.entry = null; return; }
  if (st.since === null) st.since = t;
  const sev = severity === undefined ? 0 : severity;
  if (st.win) {
    st.win[1] = t;
    if (st.entry && sev >= st.entry.severity) {
      st.entry.severity = sev;
      st.entry.text = text;
      st.entry.short = short;
      uiDirty = true;
    }
    return;
  }
  if (t - st.since >= FILTER.holdSec) {
    const e = getEntry(key, rule.segs, reps.length + 1, text, short);
    e.severity = Math.max(e.severity, sev);
    e.text = text;
    e.short = short;
    st.entry = e;
    st.win = addWindow(e, st.since, t);
  }
}

function clearLiveKeys(keys) {
  for (const k of keys) liveState[k] = { since: null, win: null, entry: null };
}

function softResetMachine() {
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, curRules());
  }
  if (M.state === "DESCENT" || M.state === "ASCENT") dropRepErrors(M.curRepNo);
  resetMachine();
  liveState = {};
}

// Перевірка випрямлення вгорі (notFullTop) виключно за topMaxAngle за всю фазу «Вгорі»
function finalizeTopRule(rep, rules) {
  if (!rep) return;
  rep.topFinalized = true;
  const rule = rules.rules.notFullTop;
  if (!rule) return;

  const ex = exerciseSel.value;
  const thr = rep.topMinRule !== undefined ? rep.topMinRule : rule.minTopAngle;
  const maxMain = rep.topMaxAngle;

  dropRepErrorByKey(rep.n, "notFullTop");

  if (maxMain < thr) {
    const label = ex === "squat" ? "Не встав угорі" :
                  ex === "bench" ? "Не дотиснув угорі" :
                  ex === "pulldown" ? "Неповне розгинання рук угорі" :
                  "Не повністю випрямився вгорі";
    addEvent(
      "notFullTop",
      rep.tEnd - 0.4,
      rep.topPeakT + 0.2,
      label + " (макс. " + fmtDegSmart(maxMain, thr) + ", ціль ≥ " + Math.round(thr) + "°)",
      (ex === "squat" ? "Не встав " : "Недожим ") + fmtDegSmart(maxMain, thr),
      rep.n
    );
    return;
  }

  if (ex === "pulldown" && rep.topMaxWeak !== null && rep.topMaxWeak < thr) {
    const weakLabel = rep.topWeakSide === "left" ? "ліва" : "права";
    addEvent(
      "notFullTop",
      rep.tEnd - 0.4,
      rep.topPeakT + 0.2,
      "Неповне розгинання вгорі (" + weakLabel + " " + fmtDegSmart(rep.topMaxWeak, thr) + ", ціль ≥ " + Math.round(thr) + "°)",
      "Розгин (" + weakLabel[0] + " " + fmtDegSmart(rep.topMaxWeak, thr) + ")",
      rep.n
    );
    return;
  }

  if (ex === "squat" && rep.topProfile === "side" && rule.minHipTopSide !== undefined && rep.topMaxHip !== null) {
    if (rep.topMaxHip < rule.minHipTopSide) {
      addEvent(
        "notFullTop",
        rep.tEnd - 0.4,
        rep.topPeakT + 0.2,
        "Не повністю встав угорі (стегно " + fmtDegSmart(rep.topMaxHip, rule.minHipTopSide) +
          ", ціль ≥ " + rule.minHipTopSide + "°; коліно " + Math.round(maxMain) + "°)",
        "Стегно " + fmtDegSmart(rep.topMaxHip, rule.minHipTopSide),
        rep.n
      );
    }
  }
}

function evaluateLive(t, f, snap, rules, vel, use3D, bothMode) {
  const R = rules.rules;
  const ex = exerciseSel.value;
  const prof = cam.profile;
  const isFrontBack = (prof === "front" || prof === "back");
  const inRep = (M.state === "DESCENT" || M.state === "ASCENT");
  const ascent = (M.state === "ASCENT");
  const base = getCalibBase(use3D);

  // RDL
  if (ex === "rdl") {
    if (R.kneeBend) {
      const k = f.knee;
      live("kneeBend", inRep && k !== null && k < R.kneeBend.minKnee, t,
        "Сильно згинаєш коліна (" + fmtDegSmart(k, R.kneeBend.minKnee) + ", ціль ≥ " + R.kneeBend.minKnee + "°)",
        "Коліна " + (k !== null ? Math.round(k) + "°" : ""), k !== null ? R.kneeBend.minKnee - k : 0);
    }
    if (R.tooDeep) {
      const h = f.hip;
      live("tooDeep", inRep && h !== null && h < R.tooDeep.minHip, t,
        "Дуже глибокий нахил — стеж за попереком (" + fmtDegSmart(h, R.tooDeep.minHip) + ", ціль ≥ " + R.tooDeep.minHip + "°)",
        "Глибоко " + (h !== null ? Math.round(h) + "°" : ""), h !== null ? R.tooDeep.minHip - h : 0);
    }
    if (R.neck) {
      const dev = f.neck !== null ? 180 - f.neck : null;
      live("neck", inRep && dev !== null && dev > R.neck.maxDeviation, t,
        "Шия не в лінії зі спиною (відхилення " + Math.round(dev) + "°, ціль ≤ " + R.neck.maxDeviation + "°)",
        "Шия " + (dev !== null ? Math.round(dev) + "°" : ""), dev !== null ? dev - R.neck.maxDeviation : 0);
    }
    if (R.jerk) {
      const vDiff = vel !== null ? vel.hipUp - vel.shUp : 0;
      const lRate = vel !== null ? vel.leanRate : 0;
      const cond = ascent && vel !== null && (vDiff > R.jerk.hipVsShoulderSpeed || lRate > R.jerk.leanRateDegPerSec);
      const msg = vDiff > R.jerk.hipVsShoulderSpeed
        ? "Ривок тазом / корпус клює вперед (різн. швидкості " + vDiff.toFixed(2) + ", ціль ≤ " + R.jerk.hipVsShoulderSpeed + ")"
        : "Ривок тазом / корпус клює вперед (" + Math.round(lRate) + "°/с, ціль ≤ " + R.jerk.leanRateDegPerSec + "°/с)";
      live("jerk", cond, t, msg, "Ривок тазом", Math.max(vDiff, lRate / 100));
    }
  }

  // ПРИСІД
  if (ex === "squat") {
    if (R.lean && !isFrontBack) {
      const vDiff = vel !== null ? vel.hipUp - vel.shUp : 0;
      const fast = ascent && vel !== null && vDiff > R.lean.hipVsShoulderSpeed;
      const tilted = ascent && f.lean !== null && f.lean > R.lean.maxLeanDeg;
      const msg = tilted
        ? "Корпус завалюється вперед (нахил " + Math.round(f.lean) + "°, ціль ≤ " + R.lean.maxLeanDeg + "°)"
        : "Корпус завалюється вперед (таз швидший за плечі на " + vDiff.toFixed(2) + ", ціль ≤ " + R.lean.hipVsShoulderSpeed + ")";
      live("lean", fast || tilted, t, msg,
        tilted ? "Нахил " + Math.round(f.lean) + "°" : "Корпус вперед",
        tilted ? f.lean - R.lean.maxLeanDeg : vDiff * 10);
    } else {
      clearLiveKeys(["lean"]);
    }

    const runSym = (isFrontBack || bothMode) && snap !== null;
    if (runSym) {
      const baseSh = base && base.shDeltaY !== null ? base.shDeltaY : 0;
      const baseHipY = base && base.hipDeltaY !== null ? base.hipDeltaY : 0;
      const baseHipX = base && base.hipShiftX !== null ? base.hipShiftX : 0;

      const kRatio = snap.kneeToAnkleRatio;
      const valgusCond = inRep && kRatio !== null && f.knee !== null &&
        f.knee < R.valgus.activeBelowKnee && kRatio < R.valgus.minKneeToAnkleRatio;
      live("valgus", valgusCond, t,
        "Зведення колін усередину (вальгус: " + Math.round((kRatio || 0) * 100) + "% ширини стоп, ціль ≥ " +
          Math.round(R.valgus.minKneeToAnkleRatio * 100) + "%)",
        "Вальгус " + (kRatio !== null ? Math.round(kRatio * 100) + "%" : ""),
        kRatio !== null ? R.valgus.minKneeToAnkleRatio - kRatio : 0);

      const dHipY = snap.hipDeltaY !== null ? Math.abs(snap.hipDeltaY - baseHipY) : 0;
      const dHipX = snap.hipShiftX !== null ? Math.abs(snap.hipShiftX - baseHipX) : 0;
      const pelvisBad = inRep && (dHipY > R.pelvisShift.maxHeightFrac || dHipX > R.pelvisShift.maxShiftFrac);
      const pelvisTxt = dHipX >= dHipY
        ? "Перекіс таза / зміщення вбік (зсув " + (dHipX * 100).toFixed(1) + "%, ціль ≤ " + (R.pelvisShift.maxShiftFrac * 100).toFixed(0) + "%)"
        : "Перекіс таза / зміщення вбік (перекіс " + (dHipY * 100).toFixed(1) + "%, ціль ≤ " + (R.pelvisShift.maxHeightFrac * 100).toFixed(0) + "%)";
      live("pelvisShift", pelvisBad, t, pelvisTxt,
        "Таз " + (Math.max(dHipX, dHipY) * 100).toFixed(0) + "%", Math.max(dHipX, dHipY));

      const dShY = Math.abs(snap.shDeltaY - baseSh);
      live("shoulderTilt", inRep && dShY > R.shoulderTilt.maxHeightFrac, t,
        "Перекіс плечей / грифа (" + (dShY * 100).toFixed(1) + "% ширини плечей, ціль ≤ " +
          (R.shoulderTilt.maxHeightFrac * 100).toFixed(0) + "%)",
        "Плечі " + (dShY * 100).toFixed(0) + "%", dShY);

      const legDiff = f.kneeDiff;
      live("legAsym", inRep && legDiff !== null && legDiff > R.legAsym.maxDiffDeg, t,
        "Асиметрія згину ніг (різниця " + Math.round(legDiff) + "°, ціль ≤ " + R.legAsym.maxDiffDeg + "°)",
        "Асим. ніг " + (legDiff !== null ? Math.round(legDiff) + "°" : ""),
        legDiff !== null ? legDiff - R.legAsym.maxDiffDeg : 0);
    } else {
      clearLiveKeys(["valgus", "pelvisShift", "shoulderTilt", "legAsym"]);
    }
  }

  // ЖИМ ЛЕЖАЧИ
  if (ex === "bench") {
    if (R.wristOffset) {
      const ft = f.forearmTilt;
      live("wristOffset", inRep && ft !== null && ft > R.wristOffset.maxTiltDeg, t,
        "Зап'ястя відходить від вертикалі над ліктем (" + Math.round(ft) + "°, ціль ≤ " + R.wristOffset.maxTiltDeg + "°)",
        "Зап'ястя " + (ft !== null ? Math.round(ft) + "°" : ""), ft !== null ? ft - R.wristOffset.maxTiltDeg : 0);
    }
  }

  // ВЕРТИКАЛЬНА ТЯГА (Lat Pulldown)
  if (ex === "pulldown") {
    if (!isFrontBack) {
      const leanVal = f.backLean !== null ? f.backLean : f.lean;
      live("leanBack",
        inRep && f.elbow !== null && f.elbow < R.leanBack.activeBelowElbow && leanVal !== null && leanVal > R.leanBack.maxLeanDeg,
        t,
        "Надмірний завал корпусу назад (" + Math.round(leanVal) + "°, ціль ≤ " + R.leanBack.maxLeanDeg + "°)",
        "Завал " + (leanVal !== null ? Math.round(leanVal) + "°" : ""),
        leanVal !== null ? leanVal - R.leanBack.maxLeanDeg : 0);

      const lowCond = inRep && (
        (f.elbow !== null && f.elbow < R.tooLow.minElbow) ||
        (f.wristBelowShFrac !== null && f.wristBelowShFrac > R.tooLow.maxWristBelowShFrac)
      );
      const lowMsg = (f.elbow !== null && f.elbow < R.tooLow.minElbow)
        ? "Тянеш занадто низько / перетягуєш (лікоть " + fmtDegSmart(f.elbow, R.tooLow.minElbow) + ", ціль ≥ " + R.tooLow.minElbow + "°)"
        : "Тянеш занадто низько / перетягуєш (кисті нижче середини грудей: " + Math.round((f.wristBelowShFrac || 0) * 100) + "% тулуба)";
      live("tooLow", lowCond, t, lowMsg,
        "Перетяг " + (f.elbow !== null ? Math.round(f.elbow) + "°" : ""),
        f.elbow !== null ? R.tooLow.minElbow - f.elbow : (f.wristBelowShFrac || 0) * 40);

      const nDev = f.neck !== null ? 180 - f.neck : null;
      live("headForward", inRep && nDev !== null && nDev > R.headForward.maxDeviation, t,
        "Голова/шия висувається вперед (відхилення " + Math.round(nDev) + "°, ціль ≤ " + R.headForward.maxDeviation + "°)",
        "Шия " + (nDev !== null ? Math.round(nDev) + "°" : ""),
        nDev !== null ? nDev - R.headForward.maxDeviation : 0);

      clearLiveKeys(["armAsym", "shrug", "elbowFlare"]);
    } else {
      clearLiveKeys(["leanBack", "tooLow", "headForward"]);

      const baseWristY = base && base.wristDeltaY !== null ? base.wristDeltaY : 0;
      const eDiff = f.elbowDiff;
      const wDiff = snap && snap.wristDeltaY !== null ? Math.abs(snap.wristDeltaY - baseWristY) : 0;
      const asymCond = inRep && ((eDiff !== null && eDiff > R.armAsym.maxDiffDeg) || wDiff > R.armAsym.maxWristHeightFrac);
      const asymMsg = (eDiff !== null && eDiff > R.armAsym.maxDiffDeg)
        ? "Асиметрія рук (різниця ліктів " + Math.round(eDiff) + "°, ціль ≤ " + R.armAsym.maxDiffDeg + "°)"
        : "Асиметрія рук (різниця висоти зап'ясть " + (wDiff * 100).toFixed(1) + "%, ціль ≤ " + (R.armAsym.maxWristHeightFrac * 100).toFixed(0) + "%)";
      live("armAsym", asymCond, t, asymMsg,
        "Асим. рук " + (eDiff !== null ? Math.round(eDiff) + "°" : (wDiff * 100).toFixed(0) + "%"),
        Math.max(eDiff || 0, wDiff * 100));

      const curEarSh = snap ? snap.earShDistAvg : null;
      const refEarSh = (base && base.earShDistAvg !== null) ? base.earShDistAvg : autoEarShBase;
      if (curEarSh !== null && refEarSh !== null && refEarSh > 0.05) {
        const dropFrac = (refEarSh - curEarSh) / refEarSh;
        const activeTopOrStart = M.state === "TOP" || (f.elbow !== null && f.elbow >= R.shrug.activeAboveElbow);
        live("shrug", activeTopOrStart && dropFrac > R.shrug.maxDropFrac, t,
          "Задираєш плечі до вух (зменшення відстані на " + Math.round(dropFrac * 100) + "%, ціль ≤ " +
            Math.round(R.shrug.maxDropFrac * 100) + "%)",
          "Плечі вгору " + Math.round(dropFrac * 100) + "%", dropFrac);
      }

      const fTilt = f.forearmTilt;
      live("elbowFlare",
        inRep && f.elbow !== null && f.elbow < R.elbowFlare.activeBelowElbow && fTilt !== null && fTilt > R.elbowFlare.maxTiltDeg,
        t,
        "Завеликий розмах ліктів назад/вбік (відхил передпліччя " + Math.round(fTilt) + "°, ціль ≤ " + R.elbowFlare.maxTiltDeg + "°)",
        "Лікті " + (fTilt !== null ? Math.round(fTilt) + "°" : ""),
        fTilt !== null ? fTilt - R.elbowFlare.maxTiltDeg : 0);
    }
  }
}

// ---------- Стейт-машина повторів ----------
function enterTop(t, a) {
  M.state = "TOP";
  M.topPeak = a;
  M.lastNearTop = t;
}

function startDescent(t, a, f, snap, t0, topPeak) {
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, curRules());
  }
  M.activeTopRep = null;
  M.state = "DESCENT";
  M.curRepNo = reps.length + 1;
  M.t0 = t0;
  M.topPeak = topPeak;
  M.repMin = a;
  M.tMin = t;
  M.minFeat = f;
  M.minSnap = snap;
  M.repMinLean = f.lean !== null ? f.lean : Infinity;
  M.repMaxLean = f.lean !== null ? f.lean : -Infinity;
  M.repLeanPeakT = t;
  M.repSamples = [{ t: t0, a: topPeak }, { t: t, a: a }];
}

function onTurn(rules) {
  const R = rules.rules;
  const ex = exerciseSel.value;
  const prof = cam.profile;
  const isFrontBack = (prof === "front" || prof === "back");
  if (M.topPeak - M.repMin < rules.minRange) return;

  if (R.fastDown) {
    const downDur = M.tMin - M.t0;
    if (downDur < R.fastDown.maxSec) {
      addEvent("fastDown", M.t0, M.tMin,
        "Швидко вниз (" + downDur.toFixed(1) + " с, ціль ≥ " + R.fastDown.maxSec.toFixed(1) + " с)",
        "Швидко " + downDur.toFixed(1) + "с");
    }
  }

  if (R.shallow) {
    if (ex === "squat") {
      if (isFrontBack) {
        const thr = R.shallow.maxTurnAngleFront;
        if (M.repMin > thr) {
          addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
            "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°, орієнтовно з цього ракурсу)",
            "Недосід " + fmtDegSmart(M.repMin, thr) + "*");
        }
      } else {
        const thr = R.shallow.maxTurnAngle;
        const badAng = M.repMin > thr;
        const depth = M.minFeat ? M.minFeat.depth : null;
        const badDepth = depth !== null && depth < -R.shallow.hipAboveKneeMax;
        if (badAng || badDepth) {
          const msg = badAng
            ? "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)"
            : "Недосід (таз вище коліна на " + Math.round(-depth * 100) + "%, ціль ≤ " +
              Math.round(R.shallow.hipAboveKneeMax * 100) + "%; мін. " + Math.round(M.repMin) + "°)";
          addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3, msg,
            "Недосід " + fmtDegSmart(M.repMin, thr));
        }
      }
    } else if (ex === "pulldown") {
      const thr = R.shallow.maxTurnAngle;
      const aboveNose = isFrontBack && prof === "front" && M.minSnap &&
        M.minSnap.wristAboveNoseFrac !== null && M.minSnap.wristAboveNoseFrac > R.shallow.wristAboveNoseTorsoFrac;
      if (M.repMin > thr || aboveNose) {
        const msg = M.repMin > thr
          ? "Недотягнув до грудей (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)"
          : "Недотягнув униз (зап'ястя вище рівня носа; мін. " + Math.round(M.repMin) + "°)";
        addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3, msg,
          "Недотяг " + fmtDegSmart(M.repMin, thr));
      }
    } else {
      const thr = R.shallow.maxTurnAngle;
      if (M.repMin > thr) {
        const lbl = ex === "rdl" ? "Недостатній нахил у тазі" : "Неповна амплітуда внизу";
        addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
          lbl + " (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
          (ex === "rdl" ? "Нахил " : "Ампл. ") + fmtDegSmart(M.repMin, thr));
      }
    }
  }
}

function finishRep(rules, enteredTop) {
  const tEnd = M.tAscMax;
  const dur = tEnd - M.t0;
  const range = M.topPeak - M.repMin;
  if (dur < rules.minRepSec || range < rules.minRange) {
    dropRepErrors(M.curRepNo);
    return;
  }

  const S = M.repSamples.filter((s) => s.t <= tEnd);
  const band = M.repMin + rules.bottomBand;
  let tDownEnd = null;
  let tUpStart = null;
  for (const s of S) {
    if (s.a <= band) {
      if (tDownEnd === null) tDownEnd = s.t;
      tUpStart = s.t;
    }
  }
  if (tDownEnd === null) { tDownEnd = M.tMin; tUpStart = M.tMin; }

  const down = Math.max(0, tDownEnd - M.t0);
  const pause = Math.max(0, tUpStart - tDownEnd);
  const up = Math.max(0, tEnd - tUpStart);

  const rep = {
    n: M.curRepNo,
    tStart: M.t0,
    tEnd: tEnd,
    down: down,
    pause: pause,
    up: up,
    min: M.repMin,
    max: M.ascMax,
    topMaxAngle: M.ascMax,
    topMinRule: getEffectiveTop(rules).minTop,
    topMaxHip: (M.ascFeat && M.ascFeat.hip !== null) ? M.ascFeat.hip : null,
    topMaxWeak: (M.ascFeat && M.ascFeat.weakElbow !== undefined) ? M.ascFeat.weakElbow : null,
    topWeakSide: (M.ascFeat && M.ascFeat.weakElbowSide) ? M.ascFeat.weakElbowSide : null,
    topPeakT: M.tAscMax,
    topEnteredAt: enteredTop ? tEnd : null,
    topProfile: cam.profile,
    topFinalized: false
  };

  const R = rules.rules;
  const ex = exerciseSel.value;

  if (ex === "pulldown" && R.fastUp && rep.up < R.fastUp.minSec) {
    addEvent("fastUp", tUpStart, tEnd,
      "Занадто швидке повернення вгору (" + rep.up.toFixed(1) + " с, ціль ≥ " + R.fastUp.minSec.toFixed(1) + " с)",
      "Швидко вгору " + rep.up.toFixed(1) + "с",
      rep.n);
  }

  if (ex === "pulldown" && R.swing && cam.profile !== "front" && cam.profile !== "back") {
    if (isFinite(M.repMinLean) && isFinite(M.repMaxLean)) {
      const leanDelta = M.repMaxLean - M.repMinLean;
      if (leanDelta > R.swing.maxDeltaDeg) {
        addEvent("swing", M.repLeanPeakT - 0.3, M.repLeanPeakT + 0.3,
          "Розгойдування / читінг корпусом (розмах " + Math.round(leanDelta) + "°, ціль ≤ " + R.swing.maxDeltaDeg + "°)",
          "Читінг " + Math.round(leanDelta) + "°",
          rep.n);
      }
    }
  }

  reps.push(rep);
  if (enteredTop) {
    M.activeTopRep = rep;
  } else {
    finalizeTopRule(rep, rules);
  }
  uiDirty = true;
}

function trackTopRep(t, a, f, rules) {
  const rep = M.activeTopRep;
  if (!rep) return;

  let changed = false;
  if (a > rep.topMaxAngle) {
    rep.topMaxAngle = a;
    rep.max = a;
    rep.topPeakT = t;
    changed = true;
  }
  if (f.hip !== null && (rep.topMaxHip === null || f.hip > rep.topMaxHip)) {
    rep.topMaxHip = f.hip;
    changed = true;
  }
  if (f.weakElbow !== undefined && f.weakElbow !== null && (rep.topMaxWeak === null || f.weakElbow > rep.topMaxWeak)) {
    rep.topMaxWeak = f.weakElbow;
    rep.topWeakSide = f.weakElbowSide;
    changed = true;
  }

  if (changed) {
    uiDirty = true;
    if (rep.topFinalized) finalizeTopRule(rep, rules);
  }

  if (!rep.topFinalized && rep.topEnteredAt !== null && t - rep.topEnteredAt >= FILTER.topGraceSec) {
    finalizeTopRule(rep, rules);
  }
}

function stepMachine(t, a, f, snap, rules) {
  const top = getEffectiveTop(rules);
  if (f.lean !== null && (M.state === "DESCENT" || M.state === "ASCENT")) {
    if (f.lean < M.repMinLean) M.repMinLean = f.lean;
    if (f.lean > M.repMaxLean) { M.repMaxLean = f.lean; M.repLeanPeakT = t; }
  }

  // Не застрягаємо в INIT, якщо фактичний верх трохи нижчий за top.enter
  if (M.state === "INIT") {
    if (a >= top.enter - 6) {
      enterTop(t, a);
      return;
    }
    if (a > M.topPeak) { M.topPeak = a; M.lastNearTop = t; }
    else if (a >= M.topPeak - 3) { M.lastNearTop = t; }
    if (M.topPeak >= 138 && M.topPeak - a >= 10) {
      startDescent(t, a, f, snap, M.lastNearTop, M.topPeak);
    }
    return;
  }
  if (M.state === "TOP") {
    trackTopRep(t, a, f, rules);
    if (a > M.topPeak) M.topPeak = a;
    if (a >= M.topPeak - 3) M.lastNearTop = t;
    if (a < top.exit) startDescent(t, a, f, snap, M.lastNearTop, M.topPeak);
    return;
  }
  if (M.state === "DESCENT") {
    M.repSamples.push({ t: t, a: a });
    if (a < M.repMin) { M.repMin = a; M.tMin = t; M.minFeat = f; M.minSnap = snap; }
    if (a - M.repMin >= rules.turnDelta) {
      onTurn(rules);
      M.state = "ASCENT";
      M.ascMax = a;
      M.tAscMax = t;
      M.ascFeat = f;
    }
    return;
  }
  if (M.state === "ASCENT") {
    M.repSamples.push({ t: t, a: a });
    if (a > M.ascMax) { M.ascMax = a; M.tAscMax = t; M.ascFeat = f; }
    if (a >= top.enter) {
      finishRep(rules, true);
      enterTop(t, a);
    } else if (M.ascMax - a >= rules.turnDelta) {
      const peak = M.ascMax;
      const tPeak = M.tAscMax;
      finishRep(rules, false);
      startDescent(t, a, f, snap, tPeak, peak);
    }
  }
}

function phaseText(t, a, rules) {
  const ph = rules.phases;
  if (M.state === "TOP") return ph.top;
  if (M.state === "DESCENT") {
    const inBottom = a <= M.repMin + rules.bottomBand && (t - M.tMin >= 0.12);
    return inBottom ? ph.bottom : ph.down;
  }
  if (M.state === "ASCENT") {
    if (a <= M.repMin + rules.bottomBand) return ph.bottom;
    return ph.up;
  }
  return "—";
}

function sampleAt(t) {
  if (samples.length === 0) return null;
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (samples[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  if (Math.abs(samples[lo].t - t) > 0.5) return null;
  return samples[lo];
}

function buildFrameFeatures(poseCalc, mode, use3D, W, H) {
  if (mode !== "both") {
    const f = computeSideFeatures(poseCalc, mode, use3D, W, H);
    f.kneeDiff = null;
    f.elbowDiff = null;
    f.weakElbow = null;
    f.weakElbowSide = null;
    return { f: f, ok: allOk(curRules().needed, jointsOf(poseCalc, mode), use3D, W, H) };
  }

  const fL = computeSideFeatures(poseCalc, "left", use3D, W, H);
  const fR = computeSideFeatures(poseCalc, "right", use3D, W, H);
  const avg = (a, b) => (a !== null && b !== null) ? (a + b) * 0.5 : (a !== null ? a : b);

  const f = {
    hip: avg(fL.hip, fR.hip),
    knee: avg(fL.knee, fR.knee),
    elbow: avg(fL.elbow, fR.elbow),
    neck: avg(fL.neck, fR.neck),
    lean: avg(fL.lean, fR.lean),
    backLean: avg(fL.backLean, fR.backLean),
    hipY: avg(fL.hipY, fR.hipY),
    shY: avg(fL.shY, fR.shY),
    depth: avg(fL.depth, fR.depth),
    forearmTilt: (fL.forearmTilt !== null && fR.forearmTilt !== null)
      ? Math.max(fL.forearmTilt, fR.forearmTilt)
      : avg(fL.forearmTilt, fR.forearmTilt),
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

  const main = curRules().mainAngle;
  const ok = f[main] !== null;
  return { f: f, ok: ok };
}

function analyzeFrame(t, pose2D, pose3DRot, W, H, previewOnly) {
  const rules = curRules();
  const use3D = shouldUse3D() && !!pose3DRot;
  cam.coordUsed = use3D ? "3d" : "2d";

  const poseCalc = use3D ? pose3DRot : pose2D;
  const sd = chooseSideMode(pose2D, rules);
  view.sideMode = sd.mode;
  view.activeSideForDraw = sd.mode === "both" ? "left" : sd.mode;

  if (sd.mode === "both") {
    view.selPts = [
      rules.needed.map((n) => jointsOf(pose2D, "left")[n]),
      rules.needed.map((n) => jointsOf(pose2D, "right")[n])
    ];
  } else {
    view.selPts = [rules.needed.map((n) => jointsOf(pose2D, sd.mode)[n])];
  }
  view.selLow = false;

  const built = buildFrameFeatures(poseCalc, sd.mode, use3D, W, H);
  const f = built.f;
  const rawMain = f[rules.mainAngle];
  const snap = computeBilateralSnapshot(poseCalc, use3D, W, H);

  cam.torsoVertDeg = f.lean;
  torsoVertDebugEl.textContent = f.lean !== null ? Math.round(f.lean) + "°" : "—";

  const out = { status: "ok", angle: null, replay: false, sideMode: sd.mode, use3D: use3D };

  if (!built.ok || rawMain === null) {
    view.selLow = true;
    out.status = "low";
    return out;
  }

  if (!previewOnly && lastRaw !== null && lastAcceptedT !== null) {
    const dt = t - lastAcceptedT;
    if (dt >= 0 && dt < FILTER.maxJumpDt && Math.abs(rawMain - lastRaw) > FILTER.maxJumpDeg) {
      view.selLow = true;
      out.status = "jump";
      return out;
    }
  }

  if (previewOnly) {
    out.angle = rawMain;
    return out;
  }

  lastRaw = rawMain;
  lastAcceptedT = t;

  const sf = {};
  for (const k of Object.keys(f)) {
    const v = f[k];
    sf[k] = typeof v === "number" ? smoothVal(k, v) : v;
  }
  const a = sf[rules.mainAngle];
  out.angle = a;

  if (sf.torsoLen !== null && sf.torsoLen > bodyScale) bodyScale = sf.torsoLen;
  if (sf.hipY !== null && sf.shY !== null && sf.lean !== null) {
    hist.push({ t: t, hipY: sf.hipY, shY: sf.shY, lean: sf.lean });
    while (hist.length > 0 && t - hist[0].t > 0.6) hist.shift();
  }

  if (snap && snap.earShDistAvg !== null && (M.state === "INIT" || M.state === "TOP")) {
    if (autoEarShBase === null) autoEarShBase = snap.earShDistAvg;
    else if (snap.earShDistAvg > autoEarShBase) autoEarShBase = snap.earShDistAvg * 0.2 + autoEarShBase * 0.8;
  }

  if (!sd.ready) { out.status = "calib"; return out; }

  if (t <= analysisT + 0.0005) { out.replay = true; return out; }
  if (analysisT >= 0 && t - analysisT > FILTER.gapSec) softResetMachine();
  analysisT = t;

  stepMachine(t, a, sf, snap, rules);
  evaluateLive(t, sf, snap, rules, velocities(), use3D, sd.mode === "both");
  samples.push({ t: t, a: a, ph: phaseText(t, a, rules) });
  return out;
}

// ============================================================
// 10. МАЛЮВАННЯ СКЕЛЕТА Й РЕДАГУВАННЯ ROI (8 РУЧОК)
// ============================================================
function activeErrors(t) {
  return errors.filter((e) => e.wins.some((w) => t >= w[0] - 0.05 && t <= w[1] + 0.15));
}

function isBadAt(t) {
  for (const w of allWins) {
    if (t >= w[0] - 0.05 && t <= w[1] + 0.15) return true;
  }
  return false;
}

function drawSeg(p1, p2, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
}

function drawPose(pose, lineColor, dotColor, lineW, dotR) {
  ctx.setLineDash([]);
  for (const conn of mp.PoseLandmarker.POSE_CONNECTIONS) {
    drawSeg(pose[conn.start], pose[conn.end], lineColor, lineW);
  }
  ctx.fillStyle = dotColor;
  for (const p of pose) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roiHandlesOf(box) {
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

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!canvas.width) return;
  const W = canvas.width;
  const H = canvas.height;
  const k = W / (canvas.clientWidth || W);

  if (mp) {
    for (let i = 0; i < view.poses.length; i++) {
      if (i === view.targetIndex) continue;
      drawPose(view.poses[i], "rgba(180,180,180,0.35)", "rgba(180,180,180,0.35)", 2 * k, 2 * k);
    }

    if (view.targetIndex >= 0 && view.poses[view.targetIndex]) {
      const pose = view.poses[view.targetIndex];
      drawPose(pose, "#6fd08c", "#ffffff", 2.5 * k, 3 * k);

      if (view.selPts.length > 0) {
        const col = view.selLow ? "#ffa726" : "#ffd600";
        ctx.setLineDash(view.selLow ? [8 * k, 6 * k] : []);
        ctx.strokeStyle = col;
        ctx.lineWidth = 4 * k;
        for (const pts of view.selPts) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[1].x, pts[1].y);
          ctx.lineTo(pts[2].x, pts[2].y);
          ctx.stroke();
          ctx.fillStyle = col;
          for (const p of pts) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4.8 * k, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.setLineDash([]);
      }

      const act = activeErrors(video.currentTime);
      const sidesToDraw = view.sideMode === "both" ? ["left", "right"] : [view.activeSideForDraw];
      ctx.setLineDash([]);
      for (const e of act) {
        for (const s of sidesToDraw) {
          const J = jointsOf(pose, s);
          for (const sg of e.segs) {
            const p1 = J[sg[0]];
            const p2 = J[sg[1]];
            if (!p1 || !p2) continue;
            drawSeg(p1, p2, "#ff5252", 5.5 * k);
            ctx.fillStyle = "#ff5252";
            for (const p of [p1, p2]) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, 4.8 * k, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }
  }

  const drawBox = (roiDrag && roiDrag.mode === "new" && roiDrag.moved && roiDrag.preview)
    ? roiDrag.preview
    : roi;

  if (drawBox) {
    const rx = drawBox.x * W;
    const ry = drawBox.y * H;
    const rw = drawBox.w * W;
    const rh = drawBox.h * H;

    if (roiEditMode) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.rect(rx, ry, rw, rh);
      ctx.fill("evenodd");
      ctx.restore();

      ctx.strokeStyle = "#ffa726";
      ctx.lineWidth = 2 * k;
      ctx.setLineDash([]);
      ctx.strokeRect(rx, ry, rw, rh);

      const handles = roiHandlesOf(drawBox);
      const hs = 6.5 * k;
      for (const h of handles) {
        const hx = h.x * W;
        const hy = h.y * H;
        ctx.fillStyle = "#fff3e0";
        ctx.strokeStyle = "#ff9800";
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.rect(hx - hs, hy - hs, hs * 2, hs * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = "rgba(255, 167, 38, 0.5)";
      ctx.lineWidth = 1.2 * k;
      ctx.setLineDash([6 * k, 5 * k]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
    }
  }
}

// ============================================================
// 11. ХВИЛЬКА ОСНОВНОГО КУТА (КЛІК / ПЕРЕТЯГУВАННЯ)
// ============================================================
const PAD = { l: 34, r: 8, t: 8, b: 14 };
const Y_MIN = 40;
const Y_MAX = 190;

function drawGraph() {
  const dpr = window.devicePixelRatio || 1;
  const cssW = waveCanvas.clientWidth;
  const cssH = waveCanvas.clientHeight;
  if (!cssW || !cssH) return;
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (waveCanvas.width !== pw || waveCanvas.height !== ph) {
    waveCanvas.width = pw;
    waveCanvas.height = ph;
  }
  const g = waveCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);

  const dur = video.duration;
  if (!dur || !isFinite(dur)) {
    g.fillStyle = "#6c7685";
    g.font = "12px system-ui";
    g.fillText("Графік з'явиться після вибору відео", 10, 20);
    return;
  }

  const rules = curRules();
  const plotW = cssW - PAD.l - PAD.r;
  const plotH = cssH - PAD.t - PAD.b;
  const X = (t) => PAD.l + (t / dur) * plotW;
  const Y = (a) => PAD.t + (1 - (a - Y_MIN) / (Y_MAX - Y_MIN)) * plotH;

  g.font = "10px system-ui";
  g.fillStyle = "#7a8596";
  g.strokeStyle = "#222832";
  g.lineWidth = 1;
  g.setLineDash([]);
  for (const v of [60, 120, 180]) {
    g.beginPath(); g.moveTo(PAD.l, Y(v)); g.lineTo(cssW - PAD.r, Y(v)); g.stroke();
    g.fillText(v + "°", 4, Y(v) + 3);
  }

  const topLine = getEffectiveTop(rules).enter;
  g.setLineDash([5, 4]);
  g.strokeStyle = "#5c8560";
  g.beginPath(); g.moveTo(PAD.l, Y(topLine)); g.lineTo(cssW - PAD.r, Y(topLine)); g.stroke();
  g.strokeStyle = "#8a7549";
  g.beginPath(); g.moveTo(PAD.l, Y(rules.graphBottom)); g.lineTo(cssW - PAD.r, Y(rules.graphBottom)); g.stroke();
  g.setLineDash([]);

  g.lineWidth = 2;
  g.lineJoin = "round";
  let prevColor = null;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].t - samples[i - 1].t > 0.5) {
      if (prevColor) g.stroke();
      prevColor = null;
      continue;
    }
    const col = isBadAt(samples[i].t) ? "#ff5252" : "#66bb6a";
    if (col !== prevColor) {
      if (prevColor) g.stroke();
      g.beginPath();
      g.strokeStyle = col;
      g.moveTo(X(samples[i - 1].t), Y(samples[i - 1].a));
      prevColor = col;
    }
    g.lineTo(X(samples[i].t), Y(samples[i].a));
  }
  if (prevColor) g.stroke();

  const px = X(clamp(video.currentTime, 0, dur));
  g.strokeStyle = "#ffffff";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px, PAD.t);
  g.lineTo(px, cssH - PAD.b);
  g.stroke();
}

function graphSeek(e) {
  const dur = video.duration;
  if (!dur || !isFinite(dur)) return;
  const rect = waveCanvas.getBoundingClientRect();
  const frac = (e.clientX - rect.left - PAD.l) / (rect.width - PAD.l - PAD.r);
  video.currentTime = clamp(frac, 0, 1) * dur;
}

let graphDrag = false;
waveCanvas.addEventListener("pointerdown", (e) => {
  graphDrag = true;
  waveCanvas.setPointerCapture(e.pointerId);
  graphSeek(e);
});
waveCanvas.addEventListener("pointermove", (e) => { if (graphDrag) graphSeek(e); });
waveCanvas.addEventListener("pointerup", () => { graphDrag = false; });
waveCanvas.addEventListener("pointercancel", () => { graphDrag = false; });

// ============================================================
// 12. UI: ПОВІДОМЛЕННЯ, ТАБЛИЦЯ ПОВТОРІВ, ЖУРНАЛ
// ============================================================
function updateErrBox() {
  const act = activeErrors(video.currentTime || 0);
  const key = act.map((e) => e.key + e.rep + e.text).join("|");
  if (key === lastErrKey) return;
  lastErrKey = key;
  if (act.length > 0) {
    errBoxEl.classList.add("active");
    errBoxEl.innerHTML = act.map((e) => '<div class="errline">⚠ ' + escHtml(e.text) + "</div>").join("");
  } else {
    errBoxEl.classList.remove("active");
    errBoxEl.innerHTML = '<span class="dim">Помилок зараз немає</span>';
  }
}

function seekTo(t, pause) {
  const dur = video.duration || 0;
  video.currentTime = clamp(t, 0, dur);
  if (pause) video.pause();
}

function renderTables() {
  const n = reps.length;
  const h = curRules().headers;
  let avgDown = "—";
  let avgUp = "—";
  if (n > 0) {
    let sd = 0, su = 0;
    for (const r of reps) { sd += r.down; su += r.up; }
    avgDown = (sd / n).toFixed(1) + " с";
    avgUp = (su / n).toFixed(1) + " с";
  }
  const downLabel = exerciseSel.value === "pulldown" ? "тяга" : "вниз";
  summaryEl.innerHTML = "Повторів: <b>" + n + "</b> · Темп: " + downLabel + " <b>" + avgDown +
    "</b> / вгору <b>" + avgUp + "</b> · Зауважень: <b>" + errors.length + "</b>";

  repsBody.innerHTML = reps.map((r) => {
    const errs = errors.filter((e) => e.rep === r.n);
    const st = errs.length > 0
      ? '<span class="bad">' + errs.map((e) => escHtml(e.short)).join(", ") + "</span>"
      : '<span class="ok">ОК</span>';
    return '<tr class="click" data-t="' + r.tStart.toFixed(2) + '"><td>' + r.n + "</td><td>" +
      r.down.toFixed(1) + "</td><td>" + r.pause.toFixed(1) + "</td><td>" + r.up.toFixed(1) + "</td><td>" +
      Math.round(r.min) + "°–" + Math.round(r.max) + "°</td><td>" + st + "</td></tr>";
  }).join("");

  const sorted = errors.slice().sort((a, b) => a.wins[0][0] - b.wins[0][0]);
  logBox.innerHTML = sorted.length === 0
    ? '<span class="dim">Помилок поки немає</span>'
    : sorted.map((e) => {
      const t0 = e.wins[0][0];
      return '<div class="logrow" data-t="' + t0.toFixed(2) + '">' + fmtTime(t0) +
        " • Повтор " + e.rep + " — " + escHtml(e.text) + "</div>";
    }).join("");

  thDownEl.textContent = h.down;
  thPauseEl.textContent = h.pause;
  thUpEl.textContent = h.up;
}

repsBody.addEventListener("click", (e) => {
  const tr = e.target.closest("tr");
  if (tr && tr.dataset.t !== undefined) seekTo(parseFloat(tr.dataset.t), false);
});
logBox.addEventListener("click", (e) => {
  const row = e.target.closest(".logrow");
  if (row && row.dataset.t !== undefined) seekTo(parseFloat(row.dataset.t) - 0.2, true);
});

function setConf(kind) {
  if (kind === "ok") { confEl.textContent = "Впевненість: ОК"; confEl.style.color = "#66bb6a"; }
  else if (kind === "low") { confEl.textContent = "Низька впевненість"; confEl.style.color = "#ffa726"; }
  else if (kind === "jump") { confEl.textContent = "Глючний кадр відкинуто"; confEl.style.color = "#ffa726"; }
  else if (kind === "calib") { confEl.textContent = "Вибираю сторону..."; confEl.style.color = ""; }
  else confEl.textContent = "";
}

function updateLabels() {
  const rules = curRules();
  angleNameEl.textContent = rules.angleName;
  angleEl.textContent = "—";
  angleEl.style.color = "";
  phaseEl.textContent = "—";
  sideInfoEl.textContent = "";
  coordInfoEl.textContent = "";
  thDownEl.textContent = rules.headers.down;
  thPauseEl.textContent = rules.headers.pause;
  thUpEl.textContent = rules.headers.up;
  setConf("");
  updateCameraUi();
}

// ============================================================
// 13. ОБРОБКА КАДРУ (МОНОТОННИЙ TIMESTAMP + 2D/3D)
// ============================================================
function processFrame(previewOnly) {
  const W = canvas.width;
  const H = canvas.height;
  const r = getRoiPixels(W, H);

  if (roiCanvas.width !== r.sw) roiCanvas.width = r.sw;
  if (roiCanvas.height !== r.sh) roiCanvas.height = r.sh;
  roiCtx.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);

  lastTimestampMs = Math.max(lastTimestampMs + 1, Math.round(performance.now()));
  const result = landmarker.detectForVideo(roiCanvas, lastTimestampMs);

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

  view.poses = poses2D;
  view.worldPoses = poses3DRaw;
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

  const appliedPitch = invertPitchInput.checked ? cam.el : -cam.el;
  cam.appliedPitchDeg = appliedPitch;
  const pose3DRot = pose3DRaw ? rotatePitch3D(pose3DRaw, appliedPitch) : null;
  view.targetWorldRot = pose3DRot;

  setTargetInfo(
    target.autoLocked
      ? "Ціль захоплено автоматично. Не та людина? Клікни по потрібній."
      : "Ціль зафіксовано вручну",
    ""
  );

  const t = video.currentTime;
  const res = analyzeFrame(t, pose2D, pose3DRot, W, H, previewOnly);

  if (res.status === "ok" || res.status === "calib") {
    angleEl.textContent = Math.round(res.angle) + "°";
    angleEl.style.color = "";
  } else {
    angleEl.style.color = "#ffa726";
  }
  setConf(res.status === "ok" ? "ok" : res.status);

  const sideLbl = res.sideMode === "both" ? "Обидві (симетрія)"
    : (res.sideMode === "left" ? "Ліва" : "Права");
  sideInfoEl.textContent = "Сторона: " + sideLbl + (sideSel.value === "auto" ? " (авто)" : "");
  coordInfoEl.textContent = "Координати: " + (res.use3D ? "3D world" : "2D") +
    " · " + profileLabel(cam.profile) +
    (Math.abs(appliedPitch) >= 2 ? " · pitch " + (appliedPitch > 0 ? "+" : "") + Math.round(appliedPitch) + "°" : "");

  const smp = sampleAt(t);
  phaseEl.textContent = smp ? smp.ph : (previewOnly && res.angle !== null ? phaseText(t, res.angle, curRules()) : "—");

  render();
  if (cam.gizmoOpen) drawGizmo();
}

function runPausedPreview() {
  if (!landmarker || !video.videoWidth || video.readyState < 2) return;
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
  if (uiDirty && now - lastUiT > 150) {
    renderTables();
    uiDirty = false;
    lastUiT = now;
  }
  if (!landmarker || !video.videoWidth || video.readyState < 2) return;
  if (video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  try {
    processFrame(false);
  } catch (err) {
    showError("Помилка обробки відео: " + (err && err.message ? err.message : err), err);
  }
}

// ============================================================
// 14. (4) НОРМАЛІЗОВАНИЙ ROI, ХІТ-ТЕСТ 8 РУЧОК ТА POINTER EVENTS
// ============================================================
function toVideoNorm(e) {
  const rect = wrap.getBoundingClientRect();
  return {
    x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
    y: clamp((e.clientY - rect.top) / rect.height, 0, 1)
  };
}

function hitTestRoi(e, box) {
  if (!box) return { mode: "outside", cursor: "crosshair" };
  const rect = wrap.getBoundingClientRect();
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

function setRoiUi() {
  hit.classList.toggle("roiMode", roiEditMode);
  roiBtn.classList.toggle("active", roiEditMode);
  if (roiEditMode) {
    roiBtn.textContent = "Редагування ROI";
    roiDoneBtn.hidden = false;
    clearRoiBtn.hidden = !roi;
    roiHintEl.hidden = false;
  } else {
    roiBtn.textContent = roi ? "Редагувати зону" : "Зона (ROI)";
    roiDoneBtn.hidden = true;
    clearRoiBtn.hidden = !roi;
    roiHintEl.hidden = true;
    hit.style.cursor = "pointer";
  }
}

function notifyRoiUpdated() {
  relaxNext = true;
  target.skipped = 0;
  lastVideoTime = -1;
  setRoiUi();
  render();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
}

function finishRoiEdit() {
  roiEditMode = false;
  roiDrag = null;
  setRoiUi();
  setStatus(video.paused ? "Пауза" : "Аналіз...");
  notifyRoiUpdated();
}

hit.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !video.videoWidth) return;
  hit.setPointerCapture(e.pointerId);
  const p = toVideoNorm(e);

  if (!roiEditMode) {
    roiDrag = { mode: "click", startX: e.clientX, startY: e.clientY, startNorm: p, moved: false };
    return;
  }

  const ht = hitTestRoi(e, roi);
  roiDrag = {
    mode: ht.mode === "outside" ? "new" : ht.mode,
    startX: e.clientX,
    startY: e.clientY,
    startNorm: p,
    orig: roi ? { x: roi.x, y: roi.y, w: roi.w, h: roi.h } : null,
    moved: false,
    preview: null
  };
});

hit.addEventListener("pointermove", (e) => {
  if (!roiDrag) {
    if (roiEditMode) {
      hit.style.cursor = hitTestRoi(e, roi).cursor;
    }
    return;
  }

  const distPx = Math.hypot(e.clientX - roiDrag.startX, e.clientY - roiDrag.startY);
  if (!roiDrag.moved && distPx > (roiDrag.mode === "new" ? ROI_CFG.newDragPx : 2)) {
    roiDrag.moved = true;
  }
  if (!roiEditMode || !roiDrag.moved) return;

  const p = toVideoNorm(e);
  const d = roiDrag;

  if (d.mode === "new") {
    const x0 = Math.min(d.startNorm.x, p.x);
    const y0 = Math.min(d.startNorm.y, p.y);
    const w = Math.abs(p.x - d.startNorm.x);
    const h = Math.abs(p.y - d.startNorm.y);
    d.preview = { x: x0, y: y0, w: w, h: h };
    render();
    return;
  }

  const o = d.orig;
  if (!o) return;
  const dx = p.x - d.startNorm.x;
  const dy = p.y - d.startNorm.y;

  if (d.mode === "move") {
    roi = {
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

  roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  render();
});

hit.addEventListener("pointerup", () => {
  if (!roiDrag) return;
  const d = roiDrag;
  roiDrag = null;

  if (!roiEditMode) {
    if (!d.moved) lockTargetAt(d.startNorm);
    return;
  }

  if (d.mode === "new") {
    if (d.moved && d.preview) {
      if (d.preview.w >= ROI_CFG.minSize && d.preview.h >= ROI_CFG.minSize) {
        roi = d.preview;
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

hit.addEventListener("pointercancel", () => {
  roiDrag = null;
  render();
});

roiBtn.addEventListener("click", () => {
  if (roiEditMode) {
    finishRoiEdit();
    return;
  }
  roiEditMode = true;
  setRoiUi();
  setStatus(roi
    ? "Редагування ROI: тягни за ручки або переміщуй рамку"
    : "Зона (ROI): протягни рамку навколо себе");
  render();
});

roiDoneBtn.addEventListener("click", finishRoiEdit);

clearRoiBtn.addEventListener("click", () => {
  roi = null;
  roiEditMode = false;
  roiDrag = null;
  setStatus(video.paused ? "Пауза" : "Аналіз...");
  notifyRoiUpdated();
});

// ============================================================
// 15. ПОДІЇ ГІЗМО, КАЛІБРУВАННЯ ТА ВІДЕО
// ============================================================
camBtn.addEventListener("click", () => setGizmoOpen(!cam.gizmoOpen));
gizmoDoneBtn.addEventListener("click", () => setGizmoOpen(false));

gizmoViewMannequinBtn.addEventListener("click", () => {
  cam.gizmoView = "mannequin";
  gizmoViewMannequinBtn.classList.add("is-active");
  gizmoViewLiveBtn.classList.remove("is-active");
  drawGizmo();
});

gizmoViewLiveBtn.addEventListener("click", () => {
  cam.gizmoView = "live";
  gizmoViewLiveBtn.classList.add("is-active");
  gizmoViewMannequinBtn.classList.remove("is-active");
  drawGizmo();
});

gizmoCanvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  gizmoCanvas.setPointerCapture(e.pointerId);
  cam.gizmoDrag = { x: e.clientX, y: e.clientY, az: cam.az, el: cam.el };
  if (cam.auto) {
    cam.auto = false;
    updateCameraUi();
  }
});

gizmoCanvas.addEventListener("pointermove", (e) => {
  if (!cam.gizmoDrag) return;
  const dx = e.clientX - cam.gizmoDrag.x;
  const dy = e.clientY - cam.gizmoDrag.y;
  cam.az = normalizeAz(cam.gizmoDrag.az + dx * 0.65);
  cam.el = clamp(cam.gizmoDrag.el + dy * 0.48, -65, 65);
  updateCameraUi();
});

function endGizmoDrag() {
  if (!cam.gizmoDrag) return;
  cam.gizmoDrag = null;
  resetTemporal();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
}
gizmoCanvas.addEventListener("pointerup", endGizmoDrag);
gizmoCanvas.addEventListener("pointercancel", endGizmoDrag);

for (const btn of gizmoPresetBtns) {
  btn.addEventListener("click", () => {
    if (btn.dataset.reset) {
      applyManualCamera(0, 0);
      return;
    }
    const az = btn.dataset.az !== undefined ? Number(btn.dataset.az) : null;
    const el = btn.dataset.el !== undefined ? Number(btn.dataset.el) : null;
    applyManualCamera(az, el);
  });
}

camAutoInput.addEventListener("change", () => {
  cam.auto = camAutoInput.checked;
  if (cam.auto) cam.autoHasData = false;
  resetTemporal();
  updateCameraUi();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
});

coordModeSel.addEventListener("change", () => {
  resetTemporal();
  updateCameraUi();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
});

invertPitchInput.addEventListener("change", () => {
  resetTemporal();
  updateCameraUi();
  if (video.paused && landmarker && video.videoWidth && video.readyState >= 2) {
    runPausedPreview();
  }
});

calibBtn.addEventListener("click", calibrateCurrentFrame);

resetTrackerBtn.addEventListener("click", () => {
  resetTargetState();
  resetAnalysis();
  clearCalibration();
  view.poses = [];
  view.worldPoses = [];
  view.centers = [];
  view.selPts = [];
  updateLabels();
  setTargetInfo("Трекер і статистику скинуто", "");
  render();
  if (cam.gizmoOpen) drawGizmo();
});

document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
  if (e.key === "Escape" && cam.gizmoOpen) {
    setGizmoOpen(false);
    return;
  }
  if (e.key === "Enter" && roiEditMode && tag !== "input" && tag !== "select" && tag !== "textarea") {
    e.preventDefault();
    finishRoiEdit();
  }
});

function fitWrap() {
  if (!video.videoWidth) { wrap.style.maxWidth = "860px"; return; }
  const aspect = video.videoWidth / video.videoHeight;
  const maxH = Math.max(240, window.innerHeight * 0.56);
  wrap.style.maxWidth = Math.min(860, maxH * aspect) + "px";
}
window.addEventListener("resize", () => {
  fitWrap();
  render();
  if (cam.gizmoOpen) drawGizmo();
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (!file) return;
  clearError();
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);

  roi = null;
  roiEditMode = false;
  roiDrag = null;
  cam.autoHasData = false;
  resetTargetState();
  resetAnalysis();
  clearCalibration();
  view.poses = [];
  view.worldPoses = [];
  view.centers = [];
  view.selPts = [];
  updateLabels();
  setRoiUi();
  setTargetInfo("", "");
  render();

  video.src = currentUrl;
  video.load();
});

video.addEventListener("loadedmetadata", () => {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  fitWrap();
  lastVideoTime = -1;
  setStatus(landmarker ? "Відео завантажено, натисни Play" : "Відео завантажено, чекаю модель...");
});

video.addEventListener("play", () => { if (landmarker && !roiEditMode) setStatus("Аналіз..."); });
video.addEventListener("pause", () => { if (landmarker && !roiEditMode) setStatus("Пауза"); });
video.addEventListener("ended", () => {
  if (M.state === "ASCENT" && M.ascMax - M.repMin >= curRules().minRange) {
    finishRep(curRules(), true);
    enterTop(M.tAscMax, M.ascMax);
  }
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, curRules());
  }
  uiDirty = true;
});

video.addEventListener("seeked", () => {
  resetTemporal();
  lastVideoTime = -1;
  relaxNext = true;
});

video.addEventListener("error", () => {
  const code = video.error ? video.error.code : "?";
  showError("Не вдалося відкрити відео (код " + code + "). Спробуй mp4 (H.264).");
});

exerciseSel.addEventListener("change", () => { resetAnalysis(); updateLabels(); render(); });
sideSel.addEventListener("change", () => { resetAnalysis(); updateLabels(); render(); });
modelSel.addEventListener("change", initModel);
detInput.addEventListener("change", applyThresholds);
presInput.addEventListener("change", applyThresholds);
trackInput.addEventListener("change", applyThresholds);

// Старт
resetMachine();
updateLabels();
setRoiUi();
fitWrap();
requestAnimationFrame(loop);
initModel();
