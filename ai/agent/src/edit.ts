// Change it by talking (round 4, item 3). Owner: Liang.
// Short follow-ups edit the cards the customer is looking at, instead of starting a new search:
//   "spicier" / "thoda aur teekha", "less spicy", "cheaper" / "sasta wala", "add a coke",
//   "add dessert", "no naan" / "naan hata do", "one more" / "ek aur", "make it for three".
// Picks ("the second one", "doosra wala") are handled before this in index.ts and only open the
// bill; nothing here confirms or pays. Every edit is re-carted and re-quoted through the guarded
// tools, so diet, allergens and "totals only from quotes" hold exactly as for a new search.
// Free, deterministic, offline: the same in rules mode, the Claude hybrid and the browser build.
import { isAffirm, s24 } from "./state.ts";
import { r20 } from "./r20.ts";
import { talk } from "./page.ts";
import type { AgentReply, Course, DishHit, OptionCard, Quote, TasteEditSignal } from "@newworld/orders/types";
import { effectiveDiet, rupees, formatEta, spendPaise, type GuardedTools } from "./guard.ts";
import { canonicalise } from "./language/understand.ts";
import { NONVEG_WORDS, SIDE_WORDS, SWEET_WORDS } from "./language/lexicon.ts";
import { collectHits, headlineFor, parseRequest, priceAllIn, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { annotateWhy, cardFacts, spiceSpan, SPICE_WORDS } from "./why.ts";
import { BREADS_PER_PERSON, breadQty as tableBreadQty } from "./portion.ts";
import { addOnPair } from "./wishgate.ts";
import { voice } from "./voice.ts";
import { emptyWishes, type Wishes } from "./wishes.ts";

type Line = { dishId: string; qty: number };
interface Shown {
  quote: Quote;
  lines: Line[];
}

export type Edit =
  | { kind: "spice"; dir: 1 | -1; abs?: boolean }
  | { kind: "cheaper" }
  | { kind: "add"; what: string; qty: number; said?: boolean }
  | { kind: "remove"; what: string }
  | { kind: "people"; to?: number; plus?: number };

const SIDE: Course[] = ["bread", "drink", "side", "dessert"];
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const YES = /^(?:yes|yeah|yep|yup|ok|okay|sure|haan|han|haa|ha|ji|haan ji|ji haan|theek hai|thik hai|chalega|go ahead|do it|want it|i want it|show it|show me|yes,? show it|yes please|haan dikhao|dikhao|fine)(?: please| pls| show it| go ahead)?[.! ]*$/;
const NO = /^(?:no|nope|nah|nahi|na|no thanks|no thank you|no keep it|keep it|leave it|no leave it|no change|rehne do|nahi chahiye|no need)(?: please| pls| as it is| as it was| thanks)?$/;
const CHEAPER_PICK = /^(?:a |something )?(?:cheaper|sasta|sasti|cheapest)(?: pick| one| option| wala| wali)?(?: please)?$/;

// Round 28 (B/A from the unseen set): any "also / bhi / aur / sath mein / plus" with a food is an addition to the
// order on screen, in English or Hinglish, whatever the verb ("daal do", "de do", "chahiye", "add kar do").
const ADD_SIGNAL = /\b(?:also|bhi|aur|sath|saath|plus|too|as well|add|along|alongside|extra|with it|with that|on the side)\b/;
const NOT_ADD = /\b(?:instead|rather|only|sirf|not|no|nahi|nahin|mat|hatao|hata|remove|without|cancel|change|replace|dikhao|show|options|else|other|another|different|person|people|log|logon|banda|guest|chalega|chalegi|works|fine|theek|thik|ok|okay|good|better|cheaper|spicy|spicier|mild|milder|less|more|for me|for him|for her|for my)\b/;
const ADD_FILLER = /\b(?:and|also|plus|aur|bhi|sath mein|saath mein|sath me|saath me|ke sath|ke saath|sath|saath|with it|with that|with this|along with it|along with that|alongside|as well|too|please|pls|add karo|add kar do|add kardo|add|kar do|kardo|karo|kar|daal do|dal do|daalo|dalo|daal|dal do|de do|dedo|dena|chahiye|bhejo|mangwa do|mangwado|mangao|get me|get|give me|i want|i ll have|we want|want|need|some|something|kuch|a|an|one|ek|the|extra|after|afterwards|later|after that|for dessert|for after|isme|ismein|on the side|side me|uske|iske|to it|to that|to this)\b/g;

/** "aur ek gulab jamun bhi daal do", "kuch meetha bhi", "sath mein ek coke", "plus something sweet": an addition, or undefined. */
export function addOnOf(text: string): Edit | undefined {
  if (/\?/.test(text)) return undefined;
  const w = canonicalise(text).words.replace(/[.,!]+/g, " ").replace(/\s+/g, " ").trim();
  if (!ADD_SIGNAL.test(w) || NOT_ADD.test(w) || w.split(" ").length > 10) return undefined;
  const qm = /(?:^| )(\d) (?!min|star|rs)/.exec(w);
  let t = ` ${w.replace(/(?:^| )\d(?= )/g, " ")} `;
  for (let i = 0; i < 3; i++) t = t.replace(ADD_FILLER, " ");
  let what = t.replace(/\s+/g, " ").trim();
  if (/^(?:(?:meetha|mitha|mithai|sweet|sweets|dessert|desserts|sweet dish|kuch|something)(?: |$))+$/.test(what) && what !== "kuch" && what !== "something") what = "sweet";
  else if (/^(?:thanda|thanda drink|cold drink|cold drinks|soft drink|soft drinks|drink|drinks|cold|thandi|beverage)$/.test(what)) what = "drink";
  if (!what || what.split(" ").length > 3) return undefined;
  const p = parseRequest(what, 2);
  const food = what === "sweet" || what === "drink" || p.keywords.length > 0 || p.meal === "dessert" || new RegExp(`^(?:${SIDE_WORDS})`).test(what);
  if (!food || p.people || p.budgetPaise || p.allergens.length || p.diet) return undefined;
  return { kind: "add", what, qty: qm ? Number(qm[1]) : 1, ...(qm ? { said: true } : {}) };
}

/** Reads a follow-up as an edit of the cards on screen, or undefined. */
export function parseEdit(text: string): Edit | undefined {
  const addOn = addOnOf(text);
  if (addOn) return addOn;
  const { words, canonical } = canonicalise(text);
  // Round 28 (fix 7): "isme ... bhi add kar do", "with this, ..." point at the order on screen: the rest is the edit.
  const w = words.replace(/[.!?]+$/g, "").trim().replace(/^(?:isme|ismein|is mein|is me|iske saath|iske sath|with this|with that|to this|to that|in this)\s+/, "");
  const c = canonical.replace(/\s+/g, " ").trim();
  if (w.split(" ").length > 7) return undefined;
  // "actually she also wants something sweet after", "he wants a coke too": an addition to the order, never a new one.
  const also = /^(?:actually |oh |and |ok |okay |also |plus )*(?:she|he|they|we|i|my [a-z]+|mom|dad|papa|mummy) (?:also |too |bhi )?(?:wants?|would like|d like|needs?|will have|ll have|wants to have) (?:also |too )?(?:a |an |one |some |something |kuch |ek )?([a-z][a-z ]{1,25}?)(?: (?:too|also|as well|after|afterwards|later|after that|for dessert|bhi|please))*$/.exec(w);
  if (also && /\b(?:also|too|as well|bhi|after|afterwards|later)\b/.test(w) && !/\b(?:instead|rather|only|not)\b/.test(w)) {
    const what = also[1]!.trim().replace(/^(?:something|kuch) /, "");
    if (what && !/^(?:more|else|different|other)$/.test(what)) return { kind: "add", what, qty: 1 };
  }

  // Spice: negations first ("zyada teekha nahi" is milder, never spicier).
  if (/^(?:thoda |little |a bit |bit |slightly |make it |please |pls )*(?:mild|less spicy|milder|less spice|not so spicy|too spicy)(?: karo| kar do| please| pls| now| banao)*$/.test(c) || /^(?:less spicy|milder|too spicy|less hot)/.test(w)) {
    // Round 28: "spicy wala nahi", "not spicy", "mild one": a cap (mild), not "one step milder than this".
    const abs = !/\b(?:less|milder|kam|too|thoda|little|bit|slightly|even|zyada|bahut|very)\b/.test(w);
    return { kind: "spice", dir: -1, ...(abs ? { abs: true } : {}) };
  }
  if (/^(?:thoda |little |a bit |bit |slightly |make it |please |pls )*(?:aur |more |even more |extra )?(?:spicy|spicier|very spicy|hotter|more spicy|more spice|more heat)(?: karo| kar do| please| pls| now| banao)*$/.test(c) && /spic|teekha|hot|heat|mirch/.test(w) && (/aur|more|spicier|hotter|extra|zyada|very|thoda|make it/.test(w))) {
    return { kind: "spice", dir: 1 };
  }
  if (/^(?:something |kuch |make it |thoda |aur |or |even |thoda aur )?(?:cheaper|cheapest|sasta|sasti|saste|less expensive|lower price|kam price|kam daam|budget friendly)(?: one| option| wala| wali| please| pls| karo| kar do| chahiye| hai| version)*$/.test(w) ||
      /^(?:something |kuch )?(?:cheaper|cheapest)(?: one| option| wala| wali| please| pls| karo| kar do| chahiye| hai)*$/.test(c) ||
      // "A cheaper pick" (our own chip) with cards on screen: cheaper than those cards, never a fresh search
      // that drops the budget (it used to show ₹676+ after ₹515 cards for "under 650").
      CHEAPER_PICK.test(w)) {
    return { kind: "cheaper" };
  }

  // People: "one more", "ek aur", "make it for three", "teen log ke liye karo".
  if (/^(?:add |please |pls )?(?:one more|1 more|1 aur|aur 1|1 aur plate|1 plate aur|one more plate)(?: please| pls| of (?:that|it|those)| de do| chahiye| dena| person| people| banda| log)?$/.test(w) ||
      /^(?:add |plus )?(?:1|one|another) (?:more )?(?:person|people|guest|banda|log)(?: please)?$/.test(w)) {
    return { kind: "people", plus: 1 };
  }
  const p = parseRequest(text, 2);
  if (p.people && !p.keywords.length && !p.meal && !p.budgetPaise && !p.diet && /\b(?:make it|make that|change it|change to|instead|actually|karo|kar do|now|ab)\b/.test(w)) {
    return { kind: "people", to: p.people };
  }

  // Remove: "no naan", "remove the naan", "without raita", "naan hata do".
  let m = w.match(/^(?:please |pls )?(?:no|remove|without|drop|skip|minus|hold the|take out|take off|bina)\s+(?:the |a |an |that )?([a-z][a-z ]{1,30}?)(?: please| pls)?$/) ??
    w.match(/^(?:the )?([a-z][a-z ]{1,30}?)\s+(?:hata do|hatao|hata dijiye|nikal do|nikalo|remove karo|remove kar do|mat dalo|mat do|nahi chahiye|not needed)$/);
  if (m) return { kind: "remove", what: m[1]!.trim() };

  // Add: "add a coke", "add dessert", "also a lassi", "ek coke bhi", "2 naan aur".
  m = w.match(/^(?:please |pls |also |and |aur |plus )*(?:add|include|throw in|get me|get|with|daal do|dal do|add karo)\s+(?:a |an |one |some |ek |(\d) )?([a-z][a-z ]{1,30}?)(?:\s+(?:too|also|bhi|please|pls|karo|kar do|as well|to it|with it|add karo|daal do))*$/) ??
    w.match(/^(?:also |plus )?(?:a |an |one |(\d) )?([a-z][a-z ]{1,30}?) (?:bhi|aur|too|also|as well)(?: add)?(?: karo| kar do| daal do| dalo| chahiye| de do| dena| please)?$/) ??
    // Hinglish verb-last: "ek coke add kar do", "2 naan add karo", "ek lassi daal do", "coke bhi mangwa do".
    w.match(/^(?:also |plus |aur )?(?:a |an |one |ek |(\d) )?([a-z][a-z ]{1,30}?)(?: bhi)? (?:add|daal|dal|mangwa|mangva|laga)(?: kar| karo| kardo| kar do| kar dijiye| do| dena| de do| please)*$/);
  if (m) {
    const what = m[2]!.trim();
    if (/^(?:more|one more|person|people|guest|log)$/.test(what)) return { kind: "people", plus: 1 };
    return { kind: "add", what, qty: m[1] ? Number(m[1]) : 1, ...(m[1] ? { said: true } : {}) };
  }
  return undefined;
}

/**
 * The cards on screen, from conversation state. Round 7: a list shows up to seven rows. A cart edit
 * ("add a coke", "no naan", "for 3") changes the hero only and answers with one card; "spicier" and
 * "cheaper" keep their round 4 behaviour on the top two rows. Either way it stays fast and short.
 */
const EDIT_TOP = 1;
function shownCards(tools: GuardedTools): Shown[] {
  const out: Shown[] = [];
  for (const id of tools.state.lastOptionIds) {
    const o = tools.state.options.get(id);
    const q = o && tools.state.quotes.get(o.quoteId);
    if (!q) continue;
    out.push({ quote: q, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) });
  }
  return out;
}

