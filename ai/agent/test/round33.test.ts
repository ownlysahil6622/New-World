// Round 33 (Sahil's brief after a lost customer, decision 0030): every request to buy leads to the confirm sentence or
// payment, or to one question about the dishes already shown. Owner: Steve. Live service and seed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { buyWords, oneYes, suggestAsk } from "../src/r33.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const lunch = new Date("2026-12-28T13:00:00+05:30");
function at(when: Date) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", onTurn: () => {}, now: () => when });
  async function chat(customerId: string, ...texts: string[]) {
    let conv: string | undefined;
    const out: any[] = [];
    for (const text of texts) {
      const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
      conv = r.conversationId;
      out.push(r.reply);
    }
    return { out, orders };
  }
  return { chat };
}
const L = at(lunch);
const qs = (t: string) => (t.match(/\?/g) ?? []).length;
const names = (r: any) => (r.options ?? []).map((c: any) => c.dishes.map((d: any) => d.name).join("+"));
/** Passes when a buying turn ends at the confirm sentence, at payment, or at one question about dishes already shown. */
function buyOk(r: any, shownBefore: string[], said: string) {
  if (r.confirm || r.confirmation || r.act?.kind === "order") return;
  assert.equal(qs(r.text), 1, `${said}: one question: ${r.text}`);
  for (const n of names(r)) assert.ok(shownBefore.includes(n), `${said}: only dishes already shown, not ${n}`);
  const named = shownBefore.filter((n) => r.text.includes(n.split("+")[0]!.replace(/\s*\([^)]*\)$/, "")));
  assert.ok(named.length >= 1 || r.text.includes("Dal Makhani"), `${said}: the question is about the dishes shown: ${r.text}`);
}

test("reading: buy words, the suggest ask, one yes said with repeats", () => {
  assert.equal(buyWords("Order the chicken Manchurian combo"), "the chicken manchurian combo");
  assert.equal(buyWords("No, get one"), "one");
  assert.equal(buyWords("I'll take the rice box"), "the rice box");
  assert.equal(buyWords("is the first one spicy?"), undefined);
  for (const q of ["Which one do you suggest and why?", "Between the two?", "which is better", "what would you pick"]) assert.ok(suggestAsk(q), q);
  for (const y of ["Yes. Yes. Yes, place it.", "Yes, yes, place it.", "yes yes yes", "yeah, place it, one sec"]) assert.ok(oneYes(y), y);
  for (const n of ["yes but cheaper", "no", "yes? wait", "yes, actually change it", "haha"]) assert.ok(!oneYes(n), n);
});

test("the friend's chat, line by line: the combo named two turns back is confirmed, and the yes goes to payment", async () => {
  const { out } = await L.chat("cus_demo2", "I'm very hungry, suggest something for lunch", "Something more?", "A proper meal", "Rice", "What are the other options?", "Order the chicken Manchurian combo", "Yes. Yes. Yes, place it.");
  // Exploring at first, never again once dishes were shown.
  assert.ok(!out[0].options?.length && !out[1].options?.length);
  for (const r of out.slice(2, 5)) assert.doesNotMatch(r.text, /wrap, a thali|What are you in the mood/i);
  const combo = names(out[3]).find((n: string) => /Manchurian.*Fried Rice Combo/.test(n));
  assert.ok(combo, names(out[3]).join(" | "));
  // "Order the chicken Manchurian combo": that combo (shown at turn 4), straight to the confirm sentence.
  assert.ok(out[5].confirm, out[5].text);
  assert.match(out[5].text, /Manchurian Gravy with Veg Fried Rice Combo, ₹\d+ in total, to your home in Koramangala/);
  assert.ok(!out[5].options?.length, "no options again");
  // "Yes. Yes. Yes, place it.": one yes, payment.
  assert.ok(out[6].confirmation && out[6].act?.kind === "order", out[6].text);
  assert.match(out[6].text, /^Great\. /);
});

