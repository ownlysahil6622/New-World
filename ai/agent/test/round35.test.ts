// Round 35, Part 5 (Liang): voice, the agent side. Context mishearing fixes only when the chat state fits; unclear
// speech said back with one either/or question, never an order; "for two" vs "four" asked, never guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { fixHearing35, heardOf, trailsOff35 } from "../src/r35voice.ts";
import type { AgentReply } from "@newworld/orders/types";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const NOON = "2026-12-29T13:00:00+05:30";
function chat(at = NOON, customerId = "cus_demo2") {
  const when = new Date(at);
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
  let conv: string | undefined;
  const say = async (text: string, extra: Record<string, unknown> = {}): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...extra } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say };
}
const qn = (t: string) => (t.match(/\?/g) ?? []).length;
const acted = (r: AgentReply) => !!(r.act || r.confirm || (r as { confirmation?: unknown }).confirmation);

test("Part 5a: mishearings are fixed only when the chat state fits, never a number or an address", () => {
  const none = { cards: false, billOpen: false, confirmOpen: false };
  const cards = { ...none, cards: true };
  const confirm = { ...cards, confirmOpen: true };
  const bill = { ...cards, billOpen: true };
  assert.equal(fixHearing35("pioneer biryani", none), "paneer biryani");
  assert.equal(fixHearing35("doll makhani with butter nan", none), "dal makhani with butter naan");
  assert.equal(fixHearing35("something spacey with roadie", none), "something spicy with roti");
  assert.equal(fixHearing35("paneer ticker without rise", none), "paneer tikka without rice");
  assert.equal(fixHearing35("wedge only", none), "veg only");
  assert.equal(fixHearing35("potato wedges", none), undefined);
  assert.equal(fixHearing35("idly", none), "idli");
  assert.equal(fixHearing35("pe", none), undefined, "pay only with a bill open");
  assert.equal(fixHearing35("pe", bill), "pay");
  assert.equal(fixHearing35("council", cards), undefined, "cancel only with a confirm or bill open");
  assert.equal(fixHearing35("council it", confirm), "cancel it");
  assert.equal(fixHearing35("guess", cards), undefined, "yes only when a yes is expected");
  assert.equal(fixHearing35("guess play sit", confirm), "yes place it");
  assert.equal(fixHearing35("auto the first one", cards), "order the first one");
  assert.equal(fixHearing35("the first won", none), undefined, "one only after a list");
  assert.equal(fixHearing35("the first won", cards), "the first one");
  assert.equal(fixHearing35("deliver to 4 pioneer road", none), undefined, "an address is never re-read");
  assert.equal(fixHearing35("four paneer biryani", cards), undefined, "a quantity is never changed");
});

test("Part 5b: a line that trails off or is only fillers is unclear; a pause or a real line is not", () => {
  for (const s of ["woh wala... hmm", "umm I want the... the", "the uh", "umm woh... woh woh", "wait what was... hmm"]) assert.ok(trailsOff35(s), s);
  for (const s of ["paneer biryani", "that one", "yes", "order the first one", "kuch spicy chahiye"]) assert.ok(!trailsOff35(s), s);
  assert.deepEqual(heardOf({ type: "text", text: "x", viaVoice: true, voiceConfidence: 0.4 }), { viaVoice: true, voiceConfidence: 0.4 });
  assert.deepEqual(heardOf({ type: "text", text: "x", viaVoice: true, voiceConfidence: 2 }), { viaVoice: true });
  assert.deepEqual(heardOf({ type: "text", text: "x" }), {});
});

test("Part 5b: unclear speech is said back with one either/or question, never an order; after two tries, tap or type", async () => {
  const { say } = chat();
  const first = await say("burger");
  assert.ok(first.options?.length);
  const a = await say("woh wala... hmm");
  assert.ok(!acted(a), a.text);
  assert.equal(qn(a.text), 1, a.text);
  assert.match(a.text, /, or |, ya /, a.text);
  const b = await say("the uh");
  assert.ok(!acted(b) && qn(b.text) === 1, b.text);
  assert.notEqual(a.text, b.text);
  const c = await say("umm woh... woh");
  assert.match(c.text, /loud|Tap or type/i, c.text);
  assert.ok(!acted(c));
});