export interface EditResult {
  reply: AgentReply;
  signal?: TasteEditSignal;
}

/**
 * Handles a follow-up that edits the shown cards, or a yes to a pending offer.
 * Returns undefined when the message is not an edit (the normal engines then answer).
 */
export function editReply(ctx: PlanContext, text: string): EditResult | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const req = (st.lastRequest as ParsedRequest | undefined) ?? { kind: "order", keywords: [], allergens: [] };
  // Chips arrive with punctuation ("Yes, show it", "No, keep it"); canonicalise spaces it out.
  const words = canonicalise(text).words.replace(/[,.!?]+/g, " ").replace(/\s+/g, " ").trim();

  // A yes (or "a cheaper pick") to the offer we made last turn.
  const pending = st.pending;
  st.pending = undefined;
  if (pending && (YES.test(words) || isAffirm(text))) {
    const card = quoteCard(tools, pending.restaurantId, pending.lines, pending.people);
    if (card) {
      // The customer chose to go over the budget they said; it no longer caps this conversation. A yes to a swap
      // ("Add X instead?") is not that: the budget stays.
      st.lastRequest = pending.kind === "alt" ? { ...req, kind: req.kind === "usual" ? req.kind : "order" } : { ...req, kind: req.kind === "usual" ? req.kind : "order", people: pending.people, budgetPaise: undefined, budgetInWords: undefined };
      st.lastOptionIds = [card.optionId];
      annotateWhy(tools, [card], { people: pending.people, spice: req.spice });
      // Part 4 (and 3.9): the total always comes with what it is for.
      const what = card.dishes.map((d) => `${d.qty > 1 ? `${d.qty} × ` : ""}${d.name}`).join(" + ");
      return { reply: { text: `Here it is: ${what}, ${rupees(card.bill.grandTotalPaise)} all in. Tap to order.`, options: [card], suggestions: ["Cheaper", "Add a drink", "Something else"] } };
    }
  }
  // Round 28 (Steve, live): "spicy wala nahi" to an offer that is already mild: say so, and the offer stands.
  if (pending) {
    const e = parseEdit(text);
    if (e?.kind === "spice" && e.dir < 0 && e.abs) {
      const mains = pending.lines.map((l) => tools.dish(l.dishId)).filter((d) => d && !SIDE.includes(d.course) && d.course !== "dessert" && d.course !== "drink");
      const card = mains.length && mains.every((d) => d!.spiceLevel <= 1) ? quoteCard(tools, pending.restaurantId, pending.lines, pending.people) : undefined;
      if (card) {
        st.pending = pending;
        const name = mains[0]!.name.replace(/\s*\([^)]*\)/g, "");
        const over = req.budgetPaise && spendPaise(tools.state, card.bill) > req.budgetPaise ? `, ${rupees(spendPaise(tools.state, card.bill) - req.budgetPaise)} over your ${rupees(req.budgetPaise)}` : "";
        return { reply: { text: `The ${name} is already mild, so it stays. That's ${rupees(card.bill.grandTotalPaise)} all in${over}. Want it?`, suggestions: ["Yes", "Something else"] } };
      }
    }
  }
  if (pending && CHEAPER_PICK.test(words) && req.kind === "order" && req.budgetPaise) {
    // Keep the budget; allow a mix (one of what they asked + something cheaper) or the nearest dish.
    return { reply: replyForRequest(ctx, { ...req, mixOk: true, cheaper: true }), signal: { type: "cheaper" } };
  }

  if (!shownCards(tools).length) return undefined;
  // "No, keep it" / "No thanks" to an offer: nothing changes, the cards on screen stay as they are.
  if (NO.test(words)) {
    return { reply: { text: "Okay, no change. The cards above are as they were.", suggestions: ["Cheaper", "Add a drink", "Something else"] } };
  }
  const edit = parseEdit(text);
  if (!edit) return undefined;
  return applyEdit(ctx, edit);
}

