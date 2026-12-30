// Round 35, Part 5 (Liang): voice, the agent side. Sahil's rules:
//   2. allow for pauses, "umm", repeated words and half sentences;
//   3. use the conversation to correct likely mishearings ("move" after a list probably means "more");
//   4. if something is unclear, repeat what was understood and ask one simple question; never guess an order.
//
// Two pure pieces, both offline and with no model:
//   fixHearing35  a likely mishearing said back as the word meant, only when the chat state fits (a bill open, a
//                 confirm waiting, cards on screen). Never touches a number, a price or an address line.
//   unclear35     the line can't be read (a half sentence that trails off, only fillers, or the app says the
//                 recogniser was unsure): what was understood, said back, with one either/or question. After two
//                 tries in a row: "It's loud there. Tap or type it." Never a confirm, never an order.
//
// The app passes two optional fields on a text turn (Guillermo, apps/web/lib/voice-turn.ts):
//   viaVoice: true          the line came from speech
//   voiceConfidence: 0..1   how sure the recogniser was
// They only loosen how fillers and fragments are read and when to ask again. They never skip a confirm.

import type { ChatInput } from "@newworld/orders/types";
import { clean20 } from "./ask20.ts";
import { word } from "./r32words.ts";

export interface Heard35 {
  viaVoice?: boolean;
  voiceConfidence?: number;
}

export interface Ctx35 {
  /** Cards are on screen (the last reply showed dishes). */
  cards: boolean;
  /** An unpaid bill is open. */
  billOpen: boolean;
  /** A confirm sentence ("…, Shall I place it?") waits for its yes. */
  confirmOpen: boolean;
}

/** The two voice fields of a text input (declared on ChatInput), kept only when well-formed. */
export function heardOf(input: ChatInput): Heard35 {
  if (input.type !== "text" || input.viaVoice !== true) return {};
  const c = input.voiceConfidence;
  return { viaVoice: true, ...(typeof c === "number" && Number.isFinite(c) && c >= 0 && c <= 1 ? { voiceConfidence: c } : {}) };
}

// An address or a number said with the line: never re-read (a street name is not a mishearing).
const ADDRESS = /\b(?:address|deliver(?:y)? to|send (?:it )?to|office|flat|street|road|nagar|sector|block|floor|pincode|ghar pe|bhejo .* pe)\b/i;

/**
 * Likely mishearings, corrected only when the chat state fits. Whole words only; a quantity, a price and an address
 * are never changed. Returns the corrected line, or undefined when nothing changed.
 */
export function fixHearing35(raw: string, ctx: Ctx35): string | undefined {
  if (ADDRESS.test(raw)) return undefined;
  let t = raw;
  const sub = (re: RegExp, to: string | ((...m: string[]) => string)) => { t = t.replace(re, to as never); };
  // Food words: always safe (each is a dish word on the menu, never a number or a place).
  sub(/\b(?:pioneer|panir|paner|pa near)\b/gi, "paneer");
  sub(/\b(?:doll|dahl)\b/gi, "dal");
  sub(/\bnan\b/gi, "naan");
  sub(/\b(butter|garlic|cheese|plain|tandoori|keema) none\b/gi, "$1 naan");
  sub(/\b(?:spacey|spicey)\b/gi, "spicy");
  sub(/\b(?:roadie|rotty|rotti)\b/gi, "roti");
  sub(/\b(fried|jeera|lemon|curd|ghee|without|no|with|steamed|plain|dal|rajma|chole) rise\b/gi, "$1 rice");
  sub(/\brise (bowl|box|plate)\b/gi, "rice $1");
  sub(/\b(paneer|chicken|fish|soya|mushroom) ticker\b/gi, "$1 tikka");
  sub(/\bidly\b/gi, "idli");
  sub(/\b(?:noodels|nudels|noodel|nudles)\b/gi, "noodles");
  // "Veg": only as a diet word, never "potato wedges".
  if (!/\bwedges\b|\bpotato\b/i.test(t)) sub(/\b(?:wedge|badge)\b(?=$|[ ,.!?]+(?:only|food|please|pls|hi|wala|dishes|option|options|biryani|burger|pizza|thali|roll|momos|noodles|fried|meal|khana|chahiye)\b|[ ,.!?]*$)/gi, "veg");
  // Ordering words, after cards: "auto it" / "odor the first one" = order.
  if (ctx.cards || ctx.confirmOpen) sub(/^(?:(?:ok|okay|haan|yes)\s+)?(?:auto|odor|order)\b(?=\s+(?:it|this|that|the|one|1|kar|karo|kar do|please)\b|\s*[.!]?$)/i, (m) => m.replace(/auto|odor/i, "order"));
  // "that won" / "the first won" / "get won" after a list = one (an ordinal or "one of these", never a quantity).
  if (ctx.cards) sub(/\b(that|this|the|first|second|third|last|get|order|which) won\b/gi, "$1 one");
  // A confirm waiting: "guess" / "yet" = yes, "play sit" = place it, "council" = cancel.
  if (ctx.confirmOpen || ctx.billOpen) {
    sub(/\bplay sit\b|\bplace sit\b|\bplays it\b/gi, "place it");
    sub(/^(?:guess|yet)(?=$|[ ,.!]+(?:place it|please|go ahead|do it|order it|yes)?[ .!]*$)/i, "yes");
    sub(/\bcouncil\b(?=\s+(?:it|that|the order|order|this)\b|\s*[.!]?$)/gi, "cancel");
  }
  // A bill open: "pe" / "bay" / "page" said alone (or with "now", "kar do") = pay.
  if (ctx.billOpen) sub(/^(?:pe|bay|page|pae)(?=(?:\s+(?:now|kar do|karo|kar dijiye|it|with upi|by upi))?\s*[.!]?$)/i, "pay");
  return t === raw ? undefined : t;
}

