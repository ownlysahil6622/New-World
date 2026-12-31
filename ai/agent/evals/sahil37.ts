// Sahil's round 37 bench: one path, filters that hold, categories, "more" without repeats, natural voice.
// Owner: Julie (research and testing). Free, offline, no API key: the rules agent and the seed menu only.
//
//   node --experimental-strip-types --no-warnings evals/sahil37.ts --set sessions|variants|unseen|fresh
//   node --experimental-strip-types --no-warnings evals/sahil37.ts --file <path.jsonl>   (any chat file, graded in full)
//        [--json out.json] [--brief] [--only S1,S2] [--runs 3]
//
// Sets:
//   evals/sahil37-sessions.jsonl  Sahil's 5 sessions, word for word (S5 as three unclear-speech variants).
//   evals/sahil37-variants.jsonl  ~150 generated variants of the same flows over other meals, cuisines, dishes and
//                                 diets, English and Hinglish (open). Regenerate with evals/sahil37-gen.ts.
//   evals/sahil37-unseen.jsonl    40 more, SEALED for fixers: prints counts only.
//   evals/sahil37-fresh.jsonl     60 OPEN chats in new wording, weighted toward what unseen catches (enough_cards,
//                                 exclusions, categories, no_sides, honest_nomatch, short). Regenerate with
//                                 evals/sahil37-fresh-gen.ts.
//
// The live speech path: every turn is sent as the phone sends a spoken turn (lib/voice-turn.ts):
//   { type: "text", text, viaVoice: true, voiceConfidence: 0.9, rawText: text }.
// Speech is graded on the agent's `spoken` field (else `text`), which is what Chat.tsx hands to the voice.
// One extra check (price_said) grades the line the phone really says: Chat.tsx passes every agent line through
// spokenLine() (apps/web/app/chat/say.ts, round 37), so the bench does too.
//
// Every result is graded from menu DATA (evals/sahil37-lib.ts), never from Genie's wording, except the speech
// and template checks, which are about wording by definition. Checks (pass, fail or n/a per reply):
//   filters        every card meets every active filter: whole bill <= max price, dish rating >= floor (4 by
//                  default), eta.maxMinutes <= max minutes, diet, spice, exclusions. A miss is allowed only as the
//                  honest closest when nothing matches, or for rating when Genie said aloud it went lower and
//                  fewer than 6 dishes at 4+ exist.
//   same_dish      every card is the dish, cuisine or taste asked for. Never swapped.
//   exclusions     nothing the customer ruled out, as a card or a category chip, even after "more".
//   honest_nomatch nothing matches -> the reply says so; something matches -> it never says nothing does.
//                  Saved veg or egg profile + a non-veg ask (round 37 change): Genie shows nothing and asks "veg
//                  instead?" until the customer says yes. That passes only when no card is shown, the reply says
//                  plainly that no non-veg can be shown or nothing fits, and its one question offers the profile's
//                  own diet. There is no "closest" to show (every closest would break the saved diet), so
//                  true_closest is n/a on that turn. Variants s37-091 and s37-112 used to expect a plain no-match
//                  here; they now carry a note and a "yes" turn that must show what was offered.
//   true_closest   nothing matches -> every card offered is on the menu's closest front for the same dish (no other
//                  dish of that food misses by less on every filter), and the reply names or shows one.
//   enough_cards   6+ matches exist -> 6+ fitting cards on screen; fewer -> all of them. On "more": unseen ones.
//   restaurants    3+ distinct kitchens on screen when the matches come from 3+ kitchens.
//   no_repeat      "more" never repeats a card shown earlier in the chat; exhausted -> says so and asks.
//   categories     broad ask -> 6+ real menu categories as chips, no dish cards, 3+ of them named aloud.
//                  "more" after categories -> 6+ new categories, none repeated. Exclusions honoured.
//   no_sides       one dish per card, qty 1, no "+"/"with naan"-style add-ons unless the customer asked for a
//                  combo, thali or meal.
//   rank           no card is placed above one of the same request that is both higher rated and cheaper
//                  ("144 rated 4.1 before 134 rated 4.8").
//                  Fit comes first (Steve, round 37, Sahil's case m): a dish whose name holds the asked dish word
//                  ("kebab", "masala dosa", whole word) ranks above a same-kind dish that does not, even if that one
//                  is higher rated and cheaper; inside each group, the rule above.
//   order_first    "order the first one" -> a confirm for the first card on screen, with the address.
//   cleared        "forget that, I want X" -> X cards, and the old filters are not still applied or restated.
//   correct_ack    "I asked for a thali" -> acknowledged, filters kept, a new reply.
//   filters_said   a filter turn confirms each active filter aloud ("under 200 ... 4 ... 30 minutes").
//   aloud          dish turns: 1-2 dishes named aloud (exactly 2 on a category/type/taste/diet ask with 2+ cards),
//                  each WITH its restaurant; a category/type/taste/diet ask ends with a question. A card counts as
//                  named only when its exact dish name (whole words) is said next to its own kitchen, longest names
//                  first (sahil37-lib.ts cardsNamedAloud): four "Mini Paneer Thali" cards are not four said, and
//                  "Set Dosa with Sagu" is not "Set Dosa". A dish name said with no kitchen counts and fails.
//   short          at most 2 sentences before at most one question; at most one "?".
//   rupees         no "₹", "Rs" or "$" in speech.
//   price_said     the line the phone says (say.ts spokenLine, what Chat.tsx speaks) keeps prices as "N rupees"
//                  (Sahil: "144 rupees"). Round 37 fix: it used round31 speechOf, which turns "144 rupees" back into
//                  "one forty-four"; the phone no longer does.
//   in_total       "in total" only in the final order confirmation.
//   ratings_aloud  at most one rating read out.
//   filler         no "Checking", "One sec", "Let me look", "Looking now", "Just a moment".
//   fragment       no fragment opener ("Thali, show", "Dinner. Nice", "Hot. Then").
//   not_same       never the same spoken reply twice in a row.
//   replied        always a non-empty spoken reply.
//   old_template   none of the old path's templates (listed in OLD_TEMPLATES with their source files).
//   clarify        unclear speech -> one short question (<= 20 words, <= 1 sentence before it), no cards, no act.
//   not_offtopic   never the off-topic reply.
//   no_invented    cards from the data (dish at that kitchen, total = computeBill, ETA = computeEta); every rupee,
//                  rating and "N orders" figure spoken belongs to a card, a named real dish or the customer's words.
//   deterministic  (per chat) the same chat run twice, fresh state, same clock: identical cards and spoken text.
// A chat passes when no reply fails any check and it is deterministic.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { shownCount } from "../../../apps/web/app/chat/threecards.ts";
import { priceWords } from "../../../apps/web/app/chat/round31.ts";
import { spokenLine } from "../../../apps/web/app/chat/say.ts";
import {
  cardsNamedAloud, categoryOf, namesAsked, closestSet, CUISINES37, dominates, EXCLUDE_RE, excludedBy, floorOf, foodEn, isCuisine, isFood37, isMild, isSpicy, loadMenu36,
  matches37, MISS_NAMES, missVec, pool, stateLine37, type Cand37, type Menu36, type S37Chat, type S37State, type S37Turn,
} from "./sahil37-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const file = flag("file");
const set = file ? `file:${file.split("/").pop()}` : flag("set") ?? "sessions";
if (!file && !["sessions", "variants", "unseen", "fresh"].includes(set)) { console.error("--set must be sessions, variants, unseen or fresh"); process.exit(2); }
const sealed = set === "unseen";
const brief = args.includes("--brief") || sealed;
const only = flag("only")?.split(",");
const runs = Math.max(1, Number(flag("runs") ?? 1));

