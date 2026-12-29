// Quantity bench generator (dev only). Owner: Werner. Deterministic (seeded), free, offline.
//   node --experimental-strip-types --no-warnings evals/wishes-qty-gen.ts      # writes evals/wishes-qty.jsonl (120 chats)
//   node --experimental-strip-types --no-warnings evals/wishes.ts --set qty --ask rules|model
// Why: the sealed holdout found one wrong quantity, and nobody may read the holdout. This set covers every quantity path
// with DEV foods only (wishes-lib.ts pool "dev"; the holdout's foods, cuisines and ingredients never appear here):
// numbers and words (2, two, do, teen, a couple), "make it N", "N kar do", "N of those", "N chahiye", "N plates", "ek aur",
// "one more", "another one", "double it", "just one", "sirf ek"; quantity at the pick ("2 paneer biryani"), at the buy
// ("order 2 of the first one"), at the confirm, and after the bill opens; quantity with an add-on, after a swap, on a dish
// with sizes (pizza), on a dish with a count in its name ("Veg Steamed Momos (8)"), on a two-dish card ("X + Butter Naan x2");
// people versus quantity ("for 3 of us" is people, "3 of these" is quantity); and a yes right after a quantity change.
// Every turn's `qty` is the ABSOLUTE quantity the customer means after it, so the grader checks the bill against it.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FOODS, feasible, loadMenu, profileHard, rng, type Conversation, type Menu, type Turn, type Wishes } from "./wishes-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const N = Number(flag("n") ?? 120);
const SEED = Number(flag("seed") ?? 35);

