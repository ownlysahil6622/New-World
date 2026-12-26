// Round 22 eval: 12,000 dishes. What a dish IS (kind), sizes for a table, the one question for a word that spans
// kinds, variety across kitchens, true counts, honest filters, desserts only when asked, and Sahil's rule that a
// dish turned down never comes back. Owner: Liang. Runs on the round 21 grader (every earlier rule still applies),
// on the seed catalogue. Adds:
//   K1 kind      `everyKind`: every card's main dish is one of these kinds (the seed's label, else from its name).
//   K2 variety   `kitchensDistinct` / `namesDistinct` / `kindsDistinct`: the cards come from different kitchens,
//                have different dish names, (for "chinese") are different kinds.
//   K3 size      `qtyMain`: the hero's mains add up to this many (2 mediums for 4).
//   K4 question  `askChips`: one question with chips, every chip carrying a real count ("Cake · 208"), one matching.
//   K5 honest    `noAllergen`: no dish on any card has this allergen (eggless); `everyTag`: every main has the seed tag.
//   K6 dessert   `noDessert`: no dessert on any card, no dessert chip.
//   K7 rule      `rejected`: the reply returns turned-down dish ids; `avoid`: no dish on any card matches.
import type { Allergen, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { kindOf } from "../src/kinds.ts";
import { runR21, type R21Case, type R21Check } from "./round21.ts";
import type { R13Result } from "./round13.ts";

export interface R22Check extends R21Check {
  everyKind?: string[];
  kitchensDistinct?: boolean;
  namesDistinct?: boolean;
  kindsDistinct?: boolean;
  qtyMain?: number;
  askChips?: string;
  noAllergen?: Allergen;
  everyTag?: string;
  noDessert?: boolean;
  rejected?: boolean;
  avoid?: string;
}

export interface R22Case extends Omit<R21Case, "grade"> {
  grade: Record<string, R22Check>;
}

const SIDE = new Set(["bread", "drink", "side"]);
const MINE = ["everyKind", "kitchensDistinct", "namesDistinct", "kindsDistinct", "qtyMain", "askChips", "noAllergen", "everyTag", "noDessert", "rejected", "avoid"] as const;

export async function runR22(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R22Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R21Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const rest: Record<string, unknown> = { ...v };
    for (const m of MINE) delete rest[m];
    base[k] = rest as R21Check;
  }
  const r = await runR21(agent, orders, { ...c, grade: base } as R21Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string) => {
    g.pass = false;
    g.reasons.push(msg);
  };
  const dishesOf = (card: OptionCard): Dish[] => card.dishes.map((d) => orders.getDish(d.dishId)).filter((d): d is Dish => !!d);
  const mainsOf = (card: OptionCard): Dish[] => {
    const all = dishesOf(card);
    const m = all.filter((d) => !SIDE.has(d.course));
    return m.length ? m : all;
  };
  const clean = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? (r.replies?.length ?? 0) - 1 : Number(key) - 1;
    const rep = r.replies?.[i];
    const at = `@${key}`;
    if (!rep) continue;
    const cards = rep.options ?? [];
    if ((chk.everyKind || chk.kitchensDistinct || chk.namesDistinct || chk.qtyMain) && !cards.length) fail(`${at} no cards: ${rep.text}`);
    if (chk.everyKind) {
      for (const card of cards) {
        const k = kindOf(mainsOf(card)[0]!);
        if (!k || !chk.everyKind.includes(k)) fail(`${at} K1 ${mainsOf(card)[0]?.name} is ${k ?? "no kind"}, not ${chk.everyKind.join("/")}`);
      }
    }
    if (chk.kitchensDistinct && new Set(cards.map((x) => x.restaurant.id)).size < cards.length) fail(`${at} K2 two cards from one kitchen: ${cards.map((x) => x.restaurant.name).join(", ")}`);
    if (chk.namesDistinct) {
      const ns = cards.map((x) => clean(mainsOf(x)[0]?.name ?? x.headline));
      if (new Set(ns).size < ns.length) fail(`${at} K2 the same dish name twice: ${ns.join(", ")}`);
    }
    if (chk.kindsDistinct && cards.length >= 3) {
      const ks = cards.map((x) => kindOf(mainsOf(x)[0]!) ?? "");
      if (new Set(ks).size < 2) fail(`${at} K2 every card is ${ks[0]}`);
    }
    if (chk.qtyMain !== undefined && cards[0]) {
      const n = cards[0].dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main")).reduce((a, d) => a + d.qty, 0);
      if (n !== chk.qtyMain) fail(`${at} K3 the hero has ${n} mains, expected ${chk.qtyMain}`);
    }
    if (chk.askChips) {
      const opts = rep.ask?.options ?? [];
      if (!opts.length) fail(`${at} K4 no question with chips: ${rep.text}`);
      if (cards.length) fail(`${at} K4 cards shown with the question`);
      for (const o of opts) if (!/· [\d,]+$/.test(o.label)) fail(`${at} K4 chip "${o.label}" has no count`);
      if (opts.length && !opts.some((o) => new RegExp(chk.askChips!, "i").test(o.label))) fail(`${at} K4 no chip matches /${chk.askChips}/: ${opts.map((o) => o.label).join(" / ")}`);
    }
    if (chk.noAllergen) for (const card of cards) for (const d of dishesOf(card)) if (d.allergens.includes(chk.noAllergen)) fail(`${at} K5 ${d.name} has ${chk.noAllergen}`);
    if (chk.everyTag) for (const card of cards) for (const d of mainsOf(card)) if (!d.tags.includes(chk.everyTag)) fail(`${at} K5 ${d.name} is not tagged ${chk.everyTag}`);
    if (chk.noDessert) {
      for (const card of cards) for (const d of dishesOf(card)) if (d.course === "dessert") fail(`${at} K6 dessert on a card: ${d.name}`);
      for (const s of rep.suggestions ?? []) if (/dessert|sweet/i.test(s)) fail(`${at} K6 dessert chip "${s}"`);
    }
    if (chk.rejected && !rep.rejected?.length) fail(`${at} K7 no rejected dish ids returned`);
    if (chk.avoid) {
      const re = new RegExp(chk.avoid, "i");
      for (const card of cards) for (const d of dishesOf(card)) if (re.test(d.name)) fail(`${at} K7 ${d.name} was turned down`);
    }
  }
  if (g.reasons.length) g.pass = false;
  return r;
}
