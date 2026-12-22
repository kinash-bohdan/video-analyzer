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
      notFullTop:  { minTopAngle: 120, warnMargin: 6, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      shallow:     { maxTurnAngle: 68, warnMargin: 5, wristAboveNoseTorsoFrac: 0.05, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      bicepsCurl:  { minElbowDeg: 80, warnMargin: 6, activeBelowShoulder: 100, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      fastDown:    { maxSec: 0.5, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      noPause:     { minSec: 0.3, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      fastUp:      { minSec: 1.2, segs: [["elbow", "shoulder"], ["shoulder", "hip"]] },
      // Пороги мають невеликий запас, щоб шум ракурсу не давав хибних спрацювань
      leanBack:    { maxLeanDeg: 30, warnMargin: 5, activeBelowShoulder: 118, segs: [["shoulder", "hip"]] },
      swing:       { maxDeltaDeg: 18, segs: [["shoulder", "hip"]] },
      headForward: { maxDeviation: 38, warnMargin: 6, segs: [["ear", "shoulder"], ["shoulder", "hip"]] },
      armAsym:     { maxDiffDeg: 14, warnMargin: 4, maxWristHeightFrac: 0.14, warnMarginFrac: 0.04, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] },
      shrug:       { maxDropFrac: 0.28, warnMargin: 0.06, activeBelowShoulder: 120, segs: [["ear", "shoulder"]] },
      elbowFlare:  { maxTiltDeg: 32, warnMargin: 5, activeBelowShoulder: 128, segs: [["shoulder", "elbow"], ["elbow", "wrist"]] }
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
    const bcWm = R.bicepsCurl.warnMargin || 0;
    const bcCond = inRep && f.shoulder !== null && f.shoulder < R.bicepsCurl.activeBelowShoulder &&
      f.elbow !== null && f.elbow < R.bicepsCurl.minElbowDeg;
    const bcWarn = bcCond && f.elbow >= R.bicepsCurl.minElbowDeg - bcWm;
    live(
      "bicepsCurl",
      bcCond,
      t,
      (bcWarn ? "Майже надмірний згин ліктя (" : "Занадто згинаєш лікоть / тягнеш біцепсом (") +
        Math.round(f.elbow) + "°, ціль ≥ " + R.bicepsCurl.minElbowDeg + "°)",
      (bcWarn ? "На грані " : "Біцепс ") + (f.elbow !== null ? Math.round(f.elbow) + "°" : ""),
      f.elbow !== null ? R.bicepsCurl.minElbowDeg - f.elbow : 0,
      bcWarn ? "warn" : "err"
    );

    if (!isFrontBack) {
      // На діагоналі 3D-вектор коліно-таз (backLean) часто занижує реальний нахил корпуса — підстраховуємось повним кутом lean
      const leanVal = (prof === "diag" && f.lean !== null)
        ? Math.max(f.backLean !== null ? f.backLean : 0, f.lean)
        : (f.backLean !== null ? f.backLean : f.lean);
      const lbWm = R.leanBack.warnMargin || 0;
      const lbCond = inRep && f.shoulder !== null && f.shoulder < R.leanBack.activeBelowShoulder &&
        leanVal !== null && leanVal > R.leanBack.maxLeanDeg;
      const lbWarn = lbCond && leanVal <= R.leanBack.maxLeanDeg + lbWm;
      live("leanBack",
        lbCond,
        t,
        (lbWarn ? "Легкий завал корпусу назад (" : "Надмірний завал корпусу назад (") +
          Math.round(leanVal) + "°, ціль ≤ " + R.leanBack.maxLeanDeg + "°)",
        (lbWarn ? "На грані " : "Завал ") + (leanVal !== null ? Math.round(leanVal) + "°" : ""),
        leanVal !== null ? leanVal - R.leanBack.maxLeanDeg : 0,
        lbWarn ? "warn" : "err");

      // Кут шиї рахується відносно лінії корпуса (плече–таз): при сильному завалі назад голова лишається вертикально,
      // тому завал автоматично «додає» градуси у шию — у такому разі знижуємо до жовтої підказки
      const nDev = f.neck !== null ? 180 - f.neck : null;
      const nkWm = R.headForward.warnMargin || 0;
      const nkCond = inRep && nDev !== null && nDev > R.headForward.maxDeviation;
      const heavyLean = leanVal !== null && leanVal > 22;
      const nkWarn = nkCond && (heavyLean || nDev <= R.headForward.maxDeviation + nkWm);
      live("headForward", nkCond, t,
        (heavyLean
          ? "Шия відхилена від корпуса (імовірно через завал спини: "
          : (nkWarn ? "Шия на грані (" : "Голова/шия висувається вперед (відхилення ")) +
          Math.round(nDev) + "°, ціль ≤ " + R.headForward.maxDeviation + "°)",
        (nkWarn ? "На грані " : "Шия ") + (nDev !== null ? Math.round(nDev) + "°" : ""),
        nDev !== null ? nDev - R.headForward.maxDeviation : 0,
        nkWarn ? "warn" : "err");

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
    const eBad = eDiff !== null && eDiff > R.armAsym.maxDiffDeg;
    const wBad = !!base && wDiff > R.armAsym.maxWristHeightFrac;
    const asymCond = inRep && allowAsym && (eBad || wBad);
    const asymWarn = asymCond &&
      (!eBad || eDiff <= R.armAsym.maxDiffDeg + (R.armAsym.warnMargin || 0)) &&
      (!wBad || wDiff <= R.armAsym.maxWristHeightFrac + (R.armAsym.warnMarginFrac || 0));
    const asymMsg = eBad
      ? (asymWarn ? "Невелика асиметрія рук (" : "Асиметрія рук (різниця ліктів ") +
        Math.round(eDiff) + "°, ціль ≤ " + R.armAsym.maxDiffDeg + "°)"
      : (asymWarn ? "Невелика асиметрія рук (" : "Асиметрія рук (різниця висоти зап'ясть ") +
        (wDiff * 100).toFixed(1) + "%, ціль ≤ " + (R.armAsym.maxWristHeightFrac * 100).toFixed(0) + "%)";
    live("armAsym", asymCond, t, asymMsg,
      (asymWarn ? "На грані " : "Асим. рук ") + (eDiff !== null ? Math.round(eDiff) + "°" : (wDiff * 100).toFixed(0) + "%"),
      Math.max(eDiff || 0, wDiff * 100),
      asymWarn ? "warn" : "err");

    const allowShrug = (base && base.earShDistAvg !== null) || prof === "front";
    const curEarSh = snap ? snap.earShDistAvg : null;
    const refEarSh = (base && base.earShDistAvg !== null) ? base.earShDistAvg : state.autoEarShBase;
    if (allowShrug && curEarSh !== null && refEarSh !== null && refEarSh > 0.05) {
      const dropFrac = (refEarSh - curEarSh) / refEarSh;
      const pulling = inRep && f.shoulder !== null && f.shoulder < R.shrug.activeBelowShoulder;
      const shCond = pulling && dropFrac > R.shrug.maxDropFrac;
      const shWarn = shCond && dropFrac <= R.shrug.maxDropFrac + (R.shrug.warnMargin || 0);
      live("shrug", shCond, t,
        (shWarn ? "Плечі трохи підіймаються (" : "Задираєш плечі до вух (зменшення відстані на ") +
          Math.round(dropFrac * 100) + "%, ціль ≤ " + Math.round(R.shrug.maxDropFrac * 100) + "%)",
        (shWarn ? "На грані " : "Плечі вгору ") + Math.round(dropFrac * 100) + "%",
        dropFrac,
        shWarn ? "warn" : "err");
    } else {
      clearLiveKeys(["shrug"]);
    }

    const fTilt = f.forearmTiltX;
    const flCond = inRep && f.shoulder !== null && f.shoulder < R.elbowFlare.activeBelowShoulder &&
      fTilt !== null && fTilt > R.elbowFlare.maxTiltDeg;
    const flWarn = flCond && fTilt <= R.elbowFlare.maxTiltDeg + (R.elbowFlare.warnMargin || 0);
    live("elbowFlare",
      flCond,
      t,
      (flWarn ? "Передпліччя на грані (" : "Завеликий відхил передпліч убік (") +
        Math.round(fTilt) + "°, ціль ≤ " + R.elbowFlare.maxTiltDeg + "°)",
      (flWarn ? "На грані " : "Лікті ") + (fTilt !== null ? Math.round(fTilt) + "°" : ""),
      fTilt !== null ? fTilt - R.elbowFlare.maxTiltDeg : 0,
      flWarn ? "warn" : "err");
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
    // Порівнюємо вже округлені до 0.1 с значення, щоб не писало «1.2 с, ціль ≥ 1.2 с»
    const downR = Number(rep.down.toFixed(1));
    const pauseR = Number(rep.pause.toFixed(1));
    const upR = Number(rep.up.toFixed(1));
    if (R.fastDown && downR < R.fastDown.maxSec) {
      addEvent("fastDown", M.t0, tDownEnd + 0.25,
        "Занадто різкий зрив униз (" + downR.toFixed(1) + " с, ціль ≥ " + R.fastDown.maxSec.toFixed(1) + " с)",
        "Швидко вниз " + downR.toFixed(1) + "с",
        rep.n);
    }
    if (R.noPause && pauseR < R.noPause.minSec) {
      addEvent("noPause", tDownEnd, tUpStart + 0.3,
        "Немає паузи внизу (" + pauseR.toFixed(1) + " с, ціль ≥ " + R.noPause.minSec.toFixed(1) + " с)",
        "Без паузи " + pauseR.toFixed(1) + "с",
        rep.n);
    }
    if (R.fastUp && upR < R.fastUp.minSec) {
      addEvent("fastUp", tUpStart, tEnd + 0.3,
        "Занадто швидке повернення вгору (" + upR.toFixed(1) + " с, ціль ≥ " + R.fastUp.minSec.toFixed(1) + " с)",
        "Швидко вгору " + upR.toFixed(1) + "с",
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
