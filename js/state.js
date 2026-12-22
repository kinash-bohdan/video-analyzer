// ====== DOM-ЕЛЕМЕНТИ ======
export const dom = {
  fileInput: document.getElementById("fileInput"),
  exerciseSel: document.getElementById("exerciseSel"),
  sideSel: document.getElementById("sideSel"),
  camBtn: document.getElementById("camBtn"),
  roiBtn: document.getElementById("roiBtn"),
  roiDoneBtn: document.getElementById("roiDoneBtn"),
  clearRoiBtn: document.getElementById("clearRoiBtn"),
  roiHintEl: document.getElementById("roiHint"),
  calibBtn: document.getElementById("calibBtn"),
  calibInfoEl: document.getElementById("calibInfo"),
  resetTrackerBtn: document.getElementById("resetTrackerBtn"),
  statusEl: document.getElementById("status"),
  targetInfoEl: document.getElementById("targetInfo"),
  errorEl: document.getElementById("error"),

  wrap: document.getElementById("wrap"),
  video: document.getElementById("video"),
  canvas: document.getElementById("canvas"),
  ctx: document.getElementById("canvas").getContext("2d"),
  hit: document.getElementById("hit"),

  gizmoPanel: document.getElementById("gizmoPanel"),
  gizmoCanvas: document.getElementById("gizmoCanvas"),
  gizmoCtx: document.getElementById("gizmoCanvas").getContext("2d"),
  gizmoDoneBtn: document.getElementById("gizmoDoneBtn"),
  gizmoViewMannequinBtn: document.getElementById("gizmoViewMannequin"),
  gizmoViewLiveBtn: document.getElementById("gizmoViewLive"),
  gizmoPresetBtns: document.querySelectorAll(".gizmo-presets button"),
  camAutoInput: document.getElementById("camAuto"),
  coordModeSel: document.getElementById("coordMode"),
  invertPitchInput: document.getElementById("invertPitch"),
  gizmoAnglesEl: document.getElementById("gizmoAngles"),
  gizmoModeInfoEl: document.getElementById("gizmoModeInfo"),
  camWarnEl: document.getElementById("camWarn"),
  depthHintEl: document.getElementById("depthHint"),
  pitchDebugEl: document.getElementById("pitchDebug"),
  profileDebugEl: document.getElementById("profileDebug"),

  angleNameEl: document.getElementById("angleName"),
  angleEl: document.getElementById("angle"),
  phaseEl: document.getElementById("phase"),
  sideInfoEl: document.getElementById("sideInfo"),
  coordInfoEl: document.getElementById("coordInfo"),
  confEl: document.getElementById("conf"),
  metricChipsEl: document.getElementById("metricChips"),
  metricDescEl: document.getElementById("metricDesc"),

  errBoxEl: document.getElementById("errBox"),
  logCardEl: document.getElementById("logCard"),
  logFiltersEl: document.getElementById("logFilters"),
  expandLogBtn: document.getElementById("expandLogBtn"),
  logBox: document.getElementById("logBox"),

  summaryEl: document.getElementById("summary"),
  reviewBoxEl: document.getElementById("reviewBox"),
  waveCanvas: document.getElementById("waveCanvas"),
  waveCtx: document.getElementById("waveCanvas").getContext("2d"),
  thDownEl: document.getElementById("thDown"),
  thPauseEl: document.getElementById("thPause"),
  thUpEl: document.getElementById("thUp"),
  repsBody: document.getElementById("repsBody"),

  modelSel: document.getElementById("modelSel"),
  detInput: document.getElementById("detInput"),
  presInput: document.getElementById("presInput"),
  trackInput: document.getElementById("trackInput"),
  torsoVertDebugEl: document.getElementById("torsoVertDebug")
};

// ====== ОСНОВНИЙ СТАН ПРОГРАМИ ======
export const state = {
  mp: null,
  fileset: null,
  landmarker: null,
  initToken: 0,
  lastTimestampMs: 0,
  currentUrl: null,
  lastVideoTime: -1,
  roi: null,
  roiEditMode: false,
  roiDrag: null,
  relaxNext: false,
  calib: null,
  autoEarShBase: null,
  samples: [],
  reps: [],
  errors: [],
  allWins: [],
  analysisT: -1,
  bodyScale: 0,
  lastRaw: null,
  lastAcceptedT: null,
  emaFeat: {},
  hist: [],
  liveState: {},
  M: null,
  uiDirty: false,
  lastUiT: 0,
  lastErrKey: null,
  graphDrag: false,

  // ====== ПОЛЯ ФОКУСУ, ФІЛЬТРУ ТА МИГАННЯ (PULLDOWN) ======
  focusMetric: "shoulder",
  logFilter: "all",
  focusErrKey: null,
  focusErrRep: null,
  focusErrUntil: 0,
  lastFeatSnap: null
};

// ====== СТАН КАМЕРИ, ЦІЛІ, АВТОСТОРОНИ ТА ВИДУ ======
export const cam = {
  auto: true,
  autoHasData: false,
  autoAzSmoothed: 0,
  az: 0,
  el: 0,
  profile: "back",
  coordUsed: "3d",
  gizmoOpen: false,
  gizmoView: "mannequin",
  gizmoDrag: null
};

export const target = {
  locked: false,
  autoLocked: false,
  center: null,
  skipped: 0
};

export const autoSide = { sumL: 0, sumR: 0, n: 0, chosen: null };

export const view = {
  poses: [],
  centers: [],
  targetIndex: -1,
  targetWorldRot: null,
  sideMode: "both",
  activeSideForDraw: "left",
  selPts: [],
  selLow: false
};

// ====== ДОПОМІЖНІ УТИЛІТИ ======
export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeAz(deg) {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

export function profileFromAz(azDeg) {
  const a = Math.abs(normalizeAz(azDeg));
  if (a <= 28) return "front";
  if (a >= 152) return "back";
  if (a >= 65 && a <= 115) return "side";
  return "diag";
}

export function profileLabel(p) {
  if (p === "front") return "Спереду";
  if (p === "back") return "Ззаду";
  if (p === "side") return "Збоку";
  return "Діагональ";
}

export function shouldUse3D() {
  const mode = dom.coordModeSel ? dom.coordModeSel.value : "auto";
  if (mode === "3d") return true;
  if (mode === "2d") return false;
  return true;
}

export function syncCoordUsed() {
  cam.coordUsed = shouldUse3D() ? "3d" : "2d";
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

export function fmtDegSmart(val, thr) {
  if (val === null || val === undefined || isNaN(val)) return "—";
  if (Math.abs(val - thr) < 1) return val.toFixed(1) + "°";
  return Math.round(val) + "°";
}

export function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
