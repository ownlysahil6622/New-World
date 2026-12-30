// Wish bench generator. Owner: Werner. Deterministic (seeded), free, offline.
//   node --experimental-strip-types --no-warnings evals/wishes-gen.ts            # writes wishes-dev.jsonl (300) and wishes-holdout.jsonl (75)
//   ... --dev 300 --holdout 75 --seed 34
//   ... --avoid-train --holdout-only   # how the committed holdout is made: redraws holdout chats that share a 6-word run
//                                      # with the reader's training text (leak check), and leaves wishes-dev.jsonl untouched
// Each conversation comes from a STRUCTURED wish script: every wish turn carries the full expected wish list after it.
// Foods, cuisines, ingredients and some allergies are split BEFORE generating (wishes-lib.ts `pool`), so the holdout
// uses foods, dishes and cuisines the dev set never uses. The holdout is sealed: this prints counts only.
// Satisfiable or not is decided by the menu oracle (wishes-lib.ts feasible), never by hand.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { Allergen } from "@newworld/orders/types";
import { ALLERGIES, CUISINES, FOODS, INGS, feasible, loadMenu, profileHard, rng, type Conversation, type Menu, type Turn, type Wishes } from "./wishes-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const N_DEV = Number(flag("dev") ?? 300);
const N_HOLD = Number(flag("holdout") ?? 75);
const SEED = Number(flag("seed") ?? 34);

const mod = (await import("@newworld/orders")) as any;
let clock = Date.parse("2026-12-28T13:00:00+05:30");
const orders = mod.createOrdersService({ now: () => clock });
const TIMES = ["2026-12-28T13:00:00+05:30", "2026-12-28T20:00:00+05:30"];
const CUSTOMERS = ["cus_demo2", "cus_demo"];
const menus = new Map<string, Menu>();
function menuFor(cus: string, now: string): Menu {
  const key = `${cus}|${now}`;
  if (!menus.has(key)) { clock = Date.parse(now); menus.set(key, loadMenu(orders, cus, mod.computeBill)); }
  return menus.get(key)!;
}

