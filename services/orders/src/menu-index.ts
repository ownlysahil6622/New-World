// Round 22 (Carmack): the menu index. Built once per seed at load, shared read-only after that.
//
// At 12k dishes a full scan per searchMenu call, plus a deep copy of every hit, was most of an agent
// turn. Now:
// - every Dish is frozen at load and handed out as is (no copy per call; a caller that tries to
//   change one gets a TypeError instead of silently changing the store);
// - posting lists by search token, kind, course and restaurant let searchMenu / countMenu /
//   listRestaurantCards look up candidates instead of scanning the catalogue.
// Posting lists hold dish positions (ascending), so intersecting and unioning them is cheap.
import type { Dish, Restaurant } from "./types.ts";

/** Lower-case words, 2+ letters, a trailing "s" dropped on words of 4+ letters. Shared with the service. */
export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
}

export interface DishWords {
  /** Every search word: dish name, tags, the kitchen's cuisines and name, the description. */
  hay: ReadonlySet<string>;
  /** Name and tag words only (a hit here scores higher). Always a subset of hay. */
  nameToks: ReadonlySet<string>;
}

export interface MenuIndex {
  /** Every dish, frozen. A dish's position here is its id in every posting list. */
  readonly dishes: readonly Dish[];
  readonly words: readonly DishWords[];
  readonly pos: ReadonlyMap<string, number>;
  readonly byToken: ReadonlyMap<string, readonly number[]>;
  readonly byKind: ReadonlyMap<string, readonly number[]>;
  readonly byCourse: ReadonlyMap<string, readonly number[]>;
  readonly byRestaurant: ReadonlyMap<string, readonly number[]>;
  /** tokens(dish.name) per dish, and the reverse (for lookupDish's exact and typo-tolerant name match). */
  readonly nameWords: readonly (readonly string[])[];
  readonly byNameWord: ReadonlyMap<string, readonly number[]>;
  /** Kitchen ids in seed order, and each dish's kitchen as a position in that list. */
  readonly restIds: readonly string[];
  readonly restOrd: Int32Array;
  /** Available dishes per kitchen per kind (for "is this a pizza place?"). */
  readonly kindCount: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

/** Deep-freezes a plain catalogue value (dish: arrays and the photo object too). */
export function deepFreeze<T>(v: T): T {
  if (v !== null && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

function push(m: Map<string, number[]>, k: string, i: number) {
  const l = m.get(k);
  if (l) l.push(i);
  else m.set(k, [i]);
}

/** Builds the index. `dishes` must already be frozen; restaurants give the kitchen words. */
export function buildMenuIndex(dishes: readonly Dish[], restaurants: ReadonlyMap<string, Pick<Restaurant, "id" | "name" | "cuisines">>): MenuIndex {
  const words: DishWords[] = new Array(dishes.length);
  const pos = new Map<string, number>();
  const byToken = new Map<string, number[]>();
  const byKind = new Map<string, number[]>();
  const byCourse = new Map<string, number[]>();
  const byRestaurant = new Map<string, number[]>();
  const kindCount = new Map<string, Map<string, number>>();
  const nameWords: string[][] = new Array(dishes.length);
  const byNameWord = new Map<string, number[]>();
  const rWords = new Map<string, string>();
  const restIds: string[] = [];
  const ordOf = new Map<string, number>();
  for (const r of restaurants.values()) {
    rWords.set(r.id, `${r.cuisines.join(" ")} ${r.name}`);
    ordOf.set(r.id, restIds.length);
    restIds.push(r.id);
  }
  const restOrd = new Int32Array(dishes.length);
  for (let i = 0; i < dishes.length; i++) {
    const d = dishes[i]!;
    pos.set(d.id, i);
    restOrd[i] = ordOf.get(d.restaurantId) ?? -1;
    const hay = new Set(tokens(`${d.name} ${d.tags.join(" ")} ${rWords.get(d.restaurantId) ?? ""} ${d.description}`));
    words[i] = { hay, nameToks: new Set(tokens(`${d.name} ${d.tags.join(" ")}`)) };
    for (const t of hay) push(byToken, t, i);
    nameWords[i] = tokens(d.name);
    for (const t of new Set(nameWords[i])) push(byNameWord, t, i);
    if (d.kind) push(byKind, d.kind, i);
    push(byCourse, d.course, i);
    push(byRestaurant, d.restaurantId, i);
    if (d.kind && d.available) {
      let m = kindCount.get(d.restaurantId);
      if (!m) kindCount.set(d.restaurantId, (m = new Map()));
      m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    }
  }
  return { dishes, words, pos, byToken, byKind, byCourse, byRestaurant, nameWords, byNameWord, restIds, restOrd, kindCount };
}

/** Sorted union of ascending lists. */
export function unionSorted(lists: readonly (readonly number[])[]): number[] {
  if (lists.length === 0) return [];
  if (lists.length === 1) return lists[0]!.slice();
  const seen = new Uint8Array(lists.reduce((m, l) => Math.max(m, l.length ? l[l.length - 1]! + 1 : 0), 0));
  const out: number[] = [];
  for (const l of lists) for (const i of l) if (!seen[i]) (seen[i] = 1), out.push(i);
  return out.sort((a, b) => a - b);
}

/** Sorted intersection of two ascending lists. */
export function intersectSorted(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const x = a[i]!, y = b[j]!;
    if (x === y) (out.push(x), i++, j++);
    else if (x < y) i++;
    else j++;
  }
  return out;
}

/**
 * Keeps the best `k` items seen so far under `better(a, b) < 0` (a ranks first). Insertion into a small
 * sorted array: O(n log k) compares, which beats sorting 12k hits to show 20.
 */
export class TopK<T> {
  readonly items: T[] = [];
  private readonly k: number;
  private readonly cmp: (a: T, b: T) => number;
  constructor(k: number, cmp: (a: T, b: T) => number) {
    this.k = k;
    this.cmp = cmp;
  }
  /** Returns true when kept. */
  offer(x: T): boolean {
    const a = this.items;
    if (a.length >= this.k && this.cmp(x, a[a.length - 1]!) >= 0) return false;
    let lo = 0, hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cmp(a[mid]!, x) <= 0) lo = mid + 1;
      else hi = mid;
    }
    a.splice(lo, 0, x);
    if (a.length > this.k) a.pop();
    return true;
  }
}
