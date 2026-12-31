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

const HEAT_EN = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"];
const HEAT_HI = ["bilkul teekha nahi", "halka teekha", "medium teekha", "teekha", "kaafi teekha"];

/** The card a question is about: a position word, a dish named on screen, else the one on offer or said first. */
export function cardOf(raw: string, screen: OptionCard[], lead?: string): OptionCard | undefined {
  const byPos = ordinalCard(raw, screen);
  if (byPos) return byPos;
  const said = new Set(words(raw).map((w) => w.replace(/s$/, "")));
  const named = screen
    .map((c) => ({ c, ws: words(c.dishes[0]?.name ?? "").map((w) => w.replace(/s$/, "")) }))
    .filter((x) => x.ws.length && x.ws.filter((w) => said.has(w)).length >= Math.min(2, x.ws.length))
    .sort((a, b) => b.ws.filter((w) => said.has(w)).length / b.ws.length - a.ws.filter((w) => said.has(w)).length / a.ws.length)[0]?.c;
  return named ?? screen.find((c) => c.optionId === lead) ?? screen[0];
}

/**
 * "Tell me about the paneer biryani", "what's in the first one?", "details of it", "teekha hai kya?": what the menu says
 * about one card on screen (what it is, one deciding fact, the price), with one question. Never a pick, never a bill.
 */
export function describe37(tools: GuardedTools, raw: string, screen: OptionCard[], lead?: string): { text: string; optionId: string } | undefined {
  const t = raw.toLowerCase().replace(/[’']/g, "").trim();
  if (!screen.length) return undefined;
  const spiceHi = /\b(?:teekha|teekhi|mirchi|spicy)\b.*\b(?:hai|h)\s*(?:kya|na)?\s*\??$|^\s*kya\s+(?:ye|yeh|woh)?\s*(?:teekha|teekhi)/.test(t);
  const spiceEn = /^\s*(?:is|how) (?:it|this|that|the [a-z ]+?) (?:spicy|hot|mild|spicy at all)\b|\bhow spicy\b/.test(t);
  const about = /^\s*(?:(?:ok|so|and|can you)\s+)?(?:tell me (?:more )?about|describe|details? (?:of|about|on)|what(?:s| is) in|what(?:s| is) (?:it|this|that)\s*\??$|more about)/.test(t);
  const serves = /\b(?:how many (?:people|persons)|serves?|for one or two|is it for (?:one|two|1|2)|kitne log)\b/.test(t);
  if (!spiceHi && !spiceEn && !about && !serves) return undefined;
  const c = cardOf(raw, screen, lead);
  const d = c ? tools.dish(c.dishes[0]?.dishId ?? "") : undefined;
  if (!c || !d) return undefined;
  const name = d.name.replace(/\s*\([^)]*\)\s*$/, "");
  const lvl = Math.max(0, Math.min(4, d.spiceLevel ?? 0));
  if (spiceHi) return { text: `${name} ${HEAT_HI[lvl]} hai: hamare spice scale pe ${lvl} of 4. Yeh wala chahiye?`, optionId: c.optionId };
  if (spiceEn) return { text: `The ${name} is ${HEAT_EN[lvl]}: ${lvl} of 4 on our spice scale. Shall I get it?`, optionId: c.optionId };
  const portion = d.portion ? `, ${d.portion}` : "";
  if (serves) return { text: `The ${name} serves ${d.serves}${portion}, ${RS(c.bill.grandTotalPaise)} in all. Shall I get it?`, optionId: c.optionId };
  const what = (d.description ?? "").split(/(?<=\.)\s/)[0]?.replace(/\.$/, "") ?? "";
  const fact = d.course === "main" ? HEAT_EN[lvl] : d.serves > 1 ? `serves ${d.serves}` : d.rating !== undefined ? `rated ${d.rating}` : HEAT_EN[lvl];
  return { text: `The ${name} from ${c.restaurant.name.replace(/\.$/, "")}${what ? `: ${what.charAt(0).toLowerCase()}${what.slice(1)}` : ""}. It's ${fact}, ${RS(c.bill.grandTotalPaise)}. Shall I get it?`, optionId: c.optionId };
}

/**
 * "Aur ek gulab jamun bhi", "kuch meetha bhi", "and a cold drink also" with dishes on screen: the card said first (else
 * the next one whose kitchen has it) with the add-on from the same kitchen, as one card, offered. The main dish stays.
 */
export function addOnCard37(tools: GuardedTools, what: string, qty: number, screen: OptionCard[], leadId?: string, hi = false): { card: OptionCard; text: string } | undefined {
  const order = [...screen.filter((c) => c.optionId === leadId), ...screen.filter((c) => c.optionId !== leadId)];
  const want = words(what).map((w) => w.replace(/s$/, ""));
  for (const c of order) {
    const rid = c.restaurant.id;
    const menu = tools.kitchenMenu(rid).filter((d) => d.available && isSafe(d, tools.customer, tools.state) && !c.dishes.some((x) => x.dishId === d.id));
    const pick =
      what === "sweet"
        ? menu.filter((d) => d.course === "dessert")
        : what === "drink"
          ? menu.filter((d) => d.course === "drink" && !/\b(?:chai|tea|coffee|kahwa|soup)\b/i.test(d.name))
          : menu.filter((d) => {
              const n = words(d.name).map((w) => w.replace(/s$/, ""));
              return want.every((w) => n.includes(w) || (w === "coke" && n.includes("cola")));
            });
    const hit = pick.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || words(a.name).length - words(b.name).length || a.pricePaise - b.pricePaise)[0];
    if (!hit) continue;
    try {
      const lines = c.dishes.map((x) => ({ dishId: x.dishId, qty: x.qty }));
      lines.push({ dishId: hit.id, qty });
      const q = tools.quote(tools.buildCart(rid, lines).id);
      const main = (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");
      const add = `${qty > 1 ? `${qty} × ` : ""}${hit.name.replace(/\s*\([^)]*\)\s*$/, "")}`;
      const card = tools.hydrateOption(q.id, `${main} + ${add}`, "");
      const kn = c.restaurant.name.replace(/\.$/, "");
      return { card, text: hi ? `${main} ke saath ${add}, ${kn} se, dono milake ${RS(card.bill.grandTotalPaise)}. Dono mangwa doon?` : `The ${main} with ${add} from ${kn}, ${RS(card.bill.grandTotalPaise)} together. Shall I get both?` };
    } catch {
      // that kitchen can't take it: the next card
    }
  }
  return undefined;
}

const QTY_WORD: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5 };
/**
 * "4 non-veg burgers for us", "get me 3 masala dosas", "do chicken biryani": how many of the one dish asked, 2 to 10.
 * Never people ("for 2", "2 log"), money, minutes or ratings.
 */
