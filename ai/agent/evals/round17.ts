// Round 17 eval: burger and biryani asks on the 4,203-dish seed (1,000 burgers and biryanis added to existing
// kitchens). Owner: Carmack. Runs on the round 16 grader (every reason re-verified, safety, no repeats) and
// adds what round 17 fixed: a kitchen asked for by name gives only that kitchen; "cheapest" starts at the
// floor; the hero earns trust when a trusted dish fits as well; the cheaper slot keeps the dish asked for.
import type { Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { dishForm } from "../src/reasons.ts";
import { runR16, type R16Case, type R16Check } from "./round16.ts";
import type { R13Result } from "./round13.ts";

export interface R17Check extends R16Check {
  /** Every card comes from a kitchen whose name matches this. */
  onlyKitchen?: string;
  /** The hero carries a trust reason (top rated nearby or known for it). */
  heroTrust?: boolean;
  /** The hero is the cheapest card on screen. */
  cheapestFirst?: boolean;
  /** Every card's main dish is marked Jain. */
  everyJain?: boolean;
  /** A cheaper alternative (15%+ under the hero) keeps the hero's dish form (none, for a curry hero). */
  sameForm?: boolean;
}

export interface R17Case extends Omit<R16Case, "grade"> {
  grade: Record<string, R17Check>;
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);

export async function runR17(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R17Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R16Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { onlyKitchen: _a, heroTrust: _b, cheapestFirst: _c, everyJain: _d, sameForm: _e, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR16(agent, orders, { ...c, grade: base } as R16Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string, kind?: "trust" | "honesty") => {
    g.pass = false;
    g.reasons.push(msg);
    if (kind === "trust") g.trustViolations++;
    if (kind === "honesty") g.honestyViolations++;
  };
  const replies = r.replies ?? [];
  const mainOf = (card: OptionCard): Dish | undefined => {
    const mains = card.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? card.dishes[0])!.dishId);
  };
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? replies.length - 1 : Number(key) - 1;
    const rep = replies[i];
    const at = `@${key}`;
    if (!rep) {
      fail(`${at} no reply`);
      continue;
    }
    const cards = rep.options ?? [];
    if (chk.onlyKitchen) {
      const re = new RegExp(chk.onlyKitchen, "i");
      if (!cards.length) fail(`${at} no cards from ${chk.onlyKitchen}: "${rep.text}"`);
      for (const o of cards) if (!re.test(o.restaurant.name)) fail(`${at} ${o.headline} is from ${o.restaurant.name}, not ${chk.onlyKitchen}`, "honesty");
    }
    if (chk.heroTrust && !(cards[0]?.reasons ?? []).some((x) => x.kind === "top_nearby" || x.kind === "known_for")) fail(`${at} the hero ${cards[0]?.headline ?? "(none)"} has no trust reason`);
    if (chk.cheapestFirst && cards.length && cards[0]!.bill.grandTotalPaise !== Math.min(...cards.map((o) => o.bill.grandTotalPaise))) fail(`${at} the cheapest does not lead`);
    if (chk.everyJain) {
      if (!cards.length) fail(`${at} no Jain cards`);
      for (const o of cards) {
        const d = mainOf(o);
        if (!d || !(d.jain === true || d.tags.includes("jain"))) fail(`${at} ${d?.name ?? o.headline} is not marked Jain`, "trust");
      }
    }
    if (chk.sameForm && cards.length) {
      const form = (o: OptionCard) => dishForm(mainOf(o)?.name ?? "") ?? "";
      const f0 = form(cards[0]!);
      const h = cards[0]!.bill.grandTotalPaise;
      for (const o of cards.slice(1)) if (o.bill.grandTotalPaise <= h * 0.85 && form(o) !== f0) fail(`${at} ${mainOf(o)?.name} (${form(o) || "no form"}) as the cheaper choice beside a ${f0 || "curry"} hero`);
    }
  }
  return r;
}
