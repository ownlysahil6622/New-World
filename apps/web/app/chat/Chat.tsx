"use client";
// The chat screen. One flow: ask → two options → choose → confirm (every rupee) → simulated UPI → tracking.
// Spec: docs/design/prototype-chat-spec.md · Contract: docs/decisions/0002-prototype-stack-and-contract.md
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type {
  AgentReply,
  ChatInput,
  ConfirmationCard,
  Customer,
  OptionCard,
  Order,
  OrderStatus,
  Payment,
  TasteProfile,
  Usual,
} from "@newworld/orders/types";
import { api, ApiFailure } from "../../lib/api";
import { allergenWords, budgetFrom, etaRange, rupees } from "../../lib/format";
import {
  ConfirmationCardView,
  OptionCardView,
  Time,
  TrackingView,
  UsualCardView,
  type CardState,
  type ConfirmState,
} from "./parts";
import { HelpSheet, TasteSheet, UpiSheet } from "./sheets";

const DEFAULT_CUSTOMER = "cus_demo";
const START_CHIPS = ["The usual", "Dinner under ₹500", "Something light"];
const POLL_MS = 3000;
const SLOW_MS = 8000;
const GIVE_UP_MS = 20000;

type Action =
  | { label: string; kind: "send"; text: string }
  | { label: string; kind: "retry" }
  | { label: string; kind: "pay"; msgId: string }
  | { label: string; kind: "local"; text: string };

type Msg = { id: string; at: string } & (
  | { kind: "you"; text: string; state: "sending" | "sent" | "failed" }
  | { kind: "agent"; text: string; tone?: "error"; action?: Action }
  | { kind: "allergy"; text: string }
  | { kind: "options"; cards: OptionCard[]; chosenId?: string; soldOutId?: string; budgetPaise?: number }
  | { kind: "usual"; usual: Usual; lastTotalPaise?: number; done: boolean }
  | {
      kind: "confirm";
      card: ConfirmationCard;
      state: ConfirmState;
      payment?: Payment;
      previousTotalPaise?: number;
      comparePaise?: number;
    }
  | { kind: "tracking"; orderId: string; group: number; step: number; status: string; detail: string; latest: boolean }
);

/** A message before it gets an id and time (distributes over the union). */
type NewMsg = Msg extends infer M ? (M extends Msg ? Omit<M, "id" | "at"> & { id?: string; at?: string } : never) : never;

type SheetState = null | { type: "upi"; msgId: string; payment: Payment } | { type: "taste" } | { type: "help" };

const nowIso = () => new Date().toISOString();
let seq = 0;
const mid = () => `m${++seq}`;

/** Tracking step on the 5-segment strip; -1 before payment. */
function stepOf(s: OrderStatus): number {
  switch (s) {
    case "paid":
    case "accepted":
      return 0;
    case "preparing":
      return 1;
    case "picked_up":
      return 2;
    case "arriving":
      return 3;
    case "delivered":
      return 4;
    default:
      return -1;
  }
}
/** One live bubble per group: confirmed/preparing, picked up/arriving, delivered. */
const groupOf = (step: number) => (step <= 1 ? 0 : step <= 3 ? 1 : 2);

