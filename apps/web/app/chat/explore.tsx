"use client";
// Explore: browse by cuisine and restaurant, open a menu, add to a cart, see "Your orders".
// The tap path next to talking (round 3). Same cards, marks and bill rules as the chat.
// Data: one catalogue call (lib/shop.ts); search and filters run on the phone, so they're instant.
import { mergeLines } from "./mergelines";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Course, Diet } from "@newworld/orders/types";
import { shopApi, type CatalogueRestaurant, type MenuDish, type PastOrder } from "../../lib/api";
import type { CatalogueResponse } from "../../lib/shop";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import { track } from "../../lib/track";
import { DietMark, Spice, Stepper } from "./parts";
import { DishTile, StoreMark, familyFor, type Family } from "./foodtile";
import { DishSheet } from "./dish";
import { ReportIssue } from "./report";
import { Sheet } from "./sheets";
import { ActionBar, Lock } from "./orb";
import type { IssueKind, ReportResult } from "./support";
import { withoutAvoided } from "./turneddown";

// ---------- Cart (one restaurant per cart) ----------

export interface CartItem {
  dishId: string;
  name: string;
  pricePaise: number;
  qty: number;
}
export interface Cart {
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
}
export const cartCount = (c: Cart | null) => (c ? c.items.reduce((n, i) => n + i.qty, 0) : 0);
export const cartItemTotal = (c: Cart | null) => (c ? c.items.reduce((n, i) => n + i.qty * i.pricePaise, 0) : 0);

export function withQty(cart: Cart | null, r: { id: string; name: string }, d: { id: string; name: string; pricePaise: number }, qty: number): Cart | null {
  const base: Cart = cart && cart.restaurantId === r.id ? cart : { restaurantId: r.id, restaurantName: r.name, items: [] };
  const has = base.items.some((i) => i.dishId === d.id);
  const items =
    qty > 0
      ? has
        ? base.items.map((i) => (i.dishId === d.id ? { ...i, qty } : i))
        : [...base.items, { dishId: d.id, name: d.name, pricePaise: d.pricePaise, qty }]
      : base.items.filter((i) => i.dishId !== d.id);
  return items.length ? { ...base, items } : null;
}

// ---------- Small shared pieces ----------

/** Cart above the dock in the conversation: one glass row. */
export function CartBar({ cart, busy, onView }: { cart: Cart; busy?: boolean; onView: () => void }) {
  const n = cartCount(cart);
  return (
    <button type="button" className="cartrow glass" disabled={busy} onClick={onView} aria-label={`${n} ${n === 1 ? "item" : "items"} from ${cart.restaurantName}, ${rupees(cartItemTotal(cart))} before fees. View bill.`}>
      <span className="cartrow__n num">{n}</span>
      <span className="cartrow__text">
        <span className="t-label">{cart.restaurantName}</span>
        <span className="t-caption ink3 num">{rupees(cartItemTotal(cart))} before fees</span>
      </span>
      <span className="cartrow__cta">{busy ? "Getting the bill…" : "View bill"}</span>
    </button>
  );
}

/** In Browse, once anything is added: the fixed action bar (§6). */
function CartActionBar({ cart, busy, onView }: { cart: Cart; busy?: boolean; onView: () => void }) {
  const n = cartCount(cart);
  return (
    <ActionBar>
      <button type="button" className="btn btn--solid" disabled={busy} onClick={onView} aria-label={`View bill: ${n} ${n === 1 ? "item" : "items"} from ${cart.restaurantName}, ${rupees(cartItemTotal(cart))} before fees`}>
        {busy ? (
          "Getting the bill…"
        ) : (
          <>
            <span className="num">View bill · {rupees(cartItemTotal(cart))}</span>
          </>
        )}
      </button>
      <p className="t-caption ink3 actionbar__hint num">
        {n} {n === 1 ? "item" : "items"} from {cart.restaurantName} · fees and taxes on the next screen
      </p>
    </ActionBar>
  );
}

// ---------- Filters ----------

type Filter = "veg" | "jain" | "under300" | "mild" | "fast";
const FILTERS: Array<[Filter, string]> = [
  ["veg", "Veg"],
  ["jain", "Jain"],
  ["under300", "Under ₹300"],
  ["mild", "Mild"],
  ["fast", "Fast"],
];
const FAST_MAX_MIN = 35;

