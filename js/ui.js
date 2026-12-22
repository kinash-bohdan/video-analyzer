import { GRAPH_CFG, FILTER } from "./config.js";
import { dom, state, view, clamp, fmtTime, escHtml } from "./state.js";
import { curRules, getEffectiveTop } from "./rules/index.js";
import { jointsOf, roiHandlesOf } from "./geometry.js";
import { activeErrors, isBadAt, sampleAt } from "./analyzer.js";
import { updateCameraUi } from "./camera.js";

// ====== КОНФІГ МЕТРИК ТА МАПА ПОМИЛКА → ВКЛАДКА (PULLDOWN) ======
// Пороги (top/bot) синхронізовані з js/rules/pulldown.js
export const PULLDOWN_METRICS = [
  { id: "shoulder", label: "Плече",      title: "Плече до корпусу (широчайші)", unit: "°", yMin: 40, yMax: 185, top: 120, bot: 68,
    desc: "Кут між ліктем, плечем і тазом. Показує, чи тягнеш спиною (внизу ≤ 68°, вгорі ≥ 120°)." },
  { id: "elbow",    label: "Біцепс",     title: "Кут у лікті (біцепс)",         unit: "°", yMin: 40, yMax: 185, top: 150, bot: 80,
    desc: "Кут плече–лікоть–зап'ястя. Занадто гострий — тягнеш біцепсом (ціль ≥ 80°)." },
  { id: "lean",     label: "Спина",      title: "Завал корпусу назад",          unit: "°", yMin: 0,  yMax: 55,  top: 30,  bot: 0,
    desc: "Нахил лінії плече–таз назад від вертикалі (ціль ≤ 30°)." },
  { id: "neck",     label: "Шия",        title: "Шия: відхилення вперед",       unit: "°", yMin: 0,  yMax: 60,  top: 38,  bot: 0,
    desc: "Відхилення лінії вухо–плече від корпусу. Може завищуватися з діагонального ракурсу (ціль ≤ 38°)." },
  { id: "shrug",    label: "Трапеція",   title: "Плечі до вух",                 unit: "%", yMin: 0,  yMax: 60,  top: 28,  bot: 0,
    desc: "Скорочення відстані вухо–плече під час тяги (ціль ≤ 28%)." },
  { id: "flare",    label: "Лікті вбік", title: "Відхил передпліч убік",        unit: "°", yMin: 0,  yMax: 60,  top: 32,  bot: 0,
    desc: "Відхил передпліччя (лікоть–зап'ястя) від вертикалі вбік (ціль ≤ 32°)." }
];

export const ERR_TO_METRIC = {
  notFullTop: "shoulder",
  shallow: "shoulder",
  fastDown: "shoulder",
  noPause: "shoulder",
  fastUp: "shoulder",
  bicepsCurl: "elbow",
  armAsym: "elbow",
  leanBack: "lean",
  swing: "lean",
  headForward: "neck",
  shrug: "shrug",
  elbowFlare: "flare"
};

// Статус у момент t для конкретної вкладки: "err" | "warn" | "ok"
function metricStatusAt(t, metricId) {
  let hasWarn = false;
  for (const e of state.errors) {
    if (metricId && ERR_TO_METRIC[e.key] !== metricId) continue;
    for (const w of e.wins) {
      if (t >= w[0] - 0.05 && t <= w[1] + 0.15) {
        if (e.level !== "warn") return "err";
        hasWarn = true;
      }
    }
  }
  return hasWarn ? "warn" : "ok";
}

// ====== СТАТУСИ, ПОМИЛКИ, ПІДПИСИ ======
export function setStatus(text) {
  dom.statusEl.textContent = text;
}

export function setTargetInfo(text, kind) {
  dom.targetInfoEl.textContent = text;
  dom.targetInfoEl.style.color = kind === "hint" ? "#4fc3f7" : (kind === "warn" ? "#ffa726" : "");
}

