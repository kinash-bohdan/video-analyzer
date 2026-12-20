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
      shallow:     { maxTurnAngle: 95, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      notFullTop:  { minTopAngle: 155, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      wristOffset: { maxTiltDeg: 20, segs: [["elbow", "wrist"]] }
    }
  },

  evaluateLive({ t, f, rules, inRep, live }) {
    const R = rules.rules;
    if (R.wristOffset) {
      const ft = f.forearmTilt;
      live("wristOffset", inRep && ft !== null && ft > R.wristOffset.maxTiltDeg, t,
        "Зап'ястя відходить від вертикалі над ліктем (" + Math.round(ft) + "°, ціль ≤ " + R.wristOffset.maxTiltDeg + "°)",
        "Зап'ястя " + (ft !== null ? Math.round(ft) + "°" : ""), ft !== null ? ft - R.wristOffset.maxTiltDeg : 0);
    }
  },

  onTurn({ M, rules, addEvent }) {
    const thr = rules.rules.shallow.maxTurnAngle;
    if (M.repMin > thr) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Неповна амплітуда внизу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "Ампл. " + fmtDegSmart(M.repMin, thr));
    }
  }
};
