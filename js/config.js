export const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
export const BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const MODEL_BASE = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/";

export const MODELS = {
  lite:  MODEL_BASE + "pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  full:  MODEL_BASE + "pose_landmarker_full/float16/1/pose_landmarker_full.task",
  heavy: MODEL_BASE + "pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task"
};

export const FILTER = {
  emaAlpha: 0.3,        // коефіцієнт EMA-згладжування кутів
  minVisibility: 0.30,  // зі спини visibility часто падає до 0.35–0.50 навіть при точних точках
  minPresence: 0.45,    // окремо перевіряємо, що точка реально існує в кадрі
  maxJumpDeg: 35,       // макс. стрибок кута за кадр...
  maxJumpDt: 0.1,       // ...якщо минуло менше цієї кількості секунд
  gapSec: 1.5,          // скільки секунд пропусків терпимо до скиду повтору
  holdSec: 0.25,        // дебаунс «живих» помилок (сек)
  topGraceSec: 0.65     // скільки секунд у «Вгорі» чекаємо фінальне випрямлення
};

export const TRACK = {
  jumpFraction: 0.15,   // макс. стрибок центру тулуба (частка більшої сторони ROI)
  maxSkip: 90,          // після 90 пропусків підряд перезахоплюємо ціль
  autoLockMinVis: 0.6,  // мін. видимість тулуба для автозахоплення єдиної людини
  sideCalibFrames: 12   // скільки кадрів калібруємо сторону в режимі «Авто»
};

export const ROI_CFG = {
  minSize: 0.10,        // мін. ширина й висота ROI (10% кадру)
  newDragPx: 8,         // мін. зсув для малювання нової рамки поза старою
  handleRadiusPx: 11    // радіус хіт-тесту ручок (у CSS-пікселях)
};

export const GRAPH_CFG = {
  pad: { l: 34, r: 8, t: 8, b: 14 },
  yMin: 40,
  yMax: 190
};

// Індекси точок MediaPipe Pose: [ліва, права]
export const JOINT = {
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

export function jointIdx(name, side) {
  return JOINT[name][side === "left" ? 0 : 1];
}

// З'єднання для малювання живого 3D-скелета всередині гізмо
export const GIZMO_POSE_LINKS = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [7, 8], [0, 7], [0, 8]
];

// Силует стилізованого манекена обличчям уперед (+Z) у кубі [-1..1]
export const MANNEQUIN = {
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
