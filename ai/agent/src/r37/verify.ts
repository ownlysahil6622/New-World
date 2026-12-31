// Round 37 (decision 0033): every card is checked again, from its own quote, just before the reply goes out.
// A card that breaks a filter, an exclusion, the diet, the spice ask or the shown list is dropped (never padded).
import { etaWithin, isSpicy } from "@newworld/orders/core";
import type { OptionCard } from "@newworld/orders/types";
import { isSafe, spendPaise } from "../guard.ts";
import type { PlanContext } from "../rules.ts";
import { excludedBy, fastOk } from "./foods.ts";
import { chatOk } from "./safety37.ts";
import { subjectTest } from "./filter.ts";
import { floorOf, type Request37 } from "./state.ts";

export type Break = "price" | "rating" | "time" | "diet" | "spice" | "excluded" | "subject" | "shown" | "unsafe" | "gone";

/** Why this card does not fit the request (empty when it does). `allow` lists the misses already said aloud. */
export function breaks(ctx: PlanContext, r: Request37, card: OptionCard, o: { shown?: Set<string>; allow?: Break[]; floorRelaxed?: boolean } = {}): Break[] {
  const tools = ctx.tools;
  const out: Break[] = [];
  const main = card.dishes[0];
  const d = main ? tools.dish(main.dishId) : undefined;
  if (!d) return ["gone"];
  const tags = (tools.restaurant(card.restaurant.id)?.cuisines ?? []).map((c) => c.toLowerCase());
  for (const x of card.dishes) {
    const dx = tools.dish(x.dishId);
    if (!dx || !isSafe(dx, tools.customer, tools.state) || !chatOk(tools.state, dx)) out.push("unsafe");
  }
  if (!subjectTest(r, { combos: true })(d, tags)) out.push("subject");
  if (r.diet === "veg" && d.diet !== "veg") out.push("diet");
  if (r.diet === "vrat" && !fastOk(d)) out.push("diet");
  if (r.diet === "jain" && d.jain !== true) out.push("diet");
  if (r.notJain && (d.jain === true || /\bjain\b/i.test(d.name))) out.push("diet");
  if (r.diet === "non_veg" && d.diet !== "non_veg") out.push("diet");
  if (r.spice === "spicy" && !isSpicy(d)) out.push("spice");
  if (r.spice === "mild" && d.spiceLevel > 1) out.push("spice");
  if (r.maxSpice !== undefined && d.spiceLevel > r.maxSpice) out.push("spice");
  if (excludedBy(d, tags, r.exclude)) out.push("excluded");
  if (r.maxPaise !== undefined && spendPaise(tools.state, card.bill) > r.maxPaise) out.push("price");
  else if (r.minPaise !== undefined && spendPaise(tools.state, card.bill) < r.minPaise) out.push("price");
  const floor = o.floorRelaxed ? undefined : floorOf(r);
  if (floor !== undefined && !(d.rating !== undefined && d.rating >= floor)) out.push("rating");
  if (r.maxMinutes !== undefined && !etaWithin(card.eta, r.maxMinutes)) out.push("time");
  if (o.shown?.has(d.id)) out.push("shown");
  const allow = new Set(o.allow ?? []);
  return out.filter((b) => !allow.has(b));
}

/** Old reply shapes that must never come back (round 36 and earlier): checked by the tests on every reply. */
export const OLD_TEMPLATES: RegExp[] = [
  /\bfor ₹?\d[\d,]* in total\. Rated \d/i,
  /\. Or the .+ for ₹?\d/i,
  /\bDoes that sound good\?/,
  /^(?:Checking|One sec|Let me look|Looking now|Just a moment)\b/i,
  /^Still on\b/,
  /^Same as I said:/,
  /^(?:Thali|Dinner|Lunch|Hot|Dosa|Biryani)[.,] (?:show|nice|then)\b/i,
];
export function oldTemplate(text: string): RegExp | undefined {
  return OLD_TEMPLATES.find((re) => re.test(text));
}

// ---------------------------------------------------------------------------------------------------------------
// Output invariants (Steve, fresh3): they hold whatever the parser understood, read from the raw words too.
// ---------------------------------------------------------------------------------------------------------------

