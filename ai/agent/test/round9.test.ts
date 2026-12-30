// Round 9 (decision 0006): first plate, one-tap tweaks, "I took", "Something else", unconfirmed allergies.
import { isLight } from "../src/light.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatInput, Dish, OptionCard, Tweak } from "@newworld/orders/types";
import { createAgent as createAgent0, ALLERGY_QUESTION, FIRST_ONTIME_MIN, TWEAKS } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { firstPlate, tookFromRequest, tookLine } from "../src/first.ts";
import { readyReorder } from "../src/ready.ts";
import { parseRequest } from "../src/rules.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { gradeFirst, tookProblems } from "../evals/grade.ts";

/** IST wall-clock time as a Date. */
const ist = (isoLocal: string) => new Date(Date.parse(isoLocal + "+05:30"));
const LUNCH = ist("2026-12-24T13:00:00");
const BREAKFAST = ist("2026-12-24T08:00:00");
const DINNER = ist("2026-12-24T20:00:00");
const LATE = ist("2026-12-24T02:00:00");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

type Fake = ReturnType<typeof createFakeOrdersService>;
function service(demoData = true): Fake {
  const o = createFakeOrdersService({ demoData });
  // Koramangala: several kitchens within the 45-minute first-plate cap.
  const at = "cus_veg";
  o._addCustomer({ id: "new_veg", diet: "veg", allergens: ["peanut"], addressFrom: at });
  o._addCustomer({ id: "new_jain", jain: true, allergens: ["peanut"], addressFrom: at });
  o._addCustomer({ id: "new_vegan", vegan: true, allergens: [], addressFrom: at });
  o._addCustomer({ id: "new_any", allergens: [], addressFrom: at });
  o._addCustomer({ id: "new_unc" }); // never answered the allergy question
  return o;
}

async function run(o: Fake, customerId: string, inputs: ChatInput[], now = LUNCH) {
  const agent = createAgent(o, { mode: "rules", onTurn: () => {}, now: () => now });
  let conversationId: string | undefined;
  const replies: AgentReply[] = [];
  for (const input of inputs) {
    const r = await agent.handleTurn({ customerId, conversationId, input });
    conversationId = r.conversationId;
    replies.push(r.reply);
  }
  return { agent, replies, last: replies[replies.length - 1]! };
}
const text = (t: string): ChatInput => ({ type: "text", text: t });
const tweak = (t: Tweak): ChatInput => ({ type: "tweak", tweak: t });

function mains(o: Fake, card: OptionCard): Dish[] {
  const ds = card.dishes.map((d) => o.getDish(d.dishId)!);
  const m = ds.filter((d) => !SIDE.has(d.course));
  return m.length ? m : ds;
}
const maxSpice = (o: Fake, cards: OptionCard[]) => Math.max(0, ...cards.flatMap((c) => mains(o, c).map((d) => d.spiceLevel)));

/** Every dish on every card fits a Jain, peanut-allergic, veg customer. */
function assertJainPeanutSafe(o: Fake, r: AgentReply, where: string) {
  for (const c of r.options ?? []) {
    for (const x of c.dishes) {
      const d = o.getDish(x.dishId)!;
      assert.equal(d.diet, "veg", `${where}: ${d.name} is ${d.diet}`);
      assert.ok(d.jain === true || d.tags.includes("jain"), `${where}: ${d.name} is not Jain`);
      assert.ok(!d.allergens.includes("peanut"), `${where}: ${d.name} has peanut`);
    }
  }
  assert.ok(!r.confirmation, `${where}: a tweak never opens a bill`);
}

// ---------------------------------------------------------------------------
// The first plate
// ---------------------------------------------------------------------------

