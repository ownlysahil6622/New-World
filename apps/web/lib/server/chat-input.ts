// Validates ChatInput from the wire. Shared by POST /api/chat and the browser backend, so both
// builds accept exactly the same inputs. Unknown fields are dropped: in particular a `took` input
// can never carry allergens into the agent (build plan 0006 §6, rule 2).
import type { Allergen, ChatBillContext, ChatFocus, ChatInput, DietChoice, SimilarTweak, SpiceLevel, TookLine, Tweak } from "@newworld/orders/types";
import { readVoiceTurnFields } from "../voice-turn.ts";

export const TWEAKS: readonly Tweak[] = ["cheaper", "milder", "lighter", "different_cuisine"];
const DIET_CHOICES: readonly DietChoice[] = ["veg", "non_veg", "egg", "jain", "vegan"];
const MAX_BUDGET_PAISE = 10_000_000; // ₹1,00,000
const MAX_PEOPLE = 20;
const MAX_ID = 100;
const MAX_QTY = 20; // same cap as MAX_QTY_PER_LINE in services/orders
/** Round 22: the most turned-down dish ids one turn carries (the device keeps the newest 200). */
export const MAX_AVOID = 200;
const SIMILAR_TWEAKS: readonly SimilarTweak[] = [...TWEAKS, "without_allergen", "veg"];

export class ChatInputError extends Error {
  readonly code = "bad_request" as const;
}

const bad = (m: string) => new ChatInputError(m);

function id(v: unknown, name: string): string {
  if (typeof v !== "string" || v.trim() === "") throw bad(`${name} is required.`);
  if (v.length > MAX_ID) throw bad(`${name} is too long.`);
  return v;
}

function tookFields(v: unknown): TookLine["fields"] {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad("input.fields must be an object.");
  const f = v as Record<string, unknown>;
  const out: TookLine["fields"] = {};
  if (f.diet !== undefined) {
    if (!DIET_CHOICES.includes(f.diet as DietChoice)) throw bad(`input.fields.diet must be one of: ${DIET_CHOICES.join(", ")}.`);
    out.diet = f.diet as DietChoice;
  }
  if (f.budgetPaise !== undefined) {
    const n = f.budgetPaise;
    if (typeof n !== "number" || !Number.isInteger(n) || n <= 0 || n > MAX_BUDGET_PAISE) throw bad("input.fields.budgetPaise must be a positive whole number of paise.");
    out.budgetPaise = n;
  }
  if (f.spice !== undefined) {
    const n = f.spice;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 4) throw bad("input.fields.spice must be 0 to 4.");
    out.spice = n as SpiceLevel;
  }
  if (f.people !== undefined) {
    const n = f.people;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_PEOPLE) throw bad(`input.fields.people must be 1 to ${MAX_PEOPLE}.`);
    out.people = n;
  }
  return out;
}

/**
 * Round 11: `focus` is a hint from the open trust sheet. A malformed one is dropped, never an
 * error, so the question still gets answered (decision 0007 §1.6). Ids are checked by the agent.
 */
function focus(v: unknown): ChatFocus | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const f = v as Record<string, unknown>;
  const ok = (x: unknown): x is string => typeof x === "string" && x.trim() !== "" && x.length <= MAX_ID;
  const out: ChatFocus = {};
  if (ok(f.optionId)) out.optionId = f.optionId;
  if (ok(f.dishId)) out.dishId = f.dishId;
  return out.optionId || out.dishId ? out : undefined;
}

/** Round 20: the open bill as context. Malformed is dropped, never an error (like focus). */
function billContext(v: unknown): ChatBillContext | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const b = v as Record<string, unknown>;
  const ok = (x: unknown): x is string => typeof x === "string" && x.trim() !== "" && x.length <= MAX_ID;
  if (typeof b.open !== "boolean" || !ok(b.orderId)) return undefined;
  const out: ChatBillContext = { open: b.open, orderId: b.orderId };
  if (ok(b.optionId)) out.optionId = b.optionId;
  if (typeof b.totalPaise === "number" && Number.isInteger(b.totalPaise) && b.totalPaise >= 0) out.totalPaise = b.totalPaise;
  return out;
}

