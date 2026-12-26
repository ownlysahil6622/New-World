// Round 22 (Sahil): "when user has rejected a particular dish that they don't want, let's not show it to them."
// The dishes this customer turned down, kept on this phone only (per customer, next to the cart and the UI),
// sent as ChatInput.avoidDishIds on every text turn, and used as a safety net on screen: a card or dish row
// whose dish is in the list is never drawn, whatever the agent sends. Pure, no React (test/round22.test.ts).
import type { AgentReply, OptionCard, RestaurantCard } from "@newworld/orders/types";

/** One turned-down dish. `name` is for the list under You; the id is what filters. */
export interface TurnedDown {
  dishId: string;
  name?: string;
  kitchen?: string;
  /** ms since epoch, newest first under You. */
  at: number;
}

/** Same cap as the server's parse (chat-input.ts MAX_AVOID): the newest win. */
export const MAX_TURNED_DOWN = 200;
const MAX_ID = 100;
const KEY = "nw.turneddown.v1.";

export const turnedDownKey = (customerId: string) => KEY + customerId;

/** Read a stored list. Anything malformed is dropped, never thrown. */
export function readTurnedDown(raw: string | null | undefined): TurnedDown[] {
  if (!raw) return [];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: TurnedDown[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const e = x as Record<string, unknown>;
    if (typeof e.dishId !== "string" || !e.dishId.trim() || e.dishId.length > MAX_ID || seen.has(e.dishId)) continue;
    seen.add(e.dishId);
    out.push({
      dishId: e.dishId,
      ...(typeof e.name === "string" && e.name ? { name: e.name.slice(0, 80) } : {}),
      ...(typeof e.kitchen === "string" && e.kitchen ? { kitchen: e.kitchen.slice(0, 80) } : {}),
      at: typeof e.at === "number" && Number.isFinite(e.at) ? e.at : 0,
    });
  }
  return out.slice(0, MAX_TURNED_DOWN);
}

/** Add dishes (newest first). One already in the list keeps its place but gains a name it lacked. */
export function addTurnedDown(list: readonly TurnedDown[], add: ReadonlyArray<Omit<TurnedDown, "at"> & { at?: number }>, now = Date.now()): TurnedDown[] {
  const fresh: TurnedDown[] = [];
  const known = new Map(list.map((e) => [e.dishId, e] as const));
  const named = new Map<string, TurnedDown>();
  for (const a of add) {
    if (typeof a.dishId !== "string" || !a.dishId.trim() || a.dishId.length > MAX_ID) continue;
    const had = known.get(a.dishId);
    if (had) {
      if ((!had.name && a.name) || (!had.kitchen && a.kitchen)) named.set(a.dishId, { ...had, name: had.name ?? a.name, kitchen: had.kitchen ?? a.kitchen });
      continue;
    }
    if (fresh.some((f) => f.dishId === a.dishId)) continue;
    fresh.push({ dishId: a.dishId, ...(a.name ? { name: a.name } : {}), ...(a.kitchen ? { kitchen: a.kitchen } : {}), at: a.at ?? now });
  }
  if (!fresh.length && !named.size) return list as TurnedDown[];
  return [...fresh, ...list.map((e) => named.get(e.dishId) ?? e)].slice(0, MAX_TURNED_DOWN);
}

export function removeTurnedDown(list: readonly TurnedDown[], dishId: string): TurnedDown[] {
  return list.filter((e) => e.dishId !== dishId);
}

/** The ids as the wire wants them (ChatInput.avoidDishIds). Undefined when empty, so the field is left off. */
export function avoidIds(list: readonly TurnedDown[]): string[] | undefined {
  return list.length ? list.map((e) => e.dishId) : undefined;
}

// ---------- The safety net ----------

/** A card is hidden when any of its dishes was turned down. */
export function cardAvoided(c: OptionCard, avoid: ReadonlySet<string>): boolean {
  return c.dishes.some((d) => avoid.has(d.dishId));
}