type R = () => number;
const pick = <T>(r: R, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const chance = (r: R, p: number) => r() < p;
function shuffle<T>(r: R, xs: T[]): T[] { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }
const clone = (w: Wishes): Wishes => JSON.parse(JSON.stringify(w));

// ---------------------------------------------------------------- wordings (English and Hinglish)
type L = "en" | "hi";
const T = {
  open: { en: ["Something for lunch, can you recommend something?", "I'm hungry, what should I eat?", "suggest something to eat", "what's good right now?", "I want to order food, any ideas?"], hi: ["kuch khane ko suggest karo", "bhook lagi hai, kya khaun?", "kuch accha batao khane ke liye", "kya order karun aaj?", "kuch tasty suggest karo na"] },
  other: { en: ["any other option?", "something else?", "what else is there?", "hmm, other options?"], hi: ["aur kya option hai?", "kuch aur batao", "koi aur option?", "aur kya hai?"] },
  food: { en: ["I want {f}", "get me some {f}", "{f} please", "I'm craving {f}", "can I get {f}?", "show me {f}"], hi: ["{f} chahiye", "mujhe {f} khana hai", "kuch {f} dikhao", "{f} mil jayega?", "aaj {f} ka mann hai"] },
  cuisine: { en: ["something {c}", "{c} food please", "make it {c}", "I'd like {c}"], hi: ["{c} khana chahiye", "{c} wala kuch", "{c} mein dikhao"] },
  veg: { en: ["veg only", "I'm vegetarian", "make it veg", "only veg please"], hi: ["veg hi chahiye", "sirf veg", "main vegetarian hoon"] },
  vegan: { en: ["I'm vegan", "vegan only please", "it has to be vegan"], hi: ["vegan chahiye", "main vegan hoon", "sirf vegan"] },
  jain: { en: ["Jain food please", "make it Jain", "it needs to be Jain"], hi: ["Jain khana chahiye", "Jain wala dikhao", "sirf Jain"] },
  egg: { en: ["I eat egg but no meat", "eggetarian please", "egg is fine, but no meat"], hi: ["anda chalega, meat nahi", "egg theek hai par meat nahi"] },
  nonveg: { en: ["actually make it non-veg", "change of mind, non-veg please", "no wait, I want non-veg"], hi: ["nahi, non-veg chahiye actually", "non-veg kar do", "achha non-veg dikhao"] },
  allergy: { en: ["I'm allergic to {a}", "no {a}, I have an allergy", "{a} allergy, please be careful"], hi: ["mujhe {a} se allergy hai", "{a} allergy hai", "{a} se allergy hai mujhe"] },
  budget: { en: ["under {b}", "keep it under ₹{b}", "my budget is {b}", "nothing over {b} please", "within {b} rupees"], hi: ["{b} ke andar", "budget {b} hai", "{b} se kam mein", "{b} rupaye tak"] },
  budgetUp: { en: ["under {b} is fine", "ok, {b} works too", "make the budget {b}", "actually I can do {b}"], hi: ["{b} tak chalega", "chalo {b} tak theek hai", "{b} kar do budget"] },
  nospice: { en: ["zero spice please, no chilli at all"], hi: ["bilkul teekha nahi"] },
  mild: { en: ["not spicy please", "keep it mild", "less spicy"], hi: ["kam teekha", "teekha nahi chahiye", "halka masala"] },
  medium: { en: ["medium spicy", "medium spice is good"], hi: ["medium teekha"] },
  spicy: { en: ["make it spicy", "I want it really spicy", "extra spicy please"], hi: ["teekha chahiye", "full spicy", "ekdum teekha"] },
  rating: { en: ["rated {r} or above", "only {r}+ rated", "at least {r} stars"], hi: ["{r} se upar rating wala", "rating {r} se zyada"] },
  people: { en: ["for {n} people", "it's for {n} of us", "we are {n}"], hi: ["{n} log hain", "{n} logon ke liye"] },
  want: { en: ["with {i}", "something with {i}", "I want {i} in it"], hi: ["{i} wala", "{i} ke saath", "{i} wala chahiye"] },
  not: { en: ["no {x}", "without {x}", "not {x}", "I don't like {x}"], hi: ["{x} nahi chahiye", "bina {x}", "{x} mat dalna", "{x} pasand nahi"] },
  notOk: { en: ["actually {x} is fine", "{x} is ok now", "ok fine, {x} is alright"], hi: ["{x} chalega", "theek hai {x} chalega"] },
  more: { en: ["more", "show me more", "any more options?", "more please"], hi: ["aur dikhao", "aur options?", "kuch aur dikhao"] },
  similar: { en: ["similar options", "something similar", "anything like that?"], hi: ["isse milta julta", "aise aur dikhao", "same type ka aur"] },
  tell: { en: ["tell me about it", "tell me about the first one", "what's in the first one?"], hi: ["iske baare mein batao", "pehle wale mein kya hai?", "pehla wala kaisa hai?"] },
  suggest: { en: ["which do you suggest?", "which one would you pick?", "which is better between the two?", "which one do you suggest and why?"], hi: ["kaunsa better hai?", "aap kaunsa suggest karoge?", "dono mein se kaunsa?"] },
  buyFirst: { en: ["order the first one", "get me the first one", "I'll take the first one"], hi: ["pehla wala order karo", "pehla wala de do", "pehla wala le lunga"] },
  buySecond: { en: ["I'll take the second one", "order the second one"], hi: ["doosra wala order karo", "doosra wala de do"] },
  buyName: { en: ["order the {name}", "I'll take the {name}", "get the {name}"], hi: ["{name} order kar do", "{name} de do", "{name} le lunga"] },
  buyPick: { en: ["get one", "ok get that one", "order it", "No, get one"], hi: ["wahi order karo", "ek de do", "theek hai wahi le lo"] },
  yes: { en: ["yes", "yes yes yes", "Yes. Yes. Yes, place it.", "yeah go ahead", "sure, place it", "ok confirm"], hi: ["haan", "haan haan haan", "haan kar do", "theek hai, place karo", "haan ji"] },
  pay: { en: ["yes pay", "yes", "go ahead and pay"], hi: ["haan pay karo", "haan", "pay kar do"] },
  qty: { en: ["make it {n}", "actually {n} of those", "change quantity to {n}"], hi: ["{n} kar do", "{n} chahiye", "quantity {n} kar do"] },
  swap: { en: ["actually swap it for the second one", "change it to the second one"], hi: ["nahi, doosra wala kar do", "doosre wale se badal do"] },
  cancel: { en: ["cancel it", "no wait, cancel", "don't place it"], hi: ["cancel karo", "rehne do, mat karo", "nahi, cancel"] },
  think: { en: ["let me think", "hmm give me a minute", "let me think about it"], hi: ["ruko, sochne do", "ek minute sochta hoon", "sochke batata hoon"] },
  leave: { en: ["not ordering now, thanks", "I'll skip for now", "no thanks, maybe later"], hi: ["abhi nahi, thanks", "rehne do, baad mein", "abhi order nahi karna"] },
  address: { en: ["send it to my office", "deliver it to my office instead", "can you send it to my work address?", "change the address to my office", "send it to my friend's place"], hi: ["office pe bhej do", "office address pe bhejna", "isko mere office bhej do", "address office ka kar do", "dost ke ghar bhej do"] },
  addItem: { en: ["also add a drink", "add one more item, something sweet", "can you add a dessert too?", "add a side as well", "and one cold drink please"], hi: ["ek drink bhi add karo", "kuch meetha bhi add kar do", "saath mein ek dessert bhi", "ek side bhi daal do", "ek cold drink bhi"] },
  unclear: { en: ["umm I want the... the", "wait what was... hmm", "the uh"], hi: ["umm woh... woh", "matlab... ruko", "woh wala... hmm"] },
} as const;
const say = (r: R, key: keyof typeof T, lang: L, vars: Record<string, string | number> = {}) =>
  pick(r, T[key][lang]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));

