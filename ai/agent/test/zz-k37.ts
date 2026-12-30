// scratch probe (not a test)
import { createAgent } from "../src/index.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
const NOW = new Date(process.env.NOW ?? "2026-12-24T08:00:00Z");
const real = process.argv[2] === "real";
const cus = process.argv[3] ?? "cus_demo";
const lines = process.argv.slice(4);
const orders = real ? (await import("@newworld/orders")).createOrdersService({ now: () => NOW.getTime() } as never) : createFakeOrdersService({ catalogue: "seed", now: () => NOW });
const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
let conv: string | undefined;
for (const l of lines) {
  const input = l.startsWith("{") ? JSON.parse(l) : { type: "text", text: l };
  if (input.type === "dismiss" && input.optionId === "$0") input.optionId = agent.conversation(conv!)!.lastOptionIds[Number(input.slot ?? 0)];
  const r = await agent.handleTurn({ customerId: cus, conversationId: conv, input });
  conv = r.conversationId;
  const x = r.reply;
  console.log(`> ${l}\n  ${x.text}\n  cards: ${(x.options ?? []).map((c) => `${c.dishes.map((d) => `${d.qty}x${d.name}`).join("+")} @${c.restaurant.name} ₹${c.bill.grandTotalPaise / 100}`).join(" | ")}${x.confirmation ? `\n  BILL ${x.confirmation.lines?.map((l: any) => `${l.qty}x${l.name}`).join("+")} ₹${x.confirmation.bill.grandTotalPaise / 100}` : ""}${x.confirm ? `\n  CONFIRM qty ${x.confirm.qty} ₹${x.confirm.totalPaise / 100}` : ""}${x.answer ? `\n  ANSWER ${x.answer.kind} ${x.answer.dishId}` : ""}`);
}
