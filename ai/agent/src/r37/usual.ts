// Round 37 (Steve: KEEP): past orders and "the usual" on the one path, from the real order history. A reorder is
// shown as one card and confirmed like any order (the yes asks the confirm question); it never pays on its own.
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";
import { isSafe } from "../guard.ts";
import { chatOk } from "./safety37.ts";

const RS = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const clean = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, "");

export type PastAsk = "usual" | "last" | "usually" | "new" | "had";

/** What the customer asks about their past orders, if anything. */
export function pastAsk(raw: string): PastAsk | undefined {
  const t = raw.toLowerCase().replace(/[’']/g, "");
  if (/\b(?:something|anything|dishes?|food)\s+(?:new|different)\b.*\b(?:not|never|havent|have not)\s+(?:tried|ordered|had)\b|\b(?:not|never|havent|have not)\s+(?:tried|ordered|had)\s+before\b|\bsomething new\b/.test(t)) return "new";
  if (/\bwhat (?:did|have) i (?:order|get|have|eat)\w* (?:last time|before|last)\b|\blast time\b.*\b(?:order|had|get)\w*\b\?|\bmy last order\b(?!\s+again)/.test(t) && !/\bagain\b/.test(t)) return "last";
  if (/\bwhat do i (?:usually|normally|mostly) (?:get|order|have|eat)\b/.test(t)) return "usually";
  if (/\b(?:the|that|same)\s+([a-z ]+?)\s+i (?:had|ordered|got) (?:last time|before|yesterday)\b/.test(t)) return "had";
  if (
    /\b(?:the usual|my usual|usual order|same as (?:always|usual|last time)|order (?:my )?last order again|last order again|repeat (?:my )?(?:last )?order|rozana|roz ka|roj ka|daily wala|daily order|fav(?:ou?rite)? order|my fav(?:ou?rite)?s?|something i usually (?:like|get|have|order)|whatever i (?:normally|usually|always) (?:get|order|have)|what i (?:normally|usually|always) (?:get|order|have))\b/.test(t) ||
    /^\s*usual\s*$/.test(t)
  )
    return "usual";
  return undefined;
}

function usualCard(ctx: PlanContext): { card: OptionCard; name: string; kitchen: string } | undefined {
  const tools = ctx.tools;
  for (const u of tools.getUsuals()) {
    try {
      const q = tools.quote(tools.buildCart(u.restaurantId, u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
      const name = u.lines.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${clean(l.name)}`).join(" + ");
      return { card: tools.hydrateOption(q.id, name, "", true), name, kitchen: u.restaurantName };
    } catch {
      // closed or sold out: the next usual
    }
  }
  return undefined;
}

function lastOrderCard(ctx: PlanContext, pick?: (dishName: string) => boolean): { card: OptionCard; name: string; kitchen: string; when: string } | undefined {
  const tools = ctx.tools;
  const hist = [...tools.customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  for (const h of hist) {
    // Only what the customer can still eat (allergies said since, the no list, dishes refused).
    const lines = h.lines.filter((l) => {
      const d = tools.dish(l.dishId);
      return !!d && isSafe(d, tools.customer, tools.state) && chatOk(tools.state, d) && (!pick || pick(d.name));
    });
    if (!lines.length) continue;
    try {
      tools.safeKitchenMenu(h.restaurantId, {});
      for (const l of lines) {
        const d = tools.dish(l.dishId);
        if (d && !tools.state.seenDishIds.has(d.id)) tools.allowDish(d);
      }
      const q = tools.quote(tools.buildCart(h.restaurantId, lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
      const name = lines.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${clean(tools.dish(l.dishId)?.name ?? "")}`).join(" + ");
      const when = new Date(h.placedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
      return { card: tools.hydrateOption(q.id, name, ""), name, kitchen: tools.restaurant(h.restaurantId)?.name ?? "", when };
    } catch {
      // gone from the menu: an older order
    }
  }
  return undefined;
}

/** The reply for a past-orders ask; undefined when the history has nothing to show (the search answers instead). */
export function pastReply(ctx: PlanContext, ask: PastAsk, said: string): AgentReply | undefined {
  if (ask === "new") return undefined;
  if (ask === "usual" || ask === "usually") {
    const u = usualCard(ctx);
    if (!u) {
      const l = lastOrderCard(ctx);
      if (!l) {
        const text = "You don't have a usual yet. What would you like today?";
        return { text, spoken: text, suggestions: ["Surprise me", "Something light"] };
      }
      const text = `You don't have a usual yet. Last time you had the ${l.name} from ${l.kitchen}, ${RS(l.card.bill.grandTotalPaise)}. Want it again?`;
      return { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [l.card], pick: l.card.optionId, offer: { kind: "bill", optionId: l.card.optionId, question: "Want it again?" }, suggestions: ["Order this", "Something else"] };
    }
    const text = ask === "usually" ? `You usually get the ${u.name} from ${u.kitchen}, ${RS(u.card.bill.grandTotalPaise)} now. Want it?` : `Your usual: the ${u.name} from ${u.kitchen}, ${RS(u.card.bill.grandTotalPaise)}. Shall I get it?`;
    return { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [u.card], pick: u.card.optionId, offer: { kind: "bill", optionId: u.card.optionId, question: ask === "usually" ? "Want it?" : "Shall I get it?" }, suggestions: ["Order this", "Something else"] };
  }
  const word = ask === "had" ? /\b(?:the|that|same)\s+([a-z ]+?)\s+i (?:had|ordered|got)\b/.exec(said.toLowerCase())?.[1]?.trim() : undefined;
  const l = lastOrderCard(ctx, word ? (n) => n.toLowerCase().includes(word) : undefined);
  if (!l) {
    const text = word ? `I can't find a ${word} in your past orders. Want me to find one?` : "You haven't ordered with us yet. What would you like today?";
    return { text, spoken: text, suggestions: word ? [`Show me ${word}`, "Something else"] : ["Surprise me", "Something light"] };
  }
  const text = ask === "had" ? `That was the ${l.name} from ${l.kitchen} on ${l.when}, ${RS(l.card.bill.grandTotalPaise)} now. Want it again?` : `Last time, on ${l.when}, you had the ${l.name} from ${l.kitchen}. It's ${RS(l.card.bill.grandTotalPaise)} now. Want it again?`;
  return { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [l.card], pick: l.card.optionId, offer: { kind: "bill", optionId: l.card.optionId, question: "Want it again?" }, suggestions: ["Order this", "Something else"] };
}

/** Dish ids from the order history ("something new I haven't tried" leaves them out). */
export function triedIds(ctx: PlanContext): Set<string> {
  return new Set(ctx.tools.customer.orderHistory.flatMap((o) => o.lines.map((l) => l.dishId)));
}
