import { fmtDegSmart } from "../state.js";

export const benchRule = {
  config: {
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
      shallow:     { maxTurnAngle: 95, warnMargin: 6, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      notFullTop:  { minTopAngle: 155, warnMargin: 6, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      wristOffset: { maxTiltDeg: 20, warnMargin: 5, segs: [["elbow", "wrist"]] }
    }
  },

  evaluateLive({ t, f, rules, inRep, live }) {
    const R = rules.rules;
    if (R.wristOffset) {
      const ft = f.forearmTilt;
      const cond = inRep && ft !== null && ft > R.wristOffset.maxTiltDeg;
      const warn = cond && ft <= R.wristOffset.maxTiltDeg + (R.wristOffset.warnMargin || 0);
      live("wristOffset", cond, t,
        (warn ? "Зап'ястя трохи відходить від вертикалі (" : "Зап'ястя відходить від вертикалі над ліктем (") +
          Math.round(ft) + "°, ціль ≤ " + R.wristOffset.maxTiltDeg + "°)",
        (warn ? "На грані " : "Зап'ястя ") + (ft !== null ? Math.round(ft) + "°" : ""),
        ft !== null ? ft - R.wristOffset.maxTiltDeg : 0,
        warn ? "warn" : "err");
    }
  },

  onTurn({ M, rules, addEvent }) {
    const sh = rules.rules.shallow;
    const thr = sh.maxTurnAngle;
    const margin = sh.warnMargin !== undefined ? sh.warnMargin : 6;
    if (M.repMin > thr + margin) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Неповна амплітуда внизу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "Ампл. " + fmtDegSmart(M.repMin, thr));
    } else if (M.repMin > thr) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Майже повна амплітуда внизу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "На грані " + fmtDegSmart(M.repMin, thr), undefined, "warn");
    }
  }
};
