// Round 23 (decision 0017 §4): reorder in one line. Owner: Liang.
// "Order that again", "same as last time but for 4", "usual but less spicy", "something like what I had on
// Friday". The base order comes from the customer's own history (or their usual); the quote is always fresh;
// servings come from `serves` (a Serves 2 biryani for 4 is 2 of them, never 4); a spice change swaps a dish for
// the same kitchen's milder or spicier version, said by name, or says plainly there is none.
import type { CartLine, Dish, OptionCard, OrderHistoryEntry } from "@newworld/orders/types";
import { isSafe, rupees, type GuardedTools } from "./guard.ts";
import { parseRequest, replyForRequest } from "./rules.ts";
import { kindOf } from "./kinds.ts";
import { focusOption } from "./thread.ts";
import { SPICE, cap, cardFor, dayMonth, etaWords, isMainCourse, istParts, listWords, norm, remember, screen, spokenOf, type Ctx23, type Turn23 } from "./common23.ts";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

export interface ReorderAsk {
  base: "last" | "usual" | "day" | "that";
  day?: number;
  yesterday?: boolean;
  people?: number;
  spice?: "less" | "more";
  like?: boolean;
  /** Round 24 (0019 #9): the same sentence says to pay ("…, pay by UPI"): no question back when the order already fits. */
  go?: boolean;
}

/** Reads a reorder ask, or undefined. Plain questions about history ("what did I order last time?") are not one. */
export function reorderAsk(raw: string): ReorderAsk | undefined {
  const t = norm(raw);
  if (/^ (?:what|which|when|how many|how much)\b/.test(t) && !/\bagain\b/.test(t)) return undefined;
  const that = /\b(?:order|get|repeat|book|reorder|place)\b(?: me)? (?:that|it|this|the same|same)(?: one| thing| order)? again\b|^ (?:same again|same order again|repeat (?:that|it)|reorder (?:that|it)|that again|again please) $/.test(t);
  const last = /\b(?:same as|like) (?:last time|before|last order|the last one|my last order)\b|\b(?:repeat|reorder) (?:my )?(?:last|previous) order\b|\blast order again\b/.test(t);
  const usual = /\b(?:my |the )?usual\b/.test(t) && !/\b(?:unusual|than usual|as usual|usual spice)\b/.test(t);
  const dm = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/.exec(t);
  const yest = /\byesterday\b/.test(t);
  const hadOn = !!(dm || yest) && /\b(?:had|ate|ordered|order|got|eaten)\b/.test(t);
  if (!that && !last && !usual && !hadOn) return undefined;
  const pm = /\bfor (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve)(?: (?:people|of us|persons|pax))?\b|\b(\d{1,2}) (?:people|of us|persons)\b/.exec(t);
  const people = pm ? (NUM[pm[1] ?? ""] ?? Number(pm[1] ?? pm[2])) : undefined;
  const spice = /\b(?:less spicy|less spice|milder|not (?:so |too )?spicy|kam teekha|kam spicy|less hot)\b/.test(t) ? "less" : /\b(?:spicier|more spicy|extra spicy|more spice|hotter|zyada teekha)\b/.test(t) ? "more" : undefined;
  const like = /\b(?:something|anything) (?:like|similar to)\b|\bsimilar to\b/.test(t);
  // "The usual" with no change stays on the existing usual path; only a change makes it ours.
  // "The usual" or "same as last time" with no change stays on the existing usual card path; a change, a day
  // or "order that again" makes it ours.
  if (!that && !hadOn && !people && !spice) return undefined;
  // "Like last time but lighter, Riya's coming": a new request shaped by the old one (the planner's job), not a repeat.
  if (like && !hadOn) return undefined;
  if (/\bbut\b/.test(t) && !people && !spice) return undefined;
  const base: ReorderAsk["base"] = hadOn ? "day" : that && !last && !usual ? "that" : usual && !last ? "usual" : "last";
  const go = /\bpay\b/.test(t);
  return { base, ...(go ? { go } : {}), ...(dm ? { day: DAYS.indexOf(dm[1]!) } : {}), ...(yest ? { yesterday: true } : {}), ...(people && people >= 1 && people <= 20 ? { people } : {}), ...(spice ? { spice } : {}), ...(like ? { like } : {}) };
}

