"use client";
// The 2030 home. It comes to you first with one good guess; you answer with your voice or a tap;
// every rupee is on the card, and only your tap pays.
// Spec: docs/design/2030-spec.md (v1 rules: prototype-chat-spec.md) · Contract: docs/decisions/0002-*.md
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AgentReply, ChatInput, ConfirmationCard, Customer, OptionCard, Order, OrderStatus, Payment, TasteProfile, Usual } from "@newworld/orders/types";
import { api, api2030, ApiFailure, BROWSER_BACKEND, type LearnedPatch, type LearnedProfile, type Nudge } from "../../lib/api";
import { budgetFrom, etaRange, rupees } from "../../lib/format";
import { ConfirmationCardView, OptionCardView, TrackingView, type CardState, type ConfirmState } from "./parts";
import { HelpSheet, TasteSheet, UpiSheet } from "./sheets";
import { LearnedSheet } from "./learned";
import { ProactiveCard, VoiceControl, type VoiceControlHandle, type VoiceUiState } from "./home";
import { isYes, ordinal, speak, useVoice, type Lang, type VoiceResult } from "./voice";

const DEFAULT_CUSTOMER = "cus_demo";
const POLL_MS = 3000;
const SLOW_MS = 8000;
const GIVE_UP_MS = 20000;
const LOW_CONFIDENCE = 0.5;
const NUDGE_DISMISSED = "nw.nudge.dismissed";
/** Browser-only build: the transcript survives a reload or the phone killing the app. */
const UI_KEY = "nw.ui.v1";

type Action =
  | { label: string; kind: "send"; text: string }
  | { label: string; kind: "retry" }
  | { label: string; kind: "pay"; msgId: string }
  | { label: string; kind: "local"; text: string };

type Msg = { id: string; at: string } & (
  | { kind: "you"; text: string; state: "sending" | "sent" | "failed" }
  | { kind: "agent"; text: string; tone?: "error"; action?: Action }
  | { kind: "allergy"; text: string }
  | { kind: "options"; cards: OptionCard[]; chosenId?: string; soldOutId?: string; budgetPaise?: number; expanded?: boolean }
  | {
      kind: "confirm";
      card: ConfirmationCard;
      state: ConfirmState;
      payment?: Payment;
      previousTotalPaise?: number;
      comparePaise?: number;
      byVoice?: boolean;
      pulse?: number;
    }
  | { kind: "tracking"; orderId: string; group: number; step: number; status: string; detail: string; latest: boolean }
);
type NewMsg = Msg extends infer M ? (M extends Msg ? Omit<M, "id" | "at"> & { id?: string; at?: string } : never) : never;

interface SavedUi {
  customerId: string;
  conversationId?: string;
  msgs: Msg[];
  chips: Action[];
  activeOrders: string[];
  tracked: [string, { group: number; delivered: boolean }][];
}

type SheetState = null | { type: "upi"; msgId: string; payment: Payment } | { type: "taste" } | { type: "help" } | { type: "learned" };

/** What the transcript area shows besides live words. */
type Pending = null | { text: string; why: "low" | "offline"; tries: number };

