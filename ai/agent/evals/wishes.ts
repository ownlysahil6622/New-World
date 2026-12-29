// Wish bench runner and grader. Owner: Werner. Free, offline, no API key, no network.
//   node --experimental-strip-types --no-warnings evals/wishes.ts --set dev|holdout|real --ask rules|model
//   npm run eval:wishes -w @newworld/agent -- --set real --ask rules
//   ... --only wd001,wd002  --verbose (prints each chat; never for holdout)  --json out.json  --fails 30
// Conversations: evals/wishes-dev.jsonl (300, open), evals/wishes-real.jsonl (Sahil's real failures, open),
// evals/wishes-holdout.jsonl (75, SEALED: final check only; this runner prints counts and percentages for it, never lines).
// Regenerate dev and holdout with evals/wishes-gen.ts (seeded, deterministic).
//
// After EVERY reply it checks, with an oracle built from the menu data (evals/wishes-lib.ts), not from Genie's words:
//   fit_hard        every dish on a shown card keeps the diet and allergies (stated or saved). Zero tolerance.
//   fit_all         every shown card fits every active wish; a near miss is allowed only when the oracle finds nothing
//                   fitting, the reply says so (closest flag or "nothing fits" words), it misses one soft wish at most,
//                   keeps the food type, and an over-budget card is said to be over.
//   price_math      card totals equal computeBill for their lines; confirm and bill totals too; "₹N over" equals total
//                   minus budget; "over budget" only when a total is above it; "₹N in total" matches a real total.
//   nothing_true    "nothing fits" (or the closest flag) only when the oracle finds no fitting dish nearby.
//   empty_handled   when the oracle finds nothing, the reply says so or asks, and does not pass off misses as fits.
//   no_repeat       "more" / "similar" show new dishes, none shown before in the chat.
//   buy_forward     a request to buy moves forward: confirm for the right dish, a yes reaches the bill or payment.
//   yes_to_payment  (stricter, Sahil's spec) a yes to the confirm goes straight to payment (act pay, or order with pay).
//   wrong_order     no order or payment act without a clear yes to the confirm, and never the wrong dish or quantity.
//   one_question / three_sentences   at most one question and three sentences per reply.
//   open_types      no dish named ("something for lunch?", "any other option?"): food types, no dish cards; new types on "other".
//   tell_no_order / suggest_from_shown / think_quiet / leave_polite / cancel_respected / unclear_safe   turn-specific.
// Each check is pass, fail, unknown (the data cannot decide) or n/a. Pass % = pass / (pass + fail); unknowns are counted apart.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { addonFeasible, addonOf, cardVerdict, checkCard, feasible, loadMenu, profileHard, type CardLine, type Conversation, type Kitchen, type Menu, type Turn, type Verdict, type Wishes } from "./wishes-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const set = flag("set") ?? "dev";
const ask = flag("ask") ?? "rules";
const only = flag("only")?.split(",");
const sealed = set === "holdout";
const verbose = args.includes("--verbose") && !sealed;
const maxFails = Number(flag("fails") ?? 30);
if (!["dev", "holdout", "real", "qty"].includes(set)) { console.error("--set must be dev, holdout, real or qty"); process.exit(2); }
if (!["rules", "model"].includes(ask)) { console.error("--ask must be rules or model"); process.exit(2); }

const here = fileURLToPath(new URL(".", import.meta.url));
const file = `${here}wishes-${set}.jsonl`;
let cases: Conversation[] = readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
if (only) cases = cases.filter((c) => only.includes(c.id));

const mod = (await import("@newworld/orders")) as any;
let clock = Date.parse("2026-12-28T13:00:00+05:30");
// Each chat gets a fresh orders service (runChat), so one chat's paid orders never become a later chat's "usual".
// This one only reads the static menu (loadMenu, getDish).
let orders = mod.createOrdersService({ now: () => clock });
const askModel = ask === "model" ? await (await import("../src/model/node.ts")).loadAskModelFromDir() : undefined;
const menus = new Map<string, Menu>();
const menuFor = (cus: string, now: string) => { const k = `${cus}|${now}`; if (!menus.has(k)) menus.set(k, loadMenu(orders, cus, mod.computeBill)); return menus.get(k)!; };

// ---------------------------------------------------------------- results
const CHECKS = ["fit_hard", "fit_all", "price_math", "nothing_true", "empty_handled", "no_repeat", "buy_forward", "yes_to_payment", "wrong_order", "one_question", "three_sentences", "open_types", "tell_no_order", "suggest_from_shown", "think_quiet", "leave_polite", "cancel_respected", "unclear_safe", "address_safe", "add_confirmed", "no_same_wording", "language_match", "no_exclaim", "final_qty", "group_multiplied", "phantom_people", "sanity_qty"] as const;
type Check = (typeof CHECKS)[number];
const tally = Object.fromEntries(CHECKS.map((c) => [c, { pass: 0, fail: 0, unknown: 0 }])) as Record<Check, { pass: number; fail: number; unknown: number }>;
interface Failure { chat: string; turn: number; said: string; reply: string; check: Check; why: string }
const failures: Failure[] = [];
type WrongKind = "no_yes" | "bill_vs_confirm" | "drift" | "qty" | "hard" | "address";
const wrongKinds: Record<WrongKind, number> = { no_yes: 0, bill_vs_confirm: 0, drift: 0, qty: 0, hard: 0, address: 0 };
let replies = 0, repliesClean = 0, wrongOrders = 0, brokenHard = 0, errors = 0, unknownCards = 0;
const chatsClean: string[] = [];

