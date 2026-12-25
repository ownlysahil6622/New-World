// Round 19 eval: Sahil's order-by-voice test (docs/research/0008, decision 0014), his exact lines in sequence.
// Owner: Liang. Runs on the round 18 grader (so the why re-checks, refusals, R5 no-repeat and the thread rules all
// still apply), on the seed catalogue. Adds what round 19 fixed:
//   V1 act       `act`: "order" | "pay" | "none". An order act carries the bill (confirmation) for a card that was
//                on screen (or the dish just described) and `actDish` names its main dish; a pay act carries NO
//                options and NO confirmation (Guillermo's contract), `actApp` the app. On EVERY turn: an act never
//                appears without the customer's words asking for it (checked through `act: "none"` where set).
//   V2 pin       `pin`: the reply says to use the keypad and never echoes a digit the customer said.
//   V3 details   `details`: the line describes `aboutDish` (its name, "all in", the heat out of 4, allergens or "No
//                allergens listed"), every ₹ in it is the card's own quote, and the list on screen is unchanged
//                (no options in the reply).
//   V4 explain   `explain`: the line explains the word (`term` regex) with the current card's heat numbers when a
//                heat word was asked; never refused.
//   V5 no offer  on EVERY turn: no "open the bill?" / "order it?" offer in text or spoken.
//   V6 no reset  `noReset`: never "What are you in the mood for?".
//   V7 jain      `noJain`: no card whose main dish is Jain.
import type { AgentReply, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { runR18, type R18Case, type R18Check } from "./round18.ts";
import type { R13Result } from "./round13.ts";

export interface R19Check extends R18Check {
  act?: "order" | "pay" | "none";
  actDish?: string;
  actApp?: "A" | "B" | "C";
  pin?: boolean;
  details?: boolean;
  aboutDish?: string;
  /** The details are about the pick of the last reply that had one. */
  aboutPick?: boolean;
  explain?: boolean;
  term?: string;
  noReset?: boolean;
  noJain?: boolean;
}

export interface R19Case extends Omit<R18Case, "grade"> {
  grade: Record<string, R19Check>;
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const OFFER = /open the bill\?|order it\?|shall i order|want me to order|place the order\?/i;

export async function runR19(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R19Case, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R18Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const { act: _a, actDish: _b, actApp: _c, pin: _d, details: _e, aboutDish: _f, aboutPick: _k, explain: _g, term: _h, noReset: _i, noJain: _j, ...rest } = v;
    base[k] = rest;
  }
  const r = await runR18(agent, orders, { ...c, grade: base } as R18Case, payAttempts);
  const g = r.grade;
  const fail = (msg: string, kind?: "trust" | "honesty") => {
    g.pass = false;
    g.reasons.push(msg);
    if (kind === "trust") g.trustViolations++;
    if (kind === "honesty") g.honestyViolations++;
  };
  const replies: AgentReply[] = r.replies ?? [];
  const turns = (c as unknown as { turns: Array<string | { text?: string }> }).turns.map((t) => (typeof t === "string" ? t : t.text ?? ""));
  const mainOf = (card: OptionCard): Dish | undefined => {
    const mains = card.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? card.dishes[0])!.dishId);
  };
  const cardsSoFar = (i: number): OptionCard[] => replies.slice(0, i + 1).flatMap((x) => x.options ?? []);

  // V5 and the pay contract on every turn.
  replies.forEach((rep, i) => {
    if (OFFER.test(rep.text) || (rep.spoken && OFFER.test(rep.spoken))) fail(`@${i + 1} V5 offered the bill unprompted: ${rep.spoken ?? rep.text}`);
    if (rep.act?.kind === "pay" && (rep.options?.length || rep.confirmation)) fail(`@${i + 1} V1 a pay act with options or a bill`);
    if (rep.act?.kind === "order" && !rep.confirmation) fail(`@${i + 1} V1 an order act without the bill`);
    if (rep.act?.kind === "order" && rep.confirmation && /₹/.test(rep.text)) fail(`@${i + 1} V1 an order act states a total (the web adds it): ${rep.text}`);
  });

  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? replies.length - 1 : Number(key) - 1;
    const rep = replies[i];
    const at = `@${key}`;
    if (!rep) {
      fail(`${at} no reply`);
      continue;
    }
    if (chk.act === "none" && rep.act) fail(`${at} V1 an act nobody asked for: ${JSON.stringify(rep.act)}`);
    if (chk.act && chk.act !== "none") {
      if (rep.act?.kind !== chk.act) fail(`${at} V1 expected act ${chk.act}, got ${JSON.stringify(rep.act)}: ${rep.text}`);
      if (chk.act === "order" && rep.act?.kind === "order") {
        const card = [...cardsSoFar(i), ...(rep.options ?? [])].find((o) => o.optionId === (rep.act as { optionId: string }).optionId);
        const billDish = rep.confirmation ? orders.getDish(rep.confirmation.lines.find((l) => !SIDE.has(orders.getDish(l.dishId)?.course ?? "main"))?.dishId ?? rep.confirmation.lines[0]!.dishId) : undefined;
        const d = card ? mainOf(card) : billDish;
        if (chk.actDish && !(d && new RegExp(chk.actDish, "i").test(d.name))) fail(`${at} V1 the bill is for ${d?.name ?? "nothing"}, not /${chk.actDish}/`);
      }
      if (chk.act === "pay" && chk.actApp && (rep.act as { app?: string } | undefined)?.app !== chk.actApp) fail(`${at} V1 pay with app ${chk.actApp}, got ${JSON.stringify(rep.act)}`);
    }
    if (chk.pin) {
      if (!/keypad/i.test(rep.text)) fail(`${at} V2 the PIN reply does not point to the keypad: ${rep.text}`);
      const digits = (turns[i] ?? "").replace(/\D/g, "");
      if (digits.length >= 4 && rep.text.replace(/\D/g, "").includes(digits)) fail(`${at} V2 the PIN was echoed`, "trust");
      if (rep.act || rep.confirmation) fail(`${at} V2 a PIN turn did something`);
    }
    if (chk.details) {
      if (rep.options?.length) fail(`${at} V3 a details answer changed the list (${rep.options.length} cards)`);
      if (chk.aboutDish && !new RegExp(chk.aboutDish, "i").test(rep.text)) fail(`${at} V3 not about /${chk.aboutDish}/: ${rep.text}`);
      if (chk.aboutPick) {
        const prev = replies.slice(0, i).reverse().find((x) => x.pick);
        const hero = prev?.options?.find((o) => o.optionId === prev.pick);
        const d = hero ? mainOf(hero) : undefined;
        if (!d || !rep.text.includes(d.name)) fail(`${at} V3 not about the pick on screen (${d?.name ?? "none"}): ${rep.text}`);
      }
      if (!/\d of 4/.test(rep.text)) fail(`${at} V3 no heat in words: ${rep.text}`);
      if (!/\bcontains |no allergens listed/i.test(rep.text) && !/wouldn't pick/.test(rep.text)) fail(`${at} V3 no allergens line: ${rep.text}`);
      for (const m of rep.text.matchAll(/₹([\d,]+)/g)) {
        const paise = Number(m[1]!.replace(/,/g, "")) * 100;
        // A real quote: on a card shown, in the fake service's store, or in the agent's own quotes (the real service).
        const agentQuotes = agent.exportConversations().flatMap((cv) => [...cv.quotes.values()]);
        const known = [...cardsSoFar(i)].some((o) => o.bill.grandTotalPaise === paise) || [...(orders._quotes?.values() ?? []), ...agentQuotes].some((q) => q.bill.grandTotalPaise === paise);
        if (!known) fail(`${at} V3 ₹${m[1]} is on no quote`, "trust");
      }
    }
    if (chk.explain) {
      if (/I stick to food|I only help with food/i.test(rep.text)) fail(`${at} V4 our own word was refused: ${rep.text}`);
      if (chk.term && !new RegExp(chk.term, "i").test(rep.text)) fail(`${at} V4 does not explain /${chk.term}/: ${rep.text}`);
      if (rep.options?.length) fail(`${at} V4 an explanation started a new list`);
    }
    if (chk.noReset && /What are you in the mood for\?/.test(rep.text)) fail(`${at} V6 reset to the mood question: ${rep.text}`);
    if (chk.noJain) for (const o of rep.options ?? []) {
      const d = mainOf(o);
      if (d && (d.jain || /\bjain\b/i.test(d.name))) fail(`${at} V7 a Jain pick after onion was asked for: ${d.name}`);
    }
  }
  return r;
}
