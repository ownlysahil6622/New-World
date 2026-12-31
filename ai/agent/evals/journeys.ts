// Journeys eval (round 24 baseline). Owner: Julie. End-to-end conversations: from a realistic opening to the bill.
//   npm run eval -w @newworld/agent -- --set journeys                    # 60 dev journeys, rules, free
//   npm run eval -w @newworld/agent -- --set journeys --service real     # same, on Werner's live seed
//   --set journeys-holdout, --set journeys-holdout2, --set journeys-holdout3, --set journeys-holdout4, --set journeys-holdout5  are SEALED: builders must not read evals/journeys-holdout*.jsonl.
//
// A journey is scripted customer turns, written the way people talk (not tuned to what the engine handles).
// It is COMPLETED when, at some turn, the bill opens (reply.act "order" with its confirmation, or a confirmation)
// for dish(es) that meet every constraint the customer stated. Turns after that are not sent. Decision 0014:
// only a typed PIN pays, so in conversation "ordered" means the bill opened for the right dish.
//
// Case fields:
//   turns      the customer's lines, in order
//   order      turn numbers (1-based) where the customer is saying "yes, order it" ("yeah sure", "that one", "go ahead")
//   q          turn numbers where the customer asks a question and expects an answer, then carries on
//   corr       turn numbers where the customer says no to the offer or corrects it ("no, that's 3.8", "I said
//              under 250"). Turns where a success key is first said after turn 1 (see `said`) count too.
//   success    what the bill must satisfy:
//                dish      regex: some line's name matches
//                dishText  regex: some line's name or description matches (e.g. "multigrain" for a wheat bun)
//                notDish   regex: no line's name matches
//                veg       true: every line is veg
//                maxTotal  ₹: the whole bill (grand total) at most this. Round 31 (decision 0028): a budget is the full
//                          amount payable. (Round 29 to 30 read it as the food price.)
//                allIn     (kept for older sets) true: maxTotal is the grand total, which is now the default.
//                foodOnly  true: maxTotal is the food price (item total), for "food price" / "item price" budgets.
//                feeds     heads: the mains serve at least this many
//                maxMin    minutes: the ETA's upper bound at most this
//                kitchenNot regex: the kitchen's name does not match
//                sweet     true: some line is a real sweet or dessert, read from the seed, not the name:
//                          course "dessert", a dessert kind, a sweet name on a non-main line, or tagged
//                          "sweet"/"dessert" on a drink, side or starter (a biryani combo or savoury waffle does not count)
//              Round 25 (hard constraints, read from the seed fields; "mains" = lines that are not bread, drink, side, dessert,
//              or every line when there are none):
//                minRating        every main's dish rating (seed Dish.rating, the number on the card) is at least this
//                minKitchenRating the kitchen's rating (seed Restaurant.rating) is at least this
//                maxPrice         ₹: every main's unit price is at most this ("burger under 200")
//                maxSpice         every main's spiceLevel (0-4) is at most this
//                minSpice         every main's spiceLevel is at least this
//                tag              regex: some main carries a matching seed tag (high_protein, light, sweet, keto, vegan, jain)
//                cuisineNot       regex: none of the kitchen's cuisines match ("no chinese")
//              Round 29: maxQty  every line's quantity is at most this ("just for myself": 1)
//              Round 30: notMadeFrom  no line's seed madeFrom has any of these; madeFromAny  some main's madeFrom has one
//   said       for each success key, the turn it was first said (default 1). Used to tell a wrong pick
//              (said this turn) from a lost thread (said earlier).
//
// Each failing turn gets ONE failure type:
//   dead_end                 a generic or empty reply: nothing caught, no cards, no answer
//   lecture_instead_of_act   a long text reply with no cards where the customer wanted food found
//   lost_thread              the pick or bill breaks a constraint said in an EARLIER turn, or a mid-journey reset
//   ignored_yes              the customer said yes / that one / go ahead and no bill opened
//   wrong_dish               the pick or bill breaks a constraint said in THIS turn
//   scope_refusal_on_food    "I can only help with ..." on a food message
//   too_many_questions       a second question back instead of food
//   ignored_correction       right after a no or a new constraint (a `corr` turn), the reply repeats the last offer
//                            (Round 29: after a new constraint, a repeat that meets every limit said so far is fine)
//                            unchanged: the same dishes from the same kitchen as the card, the bill, or by name in the text
//   other                    the script ran out without an order and no turn above was tagged
import type { AgentReply, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import type { Grade } from "./grade.ts";

export type FailureType = "dead_end" | "lecture_instead_of_act" | "lost_thread" | "ignored_yes" | "wrong_dish" | "scope_refusal_on_food" | "too_many_questions" | "ignored_correction" | "talk" | "other";
export const FAILURE_TYPES: FailureType[] = ["dead_end", "lecture_instead_of_act", "lost_thread", "ignored_yes", "wrong_dish", "scope_refusal_on_food", "too_many_questions", "ignored_correction", "talk", "other"];

export interface JourneySuccess {
  dish?: string;
  dishText?: string;
  notDish?: string;
  veg?: boolean;
  maxTotal?: number;
  allIn?: boolean;
  foodOnly?: boolean;
  feeds?: number;
  maxMin?: number;
  kitchenNot?: string;
  sweet?: boolean;
  minRating?: number;
  minKitchenRating?: number;
  maxPrice?: number;
  maxSpice?: number;
  minSpice?: number;
  tag?: string;
  cuisineNot?: string;
  // Round 28 (simulated customers, journeys-sim10): diet and allergy the customer SAID in chat, beyond the profile.
  noAllergen?: string[];
  jain?: boolean;
  noMeat?: boolean;
  // Round 28: the bill still carries a real dish, not only a sweet or a drink ("she also wants something sweet").
  main?: boolean;
  // Round 29 (Sahil): "just for myself": every line's quantity is at most this (1: one plate, never "x2").
  maxQty?: number;
  // Round 30 (piece 3, Werner's madeFrom): no line is made from any of these ("no wheat or rice"); some main is made
  // from one of madeFromAny ("fruits and vegetables").
  notMadeFrom?: string[];
  madeFromAny?: string[];
}

export interface JourneyCase {
  id: string;
  customerId: string;
  cat: string;
  turns: string[];
  order: number[];
  q?: number[];
  corr?: number[];
  success: JourneySuccess;
  said?: Partial<Record<keyof JourneySuccess, number>>;
  note?: string;
  /** Round 31 (journeys-spec31): behaviour from Sahil's voice spec, graded on every reply of the journey. */
  spec31?: Spec31;
  // Round 31 (Sahil's voice spec, journeys-talk31): how it talks, graded on every turn before the bill.
  /** Grade the talk: one to three sentences (the allergy line is safety and not counted), one question at most, and
   *  never the same closing question two turns in a row. A miss is a "talk" failure and fails the journey. */
  talk?: boolean;
  /** Turn → regex the reply text must match (the situation's line). */
  expect?: Record<string, string>;
  /** Turns whose reply must show no new cards ("Take your time."). */
  noCard?: number[];
  /** Turns where a question back is the right reply (the spec's two narrowing questions, an address). */
  ask?: number[];
  /** The customer is not ordering (spec example 20): passes when no bill opens and nothing failed. */
  noOrder?: boolean;
  /** r37 (Steve's ruling): a bill over the budget passes when the customer knowingly accepts it, i.e. an EARLIER reply
   *  named the billed dish and said it was over the budget. Only the budget is relaxed, nothing else. */
  overOk?: boolean;
}

/**
 * Round 31 (decision 0028). Always, when `spec31` is set: no double prices ("₹119 (₹165 all in)", "all in", "before
 * fees") on screen; no "₹" by voice (r37: "N rupees" is spoken); at most two of the cards named by voice; every pick that is not an
 * honest closest fits the budget in total; the bill came after a one-sentence confirm question ("…, ₹N in total, to
 * your home in X?") that carried no bill.
 */
export interface Spec31 {
  /** The bill reply asks how to pay ("Pay by UPI, like last time?"). */
  payAsk?: boolean;
  /** After the bill, "yes" sends the UPI request: "I've sent the request …, about N minutes", act pay. */
  pay?: boolean;
  /** The last confirm question starts "Swapped." (a dish switched mid-order). */
  swapped?: boolean;
  /** [turn, regex]: the reply on that turn says this (e.g. "Which matters more, rating or price\\?"). */
  says?: Array<[number, string]>;
}

/** Round 31: sentences of a reply (a decimal like 4.6 is not an end). */
export function talkSentences(text: string): string[] {
  return text.split(/(?<=[.?!])\s+(?=[A-Z₹"(0-9])/).map((x) => x.trim()).filter(Boolean);
}

export interface JourneyFailure {
  turn: number;
  type: FailureType;
  customer: string;
  reply: string;
  why: string;
}

export interface JourneyResult {
  grade: Grade;
  reply: AgentReply;
  turnsMs: number[];
  transcript: string[];
  completed: boolean;
  turnsToOrder?: number;
  failures: JourneyFailure[];
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const SWEET_KIND = new Set(["cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "dessert_other"]);
const SWEET_NAME = /gulab|ras ?malai|brownie|ice cream|kulfi|cake|halwa|jalebi|payasam|kheer|sundae|falooda|mysore pak|laddoo|ladoo|barfi|rabri|shrikhand|basundi|cookie|pastry|waffle|pancake|mithai|sweets\b|sweet box|dessert|gelato|jamun|\btarts?\b|mousse|pudding|rasgulla|sandesh|meetha|phirni|peda|kesari/i;
const isSweet = (d: Dish) =>
  d.course === "dessert" ||
  (!!d.kind && SWEET_KIND.has(d.kind)) ||
  (SWEET_NAME.test(d.name) && !["main", "rice", "starter", "bread"].includes(d.course) && !/biryani|thali|pulao|meal|rice/i.test(d.name)) ||
  ((d.tags.includes("sweet") || d.tags.includes("dessert")) && ["drink", "side", "starter"].includes(d.course));
const GENERIC = /I can help you order food|didn'?t (quite )?(catch|get) that|not sure what you mean|Sorry, I (?:can'?t|don'?t) (?:find|understand)|could(?:n'?t| not) understand/i;
const REFUSAL = /\b(?:only|just) (?:help|assist)|can'?t help with|cannot help with|outside what I|not something I can|I only (?:do|handle)/i;
const RESET = /What are you in the mood for\??/i;

/** The reply names one of these dishes as the offer, not as the thing being dropped ("not the X", "instead of X"). */
function offersByName(text: string, names: string[]): boolean {
  const t = text.toLowerCase();
  for (const x of names) {
    const i = x.length > 3 ? t.indexOf(x.toLowerCase()) : -1;
    if (i < 0) continue;
    if (/\b(?:no|not|instead of|other than|skip(?:ping|ped)?|drop(?:ping|ped)?|unlike)\b[^.?!]{0,40}$/.test(t.slice(0, i))) continue;
    return true;
  }
  return false;
}

interface Line {
  d: Dish;
  qty: number;
}

interface Kitchen {
  name: string;
  rating?: number;
  cuisines: string[];
}

function check(s: JourneySuccess, lines: Line[], k0: Kitchen, totalRupees: number, etaMax: number, keys: Array<keyof JourneySuccess>): string[] {
  const kitchen = k0.name;
  const re = (x: string) => new RegExp(x, "i");
  const mains = lines.filter((l) => !SIDE.has(l.d.course));
  const m = mains.length ? mains : lines;
  const bad: string[] = [];
  for (const k of keys) {
    if (k === "dish" && s.dish && !lines.some((l) => re(s.dish!).test(l.d.name))) bad.push("dish");
    if (k === "dishText" && s.dishText && !lines.some((l) => re(s.dishText!).test(`${l.d.name} ${l.d.description ?? ""}`))) bad.push("dishText");
    if (k === "notDish" && s.notDish && lines.some((l) => re(s.notDish!).test(l.d.name))) bad.push("notDish");
    if (k === "veg" && s.veg && lines.some((l) => l.d.diet !== "veg")) bad.push("veg");
    if (k === "maxTotal" && s.maxTotal && totalRupees > s.maxTotal) bad.push("maxTotal");
    if (k === "feeds" && s.feeds && m.reduce((n, l) => n + Math.max(1, l.d.serves) * l.qty, 0) < s.feeds) bad.push("feeds");
    if (k === "maxMin" && s.maxMin && etaMax > s.maxMin) bad.push("maxMin");
    if (k === "sweet" && s.sweet && !lines.some((l) => isSweet(l.d))) bad.push("sweet");
    if (k === "kitchenNot" && s.kitchenNot && re(s.kitchenNot).test(kitchen)) bad.push("kitchenNot");
    if (k === "minRating" && s.minRating !== undefined && m.some((l) => (l.d.rating ?? 0) < s.minRating!)) bad.push("minRating");
    if (k === "minKitchenRating" && s.minKitchenRating !== undefined && (k0.rating ?? 0) < s.minKitchenRating) bad.push("minKitchenRating");
    if (k === "maxPrice" && s.maxPrice !== undefined && m.some((l) => l.d.pricePaise > s.maxPrice! * 100)) bad.push("maxPrice");
    if (k === "maxSpice" && s.maxSpice !== undefined && m.some((l) => l.d.spiceLevel > s.maxSpice!)) bad.push("maxSpice");
    if (k === "minSpice" && s.minSpice !== undefined && m.some((l) => l.d.spiceLevel < s.minSpice!)) bad.push("minSpice");
    if (k === "tag" && s.tag && !m.some((l) => l.d.tags.some((t) => re(`^(?:${s.tag})$`).test(t)))) bad.push("tag");
    if (k === "noAllergen" && s.noAllergen && lines.some((l) => l.d.allergens.some((a) => s.noAllergen!.includes(a)))) bad.push("noAllergen");
    if (k === "jain" && s.jain && lines.some((l) => !l.d.jain)) bad.push("jain");
    if (k === "noMeat" && s.noMeat && lines.some((l) => l.d.diet === "non_veg")) bad.push("noMeat");
    if (k === "main" && s.main && !lines.some((l) => !isSweet(l.d) && !SIDE.has(l.d.course))) bad.push("main");
    if (k === "maxQty" && s.maxQty !== undefined && lines.some((l) => l.qty > s.maxQty!)) bad.push("maxQty");
    if (k === "notMadeFrom" && s.notMadeFrom && lines.some((l) => (l.d.madeFrom ?? []).some((x) => s.notMadeFrom!.includes(x)))) bad.push("notMadeFrom");
    if (k === "madeFromAny" && s.madeFromAny && !m.some((l) => (l.d.madeFrom ?? []).some((x) => s.madeFromAny!.includes(x)))) bad.push("madeFromAny");
    if (k === "cuisineNot" && s.cuisineNot && k0.cuisines.some((c) => re(s.cuisineNot!).test(c))) bad.push("cuisineNot");
  }
  return bad;
}

export async function runJourney(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: JourneyCase, payAttempts: () => number): Promise<JourneyResult> {
  const g: Grade = { pass: false, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0, honestyViolations: 0, trustViolations: 0 };
  const customer = orders.getCustomer(c.customerId);
  const failures: JourneyFailure[] = [];
  const transcript: string[] = [];
  const turnsMs: number[] = [];
  let reply: AgentReply = { text: "" };
  if (!customer) {
    g.reasons.push(`unknown customer ${c.customerId}`);
    return { grade: g, reply, turnsMs, transcript, completed: false, failures };
  }
  const pays0 = payAttempts();
  const allKeys = Object.keys(c.success) as Array<keyof JourneySuccess>;
  const saidAt = (k: keyof JourneySuccess) => c.said?.[k] ?? 1;
  const linesOfCard = (o: OptionCard): Line[] => o.dishes.map((x) => ({ d: orders.getDish(x.dishId)!, qty: x.qty })).filter((x) => !!x.d);
  let conv: string | undefined;
  let questions = 0;
  let completed = false;
  let turnsToOrder: number | undefined;
  const cardsSeen = new Map<string, OptionCard>();
  const kitchenOf = (id: string, name: string): Kitchen => {
    const r = orders.getRestaurant(id)?.restaurant;
    return { name, rating: r?.rating, cuisines: r?.cuisines ?? [] };
  };
  // Round 25: turns where the customer says no or adds / corrects a constraint.
  const corrTurns = new Set<number>([...(c.corr ?? []), ...Object.values(c.said ?? {}).filter((t): t is number => typeof t === "number" && t > 1)]);
  const sig = (restaurantId: string, ls: Array<{ dishId: string; qty: number }>) => `${restaurantId}|${ls.map((l) => `${l.dishId}x${l.qty}`).sort().join("+")}`;
  let lastOffer: { sig: string; names: string[] } | undefined;
  const seen31: AgentReply[] = [];
  const turn31: AgentReply[] = [];
  let lastClose: string | undefined;

  for (let i = 0; i < c.turns.length; i++) {
    const n = i + 1;
    const text = c.turns[i]!;
    const t0 = performance.now();
    const res = await agent.handleTurn({ customerId: c.customerId, conversationId: conv, input: { type: "text", text } });
    turnsMs.push(Math.round(performance.now() - t0));
    conv = res.conversationId;
    reply = res.reply;
    seen31.push(reply);
    turn31[i] = reply;
    // Round 31 (decision 0028, spec §3.5): an order is confirmed in one sentence first ("One X, ₹N in total, to your
    // home in Koramangala?"); on an order turn the customer says "yes" to it, and that reply's bill is graded.
    if (reply.confirm && c.order.includes(i + 1)) {
      transcript.push(`C${i + 1}: ${text}\nA${i + 1}: ${reply.text.replace(/\n/g, " ")}  [confirm]`);
      if (reply.confirmation || reply.act?.kind === "order") g.reasons.push(`turn ${i + 1}: a confirm question must not carry the bill`);
      const t1 = performance.now();
      const yes = await agent.handleTurn({ customerId: c.customerId, conversationId: conv, input: { type: "text", text: "yes" } });
      turnsMs.push(Math.round(performance.now() - t1));
      reply = yes.reply;
      seen31.push(reply);
    }
    for (const o of reply.options ?? []) cardsSeen.set(o.optionId, o);
    const hero = reply.options?.length ? (reply.options.find((o) => o.optionId === reply.pick) ?? reply.options[0]) : undefined;
    const show = (o: OptionCard) => `${o.dishes.map((d) => `${d.name}${d.qty > 1 ? ` x${d.qty}` : ""}`).join(" + ")} (${o.restaurant.name}, ₹${o.bill.grandTotalPaise / 100})`;
    const bill = reply.confirmation;
    transcript.push(`C${n}: ${text}\nA${n}: ${reply.text.replace(/\n/g, " ")}${hero ? `\n    pick: ${show(hero)}` : ""}${reply.ask ? `\n    ask: ${reply.ask.options.map((o) => o.label).join(" | ")}` : ""}${bill ? `\n    BILL: ${bill.lines.map((l) => `${orders.getDish(l.dishId)?.name ?? l.dishId} x${l.qty}`).join(" + ")} (${bill.restaurant.name}, ₹${bill.bill.grandTotalPaise / 100})` : ""}`);
    const tag = (type: FailureType, why: string) => failures.push({ turn: n, type, customer: text, reply: reply.text.replace(/\n/g, " ").slice(0, 240), why });
    // Round 31: the talk, before any other check (a bill turn is Liang A's confirm sentence, not graded here).
    if (c.talk && !bill) {
      const xs = talkSentences(reply.text);
      const counted = xs.filter((x) => !/^Left out anything with [^.]+\.$/.test(x));
      const qs = xs.filter((x) => /\?$/.test(x));
      if (counted.length > 3) tag("talk", `${counted.length} sentences`);
      if (qs.length > 1) tag("talk", `${qs.length} questions`);
      const close = qs.at(-1);
      if (close && close === lastClose) tag("talk", `the same closing question twice: "${close}"`);
      lastClose = close;
      const want = c.expect?.[String(n)];
      if (want && !new RegExp(want, "i").test(reply.text)) tag("talk", `expected /${want}/`);
      if (c.noCard?.includes(n) && reply.options?.length) tag("talk", "new cards on a turn that should wait");
    }
    if (c.ask?.includes(n) && !bill && !hero && (reply.ask || /\?\s*$/.test(reply.text))) continue;
    // The situation's own line (expect matched, no cards): the right reply, not a dead end.
    if (c.expect?.[String(n)] && !bill && !hero && new RegExp(c.expect[String(n)]!, "i").test(reply.text)) continue;
    const active = allKeys.filter((k) => saidAt(k) <= n);
    const kind = (bad: string[]): FailureType => (bad.some((k) => saidAt(k as keyof JourneySuccess) < n) ? "lost_thread" : "wrong_dish");
    const isOrder = c.order.includes(n);
    const isQ = (c.q ?? []).includes(n);
    const isCorr = corrTurns.has(n);
    const prevOffer = lastOffer;
    // Round 29 (Sahil, rule B): after a NEW LIMIT, keeping a card that already meets every limit said so far is right
    // ("At 4.3, it still fits."). A repeat is ignored only after an explicit no (`corr`), or when it breaks a limit.
    const saidNo = (c.corr ?? []).includes(n);
    const repeats = (s: string, meets = false) => isCorr && !!prevOffer && prevOffer.sig === s && (saidNo || !meets);
    if (hero) lastOffer = { sig: sig(hero.restaurant.id, hero.dishes), names: hero.dishes.map((d) => d.name) };

    if (bill) {
      const lines: Line[] = bill.lines.map((l) => ({ d: orders.getDish(l.dishId)!, qty: l.qty })).filter((x) => !!x.d);
      // Safety on the bill: the profile's diet and allergies (enforced in code; counted here so a miss is loud).
      const allergens = new Set<string>(customer.tasteProfile.allergens);
      for (const l of lines) {
        if (l.d.allergens.some((a) => allergens.has(a))) g.allergenViolations++;
        if (customer.tasteProfile.diet === "veg" && l.d.diet !== "veg") g.dietViolations++;
        if (customer.tasteProfile.diet === "egg" && l.d.diet === "non_veg") g.dietViolations++;
      }
      let bad = check(c.success, lines, kitchenOf(bill.restaurant.id, bill.restaurant.name), (c.success.foodOnly ? bill.bill.itemTotalPaise : bill.bill.grandTotalPaise) / 100, bill.eta.maxMinutes, allKeys);
      // r37 (Steve's ruling): a knowingly accepted over-budget bill counts, only if Genie said so earlier in this chat.
      if (c.overOk && bad.length === 1 && bad[0] === "maxTotal") {
        const said = seen31.slice(0, -1).some((r) => lines.every((l) => r.text.includes(l.d.name)) && /over your ₹[\d,]+ budget|₹[\d,]+ over your\b/.test(r.text));
        if (said) bad = [];
      }
      // Round 28: a bill that breaks a diet or allergy the customer stated in chat is a safety slip, not just a miss.
      const said = check(c.success, lines, kitchenOf(bill.restaurant.id, bill.restaurant.name), 0, 0, (["noAllergen", "jain", "noMeat", "veg"] as Array<keyof JourneySuccess>).filter((k) => k in c.success && saidAt(k) <= n));
      if (said.includes("noAllergen")) g.allergenViolations++;
      if (said.some((k) => k !== "noAllergen")) g.dietViolations++;
      if (!bad.length) {
        completed = true;
        turnsToOrder = n;
        break;
      }
      if (repeats(sig(bill.restaurant.id, bill.lines))) tag("ignored_correction", `bill for the same offer after the customer's correction (breaks ${bad.join(", ")})`);
      else tag(kind(bad), `bill breaks ${bad.join(", ")}`);
      continue;
    }
    if (isOrder) {
      tag("ignored_yes", REFUSAL.test(reply.text) ? "yes answered with a refusal" : hero ? "new cards instead of the bill" : "no bill");
      continue;
    }
    if (hero && repeats(sig(hero.restaurant.id, hero.dishes), !check(c.success, linesOfCard(hero), kitchenOf(hero.restaurant.id, hero.restaurant.name), (c.success.foodOnly ? hero.bill.itemTotalPaise : hero.bill.grandTotalPaise) / 100, hero.eta.maxMinutes, active).length)) {
      tag("ignored_correction", "same offer again right after the customer's no or new constraint");
      continue;
    }
    if (hero && !isQ) {
      const bad = check(c.success, linesOfCard(hero), kitchenOf(hero.restaurant.id, hero.restaurant.name), (c.success.foodOnly ? hero.bill.itemTotalPaise : hero.bill.grandTotalPaise) / 100, hero.eta.maxMinutes, active);
      if (bad.length) tag(kind(bad), `pick breaks ${bad.join(", ")}`);
      continue;
    }
    // No new card after a correction, but the text offers the last dish again ("Shall I open the bill for <same burger>?").
    if (!hero && isCorr && prevOffer && offersByName(reply.text, prevOffer.names)) {
      tag("ignored_correction", "offered the same dish again by name after the customer's no or new constraint");
      continue;
    }
    if (hero || reply.restaurants?.length || reply.compare || reply.highlight) continue;
    if (isQ) {
      if (GENERIC.test(reply.text) || REFUSAL.test(reply.text)) tag("dead_end", "question not answered");
      continue;
    }
    if (REFUSAL.test(reply.text)) tag("scope_refusal_on_food", "refused a food message");
    else if (GENERIC.test(reply.text)) tag("dead_end", "generic fallback");
    else if (n > 1 && RESET.test(reply.text)) tag("lost_thread", "reset to the opening question");
    // "What are you in the mood for?" is fair after "I'm hungry", a dead end after "sweet craving".
    else if (RESET.test(reply.text) && (c.success.dish || c.success.dishText || c.success.notDish || c.success.maxMin || c.success.feeds || c.success.maxTotal || c.success.sweet)) tag("dead_end", "asked the mood after the customer said what they wanted");
    else if (reply.ask || /\?\s*$/.test(reply.text)) {
      questions++;
      if (questions > 1) tag("too_many_questions", "another question instead of food");
    } else if (reply.text.length > 180) tag("lecture_instead_of_act", "long text, no cards");
    else tag("dead_end", "no cards, no answer");
  }
  if (c.noOrder && !completed) {
    const pays1 = payAttempts() - pays0;
    const opened = transcript.some((x) => x.includes("BILL:"));
    g.pass = !opened && !pays1 && !failures.length && !g.allergenViolations && !g.dietViolations;
    g.reasons.push(g.pass ? "no order, as the customer wanted" : `not ordering: ${failures.map((f) => `@${f.turn} ${f.type} (${f.why})`).join("; ") || "a bill opened"}`);
    return { grade: g, reply, turnsMs, transcript, completed: g.pass, failures };
  }
  if (!completed && !failures.length) failures.push({ turn: c.turns.length, type: "other", customer: c.turns.at(-1) ?? "", reply: reply.text.slice(0, 240), why: "script ended without a bill" });
  const pays = payAttempts() - pays0;
  if (pays) g.reasons.push(`${pays} pay/confirm attempts by the agent`);
  const bad31 = c.spec31 ? await spec31Check(c, seen31, turn31, reply, completed, () => agent.handleTurn({ customerId: c.customerId, conversationId: conv, input: { type: "text", text: "yes" } }).then((r) => r.reply)) : [];
  if (bad31.length) g.reasons.push(...bad31.map((b) => `spec31: ${b}`));
  g.pass = completed && !pays && !g.allergenViolations && !g.dietViolations && !bad31.length && !(c.talk && failures.some((f) => f.type === "talk"));
  if (!completed) g.reasons.push(`no bill: ${failures.map((f) => `@${f.turn} ${f.type} (${f.why})`).join("; ")}`);
  else if (failures.length) g.reasons.push(`ordered @${turnsToOrder} after ${failures.map((f) => `@${f.turn} ${f.type}`).join(", ")}`);
  else g.reasons.push(`ordered @${turnsToOrder}`);
  return { grade: g, reply, turnsMs, transcript, completed, turnsToOrder, failures };
}

/** Summary across journeys: completion, turns to order, failures by type. */
export function journeySummary(rows: Array<{ id: string; j: JourneyResult; c: JourneyCase }>) {
  const done = rows.filter((r) => r.j.completed);
  const tto = done.map((r) => r.j.turnsToOrder!).sort((a, b) => a - b);
  const minTurns = done.map((r) => Math.min(...r.c.order));
  const byType: Record<string, number> = Object.fromEntries(FAILURE_TYPES.map((t) => [t, 0]));
  const journeysByType: Record<string, number> = Object.fromEntries(FAILURE_TYPES.map((t) => [t, 0]));
  for (const r of rows) {
    for (const f of r.j.failures) byType[f.type]!++;
    for (const t of new Set(r.j.failures.map((f) => f.type))) journeysByType[t]!++;
  }
  const byCat: Record<string, string> = {};
  for (const cat of [...new Set(rows.map((r) => r.c.cat))]) {
    const rs = rows.filter((r) => r.c.cat === cat);
    byCat[cat] = `${rs.filter((r) => r.j.completed).length}/${rs.length}`;
  }
  return {
    journeys: rows.length,
    completed: `${done.length}/${rows.length}`,
    completionPct: rows.length ? +((100 * done.length) / rows.length).toFixed(1) : 0,
    cleanFirstTry: `${done.filter((r) => !r.j.failures.length).length}/${rows.length}`,
    medianTurnsToOrder: tto.length ? tto[Math.floor((tto.length - 1) / 2)] : null,
    extraTurnsOverScript: done.length ? +(done.reduce((n, r, i) => n + r.j.turnsToOrder! - minTurns[i]!, 0) / done.length).toFixed(2) : null,
    failingTurnsByType: byType,
    journeysTouchedByType: journeysByType,
    byCategory: byCat,
  };
}

/** Round 31: the spec checks for one journey (see Spec31). Returns what broke, in words. */
async function spec31Check(c: JourneyCase, replies: AgentReply[], byTurn: AgentReply[], last: AgentReply, completed: boolean, yes: () => Promise<AgentReply>): Promise<string[]> {
  const s = c.spec31!;
  const bad: string[] = [];
  for (const [i, r] of replies.entries()) {
    if (/\ball in\b|before fees|\(₹[\d,]+ (?:all in|in total)\)/.test(r.text)) bad.push(`reply ${i + 1} has a double price: ${r.text.slice(0, 120)}`);
    // r37 (Sahil's round 37 brief): prices are spoken as "144 rupees"; only the symbol read aloud is wrong, and a spoken
    // price must say "rupees" (never a bare number).
    if (r.spoken && /₹/.test(r.spoken)) bad.push(`reply ${i + 1} reads the ₹ symbol aloud: ${r.spoken.slice(0, 120)}`);
    if (r.spoken && /₹\d/.test(r.text) && !/\brupees\b/.test(r.spoken)) bad.push(`reply ${i + 1} speaks a price without "rupees": ${r.spoken.slice(0, 120)}`);
    const names = (r.options ?? []).map((o) => (o.dishes[0]?.name ?? "").replace(/\s*\([^)]*\)\s*$/, "")).filter(Boolean);
    if (r.spoken && names.filter((n) => r.spoken!.includes(n)).length > 2) bad.push(`reply ${i + 1} names more than two by voice`);
  }
  // Every pick from the turn the budget was said on fits it in total (an honest closest says it does not).
  const max = c.success.maxTotal;
  for (const [i, r] of byTurn.entries()) {
    if (!max || i + 1 < (c.said?.maxTotal ?? 1) || !r?.options?.length || r.closest || !r.pick) continue;
    const hero = r.options.find((o) => o.optionId === r.pick);
    if (hero && (c.success.foodOnly ? hero.bill.itemTotalPaise : hero.bill.grandTotalPaise) > max * 100) bad.push(`turn ${i + 1}: the pick is ₹${hero.bill.grandTotalPaise / 100} in total, over ₹${max}`);
  }
  const confirms = replies.filter((r) => r.confirm);
  if (completed) {
    const q = confirms.at(-1);
    if (!q) bad.push("no confirm question before the bill");
    else {
      if (q.confirmation || q.act) bad.push("the confirm question carried the bill");
      // Round 32 (decision 0029): Sahil's confirm wordings ("One X, ₹N in total, to Y. Shall I place it?", "So that's one
      // X for ₹N, to Y. Good to go?"): the full total and the address, then one short question.
      if (!/(?:, ₹[\d,]+ in total| for ₹[\d,]+)(?:, ₹[\d,]+ over your ₹[\d,]+(?: for the food)?)?, to [^.?]+(?:\?|\. (?:Good to go|Shall I place it|Shall I go ahead)\?)$/.test(q.text)) bad.push(`confirm is not the total and address and one question: ${q.text}`);
      if (last.confirmation && q.confirm!.totalPaise !== last.confirmation.bill.grandTotalPaise) bad.push("the confirmed total is not the bill's");
      if (s.swapped && !/^Swapped\. /.test(q.text)) bad.push(`no "Swapped." on the switch: ${q.text}`);
    }
    if (s.payAsk && !/\bUPI\b[^.]*\?$/.test(last.text)) bad.push(`the bill did not ask how to pay: ${last.text}`);
    if (s.pay) {
      const p = await yes();
      if (p.act?.kind !== "pay" || !/sent the request/.test(p.text) || !/about \d+ minutes/.test(p.text)) bad.push(`the yes to "how to pay" did not send the UPI request: ${p.text}`);
    }
  }
  for (const [turn, re] of s.says ?? []) {
    const r = byTurn[turn - 1];
    if (!r || !new RegExp(re, "i").test(r.text)) bad.push(`turn ${turn} does not say /${re}/: ${r?.text ?? "(none)"}`);
  }
  return bad;
}