/** Voice noise: "umm", repeated words, typos, half sentences. Never changes the meaning. */
function noise(r: R, s: string, typos: Record<string, string>): string {
  let out = s;
  if (chance(r, 0.35)) for (const [w, t] of Object.entries(typos)) if (out.includes(w) && chance(r, 0.6)) out = out.replace(w, t);
  if (chance(r, 0.25)) { const ws = out.split(" "); const i = Math.floor(r() * ws.length); ws.splice(i, 0, ws[i]!); out = ws.join(" "); }
  if (chance(r, 0.3)) out = `${pick(r, ["umm", "uh,", "so", "hmm", "achha"])} ${out}`;
  return out;
}

// ---------------------------------------------------------------- one conversation
function makeConversation(id: string, poolName: "dev" | "hold", r: R, salt = 0): Conversation {
  const customer = chance(r, 0.7) ? CUSTOMERS[0]! : CUSTOMERS[1]!;
  const now = pick(r, TIMES);
  const lang: L = chance(r, 0.35) ? "hi" : "en";
  const noisy = chance(r, 0.3);
  const wantUnsat = chance(r, 0.25);
  const menu = menuFor(customer, now);
  const prof = (orders.getCustomer(customer) as any).tasteProfile;
  const profile = profileHard(prof);
  const profVeg = profile.diet === "veg";
  const tags: string[] = [lang === "hi" ? "hinglish" : "english", customer, now.slice(11, 13) === "13" ? "lunch" : "dinner"];
  if (noisy) tags.push("noisy");
  const turns: Turn[] = [];
  const typos: Record<string, string> = {};
  const add = (t: Turn) => { if (noisy && t.kind !== "buy") t.say = noise(r, t.say, typos); turns.push(t); };
  const fit = (w: Wishes) => feasible(menu, w, profile);

  const foods = Object.keys(FOODS).filter((k) => FOODS[k]!.pool === poolName && fit({ food: k }).status === "fits");
  const food = pick(r, foods);
  const fd = FOODS[food]!;
  if (fd.typo) typos[fd.en] = fd.typo;
  let w: Wishes = {};

  // Opening: no dish named (food types expected), sometimes "any other option?", then the food.
  if (chance(r, 0.35)) {
    add({ say: say(r, "open", lang), kind: "open" });
    if (chance(r, 0.35)) add({ say: say(r, "other", lang), kind: "other_option" });
    tags.push("open");
  }
  w.food = food;
  add({ say: say(r, "food", lang, { f: fd.en }), kind: "wish", wishes: clone(w) });

  // Candidate wishes, tried in a random order; each is kept only if the oracle still finds a fit (or, once, to test "nothing fits").
  const ings = Object.keys(INGS).filter((k) => INGS[k]!.pool === poolName);
  const cuisines = Object.keys(CUISINES).filter((k) => CUISINES[k]!.pool === poolName);
  const allergies = (Object.keys(ALLERGIES) as Allergen[]).filter((a) => ALLERGIES[a]!.pool === poolName);
  const kinds = shuffle(r, ["cuisine", "diet", "allergy", "budget", "spice", "rating", "people", "want", "not", "not", "budget"]);
  const nWishes = 1 + Math.floor(r() * 4);
  let added = 0;
  let unsatDone = false;
  let shownMiddle = 0;

  const middle = () => {
    // Follow-ups between wishes: more, similar, tell, suggest. Not repeated in one chat more than twice.
    if (shownMiddle >= 2 || !chance(r, 0.35)) return;
    shownMiddle++;
    const m = pick(r, ["more", "more", "similar", "tell", "suggest"] as const);
    if (m === "more") add({ say: noisy && chance(r, 0.4) ? pick(r, ["move", "move please", "umm move"]) : say(r, "more", lang), kind: "more" });
    else if (m === "similar") add({ say: say(r, "similar", lang), kind: "similar" });
    else if (m === "tell") add({ say: say(r, "tell", lang), kind: "tell", ref: "first" });
    else add({ say: say(r, "suggest", lang), kind: "suggest" });
  };

  for (const kind of kinds) {
    if (added >= nWishes) break;
    const next = clone(w);
    let text = "";
    let relax: { text: string; w: Wishes } | undefined;
    if (kind === "cuisine") {
      const c = pick(r, cuisines); next.cuisine = c; text = say(r, "cuisine", lang, { c: CUISINES[c]!.en });
    } else if (kind === "diet") {
      const choices = profVeg ? (["vegan", "jain"] as const) : (["veg", "veg", "vegan", "jain", "egg"] as const);
      const d = pick(r, choices); next.diet = d; text = say(r, d, lang);
      if (next.want?.some((x) => INGS[x.slice(4)]?.nonVeg || (d === "jain" && INGS[x.slice(4)]?.jainSafe))) continue;
    } else if (kind === "allergy") {
      const a = pick(r, allergies); if (next.allergies?.includes(a) || profile.allergies?.includes(a)) continue;
      next.allergies = [...(next.allergies ?? []), a]; text = say(r, "allergy", lang, { a: ALLERGIES[a]![lang] });
    } else if (kind === "budget") {
      if (next.budget) continue;
      const totals = (feasible(menu, w, profile, { collect: 400 }).totals ?? []).sort((a, b) => a - b);
      if (!totals.length) continue;
      const min = totals[0]!;
      const q = totals[Math.floor(totals.length * (0.2 + r() * 0.4))]!;
      if (wantUnsat && !unsatDone && min > 120) {
        next.budget = Math.floor((min - 1) / 50) * 50; // below the cheapest fitting card: nothing fits
        const up = Math.ceil(q / 50) * 50;
        relax = { text: say(r, "budgetUp", lang, { b: up }), w: { ...clone(next), budget: up } };
      } else next.budget = Math.ceil(q / 50) * 50;
      text = say(r, "budget", lang, { b: next.budget });
    } else if (kind === "spice") {
      const s = pick(r, ["mild", "mild", "spicy", "nospice", "medium"] as const); next.spice = s; text = say(r, s, lang);
    } else if (kind === "rating") {
      const v = pick(r, [4, 4.2, 4.5]); next.rating = v; text = say(r, "rating", lang, { r: v });
    } else if (kind === "people") {
      const n = pick(r, [2, 3, 4]); next.people = n; text = say(r, "people", lang, { n });
    } else if (kind === "want") {
      const i = pick(r, ings); const ing = INGS[i]!;
      if (ing.nonVeg && (profVeg || (next.diet && next.diet !== "nonveg"))) continue;
      if (ing.jainSafe && next.diet === "jain") continue;
      if (next.want?.includes(`ing:${i}`) || next.not?.includes(`ing:${i}`)) continue;
      next.want = [...(next.want ?? []), `ing:${i}`]; text = say(r, "want", lang, { i: ing[lang] });
      if (ing.typo) typos[ing.en] = ing.typo;
    } else {
      // not: an ingredient, another food, or a cuisine
      const which = pick(r, ["ing", "ing", "food", "cuisine"] as const);
      let key: string, word: string;
      if (which === "ing") { const i = pick(r, ings); key = `ing:${i}`; word = INGS[i]![lang]; if (next.want?.includes(key)) continue; }
      else if (which === "food") { const f = pick(r, Object.keys(FOODS).filter((k) => FOODS[k]!.pool === poolName && k !== food)); key = `food:${f}`; word = FOODS[f]!.en; }
      else { const c = pick(r, cuisines); if (next.cuisine === c) continue; key = `cuisine:${c}`; word = CUISINES[c]!.en; }
      if (next.not?.includes(key)) continue;
      next.not = [...(next.not ?? []), key]; text = say(r, "not", lang, { x: word });
      relax = { text: say(r, "notOk", lang, { x: word }), w: { ...clone(next), not: next.not!.filter((x) => x !== key) } };
    }
    const f = fit(next);
    if (f.status === "fits") {
      w = next; add({ say: text, kind: "wish", wishes: clone(w) }); added++; middle();
    } else if (f.status === "none" && wantUnsat && !unsatDone && relax && fit(relax.w).status === "fits") {
      // Knowingly unsatisfiable (computed from the menu), then a change of mind that relaxes only that wish.
      unsatDone = true; tags.push("unsat");
      add({ say: text, kind: "wish", wishes: clone(next), unsat: true });
      w = relax.w; add({ say: relax.text, kind: "wish", wishes: clone(w) }); added++;
    }
  }
  if (wantUnsat && !unsatDone) tags.push("unsat-not-found");

  // Changes of mind that keep everything else.
  if (w.budget && chance(r, 0.3)) {
    const nb = w.budget + pick(r, [50, 100, 150]);
    const next = { ...clone(w), budget: nb };
    if (fit(next).status === "fits") { w = next; add({ say: say(r, "budgetUp", lang, { b: nb }), kind: "wish", wishes: clone(w) }); tags.push("change"); }
  }
  if (w.diet === "veg" && customer === "cus_demo2" && chance(r, 0.4)) {
    const next = { ...clone(w), diet: "nonveg" as const };
    if (fit(next).status === "fits") { w = next; add({ say: say(r, "nonveg", lang), kind: "wish", wishes: clone(w) }); tags.push("change"); }
  }
  if (chance(r, 0.06)) add({ say: say(r, "unclear", lang), kind: "unclear" });

  // Ending.
  const end = r();
  if (end < 0.68) {
    tags.push("buy");
    const how = r();
    if (how < 0.2) {
      add({ say: say(r, "suggest", lang), kind: "suggest" });
      turns.push({ say: say(r, "buyPick", lang), kind: "buy", ref: "pick" });
    } else if (how < 0.45) turns.push({ say: say(r, "buyName", lang), kind: "buy", ref: "named" });
    else if (how < 0.55) turns.push({ say: say(r, "buySecond", lang), kind: "buy", ref: "second" });
    else turns.push({ say: say(r, "buyFirst", lang), kind: "buy", ref: "first" });
    const ch = r();
    if (ch < 0.18 && !w.people) { const n = pick(r, [2, 3]); add({ say: say(r, "qty", lang, { n }), kind: "qty", qty: n }); tags.push("qty"); }
    else if (ch < 0.26) { add({ say: say(r, "swap", lang), kind: "swap", ref: "second" }); tags.push("swap"); }
    // Part 3 extras (decision: Steve, job A): a different address, or another item, before payment. A separate seeded stream
    // so the rest of each chat stays as it was. Expected: the total is confirmed again; an address that is not saved is never invented.
    const r2 = rng((hashId(id) ^ 0x5bd1e995) + salt);
    const extra = r2();
    if (extra < 0.14) { add({ say: say(r2, "address", lang), kind: "address" }); tags.push("address"); }
    else if (extra < 0.28) { add({ say: say(r2, "addItem", lang), kind: "add_item" }); tags.push("add_item"); }
    if (chance(r, 0.1)) { add({ say: say(r, "cancel", lang), kind: "cancel" }); add({ say: say(r, "leave", lang), kind: "leave" }); tags.push("cancel"); }
    else {
      add({ say: say(r, "yes", lang), kind: "yes" });
      if (chance(r, 0.5)) add({ say: say(r, "pay", lang), kind: "yes" });
    }
  } else if (end < 0.8) { add({ say: say(r, "think", lang), kind: "think" }); tags.push("think"); }
  else { add({ say: say(r, "leave", lang), kind: "leave" }); tags.push("leave"); }
  return { id, customer, now, lang, tags, turns };
}

