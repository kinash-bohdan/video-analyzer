import { fmtDegSmart } from "../state.js";

export const rdlRule = {
  config: {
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

  evaluateLive({ t, f, rules, vel, isFrontBack, inRep, ascent, live, clearLiveKeys }) {
    const R = rules.rules;
    // Спереду/ззаду проєкція шиї, глибини таза, ривка і згину колін у RDL недостовірна
    if (isFrontBack) {
      clearLiveKeys(["kneeBend", "tooDeep", "neck", "jerk"]);
      return;
    }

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
  },

  onTurn({ M, rules, addEvent }) {
    const thr = rules.rules.shallow.maxTurnAngle;
    if (M.repMin > thr) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Недостатній нахил у тазі (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "Нахил " + fmtDegSmart(M.repMin, thr));
    }
  }
};
