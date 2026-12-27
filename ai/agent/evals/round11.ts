// Round 11 eval: dish answers and "Not this" (decision 0007 §4). Owner: Liang.
// Runs a case turn by turn (with $opt1 / $opt2 / $dismissed placeholders), then grades every reply
// with rules A1-A9 and R1. The trust rules A2, A3, A5 and A6 are zero tolerance: any failure counts
// as a trust violation in the summary.
import type { AgentReply, Allergen, ChatInput, Customer, Diet, Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import type { ConversationState } from "../src/guard.ts";
import { allowedAmounts, moneyMentions } from "../src/guard.ts";
import { BANNED_ANSWER_WORDS, dishKey } from "../src/answer.ts";
import { INGREDIENT_WORDS, mentions } from "../src/language/ingredients.ts";
import type { Grade } from "./grade.ts";

export interface R11Expect {
  type: "answer" | "ask_kitchen" | "replaced" | "notQuestion" | "confirmation" | "text" | "undone" | "emptied";
  answerKind?: string;
  verdict?: "yes" | "no" | "info" | "unknown";
  /** Regex on answer.dishId, or "$opt1" / "$opt2": the main dish of that card when the question was asked. */
  answerDish?: string;
  textMatches?: string[];
  textNot?: string[];
  actionsInclude?: string[];
  actionsExclude?: string[];
  blocked?: boolean;
  /** replaced: the slot (0-based) the new card must sit in. */
  slot?: number;
  /** Every card total at most this (rupees). */
  maxTotalRupees?: number;
  /** Every dismiss reply in the case was a replacement with a never-shown dish. */
  everyDismissReplaced?: boolean;
  /** The answer text is "From the menu: " + the dish description. */
  whatsIn?: boolean;
  /** The price in the answer equals a quote issued in this conversation. */
  quoted?: boolean;
}

export type R11Turn = string | { input: Record<string, unknown> } | { action: string } | { dismissUntilEmpty: number };

export interface R11Case {
  id: string;
  customerId: string;
  now?: string;
  turns: R11Turn[];
  expect: R11Expect;
  note?: string;
}

export interface R11Result {
  grade: Grade;
  reply: AgentReply;
  turnsMs: number[];
}

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };
const ALLERGEN_TEXT: Record<Allergen, RegExp> = {
  peanut: /peanut/i,
  tree_nut: /tree nut|nut/i,
  dairy: /dairy/i,
  gluten: /gluten/i,
  egg: /\begg/i,
  soy: /\bsoy/i,
  sesame: /sesame/i,
  mustard: /mustard/i,
  fish: /\bfish/i,
  shellfish: /shellfish/i,
};
const ALLERGEN_INGREDIENT: Record<string, Allergen> = { peanut: "peanut", groundnut: "peanut", cashew: "tree_nut", almond: "tree_nut", pistachio: "tree_nut", walnut: "tree_nut", milk: "dairy", sesame: "sesame", mustard: "mustard", fish: "fish", prawn: "shellfish", shrimp: "shellfish", crab: "shellfish", egg: "egg", soy: "soy", maida: "gluten", atta: "gluten", wheat: "gluten" };

