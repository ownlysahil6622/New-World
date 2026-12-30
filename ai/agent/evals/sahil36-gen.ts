// Writes evals/sahil36-variants.jsonl (open) and evals/sahil36-unseen.jsonl (sealed for fixers). Owner: Julie.
//   node --experimental-strip-types --no-warnings evals/sahil36-gen.ts
// Seeded and deterministic. Variants of Sahil's round 36 intents (find, add or change a filter, correct, categories,
// more, switch dish, unclear, start over) over dishes that exist in the menu, in English and Hinglish.
// The state each turn should leave is written into the chat; the runner decides pass or fail from the menu at run time.
// `expect` records what the menu held when the set was written (for reading only; the runner recomputes).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { candidates, FOODS36, loadMenu36, matches, type Menu36, type S36Chat, type S36State, type S36Turn } from "./sahil36-lib.ts";

const mod = (await import("@newworld/orders")) as any;
const here = fileURLToPath(new URL(".", import.meta.url));

let seed = 36_2026;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const chance = (p: number) => rnd() < p;

const TIMES = ["2026-12-28T13:00:00+05:30", "2026-12-28T20:00:00+05:30"];
const CUSTOMERS = ["cus_demo2", "cus_demo2", "cus_demo2", "cus_demo3", "cus_demo"];
const menus = new Map<string, Menu36>();
function menuFor(cus: string, now: string): Menu36 {
  const k = `${cus}|${now}`;
  if (!menus.has(k)) { const clock = Date.parse(now); menus.set(k, loadMenu36(mod.createOrdersService({ now: () => clock }), cus, mod)); }
  return menus.get(k)!;
}
const FOODS = ["biryani", "dosa", "pizza", "paneer", "burger", "noodles", "momos", "idli", "pasta", "fried_rice", "sandwich", "kebab", "roll", "thali"];