test("dal makhani, each line separately: confirm, or one question about the two shown", async () => {
  for (const said of ["Order the dal makhani rice box", "Which one do you suggest and why?", "Between the two?", "No, get one"]) {
    const { out } = await L.chat("cus_demo2", "dal makhani with rice", said);
    const shown = names(out[0]);
    assert.ok(shown.some((n: string) => /Rice Box/.test(n)) && shown.length >= 2, shown.join(" | "));
    buyOk(out[1], shown, said);
    assert.ok(!out[1].ask?.options?.some((o: any) => /wrap|thali|rice bowl/i.test(o.label)), `${said}: never back to exploring`);
  }
});

test("'which do you suggest?': one of the shown, reasons from data, 'Shall I get that one?', then yes, yes, place it", async () => {
  const { out } = await L.chat("cus_demo2", "dal makhani with rice", "Which one do you suggest and why?", "Yes", "Yes, yes, place it.");
  // Round 34 (Part 1.4): the Dal Makhani with naan has no rice, so it is no longer shown next to "with rice"; both cards
  // left have rice, so "you wanted rice" no longer sets one apart. The reason is still from data (price, rating).
  assert.match(out[1].text, /^The Dal Makhani Rice Box\. It's cheaper at ₹\d+,? (?:and )?rated .*\. Shall I get that one\?$/);
  assert.doesNotMatch(out[1].text, /heat you like|than you like/);
  assert.ok(out[2].confirm && /Dal Makhani Rice Box, ₹\d+ in total, to your home in Koramangala/.test(out[2].text), out[2].text);
  assert.ok(out[3].confirmation && out[3].act?.kind === "order", out[3].text);
});

test("'No, get one' asks about the two shown; the answer confirms that one", async () => {
  const { out } = await L.chat("cus_demo2", "dal makhani with rice", "No, get one", "the rice box");
  assert.match(out[1].text, /for ₹\d+, or the .* for ₹\d+\?$/);
  assert.ok(out[2].confirm && /Rice Box/.test(out[2].text), out[2].text);
});

test("a taste is said only when the customer said it", async () => {
  const { out } = await L.chat("cus_demo2", "dal makhani with rice");
  assert.doesNotMatch(out[0].text, /than you like|heat you like|than you usually/);
  for (const c of out[0].options ?? []) assert.ok(!(c.reasons ?? []).some((x: any) => /^(?:Your kind of heat|A bit milder|A bit spicier)$/.test(x.claim)), c.headline);
  const s = await L.chat("cus_demo2", "something mild with rice");
  assert.ok(s.out[0].options?.length);
});

test("no order without a clear yes to the confirm sentence", async () => {
  for (const said of ["Yes? Wait", "yes but cheaper", "haha yes", "no"]) {
    const { out } = await L.chat("cus_demo2", "dal makhani with rice", "Order the dal makhani rice box", said);
    assert.ok(out[1].confirm, out[1].text);
    assert.equal(out[2].confirmation, undefined, `${said}: ${out[2].text}`);
  }
});

test("a new open ask explores again even after dishes were shown; a follow-up never does", async () => {
  const ask = "I'd like something for lunch, can you recommend something?";
  const { out } = await L.chat("cus_demo2", "dal makhani with rice", ask, "Which one do you suggest and why?");
  // Round 36 (Sahil, fix 4): three lunch kinds from the menu data, most ordered first.
  assert.match(out[1].text, /^Lunch, nice\. (?:A |An )?[a-z ]+, (?:a |an )?[a-z ]+ or (?:a |an )?[a-z ]+\?$/i);
  assert.ok(!out[1].options?.length, "no dishes yet");
  const fresh = await L.chat("cus_demo2", ask);
  assert.equal(fresh.out[0].text.replace(/^.*?\. /, ""), out[1].text.replace(/^.*?\. /, ""), "the same kinds for the same data");
  const follow = await L.chat("cus_demo2", "dal makhani with rice", "Which one do you suggest and why?");
  assert.doesNotMatch(follow.out[1].text, /, (?:a |an )?[a-z ]+ or (?:a |an )?[a-z ]+\?$/i);
});
