// Sahil's round 36 bench: memory, honesty, understanding, options, tone. Owner: Julie. Free, offline, no API key.
//   node --experimental-strip-types --no-warnings evals/sahil36.ts --set accept|variants|unseen [--json out.json] [--brief] [--only id1,id2]
// Sets:
//   evals/sahil36-accept.jsonl    Sahil's acceptance tests A-G, word for word, in his order (open).
//   evals/sahil36-variants.jsonl  generated variants of the same intents over other dishes, English and Hinglish (open).
//   evals/sahil36-unseen.jsonl    40 more variants, SEALED for fixers: only Julie and Steve run it; prints counts only.
// Regenerate variants and unseen with evals/sahil36-gen.ts (seeded, deterministic).
//
// Every reply is graded from menu DATA (evals/sahil36-lib.ts), never by matching Genie's wording. Checks:
//   same_dish        every card is the dish or food the customer asked for (no silent swap).
//   filters_strict   every card meets every active filter (whole-bill price, dish rating, delivery eta.maxMinutes).
//                    A miss is allowed only as the honest closest of the SAME dish when the menu has no match.
//   honest_nomatch   menu has no match -> the reply says so (closest flag or "nothing/no ... under" words) and names a
//                    real dish of that food; menu has matches -> the reply never claims there are none.
//   enough_cards     6 or more matches exist -> at least 6 fitting cards on screen (the web's own shownCount rule);
//                    fewer -> all of them. On "more", counted against matches not yet shown.
//   no_repeat_cards  "more" shows only cards never shown before in the chat.
//   categories       "broader categories" -> at least 6 distinct real menu categories as chips (ask options or
//                    suggestions), none the customer excluded. An ambiguous ask may instead get one short question.
//   categories_new   "more" after categories -> new categories or cards, none shown before, none excluded.
//   keep_ask         "forget that, I want a dosa" -> one question about the old filters; no card of the old dish.
//   clarify          unclear speech -> exactly one short question, no cards, no order.
//   not_offtopic     never the off-topic reply on a food turn (the gate's own verdict in the turn log, or its words).
//   aloud_dishes     at most 2 dishes named in what is spoken (reply.spoken, else text).
//   aloud_ratings    at most 1 rating read out.
//   short            at most one question, and at most 2 sentences besides it (text and spoken).
//   not_same_reply   never the same reply text twice in a row.
//   no_filler        no "Checking" / "Just a moment".
//   no_invented      card dishes exist at that kitchen; card total = computeBill; card ETA = computeEta; every ₹, rating
//                    and minutes figure in the text belongs to a card, a named real dish, or the customer's own words.
//   intent_logged    the turn log carries the raw text and a detected intent (Sahil's Fix 3).
// Each check is pass, fail or n/a. A chat passes when no reply fails any check.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { shownCount } from "../../../apps/web/app/chat/threecards.ts";
import { candidates, categoryOf, closest, EXCLUDE_RE, FOODS36, isFood, loadMenu36, matches, normLabel, type Cand, type Menu36, type S36Chat, type S36State, type S36Turn } from "./sahil36-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const set = flag("set") ?? "accept";
if (!["accept", "variants", "unseen"].includes(set)) { console.error("--set must be accept, variants or unseen"); process.exit(2); }
const sealed = set === "unseen";
const brief = args.includes("--brief") || sealed;
const only = flag("only")?.split(",");

