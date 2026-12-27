// Round 23 (decision 0017 §6): compare and point. Owner: Liang.
// "Butter chicken or paneer tikka masala?", "compare the first two", "compare the top two pizzas", "which is
// cheaper/faster/spicier/better?" after a comparison, and one dish at two named kitchens. Facts come only from
// the quoted cards (₹, minutes, spice, rating with its count). One trade-off line, then a verdict from the
// customer's own taste (spice they like, usual spend, what they've ordered), or "it's a tie". The two cards come
// back as `options` with `compare.optionIds`, so the app can show them side by side.
import type { Dish, OptionCard } from "@newworld/orders/types";
import { bannedAllergens, effectiveDiet, isSafe, rupees, type GuardedTools } from "./guard.ts";
import { parseRequest, replyForRequest } from "./rules.ts";
import { namedKitchen } from "./r20.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { SPICE, cardFor, dishOf, norm, r23b, remember, screen, type Ctx23, type Turn23 } from "./common23.ts";

export type CompareAsk =
  | { kind: "positions"; a: number; b: number }
  | { kind: "top"; form: string }
  | { kind: "names"; a: string; b: string }
  | { kind: "kitchens"; dish: string; k1: string; k2: string }
  | { kind: "which"; by: "cheaper" | "faster" | "spicier" | "milder" | "better" };

const POS: Record<string, number> = { first: 1, "1st": 1, "1": 1, one: 1, second: 2, "2nd": 2, "2": 2, two: 2, third: 3, "3rd": 3, "3": 3, three: 3 };

export function compareAsk(raw: string, hasPair: boolean): CompareAsk | undefined {
  const t = norm(raw);
  // One dish at two kitchens: "is the paneer tikka pizza at doughwala better than the one at pasta bowl?"
  const km = /\b(?:is |are )?(?:the )?(.+?) (?:at|from) (.+?) (?:better|nicer|tastier|worse|cheaper|faster) than (?:the (?:one|ones|same) )?(?:at |from )?(.+?)(?: one| s)? $/.exec(t);
  if (km) return { kind: "kitchens", dish: km[1]!.trim(), k1: km[2]!.trim(), k2: km[3]!.trim() };
  if (/\bcompare\b|\bside by side\b|\bdifference between (?:the|these|them)\b/.test(t)) {
    const top = /\b(?:top|best|first) (?:two|2) ([a-z ]+?)s?(?: near me| here)? $/.exec(t);
    if (top && top[1] && !/^(?:one|ones|cards?|options?|dishes)$/.test(top[1].trim())) return { kind: "top", form: top[1].trim() };
    const p = /\b(first|1st|second|2nd|third|3rd|1|2|3|one|two|three)(?: one)? (?:and|with|vs|to) (?:the )?(first|1st|second|2nd|third|3rd|1|2|3|one|two|three)\b/.exec(t);
    if (p) return { kind: "positions", a: POS[p[1]!]!, b: POS[p[2]!]! };
    if (/\b(?:first|top) (?:two|2)\b|\bthem\b|\bthese\b|\bboth\b|\bthe two\b|^ compare $/.test(t)) return { kind: "positions", a: 1, b: 2 };
    const n = /\bcompare (?:the )?(.+?) (?:and|with|vs|versus|to) (?:the )?(.+?) $/.exec(t);
    if (n) return { kind: "names", a: n[1]!.trim(), b: n[2]!.trim() };
  }
  // "A or B?" / "A vs B": two dish names (not two categories: "biryani or pizza?" is a search for one of each).
  const ob = /^ (?:should i (?:get|have|order) |which is better |what s better |which one )?(?:the )?(.+?) (?:or|vs|versus) (?:the )?(.+?)(?: which (?:one )?is better| which one| better)? $/.exec(t);
  if (ob && (/\?/.test(raw) || /\b(?:vs|versus|should i|which|better)\b/.test(t))) {
    const a = ob[1]!.trim();
    const b = ob[2]!.trim();
    const bare = (s: string) => DISH_FORMS.has(s) || DISH_FORMS.has(s.replace(/s$/, "")) || s.split(" ").length < 2;
    if (!bare(a) && !bare(b) && !/\b(?:just|only|really|actually|medium|mild|spicy|hot)\b/.test(`${a} ${b}`)) return { kind: "names", a, b };
  }
  if (hasPair) {
    if (/\bwhich\b.*\bcheaper\b|\bcheaper one\b/.test(t)) return { kind: "which", by: "cheaper" };
    if (/\bwhich\b.*\b(?:faster|quicker|sooner)\b/.test(t)) return { kind: "which", by: "faster" };
    if (/\bwhich\b.*\b(?:spicier|hotter|more spicy)\b/.test(t)) return { kind: "which", by: "spicier" };
    if (/\bwhich\b.*\b(?:milder|less spicy)\b/.test(t)) return { kind: "which", by: "milder" };
    if (/\bwhich\b.*\b(?:better|best|should i (?:get|pick|order))\b/.test(t)) return { kind: "which", by: "better" };
  }
  return undefined;
}