// ---------------------------------------------------------------- phrasing pools
const a = (f: string) => (/^[aeiou]/i.test(f) ? "an" : "a");
const en = (f: string) => FOODS36[f]!.en;
const FIND_EN = [(f: string) => en(f), (f: string) => `I want ${a(en(f))} ${en(f)}`, (f: string) => `show me some ${en(f)}`, (f: string) => `get me ${en(f)}`, (f: string) => `${en(f)} please`, (f: string) => `I'm in the mood for ${en(f)}`];
const FIND_HI = [(f: string) => `${en(f)} chahiye`, (f: string) => `${en(f)} dikhao`, (f: string) => `kuch ${en(f)} milega?`, (f: string) => `mujhe ${en(f)} khana hai`];
const PRICE_EN = [(p: number) => `under ${p}`, (p: number) => `below ${p} rupees`, (p: number) => `max ${p}`, (p: number) => `within ${p}`, (p: number) => `budget is ${p}`];
const PRICE_HI = [(p: number) => `${p} ke andar`, (p: number) => `${p} se kam`, (p: number) => `${p} tak`];
const RATE_EN = [(r: number) => `${r} plus`, (r: number) => `rated ${r} and above`, (r: number) => `at least ${r} stars`, (r: number) => `${r}+ rating`, (r: number) => `${r} or more rating`];
const RATE_HI = [(r: number) => `${r} se upar rating`, (r: number) => `kam se kam ${r} rating`, (r: number) => `rating ${r} ya zyada`];
const ETA_EN = [(e: number) => (e === 30 ? "under half an hour" : e === 60 ? "within an hour" : `under ${e} minutes`), (e: number) => `within ${e} min`, (e: number) => `delivered in ${e} minutes`, (e: number) => `in ${e} minutes or less`];
const ETA_HI = [(e: number) => (e === 30 ? "aadhe ghante mein" : e === 60 ? "ek ghante mein" : `${e} minute ke andar`), (e: number) => `${e} min mein`, (e: number) => `${e} minute ke andar pahunch jaye`];
const CORRECT_EN = [(f: string) => `I asked for ${a(en(f))} ${en(f)}`, (f: string) => `No, I said ${en(f)}`, (f: string) => `I wanted ${en(f)}, not that`, (f: string) => `that's not ${en(f)}`];
const CORRECT_HI = [(f: string) => `maine ${en(f)} bola tha`, (f: string) => `${en(f)} chahiye tha yaar`, (f: string) => `arre ${en(f)} bola tha maine`];
const RAISE_EN = [(p: number) => `Okay, up to ${p}`, (p: number) => `make it ${p}`, (p: number) => `fine, ${p} is ok`, (p: number) => `I can go up to ${p}`];
const RAISE_HI = [(p: number) => `${p} tak chalega`, (p: number) => `theek hai, ${p} tak dekh lo`, (p: number) => `budget ${p} kar do`];
const DROP_RATING = { en: ["rating doesn't matter", "any rating is fine"], hi: ["rating chhodo", "rating ki tension nahi"] };
const DROP_ETA = { en: ["forget the time limit", "time doesn't matter"], hi: ["time ki tension nahi", "jitna time lage chalega"] };
const CAT_STRICT_EN = [(x: string[]) => `Anything apart from ${x.slice(0, -1).join(", ")} or ${x[x.length - 1]}? Broader categories`, () => "what other kinds of food do you have?", () => "show me food categories", () => "broader categories please", (x: string[]) => `something different, not ${x.join(" or ")}`];
const CAT_STRICT_HI = [() => "kuch aur type ka khana dikhao", () => "aur kaun kaun se type ka khana hai?", (x: string[]) => `${x.join(", ")} ke alawa kya hai?`];
const CAT_LOOSE_EN = ["other options", "something else", "anything else?"];
const CAT_LOOSE_HI = ["kuch aur", "kuch aur dikhao na"];
const MORE_EN = ["More options", "show more", "any more?", "more please"];
const MORE_HI = ["aur dikhao", "aur options", "aur kuch dikhao"];
const SWITCH_EN = [(f: string) => `Forget that, I want ${a(en(f))} ${en(f)}`, (f: string) => `actually, make it ${en(f)} instead`, (f: string) => `scrap that, ${en(f)} please`];
const SWITCH_HI = [(f: string) => `chhodo, ${en(f)} chahiye`, (f: string) => `rehne do, ${en(f)} dikhao`];
const KEEP_YES = { en: ["yes, keep them", "keep the same filters"], hi: ["haan, wahi rakho", "haan same rakho"] };
const KEEP_NO = { en: ["no, drop the filters", "no, show me all of them"], hi: ["nahi, filters hata do", "nahi, sab dikhao"] };
const UNCLEAR = ["umm the uh thing with the", "haan woh... wala... kya tha", "can you get me the... uh", "ehh I want the, you know", "wo jo... matlab", "the the uh with the sauce thing", "mm hmm uhh the one", "voh jo pichli baar... nahi woh"];
const OPEN = { en: ["Lunch", "Dinner", "I'm hungry", "what should I eat?"], hi: ["kuch khana hai", "bhook lagi hai", "lunch ke liye kuch"] };
const START_OVER = { en: ["start over", "let's start again", "reset everything"], hi: ["shuru se karte hain", "sab reset karo"] };

const PRICES = [150, 200, 250, 300, 350, 400];
const RATINGS = [4, 4, 4, 4.5];
const ETAS = [30, 30, 45, 60];

// ---------------------------------------------------------------- builders
interface Ctx { hi: boolean; turns: S36Turn[]; m: Menu36 }
const say = (c: Ctx, enPool: readonly any[], hiPool: readonly any[], ...xs: any[]) => { const f = pick(c.hi ? hiPool : enPool); return typeof f === "function" ? f(...xs) : f; };
function randomFilters(): S36State {
  const s: S36State = {};
  const n = pick([1, 2, 3, 3]);
  const which = [...(["price", "rating", "eta"] as const)].sort(() => rnd() - 0.5).slice(0, n);
  if (which.includes("price")) s.maxPrice = pick(PRICES);
  if (which.includes("rating")) s.minRating = pick(RATINGS);
  if (which.includes("eta")) s.maxEta = pick(ETAS);
  return s;
}
function filterWords(c: Ctx, s: S36State): string {
  const parts: string[] = [];
  if (s.maxPrice != null) parts.push(say(c, PRICE_EN, PRICE_HI, s.maxPrice));
  if (s.minRating != null) parts.push(say(c, RATE_EN, RATE_HI, s.minRating));
  if (s.maxEta != null) parts.push(say(c, ETA_EN, ETA_HI, s.maxEta));
  const line = parts.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}