const NEGATOR = /^(?:kyun|kyon|kyu|zhadz|zkhayaz|dont|dnt|nhi|nhin|nahi+|nahee|mat|nahi|nahin|nai|chhodo|chodo|chhod|hatao|hata|no|not|without|bina|except|besides|skip|drop|avoid|nope|nako|exclude|excluding|minus)$/;
const NEG_PAIR = [["rule", "out"], ["not", "in"], ["chhod", "do"], ["rehne", "do"]];
const POST_NEG = /^(?:kyun|kyon|kyu|zkhayaz|nhi|nhin|nahi+|nahee|rehne|mat|nahi|nahin|nai|chhodo|chodo|chhod|hatao|hata|nako|nope)$/;
const LIST_FILL = /^(?:ye|yeh|sab|sabhi|saare|sare|these|those|all|wagera|vagera|etc|aur|and|or|ya|dikhao|dikhana|ke|the)$/;
const POSITIVE = /^(?:chahiye|chaiye|want|bola|said|asked|please|pls|dikhao|do|de|dena|order|mangwa|mangwao|mangao|i|but)$/;

/**
 * Food keys the raw words rule out: any food word within 4 words of a negator (before or after it), never across a
 * comma or a word that asks for something ("chahiye", "want", "bola"). The parser may miss a wording; this does not.
 * `keep` is the dish asked for, which a correction may name next to a negator ("I said paneer tikka, not ...").
 */
/** Many-word negators said as one ("not in the mood for", "leave out"): read as "no". */
const NEG_PHRASES = /\b(?:why is there|why are there|why is this|why the|why show|why showing|why do i see|not in the mood for|not in mood for|no mood for|not feeling|not craving|dont feel like|don t feel like|leave out|leave off|keep out|get rid of|sick of|tired of|bored of|had enough of|rule out|other than|anything but|everything but|apart from|none of)\b/g;
// Already eaten ("we had biryani yesterday", "too much chinese this week", "kal pizza khaya tha"): not wanted again.
const PAST_PRE = /\b(?:we had|i had|had|ate|eaten|too much|enough of|had too much)\b/g;
const PAST_POST = /\b(?:khaya|khaaya|khaye|khayi|kha liya|kha liye|kha li|kha chuke|kha chuka|kha chuki|kha ke)\b/g;
// "skip those", "ye sab nahi": the ruled-out words came earlier in the message, whatever the clause.
const BACK_REF = /^(?:those|these|them|both|it|that|em|ye|yeh|woh|wo|sab|dono)$/;