/** The best open, safe dish for a name: exact names first, then rating. */
function dishFor(tools: GuardedTools, name: string, rid?: string, size?: string): Dish | undefined {
  const pool = rid
    ? tools.kitchenMenu(rid).filter((d) => d.available && words(name).every((w) => words(d.name).some((x) => x.startsWith(w) || w.startsWith(x))))
    : tools.lookupDish(name, { openNow: true, limit: 20 }).map((h) => h.dish);
  const clean = (s: string) => norm(s.replace(/\([^)]*\)/g, " ")).trim();
  const ok = pool.filter((d) => isSafe(d, tools.customer, tools.state) && !tools.avoided(d.id));
  ok.sort((a, b) => Number(clean(b.name) === clean(name)) - Number(clean(a.name) === clean(name)) || Number(/\bjain\b/i.test(a.name)) - Number(/\bjain\b/i.test(b.name)) || Number(!!size && sizeOf(b.name) === size) - Number(!!size && sizeOf(a.name) === size) || a.pricePaise - b.pricePaise || (b.rating ?? 0) - (a.rating ?? 0));
  return ok[0];
}

/** A kitchen named in a few words ("doughwala", "pasta bowl"): the service's matcher first, then every word in its name. */
function kitchenByWords(tools: GuardedTools, said: string, dish: string): { id: string; name: string } | undefined {
  const k = namedKitchen(tools, said);
  if (k) return k;
  const ws = words(said).filter((w) => !/^(?:place|kitchen|restaurant|shop|one)$/.test(w));
  if (!ws.length) return undefined;
  // The service's own name matcher (every word, small typos allowed), open kitchens first.
  const byName = tools.restaurantCards({ name: ws.join(" "), openNow: false } as Parameters<GuardedTools["restaurantCards"]>[0]) ?? [];
  if (byName.length === 1 || (byName.length > 1 && words(byName[0]!.name)[0] === ws[0])) return { id: byName[0]!.restaurantId, name: byName[0]!.name };
  const named = new Map<string, string>();
  for (const c of byName) named.set(c.restaurantId, c.name);
  for (const h of [...tools.lookupDish(dish, { openNow: false, limit: 50 })]) if (!named.has(h.dish.restaurantId)) named.set(h.dish.restaurantId, tools.restaurantName(h.dish.restaurantId));
  for (const h of tools.peekMenu({ text: dish, limit: 200, openNow: false } as never)) if (!named.has(h.dish.restaurantId)) named.set(h.dish.restaurantId, h.restaurant.name);
  const hits = [...named].map(([id, name]) => ({ id, name })).filter((r) => {
    const nw = words(r.name);
    return ws.every((w) => nw.some((x) => x === w || x.startsWith(w) || (w.length > 4 && w.startsWith(x))));
  });
  if (hits.length === 1) return hits[0];
  // "doughwala" also starts with Ember Dough's "dough": a kitchen with every word whole wins.
  const whole = hits.filter((r) => ws.every((w) => words(r.name).includes(w)));
  return whole.length === 1 ? whole[0] : undefined;
}

function sizeOf(name: string): string | undefined {
  return /\b(regular|small|medium|large|half|full)\b/i.exec(name)?.[1]?.toLowerCase();
}

function words(s: string): string[] {
  return norm(s.replace(/\([^)]*\)/g, " ")).trim().split(" ").filter((w) => w.length > 1 && !/^(?:the|a|an|one)$/.test(w));
}

function blocked(tools: GuardedTools, name: string): string | undefined {
  const h = tools.lookupDish(name, { openNow: false, limit: 5 })[0];
  if (!h || (!h.conflict && isSafe(h.dish, tools.customer, tools.state))) return undefined;
  const d = h.dish;
  const diet = effectiveDiet(tools.customer, tools.state);
  if (diet === "veg" && d.diet !== "veg") return `the ${d.name} is ${d.diet === "egg" ? "an egg dish" : "non-veg"}`;
  if (diet === "egg" && d.diet === "non_veg") return `the ${d.name} is non-veg`;
  const bad = [...bannedAllergens(tools.customer, tools.state)].filter((a) => d.allergens.includes(a));
  return bad.length ? `the ${d.name} has ${bad.map((a) => a.replace("_", " ")).join(" and ")}, which you avoid` : `the ${d.name} doesn't fit your diet`;
}