test("Part 5b/c: a spoken yes with low confidence at the confirm is asked again, never placed", async () => {
  const { say } = chat();
  await say("paneer biryani under 200");
  const conf = await say("order the first one");
  assert.ok(conf.confirm, conf.text);
  const r = await say("yes", { viaVoice: true, voiceConfidence: 0.3 });
  // Asked again (the confirm may be said again), never moved on to payment.
  assert.ok(!r.act && !/UPI|pay/i.test(r.text), r.text);
  assert.equal(qn(r.text), 1, r.text);
  // The same yes, heard clearly, moves on (the confirm was already shown).
  const ok = await say("yes", { viaVoice: true, voiceConfidence: 0.95 });
  assert.match(ok.text, /UPI|pay/i, ok.text);
});

test("Part 5: 'for two' or 'four' by voice is asked, never guessed; typed lines are read as before", async () => {
  const v = chat();
  const r = await v.say("biryani four two", { viaVoice: true, voiceConfidence: 0.9 });
  assert.match(r.text, /two, or four/i, r.text);
  assert.ok(!acted(r));
  const t = chat();
  const typed = await t.say("biryani for two");
  assert.ok(typed.options?.length, typed.text);
});

test("Part 5: Hinglish unclear speech gets a Hinglish either/or question", async () => {
  const { say } = chat();
  await say("biryani chahiye");
  const r = await say("umm woh... woh");
  assert.match(r.text, /kaunsa|inmein|ya /i, r.text);
  assert.ok(!acted(r) && qn(r.text) === 1, r.text);
});

// ---------------------------------------------------------------------------------------------------------------------
// Round 35 (quantity): one reader at every step. The same dish, kitchen and size; every change confirms the new total.
import { buyQty35, readQty35, wishQty35 } from "../src/qty35.ts";

const qtyOf = (r: AgentReply) => (r as { confirm?: { qty: number } }).confirm?.qty;

test("Quantity reader: absolute, relative, people and dish-name counts", () => {
  const abs = (s: string) => { const q = readQty35(s); return q?.kind === "abs" ? q.n : undefined; };
  for (const [s, n] of [["make it 3", 3], ["3 kar do", 3], ["3 of those", 3], ["teen chahiye", 3], ["do plate kar do", 2], ["teen plate kar do", 3], ["change it to 3", 3], ["quantity 3", 3], ["just one", 1], ["only one please", 1], ["sirf ek", 1], ["ek hi kar do", 1], ["make it just one", 1]] as const) assert.equal(abs(s), n, s);
  assert.deepEqual(readQty35("one more"), { kind: "add", n: 1 });
  assert.deepEqual(readQty35("ek aur"), { kind: "add", n: 1 });
  assert.deepEqual(readQty35("add one more of those"), { kind: "add", n: 1 });
  assert.deepEqual(readQty35("double it"), { kind: "times", n: 2 });
  assert.deepEqual(readQty35("do guna kar do"), { kind: "times", n: 2 });
  assert.deepEqual(readQty35("another one"), { kind: "another" });
  for (const s of ["for 3", "3 logon ke liye", "hum 3 log hain", "it's for 2 people"]) assert.equal(readQty35(s)?.kind, "people", s);
  assert.equal(readQty35("yes"), undefined);
  assert.equal(buyQty35("order 2 of the first one"), 2);
  assert.equal(buyQty35("pehla wala teen de do"), 3);
  assert.equal(buyQty35("order a couple of Jain Hakka Noodles"), 2);
  assert.equal(buyQty35("order Chicken 65"), undefined, "a number in a dish name is never a quantity");
  assert.equal(buyQty35("order the Corn and Cheese Jhol Momos (6 pcs)"), undefined, "a count in brackets is never a quantity");
  assert.equal(wishQty35("2 kebab please"), 2);
  assert.equal(wishQty35("3 logon ke liye"), undefined);
});

