// "What I've learned about you" panel: a thin view over the order service's taste learning
// (orders.getTasteInsights / updateTasteProfile / setLearningPaused / forgetTaste).
// The service owns every learned fact and the rules (services/orders/src/taste.ts). This file
// only shapes them for the panel and keeps two display-only facts in memory: which items the
// customer set by hand ("you told me") and which history favourites they hid. "Read totals
// aloud" is a UI preference, also kept here.
// Diet and allergens are shown, never changed here.
import type { Allergen, Customer, NotForMeReason, OrdersService, SpiceLevel, TasteInsight, TasteInsights, TasteNote } from "@newworld/orders/types";
import { allergiesConfirmed } from "@newworld/orders/core";

export type Source = string; // "from 6 orders" | "you told me" | "from your profile" | "You asked for less spicy 2 times."

export interface LearnedItem {
  id: string;
  label: string;
  source: Source;
}

export interface LearnedProfile {
  allergens: Allergen[];
  /** Round 9: false = never answered "Anything you can't eat?" (an empty list then is NOT "none"). */
  allergiesConfirmed: boolean;
  diet: Customer["tasteProfile"]["diet"];
  spice: { level: SpiceLevel; source: Source };
  favourites: LearnedItem[];
  budget: { minPaise: number; maxPaise: number; source: Source } | null;
  avoid: LearnedItem[];
  /** Signals counted but not acted on yet, in words ("Milder food: 1 of 2 signals so far."). */
  watching: string[];
  readTotalsAloud: boolean;
  learningPaused: boolean;
  /** Round 8: door-moment notes, newest first. Each has where it came from, its date, and Delete (api2030.deleteNote). */
  notes: LearnedNote[];
}

/** One taste note, shaped for "What I've learned". */
export interface LearnedNote {
  id: string; // TasteNote.id, for api2030.deleteNote
  kind: TasteNote["kind"];
  reason?: NotForMeReason;
  /** "Loved Chicken Dum Biryani" | "Not for me: Paneer Tikka · too spicy" */
  label: string;
  /** "From your order from Meghana's, 12 Dec" */
  source: string;
  createdAt: string;
  dishId: string;
  orderId: string;
}

export interface LearnedPatch {
  spiceLevel?: SpiceLevel;
  removeFavourite?: string; // LearnedItem.id
  budget?: { minPaise: number; maxPaise: number };
  addAvoid?: string;
  removeAvoid?: string; // LearnedItem.id
  readTotalsAloud?: boolean;
  learningPaused?: boolean;
}

export interface LearnedResponse {
  learned: LearnedProfile;
  said?: string;
}

// ---------- Display-only facts (survive hot reload) ----------

