// Claude tool definitions. Owner: Liang.
// The closed list from docs/decisions/0002. Each tool is a thin call into GuardedTools,
// so there is no way for the model to confirm, pay, or set a customerId.
// Keep this file byte-stable: tool definitions are part of the cached prompt prefix.
import type Anthropic from "@anthropic-ai/sdk";
import type { CartLine, DishHit, OptionCard, Quote, ConfirmationCard, Usual } from "@newworld/orders/types";
import { ALLERGENS, GuardedTools, GuardError, allowedAmounts, moneyIsBacked, rupees, formatEta } from "./guard.ts";

const COURSES = ["starter", "main", "bread", "rice", "side", "dessert", "drink", "combo"];
const DIETS = ["veg", "egg", "non_veg"];

export const TOOL_DEFS: Anthropic.Beta.BetaTool[] = [
  {
    name: "search_menu",
    description:
      "Search dishes near the customer. The customer's diet and allergens are always applied by the service; you can only make the filters stricter. Returns dish ids you may use in build_cart. Prices are per portion in rupees.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string", description: "Free text matched against dish name, tags, cuisine, description." },
        cuisines: { type: "array", items: { type: "string" } },
        courses: { type: "array", items: { type: "string", enum: COURSES } },
        diet: { type: "string", enum: DIETS, description: "Only to make it stricter than the profile." },
        minSpice: { type: "integer", enum: [0, 1, 2, 3, 4] },
        maxSpice: { type: "integer", enum: [0, 1, 2, 3, 4] },
        maxPriceRupees: { type: "integer", description: "Per dish." },
        excludeAllergens: { type: "array", items: { type: "string", enum: [...ALLERGENS] } },
        limit: { type: "integer", description: "Default 20, max 50." },
      },
      required: [],
    },
  },
  {
    name: "get_usuals",
    description: "The customer's repeat orders (same restaurant and dishes ordered 2+ times). Dish ids returned here may be used in build_cart.",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: "build_cart",
    description:
      "Make a cart at one restaurant from dish ids returned by search_menu or get_usuals, and price it. Rejects any other id. Returns the cart id and its quote (every fee, taxes, grand total, ETA, quoteId), so you do not need to call quote after it.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        restaurantId: { type: "string" },
        lines: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { dishId: { type: "string" }, qty: { type: "integer" } },
            required: ["dishId", "qty"],
          },
        },
      },
      required: ["restaurantId", "lines"],
    },
  },
  {
    name: "quote",
    description: "Re-price an existing cart (build_cart already returns a quote). Every fee, taxes, the grand total and the ETA. Valid 10 minutes. Use grand totals from quotes; never add up prices yourself.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { cartId: { type: "string" } },
      required: ["cartId"],
    },
  },
  {
    name: "show_options",
    description:
      "Show the customer option cards (normally two, from different restaurants) and end your turn. Cards are filled from the quotes; you write only short words.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string", description: "One or two short, warm sentences." },
        options: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              quoteId: { type: "string" },
              headline: { type: "string", description: "Up to 60 characters, e.g. 'Chicken dum biryani for two'." },
              whyThis: { type: "string", description: "One honest line on why it fits." },
            },
            required: ["quoteId", "headline", "whyThis"],
          },
        },
        suggestions: { type: "array", items: { type: "string" }, description: "Up to 3 quick replies." },
      },
      required: ["text", "options"],
    },
  },
  {
    name: "place_order",
    description:
      "Only when the customer clearly picked one quoted option in words. Creates a confirmation card the customer must tap to pay. You cannot pay or confirm. Ends your turn.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { quoteId: { type: "string" } },
      required: ["quoteId"],
    },
  },
];

export const TERMINAL_TOOLS = new Set(["show_options", "place_order"]);

// ---------------------------------------------------------------------------
// Compact views for the model (fewer tokens, no fields it should not reason about).
// ---------------------------------------------------------------------------

function viewHit(h: DishHit) {
  const d = h.dish;
  return {
    id: d.id,
    name: d.name,
    restaurantId: h.restaurant.id,
    restaurant: h.restaurant.name,
    km: h.distanceKm,
    priceRupees: d.pricePaise / 100,
    diet: d.diet,
    spice: d.spiceLevel,
    serves: d.serves,
    course: d.course,
    allergens: d.allergens,
    tags: d.tags,
    // Round 30 (Werner): what the dish is made from (wheat, rice, millet, fruit ...), for "no wheat or rice".
    madeFrom: d.madeFrom,
    description: d.description,
  };
}

function viewQuote(q: Quote) {
  return {
    quoteId: q.id,
    restaurantId: q.restaurantId,
    lines: q.lines.map((l) => ({ name: l.name, qty: l.qty, lineTotal: rupees(l.lineTotalPaise) })),
    itemTotal: rupees(q.bill.itemTotalPaise),
    deliveryFee: rupees(q.bill.deliveryFeePaise),
    packagingFee: rupees(q.bill.packagingFeePaise),
    platformFee: rupees(q.bill.platformFeePaise),
    taxes: rupees(q.bill.taxesPaise),
    grandTotal: rupees(q.bill.grandTotalPaise),
    eta: formatEta(q),
    expiresAt: q.expiresAt,
  };
}

