// Taste learning. Owner: Liang (rules), Werner (service wiring).
// Small, explainable rules. Every change produces a TasteInsight in plain words, and
// nothing changes on a single signal: two signals pointing the same way are needed.
// Diet and allergens are never touched here.
import type { Course, SpiceLevel, TasteEditSignal, TasteInsight, TasteProfile } from "./types.ts";

const SPICE_WORDS = ["no spice", "mild", "medium", "hot", "very hot"] as const;
/** How many same-direction signals move spice or add a dislike/favourite. */
export const SIGNALS_TO_LEARN = 2;
/** Per-person spend is the median of this many recent delivered orders. */
export const BUDGET_WINDOW = 5;
const MAX_LIKES = 8;
const MAX_DISLIKES = 12;
const MIN_BUDGET_PAISE = 10_000;

/** Per-customer counters. Kept by the service next to the customer. */
export interface TasteMemory {
  /** Running same-direction spice votes: negative = milder, positive = hotter. */
  spiceVotes: number;
  spiceReasons: string[];
  cuisineCounts: Record<string, number>;
  /** Per-person spend of recent delivered orders, newest first, paise. */
  perPersonSpend: number[];
  cheaperCount: number;
  removedCounts: Record<string, number>;
  learned: TasteInsight[];
  /** Customer paused learning: learnTaste changes nothing. */
  paused?: boolean;
  /** When the customer last said "forget what you learned". */
  forgottenAt?: string;
}

export function emptyTasteMemory(): TasteMemory {
  return { spiceVotes: 0, spiceReasons: [], cuisineCounts: {}, perPersonSpend: [], cheaperCount: 0, removedCounts: {}, learned: [] };
}

/** Learned fields after "forget": spice back to medium, no likes, dislikes or budget. Diet and allergens untouched. */
export function forgetLearned(profile: TasteProfile, memory: TasteMemory, at: string): { profile: TasteProfile; memory: TasteMemory } {
  const { usualBudgetPerPersonPaise: _drop, ...rest } = profile;
  return {
    profile: { ...rest, spiceLevel: 2, likes: [], dislikes: [] },
    memory: { ...emptyTasteMemory(), paused: memory.paused, forgottenAt: at },
  };
}

/** What a delivered order looks like to the learner (the service builds this). */
export interface DeliveredOrderSignal {
  type: "delivered_order";
  restaurantName: string;
  /** The restaurant's main cuisine first. */
  cuisines: string[];
  lines: Array<{ name: string; qty: number; spiceLevel: SpiceLevel; course: Course; serves: number }>;
  grandTotalPaise: number;
}

/** A card edit, with the dish name already resolved by the service. */
export type ResolvedEditSignal = Exclude<TasteEditSignal, { type: "removed_dish" }> | { type: "removed_dish"; dishId: string; dishName: string };

export type LearnSignal = DeliveredOrderSignal | ResolvedEditSignal;

export interface LearnResult {
  profile: TasteProfile;
  memory: TasteMemory;
  /** New insights, possibly empty. */
  insights: TasteInsight[];
}

const SIDE: Course[] = ["bread", "drink", "dessert", "side"];

