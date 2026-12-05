// Checks on what the owner posts, before any of it reaches core or the database.

import { assess, validateRules, type PlanInput, type RuleSet } from "@pc/core";
import { isObject } from "./http";

const WORKS = ["sal", "pro", "bizF", "bizI", "none"] as const;
const TRACKS = ["on", "ntc", "late1", "late3"] as const;

/** Problems with a posted rule set (empty when it may be stored). validateRules checks the values but assumes
 * the shape, so this also proves the set is complete: every option is labelled and every possible set of
 * answers scores to a finite number. A broken set would otherwise reach every visitor. */
export function ruleProblems(x: unknown): string[] {
  if (!isObject(x) || typeof x.version !== "string" || !/^[\w.:-]{1,64}$/.test(x.version)) {
    return ["rules need a version: a short name of letters, digits and . _ : -"];
  }
  const r = x as unknown as RuleSet;
  try {
    const errors = validateRules(r);
    if (errors.length) return errors;
    const options = [...r.amounts, ...r.incomeBands, ...r.creditBands, ...r.emiBands];
    if (!r.amounts.length || !options.every((o) => typeof o.label === "string" && typeof o.labelEn === "string" && Number.isFinite(o.value))) {
      return ["every amount and band needs a label, a labelEn and a numeric value"];
    }
    for (const { value: amount } of r.amounts) for (const work of WORKS) for (const track of TRACKS) {
      for (let incomeBand = 0; incomeBand < r.incomeBands.length; incomeBand++) for (let emiBand = 0; emiBand < r.emiBands.length; emiBand++) {
        const a = assess({ amount, work, track, incomeBand, emiBand }, r);
        if (![a.points, a.affordable, a.expectedValue].every(Number.isFinite)) {
          return [`the answers ${JSON.stringify({ amount, work, track, incomeBand, emiBand })} do not score: a value is missing or not a number`];
        }
      }
    }
    return [];
  } catch {
    return ["rules are missing fields a rule set needs (GET /api/admin/rules shows a complete one)"];
  }
}

const PLAN_KEYS = ["budget", "revenueTarget", "avgTicket", "cpc", "days"] as const;

export function planInput(x: unknown): PlanInput | null {
  if (!isObject(x)) return null;
  const p = {} as PlanInput;
  for (const k of PLAN_KEYS) {
    const v = x[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
    p[k] = v;
  }
  return p;
}

export function adNames(x: unknown): Record<string, string> | null {
  if (!isObject(x)) return null;
  const names: Record<string, string> = {};
  for (const [id, name] of Object.entries(x)) {
    if (typeof name !== "string" || id.length > 64 || name.length > 200) return null;
    names[id] = name;
  }
  return names;
}
