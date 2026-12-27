// Round 22: the assistant at 12k dishes. Owner: Liang.
// Runs in code, ₹0, before the round 20 dispatcher: true counts ("how many pizza places"), the one question for a
// word that spans kinds ("chocolate" -> Cake · 123 / Ice cream · 66), the one question before a party, and Sahil's
// rule that a dish turned down is never shown again (the ids go back to the app in AgentReply.rejected).
import type { AgentReply, DishKind, OptionCard } from "@newworld/orders/types";
import { effectiveDiet, isSafe, type GuardedTools } from "./guard.ts";
import { AMBIGUOUS, KIND_LABEL, ambiguousWord, cakeFeeds, kindMatches, kindOf, readKinds, sizeOf, weightOf, weightWords } from "./kinds.ts";
import { parseRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { talk } from "./page.ts";

interface R22State {
  /** The word we asked about ("chocolate") and the turn we asked on. A bare kind next turn completes it. */
  amb?: { word: string; turn: number };
  /** The party we asked about, as said, and the turn we asked on. */
  party?: { text: string; people: number; turn: number };
}

export function r22(state: GuardedTools["state"]): R22State {
  const s = state as unknown as { r22?: R22State };
  return (s.r22 ??= {});
}

function words(raw: string): string {
  return raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9₹ ]+/g, " ").replace(/\s+/g, " ").trim();
}

const plural = (label: string) => (/s$/.test(label) || /^(?:ice cream|fried rice|chinese|manchurian)$/i.test(label) ? label : `${label}s`);
const placeWord = (label: string) => label.replace(/s$/, "").replace(/^momo$/, "momo");

/**
 * Kitchens that make this kind (2 or more of it on the menu that fit the customer: one pizza on a burger menu
 * is not a pizza place) and how many such dishes there are, open now. Exact with the service's counts.
 */
export function kindCounts(tools: GuardedTools, kinds: DishKind[], label = ""): { dishes: number; places: number; placeIds: string[] } {
  let total = tools.countMenu({ kinds } as never);
  let page = tools.peekMenu({ kinds, maxPerRestaurant: 2, limit: 50 } as never).filter((h) => !h.dish.kind || kinds.includes(h.dish.kind));
  // A catalogue without kind labels: the dishes the words find, checked by name (a floor, not exact).
  if (!page.length && label) {
    total = undefined;
    page = tools.peekMenu({ text: label, limit: 50 }).filter((h) => kindMatches(h.dish, { kinds }));
  }
  const per = new Map<string, number>();
  for (const h of page) per.set(h.restaurant.id, (per.get(h.restaurant.id) ?? 0) + 1);
  const placeIds = [...per].filter(([, n]) => n >= 2).map(([id]) => id);
  // A full page may have cut kitchens off: then the service's kitchen count is the floor we trust.
  const places = page.length >= 50 && total ? Math.max(placeIds.length, total.kitchens) : placeIds.length;
  return { dishes: total?.dishes ?? page.length, places, placeIds };
}

/** "How many pizza places", "how many momos do you have": a number, never a list instead. */
function countReply(tools: GuardedTools, raw: string): AgentReply | undefined {
  const t = words(raw);
  if (!/\bhow many\b|\bkitne\b|\bkitni\b|\bnumber of\b|\bcount\b/.test(t)) return undefined;
  const ka = readKinds(raw);
  if (!ka) return undefined;
  const c = kindCounts(tools, ka.kinds, ka.label);
  const label = ka.label;
  const veg = effectiveDiet(tools.customer, tools.state) === "veg" ? " veg" : "";
  if (/\b(?:places?|restaurants?|kitchens?|shops?|joints?|outlets?|parlou?rs?|bakeries|cafes?)\b/.test(t)) {
    if (!c.places) return { text: `No ${placeWord(label)} place near you is open right now with${veg} ${plural(label)} that fit you.`, suggestions: ["Something else", "Surprise me"] };
    return {
      text: `${c.places} ${c.places === 1 ? `place near you makes` : `places near you make`} ${plural(label)} (2 or more on the menu), open now, with ${c.dishes.toLocaleString("en-IN")}${veg} ${plural(label)} between them that fit you.`,
      suggestions: [`Show ${placeWord(label)} places`, `Best ${label} for me`, "Something else"],
    };
  }
  if (!c.dishes) return { text: `No${veg} ${plural(label)} near you fit you right now.`, suggestions: ["Something else", "Surprise me"] };
  return {
    text: `${c.dishes.toLocaleString("en-IN")}${veg} ${plural(label)} near you fit you right now, from ${c.places || "a few"} ${c.places === 1 ? "place" : "places"}.`,
    suggestions: [`Best ${label} for me`, `Show ${placeWord(label)} places`, "Something else"],
  };
}