export function showError(text, err) {
  if (dom.errorEl.textContent === text) return;
  dom.errorEl.textContent = text;
  console.error(text, err || "");
}

export function clearError() {
  dom.errorEl.textContent = "";
}

export function setConf(kind) {
  if (kind === "ok") { dom.confEl.textContent = "Впевненість: ОК"; dom.confEl.style.color = "#66bb6a"; }
  else if (kind === "low") { dom.confEl.textContent = "Низька впевненість"; dom.confEl.style.color = "#ffa726"; }
  else if (kind === "jump") { dom.confEl.textContent = "Глючний кадр відкинуто"; dom.confEl.style.color = "#ffa726"; }
  else if (kind === "calib") { dom.confEl.textContent = "Вибираю сторону..."; dom.confEl.style.color = ""; }
  else dom.confEl.textContent = "";
}

export function updateLabels() {
  const rules = curRules();
  dom.angleNameEl.textContent = rules.angleName;
  dom.angleEl.textContent = "—";
  dom.angleEl.style.color = "";
  dom.phaseEl.textContent = "—";
  dom.sideInfoEl.textContent = "";
  dom.coordInfoEl.textContent = "";
  dom.thDownEl.textContent = rules.headers.down;
  dom.thPauseEl.textContent = rules.headers.pause;
  dom.thUpEl.textContent = rules.headers.up;
  setConf("");
  updateCameraUi();
  renderMetricChips();
}

// ====== ВКЛАДКИ МЕТРИК ПІД ГОЛОВНИМ КУТОМ ======
let lastChipsHtml = "";

export function renderMetricChips() {
  const isPd = dom.exerciseSel.value === "pulldown";
  dom.metricChipsEl.hidden = !isPd;
  dom.metricDescEl.hidden = !isPd;
  if (!isPd) return;

  const t = dom.video.currentTime || 0;
  // На паузі беремо значення з історії для цього моменту (після перемотки), під час програвання — з останнього кадру
  const snap = (dom.video.paused ? sampleAt(t) : null) || state.lastFeatSnap || {};
  const act = activeErrors(t);
  const badMetrics = new Set(act.map((e) => ERR_TO_METRIC[e.key]).filter(Boolean));
  const fmt = (m) => {
    const v = snap[m.id];
    return (v !== null && v !== undefined && isFinite(v)) ? Math.round(v) + m.unit : "—";
  };

  // Велике число, назва й коротке пояснення ведуться активною вкладкою
  const fm = PULLDOWN_METRICS.find((m) => m.id === state.focusMetric) || PULLDOWN_METRICS[0];
  dom.angleNameEl.textContent = fm.title;
  dom.angleEl.textContent = fmt(fm);
  if (dom.metricDescEl.textContent !== fm.desc) dom.metricDescEl.textContent = fm.desc;

  const html = PULLDOWN_METRICS.map((m) => {
    const cls = ["chip"];
    if (state.focusMetric === m.id) cls.push("is-active");
    if (badMetrics.has(m.id)) cls.push("is-bad");
    else if (snap[m.id] !== null && snap[m.id] !== undefined) cls.push("is-ok");
    return '<button type="button" class="' + cls.join(" ") + '" data-metric="' + m.id + '">' +
      m.label + " " + fmt(m) + "</button>";
  }).join("");

  // Не перемальовуємо кнопки, поки нічого не змінилось: інакше клік губиться між mousedown і mouseup
  if (html !== lastChipsHtml) {
    dom.metricChipsEl.innerHTML = html;
    lastChipsHtml = html;
  }
}

export function setRoiUi() {
  dom.hit.classList.toggle("roiMode", state.roiEditMode);
  dom.roiBtn.classList.toggle("active", state.roiEditMode);
  if (state.roiEditMode) {
    dom.roiBtn.textContent = "Редагування ROI";
    dom.roiDoneBtn.hidden = false;
    dom.clearRoiBtn.hidden = !state.roi;
    dom.roiHintEl.hidden = false;
  } else {
    dom.roiBtn.textContent = state.roi ? "Редагувати зону" : "Зона (ROI)";
    dom.roiDoneBtn.hidden = true;
    dom.clearRoiBtn.hidden = !state.roi;
    dom.roiHintEl.hidden = true;
    dom.hit.style.cursor = "pointer";
  }
}

