// Round 31 (decision 0028, spec §3.5): an order said in words is first confirmed in one sentence ("One X, ₹N in total,
// to your home in Koramangala?"), and the bill opens on the yes after it. Older tests were written for "order it" ->
// bill. This wrapper answers the confirm question "yes" for them, so they keep testing what they tested (the bill and
// what follows). The first reply is kept on `reply.confirmed31`. round31-money.test.ts tests the confirm step itself.
type Turnable = { handleTurn: (i: any) => Promise<any> };
export function autoConfirm<A extends Turnable>(agent: A): A {
  return new Proxy(agent, {
    get(t, p, rcv) {
      if (p !== "handleTurn") return Reflect.get(t, p, rcv);
      return async (inp: any) => {
        const r = await t.handleTurn(inp);
        if (!r?.reply?.confirm || inp?.input?.type !== "text") return r;
        const y = await t.handleTurn({ ...inp, conversationId: r.conversationId, input: { type: "text", text: "yes" } });
        return { ...y, reply: { ...y.reply, confirmed31: r.reply } };
      };
    },
  });
}