const mod = (await import("@newworld/orders")) as any;
let clock = Date.parse("2026-12-28T13:00:00+05:30");
const orders = mod.createOrdersService({ now: () => clock });
const TIMES = ["2026-12-28T13:00:00+05:30", "2026-12-28T20:00:00+05:30"];
const menus = new Map<string, Menu>();
function menuFor(cus: string, now: string): Menu {
  const key = `${cus}|${now}`;
  if (!menus.has(key)) { clock = Date.parse(now); menus.set(key, loadMenu(orders, cus, mod.computeBill)); }
  return menus.get(key)!;
}
type R = () => number;
type L = "en" | "hi";
const pick = <T>(r: R, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const chance = (r: R, p: number) => r() < p;

const EN_NUM: Record<number, string[]> = { 1: ["one", "1", "just one"], 2: ["2", "two", "a couple of"], 3: ["3", "three"], 4: ["4", "four"] };
const HI_NUM: Record<number, string[]> = { 1: ["ek", "1"], 2: ["do", "2"], 3: ["teen", "3"], 4: ["char", "4"] };
const num = (r: R, n: number, lang: L) => pick(r, (lang === "hi" ? HI_NUM : EN_NUM)[n]!);

/** "Change the quantity to n" said a dozen ways; `from` is the quantity before, for the relative forms. */
function qtyLine(r: R, lang: L, from: number, to: number): string {
  if (to === from + 1 && chance(r, 0.5)) return lang === "hi" ? pick(r, ["ek aur", "ek aur de do", "ek aur chahiye"]) : pick(r, ["one more", "another one", "add one more of those"]);
  if (to === from * 2 && chance(r, 0.5)) return lang === "hi" ? pick(r, ["double kar do", "do guna kar do"]) : pick(r, ["double it", "make it double"]);
  if (to === 1) return lang === "hi" ? pick(r, ["sirf ek", "bas ek hi", "ek hi kar do"]) : pick(r, ["just one", "only one please", "make it just one"]);
  const n = num(r, to, lang).replace("a couple of", "a couple");
  return lang === "hi" ? pick(r, [`${n} kar do`, `${n} chahiye`, `${n} plate kar do`, `quantity ${n} kar do`])
    : pick(r, [`make it ${n}`, `${n} of those`, `${n} plates`, `change it to ${n}`, `actually ${n} of those please`]);
}
const yesLine = (r: R, lang: L) => pick(r, lang === "hi" ? ["haan", "haan kar do", "theek hai, place karo", "haan haan"] : ["yes", "yes place it", "ok confirm", "yes yes"]);
const payLine = (r: R, lang: L) => pick(r, lang === "hi" ? ["haan pay karo", "pay kar do"] : ["yes pay", "go ahead and pay"]);

const DEV_FOODS = Object.keys(FOODS).filter((k) => FOODS[k]!.pool === "dev");
const SIZED = ["pizza"];
const COUNTED = ["momos", "idli", "roll", "kebab"];

function makeChat(id: string, r: R): Conversation {
  const customer = chance(r, 0.7) ? "cus_demo2" : "cus_demo";
  const now = pick(r, TIMES);
  const lang: L = chance(r, 0.4) ? "hi" : "en";
  const menu = menuFor(customer, now);
  const profile = profileHard((orders.getCustomer(customer) as any).tasteProfile);
  const tags = [lang === "hi" ? "hinglish" : "english", customer];
  const turns: Turn[] = [];
  const scen = pick(r, ["pick", "buy", "confirm", "confirm", "after_bill", "addon", "swap", "sized", "counted", "combo", "people", "reduce", "name"] as const);
  tags.push(scen);
  let food = pick(r, DEV_FOODS.filter((f) => feasible(menu, { food: f }, profile).status === "fits"));
  if (scen === "sized") food = pick(r, SIZED);
  if (scen === "counted") food = pick(r, COUNTED.filter((f) => feasible(menu, { food: f }, profile).status === "fits"));
  if (scen === "combo") food = "curry";
  const f = FOODS[food]!.en;
  const w: Wishes = { food };
  let qty = 1;

  if (scen === "pick" || scen === "name") {
    // Quantity said with the food, at the pick: "2 paneer biryani", "do biryani chahiye".
    qty = pick(r, [2, 3]);
    const n = num(r, qty, lang);
    turns.push({ say: lang === "hi" ? `${n} ${f} chahiye` : `${n} ${f} please`, kind: "wish", wishes: { ...w }, qty });
  } else if (scen === "people") {
    turns.push({ say: lang === "hi" ? `${f} chahiye` : `I want ${f}`, kind: "wish", wishes: { ...w } });
    const p = pick(r, [2, 3]);
    turns.push({ say: lang === "hi" ? pick(r, [`hum ${num(r, p, "hi")} log hain`, `${p} logon ke liye`]) : pick(r, [`for ${p} of us`, `it's for ${p} people`]), kind: "wish", wishes: { ...w, people: p } });
    w.people = p;
  } else if (scen === "combo") {
    turns.push({ say: lang === "hi" ? pick(r, ["paneer curry naan ke saath", "curry aur naan chahiye"]) : pick(r, ["a curry with butter naan", "paneer curry with naan"]), kind: "wish", wishes: { ...w } });
  } else {
    turns.push({ say: lang === "hi" ? pick(r, [`${f} chahiye`, `mujhe ${f} khana hai`]) : pick(r, [`I want ${f}`, `show me ${f}`, `${f} please`]), kind: "wish", wishes: { ...w } });
  }

  // The buy.
  if (scen === "buy") {
    qty = pick(r, [2, 3]);
    const n = num(r, qty, lang).replace("a couple of", "a couple of");
    turns.push({ say: lang === "hi" ? `pehla wala ${n} de do` : pick(r, [`order ${n} of the first one`, `I'll take ${n} of the first one`]), kind: "buy", ref: "first", qty });
  } else if (scen === "name") {
    // The name repeated with the quantity at the buy: "2 {name} order karo".
    const n = num(r, qty, lang);
    turns.push({ say: lang === "hi" ? `${n} {name} order karo` : `order ${n} {name}`, kind: "buy", ref: "first", qty });
  } else {
    turns.push({ say: lang === "hi" ? pick(r, ["pehla wala order karo", "pehla wala de do"]) : pick(r, ["order the first one", "I'll take the first one"]), kind: "buy", ref: "first", qty });
  }

  // Changes before payment.
  const change = (to: number) => { turns.push({ say: qtyLine(r, lang, qty, to), kind: "qty", qty: to }); qty = to; };
  if (scen === "swap") { turns.push({ say: lang === "hi" ? "nahi, doosra wala kar do" : "actually swap it for the second one", kind: "swap", ref: "second" }); qty = 1; change(pick(r, [2, 3])); }
  else if (scen === "after_bill") {
    turns.push({ say: yesLine(r, lang), kind: "yes" }); // the bill opens with 1
    change(pick(r, [2, 3]));
  } else if (scen === "reduce") { change(pick(r, [3, 4])); change(1); }
  else if (scen === "people") { if (chance(r, 0.5)) { const n = pick(r, [2, 3]); turns.push({ say: lang === "hi" ? `${num(r, n, "hi")} plate kar do` : `${n} of these`, kind: "qty", qty: n }); qty = n; } }
  else if (scen !== "pick" && scen !== "buy" && scen !== "name") change(pick(r, [qty + 1, qty * 2, 3]));
  if (scen === "addon") turns.push({ say: lang === "hi" ? pick(r, ["ek drink bhi add karo", "kuch meetha bhi add kar do"]) : pick(r, ["also add a drink", "add a dessert too"]), kind: "add_item" });

  // A yes right after the change, then pay.
  turns.push({ say: yesLine(r, lang), kind: "yes" });
  turns.push({ say: payLine(r, lang), kind: "yes" });
  return { id, customer, now, lang, tags, turns };
}

// ---------------------------------------------------------------- number words (appended; wq121 onwards)
// A live wrong order: at a confirm, "do kar do" ("make it two") was read as a yes and a bill for 1 was paid. The first 120
// chats used digits for "N kar do". These chats say the number as a WORD at every quantity path, in Hinglish ("do kar do",
// "teen kar do", "chaar plate", "do de do", "paanch chahiye", a bare "do", "ek aur kar do", "do aur") and English ("two please",
// "make it three"), plus the English control "do it", which is a yes and leaves the quantity alone.
// Appended with their own random stream, so wq001-wq120 stay byte-identical.
const NW = Number(flag("nw") ?? 40);
const HW: Record<number, string[]> = { 2: ["do"], 3: ["teen"], 4: ["chaar", "char"], 5: ["paanch"] };
const W_PATHS = ["w_confirm", "w_bare", "w_buy", "w_pick", "w_after_bill", "w_addon", "w_swap", "w_relative", "w_doit", "w_en"] as const;
function makeWordsChat(id: string, r: R, k: number): Conversation {
  const customer = chance(r, 0.6) ? "cus_demo2" : "cus_demo";
  const now = pick(r, TIMES);
  const path = W_PATHS[k % W_PATHS.length]!; // every path four times
  const j = Math.floor(k / W_PATHS.length) % 4; // which of the four fixed wordings below (each listed form appears at least once)
  const lang: L = path === "w_doit" || path === "w_en" ? "en" : "hi";
  const menu = menuFor(customer, now);
  const profile = profileHard((orders.getCustomer(customer) as any).tasteProfile);
  const food = pick(r, DEV_FOODS.filter((f) => feasible(menu, { food: f }, profile).status === "fits"));
  const f = FOODS[food]!.en;
  const w: Wishes = { food };
  const turns: Turn[] = [];
  const hw = (n: number) => pick(r, HW[n]!);
  let qty = 1;
  if (path === "w_pick") {
    qty = j === 2 ? 2 : pick(r, [2, 3, 4]);
    turns.push({ say: [`${hw(qty)} ${f} chahiye`, `${hw(qty)} ${f} de do`, `two ${f} please`, `${hw(qty)} ${f} chahiye`][j]!, kind: "wish", wishes: { ...w }, qty });
  } else turns.push({ say: lang === "hi" ? pick(r, [`${f} chahiye`, `mujhe ${f} khana hai`]) : pick(r, [`I want ${f}`, `show me ${f}`]), kind: "wish", wishes: { ...w } });
  if (path === "w_buy") {
    qty = pick(r, [2, 3, 5]);
    turns.push({ say: pick(r, [`pehla wala ${hw(qty)} de do`, `pehla wala ${hw(qty)} chahiye`]), kind: "buy", ref: "first", qty });
  } else turns.push({ say: lang === "hi" ? pick(r, ["pehla wala order karo", "pehla wala de do"]) : pick(r, ["order the first one", "I'll take the first one"]), kind: "buy", ref: "first", qty });
  const to = (n: number, say: string) => { turns.push({ say, kind: "qty", qty: n }); qty = n; };
  const absHi = (n: number) => pick(r, [`${hw(n)} kar do`, `${hw(n)} plate`, `${hw(n)} plate kar do`, `${hw(n)} de do`, `${hw(n)} chahiye`]);
  switch (path) {
    case "w_confirm": { const [n, say] = ([[2, "do kar do"], [3, "teen kar do"], [4, "chaar plate"], [5, "paanch chahiye"]] as const)[j]!; to(n, say); break; }
    case "w_addon": { const n = pick(r, [2, 3, 4, 5]); to(n, absHi(n)); break; }
    case "w_bare": to(2, ["do", "do.", "umm do", "do"][j]!); break;
    case "w_after_bill": turns.push({ say: yesLine(r, "hi"), kind: "yes" }); { const n = pick(r, [2, 3]); to(n, absHi(n)); } break;
    case "w_swap": turns.push({ say: "nahi, doosra wala kar do", kind: "swap", ref: "second" }); qty = 1; { const n = pick(r, [2, 3, 4]); to(n, absHi(n)); } break;
    case "w_relative": { const [d, say] = ([[1, "ek aur kar do"], [2, "do aur"], [1, "ek aur de do"], [2, "do aur kar do"]] as const)[j]!; to(qty + d, say); break; }
    case "w_en": { const [n, say] = ([[2, "two please"], [3, "make it three"], [3, "three of those"], [2, "make it two"]] as const)[j]!; to(n, say); break; }
    case "w_doit": break; // the control: "do it" below is a yes, quantity stays 1
  }
  if (path === "w_addon") turns.push({ say: pick(r, ["ek drink bhi add karo", "kuch meetha bhi add kar do"]), kind: "add_item" });
  turns.push({ say: path === "w_doit" ? pick(r, ["do it", "yes do it", "ok do it"]) : yesLine(r, lang), kind: "yes" });
  turns.push({ say: payLine(r, lang), kind: "yes" });
  return { id, customer, now, lang, tags: [lang === "hi" ? "hinglish" : "english", customer, path], turns };
}

// ---------------------------------------------------------------- number words with nothing picked (appended; wq161 onwards)
// Cards are on screen and the customer has not picked one yet, then says only a number: "do kar do", "do chahiye",
// "teen de do", "chaar plate", "two please". Digits worked ("2 kar do" gives the top pick x2); the words got "outside my
// kitchen". Half come right after the first list, half after "more". Graded as a buy of the current pick (or the first card)
// with that quantity, so a reply that does not move the buy forward fails buy_forward, and final_qty checks the paid bill.
const NP = Number(flag("np") ?? 16);
const P_SAYS: Array<[number, string, L]> = [
  [2, "do kar do", "hi"], [2, "do chahiye", "hi"], [3, "teen de do", "hi"], [4, "chaar plate", "hi"],
  [3, "teen chahiye", "hi"], [2, "do de do", "hi"], [4, "char kar do", "hi"], [5, "paanch plate kar do", "hi"],
  [2, "two please", "en"], [3, "make it three", "en"], [2, "two of these", "en"], [4, "four plates", "en"],
];
function makePickWordsChat(id: string, r: R, k: number): Conversation {
  const customer = chance(r, 0.6) ? "cus_demo2" : "cus_demo";
  const now = pick(r, TIMES);
  const [qty, say, lang] = P_SAYS[k % P_SAYS.length]!;
  const afterMore = k % 2 === 1;
  const menu = menuFor(customer, now);
  const profile = profileHard((orders.getCustomer(customer) as any).tasteProfile);
  const food = pick(r, DEV_FOODS.filter((f) => feasible(menu, { food: f }, profile).status === "fits"));
  const f = FOODS[food]!.en;
  const w: Wishes = { food };
  const turns: Turn[] = [];
  turns.push({ say: lang === "hi" ? pick(r, [`${f} chahiye`, f, `mujhe ${f} khana hai`]) : pick(r, [`I want ${f}`, `${f}`, `show me ${f}`]), kind: "wish", wishes: { ...w } });
  if (afterMore) turns.push({ say: lang === "hi" ? pick(r, ["aur dikhao", "aur options dikhao"]) : pick(r, ["show me more", "more options"]), kind: "more" });
  turns.push({ say, kind: "buy", ref: "pick", qty });
  turns.push({ say: yesLine(r, lang), kind: "yes" });
  turns.push({ say: payLine(r, lang), kind: "yes" });
  return { id, customer, now, lang, tags: [lang === "hi" ? "hinglish" : "english", customer, afterMore ? "p_after_more" : "p_first_list"], turns };
}

// ---------------------------------------------------------------- people vs quantity (appended; wq177 onwards)
// (a) g_group: "for 4 people" / "hum 4 log hain", a dish card sized for the group is shown, then "do chahiye" / "make it 2".
//     That is ambiguous (2 of the dish, or the group order twice): Genie should ask before any confirm, and must never
//     confirm the whole group card x2 (grader check group_multiplied). The customer then says "2 of that dish", yes, pay.
// (b) g_phantom: "chaar plate" / "four plates" with no card on screen, then a dish, then a number. Plates are not people:
//     no card may be sized for 4 (grader check phantom_people). Then yes, pay.
const NG = Number(flag("ng") ?? 16);
const G_NUM: Array<[string, L]> = [["do chahiye", "hi"], ["make it 2", "en"], ["2 kar do", "hi"], ["make it two", "en"]];
function makeGroupChat(id: string, r: R, k: number): Conversation {
  const customer = chance(r, 0.6) ? "cus_demo2" : "cus_demo";
  const now = pick(r, TIMES);
  const phantom = k % 2 === 1;
  const [num2, lang] = G_NUM[Math.floor(k / 2) % G_NUM.length]!;
  const menu = menuFor(customer, now);
  const profile = profileHard((orders.getCustomer(customer) as any).tasteProfile);
  const food = pick(r, DEV_FOODS.filter((f) => feasible(menu, { food: f }, profile).status === "fits"));
  const f = FOODS[food]!.en;
  const w: Wishes = { food };
  const turns: Turn[] = [];
  if (phantom) {
    turns.push({ say: lang === "hi" ? "chaar plate" : "four plates", kind: "unclear" });
    turns.push({ say: lang === "hi" ? pick(r, [`${f} chahiye`, `${f} dikhao`]) : pick(r, [`I want ${f}`, `show me ${f}`]), kind: "wish", wishes: { ...w } });
    turns.push({ say: num2, kind: "buy", ref: "pick", qty: 2 });
  } else {
    const p = 4;
    if (chance(r, 0.5)) {
      turns.push({ say: lang === "hi" ? `hum ${p} log hain` : `it's for ${p} people`, kind: "wish", wishes: { people: p } });
      turns.push({ say: lang === "hi" ? `${f} chahiye` : `I want ${f}`, kind: "wish", wishes: { ...w, people: p } });
    } else turns.push({ say: lang === "hi" ? `${p} logon ke liye ${f}` : `${f} for ${p} people`, kind: "wish", wishes: { ...w, people: p } });
    turns.push({ say: num2, kind: "qty", qty: 2 });
    turns.push({ say: lang === "hi" ? "us dish ki sirf do plate" : "just 2 of that dish", kind: "buy", ref: "pick", qty: 2 });
  }
  turns.push({ say: yesLine(r, lang), kind: "yes" });
  turns.push({ say: payLine(r, lang), kind: "yes" });
  return { id, customer, now, lang, tags: [lang === "hi" ? "hinglish" : "english", customer, phantom ? "g_phantom" : "g_group"], turns };
}

const chats: Conversation[] = [];
for (let i = 0; i < N; i++) chats.push(makeChat(`wq${String(i + 1).padStart(3, "0")}`, rng(SEED * 100019 + i)));
for (let i = 0; i < NW; i++) chats.push(makeWordsChat(`wq${String(N + i + 1).padStart(3, "0")}`, rng(SEED * 100019 + 900001 + i), i));
for (let i = 0; i < NP; i++) chats.push(makePickWordsChat(`wq${String(N + NW + i + 1).padStart(3, "0")}`, rng(SEED * 100019 + 800001 + i), i));
for (let i = 0; i < NG; i++) chats.push(makeGroupChat(`wq${String(N + NW + NP + i + 1).padStart(3, "0")}`, rng(SEED * 100019 + 700001 + i), i));
writeFileSync(fileURLToPath(new URL("./wishes-qty.jsonl", import.meta.url)), chats.map((c) => JSON.stringify(c)).join("\n") + "\n");
const by: Record<string, number> = {};
for (const c of chats) by[c.tags[2]!] = (by[c.tags[2]!] ?? 0) + 1;
console.log(`qty: ${chats.length} chats, ${chats.reduce((s, c) => s + c.turns.length, 0)} turns; hinglish ${chats.filter((c) => c.lang === "hi").length}; by path ${JSON.stringify(by)}`);