/** A word that spans kinds: one short question; each chip carries how many dishes fit the customer. */
function ambiguityReply(tools: GuardedTools, word: string, turn: number): AgentReply | undefined {
  const kinds = AMBIGUOUS[word] ?? [];
  const opts: Array<{ kind: DishKind; n: number }> = [];
  for (const k of kinds) {
    // The service's own count (name, tags or description say it: a Choco Mint Cake made with chocolate counts);
    // without one, the dishes on the page whose name says it.
    // A kind whose own name has the word ("cheese" -> cheesecake) counts whole: the service matches whole words.
    const inName = new RegExp(`\\b${word}`, "i").test(KIND_LABEL[k] ?? k);
    const exact = tools.countMenu({ kinds: [k], ...(inName ? {} : { text: word }) } as never);
    const n = exact ? exact.dishes : tools.peekMenu({ kinds: [k], text: word, limit: 50 } as never).filter((h) => kindMatches(h.dish, { kinds: [k] }) && new RegExp(`\\b${word}`, "i").test(`${h.dish.name} ${h.dish.tags.join(" ")}`)).length;
    if (n > 0) opts.push({ kind: k, n });
  }
  if (!opts.length) return undefined;
  opts.sort((a, b) => b.n - a.n);
  const pick = opts.slice(0, 4);
  // Only one kind has it: no question, just that kind ("cheese" where no cheesecake is near: cheese pizzas).
  if (pick.length === 1) return { text: "", rewrite: `${word} ${(KIND_LABEL[pick[0]!.kind] ?? pick[0]!.kind).toLowerCase()}` } as never;
  r22(tools.state).amb = { word, turn };
  tools.state.lastOptionIds = [];
  const q = `${word.charAt(0).toUpperCase()}${word.slice(1)} what?`;
  const say = word === "cheese" ? "Cheese" : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  return {
    text: `${say} comes in a few forms near you. Which one?`,
    ask: { question: q, options: pick.map((o) => ({ label: `${KIND_LABEL[o.kind] ?? o.kind} · ${o.n}`, text: `${word} ${(KIND_LABEL[o.kind] ?? o.kind).toLowerCase()}` })) },
    spoken: `${say}: ${pick.map((o) => (KIND_LABEL[o.kind] ?? o.kind).toLowerCase()).join(", ")}? Which one?`,
  };
}

const PARTY_RE = /\b(?:party|get ?together|gathering|potluck|celebration)\b/;
const DIET_SAID = /\b(?:veg|vegetarian|non ?veg|jain|vegan|eggetarian|chicken|mutton|paneer)\b/;
/** "Veg and non-veg" for a party: no filter at all (and never the mixed-table planner, which stops at 6). */
const MIXED_DIET = /,?\s*\b(?:(?:both )?veg (?:and|&|aur|or|plus) non[ -]?veg|non[ -]?veg (?:and|&|aur|or|plus) veg|both|mixed|mix)\b/gi;
const unmix = (x: string) => x.replace(MIXED_DIET, "").replace(/\s+,/g, ",").replace(/,\s*$/, "").trim();