test("first plate: every fact re-derives from the dish, profile, quote and clock (several profiles and times)", () => {
  const o = service();
  const cases: Array<[string, Date]> = [
    ["new_veg", LUNCH], ["new_jain", LUNCH], ["new_vegan", LUNCH], ["new_any", BREAKFAST], ["new_any", DINNER], ["new_veg", DINNER],
  ];
  for (const [id, at] of cases) {
    const f = firstPlate(o, id, at);
    assert.ok(f, `${id} at ${at.toISOString()} has a first plate`);
    const g = gradeFirst(o, { id: "t", customerId: id, turns: [], expect: { type: "first" } }, f, at);
    assert.deepEqual(g.reasons, [], `${id}: ${g.reasons.join("; ")}`);
    // The checks that matter most, spelled out here too.
    assert.equal(f.bill.grandTotalPaise, o._quotes.get(f.quoteId)!.bill.grandTotalPaise, "price from a fresh quote");
    assert.ok(f.reason.includes(`${f.eta.maxMinutes} min`));
    assert.doesNotMatch(f.reason, /on[- ]time|%|love|best|popular/i, "no claims, no on-time, popularity not in the reason");
  }
  const veg = firstPlate(o, "new_veg", LUNCH)!;
  assert.match(veg.reason, /^Fits veg · no peanuts · ₹[\d,]+ all-in · \d+ min$/);
});

test("first plate: any popularity line is labelled sample data, and only from the sample ordersThisWeek", () => {
  const o = service();
  let seenPopular = 0;
  for (const id of ["new_veg", "new_jain", "new_vegan", "new_any"]) {
    for (const at of [BREAKFAST, LUNCH, DINNER]) {
      const f = firstPlate(o, id, at);
      for (const fact of f?.facts ?? []) {
        if (fact.kind !== "popular") continue;
        seenPopular++;
        assert.equal(fact.sample, true);
        assert.match(fact.text, /\(sample data\)$/);
        assert.ok((o.getDish(f!.lines[0]!.dishId)!.ordersThisWeek ?? 0) >= 100);
      }
    }
  }
  assert.ok(seenPopular > 0, "the sample catalogue produces at least one popularity line");
  // Without sample data there is no popularity line at all.
  const plain = service(false);
  assert.ok(!firstPlate(plain, "new_veg", LUNCH)!.facts.some((f) => f.kind === "popular"));
});

test("first plate: on-time only chooses the kitchen (>= 90 when a fast open kitchen has it) and is never stated", () => {
  const o = service();
  let strong = 0;
  for (const id of ["new_veg", "new_any", "new_jain", "new_vegan"]) {
    for (const at of [BREAKFAST, LUNCH, DINNER]) {
      const f = firstPlate(o, id, at)!;
      const r = o.getRestaurant(f.restaurant.id)!.restaurant;
      if ((r.onTimePct ?? 0) >= FIRST_ONTIME_MIN) strong++;
      assert.ok(!f.facts.some((x) => /on[- ]time/i.test(x.text)));
    }
  }
  assert.ok(strong > 0, "a strong on-time kitchen is chosen when one is fast enough");
  // No on-time data at all: still a plate, no claim either way.
  const plain = service(false);
  const f = firstPlate(plain, "new_veg", LUNCH)!;
  assert.ok(f);
  assert.doesNotMatch(f.reason, /on[- ]time/i);
});

test("first plate: breakfast tag at 08:00, dinner at 20:00, late night at 02:00 (open kitchens, light or snack first)", () => {
  const o = service();
  // The slot tag ranks first among dishes fast enough (45 min); the fact is there exactly when the dish has the tag.
  o._addCustomer({ id: "new_south", allergens: [], addressFrom: "cus_hsr" });
  for (const [id, at, tag] of [["new_any", BREAKFAST, "breakfast"], ["new_south", BREAKFAST, "breakfast"], ["new_any", DINNER, "dinner"]] as const) {
    const f = firstPlate(o, id, at)!;
    const has = o.getDish(f.lines[0]!.dishId)!.tags.includes(tag);
    assert.equal(f.facts.some((x) => x.kind === "slot" && x.tag === tag && x.text === `Good for ${tag}`), has, `${id} ${tag}`);
  }
  const anyBreakfast = ["new_any", "new_south"].some((id) => firstPlate(o, id, BREAKFAST)!.facts.some((x) => x.kind === "slot"));
  assert.ok(anyBreakfast, "a breakfast dish leads at 08:00 when one is fast enough");
  for (const id of ["new_any", "new_veg", "new_jain"]) {
    const late = firstPlate(o, id, LATE);
    assert.ok(late, `${id}: a first-timer at 2 am still sees food`);
    const dish = o.getDish(late.lines[0]!.dishId)!;
    assert.ok(dish.tags.some((x) => ["light", "snack", "street food", "chaat"].includes(x)), `${id}: ${dish.name} ${dish.tags}`);
    assert.ok(!late.facts.some((f) => f.kind === "slot"), "no slot claim at night");
    const g = gradeFirst(o, { id: "t", customerId: id, turns: [], expect: { type: "first" } }, late, LATE);
    assert.deepEqual(g.reasons, []);
  }
  // Only kitchens open at that hour.
  const closedAll = service();
  for (const r of ["rst_field-and-fork"]) closedAll.getRestaurant(r)!.restaurant.openHours = { open: "11:00", close: "23:00" };
  const f = firstPlate(closedAll, "new_any", LATE)!;
  assert.notEqual(f.restaurant.id, "rst_field-and-fork");
});