export function fitWrap() {
  if (!dom.video.videoWidth) { dom.wrap.style.maxWidth = "860px"; return; }
  const aspect = dom.video.videoWidth / dom.video.videoHeight;
  const maxH = Math.max(240, window.innerHeight * 0.56);
  dom.wrap.style.maxWidth = Math.min(860, maxH * aspect) + "px";
}

// ====== МАЛЮВАННЯ СКЕЛЕТА, ПІДСВІТКИ ПОМИЛОК ТА ROI ======
function drawSeg(ctx, p1, p2, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
}

function drawPose(ctx, pose, lineColor, dotColor, lineW, dotR) {
  ctx.setLineDash([]);
  for (const conn of state.mp.PoseLandmarker.POSE_CONNECTIONS) {
    drawSeg(ctx, pose[conn.start], pose[conn.end], lineColor, lineW);
  }
  ctx.fillStyle = dotColor;
  for (const p of pose) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Дуга кута у вершині двох відрізків помилки + підпис із короткою назвою та значенням
function drawErrAngle(ctx, J, e, k) {
  const a = e.segs[0];
  const b = e.segs[1];
  const noArc = e.key === "fastDown" || e.key === "noPause" || e.key === "fastUp";
  const vName = (!noArc && b) ? a.find((n) => b.includes(n)) : null;
  let lx, ly;
  ctx.save();
  if (vName) {
    const v = J[vName];
    const pa = J[a[0] === vName ? a[1] : a[0]];
    const pb = J[b[0] === vName ? b[1] : b[0]];
    if (!v || !pa || !pb) { ctx.restore(); return; }
    const a1 = Math.atan2(pa.y - v.y, pa.x - v.x);
    const a2 = Math.atan2(pb.y - v.y, pb.x - v.x);
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const r = 34 * k;
    ctx.fillStyle = "rgba(255, 82, 82, 0.28)";
    ctx.strokeStyle = "#ff5252";
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    ctx.arc(v.x, v.y, r, a1, a1 + diff, diff < 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const mid = a1 + diff / 2;
    lx = v.x + Math.cos(mid) * (r + 16 * k);
    ly = v.y + Math.sin(mid) * (r + 16 * k);
  } else {
    const p1 = J[a[0]];
    const p2 = J[a[1]];
    if (!p1 || !p2) { ctx.restore(); return; }
    lx = (p1.x + p2.x) / 2;
    ly = (p1.y + p2.y) / 2;
  }
  ctx.font = "600 " + Math.round(13 * k) + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tw = ctx.measureText(e.short).width + 10 * k;
  ctx.fillStyle = "rgba(20, 8, 10, 0.85)";
  ctx.fillRect(lx - tw / 2, ly - 10 * k, tw, 20 * k);
  ctx.fillStyle = "#ff8a80";
  ctx.fillText(e.short, lx, ly);
  ctx.restore();
}

export function render() {
  const ctx = dom.ctx;
  const canvas = dom.canvas;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!canvas.width) return;
  const W = canvas.width;
  const H = canvas.height;
  const k = W / (canvas.clientWidth || W);

  if (state.mp) {
    for (let i = 0; i < view.poses.length; i++) {
      if (i === view.targetIndex) continue;
      drawPose(ctx, view.poses[i], "rgba(180,180,180,0.35)", "rgba(180,180,180,0.35)", 2 * k, 2 * k);
    }

    if (view.targetIndex >= 0 && view.poses[view.targetIndex]) {
      const pose = view.poses[view.targetIndex];
      drawPose(ctx, pose, "#6fd08c", "#ffffff", 2.5 * k, 3 * k);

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

      // ====== ПІДСВІТКА ПРОБЛЕМНОЇ ЗОНИ НА ВІДЕО ======
      const act = activeErrors(dom.video.currentTime);
      const sidesToDraw = view.sideMode === "both" ? ["left", "right"] : [view.activeSideForDraw];
      const pulse = 0.72 + 0.28 * Math.sin(performance.now() * 0.004);
      const hasFocus = state.focusErrKey && performance.now() < state.focusErrUntil;
      const toDraw = hasFocus ? act.filter((e) => e.key === state.focusErrKey) : act;
      ctx.setLineDash([]);
      for (const e of toDraw) {
        for (const s of sidesToDraw) {
          const J = jointsOf(pose, s);
          for (const sg of e.segs) {
            const p1 = J[sg[0]];
            const p2 = J[sg[1]];
            if (!p1 || !p2) continue;
            ctx.save();
            ctx.globalAlpha = hasFocus ? pulse : 0.92;
            drawSeg(ctx, p1, p2, "#ff5252", (hasFocus ? 8 : 5.5) * k);
            ctx.fillStyle = "#ff5252";
            for (const p of [p1, p2]) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, (hasFocus ? 6 : 4.8) * k, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          drawErrAngle(ctx, J, e, k);
        }
      }
    }
  }

  const d = state.roiDrag;
  const drawBox = (d && d.mode === "new" && d.moved && d.preview) ? d.preview : state.roi;
  if (!drawBox) return;

  const rx = drawBox.x * W;
  const ry = drawBox.y * H;
  const rw = drawBox.w * W;
  const rh = drawBox.h * H;

  if (state.roiEditMode) {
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

    const hs = 6.5 * k;
    for (const h of roiHandlesOf(drawBox)) {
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

// ====== ГРАФІК З ПЕРЕМИКАННЯМ ВКЛАДКИ (PULLDOWN) ======
export function drawGraph() {
  const c = dom.waveCanvas;
  const dpr = window.devicePixelRatio || 1;
  const cssW = c.clientWidth;
  const cssH = c.clientHeight;
  if (!cssW || !cssH) return;
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (c.width !== pw || c.height !== ph) {
    c.width = pw;
    c.height = ph;
  }
  const g = dom.waveCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);

  const dur = dom.video.duration;
  if (!dur || !isFinite(dur)) {
    g.fillStyle = "#6c7685";
    g.font = "12px system-ui";
    g.fillText("Графік з'явиться після вибору відео", 10, 20);
    return;
  }

  const rules = curRules();
  const isPd = dom.exerciseSel.value === "pulldown";
  const mCfg = isPd
    ? (PULLDOWN_METRICS.find((m) => m.id === state.focusMetric) || PULLDOWN_METRICS[0])
    : { id: "a", yMin: GRAPH_CFG.yMin, yMax: GRAPH_CFG.yMax, top: getEffectiveTop(rules).enter, bot: rules.graphBottom, unit: "°" };

  const { pad } = GRAPH_CFG;
  const yMin = mCfg.yMin;
  const yMax = mCfg.yMax;
  const plotW = cssW - pad.l - pad.r;
  const plotH = cssH - pad.t - pad.b;
  const X = (t) => pad.l + (t / dur) * plotW;
  const Y = (v) => pad.t + (1 - (clamp(v, yMin, yMax) - yMin) / (yMax - yMin)) * plotH;
  const valOf = (s) => (!isPd || mCfg.id === "a") ? s.a : (s[mCfg.id] !== null && s[mCfg.id] !== undefined ? s[mCfg.id] : null);

  g.font = "10px system-ui";
  g.fillStyle = "#7a8596";
  g.strokeStyle = "#222832";
  g.lineWidth = 1;
  g.setLineDash([]);
  const mid = Math.round((yMin + yMax) * 0.5);
  for (const v of [yMin, mid, yMax]) {
    g.beginPath(); g.moveTo(pad.l, Y(v)); g.lineTo(cssW - pad.r, Y(v)); g.stroke();
    g.fillText(v + mCfg.unit, 4, Y(v) + 3);
  }

  g.setLineDash([5, 4]);
  g.strokeStyle = "#5c8560";
  g.beginPath(); g.moveTo(pad.l, Y(mCfg.top)); g.lineTo(cssW - pad.r, Y(mCfg.top)); g.stroke();
  if (mCfg.bot > yMin) {
    g.strokeStyle = "#8a7549";
    g.beginPath(); g.moveTo(pad.l, Y(mCfg.bot)); g.lineTo(cssW - pad.r, Y(mCfg.bot)); g.stroke();
  }
  g.setLineDash([]);

  const S = state.samples;
  g.lineWidth = 2;
  g.lineJoin = "round";
  let prevColor = null;
  for (let i = 1; i < S.length; i++) {
    const v0 = valOf(S[i - 1]);
    const v1 = valOf(S[i]);
    if (v0 === null || v1 === null) {
      if (prevColor) { g.stroke(); prevColor = null; }
      continue;
    }
    const dt = S[i].t - S[i - 1].t;
    if (dt > 0.25) {
      if (prevColor) { g.stroke(); prevColor = null; }
      if (dt <= FILTER.gapSec) {
        g.save();
        g.strokeStyle = "rgba(255, 167, 38, 0.55)";
        g.setLineDash([3, 3]);
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(X(S[i - 1].t), Y(v0));
        g.lineTo(X(S[i].t), Y(v1));
        g.stroke();
        g.restore();
      }
      continue;
    }
    // На графіку розрізняємо реальну помилку (червоний), «на грані» (яскраво-жовтий) і норму (зелений)
    const st = metricStatusAt(S[i].t, isPd ? mCfg.id : null);
    const col = st === "err" ? "#ff5252" : (st === "warn" ? "#ffd54f" : "#66bb6a");
    if (col !== prevColor) {
      if (prevColor) g.stroke();
      g.beginPath();
      g.strokeStyle = col;
      g.lineWidth = st === "warn" ? 3.2 : (st === "err" ? 2.5 : 2);
      g.moveTo(X(S[i - 1].t), Y(v0));
      prevColor = col;
    }
    g.lineTo(X(S[i].t), Y(v1));
  }
  if (prevColor) g.stroke();

  const px = X(clamp(dom.video.currentTime, 0, dur));
  g.strokeStyle = "#ffffff";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px, pad.t);
  g.lineTo(px, cssH - pad.b);
  g.stroke();
}

export function graphSeek(e) {
  const dur = dom.video.duration;
  if (!dur || !isFinite(dur)) return;
  const { pad } = GRAPH_CFG;
  const rect = dom.waveCanvas.getBoundingClientRect();
  const frac = (e.clientX - rect.left - pad.l) / (rect.width - pad.l - pad.r);
  dom.video.currentTime = clamp(frac, 0, 1) * dur;
}

export function updateErrBox() {
  const act = activeErrors(dom.video.currentTime || 0);
  const key = act.map((e) => e.key + e.rep + e.level + e.text).join("|");
  if (key === state.lastErrKey) return;
  state.lastErrKey = key;
  if (act.length > 0) {
    const hasErr = act.some((e) => e.level !== "warn");
    dom.errBoxEl.classList.toggle("active", hasErr);
    dom.errBoxEl.classList.toggle("is-warn", !hasErr);
    dom.errBoxEl.innerHTML = act.map((e) =>
      e.level === "warn"
        ? '<div class="errline is-warn">~ ' + escHtml(e.text) + "</div>"
        : '<div class="errline">⚠ ' + escHtml(e.text) + "</div>"
    ).join("");
  } else {
    dom.errBoxEl.classList.remove("active", "is-warn");
    dom.errBoxEl.innerHTML = '<span class="dim">Помилок зараз немає</span>';
  }
}

export function seekTo(t, pause) {
  const dur = dom.video.duration || 0;
  dom.video.currentTime = clamp(t, 0, dur);
  if (pause) dom.video.pause();
}

// ====== ПІДСУМКОВЕ РЕВ'Ю ПІДХОДУ (ПОМИЛКИ В > 50% ПОВТОРІВ) ======
const REVIEW_TIPS = {
  shallow:     "Дотягуй лікті ближче до корпусу — бракує амплітуди внизу.",
  notFullTop:  "Повністю випрямляй руки у верхній точці.",
  bicepsCurl:  "Менше згинай лікоть — тягни насамперед спиною, а не біцепсом.",
  fastDown:    "Опускай/тягни трохи плавніше, без різкого зриву вниз.",
  noPause:     "Роби коротку паузу в нижній точці.",
  fastUp:      "Повертай руки вгору повільніше й під контролем.",
  leanBack:    "Зменш завал корпусу назад.",
  swing:       "Фіксуй корпус — менше розгойдування.",
  headForward: "Тримай шию нейтрально, не висувай голову вперед (перевір також ракурс камери).",
  armAsym:     "Вирівняй обидві руки — зараз різна висота або кут.",
  shrug:       "Опускай плечі вниз, не задирай їх до вух.",
  elbowFlare:  "Тримай передпліччя ближче до вертикалі."
};

function renderReviewBox(n) {
  const el = dom.reviewBoxEl;
  if (!el) return;
  if (n < 2) {
    el.hidden = true;
    el.classList.remove("is-good");
    el.innerHTML = "";
    return;
  }

  // Рахуємо кількість унікальних повторів лише для реальних помилок (без жовтої зони "warn")
  const byKey = new Map();
  for (const e of state.errors) {
    if (e.level === "warn") continue;
    if (e.rep < 1 || e.rep > n) continue;
    let set = byKey.get(e.key);
    if (!set) { set = new Set(); byKey.set(e.key, set); }
    set.add(e.rep);
  }

  const hits = [];
  for (const [key, repsSet] of byKey.entries()) {
    if (repsSet.size > n * 0.5) {
      hits.push({
        key,
        count: repsSet.size,
        pct: Math.round((repsSet.size / n) * 100),
        tip: REVIEW_TIPS[key] || ("Повторювана помилка: " + key)
      });
    }
  }
  hits.sort((a, b) => b.count - a.count);

  el.hidden = false;
  if (hits.length === 0) {
    el.classList.add("is-good");
    el.innerHTML = "Добра серія: системних помилок (&gt; 50% повторів) немає.";
    return;
  }

  el.classList.remove("is-good");
  el.innerHTML = '<div class="review-title">На що звернути увагу (частіше ніж у 50% повторів):</div>' +
    '<ul class="review-list">' +
    hits.map((h) => "<li>" + escHtml(h.tip) + " <b>(" + h.count + "/" + n + ", " + h.pct + "%)</b></li>").join("") +
    "</ul>";
}

// ====== ТАБЛИЦЯ ПОВТОРІВ, ФІЛЬТРИ ТА ЖУРНАЛ ПОМИЛОК ======
export function renderTables() {
  const n = state.reps.length;
  const h = curRules().headers;
  let avgDown = "—";
  let avgUp = "—";
  if (n > 0) {
    let sd = 0, su = 0;
    for (const r of state.reps) { sd += r.down; su += r.up; }
    avgDown = (sd / n).toFixed(1) + " с";
    avgUp = (su / n).toFixed(1) + " с";
  }
  const downLabel = dom.exerciseSel.value === "pulldown" ? "тяга" : "вниз";
  const errCount = state.errors.filter((e) => e.level !== "warn").length;
  const warnCount = state.errors.length - errCount;
  dom.summaryEl.innerHTML = "Повторів: <b>" + n + "</b> · Темп: " + downLabel + " <b>" + avgDown +
    "</b> / вгору <b>" + avgUp + "</b> · Зауважень: <b>" + errCount + "</b>" +
    (warnCount > 0 ? ' · <span class="warn">На грані: <b>' + warnCount + "</b></span>" : "");

  renderReviewBox(n);

  dom.repsBody.innerHTML = state.reps.map((r) => {
    const errs = state.errors.filter((e) => e.rep === r.n);
    const st = errs.length > 0
      ? errs.map((e) => '<span class="' + (e.level === "warn" ? "warn" : "bad") + '">' + escHtml(e.short) + "</span>").join(", ")
      : '<span class="ok">ОК</span>';
    return '<tr class="click" data-t="' + r.tStart.toFixed(2) + '"><td>' + r.n + "</td><td>" +
      r.down.toFixed(1) + "</td><td>" + r.pause.toFixed(1) + "</td><td>" + r.up.toFixed(1) + "</td><td>" +
      Math.round(r.min) + "°–" + Math.round(r.max) + "°</td><td>" + st + "</td></tr>";
  }).join("");

  const isPd = dom.exerciseSel.value === "pulldown";
  dom.logFiltersEl.hidden = !isPd || state.errors.length === 0;
  if (isPd && state.errors.length > 0) {
    const counts = { all: state.errors.length };
    for (const e of state.errors) counts[e.key] = (counts[e.key] || 0) + 1;
    const LABELS = {
      all: "Усі",
      shallow: "Недотяг",
      notFullTop: "Верх",
      bicepsCurl: "Біцепс",
      armAsym: "Асиметрія",
      leanBack: "Спина",
      swing: "Спина",
      headForward: "Шия",
      shrug: "Трапеція",
      elbowFlare: "Лікті",
      fastUp: "Темп",
      fastDown: "Темп",
      noPause: "Пауза"
    };
    const keys = ["all", ...Object.keys(counts).filter((k) => k !== "all")];
    dom.logFiltersEl.innerHTML = keys.map((k) =>
      '<button type="button" class="chip' + (state.logFilter === k ? " is-active" : "") +
      '" data-filter="' + k + '">' + (LABELS[k] || k) + " (" + counts[k] + ")</button>"
    ).join("");
  }

  const filtered = state.logFilter === "all"
    ? state.errors
    : state.errors.filter((e) => e.key === state.logFilter);
  const sorted = filtered.slice().sort((a, b) => a.wins[0][0] - b.wins[0][0]);

  // Групуємо помилки по повторах, щоб вони не зливалися в один список
  const groups = new Map();
  for (const e of sorted) {
    let arr = groups.get(e.rep);
    if (!arr) { arr = []; groups.set(e.rep, arr); }
    arr.push(e);
  }
  const repNos = Array.from(groups.keys()).sort((a, b) => a - b);

  dom.logBox.innerHTML = sorted.length === 0
    ? '<span class="dim">Помилок поки немає</span>'
    : repNos.map((repNo) => {
      const items = groups.get(repNo);
      const rows = items.map((e) => {
        const t0 = e.wins[0][0];
        // Перемотка йде на середину вікна помилки, там видно її найкраще
        const tMid = (e.wins[0][0] + e.wins[0][1]) / 2;
        const sel = (state.focusErrKey === e.key && state.focusErrRep === e.rep) ? " is-selected" : "";
        const warnCls = e.level === "warn" ? " is-warn" : "";
        return '<div class="logrow' + sel + warnCls + '" data-t="' + tMid.toFixed(2) + '" data-key="' + e.key + '" data-rep="' + e.rep + '">' +
          fmtTime(t0) + " • " + escHtml(e.text) + "</div>";
      }).join("");
      return '<div class="loggroup"><div class="loggroup-head">Повтор ' + repNo + " (" + items.length + ")</div>" + rows + "</div>";
    }).join("");

  dom.thDownEl.textContent = h.down;
  dom.thPauseEl.textContent = h.pause;
  dom.thUpEl.textContent = h.up;
}