/**
 * Applies one edit to the cards on screen (round 9: the tweak chips call this directly, with no text
 * parse). Undefined when no cards are shown.
 */
/** The order in progress (confirm asked, or bill open), as a card with its exact dishes and quantities, freshly quoted. */
function orderCardOf(tools: GuardedTools): OptionCard | undefined {
  const st = tools.state as { m31?: { stage?: string; pending?: { conf?: { restaurant: { id: string }; lines: Array<{ dishId: string; qty: number }> } } } };
  const conf = (st.m31?.stage ? st.m31.pending?.conf : undefined) ?? voice(tools.state).bill?.conf;
  if (!conf?.lines?.length) return undefined;
  try {
    const q = tools.quote(tools.buildCart(conf.restaurant.id, conf.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
    const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, 1), "");
    tools.state.lastCards = [...((tools.state.lastCards ?? []) as OptionCard[]), card];
    return card;
  } catch {
    return undefined;
  }
}

export function applyEdit(ctx: PlanContext, edit: Edit): EditResult | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const req = (st.lastRequest as ParsedRequest | undefined) ?? { kind: "order", keywords: [], allergens: [] };
  const all = shownCards(tools);
  if (!all.length) return undefined;
  let shown = all.slice(0, EDIT_TOP);

  const people = Math.max(req.people ?? 1, (req.parts ?? []).reduce((n, p) => n + p.count, 0), 1);
  const menuCache = new Map<string, DishHit[]>();
  const toppedUp = new Set<string>();
  const menu = (rid: string) => {
    if (!menuCache.has(rid)) {
      const all = collectHits(tools, { kind: "order", keywords: [], allergens: [], diet: req.diet });
      for (const h of all) {
        const arr = menuCache.get(h.restaurant.id) ?? [];
        arr.push(h);
        menuCache.set(h.restaurant.id, arr);
      }
    }
    // Round 17: the pages above are nearest-first and capped, so with 4,000+ dishes a kitchen's own desserts
    // or drinks could fall off ("Amritsari Tandoor doesn't have dessert" while it sells Phirni). Top up this
    // kitchen's menu by name, through the same safe search (diet and allergy filters from the service).
    if (!toppedUp.has(rid)) {
      toppedUp.add(rid);
      const arr = menuCache.get(rid) ?? [];
      const have = new Set(arr.map((h) => h.dish.name));
      // Round 27 (112k dishes): the kitchen's whole safe menu in one call, added name by name in menu order,
      // instead of one search per dish name (2,900 searches on one turn). Older services: by name, as before.
      const whole = tools.safeKitchenMenu(rid, { diet: req.diet });
      const ids = new Set(arr.map((h) => h.dish.id));
      if (whole) {
        const byName = new Map<string, DishHit[]>();
        for (const h of whole) byName.set(h.dish.name, [...(byName.get(h.dish.name) ?? []), h]);
        for (const name of tools.menuNames([rid])) {
          if (have.has(name)) continue;
          for (const h of byName.get(name) ?? []) if (!ids.has(h.dish.id)) (ids.add(h.dish.id), arr.push(h));
        }
      } else {
        for (const name of tools.menuNames([rid])) {
          if (have.has(name)) continue;
          for (const h of tools.searchMenu({ text: name, diet: req.diet, limit: 50 })) {
            if (h.restaurant.id === rid && !ids.has(h.dish.id)) (ids.add(h.dish.id), arr.push(h));
          }
        }
      }
      menuCache.set(rid, arr);
    }
    return (menuCache.get(rid) ?? []).filter((h) => !(req.jain && !(h.dish.jain || h.dish.tags.includes("jain"))));
  };

  switch (edit.kind) {
    case "add": {
      // The hero first. If its kitchen has no such thing, the next row down that does (top three),
      // so "add a drink" is not a dead end when the best place sells no drinks.
      // Round 23 (0017 #8): an edit never swaps what is on the card for another kitchen's dish. A lower row is used
      // only when its main dish is the same dish, and the reply says the kitchen changed.
      let first: EditResult | undefined;
      const mainName = (s: Shown) => {
        const d = s.lines.map((l) => tools.dish(l.dishId)).find((x) => x && !SIDE.includes(x.course));
        return d ? d.name.toLowerCase().replace(/\s*\([^)]*\)/g, "").trim() : "";
      };
      const heroMain = mainName(all[0]!);
      for (const [i, row] of all.slice(0, 3).entries()) {
        if (i > 0 && (!heroMain || mainName(row) !== heroMain)) continue;
        const r = addItem(ctx, [row], menu, edit, req, people);
        first ??= r;
        if (r.reply.options?.length || st.pending) {
          if (i > 0 && r.reply.options?.length) return { ...r, reply: { ...r.reply, text: `${tools.restaurantName(all[0]!.quote.restaurantId)} doesn't have ${article(edit.what)}, so this is the same dish from ${tools.restaurantName(row.quote.restaurantId)}. ${r.reply.text}` } };
          return r;
        }
      }
      // Round 28 (fix 7): "she also wants something sweet after" where the kitchen sells no sweets: the same ask
      // again, at a place that has both (the main stays the kind asked for; nothing else changes).
      if ((/^(?:sweet|sweets|dessert|desserts|meetha|mithai|something sweet|drink)$/.test(edit.what.trim()) || SWEET_WORDS.has(edit.what.trim())) && req.kind === "order") {
        const heroRid = all[0]!.quote.restaurantId;
        const keep = { ids: [...st.lastOptionIds], req: st.lastRequest };
        const again = replyForRequest(ctx, req);
        const rows = shownCards(tools).filter((r) => r.quote.restaurantId !== heroRid).slice(0, 5);
        const isDrink = edit.what.trim() === "drink";
        const kinds = isDrink ? "drinks" : "sweets";
        const heroName = tools.restaurantName(heroRid);
        for (const row of rows) {
          const r = addItem(ctx, [row], menu, edit, req, people);
          const card = r.reply.options?.[0];
          // Both: a main that is not itself the add-on, and the add-on.
          const courses = (card?.dishes ?? []).map((d) => tools.dish(d.dishId)?.course);
          const addCourse = isDrink ? "drink" : "dessert";
          if (card && courses.some((c) => c === addCourse) && courses.some((c) => c && c !== addCourse && !SIDE.includes(c))) {
            // Steve (round 28): one plain line, the same dish (or its closest) and the add-on, as one order.
            const names = card.dishes.map((d) => d.name.replace(/\s*\([^)]*\)/g, ""));
            const both = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
            return { ...r, reply: { ...r.reply, options: [card], text: `${heroName} has no ${kinds}. ${tools.restaurantName(row.quote.restaurantId)} has the ${both}. Want both from there?` } };
          }
        }
        void again;
        st.lastOptionIds = keep.ids;
        st.lastRequest = keep.req;
        // Overnight (Liang): before "no kitchen has both", every open kitchen in range: the same kind of food that
        // keeps the whole wish list, plus the add-on, quoted as one card.
        {
          const heroMain = all[0]!.quote.lines.map((l) => tools.dish(l.dishId)).find((d) => d && !SIDE.includes(d.course));
          const w = (st as { s24?: { wishes?: Wishes } }).s24?.wishes ?? emptyWishes();
          // An order already confirmed or billed keeps its dish (never swapped for another kitchen's main).
          const inProgress = !!orderCardOf(tools);
          const sameMain = inProgress ? heroMain?.name.replace(/\s*\([^)]*\)\s*$/, "").toLowerCase() : undefined;
          const pair = addOnPair(ctx, w, heroRid, isDrink ? "drink" : "dessert", heroMain?.kind, sameMain);
          if (pair) {
            const c = pair.card;
            const names = c.dishes.map((d) => d.name.replace(/\s*\([^)]*\)/g, ""));
            const both = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
            const w0 = (st as { s24?: { wishes?: Wishes } }).s24?.wishes;
            const over = pair.overPaise > 0 && w0?.budget?.maxPaise ? `, ${rupees(pair.overPaise)} over your ${rupees(w0.budget.maxPaise)}` : "";
            st.lastOptionIds = [c.optionId];
            st.pending = undefined;
            return { ...first!, reply: { options: [c], ...(pair.overPaise > 0 ? { closest: c.optionId } : {}), text: `${heroName} has no ${kinds}. ${c.restaurant.name} has the ${both}, ${rupees(c.bill.grandTotalPaise)} in total${over}. Want both from there?`, suggestions: ["Order this", "Something else"] } };
          }
        }
        // No kitchen near you has both: say so, and the first dish stays on offer (a yes still bills it).
        const hero = all[0]!;
        const ordered = orderCardOf(tools);
        const heroCard = (tools.state as { lastCards?: OptionCard[] }).lastCards?.find((c) => c.quoteId === hero.quote.id);
        const main = hero.quote.lines.find((l) => !SIDE.includes(tools.dish(l.dishId)?.course as never))?.name ?? hero.quote.lines[0]!.name;
        // With an order in progress the order stays exactly as confirmed (dish, quantity, kitchen); other kitchens'
        // pairs would change the dish, so no claim about them. A yes goes on with that same order.
        if (ordered) {
          st.pending = undefined;
          // The customer's own order: a limit it misses (they sized it) is said; a yes brings its confirm sentence back.
          const w1 = (st as { s24?: { wishes?: Wishes } }).s24?.wishes;
          const spent = spendPaise(st, ordered.bill);
          const over = w1?.budget?.maxPaise !== undefined && spent > w1.budget.maxPaise ? `, ${rupees(spent - w1.budget.maxPaise)} over your ${rupees(w1.budget.maxPaise)}` : "";
          const q = `Shall I place it?`;
          r20(st).billOffer = { optionId: ordered.optionId, turn: talk(st).turns ?? 0 };
          (s24(st) as { offer?: unknown }).offer = { kind: "bill", optionId: ordered.optionId, turn: (s24(st) as { turn?: number }).turn ?? 0 };
          st.lastOptionIds = [ordered.optionId];
          return { ...first!, reply: { text: `${tools.restaurantName(ordered.restaurant.id)} has no ${kinds}, so your order stays as it is, ${rupees(ordered.bill.grandTotalPaise)} in total${over}. ${q}`, options: [ordered], pick: ordered.optionId, onePick: true, offer: { kind: "bill", optionId: ordered.optionId, question: q }, suggestions: ["Yes", "Something else"] } as AgentReply };
        }
        return {
          ...first!,
          reply: {
            text: `${heroName} has no ${kinds}, and I couldn't find a nearby kitchen with both. Would you like to order the ${main.replace(/\s*\([^)]*\)/g, "")}, or shall I suggest something else?`,
            ...(heroCard ? { options: [heroCard] } : {}),
            suggestions: ["Order this", "Something else"],
          },
        };
      }
      return first!;
    }
    case "remove": {
      // "Remove the roti" means the rows that have roti, even when they are lower in the list.
      const w = edit.what.replace(/^(?:a|an|the|some)\s+/, "").replace(/s$/, "");
      const withIt = all.filter((s) => s.quote.lines.some((l) => l.name.toLowerCase().includes(w)));
      if (withIt.length) shown = withIt.slice(0, EDIT_TOP);
      return removeItem(ctx, shown, edit, req, people);
    }
    case "people":
      return resize(ctx, shown, menu, edit, req, people);
    case "spice": {
      // Round 28: "spicy wala nahi" when the lead card is already mild (1 or less): say so; the cards stay.
      if (edit.dir < 0 && edit.abs) {
        const lead = lineSpice(tools, all[0]!.lines);
        if (lead.hottest <= 1) {
          const main = all[0]!.quote.lines.map((l) => tools.dish(l.dishId)).find((d) => d && !SIDE.includes(d.course) && d.course !== "dessert" && d.course !== "drink");
          const card = (tools.state as { lastCards?: OptionCard[] }).lastCards?.find((c) => c.quoteId === all[0]!.quote.id);
          if (main) return { reply: { text: `The ${main.name.replace(/\s*\([^)]*\)/g, "")} is already ${main.spiceLevel === 0 ? "no spice" : "mild"}, so it stays.`, ...(card ? { options: [card], pick: card.optionId } : {}), suggestions: ["Even milder", "Cheaper", "Something else"] }, signal: { type: "less_spicy" } };
        }
      }
      return changeSpice(ctx, all.slice(0, 2), menu, edit.dir, req, people);
    }
    case "cheaper":
      return makeCheaper(ctx, all.slice(0, 2), menu, req, people);
  }
}