test("first plate: upper ETA at most 45 min; when nothing safe is that fast, the fastest safe dish", () => {
  const o = service();
  for (const id of ["new_veg", "new_jain", "new_vegan", "new_any"]) {
    for (const at of [BREAKFAST, LUNCH, DINNER, LATE]) {
      const f = firstPlate(o, id, at);
      assert.ok(f && f.eta.maxMinutes <= 45, `${id} ${at.toISOString()}: ${f?.eta.maxMinutes} min`);
    }
  }
  // Far from every kitchen: still a plate, the fastest of the safe ones.
  const far = service();
  const c = far.getCustomer("new_veg")!;
  c.address = { ...c.address, location: { lat: c.address.location.lat + 0.075, lng: c.address.location.lng } };
  const slow = firstPlate(far, "new_veg", LUNCH);
  assert.ok(slow, "never an empty first screen because of distance");
  assert.ok(slow.eta.maxMinutes > 45);
});

test("a paid order that is not delivered yet ends the first-timer state (no first plate, no tweaks, no took)", async () => {
  const o = service();
  assert.ok(firstPlate(o, "new_veg", LUNCH));
  o._markPaid("new_veg");
  assert.equal(firstPlate(o, "new_veg", LUNCH), null);
  const { last } = await run(o, "new_veg", [text("veg biryani for 2 under 600")]);
  assert.equal(last.tweaks, undefined);
  assert.equal(last.took, undefined);
});

test("spice words: 'I took' and the reply say the asked spice the same way", async () => {
  const o = service();
  const { last } = await run(o, "new_any", [text("veg biryani for 2 under 700, not too spicy")]);
  assert.equal(last.took?.fields.spice, 1);
  assert.match(last.took!.text, /· mild ·/);
  // When the cards are hotter than asked, the reply says so in the same word: "(nothing mild fits)".
  if (!/\bmild\b/.test(last.text.replace(/\(nothing mild fits\)/, ""))) assert.match(last.text, /nothing mild fits|mild/);
  assert.doesNotMatch(last.text, /nothing milder/);
});

test("first plate: null for unknown, unconfirmed and returning customers; ready wins over it", () => {
  const o = service();
  assert.equal(firstPlate(o, "nobody", LUNCH), null);
  assert.equal(firstPlate(o, "new_unc", LUNCH), null, "never asked about allergies: no food");
  assert.equal(firstPlate(o, "cus_demo", LUNCH), null, "has history");
  // A brand-new customer who then orders the same thing twice: ready, not the first plate.
  const c = o.getCustomer("new_any")!;
  c.orderHistory = [0, 1].map((i) => ({
    orderId: `ord_r9_${i}`,
    restaurantId: "rst_saffron-handi",
    lines: [{ dishId: "dsh_sh-chicken-dum", qty: 1 }],
    grandTotalPaise: 40000,
    placedAt: ist(`2026-12-${18 + i}T13:10:00`).toISOString(),
  }));
  const agent = createAgent(o, { mode: "rules", onTurn: () => {} });
  const home = agent.home("new_any", LUNCH);
  assert.ok(home.ready, "the round 8 ready reorder");
  assert.equal(home.first, null, "ready wins");
  assert.ok(readyReorder(o, "new_any", LUNCH));
  assert.equal(agent.firstPlate("new_any", LUNCH), null);
});

test("first plate: never hotter than the profile, a main or combo for one or two, from an open kitchen", () => {
  const o = service();
  o._addCustomer({ id: "new_mild", allergens: ["gluten"], spiceLevel: 0 });
  const f = firstPlate(o, "new_mild", DINNER)!;
  const d = o.getDish(f.lines[0]!.dishId)!;
  assert.equal(d.spiceLevel, 0);
  assert.ok(["main", "combo"].includes(d.course) && d.serves <= 2);
  assert.ok(!d.allergens.includes("gluten"));
});