export function keepCards(cards: readonly OptionCard[], avoid: ReadonlySet<string>): OptionCard[] {
  if (!avoid.size) return cards as OptionCard[];
  const kept = cards.filter((c) => !cardAvoided(c, avoid));
  return kept.length === cards.length ? (cards as OptionCard[]) : kept;
}

/** A restaurant card keeps its place, without the dish rows that were turned down. */
export function keepRestaurants(cards: readonly RestaurantCard[], avoid: ReadonlySet<string>): RestaurantCard[] {
  if (!avoid.size) return cards as RestaurantCard[];
  let changed = false;
  const out = cards.map((c) => {
    const topDishes = c.topDishes.filter((d) => !avoid.has(d.dishId));
    if (topDishes.length === c.topDishes.length) return c;
    changed = true;
    return { ...c, topDishes };
  });
  return changed ? out : (cards as RestaurantCard[]);
}

/**
 * The reply without anything turned down. If the hero goes, the next card is promoted (pick and runnerUps
 * follow), so there is never a gap; `heroGone` tells the caller its line no longer names what is shown.
 * A count ("5 burgers") is kept only while it still matches what is left, so counts stay honest.
 */
export function withoutTurnedDown<R extends AgentReply>(r: R, avoid: ReadonlySet<string>): { reply: R; heroGone: boolean; removed: number } {
  if (!avoid.size) return { reply: r, heroGone: false, removed: 0 };
  let reply = r;
  let heroGone = false;
  let removed = 0;
  if (r.options?.length) {
    const options = keepCards(r.options, avoid);
    if (options !== r.options) {
      removed = r.options.length - options.length;
      const ids = new Set(options.map((c) => c.optionId));
      const heroId = r.pick ?? r.options[0]!.optionId;
      heroGone = !ids.has(heroId);
      const pick = r.pick ? (ids.has(r.pick) ? r.pick : (r.runnerUps ?? []).find((id) => ids.has(id)) ?? options[0]?.optionId) : undefined;
      const runnerUps = r.runnerUps ? r.runnerUps.filter((id) => ids.has(id) && id !== pick) : undefined;
      reply = {
        ...reply,
        options: options.length ? options : undefined,
        pick: options.length ? pick : undefined,
        runnerUps: options.length ? runnerUps : undefined,
        count: r.count && options.length >= r.count ? r.count : undefined,
        highlight: r.highlight && !ids.has(r.highlight) && r.options.some((c) => c.optionId === r.highlight) ? undefined : r.highlight,
      };
      if (!options.length && r.onePick) reply = { ...reply, onePick: undefined };
    }
  }
  if (r.restaurants?.length) {
    const restaurants = keepRestaurants(r.restaurants, avoid);
    if (restaurants !== r.restaurants) reply = { ...reply, restaurants };
  }
  return { reply, heroGone, removed };
}

/** The dish a "Not this" on a card turns down: the card's main dish (a side in a combo is not refused). */
export function turnedDownOf(c: OptionCard): Omit<TurnedDown, "at"> | undefined {
  const d = c.dishes[0];
  return d ? { dishId: d.dishId, name: d.name, kitchen: c.restaurant.name } : undefined;
}

/** The catalogue (Browse, search, a menu, "Fits what you asked") without turned-down dishes. A place left with none drops out of Browse. */
export function withoutAvoided<C extends { restaurants: Array<{ dishes: Array<{ id: string }> }> }>(data: C | null, avoid?: ReadonlySet<string>): C | null {
  if (!data || !avoid?.size) return data;
  let changed = false;
  const restaurants = data.restaurants.map((r) => {
    const dishes = r.dishes.filter((d) => !avoid.has(d.id));
    if (dishes.length === r.dishes.length) return r;
    changed = true;
    return { ...r, dishes };
  });
  return changed ? { ...data, restaurants } : data;
}