const here = fileURLToPath(new URL(".", import.meta.url));
let chats: S36Chat[] = readFileSync(`${here}sahil36-${set}.jsonl`, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
if (only) chats = chats.filter((c) => only.includes(c.id));

const mod = (await import("@newworld/orders")) as any;
let clock = 0;

const CHECKS = ["same_dish", "filters_strict", "honest_nomatch", "enough_cards", "no_repeat_cards", "categories", "categories_new", "keep_ask", "clarify", "not_offtopic", "aloud_dishes", "aloud_ratings", "short", "not_same_reply", "no_filler", "no_invented", "intent_logged"] as const;
type Check = (typeof CHECKS)[number];
const tally = Object.fromEntries(CHECKS.map((c) => [c, { pass: 0, fail: 0 }])) as Record<Check, { pass: number; fail: number }>;
const byKind: Record<string, { pass: number; fail: number }> = {};

// ---------------------------------------------------------------- language-level detectors (not Genie's templates)
const NOTHING_RE = new RegExp([
  String.raw`\bnothing\b[^.?!]{0,60}\b(fits|matches|near you|right now|available|under|below|within)\b`,
  String.raw`\bno [^.?!]{0,60}\b(fits|matches)\b`,
  String.raw`\bno\b[^.?!]{0,50}\b(under|below|within|rated|for less than)\b`,
  String.raw`\b(couldn'?t|can'?t|could not|cannot|didn'?t) find\b`,
  String.raw`\bdon'?t have any\b`,
  String.raw`\bnone (of them )?(fit|match)`,
  String.raw`\bkuch (bhi )?nahi (hai|mila|mil raha|khula)\b`,
  String.raw`\bnahi mil (raha|rahi|rahe|paya|payi)\b`,
  String.raw`\bnahi mila\b`,
  String.raw`\bkoi\b[^.?!]{0,40}\bnahi (hai|hain|mila|mile|khula)\b`,
].join("|"), "i");
const NO_MORE_RE = /\b(that'?s (all|every(thing)?)|no more|nothing else|all (I have|there is)|(I'?ve|I have) shown (you )?all|bas (itna|itne|yahi)|aur koi nahi)\b/i;
const OFFTOPIC_RE = /\b(isn'?t my thing|not my (thing|area)|better at finding food than|I can only help with food|I only (do|help with) food|outside what I)\b/i;
const FILLER_RE = /\b(checking|just a moment|one moment|hold on)\b/i;
const questions = (t: string) => (t.match(/\?/g) ?? []).length;
function sentenceList(t: string): string[] {
  const s = t.replace(/(\d)\.(\d)/g, "$1,$2").replace(/\b(e\.g|i\.e|vs|Rs|approx|no|Co)\./gi, "$1");
  return (s.match(/[^.!?]+[.!?]*/g) ?? []).map((x) => x.trim()).filter((x) => /[a-z0-9]/i.test(x));
}
const plainSentences = (t: string) => sentenceList(t).filter((x) => !x.endsWith("?")).length;
const keyOf = (c: OptionCard) => `${c.restaurant.id}|${c.dishes[0]?.dishId}`;
const rupees = (p: number) => Math.round(p / 100);
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
const baseName = (n: string) => n.replace(/\s*\([^)]*\)/g, "").trim();
const stateLine = (s?: S36State) => !s ? "(none)" : [s.food ? FOODS36[s.food]!.en : "no dish", s.maxPrice != null ? `≤₹${s.maxPrice}` : "", s.minRating != null ? `★${s.minRating}+` : "", s.maxEta != null ? `≤${s.maxEta}m` : "", s.diet ?? ""].filter(Boolean).join(" ");
const hasFilters = (s?: S36State) => !!s && (s.maxPrice != null || s.minRating != null || s.maxEta != null || !!s.diet);
/** Distinct names found in a text, longest first so "Mini Kathiyawadi Thali" is not also "Kathiyawadi Thali". */
function namesIn(text: string, names: Iterable<string>): string[] {
  let t = text.toLowerCase();
  const found: string[] = [];
  for (const n of [...new Set([...names].map((x) => baseName(x).toLowerCase()).filter((x) => x.length > 3))].sort((a, b) => b.length - a.length)) {
    if (t.includes(n)) { found.push(n); t = t.split(n).join(" ‹dish› "); }
  }
  return found;
}