function history(tools: GuardedTools): OrderHistoryEntry[] {
  return [...tools.customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
}

function dayName(i: number): string {
  return cap(DAYS[i]!);
}

/** The order the words mean, and how to say when it was. */
function baseOrder(ctx: Ctx23, ask: ReorderAsk): { order: { restaurantId: string; lines: CartLine[] }; when: string } | { miss: string } {
  const { tools } = ctx;
  const hist = history(tools);
  if (!hist.length) return { miss: "You haven't ordered with us yet, so there's nothing to repeat. What are you in the mood for?" };
  if (ask.base === "usual") {
    const u = tools.getUsuals()[0];
    if (u) return { order: { restaurantId: u.restaurantId, lines: u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) }, when: "your usual" };
  }
  if (ask.base === "day") {
    const today = istParts(ctx.now).date;
    let hit: OrderHistoryEntry | undefined;
    if (ask.yesterday) {
      const y = istParts(new Date(ctx.now.getTime() - 86_400_000)).date;
      hit = hist.find((o) => istParts(new Date(o.placedAt)).date === y);
    } else hit = hist.find((o) => istParts(new Date(o.placedAt)).day === ask.day && istParts(new Date(o.placedAt)).date !== today);
    if (!hit) {
      const l = hist[0]!;
      return { miss: `I don't see an order from you ${ask.yesterday ? "yesterday" : `on a ${dayName(ask.day!)}`}. Your last one was on ${dayMonth(l.placedAt)}: ${linesWords(tools, l.lines)} from ${tools.restaurantName(l.restaurantId)}. Want that again?` };
    }
    return { order: { restaurantId: hit.restaurantId, lines: hit.lines }, when: ask.yesterday ? "yesterday" : `${dayName(ask.day!)} ${dayMonth(hit.placedAt)}` };
  }
  const l = hist[0]!;
  return { order: { restaurantId: l.restaurantId, lines: l.lines }, when: `your last order (${dayMonth(l.placedAt)})` };
}

function linesWords(tools: GuardedTools, lines: CartLine[]): string {
  return listWords(lines.map((l) => {
    const n = tools.dish(l.dishId)?.name ?? "a dish";
    return l.qty > 1 ? `${l.qty} × ${n}` : n;
  }));
}

/** Servings from `serves`: the order fed max(serves × qty) of its mains; every line scales to feed N. */
function scaleFor(tools: GuardedTools, lines: CartLine[], people: number): { lines: CartLine[]; fed: number } {
  const ds = lines.map((l) => ({ l, d: tools.dish(l.dishId) }));
  const mains = ds.filter((x) => x.d && isMainCourse(x.d));
  const fed = Math.max(1, ...(mains.length ? mains : ds).map((x) => (x.d?.serves ?? 1) * x.l.qty));
  if (fed === people) return { lines, fed };
  return { lines: lines.map((l) => ({ dishId: l.dishId, qty: Math.min(20, Math.max(1, Math.ceil((l.qty * people) / fed))) })), fed };
}

/** Word stems that name a dish ("chicken dum biryani"), for finding its milder or spicier version. */
function stems(name: string): string[] {
  return norm(name.replace(/\([^)]*\)/g, " ")).trim().split(" ").filter((w) => w.length > 2 && !/^(?:the|and|with|for|serves|pcs|mini|half|full|large|regular|spicy|hot|mild|extra|special|classic)$/.test(w));
}

/** The same kitchen's version of a dish one or more steps milder (or spicier), safe for the customer. */
function spiceSwap(tools: GuardedTools, d: Dish, dir: "less" | "more"): Dish | undefined {
  const want = stems(d.name);
  const kind = kindOf(d);
  const menu = tools.kitchenMenu(d.restaurantId).filter((x) => x.id !== d.id && x.available && x.course === d.course && isSafe(x, tools.customer, tools.state) && !tools.avoided(x.id));
  const scored = menu
    .filter((x) => (dir === "less" ? x.spiceLevel < d.spiceLevel : x.spiceLevel > d.spiceLevel))
    .map((x) => {
      const s = stems(x.name);
      return { x, shared: s.filter((w) => want.includes(w)).length, sameKind: !!kind && kindOf(x) === kind };
    })
    // The same dish, milder: same protein word and either the same kind or two name words in common.
    .filter((r) => PROTEIN(r.x.name) === PROTEIN(d.name) && ((r.sameKind && r.shared >= 1) || r.shared >= Math.max(2, want.length - 1)));
  scored.sort((a, b) => b.shared - a.shared || Number(b.sameKind) - Number(a.sameKind) || Math.abs(a.x.serves - d.serves) - Math.abs(b.x.serves - d.serves) || (dir === "less" ? b.x.spiceLevel - a.x.spiceLevel : a.x.spiceLevel - b.x.spiceLevel));
  return scored[0]?.x;
}

function PROTEIN(name: string): string {
  return /\b(chicken|mutton|lamb|goat|fish|prawns?|egg|paneer|soya|mushroom|veg|aloo|keema)\b/i.exec(name)?.[1]?.toLowerCase().replace(/s$/, "") ?? "";
}

