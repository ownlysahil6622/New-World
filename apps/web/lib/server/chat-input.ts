// Validates ChatInput from the wire. Shared by POST /api/chat and the browser backend, so both
// builds accept exactly the same inputs. Unknown fields are dropped: in particular a `took` input
// can never carry allergens into the agent (build plan 0006 §6, rule 2).
import type { ChatInput, DietChoice, SpiceLevel, TookLine, Tweak } from "@newworld/orders/types";

export const TWEAKS: readonly Tweak[] = ["cheaper", "milder", "lighter", "different_cuisine"];
const DIET_CHOICES: readonly DietChoice[] = ["veg", "non_veg", "egg", "jain", "vegan"];
const MAX_BUDGET_PAISE = 10_000_000; // ₹1,00,000
const MAX_PEOPLE = 20;
const MAX_ID = 100;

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

export function parseChatInput(v: unknown): ChatInput {
  const i = (v ?? {}) as Record<string, unknown>;
  switch (i.type) {
    case "text": {
      if (typeof i.text !== "string" || i.text.trim() === "") throw bad("input.text is required.");
      return { type: "text", text: i.text.slice(0, 1000) };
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
      throw bad("input.type must be text, choose_option, reorder_usual, remove_dish, tweak, took or first_picks.");
  }
}