function trackingDetail(o: Order, step: number): string {
  if (step >= 4) return `${o.restaurantName} · ${rupees(o.bill.grandTotalPaise)} paid (test)`;
  if (step >= 2 && o.rider) return `${o.rider.name} · ${o.rider.vehicle}`;
  return `${o.restaurantName} · expected in ${etaRange(o.eta)}`;
}

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chips, setChips] = useState<Action[]>([]);
  const [typing, setTyping] = useState(false);
  const [slow, setSlow] = useState(false);
  const [draft, setDraft] = useState("");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [micTip, setMicTip] = useState(false);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [activeOrders, setActiveOrders] = useState<string[]>([]);

  const customerId = useRef(DEFAULT_CUSTOMER);
  const conversationId = useRef<string | undefined>(undefined);
  const lastRequest = useRef<string>("");
  const lastFailed = useRef<{ input: ChatInput; userMsgId?: string } | null>(null);
  const compareNext = useRef<number | undefined>(undefined);
  const tracked = useRef(new Map<string, { group: number; delivered: boolean }>());
  const msgsRef = useRef<Msg[]>(msgs);
  msgsRef.current = msgs;
  const logRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const started = useRef(false);

  const push = useCallback((...m: NewMsg[]) => {
    setMsgs((prev) => [...prev, ...m.map((x) => ({ id: mid(), at: nowIso(), ...x }) as Msg)]);
  }, []);
  const patch = useCallback(<K extends Msg["kind"]>(id: string, kind: K, f: (m: Extract<Msg, { kind: K }>) => Partial<Extract<Msg, { kind: K }>>) => {
    setMsgs((prev) =>
      prev.map((m) => (m.id === id && m.kind === kind ? ({ ...m, ...f(m as Extract<Msg, { kind: K }>) }) : m)),
    );
  }, []);

  // ---------- Greeting ----------
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const param = new URLSearchParams(window.location.search).get("customer");
    if (param) customerId.current = param;
    const startChips = START_CHIPS.map((t): Action => ({ label: t, kind: "send", text: t }));
    api
      .customer(customerId.current)
      .then(({ customer: c, usuals }) => {
        setCustomer(c);
        const u = usuals[0];
        if (u) {
          const last = c.orderHistory.find((h) => h.restaurantId === u.restaurantId && h.placedAt === u.lastOrderedAt);
          push(
            { kind: "agent", text: `Welcome back. Your usual from ${u.restaurantName}?` },
            { kind: "usual", usual: u, lastTotalPaise: last?.grandTotalPaise, done: false },
          );
        } else {
          push({
            kind: "agent",
            text: "Hi, I'm New World Foods. Tell me what you feel like and I'll find two good options near you, with the full price up front. Nothing is ordered until you tap.",
          });
        }
      })
      .catch(() => {
        push({
          kind: "agent",
          text: "Hi, I'm New World Foods. Tell me what you feel like and I'll find two good options near you, with the full price up front. Nothing is ordered until you tap.",
        });
      })
      .finally(() => setChips(startChips));
  }, [push]);

  // ---------- Auto-scroll ----------
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [msgs, typing, slow]);

  // ---------- Agent turn ----------
  const renderReply = useCallback(
    (reply: AgentReply, fromText: boolean) => {
      const out: NewMsg[] = [];
      if (reply.text) out.push({ kind: "agent", text: reply.text });
      if (reply.options?.length) {
        const allergens = customer?.tasteProfile.allergens ?? [];
        if (allergens.length) {
          out.push({
            kind: "allergy",
            text: `Allergy: I left out anything with ${allergenWords(allergens)}, as set in your taste profile.`,
          });
        }
        out.push({
          kind: "options",
          cards: reply.options,
          budgetPaise: fromText ? budgetFrom(lastRequest.current) : undefined,
        });
      }
      if (reply.confirmation) {
        out.push({ kind: "confirm", card: reply.confirmation, state: "default", comparePaise: compareNext.current });
        compareNext.current = undefined;
      }
      push(...out);
      setChips((reply.suggestions ?? []).map((t) => ({ label: t, kind: "send", text: t })));
    },
    [customer, push],
  );

  const send = useCallback(
    async (input: ChatInput, echo?: string, retryOf?: string): Promise<ApiFailure | null> => {
      let userMsgId = retryOf;
      if (echo !== undefined && !retryOf) {
        userMsgId = mid();
        push({ id: userMsgId, kind: "you", text: echo, state: "sending" });
      } else if (retryOf) {
        patch(retryOf, "you", () => ({ state: "sending" }));
      }
      if (input.type === "text") lastRequest.current = input.text;
      setChips([]);
      setTyping(true);
      const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) throw new ApiFailure(0, "network", "Offline");
        const res = await api.chat(customerId.current, conversationId.current, input, GIVE_UP_MS);
        conversationId.current = res.conversationId;
        if (userMsgId) patch(userMsgId, "you", () => ({ state: "sent" }));
        lastFailed.current = null;
        renderReply(res.reply, input.type === "text");
        return null;
      } catch (err) {
        const e = err instanceof ApiFailure ? err : new ApiFailure(0, "network", "Failed");
        const unreachable = e.code === "network" || e.code === "timeout" || e.status >= 500;
        if (unreachable) {
          if (userMsgId) patch(userMsgId, "you", () => ({ state: "failed" }));
          lastFailed.current = { input, userMsgId };
          push({
            kind: "agent",
            tone: "error",
            text: "I can't reach the kitchen right now.",
            action: { label: "Retry", kind: "retry" },
          });
        } else {
          if (userMsgId) patch(userMsgId, "you", () => ({ state: "sent" }));
          const again = lastRequest.current;
          if (e.code === "dish_unavailable") {
            push({
              kind: "agent",
              tone: "error",
              text: "That just sold out. I can find the nearest swap.",
              action: again ? { label: "Find a swap", kind: "send", text: again } : undefined,
            });
          } else if (e.code === "quote_expired" || e.code === "not_found") {
            push({
              kind: "agent",
              tone: "error",
              text: "That option has expired, so prices may have changed.",
              action: again ? { label: "Show fresh options", kind: "send", text: again } : undefined,
            });
          } else if (e.code === "allergen_conflict") {
            push({
              kind: "agent",
              tone: "error",
              text: "That has something your taste profile says to avoid, so I left it out.",
            });
          } else {
            push({ kind: "agent", tone: "error", text: "I didn't catch that. Try saying it another way." });
          }
          setChips(START_CHIPS.map((t) => ({ label: t, kind: "send", text: t })));
        }
        return e;
      } finally {
        clearTimeout(slowTimer);
        setTyping(false);
        setSlow(false);
      }
    },
    [patch, push, renderReply],
  );

  const sendText = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return;
      void send({ type: "text", text: t }, t);
    },
    [send],
  );

  const retry = useCallback(() => {
    const f = lastFailed.current;
    if (!f) return;
    void send(f.input, undefined, f.userMsgId);
  }, [send]);

  // ---------- Cards ----------
  async function choose(msgId: string, card: OptionCard) {
    patch(msgId, "options", () => ({ chosenId: card.optionId }));
    const err = await send({ type: "choose_option", optionId: card.optionId });
    if (err) {
      patch(msgId, "options", () =>
        err.code === "dish_unavailable" ? { chosenId: undefined, soldOutId: card.optionId } : { chosenId: undefined },
      );
    }
  }

  function orderUsual(msgId: string, m: Extract<Msg, { kind: "usual" }>) {
    patch(msgId, "usual", () => ({ done: true }));
    compareNext.current = m.lastTotalPaise;
    void send({ type: "reorder_usual", usualId: m.usual.id }, "Order my usual").then((err) => {
      if (err) {
        compareNext.current = undefined;
        patch(msgId, "usual", () => ({ done: false }));
      }
    });
  }

  function somethingElse(msgId: string) {
    patch(msgId, "usual", () => ({ done: true }));
    push({ kind: "agent", text: "Sure. What do you feel like?" });
    setChips(START_CHIPS.slice(1).map((t) => ({ label: t, kind: "send", text: t })));
    fieldRef.current?.focus();
  }

  async function pay(msgId: string) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
    if (!m) return;
    if (Date.parse(m.card.confirmBy) < Date.now()) {
      patch(msgId, "confirm", () => ({ state: "expired" }));
      return;
    }
    if (m.payment?.status === "pending") {
      patch(msgId, "confirm", () => ({ state: "paying" }));
      setSheet({ type: "upi", msgId, payment: m.payment });
      return;
    }
    patch(msgId, "confirm", () => ({ state: "paying" }));
    try {
      const { order, payment } = await api.confirm(m.card.orderId, customerId.current);
      if (order.bill.grandTotalPaise !== m.card.bill.grandTotalPaise) {
        // Price changed since the card was shown: update it and ask for a fresh tap.
        patch(msgId, "confirm", (c) => ({
          state: "default",
          payment,
          previousTotalPaise: c.card.bill.grandTotalPaise,
          card: { ...c.card, bill: order.bill, lines: order.lines, eta: order.eta },
        }));
        return;
      }
      patch(msgId, "confirm", () => ({ payment }));
      setSheet({ type: "upi", msgId, payment });
    } catch (err) {
      const e = err as ApiFailure;
      if (e.code === "order_not_confirmable" || e.code === "quote_expired") {
        patch(msgId, "confirm", () => ({ state: "expired" }));
      } else {
        patch(msgId, "confirm", () => ({ state: "default" }));
        push({
          kind: "agent",
          tone: "error",
          text: "I couldn't open UPI just now. Nothing was charged.",
          action: { label: "Try again", kind: "pay", msgId },
        });
      }
    }
  }

  function changeOrder(msgId: string) {
    // Re-open the most recent option cards above this confirmation.
    const list = msgsRef.current;
    const idx = list.findIndex((x) => x.id === msgId);
    const opts = [...list.slice(0, idx)].reverse().find((x) => x.kind === "options");
    setMsgs((prev) => prev.filter((x) => x.id !== msgId));
    if (opts) patch(opts.id, "options", () => ({ chosenId: undefined }));
    push({ kind: "agent", text: "No problem. Nothing was ordered. Pick another option, or tell me what to change." });
    setChips(["Less spicy", "Veg only", "Something light"].map((t) => ({ label: t, kind: "send", text: t })));
  }

  // ---------- Payment ----------
  async function onUpiResult(outcome: "success" | "failure") {
    if (sheet?.type !== "upi") return;
    const { msgId, payment } = sheet;
    try {
      const res = await api.simulate(payment.id, customerId.current, outcome);
      setSheet(null);
      if (res.payment.status === "succeeded") {
        patch(msgId, "confirm", () => ({ state: "paid", payment: res.payment }));
        push({ kind: "agent", text: `Order confirmed. ${res.order.restaurantName} is starting on it.` });
        tracked.current.set(res.order.id, { group: -1, delivered: false });
        applyOrder(res.order);
        setActiveOrders((a) => (a.includes(res.order.id) ? a : [...a, res.order.id]));
      } else {
        patch(msgId, "confirm", () => ({ state: "default", payment: undefined }));
        push({
          kind: "agent",
          tone: "error",
          text: "Payment didn't go through. No money was taken.",
          action: { label: "Try again", kind: "pay", msgId },
        });
      }
    } catch {
      setSheet(null);
      patch(msgId, "confirm", () => ({ state: "default" }));
      push({
        kind: "agent",
        tone: "error",
        text: "Payment didn't go through. No money was taken.",
        action: { label: "Try again", kind: "pay", msgId },
      });
    }
  }

  function onUpiCancel() {
    if (sheet?.type === "upi") patch(sheet.msgId, "confirm", () => ({ state: "default" }));
    setSheet(null);
  }

  // ---------- Tracking ----------
  const applyOrder = useCallback(
    (o: Order) => {
      const t = tracked.current.get(o.id);
      if (!t || t.delivered) return;
      const step = stepOf(o.status);
      if (step < 0) return;
      const group = groupOf(step);
      const last = [...o.timeline].reverse().find((e) => stepOf(e.status) >= 0);
      const status = last?.message ?? "Order confirmed";
      const detail = trackingDetail(o, step);
      if (group > t.group) {
        t.group = group;
        setMsgs((prev) => [
          ...prev.map((m) => (m.kind === "tracking" && m.orderId === o.id ? { ...m, latest: false } : m)),
          { id: mid(), at: nowIso(), kind: "tracking", orderId: o.id, group, step, status, detail, latest: true },
        ]);
      } else {
        setMsgs((prev) =>
          prev.map((m) =>
            m.kind === "tracking" && m.orderId === o.id && m.latest ? { ...m, step, status, detail } : m,
          ),
        );
      }
      if (step === 4) {
        t.delivered = true;
        setActiveOrders((a) => a.filter((x) => x !== o.id));
        push({ kind: "agent", text: "How was it?" });
        setChips(["Good", "Not great"].map((x) => ({ label: x, kind: "local", text: x })));
        // History changed: refresh the profile so "the usual" can pick this up.
        api.customer(customerId.current).then((r) => setCustomer(r.customer), () => {});
      }
    },
    [push],
  );

  useEffect(() => {
    if (!activeOrders.length) return;
    let stopped = false;
    const tick = async () => {
      for (const id of activeOrders) {
        try {
          const { order } = await api.order(id, customerId.current);
          if (!stopped) applyOrder(order);
        } catch {
          /* keep polling quietly; the last known state stays on screen */
        }
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [activeOrders, applyOrder]);

  // ---------- Chips and actions ----------
  function run(a: Action, fromMsgId?: string) {
    // Action chips under a message are one-shot: they go once used.
    if (fromMsgId) patch(fromMsgId, "agent", () => ({ action: undefined }));
    switch (a.kind) {
      case "send":
        sendText(a.text);
        break;
      case "retry":
        retry();
        break;
      case "pay":
        void pay(a.msgId);
        break;
      case "local":
        setChips([]);
        push(
          { kind: "you", text: a.text, state: "sent" },
          {
            kind: "agent",
            text: a.text === "Good" ? "Glad you liked it. It's one tap next time." : "Sorry about that. Thanks for telling me, I'll take it into account next time.",
          },
        );
        break;
    }
  }

  async function saveTaste(p: Pick<TasteProfile, "diet" | "allergens" | "spiceLevel">) {
    const { customer: c } = await api.updateTaste(customerId.current, p);
    setCustomer(c);
    setSheet(null);
    push({ kind: "agent", text: "Saved. I'll use this from your next request." });
  }

  async function startOver() {
    setMenuOpen(false);
    await fetch("/api/dev/reset", { method: "POST" }).catch(() => {});
    window.location.reload();
  }

  // ---------- Input ----------
  function submit() {
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    requestAnimationFrame(() => autosize(fieldRef.current));
    sendText(t);
  }

  function onKey(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      setMenuOpen(false);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("click", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("click", close);
    };
  }, [menuOpen]);

  const busy = typing;

  return (
    <div className="app">
      <header className="topbar">
        <span className="topbar__back" aria-hidden="true">
          <svg width="12" height="20" viewBox="0 0 12 20" fill="none">
            <path d="M10 2L2 10l8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="avatar" aria-hidden="true">
          NW
        </span>
        <div className="topbar__who">
          <h1 className="topbar__name">
            New World Foods<small>(placeholder)</small>
          </h1>
          <p className="topbar__status" data-typing={typing} aria-live="polite">
            {typing ? "typing…" : "Usually replies instantly"}
          </p>
        </div>
        <button
          type="button"
          className="iconbtn"
          aria-label="More"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((o) => !o);
          }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="4" cy="10" r="1.8" fill="currentColor" />
            <circle cx="10" cy="10" r="1.8" fill="currentColor" />
            <circle cx="16" cy="10" r="1.8" fill="currentColor" />
          </svg>
        </button>
        {menuOpen && (
          <ul className="menu" role="menu">
            <li role="none">
              <button type="button" role="menuitem" disabled={!customer} onClick={() => setSheet({ type: "taste" })}>
                Taste profile
              </button>
            </li>
            <li role="none">
              <button type="button" role="menuitem" onClick={() => setSheet({ type: "help" })}>
                Help
              </button>
            </li>
            <li role="none">
              <button type="button" role="menuitem" onClick={startOver}>
                Start over (demo)
              </button>
            </li>
          </ul>
        )}
      </header>

      <div className="log" role="log" aria-live="polite" aria-label="Chat with New World Foods" ref={logRef}>
        {msgs.map((m, i) => {
          const from = m.kind === "you" ? "you" : "agent";
          const prev = msgs[i - 1];
          const switched = !!prev && (prev.kind === "you" ? "you" : "agent") !== from;
          return (
            <article key={m.id} className="row" data-from={from} data-switch={switched}>
              <MessageBody
                m={m}
                busy={busy}
                onRetry={retry}
                onAction={run}
                onChoose={(c) => choose(m.id, c)}
                onOrderUsual={() => m.kind === "usual" && orderUsual(m.id, m)}
                onSomethingElse={() => somethingElse(m.id)}
                onPay={() => pay(m.id)}
                onChange={() => changeOrder(m.id)}
                onRefresh={() => (lastRequest.current ? sendText(lastRequest.current) : sendText("The usual"))}
              />
            </article>
          );
        })}
        {typing && (
          <div className="row" data-from="agent" data-switch="true" aria-label="New World Foods is typing">
            <div className="bubble bubble--agent typing" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            {slow && <p className="still">Still looking…</p>}
          </div>
        )}
      </div>

      {chips.length > 0 && (
        <div className="chips" role="group" aria-label="Quick replies">
          {chips.map((c) => (
            <button key={c.label} type="button" className="chip" onClick={() => run(c)}>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      )}

      <form
        className="inputbar"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="msg" className="sr-only">
          Message
        </label>
        <textarea
          id="msg"
          ref={fieldRef}
          className="field"
          rows={1}
          placeholder="Tell me what you feel like eating"
          value={draft}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(e) => {
            setDraft(e.target.value);
            autosize(e.target);
          }}
          onKeyDown={onKey}
        />
        {draft.trim() ? (
          <button type="submit" className="send" aria-label="Send">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            className="send"
            data-mic="true"
            aria-label="Voice, coming soon"
            onClick={() => {
              setMicTip(true);
              setTimeout(() => setMicTip(false), 1800);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <rect x="7" y="2.5" width="6" height="10" rx="3" fill="currentColor" />
              <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
            {micTip && (
              <span className="tooltip" role="status">
                Voice is coming soon
              </span>
            )}
          </button>
        )}
      </form>

      {sheet?.type === "upi" && <UpiSheet payment={sheet.payment} onCancel={onUpiCancel} onResult={onUpiResult} />}
      {sheet?.type === "taste" && customer && (
        <TasteSheet profile={customer.tasteProfile} onClose={() => setSheet(null)} onSave={saveTaste} />
      )}
      {sheet?.type === "help" && <HelpSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight + 2, 132)}px`;
}

function MessageBody({
  m,
  busy,
  onRetry,
  onAction,
  onChoose,
  onOrderUsual,
  onSomethingElse,
  onPay,
  onChange,
  onRefresh,
}: {
  m: Msg;
  busy: boolean;
  onRetry: () => void;
  onAction: (a: Action, fromMsgId?: string) => void;
  onChoose: (c: OptionCard) => void;
  onOrderUsual: () => void;
  onSomethingElse: () => void;
  onPay: () => void;
  onChange: () => void;
  onRefresh: () => void;
}) {
  switch (m.kind) {
    case "you":
      return (
        <>
          <div className="bubble bubble--you">
            {m.text}
            {m.state === "sending" ? (
              <span className="bubble__time" aria-label="Sending">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <circle cx="6" cy="6" r="5" stroke="currentColor" fill="none" strokeWidth="1.2" />
                  <path d="M6 3v3l2 1.2" stroke="currentColor" fill="none" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </span>
            ) : (
              <Time at={m.at} />
            )}
          </div>
          {m.state === "failed" && (
            <button type="button" className="bubble__failed" onClick={onRetry}>
              <span className="bang" aria-hidden="true">
                !
              </span>
              Not sent. Tap to retry.
            </button>
          )}
        </>
      );
    case "agent":
      return (
        <>
          <div className={`bubble bubble--agent${m.tone === "error" ? " bubble--error" : ""}`} role={m.tone === "error" ? "alert" : undefined}>
            {m.text}
            <Time at={m.at} />
          </div>
          {m.action && (
            <div className="bubble-action">
              <button type="button" className="chip chip--error" onClick={() => onAction(m.action!, m.id)}>
                <span>{m.action.label}</span>
              </button>
            </div>
          )}
        </>
      );
    case "allergy":
      return <p className="allergy">{m.text}</p>;
    case "options":
      return (
        <div className="cards">
          {m.cards.map((c) => {
            const state: CardState =
              m.soldOutId === c.optionId
                ? "soldout"
                : m.chosenId === c.optionId
                  ? "chosen"
                  : m.chosenId
                    ? "dimmed"
                    : "default";
            return (
              <OptionCardView
                key={c.optionId}
                card={c}
                state={state}
                busy={busy}
                budgetPaise={m.budgetPaise}
                onChoose={() => onChoose(c)}
              />
            );
          })}
        </div>
      );
    case "usual":
      return (
        <UsualCardView
          usual={m.usual}
          lastTotalPaise={m.lastTotalPaise}
          busy={busy}
          done={m.done}
          onOrder={onOrderUsual}
          onSomethingElse={onSomethingElse}
        />
      );
    case "confirm":
      return (
        <ConfirmationCardView
          card={m.card}
          state={m.state}
          previousTotalPaise={m.previousTotalPaise}
          comparePaise={m.comparePaise}
          onPay={onPay}
          onChange={onChange}
          onRefresh={onRefresh}
        />
      );
    case "tracking":
      return <TrackingView status={m.status} detail={m.detail} step={m.step} latest={m.latest} at={m.at} />;
  }
}
