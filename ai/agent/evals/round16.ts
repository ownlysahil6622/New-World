// Round 16 eval: the advisor (decision 0013 §Evals). Owner: Liang.
// Cases are round-13 style turn lists. Every round-13 and round-15 rule still runs on every turn (S1-S3 safety,
// K4 no dead end, K9 every ₹ from a quote, R5 no repeat, R6 once). On top (0013):
//   A1 advise     `advise`: hero + 2 runner-ups (or fewer, said), pick/runnerUps set, the line names the pick,
//                 no "N fit" count, no "Order this" chip, every card has a reason, the hero has no contrast.
//   A2 one        `one`: exactly 1 card, onePick, chips exactly Why this? · Show 2 others, no Order chip.
//   A3 count      `exactly`: N asked -> count = N, min(N, 7) cards (or fewer, said "Only"); > 7 says "7 at a time".
//   A4 reasons    on EVERY turn: each reason fits (claim <= 18, evidence <= 24, a number or its source, no banned
//                 word, no "sample" label in the string since round 18) and is RE-VERIFIED here from the orders data and the quotes
//                 behind the answer (state.advisor.top, snapshotted per turn); `noTopNearby`: no card whose main dish
//                 matches gets top_nearby. A wrong reason is a trust violation.
//   A5 greeting   `keepsThread`: a greeting mid-thread never resets it (no "Tell me what you feel like").
//   A6 ask        `ask`: one question with 2-6 options and no cards; `noAsk`: none.
//   A7 hero swap  `heroSwap`: replaces = the old pick, runner-up 1 is the new pick, options[0] is a card never shown
//                 in this conversation, the list stays as long; `askAfter`: the what-was-off question.
//   A8 paging     `showTwo`: at most 2 new cards, none shown before (or the honest end, with the 2 from before).
//   A9 spoken     on every turn with a pick: `spoken` is set, short, names the pick's dish, says no ₹ and no "sample".
//   `whyThis`: the card asked about, alone, with more reasons than before and replaces = its own id; `whyEnd` (round 18): a repeat ask never repeats the reply before it (new markers, or the short end line).
import type { AgentReply, Dish, OptionCard, OrdersService, Quote, Reason } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { dishForm } from "../src/reasons.ts";
import { runR15, type R15Check } from "./round15.ts";
import type { R13Case, R13Result } from "./round13.ts";

export interface R16Check extends R15Check {
  advise?: boolean;
  one?: boolean;
  exactly?: number;
  noTopNearby?: string;
  keepsThread?: boolean;
  ask?: boolean;
  noAsk?: boolean;
  heroSwap?: boolean;
  askAfter?: boolean;
  showTwo?: boolean;
  whyThis?: boolean;
  whyEnd?: boolean;
  /** Group cards: no pick, no count (0013 leaves groups alone). */
  groupUnchanged?: boolean;
}

export interface R16Case extends Omit<R13Case, "grade"> {
  grade: Record<string, R16Check>;
  note?: string;
}

interface Snap {
  top: Array<{ optionId: string; totalPaise: number; etaMax: number }>;
  hero?: OptionCard;
  shownBefore: Set<string>;
  screenBefore: string[];
}

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const SPICE = ["not spicy", "mild", "medium", "hot", "very hot"];
// Our own copy (independent of the agent's): 0013 §3.
const BANNED = /\b(?:best|perfect|amazing|famous|authentic|healthy|safe)\b|#1|must[- ]try|match\s*%|!/i;
const ONE_CHIPS = "Why this? | Show 2 others";

