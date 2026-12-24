// Hard rules at the tool layer and in the Claude loop. A scripted fake client stands in
// for the API: no key, no network, no cost.
import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { createAgent, type TurnLog } from "../src/index.ts";
import { GuardedTools, GuardError, newConversation, assertSafe, moneyIsBacked, allowedAmounts } from "../src/guard.ts";
import { TOOL_DEFS, executeTool } from "../src/tools.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

function tools(customerId = "cus_veg") {
  const orders = createFakeOrdersService();
  const customer = orders.getCustomer(customerId)!;
  const state = newConversation(customerId);
  return { orders, t: new GuardedTools(orders, customer, state), state };
}

test("the tool list is closed: no way to confirm or pay", () => {
  assert.deepEqual(TOOL_DEFS.map((d) => d.name).sort(), ["build_cart", "get_usuals", "place_order", "quote", "search_menu", "show_options"]);
  for (const d of TOOL_DEFS) {
    assert.equal(d.strict, true);
    assert.ok(!JSON.stringify(d.input_schema).includes("customerId"), `${d.name} must not take customerId`);
  }
});

test("build_cart rejects made-up dish ids and real dishes the menu tools never returned", () => {
  const { t, orders } = tools();
  assert.throws(() => t.buildCart("rst_tulsi-tiffin-room", [{ dishId: "dsh_ghost-thali", qty: 1 }]), (e: GuardError) => e.code === "off_menu");
  // Exists in the catalogue, but not yet returned by search_menu in this conversation.
  assert.ok(orders.getDish("dsh_tt-masala-dosa"));
  assert.throws(() => t.buildCart("rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-masala-dosa", qty: 1 }]), (e: GuardError) => e.code === "off_menu");
  t.searchMenu({ text: "dosa" });
  assert.ok(t.buildCart("rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-masala-dosa", qty: 1 }]).id);
});

test("allergen and diet checks are re-done in code, not trusted from search", () => {
  const { t, orders, state } = tools("cus_veg");
  const peanutDish = [...Array(1)].map(() => orders.getRestaurant("rst_field-and-fork")!.dishes.find((d) => d.allergens.includes("peanut"))!)[0]!;
  const chicken = orders.getDish("dsh_sd-butter-chicken")!;
  const c = orders.getCustomer("cus_veg")!;
  assert.throws(() => assertSafe(peanutDish, c, state), (e: GuardError) => e.code === "allergen");
  assert.throws(() => assertSafe(chicken, c, state), (e: GuardError) => e.code === "diet");
  // Even if an id were somehow marked as seen, build_cart still refuses it.
  state.seenDishIds.add(peanutDish.id);
  assert.throws(() => t.buildCart(peanutDish.restaurantId, [{ dishId: peanutDish.id, qty: 1 }]), (e: GuardError) => e.code === "allergen");
  // A model cannot loosen the diet through search filters.
  const hits = t.searchMenu({ diet: "non_veg", text: "chicken", limit: 50 });
  assert.ok(hits.every((h) => h.dish.diet === "veg"));
  assert.ok(hits.every((h) => !h.dish.allergens.includes("peanut")));
});

test("cards only come from quotes made in this conversation", () => {
  const { t } = tools();
  assert.throws(() => t.hydrateOption("qte_invented", "x", "y"), (e: GuardError) => e.code === "unknown_quote");
  assert.throws(() => t.quote("crt_invented"), (e: GuardError) => e.code === "unknown_cart");
  assert.throws(() => t.placeOrder("qte_invented"), (e: GuardError) => e.code === "unknown_quote");
});

test("show_options: made-up prices in model words are replaced by the quote's numbers", () => {
  const { t } = tools();
  const hit = t.searchMenu({ text: "dosa" })[0]!;
  const cart = t.buildCart(hit.restaurant.id, [{ dishId: hit.dish.id, qty: 1 }]);
  const q = t.quote(cart.id);
  const out = executeTool(
    t,
    "show_options",
    { text: "Only ₹99 today!", options: [{ quoteId: q.id, headline: "Dosa for ₹50", whyThis: "Cheap at ₹10" }, { quoteId: "qte_fake", headline: "Ghost", whyThis: "?" }] },
    "breakfast",
  );
  assert.equal(out.kind, "options");
  if (out.kind !== "options") return;
  assert.equal(out.options.length, 1, "fake quote dropped");
  const card = out.options[0]!;
  assert.deepEqual(card.bill, q.bill);
  for (const s of [out.text, card.headline, card.whyThis]) assert.ok(moneyIsBacked(s, allowedAmounts([q], "breakfast")), s);
});

test("money check: only quote amounts or the customer's own numbers pass", () => {
  const { t } = tools();
  const hit = t.searchMenu({ text: "dosa" })[0]!;
  const q = t.quote(t.buildCart(hit.restaurant.id, [{ dishId: hit.dish.id, qty: 1 }]).id);
  const ok = allowedAmounts([q], "under 800");
  assert.ok(moneyIsBacked(`₹${q.bill.grandTotalPaise / 100} all in, under ₹800`, ok));
  assert.ok(!moneyIsBacked("only ₹123", ok));
  assert.ok(!moneyIsBacked("Rs. 456 total", ok));
});

// ---------------------------------------------------------------------------
// Claude loop with a scripted client.
// ---------------------------------------------------------------------------

type Scripted = (req: Anthropic.Beta.MessageCreateParamsNonStreaming) => Partial<Anthropic.Beta.BetaMessage>;