function rupeesWord(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

/** Applies one signal. Pure: returns new objects, never mutates its inputs. */
export function learnTaste(profile0: TasteProfile, memory0: TasteMemory, signal: LearnSignal, at: string, idFor: (n: number) => string): LearnResult {
  const profile: TasteProfile = structuredClone(profile0);
  const memory: TasteMemory = structuredClone(memory0);
  if (memory.paused) return { profile, memory, insights: [] };
  const insights: TasteInsight[] = [];
  const add = (field: TasteInsight["field"], change: string, because: string) =>
    insights.push({ id: idFor(memory.learned.length + insights.length), field, change, because, at });

  // --- Spice: two same-direction votes move it one step. -------------------
  const spiceVote = (dir: -1 | 1, reason: string) => {
    if (Math.sign(memory.spiceVotes) === -dir) {
      memory.spiceVotes = 0;
      memory.spiceReasons = [];
    }
    memory.spiceVotes += dir;
    memory.spiceReasons.push(reason);
    if (Math.abs(memory.spiceVotes) < SIGNALS_TO_LEARN) return;
    const from = profile.spiceLevel;
    const to = Math.max(0, Math.min(4, from + dir)) as SpiceLevel;
    const reasons = memory.spiceReasons.slice(-SIGNALS_TO_LEARN);
    memory.spiceVotes = 0;
    memory.spiceReasons = [];
    if (to === from) return;
    profile.spiceLevel = to;
    add("spiceLevel", `Usual spice: ${SPICE_WORDS[from]} → ${SPICE_WORDS[to]}`, sentence(reasons));
  };

  if (signal.type === "less_spicy") spiceVote(-1, "you asked for less spicy");
  if (signal.type === "more_spicy") spiceVote(1, "you asked for more spice");

  if (signal.type === "cheaper") {
    memory.cheaperCount++;
    if (memory.cheaperCount >= SIGNALS_TO_LEARN && profile.usualBudgetPerPersonPaise) {
      const from = profile.usualBudgetPerPersonPaise;
      const to = Math.max(MIN_BUDGET_PAISE, Math.round((from * 0.9) / 1000) * 1000);
      memory.cheaperCount = 0;
      if (to < from) {
        profile.usualBudgetPerPersonPaise = to;
        add("usualBudgetPerPersonPaise", `Usual spend: ${rupeesWord(from)} → ${rupeesWord(to)} per person`, `You asked for cheaper options ${SIGNALS_TO_LEARN} times.`);
      }
    }
  }

  if (signal.type === "removed_dish") {
    const name = signal.dishName.trim().toLowerCase();
    memory.removedCounts[name] = (memory.removedCounts[name] ?? 0) + 1;
    if (memory.removedCounts[name] >= SIGNALS_TO_LEARN && !profile.dislikes.includes(name) && profile.dislikes.length < MAX_DISLIKES) {
      profile.dislikes = [...profile.dislikes, name];
      add("dislikes", `Showing less of: ${signal.dishName}`, `You removed it ${memory.removedCounts[name]} times.`);
    }
  }

  if (signal.type === "delivered_order") {
    const mains = signal.lines.filter((l) => !SIDE.includes(l.course));
    // Spice: the order's main dishes vs the profile.
    if (mains.length) {
      const avg = Math.round(mains.reduce((n, l) => n + l.spiceLevel * l.qty, 0) / mains.reduce((n, l) => n + l.qty, 0));
      if (avg < profile.spiceLevel) spiceVote(-1, `your ${signal.restaurantName} order was ${SPICE_WORDS[avg]}`);
      else if (avg > profile.spiceLevel) spiceVote(1, `your ${signal.restaurantName} order was ${SPICE_WORDS[avg]}`);
    }
    // Favourite cuisine: the restaurant's main cuisine, ordered twice.
    const cuisine = signal.cuisines[0]?.toLowerCase();
    if (cuisine) {
      memory.cuisineCounts[cuisine] = (memory.cuisineCounts[cuisine] ?? 0) + 1;
      const n = memory.cuisineCounts[cuisine];
      if (n >= SIGNALS_TO_LEARN && !profile.likes.includes(cuisine) && profile.likes.length < MAX_LIKES) {
        profile.likes = [...profile.likes, cuisine];
        add("likes", `Favourite cuisine: ${cuisine}`, `You've had ${cuisine} delivered ${n} times.`);
      }
    }
    // Budget: median per-person spend of the last few orders, once there are two.
    const people = Math.max(1, (mains.length ? mains : signal.lines).reduce((n, l) => n + l.serves * l.qty, 0));
    memory.perPersonSpend = [Math.round(signal.grandTotalPaise / people), ...memory.perPersonSpend].slice(0, BUDGET_WINDOW);
    if (memory.perPersonSpend.length >= SIGNALS_TO_LEARN) {
      const s = [...memory.perPersonSpend].sort((a, b) => a - b);
      const median = s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
      const to = Math.max(MIN_BUDGET_PAISE, Math.round(median / 1000) * 1000);
      const from = profile.usualBudgetPerPersonPaise;
      // Only tell the customer when it moved by 10% or more.
      if (!from || Math.abs(to - from) / from >= 0.1) {
        profile.usualBudgetPerPersonPaise = to;
        add(
          "usualBudgetPerPersonPaise",
          from ? `Usual spend: ${rupeesWord(from)} → ${rupeesWord(to)} per person` : `Usual spend: about ${rupeesWord(to)} per person`,
          `The middle of your last ${s.length} orders, all fees included.`,
        );
      }
    }
  }

  memory.learned = [...insights.slice().reverse(), ...memory.learned].slice(0, 50);
  return { profile, memory, insights };
}

function sentence(reasons: string[]): string {
  const uniq = [...new Set(reasons)];
  const s = uniq.length === 1 ? `${uniq[0]} ${reasons.length} times` : uniq.join(", then ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}

/** Signals counted but not yet acted on, in words. */
export function watchingNotes(memory: TasteMemory): string[] {
  const out: string[] = [];
  if (memory.spiceVotes !== 0)
    out.push(`${memory.spiceVotes < 0 ? "Milder" : "Spicier"} food: ${Math.abs(memory.spiceVotes)} of ${SIGNALS_TO_LEARN} signals so far.`);
  if (memory.cheaperCount) out.push(`Cheaper options: asked ${memory.cheaperCount} of ${SIGNALS_TO_LEARN} times.`);
  for (const [name, n] of Object.entries(memory.removedCounts)) if (n < SIGNALS_TO_LEARN) out.push(`Removed ${name} once.`);
  return out;
}

export const TASTE_NOTE = "I learn spice, favourite cuisines, budget and dislikes from your orders and edits. Diet and allergies change only when you change them.";