function viewUsual(u: Usual) {
  return { usualId: u.id, restaurantId: u.restaurantId, restaurant: u.restaurantName, lines: u.lines, timesOrdered: u.timesOrdered };
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

export type ToolOutcome =
  | { kind: "result"; content: string; isError?: boolean }
  | { kind: "options"; content: string; text: string; options: OptionCard[]; suggestions?: string[] }
  | { kind: "confirmation"; content: string; confirmation: ConfirmationCard };

type Input = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : undefined);

export function executeTool(tools: GuardedTools, name: string, input: Input, userText: string): ToolOutcome {
  try {
    switch (name) {
      case "search_menu": {
        const maxRupees = int(input.maxPriceRupees);
        const hits = tools.searchMenu({
          text: str(input.text),
          cuisines: Array.isArray(input.cuisines) ? (input.cuisines as string[]) : undefined,
          courses: Array.isArray(input.courses) ? (input.courses as never[]) : undefined,
          diet: str(input.diet) as never,
          minSpice: int(input.minSpice) as never,
          maxSpice: int(input.maxSpice) as never,
          maxPricePaise: maxRupees !== undefined ? maxRupees * 100 : undefined,
          excludeAllergens: Array.isArray(input.excludeAllergens) ? (input.excludeAllergens as never[]) : undefined,
          limit: int(input.limit),
        });
        return { kind: "result", content: JSON.stringify({ count: hits.length, dishes: hits.map(viewHit) }) };
      }
      case "get_usuals":
        return { kind: "result", content: JSON.stringify({ usuals: tools.getUsuals().map(viewUsual) }) };
      case "build_cart": {
        const lines = (Array.isArray(input.lines) ? input.lines : []) as CartLine[];
        const cart = tools.buildCart(String(input.restaurantId ?? ""), lines);
        // Price it in the same step: saves one model call per option.
        return { kind: "result", content: JSON.stringify({ cartId: cart.id, ...viewQuote(tools.quote(cart.id)) }) };
      }
      case "quote":
        return { kind: "result", content: JSON.stringify(viewQuote(tools.quote(String(input.cartId ?? "")))) };
      case "show_options": {
        const raw = (Array.isArray(input.options) ? input.options : []) as Array<{ quoteId: string; headline: string; whyThis: string }>;
        const usualRests = new Set(tools.getUsuals().map((u) => u.restaurantId));
        const cards: OptionCard[] = [];
        const seenRest = new Set<string>();
        const dropped: string[] = [];
        for (const o of raw.slice(0, 2)) {
          try {
            const q = tools.liveQuote(o.quoteId);
            if (seenRest.has(q.restaurantId)) {
              dropped.push(`${o.quoteId}: same restaurant twice`);
              continue;
            }
            const allowed = allowedAmounts([q], userText);
            const headline = moneyIsBacked(o.headline, allowed) ? o.headline : q.lines.map((l) => l.name).join(" + ");
            const why = moneyIsBacked(o.whyThis, allowed) ? o.whyThis : `${rupees(q.bill.grandTotalPaise)} all in, ${formatEta(q)}`;
            const isUsual = usualRests.has(q.restaurantId) && tools.getUsuals().some((u) => u.restaurantId === q.restaurantId && sameLines(u, q));
            cards.push(tools.hydrateOption(q.id, headline, why, isUsual));
            seenRest.add(q.restaurantId);
          } catch (e) {
            dropped.push(`${o.quoteId}: ${(e as Error).message}`);
          }
        }
        if (!cards.length) {
          return { kind: "result", isError: true, content: `No valid options. ${dropped.join("; ")}. Use quote ids returned by the quote tool.` };
        }
        const allowedAll = allowedAmounts([...cards.map((c) => tools.liveQuote(c.quoteId))], userText);
        const text = str(input.text) ?? "";
        const safeText = text && moneyIsBacked(text, allowedAll) ? text : cards.length === 2 ? "Two good fits. Every fee is in the total. Tap one to order." : "This one fits. Every fee is in the total. Tap to order.";
        const suggestions = Array.isArray(input.suggestions) ? (input.suggestions as string[]).filter((s) => typeof s === "string").slice(0, 3).map((s) => s.slice(0, 30)) : undefined;
        return { kind: "options", content: JSON.stringify({ shown: cards.length, dropped }), text: safeText, options: cards, suggestions };
      }
      case "place_order": {
        const confirmation = tools.placeOrder(String(input.quoteId ?? ""));
        return { kind: "confirmation", content: JSON.stringify({ orderId: confirmation.orderId, status: "awaiting_confirmation" }), confirmation };
      }
      default:
        return { kind: "result", isError: true, content: `Unknown tool ${name}.` };
    }
  } catch (e) {
    const code = e instanceof GuardError ? e.code : ((e as { code?: string }).code ?? "error");
    return { kind: "result", isError: true, content: `${code}: ${(e as Error).message}` };
  }
}

function sameLines(u: Usual, q: Quote): boolean {
  const a = u.lines.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
  const b = q.lines.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
  return a === b;
}