// ---------------------------------------------------------------------------
// Building and showing edited cards
// ---------------------------------------------------------------------------

function quoteCard(tools: GuardedTools, restaurantId: string, lines: Line[], people: number): OptionCard | undefined {
  try {
    const q = tools.quote(tools.buildCart(restaurantId, lines).id);
    return tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, people), "");
  } catch {
    return undefined;
  }
}

/**
 * Quotes each edited cart and shows the ones within the budget. When every edited cart is over
 * the stated budget, nothing over it becomes a card: the reply says the real total and how far
 * over, and a "yes" shows it (st.pending).
 */
function showEdited(
  ctx: PlanContext,
  edited: Array<{ restaurantId: string; lines: Line[] }>,
  req: ParsedRequest,
  people: number,
  say: (cards: OptionCard[]) => string,
  chips: string[],
  signal?: TasteEditSignal,
  note = "",
): EditResult {
  const { tools } = ctx;
  const cards = edited.map((e) => quoteCard(tools, e.restaurantId, e.lines, people)).filter((c): c is OptionCard => !!c);
  if (!cards.length) return { reply: { text: "Sorry, I couldn't re-price that. Want me to look again?", suggestions: ["Something else"] } };
  const budget = req.budgetPaise;
  const fits = budget ? cards.filter((c) => spendPaise(tools.state, c.bill) <= budget) : cards;
  for (const c of cards) if (!fits.includes(c)) tools.state.options.delete(c.optionId);
  if (!fits.length) {
    const c = [...cards].sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0]!;
    const q = tools.state.quotes.get(c.quoteId)!;
    tools.state.pending = { restaurantId: q.restaurantId, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), people };
    const over = Math.ceil((spendPaise(tools.state, c.bill) - budget!) / 100) * 100;
    return {
      reply: {
        // Part 3 follow-up (9): the total always comes with the dishes it is for.
        text: `${note}${q.lines.length ? `With ${q.lines.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${l.name}`).join(" and ")}, that` : "That"} comes to ${priceAllIn(c.bill)}, ${rupees(over)} over your ${rupees(budget!)}. Want it anyway?`,
        suggestions: ["Yes, show it", "No, keep it"],
      },
    };
  }
  tools.state.lastOptionIds = fits.map((c) => c.optionId);
  annotateWhy(tools, fits, { budgetPaise: budget, spice: req.spice, people });
  const dropped = cards.length - fits.length;
  const text = `${say(fits)}${dropped ? ` The other place would go over ${rupees(budget!)}.` : ""}`;
  return { reply: { text, options: fits, suggestions: chips }, signal };
}

function totalWords(cards: OptionCard[]): string {
  return cards.length === 1 ? `Now ${rupees(cards[0]!.bill.grandTotalPaise)} all in.` : "New totals are on the cards.";
}

// ---------------------------------------------------------------------------
// The edits
// ---------------------------------------------------------------------------

function findItem(what: string, rm: DishHit[]): { hit?: DishHit; alt?: DishHit } {
  const w = what.replace(/^(?:a|an|the|some|one|ek)\s+/, "").replace(/s$/, "");
  const byPrice = (xs: DishHit[]) => [...xs].sort((a, b) => a.dish.pricePaise - b.dish.pricePaise);
  const drinks = byPrice(rm.filter((h) => h.dish.course === "drink"));
  // Steve (Part 3 follow-up 1): a coke or a cold drink is never swapped for a hot one (chai, coffee, kadha, soup).
  const HOT = /\b(?:chai|tea|coffee|kadha|kahwa|kahwah|soup|hot|filter kaapi|kaapi|badam milk)\b/i;
  const coldDrinks = drinks.filter((h) => !HOT.test(h.dish.name));
  const desserts = byPrice(rm.filter((h) => h.dish.course === "dessert"));
  const breads = byPrice(rm.filter((h) => h.dish.course === "bread"));
  const name = (h: DishHit) => h.dish.name.toLowerCase();
  if (/^(?:drink|cold drink|beverage|something to drink|thanda|soft drink)$/.test(w)) {
    // Whole words: "chocolate" has "cola" in it (a protein shake was added for "a coke").
    const pool = /^(?:cold drink|thanda|soft drink)$/.test(w) ? coldDrinks : drinks;
    return { hit: pool.find((h) => /\b(?:cola|coke|pepsi|soda|lime)\b/.test(name(h))) ?? pool[0] };
  }
  if (/^(?:coke|cola|coca cola|pepsi|thums up|thumbs up|soda)$/.test(w)) {
    const hit = drinks.find((h) => (/coke|cola/.test(w) ? /\b(?:cola|coke)\b/ : /\b(?:pepsi|thums|soda)\b/).test(name(h))) ?? drinks.find((h) => /\b(?:cola|coke|pepsi|thums)\b/.test(name(h)));
    return hit ? { hit } : { alt: coldDrinks[0] };
  }
  if (/^(?:dessert|sweet|meetha|mithai|something sweet|sweet dish)$/.test(w)) return { hit: desserts[0] };
  if (/^(?:bread|roti|naan|paratha|kulcha|chapati|chapathi)$/.test(w)) {
    const named = breads.filter((h) => name(h).includes(w));
    return named.length || w !== "bread" ? (named.length ? { hit: named.sort((a, b) => a.dish.name.length - b.dish.name.length)[0] } : { alt: breads[0] }) : { hit: breads[0] };
  }
  const hit = byPrice(rm.filter((h) => name(h).includes(w) || h.dish.tags.includes(w))).sort((a, b) => a.dish.name.length - b.dish.name.length)[0];
  return { hit };
}

function addItem(ctx: PlanContext, shown: Shown[], menu: (rid: string) => DishHit[], edit: { what: string; qty: number; said?: boolean }, req: ParsedRequest, people: number): EditResult {
  const added: string[] = [];
  const edited: Array<{ restaurantId: string; lines: Line[] }> = [];
  const missing: Array<{ rest: string; alt?: DishHit }> = [];
  const already: string[] = [];
  for (const s of shown) {
    const { hit, alt } = findItem(edit.what, menu(s.quote.restaurantId));
    if (!hit) {
      missing.push({ rest: ctx.tools.restaurantName(s.quote.restaurantId), alt });
      continue;
    }
    const lines = s.lines.map((l) => ({ ...l }));
    // Round 29b: breads now come with the curry ("6 × Butter Naan" for 3). "Add naan" with no count, when a naan
    // already covers the table, adds nothing: the card already has it (never 6 more on top).
    const w = edit.what.toLowerCase().replace(/^(?:a|an|the|some|one|ek)\s+/, "").replace(/s$/, "");
    if (hit.dish.course === "bread" && !edit.said) {
      const covered = lines.find((l) => {
        const d = ctx.tools.dish(l.dishId);
        return d?.course === "bread" && (w === "bread" || d.name.toLowerCase().includes(w)) && l.qty >= tableBreadQty(d, Math.max(1, people));
      });
      if (covered) {
        already.push(`${covered.qty} × ${ctx.tools.dish(covered.dishId)!.name}`);
        edited.push({ restaurantId: s.quote.restaurantId, lines });
        continue;
      }
    }
    const have = lines.find((l) => l.dishId === hit.dish.id);
    // Round 23 (0017 #2): a bread for a table with no count said is about 2 pieces a head ("add naan" for 3 is 6).
    const qty = hit.dish.course === "bread" && !edit.said && people >= 2 ? tableBreadQty(hit.dish, people) : edit.qty;
    if (have) have.qty += qty;
    else lines.push({ dishId: hit.dish.id, qty });
    edited.push({ restaurantId: s.quote.restaurantId, lines });
    added.push(hit.dish.name);
  }
  if (!edited.length) {
    // Review r4: a veg (or egg) profile asking to add chicken hears why, not "this place doesn't have it".
    const diet = effectiveDiet(ctx.tools.customer, ctx.tools.state);
    const said = edit.what.toLowerCase().split(/\s+/);
    const blocked = diet !== "non_veg" && ["chicken", "mutton", "fish", "prawn", "beef", "pork", "seafood", "meen", "crab", "keema", "meat", "lamb", "shrimp", ...(diet === "veg" ? ["egg"] : [])].find((w) => said.includes(w));
    if (blocked) {
      return {
        reply: {
          text: `You're set to ${diet === "veg" ? "veg" : "eggetarian"}, so I can't add ${blocked}.`,
          suggestions: ["Add a drink", "Something else"],
        },
      };
    }
    const m = missing[0]!;
    const alt = missing.find((x) => x.alt)?.alt;
    // Round 28: a yes to "Add X instead?" adds X to the same order (it was an offer with nothing to confirm).
    if (alt && shown.length === 1 && shown[0]!.quote.restaurantId === alt.restaurant.id) {
      ctx.tools.state.pending = { restaurantId: alt.restaurant.id, lines: [...shown[0]!.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), { dishId: alt.dish.id, qty: edit.qty }], people, kind: "alt" };
    }
    return {
      reply: {
        text: `${missing.length > 1 ? "Neither place has" : `${m.rest} doesn't have`} ${article(edit.what)}.${alt ? ` Add ${alt.dish.name} instead?` : ""}`,
        suggestions: alt ? [`Add ${alt.dish.name}`, "No thanks"] : ["Add a drink", "Something else"],
      },
    };
  }
  if (already.length && !added.length) {
    const say = () => `Already on it. Now ${already[0]}${people >= 2 ? ` for ${people}, about ${BREADS_PER_PERSON} a head` : ""}. Say a number for more.`;
    return showEdited(ctx, edited, req, people, say, ["Cheaper", "Less spicy", "Something else"]);
  }
  const names = [...new Set(added)];
  const addedQty = edited[0]?.lines.find((l) => ctx.tools.dish(l.dishId)?.name === names[0])?.qty ?? 1;
  if (names.length === 1 && addedQty > 1) names[0] = `${addedQty} × ${names[0]}`;
  const say = (cards: OptionCard[]) => `Added ${names.join(" / ")}${shown.length > 1 && edited.length > 1 ? " to both" : ""}. ${totalWords(cards)}${missing.length && edited.length ? ` ${missing[0]!.rest} doesn't have ${article(edit.what)}.` : ""}`;
  const note = missing.length ? `${missing[0]!.rest} doesn't have ${article(edit.what)}. ` : "";
  return showEdited(ctx, edited, req, people, say, ["Cheaper", "Less spicy", "Something else"], undefined, note);
}

function article(what: string): string {
  const w = what.replace(/^(?:a|an|the|some|one|ek)\s+/, "");
  return /s$/.test(w) || /^(?:dessert|bread|rice|raita)$/.test(w) ? w : /^[aeiou]/.test(w) ? `an ${w}` : `a ${w}`;
}

const COURSE_WORD: Record<string, string> = { bread: "bread", dessert: "dessert", sweet: "dessert", meetha: "dessert", drink: "drink", side: "side" };

function removeItem(ctx: PlanContext, shown: Shown[], edit: { what: string }, req: ParsedRequest, people: number): EditResult | undefined {
  const w = edit.what.replace(/^(?:a|an|the|some)\s+/, "").replace(/s$/, "");
  const removed: string[] = [];
  const edited: Array<{ restaurantId: string; lines: Line[] }> = [];
  let changed = 0;
  for (const s of shown) {
    // Round 29: "remove the bread" (or "the sweet", "the drink") takes off that course, whatever the bread is called.
    const course = COURSE_WORD[w];
    const gone = s.quote.lines.filter((l) => l.name.toLowerCase().includes(w) || (!!course && ctx.tools.dishCourse(l.dishId) === course));
    if (!gone.length) {
      edited.push({ restaurantId: s.quote.restaurantId, lines: s.lines });
      continue;
    }
    const rest = s.lines.filter((l) => !gone.some((g) => g.dishId === l.dishId));
    removed.push(...gone.map((g) => g.name));
    // Taking the only food off leaves no meal: that card is not shown.
    if (!rest.length || rest.every((l) => SIDE.includes(ctx.tools.dishCourse(l.dishId) ?? "main"))) continue;
    changed++;
    edited.push({ restaurantId: s.quote.restaurantId, lines: rest });
  }
  // Nothing on the cards has that word. A bread or drink ("naan hata do" on a biryani) is simply not there:
  // say so and keep the card, rather than starting a new search. Anything else ("no onion") is a new ask.
  if (!removed.length && new RegExp(`^(?:${SIDE_WORDS})$`).test(w)) {
    return { reply: { text: `There's no ${w} on it, so nothing changed. The card above is as it was.`, suggestions: ["Cheaper", "Add a drink", "Something else"] } };
  }
  if (!removed.length) return undefined;
  // Round 26: "no soup" when the soup is the whole meal on the card: a refusal of that food, not an edit that
  // empties the order. The normal engines answer it with the food refused (a new pick, never a dead end).
  if (!changed) return undefined;
  const names = [...new Set(removed)];
  const firstRemoved = shown.flatMap((s) => s.quote.lines).find((l) => names.includes(l.name));
  const say = (cards: OptionCard[]) => `Removed ${names.join(" / ")}. ${totalWords(cards)}`;
  return showEdited(ctx, edited, req, people, say, ["Add a drink", "Cheaper", "Something else"], firstRemoved ? { type: "removed_dish", dishId: firstRemoved.dishId } : undefined);
}

function resize(ctx: PlanContext, shown: Shown[], menu: (rid: string) => DishHit[], edit: { to?: number; plus?: number }, req: ParsedRequest, people: number): EditResult {
  const { tools } = ctx;
  const cur = Math.max(1, Math.min(...shown.map((s) => feeds(tools, s.lines))), people);
  const now = Math.min(20, edit.to ?? (edit.plus ? cur + edit.plus : cur));
  if (now === cur && !edit.plus) {
    return { reply: { text: `It already feeds ${now}.`, suggestions: ["One more", "Cheaper"] } };
  }
  const edited = shown.map((s) => {
    const scaled = scaleLines(tools, s.lines, cur, now);
    // Growing: one more of the same dish in a single portion can beat doubling a "serves 2" portion.
    const grown = now > cur ? topUp(tools, s.lines, scaled, menu(s.quote.restaurantId), now - cur) : undefined;
    const cost = (ls: Line[]) => ls.reduce((n, l) => n + (tools.dish(l.dishId)?.pricePaise ?? 0) * l.qty, 0);
    return { restaurantId: s.quote.restaurantId, lines: grown && cost(grown) < cost(scaled) ? grown : scaled };
  });
  const say = (cards: OptionCard[]) => `Now for ${now}. ${totalWords(cards)}`;
  const r = showEdited(ctx, edited, req, now, say, ["One more", "Cheaper", "Add a drink"]);
  if (r.reply.options?.length) tools.state.lastRequest = { ...req, people: now };
  return r;
}

/**
 * The cart with enough more of its own main dish for `extra` people, in the smallest portion of
 * that same dish ("Chicken Dum Biryani" beside "Chicken Dum Biryani (Serves 2)"); sides as scaled.
 */
function topUp(tools: GuardedTools, lines: Line[], scaled: Line[], rm: DishHit[], extra: number): Line[] | undefined {
  const main = lines.map((l) => tools.dish(l.dishId)).find((d) => d && !SIDE.includes(d.course));
  if (!main) return undefined;
  const base = (n: string) => n.toLowerCase().replace(/\s*\([^)]*\)/g, "").trim();
  const pool = rm.filter((h) => base(h.dish.name) === base(main.name) && h.dish.serves <= extra);
  const best = pool.sort((a, b) => Math.ceil(extra / a.dish.serves) * a.dish.pricePaise - Math.ceil(extra / b.dish.serves) * b.dish.pricePaise)[0];
  if (!best) return undefined;
  const out = lines.map((l) => {
    const side = SIDE.includes(tools.dishCourse(l.dishId) ?? "main");
    return side ? { ...l, qty: scaled.find((x) => x.dishId === l.dishId)?.qty ?? l.qty } : { ...l };
  });
  const qty = Math.ceil(extra / best.dish.serves);
  const have = out.find((l) => l.dishId === best.dish.id);
  if (have) have.qty += qty;
  else out.push({ dishId: best.dish.id, qty });
  return out;
}