export function qtyAsk37(raw: string): number | undefined {
  const t = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const m = /^(?:(?:ok|okay|so|hi|hey|please|i want|i d like|i would like|get me|get us|order|give me|send|send me|we want|we ll have|i ll have|bhejo|mangwa do|chahiye)\s+)*(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|do|teen|chaar|char|paanch|panch)\s+(?!log\b|logon\b|people\b|persons?\b|min\w*\b|rs\b|rupees?\b|stars?\b|plus\b|baje\b|pm\b|am\b|ke\b|se\b|or\b|of us\b)([a-z]+)/.exec(t);
  if (!m) return undefined;
  const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : QTY_WORD[m[1]!];
  // "do" is also English ("do you have…"): only a count when a food word follows it as a plain noun.
  if (m[1] === "do" && /^(?:you|u|we|i|they|not|it|this|that)$/.test(m[2]!)) return undefined;
  return n && n >= 2 && n <= 10 ? n : undefined;
}

/** The lead card again at that many of its dish: one card, its own quote. */
export function qtyCard37(tools: GuardedTools, card: OptionCard, qty: number, hi = false): { card: OptionCard; text: string } | undefined {
  const main = card.dishes[0];
  if (!main) return undefined;
  try {
    const lines = card.dishes.map((x, i) => ({ dishId: x.dishId, qty: i === 0 ? qty : x.qty }));
    const q = tools.quote(tools.buildCart(card.restaurant.id, lines).id);
    const nm = main.name.replace(/\s*\([^)]*\)\s*$/, "");
    const out = tools.hydrateOption(q.id, `${qty} × ${nm}`, "");
    const kn = card.restaurant.name.replace(/\.$/, "");
    const total = RS(out.bill.grandTotalPaise);
    return { card: out, text: hi ? `${qty} ${nm}, ${kn} se, sab milake ${total}. Mangwa doon?` : `${qty} × ${nm} from ${kn}, ${total} together. Shall I get them?` };
  } catch {
    return undefined;
  }
}

const SMALL = /\b(?:half|small|mini|quarter|single|regular|7 inch|personal)\b/i;
const LARGE = /\b(?:full|large|family|jumbo|double|12 inch|10 inch|big)\b/i;
const baseName = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\b(?:half|full|small|mini|large|regular|quarter|family|jumbo|single|double|personal)\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * "Half portion is enough", "bada wala": the same dish from the same kitchen in that size, when its menu has one (one
 * card, offered). When it doesn't, said honestly, with the size on screen and its price. Never another dish.
 */
