import { FILTER } from "./config.js";
import { dom, state, cam, autoSide, view, fmtTime, fmtDegSmart, shouldUse3D } from "./state.js";
import { curRules, curRuleModule, getEffectiveTop } from "./rules/index.js";
import {
  jointsOf,
  computeBilateralSnapshot,
  buildFrameFeatures,
  getCalibBase,
  smoothVal,
  velocities,
  chooseSideMode
} from "./geometry.js";

// ====== СКИДАННЯ СТАНУ АНАЛІЗУ ======
export function resetMachine() {
  state.M = {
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
    activeTopRep: null,
    repHadGap: false
  };
}

export function resetTemporal() {
  state.lastRaw = null;
  state.lastAcceptedT = null;
  state.emaFeat = {};
  state.hist = [];
  state.liveState = {};
}

export function resetAnalysis() {
  state.samples = [];
  state.reps = [];
  state.errors = [];
  state.allWins = [];
  state.analysisT = -1;
  state.bodyScale = 0;
  state.autoEarShBase = null;
  state.lastFeatSnap = null;
  state.focusErrKey = null;
  state.focusErrRep = null;
  state.focusErrUntil = 0;
  autoSide.sumL = 0;
  autoSide.sumR = 0;
  autoSide.n = 0;
  autoSide.chosen = null;
  resetMachine();
  resetTemporal();
  state.lastVideoTime = -1;
  state.uiDirty = true;
  state.lastErrKey = null;
}

// ====== ОБЛІК ПОМИЛОК ТА ВІКОН ======
function rebuildWins() {
  state.allWins = [];
  for (const e of state.errors) {
    for (const w of e.wins) state.allWins.push(w);
  }
}

function dropRepErrors(n) {
  state.errors = state.errors.filter((e) => e.rep !== n);
  rebuildWins();
  state.uiDirty = true;
}

function dropRepErrorByKey(n, key) {
  const before = state.errors.length;
  state.errors = state.errors.filter((e) => !(e.rep === n && e.key === key));
  if (state.errors.length !== before) {
    rebuildWins();
    state.uiDirty = true;
  }
}

function getEntry(key, segs, rep, text, short, level) {
  let e = state.errors.find((x) => x.key === key && x.rep === rep);
  if (!e) {
    e = { key, rep, text, short, segs, wins: [], severity: -Infinity, level: level || "err" };
    state.errors.push(e);
  }
  return e;
}

function addWindow(e, t0, t1) {
  const w = [Math.max(0, t0), t1];
  e.wins.push(w);
  state.allWins.push(w);
  state.uiDirty = true;
  return w;
}

function addEvent(key, t0, t1, text, short, repNo, level) {
  const rule = curRules().rules[key];
  const rNo = repNo !== undefined ? repNo : state.M.curRepNo;
  const e = getEntry(key, rule.segs, rNo, text, short, level);
  e.text = text;
  e.short = short;
  e.level = level || "err";
  addWindow(e, t0, t1);
}

function live(key, cond, t, text, short, severity, level) {
  const rule = curRules().rules[key];
  const lv = level || "err";
  let st = state.liveState[key];
  if (!st) { st = { since: null, win: null, entry: null }; state.liveState[key] = st; }
  if (!cond) { st.since = null; st.win = null; st.entry = null; return; }
  if (st.since === null) st.since = t;
  const sev = severity === undefined ? 0 : severity;
  if (st.win) {
    st.win[1] = t;
    if (st.entry) {
      // Якщо під час того ж повтору з жовтої зони зайшли в червону — підвищуємо до "err", але назад не знижуємо
      const upgrade = lv === "err" && st.entry.level === "warn";
      const sameOrHigher = lv === "err" || st.entry.level === "warn";
      if (upgrade || (sameOrHigher && sev >= st.entry.severity)) {
        st.entry.level = upgrade ? "err" : st.entry.level;
        st.entry.severity = upgrade ? sev : Math.max(st.entry.severity, sev);
        st.entry.text = text;
        st.entry.short = short;
        state.uiDirty = true;
      }
    }
    return;
  }
  if (t - st.since >= FILTER.holdSec) {
    const e = getEntry(key, rule.segs, state.reps.length + 1, text, short, lv);
    const upgrade = lv === "err" && e.level === "warn";
    if (upgrade || (e.level === lv && sev >= e.severity)) {
      e.level = upgrade ? "err" : e.level;
      e.severity = upgrade ? sev : Math.max(e.severity, sev);
      e.text = text;
      e.short = short;
    }
    st.entry = e;
    st.win = addWindow(e, st.since, t);
  }
}

