// Perf probe: first turns of new conversations on the real service. COLD=1 moves the clock 5 min per turn,
// so every turn misses the per-customer language cache (a customer's first message of a visit).
import { createAgent } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;
let t = new Date("2026-12-23T19:30:00+05:30").getTime();
const orders = createOrdersService({ now: () => t });
const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => new Date(t) });
const firsts = ["I would like a burger","show me biryani","something spicy","pizza for 2","dinner for 2 under 800","I want paneer","recommend me 5 burgers","momos","something light","dal makhani","egg biryani","show me 5 momos","family of 4, dinner please","I am hungry, not sure what I want"];
const cus = ["cus_demo", "cus_demo2", "cus_demo3"];
const times: number[] = [];
let i = 0;
for (let rep = 0; rep < 5; rep++) for (const text of firsts) {
  if (process.env.COLD) t += 5 * 60_000;
  const t0 = performance.now();
  await agent.handleTurn({ customerId: cus[i++ % 3]!, input: { type: "text", text } });
  const ms = performance.now() - t0;
  if (rep > 0) times.push(ms);
}
times.sort((a, b) => a - b);
const q = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))]!.toFixed(1);
console.log(`first turns=${times.length}${process.env.COLD ? " (cold language cache)" : ""} median=${q(0.5)} p95=${q(0.95)} max=${q(1)}`);
