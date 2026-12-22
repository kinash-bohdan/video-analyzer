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
      shallow:     { maxTurnAngle: 68, warnMargin: 5, wristAboveNoseTorsoFrac: 0.05, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      bicepsCurl:  { minElbowDeg: 80, activeBelowShoulder: 100, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      fastDown:    { maxSec: 0.5, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      noPause:     { minSec: 0.3, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      fastUp:      { minSec: 1.2, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      // Пороги мають невеликий запас, щоб шум ракурсу не давав хибних спрацювань
      leanBack:    { maxLeanDeg: 30, activeBelowShoulder: 118, segs: [["shoulder", "hip"]] },
      swing:       { maxDeltaDeg: 18, segs: [["shoulder", "hip"]] },
      headForward: { maxDeviation: 38, segs: [["ear", "shoulder"], ["shoulder", "hip"]] },
      armAsym:     { maxDiffDeg: 14, maxWristHeightFrac: 0.14, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shrug:       { maxDropFrac: 0.28, activeBelowShoulder: 120, segs: [["ear", "shoulder"]] },
      elbowFlare:  { maxTiltDeg: 32, activeBelowShoulder: 128, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] }
    },
    metrics: [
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
    ],
    errToMetric: {
      notFullTop: "shoulder", shallow: "shoulder", fastDown: "shoulder", noPause: "shoulder", fastUp: "shoulder",
      bicepsCurl: "elbow", armAsym: "elbow", leanBack: "lean", swing: "lean",
      headForward: "neck", shrug: "shrug", elbowFlare: "flare"
    },
    filterLabels: {
      shallow: "Недотяг", notFullTop: "Верх", bicepsCurl: "Біцепс", armAsym: "Асиметрія",
      leanBack: "Спина", swing: "Спина", headForward: "Шия", shrug: "Трапеція",
      elbowFlare: "Лікті", fastUp: "Темп", fastDown: "Темп", noPause: "Пауза"
    },
    reviewTips: {
      shallow:     "Дотягуй лікті ближче до корпусу — бракує амплітуди внизу.",
      notFullTop:  "Повністю випрямляй руки у верхній точці.",
      bicepsCurl:  "Менше згинай лікоть — тягни насамперед спиною, а не біцепсом.",
      fastDown:    "Тягни трохи плавніше, без різкого зриву вниз.",
      noPause:     "Роби коротку паузу в нижній точці.",
      fastUp:      "Повертай руки вгору повільніше й під контролем.",
      leanBack:    "Зменш завал корпусу назад.",
      swing:       "Фіксуй корпус — менше розгойдування.",
      headForward: "Тримай шию нейтрально, не висувай голову вперед (перевір також ракурс камери).",
      armAsym:     "Вирівняй обидві руки — зараз різна висота або кут.",
      shrug:       "Опускай плечі вниз, не задирай їх до вух.",
      elbowFlare:  "Тримай передпліччя ближче до вертикалі."
    }
  },

  evaluateLive({ t, f, snap, rules, base, prof, isFrontBack, inRep, live, clearLiveKeys }) {
    const R = rules.rules;

    // Контроль кута в біцепсі (> 80°), щоб тягнули широчайшими, а не згинали руку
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
      // Використовуємо shoulder (основний кут), а не старий elbow
      live("leanBack",
        inRep && f.shoulder !== null && f.shoulder < R.leanBack.activeBelowShoulder && leanVal !== null && leanVal > R.leanBack.maxLeanDeg,
        t,
        "Надмірний завал корпусу назад (" + Math.round(leanVal) + "°, ціль ≤ " + R.leanBack.maxLeanDeg + "°)",
        "Завал " + (leanVal !== null ? Math.round(leanVal) + "°" : ""),
        leanVal !== null ? leanVal - R.leanBack.maxLeanDeg : 0);

      const nDev = f.neck !== null ? 180 - f.neck : null;
      live("headForward", inRep && nDev !== null && nDev > R.headForward.maxDeviation, t,
        "Голова/шия висувається вперед (відхилення " + Math.round(nDev) + "°, ціль ≤ " + R.headForward.maxDeviation + "°)",
        "Шия " + (nDev !== null ? Math.round(nDev) + "°" : ""),
        nDev !== null ? nDev - R.headForward.maxDeviation : 0);

      clearLiveKeys(["armAsym", "shrug", "elbowFlare"]);
      return;
    }

    clearLiveKeys(["leanBack", "headForward"]);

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
      const pulling = inRep && f.shoulder !== null && f.shoulder < R.shrug.activeBelowShoulder;
      live("shrug", pulling && dropFrac > R.shrug.maxDropFrac, t,
        "Задираєш плечі до вух (зменшення відстані на " + Math.round(dropFrac * 100) + "%, ціль ≤ " +
          Math.round(R.shrug.maxDropFrac * 100) + "%)",
        "Плечі вгору " + Math.round(dropFrac * 100) + "%", dropFrac);
    } else {
      clearLiveKeys(["shrug"]);
    }

    const fTilt = f.forearmTiltX;
    live("elbowFlare",
      inRep && f.shoulder !== null && f.shoulder < R.elbowFlare.activeBelowShoulder && fTilt !== null && fTilt > R.elbowFlare.maxTiltDeg,
      t,
      "Завеликий відхил передпліч убік (" + Math.round(fTilt) + "°, ціль ≤ " + R.elbowFlare.maxTiltDeg + "°)",
      "Лікті " + (fTilt !== null ? Math.round(fTilt) + "°" : ""),
      fTilt !== null ? fTilt - R.elbowFlare.maxTiltDeg : 0);
  },

  onTurn({ M, rules, addEvent }) {
    const sh = rules.rules.shallow;
    const thr = sh.maxTurnAngle;
    const margin = sh.warnMargin !== undefined ? sh.warnMargin : 5;
    if (M.repMin > thr + margin) {
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Не привів лікті до корпусу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "Недотяг " + fmtDegSmart(M.repMin, thr));
    } else if (M.repMin > thr) {
      // Жовта зона «на грані» (+5° допуску): показуємо підказку, але не псуємо статистику
      addEvent("shallow", M.tMin - 0.3, M.tMin + 0.3,
        "Майже дотягнув лікті до корпусу (мін. " + fmtDegSmart(M.repMin, thr) + ", ціль ≤ " + thr + "°)",
        "На грані " + fmtDegSmart(M.repMin, thr),
        undefined,
        "warn");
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