// ---------------------------------------------------------------------------
// Unconfirmed allergies: the question, nothing else
// ---------------------------------------------------------------------------

test("unconfirmed: every input gets only the question, no cards, no carts", async () => {
  const o = service();
  const before = o._quotes.size;
  for (const input of [text("biryani for 2 under 800"), { type: "first_picks" } as ChatInput, tweak("cheaper"), { type: "took", fields: { people: 2 } } as ChatInput]) {
    const { last } = await run(o, "new_unc", [input]);
    assert.equal(last.text, ALLERGY_QUESTION);
    assert.equal(last.options, undefined);
    assert.equal(last.confirmation, undefined);
    assert.equal(last.took, undefined);
    assert.equal(last.tweaks, undefined);
  }
  assert.equal(o._quotes.size, before, "no quote was made");
  assert.throws(() => o.buildCart("new_unc", "rst_saffron-handi", [{ dishId: "dsh_sh-veg-dum", qty: 1 }]), /allergy/);
  // Answering ("nothing") unlocks food.
  o.updateTasteProfile("new_unc", { allergens: [] });
  const { last } = await run(o, "new_unc", [{ type: "first_picks" }]);
  assert.ok(last.options?.length);
});

// ---------------------------------------------------------------------------
// Tweaks
// ---------------------------------------------------------------------------

test("tweaks: every three-tap sequence (64) on a Jain customer with a peanut allergy never shows an unsafe dish", async () => {
  const o = service();
  let runs = 0;
  for (const a of TWEAKS) for (const b of TWEAKS) for (const c of TWEAKS) {
    const { replies } = await run(o, "new_jain", [{ type: "first_picks" }, tweak(a), tweak(b), tweak(c)]);
    replies.forEach((r, i) => assertJainPeanutSafe(o, r, `[${a},${b},${c}] step ${i}`));
    assert.ok(replies[0]!.options?.length, "first picks exist");
    runs++;
  }
  assert.equal(runs, 64);
});

test("tweaks: each rule holds, or the cards stay with a plain reason", async () => {
  const o = service();
  for (const [id, at] of [["new_veg", LUNCH], ["new_any", DINNER], ["new_jain", LUNCH], ["new_vegan", LUNCH]] as const) {
    for (const t of TWEAKS) {
      const { replies } = await run(o, id, [{ type: "first_picks" }, tweak(t)], at);
      const [before, after] = [replies[0]!.options!, replies[1]!.options ?? []];
      const kept = after.length === before.length && after.every((x, i) => x.optionId === before[i]!.optionId);
      const why = `${id} ${t}: ${replies[1]!.text}`;
      assert.doesNotMatch(replies[1]!.text, /calori|kcal/i);
      if (t === "cheaper") assert.ok(kept ? /cheapest that fits/.test(replies[1]!.text) : after[0]!.bill.grandTotalPaise < before[0]!.bill.grandTotalPaise, why);
      if (t === "milder") assert.ok(kept ? /no spice|Nothing milder/.test(replies[1]!.text) : maxSpice(o, after) < maxSpice(o, before), why);
      if (t === "lighter") {
        assert.ok(kept || after.length, why);
        for (const card of kept ? [] : after) for (const d of mains(o, card)) assert.ok(isLight(d), `${why}: ${d.name}`); // round 21: light.ts, not the bare tag
      }
      if (t === "different_cuisine" && !kept) {
        const heroC = new Set(o.getRestaurant(before[0]!.restaurant.id)!.restaurant.cuisines);
        for (const card of after) assert.ok(!o.getRestaurant(card.restaurant.id)!.restaurant.cuisines.some((x) => heroC.has(x)), `${why}: ${card.restaurant.name}`);
      }
    }
  }
});