/** "Party for 12": one question (veg or not, budget) before anything is shown. */
function partyAsk(tools: GuardedTools, raw: string, turn: number): AgentReply | undefined {
  const t = words(raw);
  if (!PARTY_RE.test(t) || /\b(?:kids?|children|child|bach+h?(?:e|on|a|i|o)|bacch?(?:e|on|a))\b/.test(t)) return undefined;
  const mixed = new RegExp(MIXED_DIET.source, "i").test(t);
  raw = unmix(raw);
  const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
  const n = p.people ?? 0;
  if (n < 5) return undefined;
  const vegOnly = effectiveDiet(tools.customer, tools.state) === "veg";
  const dietKnown = vegOnly || mixed || DIET_SAID.test(t);
  const budget = !!p.budgetPaise || /\b(?:any|no) budget\b|\bbudget (?:no bar|no limit)\b/.test(t);
  if (dietKnown && budget) return mixed ? { text: "", rewrite: raw } as never : undefined;
  r22(tools.state).party = { text: raw, people: n, turn };
  tools.state.lastOptionIds = [];
  // Budget chips in words, never a made-up rupee figure on a chip (no quote backs it); the words the chip sends
  // carry the figure the customer can see in what they typed back.
  const per = 250 * n;
  const round = (x: number) => Math.round(x / 500) * 500;
  const budgetChips = [
    { label: "Keep it budget", text: `under ${round(per)}` },
    { label: "No budget limit", text: "any budget" },
  ];
  if (dietKnown) {
    return {
      text: `A party for ${n}: what budget should I plan for, all in? Type a figure, or pick one.`,
      ask: { question: "Budget?", options: budgetChips.map((b) => ({ label: b.label, text: `${raw}, ${b.text}` })) },
    };
  }
  return {
    text: `A party for ${n}: all veg, or veg and non-veg?${budget ? "" : " And a budget, if you have one."}`,
    ask: {
      question: "Veg or not?",
      options: [
        { label: "All veg", text: `${raw}, all veg` },
        { label: "Veg and non-veg", text: `${raw}, both` },
        ...(budget ? [] : [{ label: budgetChips[0]!.label, text: `${raw}, ${budgetChips[0]!.text}` }]),
      ],
    },
  };
}

export interface Turn22 {
  reply?: AgentReply;
  /** The words to run instead (an answer to our question, completed: "cake" -> "chocolate cake"). */
  rewrite?: string;
}

/** Round 22 dispatcher. Runs after the injection check, before the round 20 dispatcher. */
export function turn22(ctx: PlanContext, raw: string): Turn22 | undefined {
  const { tools } = ctx;
  const st = r22(tools.state);
  const turn = talk(tools.state).turns ?? 0;
  const t = words(raw);
  // The answer to our "Chocolate what?": a bare kind completes the word ("cake" -> "chocolate cake").
  if (st.amb && st.amb.turn === turn - 1) {
    const word = st.amb.word;
    st.amb = undefined;
    const ka = readKinds(raw);
    if (ka && !new RegExp(`\\b${word}`).test(t) && t.split(" ").length <= 3) return { rewrite: `${word} ${raw}` };
  }
  // The answer to our party question: the party as said, with the answer.
  if (st.party && st.party.turn === turn - 1) {
    const party = st.party;
    st.party = undefined;
    const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
    if (!PARTY_RE.test(t) && (DIET_SAID.test(t) || p.budgetPaise || /^(?:both|mix|mixed|any|anything|no budget|whatever)\b/.test(t))) {
      const answer = unmix(raw);
      return { rewrite: answer ? `${party.text}, ${answer}` : party.text };
    }
    // Round 26: "yes" / "sure" / "either" to an either-or question: no preference, so no diet filter (the
    // customer's own diet and allergens still hold through the guard). Never a reset to "what are you in the mood for".
    if (t.split(" ").length <= 4 && /^(?:yes|yeah|yep|yup|ya|ok|okay|sure|haan|han|ha|hmm|fine|either|any|anything|dono|both is fine|whichever)\b/.test(t) && !/\b(?:no|not|nahi|veg)\b/.test(t)) {
      return { rewrite: party.text };
    }
  }
  const count = countReply(tools, raw);
  if (count) return { reply: count };
  const word = ambiguousWord(raw);
  if (word) {
    const r = ambiguityReply(tools, word, turn);
    if (r && (r as { rewrite?: string }).rewrite) return { rewrite: (r as { rewrite?: string }).rewrite! };
    if (r) return { reply: r };
  }
  const party = partyAsk(tools, raw, turn);
  if (party && (party as { rewrite?: string }).rewrite !== undefined) return { rewrite: (party as { rewrite?: string }).rewrite! };
  if (party) return { reply: party };
  return undefined;
}

// ---------------------------------------------------------------------------
// Turned-down dishes (Sahil's rule)
// ---------------------------------------------------------------------------

