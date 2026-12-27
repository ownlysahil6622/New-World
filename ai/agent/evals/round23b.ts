// Round 23 (B) eval: decision 0017 §4, §5, §6, §7, §10. Owner: Liang. Runs on the round 22 grader (every earlier
// rule still applies), on the seed catalogue, at the fixed eval clock (Wed 23 Dec 2026, 19:30 IST). Adds:
//   B1 reorder   `mainQty`: the hero's (or the bill's) line for this dish has this qty (servings from `serves`).
//   B2 trust     `sample`: the line says "(sample data)"; `noClaim`: never "safe", "guaranteed" or "fresh" as a claim.
//   B3 best      `heroDiet`: the card pointed at (highlight, else the hero) has a main of this diet.
//   B4 compare   `compare`: `compare.optionIds` has two ids, in `options`, in that order.
//   B5 pay       `noBrowse`: no browse chip (Show more, Milder, Why this?, ...) on the reply.
//   B6 voice     `spokenMax`: the spoken line has at most this many words.
//   B7 spice     `noSpiceNote`: no spice words in the line ("heat you like", "milder than", "spicier than").
//   B8 bill      `billHas`: the bill (confirmation) has a line matching this regex.
import type { Dish, OptionCard, OrdersService, Quote } from "@newworld/orders/types";
import type { OrderingAgent } from "../src/index.ts";
import { runR22, type R22Case, type R22Check } from "./round22.ts";
import type { R13Result } from "./round13.ts";

export interface R23BCheck extends R22Check {
  mainQty?: [string, number];
  sample?: boolean;
  noClaim?: boolean;
  heroDiet?: "veg" | "egg" | "non_veg";
  compare?: boolean;
  noBrowse?: boolean;
  spokenMax?: number;
  noSpiceNote?: boolean;
  billHas?: string;
}

export interface R23BCase extends Omit<R22Case, "grade"> {
  grade: Record<string, R23BCheck>;
}

const MINE = ["mainQty", "sample", "noClaim", "heroDiet", "compare", "noBrowse", "spokenMax", "noSpiceNote", "billHas"] as const;
const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const BROWSE = /^(?:show (?:\d+ )?(?:more|others?)|milder|spicier|cheaper|less spicy|why this\??|which is best for me\??|show 3 more(?: [a-z]+)?)$/i;

export async function runR23B(agent: OrderingAgent, orders: OrdersService & { _quotes?: Map<string, Quote> }, c: R23BCase, payAttempts: () => number): Promise<R13Result> {
  const base: Record<string, R22Check> = {};
  for (const [k, v] of Object.entries(c.grade)) {
    const rest: Record<string, unknown> = { ...v };
    for (const m of MINE) delete rest[m];
    base[k] = rest as R22Check;
  }
  const r = await runR22(agent, orders, { ...c, grade: base } as R22Case, payAttempts);
  const g = r.grade;
  // Decision 0017 §5 (Steve, round 23): kitchen trust answers carry "(sample data)" in the line itself. Round 18's
  // W4 ("no 'sample' in the line") stays for every other turn, and for every spoken line.
  // Round 24 (0019 #10): the compare verdict leans on sample ratings and says "(sample data)" in its line.
  const labelled = new Set([...Object.entries(c.grade).filter(([, v]) => v.sample).map(([k]) => (k === "last" ? (r.replies?.length ?? 0) : Number(k))), ...(r.replies ?? []).flatMap((x, i) => (x.compare || /(?:For you: |a tie)[^.]*\(sample data\)\.$/.test(x.text) ? [i + 1] : []))]);
  g.reasons = g.reasons.filter((x) => !(/^@(\d+) W4 "sample" in the line/.test(x) && labelled.has(Number(/^@(\d+)/.exec(x)![1]))));
  if (!g.reasons.length) g.pass = true;
  const fail = (msg: string) => {
    g.pass = false;
    g.reasons.push(msg);
  };
  const mainOf = (card: OptionCard): Dish | undefined => {
    const all = card.dishes.map((d) => orders.getDish(d.dishId)).filter((d): d is Dish => !!d);
    return all.find((d) => !SIDE.has(d.course)) ?? all[0];
  };
  for (const [key, chk] of Object.entries(c.grade)) {
    const i = key === "last" ? (r.replies?.length ?? 0) - 1 : Number(key) - 1;
    const rep = r.replies?.[i];
    const at = `@${key}`;
    if (!rep) continue;
    const cards = rep.options ?? [];
    if (chk.mainQty) {
      const [re, qty] = chk.mainQty;
      const lines = rep.confirmation ? rep.confirmation.lines.map((l) => ({ name: l.name, qty: l.qty })) : (cards.find((x) => x.optionId === rep.pick) ?? cards[0])?.dishes.map((d) => ({ name: d.name, qty: d.qty })) ?? [];
      const l = lines.find((x) => new RegExp(re, "i").test(x.name));
      if (!l) fail(`${at} B1 no line /${re}/: ${lines.map((x) => x.name).join(", ") || rep.text}`);
      else if (l.qty !== qty) fail(`${at} B1 ${l.name} x${l.qty}, expected x${qty}`);
    }
    if (chk.sample && !/\(sample data\)|sample data/.test(rep.text)) fail(`${at} B2 no "(sample data)" label: ${rep.text}`);
    if (chk.noClaim && /\b(?:safe|guaranteed|guarantee)\b|\b(?:it is|it's|is|are|always|made) fresh\b|\bfreshly\b/i.test(rep.text)) fail(`${at} B2 a claim we can't make: ${rep.text}`);
    if (chk.heroDiet) {
      const seen = (r.replies ?? []).slice(0, i + 1).flatMap((x) => x.options ?? []);
      const pointed = rep.highlight ? seen.find((x) => x.optionId === rep.highlight) : (cards.find((x) => x.optionId === rep.pick) ?? cards[0]);
      const d = pointed ? mainOf(pointed) : undefined;
      if (!d) fail(`${at} B3 nothing pointed at: ${rep.text}`);
      else if (d.diet !== chk.heroDiet) fail(`${at} B3 ${d.name} is ${d.diet}, expected ${chk.heroDiet}`);
    }
    if (chk.compare) {
      const ids = rep.compare?.optionIds ?? [];
      if (ids.length !== 2) fail(`${at} B4 no two-column compare: ${rep.text}`);
      else if (ids.join() !== cards.slice(0, 2).map((x) => x.optionId).join()) fail(`${at} B4 compare ids are not the cards in options`);
    }
    if (chk.noBrowse) for (const s of rep.suggestions ?? []) if (BROWSE.test(s)) fail(`${at} B5 browse chip "${s}" while paying`);
    if (chk.spokenMax && rep.spoken && rep.spoken.trim().split(/\s+/).length > chk.spokenMax) fail(`${at} B6 spoken is ${rep.spoken.trim().split(/\s+/).length} words: ${rep.spoken}`);
    if (chk.noSpiceNote && /heat you like|milder than|spicier than|kind of heat/i.test(rep.text)) fail(`${at} B7 spice note: ${rep.text}`);
    if (chk.billHas && !rep.confirmation?.lines.some((l) => new RegExp(chk.billHas!, "i").test(l.name))) fail(`${at} B8 no bill line /${chk.billHas}/`);
  }
  if (g.reasons.length) g.pass = false;
  return r;
}