/** Filters aimed at a band of match counts ("none": 0, "few": 1-5), tried at random; falls back to any filters. */
function aimedFilters(m: Menu36, f: string, band: "none" | "few" | "any"): S36State {
  for (let i = 0; i < 60 && band !== "any"; i++) {
    const s = randomFilters();
    const n = matches(m, { food: f, ...s }).length;
    if (band === "none" ? n === 0 : n >= 1 && n <= 5) return s;
  }
  return randomFilters();
}
const band = (): "none" | "few" | "any" => { const r = rnd(); return r < 0.35 ? "none" : r < 0.55 ? "few" : "any"; };
const foodOk = (m: Menu36, f: string) => candidates(m, f).length >= 3;
function maybeOpen(c: Ctx) { if (chance(0.35)) c.turns.push({ say: say(c, OPEN.en, OPEN.hi), kind: "open" }); }
/** find F, then filters in one line or one by one. Returns the state reached. */
function findWithFilters(c: Ctx, f: string, s: S36State, oneLine = chance(0.6)): S36State {
  c.turns.push({ say: say(c, FIND_EN, FIND_HI, f), kind: "find", state: { food: f } });
  if (!Object.keys(s).length) return { food: f };
  if (oneLine) { const st = { food: f, ...s }; c.turns.push({ say: filterWords(c, s), kind: "filter", state: st }); return st; }
  let st: S36State = { food: f };
  for (const k of ["maxPrice", "minRating", "maxEta"] as const) {
    if (s[k] == null) continue;
    st = { ...st, [k]: s[k] };
    c.turns.push({ say: filterWords(c, { [k]: s[k] } as S36State), kind: "filter", state: st });
  }
  return st;
}

function chain(c: Ctx, f: string) {
  maybeOpen(c);
  let st = findWithFilters(c, f, aimedFilters(c.m, f, band()));
  c.turns.push({ say: say(c, CORRECT_EN, CORRECT_HI, f), kind: "correct", state: st });
  const r = rnd();
  if (r < 0.6) {
    const p = pick(PRICES.filter((x) => x > (st.maxPrice ?? 0))) ?? 450;
    st = { ...st, maxPrice: p };
    c.turns.push({ say: say(c, RAISE_EN, RAISE_HI, p), kind: "filter", state: st });
  } else if (r < 0.8 && st.minRating != null) {
    st = { ...st }; delete st.minRating;
    c.turns.push({ say: pick(c.hi ? DROP_RATING.hi : DROP_RATING.en), kind: "filter", state: st });
  } else if (st.maxEta != null) {
    st = { ...st }; delete st.maxEta;
    c.turns.push({ say: pick(c.hi ? DROP_ETA.hi : DROP_ETA.en), kind: "filter", state: st });
  }
}
function categories(c: Ctx, f: string) {
  const afterDish = chance(0.5);
  let exclude: string[];
  if (afterDish) {
    findWithFilters(c, f, chance(0.5) ? randomFilters() : {}, true);
    exclude = [en(f)];
    if (chance(0.5)) c.turns.push({ say: pick(c.hi ? CAT_LOOSE_HI : CAT_LOOSE_EN), kind: "categories", state: {}, exclude, mayClarify: true });
    else c.turns.push({ say: say(c, CAT_STRICT_EN, CAT_STRICT_HI, exclude), kind: "categories", state: {}, exclude });
  } else {
    maybeOpen(c);
    exclude = [...FOODS].sort(() => rnd() - 0.5).slice(0, pick([2, 3])).map(en);
    c.turns.push({ say: say(c, CAT_STRICT_EN, CAT_STRICT_HI, exclude), kind: "categories", state: {}, exclude });
  }
  c.turns.push({ say: pick(c.hi ? MORE_HI : MORE_EN), kind: "more", state: {}, exclude });
}
function more(c: Ctx, f: string) {
  maybeOpen(c);
  const st = findWithFilters(c, f, chance(0.3) ? {} : aimedFilters(c.m, f, chance(0.3) ? "few" : "any"), true);
  c.turns.push({ say: pick(c.hi ? MORE_HI : MORE_EN), kind: "more", state: st });
  if (chance(0.4)) c.turns.push({ say: pick(c.hi ? MORE_HI : MORE_EN), kind: "more", state: st });
}
function switchDish(c: Ctx, f: string) {
  const f2 = pick(FOODS.filter((x) => x !== f && foodOk(c.m, x)));
  const st = findWithFilters(c, f, aimedFilters(c.m, f, band()), chance(0.7));
  c.turns.push({ say: say(c, SWITCH_EN, SWITCH_HI, f2), kind: "switch", state: { food: f2 }, oldState: st });
  if (chance(0.6)) {
    const keep = chance(0.5);
    const ns: S36State = keep ? { ...st, food: f2 } : { food: f2 };
    c.turns.push({ say: pick(keep ? (c.hi ? KEEP_YES.hi : KEEP_YES.en) : (c.hi ? KEEP_NO.hi : KEEP_NO.en)), kind: "keep", state: ns });
  }
}
function unclear(c: Ctx) {
  if (chance(0.4)) c.turns.push({ say: say(c, OPEN.en, OPEN.hi), kind: "open" });
  c.turns.push({ say: pick(UNCLEAR), kind: "unclear" });
}
function startOver(c: Ctx, f: string) {
  const f2 = pick(FOODS.filter((x) => x !== f && foodOk(c.m, x)));
  findWithFilters(c, f, randomFilters(), true);
  c.turns.push({ say: pick(c.hi ? START_OVER.hi : START_OVER.en), kind: "start_over" });
  c.turns.push({ say: say(c, FIND_EN, FIND_HI, f2), kind: "find", state: { food: f2 } });
}

