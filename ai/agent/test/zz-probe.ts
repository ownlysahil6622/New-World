import { createAgent } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;
const evening = new Date("2026-12-23T19:30:00+05:30");
const convs: string[][] = JSON.parse(process.env.CONVS!);
for (const turns of convs) {
  const orders = createOrdersService({ now: () => evening.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
  let conv: string | undefined;
  console.log("=====");
  for (const t of turns) {
    const res = await agent.handleTurn({ customerId: process.env.CUS ?? "cus_demo", conversationId: conv, input: { type: "text", text: t } });
    conv = res.conversationId; const r = res.reply as any;
    const cards = (r.options ?? []).slice(0, Number(process.env.NCARDS ?? 3)).map((o: any) => `${o.dishes.map((d: any) => `${d.name}${d.qty > 1 ? ` x${d.qty}` : ""}`).join(" + ")} ₹${o.bill.grandTotalPaise / 100}`).join("; ");
    console.log(`C: ${t}\nA: ${r.text}${cards ? `\n   [${(r.options ?? []).length} cards: ${cards}]` : ""}${r.suggestions?.length ? `\n   chips: ${r.suggestions.join(" | ")}` : ""}`);
  }
}