export function sizeAsk37(tools: GuardedTools, kind: "small" | "large", screen: OptionCard[], leadId?: string, hi = false): { card?: OptionCard; text: string; optionId: string } | undefined {
  const lead = screen.find((c) => c.optionId === leadId) ?? screen[0];
  const d = lead ? tools.dish(lead.dishes[0]?.dishId ?? "") : undefined;
  if (!lead || !d) return undefined;
  const want = kind === "small" ? SMALL : LARGE;
  const base = baseName(d.name);
  const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
  const kn = lead.restaurant.name.replace(/\.$/, "");
  const word = kind === "small" ? (hi ? "half ya chhota" : "half or small") : hi ? "bada" : "larger";
  const sameBase = tools
    .kitchenMenu(lead.restaurant.id)
    .filter((x) => x.id !== d.id && x.available && isSafe(x, tools.customer, tools.state) && baseName(x.name) === base);
  // A truly smaller (half, mini) or larger (full, family) version first; "Regular" counts as small only when nothing is.
  const strict = kind === "small" ? /\b(?:half|small|mini|quarter)\b/i : LARGE;
  const strictHit = sameBase.filter((x) => strict.test(x.name) && (kind === "small" ? x.pricePaise < d.pricePaise : x.pricePaise > d.pricePaise));
  if (strictHit.length) {
    const hit = strictHit.sort((a, b) => (kind === "small" ? a.pricePaise - b.pricePaise : b.pricePaise - a.pricePaise))[0]!;
    try {
      const q = tools.quote(tools.buildCart(lead.restaurant.id, [{ dishId: hit.id, qty: lead.dishes[0]!.qty }]).id);
      const card = tools.hydrateOption(q.id, hit.name, "");
      // Under the floor of 4: said, never shown silently.
      const low = (hit.rating ?? 4) < 4 ? (hi ? `, rating ${hit.rating}` : `, rated ${hit.rating}`) : "";
      const text = hi ? `${hit.name}, ${kn} se${low}, ${RS(card.bill.grandTotalPaise)}. Yeh mangwa doon?` : `The ${hit.name} from ${kn}${low}, is ${RS(card.bill.grandTotalPaise)} in all. Shall I get it?`;
      return { card, text, optionId: card.optionId };
    } catch {
      return undefined;
    }
  }
  if (want.test(d.name) && sameBase.some((x) => (kind === "small" ? x.pricePaise > d.pricePaise : x.pricePaise < d.pricePaise))) {
    const text = hi ? `${nm} pehle se ${word} size mein hai, ${RS(lead.bill.grandTotalPaise)}. Yahi mangwa doon?` : `That's already the ${kind === "small" ? "smaller" : "larger"} size: the ${d.name} from ${kn}, ${RS(lead.bill.grandTotalPaise)}. Shall I get it?`;
    return { text, optionId: lead.optionId };
  }
  // Larger, with no larger size on the menu: one more plate of the same dish (more food, the same kitchen), said so.
  if (kind === "large") {
    try {
      const lines = lead.dishes.map((x, i) => ({ dishId: x.dishId, qty: x.qty + (i === 0 ? 1 : 0) }));
      const q = tools.quote(tools.buildCart(lead.restaurant.id, lines).id);
      const n = lines[0]!.qty;
      const card = tools.hydrateOption(q.id, `${n} × ${nm}`, "");
      const text = hi
        ? `${kn} ka ${nm} menu pe bade size mein nahi aata, toh ${n} plate kar deta hoon: ${RS(card.bill.grandTotalPaise)}. Yeh mangwa doon?`
        : `The ${nm} from ${kn} has no larger size on the menu, so here are ${n} plates instead, ${RS(card.bill.grandTotalPaise)} in all. Shall I get them?`;
      return { card, text, optionId: card.optionId };
    } catch {
      // the kitchen can't take more now: said below
    }
  }
  {
    const text = hi
      ? `${kn} ka ${nm} menu pe ${word} portion mein nahi aata; ${kind === "small" ? "poora" : "yeh wala"} ${RS(lead.bill.grandTotalPaise)} ka hai. Wahi chalega, ya kuch aur?`
      : `The ${nm} from ${kn} doesn't come in a ${word} portion on the menu. ${kind === "small" ? "The full one" : "The one on screen"} is ${RS(lead.bill.grandTotalPaise)}. Want it, or something else?`;
    return { text, optionId: lead.optionId };
  }
}