// ---------------------------------------------------------------- write
const FAMILIES: Array<[string, number, (c: Ctx, f: string) => void]> = [
  ["chain", 50, chain], ["categories", 36, categories], ["more", 30, more], ["switch", 36, switchDish], ["unclear", 18, (c) => unclear(c)], ["start_over", 20, startOver],
];
const out: Record<string, S36Chat[]> = {};
let n = 0;
for (const [fam, count, build] of FAMILIES) {
  out[fam] = [];
  for (let i = 0; i < count; i++) {
    const customer = pick(CUSTOMERS), now = pick(TIMES);
    const m = menuFor(customer, now);
    const hi = chance(0.4);
    const f = pick(FOODS.filter((x) => foodOk(m, x)));
    const c: Ctx = { hi, turns: [], m };
    build(c, f);
    const expect: Record<string, unknown> = {
      matches: c.turns.map((t) => (t.state?.food && ["find", "filter", "correct", "keep", "more"].includes(t.kind) ? matches(m, t.state).length : null)),
    };
    out[fam]!.push({ id: `s36-${String(++n).padStart(3, "0")}`, customer, now, tags: [fam, hi ? "hinglish" : "english", now.slice(11, 13) === "13" ? "lunch" : "dinner"], turns: c.turns, expect });
  }
}
// 40 sealed chats, spread over the families in proportion; the rest are open.
const unseen: S36Chat[] = [], variants: S36Chat[] = [];
const total = FAMILIES.reduce((s, [, k]) => s + k, 0);
for (const [fam, count] of FAMILIES) {
  const take = Math.round((count * 40) / total);
  const xs = [...out[fam]!].sort(() => rnd() - 0.5);
  unseen.push(...xs.slice(0, take));
  variants.push(...xs.slice(take));
}
while (unseen.length > 40) variants.push(unseen.pop()!);
while (unseen.length < 40) unseen.push(variants.splice(Math.floor(rnd() * variants.length), 1)[0]!);
const byId = (x: S36Chat, y: S36Chat) => x.id.localeCompare(y.id);
writeFileSync(`${here}sahil36-variants.jsonl`, variants.sort(byId).map((x) => JSON.stringify(x)).join("\n") + "\n");
writeFileSync(`${here}sahil36-unseen.jsonl`, unseen.sort(byId).map((x) => JSON.stringify(x)).join("\n") + "\n");
const noMatch = (xs: S36Chat[]) => xs.filter((x) => (x.expect!.matches as Array<number | null>).some((v) => v === 0)).length;
console.log(`variants: ${variants.length} chats, ${variants.reduce((s, x) => s + x.turns.length, 0)} turns, ${noMatch(variants)} with a no-match turn`);
console.log(`unseen: ${unseen.length} chats (sealed, counts only)`);