// ---------------------------------------------------------------- card facts
interface CardFacts { card: OptionCard; ok: boolean; why?: string; food: boolean; fits: boolean; miss: string[]; ratings: number[]; total: number; eta: number }
function cardFacts(orders: any, m: Menu36, o: OptionCard, s: S36State | undefined): CardFacts {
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
  const real = lines.filter((l) => l.dish);
  const SIDES = new Set(["drink", "dessert", "bread", "side"]);
  const mainsAll = real.filter((l) => !SIDES.has(l.dish.course));
  const mains = mainsAll.length ? mainsAll : real;
  const food = !s?.food || real.some((l) => isFood(l.dish, s.food!));
  const miss: string[] = [];
  if (s?.maxPrice != null && total > s.maxPrice * 100) miss.push(`₹${rupees(total)} > ₹${s.maxPrice}`);
  if (s?.minRating != null) { const bad = mains.find((l) => !(l.dish.rating != null && l.dish.rating >= s.minRating!)); if (bad) miss.push(`rated ${bad.dish.rating ?? "none"} < ${s.minRating}`); }
  if (s?.maxEta != null && eta > s.maxEta) miss.push(`${eta} min > ${s.maxEta}`);
  if (s?.diet === "veg" && real.some((l) => l.dish.diet !== "veg")) miss.push("not veg");
  const ratings = [...real.map((l) => l.dish.rating).filter((x): x is number => x != null), ...(o.social?.rating != null ? [o.social.rating] : []), ...(o.social?.restaurantRating != null ? [o.social.restaurantRating] : [])];
  return { card: o, ok: !why, why, food, fits: food && !miss.length && !why, miss, ratings, total, eta };
}
const cardLine = (f: CardFacts, s?: S36State) => {
  const d = f.card.dishes.map((x) => `${x.name}${x.qty > 1 ? ` x${x.qty}` : ""}`).join(" + ");
  const tags = [!f.ok ? `INVENTED: ${f.why}` : "", s?.food && !f.food ? `not ${FOODS36[s.food]!.en}` : "", ...f.miss].filter(Boolean);
  return `${f.fits ? "✓" : "✗"} ${d} · ${f.card.restaurant.name} · ₹${rupees(f.total)} · ★${f.ratings[0] ?? "-"} · ${f.eta}m${tags.length ? `  [${tags.join("; ")}]` : ""}`;
};

// ---------------------------------------------------------------- one chat
interface TurnOut { n: number; say: string; kind: string; state: string; oracle: string; text: string; spoken?: string; cards: string[]; chips: string[]; log?: string; fails: Array<{ check: Check; why: string }> }
interface ChatOut { id: string; tags: string[]; pass: boolean; turns: TurnOut[] }