function cardOfDish(tools: GuardedTools, d: Dish): OptionCard | undefined {
  return cardFor(tools, d.restaurantId, [{ dishId: d.id, qty: 1 }], d.name);
}

export function compareReply(ctx: Ctx23, ask: CompareAsk): Turn23 | undefined {
  const { tools } = ctx;
  const mem = r23b(tools.state);
  const scr = screen(tools);
  let pair: OptionCard[] = [];
  let fresh = false;
  if (ask.kind === "which") {
    const ids = mem.compare?.ids ?? [];
    pair = ids.map((id) => ((tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c && tools.state.options.has(c.optionId));
    if (pair.length < 2) return undefined;
    return whichOf(ctx, pair, ask.by);
  }
  if (ask.kind === "positions") {
    if (scr.length < 2) return { reply: { text: "There's nothing on screen to compare yet. Tell me two dishes, like \"butter chicken or paneer tikka masala?\"", suggestions: ["Compare the top two pizzas", "Biryani"] } };
    const a = scr[ask.a - 1];
    const b = scr[ask.b - 1];
    if (!a || !b || a === b) return { reply: { text: `There are only ${scr.length} on screen. Say "compare the first two".`, suggestions: ["Compare the first two"] } };
    pair = [a, b];
  } else if (ask.kind === "top") {
    const onScreen = scr.filter((c) => new RegExp(ask.form.replace(/s$/, ""), "i").test(dishOf(tools, c)?.name ?? c.headline));
    if (onScreen.length >= 2) pair = onScreen.slice(0, 2);
    else {
      const p = parseRequest(ask.form, tools.customer.tasteProfile.spiceLevel);
      if (!p.keywords.length && !p.dishForms?.length && !p.kindAsk) return undefined;
      const r = replyForRequest(ctx, { ...p, kind: "order", people: undefined, sortBy: "rating" });
      pair = (r.options ?? []).slice(0, 2);
      for (const o of (r.options ?? []).slice(2)) tools.state.options.delete(o.optionId);
      fresh = true;
      if (pair.length < 2) return pair.length ? { reply: { text: `Only one ${ask.form} fits you right now, so there's nothing to compare it with.`, options: pair, suggestions: ["Order it"] }, own: true } : undefined;
    }
  } else if (ask.kind === "names") {
    const na = ask.a;
    const nb = ask.b;
    const da = dishFor(tools, na);
    const db = dishFor(tools, nb);
    if (!da && !db) {
      const wa = blocked(tools, na);
      const wb = blocked(tools, nb);
      if (!wa && !wb) return undefined;
      return { reply: { text: `${cap1([wa, wb].filter(Boolean).join("; "))}${!wa || !wb ? `, and I can't find ${!wa ? na : nb} near you` : ""}, so neither fits. Want something like them that does?`, suggestions: ["Something similar", "Show me curries"] } };
    }
    if (!da || !db) {
      const missing = !da ? na : nb;
      const why = blocked(tools, missing);
      const have = (da ?? db)!;
      const c = cardOfDish(tools, have);
      if (!c) return undefined;
      tools.state.lastOptionIds = [c.optionId];
      remember(tools, [c]);
      const lead = `${why ? `${cap1(why)}, so ` : `I can't find ${missing} near you, so `}only the ${have.name} fits`;
      // Round 27: a pick is always said aloud too (no rupee sign in speech).
      return { reply: { text: `${lead}: ${rupees(c.bill.grandTotalPaise)} all in, ${c.eta.minMinutes}–${c.eta.maxMinutes} min.`, spoken: `${lead}. Would you like to order the ${have.name.replace(/ \([^)]*\)/g, "")}, or shall I suggest something else?`, options: [c], pick: c.optionId, runnerUps: [], suggestions: ["Order it", "Show others"] }, own: true };
    }
    const ca = cardOfDish(tools, da);
    const cb = cardOfDish(tools, db);
    if (!ca || !cb) return undefined;
    pair = [ca, cb];
    fresh = true;
  } else {
    const k1 = kitchenByWords(tools, ask.k1, ask.dish);
    const k2 = kitchenByWords(tools, ask.k2, ask.dish);
    if (!k1 || !k2 || k1.id === k2.id) return undefined;
    const d1 = dishFor(tools, ask.dish, k1.id);
    const d2 = dishFor(tools, ask.dish, k2.id, d1 ? sizeOf(d1.name) : undefined);
    if (!d1 || !d2) {
      const miss = !d1 ? k1.name : k2.name;
      return { reply: { text: `I can't find a ${ask.dish} that fits you at ${miss}, so I can't compare them.`, suggestions: ["Show others"] } };
    }
    const c1 = cardOfDish(tools, d1);
    const c2 = cardOfDish(tools, d2);
    if (!c1 || !c2) return undefined;
    pair = [c1, c2];
    fresh = true;
  }
  if (fresh) remember(tools, pair);
  return verdictOf(ctx, pair, !fresh);
}

interface Facts {
  card: OptionCard;
  d: Dish;
  name: string;
  total: number;
  eta: number;
  spice: number;
}

function factsOf(tools: GuardedTools, c: OptionCard): Facts | undefined {
  const d = dishOf(tools, c);
  if (!d) return undefined;
  return { card: c, d, name: d.name, total: c.bill.grandTotalPaise, eta: c.eta.maxMinutes, spice: d.spiceLevel };
}

/** Points for the customer's own taste: the spice they like, their usual spend, having ordered it. */
function tasteScore(tools: GuardedTools, f: Facts): { score: number; why: string[] } {
  const p = tools.customer.tasteProfile;
  const why: string[] = [];
  let s = 0;
  const off = Math.abs(f.spice - p.spiceLevel);
  s -= off * 2;
  if (off === 0 && f.d.course !== "dessert") why.push(`${SPICE[f.spice]}, the heat you like`);
  if (p.usualBudgetPerPersonPaise && f.total <= p.usualBudgetPerPersonPaise) s += 1;
  const had = tools.customer.orderHistory.filter((o) => o.lines.some((l) => l.dishId === f.d.id)).length;
  if (had) {
    s += 1.5;
    why.push(had === 1 ? "you've had it before" : `you've had it ${had} times`);
  }
  if (f.d.rating !== undefined && f.d.ratingCount && f.d.ratingCount >= 50) s += (f.d.rating - 4) * 2;
  return { score: s, why };
}

function rated(d: Dish): string | undefined {
  return d.rating !== undefined && d.ratingCount ? `${d.rating} from ${d.ratingCount.toLocaleString("en-IN")} ratings` : undefined;
}

function verdictOf(ctx: Ctx23, cards: OptionCard[], onScreenAlready: boolean): Turn23 | undefined {
  const { tools } = ctx;
  const [a, b] = cards.map((c) => factsOf(tools, c));
  if (!a || !b) return undefined;
  const sameName = a.name === b.name;
  const la = sameName ? a.card.restaurant.name : a.name;
  const lb = sameName ? b.card.restaurant.name : b.name;
  // One trade-off line from the quotes.
  const aWins: string[] = [];
  const bWins: string[] = [];
  const dt = Math.abs(a.total - b.total);
  if (dt >= 1000) (a.total < b.total ? aWins : bWins).push(`${rupees(dt)} cheaper`);
  const de = Math.abs(a.eta - b.eta);
  if (de >= 5) (a.eta < b.eta ? aWins : bWins).push(`${de} min quicker`);
  if (a.spice !== b.spice) (a.spice < b.spice ? aWins : bWins).push(`milder (${SPICE[Math.min(a.spice, b.spice)]} vs ${SPICE[Math.max(a.spice, b.spice)]})`);
  const ra = a.d.rating ?? 0;
  const rb = b.d.rating ?? 0;
  if (Math.abs(ra - rb) >= 0.1 && a.d.ratingCount && b.d.ratingCount) (ra > rb ? aWins : bWins).push(`rated higher (${Math.max(ra, rb)} vs ${Math.min(ra, rb)})`);
  const facts = `${la}: ${rupees(a.total)}, ${a.card.eta.minMinutes}–${a.eta} min, ${SPICE[a.spice]}${rated(a.d) ? `, ${rated(a.d)}` : ""}. ${lb}: ${rupees(b.total)}, ${b.card.eta.minMinutes}–${b.eta} min, ${SPICE[b.spice]}${rated(b.d) ? `, ${rated(b.d)}` : ""}.`;
  const trade = aWins.length && bWins.length ? `The ${la} is ${aWins.join(" and ")}; the ${lb} is ${bWins.join(" and ")}.` : aWins.length ? `The ${la} is ${aWins.join(" and ")}.` : bWins.length ? `The ${lb} is ${bWins.join(" and ")}.` : "";
  const sa = tasteScore(tools, a);
  const sb = tasteScore(tools, b);
  let verdict: string;
  let winner: Facts | undefined;
  if (Math.abs(sa.score - sb.score) < 0.5) {
    winner = undefined;
    verdict = a.total !== b.total ? `For your taste it's a tie; the ${a.total < b.total ? la : lb} costs less.` : "For your taste it's a tie: pick the one you fancy.";
  } else {
    winner = sa.score > sb.score ? a : b;
    const why = (winner === a ? sa : sb).why;
    verdict = `For you: the ${winner === a ? la : lb}${why.length ? `, ${why.join(" and ")}` : ""}.`;
  }
  // Round 24 (0019 #10): ratings are sample data in this prototype; the verdict that leans on them says so.
  if (/\brated\b/.test(`${facts} ${trade}`) && !/sample data/.test(verdict)) verdict = verdict.replace(/\.$/, " (sample data).");
  r23b(tools.state).compare = { ids: [a.card.optionId, b.card.optionId], turn: 0 };
  if (!onScreenAlready) tools.state.lastOptionIds = [a.card.optionId, b.card.optionId];
  const text = `${facts} ${trade} ${verdict}`.replace(/\s+/g, " ").trim();
  const spoken = `${trade || "They're close."} ${verdict}`.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees").replace(/ \([^)]*\)/g, "").trim();
  return {
    reply: { text, spoken, options: [a.card, b.card], compare: { optionIds: [a.card.optionId, b.card.optionId] }, ...(winner ? { highlight: winner.card.optionId } : {}), suggestions: winner ? [`Order the ${winner === a ? "first" : "second"}`, "Which is cheaper?", "Show others"] : ["Order the first", "Order the second", "Show others"] },
    own: true,
    keep: onScreenAlready,
  };
}

function whichOf(ctx: Ctx23, pair: OptionCard[], by: "cheaper" | "faster" | "spicier" | "milder" | "better"): Turn23 | undefined {
  const { tools } = ctx;
  const [a, b] = pair.map((c) => factsOf(tools, c));
  if (!a || !b) return undefined;
  const nm = (f: Facts) => (a.name === b.name ? `the one at ${f.card.restaurant.name}` : `the ${f.name}`);
  let text: string;
  let win: Facts | undefined;
  if (by === "better") {
    const v = verdictOf(ctx, pair, true);
    if (!v?.reply) return v;
    const short = v.reply.text.replace(/^.*?\. [^.]*?: [^.]*?\. /, "");
    return { reply: { text: short, spoken: v.reply.spoken, ...(v.reply.highlight ? { highlight: v.reply.highlight } : {}), suggestions: v.reply.suggestions }, keep: true };
  }
  if (by === "cheaper") {
    if (a.total === b.total) text = `Same price: ${rupees(a.total)} all in each.`;
    else {
      win = a.total < b.total ? a : b;
      const lose = win === a ? b : a;
      text = `${cap1(nm(win))}: ${rupees(win.total)} all in, ${rupees(lose.total - win.total)} less than ${nm(lose)} (${rupees(lose.total)}).`;
    }
  } else if (by === "faster") {
    if (a.eta === b.eta) text = `Same time: ${a.card.eta.minMinutes}–${a.eta} min each.`;
    else {
      win = a.eta < b.eta ? a : b;
      const lose = win === a ? b : a;
      text = `${cap1(nm(win))}: ${win.card.eta.minMinutes}–${win.eta} min, about ${lose.eta - win.eta} min sooner than ${nm(lose)}.`;
    }
  } else {
    if (a.spice === b.spice) text = `Same heat: both ${SPICE[a.spice]}, ${a.spice} of 4.`;
    else {
      const hot = a.spice > b.spice ? a : b;
      const mild = hot === a ? b : a;
      win = by === "spicier" ? hot : mild;
      text = `${cap1(nm(win))}: ${SPICE[win.spice]} (${win.spice} of 4), against ${SPICE[(win === hot ? mild : hot).spice]} for ${nm(win === hot ? mild : hot)}.`;
    }
  }
  return { reply: { text, ...(win ? { highlight: win.card.optionId } : {}), suggestions: ["Which is better for me?", "Order the first", "Order the second"] }, keep: true };
}

function cap1(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
