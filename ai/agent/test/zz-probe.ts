// Probe: replays conversations against the real orders service, rules mode. Prints cards, reasons, spoken, ask and chips.
//   CUS=cus_demo2 CONVS='[["I would like a burger","which one should I try?"]]' node --experimental-strip-types --no-warnings test/zz-probe.ts

import { createAgent } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;
const evening = new Date(process.env.NOW ?? "2026-12-23T19:30:00+05:30");
const convs: any[][] = JSON.parse(process.env.CONVS!);
for (const turns of convs) {
  const orders = createOrdersService({ now: () => evening.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
  let conv: string | undefined; let last: any;
  console.log("=====");
  for (const t of turns) {
    let input: any = typeof t === "string" ? { type: "text", text: t } : t;
    if (input.type === "dismiss" && input.optionId === "$hero") input = { type: "dismiss", optionId: last.pick ?? last.options?.[0]?.optionId };
    const t0 = performance.now();
    const res = await agent.handleTurn({ customerId: process.env.CUS ?? "cus_demo", conversationId: conv, input });
    const ms = Math.round(performance.now() - t0);
    conv = res.conversationId; const r = res.reply as any; last = r;
    console.log(`C: ${typeof t === "string" ? t : JSON.stringify(t)}   (${ms} ms)\nA: ${r.text}`);
    for (const o of r.options ?? []) console.log(`   ${o.optionId === r.pick ? "[PICK]" : "      "} ${o.dishes.map((d: any) => `${d.name}${d.qty > 1 ? ` x${d.qty}` : ""}`).join(" + ")} · ${o.restaurant.name} · ₹${o.bill.grandTotalPaise / 100} · ${o.eta.maxMinutes} min · m${o.match?.score ?? "-"}\n           reasons: ${(o.reasons ?? []).map((x: any) => `${x.claim} · ${x.evidence}${x.near ? " (near)" : ""}`).join(" | ")}`);
    const f = [r.count ? `count=${r.count}` : "", r.onePick ? "onePick" : "", r.spoken ? `spoken="${r.spoken}"` : ""].filter(Boolean).join("  ");
    if (f) console.log(`   ${f}`);
    for (const p of r.restaurants ?? []) console.log(`   [PLACE] ${p.name} · ${p.distanceKm} km · ${p.eta.minMinutes}-${p.eta.maxMinutes} min · ${p.rating ?? "-"} · ${p.topDishes.map((d: any) => `${d.name} ₹${d.priceRupees}`).join(", ")}`);
    if (r.ask) console.log(`   ask: ${r.ask.question} [${r.ask.options.map((o: any) => `${o.label}→"${o.text}"`).join(" | ")}]`);
    if (r.suggestions?.length) console.log(`   chips: ${r.suggestions.join(" | ")}`);
    if (r.act) console.log(`   act: ${JSON.stringify(r.act)}${r.confirmation ? " +bill" : ""}`);
    if (r.actions?.length) console.log(`   actions: ${r.actions.map((a: any) => a.label).join(" | ")}`);
  }
}