function feeds(tools: GuardedTools, lines: Line[]): number {
  const mains = lines.filter((l) => !SIDE.includes(tools.dishCourse(l.dishId) ?? "main"));
  return (mains.length ? mains : lines).reduce((n, l) => n + (tools.dish(l.dishId)?.serves ?? 1) * l.qty, 0);
}

function scaleLines(tools: GuardedTools, lines: Line[], from: number, to: number): Line[] {
  const f = to / from;
  const out = lines.map((l) => {
    const side = SIDE.includes(tools.dishCourse(l.dishId) ?? "main");
    return { ...l, qty: Math.max(1, side ? Math.round(l.qty * f) : Math.ceil(l.qty * f - 1e-9)), side };
  });
  const mains = out.filter((l) => !l.side);
  // Never fewer servings than people: top up the first main.
  while (mains.length && mains.reduce((n, l) => n + (tools.dish(l.dishId)?.serves ?? 1) * l.qty, 0) < to) mains[0]!.qty++;
  // And not more than one spare serving: trim mains from the last one while it still feeds everyone.
  for (const l of [...mains].reverse()) {
    while (l.qty > 1 && mains.reduce((n, x) => n + (tools.dish(x.dishId)?.serves ?? 1) * x.qty, 0) - (tools.dish(l.dishId)?.serves ?? 1) >= to) l.qty--;
  }
  return out.map(({ side: _s, ...l }) => l);
}

