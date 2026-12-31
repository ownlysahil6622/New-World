// Writes evals/sahil37-variants.jsonl (open) and evals/sahil37-unseen.jsonl (sealed for fixers). Owner: Julie.
//   node --experimental-strip-types --no-warnings evals/sahil37-gen.ts
// Seeded and deterministic. Variants of Sahil's five round 37 sessions over other meals, cuisines, dishes, tastes and
// diets that exist in the menu, in English and Hinglish. Each turn carries the state the customer meant; the runner
// decides pass or fail from the menu at run time. `expect` records match counts when the set was written (reading only).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CUISINES37, foodEn, loadMenu36, matches37, pool, SUB37, type Menu36, type S37Chat, type S37State, type S37Turn } from "./sahil37-lib.ts";

const mod = (await import("@newworld/orders")) as any;
const here = fileURLToPath(new URL(".", import.meta.url));

let seed = 37_2026;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const chance = (p: number) => rnd() < p;
const shuffle = <T,>(xs: readonly T[]) => [...xs].map((x) => [rnd(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

const TIMES = { lunch: "2026-12-28T13:00:00+05:30", dinner: "2026-12-28T20:00:00+05:30" };
const CUSTOMERS = ["cus_demo2", "cus_demo2", "cus_demo2", "cus_demo3", "cus_demo"];
const menus = new Map<string, Menu36>();
function menuFor(cus: string, now: string): Menu36 {
  const k = `${cus}|${now}`;
  if (!menus.has(k)) { const clock = Date.parse(now); menus.set(k, loadMenu36(mod.createOrdersService({ now: () => clock }), cus, mod)); }
  return menus.get(k)!;
}
const FOODS = ["biryani", "dosa", "pizza", "paneer", "burger", "noodles", "momos", "idli", "pasta", "fried_rice", "sandwich", "kebab", "roll", "thali"];
const a = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");

// ---------------------------------------------------------------- phrasing pools
const BROAD = {
  lunch: { en: ["Something for lunch", "I want lunch", "What's good for lunch?", "Lunch ideas?", "I'm hungry, it's lunchtime"], hi: ["lunch ke liye kuch", "lunch mein kya khaun?", "dopahar ka khana chahiye", "bhook lagi hai, lunch"] },
  dinner: { en: ["Something for dinner", "I want dinner", "What's good for dinner tonight?", "Dinner ideas?", "I'm hungry"], hi: ["dinner ke liye kuch", "raat ka khana chahiye", "dinner mein kya hai?", "bhook lagi hai"] },
};
const MORE_CATS = { en: ["Do you have more options?", "What else is there?", "Any other kinds?", "More options"], hi: ["aur options hain?", "aur kya hai?", "kuch aur type?"] };
const CUISINE_PICK = { en: [(c: string) => `Let's go with ${c}`, (c: string) => `${c} please`, (c: string) => `I'll have ${c}`, (c: string) => `Show me ${c}`], hi: [(c: string) => `${c} chalega`, (c: string) => `${c} dikhao`, (c: string) => `chalo ${c} karte hain`] };
const MORE = { en: ["More options", "Show me more", "Any more?", "What else?"], hi: ["aur dikhao", "aur options", "aur kuch dikhao"] };
const FIND = { en: [(f: string) => `A ${f}`, (f: string) => `I want ${a(f)} ${f}`, (f: string) => `Show me ${f}`, (f: string) => `${f} please`], hi: [(f: string) => `${f} chahiye`, (f: string) => `${f} dikhao`, (f: string) => `mujhe ${f} khana hai`] };
const PRICE = { en: [(p: number) => `under ${p}`, (p: number) => `below ${p} rupees`, (p: number) => `max ${p}`], hi: [(p: number) => `${p} ke andar`, (p: number) => `${p} se kam`] };
const RATE = { en: [(r: number) => `${r} plus rated`, (r: number) => `rated ${r} plus`, (r: number) => `at least ${r} stars`], hi: [(r: number) => `${r} se upar rating`, (r: number) => `kam se kam ${r} rating`] };
const ETA = { en: [(e: number) => (e === 30 ? "under 30 minutes" : `within ${e} minutes`), (e: number) => `delivered in ${e} minutes`], hi: [(e: number) => (e === 30 ? "aadhe ghante mein" : `${e} minute ke andar`), (e: number) => `${e} min mein`] };
const TIGHTEN = { en: [(p: number) => `Make it under ${p}`, (p: number) => `Actually, under ${p}`, (p: number) => `Can you do under ${p}?`], hi: [(p: number) => `${p} ke andar kar do`, (p: number) => `${p} se kam mein dikhao`] };
const CORRECT = { en: [(f: string) => `I asked for ${a(f)} ${f}`, (f: string) => `No, I said ${f}`, (f: string) => `I wanted ${f}`], hi: [(f: string) => `maine ${f} bola tha`, (f: string) => `arre ${f} bola tha maine`] };
const SWITCH = { en: [(f: string) => `Forget that, I want ${a(f)} ${f}`, (f: string) => `Scrap that, ${f} please`, (f: string) => `Never mind, get me ${f}`], hi: [(f: string) => `chhodo, ${f} chahiye`, (f: string) => `rehne do, ${f} dikhao`] };
const EXCL = { en: [(x: string[]) => `Anything other than ${x.slice(0, -1).join(", ")} or ${x[x.length - 1]}?`, (x: string[]) => `Not ${x.slice(0, -1).join(", ")} or ${x[x.length - 1]}. What else?`, (x: string[]) => `Something besides ${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}?`], hi: [(x: string[]) => `${x.join(", ")} ke alawa kya hai?`, (x: string[]) => `${x.join(", ")} nahi chahiye, aur kya hai?`] };
const TASTES: Array<{ s: Partial<S37State>; en: string[]; hi: string[] }> = [
  { s: { spice: "spicy", diet: "veg" }, en: ["Something spicy, but vegetarian", "Spicy and veg please", "Something hot, vegetarian"], hi: ["kuch teekha, par veg", "spicy veg kuch"] },
  { s: { spice: "spicy" }, en: ["Something spicy", "I want something really spicy"], hi: ["kuch teekha chahiye", "ekdum spicy kuch"] },
  { s: { diet: "veg" }, en: ["Something vegetarian", "Veg only please"], hi: ["kuch veg dikhao", "sirf veg"] },
  { s: { diet: "non_veg", spice: "spicy" }, en: ["Something spicy with chicken or meat", "Spicy non-veg please"], hi: ["kuch teekha non-veg", "spicy non veg chahiye"] },
  { s: { diet: "veg", spice: "mild" }, en: ["Something mild and vegetarian", "Veg, not spicy at all"], hi: ["veg, bilkul teekha nahi", "halka veg kuch"] },
];
const REFINE = { en: [(f: string) => `Actually, make it ${f}`, (f: string) => `Make that ${f}`, (f: string) => `Only ${f}`], hi: [(f: string) => `${f} kar do`, (f: string) => `actually ${f} chahiye`] };
const ORDER_FIRST = { en: ["Order the first one", "The first one please", "Get me the first one"], hi: ["pehla wala order karo", "pehla wala de do"] };
const UNCLEAR = ["the uh can you um", "hmm what about the", "uh yeah the thing the", "umm the uh thing with the", "haan woh... wala... kya tha", "can you get me the... uh", "ehh I want the, you know", "wo jo... matlab", "mm hmm uhh the one", "the the uh with the"];

const PRICES = [100, 150, 200, 250, 300, 350];
const ETAS = [30, 30, 45, 60];

interface Ctx { hi: boolean; turns: S37Turn[]; m: Menu36; meal: "lunch" | "dinner" }
const sayP = (c: Ctx, p: { en: readonly any[]; hi: readonly any[] }, ...xs: any[]) => { const f = pick(c.hi ? p.hi : p.en); return typeof f === "function" ? f(...xs) : f; };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
function filterLine(c: Ctx, s: S37State): string {
  const parts: string[] = [];
  if (s.maxPrice != null) parts.push(sayP(c, PRICE, s.maxPrice));
  if (s.minRating != null) parts.push(sayP(c, RATE, s.minRating));
  if (s.maxEta != null) parts.push(sayP(c, ETA, s.maxEta));
  return cap(parts.join(", "));
}
const foodsOk = (m: Menu36) => FOODS.filter((f) => pool(m, { food: f }).length >= 6);

// ---------------------------------------------------------------- the five flows
function flow1(c: Ctx) { // broad > more categories > cuisine > more
  const cu = pick(Object.keys(CUISINES37));
  c.turns.push({ say: sayP(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: sayP(c, MORE_CATS), kind: "more_cats", state: {} });
  c.turns.push({ say: sayP(c, CUISINE_PICK, CUISINES37[cu]!.en), kind: "browse", state: { cuisine: cu } });
  c.turns.push({ say: sayP(c, MORE), kind: "more", state: { cuisine: cu } });
  if (chance(0.3)) c.turns.push({ say: sayP(c, MORE), kind: "more", state: { cuisine: cu } });
}
function flow2(c: Ctx) { // broad > dish > 3 filters > tighter price > correction > switch (filters cleared)
  const f = pick(foodsOk(c.m));
  const f2 = pick(foodsOk(c.m).filter((x) => x !== f));
  c.turns.push({ say: sayP(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: sayP(c, FIND, foodEn(f)), kind: "find", state: { food: f } });
  const p = pick(PRICES.slice(1)), r = pick([4, 4, 4.5]), e = pick(ETAS);
  const st: S37State = { food: f, maxPrice: p, minRating: r, maxEta: e };
  c.turns.push({ say: filterLine(c, st), kind: "filter", state: st });
  const p2 = pick(PRICES.filter((x) => x < p));
  const st2 = { ...st, maxPrice: p2 };
  c.turns.push({ say: sayP(c, TIGHTEN, p2), kind: "filter", state: st2 });
  c.turns.push({ say: sayP(c, CORRECT, foodEn(f)), kind: "correct", state: st2 });
  c.turns.push({ say: sayP(c, SWITCH, foodEn(f2)), kind: "switch", state: { food: f2 }, oldState: st2 });
}
function flow3(c: Ctx) { // broad > exclude three > taste/diet > more
  const ex = shuffle(FOODS).slice(0, 3);
  const taste = pick(TASTES);
  c.turns.push({ say: sayP(c, BROAD[c.meal]), kind: "broad", state: {} });
  c.turns.push({ say: sayP(c, EXCL, ex.map(foodEn)), kind: "exclude_cats", state: { exclude: ex } });
  const st: S37State = { ...taste.s, exclude: ex };
  c.turns.push({ say: pick(c.hi ? taste.hi : taste.en), kind: "browse", state: st });
  c.turns.push({ say: sayP(c, MORE), kind: "more", state: st });
}
function flow4(c: Ctx) { // dish > 2 filters > narrower dish > order the first one
  const subs = Object.keys(SUB37).filter((k) => pool(c.m, { food: k }).length >= 3);
  const sub = pick(subs);
  const parent = SUB37[sub]!.parent;
  c.turns.push({ say: sayP(c, FIND, foodEn(parent)), kind: "find", state: { food: parent } });
  let st: S37State = { food: parent, maxPrice: pick([150, 200, 250, 300, 350]), minRating: 4 };
  for (let i = 0; i < 20 && matches37(c.m, { ...st, food: sub }).length < 2; i++) st = { ...st, maxPrice: (st.maxPrice ?? 0) + 50 };
  c.turns.push({ say: filterLine(c, st), kind: "filter", state: st });
  c.turns.push({ say: sayP(c, REFINE, foodEn(sub)), kind: "refine", state: { ...st, food: sub } });
  c.turns.push({ say: sayP(c, ORDER_FIRST), kind: "order_first", state: { ...st, food: sub } });
}
function flow5(c: Ctx) { // unclear speech, fresh or mid-chat
  if (chance(0.5)) {
    const f = pick(foodsOk(c.m));
    if (chance(0.5)) c.turns.push({ say: sayP(c, BROAD[c.meal]), kind: "broad", state: {} });
    else c.turns.push({ say: sayP(c, FIND, foodEn(f)), kind: "find", state: { food: f } });
  }
  const last = c.turns[c.turns.length - 1]?.state ?? {};
  c.turns.push({ say: pick(UNCLEAR), kind: "unclear", state: last });
}

const FLOWS: Array<[string, number, (c: Ctx) => void]> = [["S1-like", 38, flow1], ["S2-like", 40, flow2], ["S3-like", 38, flow3], ["S4-like", 40, flow4], ["S5-like", 34, flow5]];
const out: Record<string, S37Chat[]> = {};
let n = 0;
for (const [fam, count, build] of FLOWS) {
  out[fam] = [];
  for (let i = 0; i < count; i++) {
    const meal = chance(0.5) ? "lunch" : "dinner";
    const customer = pick(CUSTOMERS), now = TIMES[meal];
    const m = menuFor(customer, now);
    const c: Ctx = { hi: chance(0.4), turns: [], m, meal };
    build(c);
    const expect = { matches: c.turns.map((t) => (["browse", "find", "filter", "refine", "correct", "switch", "more"].includes(t.kind) ? matches37(m, t.state).length : null)) };
    out[fam]!.push({ id: `s37-${String(++n).padStart(3, "0")}`, customer, now, tags: [fam, c.hi ? "hinglish" : "english", meal], turns: c.turns, expect });
  }
}
// 40 sealed chats, spread over the flows in proportion; the rest are open.
const unseen: S37Chat[] = [], variants: S37Chat[] = [];
const total = FLOWS.reduce((s, [, k]) => s + k, 0);
for (const [fam, count] of FLOWS) {
  const take = Math.round((count * 40) / total);
  const xs = shuffle(out[fam]!);
  unseen.push(...xs.slice(0, take));
  variants.push(...xs.slice(take));
}
while (unseen.length > 40) variants.push(unseen.pop()!);
while (unseen.length < 40) unseen.push(variants.splice(Math.floor(rnd() * variants.length), 1)[0]!);
const byId = (x: S37Chat, y: S37Chat) => x.id.localeCompare(y.id);
writeFileSync(`${here}sahil37-variants.jsonl`, variants.sort(byId).map((x) => JSON.stringify(x)).join("\n") + "\n");
writeFileSync(`${here}sahil37-unseen.jsonl`, unseen.sort(byId).map((x) => JSON.stringify(x)).join("\n") + "\n");
const noMatch = (xs: S37Chat[]) => xs.filter((x) => (x.expect!.matches as Array<number | null>).some((v) => v === 0)).length;
console.log(`variants: ${variants.length} chats, ${variants.reduce((s, x) => s + x.turns.length, 0)} turns, ${noMatch(variants)} with a no-match turn, ${variants.filter((x) => x.tags.includes("hinglish")).length} Hinglish`);
console.log(`unseen: ${unseen.length} chats (sealed, counts only)`);
