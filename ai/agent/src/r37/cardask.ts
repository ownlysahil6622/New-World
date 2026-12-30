// Round 37 (Steve's KEEP list): small handlers the one path calls. Questions about a card are answered, never picked;
// "add a coke" at the confirm adds that kitchen's dish to the same order. Code only, menu facts only.
import type { ConfirmationCard, OptionCard } from "@newworld/orders/types";
import { isSafe, type GuardedTools } from "../guard.ts";

/** "is the first one spicy?", "which is cheaper", "teekha hai kya?", "how much is the second": a question, not a buy. */
export function cardQuestion37(raw: string): boolean {
  const t = raw.toLowerCase().trim();
  if (/\b(?:order|place|add|get me|i ll take|ill take|i want|bhej|mangwa|de do|dedo|book)\b/.test(t)) return false;
  return (
    /^\s*(?:is|does|do|has|have|are|will|what|whats|how|which|kya|kitna|kitne|kaisa)\b/.test(t) ||
    /\?\s*$/.test(t) ||
    /\b(?:teekha|spicy|veg|price|kitne ka|kitna)\s+(?:hai|h)\s*(?:kya|na)?\s*$/.test(t)
  );
}

const words = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);

/**
 * "Add a coke", "also add 2 butter naan", "aur ek lassi": a dish from the same kitchen as the confirm, added to its lines.
 * Returns the re-quoted card, a plain line when that kitchen doesn't have it, or nothing when it isn't an add.
 */
export function addAtConfirm37(tools: GuardedTools, said: string, conf: ConfirmationCard): { card?: OptionCard; text?: string } | undefined {
  const t = said.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const m = /^(?:(?:and|also|plus|ok|okay|haan)\s+)*(?:add|also add|add on|throw in|with|plus|aur|saath mein)\s+(?:(an?|one|ek|\d{1,2}|two|three|do|teen)\s+)?(.+?)(?:\s+(?:too|also|bhi|please|pls|as well|to it|to that|to the order|daal do|add karo|add kar do))*$/.exec(t);
  if (!m) return undefined;
  const nmap: Record<string, number> = { a: 1, an: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3 };
  const qty = m[1] ? (nmap[m[1]] ?? Number(m[1])) : 1;
  const want = words(m[2]!).map((w) => w.replace(/s$/, ""));
  if (!want.length || !(qty >= 1 && qty <= 10)) return undefined;
  const rid = conf.restaurant.id;
  const menu = tools.kitchenMenu(rid);
  const hit = menu
    .filter((d) => d.available && isSafe(d, tools.customer, tools.state))
    .filter((d) => {
      const n = words(d.name).map((w) => w.replace(/s$/, ""));
      return want.every((w) => n.includes(w) || (w === "coke" && n.includes("cola")));
    })
    .sort((a, b) => words(a.name).length - words(b.name).length || a.pricePaise - b.pricePaise)[0];
  if (!hit) return { text: `${conf.restaurant.name.replace(/\.$/, "")} doesn't have ${m[2]} on its menu. Shall I place the order as it is?` };
  const lines = conf.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }));
  const same = lines.find((l) => l.dishId === hit.id);
  if (same) same.qty += qty;
  else lines.push({ dishId: hit.id, qty });
  try {
    const q = tools.quote(tools.buildCart(rid, lines).id);
    const head = conf.lines[0]?.name ?? hit.name;
    return { card: tools.hydrateOption(q.id, head.replace(/\s*\([^)]*\)\s*$/, ""), "") };
  } catch {
    return { text: `I couldn't add ${hit.name} just now. Shall I place the order as it is?` };
  }
}