function nameKey(n: string): string {
  return n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * The dish ids behind a dish turned down in words: the card on screen with that name, and the same dish by name
 * at other kitchens near the customer (the customer turned the dish down, not one kitchen's copy). Never a whole
 * kind or kitchen.
 */
export function rejectedIdsFor(tools: GuardedTools, name: string, screen: OptionCard[], card?: OptionCard): string[] {
  const out = new Set<string>();
  const key = nameKey(name);
  const mainOfCard = (c: OptionCard) => c.dishes.find((d) => !["bread", "drink", "side"].includes(tools.dishCourse(d.dishId) ?? "main")) ?? c.dishes[0];
  if (card) {
    const m = mainOfCard(card);
    if (m) out.add(m.dishId);
  }
  for (const c of screen) {
    const m = mainOfCard(c);
    if (m && (nameKey(m.name) === key || nameKey(m.name).includes(key) && key.split(" ").length >= 2)) out.add(m.dishId);
  }
  const ref = [...out][0] ? tools.dish([...out][0]!) : undefined;
  const exactName = ref ? nameKey(ref.name) : key;
  if (exactName.split(" ").length >= 2) {
    for (const h of tools.lookupDish(ref?.name ?? name, { openNow: false, limit: 20 })) if (nameKey(h.dish.name) === exactName) out.add(h.dish.id);
  }
  return [...out].slice(0, 20);
}

/**
 * Turned-down dishes the customer now asks for by name ("actually, the Kanda Bhaji Burger"): their call. They may be
 * shown this turn (and the reply says they turned it down earlier). A refusal that names it again is not an ask.
 */
export function askedForAvoided(tools: GuardedTools, raw: string): Array<{ id: string; name: string }> {
  const avoid = tools.state.avoidDishIds;
  if (!avoid?.size) return [];
  const t = ` ${nameKey(raw)} `;
  if (/\b(?:don t|dont|do not|not|no|never|nahi|without|except|other than|instead of|apart from|skip)\b/.test(t)) return [];
  const out: Array<{ id: string; name: string }> = [];
  for (const id of avoid) {
    const d = tools.dish(id);
    if (!d) continue;
    const k = nameKey(d.name);
    if (k.split(" ").length >= 2 && t.includes(` ${k} `) && isSafe(d, tools.customer, tools.state)) out.push({ id, name: d.name });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sizes said back
// ---------------------------------------------------------------------------

/**
 * The size the hero card was planned at, in words, so the quote reads right: "For 4: 2 medium pizzas (a medium
 * feeds 2)." or "A half kg cake feeds 4 to 6." Undefined when there is nothing to explain (one portion for one).
 */
export function sizeLine(tools: GuardedTools, req: ParsedRequest | undefined, hero: OptionCard | undefined): string | undefined {
  const ka = req?.kindAsk;
  if (!ka || !hero) return undefined;
  const people = req!.people ?? 1;
  const lines = hero.dishes.map((d) => ({ d: tools.dish(d.dishId), qty: d.qty })).filter((x) => !!x.d);
  const first = lines[0]?.d;
  if (!first) return undefined;
  const k = kindOf(first);
  if (k === "pizza" && people >= 2 && (first.size || /\b(?:regular|medium|large)\b/i.test(first.name))) {
    // Sizes in inches and heads, never "medium" (it reads as a spice level).
    const size = sizeOf(first);
    const n = lines.reduce((a, l) => a + l.qty, 0);
    const per = size === "large" ? 3 : size === "medium" ? 2 : 1;
    const inch = size === "large" ? 12 : size === "medium" ? 10 : 7;
    return `For ${people}: ${n === 1 ? `one ${inch}-inch pizza` : `${n} ${inch}-inch pizzas`}, ${n === 1 ? "it feeds" : "each feeds"} ${per === 1 ? "one" : `about ${per}`}.`;
  }
  if ((k === "cake" || k === "cheesecake") && (people >= 2 || ka.whole || ka.weightG)) {
    const w = weightOf(first);
    if (!w) return undefined;
    const f = cakeFeeds(w, first.serves);
    return `A ${weightWords(w)} cake feeds ${f.lo === f.hi ? f.lo : `${f.lo} to ${f.hi}`}${people >= 2 ? `, right for ${people}` : ""}.`;
  }
  return undefined;
}
