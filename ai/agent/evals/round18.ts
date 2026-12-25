// Round 18 eval: Sahil's candid test (docs/research/0007), his exact lines in sequence. Owner: Liang.
// Runs on the round 17 grader (so round 16's reason re-verification, round 15's R5 no-repeat and round 13's
// thread rules all still apply), on the seed catalogue. Adds what round 18 fixed:
//   W1 why       `why`: the reply answers why with at least 2 numbers, and EVERY trust claim in it is re-checked
//                here against the catalogue (orders this week, rank in the kitchen, dish or kitchen rating and
//                count, on-time %, heat, times ordered, a review quote). Never the reply before it, never the
//                opening pick line again, never "Still on". `whyAbout`: the dish it must be about.
//   W2 refuse    `gone`: no card on this reply (and no pick) whose main dish matches; the line says so.
//   W3 search    `search`: the line opens "Yes, N" and every card matches `cardsMatch`.
//   W4 talk      on EVERY turn: no "sample" in text or spoken; the first sentence never repeats the first
//                sentence of the reply before it; `freshOpen`: the line does not open with the old fixed
//                "Try the X from Y." sentence.
import type { AgentReply, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { runR17, type R17Case, type R17Check } from "./round17.ts";
import type { R13Result } from "./round13.ts";

export interface R18Check extends R17Check {
  why?: boolean;
  /** Regex for the main dish name the why must be about. */
  whyAbout?: string;
  /** Regex: no card on this reply has a main dish matching it. */
  gone?: string;
  search?: boolean;
  freshOpen?: boolean;
}

export interface R18Case extends Omit<R17Case, "grade"> {
  grade: Record<string, R18Check>;
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const SPICE = ["not spicy", "mild", "medium", "hot", "very hot"];
const num = (s: string) => Number(s.replace(/,/g, ""));
const firstSentence = (t: string) => t.split(/(?<=[.?])\s+(?=[A-Z0-9"])/)[0] ?? t;

export async function runR18(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R18Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R17Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { why: _a, whyAbout: _b, gone: _c, search: _d, freshOpen: _e, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR17(agent, orders, { ...c, grade: base } as R17Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string, kind?: "trust" | "honesty") => {
    g.pass = false;
    g.reasons.push(msg);
    if (kind === "trust") g.trustViolations++;
    if (kind === "honesty") g.honestyViolations++;
  };
  const replies: AgentReply[] = r.replies ?? [];
  const customer = orders.getCustomer(c.customerId)!;
  const mainOf = (card: OptionCard): Dish | undefined => {
    const mains = card.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? card.dishes[0])!.dishId);
  };

  // W4 on every turn.
  replies.forEach((rep, i) => {
    if (/sample/i.test(rep.text)) fail(`@${i + 1} W4 "sample" in the line: ${rep.text}`);
    if (rep.spoken && /sample/i.test(rep.spoken)) fail(`@${i + 1} W4 "sample" in spoken: ${rep.spoken}`);
    const prev = replies[i - 1];
    if (prev && firstSentence(prev.text).length > 20 && firstSentence(rep.text) === firstSentence(prev.text)) fail(`@${i + 1} W4 the same opening sentence twice: "${firstSentence(rep.text)}"`);
  });

  /** Every trust claim in a why line, re-checked against the dish and its kitchen. */
  const verifyWhy = (at: string, text: string, d: Dish) => {
    const k = orders.getRestaurant(d.restaurantId);
    const R = k?.restaurant;
    const menu = (k?.dishes ?? []).filter((x) => x.available && x.ordersThisWeek !== undefined);
    let numbers = 0;
    for (const m of text.matchAll(/([\d,]+) orders this week/g)) {
      numbers++;
      if (num(m[1]!) !== d.ordersThisWeek) fail(`${at} W1 said ${m[1]} orders this week, ${d.name} has ${d.ordersThisWeek}`, "trust");
    }
    if (/most ordered dish at|top seller|sells more of it than anything else/.test(text) && !/(?:second|third) most ordered/.test(text)) {
      if (d.ordersThisWeek === undefined || menu.some((x) => x.id !== d.id && x.ordersThisWeek! >= d.ordersThisWeek!)) fail(`${at} W1 "${d.name}" is not the strict top seller at ${R?.name}`, "trust");
    }
    const rank = /(second|third) most ordered/.exec(text)?.[1];
    if (rank) {
      const ahead = menu.filter((x) => x.id !== d.id && x.ordersThisWeek! > (d.ordersThisWeek ?? 0)).length;
      if (ahead + 1 !== (rank === "second" ? 2 : 3)) fail(`${at} W1 "${rank} most ordered" but ${ahead} dishes sell more`, "trust");
    }
    const pairs: Array<[number, number]> = [];
    for (const m of text.matchAll(/rate it (\d\.\d) from ([\d,]+)/g)) pairs.push([Number(m[1]), num(m[2]!)]);
    for (const m of text.matchAll(/([\d,]+) people rate it (\d\.\d)/g)) pairs.push([Number(m[2]), num(m[1]!)]);
    for (const m of text.matchAll(/rated (\d\.\d) (?:by|from) ([\d,]+) (?:people|ratings)/g)) pairs.push([Number(m[1]), num(m[2]!)]);
    for (const [rt, n] of pairs) {
      numbers++;
      const isDish = rt === d.rating && n === d.ratingCount;
      const isKitchen = rt === R?.rating && n === R?.ratingCount;
      if (!isDish && !isKitchen) fail(`${at} W1 rating ${rt} from ${n} matches neither ${d.name} (${d.rating}/${d.ratingCount}) nor ${R?.name} (${R?.rating}/${R?.ratingCount})`, "trust");
    }
    const top = /top-rated (\w+) near you(?:: |, )(\d\.\d)/.exec(text);
    if (top) {
      numbers++;
      if (Number(top[2]) !== d.rating) fail(`${at} W1 top-rated at ${top[2]}, ${d.name} is ${d.rating}`, "trust");
    }
    const pct = /(\d+)% of (?:its|[^.]+'s) orders arrive on time/.exec(text);
    if (pct) {
      numbers++;
      if (Number(pct[1]) !== R?.onTimePct) fail(`${at} W1 ${pct[1]}% on time, ${R?.name} has ${R?.onTimePct}`, "trust");
    }
    const heat = /the ([a-z ]+?) heat you (?:like|asked for)/.exec(text);
    if (heat && heat[1] !== SPICE[d.spiceLevel]) fail(`${at} W1 "${heat[1]} heat" but ${d.name} is ${SPICE[d.spiceLevel]}`, "honesty");
    const times = /you've ordered it (\d+) times/.exec(text);
    if (times) {
      const n = customer.orderHistory.filter((o) => o.lines.some((l) => l.dishId === d.id)).length;
      if (Number(times[1]) !== n) fail(`${at} W1 ordered ${times[1]} times, history says ${n}`, "trust");
    }
    const quote = /One review says: "([^"]+)"/.exec(text);
    if (quote && !(R?.reviews ?? []).some((v) => v.dishId === d.id && v.text.startsWith(quote[1]!.replace(/\.$/, "")))) fail(`${at} W1 a review quote not from a review of ${d.name}`, "trust");
    return numbers;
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
    if (chk.why) {
      const prev = replies[i - 1];
      if (prev && rep.text === prev.text) fail(`${at} W1 the why repeats the reply before it`);
      if (/^Still on /.test(rep.text)) fail(`${at} W1 a why answered with "Still on": ${rep.text}`);
      if (/^(?:Try|My pick is|Go for|I'd go with|How about|Still) the /.test(rep.text)) fail(`${at} W1 a why answered with the pick line again: ${rep.text}`);
      // The dish: the one card a why returns, else the one named.
      let d = cards[0] ? mainOf(cards[0]) : undefined;
      if (chk.whyAbout) {
        const re = new RegExp(chk.whyAbout, "i");
        if (!d || !re.test(d.name)) {
          const seen = replies.slice(0, i).flatMap((x) => x.options ?? []).map(mainOf).find((x) => x && re.test(x.name));
          d = seen ?? d;
        }
        if (!d || !re.test(d.name)) fail(`${at} W1 the why is not about /${chk.whyAbout}/`);
      }
      if (!d) fail(`${at} W1 no dish to check the why against`);
      else if (verifyWhy(at, rep.text, d) < 2) fail(`${at} W1 fewer than 2 trust numbers in the why: ${rep.text}`);
    }
    if (chk.gone) {
      const re = new RegExp(chk.gone, "i");
      for (const o of cards) {
        const d = mainOf(o);
        if (d && re.test(d.name)) fail(`${at} W2 ${d.name} is back after it was refused by name`);
      }
    }
    if (chk.search) {
      if (!/^Yes, (?:\d+|one) /.test(rep.text)) fail(`${at} W3 a food question did not answer as a search: "${rep.text}"`);
      if (!cards.length) fail(`${at} W3 no cards for the search`);
    }
    if (chk.freshOpen && /^Try the [^.]+? from [^.]+?\. It's what they sell most/.test(rep.text)) fail(`${at} W4 the old fixed opening: ${rep.text}`);
  }
  return r;
}