const nowIso = () => new Date().toISOString();
let seq = 0;
const mid = () => `m${++seq}`;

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
const groupOf = (step: number) => (step <= 1 ? 0 : step <= 3 ? 1 : 2);
function trackingDetail(o: Order, step: number): string {
  if (step >= 4) return `${o.restaurantName} · ${rupees(o.bill.grandTotalPaise)} paid (test)`;
  if (step >= 2 && o.rider) return `${o.rider.name} · ${o.rider.vehicle}`;
  return `${o.restaurantName} · expected in ${etaRange(o.eta)}`;
}
const DIET_LABEL: Record<TasteProfile["diet"], string> = { veg: "Vegetarian", egg: "Veg and egg", non_veg: "Eats everything" };

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chips, setChips] = useState<Action[]>([]);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [draft, setDraft] = useState("");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [usuals, setUsuals] = useState<Usual[]>([]);
  const [activeOrders, setActiveOrders] = useState<string[]>([]);
  const [nudge, setNudge] = useState<Nudge | null | "loading">("loading");
  const [learned, setLearned] = useState<LearnedProfile | null>(null);
  const [said, setSaid] = useState("");
  const [typeMode, setTypeMode] = useState(false);
  const [lang, setLang] = useState<Lang>("auto");
  const [pending, setPending] = useState<Pending>(null);
  const [voiceTurn, setVoiceTurn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [restNames, setRestNames] = useState<Record<string, string>>({});

  const customerId = useRef(DEFAULT_CUSTOMER);
  const conversationId = useRef<string | undefined>(undefined);
  const lastRequest = useRef("");
  const lastFailed = useRef<{ input: ChatInput; userMsgId?: string } | null>(null);
  const compareNext = useRef<number | undefined>(undefined);
  const expectTotal = useRef<number | undefined>(undefined);
  const byVoiceNext = useRef(false);
  const tracked = useRef(new Map<string, { group: number; delivered: boolean }>());
  const msgsRef = useRef<Msg[]>(msgs);
  msgsRef.current = msgs;
  const stageRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const voiceRef = useRef<VoiceControlHandle>(null);
  const started = useRef(false);
  const lowTries = useRef(0);
  const learnedRef = useRef(learned);
  learnedRef.current = learned;

  const onVoiceResultRef = useRef<(r: VoiceResult) => void>(() => {});
  const voice = useVoice({
    lang,
    onResult: (r) => onVoiceResultRef.current(r),
    onLevel: (l) => voiceRef.current?.level(l),
  });
  const voiceOk = voice.support === "supported" || voice.support === "unknown";
  const showBigControl = voiceOk && !typeMode;

  const push = useCallback((...m: NewMsg[]) => {
    setMsgs((prev) => [...prev, ...m.map((x) => ({ id: mid(), at: nowIso(), ...x }) as Msg)]);
  }, []);
  const patch = useCallback(<K extends Msg["kind"]>(id: string, kind: K, f: (m: Extract<Msg, { kind: K }>) => Partial<Extract<Msg, { kind: K }>>) => {
    setMsgs((prev) => prev.map((m) => (m.id === id && m.kind === kind ? { ...m, ...f(m as Extract<Msg, { kind: K }>) } : m)));
  }, []);

  // ---------- Browser-only build: keep the transcript across reloads ----------
  function restoreUi(): boolean {
    try {
      const saved = JSON.parse(localStorage.getItem(UI_KEY) ?? "null") as SavedUi | null;
      if (!saved || saved.customerId !== customerId.current || !saved.msgs?.length) return false;
      // Anything mid-flight when the page died settles back to a tappable state.
      const list = saved.msgs.map((m): Msg => {
        if (m.kind === "you" && m.state === "sending") return { ...m, state: "failed" };
        if (m.kind === "confirm" && m.state === "paying") return { ...m, state: "default" };
        return m;
      });
      seq = Math.max(seq, ...list.map((m) => Number(m.id.slice(1)) || 0));
      seen.current = list.length;
      conversationId.current = saved.conversationId;
      tracked.current = new Map(saved.tracked);
      setMsgs(list);
      setChips(saved.chips ?? []);
      setActiveOrders(saved.activeOrders ?? []);
      // Back where they left off: the newest turn, not the top of the transcript.
      setTimeout(() => stageRef.current?.scrollTo({ top: stageRef.current.scrollHeight }), 50);
      return true;
    } catch {
      return false;
    }
  }
  useEffect(() => {
    if (!BROWSER_BACKEND || !started.current) return;
    const saved: SavedUi = {
      customerId: customerId.current,
      conversationId: conversationId.current,
      msgs,
      chips,
      activeOrders,
      tracked: [...tracked.current.entries()],
    };
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(saved));
    } catch {
      /* storage full: the transcript just won't survive a reload */
    }
  }, [msgs, chips, activeOrders]);

  // ---------- Open: customer + one proactive guess, in parallel ----------
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = new URLSearchParams(window.location.search);
    if (q.get("customer")) customerId.current = q.get("customer")!;
    const restored = BROWSER_BACKEND && restoreUi();
    api.customer(customerId.current).then(
      ({ customer: c, usuals: u }) => {
        setCustomer(c);
        setUsuals(u);
      },
      () => {},
    );
    if (restored || sessionStorage.getItem(NUDGE_DISMISSED) === customerId.current) setNudge(null);
    else
      api2030.nudge(customerId.current, q.get("now") ?? undefined).then(
        (r) => setNudge(r.nudge),
        () => setNudge(null),
      );
    api2030.learned(customerId.current).then((r) => setLearned(r.learned), () => {});
  }, []);

  // Mic denied or no support: typing becomes the home input.
  useEffect(() => {
    if (voice.support === "denied" || voice.support === "unsupported") {
      setTypeMode(true);
      requestAnimationFrame(() => fieldRef.current?.focus());
    }
  }, [voice.support]);

  // ---------- Auto-scroll: bring the first new turn to the top (agent line, then cards) ----------
  const seen = useRef(0);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const first = msgs[seen.current];
    seen.current = msgs.length;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = first ? (el.querySelector(`[data-mid="${first.id}"]`) as HTMLElement | null) : null;
    const end = el.scrollHeight - el.clientHeight;
    let to = end;
    if (target) {
      const rel = target.offsetTop - el.offsetTop - 8;
      // If everything new fits, show it all; otherwise start at the new turn's top.
      if (el.scrollHeight - rel > el.clientHeight) to = rel;
    }
    if (to > el.scrollTop) el.scrollTo({ top: to, behavior: reduce ? "auto" : "smooth" });
  }, [msgs, busy, slow]);

  // ---------- Agent turn ----------
  const renderReply = useCallback(
    (reply: AgentReply, fromText: boolean) => {
      const out: NewMsg[] = [];
      // Steve: if the customer spoke, the agent answers out loud (short line only; payment is still a tap).
      const spokeToUs = byVoiceNext.current;
      // At most one agent line above a card set.
      const hasCards = !!(reply.options?.length || reply.confirmation);
      // The agent's "Left out anything with peanuts." line is shown as the allergy line, not in the bubble.
      const words = reply.filtered && hasCards ? reply.text.replace(reply.filtered, "").trim() : reply.text;
      if (words) out.push({ kind: "agent", text: firstSentence(words, hasCards) });
      if (reply.filtered && hasCards) out.push({ kind: "allergy", text: reply.filtered });
      if (reply.options?.length) {
        out.push({ kind: "options", cards: reply.options, budgetPaise: fromText ? budgetFrom(lastRequest.current) : undefined });
      }
      if (reply.confirmation) {
        const total = reply.confirmation.bill.grandTotalPaise;
        const prev = expectTotal.current;
        out.push({
          kind: "confirm",
          card: reply.confirmation,
          state: "default",
          comparePaise: compareNext.current,
          previousTotalPaise: prev !== undefined && prev !== total ? prev : undefined,
          byVoice: byVoiceNext.current,
        });
        if (spokeToUs || learnedRef.current?.readTotalsAloud) {
          setSpeaking(speak(`${reply.confirmation.restaurant.name}. ${rupees(total)} total, all in. Tap to pay.`, "en-IN", () => setSpeaking(false)));
        }
      } else if (spokeToUs && words) {
        const line = firstSentence(words, hasCards);
        const extra = reply.options?.length ? ` ${reply.options.length === 1 ? "One option" : `${reply.options.length} options`} on screen.` : "";
        setSpeaking(speak(`${line}${extra}`, "en-IN", () => setSpeaking(false)));
      }
      compareNext.current = undefined;
      expectTotal.current = undefined;
      byVoiceNext.current = false;
      push(...out);
      setChips((reply.suggestions ?? []).slice(0, 3).map((t) => ({ label: t, kind: "send", text: t })));
    },
    [customer, push],
  );

  const send = useCallback(
    async (input: ChatInput, echo?: string, retryOf?: string): Promise<ApiFailure | null> => {
      let userMsgId = retryOf;
      if (echo !== undefined && !retryOf) {
        userMsgId = mid();
        push({ id: userMsgId, kind: "you", text: echo, state: "sending" });
      } else if (retryOf) patch(retryOf, "you", () => ({ state: "sending" }));
      if (input.type === "text") lastRequest.current = input.text;
      setChips([]);
      setBusy(true);
      const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
      try {
        if (!navigator.onLine) throw new ApiFailure(0, "network", "Offline");
        const res = await api.chat(customerId.current, conversationId.current, input, GIVE_UP_MS);
        conversationId.current = res.conversationId;
        if (userMsgId) patch(userMsgId, "you", () => ({ state: "sent" }));
        lastFailed.current = null;
        renderReply(res.reply, input.type === "text");
        return null;
      } catch (err) {
        const e = err instanceof ApiFailure ? err : new ApiFailure(0, "network", "Failed");
        byVoiceNext.current = false;
        if (e.code === "network" || e.code === "timeout" || e.status >= 500) {
          if (userMsgId) patch(userMsgId, "you", () => ({ state: "failed" }));
          lastFailed.current = { input, userMsgId };
          push({
            kind: "agent",
            tone: "error",
            text: navigator.onLine ? "I can't reach the kitchen right now." : "No connection. I'll keep this.",
            action: { label: "Retry", kind: "retry" },
          });
        } else {
          if (userMsgId) patch(userMsgId, "you", () => ({ state: "sent" }));
          const again = lastRequest.current;
          if (e.code === "dish_unavailable")
            push({ kind: "agent", tone: "error", text: "That just sold out. I can find the nearest swap.", action: again ? { label: "Find a swap", kind: "send", text: again } : undefined });
          else if (e.code === "quote_expired" || e.code === "not_found")
            push({ kind: "agent", tone: "error", text: "That option has expired, so prices may have changed.", action: again ? { label: "Show fresh options", kind: "send", text: again } : undefined });
          else if (e.code === "allergen_conflict") push({ kind: "agent", tone: "error", text: "That has something your profile says to avoid, so I left it out." });
          else push({ kind: "agent", tone: "error", text: "I didn't catch that. Try saying it another way." });
        }
        return e;
      } finally {
        clearTimeout(slowTimer);
        setBusy(false);
        setSlow(false);
        setVoiceTurn(false);
        voice.clear();
      }
    },
    // voice.clear is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, push, renderReply],
  );

  const sendText = useCallback((text: string) => {
    const t = text.trim();
    if (t) void send({ type: "text", text: t }, t);
  }, [send]);

  const retry = useCallback(() => {
    const f = lastFailed.current;
    if (f) void send(f.input, undefined, f.userMsgId);
  }, [send]);

  // ---------- Proactive card ----------
  const hideNudge = () => {
    sessionStorage.setItem(NUDGE_DISMISSED, customerId.current);
    setNudge(null);
  };

  function acceptNudge(viaVoice: boolean) {
    if (!nudge || nudge === "loading") return;
    const n = nudge;
    hideNudge();
    compareNext.current = n.lastTotalPaise;
    expectTotal.current = n.grandTotalPaise; // "Total changed: ₹412 → ₹432" if it moved since the card
    byVoiceNext.current = viaVoice;
    void send({ type: "reorder_usual", usualId: n.usualId }, "Yes");
  }

  function somethingElse() {
    hideNudge();
    if (showBigControl && voice.support === "supported") voice.start("tap");
    else fieldRef.current?.focus();
  }

  // ---------- Cards ----------
  async function choose(msgId: string, card: OptionCard, viaVoice = false) {
    patch(msgId, "options", () => ({ chosenId: card.optionId }));
    byVoiceNext.current = viaVoice;
    const err = await send({ type: "choose_option", optionId: card.optionId });
    if (err) patch(msgId, "options", () => (err.code === "dish_unavailable" ? { chosenId: undefined, soldOutId: card.optionId } : { chosenId: undefined }));
  }

  /** Customer took one dish off an option card: the agent re-quotes the rest and learns from it. */
  function removeDish(card: OptionCard, dishId: string) {
    const d = card.dishes.find((x) => x.dishId === dishId);
    void send({ type: "remove_dish", optionId: card.optionId, dishId }, d ? `Without ${d.name}` : undefined);
  }

  async function pay(msgId: string) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
    if (!m) return;
    if (Date.parse(m.card.confirmBy) < Date.now()) return patch(msgId, "confirm", () => ({ state: "expired" }));
    if (m.payment?.status === "pending") {
      patch(msgId, "confirm", () => ({ state: "paying" }));
      setSheet({ type: "upi", msgId, payment: m.payment });
      return;
    }
    patch(msgId, "confirm", () => ({ state: "paying" }));
    try {
      const { order, payment } = await api.confirm(m.card.orderId, customerId.current);
      if (order.bill.grandTotalPaise !== m.card.bill.grandTotalPaise) {
        patch(msgId, "confirm", (c) => ({
          state: "default",
          payment,
          pulse: undefined,
          previousTotalPaise: c.card.bill.grandTotalPaise,
          card: { ...c.card, bill: order.bill, lines: order.lines, eta: order.eta },
        }));
        return;
      }
      patch(msgId, "confirm", () => ({ payment }));
      setSheet({ type: "upi", msgId, payment });
    } catch (err) {
      const e = err as ApiFailure;
      if (e.code === "order_not_confirmable" || e.code === "quote_expired") patch(msgId, "confirm", () => ({ state: "expired" }));
      else {
        patch(msgId, "confirm", () => ({ state: "default" }));
        push({ kind: "agent", tone: "error", text: "I couldn't open UPI just now. Nothing was charged.", action: { label: "Try again", kind: "pay", msgId } });
      }
    }
  }

  function changeOrder(msgId: string) {
    const list = msgsRef.current;
    const idx = list.findIndex((x) => x.id === msgId);
    const opts = [...list.slice(0, idx)].reverse().find((x) => x.kind === "options");
    setMsgs((prev) => prev.filter((x) => x.id !== msgId));
    if (opts) patch(opts.id, "options", () => ({ chosenId: undefined }));
    push({ kind: "agent", text: "No problem. Nothing was ordered. Pick another, or say what to change." });
    setChips(["Less spicy", "Veg only", "Something light"].map((t) => ({ label: t, kind: "send", text: t })));
  }

  // ---------- Payment (simulated) ----------
  async function onUpiResult(outcome: "success" | "failure") {
    if (sheet?.type !== "upi") return;
    const { msgId, payment } = sheet;
    const failed = () =>
      push({ kind: "agent", tone: "error", text: "Payment didn't go through. No money was taken.", action: { label: "Try again", kind: "pay", msgId } });
    try {
      const res = await api.simulate(payment.id, customerId.current, outcome);
      setSheet(null);
      if (res.payment.status === "succeeded") {
        patch(msgId, "confirm", () => ({ state: "paid", payment: res.payment }));
        tracked.current.set(res.order.id, { group: -1, delivered: false });
        applyOrder(res.order);
        setActiveOrders((a) => (a.includes(res.order.id) ? a : [...a, res.order.id]));
      } else {
        patch(msgId, "confirm", () => ({ state: "default", payment: undefined, pulse: undefined }));
        failed();
      }
    } catch {
      setSheet(null);
      patch(msgId, "confirm", () => ({ state: "default" }));
      failed();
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
        setMsgs((prev) => prev.map((m) => (m.kind === "tracking" && m.orderId === o.id && m.latest ? { ...m, step, status, detail } : m)));
      }
      if (step === 4) {
        t.delivered = true;
        setActiveOrders((a) => a.filter((x) => x !== o.id));
        push({ kind: "agent", text: "How was it?" });
        setChips(["Good", "Not great"].map((x) => ({ label: x, kind: "local", text: x })));
        api.customer(customerId.current).then((r) => {
          setCustomer(r.customer);
          setUsuals(r.usuals);
        }, () => {});
        api2030.learned(customerId.current).then((r) => setLearned(r.learned), () => {});
      }
    },
    [push],
  );

  useEffect(() => {
    if (!activeOrders.length) return;
    let stopped = false;
    const timer = setInterval(async () => {
      for (const id of activeOrders) {
        try {
          const { order } = await api.order(id, customerId.current);
          if (!stopped) applyOrder(order);
        } catch {
          /* keep polling quietly */
        }
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [activeOrders, applyOrder]);

  // ---------- Words (voice or typed) → what they mean here ----------
  /** Local meaning first: a yes never pays, ordinals pick a card. Otherwise the agent. */
  function handleWords(text: string, viaVoice: boolean) {
    const t = text.trim();
    if (!t) return;
    setPending(null);
    lowTries.current = 0;
    const list = msgsRef.current;
    const lastCard = [...list].reverse().find((m) => m.kind === "options" || m.kind === "confirm");
    const yes = isYes(t);

    // Proactive card on screen.
    if (!list.length && nudge && nudge !== "loading" && yes) return acceptNudge(viaVoice);

    if (lastCard?.kind === "confirm" && lastCard.state === "default" && yes) {
      // Spoken yes on the confirmation card: pulse Pay once. Payment is always a tap.
      push({ kind: "you", text: t, state: "sent" });
      patch(lastCard.id, "confirm", (c) => ({ pulse: (c.pulse ?? 0) + 1 }));
      voice.clear();
      return;
    }
    if (lastCard?.kind === "options" && !lastCard.chosenId) {
      const open = lastCard.cards.filter((c) => c.optionId !== lastCard.soldOutId);
      const n = ordinal(t);
      const byName = open.find((c) => mentions(t, c));
      const pick = n ? open[n - 1] : byName ?? (yes && open.length === 1 ? open[0] : undefined);
      if (pick) {
        push({ kind: "you", text: t, state: "sent" });
        voice.clear();
        return void choose(lastCard.id, pick, viaVoice);
      }
      if (yes) {
        push({ kind: "you", text: t, state: "sent" }, { kind: "agent", text: "Which one, 1 or 2?" });
        voice.clear();
        return;
      }
    }
    if (viaVoice) setVoiceTurn(true);
    byVoiceNext.current = viaVoice;
    sendText(t);
  }

  onVoiceResultRef.current = (r: VoiceResult) => {
    if (r.offline && !r.text) {
      push({ kind: "agent", tone: "error", text: "Voice needs a connection. You can type instead." });
      return typeInstead();
    }
    if (r.offline) return setPending({ text: r.text, why: "offline", tries: 0 });
    if (r.confidence !== undefined && r.confidence < LOW_CONFIDENCE) {
      lowTries.current += 1;
      return setPending({ text: r.text, why: "low", tries: lowTries.current });
    }
    handleWords(r.text, true);
  };

  // ---------- Chips and actions ----------
  function run(a: Action, fromMsgId?: string) {
    if (fromMsgId) patch(fromMsgId, "agent", () => ({ action: undefined }));
    switch (a.kind) {
      case "send":
        return sendText(a.text);
      case "retry":
        return retry();
      case "pay":
        return void pay(a.msgId);
      case "local":
        setChips([]);
        push(
          { kind: "you", text: a.text, state: "sent" },
          { kind: "agent", text: a.text === "Good" ? "Glad you liked it. It's one tap next time." : "Sorry about that. Thanks for telling me." },
        );
    }
  }

  // ---------- Learned panel ----------
  function openLearned() {
    setSaid("");
    setSheet({ type: "learned" });
    api2030.learned(customerId.current).then((r) => setLearned(r.learned), () => {});
  }
  async function patchLearned(p: LearnedPatch) {
    const r = await api2030.updateLearned(customerId.current, p);
    setLearned(r.learned);
    setSaid(r.said ?? "Got it.");
  }
  async function forget() {
    const r = await api2030.forget(customerId.current);
    setLearned(r.learned);
    setSaid(r.said ?? "Done.");
  }
  async function saveTaste(p: Pick<TasteProfile, "diet" | "allergens">) {
    const { customer: c } = await api.updateTaste(customerId.current, p);
    setCustomer(c);
    const r = await api2030.learned(customerId.current);
    setLearned(r.learned);
    setSaid("Saved. Allergies are always filtered.");
    setSheet({ type: "learned" });
  }
  async function startOver() {
    sessionStorage.removeItem(NUDGE_DISMISSED);
    if (BROWSER_BACKEND) localStorage.removeItem(UI_KEY);
    await api.reset().catch(() => {});
    window.location.reload();
  }

  // ---------- Earlier orders ----------
  function toggleEarlier() {
    const open = !earlier;
    setEarlier(open);
    if (!open || !customer) return;
    const known: Record<string, string> = { ...restNames };
    for (const u of usuals) known[u.restaurantId] = u.restaurantName;
    const missing = [...new Set(customer.orderHistory.map((h) => h.restaurantId))].filter((id) => !known[id]);
    setRestNames(known);
    for (const id of missing)
      api
        .restaurant(id)
        .then((j) => setRestNames((n) => ({ ...n, [id]: j.restaurant.name })))
        .catch(() => {});
  }

  // ---------- Typing ----------
  function submit() {
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    requestAnimationFrame(() => autosize(fieldRef.current));
    handleWords(t, false);
  }
  function onKey(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }
  function typeInstead(prefill?: string) {
    voice.cancel();
    setTypeMode(true);
    if (prefill !== undefined) setDraft(prefill);
    setPending(null);
    requestAnimationFrame(() => {
      fieldRef.current?.focus();
      autosize(fieldRef.current);
    });
  }
  function backToVoice(startNow: boolean) {
    if (!voiceOk) return;
    setTypeMode(false);
    if (startNow) voice.start("tap");
  }

  // ---------- Render ----------
  const voiceState: VoiceUiState = voice.listening ? "listening" : busy && voiceTurn ? "thinking" : speaking ? "speaking" : "idle";
  const heard = voice.final || voice.interim || pending?.text || "";
  const home = msgs.length === 0;

  return (
    <div className="app app--2030">
      <header className="bar">
        <h1 className="bar__name">
          New World Foods <small>(placeholder)</small>
        </h1>
        <button type="button" className="you" onClick={openLearned} aria-label="What I've learned about you" aria-haspopup="dialog">
          You
        </button>
      </header>

      <div className="stage" ref={stageRef} role="log" aria-live="polite" aria-label="Your order with New World Foods">
        {customer && customer.orderHistory.length > 0 && (
          <div className="earlier">
            <button type="button" className="earlier__handle" aria-expanded={earlier} onClick={toggleEarlier}>
              <i aria-hidden="true" />
              Earlier
            </button>
            {earlier && (
              <ul className="earlier__list">
                {customer.orderHistory.slice(0, 8).map((h) => (
                  <li key={h.orderId}>
                    <span>{restNames[h.restaurantId] ?? "…"}</span>
                    <span className="caption num">
                      {new Date(h.placedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {rupees(h.grandTotalPaise)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {home && (
          <div className="home">
            {nudge === "loading" ? null : nudge ? (
              <ProactiveCard nudge={nudge} busy={busy} onYes={() => acceptNudge(false)} onSomethingElse={somethingElse} />
            ) : (
              <p className="home__ask">What do you feel like?</p>
            )}
          </div>
        )}

        {msgs.map((m, i) => (
          <div key={m.id} className="turn" data-mid={m.id}>
          <MessageBody
            m={m}
            collapsed={m.kind === "options" && !m.expanded && msgs.slice(i + 1).some((x) => x.kind === "options" || x.kind === "confirm")}
            busy={busy}
            onRetry={retry}
            onAction={run}
            onExpand={() => patch(m.id, "options", () => ({ expanded: true }))}
            onChoose={(c) => choose(m.id, c)}
            onRemove={removeDish}
            onPay={() => pay(m.id)}
            onChange={() => changeOrder(m.id)}
            onRefresh={() => sendText(lastRequest.current || "The usual")}
          />
          </div>
        ))}
        {busy && !voiceTurn && (
          <div className="thinking" aria-label="Working on it">
            <span />
            <span />
            <span />
            {slow && <p className="still">Still looking…</p>}
          </div>
        )}
        {busy && voiceTurn && slow && <p className="still">Still looking…</p>}
      </div>

      {chips.length > 0 && !voice.listening && (
        <div className="chips" role="group" aria-label="Quick replies">
          {chips.map((c) => (
            <button key={c.label} type="button" className="chip" onClick={() => run(c)}>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      )}

      {showBigControl ? (
        <div className="dock">
          {heard ? (
            <button type="button" className="transcript" onClick={() => typeInstead(heard)} aria-label={`Heard: ${heard}. Tap to fix it.`}>
              <span className="transcript__final">{voice.final || pending?.text}</span>{" "}
              <span className="transcript__interim">{voice.interim}</span>
            </button>
          ) : (
            <p className="dock__hint" aria-hidden={voiceState !== "idle"} data-quiet={home && !!nudge && nudge !== "loading" && voiceState === "idle"}>
              {voiceState === "listening" ? "Listening…" : voiceState === "thinking" ? "" : "Tap or hold to talk"}
            </p>
          )}
          {pending && (
            <div className="pending" role="status">
              <p className="caption">
                {pending.why === "offline"
                  ? "No connection. I'll keep this."
                  : pending.tries >= 2
                    ? "It's loud there. Hold the button close, or type."
                    : "I'm not sure I heard that right."}
              </p>
              <div className="pending__actions">
                <button type="button" className="chip" onClick={() => (pending.why === "offline" && !navigator.onLine ? undefined : handleWords(pending.text, true))}>
                  <span>{pending.why === "offline" ? "Retry" : "Send"}</span>
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setPending(null);
                    voice.clear();
                    voice.start("tap");
                  }}
                >
                  <span>Try again</span>
                </button>
              </div>
            </div>
          )}
          <VoiceControl
            ref={voiceRef}
            state={voiceState}
            lang={lang}
            onLang={() => setLang((l) => (l === "auto" ? "en" : l === "en" ? "hi" : "auto"))}
            onStart={(mode) => {
              setPending(null);
              if (speaking) window.speechSynthesis?.cancel();
              voice.start(mode);
            }}
            onStop={voice.stop}
            onHold={() => voice.setMode("hold")}
            onTypeInstead={() => typeInstead()}
          />
        </div>
      ) : (
        <form
          className="inputbar"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {voice.support === "denied" && (
            <p className="inputbar__note" role="status">
              Mic is off. Type, or allow it in browser settings.
            </p>
          )}
          {voice.support === "unsupported" && (
            <p className="inputbar__note" role="status">
              {typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) && (navigator as unknown as { standalone?: boolean }).standalone === true
                ? "Voice doesn't work in iPhone home-screen apps yet. Open the link in Safari to talk, or type here."
                : "Voice isn't available in this browser, so type here."}
            </p>
          )}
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
            onBlur={(e) => {
              // Empty field + keyboard closed brings the big control back (not when tapping inside the bar).
              const next = e.relatedTarget as HTMLElement | null;
              if (!draft.trim() && voiceOk && !next?.closest(".inputbar")) setTypeMode(false);
            }}
          />
          {draft.trim() ? (
            <button type="submit" className="send" aria-label="Send">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : voiceOk ? (
            <button type="button" className="send" data-mic="true" aria-label="Talk instead" onClick={() => backToVoice(true)}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <rect x="7" y="2.5" width="6" height="10" rx="3" fill="currentColor" />
                <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
        </form>
      )}

      {sheet?.type === "upi" && <UpiSheet payment={sheet.payment} onCancel={onUpiCancel} onResult={onUpiResult} />}
      {sheet?.type === "learned" && (
        <LearnedSheet
          learned={learned}
          said={said}
          dietLabel={customer ? DIET_LABEL[customer.tasteProfile.diet] : ""}
          onPatch={patchLearned}
          onForget={forget}
          onEditAllergies={() => setSheet({ type: "taste" })}
          onHelp={() => setSheet({ type: "help" })}
          onStartOver={startOver}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === "taste" && customer && <TasteSheet profile={customer.tasteProfile} onClose={() => setSheet({ type: "learned" })} onSave={saveTaste} />}
      {sheet?.type === "help" && <HelpSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

/** "Andhra one", "the Meghana's one": a restaurant or dish word, 4+ letters, in a short utterance. */
function mentions(t: string, c: OptionCard): boolean {
  const said = t.toLowerCase();
  if (said.split(/\s+/).length > 6) return false;
  const words = [c.restaurant.name, c.restaurant.area, c.headline, ...c.dishes.map((d) => d.name)]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z\u0900-\u097f]+/)
    .filter((w) => w.length >= 4 && !["with", "your", "usual", "from", "for", "two", "kitchen", "house", "room"].includes(w));
  return words.some((w) => new RegExp(`\\b${w}`).test(said));
}

/** Fewer words: above cards, keep the agent's first sentence only (totals live on the card). */
function firstSentence(text: string, hasCards: boolean): string {
  if (!hasCards) return text;
  const m = text.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
}

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight + 2, 132)}px`;
}

function MessageBody({
  m,
  collapsed,
  busy,
  onRetry,
  onAction,
  onExpand,
  onChoose,
  onRemove,
  onPay,
  onChange,
  onRefresh,
}: {
  m: Msg;
  collapsed: boolean;
  busy: boolean;
  onRetry: () => void;
  onAction: (a: Action, fromMsgId?: string) => void;
  onExpand: () => void;
  onChoose: (c: OptionCard) => void;
  onRemove: (c: OptionCard, dishId: string) => void;
  onPay: () => void;
  onChange: () => void;
  onRefresh: () => void;
}) {
  switch (m.kind) {
    case "you":
      return (
        <div className="said said--you">
          <p>
            {m.text}
            {m.state === "sending" && <span className="sr-only"> (sending)</span>}
          </p>
          {m.state === "failed" && (
            <button type="button" className="bubble__failed" onClick={onRetry}>
              <span className="bang" aria-hidden="true">
                !
              </span>
              Not sent. Tap to retry.
            </button>
          )}
        </div>
      );
    case "agent":
      return (
        <div className={`said said--agent${m.tone === "error" ? " said--error" : ""}`} role={m.tone === "error" ? "alert" : undefined}>
          <p>{m.text}</p>
          {m.action && (
            <button type="button" className="chip chip--error" onClick={() => onAction(m.action!, m.id)}>
              <span>{m.action.label}</span>
            </button>
          )}
        </div>
      );
    case "allergy":
      return <p className="allergy">{m.text}</p>;
    case "options": {
      if (collapsed) {
        const chosen = m.cards.find((c) => c.optionId === m.chosenId);
        return (
          <button type="button" className="collapsed" onClick={onExpand} aria-label="Show these options again">
            Options: {m.cards.map((c) => c.restaurant.name).join(", ")}
            {chosen && <span className="caption"> · chose {chosen.restaurant.name}</span>}
          </button>
        );
      }
      const two = m.cards.length > 1;
      return (
        <div className="cards">
          {m.cards.map((c, i) => {
            const state: CardState =
              m.soldOutId === c.optionId ? "soldout" : m.chosenId === c.optionId ? "chosen" : m.chosenId ? "dimmed" : "default";
            return (
              <OptionCardView
                key={c.optionId}
                card={c}
                state={state}
                busy={busy}
                budgetPaise={m.budgetPaise}
                choice={two ? i + 1 : undefined}
                index={i}
                onChoose={() => onChoose(c)}
                onRemove={(dishId) => onRemove(c, dishId)}
              />
            );
          })}
        </div>
      );
    }
    case "confirm":
      return (
        <ConfirmationCardView
          card={m.card}
          state={m.state}
          previousTotalPaise={m.previousTotalPaise}
          comparePaise={m.comparePaise}
          byVoice={m.byVoice}
          pulse={m.pulse}
          onPay={onPay}
          onChange={onChange}
          onRefresh={onRefresh}
        />
      );
    case "tracking":
      return <TrackingView status={m.status} detail={m.detail} step={m.step} latest={m.latest} at={m.at} />;
  }
}