function fakeClient(steps: Scripted[]) {
  const requests: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        create: async (req: Anthropic.Beta.MessageCreateParamsNonStreaming) => {
          requests.push(structuredClone(req));
          const step = steps[Math.min(i++, steps.length - 1)]!;
          return {
            id: `msg_${i}`,
            type: "message",
            role: "assistant",
            model: req.model,
            stop_reason: "end_turn",
            usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 },
            content: [],
            ...step(req),
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, requests };
}

const toolUse = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input }) as Anthropic.Beta.BetaToolUseBlock;

function lastToolResults(req: Anthropic.Beta.MessageCreateParamsNonStreaming): Anthropic.Beta.BetaToolResultBlockParam[] {
  const last = req.messages[req.messages.length - 1]!;
  return (Array.isArray(last.content) ? last.content : []).filter((b): b is Anthropic.Beta.BetaToolResultBlockParam => b.type === "tool_result");
}

test("Claude loop: hallucinated dish is rejected, valid flow hydrates cards from quotes", async () => {
  const orders = createFakeOrdersService();
  let quoteId = "";
  const { client, requests } = fakeClient([
    () => ({ stop_reason: "tool_use", content: [toolUse("t1", "build_cart", { restaurantId: "rst_tulsi-tiffin-room", lines: [{ dishId: "dsh_unicorn-dosa", qty: 1 }] })] }),
    (req) => {
      assert.match(JSON.stringify(lastToolResults(req)[0]!.content), /off_menu/);
      return { stop_reason: "tool_use", content: [toolUse("t2", "search_menu", { text: "dosa" })] };
    },
    () => ({ stop_reason: "tool_use", content: [toolUse("t3", "build_cart", { restaurantId: "rst_tulsi-tiffin-room", lines: [{ dishId: "dsh_tt-masala-dosa", qty: 1 }] })] }),
    (req) => {
      // build_cart returns the quote directly: no separate quote call needed.
      const built = JSON.parse(String(lastToolResults(req)[0]!.content));
      assert.ok(built.cartId && built.grandTotal);
      quoteId = built.quoteId;
      return { stop_reason: "tool_use", content: [toolUse("t4", "show_options", { text: "Here you go, just ₹1!", options: [{ quoteId, headline: "Masala dosa", whyThis: "Mild, your usual" }] })] };
    },
  ]);
  const logs: TurnLog[] = [];
  const agent = createAgent(orders, { mode: "llm", client, onTurn: (l) => logs.push(l) });
  const res = await agent.handleTurn({ customerId: "cus_veg", input: { type: "text", text: "a dosa" } });
  assert.equal(res.mode, "llm");
  assert.equal(res.reply.options?.length, 1);
  assert.deepEqual(res.reply.options![0]!.bill, orders._quotes.get(quoteId)!.bill);
  assert.ok(!res.reply.text.includes("₹1!"), "invented price removed");
  // Caching: system prompt carries a breakpoint and stays byte-identical across calls.
  const sys = requests.map((r) => JSON.stringify(r.system));
  assert.ok(sys.every((s) => s === sys[0]) && sys[0]!.includes("ephemeral"));
  assert.ok(requests.every((r) => JSON.stringify(r.tools) === JSON.stringify(TOOL_DEFS)));
  assert.ok(requests.every((r) => !("customerId" in (r as object))));
  assert.equal(logs[0]!.usage.calls, 4);
  assert.ok(logs[0]!.costInr > 0);
});

test("Claude loop: API error, refusal-free loop cap, and bad text all fall back to rules", async () => {
  const orders = createFakeOrdersService();
  const boom = { beta: { messages: { create: async () => { throw new Error("network down"); } } } } as unknown as Anthropic;
  const a = createAgent(orders, { mode: "llm", client: boom, onTurn: () => {} });
  const r1 = await a.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "dinner for two under 800" } });
  assert.equal(r1.mode, "rules");
  assert.ok((r1.reply.options?.length ?? 0) >= 2 && (r1.reply.options?.length ?? 0) <= 7);

  const loop = fakeClient([() => ({ stop_reason: "tool_use", content: [toolUse("x", "get_usuals", {})] })]);
  const b = createAgent(orders, { mode: "llm", client: loop.client, onTurn: () => {} });
  const r2 = await b.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "dinner for two under 800" } });
  assert.equal(r2.mode, "rules");
  assert.equal(loop.requests.length, 6, "capped at 6 model calls");

  const liar = fakeClient([() => ({ content: [{ type: "text", text: "Biryani for two is ₹299 all in!" } as Anthropic.Beta.BetaTextBlock] })]);
  const c = createAgent(orders, { mode: "llm", client: liar.client, onTurn: () => {} });
  const r3 = await c.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "biryani" } });
  assert.equal(r3.mode, "rules");
  assert.ok(!r3.reply.text.includes("299"));
});

test("Claude loop: refusal gets a polite reply; taps never call the model", async () => {
  const orders = createFakeOrdersService();
  const { client, requests } = fakeClient([() => ({ stop_reason: "refusal", content: [] })]);
  const agent = createAgent(orders, { mode: "llm", client, onTurn: () => {} });
  const r = await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "something odd" } });
  assert.equal(r.reply.options, undefined);
  const usual = orders.getUsuals("cus_demo")[0]!;
  const before = requests.length;
  const tap = await agent.handleTurn({ customerId: "cus_demo", conversationId: r.conversationId, input: { type: "reorder_usual", usualId: usual.id } });
  assert.ok(tap.reply.confirmation);
  assert.equal(requests.length, before);
});
