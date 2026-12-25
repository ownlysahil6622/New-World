import { createAgent } from "../src/index.ts";
const m = (await import("@newworld/orders")) as any;
const evening = new Date("2026-12-23T19:30:00+05:30");
const N = Number(process.env.X ?? 3);
const base = m.seedRestaurants;
const rs: any[] = [...base.restaurants];
for (let k = 1; k < N; k++) for (const r of base.restaurants) {
  const id = `${r.id}-x${k}`;
  const dmap = new Map(r.dishes.map((d: any) => [d.id, `${d.id}-x${k}`]));
  rs.push({ ...r, id, name: `${r.name} ${k + 1}`, location: { lat: r.location.lat + 0.001 * k, lng: r.location.lng + 0.001 * k },
    dishes: r.dishes.map((d: any) => ({ ...d, id: dmap.get(d.id) })),
    reviews: (r.reviews ?? []).map((v: any) => ({ ...v, ...(v.dishId ? { dishId: dmap.get(v.dishId) } : {}) })) });
}
const orders = m.createOrdersServiceFrom({ restaurants: { ...base, restaurants: rs }, customers: m.seedCustomers, now: () => evening.getTime() });
const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
const convs: string[][] = JSON.parse(process.env.CONVS ?? '[["show me biryani","is it spicy?","more","the second one"],["something light","ok i want 2"],["cheapest thing you have"],["dal makhani","why?"],["show me thai food","show 3 more"],["2 butter naan and dal makhani"],["kuch spicy chahiye under 300"],["pizza"],["momos"],["dessert"]]');
const times: number[] = [];
for (let rep = 0; rep < 3; rep++) for (const turns of convs) { let conv: string | undefined;
  for (const t of turns) { const t0 = performance.now();
    const res = await agent.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text: t } });
    const ms = performance.now() - t0; if (rep > 0) times.push(ms); else if (rep === 0) console.log(`first ${ms.toFixed(0)}ms ${t}`);
    if (process.env.SHOW && rep === 0 && (res.reply as any).ask) console.log("   ask:", (res.reply as any).ask.options.map((o: any) => o.label).join(" / ")); if (process.env.SHOW && rep === 0) for (const o of (res.reply as any).options ?? []) console.log("   ", o.dishes.map((d: any) => d.name).join(" + "), "·", o.restaurant.name);
    conv = res.conversationId; } }
times.sort((a, b) => a - b); const q = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))]!.toFixed(1);
console.log(`X=${N} dishes=${rs.reduce((a, r) => a + r.dishes.length, 0)} turns=${times.length} median=${q(0.5)} p95=${q(0.95)} max=${q(1)}`);
