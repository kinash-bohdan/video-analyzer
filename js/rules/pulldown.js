import { fmtDegSmart, state } from "../state.js";

export const pulldownRule = {
  config: {
    angleName: "Плече до корпусу",
    mainAngle: "shoulder",
    needed: ["shoulder", "elbow", "hip"],
    top: { enter: 128, exit: 118 },
    turnDelta: 8,
    minRepSec: 0.9,
    minRange: 35,
    bottomBand: 7,
    graphTop: 145,
    graphBottom: 55,
    headers: { down: "Тяга, с", pause: "Пауза, с", up: "Вгору, с" },
    phases: { top: "Вгорі", down: "Тяга вниз", bottom: "Пауза внизу", up: "Повернення вгору" },
    rules: {
      notFullTop:  { minTopAngle: 120, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      shallow:     { maxTurnAngle: 65, wristAboveNoseTorsoFrac: 0.05, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      bicepsCurl:  { minElbowDeg: 85, activeBelowShoulder: 100, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      fastDown:    { maxSec: 0.5, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      noPause:     { minSec: 0.3, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      fastUp:      { minSec: 1.2, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      leanBack:    { maxLeanDeg: 28, activeBelowElbow: 120, segs: [["shoulder", "hip"]] },
      swing:       { maxDeltaDeg: 15, segs: [["shoulder", "hip"]] },
      tooLow:      { minElbow: 45, maxWristBelowShFrac: 0.48, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      headForward: { maxDeviation: 35, segs: [["ear", "shoulder"], ["shoulder", "hip"]] },
      armAsym:     { maxDiffDeg: 12, maxWristHeightFrac: 0.14, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shrug:       { maxDropFrac: 0.28, activeBelowElbow: 128, segs: [["ear", "shoulder"]] },
      elbowFlare:  { maxTiltDeg: 28, activeBelowElbow: 140, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] }
    }
  },

  evaluateLive({ t, f, snap, rules, base, prof, isFrontBack, inRep, live, clearLiveKeys }) {
    const R = rules.rules;

    // Контроль кута в біцепсі (> 85–90°), щоб тягнули широчайшими, а не згинали руку
    live(
      "bicepsCurl",
      inRep && f.shoulder !== null && f.shoulder < R.bicepsCurl.activeBelowShoulder &&
        f.elbow !== null && f.elbow < R.bicepsCurl.minElbowDeg,
      t,
      "Занадто згинаєш лікоть / тягнеш біцепсом (" + Math.round(f.elbow) + "°, ціль ≥ " + R.bicepsCurl.minElbowDeg + "°)",
      "Біцепс " + (f.elbow !== null ? Math.round(f.elbow) + "°" : ""),
      f.elbow !== null ? R.bicepsCurl.minElbowDeg - f.elbow : 0
    );

    if (!isFrontBack) {
      const leanVal = f.backLean !== null ? f.backLean : f.lean;
      live("leanBack",
        inRep && f.elbow !== null && f.elbow < R.leanBack.activeBelowElbow && leanVal !== null && leanVal > R.leanBack.maxLeanDeg,
        t,
        "Надмірний завал корпусу назад (" + Math.round(leanVal) + "°, ціль ≤ " + R.leanBack.maxLeanDeg + "°)",
        "Завал " + (leanVal !== null ? Math.round(leanVal) + "°" : ""),
        leanVal !== null ? leanVal - R.leanBack.maxLeanDeg : 0);

      const nDev = f.neck !== null ? 180 - f.neck : null;
      live("headForward", inRep && nDev !== null && nDev > R.headForward.maxDeviation, t,
        "Голова/шия висувається вперед (відхилення " + Math.round(nDev) + "°, ціль ≤ " + R.headForward.maxDeviation + "°)",
        "Шия " + (nDev !== null ? Math.round(nDev) + "°" : ""),
        nDev !== null ? nDev - R.headForward.maxDeviation : 0);

      clearLiveKeys(["armAsym", "shrug", "elbowFlare", "tooLow"]);
      return;
    }

    clearLiveKeys(["leanBack", "tooLow", "headForward"]);

    // На діагональному ракурсі перспектива дає хибну різницю висоти зап'ясть —
    // перевіряємо асиметрію лише при відкаліброваній камері або чіткому прямому ракурсі
    const baseWristY = base && base.wristDeltaY !== null ? base.wristDeltaY : 0;
    const eDiff = f.elbowDiff;
    const wDiff = snap && snap.wristDeltaY !== null ? Math.abs(snap.wristDeltaY - baseWristY) : 0;
    const allowAsym = !!base || (eDiff !== null && eDiff > R.armAsym.maxDiffDeg);
    const asymCond = inRep && allowAsym &&
      ((eDiff !== null && eDiff > R.armAsym.maxDiffDeg) || (!!base && wDiff > R.armAsym.maxWristHeightFrac));
    const asymMsg = (eDiff !== null && eDiff > R.armAsym.maxDiffDeg)
      ? "Асиметрія рук (різниця ліктів " + Math.round(eDiff) + "°, ціль ≤ " + R.armAsym.maxDiffDeg + "°)"
      : "Асиметрія рук (різниця висоти зап'ясть " + (wDiff * 100).toFixed(1) + "%, ціль ≤ " + (R.armAsym.maxWristHeightFrac * 100).toFixed(0) + "%)";
    live("armAsym", asymCond, t, asymMsg,
      "Асим. рук " + (eDiff !== null ? Math.round(eDiff) + "°" : (wDiff * 100).toFixed(0) + "%"),
      Math.max(eDiff || 0, wDiff * 100));

    const allowShrug = (base && base.earShDistAvg !== null) || prof === "front";
    const curEarSh = snap ? snap.earShDistAvg : null;
    const refEarSh = (base && base.earShDistAvg !== null) ? base.earShDistAvg : state.autoEarShBase;
    if (allowShrug && curEarSh !== null && refEarSh !== null && refEarSh > 0.05) {
      const dropFrac = (refEarSh - curEarSh) / refEarSh;
      const pulling = inRep && f.elbow !== null && f.elbow < R.shrug.activeBelowElbow;
      live("shrug", pulling && dropFrac > R.shrug.maxDropFrac, t,
        "Задираєш плечі до вух (зменшення відстані на " + Math.round(dropFrac * 100) + "%, ціль ≤ " +
          Math.round(R.shrug.maxDropFrac * 100) + "%)",
        "Плечі вгору " + Math.round(dropFrac * 100) + "%", dropFrac);
    } else {
      clearLiveKeys(["shrug"]);
    }

    const fTilt = f.forearmTiltX;
    live("elbowFlare",
      inRep && f.elbow !== null && f.elbow < R.elbowFlare.activeBelowElbow && fTilt !== null && fTilt > R.elbowFlare.maxTiltDeg,
      t,
      "Завеликий відхил передпліч убік (" + Math.round(fTilt) + "°, ціль ≤ " + R.elbowFlare.maxTiltDeg + "°)",
      "Лікті " + (fTilt !== null ? Math.round(fTilt) + "°" : ""),
      fTilt !== null ? fTilt - R.elbowFlare.maxTiltDeg : 0);
  },

  onTurn({ M, rules, addEvent }) {
    const sh = rules.rules.shallow;
    const thr = sh.maxTurnAngle;
    if (M.repMin > thr) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Не привів лікті до корпусу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "Недотяг " + fmtDegSmart(M.repMin, thr));
    }
  },

  onFinishRep({ M, rep, tDownEnd, tUpStart, tEnd, rules, isFrontBack, addEvent }) {
    const R = rules.rules;
    if (R.fastDown && rep.down < R.fastDown.maxSec) {
      addEvent("fastDown", M.t0, tDownEnd + 0.25,
        "Занадто різкий зрив униз (" + rep.down.toFixed(1) + " с, ціль ≥ " + R.fastDown.maxSec.toFixed(1) + " с)",
        "Швидко вниз " + rep.down.toFixed(1) + "с",
        rep.n);
    }
    if (R.noPause && rep.pause < R.noPause.minSec) {
      addEvent("noPause", tDownEnd, tUpStart + 0.3,
        "Немає паузи внизу (" + rep.pause.toFixed(1) + " с, ціль ≥ " + R.noPause.minSec.toFixed(1) + " с)",
        "Без паузи " + rep.pause.toFixed(1) + "с",
        rep.n);
    }
    if (R.fastUp && rep.up < R.fastUp.minSec) {
      addEvent("fastUp", tUpStart, tEnd + 0.3,
        "Занадто швидке повернення вгору (" + rep.up.toFixed(1) + " с, ціль ≥ " + R.fastUp.minSec.toFixed(1) + " с)",
        "Швидко вгору " + rep.up.toFixed(1) + "с",
        rep.n);
    }
    if (R.swing && !isFrontBack && isFinite(M.repMinLean) && isFinite(M.repMaxLean)) {
      const leanDelta = M.repMaxLean - M.repMinLean;
      if (leanDelta > R.swing.maxDeltaDeg) {
        addEvent("swing", M.repLeanPeakT - 0.3, M.repLeanPeakT + 0.3,
          "Розгойдування / читінг корпусом (розмах " + Math.round(leanDelta) + "°, ціль ≤ " + R.swing.maxDeltaDeg + "°)",
          "Читінг " + Math.round(leanDelta) + "°",
          rep.n);
      }
    }
  }
};
