import { createAgent } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;
const evening = new Date("2026-12-23T19:30:00+05:30");
const orders = createOrdersService({ now: () => evening.getTime() });
const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
const convs = [["show me biryani","is it spicy?","more","the second one"],["something light","ok i want 2"],["cheapest thing you have"],["dal makhani","why?"],["who won the cricket match","get me paneer"],["show me thai food","show 3 more"],["what is khow suey?","is it good?"],["2 butter naan and dal makhani"],["kuch spicy chahiye under 300"],["im really hungry and broke"]];
const times: number[] = [];
for (let rep = 0; rep < 4; rep++) for (const turns of convs) {
  let conv: string | undefined;
  for (const t of turns) {
    const t0 = performance.now();
    const res = await agent.handleTurn({ customerId: process.env.CUS ?? "cus_demo", conversationId: conv, input: { type: "text", text: t } });
    const ms = performance.now() - t0;
    if (rep > 0) times.push(ms); else if (process.env.V) console.log("warm", t, ms.toFixed(1));
    conv = res.conversationId;
  }
}
times.sort((a, b) => a - b);
const q = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))]!.toFixed(1);
console.log(`turns=${times.length} median=${q(0.5)} p95=${q(0.95)} max=${q(1)}`);
