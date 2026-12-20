import { fmtDegSmart } from "../state.js";

export const squatRule = {
  config: {
    angleName: "Кут у коліні",
    mainAngle: "knee",
    needed: ["hip", "knee", "ankle"],
    top: { enter: 166, exit: 150 },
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

  evaluateLive({ t, f, snap, rules, vel, base, isFrontBack, bothMode, inRep, ascent, live, clearLiveKeys }) {
    const R = rules.rules;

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
  },

  onTurn({ M, rules, isFrontBack, addEvent }) {
    const sh = rules.rules.shallow;
    if (isFrontBack) {
      const thr = sh.maxTurnAngleFront;
      if (M.repMin > thr) {
        addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
          "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°, орієнтовно з цього ракурсу)",
          "Недосід " + fmtDegSmart(M.repMin, thr) + "*");
      }
      return;
    }

    const thr = sh.maxTurnAngle;
    const badAng = M.repMin > thr;
    const depth = M.minFeat ? M.minFeat.depth : null;
    const badDepth = depth !== null && depth < -sh.hipAboveKneeMax;
    if (badAng || badDepth) {
      const msg = badAng
        ? "Недосід (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)"
        : "Недосід (таз вище коліна на " + Math.round(-depth * 100) + "%, ціль ≤ " +
          Math.round(sh.hipAboveKneeMax * 100) + "%; мін. " + Math.round(M.repMin) + "°)";
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3, msg,
        "Недосід " + fmtDegSmart(M.repMin, thr));
    }
  }
};