function clearLiveKeys(keys) {
  for (const k of keys) state.liveState[k] = { since: null, win: null, entry: null };
}

// ====== ФІНАЛІЗАЦІЯ ВЕРХНЬОЇ ТОЧКИ ТА ПОВТОРІВ ======
export function finalizeTopRule(rep, rules) {
  if (!rep) return;
  rep.topFinalized = true;
  const rule = rules.rules.notFullTop;
  if (!rule) return;

  const ex = dom.exerciseSel.value;
  const thr = rep.topMinRule !== undefined ? rep.topMinRule : rule.minTopAngle;
  const maxMain = rep.topMaxAngle;

  dropRepErrorByKey(rep.n, "notFullTop");

  const wm = rule.warnMargin !== undefined ? rule.warnMargin : 0;
  // Якщо на підйомі або на вході в TOP був розрив трекінгу (пройшла людина тощо) — не ставимо впевнену червону помилку
  const gapSuffix = rep.hadGap ? " [розрив трекінгу]" : "";

  if (maxMain < thr) {
    const isWarn = rep.hadGap || (wm > 0 && maxMain >= thr - wm);
    const label = isWarn
      ? (ex === "squat" ? "Майже встав угорі" :
         ex === "bench" ? "Майже дотиснув угорі" :
         ex === "pulldown" ? "Майже повне розгинання вгорі" :
         "Майже випрямився вгорі")
      : (ex === "squat" ? "Не встав угорі" :
         ex === "bench" ? "Не дотиснув угорі" :
         ex === "pulldown" ? "Неповне розгинання рук угорі" :
         "Не повністю випрямився вгорі");
    addEvent(
      "notFullTop",
      rep.tEnd - 0.4,
      rep.topPeakT + 0.2,
      label + " (макс. " + fmtDegSmart(maxMain, thr) + ", ціль ≥ " + Math.round(thr) + "°)" + gapSuffix,
      (isWarn ? "На грані " : (ex === "squat" ? "Не встав " : "Недожим ")) + fmtDegSmart(maxMain, thr),
      rep.n,
      isWarn ? "warn" : "err"
    );
    return;
  }

  // topMaxWeak рахує кут ліктя (weakElbow), тому порівнюємо його лише коли mainAngle === "elbow"
  if (ex === "pulldown" && rules.mainAngle === "elbow" && rep.topMaxWeak !== null && rep.topMaxWeak < thr) {
    const isWarn = wm > 0 && rep.topMaxWeak >= thr - wm;
    const weakLabel = rep.topWeakSide === "left" ? "ліва" : "права";
    addEvent(
      "notFullTop",
      rep.tEnd - 0.4,
      rep.topPeakT + 0.2,
      (isWarn ? "Майже повне розгинання вгорі (" : "Неповне розгинання вгорі (") +
        weakLabel + " " + fmtDegSmart(rep.topMaxWeak, thr) + ", ціль ≥ " + Math.round(thr) + "°)",
      (isWarn ? "На грані (" : "Розгин (") + weakLabel[0] + " " + fmtDegSmart(rep.topMaxWeak, thr) + ")",
      rep.n,
      isWarn ? "warn" : "err"
    );
    return;
  }

  if (ex === "squat" && rep.topProfile === "side" && rule.minHipTopSide !== undefined && rep.topMaxHip !== null) {
    if (rep.topMaxHip < rule.minHipTopSide) {
      const isWarn = wm > 0 && rep.topMaxHip >= rule.minHipTopSide - wm;
      addEvent(
        "notFullTop",
        rep.tEnd - 0.4,
        rep.topPeakT + 0.2,
        (isWarn ? "Майже встав угорі" : "Не повністю встав угорі") +
          " (стегно " + fmtDegSmart(rep.topMaxHip, rule.minHipTopSide) +
          ", ціль ≥ " + rule.minHipTopSide + "°; коліно " + Math.round(maxMain) + "°)",
        (isWarn ? "На грані " : "Стегно ") + fmtDegSmart(rep.topMaxHip, rule.minHipTopSide),
        rep.n,
        isWarn ? "warn" : "err"
      );
    }
  }
}