/**
 * Round 22: dish ids this customer turned down, from the device. A list of short non-empty strings,
 * de-duplicated and capped at MAX_AVOID (the newest first, as the device sends them). Bad entries are
 * dropped; a value that is not a list is dropped whole. Never an error: the words still get an answer.
 */
export function avoidDishIds(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = new Set<string>();
  for (const x of v) {
    if (out.size >= MAX_AVOID) break;
    if (typeof x === "string" && x.trim() !== "" && x.length <= MAX_ID) out.add(x);
  }
  return out.size ? [...out] : undefined;
}

const ALLERGENS: readonly Allergen[] = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"];

/**
 * Round 37: allergies said in the old chat, carried into the brand-new conversation "Start fresh" opens. Only known
 * allergen names survive; anything else is dropped, never an error (Start fresh must always work).
 */
export function carriedAllergens(v: unknown): Allergen[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is Allergen => ALLERGENS.includes(x as Allergen)))];
  return out.length ? out : undefined;
}

export function parseChatInput(v: unknown): ChatInput {
  const i = (v ?? {}) as Record<string, unknown>;
  switch (i.type) {
    case "text": {
      if (typeof i.text !== "string" || i.text.trim() === "") throw bad("input.text is required.");
      const f = focus(i.focus);
      const b = billContext(i.bill);
      const a = avoidDishIds(i.avoidDishIds);
      // Round 34: spoken turns keep their voice fields (lib/voice-turn.ts); the agent reads them when it is ready.
      return { type: "text", text: i.text.slice(0, 1000), ...(f ? { focus: f } : {}), ...(b ? { bill: b } : {}), ...(a ? { avoidDishIds: a } : {}), ...readVoiceTurnFields(i) };
    }
    // Round 11 (decision 0007 §1.5, §2.1)
    case "order_dish": {
      const dishId = id(i.dishId, "input.dishId");
      if (i.qty === undefined || i.qty === null) return { type: "order_dish", dishId };
      if (typeof i.qty !== "number" || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > MAX_QTY) throw bad(`input.qty must be 1 to ${MAX_QTY}.`);
      return { type: "order_dish", dishId, qty: i.qty };
    }
    case "similar": {
      const dishId = id(i.dishId, "input.dishId");
      if (i.tweak === undefined || i.tweak === null) return { type: "similar", dishId };
      if (!SIMILAR_TWEAKS.includes(i.tweak as SimilarTweak)) throw bad(`input.tweak must be one of: ${SIMILAR_TWEAKS.join(", ")}.`);
      return { type: "similar", dishId, tweak: i.tweak as SimilarTweak };
    }
    case "dismiss":
      return { type: "dismiss", optionId: id(i.optionId, "input.optionId") };
    case "undo_dismiss":
      return { type: "undo_dismiss", optionId: id(i.optionId, "input.optionId") };
    case "start_fresh": {
      // `allergens` is read by the agent (ai/agent/src/index.ts) but not yet in the shared ChatInput type.
      const a = carriedAllergens(i.allergens);
      const out: ChatInput = { type: "start_fresh" };
      return a ? ({ ...out, allergens: a } as ChatInput) : out;
    }
    case "choose_option":
      return { type: "choose_option", optionId: id(i.optionId, "input.optionId") };
    case "reorder_usual":
      return { type: "reorder_usual", usualId: id(i.usualId, "input.usualId") };
    case "remove_dish":
      return { type: "remove_dish", optionId: id(i.optionId, "input.optionId"), dishId: id(i.dishId, "input.dishId") };
    case "tweak":
      if (!TWEAKS.includes(i.tweak as Tweak)) throw bad(`input.tweak must be one of: ${TWEAKS.join(", ")}.`);
      return { type: "tweak", tweak: i.tweak as Tweak };
    case "took":
      return { type: "took", fields: tookFields(i.fields) };
    case "first_picks":
      return i.excludeDishId === undefined || i.excludeDishId === null
        ? { type: "first_picks" }
        : { type: "first_picks", excludeDishId: id(i.excludeDishId, "input.excludeDishId") };
    default:
      throw bad("input.type must be text, choose_option, reorder_usual, remove_dish, tweak, took, first_picks, order_dish, similar, dismiss, undo_dismiss or start_fresh.");
  }
}
