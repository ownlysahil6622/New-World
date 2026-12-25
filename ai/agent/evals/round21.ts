// Round 21 eval: what "light" means (Sahil tapped "Something light" and got a biryani), and the other mood chips.
// Owner: Liang. Runs on the round 20 grader (every earlier rule still applies), on the seed catalogue. Adds:
//   L1 light   `everyLight`: every card's main is light by light.ts (the menu's words, never the bare tag), every
//              side on it is plain, and no card is a biryani, a pizza, a thali, a burger in a bun or a "serves 2".
//   L2 honest  `lightWhy`: the line says why it is light ("Why light: ...") and every word of that holds for every card.
//   L3 treat   `everySweet`: every card's main is a sweet or a dessert, never a biryani or rice plate with a sweet on the side.
//   L4 never   `noName`: no dish on any card has this in its name (regex, case-insensitive).
import type { Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { heavyWord, isLight, isLightSide, lightForm } from "../src/light.ts";
import { runR20, type R20Case, type R20Check } from "./round20.ts";
import type { R13Result } from "./round13.ts";

export interface R21Check extends R20Check {
  everyLight?: boolean;
  lightWhy?: boolean;
  everySweet?: boolean;
  noName?: string;
}

export interface R21Case extends Omit<R20Case, "grade"> {
  grade: Record<string, R21Check>;
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const NEVER_LIGHT = /biryani|pizza|thali|\bmeals\b|platter|garlic bread|(?<!lettuce-wrap )burger/i;

export async function runR21(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R21Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R20Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { everyLight: _a, lightWhy: _b, everySweet: _c, noName: _d, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR20(agent, orders, { ...c, grade: base } as R20Case, payAttempts);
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
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? (r.replies?.length ?? 0) - 1 : Number(key) - 1;
    const rep = r.replies?.[i];
    const at = `@${key}`;
    if (!rep) continue;
    const cards = rep.options ?? [];
    if ((chk.everyLight || chk.everySweet) && !cards.length) fail(`${at} no cards: ${rep.text}`);
    if (chk.everyLight) {
      for (const card of cards) {
        for (const d of mainsOf(card)) {
          if (!isLight(d)) fail(`${at} L1 ${d.name} is not light (${heavyWord(d) ?? `serves ${d.serves}, ${d.course}`})`);
          if (NEVER_LIGHT.test(d.name)) fail(`${at} L1 ${d.name} is never light`);
        }
        for (const d of dishesOf(card).filter((x) => SIDE.has(x.course))) if (!isLightSide(d)) fail(`${at} L1 side ${d.name} is not plain (${heavyWord(d)})`);
      }
    }
    if (chk.lightWhy) {
      const m = /Why light: ([^.]*)\./.exec(rep.text);
      if (!m) fail(`${at} L2 the line does not say why it is light: ${rep.text}`);
      else {
        const hero = cards[0] ? mainsOf(cards[0])[0] : undefined;
        const form = hero ? lightForm(hero) : undefined;
        if (/it's /.test(m[1]!) && (!form || !m[1]!.includes(form))) fail(`${at} L2 "${m[1]}" names a form the pick (${hero?.name}) does not have`);
        if (/nothing deep-fried/.test(m[1]!)) for (const card of cards) for (const d of mainsOf(card)) if (heavyWord(d)) fail(`${at} L2 says nothing deep-fried/creamy but ${d.name} has "${heavyWord(d)}"`);
        if (/one portion/.test(m[1]!)) for (const card of cards) for (const d of mainsOf(card)) if (d.serves > 1) fail(`${at} L2 says one portion but ${d.name} serves ${d.serves}`);
        const n = /all (\d+) are/.exec(m[1]!);
        if (n && Number(n[1]) !== cards.length) fail(`${at} L2 says all ${n[1]} but ${cards.length} cards`);
      }
    }
    if (chk.everySweet) {
      for (const card of cards) for (const d of mainsOf(card)) {
        if (!(d.course === "dessert" || d.tags.includes("sweet"))) fail(`${at} L3 ${d.name} is not a sweet`);
        if (/biryani|pulao|thali|\bmeals?\b|\boota\b/i.test(`${d.name} ${d.description}`)) fail(`${at} L3 ${d.name} is a meal with a sweet on the side`);
      }
    }
    if (chk.noName) {
      const re = new RegExp(chk.noName, "i");
      for (const card of cards) for (const d of dishesOf(card)) if (re.test(d.name)) fail(`${at} L4 ${d.name} matches /${chk.noName}/`);
    }
  }
  if (g.reasons.length) g.pass = false;
  return r;
}