function mergeLines(lines: CartLine[]): CartLine[] {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.dishId, Math.min(20, (m.get(l.dishId) ?? 0) + l.qty));
  return [...m].map(([dishId, qty]) => ({ dishId, qty }));
}

export function reorderReply(ctx: Ctx23, ask: ReorderAsk, hadReorderCard: boolean): Turn23 {
  const { tools } = ctx;
  let base: ReturnType<typeof baseOrder>;
  const scr = screen(tools);
  if (ask.base === "that" && hadReorderCard && scr[0]) {
    // "Order that again" right after a past-order answer: that card's order (re-quoted now).
    // Round 23 review: only when that card IS a past order. When the past order could not be quoted (kitchen
    // closed), the answer shows no card and an older card stays on screen: "order that again" opened the bill
    // for that older card and called it "that order".
    const q0 = tools.state.quotes.get(tools.state.options.get(scr[0].optionId)?.quoteId ?? "");
    const q = q0 && history(tools).some((o) => o.restaurantId === q0.restaurantId && q0.lines.every((l) => o.lines.some((x) => x.dishId === l.dishId))) ? q0 : undefined;
    base = q ? { order: { restaurantId: q.restaurantId, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) }, when: "that order" } : baseOrder(ctx, { ...ask, base: "last" });
  } else base = baseOrder(ctx, ask.base === "that" ? { ...ask, base: "last" } : ask);
  if ("miss" in base) return { reply: { text: base.miss, suggestions: /Want that again/.test(base.miss) ? ["Order my last order again", "Something new"] : ["Something light", "Surprise me"] } };
  let lines = base.order.lines;
  const rid = base.order.restaurantId;
  const R = tools.restaurantName(rid);
  const notes: string[] = [];

  // "Something like what I had on Friday": that order again, and two like it from other kitchens.
  if (ask.like) {
    const card = cardFor(tools, rid, lines, `Same again: ${linesWords(tools, lines)}`);
    const main = lines.map((l) => tools.dish(l.dishId)).find((d): d is Dish => !!d && isMainCourse(d)) ?? tools.dish(lines[0]!.dishId);
    const kind = main ? kindOf(main) : undefined;
    const word = (kind && !/other/.test(kind) ? kind.replace(/_/g, " ") : main ? stems(main.name).slice(-1)[0] : undefined) ?? "";
    let similar: OptionCard[] = [];
    if (word) {
      const p = parseRequest(word, tools.customer.tasteProfile.spiceLevel);
      const r = replyForRequest(ctx, { ...p, kind: "order", excludeDishIds: [...new Set([...(p.excludeDishIds ?? []), ...lines.map((l) => l.dishId)])] });
      similar = (r.options ?? []).filter((o) => !o.dishes.some((x) => lines.some((l) => l.dishId === x.dishId)) && o.restaurant.id !== rid).slice(0, card ? 2 : 3);
      for (const o of r.options ?? []) if (!similar.includes(o)) tools.state.options.delete(o.optionId);
    }
    const cards = [...(card ? [card] : []), ...similar];
    const lead = `On ${base.when} you had ${linesWords(tools, lines)} from ${R}.`;
    if (!cards.length) return { reply: { text: `${lead} I can't find it or anything like it open right now.`, suggestions: ["Something new", "Surprise me"] } };
    tools.state.lastOptionIds = cards.map((c) => c.optionId);
    const tail = card ? ` Same again is ${rupees(card.bill.grandTotalPaise)} all in today${similar.length ? `, or ${similar.length === 1 ? "one like it" : `${similar.length} like it`} from other kitchens` : ""}.` : ` It isn't available now; here ${similar.length === 1 ? "is one" : "are some"} like it.`;
    return { reply: { text: `${lead}${tail}`, spoken: spokenOf(`On ${base.when} you had ${linesWords(tools, lines).replace(/ × /g, " ")}. Same again, or one like it?`), options: cards, pick: cards[0]!.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), suggestions: ["Same again", "Show more like it"] }, own: true };
  }

  if (ask.people) {
    const s = scaleFor(tools, lines, ask.people);
    if (s.fed >= ask.people && !ask.spice && !(ask.go && s.fed === ask.people)) {
      const big = lines.map((l) => tools.dish(l.dishId)).filter((d): d is Dish => !!d && isMainCourse(d) && d.serves > 1);
      return { reply: { text: `${cap(base.when)} already feeds ${s.fed}${big.length ? `: the ${big[0]!.name.replace(/\s*\(serves \d+\)/i, "")} serves ${big[0]!.serves}` : ""}. Want it as it is, or for ${s.fed * 2}?`, suggestions: [ask.base === "usual" ? "The usual" : "Same as last time", `${ask.base === "usual" ? "Usual" : "Same as last time but"} for ${Math.min(20, s.fed * 2)}`] } };
    }
    lines = s.lines;
    const big = lines.map((l) => ({ l, d: tools.dish(l.dishId) })).filter((x) => x.d && isMainCourse(x.d) && x.d.serves > 1);
    notes.push(`For ${ask.people}${big.length ? ` (${listWords(big.map((x) => `each ${x.d!.name.replace(/\s*\(serves \d+\)/i, "")} serves ${x.d!.serves}`))})` : ""}:`);
  }
  if (ask.spice) {
    const out: CartLine[] = [];
    let changed = false;
    const levels = lines.map((l) => tools.dish(l.dishId)).filter((d): d is Dish => !!d && isMainCourse(d)).map((d) => d.spiceLevel);
    const edge = ask.spice === "less" ? Math.max(...levels) : Math.min(...levels);
    for (const l of lines) {
      const d = tools.dish(l.dishId);
      if (!d || !isMainCourse(d) || d.spiceLevel !== edge || (ask.spice === "less" ? d.spiceLevel === 0 : d.spiceLevel >= 4)) {
        out.push(l);
        continue;
      }
      const alt = spiceSwap(tools, d, ask.spice);
      if (alt) {
        changed = true;
        notes.push(`Swapped the ${d.name} (${SPICE[d.spiceLevel]}) for their ${alt.name} (${SPICE[alt.spiceLevel]}, ${alt.spiceLevel} of 4).`);
        out.push({ dishId: alt.id, qty: l.qty });
      } else out.push(l);
    }
    if (!changed) {
      const hot = lines.map((l) => tools.dish(l.dishId)).filter((d): d is Dish => !!d && isMainCourse(d) && d.spiceLevel === edge);
      const what = hot.length ? listWords(hot.map((d) => `${d.name} (${SPICE[d.spiceLevel]}, ${d.spiceLevel} of 4)`)) : "it";
      const w = ask.spice === "less" ? "milder" : "spicier";
      return { reply: { text: `${R} has no ${w} version of ${what}, so I haven't changed it. Want something ${w} from another kitchen, or the same as before?`, suggestions: [`Something ${w}`, "Same as before"] } };
    }
    lines = out;
  }
  lines = mergeLines(lines);
  const what = linesWords(tools, lines);
  const card = cardFor(tools, rid, lines, `${ask.people ? `For ${ask.people}: ` : "Again: "}${what}`);
  if (!card) {
    // Say the real reason when we know it: a closed kitchen is not a sold-out dish or a diet problem.
    type Q = Parameters<GuardedTools["restaurantCards"]>[0];
    const known = tools.restaurantCards({ name: R, openNow: false } as Q)?.some((c) => c.restaurantId === rid);
    const open = tools.restaurantCards({ name: R, openNow: true } as Q)?.some((c) => c.restaurantId === rid);
    const why = known && open === false ? `${R} is closed right now` : `something from ${base.when} at ${R} is sold out or no longer fits your diet or allergies`;
    return { reply: { text: `I can't reorder that right now: ${why}. Want something like it?`, suggestions: ["Something like it", "Something new"] } };
  }
  remember(tools, [card]);
  const people = notes.length && /^For \d+/.test(notes[notes.length - 1]!) ? `${notes.pop()} ` : "";
  // A changed order (more people, a spice swap, a day) is shown as a card first, so the change can be seen.
  if (ask.base !== "that") {
    tools.state.lastOptionIds = [card.optionId];
    const t = `${notes.length ? `${notes.join(" ")} ` : ""}${people}${people ? "same" : "Same"} as ${base.when}: ${what} from ${R}, ${rupees(card.bill.grandTotalPaise)} all in at today's prices, ${etaWords(card)}. Tap to order, or say "order it".`;
    return { reply: { text: t, spoken: spokenOf(`${what.replace(/ × /g, " ")} from ${R}, ${rupees(card.bill.grandTotalPaise)}. Tap it to order.`), options: [card], pick: card.optionId, runnerUps: [], suggestions: ["Order it", "Something else"] }, own: true };
  }
  const r = ctx.choose(card.optionId);
  if (!r.confirmation) return { reply: r };
  focusOption(tools, card.optionId, "pick");
  // The web adds the total from the bill (Guillermo, round 19): the line names what and where, at today's prices.
  const text = `${notes.length ? `${notes.join(" ")} ` : ""}Opening the bill: same as ${base.when}, ${what} from ${R}, at today's prices. Tap Pay with UPI, or say "pay". You type the PIN.`;
  return { reply: { ...r, text, spoken: spokenOf(`${what.replace(/ × /g, " ")} from ${R}. Say pay when ready.`), act: { kind: "order", optionId: card.optionId } } };
}