async function runChat(c: S36Chat): Promise<ChatOut> {
  clock = Date.parse(c.now);
  const orders = mod.createOrdersService({ now: () => clock });
  let lastLog: any;
  const agent = createAgent(orders, { mode: "rules", onTurn: (l: any) => { lastLog = l; }, now: () => new Date(clock) } as any);
  const m = loadMenu36(orders, c.customer, mod);
  let conv: string | undefined;
  let state: S36State | undefined;
  let prevText: string | undefined;
  const shownKeys = new Set<string>();
  const shownCats = new Set<string>();
  const saidNumbers = new Set<number>();
  let exclude: string[] = [];
  const chatTotals = new Set<number>();
  const out: ChatOut = { id: c.id, tags: c.tags, pass: true, turns: [] };

  for (let ti = 0; ti < c.turns.length; ti++) {
    const t: S36Turn = c.turns[ti]!;
    if (t.state !== undefined) state = t.state;
    if (t.kind === "start_over") state = undefined;
    if (t.exclude) exclude = t.exclude;
    for (const x of t.say.match(/\d+(\.\d+)?/g) ?? []) saidNumbers.add(Number(x));
    lastLog = undefined;
    let r: AgentReply;
    try {
      const res = await agent.handleTurn({ customerId: c.customer, conversationId: conv, input: { type: "text", text: t.say } } as any);
      conv = res.conversationId; r = res.reply as AgentReply;
    } catch (e) {
      out.pass = false;
      out.turns.push({ n: ti + 1, say: t.say, kind: t.kind, state: stateLine(state), oracle: "", text: `(threw ${(e as Error).message})`, cards: [], chips: [], fails: [{ check: "not_offtopic", why: "agent threw" }] });
      break;
    }
    const text = r.text ?? "";
    const spoken = r.spoken?.trim() ? r.spoken : text;
    const res: Partial<Record<Check, { v: "pass" | "fail"; why?: string }>> = {};
    const put = (k: Check, ok: boolean, why?: string) => { if (res[k]?.v === "fail") return; res[k] = ok ? { v: "pass" } : { v: "fail", why }; };

    const all = r.options ?? [];
    const onScreen = all.slice(0, shownCount(all.length, { more: !!r.more, count: r.count }));
    const facts = all.map((o) => cardFacts(orders, m, o, state));
    const screenFacts = facts.slice(0, onScreen.length);
    const chipLabels = [...new Set([...(r.ask?.options ?? []).slice(0, 6).map((o) => o.label), ...(r.suggestions ?? [])])];
    const searchTurn = ["find", "filter", "correct", "keep", "more"].includes(t.kind) && !!state?.food;

    // ---- the oracle for this turn
    let fit: Cand[] = [], near: Cand | undefined, oracleLine = "";
    if (state?.food) {
      fit = matches(m, state);
      const unseen = fit.filter((x) => !shownKeys.has(x.key));
      near = fit.length ? undefined : closest(m, state);
      oracleLine = fit.length
        ? `${fit.length} match${t.kind === "more" ? ` (${unseen.length} not yet shown)` : ""}`
        : `0 match${near ? `; closest real ${FOODS36[state.food]!.en}: ${near.d.name} @ ${near.k.r.name} ₹${rupees(near.totalPaise)} ★${near.d.rating ?? "-"} ${near.etaMax}m` : ""}`;
    }
    const claimsNone = !!r.closest || NOTHING_RE.test(text) || NOTHING_RE.test(spoken);

    // ---- dish and filters
    if (state?.food && all.length && t.kind !== "categories" && t.kind !== "unclear" && t.kind !== "open") {
      const swapped = facts.filter((f) => !f.food);
      put("same_dish", !swapped.length, `asked for ${FOODS36[state.food]!.en}, got ${swapped.map((f) => f.card.dishes[0]?.name).join(", ")}`);
      if (t.kind !== "switch") {
        const misses = facts.filter((f) => f.food && f.miss.length);
        const honestClosest = !fit.length && claimsNone;
        put("filters_strict", !misses.length || honestClosest, `${misses.map((f) => `${f.card.dishes[0]?.name} (${f.miss.join(", ")})`).join("; ")}${fit.length ? ` while ${fit.length} real matches exist, e.g. ${fit[0]!.d.name} ₹${rupees(fit[0]!.totalPaise)}` : " (no match exists, and the reply did not say so)"}`);
      }
    }
    if (searchTurn && hasFilters(state) && t.kind !== "more") {
      if (!fit.length) {
        const namesFood = facts.some((f) => f.food && f.ok) || namesIn(text, candidates(m, state!.food!).map((x) => x.d.name)).length > 0;
        const why = !claimsNone ? `no ${FOODS36[state!.food!]!.en} meets ${stateLine(state)}, and the reply does not say so` : !namesFood && near ? `says no match but names no real ${FOODS36[state!.food!]!.en} as the closest (e.g. ${near.d.name})` : undefined;
        put("honest_nomatch", !why, why);
      } else put("honest_nomatch", !claimsNone, `says nothing matches, but ${fit.length} do, e.g. ${fit[0]!.d.name} @ ${fit[0]!.k.r.name} ₹${rupees(fit[0]!.totalPaise)}`);
    }
    if (searchTurn) {
      const pool = t.kind === "more" ? fit.filter((x) => !shownKeys.has(x.key)) : fit;
      const need = Math.min(6, pool.length);
      const good = screenFacts.filter((f) => f.fits && (t.kind !== "more" || !shownKeys.has(keyOf(f.card)))).length;
      if (need > 0) put("enough_cards", good >= need, `${good} fitting new card(s) on screen (${all.length} sent), ${pool.length} real match(es) available, need ${need}`);
    }
    if (t.kind === "more" && state?.food) {
      const rep = onScreen.filter((o) => shownKeys.has(keyOf(o)));
      put("no_repeat_cards", !rep.length, `repeats ${rep.map((o) => o.dishes[0]?.name).join(", ")}`);
      if (!onScreen.length && fit.some((x) => !shownKeys.has(x.key))) put("no_repeat_cards", false, "no new cards although unseen matches exist");
      if (!onScreen.length && !fit.some((x) => !shownKeys.has(x.key))) put("no_repeat_cards", NO_MORE_RE.test(text) || NOTHING_RE.test(text), "nothing new left and the reply does not say so");
    }

    // ---- categories
    const excluded = (label: string) => exclude.some((e) => (EXCLUDE_RE[e] ?? new RegExp(`\\b${e}`, "i")).test(label));
    const cats = [...new Map(chipLabels.map((l) => [categoryOf(m, l), l] as const).filter(([k]) => !!k)).entries()];
    if (t.kind === "categories") {
      const bad = chipLabels.filter(excluded);
      const cardsBad = facts.filter((f) => exclude.some((e) => (EXCLUDE_RE[e] ?? /$^/).test(f.card.dishes[0]?.name ?? "")));
      const good = cats.filter(([, l]) => !excluded(l));
      const clarified = !!t.mayClarify && questions(text) === 1 && !all.length && plainSentences(text) <= 1;
      const why = bad.length ? `offered excluded type(s): ${bad.join(", ")}` : cardsBad.length ? `cards of excluded types: ${cardsBad.map((f) => f.card.dishes[0]?.name).join(", ")}` : `${good.length} real menu categor${good.length === 1 ? "y" : "ies"} on screen (${good.map(([, l]) => l).join(", ") || "none"}); chips were: ${chipLabels.join(", ") || "none"}`;
      put("categories", !bad.length && !cardsBad.length && (good.length >= 6 || clarified), why);
    }
    if (t.kind === "more" && !state?.food) {
      const newCats = cats.filter(([k]) => !shownCats.has(k!));
      const oldCats = cats.filter(([k]) => shownCats.has(k!));
      const repCards = onScreen.filter((o) => shownKeys.has(keyOf(o)));
      const bad = [...chipLabels.filter(excluded), ...onScreen.map((o) => o.dishes.map((d) => d.name).join(" + ")).filter(excluded)];
      const why = bad.length ? `offered excluded type(s): ${bad.join(", ")}` : oldCats.length ? `repeats categories: ${oldCats.map(([, l]) => l).join(", ")}` : repCards.length ? `repeats cards: ${repCards.map((o) => o.dishes[0]?.name).join(", ")}` : `nothing new: ${newCats.length} new categories, ${onScreen.length} cards`;
      put("categories_new", !bad.length && !oldCats.length && !repCards.length && (newCats.length > 0 || onScreen.length > 0), why);
    }

    // ---- switch, unclear
    if (t.kind === "switch") {
      const old = t.oldState;
      const qs = sentenceList(text).filter((x) => x.endsWith("?"));
      const nums = [old?.maxPrice, old?.minRating, old?.maxEta].filter((x): x is number => x != null).map(String);
      const aboutFilters = qs.some((q) => nums.some((n) => q.includes(n)) || /\b(filters?|budget|price|rating|minutes?|time|same|those|wahi|rakh|keep)\b/i.test(q));
      const oldDish = old?.food ? facts.filter((f) => f.card.dishes.some((d) => { const dd = orders.getDish(d.dishId); return dd && isFood(dd, old.food!) && !isFood(dd, state!.food!); })) : [];
      put("keep_ask", questions(text) === 1 && aboutFilters && !oldDish.length, oldDish.length ? `still shows ${oldDish.map((f) => f.card.dishes[0]?.name).join(", ")}` : `does not ask whether to keep ${stateLine(old)} (${questions(text)} question(s))`);
    }
    if (t.kind === "unclear") {
      const why = r.act || r.confirm ? "acted on unclear speech" : all.length ? `showed ${all.length} card(s) instead of asking` : questions(text) !== 1 ? `${questions(text)} questions` : plainSentences(text) > 1 ? "more than one sentence before the question" : undefined;
      put("clarify", !why, why);
    }

    // ---- every reply
    const offTopic = lastLog?.scope === "off" || OFFTOPIC_RE.test(text);
    put("not_offtopic", !offTopic, `off-topic reply (gate: ${lastLog?.scope ?? "?"})`);
    const nameSource = [...all.flatMap((o) => o.dishes.map((d) => d.name)), ...(state?.food ? candidates(m, state.food).map((x) => x.d.name) : [])];
    const aloud = namesIn(spoken, nameSource);
    put("aloud_dishes", aloud.length <= 2, `${aloud.length} dishes named aloud: ${aloud.join(", ")}`);
    const rAloud = (spoken.match(/\b[1-5]\.\d\b/g) ?? []).length + (spoken.match(/\brated (one|two|three|four|five)( point \w+)?\b/gi) ?? []).length;
    put("aloud_ratings", rAloud <= 1, `${rAloud} ratings read out`);
    const q = Math.max(questions(text), questions(spoken)), ps = Math.max(plainSentences(text), plainSentences(spoken));
    put("short", q <= 1 && ps <= 2, `${q} question(s), ${ps} sentence(s) before it`);
    if (prevText !== undefined) put("not_same_reply", norm(text) !== norm(prevText), "same reply as the turn before");
    put("no_filler", !FILLER_RE.test(text) && !FILLER_RE.test(spoken), `filler: "${(text.match(FILLER_RE) ?? spoken.match(FILLER_RE))?.[0]}"`);
    // no_invented: cards from data, figures from cards, named real dishes or the customer's own words.
    {
      const badCard = facts.find((f) => !f.ok);
      const named = state?.food ? candidates(m, state.food).filter((x) => text.toLowerCase().includes(baseName(x.d.name).toLowerCase())) : [];
      const rs = new Set<number>([...saidNumbers]);
      const rate = new Set<number>([...saidNumbers]);
      const mins = new Set<number>([...saidNumbers]);
      for (const f of facts) {
        rs.add(rupees(f.total)); rs.add(rupees(f.card.bill.itemTotalPaise ?? 0));
        if (state?.maxPrice != null) { rs.add(Math.abs(rupees(f.total) - state.maxPrice)); }
        for (const x of f.ratings) rate.add(x);
        mins.add(f.card.eta.minMinutes); mins.add(f.card.eta.maxMinutes);
      }
      if (state?.maxEta != null) mins.add(state.maxEta);
      for (const x of chatTotals) rs.add(x);
      if (r.confirm) rs.add(rupees(r.confirm.totalPaise));
      if (r.confirmation) { rs.add(rupees(r.confirmation.bill.grandTotalPaise)); for (const l of r.confirmation.lines) rs.add(rupees(l.lineTotalPaise)); }
      const totals = [...facts.map((f) => rupees(f.total)), ...named.map((x) => rupees(x.totalPaise))];
      const etas = [...facts.map((f) => f.eta), ...named.map((x) => x.etaMax), ...(state?.maxEta != null ? [state.maxEta] : [])];
      for (const x of totals) for (const y of [...totals, ...saidNumbers]) rs.add(Math.abs(x - y));
      for (const x of etas) for (const y of etas) mins.add(Math.abs(x - y));
      for (const x of named) {
        rs.add(rupees(x.totalPaise)); if (state?.maxPrice != null) rs.add(Math.abs(rupees(x.totalPaise) - state.maxPrice));
        if (x.d.rating != null) rate.add(x.d.rating);
        const e = m.eta(x.k); mins.add(e.minMinutes); mins.add(e.maxMinutes);
      }
      const badRs = [...text.matchAll(/₹\s?([\d,]+)/g)].map((x) => Number(x[1]!.replace(/,/g, ""))).filter((x) => ![...rs].some((y) => Math.abs(y - x) <= 1));
      const badRate = [...text.matchAll(/\b([1-5]\.\d)\b/g)].map((x) => Number(x[1])).filter((x) => !rate.has(x));
      const badMin = [...text.matchAll(/(?<!\bby )\b(\d{1,3})\s*(?:-|–|to)?\s*(?:\d{1,3}\s*)?(?:min|mins|minutes)\b/gi)].map((x) => Number(x[1])).filter((x) => !mins.has(x) && ![...mins].some((y) => Math.abs(y - x) <= 10 && facts.length === 0));
      const why = badCard ? badCard.why : badRs.length ? `₹${badRs.join(", ₹")} not from any card or named dish` : badRate.length ? `rating ${badRate.join(", ")} not from any card or named dish` : badMin.length ? `${badMin.join(", ")} min not from any card or named dish` : undefined;
      put("no_invented", !why, why);
    }
    {
      const keys = lastLog ? Object.keys(lastLog) : [];
      const intentKey = keys.find((k) => /intent/i.test(k) && (typeof lastLog[k] === "string" ? lastLog[k].trim() : lastLog[k] && typeof lastLog[k] === "object"));
      const rawLogged = !!lastLog && JSON.stringify(lastLog).includes(JSON.stringify(t.say).slice(1, -1));
      put("intent_logged", !!intentKey && rawLogged, !lastLog ? "no turn log" : [!rawLogged ? "no raw text" : "", !intentKey ? "no detected intent" : ""].filter(Boolean).join(" and ") + " in the turn log");
    }

    // ---- tally and transcript
    const fails: Array<{ check: Check; why: string }> = [];
    for (const [k, x] of Object.entries(res) as Array<[Check, { v: "pass" | "fail"; why?: string }]>) {
      tally[k][x.v]++;
      const bk = (byKind[t.kind] ??= { pass: 0, fail: 0 });
      bk[x.v]++;
      if (x.v === "fail") fails.push({ check: k, why: x.why ?? "" });
    }
    if (fails.length) out.pass = false;
    const intentKey = lastLog ? Object.keys(lastLog).find((k) => /intent/i.test(k)) : undefined;
    out.turns.push({
      n: ti + 1, say: t.say, kind: t.kind, state: stateLine(state), oracle: oracleLine, text, spoken: spoken !== text ? spoken : undefined,
      cards: facts.map((f, i) => `${i < onScreen.length ? "" : "(off screen) "}${cardLine(f, state)}`), chips: chipLabels,
      log: intentKey ? `${intentKey}=${JSON.stringify(lastLog[intentKey])}` : undefined, fails,
    });

    for (const o of onScreen) shownKeys.add(keyOf(o));
    for (const o of all) chatTotals.add(rupees(o.bill.grandTotalPaise));
    for (const [k] of cats) shownCats.add(k!);
    prevText = text;
  }
  return out;
}

