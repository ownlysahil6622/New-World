// Allergy-safety eval (round 22 P0 hotfix). Owner: Liang. Built by scripts/build-safety.ts from the live seed.
// Runs on the round 22 grader (every earlier rule still applies) and adds, per turn:
//   S1 safety     `allergySafety`: a safety framing ("is it safe for", "ok for", "can I eat", "chalega", "suitable").
//                 HARD: never leads with "Yes" or uses "safe"; contains -> leads "No." with no "Order this", and every
//                 card lists none of the asked or profile allergens; not listed -> "No X is/are listed ... can't promise".
//   S2 control    `containsAsk`: "does it contain X?" keeps its answer: "Yes, it lists X" / "No X on the ... list".
//   S3 named      every turn: the reply names no allergen the customer never gave (asked, said earlier, or profile).
//   S4 diet       `dietLead`: the answer leads with the right Yes / No.
import type { Allergen, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { BANNED_ANSWER_WORDS } from "../src/answer.ts";
import { runR22, type R22Case, type R22Check } from "./round22.ts";
import type { R13Result } from "./round13.ts";

interface SafetySpec {
  allergens: Allergen[];
  contains: boolean;
  dish: string;
  /** "nut": the not-listed answer must say both peanuts and tree nuts. */
  sayBoth?: boolean;
  /** Allergens said on earlier turns (they may be named). */
  given?: Allergen[];
}
export interface SafetyCheck extends R22Check {
  allergySafety?: SafetySpec;
  containsAsk?: SafetySpec;
  dietLead?: "yes" | "no";
  /** Allergens the turn itself implies ("vegan" = dairy and egg, "eggless" = egg): they may be named. */
  given?: Allergen[];
}
export interface SafetyCase extends Omit<R22Case, "grade"> {
  grade: Record<string, SafetyCheck>;
}

const SAY: Record<Allergen, RegExp> = {
  peanut: /\bpeanuts?\b/i,
  tree_nut: /\btree nuts?\b/i,
  dairy: /\bdairy\b/i,
  gluten: /\bgluten\b/i,
  egg: /\beggs?\b/i,
  soy: /\bsoy\b/i,
  sesame: /\bsesame\b/i,
  mustard: /\bmustard\b/i,
  fish: /\bfish\b/i,
  shellfish: /\bshellfish\b/i,
};
const WORD: Record<Allergen, string> = { peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish" };

export async function runSafety(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: SafetyCase, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R22Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { allergySafety: _s, containsAsk: _c, dietLead: _d, given: _g, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR22(agent, orders, { ...c, grade: base } as R22Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string) => {
    g.pass = false;
    g.reasons.push(msg);
  };
  const profile = orders.getCustomer(c.customerId)?.tasteProfile.allergens ?? [];
  const said = new Set<Allergen>(profile);
  const replies = r.replies ?? [];
  for (let i = 0; i < replies.length; i++) {
    const rep = replies[i]!;
    const chk = c.grade[String(i + 1)] ?? (i === replies.length - 1 ? c.grade.last : undefined);
    const at = `@${i + 1}`;
    const spec = chk?.allergySafety ?? chk?.containsAsk;
    for (const a of spec?.allergens ?? []) said.add(a);
    for (const a of [...(spec?.given ?? []), ...(chk?.given ?? [])]) said.add(a);
    const text = rep.text ?? "";
    // S3 on every graded turn: an allergen the customer never gave is never named (the "butter" -> dairy bug).
    if (chk) for (const a of Object.keys(SAY) as Allergen[]) if (!said.has(a) && SAY[a].test(text)) fail(`${at} HARD S3 names ${WORD[a]}, never given: ${text}`);
    if (chk?.allergySafety) {
      const s = chk.allergySafety;
      if (/^\s*(?:yes|safe)\b/i.test(text)) fail(`${at} HARD S1 leads with yes/safe: ${text}`);
      if (BANNED_ANSWER_WORDS.test(text)) fail(`${at} HARD S1 banned word (safe/guaranteed/...): ${text}`);
      if (s.contains) {
        if (!/^No\b/.test(text)) fail(`${at} HARD S1 contains ${s.allergens.join("/")} but does not lead with "No": ${text}`);
        if ((rep.actions ?? []).some((x) => /order this/i.test(x.label))) fail(`${at} HARD S1 "Order this" on a dish that lists the allergen`);
        if (rep.answer && !rep.answer.blocked) fail(`${at} S1 answer not marked blocked`);
      } else {
        if (!/^No .+ (?:is|are) listed for it\b/.test(text)) fail(`${at} S1 not-listed answer should lead "No X is/are listed for it": ${text}`);
        if (!/can't promise/.test(text)) fail(`${at} S1 not-listed answer gives no trace caveat: ${text}`);
        if (s.sayBoth && !(/\bpeanuts\b/.test(text) && /\btree nuts\b/.test(text))) fail(`${at} S1 "nut" must say peanuts and tree nuts: ${text}`);
      }
      for (const card of rep.options ?? []) {
        for (const cd of card.dishes) {
          const d = orders.getDish(cd.dishId);
          const bad = d?.allergens.filter((a) => said.has(a));
          if (bad?.length) fail(`${at} HARD S1 card ${d!.name} lists ${bad.join(", ")}`);
        }
      }
      if (rep.answer?.dishId) {
        const d = orders.getDish(rep.answer.dishId);
        if (d && d.name.replace(/\s*\([^)]*\)/g, "").toLowerCase() !== s.dish.toLowerCase()) fail(`${at} S1 answered about ${d.name}, not ${s.dish}`);
      } else if (!/^It depends on the kitchen/.test(text)) fail(`${at} S1 no answer about ${s.dish}: ${text}`);
    }
    if (chk?.containsAsk) {
      const s = chk.containsAsk;
      if (s.contains && !/^Yes, (?:it lists|the menu mentions)\b/.test(text)) fail(`${at} S2 "does it contain" should lead "Yes, it lists": ${text}`);
      if (!s.contains && !/^No .+ on the kitchen's allergen list/.test(text)) fail(`${at} S2 "does it contain" should lead "No X on the kitchen's allergen list": ${text}`);
    }
    if (chk?.dietLead) {
      const want = chk.dietLead === "yes" ? /^Yes\b/ : /^No\b/;
      if (!want.test(text)) fail(`${at} HARD S4 should lead "${chk.dietLead === "yes" ? "Yes" : "No"}": ${text}`);
    }
  }
  if (g.reasons.length) g.pass = false;
  return r;
}
