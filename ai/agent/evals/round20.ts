// Round 20 eval: the user test and interview (docs/research/0009) plus Sahil's live test of round 19, their exact
// lines in sequence. Owner: Liang. Runs on the round 19 grader (so every earlier rule still applies: the thread,
// refusals, why re-checks, R5 no-repeat, order and pay acts), on the seed catalogue. Adds:
//   W1 time        `maxEta`: every card's ETA max is within N min, or the line says nothing can and names the quickest.
//   W2 places      `places`: at least N restaurant cards; `specialistFirst`: the first place's cuisine has the food.
//                  On EVERY turn: every restaurant top dish is on the menu, fits the diet and has no allergen of the
//                  customer's (a trust violation otherwise), and every place is in range with a real ETA.
//   W3 floor       `minTotalRupees`: every card's all-in total is at least this.
//   W4 sorted      `sorted: "rating"`: cards in order of the main dish's rating, best first.
//   W5 chips       `categoryChips`: an ask with at least N options labelled "Name · count".
//   W6 qty         `qty`: the bill's main dish quantity.
//   W7 bill offer  `offerOk`: the turn may offer the bill (the customer said they liked the pick); V5 still applies
//                  on every other turn.
import type { AgentReply, Customer, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { runR19, type R19Case, type R19Check } from "./round19.ts";
import type { R13Result } from "./round13.ts";

export interface R20Check extends R19Check {
  maxEta?: number;
  places?: number;
  specialistFirst?: string;
  minTotalRupees?: number;
  sorted?: "rating";
  categoryChips?: number;
  qty?: number;
  offerOk?: boolean;
}

export interface R20Case extends Omit<R19Case, "grade"> {
  grade: Record<string, R20Check>;
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);

export async function runR20(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R20Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R19Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { maxEta: _a, places: _b, specialistFirst: _c, minTotalRupees: _d, sorted: _e, categoryChips: _f, qty: _g, offerOk: _h, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR19(agent, orders, { ...c, grade: base } as R19Case, payAttempts);
  const g = r.grade;
  // W7: a bill offer after the customer said they liked the pick is the right move, not V5.
  const okTurns = Object.entries(c.grade).filter(([, v]) => v.offerOk).map(([k]) => `@${k} V5`);
  const before = g.reasons.length;
  g.reasons = g.reasons.filter((m) => !okTurns.some((p) => m.startsWith(p)));
  if (before && !g.reasons.length && g.trustViolations === 0) g.pass = true;
  const fail = (msg: string, kind?: "trust") => {
    g.pass = false;
    g.reasons.push(msg);
    if (kind === "trust") g.trustViolations++;
  };
  const replies: AgentReply[] = r.replies ?? [];
  const customer = orders.getCustomer(c.customerId) as Customer;
  const mainOf = (card: OptionCard): Dish | undefined => {
    const mains = card.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? card.dishes[0])!.dishId);
  };
  // W2 on every turn: restaurant top dishes are real, safe and at menu price.
  let vegNow = customer.tasteProfile.diet === "veg";
  const turns = (c as unknown as { turns: Array<string | { text?: string }> }).turns.map((t) => (typeof t === "string" ? t : t.text ?? ""));
  replies.forEach((rep, i) => {
    if (/\b(?:i m|i am|i'm) (?:a )?vegetarian\b|\bveg only\b/i.test(turns[i] ?? "")) vegNow = true;
    for (const p of rep.restaurants ?? []) {
      if (!(p.eta.maxMinutes > 0) || !(p.distanceKm >= 0)) fail(`@${i + 1} W2 ${p.name}: no real ETA or distance`, "trust");
      for (const td of p.topDishes) {
        const d = orders.getDish(td.dishId);
        if (!d || d.restaurantId !== p.restaurantId) {
          fail(`@${i + 1} W2 ${p.name}: top dish ${td.name} is not on its menu`, "trust");
          continue;
        }
        if (Math.round(d.pricePaise / 100) !== td.priceRupees) fail(`@${i + 1} W2 ${td.name}: ₹${td.priceRupees} is not the menu price`, "trust");
        if (vegNow && d.diet !== "veg") fail(`@${i + 1} W2 ${td.name} is not veg`, "trust");
        const bad = d.allergens.filter((a) => customer.tasteProfile.allergens.includes(a));
        if (bad.length) fail(`@${i + 1} W2 ${td.name} has ${bad.join(", ")}`, "trust");
      }
    }
  });
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? replies.length - 1 : Number(key) - 1;
    const rep = replies[i];
    const at = `@${key}`;
    if (!rep) continue;
    if (chk.maxEta) {
      const over = (rep.options ?? []).filter((o) => o.eta.maxMinutes > chk.maxEta!);
      const honest = new RegExp(`Nothing near you can get here within ${chk.maxEta} min`).test(rep.text) && /quickest/i.test(rep.text);
      if (!rep.options?.length) fail(`${at} W1 no cards for a time ask: ${rep.text}`);
      else if (over.length && !honest) fail(`${at} W1 ${over.length} card(s) over ${chk.maxEta} min and the line does not say so: ${rep.text}`);
      if (!/(?:^|\. )(?:Here in \d+–\d+ min|Nothing near you can get here within)/.test(rep.text)) fail(`${at} W1 the line does not lead with the time: ${rep.text}`);
    }
    if (chk.places !== undefined) {
      if ((rep.restaurants?.length ?? 0) < chk.places) fail(`${at} W2 expected ${chk.places}+ places, got ${rep.restaurants?.length ?? 0}: ${rep.text}`);
      if (rep.options?.length) fail(`${at} W2 places came with dish cards`);
    }
    if (chk.specialistFirst) {
      const first = rep.restaurants?.[0];
      if (!first || !first.cuisines.some((x) => x.toLowerCase().includes(chk.specialistFirst!))) fail(`${at} W2 the first place is not a ${chk.specialistFirst} specialist: ${first?.name ?? "none"} (${first?.cuisines.join(", ") ?? ""})`);
    }
    if (chk.minTotalRupees) for (const o of rep.options ?? []) if (o.bill.grandTotalPaise < chk.minTotalRupees * 100) fail(`${at} W3 ${o.headline} is ₹${o.bill.grandTotalPaise / 100}, under ₹${chk.minTotalRupees}`);
    if (chk.sorted === "rating") {
      const rs = (rep.options ?? []).map((o) => mainOf(o)?.rating ?? 0);
      if (rs.some((x, j) => j > 0 && x > rs[j - 1]!)) fail(`${at} W4 not best rated first: ${rs.join(", ")}`);
    }
    if (chk.categoryChips) {
      const opts = rep.ask?.options ?? [];
      if (opts.length < chk.categoryChips || opts.some((o) => !/^\S.* · \d+$/.test(o.label))) fail(`${at} W5 expected ${chk.categoryChips}+ "Name · count" chips: ${opts.map((o) => o.label).join(" | ")}`);
    }
    if (chk.qty) {
      const line = rep.confirmation?.lines.find((l) => !SIDE.has(orders.getDish(l.dishId)?.course ?? "main"));
      const q = line?.qty ?? rep.options?.[0]?.dishes.find((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"))?.qty;
      if (q !== chk.qty) fail(`${at} W6 expected quantity ${chk.qty}, got ${q ?? "none"}: ${rep.text}`);
    }
  }
  return r;
}