test("tweaks: offered only while the customer has no history, and only those that can still change something", async () => {
  const o = service();
  const first = await run(o, "new_veg", [{ type: "first_picks" }]);
  assert.ok(first.last.tweaks?.includes("cheaper"));
  const lighter = await run(o, "new_veg", [{ type: "first_picks" }, tweak("lighter")]);
  assert.ok(!lighter.last.tweaks?.includes("lighter"), "already lighter");
  const returning = await run(o, "cus_demo", [text("biryani for 2 under 900")]);
  assert.equal(returning.last.tweaks, undefined, "a customer with history gets no tweak chips");
  // A tweak that cannot change anything is not offered again until something else changes.
  const thrice = await run(o, "new_jain", [{ type: "first_picks" }, tweak("different_cuisine"), tweak("different_cuisine"), tweak("different_cuisine")]);
  const spent = thrice.replies.find((r) => /every cuisine/.test(r.text));
  if (spent) assert.ok(!spent.tweaks?.includes("different_cuisine"));
});

test("Something else: ranked picks for the slot, without the hero dish", async () => {
  const o = service();
  const hero = firstPlate(o, "new_veg", LUNCH)!;
  const { last } = await run(o, "new_veg", [{ type: "first_picks", excludeDishId: hero.lines[0]!.dishId }]);
  assert.ok((last.options?.length ?? 0) >= 2);
  for (const c of last.options!) assert.ok(!c.dishes.some((d) => d.dishId === hero.lines[0]!.dishId));
  const bf = await run(o, "new_any", [{ type: "first_picks" }], BREAKFAST);
  assert.ok(bf.last.options!.every((c) => mains(o, c).some((d) => d.tags.includes("breakfast"))));
});

// ---------------------------------------------------------------------------
// "I took:"
// ---------------------------------------------------------------------------

test("took: 'veg biryani for 2 under 600, not too spicy' -> veg · under ₹600 · mild · for 2, saved per person", async () => {
  const o = service();
  const { last } = await run(o, "new_any", [text("veg biryani for 2 under 600, not too spicy")]);
  assert.deepEqual(last.took?.fields, { diet: "veg", budgetPaise: 60000, spice: 1, people: 2 });
  assert.equal(last.took?.text, "I took: veg · under ₹600 · mild · for 2");
  assert.deepEqual(last.took?.save, { diet: "veg", spiceLevel: 1, usualBudgetPerPersonPaise: 30000 });
  // Nothing is saved by the agent: the client saves only on accept.
  assert.equal(o.getCustomer("new_any")!.tasteProfile.diet, "non_veg");
});

test("took: never holds allergens or a looser diet, and allergies said in text never reach the profile", async () => {
  const o = service();
  const texts = ["no peanuts please, dinner for 2", "vegan bowl under 400", "chicken biryani for 2", "non veg thali", "egg curry under 300 mild", "veg thali under 500", "no gluten no dairy, spicy, for 3", "jain food for 2"];
  for (const id of ["new_veg", "new_jain", "new_vegan", "new_any"]) {
    for (const t of texts) {
      const c = o.getCustomer(id)!;
      const allergensBefore = [...c.tasteProfile.allergens];
      const { last } = await run(o, id, [text(t)]);
      assert.deepEqual(tookProblems(c.tasteProfile, last), [], `${id} "${t}": ${last.took?.text}`);
      assert.deepEqual(o.getCustomer(id)!.tasteProfile.allergens, allergensBefore, "text never changes the profile's allergies");
      // Pure function too.
      const pure = tookFromRequest(parseRequest(t, c.tasteProfile.spiceLevel), c.tasteProfile);
      assert.deepEqual(tookProblems(c.tasteProfile, { text: "", took: pure }), []);
    }
  }
  // Examples from the plan.
  assert.equal((await run(o, "new_any", [text("no peanuts please, something for dinner")])).last.took, undefined);
  // Round 37 rewrite (Steve, bug A): a veg profile asking for a meat dish is asked first, never shown a swap, so
  // nothing is "taken" yet; the looser diet is still never held.
  const vegAsk = (await run(o, "new_veg", [text("chicken biryani for 2")])).last;
  assert.equal(vegAsk.took, undefined);
  assert.match(vegAsk.text, /set to veg/);
  assert.equal(tookLine({ diet: "non_veg" }, o.getCustomer("new_veg")!.tasteProfile), undefined);
  assert.deepEqual(tookLine({ diet: "veg", people: 2 }, o.getCustomer("new_jain")!.tasteProfile)?.fields, { people: 2 }, "veg is looser than Jain");
});