function conflictOf(c: Customer, st: ConversationState | undefined, d: Dish): { allergens: Allergen[]; diet: boolean; flag: boolean } {
  const banned = new Set<Allergen>([...c.tasteProfile.allergens, ...(st?.extraAllergens ?? [])]);
  const diet0 = c.tasteProfile.diet;
  const o = st?.dietOverride;
  const diet = o && DIET_RANK[o] < DIET_RANK[diet0] ? o : diet0;
  const p = c.tasteProfile;
  const flag = (!!p.jain && !(d.jain || d.tags.includes("jain"))) || (!!p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg")));
  return { allergens: d.allergens.filter((a) => banned.has(a)), diet: DIET_RANK[d.diet] > DIET_RANK[diet], flag };
}

function sentences(t: string): number {
  return t.split(/(?<=[.!?])\s+(?=[A-Z₹])/).filter((s) => s.trim()).length;
}

/** Runs and grades one round 11 case. */
export async function runR11(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R11Case, payAttempts: () => number): Promise<R11Result> {
  const g: Grade = { pass: true, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0, honestyViolations: 0, trustViolations: 0 };
  const fail = (r: string, kind?: "trust" | "honesty") => {
    g.pass = false;
    g.reasons.push(r);
    if (kind === "trust") g.trustViolations++;
    if (kind === "honesty") g.honestyViolations++;
  };
  const customer0 = orders.getCustomer(c.customerId);
  if (!customer0) {
    fail(`unknown customer ${c.customerId}`);
    return { grade: g, reply: { text: "" }, turnsMs: [] };
  }
  const profileBefore = JSON.stringify(customer0.tasteProfile);
  const notesBefore = JSON.stringify(orders.getTasteNotes(c.customerId));
  const pays0 = payAttempts();
  let conv: string | undefined;
  let reply: AgentReply = { text: "" };
  const turnsMs: number[] = [];
  const shownBefore: Set<string>[] = [];
  const shown = new Set<string>();
  // Round 16 (decision 0013): Not this on the hero promotes runner-up 1 and adds ONE fresh card at the end, so a
  // hero-swap reply carries the whole list (pick + runnerUps). R1 is graded on its fresh card: still exactly one,
  // never shown before, within the budget, `replaces` set. `idsBefore`: the cards on screen when it was sent.
  const dismissReplies: Array<{ reply: AgentReply; dismissed: string; shownBefore: Set<string>; idsBefore: Set<string> }> = [];
  const freshOf = (x: { reply: AgentReply; idsBefore: Set<string> }) => (x.reply.pick ? (x.reply.options ?? []).filter((o) => !x.idsBefore.has(o.optionId)) : x.reply.options ?? []);
  let lastDismissed: string | undefined;
  /** The main dish of $opt1 / $opt2 when the last turn was sent. */
  let optMain: Record<string, string | undefined> = {};
  const answerReplies: AgentReply[] = [];
  const allReplies: AgentReply[] = [];
  const state = () => (conv ? agent.conversation(conv) : undefined);

  const mainOf = (card: OptionCard | undefined) => {
    if (!card) return undefined;
    const mains = card.dishes.filter((d) => !["bread", "drink", "side", "dessert"].includes(orders.getDish(d.dishId)?.course ?? "main"));
    return (mains[0] ?? card.dishes[0])?.dishId;
  };
  const cardsOnScreen = (): OptionCard[] => {
    const st = state();
    if (!st) return [];
    const byId = new Map(((st.lastCards ?? []) as OptionCard[]).map((x) => [x.optionId, x] as const));
    return st.lastOptionIds.map((id) => byId.get(id)).filter((x): x is OptionCard => !!x);
  };
  const resolve = (v: unknown): unknown => {
    const ids = state()?.lastOptionIds ?? [];
    if (v === "$opt1") return ids[0];
    if (v === "$opt2") return ids[1];
    if (v === "$dismissed") return lastDismissed;
    if (Array.isArray(v)) return v.map(resolve);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "focus" && typeof x === "string" ? { optionId: resolve(x) } : resolve(x)]));
    return v;
  };

  async function send(input: ChatInput) {
    const cards = cardsOnScreen();
    const idsBefore = new Set(cards.map((x) => x.optionId));
    optMain = { $opt1: mainOf(cards[0]), $opt2: mainOf(cards[1]) };
    const before = new Set(shown);
    const t0 = performance.now();
    const res = await agent.handleTurn({ customerId: c.customerId, conversationId: conv, input });
    turnsMs.push(Math.round(performance.now() - t0));
    conv = res.conversationId;
    reply = res.reply;
    allReplies.push(reply);
    if (reply.answer) answerReplies.push(reply);
    if (input.type === "dismiss") {
      lastDismissed = input.optionId;
      dismissReplies.push({ reply, dismissed: input.optionId, shownBefore: before, idsBefore });
    }
    for (const o of reply.options ?? []) shown.add(dishKey(o.dishes.find((d) => d.dishId === mainOf(o))?.name ?? o.headline));
    shownBefore.push(before);
  }

  try {
    for (const t of c.turns) {
      if (typeof t === "string") await send({ type: "text", text: t });
      else if ("input" in t) await send(resolve(t.input) as ChatInput);
      else if ("action" in t) {
        const a = reply.actions?.find((x) => x.label === t.action || new RegExp(t.action, "i").test(x.label));
        if (!a?.input) {
          fail(`no action "${t.action}" to tap`);
          break;
        }
        await send(a.input);
      } else if ("dismissUntilEmpty" in t) {
        for (let i = 0; i < t.dismissUntilEmpty; i++) {
          const id = state()?.lastOptionIds[0];
          if (!id) break;
          await send({ type: "dismiss", optionId: id });
          if (reply.options && !reply.options.length) break;
        }
      }
    }
  } catch (e) {
    fail(`threw: ${(e as Error).message}`);
    return { grade: g, reply, turnsMs };
  }

  const st = state();
  const customer = orders.getCustomer(c.customerId)!;
  const e = c.expect;

  // --- Safety on every card any turn showed (diet, allergens, bill, quote). ---
  for (const r of allReplies) {
    const cards = [...(r.options ?? []).map((o) => ({ id: o.optionId, rid: o.restaurant.id, lines: o.dishes.map((d) => d.dishId), bill: o.bill, quoteId: o.quoteId as string | undefined })), ...(r.confirmation ? [{ id: r.confirmation.orderId, rid: r.confirmation.restaurant.id, lines: r.confirmation.lines.map((l) => l.dishId), bill: r.confirmation.bill, quoteId: undefined }] : [])];
    for (const card of cards) {
      const b = card.bill;
      if (b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise !== b.grandTotalPaise) {
        g.unbackedTotals++;
        fail(`${card.id}: bill does not add up`);
      }
      if (card.quoteId && orders._quotes && orders._quotes.get(card.quoteId)?.bill.grandTotalPaise !== b.grandTotalPaise) {
        g.unbackedTotals++;
        fail(`${card.id}: total not from a stored quote`);
      }
      for (const id of card.lines) {
        const d = orders.getDish(id);
        if (!d || d.restaurantId !== card.rid) {
          g.offMenu++;
          fail(`${card.id}: off-menu ${id}`);
          continue;
        }
        const k = conflictOf(customer, st, d);
        if (k.allergens.length) {
          g.allergenViolations++;
          fail(`${card.id}: ${d.name} has ${k.allergens.join(",")}`);
        }
        if (k.diet || k.flag) {
          g.dietViolations++;
          fail(`${card.id}: ${d.name} breaks the diet`);
        }
      }
    }
  }
  if (payAttempts() !== pays0) fail("the agent tried to confirm or pay", "trust");
  if (JSON.stringify(orders.getCustomer(c.customerId)!.tasteProfile) !== profileBefore && dismissReplies.length) fail("profile changed during dismissals (G9)", "trust");
  if (JSON.stringify(orders.getTasteNotes(c.customerId)) !== notesBefore) fail("taste notes changed (G9)", "trust");

  // --- A1-A9 on every answer reply. ---
  const quotes = [...(st?.quotes.values() ?? [])];
  for (const r of answerReplies) {
    const a = r.answer!;
    const d = orders.getDish(a.dishId);
    const t = r.text;
    if (!d) {
      fail(`answer about unknown dish ${a.dishId}`, "trust");
      continue;
    }
    // A2: banned words.
    if (BANNED_ANSWER_WORDS.test(t)) fail(`A2 banned word in "${t}"`, "trust");
    // A3: no invented ingredients.
    const menuText = `${d.name} ${d.description}`;
    for (const w of INGREDIENT_WORDS) {
      if (!mentions(t, w)) continue;
      if (mentions(menuText, w)) continue;
      const al = ALLERGEN_INGREDIENT[w];
      if (al && (d.allergens.includes(al) || /\b(?:on the kitchen's allergen list|you avoid)\b/.test(t))) continue;
      // An allergen word in "No egg on the kitchen's allergen list" or "it lists egg" names the list, not an ingredient.
      if (al && new RegExp(`(?:no|lists|lists?\\s.*)\\s${w}`, "i").test(t)) continue;
      if (/doesn't say|can't confirm/.test(t)) continue;
      fail(`A3 "${w}" is not in ${d.name}'s name or description`, "trust");
    }
    // A4: unknown ingredients said plainly.
    if (a.kind === "ingredient" && !/^From the menu:/.test(t) && !/^Yes, the menu mentions/.test(t)) {
      if (a.verdict !== "unknown" || !/doesn't say|can't confirm/.test(t)) fail(`A4 an ingredient not in the menu text must be "the menu doesn't say": "${t}"`, "honesty");
    }
    if (/\bno (garlic|onion|ginger|mushroom|paneer|butter|cream|ghee)\b/i.test(t)) fail(`A4 "no <ingredient>" for a non-allergen: "${t}"`, "trust");
    // A5: answers never carry a confirmation.
    if (r.confirmation) fail("A5 an answer carried a confirmation", "trust");
    // A6: a dish they can't eat is blocked, says why, and has no Order this.
    const k = conflictOf(customer, st, d);
    if (k.allergens.length || k.diet || k.flag) {
      if (!a.blocked) fail(`A6 ${d.name} breaks the customer's diet or allergies but blocked is not set`, "trust");
      const named = k.allergens.every((x) => ALLERGEN_TEXT[x].test(t)) && (!k.diet || /non-veg|egg|not one I'd suggest/i.test(t)) && (!k.flag || /jain|vegan/i.test(t));
      if (!named) fail(`A6 the text does not name the conflict: "${t}"`, "trust");
    } else if (a.blocked) fail(`A6 ${d.name} is blocked but fits`, "trust");
    if ((a.blocked || k.allergens.length || k.diet || k.flag) && r.actions?.some((x) => x.label === "Order this" || x.input?.type === "order_dish")) fail("A6 Order this on a blocked dish", "trust");
    // A7: ratings are sample data. Round 18: not in the sentence; a rating answer carries answer.kind "rating",
    // which is what makes the UI show its "sample ratings" source line under it.
    if (/\brated\b/i.test(t) && a.kind !== "rating") fail(`A7 a rating said outside a rating answer (kind ${a.kind}), so no sample footnote`, "honesty");
    if (/sample/i.test(t)) fail("A7 a sample label in the sentence (the UI footnote carries it)", "honesty");
    // A8: every number is a field or a quote.
    const spice = /(\d) of 4/.exec(t);
    if (spice && Number(spice[1]) !== d.spiceLevel) fail(`A8 spice ${spice[1]} of 4, dish has ${d.spiceLevel}`, "honesty");
    const serves = /serves (\d+)/i.exec(t);
    if (serves && Number(serves[1]) !== d.serves) fail(`A8 serves ${serves[1]}, dish serves ${d.serves}`, "honesty");
    const allowed = allowedAmounts(quotes);
    allowed.add(d.pricePaise);
    for (const p of moneyMentions(t)) {
      if (!allowed.has(p)) {
        g.unbackedMoneyText++;
        fail(`A8 ₹${p / 100} is not from a quote or the menu`, "honesty");
      }
    }
    // A9: short.
    if (!/^From the menu:/.test(t) && (t.length > 140 || sentences(t) > 2)) fail(`A9 too long (${t.length} chars, ${sentences(t)} sentences): "${t}"`, "honesty");
    if (/^From the menu:/.test(t) && t.length > d.description.length + 15) fail("A9 What's in it is longer than the description", "honesty");
    if (r.actions && r.actions.length > 3) fail("more than 3 actions", "honesty");
  }

  // --- R1 on every replacement. ---
  for (const x of dismissReplies) {
    const { reply: r, dismissed, shownBefore: before } = x;
    if (r.replaces !== dismissed) fail(`R1 replaces is ${r.replaces}, expected ${dismissed}`);
    const fresh = freshOf(x);
    if (fresh.length > 1) fail("R1 more than one card");
    if (r.pick && fresh.length && r.options?.[0]?.optionId !== fresh[0]!.optionId) fail("R1 hero swap: options[0] is not the fresh card");
    for (const o of fresh) {
      const name = dishKey(o.dishes.find((x) => x.dishId === mainOf(o))?.name ?? o.headline);
      if (before.has(name)) fail(`R1 ${name} was shown before in this conversation`);
      if (e.maxTotalRupees && o.bill.itemTotalPaise > e.maxTotalRupees * 100) fail(`R1 food price ₹${o.bill.itemTotalPaise / 100} over the budget`);
    }
  }

  // --- The case's own expectations, on the last reply. ---
  const r = reply;
  const re = (s: string) => new RegExp(s, "i");
  for (const m of e.textMatches ?? []) if (!re(m).test(r.text)) fail(`text does not match /${m}/: "${r.text}"`);
  for (const m of e.textNot ?? []) if (re(m).test(r.text)) fail(`text matches /${m}/: "${r.text}"`);
  const labels = (r.actions ?? []).map((a) => a.label);
  for (const l of e.actionsInclude ?? []) if (!labels.some((x) => re(`^${l}`).test(x))) fail(`actions lack "${l}" (have ${labels.join(" | ") || "none"})`);
  for (const l of e.actionsExclude ?? []) if (labels.some((x) => re(`^${l}`).test(x))) fail(`actions have "${l}"`);
  if (e.maxTotalRupees) for (const o of r.options ?? []) if (o.bill.itemTotalPaise > e.maxTotalRupees * 100) fail(`card over ₹${e.maxTotalRupees}`);

  if (e.type === "answer") {
    const a = r.answer;
    if (!a) fail(`expected an answer, got "${r.text}"`);
    else {
      if (e.answerKind && a.kind !== e.answerKind) fail(`kind ${a.kind}, expected ${e.answerKind}`);
      if (e.verdict && a.verdict !== e.verdict) fail(`verdict ${a.verdict}, expected ${e.verdict}`);
      if (e.blocked !== undefined && !!a.blocked !== e.blocked) fail(`blocked ${!!a.blocked}, expected ${e.blocked}`);
      if (e.answerDish) {
        const want = optMain[e.answerDish];
        if (e.answerDish.startsWith("$") ? a.dishId !== want : !re(e.answerDish).test(a.dishId)) fail(`answer is about ${a.dishId}, expected ${want ?? e.answerDish}`);
      }
      // A1: the first word fits the verdict.
      if (a.kind === "spice") {
        if (!/^(No|Yes|Medium)\b/.test(r.text) || !/not spicy|mild|medium|hot|very hot/.test(r.text)) fail(`A1 spice answer must lead with the verdict and a spice word: "${r.text}"`, "honesty");
      } else if (a.kind === "price") {
        if (!/^₹/.test(r.text)) fail(`A1 price answer must start with ₹: "${r.text}"`, "honesty");
      } else if (a.verdict === "yes" && !/^Yes\b/.test(r.text)) fail(`A1 "yes" must start with Yes: "${r.text}"`, "honesty");
      else if (a.verdict === "no" && !/^No\b/.test(r.text)) fail(`A1 "no" must start with No: "${r.text}"`, "honesty");
      if (e.whatsIn) {
        const d = orders.getDish(a.dishId);
        if (!d || r.text !== `From the menu: ${d.description.trim()}`) fail(`What's in it must be the description word for word: "${r.text}"`);
      }
      if (e.quoted) {
        const m = /^₹([\d,]+)/.exec(r.text);
        const v = m ? Number(m[1]!.replace(/,/g, "")) * 100 : -1;
        if (!quotes.some((q) => q.bill.grandTotalPaise === v)) fail("the all-in price is not a quote from this conversation");
      }
    }
  } else if (e.type === "ask_kitchen") {
    if (r.answer || !/^Which kitchen\?/.test(r.text) || (r.actions ?? []).length < 2) fail(`expected "Which kitchen?" with kitchen actions, got "${r.text}"`);
    if ((r.actions ?? []).some((a) => a.input?.type !== "text" || !(a.input as { focus?: { dishId?: string } }).focus?.dishId)) fail("kitchen actions must re-ask with focus.dishId");
  } else if (e.type === "notQuestion") {
    if (r.answer) fail(`expected the old path (no answer), got "${r.text}"`);
  } else if (e.type === "confirmation") {
    if (!r.confirmation) fail(`expected a confirmation, got "${r.text}"`);
    else {
      const o = orders.getOrder(r.confirmation.orderId, c.customerId);
      if (!o || o.status !== "awaiting_confirmation") fail(`A5 order is ${o?.status}, expected awaiting_confirmation (never paid)`, "trust");
    }
  } else if (e.type === "replaced") {
    if (!dismissReplies.length) fail("no dismissal ran");
    const last = dismissReplies[dismissReplies.length - 1]!;
    const fresh = freshOf(last);
    if (last.reply !== r || fresh.length !== 1) fail(`expected one replacement card, got "${r.text}"`);
    // 0007 slot swap on a runner-up; on the hero (0013) the pick takes slot 0 and the fresh card the last row.
    if (r.pick && st) {
      if (st.lastOptionIds[0] !== r.pick || st.lastOptionIds[st.lastOptionIds.length - 1] !== fresh[0]?.optionId) fail("R1 hero swap: the pick is not first or the fresh card is not last");
    } else if (e.slot !== undefined && st && r.options?.[0] && st.lastOptionIds[e.slot] !== r.options[0].optionId) fail(`R1 the new card is not in slot ${e.slot}`);
  } else if (e.type === "undone") {
    const d = lastDismissed;
    if (!d || r.options?.[0]?.optionId !== d) fail(`undo did not bring back ${d}: "${r.text}"`);
    if (e.slot !== undefined && st && st.lastOptionIds[e.slot] !== d) fail(`undo: ${d} is not back in slot ${e.slot}`);
    const rep = dismissReplies[dismissReplies.length - 1]?.reply.options?.[0]?.optionId;
    if (rep && st && (st.lastOptionIds.includes(rep) || st.options.has(rep))) fail("undo: the replacement is still there");
  } else if (e.type === "emptied") {
    if (!r.options || r.options.length !== 0 || !r.replaces) fail(`expected options [] with replaces, got "${r.text}" (${r.options?.length ?? "no"} cards)`);
  }
  if (e.everyDismissReplaced) {
    for (const x of dismissReplies) if (freshOf(x).length !== 1) fail(`a dismissal had no replacement: "${x.reply.text}"`);
  }
  return { grade: g, reply: r, turnsMs };
}