/** The swap keeps what the customer asked for: the named dish words, the protein, veg stays veg. */
function sameKind(from: DishHit["dish"], to: DishHit["dish"], req: ParsedRequest): boolean {
  if (from.course !== to.course && !(["main", "rice", "combo"].includes(from.course) && ["main", "rice", "combo"].includes(to.course))) return false;
  // Words of the ask that are in the dish's own name stay in the new dish's name ("chicken biryani" stays one).
  const kws = [...req.keywords, ...(req.dishForms ?? [])].filter((k) => from.name.toLowerCase().includes(k));
  if (!kws.every((k) => to.name.toLowerCase().includes(k))) return false;
  const protein = NONVEG_WORDS.filter((k) => from.name.toLowerCase().includes(k));
  if (!protein.every((k) => to.name.toLowerCase().includes(k))) return false;
  if (from.diet === "veg" && to.diet !== "veg") return false;
  if (from.diet !== "veg" && to.diet === "veg" && !req.mixOk) return false;
  return true;
}

function swapMains(tools: GuardedTools, s: Shown, rm: DishHit[], req: ParsedRequest, better: (from: DishHit["dish"], to: DishHit["dish"], fromServes: number) => number | undefined): Line[] | undefined {
  let changed = false;
  const out: Line[] = [];
  for (const l of s.lines) {
    const d = tools.dish(l.dishId);
    if (!d || SIDE.includes(d.course)) {
      out.push(l);
      continue;
    }
    const need = d.serves * l.qty;
    let best: { hit: DishHit; score: number } | undefined;
    for (const h of rm) {
      if (h.dish.id === d.id || !sameKind(d, h.dish, req)) continue;
      const score = better(d, h.dish, need);
      if (score !== undefined && (!best || score < best.score)) best = { hit: h, score };
    }
    if (best) {
      changed = true;
      const qty = Math.ceil(need / best.hit.dish.serves);
      const same = out.find((x) => x.dishId === best!.hit.dish.id);
      if (same) same.qty += qty;
      else out.push({ dishId: best.hit.dish.id, qty });
    } else out.push(l);
  }
  return changed ? out : undefined;
}