function dishPasses(d: MenuDish, f: Set<Filter>): boolean {
  if (d.hiddenFor || !d.available) return false;
  if (f.has("veg") && d.diet !== "veg") return false;
  if (f.has("jain") && !d.jain) return false;
  if (f.has("under300") && d.pricePaise > 30000) return false;
  if (f.has("mild") && d.spiceLevel > 1) return false;
  return true;
}
const dishFilters = (f: Set<Filter>) => [...f].some((x) => x !== "fast");

function words(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter((w) => w.length > 1)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}
function matches(q: string[], ...hay: string[]): boolean {
  if (!q.length) return true;
  const h = words(hay.join(" "));
  return q.every((w) => h.some((x) => x.startsWith(w)));
}

const COURSE_ORDER: Course[] = ["starter", "main", "combo", "rice", "bread", "side", "dessert", "drink"];
const COURSE_LABEL: Record<Course, string> = {
  starter: "Starters",
  main: "Mains",
  combo: "Combos and meals",
  rice: "Rice and biryani",
  bread: "Breads",
  side: "Sides",
  dessert: "Desserts",
  drink: "Drinks",
};
const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
/** "0 km" reads as a bug: anything under a kilometre says so. */
export const km = (d: number) => (d < 1 ? "Under 1 km" : `${d} km`);

/**
 * Cuisine row (review r3 fix 5): one chip per tile family, so no two chips look the same
 * ("Mughlai" and "Biryani" were identical). A family matches any of its cuisines.
 */
const FAMILY_LABEL: Record<Exclude<Family, "neutral">, string> = {
  biryani: "Biryani and Mughlai",
  south: "South Indian",
  tandoor: "North Indian",
  wok: "Chinese and Asian",
  italian: "Pizza and pasta",
  healthy: "Bowls and salads",
  thali: "Thali",
  chaat: "Street food",
  cafe: "Breakfast and cafe",
  sweet: "Desserts",
};
type CuisineGroup = { family: Exclude<Family, "neutral">; label: string; cuisines: string[] };
function cuisineGroups(cuisines: string[]): CuisineGroup[] {
  const out: CuisineGroup[] = [];
  for (const c of cuisines) {
    const f = familyFor(c);
    if (f === "neutral") continue;
    const g = out.find((x) => x.family === f);
    if (g) g.cuisines.push(c);
    else out.push({ family: f, label: FAMILY_LABEL[f], cuisines: [c] });
  }
  return out;
}

/**
 * The restaurant's own dish for its tile (Jony's art draws the dish, not just the cuisine). Only from
 * dishes this customer can eat: a veg customer never sees chicken art on a biryani place.
 */
// ---------- The panel ----------

/** Round 19: `dishId` opens that dish's detail sheet on its menu (an answer's "See it"). */
/** Round 20: `fit` (a restaurant card's fitting dishes) puts those dishes first on its menu, under "Fits what you asked". */
export type ExploreView = { tab: "browse"; restaurantId?: string; dishId?: string; fit?: string[] } | { tab: "orders" };

/** Per customer: switching profile never shows someone else's filtered menus. */
let cached: { customerId: string; data: CatalogueResponse } | null = null;

/** The catalogue for this customer, from cache when we have it (dish details on option cards). */
export async function loadCatalogue(customerId: string): Promise<CatalogueResponse> {
  if (cached?.customerId === customerId) return cached.data;
  const r = await shopApi.catalogue(customerId);
  cached = { customerId, data: r };
  return r;
}

