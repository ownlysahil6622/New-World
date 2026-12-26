// Round 22 (Sahil): "when user has rejected a particular dish that they don't want, let's not show it to them."
// Parsing avoidDishIds, saving turned-down dishes on the phone, and the on-screen safety net.
//   node --test --experimental-strip-types apps/web/test/round22.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AgentReply, OptionCard, RestaurantCard } from "@newworld/orders/types";
import { MAX_AVOID, avoidDishIds, parseChatInput } from "../lib/server/chat-input.ts";
import {
  MAX_TURNED_DOWN,
  addTurnedDown,
  avoidIds,
  keepCards,
  keepRestaurants,
  readTurnedDown,
  removeTurnedDown,
  turnedDownKey,
  turnedDownOf,
  withoutAvoided,
  withoutTurnedDown,
} from "../app/chat/turneddown.ts";

const card = (optionId: string, dishId: string, name = dishId, more: string[] = []): OptionCard =>
  ({
    optionId,
    quoteId: `q_${optionId}`,
    restaurant: { id: "r1", name: "Smash & Bun", area: "Koramangala" },
    headline: name,
    whyThis: "",
    dishes: [{ dishId, name, qty: 1 }, ...more.map((d) => ({ dishId: d, name: d, qty: 1 }))],
    bill: { grandTotalPaise: 30000 },
    eta: { minMinutes: 20, maxMinutes: 30 },
    isUsual: false,
  }) as unknown as OptionCard;

// ---------- Parsing (chat-input.ts) ----------

test("avoidDishIds: a list of short strings, de-duplicated and capped; malformed is dropped, never an error", () => {
  const p = parseChatInput({ type: "text", text: "a burger", avoidDishIds: ["d_1", "d_2", "d_1"] });
  assert.equal(p.type, "text");
  assert.deepEqual(p.type === "text" && p.avoidDishIds, ["d_1", "d_2"]);
  // Bad entries go, good ones stay.
  assert.deepEqual(avoidDishIds(["d_1", 7, null, "", "   ", "x".repeat(101), { id: "d_9" }, "d_2"]), ["d_1", "d_2"]);
  // Not a list, or nothing left: the field is left off, and the turn still parses.
  for (const v of ["d_1", 42, { a: 1 }, null, [], [1, 2]]) {
    const q = parseChatInput({ type: "text", text: "pizza", avoidDishIds: v });
    assert.ok(q.type === "text" && !("avoidDishIds" in q), `dropped: ${JSON.stringify(v)}`);
  }
  // Capped (the device sends newest first).
  const many = Array.from({ length: MAX_AVOID + 50 }, (_, i) => `d_${i}`);
  const capped = avoidDishIds(many)!;
  assert.equal(capped.length, MAX_AVOID);
  assert.equal(capped[0], "d_0");
  // Only on text turns: other inputs never carry it.
  assert.deepEqual(parseChatInput({ type: "dismiss", optionId: "opt_1", avoidDishIds: ["d_1"] }), { type: "dismiss", optionId: "opt_1" });
});

// ---------- Saving on the phone ----------

test("turned-down list: add newest first, no duplicates, names filled later, undo and clear, capped", () => {
  let l = addTurnedDown([], [{ dishId: "d_1", name: "Paneer Burger", kitchen: "Smash & Bun" }], 1);
  l = addTurnedDown(l, [{ dishId: "d_2" }], 2);
  assert.deepEqual(l.map((e) => e.dishId), ["d_2", "d_1"]);
  // Already there: same place, no new entry; a missing name is filled in.
  const same = addTurnedDown(l, [{ dishId: "d_1", name: "Other" }], 3);
  assert.equal(same, l, "nothing new: the same list (no re-render)");
  l = addTurnedDown(l, [{ dishId: "d_2", name: "Garlic Bread" }], 4);
  assert.deepEqual(l.map((e) => [e.dishId, e.name, e.at]), [["d_2", "Garlic Bread", 2], ["d_1", "Paneer Burger", 1]]);
  // Bad ids are ignored.
  assert.equal(addTurnedDown(l, [{ dishId: "" }, { dishId: "x".repeat(101) }]), l);
  // Undo one, then the ids on the wire.
  l = removeTurnedDown(l, "d_2");
  assert.deepEqual(avoidIds(l), ["d_1"]);
  assert.equal(avoidIds([]), undefined, "empty: the field is left off the wire");
  // Capped at the newest.
  const big = addTurnedDown([], Array.from({ length: MAX_TURNED_DOWN + 10 }, (_, i) => ({ dishId: `d_${i}` })));
  assert.equal(big.length, MAX_TURNED_DOWN);
  assert.ok(MAX_TURNED_DOWN <= MAX_AVOID, "the device never sends more than the server keeps");
});

