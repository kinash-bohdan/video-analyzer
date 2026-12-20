import { dom, state, cam } from "../state.js";
import { rdlRule } from "./rdl.js";
import { squatRule } from "./squat.js";
import { benchRule } from "./bench.js";
import { pulldownRule } from "./pulldown.js";

export const RULE_MODULES = {
  rdl: rdlRule,
  squat: squatRule,
  bench: benchRule,
  pulldown: pulldownRule
};

export function curRuleModule() {
  return RULE_MODULES[dom.exerciseSel.value];
}

export function curRules() {
  return curRuleModule().config;
}

// Ефективні пороги верху з урахуванням калібрування «Мій верх» і заниження 3D спереду/ззаду
export function getEffectiveTop(rules) {
  const ex = dom.exerciseSel.value;
  const c = state.calib;
  if (
    c &&
    typeof c.topAngle === "number" &&
    c.exercise === ex &&
    c.coordUsed === cam.coordUsed
  ) {
    return {
      enter: c.topAngle - 3,
      exit: c.topAngle - 14,
      minTop: c.topAngle - 6
    };
  }

  if (cam.coordUsed === "3d" && (cam.profile === "front" || cam.profile === "back")) {
    if (ex === "squat")    return { enter: 148, exit: 136, minTop: 144 };
    if (ex === "pulldown") return { enter: 139, exit: 127, minTop: 136 };
    if (ex === "rdl")      return { enter: 158, exit: 145, minTop: 155 };
  }

  return {
    enter: rules.top.enter,
    exit: rules.top.exit,
    minTop: rules.rules.notFullTop ? rules.rules.notFullTop.minTopAngle : rules.top.enter
  };
}
