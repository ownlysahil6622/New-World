"use client";
// Explore: browse by cuisine and restaurant, open a menu, add to a cart, see "Your orders".
// The tap path next to talking (round 3). Same cards, marks and bill rules as the chat.
// Data: one catalogue call (lib/shop.ts); search and filters run on the phone, so they're instant.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Course } from "@newworld/orders/types";
import { shopApi, type CatalogueRestaurant, type MenuDish, type PastOrder } from "../../lib/api";
import type { CatalogueResponse } from "../../lib/shop";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import { track } from "../../lib/track";
import { DietMark, Spice, Stepper } from "./parts";
import { DishTile, familyFor } from "./tiles";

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

export function CartBar({ cart, busy, onView }: { cart: Cart; busy?: boolean; onView: () => void }) {
  const n = cartCount(cart);
  return (
    <div className="cartbar">
      <button type="button" className="cartbar__btn" disabled={busy} onClick={onView} aria-label={`${n} ${n === 1 ? "item" : "items"} from ${cart.restaurantName}, ${rupees(cartItemTotal(cart))} before fees. View bill.`}>
        <span className="num">
          {n} {n === 1 ? "item" : "items"} · {rupees(cartItemTotal(cart))}
        </span>
        <span className="cartbar__cta">{busy ? "Getting the bill…" : "View bill"}</span>
      </button>
      <p className="cartbar__note">{cart.restaurantName} · fees and taxes on the next screen</p>
    </div>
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

// ---------- The panel ----------

export type ExploreView = { tab: "browse"; restaurantId?: string } | { tab: "orders" };

/** Per customer: switching profile never shows someone else's filtered menus. */
let cached: { customerId: string; data: CatalogueResponse } | null = null;

export function Explore({
  customerId,
  view,
  cart,
  busy,
  error,
  onView,
  onCart,
  onViewBill,
  onReorder,
  onClose,
}: {
  customerId: string;
  view: ExploreView;
  cart: Cart | null;
  busy: boolean;
  error: string;
  onView: (v: ExploreView) => void;
  onCart: (c: Cart | null) => void;
  onViewBill: () => void;
  onReorder: (o: PastOrder) => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<CatalogueResponse | null>(cached?.customerId === customerId ? cached.data : null);
  const [loadError, setLoadError] = useState(false);
  const [orders, setOrders] = useState<PastOrder[] | null>(null);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [ask, setAsk] = useState<null | { r: CatalogueRestaurant; d: MenuDish }>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Load (instant from cache on re-open, refreshed quietly).
  useEffect(() => {
    let live = true;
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
  }, [customerId]);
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
    panelRef.current?.focus();
    return () => prev?.focus?.();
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

  const back = () => {
    if (restaurant) {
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
      if (cuisine && !r.cuisines.includes(cuisine)) return false;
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

  const controls = data && (
    <>
      <div className="filters" role="group" aria-label="Filters">
        {FILTERS.filter(([f]) => !(restaurant && f === "fast")).map(([f, label]) => (
          <button key={f} type="button" className="fchip" aria-pressed={filters.has(f)} onClick={() => toggle(f)}>
            {label}
          </button>
        ))}
      </div>
      <ProfileLine profile={data.profile} />
    </>
  );
  const qtyOf = (d: MenuDish) => cart?.items.find((i) => i.dishId === d.id)?.qty ?? 0;
  const title = restaurant ? restaurant.name : view.tab === "orders" ? "Your orders" : "Explore";

  return (
    <div className="explore" role="dialog" aria-modal="true" aria-label={title} ref={panelRef} tabIndex={-1}>
      <header className="explore__bar">
        <button type="button" className="explore__back" onClick={back} aria-label={restaurant ? "Back to restaurants" : "Close and go back to talking"}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            {restaurant ? (
              <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
            )}
          </svg>
        </button>
        <h2 className="explore__title">{title}</h2>
        <span className="explore__spacer" />
      </header>

      {!restaurant && (
        <div className="tabs" role="tablist" aria-label="Explore or your orders">
          <button type="button" role="tab" aria-selected={view.tab === "browse"} onClick={() => (onView({ tab: "browse" }), track({ type: "tap", name: "tab_restaurants" }))}>
            Restaurants
          </button>
          <button type="button" role="tab" aria-selected={view.tab === "orders"} onClick={() => (onView({ tab: "orders" }), track({ type: "tap", name: "tab_orders" }))}>
            Your orders
          </button>
        </div>
      )}

      <div className="explore__body" ref={bodyRef}>
        {view.tab === "orders" ? (
          <OrdersList orders={orders} busy={busy} onReorder={onReorder} onOpenMenu={(id) => onView({ tab: "browse", restaurantId: id })} />
        ) : !data ? (
          <p className="caption explore__empty">{loadError ? "Couldn't load the menus. Check the connection and open Explore again." : "Loading menus…"}</p>
        ) : (
          <>
            {!restaurant && (
              <label className="search">
                <span className="sr-only">Search dishes and restaurants</span>
                <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="2" fill="none" />
                  <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  placeholder="Search dosa, biryani, paneer…"
                  value={query}
                  enterKeyHint="search"
                  onChange={(e) => setQuery(e.target.value)}
                  onBlur={() => query.trim() && track({ type: "tap", name: "search", detail: query.trim() })}
                />
              </label>
            )}
            {restaurant ? (
              <Menu r={restaurant} filters={filters} qtyOf={qtyOf} onQty={(d, n) => setQty(restaurant, d, n)} controls={controls} />
            ) : (
              <>
                {controls}
                <section aria-label="Cuisines">
                  <div className="cuisines">
                    {data.cuisines.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="cuisine"
                        aria-pressed={cuisine === c}
                        onClick={() => {
                          setCuisine(cuisine === c ? null : c);
                          track({ type: "tap", name: "cuisine", detail: c });
                        }}
                      >
                        <DishTile name={c} family={familyFor(c)} size="small" />
                        <span>{cap(c)}</span>
                      </button>
                    ))}
                  </div>
                </section>

                {dishHits.length > 0 && (
                  <section aria-label="Dishes">
                    <h3 className="explore__h">Dishes</h3>
                    <ul className="rmenu__list">
                      {dishHits.map(({ r, d }) => (
                        <DishRow
                          key={d.id}
                          d={d}
                          restaurantName={`${r.name} · ${!r.inRange ? "too far to deliver" : !r.openNow ? "closed now" : etaRange(r.eta)}`}
                          qty={qtyOf(d)}
                          onQty={(n) => setQty(r, d, n)}
                          disabled={!r.openNow || !r.inRange}
                        />
                      ))}
                    </ul>
                  </section>
                )}

                <section aria-label="Restaurants">
                  <h3 className="explore__h">
                    {searching ? `${restaurants.length} ${restaurants.length === 1 ? "restaurant" : "restaurants"}` : "Near you"}
                  </h3>
                  {restaurants.length === 0 && <p className="caption explore__empty">Nothing matches. Try fewer filters.</p>}
                  <ul className="rlist">
                    {restaurants.map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className="rcard"
                          onClick={() => {
                            onView({ tab: "browse", restaurantId: r.id });
                            track({ type: "tap", name: "menu_open", detail: `${r.name} (explore)` });
                          }}
                        >
                          <DishTile name={r.cuisines[0] ?? r.name} family={familyFor(r.cuisines)} size="small" />
                          <span className="rcard__body">
                            <span className="rcard__name">{r.name}</span>
                            <span className="rcard__meta">
                              {r.area} · {r.distanceKm} km · {etaRange(r.eta)}
                            </span>
                            <span className="rcard__meta">
                              {r.cuisines.map(cap).join(", ")}
                              {r.fromPaise > 0 && ` · from ${rupees(r.fromPaise)}`}
                            </span>
                            {(!r.openNow || !r.inRange) && <span className="rcard__closed">{!r.inRange ? "Too far to deliver" : "Closed now"}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}
        {error && (
          <p className="over explore__error" role="alert">
            {error}
          </p>
        )}
      </div>

      {cart && view.tab === "browse" && <CartBar cart={cart} busy={busy} onView={onViewBill} />}

      {ask && (
        <div className="scrim scrim--inner" onClick={(e) => e.target === e.currentTarget && setAsk(null)}>
          <div className="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-q">
            <p id="ask-q" className="ask__q">
              Start a new cart?
            </p>
            <p className="caption">
              Your cart has {cartCount(cart)} {cartCount(cart) === 1 ? "item" : "items"} from {cart?.restaurantName}. One order is one restaurant, so adding {ask.d.name} clears it.
            </p>
            <button
              type="button"
              className="btn"
              autoFocus
              onClick={() => {
                track({ type: "tap", name: "cart_cleared_for_switch", detail: ask.r.name });
                onCart(withQty(null, ask.r, ask.d, 1));
                setAsk(null);
              }}
            >
              Clear and add {ask.d.name}
            </button>
            <button type="button" className="link" onClick={() => (setAsk(null), track({ type: "tap", name: "cart_switch_kept" }))}>
              Keep my cart
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileLine({ profile }: { profile: CatalogueResponse["profile"] }) {
  const bits: string[] = [];
  if (profile.jain) bits.push("Jain only");
  else if (profile.vegan) bits.push("Vegan only");
  else if (profile.diet === "veg") bits.push("Vegetarian only");
  else if (profile.diet === "egg") bits.push("Veg and egg only");
  if (profile.allergens.length) bits.push(`no ${allergenWords(profile.allergens)}`);
  if (!bits.length) return null;
  return <p className="allergy explore__allergy">{bits.join(", ")}: from your profile, always applied.</p>;
}

function Menu({
  r,
  filters,
  qtyOf,
  onQty,
  controls,
}: {
  r: CatalogueRestaurant;
  filters: Set<Filter>;
  qtyOf: (d: MenuDish) => number;
  onQty: (d: MenuDish, n: number) => void;
  controls: ReactNode;
}) {
  const closed = !r.openNow || !r.inRange;
  const dietHidden = r.dishes.filter((d) => d.hiddenFor && !d.hiddenFor.startsWith("Contains")).length;
  const sections = COURSE_ORDER.map((c) => ({
    course: c,
    shown: r.dishes.filter((d) => d.course === c && dishPasses(d, filters)),
    allergic: r.dishes.filter((d) => d.course === c && d.hiddenFor?.startsWith("Contains")),
  })).filter((s) => s.shown.length || s.allergic.length);
  return (
    <div className="rmenu">
      <div className="rmenu__head">
        <p className="rcard__meta">
          {r.area} · {r.distanceKm} km · {etaRange(r.eta)}
        </p>
        <p className="rcard__meta">{r.cuisines.map(cap).join(", ")}</p>
        <p className="desc">{r.blurb}</p>
        {closed && <p className="over">{!r.inRange ? "Too far to deliver to you." : "Closed right now."} You can look, not order.</p>}
      </div>
      {controls}
      <nav className="rmenu__jump" aria-label="Menu sections">
        {sections.map((s) => (
          <a key={s.course} href={`#c-${r.id}-${s.course}`} className="fchip">
            {COURSE_LABEL[s.course]}
          </a>
        ))}
      </nav>
      {sections.map((s) => (
        <section key={s.course} id={`c-${r.id}-${s.course}`} aria-label={COURSE_LABEL[s.course]}>
          <h3 className="explore__h">{COURSE_LABEL[s.course]}</h3>
          <ul className="rmenu__list">
            {s.shown.map((d) => (
              <DishRow key={d.id} d={d} qty={qtyOf(d)} onQty={(n) => onQty(d, n)} disabled={closed} />
            ))}
            {s.allergic.map((d) => (
              <li key={d.id} className="mdish mdish--hidden">
                <span className="mdish__name">{d.name}</span>
                <span className="caption">{d.hiddenFor}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {sections.length === 0 && <p className="caption explore__empty">Nothing here matches these filters.</p>}
      {dietHidden > 0 && (
        <p className="caption explore__empty">
          {dietHidden} {dietHidden === 1 ? "dish isn't" : "dishes aren't"} shown because of your diet.
        </p>
      )}
    </div>
  );
}

function DishRow({ d, qty, onQty, disabled, restaurantName }: { d: MenuDish; qty: number; onQty: (n: number) => void; disabled?: boolean; restaurantName?: string }) {
  return (
    <li className="mdish">
      <div className="mdish__main">
        <p className="mdish__title">
          <DietMark diet={d.diet} />
          <span className="mdish__name">{d.name}</span>
          {d.jain && <span className="jain">Jain</span>}
        </p>
        {restaurantName && <p className="rcard__meta">{restaurantName}</p>}
        <p className="desc">{d.description}</p>
        <div className="mdish__marks">
          {d.spiceLevel > 0 && <Spice level={d.spiceLevel} />}
          {d.allergens.length > 0 && <span className="caption">Contains {allergenWords(d.allergens)}</span>}
        </div>
      </div>
      <div className="mdish__side">
        <span className="mdish__price num">{rupees(d.pricePaise)}</span>
        {qty > 0 ? (
          <Stepper qty={qty} name={d.name} onChange={onQty} disabled={disabled} />
        ) : (
          <button type="button" className="add" disabled={disabled} onClick={() => onQty(1)} aria-label={`Add ${d.name}, ${rupees(d.pricePaise)}`}>
            Add
          </button>
        )}
      </div>
    </li>
  );
}

function OrdersList({ orders, busy, onReorder, onOpenMenu }: { orders: PastOrder[] | null; busy: boolean; onReorder: (o: PastOrder) => void; onOpenMenu: (restaurantId: string) => void }) {
  if (!orders) return <p className="caption explore__empty">Loading your orders…</p>;
  if (!orders.length) return <p className="caption explore__empty">No orders yet. Your delivered orders show up here.</p>;
  return (
    <ul className="olist">
      {orders.map((o) => (
        <li key={o.orderId} className="ocard">
          <div className="ocard__head">
            <span className="rcard__name">{o.restaurantName}</span>
            <span className="caption num">{new Date(o.placedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
          </div>
          <p className="ocard__lines">{o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</p>
          <p className="caption num">{rupees(o.grandTotalPaise)} paid</p>
          {o.canReorder ? (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => onReorder(o)}>
              Reorder
            </button>
          ) : (
            <>
              <p className="caption">Something here isn't available now.</p>
              <button type="button" className="btn btn--ghost" onClick={() => onOpenMenu(o.restaurantId)}>
                Open menu
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