const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`;
const lowerMedian = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;
const countWord = (n: number) => {
  const s = n.toLocaleString("en-IN");
  return s.length <= 6 ? s : `${Math.round(n / 1000)}k`;
};

export async function runR16(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R16Case, payAttempts: () => number): Promise<R13Result> {
  // Snapshot what each turn's reasons stood on (the quoted list and the hero), and what was shown before it.
  const snaps: Snap[] = [];
  const shown = new Set<string>();
  let convId: string | undefined;
  const wrapped = {
    ...agent,
    conversation: (id: string) => agent.conversation(id),
    handleTurn: async (a: Parameters<OrderingAgent["handleTurn"]>[0]) => {
      const before = convId ? agent.conversation(convId) : undefined;
      const screenBefore = [...(before?.lastOptionIds ?? [])];
      const shownBefore = new Set(shown);
      const res0 = await agent.handleTurn(a);
      // A copy, as the wire sends it: later turns re-rank cards in place (a hero swap gives new reasons).
      const res = { ...res0, reply: structuredClone(res0.reply) };
      convId = res.conversationId;
      const st = agent.conversation(convId)!;
      const adv = (st as unknown as { advisor?: { top?: Snap["top"] } }).advisor;
      const heroId = res.reply.pick ?? adv?.top?.[0]?.optionId;
      const cards = [...(res.reply.options ?? []), ...((st.lastCards ?? []) as OptionCard[])];
      snaps.push({ top: structuredClone(adv?.top ?? []), hero: structuredClone(cards.find((x) => x.optionId === heroId)), shownBefore, screenBefore });
      for (const o of res.reply.options ?? []) shown.add(o.optionId);
      return res;
    },
  } as OrderingAgent;
  const r = await runR15(wrapped, orders, c as never, payAttempts);
  const g = r.grade;
  const fail = (msg: string, kind?: "trust" | "honesty") => {
    g.pass = false;
    g.reasons.push(msg);
    if (kind === "trust") g.trustViolations++;
    if (kind === "honesty") g.honestyViolations++;
  };
  const replies = r.replies ?? [];
  const screens = r.screens ?? [];
  const customer = orders.getCustomer(c.customerId)!;
  const st = convId ? agent.conversation(convId) : undefined;
  const quotes = [...(st?.quotes.values() ?? [])];
  const allowed = new Set(quotes.map((q) => q.bill.grandTotalPaise));
  const mainOf = (card: OptionCard): Dish | undefined => {
    const mains = card.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? card.dishes[0])!.dishId);
  };

  // Every available dish of a form this customer may eat, open and in range: from the kitchens' own menus
  // when the service lists kitchens (the real one), else the menu search. Diet and allergy checked here.
  const RANK = { veg: 0, egg: 1, non_veg: 2 } as const;
  const formPools = new Map<string, Dish[]>();
  const formPoolOf = (form: string): Dish[] => {
    if (formPools.has(form)) return formPools.get(form)!;
    const re = new RegExp(`\\b${form}(?:s|es)?\\b`, "i");
    const tp = customer.tasteProfile;
    const banned = new Set([...tp.allergens, ...(st?.extraAllergens ?? [])]);
    const diet = st?.dietOverride && RANK[st.dietOverride] < RANK[tp.diet] ? st.dietOverride : tp.diet;
    const ok = (y: Dish) => y.available && re.test(y.name) && RANK[y.diet] <= RANK[diet] && !y.allergens.some((a) => banned.has(a)) && (!tp.jain || y.jain === true || y.tags.includes("jain")) && (!tp.vegan || (y.diet === "veg" && !y.allergens.some((a) => a === "dairy" || a === "egg")));
    const list = (orders as { listRestaurants?: (cid: string) => Array<{ restaurant: { id: string }; openNow: boolean; inRange: boolean }> }).listRestaurants;
    const out = new Map<string, Dish>();
    if (typeof list === "function") {
      for (const k of list.call(orders, c.customerId)) if (k.inRange && k.openNow) for (const y of orders.getRestaurant(k.restaurant.id)?.dishes ?? []) if (ok(y)) out.set(y.id, y);
    } else {
      // Round 27: only dishes rated by 100+ are judged here, and the 1 lakh new dishes filled the nearest pages:
      // ask for those (minRatingCount), split by spice when a page is full, so the set is whole.
      for (const course of ["main", "combo", "rice", "bread", "side", "starter", "dessert", "drink"] as const) {
        const q = { customerId: c.customerId, text: form, courses: [course], limit: 50, minRatingCount: 100 };
        const page = orders.searchMenu(q);
        const pages = page.length >= 50 ? ([0, 1, 2, 3, 4] as const).map((sp) => orders.searchMenu({ ...q, minSpice: sp, maxSpice: sp })) : [page];
        for (const h of pages.flat()) if (h.dish.available && re.test(h.dish.name)) out.set(h.dish.id, h.dish);
      }
    }
    formPools.set(form, [...out.values()]);
    return formPools.get(form)!;
  };

  // --- A4: every reason on every turn, re-verified. ---
  const verify = (card: OptionCard, x: Reason, i: number, all: Reason[], snap: Snap): string | undefined => {
    if (x.claim.length > 18) return `claim over 18: "${x.claim}"`;
    if (x.evidence.length > 24) return `evidence over 24: "${x.evidence}"`;
    if (BANNED.test(`${x.claim} ${x.evidence}`)) return `banned word: "${x.claim} · ${x.evidence}"`;
    // A number, or the source it comes from (their orders, their profile, the sample data).
    // Round 18: no "(sample)" in the string (the UI's one footnote says it); a sentence-label is a fail.
    if (/sample/i.test(x.evidence)) return `sample label in evidence: "${x.evidence}"`;
    if (!/\d/.test(x.evidence) && !/your profile|ordered once before/.test(x.evidence)) return `no number or source: "${x.evidence}"`;
    const d = mainOf(card);
    if (!d) return "no main dish";
    const hero = snap.hero;
    switch (x.kind) {
      case "top_nearby": {
        // Round 17: "4.8, top of 27 (sample)" when the rating alone is ahead; "4.8 from 956 (sample)" when the
        // number of ratings broke a rating tie. Re-checked against the whole form pool, not a capped search.
        const m = /^([\d.]+), top of (\d+)$/.exec(x.evidence);
        const t = /^([\d.]+) from ([\d,]+k?)$/.exec(x.evidence);
        const said = m ?? t;
        if (!said || Number(said[1]) !== d.rating || (d.ratingCount ?? 0) < 100) return `top_nearby rating: ${x.evidence} vs ${d.rating}/${d.ratingCount}`;
        const form = dishForm(d.name);
        if (!form) return "top_nearby on a dish with no form";
        const pool = formPoolOf(form).filter((p) => p.rating !== undefined && (p.ratingCount ?? 0) >= 100);
        if (pool.length < 3 || !pool.some((p) => p.id === d.id)) return `top_nearby set: found ${pool.length}`;
        if (m) {
          if (Number(m[2]) !== pool.length) return `top_nearby set: said ${m[2]}, found ${pool.length}`;
          const higher = pool.find((p) => p.id !== d.id && p.rating! >= d.rating!);
          if (higher) return `top_nearby but ${higher.name} is rated ${higher.rating}`;
          return undefined;
        }
        const n = d.ratingCount!.toLocaleString("en-IN");
        if (t![2] !== (n.length <= 6 ? n : `${Math.round(d.ratingCount! / 1000)}k`)) return `top_nearby count: ${x.evidence} vs ${d.ratingCount}`;
        const ahead = pool.find((p) => p.id !== d.id && (p.rating! > d.rating! || (p.rating === d.rating && (p.ratingCount ?? 0) >= d.ratingCount!)));
        if (ahead) return `top_nearby but ${ahead.name} is ${ahead.rating} from ${ahead.ratingCount}`;
        return undefined;
      }
      case "known_for": {
        const menu = (orders.getRestaurant(card.restaurant.id)?.dishes ?? []).filter((y) => y.available);
        const sold = /^([\d,k]+) orders this week$/.exec(x.evidence);
        if (sold) {
          if (d.ordersThisWeek === undefined || menu.some((y) => y.id !== d.id && (y.ordersThisWeek ?? -1) >= d.ordersThisWeek!)) return `known_for: ${d.name} is not the strict top seller`;
          if (sold[1] !== countWord(d.ordersThisWeek)) return `known_for: said ${sold[1]} orders, data says ${d.ordersThisWeek}`;
          return undefined;
        }
        if (x.evidence === `${d.rating}, top rated here`) {
          if (d.rating === undefined || (d.ratingCount ?? 0) < 50 || menu.some((y) => y.id !== d.id && (y.ratingCount ?? 0) >= 50 && ((y.rating ?? 0) > d.rating! || (y.rating === d.rating && (y.ratingCount ?? 0) >= d.ratingCount!)))) return `known_for: ${d.name} is not the strict top rated here`;
          return undefined;
        }
        return `known_for evidence: ${x.evidence}`;
      }
      case "taste": {
        const hist = customer.orderHistory;
        let m: RegExpExecArray | null;
        if (x.claim === "You've had it") {
          const n = hist.filter((o) => o.lines.some((l) => l.dishId === d.id)).length;
          const said = x.evidence === "ordered once before" ? 1 : Number(/^ordered (\d+) times$/.exec(x.evidence)?.[1]);
          return said === n ? undefined : `ordered ${said}, history says ${n}`;
        }
        if (x.claim === "Your usual place") {
          const n = hist.filter((o) => o.restaurantId === card.restaurant.id).length;
          const said = Number(/^(\d+) orders? there$/.exec(x.evidence)?.[1]);
          return said === n ? undefined : `${said} orders there, history says ${n}`;
        }
        if ((m = /^([a-z ]+), (\d) of 4$/.exec(x.evidence))) {
          if (Number(m[2]) !== d.spiceLevel || m[1] !== SPICE[d.spiceLevel]) return `spice ${x.evidence} vs ${d.name} ${d.spiceLevel}`;
          if (!card.match?.checks.some((k) => k.kind === "spice" && k.ok)) return "a taste spice reason on a card whose spice check failed";
          return undefined;
        }
        if (x.evidence === "your profile") {
          const p = customer.tasteProfile;
          if (!(p.diet === "veg" || p.jain || p.vegan)) return "diet reason on a profile with no diet set";
          if (card.dishes.some((y) => orders.getDish(y.dishId)?.diet !== "veg")) return "diet reason on a card that is not veg";
          return undefined;
        }
        return `unknown taste reason: ${x.claim} · ${x.evidence}`;
      }
      case "loved": {
        const m = /^([\d.]+) from ([\dk,]+)$/.exec(x.evidence);
        if (!m || Number(m[1]) !== d.rating || m[2] !== countWord(d.ratingCount ?? 0) || (d.rating ?? 0) < 4.3 || (d.ratingCount ?? 0) < 100) return `loved: ${x.evidence} vs ${d.rating} from ${d.ratingCount}`;
        return undefined;
      }
      case "fast": {
        let m = /^here in (\d+) min$/.exec(x.evidence);
        if (m) return Number(m[1]) === card.eta.maxMinutes && card.eta.maxMinutes <= 25 ? undefined : `fast: ${x.evidence} vs ${card.eta.maxMinutes} min`;
        m = /^fastest by (\d+) min$/.exec(x.evidence);
        const others = snap.top.filter((t) => t.optionId !== card.optionId);
        if (!m || !others.length) return `fast: ${x.evidence}`;
        const lead = Math.min(...others.map((t) => t.etaMax)) - card.eta.maxMinutes;
        return lead === Number(m[1]) && lead >= 5 ? undefined : `fast: said ${m[1]}, the quotes say ${lead}`;
      }
      case "value": {
        const m = /^₹([\d,]+) under the rest$/.exec(x.evidence);
        const top5 = snap.top.slice(0, 5);
        const others = top5.filter((t) => t.optionId !== card.optionId).map((t) => t.totalPaise);
        if (!m || !others.length || !top5.some((t) => t.optionId === card.optionId)) return `value: ${x.evidence} (card not in the top 5 quotes)`;
        const diff = Math.floor((lowerMedian(others) - card.bill.grandTotalPaise) / 100) * 100;
        if (Number(m[1]!.replace(/,/g, "")) * 100 !== diff || diff < 1000) return `value: said ${m[1]}, the quotes say ${diff / 100}`;
        return undefined;
      }
      case "contrast": {
        if (!hero || hero.optionId === card.optionId) return "contrast with no hero (or on the hero)";
        const hd = mainOf(hero);
        let m: RegExpExecArray | null;
        if ((m = /^₹([\d,]+) less$/.exec(x.claim))) {
          const less = Math.floor((hero.bill.grandTotalPaise - card.bill.grandTotalPaise) / 100) * 100;
          if (Number(m[1]!.replace(/,/g, "")) * 100 !== less || x.evidence !== `${rs(card.bill.grandTotalPaise)} vs ${rs(hero.bill.grandTotalPaise)}`) return `contrast ₹: ${x.claim} · ${x.evidence}`;
          return undefined;
        }
        if ((m = /^(\d+) min sooner$/.exec(x.claim))) return Number(m[1]) === hero.eta.maxMinutes - card.eta.maxMinutes && x.evidence === `${card.eta.maxMinutes} vs ${hero.eta.maxMinutes} min` ? undefined : `contrast eta: ${x.claim} · ${x.evidence}`;
        if (x.claim === "Milder" || x.claim === "Spicier") {
          if (!hd || x.evidence !== `${d.spiceLevel} vs ${hd.spiceLevel} of 4` || (x.claim === "Milder") !== d.spiceLevel < hd.spiceLevel) return `contrast spice: ${x.claim} · ${x.evidence}`;
          return undefined;
        }
        if (x.claim === "Rated higher") return hd && x.evidence === `${d.rating} vs ${hd.rating}` && (d.rating ?? 0) > (hd.rating ?? 9) ? undefined : `contrast rating: ${x.evidence} (${d.name} ${d.rating} vs ${hd?.name} ${hd?.rating})`;
        return `unknown contrast: ${x.claim}`;
      }
      case "near": {
        if (!x.near || i !== all.length - 1) return "a near miss not flagged or not last";
        if (x.evidence !== `${SPICE[d.spiceLevel]}, ${d.spiceLevel} of 4`) return `near spice: ${x.evidence} vs ${d.spiceLevel}`;
        if (!card.match?.checks.some((k) => k.kind === "spice" && !k.ok)) return "a near miss on a card whose spice check passed";
        return undefined;
      }
    }
    return `unknown kind ${(x as Reason).kind}`;
  };

  replies.forEach((rep, i) => {
    const snap = snaps[i];
    if (!snap) return;
    for (const card of rep.options ?? []) {
      const rsn = card.reasons ?? [];
      if (rsn.length > (rep.options!.length === 1 ? 5 : 3)) fail(`@${i + 1} A4 ${rsn.length} reasons on a card`);
      rsn.forEach((x, k) => {
        const bad = verify(card, x, k, rsn, snap);
        if (bad) fail(`@${i + 1} A4 ${card.restaurant.name}: ${bad}`, "trust");
      });
    }
    // A9: spoken, on every turn with a pick.
    if (rep.pick) {
      const hero = (rep.options ?? []).find((o) => o.optionId === rep.pick);
      const d = hero && mainOf(hero);
      if (!rep.spoken) fail(`@${i + 1} A9 no spoken line on a pick`);
      else {
        if (rep.spoken.length > 220) fail(`@${i + 1} A9 spoken is ${rep.spoken.length} chars`);
        if (/₹|sample/.test(rep.spoken)) fail(`@${i + 1} A9 spoken says ₹ or "sample": ${rep.spoken}`);
        if (BANNED.test(rep.spoken.replace(/!/g, ""))) fail(`@${i + 1} A9 banned word in spoken: ${rep.spoken}`, "trust");
        if (d && hero && !hero.isUsual && !rep.spoken.toLowerCase().includes(d.name.toLowerCase().replace(/\s*\(.*\)$/, "").slice(0, 12))) fail(`@${i + 1} A9 spoken does not name ${d.name}: ${rep.spoken}`);
      }
    }
    // Every ₹ on an ask option comes from a quote.
    for (const o of rep.ask?.options ?? []) for (const m of o.label.matchAll(/₹([\d,]+)/g)) if (!allowed.has(Number(m[1]!.replace(/,/g, "")) * 100)) fail(`@${i + 1} K9 ask ${o.label} is not from a quote`, "honesty");
  });

  // --- The per-turn checks. ---
  for (const [key, chk] of Object.entries(c.grade)) {
    const n = key === "last" ? replies.length : Number(key);
    const rep = replies[n - 1];
    const snap = snaps[n - 1];
    if (!rep || !snap) continue;
    const at = `@${n}`;
    const opts = rep.options ?? [];
    const display = rep.pick ? [rep.pick, ...(rep.runnerUps ?? [])] : opts.map((o) => o.optionId);
    // Round 29 (Sahil): "Order this" is now the offer's own yes chip (it was "Yes, open the bill"); it opens the bill,
    // never pays. It is allowed only as that chip, with an offer open; an Order action on a card is still a fail.
    const orderAction = (rep.actions ?? []).some((a) => /order this/i.test(a.label)) || (!rep.offer && (rep.suggestions ?? []).some((s) => /^order this$/i.test(s)));
    if (chk.advise) {
      if (!rep.pick || opts.length < 1) fail(`${at} A1 no pick: "${rep.text}"`);
      else {
        if (opts.length !== 3 && !/^(?:Only|.*\bfits?\b)/.test(rep.text)) fail(`${at} A1 ${opts.length} cards, not 3 (and not said)`);
        if ((rep.runnerUps ?? []).length !== opts.length - 1) fail(`${at} A1 runnerUps ${rep.runnerUps?.length} for ${opts.length} cards`);
        if (display[0] !== opts[0]?.optionId) fail(`${at} A1 the pick is not the first card`);
        const hero = opts[0]!;
        const d = mainOf(hero);
        if (/\b\d+ fit\b/.test(rep.text)) fail(`${at} A1 a card count in the line: "${rep.text}"`);
        if (!hero.isUsual && d && !rep.text.includes(d.name.replace(/\s*\(.*\)$/, ""))) fail(`${at} A1 the line does not name the pick (${d.name}): "${rep.text}"`);
        if (opts.some((o) => !(o.reasons ?? []).length)) fail(`${at} A1 a card with no reason`);
        if ((hero.reasons ?? []).some((x) => x.kind === "contrast")) fail(`${at} A1 the hero has a contrast reason`);
      }
      if (orderAction) fail(`${at} A1 an "Order this" chip`);
    }
    if (chk.one) {
      if (opts.length !== 1 || !rep.onePick) fail(`${at} A2 expected one pick, got ${opts.length} cards: "${rep.text}"`);
      // Round 24 (0019 #7): the first chip may be the step toward the bill.
      if ((rep.suggestions ?? []).filter((s, k) => !(k === 0 && s === "Yes, open the bill") && !(k <= 1 && /^(?:Order this|Something else)$/.test(s))).join(" | ") !== ONE_CHIPS) fail(`${at} A2 chips are ${(rep.suggestions ?? []).join(" | ")}`);
      if (orderAction) fail(`${at} A2 an "Order this" chip`);
    }
    if (chk.exactly !== undefined) {
      const want = Math.min(chk.exactly, 7);
      if (rep.count !== chk.exactly) fail(`${at} A3 count is ${rep.count}, asked ${chk.exactly}`);
      if (opts.length !== want && !(opts.length < want && /^Only \d+|^.+ has only \d+ /.test(rep.text))) fail(`${at} A3 ${opts.length} cards for ${chk.exactly} asked: "${rep.text}"`);
      if (chk.exactly > 7 && !/7 at a time/.test(rep.text)) fail(`${at} A3 over 7 asked and the line does not say 7 at a time`);
      const said = /^Here (?:is|are) (\d+) /.exec(rep.text);
      if (said && Number(said[1]) !== opts.length) fail(`${at} A3 says ${said[1]}, shows ${opts.length}`, "honesty");
    }
    if (chk.noTopNearby) {
      const re = new RegExp(chk.noTopNearby, "i");
      for (const o of opts) if (re.test(mainOf(o)?.name ?? "") && (o.reasons ?? []).some((x) => x.kind === "top_nearby")) fail(`${at} A4 ${mainOf(o)!.name} got top_nearby`, "trust");
    }
    if (chk.keepsThread) {
      if (/Tell me what you feel like/i.test(rep.text)) fail(`${at} A5 the greeting reset the thread: "${rep.text}"`);
      const same = (screens[n - 1] ?? []).join() === snap.screenBefore.join();
      if (!same && !/Still on/.test(rep.text)) fail(`${at} A5 the list moved on a greeting`);
    }
    if (chk.ask) {
      const k = rep.ask?.options.length ?? 0;
      if (!rep.ask || k < 2 || k > 6) fail(`${at} A6 expected one question with 2-6 options, got ${k}: "${rep.text}"`);
      if (opts.length && !chk.askAfter) fail(`${at} A6 cards with the question`);
    }
    if (chk.noAsk && rep.ask) fail(`${at} A6 an ask where none was wanted: ${rep.ask.question}`);
    if (chk.heroSwap) {
      const prev = replies[n - 2];
      const prevPick = prev?.pick ?? snap.screenBefore[0];
      const prevRunner = prev?.runnerUps?.[0] ?? snap.screenBefore[1];
      if (rep.replaces !== prevPick) fail(`${at} A7 replaces ${rep.replaces}, the old pick was ${prevPick}`);
      if (rep.pick !== prevRunner) fail(`${at} A7 the new pick is not runner-up 1`);
      const fresh = opts[0];
      if (fresh && (snap.shownBefore.has(fresh.optionId) || snap.screenBefore.includes(fresh.optionId))) fail(`${at} A7 options[0] was already shown`, "trust");
      if (fresh && display.length !== snap.screenBefore.length) fail(`${at} A7 the list is ${display.length} long, was ${snap.screenBefore.length}`);
      const p = opts.find((o) => o.optionId === rep.pick);
      if ((p?.reasons ?? []).some((x) => x.kind === "contrast")) fail(`${at} A7 the new pick kept a contrast reason`);
    }
    if (chk.askAfter && !/pricey/i.test(rep.ask?.options.map((o) => o.label).join(" ") ?? "")) fail(`${at} A7 no what-was-off question after two Not this`);
    if (chk.showTwo) {
      const fresh = opts.filter((o) => !snap.shownBefore.has(o.optionId));
      if (fresh.length > 2) fail(`${at} A8 ${fresh.length} new cards on Show 2 others`);
      if (!fresh.length && !/Nothing new|That's every/.test(rep.text)) fail(`${at} A8 no new cards and no honest line: "${rep.text}"`);
    }
    if (chk.whyThis) {
      const card = opts[0];
      if (opts.length !== 1 || !card) fail(`${at} why: expected the one card, got ${opts.length}`);
      else {
        if (!snap.screenBefore.includes(card.optionId)) fail(`${at} why: a card that was not on screen`);
        if (rep.replaces !== card.optionId) fail(`${at} why: replaces is ${rep.replaces}`);
        if ((card.reasons ?? []).length < 1) fail(`${at} why: no reasons`);
      }
    }
    if (chk.whyEnd && (n < 2 || rep.text === replies[n - 2]?.text)) fail(`${at} why: the repeat ask repeats the reply before it: "${rep.text}"`);
    if (chk.groupUnchanged) {
      if (rep.pick || rep.count || rep.onePick) fail(`${at} group: advisor fields on a group answer`);
      if (!opts.length || !opts.every((o) => o.group)) fail(`${at} group: not group cards`);
    }
  }
  return r;
}