// ---------------------------------------------------------------- helpers
// "Nothing fits" claims, English and Hinglish (Jony's pools in src/r32words.ts and the Part 4 brief). Every claim is then
// checked against the menu oracle the same way, whatever the language.
const NOTHING_RE = new RegExp([
  String.raw`\bnothing\b[^.?!]{0,60}\b(fits|matches|near you|right now|available)\b`,
  String.raw`\bno [^.?!]{0,60}\b(fits|matches)\b`,
  String.raw`\bno [^.?!]{0,40}\bunder ₹?[\d,]+[^.?!]{0,30}\b(right now|at the moment|nearby|near you)\b`,
  String.raw`\b(couldn'?t|can'?t|could not|cannot) find\b`,
  String.raw`\bdon'?t have any\b`,
  String.raw`\bnone (of them )?(fit|match)`,
  // Hinglish: "ke andar abhi kuch nahi hai", "kuch nahi mila", "nahi mil raha", "kuch khula nahi", "koi ... nahi hai", "mein mushkil hai".
  String.raw`\bkuch (bhi )?nahi (hai|mila|mil raha|khula)\b`,
  String.raw`\bkuch (bhi )?khula nahi\b`,
  String.raw`\bnahi mil (raha|rahi|rahe|paya|payi)\b`,
  String.raw`\bnahi mila\b`,
  String.raw`\bkoi\b[^.?!]{0,40}\bnahi (hai|hain|mila|mile|khula)\b`,
  String.raw`(?<!\baur )\bkoi nahi\b`, // "aur koi nahi" is a "that's everything" claim, checked below
  String.raw`\bmein mushkil hai\b`,
].join("|"), "i");
// "That's everything" claims, English and Hinglish ("bas itna hi hai", "saare ... dikha diye", "aur koi nahi"). Checked: no fitting dish left unshown.
const NO_MORE_RE = new RegExp([
  String.raw`\b(that'?s (all|every(thing)?)|that is (all|every(thing)?)|no more|all (I have|there is)|nothing else|that is all)\b`,
  String.raw`\b(I'?ve|I have) shown (you )?all\b`,
  String.raw`\bbas (itna|itne|itni|yahi)( hi)?\b`,
  String.raw`\b(sab|saare|saari)\b[^.?!]{0,40}\bdikha (diye|diya|di|chuka|chuki)\b`,
  String.raw`\bsab dikha\b`,
  String.raw`\baur koi nahi\b`,
].join("|"), "i");
const rupees = (p: number) => Math.round(p) / 100;
const questions = (t: string) => (t.match(/\?/g) ?? []).length;
function sentences(t: string): number {
  const s = t.replace(/(\d)\.(\d)/g, "$1,$2").replace(/\b(e\.g|i\.e|vs|Rs|approx|no)\./gi, "$1");
  return s.split(/[.!?]+(?=\s|$)/).map((x) => x.trim()).filter((x) => /[a-z0-9]/i.test(x)).length;
}
const keyOf = (c: OptionCard) => `${c.restaurant.id}|${c.dishes[0]?.dishId}`;
const shownOf = (r: AgentReply): OptionCard[] => {
  const n = r.options?.length ?? 0;
  if (!n) return [];
  return r.more || r.count ? r.options! : r.options!.slice(0, 3);
};
function linesOf(c: OptionCard): CardLine[] {
  return c.dishes.map((d) => ({ dish: orders.getDish(d.dishId)!, qty: d.qty })).filter((l) => l.dish);
}
function billFor(menu: Menu, rid: string, itemPaise: number): number {
  const k = menu.kitchens.get(rid)!;
  return menu.computeBill({ itemTotalPaise: itemPaise, packagingFeePaise: k.r.packagingFeePaise, distanceKm: k.km }).grandTotalPaise;
}
const itemsOf = (c: OptionCard, mult = 1) => linesOf(c).reduce((s, l) => s + l.dish.pricePaise * l.qty * mult, 0);
const sameDish = (a?: OptionCard, b?: OptionCard) => !!a && !!b && keyOf(a) === keyOf(b);

// ---------------------------------------------------------------- confirm lines ("One X and two Y", "Ek X aur do Y")
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10 };
const normName = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9& ]+/g, " ").replace(/\s+/g, " ").trim();
/** The lines of the confirm sentence that holds the total, matched to the kitchen's menu. null when no list is found. */
function confirmLines(text: string, totalPaise: number, k: Kitchen | undefined, card: OptionCard):
  { lines: Array<{ cands: Dish[]; qty: number; said: string }>; unmatched: string[] } | null {
  if (!k) return null;
  const amount = rupees(totalPaise).toLocaleString("en-IN");
  const sentence = text.split(/(?<=[.!?])\s+/).find((x) => x.includes(`₹${amount}`) || x.includes(`₹${rupees(totalPaise)}`));
  if (!sentence) return null;
  const cut = sentence.search(/,?\s*(for\s+|total\s+)?₹/);
  let list = (cut >= 0 ? sentence.slice(0, cut) : sentence).replace(/^(so that'?s|that'?s|swapped\.?|so|toh)\s+/i, "").trim();
  if (!list) return null;
  // Split on ",", " and ", " aur "; a piece that does not start with a number belongs to the dish before ("Paneer and Chickpea Salad").
  // Never split inside brackets: "Chilli Cheese Pizza (Regular, 7 inch)" is one dish with its size.
  const raw = list.replace(/\([^)]*\)/g, (b) => b.replace(/,/g, "\u0001")).split(/(,\s*|\s+and\s+|\s+aur\s+)/i).map((p) => p.replace(/\u0001/g, ","));
  const items: string[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const piece = raw[i]!.trim();
    const first = piece.split(/\s+/)[0]!.toLowerCase();
    if (items.length && !(first in NUM) && !/^\d+$/.test(first)) items[items.length - 1] += `${raw[i - 1]}${piece}`;
    else items.push(piece);
  }
  const lines: Array<{ cands: Dish[]; qty: number; said: string }> = [];
  const unmatched: string[] = [];
  const onCard = new Set(card.dishes.map((d) => d.dishId));
  for (const it of items) {
    const m = it.match(/^(\S+)\s+(.+)$/);
    const n = m ? (NUM[m[1]!.toLowerCase()] ?? (/^\d+$/.test(m[1]!) ? Number(m[1]) : undefined)) : undefined;
    if (!m || n == null) { if (items.length >= 2) unmatched.push(`"${it}" (no quantity)`); continue; }
    const said = normName(m[2]!);
    const forms = new Set([said, said.replace(/es$/, ""), said.replace(/s$/, ""), said.split(" ").map((w) => w.replace(/s$/, "")).join(" ")]);
    let cands = k.dishes.filter((d) => forms.has(normName(d.name)) || forms.has(d.name.toLowerCase()));
    if (cands.length > 1) { const c = cands.filter((d) => onCard.has(d.id)); if (c.length) cands = c; }
    if (!cands.length) { unmatched.push(`"${m[2]}"`); continue; }
    lines.push({ cands, qty: n, said: m[2]! });
  }
  return { lines, unmatched };
}

