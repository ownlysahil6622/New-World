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

/**
 * tokens(s), each word passed to `emit` instead of collected: the index build's hot loop (no regex
 * split, no intermediate arrays). Same words in the same order as tokens(s).
 */
export function eachToken(s: string, emit: (t: string) => void): void {
  const l = s.toLowerCase();
  const n = l.length;
  let i = 0;
  while (i < n) {
    let c = l.charCodeAt(i);
    if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57))) {
      i++;
      continue;
    }
    const start = i;
    do c = l.charCodeAt(++i);
    while (i < n && ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)));
    const len = i - start;
    if (len < 2) continue;
    emit(len > 3 && l.charCodeAt(i - 1) === 115 ? l.slice(start, i - 1) : l.slice(start, i));
  }
}

/** A posting list: dish positions, ascending. */
export type Postings = Int32Array | readonly number[];
const NONE: Postings = new Int32Array(0);

/**
 * Round 27 (Werner): compact. At 112k dishes the round 22 index (two Sets of word strings per dish and
 * number[] posting lists) was +300 MB of heap and most of a 750 ms build. Now every search word has
 * an integer id, posting lists are Int32Arrays, and each dish's words are a sorted slice of one flat
 * Int32Array (looked up by binary search). Same answers, about a tenth of the memory.
 */