function changeSpice(ctx: PlanContext, shown: Shown[], menu: (rid: string) => DishHit[], dir: 1 | -1, req: ParsedRequest, people: number): EditResult {
  const { tools } = ctx;
  const signal: TasteEditSignal = { type: dir > 0 ? "more_spicy" : "less_spicy" };
  const facts = shown.map((s) => lineSpice(tools, s.lines));
  const hot = Math.max(...facts.map((f) => f.hottest));
  const mild = Math.min(...facts.map((f) => f.mildest));
  const verb = dir > 0 ? "Spicier" : "Milder";
  const chips = dir > 0 ? ["Even spicier", "Cheaper", "Add a drink"] : ["Even milder", "Cheaper", "Add a drink"];
  if ((dir > 0 && hot >= 4) || (dir < 0 && hot <= 0)) {
    return { reply: { text: dir > 0 ? "That's already the hottest there is." : "That's already no spice.", suggestions: ["Cheaper", "Something else"] }, signal };
  }
  // The asked spice window moves with the edit, so later words and "why this" stay true.
  const window: NonNullable<ParsedRequest["spice"]> =
    dir > 0 ? { min: Math.min(4, hot + 1) as 0, max: 4, target: Math.min(4, hot + 1) as 0, source: "said" } : { min: 0, max: Math.max(0, hot - 1) as 0, target: Math.max(0, hot - 1) as 0, source: "said" };
  const budget = req.budgetPaise;

  // 1. The same cards, with each main swapped for its hotter (milder) version at the same place.
  const swapped: OptionCard[] = [];
  const over: OptionCard[] = [];
  for (const s of shown) {
    const lines = swapMains(tools, s, menu(s.quote.restaurantId), req, (from, to) => {
      const d = (to.spiceLevel - from.spiceLevel) * dir;
      if (d <= 0) return undefined;
      return d * 1000 + Math.abs(to.pricePaise - from.pricePaise) / 100;
    });
    if (!lines) continue;
    const card = quoteCard(tools, s.quote.restaurantId, lines, people);
    if (!card) continue;
    const f = cardFacts(tools, card);
    if (dir > 0 ? f.hottest <= hot && f.mildest <= mild : f.hottest >= hot) continue;
    (budget && spendPaise(tools.state, card.bill) > budget ? over : swapped).push(card);
  }
  // 2. Not enough: the same ask at other places, in the new spice window.
  let cards = swapped;
  let filtered: string | undefined;
  if (cards.length < shown.length) {
    const prevReq = tools.state.lastRequest;
    const r = replyForRequest(ctx, { ...req, kind: "order", spice: window, different: false, lessSpicy: dir < 0, moreSpicy: dir > 0 });
    tools.state.lastRequest = prevReq;
    filtered = r.filtered;
    for (const o of r.options ?? []) {
      if (cards.length >= Math.max(1, shown.length) || cards.some((c) => c.restaurant.id === o.restaurant.id)) continue;
      const f = cardFacts(tools, o);
      if (dir > 0 ? f.hottest > hot : f.hottest < hot) cards = [...cards, o];
    }
  }
  if (!cards.length && over.length) {
    const c = [...over].sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0]!;
    const q = tools.state.quotes.get(c.quoteId)!;
    tools.state.pending = { restaurantId: q.restaurantId, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), people };
    const gap = Math.ceil((spendPaise(tools.state, c.bill) - budget!) / 100) * 100;
    return { reply: { text: `${verb} comes to ${priceAllIn(c.bill)}, ${rupees(gap)} over your ${rupees(budget!)}. Want it anyway?`, suggestions: ["Yes, show it", "No, keep it"] }, signal };
  }
  if (!cards.length) {
    const main = shown[0]!.lines.map((l) => tools.dish(l.dishId)).find((d) => d && !SIDE.includes(d.course));
    const what = shown.length === 1 && main ? main.name.replace(/\s*\(.*\)$/, "") : "option";
    return {
      reply: { text: `No ${dir > 0 ? "spicier" : "milder"} ${what} near you${budget ? ` under ${rupees(budget)}` : ""}; this one is ${SPICE_WORDS[dir > 0 ? hot : mild]}.`, suggestions: ["Cheaper", "Something else"] },
      signal,
    };
  }
  tools.state.lastRequest = { ...req, spice: window };
  tools.state.lastOptionIds = cards.map((c) => c.optionId);
  annotateWhy(tools, cards, { budgetPaise: budget, spice: window, people });
  return {
    reply: {
      text: `${verb}: ${spiceSpan(cards.map((c) => cardFacts(tools, c)))} now. ${totalWords(cards)}`,
      options: cards,
      suggestions: chips,
      ...(filtered ? { filtered } : {}),
    },
    signal,
  };
}