test("turned-down list survives a round trip through storage; junk in storage is dropped, never thrown", () => {
  const l = addTurnedDown([], [{ dishId: "d_1", name: "Paneer Burger", kitchen: "Smash & Bun" }, { dishId: "d_2" }], 5);
  assert.deepEqual(readTurnedDown(JSON.stringify(l)), l);
  assert.deepEqual(readTurnedDown(null), []);
  assert.deepEqual(readTurnedDown("{not json"), []);
  assert.deepEqual(readTurnedDown(JSON.stringify({ dishId: "d_1" })), []);
  assert.deepEqual(readTurnedDown(JSON.stringify([{ dishId: "d_1", at: 1 }, { dishId: "d_1", at: 2 }, { dishId: 3 }, null, "d_4"])), [{ dishId: "d_1", at: 1 }]);
  assert.notEqual(turnedDownKey("cus_a"), turnedDownKey("cus_b"), "per customer: switching never shows someone else's list");
});

test('"Not this" on a card turns down its main dish only (a combo side is not refused)', () => {
  assert.deepEqual(turnedDownOf(card("o1", "d_burger", "Paneer Burger", ["d_fries"])), { dishId: "d_burger", name: "Paneer Burger", kitchen: "Smash & Bun" });
});

// ---------- The safety net ----------

test("a reply never shows a turned-down dish; a removed hero promotes the next card and counts stay honest", () => {
  const r: AgentReply = {
    text: "Try the Paneer Burger from Smash & Bun.",
    options: [card("o1", "d_1", "Paneer Burger"), card("o2", "d_2"), card("o3", "d_3"), card("o4", "d_4", "x", ["d_9"])],
    pick: "o1",
    runnerUps: ["o2", "o3", "o4"],
    count: 4,
  };
  const none = withoutTurnedDown(r, new Set());
  assert.equal(none.reply, r);
  const { reply, heroGone, removed } = withoutTurnedDown(r, new Set(["d_1", "d_9"]));
  assert.equal(heroGone, true);
  assert.equal(removed, 2, "a card goes when any of its dishes was turned down");
  assert.deepEqual(reply.options!.map((c) => c.optionId), ["o2", "o3"]);
  assert.equal(reply.pick, "o2", "the next card is the hero: no gap");
  assert.deepEqual(reply.runnerUps, ["o3"]);
  assert.equal(reply.count, undefined, "\"4 burgers\" is no longer true, so the count goes");
  // A runner-up only: the hero stays.
  const r2 = withoutTurnedDown(r, new Set(["d_3"]));
  assert.equal(r2.heroGone, false);
  assert.equal(r2.reply.pick, "o1");
  assert.deepEqual(r2.reply.runnerUps, ["o2", "o4"]);
  // Everything turned down: no cards at all.
  const r3 = withoutTurnedDown(r, new Set(["d_1", "d_2", "d_3", "d_4"]));
  assert.equal(r3.reply.options, undefined);
  assert.equal(r3.reply.pick, undefined);
});