export interface MenuIndex {
  /** Every dish, frozen. A dish's position here is its id in every posting list. */
  readonly dishes: readonly Dish[];
  readonly pos: ReadonlyMap<string, number>;
  /** Search word -> word id; -1 when no dish has the word. */
  wordId(w: string): number;
  /** Word ids for a list of words (unknown words -> -1, which matches nothing). */
  wordIds(ws: readonly string[]): number[];
  /** The word itself, by id. */
  readonly wordText: readonly string[];
  /** Dishes whose search words include word id `w` (empty for -1). */
  postings(w: number): Postings;
  /** Dishes with word id `w` in their name or tags (a subset of postings(w); empty for -1). */
  namePostings(w: number): Postings;
  /** Dish i has word id `w` among its search words: name, tags, the kitchen's cuisines and name, description. */
  hay(i: number, w: number): boolean;
  /** Dish i has word id `w` in its name or tags (a hit here scores higher). Implies hay(i, w). */
  inName(i: number, w: number): boolean;
  readonly byKind: ReadonlyMap<string, Postings>;
  readonly byCourse: ReadonlyMap<string, Postings>;
  readonly byRestaurant: ReadonlyMap<string, Postings>;
  /** Dish-name word ids (tokens(dish.name), in order) -> dishes, for lookupDish's exact and typo-tolerant match. */
  readonly byNameWord: ReadonlyMap<number, Postings>;
  /** Number of words in tokens(dish.name). */
  nameLength(i: number): number;
  /** tokens(dish.name) equals this word-id sequence exactly. */
  nameIs(i: number, ids: readonly number[]): boolean;
  /** Round 27: tokens(dish.name) holds this word-id sequence, in order and side by side ("butter chicken"). */
  nameHasRun(i: number, ids: readonly number[]): boolean;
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

/** A growable Int32 buffer. */
class IntBuf {
  a: Int32Array;
  n = 0;
  constructor(cap: number) {
    this.a = new Int32Array(Math.max(16, cap));
  }
  push(x: number) {
    if (this.n === this.a.length) {
      const b = new Int32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = x;
  }
  done(): Int32Array {
    return this.a.slice(0, this.n);
  }
}

/** How many dishes the index builder handles between yields (see buildMenuIndexSteps). */
const STEP = 1024;

/** Groups dish positions by a string key into ascending Int32Array posting lists. */
function* groupBy(n: number, keyOf: (i: number) => string | undefined): Generator<void, Map<string, Int32Array>, void> {
  const lists = new Map<string, IntBuf>();
  for (let i = 0; i < n; i++) {
    if ((i & (STEP - 1)) === 0) yield;
    const k = keyOf(i);
    if (k === undefined) continue;
    let b = lists.get(k);
    if (!b) lists.set(k, (b = new IntBuf(64)));
    b.push(i);
  }
  return new Map([...lists].map(([k, b]) => [k, b.done()]));
}

/** Binary search for `w` in a[lo, hi) (ascending). */
function has(a: Int32Array, lo: number, hi: number, w: number): boolean {
  if (w < 0) return false;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const x = a[mid]!;
    if (x === w) return true;
    if (x < w) lo = mid + 1;
    else hi = mid;
  }
  return false;
}

/** Runs a step generator to the end and returns its result. */
export function drain<T>(g: Generator<void, T, void>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** Builds the index. `dishes` must already be frozen; restaurants give the kitchen words. */
export function buildMenuIndex(dishes: readonly Dish[], restaurants: ReadonlyMap<string, Pick<Restaurant, "id" | "name" | "cuisines">>): MenuIndex {
  return drain(buildMenuIndexSteps(dishes, restaurants));
}

/**
 * Round 27 (first reply speed): the same build as buildMenuIndex, yielding every STEP dishes so the page can
 * build the 112k-dish index in idle slices (apps/web/lib/browser/backend.ts) and never freeze the UI. Node
 * drains it in one go (buildMenuIndex). Same output either way: the yields change nothing but timing.
 */
export function* buildMenuIndexSteps(
  dishes: readonly Dish[],
  restaurants: ReadonlyMap<string, Pick<Restaurant, "id" | "name" | "cuisines">>,
): Generator<void, MenuIndex, void> {
  const n = dishes.length;
  const ids = new Map<string, number>();
  const wordText: string[] = [];
  const freq: number[] = [];
  const idOf = (t: string) => {
    let k = ids.get(t);
    if (k === undefined) {
      k = wordText.length;
      ids.set(t, k);
      wordText.push(t);
      freq.push(0);
    }
    return k;
  };
  const restIds: string[] = [];
  const ordOf = new Map<string, number>();
  const rWordIds: number[][] = [];
  for (const r of restaurants.values()) {
    ordOf.set(r.id, restIds.length);
    restIds.push(r.id);
    rWordIds.push(tokens(`${r.cuisines.join(" ")} ${r.name}`).map(idOf));
  }
  // Per-dish word sets without a Set: stamp[w] === the dish being indexed means "already have w".
  const stampHay: number[] = [];
  const stampName: number[] = [];
  const hayTmp: number[] = [];
  const nameTmp: number[] = [];
  let cur = -1;
  const addHay = (w: number) => {
    if (stampHay[w] !== cur) (stampHay[w] = cur), hayTmp.push(w);
  };
  const addNameTag = (t: string) => {
    const w = idOf(t);
    addHay(w);
    if (stampName[w] !== cur) (stampName[w] = cur), nameTmp.push(w);
  };
  const addDesc = (t: string) => addHay(idOf(t));
  const sortNum = (a: number[]) => {
    // Insertion sort: a dish has a few dozen words at most.
    for (let x = 1; x < a.length; x++) {
      const v = a[x]!;
      let y = x - 1;
      while (y >= 0 && a[y]! > v) (a[y + 1] = a[y]!), y--;
      a[y + 1] = v;
    }
  };
  const restOrd = new Int32Array(n);
  const pos = new Map<string, number>();
  const hayOff = new Int32Array(n + 1);
  const nameOff = new Int32Array(n + 1);
  const nwOff = new Int32Array(n + 1);
  const hayIds = new IntBuf(n * 24);
  const nameIds = new IntBuf(n * 6);
  const nwIds = new IntBuf(n * 4);
  const kindCount = new Map<string, Map<string, number>>();
  const pushName = (t: string) => nwIds.push(idOf(t));
  for (let i = 0; i < n; i++) {
    if ((i & (STEP - 1)) === 0) yield;
    const d = dishes[i]!;
    pos.set(d.id, i);
    const ord = ordOf.get(d.restaurantId) ?? -1;
    restOrd[i] = ord;
    // Same words as round 22's hay set: name, tags, the kitchen's cuisines and name, description.
    cur = i;
    hayTmp.length = 0;
    nameTmp.length = 0;
    eachToken(d.name, addNameTag);
    for (const tag of d.tags) eachToken(tag, addNameTag);
    if (ord >= 0) for (const w of rWordIds[ord]!) addHay(w);
    eachToken(d.description, addDesc);
    sortNum(hayTmp);
    sortNum(nameTmp);
    for (const w of hayTmp) (hayIds.push(w), freq[w]!++);
    hayOff[i + 1] = hayIds.n;
    for (const w of nameTmp) nameIds.push(w);
    nameOff[i + 1] = nameIds.n;
    eachToken(d.name, pushName);
    nwOff[i + 1] = nwIds.n;
    if (d.kind && d.available) {
      let m = kindCount.get(d.restaurantId);
      if (!m) kindCount.set(d.restaurantId, (m = new Map()));
      m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    }
  }
  const hayA = hayIds.done();
  const nameA = nameIds.done();
  const nwA = nwIds.done();
  // Posting lists by word: one pass in dish order keeps every list ascending.
  const byWord: Int32Array[] = freq.map((f) => new Int32Array(f));
  const fill = new Int32Array(freq.length);
  for (let i = 0; i < n; i++) {
    if ((i & (STEP - 1)) === 0) yield;
    for (let j = hayOff[i]!; j < hayOff[i + 1]!; j++) {
      const w = hayA[j]!;
      byWord[w]![fill[w]!++] = i;
    }
  }
  const nameFreq = new Int32Array(freq.length);
  for (let j = 0; j < nameA.length; j++) nameFreq[nameA[j]!]!++;
  const byNameTok: Int32Array[] = Array.from(nameFreq, (f) => new Int32Array(f));
  fill.fill(0);
  for (let i = 0; i < n; i++) {
    if ((i & (STEP - 1)) === 0) yield;
    for (let j = nameOff[i]!; j < nameOff[i + 1]!; j++) {
      const w = nameA[j]!;
      byNameTok[w]![fill[w]!++] = i;
    }
  }
  // Dish-name words -> dishes (each dish once per word).
  const byNameWordBuf = new Map<number, IntBuf>();
  for (let i = 0; i < n; i++) {
    if ((i & (STEP - 1)) === 0) yield;
    const lo = nwOff[i]!, hi = nwOff[i + 1]!;
    for (let j = lo; j < hi; j++) {
      const w = nwA[j]!;
      let dup = false;
      for (let k = lo; k < j; k++) if (nwA[k] === w) dup = true;
      if (dup) continue;
      let b = byNameWordBuf.get(w);
      if (!b) byNameWordBuf.set(w, (b = new IntBuf(8)));
      b.push(i);
    }
  }
  const byNameWord = new Map([...byNameWordBuf].map(([k, b]) => [k, b.done()] as [number, Int32Array]));
  yield;
  const byKind = yield* groupBy(n, (i) => dishes[i]!.kind || undefined);
  const byCourse = yield* groupBy(n, (i) => dishes[i]!.course);
  const byRestaurant = yield* groupBy(n, (i) => dishes[i]!.restaurantId);
  yield;
  return {
    dishes,
    pos,
    wordText,
    wordId: (w) => ids.get(w) ?? -1,
    wordIds: (ws) => ws.map((w) => ids.get(w) ?? -1),
    postings: (w) => (w >= 0 ? byWord[w]! : NONE),
    namePostings: (w) => (w >= 0 ? byNameTok[w]! : NONE),
    hay: (i, w) => has(hayA, hayOff[i]!, hayOff[i + 1]!, w),
    inName: (i, w) => has(nameA, nameOff[i]!, nameOff[i + 1]!, w),
    byKind,
    byCourse,
    byRestaurant,
    byNameWord,
    nameLength: (i) => nwOff[i + 1]! - nwOff[i]!,
    nameIs: (i, q) => {
      const lo = nwOff[i]!;
      if (nwOff[i + 1]! - lo !== q.length) return false;
      for (let j = 0; j < q.length; j++) if (nwA[lo + j] !== q[j]) return false;
      return true;
    },
    nameHasRun: (i, q) => {
      const lo = nwOff[i]!, hi = nwOff[i + 1]! - q.length;
      outer: for (let s = lo; s <= hi; s++) {
        for (let j = 0; j < q.length; j++) if (nwA[s + j] !== q[j]) continue outer;
        return true;
      }
      return false;
    },
    restIds,
    restOrd,
    kindCount,
  };
}

/**
 * Round 27: id -> Dish over the index's own position map, so the catalogue does not keep a second
 * 112k-entry Map. Iterates in menu order, like the Map it replaces.
 */
export class DishMap implements ReadonlyMap<string, Dish> {
  private readonly ix: Pick<MenuIndex, "dishes" | "pos">;
  constructor(ix: Pick<MenuIndex, "dishes" | "pos">) {
    this.ix = ix;
  }
  get size(): number {
    return this.ix.dishes.length;
  }
  get(id: string): Dish | undefined {
    const i = this.ix.pos.get(id);
    return i === undefined ? undefined : this.ix.dishes[i];
  }
  has(id: string): boolean {
    return this.ix.pos.has(id);
  }
  forEach(cb: (d: Dish, id: string, m: ReadonlyMap<string, Dish>) => void, thisArg?: unknown): void {
    for (const d of this.ix.dishes) cb.call(thisArg, d, d.id, this);
  }
  *entries(): MapIterator<[string, Dish]> {
    for (const d of this.ix.dishes) yield [d.id, d];
  }
  *keys(): MapIterator<string> {
    for (const d of this.ix.dishes) yield d.id;
  }
  *values(): MapIterator<Dish> {
    yield* this.ix.dishes;
  }
  [Symbol.iterator](): MapIterator<[string, Dish]> {
    return this.entries();
  }
}

/** Sorted union of ascending lists. Read-only result: a single list comes back as is (no copy). */
export function unionSorted(lists: readonly Postings[]): Postings {
  if (lists.length === 0) return [];
  if (lists.length === 1) return lists[0]!;
  const seen = new Uint8Array(lists.reduce((m, l) => Math.max(m, l.length ? l[l.length - 1]! + 1 : 0), 0));
  const out: number[] = [];
  for (const l of lists) for (let j = 0; j < l.length; j++) {
    const i = l[j]!;
    if (!seen[i]) (seen[i] = 1), out.push(i);
  }
  return out.sort((a, b) => a - b);
}

/** Sorted intersection of two ascending lists. */
export function intersectSorted(a: Postings, b: Postings): number[] {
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
