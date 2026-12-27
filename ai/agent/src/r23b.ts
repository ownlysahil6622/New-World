// Round 23, Liang B (decision 0017 §4, §5, §6, §7, §10). Owner: Liang.
// One dispatcher, called by index.ts after the injection check and before the round 22, round 20, voice,
// advisor and general paths: reorder in one line, kitchen trust answers, compare and point, money and the pay
// moment, and the honest answers (health needs, "will it arrive by 8?"). In code, ₹0, every mode.
// finish23b runs on every reply, last: boilerplate once per conversation, spoken replies at most 18 words,
// no browse chips while paying, no empty reason lines.
import type { AgentReply, ConfirmationCard } from "@newworld/orders/types";
import type { GuardedTools } from "./guard.ts";
import { talk } from "./page.ts";
import { nameOf, r23b, wordCount, type Ctx23, type Turn23 } from "./common23.ts";
import { reorderAsk, reorderReply } from "./reorder.ts";
import { bestAsk, bestReply, trustAsk, trustReply } from "./kitchen.ts";
import { compareAsk, compareReply } from "./compare.ts";
import { moneyAsk, moneyReply, payChips, payReply } from "./money.ts";
import { arriveByAsk, arriveByReply, honestReply, howLongAsk, howLongReply, needsIn } from "./honest.ts";

export type { Ctx23, Turn23 } from "./common23.ts";

/**
 * Round 23 review (food-only scope, decision 0011): trust, time and money questions are answered only about our
 * food and orders. "Will my train arrive by 8?", "is my office clean?", "best hospital?", "can I pay my rent in
 * cash?" were answered with kitchen hygiene, food cards and the UPI line. A clearly non-food subject is refused.
 */
const OFF_SUBJECT = /\b(?:trains?|flights?|planes?|bus(?:es)?|metro|uber|ola|rapido|cabs?|taxis?|courier|parcels?|amazon|flipkart|hospitals?|clinics?|doctors?|dentists?|schools?|colleges?|gyms?|hotels?|salons?|spas?|malls?|parks?|banks?|atms?|cars?|bikes?|phones?|laptops?|movies?|cinemas?|rent|electricity|salary|loans?|emi|tickets?|school fees|petrol|diesel)\b/;
/** Places that can be a delivery address ("will it reach my office by 1?") but never the subject of a hygiene question. */
const OFF_PLACE = /\b(?:my |our |the )(?:office|home|house|flat|apartment|room|hostel|pg|bathroom|toilet|kitchen sink|city|area|street|building|society)\b/;
const OFF_LINE = "I only help with food, so I'll skip that one. Hungry?";

export function offSubject(text: string, kind: "trust" | "time" | "money" | "best"): boolean {
  const t = text.toLowerCase();
  if (OFF_SUBJECT.test(t)) return true;
  return kind === "trust" && OFF_PLACE.test(t);
}

export function turn23b(ctx: Ctx23, said: string, raw: string, opts: { conf?: ConfirmationCard; hasCards: boolean }): Turn23 | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const lastText = talk(st).lastText ?? "";
  const text = said.trim() || raw;
  const refuse = (): Turn23 => ({ reply: { text: OFF_LINE, suggestions: ["Dinner ideas", "Something light", "The usual"] } });
  // The pay moment first: with a bill open, "pay with app B" / "pay with GPay" is a recap and the UPI sheet.
  const pay = payReply(ctx, text, opts.conf, lastText);
  if (pay) return pay;
  const money = moneyAsk(text);
  if (money && offSubject(text, "money")) return refuse();
  if (money) {
    const r = moneyReply(ctx, money, opts.conf);
    if (r) return r;
  }
  const ro = reorderAsk(text);
  if (ro) return reorderReply(ctx, ro, /^(?:Last time, on|You usually get|On .+ you had)/.test(lastText));
  const tk = trustAsk(text);
  if (tk && offSubject(text, "trust")) return refuse();
  if (tk) return trustReply(ctx, text, tk);
  const mem = r23b(st);
  const pairLive = !!mem.compare && mem.compare.ids.every((id) => st.lastOptionIds.includes(id));
  const ca = compareAsk(text, pairLive);
  if (ca) {
    const r = compareReply(ctx, ca);
    if (r) return r;
  }
  if (bestAsk(text) && offSubject(text, "best")) return refuse();
  if (bestAsk(text)) {
    const r = bestReply(ctx, text);
    if (r) return r;
  }
  const needs = needsIn(text);
  if (needs.length) {
    const r = honestReply(ctx, text, needs);
    if (r) return r;
  }
  const by = arriveByAsk(text);
  if (by && offSubject(text, "time")) return refuse();
  if (by) return arriveByReply(ctx, text, by);
  if (howLongAsk(text) && offSubject(text, "time")) return refuse();
  if (howLongAsk(text)) {
    const r = howLongReply(ctx);
    if (r) return r;
  }
  return undefined;
}

const FEE_LINE = / ?(?:Prices are all in|All in): every fee is included\./;
const LEFT_OUT = / ?Left out anything with [^.]*\./;
const ALLERGEN_WORDS: Record<string, RegExp> = { peanut: /peanut/, tree_nut: /tree nut/, dairy: /dairy/, gluten: /gluten/, egg: /\begg/, soy: /\bsoy/, sesame: /sesame/, mustard: /mustard/, fish: /\bfish/, shellfish: /shellfish/ };