test("restaurant cards keep their place but lose turned-down dish rows; card lists filter", () => {
  const places = [
    { restaurantId: "r1", name: "Smash & Bun", cuisines: [], distanceKm: 1, eta: { minMinutes: 20, maxMinutes: 30 }, topDishes: [{ dishId: "d_1", name: "A", priceRupees: 200 }, { dishId: "d_2", name: "B", priceRupees: 250 }] },
  ] as unknown as RestaurantCard[];
  const kept = keepRestaurants(places, new Set(["d_1"]));
  assert.deepEqual(kept[0]!.topDishes.map((d) => d.dishId), ["d_2"]);
  assert.equal(keepRestaurants(places, new Set(["d_x"])), places, "unchanged: the same array");
  const cards = [card("o1", "d_1"), card("o2", "d_2")];
  assert.deepEqual(keepCards(cards, new Set(["d_2"])).map((c) => c.optionId), ["o1"]);
  const r = withoutTurnedDown({ text: "", restaurants: places }, new Set(["d_2"]));
  assert.deepEqual(r.reply.restaurants![0]!.topDishes.map((d) => d.dishId), ["d_1"]);
});

test("Browse, search and menus (the catalogue) never list a turned-down dish; a place left with none drops out", () => {
  const cat = { restaurants: [{ id: "r1", dishes: [{ id: "d_1" }, { id: "d_2" }] }, { id: "r2", dishes: [{ id: "d_3" }] }] };
  assert.equal(withoutAvoided(cat, new Set()), cat);
  const out = withoutAvoided(cat, new Set(["d_1", "d_3"]))!;
  assert.deepEqual(out.restaurants.map((r) => r.dishes.map((d) => d.id)), [["d_2"], []]);
});

// ---------- Wiring (source checks: the screen uses the pieces above) ----------

test("Chat sends the list on every text turn, saves reply.rejected and Not this, and filters what it draws", () => {
  const chat = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  assert.match(chat, /avoidDishIds: avoid \}/, "send(): text turns carry avoidDishIds");
  assert.match(chat, /avoidDishIds: avoid \}\) \}/, "askDish(): dish questions carry it too");
  assert.match(chat, /reply0\.rejected\?\.length\) turnDownRef\.current\(/, "the agent's rejected ids are saved");
  assert.match(chat, /withoutTurnedDown\(reply0,/, "every reply goes through the safety net");
  assert.match(chat, /const refused = turnedDownOf\(card\);\s+if \(refused\) turnDown\(\[refused\]\)/, '"Not this" on a card saves its dish');
  assert.match(chat, /if \(via === "not_this"\) turnDown\(/, '"Not this" on an answer card saves its dish');
  assert.match(chat, /removeTurnedDown\(turnedDownRef\.current, refused\.dishId\)/, "the Undo toast takes it off the list");
  assert.match(chat, /avoid=\{avoidSet\}/, "Browse gets the list");
  assert.match(chat, /turnedDown=\{turnedDown\}/, "You lists them");
  const explore = readFileSync(new URL("../app/chat/explore.tsx", import.meta.url), "utf8");
  assert.match(explore, /withoutAvoided\(data0, avoid\)/);
  const you = readFileSync(new URL("../app/chat/learned.tsx", import.meta.url), "utf8");
  assert.match(you, /Dishes you turned down/);
  assert.match(you, />\s*Undo\s*</);
  assert.match(you, />\s*Clear all\s*</);
  // On the phone only: no new network calls.
  const td = readFileSync(new URL("../app/chat/turneddown.ts", import.meta.url), "utf8");
  assert.doesNotMatch(td, /fetch\(|api\./);
});

test("a first visit's tap before its customer exists waits (thinking), never 'customerId is required'", () => {
  const chat = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  // Every chat send waits for the customer before it calls the backend; a failed start offers Retry.
  const waits = chat.match(/if \(!\(await whenCustomerRef\.current\(\)\)\) throw new ApiFailure\(0, "network", "No customer yet"\);\s+await tellFresh\(\);\s+const res = await api\.chat\(customerId\.current/g) ?? [];
  assert.equal(waits.length, 2, "send() and askDish() both wait");
  // One start at a time; a retry after a failed start tries again.
  assert.match(chat, /starting\.current \?\?= startNewOnce\(\)/);
  assert.match(chat, /if \(newVisitor\.current\) return \(await startNew\(\)\) && !!customerId\.current;/);
  // The greeting's chips work while the first visit loads.
  assert.match(chat, /!customer && firstVisit \? moodsFor\(null, null\) : \[\]/);
});
