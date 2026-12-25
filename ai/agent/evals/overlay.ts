// Per-case setup for the round 8 evals. Owner: Liang.
// Wraps any OrdersService (the fake or Werner's real one) so a case can set the order history,
// taste notes, sold-out dishes and closed kitchens without touching the service itself. The agent
// and the grader both see the wrapped service, so they agree on the facts.
import type { Allergen, CartLine, Customer, Dish, DishHit, NotForMeReason, OrderHistoryEntry, OrdersService, Restaurant, TasteNote, TasteProfile, Usual } from "@newworld/orders/types";

export interface Setup {
  /** Replaces the customer's order history (newest first is not required). */
  history?: Array<{ restaurantId: string; lines: CartLine[]; placedAt: string; grandTotalPaise?: number; creditPaise?: number }>;
  /** Taste notes, as if the customer answered the door moment. */
  notes?: Array<{ id?: string; kind: "loved" | "notForMe"; reason?: NotForMeReason; dishId: string; createdAt: string }>;
  /** Applied with updateTasteProfile after the reset (e.g. a new allergy). */
  profile?: Partial<TasteProfile>;
  /** Dish ids that are sold out. */
  unavailable?: string[];
  /** Restaurant ids that are closed all day. */
  closed?: string[];
  /**
   * Round 9: the case's customer is brand new, made by the one setup screen (no history). `allergens`
   * omitted = never asked (unconfirmed); [] = "Nothing, show me food". The runner creates it after the reset.
   */
  newCustomer?: { diet?: "veg" | "egg" | "non_veg"; jain?: boolean; vegan?: boolean; allergens?: Allergen[]; spiceLevel?: TasteProfile["spiceLevel"]; addressFrom?: string };
}

const CLOSED_HOURS = { open: "03:00", close: "03:01" };
const DIET_RANK = { veg: 0, egg: 1, non_veg: 2 } as const;

export function withSetup(base: OrdersService, current: () => { setup?: Setup; customerId: string } | undefined): OrdersService & Record<string, unknown> {
  const s = () => current()?.setup;
  const unavailable = (id: string) => !!s()?.unavailable?.includes(id);
  const closed = (id: string) => !!s()?.closed?.includes(id);
  const patchDish = (d: Dish | undefined): Dish | undefined => (d && unavailable(d.id) ? { ...d, available: false } : d);

  function history(cid: string, c: Customer): OrderHistoryEntry[] {
    const h = s()?.history;
    if (!h || current()?.customerId !== cid) return c.orderHistory;
    return h
      .map((x, i) => ({ orderId: `ord_case_${i}`, restaurantId: x.restaurantId, lines: x.lines, grandTotalPaise: x.grandTotalPaise ?? 0, placedAt: x.placedAt, ...(x.creditPaise ? { creditPaise: x.creditPaise } : {}) }))
      .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  }

  const wrapped: OrdersService & Record<string, unknown> = {
    ...(base as OrdersService & Record<string, unknown>),
    getCustomer(cid) {
      const c = base.getCustomer(cid);
      return c ? { ...c, orderHistory: history(cid, c) } : c;
    },
    getDish(id) {
      return patchDish(base.getDish(id));
    },
    getRestaurant(id) {
      const r = base.getRestaurant(id);
      if (!r) return r;
      const restaurant: Restaurant = closed(id) ? { ...r.restaurant, openHours: CLOSED_HOURS } : r.restaurant;
      return { restaurant, dishes: r.dishes.map((d) => patchDish(d)!) };
    },
    searchMenu(q) {
      return base.searchMenu(q).filter((h: DishHit) => !unavailable(h.dish.id) && !closed(h.restaurant.id));
    },
    // The real service's kitchen list (the agent reads it for words): a case's closed kitchens read closed.
    ...(typeof (base as { listRestaurants?: unknown }).listRestaurants === "function"
      ? {
          listRestaurants(cid: string) {
            const all = (base as unknown as { listRestaurants: (c: string) => Array<{ restaurant: Restaurant; openNow: boolean }> }).listRestaurants(cid);
            return all.map((k) => (closed(k.restaurant.id) ? { ...k, restaurant: { ...k.restaurant, openHours: CLOSED_HOURS }, openNow: false } : k));
          },
        }
      : {}),
    buildCart(cid, rid, lines) {
      if (closed(rid)) throw Object.assign(new Error("closed"), { code: "bad_request" });
      for (const l of lines) if (unavailable(l.dishId)) throw Object.assign(new Error("sold out"), { code: "dish_unavailable" });
      return base.buildCart(cid, rid, lines);
    },
    getUsuals(cid) {
      const c = wrapped.getCustomer(cid);
      if (!c) return base.getUsuals(cid);
      if (!s()?.history) return base.getUsuals(cid).filter((u) => u.lines.every((l) => !unavailable(l.dishId)));
      const groups = new Map<string, Usual>();
      for (const o of c.orderHistory) {
        const lines = [...o.lines].sort((a, b) => a.dishId.localeCompare(b.dishId));
        const k = o.restaurantId + "|" + lines.map((l) => `${l.dishId}x${l.qty}`).join(",");
        const g = groups.get(k);
        if (g) {
          g.timesOrdered++;
          if (o.placedAt > g.lastOrderedAt) g.lastOrderedAt = o.placedAt;
        } else {
          groups.set(k, {
            id: "usl_" + Buffer.from(k).toString("base64url").slice(0, 16),
            restaurantId: o.restaurantId,
            restaurantName: base.getRestaurant(o.restaurantId)?.restaurant.name ?? o.restaurantId,
            lines: lines.map((l) => ({ ...l, name: base.getDish(l.dishId)?.name ?? l.dishId })),
            timesOrdered: 1,
            lastOrderedAt: o.placedAt,
          });
        }
      }
      const p = c.tasteProfile;
      return [...groups.values()]
        .filter((u) => u.timesOrdered >= 2)
        .filter((u) => u.lines.every((l) => {
          const d = wrapped.getDish(l.dishId);
          return !!d && d.available && DIET_RANK[d.diet] <= DIET_RANK[p.diet] && !d.allergens.some((a) => p.allergens.includes(a));
        }))
        .sort((a, b) => b.timesOrdered - a.timesOrdered || b.lastOrderedAt.localeCompare(a.lastOrderedAt));
    },
    getTasteNotes(cid) {
      const mine = current()?.customerId === cid ? (s()?.notes ?? []) : [];
      const own: TasteNote[] = mine.map((n, i) => ({
        id: n.id ?? `tn_case_${i}`,
        kind: n.kind,
        ...(n.reason ? { reason: n.reason } : {}),
        dishId: n.dishId,
        restaurantId: base.getDish(n.dishId)?.restaurantId ?? "",
        createdAt: n.createdAt,
        source: { type: "door" as const, orderId: `ord_case_note_${i}` },
      }));
      let fromBase: TasteNote[] = [];
      try {
        fromBase = base.getTasteNotes(cid);
      } catch {
        /* a service without notes */
      }
      return [...own, ...fromBase].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    deleteTasteNote(cid, noteId) {
      const setup = s();
      const i = setup?.notes?.findIndex((n, j) => (n.id ?? `tn_case_${j}`) === noteId) ?? -1;
      if (setup?.notes && i >= 0) {
        // Keep the generated ids of the others stable.
        setup.notes = setup.notes.map((n, j) => ({ ...n, id: n.id ?? `tn_case_${j}` })).filter((_, j) => j !== i);
        return wrapped.getTasteNotes(cid);
      }
      return base.deleteTasteNote(cid, noteId);
    },
  };
  return wrapped;
}