function lineSpice(tools: GuardedTools, lines: Line[]): { hottest: number; mildest: number } {
  const ds = lines.map((l) => tools.dish(l.dishId)).filter((d): d is NonNullable<typeof d> => !!d);
  const mains = ds.filter((d) => !SIDE.includes(d.course));
  const core = mains.length ? mains : ds;
  return { hottest: Math.max(0, ...core.map((d) => d.spiceLevel)), mildest: Math.min(4, ...core.map((d) => d.spiceLevel)) };
}

function makeCheaper(ctx: PlanContext, shown: Shown[], menu: (rid: string) => DishHit[], req: ParsedRequest, people: number): EditResult {
  const { tools } = ctx;
  const signal: TasteEditSignal = { type: "cheaper" };
  const edited: Array<{ restaurantId: string; lines: Line[]; was: number }> = [];
  for (const s of shown) {
    const lines = swapMains(tools, s, menu(s.quote.restaurantId), req, (from, to, need) => {
      const was = Math.ceil(need / from.serves) * from.pricePaise;
      const now = Math.ceil(need / to.serves) * to.pricePaise;
      if (now >= was) return undefined;
      // Cheaper, not a different heat: at most one step, and never outside a spice cap the dish was inside.
      if (Math.abs(to.spiceLevel - from.spiceLevel) > 1) return undefined;
      if (req.spice && from.spiceLevel <= req.spice.max && to.spiceLevel > req.spice.max) return undefined;
      if (req.spice && from.spiceLevel >= req.spice.min && to.spiceLevel < req.spice.min) return undefined;
      // Closest spice first, then the smallest step down in price.
      return 100_000 * Math.abs(to.spiceLevel - from.spiceLevel) + (was - now) / 100;
    });
    if (lines) edited.push({ restaurantId: s.quote.restaurantId, lines, was: s.quote.bill.grandTotalPaise });
  }
  const minWas = Math.min(...shown.map((s) => s.quote.bill.grandTotalPaise));
  const idsBefore = tools.state.lastOptionIds;
  if (edited.length) {
    const r = showEdited(ctx, edited, req, people, (cards) => `Cheaper: ${cards.length === 1 ? `${rupees(cards[0]!.bill.grandTotalPaise)} all in, was ${rupees(minWasFor(cards[0]!, edited, shown))}.` : "new totals are on the cards."}`, ["Even cheaper", "Add a drink", "Something else"], signal);
    // Only show carts that really got cheaper (fees can move with the cart).
    // Round 15: and cheaper than the cheapest card already on screen: "aur sasta" under a ₹193 hero is never a ₹202 card.
    const opts = r.reply.options?.filter((o) => o.bill.grandTotalPaise < Math.min(minWas, edited.find((e) => e.restaurantId === o.restaurant.id)?.was ?? Infinity));
    if (opts?.length) {
      if (opts.length !== r.reply.options!.length) tools.state.lastOptionIds = opts.map((o) => o.optionId);
      return { ...r, reply: { ...r.reply, options: opts } };
    }
    if (!r.reply.options) return r;
    tools.state.lastOptionIds = idsBefore;
  }
  // Same dish nowhere cheaper at these places: the same ask elsewhere, cheaper than what is shown.
  const prevIds = tools.state.lastOptionIds;
  const prevReq = tools.state.lastRequest;
  const r = replyForRequest(ctx, { ...req, kind: "order", cheaper: true, different: false });
  const ok = (r.options ?? []).filter((o) => o.bill.grandTotalPaise < minWas);
  if (!ok.length) {
    tools.state.lastOptionIds = prevIds;
    tools.state.lastRequest = prevReq;
    // Round 29 (Sahil, rule D): the cheapest stays on screen as a card, so a yes orders it.
    const card = ((tools.state.lastCards ?? []) as OptionCard[]).filter((c) => prevIds.includes(c.optionId) && tools.state.options.has(c.optionId) && "bill" in c).sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0];
    if (card) return { reply: { text: `That's already the cheapest way to get it near you, ${priceAllIn(card.bill)}. Want it?`, options: [card], pick: card.optionId, suggestions: ["Order this", "Something else", "Something light"] }, signal };
    return { reply: { text: `That's already the cheapest way to get it near you (${rupees(minWas)} all in).`, suggestions: ["Something else", "Something light"] }, signal };
  }
  tools.state.lastOptionIds = ok.map((o) => o.optionId);
  annotateWhy(tools, ok, { budgetPaise: req.budgetPaise, spice: req.spice, people });
  return { reply: { text: `Cheaper: ${ok.length === 1 ? `${rupees(ok[0]!.bill.grandTotalPaise)} all in, at ${ok[0]!.restaurant.name}.` : "new totals are on the cards."}`, options: ok, suggestions: ["Even cheaper", "Add a drink", "Something else"] }, signal };
}

function minWasFor(card: OptionCard, edited: Array<{ restaurantId: string; was: number }>, shown: Shown[]): number {
  return edited.find((e) => e.restaurantId === card.restaurant.id)?.was ?? Math.min(...shown.map((s) => s.quote.bill.grandTotalPaise));
}

export { formatEta };