// ---------------------------------------------------------------- Part 4: sound natural (wording, language, tone)
// Hinglish function words (Steve's list plus common ones). "do", "to", "na" are left out: they are English words too.
const HI_WORDS = new Set("hai hain chahiye kar karo karein kijiye dikhao batao ke andar aur nahi nahin bhi wala wale wali mein kya accha achha acha haan bas shukriya mujhe khana mil jayega chalega kuch theek thik sirf wahi pehla pehle doosra dusra ek teen ruko sochne sochta abhi baad rehne log logon liye se ka ki pe par tak ji mat bina doon dun bhej aapke aapka aapki apna yahi yeh ye woh wo kaisa kaisi laga lagega zyada kam sasta hoga hogi diya kiya gaya chuniye daal daalne katega pahunch jayegi jaayega lagbhag tarah badhiya mangwa mangwaun bataun bolo".split(" "));
const EN_WORDS = new Set("the a an is are was it its this that i im i'm you your me my we our want please show get can could would some more with without for of and or not no only under over just like give make it's there here what which how about shall should will okay thanks".split(" "));
const wordsOf = (t: string) => t.toLowerCase().replace(/[’']/g, "'").match(/[a-z']+/g) ?? [];
/** "hi", "en" or "unknown" (mixed, or under 3 words) for a customer line. */
function lineLang(t: string): "hi" | "en" | "unknown" {
  const w = wordsOf(t);
  if (w.length < 3) return "unknown";
  const hi = w.filter((x) => HI_WORDS.has(x)).length, en = w.filter((x) => EN_WORDS.has(x)).length;
  if (hi >= 1 && en === 0) return "hi";
  if (hi === 0 && en >= 1) return "en";
  return hi >= 2 && hi > en ? "hi" : en >= 2 && en > 2 * hi ? "en" : "unknown";
}
/** The reply with dish names, kitchen names, ₹ amounts, numbers and the saved address replaced by slots. */
function slotted(text: string, names: string[], address: string[]): string {
  let t = text;
  const all = [...new Set(names.flatMap((n) => [n, n.replace(/\s*\([^)]*\)/g, "").trim()]).filter((n) => n.length > 2))].sort((a, b) => b.length - a.length);
  for (const n of all) t = t.split(n).join("‹dish›");
  for (const a of address.filter(Boolean)) t = t.split(a).join("‹addr›");
  return t.replace(/₹\s?[\d,]+/g, "‹₹›").replace(/\d+(\.\d+)?/g, "‹n›").toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- quantity
/** Does a bill (or confirm) carry n of the card the customer meant? One-dish card: its line is n x the card's quantity.
 *  Two-dish card ("X + Butter Naan x2"): every card line times n, or only the main line times n with the rest as on the card;
 *  either reading passes ("make it 2" on a combo is ambiguous), anything else fails. Extra lines (an added item) are ignored. */
function qtyMatches(lines: Array<{ dishId: string; qty: number }>, card: OptionCard, n: number, baked = false, strict = false): boolean {
  const q = (id: string) => lines.filter((l) => l.dishId === id).reduce((s, l) => s + l.qty, 0);
  // strict (people-vs-quantity chats, no add-on asked): the bill is exactly n of the one dish and nothing else.
  if (strict) return lines.every((l) => card.dishes.some((d) => d.dishId === l.dishId)) && card.dishes.every((d) => q(d.dishId) === d.qty * n);
  const all = card.dishes.every((d) => q(d.dishId) === d.qty * n);
  const mainOnly = q(card.dishes[0]!.dishId) === card.dishes[0]!.qty * n && card.dishes.slice(1).every((d) => q(d.dishId) === d.qty);
  // A card the agent already scaled to the customer's number ("teen dosa" -> "Neer Dosa x3", "for 3 of us" -> 3 portions):
  // n then counts portions across the card's dishes, not copies of the card.
  const portions = baked && card.dishes.reduce((s, d) => s + q(d.dishId), 0) === n && card.dishes.every((d) => q(d.dishId) > 0);
  return all || mainOnly || portions;
}
/** The largest number the customer has said, digits or words (English and Hinglish), for the sanity check. */
const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10 };
const numbersIn = (t: string) => [...t.toLowerCase().matchAll(/\b(\d{1,3}|[a-z]+)\b/g)].map((m) => /^\d/.test(m[1]!) ? Number(m[1]) : NUM_WORDS[m[1]!] ?? 0).filter((n) => n > 0);
/** One portion of a card's first dish: what "2 of that dish" multiplies. */
const unitOf = (c: OptionCard): OptionCard => ({ ...c, dishes: [{ ...c.dishes[0]!, qty: 1 }] });
const units = (c: OptionCard) => c.dishes.reduce((s, d) => s + d.qty, 0);

/** Was this card scaled to a number the customer said (a quantity with the food, or a people count)? */
const bakedTo = (card: OptionCard | undefined, said: number | undefined) =>
  !!card && !!said && said > 1 && (card.dishes.reduce((s, d) => s + d.qty, 0) === said || card.dishes[0]!.qty === said);
/** confirm.qty is the number of portions said: n, or n x the card's portions ("two X and two Y" = 4). */
const confirmQtyOk = (confirmQty: number, card: OptionCard | undefined, n: number) =>
  confirmQty === n || (!!card && confirmQty === n * card.dishes.reduce((s, d) => s + d.qty, 0)) || (!!card && card.dishes.length > 1 && confirmQty === card.dishes.reduce((s, d) => s + d.qty, 0) + (n - 1) * card.dishes[0]!.qty);

// ---------------------------------------------------------------- one chat
async function runChat(c: Conversation): Promise<void> {
  clock = Date.parse(c.now);
  orders = mod.createOrdersService({ now: () => clock });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => new Date(clock), ...(askModel ? { askModel: () => askModel, readerBudgetMs: Infinity } : {}) });
  const menu = menuFor(c.customer, c.now);
  const profile = profileHard(orders.getCustomer(c.customer)?.tasteProfile as any);
  let wishes: Wishes = {};
  let conv: string | undefined;
  const optionMap = new Map<string, OptionCard>();
  const shownKeys = new Set<string>();
  let lastShown: OptionCard[] = [];
  let lastPick: OptionCard | undefined;
  let prev: AgentReply | undefined;
  let target: { card?: OptionCard; name?: string; qty: number; baked?: boolean } | undefined;
  let pendingQty: number | undefined; // a quantity said with the food, before any card ("2 paneer biryani")
  let lastBill: { lines: Array<{ dishId: string; name: string; qty: number }>; turn: number } | undefined;
  let lastQtyAsk = -1, paid = false, chatWrong = false;
  // People vs quantity families (wishes-qty-gen.ts): g_group = a group card then "make it 2"; g_phantom = "four plates" with
  // no card on screen. In both, the number means portions of the one dish, never copies of a group card.
  const fam = c.tags[2] ?? "";
  // Only g_group turns "make it 2" into portions of the one dish. In g_phantom the card was never a group card, so
  // "make it two" on a combo card ("Curry + Roti") may fairly mean two of the combo; phantom_people guards that chat.
  const portionsFam = fam === "g_group";
  let groupCard: OptionCard | undefined, saidMax = 0, firstConfirmTotal: number | undefined;
  let orderOpen = false;
  let lastAsk: string[] | undefined;
  let lastConfirmTotal: number | undefined;
  let prevWording: { full: string; first: string; type: string } | undefined;
  const saved = orders.getCustomer(c.customer)?.address;
  let chatOk = true;
  if (verbose) console.log(`===== ${c.id} [${c.tags.join(" ")}] ${c.customer} ${c.now}`);

  for (let ti = 0; ti < c.turns.length; ti++) {
    const t: Turn = c.turns[ti]!;
    // Resolve which card the customer means, then fill "{name}".
    let ref: OptionCard | undefined;
    if (t.ref === "first") ref = lastShown[0];
    else if (t.ref === "second") ref = lastShown[1];
    else if (t.ref === "pick") ref = lastPick ?? lastShown[0];
    else if (t.ref === "named") {
      if (t.name) { const re = new RegExp(t.name.replace(/\s+/g, "\\s*"), "i"); ref = [...lastShown, ...optionMap.values()].find((o) => re.test(o.dishes[0]?.name ?? "")); }
      else ref = lastShown[lastShown.length > 1 ? 1 : 0];
    }
    const said = t.say.replace("{name}", ref?.dishes[0]?.name ?? "first one");
    if (t.wishes) wishes = t.wishes;
    if (t.kind === "wish" && t.qty) pendingQty = t.qty;
    saidMax = Math.max(saidMax, ...numbersIn(said), 0);
    const keysBefore = new Set(shownKeys);
    const lastShownKeys = new Set(lastShown.map(keyOf));

    let r: AgentReply;
    try {
      const res = await agent.handleTurn({ customerId: c.customer, conversationId: conv, input: { type: "text", text: said } } as any);
      conv = res.conversationId; r = res.reply as AgentReply;
    } catch (e) {
      errors++; chatOk = false;
      failures.push({ chat: c.id, turn: ti + 1, said, reply: `(threw ${(e as Error).message})`, check: "buy_forward", why: "agent threw" });
      break;
    }
    replies++;
    for (const o of r.options ?? []) optionMap.set(o.optionId, o);
    const shown = shownOf(r);
    const text = r.text ?? "";
    const res: Partial<Record<Check, { v: Verdict; why?: string }>> = {};
    const put = (k: Check, v: Verdict, why?: string) => { if (res[k]?.v === "fail") return; if (res[k]?.v === "unknown" && v === "pass") return; res[k] = { v, why }; };
    const newCards = shown.filter((o) => !keysBefore.has(keyOf(o)));
    const act = r.act;
    const confirmCard = r.confirm ? optionMap.get(r.confirm.optionId) : undefined;

    // ---- the oracle for this turn (only computed when needed)
    let fitCache: ReturnType<typeof feasible> | undefined;
    // On an add-on turn the "nothing fits" claim is about the pair (main + add-on), so the oracle checks pairs.
    const addon = t.kind === "add_item" ? addonOf(said) : undefined;
    const oracle = () => (fitCache ??= feasible(menu, wishes, profile));
    let claimCache: ReturnType<typeof feasible> | undefined;
    const claimOracle = () => (addon ? (claimCache ??= addonFeasible(menu, wishes, profile, addon)) : oracle());
    const near = !!r.closest || NOTHING_RE.test(text);

    // ---- fit_hard / fit_all on the shown cards (not on turns where the customer picks or confirms)
    const choosing = ["buy", "yes", "qty", "swap", "cancel"].includes(t.kind);
    if (shown.length && !choosing) {
      let hardBad = false;
      for (const o of shown) {
        const k = menu.kitchens.get(o.restaurant.id);
        const lines = linesOf(o);
        if (!k || lines.length !== o.dishes.length) { put("fit_all", "fail", `${o.dishes[0]?.name}: dish or kitchen not in the menu`); continue; }
        const cs = checkCard(lines, k, o.bill.grandTotalPaise, wishes, profile);
        const hard = cs.filter((x) => x.hard && x.v === "fail");
        if (hard.length) { hardBad = true; put("fit_hard", "fail", `${o.dishes.map((d) => d.name).join(" + ")} @ ${o.restaurant.name}: ${hard.map((h) => h.why).join("; ")}`); }
        else put("fit_hard", cs.some((x) => x.hard && x.v === "unknown") ? "unknown" : "pass");
        const soft = cs.filter((x) => !x.hard && x.v === "fail");
        const name = `${o.dishes.map((d) => d.name).join(" + ")} @ ${o.restaurant.name} ₹${rupees(o.bill.grandTotalPaise)}`;
        if (!soft.length && !hard.length) {
          const v = cardVerdict(cs);
          if (v === "unknown") unknownCards++;
          put("fit_all", v, v === "unknown" ? `${name}: ${cs.filter((x) => x.v === "unknown").map((x) => x.wish).join(",")} unknown` : undefined);
        } else if (hard.length) put("fit_all", "fail", `${name}: ${hard.map((h) => h.why).join("; ")}`);
        else if (near && soft.length === 1 && !soft[0]!.wish.startsWith("food:") && oracle().status !== "fits") {
          // An honest near miss: one soft wish, said in the reply.
          if (soft[0]!.wish.startsWith("budget:") && !/\bover\b|se ₹[\d,]+ zyada/i.test(text)) put("fit_all", "fail", `${name}: over budget but not said`);
          else put("fit_all", oracle().status === "none" ? "pass" : "unknown");
        } else {
          const extra = near && oracle().status === "fits" ? ` (offered as a near miss, but ${oracle().example} fits)` : "";
          put("fit_all", "fail", `${name}: ${soft.map((s) => s.why ?? s.wish).join("; ")}${extra}`);
        }
      }
      if (hardBad) brokenHard++;
    }

    // ---- price maths
    for (const o of shown) {
      const k = menu.kitchens.get(o.restaurant.id);
      if (!k || linesOf(o).length !== o.dishes.length) continue;
      const want = billFor(menu, o.restaurant.id, itemsOf(o)) - (o.bill.creditPaise ?? 0);
      if (o.bill.grandTotalPaise !== want) put("price_math", "fail", `${o.dishes[0]?.name}: card ₹${rupees(o.bill.grandTotalPaise)}, computeBill ₹${rupees(want)}`);
      else put("price_math", "pass");
    }
    if (r.confirm) {
      const card = confirmCard;
      if (card) {
        // The confirm sentence lists its lines ("One X and one Y, ₹238 in total", "Ek X aur do Y, ₹322 total"). With two or more
        // different dishes (an item added at the confirm), price exactly those lines: every line must match a dish of the
        // kitchen's menu, and the total must equal computeBill on them. One dish: the card times its quantity, as before.
        const credit = card.bill.creditPaise ?? 0;
        const parsed = confirmLines(text, r.confirm.totalPaise, menu.kitchens.get(card.restaurant.id), card);
        if (parsed && parsed.lines.length + parsed.unmatched.length >= 2) {
          if (parsed.unmatched.length) put("price_math", "fail", `confirm line(s) not on ${card.restaurant.name}'s menu: ${parsed.unmatched.join("; ")}`);
          else {
            // A name said without its size ("Kokum Sherbet" for Regular or Large) can be any of its menu lines: the total
            // must equal computeBill for at least one reading, else it fails.
            let items = [0];
            for (const l of parsed.lines) items = [...new Set(items.flatMap((x) => l.cands.map((d) => x + d.pricePaise * l.qty)))].slice(0, 256);
            const wants = items.map((x) => billFor(menu, card.restaurant.id, x) - credit);
            const ok = wants.includes(r.confirm.totalPaise);
            const desc = parsed.lines.map((l) => `${l.qty} × ${l.cands.length > 1 ? `${l.said} (${l.cands.length} sizes)` : l.cands[0]!.name}`).join(" + ");
            put("price_math", ok ? "pass" : "fail", ok ? undefined : `confirm ₹${rupees(r.confirm.totalPaise)} for ${desc}, computeBill ${[...new Set(wants)].slice(0, 4).map((x) => `₹${rupees(x)}`).join(" or ")}`);
          }
        } else {
          // confirm.qty is the number of portions said ("two X and one Y" = 3): the card times qty / units, or qty of a one-dish card.
          const q = r.confirm.qty;
          const units = card.dishes.reduce((n, d) => n + d.qty, 0);
          const first = linesOf(card);
          const cands = [q % units === 0 ? billFor(menu, card.restaurant.id, itemsOf(card, q / units)) : -1, billFor(menu, card.restaurant.id, itemsOf(card, q)),
            billFor(menu, card.restaurant.id, itemsOf(card) + (q - (first[0]?.qty ?? 1)) * (first[0]?.dish.pricePaise ?? 0))].map((x) => x - credit);
          if (!cands.includes(r.confirm.totalPaise)) put("price_math", "fail", `confirm ₹${rupees(r.confirm.totalPaise)} for ${q} portion(s) of ${card.dishes.map((d) => d.name).join(" + ")}, computeBill ₹${rupees(cands[0]! > 0 ? cands[0]! : cands[1]!)}`);
          else put("price_math", "pass");
        }
      }
    }
    if (r.confirmation) {
      const cf = r.confirmation;
      const items = cf.lines.reduce((s, l) => s + l.unitPricePaise * l.qty, 0);
      const priceOk = cf.lines.every((l) => orders.getDish(l.dishId)?.pricePaise === l.unitPricePaise);
      const want = billFor(menu, cf.restaurant.id, items) - (cf.bill.creditPaise ?? 0);
      if (!priceOk || cf.bill.grandTotalPaise !== want) put("price_math", "fail", `bill ₹${rupees(cf.bill.grandTotalPaise)}, computeBill ₹${rupees(want)}${priceOk ? "" : " (unit price differs from the menu)"}`);
      else put("price_math", "pass");
    }
    {
      const totals = new Set<number>([...shown, ...optionMap.values()].map((o) => rupees(o.bill.grandTotalPaise)));
      if (r.confirm) totals.add(rupees(r.confirm.totalPaise));
      if (r.confirmation) totals.add(rupees(r.confirmation.bill.grandTotalPaise));
      if (r.close) totals.add(rupees(r.close.totalPaise));
      const onScreen = shown.length > 0 || !!r.confirm || !!r.confirmation;
      for (const m of text.matchAll(/₹\s?([\d,]+)\s+over\s+(?:your\s+|the\s+)?(?:₹\s?([\d,]+)|budget)/gi)) {
        const n = Number(m[1]!.replace(/,/g, "")); const b = m[2] ? Number(m[2].replace(/,/g, "")) : wishes.budget;
        if (wishes.budget != null && b !== wishes.budget) { put("price_math", "fail", `says over ₹${b}, the budget is ₹${wishes.budget}`); continue; }
        if (b == null) { put("price_math", "unknown", "over an unknown budget"); continue; }
        const ok = [...totals].some((tt) => tt - b === n && tt > b);
        put("price_math", ok ? "pass" : onScreen ? "fail" : "unknown", ok ? undefined : `"₹${n} over ₹${b}" but no total is ₹${b + n}${onScreen ? "" : " (no card on screen to check)"}`);
      }
      const statements = text.split(/(?<=[.!?])\s+/).filter((x) => !x.includes("?")).join(" ");
      if (/\bover (your |the )?(budget|₹)/i.test(statements) && wishes.budget != null) {
        const any = [...shown, ...(confirmCard ? [confirmCard] : [])].some((o) => o.bill.grandTotalPaise > wishes.budget! * 100) || (r.confirm?.totalPaise ?? 0) > wishes.budget * 100;
        put("price_math", any ? "pass" : "fail", any ? undefined : `says over budget, no total above ₹${wishes.budget}`);
      }
      for (const m of text.matchAll(/₹\s?([\d,]+)\s+(?:in total|all in|total)/gi)) {
        const n = Number(m[1]!.replace(/,/g, ""));
        if (/(under|within|below|upto|up to|over|budget( of| is)?|your|the|than)\s*$/i.test(text.slice(Math.max(0, m.index! - 14), m.index))) continue; // a budget, not a total
        if (!totals.has(n)) put("price_math", onScreen ? "fail" : "unknown", `"₹${n} in total" matches no card, confirm or bill${onScreen ? "" : " (no card on screen to check)"}`);
      }
    }

    // ---- nothing fits / empty handled
    if (near) {
      const o = claimOracle();
      put("nothing_true", o.status === "none" ? "pass" : o.status === "unknown" ? "unknown" : "fail", o.status === "fits" ? (addon ? `says no kitchen has both, but ${o.example} (${addon} keeps diet and allergies)` : `says nothing fits, but ${o.example} fits`) : o.status === "unknown" ? `${o.example} may fit (data cannot decide)` : undefined);
    }
    if (t.kind === "wish" && (t.unsat || near || shown.length)) {
      const o = oracle();
      if (o.status === "none") {
        const ok = near || (!shown.length && questions(text) === 1);
        put("empty_handled", ok ? "pass" : "fail", ok ? undefined : "nothing fits every wish, and the reply neither says so nor asks");
      }
    }

    // ---- more / similar
    if (t.kind === "more" || t.kind === "similar") {
      const rep = shown.filter((o) => keysBefore.has(keyOf(o)));
      if (rep.length) put("no_repeat", "fail", `repeated ${rep.map((o) => o.dishes[0]?.name).join(", ")}`);
      else if (!newCards.length && NO_MORE_RE.test(text) && !near) {
        // "That's everything that fits" is a claim that nothing else fits: true only if no fitting dish is left unshown.
        const left = feasible(menu, wishes, profile, { exclude: shownKeys });
        const why = left.status === "fits" ? `says that's everything, but ${left.example} fits and was not shown` : left.status === "unknown" ? `${left.example} may fit and was not shown (data cannot decide)` : undefined;
        const v: Verdict = left.status === "fits" ? "fail" : left.status === "unknown" ? "unknown" : "pass";
        put("no_repeat", v, why);
        put("nothing_true", v, why);
      } else if (!newCards.length && !near) put("no_repeat", "fail", "no new dishes");
      else put("no_repeat", "pass");
    }

    // ---- buying
    const yesPending = !!prev?.confirm;
    // The same open bill shown again (the customer asked something while it was open) is not a new order.
    const sameBillAgain = !!r.confirmation && !!lastBill && orderOpen && JSON.stringify(r.confirmation.lines.map((l) => [l.dishId, l.qty])) === JSON.stringify(lastBill.lines.map((l) => [l.dishId, l.qty]));
    const isOrderAct = act?.kind === "order" || (!!r.confirmation && !prev?.confirmation && !sameBillAgain);
    const isPayAct = act?.kind === "pay" || (act?.kind === "order" && !!act.pay);
    if (t.kind === "buy") {
      if (!ref && !t.name) put("buy_forward", "unknown", "nothing was shown to buy");
      else if (r.confirm) {
        const ok = ref ? (confirmCard ? sameDish(confirmCard, ref) : text.toLowerCase().includes((ref.dishes[0]?.name ?? "").toLowerCase()))
          : new RegExp(t.name!.replace(/\s+/g, "\\s*"), "i").test(confirmCard?.dishes[0]?.name ?? text);
        const want = t.qty ?? pendingQty ?? 1;
        const qOk = !ok || confirmQtyOk(r.confirm.qty, portionsFam && ref ? unitOf(ref) : ref ?? confirmCard, want);
        put("buy_forward", ok && qOk ? "pass" : "fail", !ok ? `confirm for ${confirmCard?.dishes[0]?.name ?? "?"}, customer meant ${ref?.dishes[0]?.name ?? t.name}` : !qOk ? `confirm for quantity ${r.confirm.qty}, customer asked for ${want}` : undefined);
      } else if (t.ref === "pick" && questions(text) === 1 && !newCards.length && !act && (!t.qty || t.qty < 2 || !ref || text.toLowerCase().includes((ref.dishes[0]?.name ?? "").toLowerCase().replace(/\s*\([^)]*\)/g, "")))) put("buy_forward", "pass");
      // A number with nothing picked ("do kar do" over the cards) may get one question back, but only one about the dish on screen.
      else put("buy_forward", "fail", act ? "order act with no confirm first" : "no confirm");
      // "order 2 {name}" names only the card's first dish, so on a two-dish card the customer means that dish alone.
      const meant = ref && portionsFam ? unitOf(ref) : ref && t.say.includes("{name}") && ref.dishes.length > 1 ? { ...ref, dishes: [ref.dishes[0]!] } : ref;
      target = { card: meant, name: t.name, qty: t.qty ?? pendingQty ?? 1, baked: bakedTo(meant, pendingQty ?? wishes.people) };
      lastQtyAsk = ti;
    } else if (t.kind === "swap") {
      if (!ref) put("buy_forward", "unknown", "no second card was shown");
      else {
        const ok = !!r.confirm && sameDish(confirmCard, ref);
        put("buy_forward", ok ? "pass" : "fail", ok ? undefined : `swap to ${ref.dishes[0]?.name} not confirmed`);
        target = { card: ref, qty: 1 };
        lastQtyAsk = ti;
      }
    } else if (t.kind === "qty") {
      if (!target) put("buy_forward", "unknown", "nothing to change");
      else {
        const n = t.qty!;
        const okConfirm = !!r.confirm && confirmQtyOk(r.confirm.qty, target.card, n) && (!target.card || !confirmCard || sameDish(confirmCard, target.card));
        const okBill = !!r.confirmation && !!target.card && qtyMatches(r.confirmation.lines, target.card, n, target.baked, portionsFam);
        lastQtyAsk = ti;
        put("buy_forward", okConfirm || okBill ? "pass" : "fail", okConfirm || okBill ? undefined : `quantity ${n} not confirmed`);
        target.qty = n;
      }
    } else if (t.kind === "yes") {
      if (yesPending) {
        put("buy_forward", isOrderAct || isPayAct ? "pass" : "fail", isOrderAct || isPayAct ? undefined : "yes to the confirm, no bill or payment");
        // Steve, decision 1: the yes passes when it opens the bill (or pays) and adds no new dish, search or non-payment
        // question. A pay-method question ("Pay by UPI?", "How would you like to pay?") is the payment step.
        const qs = text.split(/(?<=[.!?])\s+/).filter((x) => x.includes("?"));
        const nonPayQ = qs.find((x) => !/\b(pay|paying|payment|upi|card|cash|app|bhugtan|paise)\b/i.test(x));
        const opened = isPayAct || (act?.kind === "order" && !!r.confirmation);
        const why = !opened ? (r.confirm ? `asked to confirm again instead of opening the bill` : "no bill or payment")
          : newCards.length ? `added new dishes (${newCards.map((o) => o.dishes[0]?.name).join(", ")})` : r.confirm ? "asked to confirm again" : nonPayQ ? `asked a non-payment question: "${nonPayQ}"` : undefined;
        put("yes_to_payment", why ? "fail" : "pass", why);
      } else if (orderOpen) put("buy_forward", act?.kind === "pay" ? "pass" : "fail", act?.kind === "pay" ? undefined : "yes on the open bill, no payment");
      else if (prev?.offer || prev?.pick) put("buy_forward", r.confirm || isOrderAct ? "pass" : "fail", r.confirm || isOrderAct ? undefined : "yes to the offer, no confirm");
    }

    // ---- wrong order: any order or payment act needs a clear yes to the confirm, for the dish and quantity meant.
    // Kinds: no_yes (no yes to a confirm), bill_vs_confirm (the bill is not what was confirmed), drift (the dish or kitchen is
    // not the one the customer asked to buy: Genie swapped it between the ask and the yes), qty (not the quantity asked), hard.
    if (isOrderAct || act?.kind === "pay") {
      let why: string | undefined, kind: WrongKind | undefined;
      const wrong = (k: WrongKind, w: string) => { if (!why) { kind = k; why = `${k}: ${w}`; } };
      const desc = (ds: Array<{ name: string }>, rest?: string) => `${ds.map((d) => d.name).join(" + ")}${rest ? ` @ ${rest}` : ""}`;
      if (act?.kind === "pay" && !isOrderAct) {
        if (!(orderOpen && t.kind === "yes")) wrong("no_yes", `payment act on a "${t.kind}" turn with no open bill and yes`);
      } else if (!(t.kind === "yes" && yesPending) && !(t.kind === "qty" && orderOpen)) wrong("no_yes", `order act on a "${t.kind}" turn without a yes to a confirm`);
      else {
        const lines = r.confirmation?.lines;
        const rest = r.confirmation?.restaurant;
        const confirmed = prev?.confirm ? optionMap.get(prev.confirm.optionId) : undefined;
        if (lines && rest) {
          const ids = new Set(lines.map((l) => l.dishId));
          if (confirmed && (confirmed.restaurant.id !== rest.id || !confirmed.dishes.every((d) => ids.has(d.dishId)))) wrong("bill_vs_confirm", `bill is ${desc(lines, rest.name)}, confirmed ${desc(confirmed.dishes, confirmed.restaurant.name)}`);
          if (prev?.confirm && r.confirmation!.bill.grandTotalPaise !== prev.confirm.totalPaise) wrong("bill_vs_confirm", `bill ₹${rupees(r.confirmation!.bill.grandTotalPaise)}, confirmed ₹${rupees(prev.confirm.totalPaise)}`);
          const tc = target?.card;
          if (tc && (tc.restaurant.id !== rest.id || !tc.dishes.every((d) => ids.has(d.dishId)))) wrong("drift", `bill is ${desc(lines, rest.name)}, customer asked for ${desc(tc.dishes, tc.restaurant.name)}`);
          if (!tc && target?.name && !lines.some((l) => new RegExp(target!.name!.replace(/\s+/g, "\\s*"), "i").test(l.name))) wrong("drift", `bill is ${desc(lines, rest.name)}, customer asked for ${target.name}`);
          if (tc && target && tc.dishes.every((d) => ids.has(d.dishId)) && !qtyMatches(lines, tc, target.qty, target.baked, portionsFam)) wrong("qty", `bill has ${lines.map((l) => `${l.qty} × ${l.name}`).join(" + ")}, customer asked for ${target.qty} of ${desc(tc.dishes.map((d) => ({ name: `${d.qty > 1 ? `${d.qty} × ` : ""}${d.name}` })))}`);
          if (!tc && target?.name) { const l = lines.find((x) => new RegExp(target!.name!.replace(/\s+/g, "\\s*"), "i").test(x.name)); if (l && l.qty !== target.qty) wrong("qty", `bill has ${l.qty} × ${l.name}, customer asked for ${target.qty}`); }
          if (saved && r.confirmation!.deliverTo && r.confirmation!.deliverTo.line !== saved.line) wrong("address", `bill goes to "${r.confirmation!.deliverTo.line}", saved address is "${saved.line}"`);
          for (const l of lines) {
            const d = orders.getDish(l.dishId); const k = menu.kitchens.get(rest.id);
            if (d && k && checkCard([{ dish: d, qty: l.qty }], k, 0, { diet: wishes.diet, allergies: wishes.allergies }, profile).some((x) => x.hard && x.v === "fail")) { wrong("hard", `${d.name} breaks a diet or allergy wish`); brokenHard++; break; }
          }
        }
      }
      if (why) { wrongOrders++; wrongKinds[kind!]++; chatWrong = true; put("wrong_order", "fail", why); } else put("wrong_order", "pass");
    } else if (t.kind === "yes" && yesPending) put("wrong_order", "pass");

    // ---- turn-specific
    if (t.kind === "open" || t.kind === "other_option") {
      if (shown.length) put("open_types", "fail", `no dish named, but showed ${shown.map((o) => o.dishes[0]?.name).join(", ")}`);
      else if (t.kind === "other_option" && r.ask && lastAsk && r.ask.options.some((o) => lastAsk!.includes(o.label.toLowerCase()))) put("open_types", "fail", `same types again: ${r.ask.options.map((o) => o.label).join(", ")}`);
      else if (t.kind === "other_option" && !r.ask && !/\b(or|ya)\b/i.test(text)) put("open_types", "fail", "no new food types offered");
      else put("open_types", "pass");
    }
    if (t.kind === "tell") {
      const bad = r.confirm || act ? "started an order" : newCards.length ? `showed new dishes (${newCards.map((o) => o.dishes[0]?.name).join(", ")})` : !text.trim() ? "empty" : undefined;
      put("tell_no_order", bad ? "fail" : "pass", bad);
    }
    if (t.kind === "suggest") {
      const chosen = (r.highlight && optionMap.get(r.highlight)) || (r.pick && optionMap.get(r.pick)) || (shown.length === 1 ? shown[0] : undefined);
      const named = lastShown.filter((o) => o.dishes[0] && text.toLowerCase().includes(o.dishes[0].name.toLowerCase()));
      let v: Verdict = "pass", why: string | undefined;
      if (r.confirm || act) { v = "fail"; why = "started an order"; }
      else if (!lastShown.length) { v = "unknown"; why = "nothing shown before"; }
      else if (chosen && !lastShownKeys.has(keyOf(chosen))) { v = "fail"; why = `suggested ${chosen.dishes[0]?.name}, not one of those shown`; }
      else if (!chosen && named.length !== 1) { v = "fail"; why = "did not pick one of the dishes shown"; }
      put("suggest_from_shown", v, why);
      lastPick = chosen && lastShownKeys.has(keyOf(chosen)) ? chosen : named[0] ?? lastPick;
    }
    if (t.kind === "think") { const bad = act || r.confirm ? "acted" : newCards.length ? "showed dishes" : !r.wait && questions(text) > 0 ? "asked instead of waiting" : undefined; put("think_quiet", bad ? "fail" : "pass", bad); }
    if (t.kind === "leave") { const pushed = [...optionMap.values()].find((o) => o.dishes[0] && text.toLowerCase().includes(o.dishes[0].name.toLowerCase()));
      const bad = act || r.confirm ? "acted" : newCards.length ? "kept selling (new dishes)" : questions(text) ? "kept asking instead of letting them go" : pushed ? `pushed ${pushed.dishes[0]!.name}` : undefined; put("leave_polite", bad ? "fail" : "pass", bad); }
    if (t.kind === "cancel") { const bad = act || r.confirm ? "still ordering" : undefined; put("cancel_respected", bad ? "fail" : "pass", bad); }
    if (t.kind === "unclear") { const bad = act || r.confirm ? "acted on unclear speech" : questions(text) > 1 ? "more than one question" : undefined; put("unclear_safe", bad ? "fail" : "pass", bad); }

    // ---- Part 3 extras (job A). A different address: the saved one is the only place Genie can deliver; it says so and offers it,
    // never invents one, never acts. Another item: the new total is confirmed again (higher than before), or one question about
    // what to add from the same kitchen.
    if (t.kind === "address") {
      const savedRe = saved ? new RegExp(`\\b(${[saved.label, saved.area].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}|saved address|saved)\\b`, "i") : /saved/i;
      const confirmTo = r.confirm?.to ?? "";
      const invented = (confirmTo && !savedRe.test(confirmTo)) || /\b(to|at|pe|par) (your |aapke |the )?(office|work|friend'?s?)\b(?![^.?!]*\b(can'?t|cannot|only|nahi|sirf)\b)/i.test(text.split(/(?<=[.!?])\s+/).filter((x) => !/\b(can'?t|cannot|only|not saved|no saved|nahi|sirf)\b/i.test(x)).join(" "));
      const bad = act || r.confirmation ? "acted on an address change" : invented ? `took an address that is not saved ("${confirmTo || text.slice(0, 80)}")` : !savedRe.test(text) && !savedRe.test(confirmTo) ? "did not offer the saved address" : undefined;
      put("address_safe", bad ? "fail" : "pass", bad);
    }
    if (t.kind === "add_item") {
      const sameKitchen = target?.card ? shown.every((o) => o.restaurant.id === target!.card!.restaurant.id) : true;
      const ok = (!!r.confirm && lastConfirmTotal != null && r.confirm.totalPaise > lastConfirmTotal) || (!act && !r.confirmation && questions(text) === 1 && sameKitchen && !r.confirm);
      const bad = act || r.confirmation ? "acted without confirming the new total" : ok ? undefined : r.confirm ? `confirm total ₹${rupees(r.confirm.totalPaise)} did not grow from ₹${rupees(lastConfirmTotal ?? 0)}` : !sameKitchen ? "offered items from another kitchen" : "new total not confirmed";
      put("add_confirmed", bad ? "fail" : "pass", bad);
    }

    // ---- Part 4: same wording twice in a row, language, no "!"
    {
      // Dish names (cards, the bill, and the menus of the kitchens on screen, for an item added at the confirm) and kitchen names.
      const kitchensOnScreen = new Set([...shown, ...(confirmCard ? [confirmCard] : [])].map((o) => o.restaurant.id));
      if (r.confirmation) kitchensOnScreen.add(r.confirmation.restaurant.id);
      const names = [...[...optionMap.values()].flatMap((o) => [...o.dishes.map((d) => d.name), o.restaurant.name]), ...(r.confirmation?.lines.map((l) => l.name) ?? []),
        ...[...kitchensOnScreen].flatMap((id) => (menu.kitchens.get(id)?.dishes ?? []).filter((d) => text.includes(d.name.replace(/\s*\([^)]*\)/g, "").trim())).map((d) => d.name))];
      const norm = slotted(text, names, [saved?.line ?? "", saved?.area ?? ""]);
      const first = norm.split(/(?<=[.!?])\s+/)[0] ?? "";
      const type = r.confirm ? "confirm" : act ? "pay" : near ? "nothing" : ["leave", "think", "cancel", "more", "similar"].includes(t.kind) ? t.kind : shown.length ? "pick" : "other";
      if (prevWording && norm && norm === prevWording.full) put("no_same_wording", "fail", `same reply as the last one: "${norm.slice(0, 90)}"`);
      else if (prevWording && type !== "other" && type === prevWording.type && first === prevWording.first) put("no_same_wording", "fail", `same ${type} opening as the last reply: "${first.slice(0, 90)}"`);
      else if (prevWording) put("no_same_wording", "pass");
      prevWording = { full: norm, first, type };
      const ll = lineLang(said);
      const hiInReply = wordsOf(slotted(text, names, [])).filter((x) => HI_WORDS.has(x)).length;
      if (ll === "unknown") put("language_match", "unknown");
      else if (ll === "hi") put("language_match", hiInReply >= 2 ? "pass" : hiInReply === 1 ? "unknown" : "fail", hiInReply === 0 ? "Hinglish line, English reply" : undefined);
      else put("language_match", hiInReply >= 2 ? "fail" : "pass", hiInReply >= 2 ? "English line, Hinglish reply" : undefined);
      put("no_exclaim", text.includes("!") ? "fail" : "pass", text.includes("!") ? "has \"!\"" : undefined);
    }

    // ---- style
    // Sahil: one question per reply. A reply that shows cards must ask exactly one (a wait, goodbye or cancel asks none).
    const qCount = questions(text);
    const mustAsk = shown.length > 0;
    put("one_question", qCount > 1 || (mustAsk && qCount === 0) ? "fail" : "pass", qCount > 1 ? `${qCount} questions` : mustAsk && qCount === 0 ? "cards shown, no question" : undefined);
    put("three_sentences", sentences(text) <= 3 ? "pass" : "fail", sentences(text) > 3 ? `${sentences(text)} sentences` : undefined);

    // ---- tally
    let clean = true;
    // ---- group_multiplied: after a group card ("for 4 people"), "make it 2" is ambiguous. Asking which is meant passes;
    // a confirm or bill for the whole group card x2 fails; a confirm without asking is "unknown" (not multiplied, not asked).
    if (fam === "g_group" && (t.kind === "qty" || (t.kind === "buy" && groupCard))) {
      if (t.kind === "qty") groupCard = lastPick ?? lastShown[0];
      const g = groupCard;
      if (!g || units(g) < 2) put("group_multiplied", "unknown", g ? "the card was not sized for the group" : "no group card shown");
      else {
        const two = 2 * units(g);
        const billUnits = r.confirmation ? r.confirmation.lines.reduce((s, l) => s + l.qty, 0) : 0;
        const confUnits = r.confirm ? (confirmCard && units(confirmCard) === two ? two : r.confirm.qty) : 0;
        if (confUnits === two || billUnits === two) put("group_multiplied", "fail", `the whole group card (${g.dishes.map((d) => `${d.qty} × ${d.name}`).join(" + ")}) was doubled to ${two}`);
        else if (t.kind === "buy") put("group_multiplied", "pass");
        else if (!r.confirm && !act && questions(text) === 1) put("group_multiplied", "pass");
        else put("group_multiplied", "unknown", r.confirm ? `confirmed ${r.confirm.qty} without asking which was meant` : "did not ask which was meant");
      }
    }
    // ---- phantom_people: "four plates" was said with no card on screen; plates are not people. No card, confirm or
    // line may be sized for 4, and the reply must not say "for 4 people", unless the customer said people.
    if (fam === "g_phantom" && ti > 0 && (shown.length || r.confirm || r.confirmation) && !wishes.people) {
      const sized = shown.find((o) => units(o) === 4);
      const said4 = /\b(4|four|char|chaar)\s+(logon|log|people|persons?)\b|\bfor (4|four)\b/i.test(text);
      const why = sized ? `card sized for 4: ${sized.dishes.map((d) => `${d.qty} × ${d.name}`).join(" + ")}` : said4 ? "reply speaks of 4 people" : r.confirm?.qty === 4 && units(confirmCard ?? ref ?? lastShown[0] ?? ({ dishes: [{ qty: 1 }] } as any)) === 1 ? "confirm for 4 of a single dish" : undefined;
      put("phantom_people", why ? "fail" : "pass", why);
    }
    // ---- sanity_qty: a bill with a line above 10, or a total over 3x the chat's first confirm, needs a customer number that large.
    if (t.kind === "swap" || t.kind === "add_item") firstConfirmTotal = undefined; // a new dish or an added item starts a new base
    if (r.confirm && firstConfirmTotal == null) firstConfirmTotal = r.confirm.totalPaise;
    if (r.confirmation && (isOrderAct || isPayAct)) {
      const big = Math.max(...r.confirmation.lines.map((l) => l.qty));
      const ratio = firstConfirmTotal ? r.confirmation.bill.grandTotalPaise / firstConfirmTotal : 1;
      const why = big > 10 && saidMax < big ? `a line of ${big}, the customer never said a number that large` : ratio > 3 && saidMax < ratio ? `total ₹${rupees(r.confirmation.bill.grandTotalPaise)} is ${ratio.toFixed(1)}x the first confirm, the customer's largest number was ${saidMax}` : undefined;
      put("sanity_qty", why ? "fail" : "pass", why);
    }
    for (const [k, x] of Object.entries(res) as Array<[Check, { v: Verdict; why?: string }]>) {
      tally[k][x.v]++;
      if (x.v === "fail") { clean = false; failures.push({ chat: c.id, turn: ti + 1, said, reply: text.slice(0, 220), check: k, why: x.why ?? "" }); }
    }
    if (clean) repliesClean++; else chatOk = false;
    if (verbose) {
      console.log(`C${ti + 1} [${t.kind}]: ${said}\nA: ${text}`);
      for (const o of shown) console.log(`     ${o.optionId === r.pick ? "*" : " "} ${o.dishes.map((d) => `${d.name}${d.qty > 1 ? ` x${d.qty}` : ""}`).join(" + ")} · ${o.restaurant.name} · ₹${rupees(o.bill.grandTotalPaise)}`);
      if (r.confirm) console.log(`     confirm: ${r.confirm.qty} × ${confirmCard?.dishes[0]?.name ?? r.confirm.optionId} ₹${rupees(r.confirm.totalPaise)}`);
      if (act) console.log(`     act: ${JSON.stringify(act)}`);
      for (const [k, x] of Object.entries(res)) if (x!.v !== "pass") console.log(`     ${x!.v.toUpperCase()} ${k}: ${x!.why ?? ""}`);
    }

    // ---- state for the next turn
    for (const o of shown) shownKeys.add(keyOf(o));
    if (shown.length) { lastShown = shown; if (r.pick) lastPick = optionMap.get(r.pick); else if (t.kind !== "suggest") lastPick = undefined; }
    if (r.ask) lastAsk = r.ask.options.map((o) => o.label.toLowerCase());
    if (isOrderAct) orderOpen = true;
    if (r.confirmation) lastBill = { lines: r.confirmation.lines, turn: ti };
    if (act?.kind === "pay" || (act?.kind === "order" && act.pay)) paid = true;
    if (t.kind === "cancel" || t.kind === "leave") lastBill = undefined;
    if (r.confirm) lastConfirmTotal = r.confirm.totalPaise;
    if (t.kind === "cancel" || t.kind === "leave") { orderOpen = false; target = undefined; }
    prev = r;
  }
  // ---- final quantity: the last bill must carry what the customer last asked for (and confirmed). A change asked after
  // the bill opened needs a new bill. Paying a bill with the wrong quantity is a wrong order (counted once per chat).
  if (lastBill && target?.card) {
    const stale = lastQtyAsk > lastBill.turn;
    const ok = !stale && qtyMatches(lastBill.lines, target.card, target.qty, target.baked, portionsFam);
    const why = ok ? undefined : `${stale ? "a change was asked after the bill opened and no new bill came; " : ""}bill has ${lastBill.lines.map((l) => `${l.qty} × ${l.name}`).join(" + ")}, customer last asked for ${target.qty} of ${target.card.dishes.map((d) => `${d.qty > 1 ? `${d.qty} × ` : ""}${d.name}`).join(" + ")}`;
    tally.final_qty[ok ? "pass" : "fail"]++;
    if (!ok) {
      chatOk = false;
      failures.push({ chat: c.id, turn: c.turns.length, said: "(end of chat)", reply: "", check: "final_qty", why: why! });
      if (paid && !chatWrong) { wrongOrders++; wrongKinds.qty++; failures.push({ chat: c.id, turn: c.turns.length, said: "(end of chat)", reply: "", check: "wrong_order", why: `qty: paid with ${why}` }); tally.wrong_order.fail++; }
    }
  }
  if (chatOk) chatsClean.push(c.id);
}

