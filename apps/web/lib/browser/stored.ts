// Round 37 (decision 0033 #9): what the browser-only backend keeps in localStorage, and which saved blobs it accepts.
// Pure, no imports, unit-tested (test/round37.test.ts).

export const KEY = "nw.backend.v1";
/**
 * Bumped when the stored shape changes; an old blob is dropped, not migrated. Round 4 added the
 * wallet, rider.phoneMasked and order.deliveredAt without a bump: orders.importState() fills them
 * in for a v1 blob saved before round 4 (empty wallet, masked phone and deliveredAt from the timeline).
 * Round 8 added taste notes the same way: an older blob comes back with no notes.
 * Round 37: 2. Everything saved by an earlier build (v1, which also held Genie conversations) is dropped, and
 * conversations are never saved or restored again: every app session starts a fresh Genie conversation.
 */
export const VERSION = 2;

export interface Saved<O, L> {
  v: number;
  orders: O;
  learned: L;
}

export function replacer(_k: string, v: unknown): unknown {
  if (v instanceof Map) return { __map: [...v.entries()] };
  if (v instanceof Set) return { __set: [...v.values()] };
  return v;
}
export function reviver(_k: string, v: unknown): unknown {
  if (v && typeof v === "object") {
    const o = v as { __map?: [unknown, unknown][]; __set?: unknown[] };
    if (Array.isArray(o.__map)) return new Map(o.__map);
    if (Array.isArray(o.__set)) return new Set(o.__set);
  }
  return v;
}

/** The saved orders and learned meta, or undefined for nothing, a corrupt blob or one from another version. */
export function readSaved<O, L>(raw: string | null): { orders: O; learned: L } | undefined {
  if (!raw) return undefined;
  try {
    const saved = JSON.parse(raw, reviver) as Partial<Saved<O, L>> | null;
    if (!saved || saved.v !== VERSION || saved.orders === undefined) return undefined;
    return { orders: saved.orders, learned: saved.learned as L };
  } catch {
    return undefined;
  }
}

/** The blob to save: orders and learned meta only. Never a conversation. */
export function writeSaved<O, L>(orders: O, learned: L): string {
  const blob: Saved<O, L> = { v: VERSION, orders, learned };
  return JSON.stringify(blob, replacer);
}