export function softResetMachine() {
  const M = state.M;
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, curRules());
  }
  if (M.state === "DESCENT" || M.state === "ASCENT") dropRepErrors(M.curRepNo);
  resetMachine();
  state.liveState = {};
}

export function enterTop(t, a) {
  const M = state.M;
  M.state = "TOP";
  M.topPeak = a;
  M.lastNearTop = t;
}

function startDescent(t, a, f, snap, t0, topPeak) {
  const M = state.M;
  if (M.activeTopRep && !M.activeTopRep.topFinalized) {
    finalizeTopRule(M.activeTopRep, curRules());
  }
  M.activeTopRep = null;
  M.state = "DESCENT";
  M.curRepNo = state.reps.length + 1;
  M.t0 = t0;
  M.topPeak = topPeak;
  M.repMin = a;
  M.tMin = t;
  M.minFeat = f;
  M.minSnap = snap;
  M.repMinLean = f.lean !== null ? f.lean : Infinity;
  M.repMaxLean = f.lean !== null ? f.lean : -Infinity;
  M.repLeanPeakT = t;
  M.repSamples = [{ t: t0, a: topPeak }, { t, a }];
  M.repHadGap = false;
}

function onTurn(rules) {
  const M = state.M;
  if (M.topPeak - M.repMin < rules.minRange) return;

  const prof = cam.profile;
  const isFrontBack = (prof === "front" || prof === "back");

  if (rules.rules.fastDown && dom.exerciseSel.value !== "pulldown") {
    const downDur = M.tMin - M.t0;
    if (downDur < rules.rules.fastDown.maxSec) {
      addEvent("fastDown", M.t0, M.tMin + 0.3,
        "Швидко вниз (" + downDur.toFixed(1) + " с, ціль ≥ " + rules.rules.fastDown.maxSec.toFixed(1) + " с)",
        "Швидко " + downDur.toFixed(1) + "с");
    }
  }

  const mod = curRuleModule();
  if (rules.rules.shallow && mod.onTurn) {
    mod.onTurn({ M, rules, prof, isFrontBack, addEvent });
  }
}

export function finishRep(rules, enteredTop) {
  const M = state.M;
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
    tEnd,
    down,
    pause,
    up,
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
    topFinalized: false,
    hadGap: !!M.repHadGap
  };

  const mod = curRuleModule();
  if (mod.onFinishRep) {
    const isFrontBack = (cam.profile === "front" || cam.profile === "back");
    mod.onFinishRep({ M, rep, tDownEnd, tUpStart, tEnd, rules, isFrontBack, addEvent });
  }

  state.reps.push(rep);
  if (enteredTop) M.activeTopRep = rep;
  else finalizeTopRule(rep, rules);
  state.uiDirty = true;
}

function trackTopRep(t, a, f, rules) {
  const rep = state.M.activeTopRep;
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
    state.uiDirty = true;
    if (rep.topFinalized) finalizeTopRule(rep, rules);
  }
  if (!rep.topFinalized && rep.topEnteredAt !== null && t - rep.topEnteredAt >= FILTER.topGraceSec) {
    finalizeTopRule(rep, rules);
  }
}