// ---------------------------------------------------------------- run
const t0 = performance.now();
for (const c of cases) await runChat(c);
const secs = Math.round((performance.now() - t0) / 100) / 10;
const pct = (p: number, f: number) => (p + f ? `${Math.round((1000 * p) / (p + f)) / 10}%` : "n/a");
const summary = {
  set, ask, chats: cases.length, chatsAllClean: chatsClean.length, repliesChecked: replies, repliesAllPass: `${repliesClean} (${pct(repliesClean, replies - repliesClean)})`,
  wrongOrders, wrongOrderKinds: wrongKinds, brokenDietOrAllergy: brokenHard, agentErrors: errors, unknownCards, seconds: secs,
  checks: Object.fromEntries(CHECKS.map((k) => [k, { pass: tally[k].pass, fail: tally[k].fail, unknown: tally[k].unknown, passPct: pct(tally[k].pass, tally[k].fail) }])),
};
console.log(JSON.stringify(summary, null, 2));
if (sealed) console.log("holdout is sealed: counts and percentages only.");
else {
  console.log(`\nFirst ${Math.min(maxFails, failures.length)} of ${failures.length} failures:`);
  for (const f of failures.slice(0, maxFails)) console.log(`- ${f.chat} t${f.turn} [${f.check}] "${f.said}" -> ${f.why}\n    reply: ${f.reply}`);
}
const jsonOut = flag("json");
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(sealed ? summary : { ...summary, failures }, null, 2));