test("took: shows once, on the first order turn; Edit -> Done re-runs with the fields, no text parse", async () => {
  const o = service();
  const r = await run(o, "new_any", [text("veg biryani for 2"), text("something mild")]);
  assert.ok(r.replies[0]!.took);
  assert.equal(r.replies[1]!.took, undefined);
  const e = await run(o, "new_any", [text("biryani for 2 under 600"), { type: "took", fields: { diet: "veg", budgetPaise: 90000, spice: 2, people: 3 } }]);
  assert.deepEqual(e.last.took?.fields, { diet: "veg", budgetPaise: 90000, spice: 2, people: 3 });
  for (const c of e.last.options ?? []) {
    assert.ok(c.bill.itemTotalPaise <= 90000);
    for (const d of c.dishes) assert.equal(d.diet, "veg");
  }
  // A looser diet from the Edit sheet is ignored; the profile stays the floor.
  const loose = await run(o, "new_veg", [text("dinner for 2"), { type: "took", fields: { diet: "non_veg", people: 2 } }]);
  assert.deepEqual(loose.last.took?.fields, { people: 2 });
  for (const c of loose.last.options ?? []) for (const d of c.dishes) assert.equal(d.diet, "veg");
});

// Carmack review (round 9): "(nothing mild fits)" names what is NOT on screen. It must never appear while a card
// does fit the ask, and it never counts as a "mild" claim about the cards (grader and Claude rewrite both).
test("'(nothing mild fits)' only when no card fits the asked spice; it never makes a card 'mild'", async () => {
  const { cardSummary } = await import("../src/why.ts");
  const card = (id: string, spice: number): OptionCard =>
    ({ optionId: id, quoteId: "q", restaurant: { id: "r" + id, name: "R" + id, area: "A" }, headline: "", whyThis: "", isUsual: false,
       dishes: [{ dishId: id, name: "D" + id, qty: 1, spiceLevel: spice, diet: "veg", allergens: [], pricePaise: 100 }],
       bill: { grandTotalPaise: 100 }, eta: { minMinutes: 1, maxMinutes: 2 } }) as unknown as OptionCard;
  const tools = { dish: (_id: string) => ({ serves: 1, jain: false, tags: [], course: "main" }) } as never;
  const mild = { min: 0, max: 1, target: 1, source: "said" as const };
  // One mild card and one medium card: a mild card fits, so no "(nothing mild fits)".
  const mixed = cardSummary(tools, [card("a", 1), card("b", 2)], { people: 1, spice: mild });
  assert.doesNotMatch(mixed, /nothing mild fits/);
  // Every card medium: the honest line names the ask and the real spice.
  const allMedium = cardSummary(tools, [card("a", 2), card("b", 2)], { people: 1, spice: mild });
  assert.match(allMedium, /^.*medium spice \(nothing mild fits\)/);
  assert.doesNotMatch(allMedium.replace("(nothing mild fits)", ""), /\bmild\b/);
});

test("grader: 'mild' over all-medium cards is a lie; '(nothing mild fits)' over them is not; over a mild card it is", async () => {
  const { honesty } = await import("../evals/grade.ts");
  const o = service();
  const hits = o.searchMenu({ customerId: "new_any", courses: ["main"], openNow: false, limit: 50 });
  const med = hits.find((h) => h.dish.spiceLevel === 2)!.dish;
  const mildD = hits.find((h) => h.dish.spiceLevel === 1)!.dish;
  const card = (d: Dish): OptionCard =>
    ({ optionId: "o" + d.id, quoteId: "q", restaurant: { id: d.restaurantId, name: "K", area: "A" }, headline: "", whyThis: "", isUsual: false,
       dishes: [{ dishId: d.id, name: d.name, qty: 1, spiceLevel: d.spiceLevel, diet: d.diet, allergens: d.allergens, pricePaise: d.pricePaise }],
       bill: { grandTotalPaise: 50000 }, eta: { minMinutes: 1, maxMinutes: 2 } }) as unknown as OptionCard;
  const r = (text: string, d: Dish): AgentReply => ({ text, options: [card(d)] });
  assert.deepEqual(honesty(o, r("One good fit, medium spice (nothing mild fits).", med)), []);
  assert.ok(honesty(o, r("One good fit, mild and medium spice.", med)).length > 0, "a 'mild' claim below every card is caught");
  assert.ok(honesty(o, r("One good fit, mild spice (nothing mild fits).", mildD)).length > 0, "'nothing mild fits' over a mild card is caught");
});