// ====== СТЕЙТ-МАШИНА ПОВТОРІВ ======
function stepMachine(t, a, f, snap, rules) {
  const M = state.M;
  const top = getEffectiveTop(rules);
  if (f.lean !== null && (M.state === "DESCENT" || M.state === "ASCENT")) {
    if (f.lean < M.repMinLean) M.repMinLean = f.lean;
    if (f.lean > M.repMaxLean) { M.repMaxLean = f.lean; M.repLeanPeakT = t; }
  }

  if (M.state === "INIT") {
    if (a >= top.enter - 6) {
      enterTop(t, a);
      return;
    }
    if (a > M.topPeak) { M.topPeak = a; M.lastNearTop = t; }
    else if (a >= M.topPeak - 3) { M.lastNearTop = t; }
    const minInitPeak = Math.min(138, top.enter - 12);
    if (M.topPeak >= minInitPeak && M.topPeak - a >= 10) {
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
    M.repSamples.push({ t, a });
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
    M.repSamples.push({ t, a });
    if (a > M.ascMax) { M.ascMax = a; M.tAscMax = t; M.ascFeat = f; }
    if (a >= top.enter) {
      finishRep(rules, true);
      enterTop(t, a);
    } else if (M.ascMax - a >= rules.turnDelta) {
      // Якщо відскок від дна менший за minRange (шум/коливання внизу, як 73°→95°→61°) — не ріжемо один повтор на два
      if (M.ascMax - M.repMin < rules.minRange) {
        dropRepErrorByKey(M.curRepNo, "shallow");
        M.state = "DESCENT";
        return;
      }
      const peak = M.ascMax;
      const tPeak = M.tAscMax;
      finishRep(rules, false);
      startDescent(t, a, f, snap, tPeak, peak);
    }
  }
}

export function activeErrors(t) {
  return state.errors.filter((e) => e.wins.some((w) => t >= w[0] - 0.05 && t <= w[1] + 0.15));
}

export function isBadAt(t) {
  for (const w of state.allWins) {
    if (t >= w[0] - 0.05 && t <= w[1] + 0.15) return true;
  }
  return false;
}

export function phaseText(t, a, rules) {
  const M = state.M;
  const ph = rules.phases;
  if (M.state === "TOP") return ph.top;
  if (M.state === "DESCENT") {
    const inBottom = a <= M.repMin + rules.bottomBand && (t - M.tMin >= 0.12);
    if (inBottom) return ph.bottom + " · " + Math.max(0, t - M.tMin).toFixed(1) + " с";
    return ph.down + " · " + Math.max(0, t - M.t0).toFixed(1) + " с";
  }
  if (M.state === "ASCENT") {
    if (a <= M.repMin + rules.bottomBand) {
      return ph.bottom + " · " + Math.max(0, t - M.tMin).toFixed(1) + " с";
    }
    return ph.up + " · " + Math.max(0, t - M.tMin).toFixed(1) + " с";
  }
  return "—";
}

export function sampleAt(t) {
  const S = state.samples;
  if (S.length === 0) return null;
  let lo = 0, hi = S.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (S[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  if (Math.abs(S[lo].t - t) > 0.5) return null;
  return S[lo];
}

// ====== ГОЛОВНИЙ АНАЛІЗ КАДРУ ======
export function analyzeFrame(t, pose2D, pose3DRot, W, H, previewOnly) {
  const rules = curRules();
  const use3D = shouldUse3D() && !!pose3DRot;
  cam.coordUsed = use3D ? "3d" : "2d";

  const poseCalc = use3D ? pose3DRot : pose2D;
  const sd = chooseSideMode(pose2D, rules, cam.profile);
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

  const built = buildFrameFeatures(pose2D, poseCalc, sd.mode, use3D, W, H, rules);
  const f = built.f;
  const rawMain = f[rules.mainAngle];
  const snap = computeBilateralSnapshot(poseCalc, use3D, W, H, cam.profile);

  dom.torsoVertDebugEl.textContent = f.lean !== null ? Math.round(f.lean) + "°" : "—";

  const out = { status: "ok", angle: null, replay: false, sideMode: sd.mode, use3D };
  if (!built.ok || rawMain === null) {
    view.selLow = true;
    out.status = "low";
    return out;
  }

  if (!previewOnly && state.lastRaw !== null && state.lastAcceptedT !== null) {
    const dt = t - state.lastAcceptedT;
    if (dt >= 0 && dt < FILTER.maxJumpDt && Math.abs(rawMain - state.lastRaw) > FILTER.maxJumpDeg) {
      view.selLow = true;
      out.status = "jump";
      return out;
    }
  }

  if (previewOnly) {
    out.angle = rawMain;
    return out;
  }

  state.lastRaw = rawMain;
  state.lastAcceptedT = t;

  const sf = {};
  for (const k of Object.keys(f)) {
    const v = f[k];
    sf[k] = typeof v === "number" ? smoothVal(k, v) : v;
  }
  const a = sf[rules.mainAngle];
  out.angle = a;

  if (sf.torsoLen !== null && sf.torsoLen > state.bodyScale) state.bodyScale = sf.torsoLen;
  if (sf.hipY !== null && sf.shY !== null && sf.lean !== null) {
    state.hist.push({ t, hipY: sf.hipY, shY: sf.shY, lean: sf.lean });
    while (state.hist.length > 0 && t - state.hist[0].t > 0.6) state.hist.shift();
  }

  if (snap && snap.earShDistAvg !== null && (state.M.state === "INIT" || state.M.state === "TOP")) {
    if (state.autoEarShBase === null) state.autoEarShBase = snap.earShDistAvg;
    else if (snap.earShDistAvg > state.autoEarShBase) {
      state.autoEarShBase = snap.earShDistAvg * 0.2 + state.autoEarShBase * 0.8;
    }
  }

  // Фільтр крупного плану / виходу з кадру: якщо обох стегон не видно, таз обрізаний знизу або тіло займає забагато кадру — не рахуємо фейковий «хвіст»
  const lSh2 = pose2D[11], rSh2 = pose2D[12], lHip2 = pose2D[23], rHip2 = pose2D[24];
  const shW2 = (lSh2 && rSh2) ? Math.hypot(lSh2.x - rSh2.x, lSh2.y - rSh2.y) : 0;
  const torsoLen2 = (lSh2 && rSh2 && lHip2 && rHip2)
    ? Math.hypot((lSh2.x + rSh2.x) * 0.5 - (lHip2.x + rHip2.x) * 0.5, (lSh2.y + rSh2.y) * 0.5 - (lHip2.y + rHip2.y) * 0.5)
    : 0;
  const hipVisLow = !lHip2 || !rHip2 || Math.max(lHip2.v, rHip2.v) < 0.50;
  const hipsClipped = hipVisLow || (lHip2.y > H * 0.94 && rHip2.y > H * 0.94);
  const tooClose = shW2 > W * 0.50 || torsoLen2 > H * 0.58;
  if (tooClose || hipsClipped) {
    view.selLow = true;
    out.status = "low";
    return out;
  }

  if (!sd.ready) { out.status = "calib"; return out; }
  if (t <= state.analysisT + 0.0005) { out.replay = true; return out; }
  if (state.analysisT >= 0 && t - state.analysisT > 0.25) {
    if (state.M.state === "DESCENT" || state.M.state === "ASCENT") state.M.repHadGap = true;
    if (state.M.activeTopRep && !state.M.activeTopRep.topFinalized) state.M.activeTopRep.hadGap = true;
  }
  if (state.analysisT >= 0 && t - state.analysisT > FILTER.gapSec) softResetMachine();
  state.analysisT = t;

  stepMachine(t, a, sf, snap, rules);

  const prof = cam.profile;
  const isFrontBack = (prof === "front" || prof === "back");
  const M = state.M;
  curRuleModule().evaluateLive({
    t,
    f: sf,
    snap,
    rules,
    vel: velocities(),
    base: getCalibBase(use3D),
    prof,
    isFrontBack,
    bothMode: sd.mode === "both",
    inRep: M.state === "DESCENT" || M.state === "ASCENT",
    ascent: M.state === "ASCENT",
    live,
    clearLiveKeys
  });

  // ====== ЗАПИС УСІХ МЕТРИК ДЛЯ ВКЛАДОК І ГРАФІКА (УНІВЕРСАЛЬНО ДЛЯ PULLDOWN / SQUAT) ======
  const baseObj = getCalibBase(use3D);
  let leanVal = sf.backLean !== null ? sf.backLean : sf.lean;
  // У присіданні на низькому коліні (< 100°) нахил тулуба < 6° — майже напевно збій точки плеча за млинцем
  if (dom.exerciseSel.value === "squat" && sf.knee !== null && sf.knee < 100 && leanVal !== null && leanVal < 6) {
    leanVal = null;
  }
  // На виді ззаду MediaPipe хаотично ліпить точки обличчя на потилицю — метрика шиї недостовірна
  const neckDev = (prof === "back") ? null : (sf.neck !== null ? 180 - sf.neck : null);
  const curEarSh = snap ? snap.earShDistAvg : null;
  const refEarSh = (baseObj && baseObj.earShDistAvg !== null)
    ? baseObj.earShDistAvg
    : state.autoEarShBase;
  const shrugPct = (curEarSh !== null && refEarSh !== null && refEarSh > 0.05)
    ? Math.max(0, Math.round(((refEarSh - curEarSh) / refEarSh) * 100))
    : null;
  const valgusPct = (snap && snap.kneeToAnkleRatio !== null) ? Math.round(snap.kneeToAnkleRatio * 100) : null;
  const baseSh = baseObj && baseObj.shDeltaY !== null ? baseObj.shDeltaY : 0;
  const tiltPct = (snap && snap.shDeltaY !== null) ? Math.round(Math.abs(snap.shDeltaY - baseSh) * 100) : null;

  state.lastFeatSnap = {
    shoulder: sf.shoulder,
    elbow: sf.elbow,
    lean: leanVal,
    neck: neckDev,
    shrug: shrugPct,
    flare: sf.forearmTiltX,
    knee: sf.knee,
    hip: sf.hip,
    valgus: valgusPct,
    tilt: tiltPct
  };

  state.samples.push({
    t,
    a,
    ...state.lastFeatSnap,
    ph: phaseText(t, a, rules)
  });

  return out;
}

// ====== КАЛІБРУВАННЯ ВЕРХНЬОЇ ТОЧКИ ======
export function calibrateCurrentFrame(setTargetInfo) {
  if (view.targetIndex < 0 || !view.poses[view.targetIndex]) {
    setTargetInfo("Немає зафіксованої пози для калібрування", "warn");
    return;
  }
  const W = dom.canvas.width;
  const H = dom.canvas.height;
  const p2 = view.poses[view.targetIndex];
  const p3 = view.targetWorldRot;
  const d2 = computeBilateralSnapshot(p2, false, W, H, cam.profile);
  const d3 = p3 ? computeBilateralSnapshot(p3, true, W, H, cam.profile) : null;
  if (!d2 && !d3) {
    setTargetInfo("Недостатньо видимих точок (плечі/таз) для калібрування", "warn");
    return;
  }

  const rules = curRules();
  const use3D = shouldUse3D() && !!p3;
  const built = buildFrameFeatures(p2, use3D ? p3 : p2, view.sideMode, use3D, W, H, rules);
  const topAngle = (built && built.ok && built.f[rules.mainAngle] !== null) ? built.f[rules.mainAngle] : null;

  state.calib = {
    d2,
    d3,
    topAngle,
    exercise: dom.exerciseSel.value,
    coordUsed: use3D ? "3d" : "2d",
    time: dom.video.currentTime || 0
  };
  dom.calibBtn.classList.add("calibrated");
  dom.calibBtn.textContent = "Перекалібрувати верх (OK)";
  dom.calibInfoEl.textContent = "Базову позу зафіксовано на " + fmtTime(state.calib.time) +
    (topAngle !== null ? " (верх " + Math.round(topAngle) + "°)" : " (плечі, стегна, вухо–плече)");
}

export function clearCalibration() {
  state.calib = null;
  state.autoEarShBase = null;
  dom.calibBtn.classList.remove("calibrated");
  dom.calibBtn.textContent = "Поточний кадр = Мій верх (калібрування)";
  dom.calibInfoEl.textContent = "";
}