/**
 * Shortens a spoken line to at most 18 words: whole sentences first, keeping the sentence that names the pick
 * (`keep`, never cut inside it) and a closing question when they fit.
 */
export function capSpoken(s: string, max = 18, keep?: string): string {
  if (wordCount(s) <= max) return s;
  // A dish name may itself hold dots ("Mumbai Vada Pav Co.") or parentheses: shield it while we cut.
  // Round 23 review: so may a number ("rated 4.8" was cut to "rated 4."): decimals are shielded too.
  const K = "\u0001";
  const D = "\u0002";
  const shielded = (keep && s.includes(keep) ? s.split(keep).join(K) : s).replace(/(\d)\.(\d)/g, `$1${D}$2`);
  const back = (x: string) => (keep ? x.split(K).join(keep) : x).split(D).join(".");
  const wc = (x: string) => wordCount(back(x));
  // Parentheses outside the name ("(4 pcs)", "(Regular, 7 inch)") go first: they read badly aloud anyway.
  const plain = shielded.replace(/\s*\([^)]*\)/g, "");
  const sents = (plain.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [plain]).map((x) => x.trim()).filter(Boolean);
  if (wc(sents.join(" ")) <= max) return back(sents.join(" "));
  const q = sents.length > 1 && /\?$/.test(sents[sents.length - 1]!) ? sents[sents.length - 1]! : "";
  const body = q ? sents.slice(0, -1) : sents;
  const headOf = (x: string) => {
    const h = x.split(/,|;| which | but /)[0]!.trim().replace(/[.!?:]$/, "");
    return wc(h) >= 3 ? `${h}.` : x;
  };
  // The sentence with the pick's name is the one we must keep.
  const at = keep ? body.findIndex((x) => x.includes(K)) : -1;
  const must = at >= 0 ? (wc(body[at]!) + (q ? wc(q) : 0) <= max ? body[at]! : headOf(body[at]!)) : undefined;
  const out: string[] = [];
  let room = max - (q ? wc(q) : 0) - (must ? wc(must) : 0);
  if (room < 0 && must) return back(wc(must) <= max ? must : must.split(/\s+/).slice(0, max).join(" "));
  for (let i = 0; i < body.length; i++) {
    if (i === at) {
      out.push(must!);
      continue;
    }
    const x = body[i]!;
    if (wc(x) <= room) {
      out.push(x);
      room -= wc(x);
    } else if (!must && !out.length) {
      const h = headOf(x);
      if (wc(h) <= room) {
        out.push(h);
        room -= wc(h);
      }
    }
  }
  if (!out.length) out.push(body[0]!.split(/\s+/).slice(0, Math.max(3, room)).join(" ").replace(/[,;:]$/, "") + ".");
  return back([...out, q].filter(Boolean).join(" ").replace(/\.\./g, "."));
}

/** Runs last on every reply (after chips and the thread anchor). */
export function finish23b(tools: GuardedTools, reply: AgentReply): AgentReply {
  const mem = r23b(tools.state);
  const said = new Set(mem.said ?? []);
  let r = payChips(reply);
  let text = r.text;
  const onBill = !!r.confirmation;
  // Boilerplate once per conversation (and on the bill). An allergen said in chat is kept every time.
  const fee = FEE_LINE.exec(text)?.[0]?.trim();
  if (fee) {
    if (said.has(fee) && !onBill) text = text.replace(FEE_LINE, "");
    said.add(fee);
  }
  const left = LEFT_OUT.exec(text)?.[0]?.trim();
  if (left) {
    const chat = [...tools.state.extraAllergens].some((a) => ALLERGEN_WORDS[a]?.test(left.toLowerCase()));
    if (said.has(left) && !onBill && !chat) text = text.replace(LEFT_OUT, "");
    said.add(left);
  }
  mem.said = [...said].slice(-20);
  if (text !== r.text) r = { ...r, text: text.replace(/\s+/g, " ").trim() };
  if (r.spoken) {
    const hero = r.options?.find((o) => o.optionId === r.pick) ?? r.options?.[0];
    const s = capSpoken(r.spoken, 18, hero ? nameOf(tools, hero) : undefined);
    if (s !== r.spoken) r = { ...r, spoken: s };
  }
  // No empty reason lines on any card.
  if (r.options?.some((o) => o.reasons?.some((x) => !x.claim.trim() || !x.evidence.trim()))) {
    for (const o of r.options) if (o.reasons) o.reasons = o.reasons.filter((x) => x.claim.trim() && x.evidence.trim());
  }
  return r;
}

const ALLERGEN_SAY: Record<string, string> = { peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish" };

/**
 * Guillermo (round 23): a service or guard error in plain words for the reply, never its raw text (dish ids,
 * "tree_nut"). Allergens use the bill's words.
 */
export function plainError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  const found = Object.keys(ALLERGEN_SAY).filter((a) => new RegExp(`\\b${a}\\b`).test(m));
  if (found.length) return `it has ${found.map((a) => ALLERGEN_SAY[a]).join(" and ")}, which you avoid`;
  if (/\b(?:non_veg|non-veg|diet|veg|jain|vegan|egg)\b/i.test(m)) return "it doesn't fit your diet";
  if (/sold out|unavailable|not available|closed/i.test(m)) return "it's sold out or the kitchen is closed";
  if (/allerg/i.test(m)) return "your allergies need confirming first";
  return "something on the menu changed";
}