export function rawExcluded(raw: string, foodKeysIn: (span: string) => string[], keep: string[] = []): string[] {
  const tok = raw.toLowerCase().replace(/[’']/g, "").replace(NEG_PHRASES, " no ").replace(PAST_PRE, " zhadz ").replace(PAST_POST, " zkhayaz ").replace(/[,.;!?]/g, " , ").replace(/[^a-z0-9, ]+/g, " ").split(/\s+/).filter(Boolean);
  const neg = tok.map((w, i) => NEGATOR.test(w) || NEG_PAIR.some(([a, b]) => w === a && tok[i + 1] === b));
  // An English negator rules out what follows it ("not chicken"); a Hindi one what comes before it ("chicken nahi").
  const pre = (w: string) => !POST_NEG.test(w);
  const out = new Set<string>();
  const inWindow = new Array<boolean>(tok.length).fill(false);
  for (let i = 0; i < tok.length; i++) {
    if (!neg[i]) continue;
    inWindow[i] = true;
    // After the negator ("no pizza or pasta", "bina noodles"). A comma carries the list on only when a joining word
    // ("or", "and", "aur") closes it later ("not in the mood for momos, noodles or fried rice"); otherwise it ends it
    // ("no onion, paneer tikka please").
    const after: string[] = [];
    // "skip those": everything said before, back to an ask word.
    if (pre(tok[i]!) && BACK_REF.test(tok[i + 1] ?? "")) {
      for (let j = i - 1; j >= 0 && !POSITIVE.test(tok[j]!); j--) if (tok[j] !== ",") { inWindow[j] = true; for (const k of foodKeysIn(` ${tok[j]} `)) out.add(k); }
      for (let j = i - 2; j >= 0 && !POSITIVE.test(tok[j]!); j--) if (tok[j] !== ",") for (const k of foodKeysIn(` ${tok[j]} ${tok[j + 1]} `)) out.add(k);
    }
    for (let j = i + 1, n = 0; pre(tok[i]!) && j < tok.length && n < 4; j++) {
      if (POSITIVE.test(tok[j]!) || neg[j]) break;
      if (tok[j] === ",") {
        const rest = tok.slice(j + 1, j + 8);
        const stop = rest.findIndex((w) => POSITIVE.test(w) || w === ".");
        if (!rest.slice(0, stop < 0 ? undefined : stop).some((w) => /^(?:or|and|aur|ya|nor|n)$/.test(w))) break;
        n = 0;
        continue;
      }
      after.push(tok[j]!);
      inWindow[j] = true;
      if (!LIST_FILL.test(tok[j]!)) n++;
    }
    // Before it ("chaat aur pizza chhodo", "biryani kebab rolls ye sab mat dikhao").
    // Fillers ("ye sab", "these all", "wagera") don't count toward the four words.
    const before: string[] = [];
    for (let j = i - 1, n = 0; !pre(tok[i]!) && j >= 0 && n < 8; j--) {
      if (tok[j] === ",") break;
      if (POSITIVE.test(tok[j]!) || neg[j]) break;
      before.unshift(tok[j]!);
      inWindow[j] = true;
      if (!LIST_FILL.test(tok[j]!)) n++;
    }
    for (const k of [...foodKeysIn(` ${after.join(" ")} `), ...foodKeysIn(` ${before.join(" ")} `)]) out.add(k);
  }
  // A food also asked for outside every no-window ("noodles chahiye, fried rice nahi"; "I said paneer tikka, not
  // paneer butter masala") is wanted, not ruled out; so is the dish the caller names.
  const wanted = new Set([...keep, ...foodKeysIn(` ${tok.filter((_, i) => !inWindow[i]).join(" ")} `)]);
  return [...out].filter((k) => !wanted.has(k));
}

/** Every word said next to a negator (the same window as rawExcluded): never a word that ranks or names a dish. */
export function negatedWords(raw: string): Set<string> {
  const tok = raw.toLowerCase().replace(/[’']/g, "").replace(/[,.;!?]/g, " , ").replace(/[^a-z0-9, ]+/g, " ").split(/\s+/).filter(Boolean);
  const neg = tok.map((w, i) => NEGATOR.test(w) || NEG_PAIR.some(([a, b]) => w === a && tok[i + 1] === b) || /^(?:jodna|jodo|nothing)$/.test(w));
  const post = (w: string) => POST_NEG.test(w);
  const out = new Set<string>();
  for (let i = 0; i < tok.length; i++) {
    if (!neg[i]) continue;
    out.add(tok[i]!);
    for (let j = i + 1; j < tok.length && j <= i + 4 && tok[j] !== "," && !POSITIVE.test(tok[j]!); j++) out.add(tok[j]!);
    for (let j = i - 1; j >= 0 && j >= i - (post(tok[i]!) ? 8 : 4) && tok[j] !== "," && !POSITIVE.test(tok[j]!) && !neg[j]; j--) out.add(tok[j]!);
  }
  return out;
}

const MEAT_RE = /\b(chicken|mutton|lamb|fish|prawns?|shrimps?|egg|eggs|anda|keema|kheema|beef|pork|meat|murgh|gosht|bacon|ham|sausage|pepperoni|tuna|salmon|crab|seafood)\b/;
/** A meat, fish or egg word said for the dish (not ruled out: "chicken nahi", "no egg", "eggless"). */
export function meatAsked(raw: string): string | undefined {
  const t = ` ${raw.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ")} `;
  const m = MEAT_RE.exec(t);
  if (!m) return undefined;
  const at = m.index;
  const before = t.slice(Math.max(0, at - 12), at);
  const after = t.slice(at + m[0].length, at + m[0].length + 14);
  if (/\b(?:no|not|without|bina|non)\s*$/.test(before) || /^\s*(?:nahi|nahin|mat|free|less|not)\b/.test(after)) {
    // Ruled out: look for another one further on.
    const rest = raw.slice(raw.toLowerCase().indexOf(m[1]!) + m[1]!.length);
    return rest.length < raw.length ? meatAsked(rest) : undefined;
  }
  return m[1] === "eggs" || m[1] === "anda" ? "egg" : m[1];
}
