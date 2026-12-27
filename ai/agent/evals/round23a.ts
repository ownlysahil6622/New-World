// Round 23 (A) eval: decision 0017 #1, #2, #3, #8, #9. Owner: Liang. Runs on the round 22 grader (every earlier
// rule still applies), on the seed catalogue, at the fixed eval clock (Wed 23 Dec 2026, 19:30 IST). Adds:
//   A1 state     `heroName`: the hero's main dish name matches this regex (the thing the customer meant, not a
//                confident unrelated pick); `noHeroName`: it does not.
//   A2 table     `feeds`: [heads] the hero's mains serve at least heads and at most heads + 30% (and one more);
//                `maxSame`: no main on any card is more than this many orders.
//   A3 refusal   `rejectedName`: reply.rejected holds a dish whose name matches this regex.
//   A4 edit      `qtyOf`: [regex, qty] the hero (or the bill) has this many of the dish; `onlyChanged`: the text
//                names the change ("Now 2 ×", "Added", "was").
//   A5 find      `eachOf`: for each regex, some card's main matches it (one of each for "biryani or pizza");
//                `oneKitchen`: the hero carries every regex in this list, from one kitchen.
import type { Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { runR22, type R22Case, type R22Check } from "./round22.ts";
import type { R13Result } from "./round13.ts";

export interface R23ACheck extends R22Check {
  heroName?: string;
  noHeroName?: string;
  feeds?: number;
  maxSame?: number;
  rejectedName?: string;
  qtyOf?: [string, number];
  onlyChanged?: boolean;
  eachOf?: string[];
  oneKitchen?: string[];
}

export interface R23ACase extends Omit<R22Case, "grade"> {
  grade: Record<string, R23ACheck>;
}

const MINE = ["heroName", "noHeroName", "feeds", "maxSame", "rejectedName", "qtyOf", "onlyChanged", "eachOf", "oneKitchen"] as const;
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

export async function runR23A(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R23ACase, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R22Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const rest: Record<string, unknown> = { ...v };
    for (const m of MINE) delete rest[m];
    base[k] = rest as R22Check;
  }
  const r = await runR22(agent, orders, { ...c, grade: base } as R22Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string) => {
    g.pass = false;
    g.reasons.push(msg);
  };
  const re = (s: string) => new RegExp(s, "i");
  const dishesOf = (card: OptionCard): Array<{ d: Dish; qty: number }> =>
    card.dishes.map((x) => ({ d: orders.getDish(x.dishId)!, qty: x.qty })).filter((x) => !!x.d);
  // Lines of one dish may come split (40 rotis as 20 + 20): add them up.
  const merged = (card: OptionCard) => {
    const m = new Map<string, { d: Dish; qty: number }>();
    for (const x of dishesOf(card)) {
      const o = m.get(x.d.id);
      if (o) o.qty += x.qty;
      else m.set(x.d.id, { ...x });
    }
    return [...m.values()];
  };
  const mainsOf = (card: OptionCard) => {
    const all = merged(card);
    const m = all.filter((x) => !SIDE.has(x.d.course));
    return m.length ? m : all;
  };
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? (r.replies?.length ?? 0) - 1 : Number(key) - 1;
    const rep = r.replies?.[i];
    const at = `@${key}`;
    if (!rep) continue;
    const cards = rep.options ?? [];
    const hero = cards[0];
    if ((chk.heroName || chk.feeds || chk.eachOf || chk.oneKitchen) && !cards.length) {
      fail(`${at} no cards: ${rep.text}`);
      continue;
    }
    if (chk.heroName && hero && !mainsOf(hero).some((x) => re(chk.heroName!).test(x.d.name))) fail(`${at} A1 hero is ${mainsOf(hero).map((x) => x.d.name).join(" + ")}, not /${chk.heroName}/`);
    if (chk.noHeroName && hero && mainsOf(hero).some((x) => re(chk.noHeroName!).test(x.d.name))) fail(`${at} A1 hero is ${mainsOf(hero).map((x) => x.d.name).join(" + ")}`);
    if (chk.feeds && hero) {
      const s = mainsOf(hero).reduce((n, x) => n + Math.max(1, x.d.serves) * x.qty, 0);
      const cap = Math.max(chk.feeds + 1, Math.floor(chk.feeds * 1.3));
      if (s < chk.feeds || s > cap) fail(`${at} A2 the hero serves ${s}, for ${chk.feeds} (${chk.feeds} to ${cap})`);
    }
    if (chk.maxSame) for (const card of cards) for (const x of mainsOf(card)) if (x.qty > chk.maxSame) fail(`${at} A2 ${x.qty} × ${x.d.name} on one card`);
    if (chk.rejectedName) {
      const names = (rep.rejected ?? []).map((id) => orders.getDish(id)?.name ?? id);
      if (!names.some((n) => re(chk.rejectedName!).test(n))) fail(`${at} A3 rejected does not hold /${chk.rejectedName}/: [${names.join(", ")}]`);
    }
    if (chk.qtyOf) {
      const [name, qty] = chk.qtyOf;
      const lines = rep.confirmation ? rep.confirmation.lines.map((l) => ({ name: orders.getDish(l.dishId)?.name ?? "", qty: l.qty })) : hero ? merged(hero).map((x) => ({ name: x.d.name, qty: x.qty })) : [];
      const hit = lines.filter((l) => re(name).test(l.name)).reduce((n, l) => n + l.qty, 0);
      if (hit !== qty) fail(`${at} A4 ${hit} × /${name}/, expected ${qty}: "${rep.text}"`);
    }
    if (chk.onlyChanged && !/\bNow \d+ ×|\b(?:Added|was \d+|Removed)\b/.test(rep.text)) fail(`${at} A4 the reply does not say what changed: "${rep.text}"`);
    if (chk.eachOf) for (const w of chk.eachOf) if (!cards.some((card) => mainsOf(card).some((x) => re(w).test(x.d.name)))) fail(`${at} A5 no card with /${w}/: ${cards.map((x) => x.headline).join(" | ")}`);
    if (chk.oneKitchen && hero) for (const w of chk.oneKitchen) if (!merged(hero).some((x) => re(w).test(x.d.name))) fail(`${at} A5 the hero has no /${w}/: ${hero.headline}`);
  }
  if (g.reasons.length) g.pass = false;
  return r;
}
