// Round 23 (decision 0017 §6): two dishes side by side. The agent's verdict line sits above (drawn by the
// answer); here: name, kitchen, ₹ all-in, ETA, spice, rating, and one Order per column. Calm: the brand pink is
// only on the verdict pick's Order; the better number in a row is ink, the other quiet. A column the customer's
// rules rule out shows its reason where Order was. Built as a real table: each column is headed by its dish, each cell says what it is.
import type { OptionCard } from "@newworld/orders/types";
import { etaRange, rupees, SPICE_LABEL } from "../../lib/format";
import type { CardQuote } from "./parts";
import { DietMark } from "./parts";
import { BlockedNote, etaOf, nameOf, totalOf } from "./results";
import { cardDiet } from "./foodline";
import { primaryOf, showSpice, winners, type CompareFacts } from "./comparecols.ts";
import type { Block } from "./blocked.ts";

export function CompareView({
  cards,
  quotes,
  pick,
  chosenId,
  live,
  busy,
  blockOf,
  onOrder,
  onOpen,
}: {
  cards: OptionCard[];
  quotes?: Record<string, CardQuote>;
  pick?: string;
  chosenId?: string;
  /** The newest answer: its Orders work. Older compares stay as a record. */
  live: boolean;
  busy: boolean;
  blockOf: (c: OptionCard) => Block | null;
  onOrder: (c: OptionCard) => void;
  onOpen: (c: OptionCard) => void;
}) {
  const facts: CompareFacts[] = cards.map((c) => {
    const q = quotes?.[c.optionId];
    const eta = etaOf(c, q);
    return { optionId: c.optionId, totalPaise: totalOf(c, q), etaMin: eta.minMinutes, etaMax: eta.maxMinutes, spice: Math.max(0, ...c.dishes.map((d) => d.spiceLevel ?? 0)), rating: c.social?.rating };
  });
  const win = winners(facts);
  const spice = showSpice(facts);
  const hasRating = facts.some((f) => f.rating !== undefined);
  const primary = primaryOf(cards, pick);
  const cell = (id: string, best?: string) => (best === undefined ? undefined : best === id ? "win" : "lose");
  return (
    <table className="cmp" aria-label={`Comparing ${cards.map(nameOf).join(" and ")}`}>
      <thead>
        <tr>
          {cards.map((c) => {
            const mark = cardDiet(c.dishes);
            return (
              <th key={c.optionId} scope="col" className="cmp__head" data-option={c.optionId}>
                <button type="button" className="cmp__open" onClick={() => onOpen(c)} aria-haspopup="dialog" aria-label={`${nameOf(c)} from ${c.restaurant.name}: details`}>
                  <span className="cmp__name">
                    {mark && <DietMark diet={mark} />}
                    <span>{nameOf(c)}</span>
                  </span>
                  <span className="cmp__kitchen">{c.restaurant.name}</span>
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        <tr>
          {facts.map((f) => (
            <td key={f.optionId} className="cmp__price num" data-best={cell(f.optionId, win.price)}>
              {quotes?.[f.optionId]?.state === "loading" ? "…" : rupees(f.totalPaise)}
              <span className="cmp__unit"> in total</span>
            </td>
          ))}
        </tr>
        <tr>
          {facts.map((f) => (
            <td key={f.optionId} className="cmp__fact num" data-best={cell(f.optionId, win.eta)}>
              <span className="sr-only">Arrives in </span>
              {etaRange({ minMinutes: f.etaMin, maxMinutes: f.etaMax })}
            </td>
          ))}
        </tr>
        {spice && (
          <tr>
            {facts.map((f) => (
              <td key={f.optionId} className="cmp__fact">
                {SPICE_LABEL[Math.min(4, f.spice)]}
                <span className="sr-only"> spice</span>
              </td>
            ))}
          </tr>
        )}
        {hasRating && (
          <tr>
            {facts.map((f) => (
              <td key={f.optionId} className="cmp__fact num" data-best={cell(f.optionId, win.rating)}>
                {f.rating !== undefined ? (
                  <>
                    <span aria-hidden="true">★ </span>
                    {f.rating.toFixed(1)}
                    <span className="sr-only"> stars (sample)</span>
                  </>
                ) : (
                  "No rating yet"
                )}
              </td>
            ))}
          </tr>
        )}
        <tr>
          {cards.map((c) => {
            const b = blockOf(c);
            const q = quotes?.[c.optionId];
            const isPrimary = c.optionId === primary;
            return (
              <td key={c.optionId} className="cmp__act">
                {b ? (
                  <BlockedNote block={b} />
                ) : live ? (
                  <button
                    type="button"
                    className={isPrimary ? "adv-order cmp__order" : "adv-order adv-order--small cmp__order"}
                    disabled={busy || !!chosenId || q?.state === "loading" || q?.state === "error"}
                    onClick={() => onOrder(c)}
                    aria-label={`Order ${nameOf(c)} from ${c.restaurant.name}, ${rupees(totalOf(c, q))} in total. You'll see the bill before paying.`}
                  >
                    {chosenId === c.optionId ? "Bill…" : "Order"}
                  </button>
                ) : null}
              </td>
            );
          })}
        </tr>
      </tbody>
    </table>
  );
}
