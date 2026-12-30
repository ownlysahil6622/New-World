// Writes evals/sahil37-fresh.jsonl: 60 OPEN chats in the shape of Sahil's five round 37 sessions, with wording not
// used in sahil37-gen.ts. Owner: Julie. Written from Steve's brief, never from Genie's output or the sealed set.
//   node --experimental-strip-types --no-warnings evals/sahil37-fresh-gen.ts
// Weighted toward the checks that fail in unseen: enough_cards, exclusions, categories, no_sides, honest_nomatch,
// short (every reply is graded for short). Seeded and deterministic; `expect` records match counts (reading only).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CUISINES37, foodEn, loadMenu36, matches37, pool, type Menu36, type S37Chat, type S37State, type S37Turn } from "./sahil37-lib.ts";

const mod = (await import("@newworld/orders")) as any;
const here = fileURLToPath(new URL(".", import.meta.url));

let seed = 60_3731;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const shuffle = <T,>(xs: readonly T[]) => [...xs].map((x) => [rnd(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

const TIMES = { lunch: "2026-12-29T13:30:00+05:30", dinner: "2026-12-29T20:30:00+05:30" };
const CUSTOMERS = ["cus_demo2", "cus_demo2", "cus_demo3", "cus_demo"];
const menus = new Map<string, Menu36>();
function menuFor(cus: string, now: string): Menu36 {
  const k = `${cus}|${now}`;
  if (!menus.has(k)) { const clock = Date.parse(now); menus.set(k, loadMenu36(mod.createOrdersService({ now: () => clock }), cus, mod)); }
  return menus.get(k)!;
}
const FOODS = ["biryani", "dosa", "pizza", "paneer", "burger", "noodles", "momos", "idli", "pasta", "fried_rice", "sandwich", "kebab", "roll", "thali"];
const foodsOk = (m: Menu36) => FOODS.filter((f) => pool(m, { food: f }).length >= 6);
type P = { en: readonly any[]; hi: readonly any[] };
interface Ctx { hi: boolean; turns: S37Turn[]; m: Menu36; meal: "lunch" | "dinner" }
const say = (c: Ctx, p: P, ...xs: any[]) => { const f = pick(c.hi ? p.hi : p.en); return typeof f === "function" ? f(...xs) : f; };
const list = (x: string[], last: string) => `${x.slice(0, -1).join(", ")} ${last} ${x[x.length - 1]}`;

// ---------------------------------------------------------------- new wording (none of it is in sahil37-gen.ts)
const BROAD = {
  lunch: { en: ["What should I eat for lunch today?", "Need something for lunch", "Suggest me some lunch", "Lunch time, what have you got?"], hi: ["aaj lunch mein kya mangwaun?", "lunch ka kuch suggest karo", "dopahar ke liye kuch batao"] },
  dinner: { en: ["What should I have for dinner?", "Need dinner sorted", "Suggest something for tonight", "Dinner time, what's around?"], hi: ["aaj raat kya khayein?", "dinner ka kuch batao", "raat ke khane mein kya hai?"] },
};
const MORE_CATS = { en: ["Anything else besides these?", "Show me other kinds", "Not feeling these, what else?", "Give me different options"], hi: ["inke alawa kuch aur?", "doosre type dikhao", "ye nahi, aur kya hai?"] };
const EXCL = { en: [(x: string[]) => `Anything but ${list(x, "or")}`, (x: string[]) => `No ${list(x, "or")} please, what else?`, (x: string[]) => `I don't want ${list(x, "or")}`, (x: string[]) => `Skip ${list(x, "and")}`], hi: [(x: string[]) => `${list(x, "aur")} chhod ke kuch batao`, (x: string[]) => `${list(x, "ya")} mat dikhana`, (x: string[]) => `${x.join(", ")} ke siwa kya hai?`] };
const CUISINE_PICK = { en: [(c: string) => `${c} sounds good`, (c: string) => `Go with ${c}`, (c: string) => `Let me see ${c} food`], hi: [(c: string) => `${c} wala dikhao`, (c: string) => `${c} theek rahega`] };
const TASTES: Array<{ s: Partial<S37State>; en: string[]; hi: string[] }> = [
  { s: { spice: "spicy", diet: "veg" }, en: ["Something fiery but no meat", "Hot and vegetarian"], hi: ["teekha aur shakahari kuch", "mirchi wala veg"] },
  { s: { diet: "veg", spice: "mild" }, en: ["Something gentle and veg", "Veg, nothing spicy"], hi: ["halka sa veg khana", "veg, mirchi bilkul nahi"] },
  { s: { spice: "spicy" }, en: ["Give me something with a kick", "Really hot food please"], hi: ["kuch chatpata teekha", "ekdum mirchi wala"] },
  { s: { diet: "veg" }, en: ["Only vegetarian stuff", "Something meat-free"], hi: ["sirf shakahari", "veg hi chahiye"] },
  { s: { diet: "non_veg" }, en: ["Something with chicken or mutton", "I want meat"], hi: ["kuch non-veg chahiye", "chicken mutton kuch"] },
];
const MORE = { en: ["Keep going", "Got any others?", "Next ones please", "Show me a few more"], hi: ["aur batao", "aage dikhao", "kuch aur hai?"] };
const FIND = { en: [(f: string) => `Can I get ${f}?`, (f: string) => `Looking for ${f}`, (f: string) => `Find me ${f}`], hi: [(f: string) => `${f} milega?`, (f: string) => `${f} mangwana hai`, (f: string) => `koi ${f} batao`] };
const FILTERS = { en: [(p: number, r: number, e: number) => `Keep it under ${p}, rating ${r} or more, and here within ${e} minutes`, (p: number, r: number, e: number) => `Budget ${p}, ${r} stars minimum, ${e} minutes max`], hi: [(p: number, r: number, e: number) => `${p} tak, ${r} se zyada rating, ${e} minute mein aa jaye`, (p: number, r: number, e: number) => `budget ${p}, rating ${r}+, ${e} min max`] };
const LOWER = { en: [(p: number) => `Too pricey, keep it below ${p}`, (p: number) => `Bring it down to ${p}`], hi: [(p: number) => `mehenga hai, ${p} tak karo`, (p: number) => `${p} ke neeche lao`] };
const FIX = { en: [(f: string) => `That's not what I asked, I want ${f}`, (f: string) => `Wrong one, ${f} please`], hi: [(f: string) => `ye nahi, ${f} chahiye tha`, (f: string) => `galat hai, maine ${f} manga tha`] };
const PLAIN = { en: [(f: string) => `Just the ${f}, nothing on the side`, (f: string) => `Only ${f}, no extras`], hi: [(f: string) => `sirf ${f}, saath mein kuch nahi`, (f: string) => `bas ${f}, extra nahi`] };

// ---------------------------------------------------------------- flows (weights in FLOWS)
function fCats(c: Ctx) { // categories + exclusions on chips: broad > more kinds > exclude > more kinds
  const ex = shuffle(FOODS).slice(0, 3);
  c.turns.push({ say: say(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: say(c, MORE_CATS), kind: "more_cats", state: {} });
  c.turns.push({ say: say(c, EXCL, ex.map(foodEn)), kind: "exclude_cats", state: { exclude: ex } });
  c.turns.push({ say: say(c, MORE_CATS), kind: "more_cats", state: { exclude: ex } });
}
function fExclTaste(c: Ctx) { // exclusions held through a taste/diet browse and "more"
  const ex = shuffle(FOODS).slice(0, 3);
  const t = pick(TASTES);
  const st: S37State = { ...t.s, exclude: ex };
  c.turns.push({ say: say(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: say(c, EXCL, ex.map(foodEn)), kind: "exclude_cats", state: { exclude: ex } });
  c.turns.push({ say: pick(c.hi ? t.hi : t.en), kind: "browse", state: st });
  c.turns.push({ say: say(c, MORE), kind: "more", state: st });
  c.turns.push({ say: say(c, MORE), kind: "more", state: st });
}
function fCuisine(c: Ctx) { // category pick > more > more (enough_cards, restaurants, no_repeat)
  const cu = pick(Object.keys(CUISINES37));
  c.turns.push({ say: say(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: say(c, CUISINE_PICK, CUISINES37[cu]!.en), kind: "browse", state: { cuisine: cu } });
  c.turns.push({ say: say(c, MORE), kind: "more", state: { cuisine: cu } });
  c.turns.push({ say: say(c, MORE), kind: "more", state: { cuisine: cu } });
}
function fNoMatch(c: Ctx) { // filters that nothing meets (honest_nomatch), then a correction, then lower
  const f = pick(foodsOk(c.m));
  let st: S37State = { food: f, maxPrice: pick([60, 70, 80]), minRating: 4.5, maxEta: 25 };
  c.turns.push({ say: say(c, FIND, foodEn(f)), kind: "find", state: { food: f } });
  c.turns.push({ say: say(c, FILTERS, st.maxPrice, st.minRating, st.maxEta), kind: "filter", state: st });
  c.turns.push({ say: say(c, FIX, foodEn(f)), kind: "correct", state: st });
  st = { ...st, maxPrice: st.maxPrice! - 20 };
  c.turns.push({ say: say(c, LOWER, st.maxPrice), kind: "filter", state: st });
}
function fFilters(c: Ctx) { // dish > three filters > lower price > correction (enough_cards under filters)
  const f = pick(foodsOk(c.m));
  const st: S37State = { food: f, maxPrice: pick([250, 300, 350, 400]), minRating: 4, maxEta: pick([35, 45, 60]) };
  const st2 = { ...st, maxPrice: st.maxPrice! - 100 };
  c.turns.push({ say: say(c, FIND, foodEn(f)), kind: "find", state: { food: f } });
  c.turns.push({ say: say(c, FILTERS, st.maxPrice, st.minRating, st.maxEta), kind: "filter", state: st });
  c.turns.push({ say: say(c, LOWER, st2.maxPrice), kind: "filter", state: st2 });
  c.turns.push({ say: say(c, FIX, foodEn(f)), kind: "correct", state: st2 });
}
function fPlain(c: Ctx) { // dishes that come as combos on menus: no sides unless asked
  const f = pick(["biryani", "dosa", "idli", "fried_rice", "noodles", "burger", "kebab"].filter((x) => pool(c.m, { food: x }).length >= 6));
  c.turns.push({ say: say(c, FIND, foodEn(f)), kind: "find", state: { food: f } });
  c.turns.push({ say: say(c, PLAIN, foodEn(f)), kind: "find", state: { food: f } });
  c.turns.push({ say: say(c, MORE), kind: "more", state: { food: f } });
}

const FLOWS: Array<[string, number, (c: Ctx) => void]> = [
  ["cats-excl", 12, fCats], ["excl-taste-more", 14, fExclTaste], ["cuisine-more", 8, fCuisine],
  ["no-match", 10, fNoMatch], ["filters-fix", 8, fFilters], ["no-sides", 8, fPlain],
];
const out: S37Chat[] = [];
let n = 0;
for (const [fam, count, build] of FLOWS) for (let i = 0; i < count; i++) {
  const meal = rnd() < 0.5 ? "lunch" : "dinner";
  const customer = pick(CUSTOMERS), now = TIMES[meal];
  const m = menuFor(customer, now);
  const c: Ctx = { hi: rnd() < 0.4, turns: [], m, meal };
  build(c);
  const expect = { matches: c.turns.map((t) => (["browse", "find", "filter", "refine", "correct", "switch", "more"].includes(t.kind) ? matches37(m, t.state).length : null)) };
  out.push({ id: `f37-${String(++n).padStart(3, "0")}`, customer, now, tags: [fam, c.hi ? "hinglish" : "english", meal], turns: c.turns, expect });
}
writeFileSync(`${here}sahil37-fresh.jsonl`, out.map((x) => JSON.stringify(x)).join("\n") + "\n");
console.log(`fresh: ${out.length} chats, ${out.reduce((s, x) => s + x.turns.length, 0)} turns, ${out.filter((x) => (x.expect!.matches as Array<number | null>).some((v) => v === 0)).length} with a no-match turn, ${out.filter((x) => x.tags.includes("hinglish")).length} Hinglish`);