interface Meta {
  told: Set<string>; // "spice", "budget", "avoid:<x>", "like:<x>"
  hiddenDishes: Set<string>;
  budget?: { minPaise: number; maxPaise: number };
  readTotalsAloud: boolean;
}
const g = globalThis as typeof globalThis & { __nwLearnedMeta?: Map<string, Meta> };
function meta(customerId: string): Meta {
  g.__nwLearnedMeta ??= new Map();
  let m = g.__nwLearnedMeta.get(customerId);
  if (!m) {
    m = { told: new Set(), hiddenDishes: new Set(), readTotalsAloud: false };
    g.__nwLearnedMeta.set(customerId, m);
  }
  return m;
}
/** Dev reset hook. */
export function resetLearnedMeta(): void {
  g.__nwLearnedMeta?.clear();
}
/** Browser-only build: persist and restore the display-only facts (Map of Sets; caller serialises). */
export function exportLearnedMeta(): Map<string, Meta> {
  return (g.__nwLearnedMeta ??= new Map());
}
export function importLearnedMeta(m: Map<string, Meta>): void {
  g.__nwLearnedMeta = m;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const roundTo = (paise: number, step = 5000) => Math.max(step, Math.round(paise / step) * step);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The newest insight for a field, if the learner changed it. */
function latest(t: TasteInsights, field: TasteInsight["field"], test?: (i: TasteInsight) => boolean): TasteInsight | undefined {
  return t.learned.find((i) => i.field === field && (!test || test(i)));
}

export function learnedProfile(orders: OrdersService, customerId: string): LearnedProfile {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const t = orders.getTasteInsights(customerId);
  const tp = t.profile;
  const m = meta(customerId);
  const hist = t.forgottenAt ? c.orderHistory.filter((h) => h.placedAt > t.forgottenAt!) : c.orderHistory;
  const fromProfile = (key: string, field: TasteInsight["field"], word: string) =>
    m.told.has(key) ? "you told me" : latest(t, field, (i) => i.change.toLowerCase().includes(word))?.because ?? "from your profile";

  // Favourites: dishes ordered 2+ times (since any "forget"), then liked cuisines.
  const counts = new Map<string, number>();
  for (const h of hist) for (const l of h.lines) counts.set(l.dishId, (counts.get(l.dishId) ?? 0) + 1);
  const favourites: LearnedItem[] = [...counts.entries()]
    .filter(([id, n]) => n >= 2 && !m.hiddenDishes.has(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .flatMap(([id, n]) => {
      const d = orders.getDish(id);
      return d ? [{ id: `dish:${id}`, label: d.name, source: `from ${plural(n, "order")}` }] : [];
    });
  for (const like of tp.likes) favourites.push({ id: `like:${like}`, label: cap(like), source: fromProfile(`like:${like}`, "likes", like) });

  // Budget: the range the customer set, else around the learned per-person spend.
  let budget: LearnedProfile["budget"] = null;
  if (m.budget) budget = { ...m.budget, source: "you told me" };
  else if (tp.usualBudgetPerPersonPaise) {
    const b = tp.usualBudgetPerPersonPaise;
    budget = { minPaise: roundTo(b * 0.8), maxPaise: roundTo(b * 1.2), source: latest(t, "usualBudgetPerPersonPaise")?.because ?? "from your profile" };
  }

  return {
    allergens: tp.allergens,
    allergiesConfirmed: allergiesConfirmed(c),
    diet: tp.diet,
    spice: { level: tp.spiceLevel, source: m.told.has("spice") ? "you told me" : latest(t, "spiceLevel")?.because ?? "from your profile" },
    favourites,
    budget,
    avoid: tp.dislikes.map((d) => ({ id: `avoid:${d}`, label: cap(d), source: fromProfile(`avoid:${d}`, "dislikes", d) })),
    watching: t.paused ? [] : t.watching,
    readTotalsAloud: m.readTotalsAloud,
    learningPaused: t.paused,
    notes: orders.getTasteNotes(customerId).map((n) => noteItem(orders, n)),
  };
}

const REASON_WORDS: Record<NotForMeReason, string> = {
  too_spicy: "too spicy",
  too_bland: "too bland",
  too_oily: "too oily",
  too_small: "too small",
};

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

function noteItem(orders: OrdersService, n: TasteNote): LearnedNote {
  const dish = orders.getDish(n.dishId)?.name ?? "a dish";
  const place = orders.getRestaurant(n.restaurantId)?.restaurant.name;
  const label = n.kind === "loved" ? `Loved ${dish}` : `Not for me: ${dish}${n.reason ? ` · ${REASON_WORDS[n.reason]}` : ""}`;
  return {
    id: n.id,
    kind: n.kind,
    ...(n.reason && { reason: n.reason }),
    label,
    source: `From your order${place ? ` from ${place}` : ""}, ${shortDate(n.createdAt)}`,
    createdAt: n.createdAt,
    dishId: n.dishId,
    orderId: n.source.orderId,
  };
}

const SPICE_WORD = ["no spice", "mild", "medium", "hot", "very hot"];

/** One edit from the panel. Only learned fields change; diet and allergens are not reachable from here. */
export function updateLearned(orders: OrdersService, customerId: string, p: LearnedPatch): { learned: LearnedProfile; said: string } {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const m = meta(customerId);
  const tp = () => orders.getCustomer(customerId)!.tasteProfile;
  let said = "Got it.";
  if (p.spiceLevel !== undefined) {
    orders.updateTasteProfile(customerId, { spiceLevel: p.spiceLevel });
    m.told.add("spice");
    said = `Got it. ${cap(SPICE_WORD[p.spiceLevel]!)} from now on.`;
  }
  if (p.removeFavourite) {
    const [kind, key] = splitId(p.removeFavourite);
    if (kind === "dish") m.hiddenDishes.add(key);
    if (kind === "like") orders.updateTasteProfile(customerId, { likes: tp().likes.filter((x) => x !== key) });
    said = "Got it. I'll stop leaning on that.";
  }
  if (p.budget) {
    const lo = Math.min(p.budget.minPaise, p.budget.maxPaise);
    const hi = Math.max(p.budget.minPaise, p.budget.maxPaise);
    m.budget = { minPaise: lo, maxPaise: hi };
    m.told.add("budget");
    orders.updateTasteProfile(customerId, { usualBudgetPerPersonPaise: Math.round((lo + hi) / 2 / 100) * 100 });
    said = "Got it. I'll aim for that.";
  }
  if (p.addAvoid) {
    const x = p.addAvoid.trim().toLowerCase().slice(0, 40);
    if (x) {
      if (!tp().dislikes.includes(x)) orders.updateTasteProfile(customerId, { dislikes: [...tp().dislikes, x] });
      m.told.add(`avoid:${x}`);
      said = `Got it. No more ${x}.`;
    }
  }
  if (p.removeAvoid) {
    const [, key] = splitId(p.removeAvoid);
    orders.updateTasteProfile(customerId, { dislikes: tp().dislikes.filter((x) => x !== key) });
    said = `Got it. ${cap(key)} is back on.`;
  }
  if (p.readTotalsAloud !== undefined) {
    m.readTotalsAloud = p.readTotalsAloud;
    said = p.readTotalsAloud ? "I'll read totals aloud." : "Totals stay on screen only.";
  }
  if (p.learningPaused !== undefined) {
    orders.setLearningPaused(customerId, p.learningPaused);
    said = p.learningPaused ? "Learning paused. Nothing you do changes what I know." : "Learning back on.";
  }
  return { learned: learnedProfile(orders, customerId), said };
}

/** Clears everything learned, including habit guesses. Allergies and diet stay: set on purpose, never learned. */
export function forgetEverything(orders: OrdersService, customerId: string): LearnedProfile {
  if (!orders.getCustomer(customerId)) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  orders.forgetTaste(customerId);
  // Taste notes are learned too: forgetting clears them.
  for (const n of orders.getTasteNotes(customerId)) orders.deleteTasteNote(customerId, n.id);
  const keepAloud = meta(customerId).readTotalsAloud;
  g.__nwLearnedMeta!.set(customerId, { told: new Set(), hiddenDishes: new Set(), readTotalsAloud: keepAloud });
  return learnedProfile(orders, customerId);
}

function splitId(id: string): [string, string] {
  const i = id.indexOf(":");
  return [id.slice(0, i), id.slice(i + 1)];
}