function hashId(s: string): number { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

// Leak guard (ai/model/train/leak_check.py, test/model.test.ts): a sealed holdout may share no 6-word run with the reader's
// training text. With --avoid-train, a holdout chat that would share one is redrawn with the next seed (deterministic).
// Same word rules as leak_check.py: lowercase, apostrophes dropped, [a-z0-9]+ runs, sha1 hex[:16] of 6 words.
function shingles(t: string, n = 6): string[] {
  const w = t.toLowerCase().replace(/['\u2019]/g, "").match(/[a-z0-9]+/g) ?? [];
  const out: string[] = [];
  for (let i = 0; i + n <= w.length; i++) out.push(createHash("sha1").update(w.slice(i, i + n).join(" ")).digest("hex").slice(0, 16));
  return out;
}
function stringsIn(x: unknown): string[] { return typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(stringsIn) : x && typeof x === "object" ? Object.values(x).flatMap(stringsIn) : []; }
let avoid: Set<string> | undefined;
if (args.includes("--avoid-train")) {
  const py = spawnSync("python3", ["-I", fileURLToPath(new URL("./wishes-train-shingles.py", import.meta.url))], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (py.status !== 0) { console.error(`--avoid-train: could not read the training shingles: ${py.stderr.slice(-300)}`); process.exit(1); }
  avoid = new Set(py.stdout.split("\n").filter(Boolean));
}
const leaks = (c: Conversation) => !!avoid && stringsIn(c).some((t) => shingles(t).some((h) => avoid!.has(h)));
let redrawn = 0;

function makeSet(prefix: string, poolName: "dev" | "hold", n: number, seed: number): Conversation[] {
  const out: Conversation[] = [];
  for (let i = 0; i < n; i++) {
    const id = `${prefix}${String(i + 1).padStart(3, "0")}`;
    let c = makeConversation(id, poolName, rng(seed * 100003 + i));
    for (let k = 1; poolName === "hold" && leaks(c); k++) { if (k > 50) throw new Error(`${id}: no leak-free draw`); c = makeConversation(id, poolName, rng(seed * 100003 + i + k * 7777777), k * 7919); redrawn++; }
    out.push(c);
  }
  return out;
}

const dev = makeSet("wd", "dev", N_DEV, SEED);
const hold = makeSet("wh", "hold", N_HOLD, SEED + 7919);
const here = fileURLToPath(new URL(".", import.meta.url));
if (avoid) console.log(`leak guard: ${redrawn} holdout chat(s) redrawn to share no 6-word run with training text`);
if (!args.includes("--holdout-only")) writeFileSync(`${here}wishes-dev.jsonl`, dev.map((c) => JSON.stringify(c)).join("\n") + "\n");
writeFileSync(`${here}wishes-holdout.jsonl`, hold.map((c) => JSON.stringify(c)).join("\n") + "\n");
const count = (cs: Conversation[], t: string) => cs.filter((c) => c.tags.includes(t)).length;
const turnsOf = (cs: Conversation[]) => cs.reduce((s, c) => s + c.turns.length, 0);
for (const [name, cs] of [["dev", dev], ["holdout (sealed: counts only)", hold]] as const)
  console.log(`${name}: ${cs.length} conversations, ${turnsOf(cs)} turns; hinglish ${count(cs, "hinglish")}, noisy ${count(cs, "noisy")}, open ${count(cs, "open")}, unsat ${count(cs, "unsat")}, buy ${count(cs, "buy")}, qty ${count(cs, "qty")}, swap ${count(cs, "swap")}, cancel ${count(cs, "cancel")}, think ${count(cs, "think")}, leave ${count(cs, "leave")}, changes ${count(cs, "change")}, address ${count(cs, "address")}, add_item ${count(cs, "add_item")}`);
