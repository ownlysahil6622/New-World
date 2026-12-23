"use client";
// The 2030 home. It comes to you first with one good guess; you answer with your voice or a tap;
// every rupee is on the card, and only your tap pays.
// Spec: docs/design/2030-spec.md (v1 rules: prototype-chat-spec.md) · Contract: docs/decisions/0002-*.md
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AgentReply, CartLine, ChatInput, ConfirmationCard, Customer, OptionCard, Order, Payment, Usual } from "@newworld/orders/types";
import { api, api2030, ApiFailure, BROWSER_BACKEND, profileApi, shopApi, type DemoCustomer, type LearnedPatch, type LearnedProfile, type Nudge, type PastOrder, type ProfileInput } from "../../lib/api";
import { demoSpeed, loadMe, saveMe, setDemoSpeed, type DemoSpeed, type Me } from "../../lib/me";
import { firstRunSeen, markFirstRunSeen, orderTimes, track, trackOpen, type ReplyKind } from "../../lib/track";
import { budgetFrom, etaRange, rupees } from "../../lib/format";
import { ConfirmationCardView, OptionCardView, TrackingView, type CardQuote, type CardState, type ConfirmState } from "./parts";
import { CartBar, Explore, cartCount, loadCatalogue, type Cart, type ExploreView } from "./explore";
import { Tracker, stepOf } from "./tracker";
import { ReportIssue } from "./report";
import { DishSheet, type DishInfo } from "./dish";
import { creditsByOrder, support, type IssueKind, type ReportResult } from "./support";
import { FeedbackRow, FirstRunNote, type Rating } from "./feedback";
import { HelpSheet, UpiSheet } from "./sheets";
import { LearnedSheet } from "./learned";
import { ProactiveCard, VoiceControl, type VoiceControlHandle, type VoiceUiState } from "./home";
import { isYes, ordinal, speak, useVoice, type Lang, type VoiceResult } from "./voice";
import { DIET_WORDS, FirstRunSetup, ProfileSheet, dietChoiceOf } from "./setup";
import { Starters, StartersSkeleton, type Starter } from "./starters";

const POLL_MS = 3000;
/** While the live tracker is open, the map follows the order closely (demo speed is fast). */
const POLL_LIVE_MS = 1000;
const SLOW_MS = 8000;
const GIVE_UP_MS = 20000;
const LOW_CONFIDENCE = 0.5;
const NUDGE_DISMISSED = "nw.nudge.dismissed";
/** Browser-only build: the transcript survives a reload or the phone killing the app. */
const UI_KEY = "nw.ui.v1";
/** The Explore cart survives a reload (both builds). */
const CART_KEY = "nw.cart.v1";

type Action =
  | { label: string; kind: "send"; text: string }
  | { label: string; kind: "retry" }
  | { label: string; kind: "pay"; msgId: string }
  | { label: string; kind: "local"; text: string }
  | { label: string; kind: "explore" };

/** Where a confirmation card came from, for "Change" and for time-to-order in the usage log. */
type Source = "chat" | "nudge" | "explore" | "reorder" | "card_edit";

