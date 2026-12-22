import { cam, fmtDegSmart } from "../state.js";

export const squatRule = {
  config: {
    angleName: "Кут у коліні",
    mainAngle: "knee",
    needed: ["hip", "knee", "ankle"],
    top: { enter: 166, exit: 150 },
    turnDelta: 14,
    minRepSec: 0.8,
    minRange: 30,
    bottomBand: 6,
    graphTop: 172,
    graphBottom: 90,
    headers: { down: "Вниз, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Опускання", bottom: "Внизу", up: "Підйом" },
    rules: {
      fastDown:     { maxSec: 1.0, segs: [["hip", "knee"], ["knee", "ankle"]] },
      // На 3D front/back MediaPipe занижує кут коліна приблизно на ~20–25° (як і в getEffectiveTop)
      shallow:      { maxTurnAngle: 105, maxTurnAngleFront: 112, maxTurnAngleFront3D: 85, warnMargin: 6, hipAboveKneeMax: 0.10, hipAboveKneeWarn: 0.06, segs: [["hip", "knee"], ["knee", "ankle"]] },
      notFullTop:   { minTopAngle: 162, minHipTopSide: 160, warnMargin: 6, segs: [["hip", "knee"], ["knee", "ankle"]] },
      lean:         { hipVsShoulderSpeed: 0.6, maxLeanDeg: 60, segs: [["shoulder", "hip"]] },
      valgus:       { minKneeToAnkleRatio: 0.78, activeBelowKnee: 145, segs: [["hip", "knee"], ["knee", "ankle"]] },
      // Без калібрування («Мій верх») камера під кутом дає перспективу 10–18% на плечах і тазі
      pelvisShift:  { maxHeightFrac: 0.10, maxShiftFrac: 0.12, maxShiftFracUncalib: 0.18, warnMargin: 0.04, segs: [["hip", "knee"]] },
      shoulderTilt: { maxHeightFrac: 0.14, maxHeightFracUncalib: 0.22, warnMargin: 0.04, segs: [["shoulder", "hip"]] },
      legAsym:      { maxDiffDeg: 14, segs: [["hip", "knee"], ["knee", "ankle"]] }
    },
    metrics: [
      { id: "knee",   label: "Коліно",   title: "Глибина присяду (кут у коліні)", unit: "°", yMin: 55, yMax: 185, top: 162, bot: 105,
        desc: "Кут стегно–коліно–гомілка. Показує глибину присіду (ціль внизу ≤ 105°, вгорі ≥ 162°)." },
      { id: "hip",    label: "Таз",      title: "Розгинання в тазі",              unit: "°", yMin: 55, yMax: 185, top: 160, bot: 90,
        desc: "Кут плече–таз–коліно. Вгорі таз має повністю розгинатися (ціль ≥ 160° збоку)." },
      { id: "lean",   label: "Корпус",   title: "Нахил корпусу вперед",           unit: "°", yMin: 0,  yMax: 75,  top: 60,  bot: 0,
        desc: "Нахил лінії плече–таз від вертикалі. Великий нахил перевантажує поперек (ціль ≤ 60°)." },
      { id: "valgus", label: "Коліна %", title: "Положення колін до стоп",        unit: "%", yMin: 50, yMax: 130, top: 100, bot: 78,
        desc: "Ширина між колінами відносно стоп (спереду/ззаду). Не зводь усередину (ціль ≥ 78%)." },
      { id: "tilt",   label: "Плечі %",  title: "Рівність плечей / грифа",        unit: "%", yMin: 0,  yMax: 28,  top: 14,  bot: 0,
        desc: "Перекіс лінії плечей відносно ширини плечей. Під кутом без калібрування дає запас (ціль ≤ 14–22%)." }
    ],
    errToMetric: {
      shallow: "knee", notFullTop: "knee", fastDown: "knee", legAsym: "knee",
      lean: "lean", valgus: "valgus", pelvisShift: "tilt", shoulderTilt: "tilt"
    },
    filterLabels: {
      shallow: "Глибина", notFullTop: "Верх", fastDown: "Темп", lean: "Корпус",
      valgus: "Коліна", pelvisShift: "Таз", shoulderTilt: "Плечі", legAsym: "Асиметрія"
    },
    reviewTips: {
      shallow:      "Присідай трохи глибше — не доходиш до цільової глибини.",
      notFullTop:   "Повністю випрямляй коліна й таз у верхній точці.",
      fastDown:     "Опускайся трохи повільніше й під контролем.",
      lean:         "Тримай груди вище на підйомі, щоб таз не випереджав плечі.",
      valgus:       "Розводь коліна назовні — не давай їм завалюватися всередину.",
      pelvisShift:  "Тримай таз рівно по центру, без зсуву вбік.",
      shoulderTilt: "Контролюй рівність плечей / грифа.",
      legAsym:      "Розподіляй вагу рівномірно на обидві ноги."
    }
  },

  evaluateLive({ t, f, snap, rules, vel, base, isFrontBack, bothMode, inRep, ascent, live, clearLiveKeys }) {
    const R = rules.rules;

    if (R.lean && !isFrontBack) {
      const vDiff = vel !== null ? vel.hipUp - vel.shUp : 0;
      const fast = ascent && vel !== null && vDiff > R.lean.hipVsShoulderSpeed;
      const tilted = ascent && f.lean !== null && f.lean > R.lean.maxLeanDeg;
      const tiltedWarn = tilted && !fast && f.lean <= R.lean.maxLeanDeg + 6;
      const msg = tilted
        ? (tiltedWarn ? "Корпус трохи нахиляється вперед (" : "Корпус завалюється вперед (нахил ") +
          Math.round(f.lean) + "°, ціль ≤ " + R.lean.maxLeanDeg + "°)"
        : "Корпус завалюється вперед (таз швидший за плечі на " + vDiff.toFixed(2) + ", ціль ≤ " + R.lean.hipVsShoulderSpeed + ")";
      live("lean", fast || tilted, t, msg,
        tilted ? (tiltedWarn ? "На грані " : "Нахил ") + Math.round(f.lean) + "°" : "Корпус вперед",
        tilted ? f.lean - R.lean.maxLeanDeg : vDiff * 10,
        tiltedWarn ? "warn" : "err");
    } else {
      clearLiveKeys(["lean"]);
    }

    const runSym = (isFrontBack || bothMode) && snap !== null;
    if (!runSym) {
      clearLiveKeys(["valgus", "pelvisShift", "shoulderTilt", "legAsym"]);
      return;
    }

    const baseSh = base && base.shDeltaY !== null ? base.shDeltaY : 0;
    const baseHipY = base && base.hipDeltaY !== null ? base.hipDeltaY : 0;
    const baseHipX = base && base.hipShiftX !== null ? base.hipShiftX : 0;

    const kRatio = snap.kneeToAnkleRatio;
    const valgusCond = inRep && kRatio !== null && f.knee !== null &&
      f.knee < R.valgus.activeBelowKnee && kRatio < R.valgus.minKneeToAnkleRatio;
    const valgusWarn = valgusCond && kRatio >= R.valgus.minKneeToAnkleRatio - 0.06;
    live("valgus", valgusCond, t,
      (valgusWarn ? "Коліна трохи зводяться (вальгус: " : "Зведення колін усередину (вальгус: ") +
        Math.round((kRatio || 0) * 100) + "% ширини стоп, ціль ≥ " +
        Math.round(R.valgus.minKneeToAnkleRatio * 100) + "%)",
      (valgusWarn ? "На грані " : "Вальгус ") + (kRatio !== null ? Math.round(kRatio * 100) + "%" : ""),
      kRatio !== null ? R.valgus.minKneeToAnkleRatio - kRatio : 0,
      valgusWarn ? "warn" : "err");

    const dHipY = snap.hipDeltaY !== null ? Math.abs(snap.hipDeltaY - baseHipY) : 0;
    const dHipX = snap.hipShiftX !== null ? Math.abs(snap.hipShiftX - baseHipX) : 0;
    const hipShiftThr = base ? R.pelvisShift.maxShiftFrac : (R.pelvisShift.maxShiftFracUncalib || R.pelvisShift.maxShiftFrac);
    const hipWm = R.pelvisShift.warnMargin !== undefined ? R.pelvisShift.warnMargin : 0.04;
    const pelvisBad = inRep && (dHipY > R.pelvisShift.maxHeightFrac || dHipX > hipShiftThr);
    const pelvisWarn = pelvisBad &&
      dHipY <= R.pelvisShift.maxHeightFrac + hipWm &&
      dHipX <= hipShiftThr + hipWm;
    const pelvisTxt = dHipX >= dHipY
      ? (pelvisWarn ? "Невеликий зсув таза вбік (" : "Перекіс таза / зміщення вбік (зсув ") +
        (dHipX * 100).toFixed(1) + "%, ціль ≤ " + Math.round(hipShiftThr * 100) + "%)"
      : (pelvisWarn ? "Невеликий перекіс таза (" : "Перекіс таза / зміщення вбік (перекіс ") +
        (dHipY * 100).toFixed(1) + "%, ціль ≤ " + Math.round(R.pelvisShift.maxHeightFrac * 100) + "%)";
    live("pelvisShift", pelvisBad, t, pelvisTxt,
      (pelvisWarn ? "На грані " : "Таз ") + (Math.max(dHipX, dHipY) * 100).toFixed(0) + "%",
      Math.max(dHipX, dHipY),
      pelvisWarn ? "warn" : "err");

    const dShY = Math.abs(snap.shDeltaY - baseSh);
    const shThr = base ? R.shoulderTilt.maxHeightFrac : (R.shoulderTilt.maxHeightFracUncalib || R.shoulderTilt.maxHeightFrac);
    const shWm = R.shoulderTilt.warnMargin !== undefined ? R.shoulderTilt.warnMargin : 0.04;
    const shCond = inRep && dShY > shThr;
    const shWarn = shCond && dShY <= shThr + shWm;
    live("shoulderTilt", shCond, t,
      (shWarn ? "Невеликий перекіс плечей (" : "Перекіс плечей / грифа (") +
        (dShY * 100).toFixed(1) + "% ширини плечей, ціль ≤ " +
        Math.round(shThr * 100) + "%)",
      (shWarn ? "На грані " : "Плечі ") + (dShY * 100).toFixed(0) + "%",
      dShY,
      shWarn ? "warn" : "err");

    const legDiff = f.kneeDiff;
    const legCond = inRep && legDiff !== null && legDiff > R.legAsym.maxDiffDeg;
    const legWarn = legCond && legDiff <= R.legAsym.maxDiffDeg + 4;
    live("legAsym", legCond, t,
      (legWarn ? "Невелика асиметрія ніг (" : "Асиметрія згину ніг (різниця ") +
        Math.round(legDiff) + "°, ціль ≤ " + R.legAsym.maxDiffDeg + "°)",
      (legWarn ? "На грані " : "Асим. ніг ") + (legDiff !== null ? Math.round(legDiff) + "°" : ""),
      legDiff !== null ? legDiff - R.legAsym.maxDiffDeg : 0,
      legWarn ? "warn" : "err");
  },

  onTurn({ M, rules, isFrontBack, addEvent }) {
    const sh = rules.rules.shallow;
    const margin = sh.warnMargin !== undefined ? sh.warnMargin : 6;
    if (isFrontBack) {
      // На 3D front/back кут коліна занижується (~20–25°), тому беремо окремий поріг
      const thr = (cam.coordUsed === "3d" && sh.maxTurnAngleFront3D !== undefined)
        ? sh.maxTurnAngleFront3D
        : sh.maxTurnAngleFront;
      if (M.repMin > thr + margin) {
        addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
          "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°, орієнтовно з цього ракурсу)",
          "Недосід " + fmtDegSmart(M.repMin, thr) + "*");
      } else if (M.repMin > thr) {
        addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
          "Майже досів (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
          "На грані " + fmtDegSmart(M.repMin, thr), undefined, "warn");
      }
      return;
    }

    const thr = sh.maxTurnAngle;
    const badAng = M.repMin > thr + margin;
    const warnAng = M.repMin > thr && !badAng;
    const depth = M.minFeat ? M.minFeat.depth : null;
    const depthWarn = sh.hipAboveKneeWarn !== undefined ? sh.hipAboveKneeWarn : 0.06;
    const depthTooHigh = depth !== null && depth < -sh.hipAboveKneeMax;
    const badDepth = depth !== null && depth < -(sh.hipAboveKneeMax + depthWarn);
    const warnDepth = depthTooHigh && !badDepth;

    // Якщо коліно явно глибоке (≤ 90°), а depth показує «таз високо» — це суперечність даних (оклюзія/ракурс), а не доведений недосід
    if (!badAng && !warnAng && depthTooHigh && M.repMin <= 90) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Перевір глибину вручну (розходження: кут " + Math.round(M.repMin) + "°, але таз вище коліна на " +
          Math.round(-depth * 100) + "%)",
        "Глибина?", undefined, "warn");
      return;
    }

    if (badAng || badDepth) {
      const msg = badAng
        ? "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)"
        : "Недосід (таз вище коліна на " + Math.round(-depth * 100) + "%, ціль ≤ " +
          Math.round(sh.hipAboveKneeMax * 100) + "%; мін. " + Math.round(M.repMin) + "°)";
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3, msg,
        "Недосід " + fmtDegSmart(M.repMin, thr));
    } else if (warnAng || warnDepth) {
      const msg = warnAng
        ? "Майже досів (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)"
        : "Майже досів (таз вище коліна на " + Math.round(-depth * 100) + "%, ціль ≤ " +
          Math.round(sh.hipAboveKneeMax * 100) + "%; мін. " + Math.round(M.repMin) + "°)";
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3, msg,
        "На грані " + fmtDegSmart(M.repMin, thr), undefined, "warn");
    }
  }
};