// Fillers a half sentence ends on ("woh wala... hmm", "umm I want the... the").
const FILLER = new Set("uh uhh um umm ummm hmm hmmm hm er erm ah oh the a an i want woh wo voh vo wala wali wale matlab like so wait what was is it".split(" "));
const SOUNDS = /\b(?:uh+|um+|hmm+|hm|erm|er|ah)\b/gi;

/** "the uh", "umm woh... woh", "woh wala... hmm": the line trails off or is only fillers. */
export function trailsOff35(raw: string, h: Heard35 = {}): boolean {
  const s = raw.toLowerCase().replace(/[’']/g, "'").trim();
  if (!s) return false;
  const words = (x: string) => (x.match(/[a-z']+/g) ?? []);
  const all = words(s);
  if (!all.length) return /\.\.\.|…/.test(s);
  // Only fillers (and repeats of them): nothing to act on.
  if (all.every((w) => FILLER.has(w)) && !/\d/.test(s)) return true;
  // An ellipsis and only fillers after it: the customer trailed off mid-sentence.
  const parts = s.split(/\.{2,}|…/);
  if (parts.length > 1) {
    const tail = words(parts.at(-1)!);
    if (tail.every((w) => FILLER.has(w))) return true;
  }
  // Spoken and the recogniser unsure: a line of one or two words with a filler is a fragment.
  if (h.viaVoice && (h.voiceConfidence ?? 1) < 0.6 && all.length <= 3 && SOUNDS.test(s)) return true;
  return false;
}

/** What was understood in a fragment ("paneer under three hundred"), fillers and repeats out. */
export function heardWords35(raw: string): string {
  const s = clean20(raw.replace(/\.{2,}|…/g, " "));
  return s.split(" ").filter((w) => !FILLER.has(w)).join(" ").replace(/\b(\w+)(?: \1\b)+/g, "$1").trim();
}

/** "woh wala" / "that one" / "this one": a point at the screen, not a dish name. */
export const POINT35 = /^(?:woh wala|wo wala|voh wala|yeh wala|ye wala|that one|this one|that|this|the first one|pehla wala|woh|wo)$/i;

interface U35 { n: number; turn: number }

/**
 * The reply to a line that can't be read: what was understood, one either/or question, in the customer's language.
 * The cards stay on screen (nothing new is shown) and nothing is ordered. After two tries in a row, tap or type.
 */
export function unclearReply35(state: object, raw: string, o: { turn: number; hi: boolean; cards: Array<{ name: string }>; confirmOpen: boolean; lowConfidence: boolean }): { text: string; suggestions: string[] } {
  const st = state as { u35?: U35 };
  const n = st.u35 && st.u35.turn === o.turn - 1 ? st.u35.n + 1 : 1;
  st.u35 = { n, turn: o.turn };
  const hi = o.hi;
  if (n >= 3) return { text: word(state, "loud35", hi), suggestions: o.cards.length ? ["Show 3 more", "Something else"] : ["Something light", "Biryani"] };
  const point = POINT35.test(clean20(raw.replace(/\.{2,}|…/g, " ")).replace(/\b(?:um+|uh+|hmm+)\b/g, "").replace(/\s+/g, " ").trim());
  const heard = heardWords35(raw);
  if (o.confirmOpen) {
    const what = heard || (hi ? "kuch" : "something");
    return { text: word(state, "heardConfirm35", hi, { heard: what }), suggestions: ["Yes, place it", "Change something"] };
  }
  if (point && o.cards.length === 1) return { text: word(state, "heardOne35", hi, { dish: o.cards[0]!.name }), suggestions: ["Tell me about it", "Order this"] };
  if (point && o.cards.length > 1) return { text: word(state, "heardWhich35", hi, { first: o.cards[0]!.name }), suggestions: ["The first one", "Show 3 more"] };
  if (heard && heard.split(" ").length >= 1 && /[a-z]{3,}/i.test(heard)) return { text: word(state, "heard35", hi, { heard }), suggestions: ["Show dishes", "Something else"] };
  return { text: word(state, o.cards.length ? "missedCards35" : "missed35", hi), suggestions: o.cards.length ? ["The first one", "Show 3 more"] : ["Something light", "Biryani"] };
}

/** A new, clear turn ends the run of unclear ones. */
export function clearTurn35(state: object): void {
  (state as { u35?: U35 }).u35 = undefined;
}

/**
 * "For two" and "four" sound the same by voice: the count is asked, never guessed. Only for spoken lines where the
 * words leave it open ("four two", "for to", or "four" heard with the recogniser unsure).
 */
export function countAsk35(raw: string, h: Heard35, hi: boolean): string | undefined {
  if (!h.viaVoice) return undefined;
  const t = raw.toLowerCase();
  const open = /\b(?:four|for) (?:to|too|two)\b|\bfour for\b/.test(t) || (/\bfour\b/.test(t) && (h.voiceConfidence ?? 1) < 0.8);
  if (!open) return undefined;
  return hi ? "Do log, ya chaar?" : "For two, or four?";
}