type Msg = { id: string; at: string } & (
  | { kind: "you"; text: string; state: "sending" | "sent" | "failed" }
  | { kind: "agent"; text: string; tone?: "error"; action?: Action; rid?: string; request?: string; fb?: Rating }
  | { kind: "allergy"; text: string }
  | {
      kind: "options";
      cards: OptionCard[];
      chosenId?: string;
      soldOutId?: string;
      budgetPaise?: number;
      expanded?: boolean;
      /** Quantities changed on a card: optionId -> dishId -> qty. */
      qtys?: Record<string, Record<string, number>>;
      quotes?: Record<string, CardQuote>;
    }
  | {
      kind: "confirm";
      card: ConfirmationCard;
      state: ConfirmState;
      payment?: Payment;
      previousTotalPaise?: number;
      comparePaise?: number;
      byVoice?: boolean;
      pulse?: number;
      source?: Source;
      /** Re-opened after a newer card collapsed it. */
      expanded?: boolean;
      /** Re-pricing a re-opened bill: Pay waits for the fresh total. */
      requoting?: boolean;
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

type SheetState = null | { type: "upi"; msgId: string; payment: Payment } | { type: "help" } | { type: "learned" } | { type: "profile" };

/** What the transcript area shows besides live words. */
type Pending = null | { text: string; why: "low" | "offline"; tries: number };

const nowIso = () => new Date().toISOString();
let seq = 0;
const mid = () => `m${++seq}`;

const groupOf = (step: number) => (step <= 1 ? 0 : step <= 3 ? 1 : 2);
function trackingDetail(o: Order, step: number): string {
  if (step >= 4) return `${o.restaurantName} · ${rupees(o.bill.grandTotalPaise)} paid (test)`;
  const fast = demoSpeed() === "fast" ? " · demo speed: fast" : "";
  if (step >= 2 && o.rider) return `${o.rider.name} · ${o.rider.vehicle}${fast}`;
  return `${o.restaurantName} · expected in ${etaRange(o.eta)}${fast}`;
}
/** The profile as the setup screens show it (for "Edit" under You, and to rebuild a lost profile). */
function inputOf(c: Customer): ProfileInput {
  const tp = c.tasteProfile;
  return {
    name: c.name === "You" ? "" : c.name.replace(/\s*\(demo\)\s*$/i, ""),
    area: c.address.area,
    diet: dietChoiceOf(tp),
    allergens: tp.allergens,
    spiceLevel: tp.spiceLevel <= 1 ? 1 : tp.spiceLevel >= 3 ? 3 : 2,
    budgetRupees: tp.usualBudgetPerPersonPaise ? Math.round(tp.usualBudgetPerPersonPaise / 100) : null,
  };
}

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
  /** The language pill stays off home until the first time listening starts (review r3 fix 2). */
  const [langShown, setLangShown] = useState(false);
  /** Proactive guess still loading after 1.5s: ask the open question instead of a skeleton. */
  const [nudgeSlow, setNudgeSlow] = useState(false);
  const [explore, setExplore] = useState<ExploreView | null>(null);
  const [cart, setCartState] = useState<Cart | null>(null);
  const [shopBusy, setShopBusy] = useState(false);
  const [shopError, setShopError] = useState("");
  const [firstRun, setFirstRun] = useState(false);
  /** Who this phone is ordering as; null until known. "setup" shows the first-run screens. */
  const [me, setMe] = useState<Me | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [speed, setSpeed] = useState<DemoSpeed>("fast");
  // Round 4: live tracking, one-tap fixes, wallet, dish details, order again.
  const [orders, setOrders] = useState<Record<string, Order>>({});
  const [trackerId, setTrackerId] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<"off" | "on" | "blocked" | "unsupported">("off");
  const [arrived, setArrived] = useState<{ orderId: string; name: string } | null>(null);
  const [wallet, setWallet] = useState<{ balancePaise: number; credits: Record<string, number> }>({ balancePaise: 0, credits: {} });
  /** undefined while loading (home waits for it, so the Order again row never jumps in under a finger). */
  const [lastOrder, setLastOrder] = useState<PastOrder | null | undefined>(undefined);
  const [dish, setDish] = useState<null | { msgId: string; card: OptionCard; dishId: string; info: DishInfo | null }>(null);

  const customerId = useRef("");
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
  // Usage log (lib/track.ts): when the request went out, what it was, where a card came from.
  const sentAt = useRef(0);
  const requestLabel = useRef("");
  const sourceNext = useRef<Source>("chat");
  const quoteSeq = useRef(new Map<string, number>());
  /** Typed a message: bring the big voice control back once the reply has arrived (fix 10). */
  const restoreVoice = useRef(false);
  const alertOn = useRef(false);

  const setCart = useCallback((c: Cart | null) => {
    setCartState(c);
    try {
      if (c) localStorage.setItem(CART_KEY, JSON.stringify(c));
      else localStorage.removeItem(CART_KEY);
    } catch {
      /* private mode: the cart lives in memory only */
    }
  }, []);

  const onVoiceResultRef = useRef<(r: VoiceResult) => void>(() => {});
  const voice = useVoice({
    lang,
    onResult: (r) => onVoiceResultRef.current(r),
    onLevel: (l) => voiceRef.current?.level(l),
  });
  const voiceOk = voice.support === "supported" || voice.support === "unknown";
  const showBigControl = voiceOk && !typeMode;

  const push = useCallback((...m: NewMsg[]) => {
    // Ids made outside the updater: React may run an updater twice in development.
    const items = m.map((x) => ({ id: mid(), at: nowIso(), ...x }) as Msg);
    setMsgs((prev) => [...prev, ...items]);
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

  // ---------- Open: who is this? Then their profile + one proactive guess, in parallel ----------
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = new URLSearchParams(window.location.search);
    trackOpen(BROWSER_BACKEND ? "browser" : "server");
    setSpeed(demoSpeed());
    // ?customer=cus_demo2 (demos, tests): that customer, for this visit only.
    const forced = q.get("customer");
    if (forced) return void boot(forced);
    const saved = loadMe();
    setMe(saved);
    if (saved) return void boot(saved.customerId);
    setNeedsSetup(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Load one customer's home. A profile a restarted dev server forgot is rebuilt from the answers. */
  function boot(id: string) {
    customerId.current = id;
    const q = new URLSearchParams(window.location.search);
    setFirstRun(!firstRunSeen());
    try {
      const c = JSON.parse(localStorage.getItem(CART_KEY) ?? "null") as Cart | null;
      if (c?.items?.length) setCartState(c);
    } catch {
      /* no saved cart */
    }
    const restored = BROWSER_BACKEND && restoreUi();
    api.customer(id).then(
      ({ customer: c, usuals: u }) => {
        setCustomer(c);
        setUsuals(u);
      },
      async (e: unknown) => {
        const saved = loadMe();
        if (!(e instanceof ApiFailure && e.code === "not_found")) return;
        if (!(saved?.kind === "own" && saved.customerId === id)) {
          // A demo (or ?customer=) this phone's saved state doesn't know: ask again, don't hang.
          if (saved?.customerId === id) saveMe(null);
          clearLocal();
          setNeedsSetup(true);
          return;
        }
        try {
          const { customer: c } = await profileApi.create(saved.input);
          saveMe({ ...saved, customerId: c.id });
          window.location.reload();
        } catch {
          setNeedsSetup(true);
        }
      },
    );
    if (restored || sessionStorage.getItem(NUDGE_DISMISSED) === id) setNudge(null);
    else
      api2030.nudge(id, q.get("now") ?? undefined).then(
        (r) => setNudge(r.nudge),
        () => setNudge(null),
      );
    api2030.learned(id).then((r) => setLearned(r.learned), () => {});
    loadWallet();
    shopApi.orders(id).then((r) => setLastOrder(r.orders.find((o) => o.canReorder) ?? null), () => setLastOrder(null));
  }

  function loadWallet() {
    support.wallet(customerId.current).then(
      (w) => setWallet({ balancePaise: w.balancePaise, credits: creditsByOrder(w) }),
      () => {},
    );
  }

  /** "Something wrong?" -> credit at once (rules in the service). */
  async function reportIssue(orderId: string, kind: IssueKind, note?: string): Promise<ReportResult> {
    const r = await support.report(customerId.current, orderId, kind, note);
    setWallet((w) => ({ balancePaise: r.walletPaise, credits: { ...w.credits, [orderId]: r.creditPaise } }));
    setOrders((all) => (all[orderId] ? { ...all, [orderId]: { ...all[orderId]!, issue: { kind, creditPaise: r.creditPaise, at: nowIso(), note } } } : all));
    return r;
  }

  /** Home "Order again": a fresh bill, never a payment. */
  function orderAgain(o: PastOrder) {
    track({ type: "tap", name: "order_again", detail: o.restaurantName });
    void checkoutLines(o.restaurantId, o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), "reorder", {
      echo: `Order again from ${o.restaurantName}`,
      comparePaise: o.grandTotalPaise,
    });
  }

  /** Tap a dish on an option card: its details (from the catalogue, which has price and serves). */
  function openDish(msgId: string, card: OptionCard, dishId: string) {
    track({ type: "tap", name: "dish_details", detail: card.dishes.find((d) => d.dishId === dishId)?.name ?? dishId });
    setDish({ msgId, card, dishId, info: null });
    const d0 = card.dishes.find((d) => d.dishId === dishId);
    const fallback: DishInfo | null = d0 ? { id: d0.dishId, name: d0.name, description: d0.description, diet: d0.diet, spiceLevel: d0.spiceLevel, allergens: d0.allergens, photo: d0.photo } : null;
    loadCatalogue(customerId.current).then(
      (cat) => {
        const d = cat.restaurants.find((r) => r.id === card.restaurant.id)?.dishes.find((x) => x.id === dishId);
        setDish((cur) => (cur && cur.dishId === dishId ? { ...cur, info: d ?? fallback } : cur));
      },
      () => setDish((cur) => (cur && cur.dishId === dishId ? { ...cur, info: fallback } : cur)),
    );
  }

  /** "Alert me when it's here": permission is asked from this tap only, never on load. */
  async function askAlert() {
    track({ type: "tap", name: "alert_me" });
    alertOn.current = true;
    if (typeof Notification === "undefined") return setAlertState("unsupported");
    try {
      const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      setAlertState(p === "granted" ? "on" : "blocked");
    } catch {
      setAlertState("blocked");
    }
  }

  /** Food at the door: banner, a buzz, and a system alert only if the customer asked for one. */
  function onArrived(o: Order) {
    setArrived({ orderId: o.id, name: o.restaurantName });
    try {
      navigator.vibrate?.([200, 100, 200, 100, 400]);
    } catch {
      /* no vibration */
    }
    if (!alertOn.current || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const title = "Your food is at the door";
    const body = `${o.restaurantName} · enjoy your meal`;
    const fallback = () => {
      try {
        new Notification(title, { body, tag: o.id });
      } catch {
        /* some phones only allow notifications from a service worker */
      }
    };
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.getRegistration().then((reg) => (reg ? reg.showNotification(title, { body, tag: o.id }) : fallback()), fallback);
    else fallback();
  }

  // ---------- Setup, profile and switching customer ----------
  async function finishSetup(input: ProfileInput) {
    const { customer: c } = await profileApi.create(input);
    const next: Me = { kind: "own", customerId: c.id, input };
    saveMe(next);
    setMe(next);
    track({ type: "tap", name: "setup_done", detail: `${input.diet} · ${input.allergens?.length ?? 0} allergies` });
    clearLocal();
    setNeedsSetup(false);
    setCustomer(c);
    boot(c.id);
  }
  /** Per-customer things on this phone: the transcript, the cart, a dismissed nudge. */
  function clearLocal() {
    try {
      localStorage.removeItem(UI_KEY);
      localStorage.removeItem(CART_KEY);
      sessionStorage.removeItem(NUDGE_DISMISSED);
    } catch {
      /* ignore */
    }
    setCartState(null);
  }
  function switchToDemo(d: DemoCustomer) {
    track({ type: "tap", name: "use_demo", detail: d.name });
    saveMe({ kind: "demo", customerId: d.id });
    clearLocal();
    window.location.replace(window.location.pathname);
  }
  async function saveProfile(input: ProfileInput) {
    const { customer: c } = await profileApi.update(customerId.current, input);
    setCustomer(c);
    if (me?.kind === "own") {
      const next: Me = { ...me, input };
      saveMe(next);
      setMe(next);
    }
    track({ type: "tap", name: "profile_saved", detail: input.diet });
    const r = await api2030.learned(customerId.current);
    setLearned(r.learned);
    api.customer(customerId.current).then((x) => setUsuals(x.usuals), () => {});
    setSaid("Saved. Your diet and allergies are always applied.");
    setSheet({ type: "learned" });
  }
  function changeSpeed(v: DemoSpeed) {
    setDemoSpeed(v);
    setSpeed(v);
    track({ type: "tap", name: "demo_speed", detail: v });
  }
  function pickStarter(st: Starter) {
    track({ type: "tap", name: "starter", detail: st.label });
    hideNudge();
    track({ type: "request", text: st.text, via: "chip" });
    sendText(st.text);
  }

  // Proactive guess slow (>1.5s): swap the skeleton for the open question.
  useEffect(() => {
    if (nudge !== "loading" || needsSetup) return;
    const t = setTimeout(() => setNudgeSlow(true), 1500);
    return () => clearTimeout(t);
  }, [nudge, needsSetup]);

  // First-run note: gone after the first tap anywhere (after that tap lands, so nothing moves under it).
  useEffect(() => {
    if (!firstRun || needsSetup) return;
    const done = () => {
      markFirstRunSeen();
      setFirstRun(false);
    };
    document.addEventListener("click", done, { once: true });
    return () => document.removeEventListener("click", done);
  }, [firstRun, needsSetup]);

  // Mic denied or no support: typing becomes the home input.
  useEffect(() => {
    if (voice.support === "denied" || voice.support === "unsupported") {
      track({ type: "voice", phase: "error", detail: voice.support });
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
      const said = reply.filtered && hasCards ? reply.text.replace(reply.filtered, "").trim() : reply.text;
      // Review r4: "You're set to veg, so I can't add chicken; ..." is its own note line, so the honest
      // summary ("One fits: under ₹400.") stays the line above the cards instead of being pushed out.
      const dietNote = hasCards ? said.match(/^You're set to [^.]+\.\s*/)?.[0] : undefined;
      const words = dietNote && said.slice(dietNote.length).trim() ? said.slice(dietNote.length).trim() : said;
      const kind: ReplyKind = reply.confirmation
        ? "confirmation"
        : reply.options?.length
          ? "options"
          : /\?\s*$/.test(reply.text.trim())
            ? "question"
            : /\b(couldn'?t find|could not find|nothing|no (?:dish|match|option)|not (?:on|near)|don'?t have|didn'?t (?:catch|get)|not sure)/i.test(reply.text)
              ? "nothing_found"
              : "text";
      const rid = `r${Date.now().toString(36)}${seq}`;
      track({
        type: "reply",
        kind,
        options: reply.options?.length ?? 0,
        text: reply.text,
        request: requestLabel.current,
        ms: sentAt.current ? Date.now() - sentAt.current : 0,
        replyId: rid,
      });
      if (words) out.push({ kind: "agent", text: firstSentence(words, hasCards), rid, request: requestLabel.current });
      if (dietNote && words !== said) out.push({ kind: "allergy", text: dietNote.trim() });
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
          source: sourceNext.current,
        });
        track({ type: "order", phase: "bill_opened", source: sourceNext.current, totalPaise: total, ...orderTimes() });
        if (spokeToUs || learnedRef.current?.readTotalsAloud) {
          const say = total === 0 ? "Your credit covers it. Tap to place the order." : `${rupees(total)} total, all in. Tap to pay.`;
          setSpeaking(speak(`${reply.confirmation.restaurant.name}. ${say}`, "en-IN", () => setSpeaking(false)));
        }
      } else if (spokeToUs && words) {
        const line = `${dietNote && words !== said ? dietNote : ""}${firstSentence(words, hasCards)}`;
        const extra = reply.options?.length ? ` ${reply.options.length === 1 ? "One option" : `${reply.options.length} options`} on screen.` : "";
        setSpeaking(speak(`${line}${extra}`, "en-IN", () => setSpeaking(false)));
      }
      compareNext.current = undefined;
      expectTotal.current = undefined;
      byVoiceNext.current = false;
      sourceNext.current = "chat";
      push(...out);
      const next: Action[] = (reply.suggestions ?? []).slice(0, 3).map((t) => ({ label: t, kind: "send", text: t }));
      // Nothing to pick from: offer the menus instead of a dead end.
      if (!hasCards) next.push({ label: "Browse menus", kind: "explore" });
      setChips(next);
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
      requestLabel.current =
        input.type === "text"
          ? input.text
          : input.type === "choose_option"
            ? "(tapped This one)"
            : input.type === "reorder_usual"
              ? "(Yes on the usual)"
              : "(removed a dish from a card)";
      sentAt.current = Date.now();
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
        sourceNext.current = "chat";
        track({ type: "reply", kind: "error", options: 0, text: `${e.code}: ${e.message}`, request: requestLabel.current, ms: Date.now() - sentAt.current, replyId: "" });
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
        if (restoreVoice.current) {
          restoreVoice.current = false;
          setTypeMode(false);
        }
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
    track({ type: "tap", name: "nudge_yes", detail: n.question });
    sourceNext.current = "nudge";
    compareNext.current = n.lastTotalPaise;
    expectTotal.current = n.grandTotalPaise; // "Total changed: ₹412 → ₹432" if it moved since the card
    byVoiceNext.current = viaVoice;
    void send({ type: "reorder_usual", usualId: n.usualId }, "Yes");
  }

  function somethingElse() {
    hideNudge();
    track({ type: "tap", name: "nudge_something_else" });
    if (showBigControl && voice.support === "supported") voice.start("tap");
    else fieldRef.current?.focus();
  }

  // ---------- Cards ----------
  async function choose(msgId: string, card: OptionCard, viaVoice = false) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "options" }> => x.id === msgId && x.kind === "options");
    const edits = m?.qtys?.[card.optionId];
    track({ type: "tap", name: "choose", detail: `${card.restaurant.name}${edits ? " (quantities changed)" : ""}${viaVoice ? " by voice" : ""}` });
    if (edits && card.dishes.some((d) => (edits[d.dishId] ?? d.qty) !== d.qty)) {
      // Quantities changed on the card: price this exact cart and open its confirmation card.
      patch(msgId, "options", () => ({ chosenId: card.optionId }));
      const lines = card.dishes.map((d) => ({ dishId: d.dishId, qty: edits[d.dishId] ?? d.qty }));
      const ok = await checkoutLines(card.restaurant.id, lines, "card_edit", { viaVoice });
      if (!ok) patch(msgId, "options", () => ({ chosenId: undefined }));
      return;
    }
    patch(msgId, "options", () => ({ chosenId: card.optionId }));
    byVoiceNext.current = viaVoice;
    const err = await send({ type: "choose_option", optionId: card.optionId });
    if (err) patch(msgId, "options", () => (err.code === "dish_unavailable" ? { chosenId: undefined, soldOutId: card.optionId } : { chosenId: undefined }));
  }

  /** Customer took one dish off an option card: the agent re-quotes the rest and learns from it. */
  function removeDish(card: OptionCard, dishId: string) {
    const d = card.dishes.find((x) => x.dishId === dishId);
    track({ type: "tap", name: "remove", detail: `${d?.name ?? dishId} (${card.restaurant.name})` });
    void send({ type: "remove_dish", optionId: card.optionId, dishId }, d ? `Without ${d.name}` : undefined);
  }

  async function pay(msgId: string) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
    if (!m) return;
    track({ type: "tap", name: "pay", detail: `${m.card.restaurant.name} ${rupees(m.card.bill.grandTotalPaise)}` });
    if (Date.parse(m.card.confirmBy) < Date.now()) return patch(msgId, "confirm", () => ({ state: "expired" }));
    if (m.payment?.status === "pending") {
      patch(msgId, "confirm", () => ({ state: "paying" }));
      if (m.payment.amountPaise === 0) return void settlePayment(msgId, m.payment, "success");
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
      // Fully covered by credit: no UPI screen, nothing to pay (Werner's call).
      if (payment.amountPaise === 0) return void settlePayment(msgId, payment, "success");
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

  /** A collapsed bill opened again: price the same lines afresh before Pay is live (fix 3). */
  async function reopenBill(msgId: string) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
    if (!m) return;
    track({ type: "tap", name: "bill_reopen", detail: m.card.restaurant.name });
    if (m.state === "paid") return patch(msgId, "confirm", () => ({ expanded: true }));
    patch(msgId, "confirm", () => ({ expanded: true, requoting: true }));
    try {
      const { confirmation } = await shopApi.checkout(customerId.current, m.card.restaurant.id, m.card.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
      const before = m.card.bill.grandTotalPaise;
      patch(msgId, "confirm", () => ({
        card: confirmation,
        state: "default",
        payment: undefined,
        pulse: undefined,
        requoting: false,
        previousTotalPaise: confirmation.bill.grandTotalPaise !== before ? before : undefined,
      }));
    } catch {
      patch(msgId, "confirm", () => ({ requoting: false, state: "expired" }));
    }
  }

  function changeOrder(msgId: string) {
    const list = msgsRef.current;
    const idx = list.findIndex((x) => x.id === msgId);
    const me = list[idx];
    track({ type: "tap", name: "change_order" });
    if (me?.kind === "confirm" && me.source === "explore") {
      // Built from the menu: go back to the menu with the cart as it was.
      setMsgs((prev) => prev.filter((x) => x.id !== msgId));
      push({ kind: "agent", text: "No problem. Nothing was ordered. Your cart is still there." });
      return openExplore({ tab: "browse", restaurantId: me.card.restaurant.id }, "change_order");
    }
    const opts = [...list.slice(0, idx)].reverse().find((x) => x.kind === "options");
    setMsgs((prev) => prev.filter((x) => x.id !== msgId));
    if (opts) patch(opts.id, "options", () => ({ chosenId: undefined }));
    push({ kind: "agent", text: "No problem. Nothing was ordered. Pick another, or say what to change." });
    setChips(["Less spicy", "Veg only", "Something light"].map((t) => ({ label: t, kind: "send", text: t })));
  }

  // ---------- Round 3: more things to do (Explore, cart, card edits, orders, feedback) ----------
  function openExplore(v: ExploreView, from: string) {
    setShopError("");
    setExplore(v);
    track({ type: "tap", name: v.tab === "orders" ? "orders_open" : v.restaurantId ? "menu_open" : "explore_open", detail: from });
  }

  /** A hand-built cart (menu, reorder, edited card) -> confirmation card in the conversation. */
  async function checkoutLines(restaurantId: string, lines: CartLine[], source: Source, opts: { viaVoice?: boolean; inExplore?: boolean; echo?: string; comparePaise?: number } = {}): Promise<boolean> {
    setShopBusy(true);
    setShopError("");
    try {
      const { confirmation } = await shopApi.checkout(customerId.current, restaurantId, lines);
      if (opts.echo) push({ kind: "you", text: opts.echo, state: "sent" });
      push({ kind: "confirm", card: confirmation, state: "default", byVoice: opts.viaVoice, source, comparePaise: opts.comparePaise });
      track({ type: "order", phase: "bill_opened", source, totalPaise: confirmation.bill.grandTotalPaise, ...orderTimes() });
      setChips([]);
      hideNudge();
      return true;
    } catch (err) {
      const e = err instanceof ApiFailure ? err : new ApiFailure(0, "network", "Failed");
      const text =
        e.code === "network" || e.code === "timeout"
          ? "No connection. Nothing was ordered."
          : e.code === "dish_unavailable"
            ? "Something here just sold out. Nothing was ordered."
            : e.code === "allergen_conflict"
              ? "Something here has an ingredient your profile says to avoid, so I can't order it."
              : e.code === "bad_request" && e.message
                ? e.message
                : "Couldn't get the bill just now. Nothing was ordered.";
      track({ type: "reply", kind: "error", options: 0, text: `${e.code}: ${e.message}`, request: `(checkout from ${source})`, ms: 0, replyId: "" });
      if (opts.inExplore) setShopError(text);
      else push({ kind: "agent", tone: "error", text });
      return false;
    } finally {
      setShopBusy(false);
    }
  }

  async function viewBill() {
    if (!cart) return;
    const n = cartCount(cart);
    track({ type: "tap", name: "view_bill", detail: `${n} items, ${cart.restaurantName}` });
    const ok = await checkoutLines(
      cart.restaurantId,
      cart.items.map((i) => ({ dishId: i.dishId, qty: i.qty })),
      "explore",
      { inExplore: !!explore, echo: `${n} ${n === 1 ? "item" : "items"} from ${cart.restaurantName}` },
    );
    if (ok) setExplore(null);
  }

  async function reorder(o: PastOrder) {
    track({ type: "tap", name: "reorder", detail: o.restaurantName });
    const ok = await checkoutLines(
      o.restaurantId,
      o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
      "reorder",
      { inExplore: true, echo: `Reorder from ${o.restaurantName}` },
    );
    if (ok) setExplore(null);
  }

  /** + / − on an option card: re-price that exact cart (orders nothing). */
  async function cardQty(msgId: string, card: OptionCard, dishId: string, qty: number) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "options" }> => x.id === msgId && x.kind === "options");
    const q = { ...(m?.qtys?.[card.optionId] ?? {}), [dishId]: qty };
    const id = card.optionId;
    const n = (quoteSeq.current.get(id) ?? 0) + 1;
    quoteSeq.current.set(id, n);
    const unchanged = card.dishes.every((d) => (q[d.dishId] ?? d.qty) === d.qty);
    const dish = card.dishes.find((d) => d.dishId === dishId);
    track({ type: "tap", name: "change_qty", detail: `${dish?.name ?? dishId} x${qty} (${card.restaurant.name})` });
    patch(msgId, "options", (o) => {
      const quotes = { ...o.quotes };
      if (unchanged) delete quotes[id];
      else quotes[id] = { state: "loading" };
      return { qtys: { ...o.qtys, [id]: q }, quotes };
    });
    if (unchanged) return;
    try {
      const r = await shopApi.quote(customerId.current, card.restaurant.id, card.dishes.map((d) => ({ dishId: d.dishId, qty: q[d.dishId] ?? d.qty })));
      if (quoteSeq.current.get(id) !== n) return;
      patch(msgId, "options", (o) => ({ quotes: { ...o.quotes, [id]: { state: "ok", bill: r.bill, eta: r.eta } } }));
    } catch {
      if (quoteSeq.current.get(id) !== n) return;
      patch(msgId, "options", (o) => ({ quotes: { ...o.quotes, [id]: { state: "error" } } }));
    }
  }

  function showMore() {
    const text = "Show me more options";
    track({ type: "tap", name: "show_more" });
    track({ type: "request", text, via: "card" });
    sendText(text);
  }

  useEffect(() => {
    const wipe = () =>
      setMsgs((all) => all.map((m) => (m.kind === "agent" && "fb" in m && m.fb ? { ...m, fb: undefined } : m)));
    window.addEventListener("nw:clear-feedback", wipe);
    return () => window.removeEventListener("nw:clear-feedback", wipe);
  }, []);

  function rate(msgId: string, r: Rating) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "agent" }> => x.id === msgId && x.kind === "agent");
    patch(msgId, "agent", () => ({ fb: r }));
    track({ type: "feedback", rating: r.rating, replyId: m?.rid ?? "", reasons: r.reasons, note: r.note, replyText: m?.text ?? "", request: m?.request ?? "" });
  }

  // ---------- Payment (simulated) ----------
  async function onUpiResult(outcome: "success" | "failure") {
    if (sheet?.type !== "upi") return;
    await settlePayment(sheet.msgId, sheet.payment, outcome);
  }

  async function settlePayment(msgId: string, payment: Payment, outcome: "success" | "failure") {
    const failed = () =>
      push({
        kind: "agent",
        tone: "error",
        text: payment.amountPaise === 0 ? "Couldn't place the order. Your credit wasn't used." : "Payment didn't go through. No money was taken.",
        action: { label: "Try again", kind: "pay", msgId },
      });
    try {
      const res = await api.simulate(payment.id, customerId.current, outcome, demoSpeed());
      setSheet(null);
      const cm = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
      track({
        type: "order",
        phase: res.payment.status === "succeeded" ? "paid" : "payment_failed",
        source: cm?.source ?? "chat",
        totalPaise: res.payment.amountPaise,
        ...orderTimes(),
      });
      if (res.payment.status === "succeeded") {
        if (cm?.source === "explore") setCart(null);
        patch(msgId, "confirm", () => ({ state: "paid", payment: res.payment }));
        tracked.current.set(res.order.id, { group: -1, delivered: false });
        applyOrder(res.order);
        setActiveOrders((a) => (a.includes(res.order.id) ? a : [...a, res.order.id]));
        // Item 5: the live tracker opens on its own; minimise goes back to the chat.
        setTrackerId(res.order.id);
        if (res.order.bill.creditPaise) loadWallet();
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
    track({ type: "tap", name: "cancel_payment" });
    if (sheet?.type === "upi") patch(sheet.msgId, "confirm", () => ({ state: "default" }));
    setSheet(null);
  }

  // ---------- Tracking ----------
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const applyOrder = useCallback(
    (o: Order) => {
      setOrders((all) => ({ ...all, [o.id]: o }));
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
        const id = mid();
        setMsgs((prev) => [
          ...prev.map((m) => (m.kind === "tracking" && m.orderId === o.id ? { ...m, latest: false } : m)),
          { id, at: nowIso(), kind: "tracking", orderId: o.id, group, step, status, detail, latest: true },
        ]);
      } else {
        setMsgs((prev) => prev.map((m) => (m.kind === "tracking" && m.orderId === o.id && m.latest ? { ...m, step, status, detail } : m)));
      }
      if (step === 4) {
        t.delivered = true;
        setActiveOrders((a) => a.filter((x) => x !== o.id));
        onArrivedRef.current(o);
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
    }, trackerId && activeOrders.includes(trackerId) ? POLL_LIVE_MS : POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [activeOrders, applyOrder, trackerId]);

  /** Open the live tracker from the chat (fetches the order if this visit hasn't seen it). */
  function openTracker(orderId: string) {
    track({ type: "tap", name: "tracker_open" });
    setTrackerId(orderId);
    if (!orders[orderId])
      api.order(orderId, customerId.current).then(
        (r) => setOrders((all) => ({ ...all, [orderId]: r.order })),
        () => {},
      );
  }

  // The arrival banner leaves by itself.
  useEffect(() => {
    if (!arrived) return;
    const t = setTimeout(() => setArrived(null), 8000);
    return () => clearTimeout(t);
  }, [arrived]);

  // ---------- Words (voice or typed) → what they mean here ----------
  /** Local meaning first: a yes never pays, ordinals pick a card. Otherwise the agent. */
  function handleWords(text: string, viaVoice: boolean) {
    const t = text.trim();
    if (!t) return;
    track({ type: "request", text: t, via: viaVoice ? "voice" : "typed" });
    setPending(null);
    lowTries.current = 0;
    const list = msgsRef.current;
    let cardAt = list.length - 1;
    while (cardAt >= 0 && list[cardAt]!.kind !== "options" && list[cardAt]!.kind !== "confirm") cardAt--;
    // Review r4: the agent asked something after the cards ("₹99 over your ₹700. Want it anyway?"):
    // a yes answers that question (the agent shows the new card), it never picks an older card.
    const askedSince = list.slice(cardAt + 1).some((m) => m.kind === "agent" && !!m.rid && /\?\s*$/.test(m.text));
    const lastCard = cardAt >= 0 && !askedSince ? list[cardAt] : undefined;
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
    if (r.offline) track({ type: "voice", phase: "error", detail: "offline" });
    else track({ type: "voice", phase: "result", confidence: r.confidence });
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
        track({ type: "request", text: a.text, via: "chip" });
        return sendText(a.text);
      case "explore":
        return openExplore({ tab: "browse" }, "chip");
      case "retry":
        return retry();
      case "pay":
        return void pay(a.msgId);
      case "local":
        track({ type: "tap", name: "rating_chip", detail: a.text });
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
  /** "Start over": forget who this phone is and run setup again (the demo data resets too). */
  async function startOver() {
    track({ type: "tap", name: "start_over" });
    clearLocal();
    saveMe(null);
    await api.reset().catch(() => {});
    window.location.replace(window.location.pathname);
  }

  // ---------- Typing ----------
  function submit() {
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    requestAnimationFrame(() => autosize(fieldRef.current));
    if (voiceOk) restoreVoice.current = true;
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
  // Fix 3: a card set or bill collapses once a newer one is below it, so only one Pay or
  // "This one" set is ever live.
  const laterCard: boolean[] = [];
  for (let i = msgs.length - 1, seenCard = false; i >= 0; i--) {
    laterCard[i] = seenCard;
    const k = msgs[i]!.kind;
    if (k === "options" || k === "confirm") seenCard = true;
  }
  const isCollapsed = (m: Msg, i: number) => (m.kind === "options" || m.kind === "confirm") && !m.expanded && laterCard[i]!;
  // The cart's bill is already on screen: no second "View bill" under it.
  const cartBillOpen = msgs.some((m, i) => m.kind === "confirm" && m.source === "explore" && (m.state === "default" || m.state === "paying") && !isCollapsed(m, i));
  // Fix 4: one feedback row, after the latest agent turn's cards (not between the line and its cards).
  let fbAgent = -1;
  for (let i = msgs.length - 1; i >= 0; i--)
    if (msgs[i]!.kind === "agent") {
      fbAgent = i;
      break;
    }
  const fbMsg = fbAgent >= 0 ? (msgs[fbAgent] as Extract<Msg, { kind: "agent" }>) : null;
  let fbAfter = -1;
  if (fbMsg?.rid && !busy) {
    fbAfter = fbAgent;
    while (fbAfter + 1 < msgs.length && ["allergy", "options", "confirm"].includes(msgs[fbAfter + 1]!.kind)) fbAfter++;
    // Only while that turn is the last thing on screen: a bill built by tap or a tracking card ends it.
    if (fbAfter !== msgs.length - 1) fbAfter = -1;
  }
  const homeHint = home && !needsSetup;

  return (
    <div className="app app--2030">
      <header className="bar">
        <h1 className="bar__name">
          New World Foods <small>(placeholder)</small>
        </h1>
        <div className="bar__right">
          <button type="button" className="browse" onClick={() => openExplore({ tab: "browse" }, "top_bar")} aria-haspopup="dialog">
            <span>
              <BrowseGlyph />
              Browse
            </span>
          </button>
          <button type="button" className="you" onClick={openLearned} aria-label="You: your profile, orders and settings" aria-haspopup="dialog">
            <span>You</span>
          </button>
        </div>
      </header>

      <div className="stage" ref={stageRef} role="log" aria-label="Your order with New World Foods">
        {home && (
          <div className="home">
            {nudge === "loading" ? (
              nudgeSlow ? (
                <p className="home__ask">What do you feel like?</p>
              ) : (
                <div className="hero card hero--skeleton" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              )
            ) : nudge ? (
              <ProactiveCard nudge={nudge} busy={busy} onYes={() => acceptNudge(false)} onSomethingElse={somethingElse} />
            ) : customer && lastOrder !== undefined ? (
              <Starters customer={customer} busy={busy || shopBusy} onPick={pickStarter} again={lastOrder} onAgain={orderAgain} now={nowParam()} />
            ) : (
              <StartersSkeleton />
            )}
            {me?.kind === "demo" && customer && (
              <p className="caption home__who">
                Trying it as {customer.name.replace(/\s*\(demo\)\s*$/i, "")}, a demo customer.{" "}
                <button type="button" className="link link--inline" onClick={startOver}>
                  Make it yours
                </button>
              </p>
            )}
          </div>
        )}

        {msgs.map((m, i) => (
          <div key={m.id} className="turn" data-mid={m.id}>
            <MessageBody
              m={m}
              collapsed={isCollapsed(m, i)}
              busy={busy}
              onRetry={retry}
              onAction={run}
              onExpand={() => (m.kind === "confirm" ? void reopenBill(m.id) : patch(m.id, "options", () => ({ expanded: true })))}
              onChoose={(c) => choose(m.id, c)}
              onRemove={removeDish}
              onQty={(c, dishId, n) => cardQty(m.id, c, dishId, n)}
              onMenu={(c) => openExplore({ tab: "browse", restaurantId: c.restaurant.id }, "option_card")}
              onShowMore={showMore}
              isLastOptions={m.kind === "options" && !laterCard[i]}
              onPay={() => pay(m.id)}
              onChange={() => changeOrder(m.id)}
              onRefresh={() => sendText(lastRequest.current || "The usual")}
              onDish={(c, dishId) => openDish(m.id, c, dishId)}
              creditedPaise={m.kind === "tracking" ? (orders[m.orderId]?.issue?.creditPaise ?? wallet.credits[m.orderId]) : undefined}
              onTrack={m.kind === "tracking" ? () => openTracker(m.orderId) : undefined}
              onReport={reportIssue}
            />
            {i === fbAfter && fbMsg && <FeedbackRow key={fbMsg.rid} value={fbMsg.fb} onRate={(r) => rate(fbMsg.id, r)} />}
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

      {cart && !explore && !cartBillOpen && <CartBar cart={cart} busy={shopBusy} onView={viewBill} />}

      {firstRun && !needsSetup && (
        <FirstRunNote
          onClose={() => {
            markFirstRunSeen();
            setFirstRun(false);
          }}
        />
      )}

      {showBigControl ? (
        <div className="dock">
          {heard ? (
            <button type="button" className="transcript" onClick={() => typeInstead(heard)} aria-label={`Heard: ${heard}. Tap to fix it.`}>
              <span className="transcript__final">{voice.final || pending?.text}</span>{" "}
              <span className="transcript__interim">{voice.interim}</span>
            </button>
          ) : (
            <p className="dock__hint" aria-hidden={voiceState !== "idle"}>
              {voiceState === "listening" ? "Listening…" : voiceState === "thinking" ? "" : homeHint ? "Tell me what you want, or tap Browse" : "Tap or hold to talk"}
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
            showLang={langShown}
            onLang={() => setLang((l) => (l === "auto" ? "en" : l === "en" ? "hi" : "auto"))}
            onStart={(mode) => {
              track({ type: "voice", phase: "start", detail: `${mode} ${lang}` });
              setLangShown(true);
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

      {explore && (
        <Explore
          customerId={customerId.current}
          view={explore}
          cart={cart}
          busy={shopBusy}
          error={shopError}
          onView={(v) => {
            setShopError("");
            setExplore(v);
          }}
          onCart={(c) => {
            setShopError("");
            setCart(c);
          }}
          onViewBill={viewBill}
          onReorder={reorder}
          credits={wallet.credits}
          onReport={reportIssue}
          onClose={() => {
            track({ type: "tap", name: "explore_close" });
            setExplore(null);
          }}
        />
      )}

      {arrived && trackerId !== arrived.orderId && (
        <div className="arrived arrived--toast" role="alert">
          <button type="button" className="arrived__open" onClick={() => (openTracker(arrived.orderId), setArrived(null))}>
            <strong>Your food is at the door.</strong>
            <span>{arrived.name}</span>
          </button>
          <button type="button" className="arrived__x" aria-label="Dismiss" onClick={() => setArrived(null)}>
            ×
          </button>
        </div>
      )}

      {trackerId && (
        <Tracker
          order={orders[trackerId] ?? null}
          fastGuess={speed === "fast"}
          alertState={alertState}
          creditedPaise={orders[trackerId]?.issue?.creditPaise ?? wallet.credits[trackerId]}
          onAlert={askAlert}
          onReport={reportIssue}
          onMinimise={() => {
            track({ type: "tap", name: "tracker_minimise" });
            setTrackerId(null);
            if (arrived?.orderId === trackerId) setArrived(null);
          }}
        />
      )}

      {dish && (() => {
        const m = msgs.find((x): x is Extract<Msg, { kind: "options" }> => x.id === dish.msgId && x.kind === "options");
        const d = dish.card.dishes.find((x) => x.dishId === dish.dishId);
        const editable = !!m && !m.chosenId && m.soldOutId !== dish.card.optionId && !busy;
        return (
          <DishSheet
            dish={dish.info}
            restaurantName={dish.card.restaurant.name}
            cuisineHint={dish.card.headline}
            qty={m?.qtys?.[dish.card.optionId]?.[dish.dishId] ?? d?.qty ?? 1}
            min={1}
            onQty={editable ? (n) => void cardQty(dish.msgId, dish.card, dish.dishId, n) : undefined}
            onClose={() => setDish(null)}
          />
        );
      })()}

      {sheet?.type === "upi" && <UpiSheet payment={sheet.payment} onCancel={onUpiCancel} onResult={onUpiResult} />}
      {sheet?.type === "learned" && (
        <LearnedSheet
          learned={learned}
          said={said}
          dietLabel={customer ? DIET_WORDS[dietChoiceOf(customer.tasteProfile)] : ""}
          who={customer ? { name: customer.name, area: customer.address.area, diet: DIET_WORDS[dietChoiceOf(customer.tasteProfile)], demo: me?.kind !== "own" } : null}
          speed={speed}
          onSpeed={changeSpeed}
          onEditProfile={() => setSheet({ type: "profile" })}
          onUseDemo={switchToDemo}
          currentId={customerId.current}
          onPatch={patchLearned}
          onForget={forget}
          onEditAllergies={() => setSheet({ type: "profile" })}
          onHelp={() => setSheet({ type: "help" })}
          onStartOver={startOver}
          lang={lang}
          onLang={(l) => {
            setLang(l);
            track({ type: "tap", name: "language", detail: l });
          }}
          walletPaise={wallet.balancePaise}
          onOrders={() => {
            setSheet(null);
            openExplore({ tab: "orders" }, "you_panel");
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === "help" && <HelpSheet onClose={() => setSheet(null)} />}
      {sheet?.type === "profile" && customer && (
        <ProfileSheet initial={inputOf(customer)} onSave={saveProfile} onClose={() => setSheet({ type: "learned" })} />
      )}
      {needsSetup && <FirstRunSetup onDone={finishSetup} onDemo={switchToDemo} />}
    </div>
  );
}

/** `?now=` (demos, tests): the clock home uses for time-of-day ideas. */
function nowParam(): Date | undefined {
  if (typeof window === "undefined") return undefined;
  const v = new URLSearchParams(window.location.search).get("now");
  const d = v ? new Date(v) : undefined;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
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
  const short = fitsLine(text);
  if (short) return short;
  const m = text.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
}

/**
 * Review r3 fix 9: "Only one thing fits for one, under ₹400, hot: every fee is included in the
 * total." -> "One fits: under ₹400, hot." The card already says what the total includes.
 */
function fitsLine(text: string): string | null {
  const m = text.match(/^(Two good fits|Only one thing fits)\b([^:]*):\s*every fee is included in the total\./);
  if (!m) return null;
  const two = m[1] === "Two good fits";
  const ask = m[2]!.trim().replace(/^for one\b,?\s*/, "").replace(/,\s*$/, "");
  const lead = two ? "Two fit" : "One fits";
  return `${lead}${!ask ? "" : ask.startsWith("for ") ? ` ${ask}` : `: ${ask}`}.`;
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
  onQty,
  onMenu,
  onShowMore,
  isLastOptions,
  onDish,
  creditedPaise,
  onTrack,
  onReport,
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
  onQty: (c: OptionCard, dishId: string, qty: number) => void;
  onMenu: (c: OptionCard) => void;
  onShowMore: () => void;
  isLastOptions: boolean;
  onDish: (c: OptionCard, dishId: string) => void;
  creditedPaise?: number;
  onTrack?: () => void;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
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
          <p aria-live={m.tone === "error" ? undefined : "polite"}>{m.text}</p>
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
                qtys={m.qtys?.[c.optionId]}
                quote={m.quotes?.[c.optionId]}
                onQty={(dishId, n) => onQty(c, dishId, n)}
                onMenu={() => onMenu(c)}
                onDish={(dishId) => onDish(c, dishId)}
              />
            );
          })}
          {isLastOptions && !m.chosenId && (
            <button type="button" className="btn btn--ghost more" disabled={busy} onClick={onShowMore}>
              Show more options
            </button>
          )}
        </div>
      );
    }
    case "confirm":
      if (collapsed)
        return (
          <button type="button" className="collapsed" onClick={onExpand} aria-label={`Show the bill from ${m.card.restaurant.name} again`}>
            Bill: {m.card.restaurant.name} · <span className="num">{rupees(m.card.bill.grandTotalPaise)}</span>
            {m.state === "paid" ? " · paid" : ""}
            <span className="caption">tap to open</span>
          </button>
        );
      return (
        <ConfirmationCardView
          card={m.card}
          state={m.state}
          previousTotalPaise={m.previousTotalPaise}
          comparePaise={m.comparePaise}
          byVoice={m.byVoice}
          pulse={m.pulse}
          requoting={m.requoting}
          onPay={onPay}
          onChange={onChange}
          onRefresh={onRefresh}
        />
      );
    case "tracking":
      return (
        <TrackingView status={m.status} detail={m.detail} step={m.step} latest={m.latest} at={m.at} onOpen={m.latest && m.step < 4 ? onTrack : undefined}>
          {m.latest && m.step >= 4 && <ReportIssue orderId={m.orderId} creditedPaise={creditedPaise} onReport={onReport} />}
        </TrackingView>
      );
  }
}


/** Top bar: browse restaurants and menus by tap. */
function BrowseGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="3" y="3" width="5.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
      <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
      <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
      <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
    </svg>
  );
}