const ORD: Array<[RegExp, number]> = [
  [/\b(?:first|1st|pehla|pehli|pehle)\b/, 1],
  [/\b(?:second|2nd|doosra|doosri|dusra|dusri)\b/, 2],
  [/\b(?:third|3rd|teesra|teesri)\b/, 3],
  [/\b(?:fourth|4th)\b/, 4],
  [/\b(?:fifth|5th)\b/, 5],
  [/\b(?:sixth|6th)\b/, 6],
  [/\b(?:last)\b/, -1],
];
/** The card a position word points at ("the second one"), from the cards on screen. */
export function ordinalCard(raw: string, screen: OptionCard[]): OptionCard | undefined {
  const t = raw.toLowerCase();
  for (const [re, n] of ORD) if (re.test(t)) return n === -1 ? screen.at(-1) : screen[n - 1];
  return undefined;
}

const nameOf = (c: OptionCard) => `the ${(c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${c.restaurant.name.replace(/\.$/, "")}`;
const RS = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;

/**
 * "Which is cheaper?", "which one is the spiciest", "which is rated best", "which comes fastest": answered across the
 * cards on screen from the quotes and the menu. Never a pick and never a bill.
 */
export function compare37(tools: GuardedTools, raw: string, screen: OptionCard[]): { text: string; optionId: string } | undefined {
  const t = raw.toLowerCase();
  if (screen.length < 2 || !/^\s*(?:(?:ok|so|and|but|hmm)\s+)?(?:which|what|kaunsa|kaun sa|konsa|kon sa)\b/.test(t)) return undefined;
  const dish = (c: OptionCard) => tools.dish(c.dishes[0]?.dishId ?? "");
  const pickBy = (score: (c: OptionCard) => number) => [...screen].sort((a, b) => score(a) - score(b))[0]!;
  if (/\b(?:cheap\w*|less expensive|lowest price|sasta|saste|sabse sasta|kam daam)\b/.test(t)) {
    const c = pickBy((c) => c.bill.grandTotalPaise);
    return { text: `${cap(nameOf(c))} is the cheapest here, ${RS(c.bill.grandTotalPaise)} in all.`, optionId: c.optionId };
  }
  if (/\b(?:pricier|most expensive|costliest|mehenga)\b/.test(t)) {
    const c = pickBy((c) => -c.bill.grandTotalPaise);
    return { text: `${cap(nameOf(c))} costs the most here, ${RS(c.bill.grandTotalPaise)}.`, optionId: c.optionId };
  }
  if (/\b(?:least spicy|mildest|milder|less spicy|kam teekha)\b/.test(t)) {
    const c = pickBy((c) => dish(c)?.spiceLevel ?? 9);
    return { text: `${cap(nameOf(c))} is the mildest here.`, optionId: c.optionId };
  }
  if (/\b(?:spic\w*|hott\w*|teekha|zyada teekha)\b/.test(t)) {
    const c = pickBy((c) => -(dish(c)?.spiceLevel ?? -1));
    return { text: `${cap(nameOf(c))} is the spiciest here.`, optionId: c.optionId };
  }
  if (/\b(?:suggest|recommend|should i (?:get|order|have)|would you (?:get|pick|choose)|you pick)\b/.test(t)) {
    // The lead card is the ranked best fit: said with its own facts.
    const c = screen[0]!;
    const d = dish(c);
    const facts = [d?.rating !== undefined ? `rated ${d.rating}` : "", d?.ordersThisWeek ? `${d.ordersThisWeek} orders this week` : "", RS(c.bill.grandTotalPaise)].filter(Boolean).join(", ");
    return { text: `I'd go with ${nameOf(c)}: ${facts}. Shall I get it?`, optionId: c.optionId };
  }
  if (/\b(?:rated|rating|best|top|popular)\b/.test(t)) {
    const c = pickBy((c) => -(dish(c)?.rating ?? 0));
    const r = dish(c)?.rating;
    return { text: `${cap(nameOf(c))} is rated highest here${r !== undefined ? `, ${r}` : ""}.`, optionId: c.optionId };
  }
  if (/\b(?:fast\w*|quick\w*|soon\w*|jaldi)\b/.test(t)) {
    const c = pickBy((c) => c.eta.maxMinutes);
    return { text: `${cap(nameOf(c))} comes soonest, in ${c.eta.minMinutes} to ${c.eta.maxMinutes} minutes.`, optionId: c.optionId };
  }
  return undefined;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