export function Explore({
  customerId,
  avoid,
  view,
  cart,
  busy,
  error,
  onView,
  onCart,
  onViewBill,
  onReorder,
  onClose,
  credits,
  onReport,
}: {
  customerId: string;
  /** Round 22: dish ids this customer turned down. Never shown here: not in Browse, search, a menu or "Fits what you asked". */
  avoid?: ReadonlySet<string>;
  view: ExploreView;
  cart: Cart | null;
  busy: boolean;
  error: string;
  onView: (v: ExploreView) => void;
  onCart: (c: Cart | null) => void;
  onViewBill: () => void;
  onReorder: (o: PastOrder) => void;
  onClose: () => void;
  /** orderId -> credit already given ("Reported · ₹X credited"). */
  credits: Record<string, number>;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
}) {
  const [data0, setData] = useState<CatalogueResponse | null>(cached?.customerId === customerId ? cached.data : null);
  const avoidKey = avoid?.size ? [...avoid].sort().join("|") : "";
  const data = useMemo(() => withoutAvoided(data0, avoid), [data0, avoidKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [orders, setOrders] = useState<PastOrder[] | null>(null);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState<CuisineGroup | null>(null);
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [ask, setAsk] = useState<null | { r: CatalogueRestaurant; d: MenuDish }>(null);
  const [detail, setDetail] = useState<null | { r: CatalogueRestaurant; d: MenuDish }>(null);
  const openDish = (r: CatalogueRestaurant, d: MenuDish) => {
    setDetail({ r, d });
    track({ type: "tap", name: "dish_details", detail: `${d.name} (${r.name})` });
  };
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Load (instant from cache on re-open, refreshed quietly).
  useEffect(() => {
    let live = true;
    setLoadError(false);
    shopApi.catalogue(customerId).then(
      (r) => {
        cached = { customerId, data: r };
        if (live) setData(r);
      },
      () => live && cached?.customerId !== customerId && setLoadError(true),
    );
    return () => {
      live = false;
    };
  }, [customerId, reload]);
  useEffect(() => {
    if (view.tab !== "orders") return;
    shopApi.orders(customerId).then(
      (r) => setOrders(r.orders),
      () => setOrders([]),
    );
  }, [customerId, view.tab]);

  // Focus in, Escape closes (or goes back from a menu).
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  const backRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".scrim")) backRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const restaurant = view.tab === "browse" && view.restaurantId ? data?.restaurants.find((r) => r.id === view.restaurantId) : undefined;
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [view.tab, restaurant?.id]);
  // Round 19: "See it" on a named-dish answer opens that dish's sheet, once, when the menu has loaded.
  const wantDish = view.tab === "browse" ? view.dishId : undefined;
  const shownDish = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!restaurant || !wantDish || shownDish.current === wantDish) return;
    const d = restaurant.dishes.find((x) => x.id === wantDish);
    if (!d) return;
    shownDish.current = wantDish;
    openDish(restaurant, d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurant, wantDish]);

  // Round 20: a menu opened from the conversation (a restaurant card, "See it") goes back to the conversation.
  const fromChat = view.tab === "browse" && !!view.restaurantId && (!!view.fit || !!view.dishId);
  const back = () => {
    if (restaurant && !fromChat) {
      onView({ tab: "browse" });
      track({ type: "tap", name: "menu_back" });
    } else onClose();
  };
  backRef.current = back;

  function toggle(f: Filter) {
    setFilters((prev) => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      return next;
    });
    track({ type: "tap", name: "filter", detail: `${f}:${filters.has(f) ? "off" : "on"}` });
  }

  function setQty(r: CatalogueRestaurant, d: MenuDish, qty: number) {
    if (cart && cart.restaurantId !== r.id && qty > 0) {
      setDetail(null);
      setAsk({ r, d });
      track({ type: "tap", name: "cart_switch_asked", detail: `${cart.restaurantName} -> ${r.name}` });
      return;
    }
    const before = cart?.items.find((i) => i.dishId === d.id)?.qty ?? 0;
    track({ type: "tap", name: before === 0 ? "add_to_cart" : qty === 0 ? "cart_remove" : "cart_qty", detail: `${d.name} x${qty} (${r.name})` });
    onCart(withQty(cart, r, d, qty));
  }

  const q = useMemo(() => words(query.trim()), [query]);
  const searching = q.length > 0 || dishFilters(filters) || !!cuisine || filters.has("fast");

  const restaurants = useMemo(() => {
    if (!data) return [];
    return data.restaurants.filter((r) => {
      if (cuisine && !r.cuisines.some((c) => cuisine.cuisines.includes(c))) return false;
      if (filters.has("fast") && r.eta.maxMinutes > FAST_MAX_MIN) return false;
      const ds = r.dishes.filter((d) => dishPasses(d, filters));
      if (!ds.length) return false;
      if (!q.length) return true;
      return matches(q, r.name, r.area, r.cuisines.join(" ")) || ds.some((d) => matches(q, d.name, d.tags.join(" "), d.description));
    });
  }, [data, cuisine, filters, q]);

  const dishHits = useMemo(() => {
    if (!data || !q.length) return [];
    const out: Array<{ r: CatalogueRestaurant; d: MenuDish }> = [];
    for (const r of restaurants) for (const d of r.dishes) if (dishPasses(d, filters) && matches(q, d.name, d.tags.join(" "), d.description, r.cuisines.join(" "))) out.push({ r, d });
    return out.slice(0, 12);
  }, [data, restaurants, filters, q]);

  const filterChips = FILTERS.filter(([f]) => !(restaurant && f === "fast")).map(([f, label]) => (
    <button key={f} type="button" className="pick pick--sm" aria-pressed={filters.has(f)} onClick={() => toggle(f)}>
      {label}
    </button>
  ));
  const profileChips = data && <ProfileChips profile={data.profile} />;
  const vegOnly = !!data && (data.profile.diet === "veg" || !!data.profile.jain || !!data.profile.vegan);
  const qtyOf = (d: MenuDish) => cart?.items.find((i) => i.dishId === d.id)?.qty ?? 0;
  const title = restaurant ? restaurant.name : view.tab === "orders" ? "Your orders" : "Browse";
  const showCart = !!cart && view.tab === "browse";

  return (
    <div className="explore" data-cart={showCart || undefined} role="dialog" aria-label={title} ref={panelRef} tabIndex={-1}>
      <div className="explore__scroll" ref={bodyRef}>
        <header className="explore__head">
          {(restaurant || view.tab === "orders" || showCart) && (
            <button type="button" className="btn btn--sm btn--glass explore__back" onClick={back} aria-label={!restaurant ? "Close" : fromChat ? "Back to the conversation" : "Back to restaurants"}>
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {restaurant && !fromChat ? "Browse" : "Back"}
            </button>
          )}
          <h2 className="t-display explore__title">{title}</h2>
        </header>
        {view.tab === "orders" ? (
          <OrdersList orders={orders} busy={busy} onReorder={onReorder} onOpenMenu={(id) => onView({ tab: "browse", restaurantId: id })} credits={credits} onReport={onReport} />
        ) : !data ? (
          loadError ? (
            <div className="empty" role="alert">
              <p className="t-caption ink3">Couldn&apos;t load menus.</p>
              <button type="button" className="btn btn--sm btn--glass" onClick={() => (setReload((n) => n + 1), track({ type: "tap", name: "explore_retry" }))}>
                Retry
              </button>
            </div>
          ) : (
            <div className="grid" aria-busy="true" aria-label="Loading menus">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className="sk sk--tile" />
              ))}
            </div>
          )
        ) : (
          <>
            {!restaurant && (
              <label className="search">
                <span className="sr-only">Search dishes and restaurants</span>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" fill="none" />
                  <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  placeholder="Dishes, places, a craving"
                  value={query}
                  enterKeyHint="search"
                  onChange={(e) => setQuery(e.target.value)}
                  onBlur={() => query.trim() && track({ type: "tap", name: "search", detail: query.trim() })}
                />
              </label>
            )}
            {restaurant ? (
              <Menu r={restaurant} fit={view.tab === "browse" ? view.fit : undefined} filters={filters} qtyOf={qtyOf} onQty={(d, n) => setQty(restaurant, d, n)} onOpen={(d) => openDish(restaurant, d)} filterChips={filterChips} profileChips={profileChips} vegOnly={vegOnly} />
            ) : (
              <>
                <div className="chiprow" role="group" aria-label="Filters">
                  {profileChips}
                  {filterChips}
                </div>
                {!searching && (
                  <section aria-label="Cuisines">
                    <div className="grid">
                      {cuisineGroups(data.cuisines).map((g) => (
                        <button
                          key={g.family}
                          type="button"
                          className="ctile"
                          onClick={() => {
                            setCuisine(g);
                            track({ type: "tap", name: "cuisine", detail: g.label });
                          }}
                        >
                          <DishTile name={g.label} family={g.family} veg={vegOnly} />
                          <b>{g.label}</b>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                {cuisine && (
                  <div className="chiprow">
                    <button type="button" className="pick pick--sm" aria-pressed="true" onClick={() => setCuisine(null)} aria-label={`${cuisine.label}: tap to clear`}>
                      {cuisine.label} ×
                    </button>
                  </div>
                )}

                {dishHits.length > 0 && (
                  <section aria-label="Dishes">
                    <h3 className="t-headline section__h">Dishes</h3>
                    <ul className="dlist">
                      {dishHits.map(({ r, d }) => (
                        <DishRow
                          key={d.id}
                          d={d}
                          restaurantName={`${r.name} · ${!r.inRange ? "too far to deliver" : !r.openNow ? "closed now" : etaRange(r.eta)}`}
                          qty={qtyOf(d)}
                          onQty={(n) => setQty(r, d, n)}
                          onOpen={() => openDish(r, d)}
                          disabled={!r.openNow || !r.inRange}
                        />
                      ))}
                    </ul>
                  </section>
                )}

                <section aria-label="Restaurants">
                  <h3 className="t-headline section__h">
                    {searching ? `${restaurants.length} ${restaurants.length === 1 ? "restaurant" : "restaurants"}` : "Closest to you"}
                  </h3>
                  {restaurants.length === 0 && <p className="t-caption ink3 empty">Nothing matches. Try fewer filters.</p>}
                  <ul className="places">
                    {restaurants.map((r) => {
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            className="place"
                            onClick={() => {
                              onView({ tab: "browse", restaurantId: r.id });
                              track({ type: "tap", name: "menu_open", detail: `${r.name} (explore)` });
                            }}
                          >
                            <span className="place__art place__art--store" aria-hidden="true">
                              <StoreMark size={26} />
                            </span>
                            <span className="place__body">
                              <span className="t-label">{r.name}</span>
                              <span className="t-caption ink3 num">
                                {r.cuisines.map(cap).join(", ")} · {etaRange(r.eta)}
                                {r.fromPaise > 0 && ` · from ${rupees(r.fromPaise)}`}
                              </span>
                              <span className="t-caption ink3">
                                {r.area} · {km(r.distanceKm)}
                              </span>
                              {(!r.openNow || !r.inRange) && <span className="t-caption place__closed">{!r.inRange ? "Too far to deliver" : "Closed now"}</span>}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </>
            )}
          </>
        )}
        {error && (
          <p className="note note--warn" role="alert">
            {error}
          </p>
        )}
      </div>

      {showCart && cart && <CartActionBar cart={cart} busy={busy} onView={onViewBill} />}

      {detail && (
        <DishSheet
          dish={detail.d}
          restaurantName={detail.r.name}
          cuisineHint={detail.r.cuisines[0]}
          qty={qtyOf(detail.d)}
          disabled={!detail.r.openNow || !detail.r.inRange}
          note={!detail.r.inRange ? "Too far to deliver to you." : !detail.r.openNow ? "Closed right now." : undefined}
          onQty={(n) => setQty(detail.r, detail.d, n)}
          onClose={() => setDetail(null)}
        />
      )}

      {ask && (
        <Sheet
          title="Start a new cart?"
          onClose={() => setAsk(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn--solid"
                onClick={() => {
                  track({ type: "tap", name: "cart_cleared_for_switch", detail: ask.r.name });
                  onCart(withQty(null, ask.r, ask.d, 1));
                  setAsk(null);
                }}
              >
                Clear and add {ask.d.name}
              </button>
              <button type="button" className="btn--text" onClick={() => (setAsk(null), track({ type: "tap", name: "cart_switch_kept" }))}>
                Keep my cart
              </button>
            </>
          }
        >
          <p className="t-body ink2">
            Your cart has {cartCount(cart)} {cartCount(cart) === 1 ? "item" : "items"} from {cart?.restaurantName}. One order is one restaurant, so adding {ask.d.name} clears it.
          </p>
        </Sheet>
      )}
    </div>
  );
}

/** Your rules ride along as chips (filled, not outlined); allergies locked. */
function ProfileChips({ profile }: { profile: CatalogueResponse["profile"] }) {
  const diet = profile.jain ? "Jain only" : profile.vegan ? "Vegan only" : profile.diet === "veg" ? "Veg only" : profile.diet === "egg" ? "Veg and egg only" : "";
  return (
    <>
      {diet && (
        <span className="chip" title="From your profile">
          {profile.diet !== "non_veg" && <span className="mark" data-diet="veg" aria-hidden="true" />}
          {diet}
        </span>
      )}
      {profile.allergens.length > 0 && (
        <span className="chip chip--allergy" title="From your profile, always filtered">
          <Lock />
          No {allergenWords(profile.allergens)}
        </span>
      )}
    </>
  );
}

function Menu({
  r,
  fit,
  filters,
  qtyOf,
  onQty,
  onOpen,
  filterChips,
  profileChips,
  vegOnly,
}: {
  r: CatalogueRestaurant;
  fit?: string[];
  filters: Set<Filter>;
  qtyOf: (d: MenuDish) => number;
  onQty: (d: MenuDish, n: number) => void;
  onOpen: (d: MenuDish) => void;
  filterChips: ReactNode;
  profileChips: ReactNode;
  vegOnly: boolean;
}) {
  const closed = !r.openNow || !r.inRange;
  const dietHidden = r.dishes.filter((d) => d.hiddenFor && !d.hiddenFor.startsWith("Contains")).length;
  const sections = COURSE_ORDER.map((c) => ({
    course: c,
    shown: r.dishes.filter((d) => d.course === c && dishPasses(d, filters)),
    allergic: r.dishes.filter((d) => d.course === c && d.hiddenFor?.startsWith("Contains")),
  })).filter((s) => s.shown.length || s.allergic.length);
  const fits = (fit ?? []).map((id) => r.dishes.find((d) => d.id === id && !d.hiddenFor)).filter((d): d is MenuDish => !!d);
  return (
    <div className="menu">
      <div className="menu__store" aria-hidden="true">
        <StoreMark size={28} />
      </div>
      <p className="t-label ink2 num">
        {r.cuisines.map(cap).join(", ")} · {etaRange(r.eta)}
        {r.rating !== undefined && <> · ★ {r.rating.toFixed(1)}</>}
      </p>
      <p className="t-caption ink3">
        {r.area} · {km(r.distanceKm)}
      </p>
      {closed && <p className="note note--warn">{!r.inRange ? "Too far to deliver to you." : "Closed right now."} You can look, not order.</p>}
      <div className="menu__bar">
        <div className="chiprow chiprow--scroll" role="group" aria-label="Filters and menu sections">
          {profileChips}
          {filterChips}
          {sections.map((s) => (
            <a key={s.course} href={`#c-${r.id}-${s.course}`} className="pick pick--sm pick--link">
              {COURSE_LABEL[s.course]}
            </a>
          ))}
        </div>
      </div>
      {fits.length > 0 && (
        <section className="menu__section menu__section--fit" aria-label="Fits what you asked">
          <h3 className="t-headline section__h">Fits what you asked</h3>
          <ul className="dlist">
            {fits.map((d) => (
              <DishRow key={d.id} d={d} qty={qtyOf(d)} onQty={(n) => onQty(d, n)} onOpen={() => onOpen(d)} disabled={closed} />
            ))}
          </ul>
        </section>
      )}
      {sections.map((s) => (
        <section key={s.course} id={`c-${r.id}-${s.course}`} className="menu__section" aria-label={COURSE_LABEL[s.course]}>
          <h3 className="t-headline section__h">{COURSE_LABEL[s.course]}</h3>
          <ul className="dlist">
            {s.shown.map((d) => (
              <DishRow key={d.id} d={d} qty={qtyOf(d)} onQty={(n) => onQty(d, n)} onOpen={() => onOpen(d)} disabled={closed} />
            ))}
          </ul>
          {s.allergic.length > 0 && <HiddenNote dishes={s.allergic} onOpen={onOpen} />}
        </section>
      ))}
      {sections.length === 0 && <p className="t-caption ink3 empty">Nothing here matches these filters.</p>}
      {dietHidden > 0 && (
        <p className="t-caption ink3 empty">
          {dietHidden} {dietHidden === 1 ? "dish isn't" : "dishes aren't"} shown because of your diet.
        </p>
      )}
    </div>
  );
}

/** "1 hidden: contains peanuts". Tap to see which dishes (review r3 fix 7). */
function HiddenNote({ dishes, onOpen }: { dishes: MenuDish[]; onOpen: (d: MenuDish) => void }) {
  const [open, setOpen] = useState(false);
  const why = [...new Set(dishes.map((d) => (d.hiddenFor ?? "").replace(/, hidden for you$/, "").toLowerCase()))].join("; ");
  return (
    <div className="hidden-note">
      <button type="button" className="chip chip--allergy chip--btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Lock />
        {dishes.length} hidden: {why}
      </button>
      {open && (
        <p className="t-caption ink3 hidden-note__names">
          {dishes.map((d, i) => (
            <span key={d.id}>
              {i > 0 && ", "}
              <button type="button" className="btn--text btn--inline" onClick={() => onOpen(d)} aria-haspopup="dialog">
                {d.name}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function DishRow({ d, qty, onQty, onOpen, disabled, restaurantName }: { d: MenuDish; qty: number; onQty: (n: number) => void; onOpen: () => void; disabled?: boolean; restaurantName?: string }) {
  return (
    <li className="drow">
      <button type="button" className="drow__main" onClick={onOpen} aria-haspopup="dialog">
        <span className="drow__title">
          <DietMark diet={d.diet} />
          <span className="t-label">{d.name}</span>
          {d.jain && <span className="chip chip--tiny">Jain</span>}
        </span>
        {restaurantName && <span className="t-caption ink3">{restaurantName}</span>}
        <span className="t-caption ink2 drow__desc">{d.description}</span>
        <span className="drow__marks">
          {d.spiceLevel > 0 && <Spice level={d.spiceLevel} />}
          {d.allergens.length > 0 && <span className="t-caption ink3">Contains {allergenWords(d.allergens)}</span>}
        </span>
      </button>
      <div className="drow__side">
        <span className="drow__price num">{rupees(d.pricePaise)}</span>
        {qty > 0 ? (
          <Stepper qty={qty} name={d.name} onChange={onQty} disabled={disabled} />
        ) : (
          <button type="button" className="btn btn--sm btn--glass drow__add" disabled={disabled} onClick={() => onQty(1)} aria-label={`Add ${d.name}, ${rupees(d.pricePaise)}`}>
            Add
          </button>
        )}
      </div>
    </li>
  );
}

function OrdersList({
  orders,
  busy,
  onReorder,
  onOpenMenu,
  credits,
  onReport,
}: {
  orders: PastOrder[] | null;
  busy: boolean;
  onReorder: (o: PastOrder) => void;
  onOpenMenu: (restaurantId: string) => void;
  credits: Record<string, number>;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
}) {
  if (!orders) return <p className="t-caption ink3 empty">Loading your orders…</p>;
  if (!orders.length) return <p className="t-caption ink3 empty">No orders yet. Your delivered orders show up here.</p>;
  return (
    <ul className="olist">
      {orders.map((o) => (
        <li key={o.orderId} className="ocard">
          <div className="ocard__head">
            <span className="ocard__art" aria-hidden="true">
              <DishTile name={o.lines[0]?.name ?? o.restaurantName} family={familyFor(o.lines.map((l) => l.name).join(" "), o.restaurantName)} size="small" />
            </span>
            <span className="ocard__who">
              <span className="t-label">{o.restaurantName}</span>
              <span className="t-caption ink3 num">
                {new Date(o.placedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {rupees(o.grandTotalPaise)} total
              </span>
            </span>
          </div>
          <p className="t-caption ink2">{mergeLines(o.lines).map((l) => `${l.qty} × ${l.name}`).join(", ")}</p>
          <div className="ocard__actions">
            {o.canReorder ? (
              <button type="button" className="btn btn--sm btn--solid" disabled={busy} onClick={() => onReorder(o)}>
                Reorder
              </button>
            ) : (
              <>
                <span className="t-caption ink3">Something here isn&apos;t available now.</span>
                <button type="button" className="btn btn--sm btn--glass" onClick={() => onOpenMenu(o.restaurantId)}>
                  Open menu
                </button>
              </>
            )}
            <ReportIssue orderId={o.orderId} creditedPaise={credits[o.orderId]} onReport={onReport} />
          </div>
        </li>
      ))}
    </ul>
  );
}