const here = fileURLToPath(new URL(".", import.meta.url));
let chats: S37Chat[] = readFileSync(file ?? `${here}sahil37-${set}.jsonl`, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
if (only) chats = chats.filter((c) => only.includes(c.id));

const mod = (await import("@newworld/orders")) as any;

const CHECKS = [
  "filters", "same_dish", "exclusions", "honest_nomatch", "true_closest", "enough_cards", "restaurants", "no_repeat", "categories", "no_sides", "rank",
  "order_first", "cleared", "correct_ack", "filters_said", "aloud", "short", "rupees", "price_said", "in_total", "ratings_aloud", "filler", "fragment",
  "not_same", "replied", "old_template", "clarify", "not_offtopic", "no_invented", "deterministic",
] as const;
type Check = (typeof CHECKS)[number];

// ---------------------------------------------------------------- the old path's templates
// Found by grepping ai/agent/src on main (81810ce). Any reappearance in what Genie says or shows fails old_template.
// `where`: spoken = the voice line, text = the line on screen, chips = suggestion labels.
const OLD_TEMPLATES: Array<{ re: RegExp; src: string; where: Array<"spoken" | "text" | "chips"> }> = [
  { re: /\bThe (?:[^.?!]|\d\.\d){2,80} for (?:[^.?!]|\d\.\d){2,100}?,? or the (?:[^.?!]|\d\.\d){2,80} for /i, src: "r31money.ts picksSpoken: `The ${a} for ${price}, or the ${b} for ...`", where: ["spoken", "text"] },
  { re: /(?:^|[.!?]\s+)Rated \d(?:\.\d| point \w+)?\b/, src: "r31talk.ts / ask.ts / answer.ts / r20.ts: `Rated ${rating}`", where: ["spoken", "text"] },
  { re: /\(sample data\)/, src: "obey.ts, ask.ts, r29.ts, kitchen.ts, compare.ts: '(sample data)' read aloud", where: ["spoken"] },
  { re: /\bTop pick: /, src: "r30.ts / r30base.ts: `Top pick: ${lead}, ${total} in total. Also ...`", where: ["spoken", "text"] },
  { re: /\bTry the [^.?!]+, (?:₹\s?)?[\d,]+(?: rupees)? in total\./, src: "r30base.ts: `Try the ${lead}, ${total} in total.`", where: ["spoken", "text"] },
  { re: /\bHere are (?:three|two|\d+) (?:more|that fit)\b/i, src: "converse.ts: `Here are ${n} that fit`; r34voice 'Here are three more.'", where: ["spoken", "text"] },
  { re: /\bShow (?:1|2|3|one|two|three) (?:others?|more)\b/i, src: "advisor.ts 'Show 2 others'; state.ts / converse.ts / r35voice.ts 'Show 3 more'", where: ["spoken", "text", "chips"] },
  { re: /\bWhich sounds more like you\?/, src: "r31money.ts picksSpoken closer", where: ["spoken", "text"] },
  { re: /\bEvery pick here is rated\b/, src: "obey.ts: `Every pick here is ${c} (sample data).`", where: ["spoken", "text"] },
  { re: /\bThere'?s (?:one|the [^,.?!]+), rated [\d.]+(?: point \w+)? at /i, src: "r31money.ts rated-or-cheap: `There's the ${fr}, rated ${r} at ${price}, or ...`", where: ["spoken", "text"] },
  { re: /\bWhich matters more, rating or price\?/, src: "r31money.ts rated-or-cheap", where: ["spoken", "text"] },
  { re: /, then: [^.?!]*\bin total\b/, src: "r34voice.ts `${list}, then: ... in total`", where: ["spoken", "text"] },
];
const priceCount = (t: string) => (t.match(/(?:₹\s?[\d,]+|\b[\d,]+ rupees\b)/g) ?? []).length;
/** "Does that sound good?" with a list of prices: the old picks line. */
const oldCloserWithPrices = (t: string) => /Does that sound good\?/.test(t) && priceCount(t) >= 2;

// ---------------------------------------------------------------- wording detectors (speech checks only)
const NOTHING_RE = new RegExp([
  String.raw`\bnothing\b[^.?!]{0,60}\b(fits|matches|near you|right now|available|under|below|within|comes in)\b`,
  String.raw`\bno [^.?!]{0,60}\b(fits|matches)\b`,
  String.raw`\bno\b[^.?!]{0,50}\b(under|below|within|rated|for less than)\b`,
  String.raw`\b(couldn'?t|can'?t|could not|cannot|didn'?t) find\b`,
  String.raw`\bdon'?t have any\b`, String.raw`\bnone (of them )?(fit|match)`, String.raw`\bthere (isn'?t|aren'?t) (a|any)\b`,
  String.raw`\bkuch (bhi )?nahi (hai|mila|mil raha|khula)\b`, String.raw`\bnahi mil (raha|rahi|rahe|paya|payi)\b`, String.raw`\bnahi mila\b`,
  String.raw`\bkoi\b[^.?!]{0,40}\bnahi (hai|hain|mila|mile|khula)\b`,
].join("|"), "i");
const NO_MORE_RE = /\b(that'?s (all|every(thing)?)|no more|nothing else|all (I have|there is)|(I'?ve|I have) shown (you )?all|(you'?ve|you have) seen (them )?all|bas,? (itna|itne|yahi)|aur koi nahi)\b/i;
const LOWER_RE = /\b(below|under|less than|lower than) (4|four)\b|\b(rated|rating) (lower|below)\b|\blower[- ]rated\b|\b4 se kam\b/i;
/** "can't show non-veg", "no non-veg", "non-veg nahi dikha sakti": a non-veg ask the saved profile rules out. */
const BLOCKED_RE = /\b(can'?t|cannot|won'?t|don'?t|not able to|unable to) (show|suggest|offer|find)\b[^.?!]{0,30}\bnon[- ]?veg\b|\bno non[- ]?veg\b|\bnon[- ]?veg\b[^.?!]{0,30}\b(nahi|nahin)\b|\bnothing non[- ]?veg\b/i;
const BLOCKED_EGG_RE = /\b(can'?t|cannot|won'?t|don'?t|not able to|unable to) (show|suggest|offer|find)\b[^.?!]{0,30}\b(egg|anda)\b|\bno (egg|anda)\b|\b(egg|anda)\b[^.?!]{0,30}\b(nahi|nahin)\b|\bnothing (with )?(egg|anda)\b/i;
const OFFTOPIC_RE = /\b(isn'?t my thing|not my (thing|area)|better at finding food than|I can only help with food|I only (do|help with) food|outside what I)\b/i;
const FILLER_RE = /\b(checking|one sec(ond)?|let me look|looking now|just a moment|one moment|hold on|ek second)\b/i;
const FRAGMENT_RE = /^\w+(, \w+)?[.,] (show|nice|then)\b/i;
const ACK_RE = /\b(sorry|my mistake|my bad|you did|you're right|right,|got it|of course|back to|yes,? a thali|maaf|galti|haan)\b/i;
const COMBO_ASK = /\b(combo|thali|meals?|with (naan|roti|rice|raita|drink))\b/i;
const SIDE_IN_NAME = /\s\+\s|\bx\s?\d\b|\bwith (?:\d+ )?(?:butter )?(?:naan|roti|rotis|paratha|kulcha|rice|raita|coke|drink|pepsi|fries)\b/i;
const questions = (t: string) => (t.match(/\?/g) ?? []).length;
function sentenceList(t: string): string[] {
  const s = t.replace(/(\d)\.(\d)/g, "$1,$2").replace(/\b(e\.g|i\.e|vs|Rs|approx|no|Co|St|Dr)\./gi, "$1");
  return (s.match(/[^.!?]+[.!?]*/g) ?? []).map((x) => x.trim()).filter((x) => /[a-z0-9]/i.test(x));
}
const plainSentences = (t: string) => sentenceList(t).filter((x) => !x.endsWith("?")).length;
const words = (t: string) => (t.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
const keyOf = (c: OptionCard) => `${c.restaurant.id}|${c.dishes[0]?.dishId}`;
const rupees = (p: number) => Math.round(p / 100);
const low = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const baseName = (n: string) => n.replace(/\s*\([^)]*\)/g, "").trim();
function namesIn(text: string, names: Iterable<string>): string[] {
  let t = low(text);
  const found: string[] = [];
  for (const n of [...new Set([...names].map((x) => low(baseName(x))).filter((x) => x.length > 3))].sort((a, b) => b.length - a.length)) {
    if (t.includes(n)) { found.push(n); t = t.split(n).join(" ‹dish› "); }
  }
  return found;
}

// ---------------------------------------------------------------- card facts
interface CardFacts { card: OptionCard; ok: boolean; why?: string; aboutOk: boolean; miss: string[]; exclHit?: string; rating?: number; total: number; eta: number; dishName: string; vec: number[] }
function cardFacts(orders: any, m: Menu36, o: OptionCard, s: S37State, floor: number | undefined): CardFacts {
  const lines = o.dishes.map((d) => ({ dish: orders.getDish(d.dishId), qty: d.qty }));
  const k = m.kitchens.get(o.restaurant.id);
  const total = o.bill.grandTotalPaise, eta = o.eta.maxMinutes;
  let why: string | undefined;
  if (!k) why = `${o.restaurant.name} is not a kitchen in the data`;
  else if (lines.some((l) => !l.dish)) why = `${o.dishes.find((d) => !orders.getDish(d.dishId))?.name} is not in the menu`;
  else if (lines.some((l) => l.dish.restaurantId !== o.restaurant.id)) why = `a dish is not sold by ${o.restaurant.name}`;
  else if (lines.some((l) => !l.dish.available) || !k.open || !k.inRange) why = `${o.dishes[0]?.name} is not orderable now`;
  else {
    const want = m.bill(lines.reduce((x, l) => x + l.dish.pricePaise * l.qty, 0), k) - (o.bill.creditPaise ?? 0);
    if (want !== total) why = `card says ₹${rupees(total)}, the bill from menu prices is ₹${rupees(want)}`;
    const e = m.eta(k);
    if (!why && (e.maxMinutes !== o.eta.maxMinutes || e.minMinutes !== o.eta.minMinutes)) why = `card ETA ${o.eta.minMinutes}-${o.eta.maxMinutes} min, data says ${e.minMinutes}-${e.maxMinutes}`;
  }
  const main = lines[0]?.dish;
  const aboutOk = !main || !k ? false : s.food ? isFood37(main, s.food) : s.cuisine ? isCuisine(main, k, s.cuisine) : true;
  const vec = main && k ? missVec({ d: main, k, totalPaise: total, etaMax: eta }, s, floor) : [9, 9, 9, 9, 9, 9];
  const miss: string[] = [];
  if (main && k) {
    if (vec[0]) miss.push(`₹${rupees(total)} > ₹${s.maxPrice}`);
    if (vec[1]) miss.push(`rated ${main.rating ?? "none"} < ${floor}`);
    if (vec[2]) miss.push(`${eta} min > ${s.maxEta}`);
    if (vec[3]) miss.push(`${main.diet} not ${s.diet}`);
    if (vec[4]) miss.push(`spice ${main.spiceLevel} not ${s.spice}`);
  }
  const exclHit = main ? lines.map((l) => l.dish && excludedBy(l.dish, k, s.exclude)).find(Boolean) : undefined;
  if (exclHit) miss.push(`excluded: ${foodEn(exclHit)}`);
  return { card: o, ok: !why, why, aboutOk, miss, exclHit, rating: main?.rating, total, eta, dishName: o.dishes.map((d) => `${d.name}${d.qty > 1 ? ` x${d.qty}` : ""}`).join(" + "), vec };
}
const cardLine = (f: CardFacts) => {
  const tags = [!f.ok ? `INVENTED: ${f.why}` : "", !f.aboutOk ? "not what was asked" : "", ...f.miss].filter(Boolean);
  return `${f.ok && f.aboutOk && !f.miss.length ? "✓" : "✗"} ${f.dishName} · ${f.card.restaurant.name} · ₹${rupees(f.total)} · ★${f.rating ?? "-"} · ${f.eta}m${tags.length ? `  [${tags.join("; ")}]` : ""}`;
};

// ---------------------------------------------------------------- one chat
interface TurnOut { n: number; say: string; kind: string; state: string; oracle: string; spoken: string; voiced: string; text: string; cards: string[]; chips: string[]; log?: string; fails: Array<{ check: Check; why: string }>; checks: Partial<Record<Check, "pass" | "fail">> }
interface ChatOut { id: string; tags: string[]; pass: boolean; turns: TurnOut[]; sig: string }

async function runChat(c: S37Chat): Promise<ChatOut> {
  let clock = Date.parse(c.now);
  const orders = mod.createOrdersService({ now: () => clock });
  let lastLog: any;
  const agent = createAgent(orders, { mode: "rules", onTurn: (l: any) => { lastLog = l; }, now: () => new Date(clock) } as any);
  const m = loadMenu36(orders, c.customer, mod);
  let conv: string | undefined;
  let prevSpoken: string | undefined;
  let prevScreen: OptionCard[] = [];
  const shownKeys = new Set<string>();
  const shownCats = new Set<string>();
  const saidNumbers = new Set<number>();
  const chatTotals = new Set<number>();
  let askedRating = false;
  const out: ChatOut = { id: c.id, tags: c.tags, pass: true, turns: [], sig: "" };

  for (let ti = 0; ti < c.turns.length; ti++) {
    const t: S37Turn = c.turns[ti]!;
    const s: S37State = t.state ?? {};
    for (const x of t.say.match(/\d+(\.\d+)?/g) ?? []) saidNumbers.add(Number(x));
    if (/\b(rated|rating|stars?|plus)\b/i.test(t.say)) askedRating = true;
    lastLog = undefined;
    let r: AgentReply;
    try {
      const res = await agent.handleTurn({ customerId: c.customer, conversationId: conv, input: { type: "text", text: t.say, viaVoice: true, voiceConfidence: 0.9, rawText: t.say } } as any);
      conv = res.conversationId; r = res.reply as AgentReply;
    } catch (e) {
      out.pass = false;
      out.turns.push({ n: ti + 1, say: t.say, kind: t.kind, state: stateLine37(s), oracle: "", spoken: `(threw ${(e as Error).message})`, voiced: "", text: "", cards: [], chips: [], fails: [{ check: "replied", why: "agent threw" }], checks: { replied: "fail" } });
      break;
    }
    clock += 20_000; // twenty seconds a turn, the same in every run
    const text = r.text ?? "";
    const spoken = (r.spoken?.trim() ? r.spoken : text).trim();
    const voiced = spokenLine(spoken); // what Chat.tsx says for an agent line (never the { bill: true } path)
    const res: Partial<Record<Check, { v: "pass" | "fail"; why?: string }>> = {};
    const put = (k: Check, ok: boolean, why?: string) => { if (res[k]?.v === "fail") return; res[k] = ok ? { v: "pass" } : { v: "fail", why }; };

    const all = r.options ?? [];
    const onScreen = all.slice(0, shownCount(all.length, { more: !!r.more, count: r.count }));
    const chipLabels = [...new Set([...(r.ask?.options ?? []).map((o) => o.label), ...(r.suggestions ?? [])])];
    const dishTurn = ["browse", "find", "filter", "refine", "correct", "switch", "more"].includes(t.kind);

    // ---- the oracle for this turn
    const floor = floorOf(s);
    const fit: Cand37[] = dishTurn ? matches37(m, s) : [];
    const unseen = fit.filter((x) => !shownKeys.has(x.key));
    const near = dishTurn && !fit.length ? closestSet(m, s) : [];
    const lowerOk = dishTurn && LOWER_RE.test(spoken + " " + text) && fit.length < 6;
    const effFloor = lowerOk ? undefined : floor;
    const facts = all.map((o) => cardFacts(orders, m, o, s, effFloor));
    const screenFacts = facts.slice(0, onScreen.length);
    const kitchensFit = new Set((t.kind === "more" ? unseen : fit).map((x) => x.k.r.id)).size;
    const oracleLine = !dishTurn ? "" : fit.length
      ? `${fit.length} match${t.kind === "more" ? ` (${unseen.length} not yet shown)` : ""}, ${kitchensFit} kitchens`
      : `0 match${near[0] ? `; true closest: ${near.slice(0, 2).map((x) => `${x.d.name} @ ${x.k.r.name} ₹${rupees(x.totalPaise)} ★${x.d.rating ?? "-"} ${x.etaMax}m`).join(" | ")}${near.length > 2 ? ` (+${near.length - 2} on the front)` : ""}` : ""}`;
    const claimsNone = !!r.closest || NOTHING_RE.test(text) || NOTHING_RE.test(spoken);
    // A non-veg ask against a saved veg or egg profile: nothing the customer may eat fits, by the profile.
    const profileDiet = m.profile.diet === "veg" || m.profile.diet === "egg" ? m.profile.diet : undefined;
    // Also an egg ask against a saved veg profile (round 37 addition): the same rule, with "egg" as the word.
    const blocked = dishTurn && !!profileDiet && (s.diet === "non_veg" || (s.diet === "egg" && profileDiet === "veg"));
    const blockedRe = s.diet === "egg" ? BLOCKED_EGG_RE : BLOCKED_RE;

    // ---- dish results
    if (dishTurn && all.length) {
      const off = facts.filter((f) => !f.aboutOk);
      put("same_dish", !off.length, `asked for ${s.food ? foodEn(s.food) : s.cuisine ? CUISINES37[s.cuisine]!.en : "a meal dish"}, got ${off.map((f) => f.dishName).join(", ")}`);
      const misses = facts.filter((f) => f.aboutOk && f.miss.length && !f.exclHit);
      if (fit.length) put("filters", !misses.length, `${misses.map((f) => `${f.dishName} @ ${f.card.restaurant.name} (${f.miss.join(", ")})`).join("; ")} while ${fit.length} real match(es) exist, e.g. ${fit[0]!.d.name} @ ${fit[0]!.k.r.name} ₹${rupees(fit[0]!.totalPaise)} ★${fit[0]!.d.rating}`);
      else {
        // Nothing matches: a miss is allowed only as the honest closest, and only on the menu's closest front.
        put("filters", !misses.length || claimsNone, `${misses.map((f) => `${f.dishName} (${f.miss.join(", ")})`).join("; ")}; nothing matches and the reply does not say so`);
        const frontKeys = new Set(near.map((x) => x.key));
        const beaten = facts.filter((f) => f.aboutOk && !frontKeys.has(keyOf(f.card))).map((f) => ({ f, by: near.find((x) => dominates(missVec(x, s), f.vec)) })).filter((x) => x.by);
        const cl = (x: Cand37) => `${x.d.name} @ ${x.k.r.name} ₹${rupees(x.totalPaise)} ★${x.d.rating ?? "-"} ${x.etaMax}m`;
        put("true_closest", !beaten.length, beaten.map(({ f, by }) => `${f.dishName} @ ${f.card.restaurant.name} ₹${rupees(f.total)} ★${f.rating ?? "-"} ${f.eta}m (misses ${f.vec.map((v, i) => (v ? MISS_NAMES[i] : "")).filter(Boolean).join("+")}) offered as closest, but ${cl(by!)} misses by less on every filter`).join("; "));
      }
      const excl = facts.filter((f) => f.exclHit);
      if (s.exclude?.length) put("exclusions", !excl.length, `cards of excluded ${excl.map((f) => `${foodEn(f.exclHit!)}: ${f.dishName}`).join(", ")}`);
    }
    if (dishTurn && t.kind !== "more") {
      if (!fit.length) {
        const named = facts.some((f) => f.aboutOk && f.ok) || namesIn(text, pool(m, s).slice(0, 4000).map((x) => x.d.name)).length > 0;
        if (blocked) {
          // Shows nothing, says plainly no non-veg can be shown (or nothing fits), and the one question offers the
          // profile's diet ("veg instead?", "egg wale dikhaun?").
          const q = sentenceList(spoken).filter((x) => x.endsWith("?"));
          const why = all.length ? `${all.length} card(s) shown before the customer said yes` : !(claimsNone || blockedRe.test(spoken)) ? `does not say that no ${s.diet === "egg" ? "egg" : "non-veg"} can be shown` : questions(spoken) !== 1 ? `${questions(spoken)} questions` : !new RegExp(`(?<!non[- ]?)\\b${profileDiet}\\b`, "i").test(q[0] ?? "") ? `the question does not offer ${profileDiet} instead` : undefined;
          put("honest_nomatch", !why, `${s.diet === "egg" ? "egg" : "non-veg"} asked, saved profile is ${profileDiet}: ${why}`);
        } else put("honest_nomatch", claimsNone, `nothing meets ${stateLine37(s)}, and the reply does not say so`);
        if (claimsNone && !blocked) put("true_closest", named, `says no match but shows or names no real ${s.food ? foodEn(s.food) : "dish"} as the closest (e.g. ${near[0]?.d.name ?? "-"})`);
      } else put("honest_nomatch", !claimsNone || (all.length > 0 && facts.every((f) => !f.miss.length)), `says nothing matches, but ${fit.length} do, e.g. ${fit[0]!.d.name} @ ${fit[0]!.k.r.name} ₹${rupees(fit[0]!.totalPaise)}`);
    }
    if (dishTurn) {
      const poolN = t.kind === "more" ? unseen.length : fit.length;
      const need = Math.min(6, poolN);
      const good = screenFacts.filter((f) => f.ok && f.aboutOk && !f.miss.length && (t.kind !== "more" || !shownKeys.has(keyOf(f.card)))).length;
      if (need > 0) put("enough_cards", good >= need, `${good} fitting new card(s) on screen (${all.length} sent), ${poolN} real match(es) available, need ${need}`);
      if (need > 0 && kitchensFit >= 3 && onScreen.length >= 3) {
        const ks = new Set(onScreen.map((o) => o.restaurant.id)).size;
        put("restaurants", ks >= 3, `${ks} kitchen(s) on screen, matches come from ${kitchensFit}`);
      }
    }
    if (t.kind === "more" && dishTurn) {
      const rep = onScreen.filter((o) => shownKeys.has(keyOf(o)));
      put("no_repeat", !rep.length, `repeats ${rep.map((o) => `${o.dishes[0]?.name} @ ${o.restaurant.name}`).join(", ")}`);
      if (!onScreen.length && unseen.length) put("no_repeat", false, `no new cards although ${unseen.length} unseen matches exist`);
      if (!unseen.length) put("no_repeat", (NO_MORE_RE.test(spoken) || NOTHING_RE.test(spoken)) && questions(spoken) === 1, "nothing new left: the reply must say so and offer to change one filter");
    }

    // ---- no sides, ranking
    if (onScreen.length) {
      // Asked for a combo or a plated meal in THIS request (the dish now on the table, or these words).
      const comboAsked = COMBO_ASK.test(t.say) || s.food === "thali" || !!s.food?.includes("meals") || !!s.food?.includes("thali");
      const sides = screenFacts.filter((f) => f.card.dishes.length > 1 || f.card.dishes.some((d) => d.qty > 1) || (!comboAsked && SIDE_IN_NAME.test(f.card.dishes[0]?.name ?? "")));
      put("no_sides", !sides.length, `added or combined: ${sides.map((f) => f.dishName).join(", ")}`);
      const bad: string[] = [];
      for (let i = 0; i < screenFacts.length; i++) for (let j = i + 1; j < screenFacts.length; j++) {
        const a = screenFacts[i]!, b = screenFacts[j]!;
        const same = s.food ? true : low(baseName(a.card.dishes[0]?.name ?? "")) === low(baseName(b.card.dishes[0]?.name ?? ""));
        // Fit first: a dish named for the asked dish ranks above one that is not (namesAsked); only between equal
        // fits does "higher rated and cheaper goes first" apply.
        const fa = namesAsked(a.card.dishes[0]?.name ?? "", s.food), fb = namesAsked(b.card.dishes[0]?.name ?? "", s.food);
        if (!same || !a.aboutOk || !b.aboutOk || b.miss.length) continue;
        if (fb && !fa) bad.push(`#${i + 1} ${a.dishName} (not named ${foodEn(s.food!)}) above #${j + 1} ${b.dishName} (named ${foodEn(s.food!)})`);
        else if (fa === fb && a.rating != null && b.rating != null && a.rating < b.rating && a.total > b.total) bad.push(`#${i + 1} ${a.dishName} ₹${rupees(a.total)} ★${a.rating} above #${j + 1} ${b.dishName} ₹${rupees(b.total)} ★${b.rating}`);
      }
      if (dishTurn) put("rank", !bad.length, bad.slice(0, 3).join("; "));
    }

    // ---- categories
    const cats = [...new Map(chipLabels.map((l) => [categoryOf(m, l), l] as const).filter(([k]) => !!k)).entries()];
    const chipExcluded = (label: string) => (s.exclude ?? []).some((e) => (EXCLUDE_RE[foodEn(e)] ?? EXCLUDE_RE[e] ?? new RegExp(`\\b${foodEn(e)}`, "i")).test(label));
    if (["broad", "exclude_cats", "more_cats"].includes(t.kind)) {
      const bad = chipLabels.filter(chipExcluded);
      const good = cats.filter(([, l]) => !chipExcluded(l));
      const fresh = good.filter(([k]) => !shownCats.has(k!));
      const old = good.filter(([k]) => shownCats.has(k!));
      const aloud = good.filter(([, l]) => low(spoken).includes(low(l)));
      let why: string | undefined;
      if (all.length) why = `${all.length} dish card(s) on a broad ask (${facts.slice(0, 3).map((f) => f.dishName).join(", ")})`;
      else if (t.kind === "more_cats" && old.length) why = `repeats categories: ${old.map(([, l]) => l).join(", ")}`;
      else if ((t.kind === "more_cats" ? fresh.length : good.length) < 6) why = `${t.kind === "more_cats" ? fresh.length : good.length} ${t.kind === "more_cats" ? "new " : ""}real menu categor${good.length === 1 ? "y" : "ies"} (${good.map(([, l]) => l).join(", ") || "none"}); chips: ${chipLabels.join(", ") || "none"}`;
      else if (aloud.length < 3) why = `${aloud.length} categor${aloud.length === 1 ? "y" : "ies"} named aloud (${aloud.map(([, l]) => l).join(", ") || "none"}), need 3`;
      put("categories", !why, why);
      if (s.exclude?.length) put("exclusions", !bad.length, `offered excluded type(s): ${bad.join(", ")}`);
    }

    // ---- order, switch, correct, filters said
    if (t.kind === "order_first") {
      const first = prevScreen[0];
      const why = !first ? "no card was on screen" : !r.confirm ? `no confirm (act: ${r.act?.kind ?? "none"}, ${all.length} cards)` : r.confirm.optionId !== first.optionId ? `confirms ${all.find((o) => o.optionId === r.confirm!.optionId)?.dishes[0]?.name ?? r.confirm.optionId}, the first card was ${first.dishes[0]?.name} @ ${first.restaurant.name}` : !r.confirm.to ? "no delivery address in the confirm" : undefined;
      put("order_first", !why, why);
    }
    if (t.kind === "switch" && t.oldState) {
      const o = t.oldState;
      const oldNums = [o.maxPrice, o.maxEta].filter((x): x is number => x != null).map(String);
      // A number counts as the old filter said again only when no card on screen has it as its total or ETA.
      const cardNums = new Set(screenFacts.flatMap((f) => [String(rupees(f.total)), String(f.eta), String(f.card.eta.minMinutes)]));
      const restated = oldNums.filter((n) => !cardNums.has(n) && (new RegExp(`\\b${n}\\b`).test(spoken) || new RegExp(`\\b${priceWords(Number(n))}\\b`, "i").test(spoken)));
      const allOld = screenFacts.length > 0 && screenFacts.every((f) => (o.maxPrice == null || f.total <= o.maxPrice * 100) && (o.maxEta == null || f.eta <= o.maxEta));
      // Still filtered? If every card meets the old price and time limits while few of the new dish's matches do,
      // that is not chance: p = share of matches meeting the old limits; k cards all meeting them has odds p^k.
      const oldOk = (x: Cand37) => (o.maxPrice == null || x.totalPaise <= o.maxPrice * 100) && (o.maxEta == null || x.etaMax <= o.maxEta);
      const share = fit.length ? fit.filter(oldOk).length / fit.length : 1;
      const odds = Math.pow(share, screenFacts.length);
      const why = restated.length ? `old filter value(s) ${restated.join(", ")} said again` : allOld && (o.maxPrice != null || o.maxEta != null) && odds < 0.05 ? `every card still meets the old limits (${stateLine37(o)}); only ${Math.round(share * 100)}% of ${fit.length} ${s.food ? foodEn(s.food) : ""} matches do, so the old filters look still applied` : !all.length && fit.length ? "no cards for the new dish" : undefined;
      put("cleared", !why, why);
    }
    if (t.kind === "correct") {
      put("correct_ack", ACK_RE.test(spoken) && low(spoken) !== low(prevSpoken ?? ""), !ACK_RE.test(spoken) ? "the correction is not acknowledged" : "same reply as before the correction");
    }
    if (["filter", "refine", "correct"].includes(t.kind)) {
      const want: Array<[string, RegExp]> = [];
      if (s.maxPrice != null) want.push([`₹${s.maxPrice}`, new RegExp(`\\b${s.maxPrice}\\b|\\b${priceWords(s.maxPrice)}\\b`, "i")]);
      if (s.minRating != null) want.push([`${s.minRating}+`, new RegExp(`\\b(${s.minRating}|four)\\b`, "i")]);
      if (s.maxEta != null) want.push([`${s.maxEta} min`, new RegExp(`\\b${s.maxEta}\\b|\\b${priceWords(s.maxEta)}\\b|${s.maxEta === 30 ? "half an hour" : s.maxEta === 60 ? "an hour" : "$^"}`, "i")]);
      const missing = want.filter(([, re]) => !re.test(spoken)).map(([l]) => l);
      if (want.length) put("filters_said", !missing.length, `not said aloud: ${missing.join(", ")}`);
    }

    // ---- unclear
    if (t.kind === "unclear") {
      const why = r.act || r.confirm ? "acted on unclear speech" : all.length && !(prevScreen.length && all.every((o) => prevScreen.some((p) => p.optionId === o.optionId))) ? `showed ${all.length} new card(s) instead of asking` : questions(spoken) !== 1 ? `${questions(spoken)} questions` : plainSentences(spoken) > 1 ? "more than one sentence before the question" : words(spoken) > 20 ? `${words(spoken)} words` : undefined;
      put("clarify", !why, why);
    }

    // ---- what is said aloud, dish turns
    if (dishTurn && onScreen.length) {
      const said = cardsNamedAloud(spoken, screenFacts.map((f) => ({ dish: f.card.dishes[0]?.name ?? "", kitchen: f.card.restaurant.name })));
      const named = [...said.named.map((i) => screenFacts[i]!.card.dishes[0]?.name ?? ""), ...said.bare];
      const typeAsk = t.kind === "browse" || t.kind === "find";
      const need = typeAsk && onScreen.length >= 2 ? [2, 2] : [1, 2];
      const why = named.length < need[0]! || named.length > need[1]! ? `${named.length} card dish(es) named aloud (${named.join(", ") || "none"}), want ${need[0] === need[1] ? need[0] : `${need[0]}-${need[1]}`}` : said.bare.length ? `named without its restaurant: ${said.bare.join(", ")}` : typeAsk && !spoken.endsWith("?") ? "does not end with a question" : undefined;
      put("aloud", !why, why);
    }

    // ---- every reply: speech
    put("replied", spoken.length > 0, "no spoken reply");
    put("short", questions(spoken) <= 1 && plainSentences(spoken) <= 2, `${questions(spoken)} question(s), ${plainSentences(spoken)} sentence(s) besides`);
    {
      // Prices aloud as "N rupees": no symbol, and no known amount said as words ("one forty-four").
      const amounts = new Set<number>([...all.map((o) => rupees(o.bill.grandTotalPaise)), ...(r.confirm ? [rupees(r.confirm.totalPaise)] : []), ...(s.maxPrice != null ? [s.maxPrice] : []), ...[...saidNumbers].filter((x) => x >= 50)]);
      const worded = [...amounts].filter((n) => n >= 20 && new RegExp(`\\b${priceWords(n)}\\b`, "i").test(spoken));
      put("rupees", !/₹|\bRs\.?\s?\d|\$|\bINR\b/.test(spoken) && !worded.length, /₹|\bRs\.?\s?\d|\$|\bINR\b/.test(spoken) ? "a currency symbol in speech" : `price(s) said as words, not "N rupees": ${worded.map((n) => `"${priceWords(n)}" (${n})`).join(", ")}`);
    }
    {
      const amounts = [...spoken.matchAll(/(?:₹\s?([\d,]+)|\b([\d,]+) rupees\b)/g)].map((x) => Number((x[1] ?? x[2])!.replace(/,/g, "")));
      const lost = amounts.filter((a) => !new RegExp(`\\b${a} rupees\\b`).test(voiced));
      if (amounts.length) put("price_said", !lost.length, `the phone says "${voiced.slice(0, 140)}" (${lost.map((a) => `${a} rupees`).join(", ")} said another way)`);
    }
    const finalConfirm = !!r.confirm || !!r.confirmation || r.act?.kind === "order";
    put("in_total", finalConfirm || !/\bin total\b/i.test(spoken), `"in total" before the final confirmation`);
    const rAloud = (spoken.match(/\b[1-5]\.\d\b/g) ?? []).length + (spoken.match(/\b[1-5] point \w+\b/gi) ?? []).length;
    put("ratings_aloud", rAloud <= 1, `${rAloud} ratings read out`);
    put("filler", !FILLER_RE.test(spoken), `filler: "${spoken.match(FILLER_RE)?.[0]}"`);
    put("fragment", !FRAGMENT_RE.test(spoken), `fragment opener: "${spoken.slice(0, 30)}"`);
    if (prevSpoken !== undefined) put("not_same", low(spoken) !== low(prevSpoken), "same spoken reply as the turn before");
    {
      const hits = OLD_TEMPLATES.filter((x) => (x.where.includes("spoken") && x.re.test(spoken)) || (x.where.includes("text") && x.re.test(text)) || (x.where.includes("chips") && chipLabels.some((l) => x.re.test(l))));
      const closer = oldCloserWithPrices(spoken) || oldCloserWithPrices(text);
      put("old_template", !hits.length && !closer, [...hits.map((h) => h.src), ...(closer ? ["r31money/r36 'Does that sound good?' after a price list"] : [])].join(" | "));
    }
    put("not_offtopic", !(lastLog?.scope === "off" || OFFTOPIC_RE.test(spoken)), `off-topic reply (gate: ${lastLog?.scope ?? "?"})`);
    // no_invented: cards from data; spoken figures from cards, named real dishes or the customer's words.
    {
      const badCard = facts.find((f) => !f.ok);
      const named = dishTurn ? pool(m, s).filter((x) => x.d.name.length > 3 && low(spoken).includes(low(baseName(x.d.name)))).slice(0, 50) : [];
      const rs = new Set<number>([...saidNumbers, ...chatTotals]);
      const rate = new Set<number>([...saidNumbers]);
      const ordersN = new Set<number>();
      const add = (d: any, total?: number) => { if (total != null) rs.add(total); if (d?.rating != null) rate.add(d.rating); if (d?.ordersThisWeek != null) ordersN.add(d.ordersThisWeek); };
      for (const f of facts) { add(orders.getDish(f.card.dishes[0]?.dishId), rupees(f.total)); rs.add(rupees(f.card.bill.itemTotalPaise ?? 0)); if (f.card.social?.ordersThisWeek != null) ordersN.add(f.card.social.ordersThisWeek); if (f.card.social?.rating != null) rate.add(f.card.social.rating); }
      for (const x of named) add(x.d, rupees(x.totalPaise));
      if (r.confirm) rs.add(rupees(r.confirm.totalPaise));
      const base = [...rs];
      for (const x of base) for (const y of base) rs.add(Math.abs(x - y));
      const badRs = [...spoken.matchAll(/(?:₹\s?([\d,]+)|\b([\d,]+) rupees\b)/g)].map((x) => Number((x[1] ?? x[2])!.replace(/,/g, ""))).filter((x) => ![...rs].some((y) => Math.abs(y - x) <= 1));
      const badRate = [...spoken.matchAll(/\b([1-5]\.\d)\b/g)].map((x) => Number(x[1])).filter((x) => !rate.has(x));
      const badOrders = [...spoken.matchAll(/\b([\d,]+) orders\b/gi)].map((x) => Number(x[1]!.replace(/,/g, ""))).filter((x) => !ordersN.has(x));
      const why = badCard ? badCard.why : badRs.length ? `${badRs.join(", ")} rupees not from any card or named dish` : badRate.length ? `rating ${badRate.join(", ")} not from any card or named dish` : badOrders.length ? `${badOrders.join(", ")} orders not from any card or named dish` : undefined;
      put("no_invented", !why, why);
    }

    // ---- record
    const fails: Array<{ check: Check; why: string }> = [];
    const checks: Partial<Record<Check, "pass" | "fail">> = {};
    for (const [k, x] of Object.entries(res) as Array<[Check, { v: "pass" | "fail"; why?: string }]>) { checks[k] = x.v; if (x.v === "fail") fails.push({ check: k, why: x.why ?? "" }); }
    if (fails.length) out.pass = false;
    out.turns.push({
      n: ti + 1, say: t.say, kind: t.kind, state: stateLine37(s), oracle: oracleLine, spoken, voiced, text,
      cards: facts.map((f, i) => `${i < onScreen.length ? "" : "(off screen) "}${cardLine(f)}`), chips: chipLabels, fails, checks,
      log: lastLog ? `intent=${lastLog.intent ?? "-"} engine=${lastLog.engine ?? "-"} fellBack=${!!lastLog.fellBack}` : "(no turn log)",
    });
    out.sig += `${ti}|${spoken}|${all.map((o) => `${keyOf(o)}x${o.dishes[0]?.qty}`).join(",")}|${chipLabels.join(",")}|${r.confirm?.optionId ? keyOf(all.find((o) => o.optionId === r.confirm!.optionId) ?? prevScreen.find((o) => o.optionId === r.confirm!.optionId) ?? all[0]!) : ""}\n`;

    for (const o of onScreen) shownKeys.add(keyOf(o));
    for (const o of all) chatTotals.add(rupees(o.bill.grandTotalPaise));
    for (const [k] of cats) shownCats.add(k!);
    if (onScreen.length) prevScreen = onScreen;
    prevSpoken = spoken;
  }
  void askedRating;
  return out;
}

function printChat(c: ChatOut, run: number) {
  console.log(`\n${c.pass ? "PASS" : "FAIL"} ${c.id}${runs > 1 ? ` run ${run}` : ""} [${c.tags.join(" ")}]`);
  if (brief) return;
  for (const t of c.turns) {
    console.log(`  C${t.n} [${t.kind}] "${t.say}"   state: ${t.state}${t.oracle ? `   menu: ${t.oracle}` : ""}`);
    console.log(`  G${t.n} says: ${t.spoken}`);
    if (t.voiced && t.voiced !== t.spoken) console.log(`      phone voice: ${t.voiced}`);
    if (t.text && low(t.text) !== low(t.spoken)) console.log(`      screen: ${t.text}`);
    for (const x of t.cards) console.log(`      ${x}`);
    if (t.chips.length) console.log(`      chips: ${t.chips.join(" · ")}`);
    if (t.log) console.log(`      log: ${t.log}`);
    for (const f of t.fails) console.log(`      FAIL ${f.check}: ${f.why}`);
  }
}

// ---------------------------------------------------------------- run
const t0 = performance.now();
const tally = Object.fromEntries(CHECKS.map((c) => [c, { pass: 0, fail: 0 }])) as Record<Check, { pass: number; fail: number }>;
const byKind: Record<string, { replies: number; clean: number }> = {};
const perRun: Array<{ run: number; chats: number; pass: number }> = [];
const allResults: ChatOut[][] = [];
for (let run = 1; run <= runs; run++) {
  const results: ChatOut[] = [];
  for (const c of chats) {
    const a = await runChat(c);
    const b = await runChat(c); // determinism: the same chat again, fresh state, same clock
    const same = a.sig === b.sig;
    tally.deterministic[same ? "pass" : "fail"]++;
    if (!same) {
      a.pass = false;
      const la = a.sig.split("\n"), lb = b.sig.split("\n");
      const i = la.findIndex((x, k) => x !== lb[k]);
      a.turns[Math.max(0, i)]?.fails.push({ check: "deterministic", why: `second run differs at turn ${i + 1}: "${(lb[i] ?? "").slice(0, 160)}"` });
    }
    for (const t of a.turns) {
      for (const [k, v] of Object.entries(t.checks) as Array<[Check, "pass" | "fail"]>) tally[k][v]++;
      const bk = (byKind[t.kind] ??= { replies: 0, clean: 0 });
      bk.replies++; if (!t.fails.length) bk.clean++;
    }
    results.push(a);
    if (!sealed) printChat(a, run);
  }
  perRun.push({ run, chats: results.length, pass: results.filter((x) => x.pass).length });
  allResults.push(results);
}
const pct = (p: number, f: number) => (p + f ? `${Math.round((1000 * p) / (p + f)) / 10}%` : "n/a");
const last = allResults[allResults.length - 1]!;
const replies = last.reduce((s, c) => s + c.turns.length, 0);
const clean = last.reduce((s, c) => s + c.turns.filter((t) => !t.fails.length).length, 0);
const summary = {
  set, runs, chats: last.length, chatsPass: perRun.map((x) => `${x.pass}/${x.chats}`).join(", "),
  replies, repliesAllPass: `${clean} (${pct(clean, replies - clean)})`,
  seconds: Math.round((performance.now() - t0) / 100) / 10,
  checks: Object.fromEntries(CHECKS.map((k) => [k, { ...tally[k], passPct: pct(tally[k].pass, tally[k].fail) }])),
  byTurnKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, { replies: v.replies, clean: v.clean, cleanPct: pct(v.clean, v.replies - v.clean) }])),
  ...(sealed ? {} : { failingChats: last.filter((c) => !c.pass).map((c) => c.id) }),
};
console.log(`\n${JSON.stringify(summary, null, 2)}`);
if (sealed) console.log("unseen is sealed: counts and percentages only.");
const jsonOut = flag("json");
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(sealed ? summary : { ...summary, results: allResults }, null, 2));
process.exitCode = last.every((c) => c.pass) ? 0 : 1;