test("Quantity at the confirm: 'make it 3', 'only one', 'one more', 'double it' keep the same dish and kitchen", async () => {
  const { say } = chat();
  await say("momos");
  const c1 = await say("order the first one");
  assert.ok(c1.confirm, c1.text);
  const dish = /^(?:One|Ek) (.+?),/.exec(c1.text)?.[1] ?? "";
  const c3 = await say("make it 3");
  assert.equal(qtyOf(c3), 3, c3.text);
  assert.ok(c3.text.includes(dish.replace(/s$/, "")), c3.text);
  const one = await say("only one please");
  assert.equal(qtyOf(one), 1, one.text);
  const two = await say("one more");
  assert.equal(qtyOf(two), 2, two.text);
  const four = await say("double it");
  assert.equal(qtyOf(four), 4, four.text);
  assert.match(four.text, /₹[\d,]+/);
});

// Round 37 rewrite: r37 cards are one menu dish each (a menu combo is one dish), so there is no built two-dish card to
// double. The rule kept: "one more" on the confirm doubles what was confirmed and says the new total.
test("Quantity: 'one more' at the confirm doubles the confirmed dish, said in the confirm", async () => {
  const { say } = chat();
  await say("paneer curry with naan");
  const c1 = await say("order the first one");
  assert.ok(c1.confirm, c1.text);
  const two = await say("one more");
  assert.match(two.text, /^So that's two .+ for ₹/, two.text);
  assert.equal(qtyOf(two), 2);
});

test("After the bill opens: a quantity change closes it and confirms again; 'another one' is asked, never guessed", async () => {
  const { say } = chat();
  await say("thali");
  await say("I'll take the first one");
  const bill = await say("yes");
  assert.ok(bill.act || /UPI/.test(bill.text), bill.text);
  const ask = await say("another one");
  assert.match(ask.text, /One more of the same, or a different dish\?/, ask.text);
  assert.ok(!ask.act && !ask.confirm);
  const same = await say("same one");
  assert.equal(qtyOf(same), 2, same.text);
  const paid = await say("yes");
  assert.match(paid.text, /UPI/, paid.text);
});

test("Quantity in the buy: 'order 2 of the first one' is the first card on screen, times two", async () => {
  const { say } = chat();
  const list = await say("I want soup");
  const first = list.options![0]!;
  const r = await say("order 2 of the first one");
  assert.equal(qtyOf(r), 2, r.text);
  assert.ok(r.text.includes(first.dishes[0]!.name.replace(/\s*\(.*$/, "")), r.text);
});

test("'2 kebab please' is two kebabs, never a kebab plus another dish", async () => {
  const { say } = chat();
  const r = await say("2 kebab please");
  assert.ok(r.options?.length);
  assert.equal(r.options![0]!.dishes.length, 1, r.options![0]!.dishes.map((d) => d.name).join(" + "));
  const c = await say("order the first one");
  assert.equal(qtyOf(c), 2, c.text);
});

// ---------------------------------------------------------------------------
// Round 35 follow-ups (Steve): honest "light" reasons, cuisine capitals, Hinglish food types
// ---------------------------------------------------------------------------
import { lightLine } from "../src/light.ts";
import { cuisineCase } from "../src/convo.ts";
import { readFullMenu } from "@newworld/orders/menu";
const seedMenu = readFullMenu() as unknown as { restaurants: Array<{ dishes: Array<{ id: string; name: string; description: string }> }> };
const allDishes = new Map(seedMenu.restaurants.flatMap((r) => r.dishes).map((d) => [d.id, d]));
const DINNER = "2026-12-28T20:00:00+05:30";
/** Heavy-ingredient words a reply may say only when a shown dish's own name or description says them. */
function noInventedHeavy(r: AgentReply, label: string) {
  const menu = (r.options ?? []).flatMap((o) => o.dishes.map((d) => allDishes.get(d.dishId))).map((d) => `${d?.name ?? ""} ${d?.description ?? ""}`).join(" ").toLowerCase();
  for (const w of ["deep-fried", "no butter", "cream", "cheese"]) {
    if (r.text.toLowerCase().includes(w)) assert.ok(menu.includes(w.replace(/^no /, "")), `${label}: "${w}" said but no shown dish's menu text has it: ${r.text}`);
  }
}

test("Light: no inferred 'nothing deep-fried, no butter, cream or cheese'; the reason only on why, from menu facts", async () => {
  const { say } = chat(DINNER);
  const replies: Array<[string, AgentReply]> = [];
  for (const t of ["dinner", "something light", "Indian"]) replies.push([t, await say(t)]);
  for (const [t, r] of replies) {
    noInventedHeavy(r, t);
    assert.doesNotMatch(r.text, /Why light|Halka kyun/, `${t}: the light reason stays off the default reply`);
  }
  const why = await say("why this?");
  noInventedHeavy(why, "why this?");
  assert.match(why.text, /Why light: [^.]*(?:one portion|tagged)/, why.text);
  assert.doesNotMatch(why.text, /fried|butter|cream|cheese|calori|kcal/i);
  for (const t of ["something lighter", "kuch halka khana hai", "light food under 200"]) noInventedHeavy(await chat(DINNER).say(t), t);
});

test("lightLine says only what the menu states: the named form, the portion, its own tag", () => {
  const base = { description: "Spinach, garlic, butter-free.", tags: [] as string[], serves: 1, course: "main" as const };
  assert.equal(lightLine({ ...base, name: "Veg Steamed Momos", portion: "6 pcs" }), "Why light: steamed and one portion (6 pcs).");
  assert.equal(lightLine({ ...base, name: "Khichu", tags: ["light"] }), "Why light: one portion and tagged light on the menu.");
  assert.equal(lightLine({ ...base, name: "Tomato Soup", serves: 2 }), "Why light: a soup.");
  assert.equal(lightLine({ ...base, name: "Thing", serves: 2 }), "");
  assert.equal(lightLine(undefined), "");
});

test("Cuisine names take capitals in the 'No X, then' line", async () => {
  assert.equal(cuisineCase("indo-chinese"), "Indo-Chinese");
  assert.equal(cuisineCase("south indian"), "South Indian");
  assert.equal(cuisineCase("mushroom"), "mushroom");
  const { say } = chat(DINNER);
  for (const t of ["dinner", "something light", "Indian"]) await say(t);
  // Round 37 rewrite: the exclusion line is r37's ("Sure, no Chinese. …"); the rule kept is the capitals.
  assert.match((await say("no chinese")).text, /\bno (?:Indo-Chinese or )?Chinese\b/);
  const again = await say("no indo-chinese or chinese");
  assert.doesNotMatch(again.text, /\bindo\b(?!-)|No indo/i, again.text);
});

test("Hinglish food types and moods work like English: 'kuch X dikhao / chahiye / khana hai / mangwao'", async () => {
  const dish = (r: AgentReply) => (r.options ?? []).map((o) => o.dishes.map((d) => allDishes.get(d.dishId)?.name ?? "").join("+"));
  const sweet = await chat(DINNER).say("kuch sweet dikhao");
  assert.ok(sweet.options?.length, `bare 'kuch sweet dikhao' shows sweets: ${sweet.text}`);
  assert.doesNotMatch(sweet.text, /Kya khane ka mann hai/);
  const en = await chat(DINNER).say("show me something sweet");
  assert.deepEqual(dish(sweet), dish(en), "the same sweets as the English ask");
  const pea = await chat(DINNER).say("mujhe peanut allergy hai, kuch sweet dikhao");
  assert.deepEqual(dish(pea).slice(0, 1), dish(en).slice(0, 1), `a sweet, not the usual: ${pea.text}`);
  assert.doesNotMatch(pea.text, /usual|Biryani/i);
  assert.match(pea.text, /[Pp]eanut/, "the allergy is kept and said");
  for (const o of pea.options ?? []) for (const d of o.dishes) assert.doesNotMatch(`${allDishes.get(d.dishId)?.description}`, /peanut/i);
  for (const [hi, enAsk] of [["kuch sweet chahiye", "something sweet"], ["kuch halka khana hai", "something light"], ["kuch teekha chahiye", "something spicy"], ["kuch healthy dikhao", "something healthy"], ["kuch filling chahiye", "something filling"]] as const) {
    const a = await chat(DINNER).say(hi);
    const b = await chat(DINNER).say(enAsk);
    assert.ok(a.options?.length, `${hi}: ${a.text}`);
    assert.deepEqual(dish(a)[0], dish(b)[0], `${hi} picks what '${enAsk}' picks`);
  }
  for (const t of ["kuch thanda mangwao", "kuch thanda peena hai"]) {
    const r = await chat(DINNER).say(t);
    assert.doesNotMatch(r.text, /complaint|Maaf/i, `${t} is an ask, not a complaint: ${r.text}`);
    assert.ok(r.options?.length, t);
  }
  const garam = await chat(DINNER).say("kuch garam chahiye");
  assert.ok(garam.options?.length, `kuch garam: ${garam.text}`);
  const late = await chat(DINNER).say("last time khana thanda aaya tha");
  assert.match(late.text, /complaint|Maaf/i, "a past cold order is still a complaint");
});

test("Hinglish number words are quantities, checked before any yes: 'do kar do' is 2, never a yes", async () => {
  const { isAffirm } = await import("../src/state.ts");
  const { readQty35 } = await import("../src/qty35.ts");
  for (const s of ["do kar do", "do kardo", "teen chahiye", "do plate", "chaar de do", "paanch dena", "do wale", "dus karo", "ek aur kar do", "do aur"]) {
    assert.ok(readQty35(s), `${s} is a quantity`);
    assert.equal(isAffirm(s), false, `${s} is never a yes`);
  }
  assert.deepEqual(readQty35("do aur"), { kind: "add", n: 2 });
  assert.deepEqual(readQty35("ek aur kar do"), { kind: "add", n: 1 });
  assert.deepEqual(readQty35("dus karo"), { kind: "abs", n: 10 });
  assert.equal(readQty35("do"), undefined, "a bare 'do' only where the caller allows it");
  assert.deepEqual(readQty35("do", { bareDo: true }), { kind: "abs", n: 2 });
  for (const s of ["kar do", "haan kar do", "order kar do", "do it", "ok do it"]) {
    assert.equal(readQty35(s, { bareDo: true }), undefined, `${s} has no quantity`);
    assert.ok(isAffirm(s), `${s} stays a yes`);
  }

  const lineQty = qtyOf;
  for (const [said, n] of [["do kar do", 2], ["do", 2], ["do wale", 2], ["ek aur kar do", 2], ["do aur", 3], ["teen kar do", 3]] as const) {
    const { say } = chat(DINNER);
    await say("kuch sweet dikhao");
    const first = await say("pehla wala");
    // Round 37 rewrite: the first sweet comes from r37's ranking (fit, rating, orders, price), not a fixed dish name;
    // the rule kept is "the same dish as the confirm".
    const dishName = (first as { confirm?: { dishes?: Array<{ name: string }> } }).confirm?.dishes?.[0]?.name ?? first.text.match(/^Ek (.+?), total/)?.[1] ?? "";
    const r = await say(said);
    assert.ok(r.act?.kind !== "pay" && !(r.act?.kind === "order" && r.act.pay) && !/UPI se pay|Badhiya/.test(r.text), `${said}: a fresh confirm, not the bill: ${r.text}`);
    assert.equal(lineQty(r), n, `${said}: quantity ${n}`);
    assert.ok(dishName && r.text.includes(dishName.replace(/\s*\([^)]*\)$/, "")), `${said}: same dish (${dishName}): ${r.text}`);
    const yes = await say("haan");
    assert.match(yes.text, /UPI/, `${said}: a yes after the new confirm opens the bill`);
  }
  for (const said of ["kar do", "haan kar do", "order kar do", "do it"]) {
    const { say } = chat(DINNER);
    await say("kuch sweet dikhao");
    await say("pehla wala");
    assert.match((await say(said)).text, /UPI/, `${said} is a yes`);
  }
  // With the bill open: "do kar do" closes it and confirms 2 again; nothing is paid.
  const { say } = chat(DINNER);
  await say("kuch sweet dikhao");
  await say("pehla wala");
  await say("haan");
  const again = await say("do kar do");
  assert.equal(lineQty(again), 2, again.text);
  assert.doesNotMatch(again.text, /request bhej di|approve/i);
});

test("Number words behave like digits with cards shown and nothing picked; a number is never off-topic", async () => {
  const brief = (r: AgentReply) => `${r.text} | qty ${qtyOf(r)}`;
  for (const [setup, word, digit] of [
    [["kuch sweet dikhao", "aur dikhao"], "do kar do", "2 kar do"],
    [["biryani"], "do chahiye", "2 chahiye"],
    [["biryani"], "teen chahiye", "3 chahiye"],
    [["biryani"], "do", "2"],
    [["kuch sweet dikhao"], "do aur", "2 aur"],
  ] as const) {
    const a = chat(DINNER), b = chat(DINNER);
    for (const t of setup) { await a.say(t); await b.say(t); }
    const ra = await a.say(word);
    const rb = await b.say(digit);
    assert.doesNotMatch(ra.text, /only help with food|outside my kitchen/i, `${word}: ${ra.text}`);
    assert.equal(brief(ra), brief(rb), `${word} answers as ${digit} does`);
  }
  const { say } = chat(DINNER);
  await say("biryani");
  const two = await say("do kar do");
  assert.equal(qtyOf(two), 2, two.text);
  assert.doesNotMatch((await chat(DINNER).say("what is 2 plus 2")).text, /^(?:One|Ek|Do|Two) /, "maths stays off-topic");
});

test("'N plate(s)' is always a quantity: with cards and no pick, the top card times N, never people or a new search", async () => {
  const { platesQty35 } = await import("../src/qty35.ts");
  assert.equal(platesQty35("chaar plate"), 4);
  assert.equal(platesQty35("paanch plate kar do"), 5);
  assert.equal(platesQty35("four plates"), 4);
  for (const [setup, said, n] of [[["biryani", "aur dikhao"], "paanch plate kar do", 5], [["show me noodles", "show me more"], "four plates", 4], [["mujhe sandwich khana hai", "aur dikhao"], "chaar plate", 4]] as const) {
    const { say } = chat(DINNER);
    await say(setup[0]);
    const more = await say(setup[1]);
    const top = more.options?.[0];
    const r = await say(said);
    assert.equal(qtyOf(r), n, `${said}: ${r.text}`);
    assert.doesNotMatch(r.text, /logon ke liye|for \d people/i, `${said}: never people`);
    const name = top ? top.headline.replace(/\s*\(.*$/, "").replace(/s$/, "") : "";
    assert.ok(!name || r.text.includes(name.split(" + ")[0]!), `${said}: the top card (${name}): ${r.text}`);
  }
});

test("Plates with nothing on screen store nothing and ask; a group card is never multiplied quietly; big orders are checked", async () => {
  const LATE35 = "2026-12-30T01:30:00+05:30";
  // 1. "chaar plate" with no card: asked, and the next search is for one.
  {
    const { say } = chat(LATE35);
    await say("momos");
    await say("aur dikhao");
    assert.match((await say("chaar plate")).text, /^Chaar plate kis cheez ki\?$/);
    const dal = await say("dal fry");
    for (const o of dal.options ?? []) assert.doesNotMatch(o.headline, /for 4/i);
    assert.ok((dal.options ?? []).every((o) => o.dishes.every((d) => d.qty <= 2)), "not sized for 4");
  }
  // 2. Round 37 rewrite: r37 builds no group cards (every card is one menu dish), so there is no group card to multiply.
  // The rule kept: the party size is heard and never guessed into an order; "do chahiye" on a dish card confirms 2 of
  // that dish, said back, and nothing is placed until a yes.
  {
    const { say } = chat(LATE35);
    const p = await say("for 4 people");
    assert.ok(!acted(p) && qn(p.text) === 1, p.text);
    await say("dal fry");
    const q = await say("do chahiye");
    assert.equal(qtyOf(q), 2, q.text);
    assert.ok(!q.act && !(q as { confirmation?: unknown }).confirmation, `a confirm question only, nothing placed: ${q.text}`);
  }
  // 3. A line over 10, or 3x the last confirm: the confirm says "Just to check"; a yes takes that number; an add keeps it.
  {
    const { say } = chat();
    await say("dosa chahiye");
    await say("pehla wala order karo");
    const five = await say("paanch kar do");
    assert.match(five.text, /^Ek baar check kar loon: /, five.text);
    assert.equal(qtyOf(five), 5);
    // Round 37 rewrite: adding a second item at the confirm ("ek drink bhi add karo") was the deleted add-on path
    // (r30); r37 confirms one dish per order. The rule kept: the checked number is what a yes places.
    assert.match((await say("haan")).text, /UPI/);
  }
});