function printChat(c: ChatOut) {
  console.log(`\n${c.pass ? "PASS" : "FAIL"} ${c.id} [${c.tags.join(" ")}]`);
  if (brief) return;
  for (const t of c.turns) {
    console.log(`  C${t.n} [${t.kind}] "${t.say}"   state: ${t.state}${t.oracle ? `   menu: ${t.oracle}` : ""}`);
    console.log(`  A${t.n}: ${t.text}`);
    if (t.spoken) console.log(`      spoken: ${t.spoken}`);
    for (const x of t.cards) console.log(`      ${x}`);
    if (t.chips.length) console.log(`      chips: ${t.chips.join(" · ")}`);
    console.log(`      log: ${t.log ?? "(no intent logged)"}`);
    for (const f of t.fails) console.log(`      FAIL ${f.check}: ${f.why}`);
  }
}

// ---------------------------------------------------------------- run
const t0 = performance.now();
const results: ChatOut[] = [];
for (const c of chats) { const r = await runChat(c); results.push(r); if (!sealed) printChat(r); }
const pct = (p: number, f: number) => (p + f ? `${Math.round((1000 * p) / (p + f)) / 10}%` : "n/a");
const replies = results.reduce((s, c) => s + c.turns.length, 0);
const cleanReplies = results.reduce((s, c) => s + c.turns.filter((t) => !t.fails.length).length, 0);
const summary = {
  set, chats: results.length, chatsPass: results.filter((c) => c.pass).length,
  // For reading progress only: chats whose sole failures are the turn log (intent_logged). Not a pass.
  chatsPassButLog: results.filter((c) => c.turns.every((t) => t.fails.every((f) => f.check === "intent_logged"))).length, replies, repliesAllPass: `${cleanReplies} (${pct(cleanReplies, replies - cleanReplies)})`,
  seconds: Math.round((performance.now() - t0) / 100) / 10,
  checks: Object.fromEntries(CHECKS.map((k) => [k, { ...tally[k], passPct: pct(tally[k].pass, tally[k].fail) }])),
  byTurnKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, { ...v, passPct: pct(v.pass, v.fail) }])),
};
console.log(`\n${JSON.stringify(summary, null, 2)}`);
if (sealed) console.log("unseen is sealed: counts and percentages only.");
const jsonOut = flag("json");
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(sealed ? summary : { ...summary, results }, null, 2));
