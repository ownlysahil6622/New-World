"use client";
// The 2030 home. It comes to you first with one good guess; you answer with your voice or a tap;
// every rupee is on the card, and only your tap pays.
// Spec: docs/design/2030-spec.md (v1 rules: prototype-chat-spec.md) · Contract: docs/decisions/0002-*.md
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AgentReply, CartLine, ChatFocus, ChatInput, ConfirmationCard, Customer, FirstPlate, OptionCard, Order, Payment, ReplyAction, TookLine, Tweak, Usual } from "@newworld/orders/types";
import { api, api2030, ApiFailure, BROWSER_BACKEND, profileApi, shopApi, type DemoCustomer, type LearnedPatch, type LearnedProfile, type Nudge, type PastOrder, type ProfileInput } from "../../lib/api";
import { demoSpeed, loadMe, saveMe, setDemoSpeed, type DemoSpeed, type Me } from "../../lib/me";
import { firstRunSeen, markFirstRunSeen, msFromFirstOpen, orderTimes, track, trackOpen, type ReplyKind } from "../../lib/track";
import { budgetFrom, etaRange, rupees } from "../../lib/format";
import { BillSheet, Spinner, TrackingView, type CardQuote, type ConfirmState } from "./parts";
import { ResultsList, nameOf, orderWord, promiseLine, sortCards, type DismissVia, type ResultsLive, type SortKey } from "./results";
import { TrustSheet } from "./trust";
import type { CatalogueRestaurant } from "../../lib/shop";
import { CartBar, Explore, cartCount, loadCatalogue, type Cart, type ExploreView } from "./explore";
import { TRACK_STEPS, Tracker, progressOf, stepOf } from "./tracker";
import { ReportIssue } from "./report";
import { creditsByOrder, support, type IssueKind, type ReportResult } from "./support";
import { FeedbackRow, type Rating } from "./feedback";
import { HelpSheet, UpiSheet } from "./sheets";
import { LearnedSheet } from "./learned";
import { FirstPlateMoment, MomentSkeleton, ProactiveCard, ReadyMoment, type DishFacts, type MomentAsk, type VoiceControlHandle, type VoiceUiState } from "./home";
import { isYes, LANG_LABEL, ordinal, speak, useVoice, type Lang, type VoiceResult } from "./voice";
import { LivePill, Lock, Orb, useKeyboardInset } from "./orb";
import { ActionRow, Composer, FitLabel, autosize } from "./composer";
import { looksLikeQuestion, UndoToast, type AnswerState } from "./answers";
import { AreaSheet, DIET_WORDS, FirstRunSetup, ProfileSheet, dietChoiceOf, type FirstAnswer } from "./setup";
import { TWEAK_WORDS, TookSheet } from "./first";
import { DishAnswerCard, type DishCardInfo, type DishCardQuote } from "./dishanswer";
import { IdeasRail, Starters, StartersSkeleton, type Starter } from "./starters";
import { DoorMoment, punctuality } from "./door";
import { metric, r8, reasonWords, type DoorAnswer, type NotForMeReason, type ReadyReorder, type TasteNote } from "./round8";
import type { Diet } from "@newworld/orders/types";
import { BatchDivider, CloseWell, MentionCard, ReplyChips, ThreadAnchor, closeOf, facetLabel, plural, type Chip, type CloseView, type Reply13, type ThreadView } from "./thread";

const POLL_MS = 3000;
/** While the live tracker is open, the map follows the order closely (demo speed is fast). */
const POLL_LIVE_MS = 1000;
const SLOW_MS = 8000;
const GIVE_UP_MS = 20000;
const LOW_CONFIDENCE = 0.5;
const NUDGE_DISMISSED = "nw.nudge.dismissed";
/** "Something else" on the ready reorder: normal home for the rest of this visit. */
const READY_DISMISSED = "nw.ready.dismissed";
/** Browser-only build: the transcript survives a reload or the phone killing the app. */
const UI_KEY = "nw.ui.v1";
/** The Explore cart survives a reload (both builds). */
const CART_KEY = "nw.cart.v1";
/** Round 9: the customer whose first food (hero or picks) was already counted in the funnel. */
const FIRST_FOOD = "nw.firstfood.v1";

type Action =
  | { label: string; kind: "send"; text: string }
  | { label: string; kind: "retry" }
  | { label: string; kind: "pay"; msgId: string }
  | { label: string; kind: "local"; text: string }
  | { label: string; kind: "explore" };

/** Where a confirmation card came from, for "Change" and for time-to-order in the usage log. */
type Source = "chat" | "nudge" | "explore" | "reorder" | "card_edit" | "ready" | "door" | "first_plate";

/** Round 13: every reply ends with 2–3 chips (a guiding question: up to 4). Cleared when the next turn starts. */
type Msg = { id: string; at: string; chips?: Chip[] } & (
  | { kind: "you"; text: string; state: "sending" | "sent" | "failed" }
  | { kind: "agent"; text: string; tone?: "error"; action?: Action; rid?: string; request?: string; fb?: Rating; replyActions?: ReplyAction[] }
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
      /** The sort the customer picked for this answer (results screen). A new answer starts at Best match. */
      sort?: SortKey;
      /** What the customer asked for these options (a group's "Dinner for 4"). */
      ask?: string;
      /** Round 9: one-tap tweaks the agent says can still change something. */
      tweaks?: Tweak[];
      /** Round 9: "I took: …" from the customer's sentence; saved only when a card from here is taken. */
      took?: TookLine;
      /** Round 9: these picks came from "Something else" on the first plate. */
      via?: "first_picks";
      /** Round 11: the pick that just took a refused one's slot ("New" for 4s). */
      fresh?: string;
      /** Round 11: the pick a typed or spoken question was about (clay hairline for 2s). */
      flash?: string;
      /** Round 11: "Another good fit" once the best pick was refused. */
      heroNote?: string;
      /** Round 11: a "Not this" found nothing left that fits, and what the agent offers instead. */
      ended?: boolean;
      endActions?: ReplyAction[];
      /** Round 11: the agent's suggestions for these picks, shown as small chips under the header (not pinned). */
      suggest?: string[];
      /** Round 13: the thread these picks belong to. A "more" batch keeps the earlier lists of its thread open. */
      threadId?: string;
      /** Round 13: a "more" batch: rows only, under a divider ("3 more biryanis"). */
      batch?: string;
      /** Round 13: the card the agent pointed at wears the accent ring while it is the focus. */
      ring?: string;
    }
  | {
      /** Round 13 §4: the agent points at a card already on screen; the reply brings it down as a row. */
      kind: "mention";
      srcMsgId: string;
      card: OptionCard;
      ring: boolean;
    }
  | {
      /** Round 13 §6: the confidence close. Its ₹ is the quote's, the bill's number. */
      kind: "close";
      close: CloseView;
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
      /** The bill sheet was closed without ordering: it shows as one line until tapped. */
      dismissed?: boolean;
    }
  | {
      /** Round 12 §4.6: the dish an answer was about, as a card you can act on. */
      kind: "dish";
      dishId: string;
      restaurantId: string;
      actions?: ReplyAction[];
      info?: DishCardInfo;
      quote?: DishCardQuote;
      /** "Not this" or a newer turn: it stays in the transcript as a quiet line. */
      gone?: boolean;
    }
  | {
      kind: "tracking";
      orderId: string;
      group: number;
      step: number;
      status: string;
      detail: string;
      /** Older transcripts kept one line per stage; only the latest one per order is drawn. */
      latest: boolean;
      /** Older transcripts: the round 3 "How was it?" answer. Round 8 uses the door moment instead. */
      rated?: "good" | "not_great";
    }
);
/** The door-moment answer as the delivered surface shows it. */
type DoorShown = { kind: DoorAnswer["kind"]; reason?: NotForMeReason };
type NewMsg = Msg extends infer M ? (M extends Msg ? Omit<M, "id" | "at"> & { id?: string; at?: string } : never) : never;

interface SavedUi {
  customerId: string;
  conversationId?: string;
  msgs: Msg[];
  chips: Action[];
  activeOrders: string[];
  tracked: [string, { group: number; delivered: boolean }][];
  /** Round 13 (optional: older saves load without them). */
  thread?: ThreadView | null;
  focus?: Focus;
  pastBefore?: string | null;
}

type SheetState =
  | null
  | { type: "upi"; msgId: string; payment: Payment }
  | { type: "help" }
  | { type: "learned" }
  | { type: "profile" }
  /** Round 9: "To: <area> · Change" on the first plate (no msgId) or the first bill. */
  | { type: "area"; billMsgId?: string }
  /** Round 9: Edit on "I took: …". */
  | { type: "took"; msgId: string }
  /** Round 13 §3: the thread anchor: "What we're looking for". */
  | { type: "thread" };

/**
 * Round 13: what the pinned primary is about. "hero": the first card of that list in the sort on screen;
 * "card": one card the agent pointed at; "close": the confidence close (Order opens its bill).
 */
type Focus = null | { kind: "none" } | { kind: "hero"; msgId: string } | { kind: "card"; msgId: string; optionId: string } | { kind: "close"; msgId: string };

/** What the transcript area shows besides live words. */
type Pending = null | { text: string; why: "low" | "offline"; tries: number };

const nowIso = () => new Date().toISOString();
// Starts from the clock, so a hot reload (or a second tab) never reuses a live message id.
let seq = Date.now() % 1_000_000_000;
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
    // Never answered: no allergens at all, so saving the sheet cannot turn silence into "nothing" (decision 0006).
    ...(c.allergyCheck ? { allergens: tp.allergens } : {}),
    spiceLevel: tp.spiceLevel <= 1 ? 1 : tp.spiceLevel >= 3 ? 3 : 2,
    budgetRupees: tp.usualBudgetPerPersonPaise ? Math.round(tp.usualBudgetPerPersonPaise / 100) : null,
  };
}

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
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
  /** The trust sheet: one option's details and checks. restaurant: undefined while the catalogue loads, null if it failed. */
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const on = () => setOffline(!navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  const [trust, setTrust] = useState<null | { msgId: string; optionId: string; restaurant: CatalogueRestaurant | null | undefined }>(null);
  // Round 8: ready when you open, the door moment, taste notes.
  const [ready, setReady] = useState<ReadyReorder | null | "loading">("loading");
  // Round 9: the first plate for a brand-new customer (ready wins), and the one question for a
  // customer who was never asked (a deep link): silence is never "no allergies".
  const [first, setFirst] = useState<FirstPlate | null>(null);
  const [confirmNeeded, setConfirmNeeded] = useState(false);
  const viaNext = useRef<"first_picks" | undefined>(undefined);
  const [door, setDoor] = useState<string | null>(null);
  const [doorAnswers, setDoorAnswers] = useState<Record<string, DoorShown>>({});
  const [notes, setNotes] = useState<TasteNote[] | null>(null);
  /** Dish names and diets from the catalogue: names for notes, a safe diet for the door art. */
  const [dishIndex, setDishIndex] = useState<Record<string, { name: string; diet: Diet } & DishFacts>>({});
  const firstMessageSent = useRef(false);
  // Round 11: quick answers (keyed "opt:<optionId>", "sheet:<optionId>", "first:<dishId>"), "Not this" and Undo.
  const [answers, setAnswers] = useState<Record<string, AnswerState | undefined>>({});
  const [undo, setUndo] = useState<null | { key: number; msgId: string; card: OptionCard; replacementId?: string; heroNote?: string; text: string }>(null);
  const [dismissStreak, setDismissStreak] = useState(0);
  const [micPulse, setMicPulse] = useState(false);
  /** The mic was pressed inside a trust sheet: the spoken question is about that dish. */
  const [liveSaid, setLiveSaid] = useState("");
  // Round 13: the thread (what we're still looking for), the card in focus (the pinned primary follows it),
  // and "Start fresh" (older turns dim; Undo within 5 s brings the thread back).
  const [thread, setThread] = useState<ThreadView | null>(null);
  const threadRef = useRef(thread);
  threadRef.current = thread;
  const [focus, setFocus] = useState<Focus>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const [pastBefore, setPastBefore] = useState<string | null>(null);
  const [fresh, setFresh] = useState<null | { key: number; thread: ThreadView | null; focus: Focus; pastBefore: string | null; msgId: string }>(null);
  /** The agent hears "start fresh" just before the next input (so Undo needs no round trip). */
  const freshPending = useRef(false);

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
  const stageOrbRef = useRef<HTMLButtonElement>(null);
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
  useKeyboardInset();
  /** The live pill's clock: ticks only while an order is on its way (or the tracker is open). */
  const [pillNow, setPillNow] = useState(() => Date.now());
  const pillLive = activeOrders.length > 0 || !!trackerId;
  useEffect(() => {
    if (!pillLive) return;
    const t = setInterval(() => setPillNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pillLive]);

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
    onLevel: (l) => {
      voiceRef.current?.level(l);
      stageOrbRef.current?.style.setProperty("--level", l.toFixed(3));
    },
  });
  const voiceOk = voice.support === "supported" || voice.support === "unknown";
  const showBigControl = voiceOk && !typeMode;
  /** The type bar grows (a mic note, a second line): whatever is pinned above it moves up with it. */
  const typebarRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = typebarRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--typebar-h", `${Math.round(el.offsetHeight)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [showBigControl]);

  /**
   * Everything pinned at the bottom (cart bar, quick replies, "This one", the dock) is measured,
   * and the conversation gets that much room below its last line, so no content ever sits under it.
   */
  const appRef = useRef<HTMLDivElement>(null);
  const aboveRef = useRef<HTMLDivElement>(null);
  const measurePinned = useCallback(() => {
    const app = appRef.current;
    const above = aboveRef.current;
    if (!app || !above) return;
    const h = Math.max(0, Math.round(app.getBoundingClientRect().bottom - above.getBoundingClientRect().top));
    if (app.style.getPropertyValue("--pinned-h") !== `${h}px`) app.style.setProperty("--pinned-h", `${h}px`);
  }, []);
  useLayoutEffect(measurePinned);
  useEffect(() => {
    const above = aboveRef.current;
    if (!above || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measurePinned);
    ro.observe(above);
    if (appRef.current) ro.observe(appRef.current);
    const vv = window.visualViewport;
    window.addEventListener("resize", measurePinned);
    vv?.addEventListener("resize", measurePinned);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measurePinned);
      vv?.removeEventListener("resize", measurePinned);
    };
  }, [measurePinned]);

  const push = useCallback((...m: NewMsg[]) => {
    // Ids made outside the updater: React may run an updater twice in development.
    const items = m.map((x) => ({ id: mid(), at: nowIso(), ...x }) as Msg);
    setMsgs((prev) => [...prev, ...items]);
  }, []);
  const patch = useCallback(<K extends Msg["kind"]>(id: string, kind: K, f: (m: Extract<Msg, { kind: K }>) => Partial<Extract<Msg, { kind: K }>>) => {
    setMsgs((prev) => prev.map((m) => (m.id === id && m.kind === kind ? { ...m, ...f(m as Extract<Msg, { kind: K }>) } : m)));
  }, []);

  /** Round 13 §1 rule 4: only the latest reply's chips are live. A new turn clears them. */
  const clearChips = useCallback(() => {
    setMsgs((prev) => (prev.some((m) => m.chips) ? prev.map((m) => (m.chips ? { ...m, chips: undefined } : m)) : prev));
  }, []);
  /** "Start fresh" reaches the agent just before the next input, so Undo never needs a round trip. */
  const tellFresh = useCallback(async () => {
    if (!freshPending.current) return;
    freshPending.current = false;
    setFresh(null);
    try {
      const res = await api.chat(customerId.current, conversationId.current, { type: "start_fresh" }, GIVE_UP_MS);
      conversationId.current = res.conversationId;
    } catch {
      /* the next request still says what it wants */
    }
  }, []);

  // ---------- Browser-only build: keep the transcript across reloads ----------
  function restoreUi(): boolean {
    try {
      const saved = JSON.parse(localStorage.getItem(UI_KEY) ?? "null") as SavedUi | null;
      if (!saved || saved.customerId !== customerId.current || !saved.msgs?.length) return false;
      // Anything mid-flight when the page died settles back to a tappable state.
      const list = saved.msgs.map((m): Msg => {
        if (m.kind === "you" && m.state === "sending") return { ...m, state: "failed" };
        // A bill from an earlier visit never opens itself: it stays folded ("Tap to open"),
        // and opening it re-prices the lines before Pay is live. Only a bill tapped this session opens the sheet.
        if (m.kind === "confirm" && m.state !== "paid") return { ...m, state: m.state === "paying" ? "default" : m.state, dismissed: true, expanded: false, pulse: undefined };
        return m;
      });
      seq = Math.max(seq, ...list.map((m) => Number(m.id.slice(1)) || 0));
      seen.current = list.length;
      conversationId.current = saved.conversationId;
      tracked.current = new Map(saved.tracked);
      setMsgs(list);
      setThread(saved.thread ?? null);
      setFocus(saved.focus ?? null);
      setPastBefore(saved.pastBefore ?? null);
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
      chips: [],
      activeOrders,
      tracked: [...tracked.current.entries()],
      thread,
      focus,
      pastBefore,
    };
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(saved));
    } catch {
      /* storage full: the transcript just won't survive a reload */
    }
  }, [msgs, activeOrders, thread, focus, pastBefore]);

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
        if (!c.allergyCheck) setConfirmNeeded(true);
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
    if (restored || sessionStorage.getItem(READY_DISMISSED) === id) setReady(null);
    else loadReady(id);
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

  /** Home's guess: the ready reorder, or for a brand-new customer the first plate (one call, ready wins). */
  function loadReady(id: string) {
    setReady("loading");
    r8.ready(id, new URLSearchParams(window.location.search).get("now") ?? undefined).then(
      (r) => {
        setReady(r.ready);
        setFirst(r.ready ? null : (r.first ?? null));
      },
      () => {
        setReady(null);
        setFirst(null);
      },
    );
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

  // ---------- Round 8: ready when you open ----------
  /** "Order again · ₹X": the same lines, priced again, to the bill. Paying is still the Pay tap. */
  async function orderReady() {
    if (!ready || ready === "loading") return;
    const r = ready;
    const fallback = r.kind === "closed_fallback";
    track({ type: "tap", name: "ready_order", detail: `${r.kind} ${r.restaurant.name}` });
    const ok = await checkoutLines(r.restaurant.id, r.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), "ready", {
      echo: fallback ? `Order ${r.lines[0]?.name ?? "this"} from ${r.restaurant.name}` : `Order again from ${r.restaurant.name}`,
      comparePaise: fallback ? undefined : r.lastTotalPaise,
      previousPaise: r.bill.grandTotalPaise,
    });
    if (!ok) return;
    metric({ type: "first_pick_accepted", source: "ready" });
    metric({ type: "reorder", via: fallback ? "fallback" : "ready" });
    hideReady();
  }
  function hideReady() {
    try {
      sessionStorage.setItem(READY_DISMISSED, customerId.current);
    } catch {
      /* private mode */
    }
    setReady(null);
    setFirst(null);
  }

  // ---------- Round 9: the first plate ----------
  /** "Yes, this one": the same lines, priced again, to the bill. Paying is still the Pay tap. */
  async function acceptFirst() {
    if (!first) return;
    const f = first;
    track({ type: "tap", name: "first_yes", detail: f.restaurant.name });
    const ok = await checkoutLines(f.restaurant.id, f.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), "first_plate", {
      echo: "Yes, this one",
      previousPaise: f.bill.grandTotalPaise,
    });
    if (!ok) return;
    metric({ type: "first_pick_accepted", source: "hero" });
    hideReady();
  }
  /** "Something else": the ranked picks for right now, with the tweak chips. */
  function firstSomethingElse() {
    const f = first;
    track({ type: "tap", name: "first_something_else" });
    hideReady();
    hideNudge();
    viaNext.current = "first_picks";
    void send({ type: "first_picks", excludeDishId: f?.lines[0]?.dishId });
  }
  /** "To: <area> · Change": save the area, then price the plate (or the open bill) again for it. */
  async function changeArea(area: string, billMsgId?: string) {
    const { customer: c } = await profileApi.update(customerId.current, { area });
    setCustomer(c);
    if (me?.kind === "own") {
      const next: Me = { ...me, input: { ...me.input, area } };
      saveMe(next);
      setMe(next);
    }
    track({ type: "tap", name: "area_changed", detail: billMsgId ? "bill" : "first_plate" });
    setSheet(null);
    if (billMsgId) void reopenBill(billMsgId);
    else loadReady(customerId.current);
  }
  /** Taking a card from a reply that carried "I took": save those defaults now, never before. */
  function saveTook(took?: TookLine) {
    if (!took) return;
    const s = took.save;
    const input: ProfileInput = {
      ...(s.diet && { diet: s.diet }),
      ...(s.spiceLevel !== undefined && { spiceLevel: s.spiceLevel }),
      ...(s.usualBudgetPerPersonPaise !== undefined && { budgetRupees: Math.round(s.usualBudgetPerPersonPaise / 100) }),
    };
    if (!Object.keys(input).length) return;
    profileApi.update(customerId.current, input).then(
      ({ customer: c }) => {
        setCustomer(c);
        if (me?.kind === "own") {
          const next: Me = { ...me, input: { ...me.input, ...input } };
          saveMe(next);
          setMe(next);
        }
      },
      () => {
        /* a lost default, never a safety problem (build plan 0006, risk 2) */
      },
    );
  }
  /** "Something else": the normal home (the old nudge stays hidden too, one guess per visit). */
  function readySomethingElse() {
    track({ type: "tap", name: "ready_something_else" });
    hideReady();
    hideNudge();
  }

  // ---------- Round 8: the door moment and taste notes ----------
  function loadDishIndex() {
    loadCatalogue(customerId.current).then(
      (cat) => {
        const idx: Record<string, { name: string; diet: Diet } & DishFacts> = {};
        for (const r of cat.restaurants)
          for (const d of r.dishes)
            idx[d.id] = { name: d.name, diet: d.diet, description: d.description, spiceLevel: d.spiceLevel, serves: d.serves, rating: (d as { rating?: number }).rating, allergens: d.allergens };
        setDishIndex(idx);
      },
      () => {},
    );
  }
  // Round 12: the moments' food line and the bill's diet marks read the menu (descriptions, heat, portions).
  const dishIndexWanted = !!first || (!!ready && ready !== "loading") || msgs.some((m) => m.kind === "confirm");
  useEffect(() => {
    if (dishIndexWanted && customer && !Object.keys(dishIndex).length) loadDishIndex();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishIndexWanted, customer]);
  const factsOf = (dishId: string): DishFacts | undefined => dishIndex[dishId];
  function openDoor(orderId: string) {
    track({ type: "tap", name: "door_open" });
    setDoor(orderId);
    loadDishIndex();
    if (!orders[orderId])
      api.order(orderId, customerId.current).then(
        (r) => setOrders((all) => ({ ...all, [orderId]: r.order })),
        () => setDoor(null),
      );
  }
  async function answerDoor(orderId: string, answer: DoorAnswer) {
    const r = await r8.door(customerId.current, orderId, answer);
    setDoorAnswers((all) => ({ ...all, [orderId]: { kind: answer.kind, reason: answer.kind === "not_for_me" ? answer.reason : undefined } }));
    setOrders((all) => (all[orderId] ? { ...all, [orderId]: { ...all[orderId]!, doorAnswer: { kind: answer.kind, at: nowIso() } } } : all));
    if (r.note) setNotes((n) => (n ? [r.note!, ...n.filter((x) => x.id !== r.note!.id)] : n));
    return r;
  }
  async function quoteAgain(o: Order): Promise<number> {
    const r = await shopApi.quote(customerId.current, o.restaurantId, o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
    return r.bill.grandTotalPaise;
  }
  async function doorOrderAgain(o: Order) {
    setDoor(null);
    const ok = await checkoutLines(o.restaurantId, o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), "door", {
      echo: `Order again from ${o.restaurantName}`,
      // Pre-credit, like every "than last time": a credit used on that order is not what the meal cost.
      comparePaise: o.bill.grandTotalPaise + (o.bill.creditPaise ?? 0),
    });
    if (ok) metric({ type: "reorder", via: "delivered" });
  }
  function loadNotes() {
    r8.notes(customerId.current).then((r) => setNotes(r.notes), () => setNotes((n) => n ?? []));
    loadDishIndex();
  }
  /** Delete is instant on screen; the server catches up (a failure puts the note back). */
  async function deleteNote(id: string) {
    const before = notes;
    track({ type: "tap", name: "note_delete" });
    setNotes((n) => (n ? n.filter((x) => x.id !== id) : n));
    try {
      const r = await r8.deleteNote(customerId.current, id);
      setNotes(r.notes);
    } catch {
      setNotes(before);
      setSaid("Couldn't delete that. Try again.");
    }
  }

  /** Tap the hero or a row: its trust sheet (it never selects). The catalogue adds distance, descriptions and sample reviews. */
  function openTrust(msgId: string, card: OptionCard) {
    track({ type: "tap", name: "dish_details", detail: card.headline });
    setTrust({ msgId, optionId: card.optionId, restaurant: undefined });
    loadCatalogue(customerId.current).then(
      (cat) => setTrust((cur) => (cur && cur.optionId === card.optionId ? { ...cur, restaurant: cat.restaurants.find((r) => r.id === card.restaurant.id) ?? null } : cur)),
      () => setTrust((cur) => (cur && cur.optionId === card.optionId ? { ...cur, restaurant: null } : cur)),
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
  async function finishSetup(a: FirstAnswer) {
    // The one question's answer, always explicit. Area defaults on the server (most kitchens in range).
    const input: ProfileInput = { diet: a.diet, allergens: a.allergens };
    const { customer: c } = await profileApi.create(input);
    const next: Me = { kind: "own", customerId: c.id, input: { ...input, area: c.address.area } };
    saveMe(next);
    setMe(next);
    metric({ type: "setup_done", answer: a.diet === "non_veg" && !a.allergens.length ? "nothing" : "chose", allergenCount: a.allergens.length });
    track({ type: "tap", name: "setup_done", detail: `${a.diet} · ${a.allergens.length} allergies` });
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
      sessionStorage.removeItem(READY_DISMISSED);
    } catch {
      /* ignore */
    }
    setCartState(null);
  }
  /** A customer who was never asked (a deep link): the same question, saved to their profile. */
  async function confirmAllergies(a: FirstAnswer) {
    const { customer: c } = await profileApi.update(customerId.current, { diet: a.diet, allergens: a.allergens });
    track({ type: "tap", name: "allergies_confirmed", detail: `${a.allergens.length} allergies` });
    setCustomer(c);
    setConfirmNeeded(false);
    loadReady(c.id);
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
    if ((nudge !== "loading" && ready !== "loading") || needsSetup) return;
    const t = setTimeout(() => setNudgeSlow(true), 1500);
    return () => clearTimeout(t);
  }, [nudge, ready, needsSetup]);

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

  // ---------- Auto-scroll: one deliberate move per turn ----------
  // A turn starts with the customer's words. When they are sent, and again when the answer lands,
  // the stage brings that line to just under the top bar, so "your words" and the headline read
  // together and nothing slides under the bar. Busy/slow changes alone never move the page, and
  // the page only ever moves down to show something new (never yanked back up).
  const seen = useRef(0);
  const turnStart = useRef<string | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fresh = msgs.slice(seen.current);
    seen.current = msgs.length;
    if (!fresh.length) return;
    let you: Msg | undefined;
    for (const m of fresh) if (m.kind === "you") you = m;
    if (you) turnStart.current = you.id;
    const anchorId = turnStart.current && msgs.some((m) => m.id === turnStart.current) ? turnStart.current : fresh[0]!.id;
    // The answer has landed: the next update (a tracking surface, a tap) starts from itself.
    if (!you && !busy) turnStart.current = null;
    const target = el.querySelector(`[data-mid="${anchorId}"]`) as HTMLElement | null;
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = (document.querySelector(".app > .top") as HTMLElement | null)?.getBoundingClientRect().bottom ?? 64;
    const clear = Math.max(bar, el.getBoundingClientRect().top) + 8;
    const to = Math.min(el.scrollTop + target.getBoundingClientRect().top - clear, el.scrollHeight - el.clientHeight);
    if (to > el.scrollTop + 1) el.scrollTo({ top: to, behavior: reduce ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs]);

  // ---------- Round 9: first food on screen (funnel step 3), once per customer on this phone ----------
  const customerRef = useRef(customer);
  customerRef.current = customer;
  function firstFoodShown(via: "hero" | "chat") {
    const c = customerRef.current;
    if (!c || c.orderHistory.length > 0) return;
    try {
      if (localStorage.getItem(FIRST_FOOD) === c.id) return;
      localStorage.setItem(FIRST_FOOD, c.id);
    } catch {
      /* private mode: may count twice, never breaks */
    }
    metric({ type: "first_food_shown", via });
  }
  useEffect(() => {
    if (first && customer && msgs.length === 0 && !needsSetup && !confirmNeeded) firstFoodShown("hero");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, customer, needsSetup, confirmNeeded]);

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
      // Round 12 §4.6: an answer about a dish the customer can order shows that dish as a card, with its
      // chips under it and Order pinned. "Don't know", blocked or not near them: just the answer.
      const orderable = reply.answer && !hasCards && !reply.answer.blocked && reply.answer.verdict !== "unknown" && reply.actions?.some((a) => a.input?.type === "order_dish");
      const dishMsgId = orderable ? mid() : undefined;
      // ---------- Round 13: the thread (decision 0010, spec round13) ----------
      const r13 = reply as Reply13;
      const all = msgsRef.current;
      const cur = threadRef.current;
      const more = !!reply.options?.length && isMoreBatch(r13, cur, all, lastRequest.current);
      const pointed = r13.highlight ? findCard(all, r13.highlight) : undefined;
      const close = closeOf(r13);
      // §6: a quantity change ("Make it 2") updates the same well in place, never a second close.
      const fcur = focusRef.current;
      const sameWell = close && fcur?.kind === "close" ? all.find((m): m is Extract<Msg, { kind: "close" }> => m.id === fcur.msgId && m.kind === "close" && m.close.dishId === close.dishId) : undefined;
      const isAsk = r13.kind === "ask" || (!hasCards && !pointed && !close && !reply.answer && /\?\s*$/.test(reply.text.trim()) && (reply.suggestions?.length ?? 0) >= 3 && !cur);
      const nextThread = more ? cur : threadFrom(r13, cur, reply.options?.length ? reply : undefined);
      const optsId = reply.options?.length ? mid() : undefined;
      const closeId = close ? (sameWell?.id ?? mid()) : undefined;
      const mentionId = pointed && !sameWell ? mid() : undefined;
      // A "more" batch has no serif line: the divider is its header (spec §2).
      if (words && !more) out.push({ kind: "agent", text: reply.answer || pointed || close ? words : firstSentence(words, hasCards), rid, request: requestLabel.current });
      if (pointed && mentionId && !sameWell) out.push({ id: mentionId, kind: "mention", srcMsgId: pointed.msgId, card: pointed.card, ring: true });
      if (close && closeId && sameWell) patch(closeId, "close", (m) => ({ close: { ...m.close, qty: close.qty, totalPaise: close.totalPaise, eta: close.eta, quoteId: close.quoteId, line: close.line, with: close.with, movedToPaise: undefined } }));
      else if (close && closeId) {
        out.push({ id: closeId, kind: "close", close: { ...close, area: customer?.address.area } });
        loadCloseFacts(closeId, close);
      }
      if (orderable && reply.answer && dishMsgId) {
        out.push({ id: dishMsgId, kind: "dish", dishId: reply.answer.dishId, restaurantId: reply.answer.restaurantId, actions: reply.actions, quote: { state: "loading" } });
        loadDishCard(dishMsgId, reply.answer.dishId, reply.answer.restaurantId);
      }
      if (reply.answer) metric({ type: "dish_question", kind: reply.answer.kind, resolved: true });
      if (dietNote && words !== said) out.push({ kind: "allergy", text: dietNote.trim() });
      // The results' own promise line ("All 7 are veg and peanut-free. Checked.") says it for every option.
      if (reply.filtered && hasCards && !(reply.options?.length && promiseLine(reply.options))) out.push({ kind: "allergy", text: reply.filtered });
      if (reply.options?.length && optsId) {
        const n = reply.options.length;
        const short = !!r13.more && n < r13.more.requested;
        out.push({
          id: optsId,
          kind: "options",
          cards: reply.options,
          budgetPaise: fromText ? budgetFrom(lastRequest.current) : undefined,
          ask: lastRequest.current || undefined,
          tweaks: reply.tweaks,
          took: reply.took,
          via: viaNext.current,
          threadId: nextThread?.id,
          batch: more ? `${n} more ${plural(cur?.noun, n)}${short ? " · that's all" : ""}` : undefined,
        });
        firstFoodShown("chat");
        if (more) setLiveSaid(`${n} more ${plural(cur?.noun, n)} added.`);
      }
      viaNext.current = undefined;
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
        metric({ type: "bill_opened", first: !!reply.confirmation.firstBill });
        // Round 13 §6: the close said a number; if the bill moved, the close well shows it struck through.
        if (prev !== undefined && prev !== total) {
          const f = focusRef.current;
          if (f?.kind === "close") patch(f.msgId, "close", (m) => ({ close: { ...m.close, movedToPaise: total } }));
        }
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

      // Round 13 §7: every reply ends with 2–3 chips (a guiding question: up to 4), in the reply, never pinned.
      if (!reply.confirmation) {
        const chips = chipsFor(r13, { isAsk, close: !!close, orderable: !!orderable, thread: nextThread, more, exhausted: !!r13.more && r13.more.added < r13.more.requested });
        const host = [...out].reverse().find((x) => x.kind === "agent" || x.kind === "options" || x.kind === "mention" || x.kind === "close" || x.kind === "dish");
        if (host && chips.length) host.chips = chips;
      }
      push(...out);

      // The thread and the focus (spec §1 rule 6: the primary always follows the current focus).
      const sameThread = !!nextThread && !!cur && nextThread.id === cur.id;
      const exhausted = r13.more
        ? r13.more.added < r13.more.requested
        : /\bthat'?s (all|every)\b/i.test(reply.text) || (sameThread && !reply.options?.length ? !!cur?.exhausted : false);
      setThread(nextThread ? { ...nextThread, changed: changedFacet(cur, nextThread), exhausted } : null);
      if (pointed) {
        // One ringed card at a time.
        setMsgs((prev) => prev.map((m) => (m.kind === "options" && (m.ring || m.id === pointed.msgId) ? { ...m, ring: m.id === pointed.msgId ? pointed.card.optionId : undefined } : m)));
        setLiveSaid(`Recommended: ${nameOf(pointed.card)}, ${rupees(close?.totalPaise ?? pointed.card.bill.grandTotalPaise)}.${document.querySelector(`[data-option="${pointed.card.optionId}"]`) ? " Highlighted in the list." : ""}`);
      }
      // The close wins the primary: its ₹ is the quote the bill will use (Steve's call 5).
      if (close && closeId) {
        setFocus({ kind: "close", msgId: closeId });
        if (!pointed) setLiveSaid(`Your order: ${rupees(close.totalPaise!)} all-in.`);
      } else if (pointed) {
        setFocus({ kind: "card", msgId: pointed.msgId, optionId: pointed.card.optionId });
      } else if (reply.options?.length && optsId && !more) {
        setFocus({ kind: "hero", msgId: optsId });
        setMsgs((prev) => (prev.some((m) => m.kind === "options" && m.ring) ? prev.map((m) => (m.kind === "options" && m.ring ? { ...m, ring: undefined } : m)) : prev));
      } else if (isAsk || r13.kind === "fresh" || !nextThread || (cur && nextThread.id !== cur.id && !hasCards)) {
        setFocus({ kind: "none" });
      }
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
      if (input.type === "text" && !firstMessageSent.current) {
        firstMessageSent.current = true;
        metric({ type: "first_message" });
      }
      requestLabel.current =
        input.type === "text"
          ? input.text
          : input.type === "choose_option"
            ? "(tapped This one)"
            : input.type === "reorder_usual"
              ? "(Yes on the usual)"
              : input.type === "tweak"
                ? `(tweak: ${input.tweak})`
                : input.type === "took"
                  ? "(edited I took)"
                  : input.type === "first_picks"
                    ? "(Something else on the first plate)"
                    : input.type === "order_dish"
                      ? "(Order this, after an answer)"
                      : input.type === "similar"
                        ? `(similar: ${input.tweak ?? "like it"})`
                        : "(removed a dish from a card)";
      sentAt.current = Date.now();
      clearChips();
      // Round 11: any other input ends the undo window and the run of "Not this".
      setUndo(null);
      setDismissStreak(0);
      setBusy(true);
      const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
      try {
        if (!navigator.onLine) throw new ApiFailure(0, "network", "Offline");
        await tellFresh();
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

  // ---------- Round 11: quick answers to dish questions (decision 0007 §1, spec §7) ----------
  /** A voice question is answered out loud too: the short first sentence only (decision 0008). */
  function speakAnswer(text: string) {
    const line = text.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || text;
    setSpeaking(speak(line, "en-IN", () => setSpeaking(false)));
  }
  /** Where an answer about this dish shows: the open sheet, its pick on screen, or the home moment. */
  function answerSpot(dishId: string): { key: string; msgId?: string; optionId?: string } | null {
    const list = msgsRef.current;
    if (trust) {
      const m = list.find((x): x is Extract<Msg, { kind: "options" }> => x.id === trust.msgId && x.kind === "options");
      const c = m?.cards.find((x) => x.optionId === trust.optionId);
      if (c?.dishes.some((d) => d.dishId === dishId)) return { key: `sheet:${c.optionId}` };
    }
    if (live) {
      const c = live.cards.find((x) => x.dishes.some((d) => d.dishId === dishId));
      if (c) return { key: `opt:${c.optionId}`, msgId: live.id, optionId: c.optionId };
    }
    if (home && (firstNow?.lines.some((l) => l.dishId === dishId) || readyNow?.lines.some((l) => l.dishId === dishId))) return { key: `first:${dishId}` };
    return null;
  }
  /**
   * Ask about a dish. `key` is the well that shows "thinking" (a chip, the sheet, the first plate); the answer
   * goes next to the dish it turned out to be about. Not a dish answer (a request): it joins the conversation.
   */
  async function askDish(text: string, opts: { key?: string; focus?: ChatFocus; viaVoice?: boolean; via: "chip" | "typed" | "voice" }) {
    const { key, focus, viaVoice = false } = opts;
    if (opts.via === "chip") track({ type: "request", text, via: "chip" });
    setUndo(null);
    setDismissStreak(0);
    if (key) setAnswers((a) => ({ ...a, [key]: { state: "thinking", q: text } }));
    else {
      setBusy(true);
      if (viaVoice) setVoiceTurn(true);
    }
    requestLabel.current = text;
    sentAt.current = Date.now();
    try {
      const input: ChatInput = { type: "text", text, ...(focus && { focus }) };
      await tellFresh();
      const res = await api.chat(customerId.current, conversationId.current, input, GIVE_UP_MS);
      conversationId.current = res.conversationId;
      const r = res.reply;
      const spot = r.answer ? answerSpot(r.answer.dishId) : null;
      // Counted here when it stays next to the dish or found no dish; renderReply counts the rest.
      if (!r.answer || spot) metric({ type: "dish_question", kind: r.answer?.kind ?? "unknown", resolved: !!r.answer });
      if (key && spot?.key !== key) setAnswers((a) => ({ ...a, [key]: undefined }));
      if (r.answer && spot) {
        track({ type: "reply", kind: "text", options: 0, text: r.text, request: text, ms: Date.now() - sentAt.current, replyId: "" });
        setAnswers((a) => ({ ...a, [spot.key]: { state: "done", q: text, text: r.text, answer: r.answer, actions: r.actions } }));
        if (spot.msgId && spot.optionId && spot.key !== key) {
          // Typed or spoken: bring that pick into view and mark it for a moment so the eye finds it.
          const { msgId, optionId } = spot;
          patch(msgId, "options", () => ({ flash: optionId }));
          setTimeout(() => patch(msgId, "options", (o) => (o.flash === optionId ? { flash: undefined } : {})), 2000);
          requestAnimationFrame(() =>
            document.querySelector(`[data-option="${optionId}"]`)?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
          );
        }
        if (viaVoice) speakAnswer(r.text);
        return;
      }
      // Not on screen (or not an answer): the conversation, like any other turn.
      clearChips();
      push({ kind: "you", text, state: "sent" });
      byVoiceNext.current = viaVoice;
      renderReply(r, true);
    } catch {
      if (key) setAnswers((a) => ({ ...a, [key]: { state: "error", q: text } }));
      else push({ kind: "you", text, state: "sent" }, { kind: "agent", tone: "error", text: "I can't reach the kitchen right now.", action: { label: "Try again", kind: "send", text } });
    } finally {
      if (!key) {
        setBusy(false);
        setVoiceTurn(false);
        voice.clear();
        if (restoreVoice.current) {
          restoreVoice.current = false;
          setTypeMode(false);
        }
      }
    }
  }
  const closeAnswer = (key: string) => setAnswers((a) => ({ ...a, [key]: undefined }));

  // ---------- Round 12 §4.6: the dish an answer was about, as a card ----------
  /** The menu's words (catalogue) and a fresh quote for one portion: the card's ₹ and time. */
  function loadDishCard(msgId: string, dishId: string, restaurantId: string) {
    loadCatalogue(customerId.current).then(
      (cat) => {
        const r = cat.restaurants.find((x) => x.id === restaurantId);
        const d = r?.dishes.find((x) => x.id === dishId);
        // Belt and braces with answer.blocked: a dish hidden for this customer, or sold out, never gets a card or Order.
        if (!r || !d || d.hiddenFor || !d.available) return patch(msgId, "dish", () => ({ gone: true }));
        patch(msgId, "dish", () => ({
          info: { name: d.name, restaurantName: r.name, diet: d.diet, description: d.description, spiceLevel: d.spiceLevel, serves: d.serves, rating: (d as { rating?: number }).rating, allergens: d.allergens, photo: d.photo },
        }));
      },
      () => patch(msgId, "dish", () => ({ gone: true })),
    );
    shopApi.quote(customerId.current, restaurantId, [{ dishId, qty: 1 }]).then(
      (q) => patch(msgId, "dish", () => ({ quote: { state: "ok", bill: q.bill, eta: q.eta } })),
      () => patch(msgId, "dish", () => ({ quote: { state: "error" } })),
    );
  }
  /** Round 13 §6: the close well's names, diet and allergens from the menu. The ₹ stays the quote's. */
  function loadCloseFacts(msgId: string, c: CloseView) {
    loadCatalogue(customerId.current).then(
      (cat) => {
        const r = cat.restaurants.find((x) => x.id === c.restaurantId);
        const d = r?.dishes.find((x) => x.id === c.dishId);
        if (!r || !d) return;
        patch(msgId, "close", (m) => ({ close: { ...m.close, name: m.close.name ?? d.name, kitchen: m.close.kitchen ?? r.name, diet: d.diet, allergens: d.allergens } }));
      },
      () => {},
    );
  }
  /** "Not this" or "Other kitchens" on the answer card: the same dish from the next kitchens, ranked. */
  function otherKitchens(m: Extract<Msg, { kind: "dish" }>, via: "not_this" | "other_kitchens") {
    track({ type: "tap", name: `dish_card_${via}` });
    patch(m.id, "dish", () => ({ gone: true }));
    const name = m.info?.name;
    void send({ type: "text", text: name ?? "Something else" });
  }
  /** "Order · ₹X" on the answer card: one portion, the same as the quote on screen. Opens the bill, never pays. */
  function orderDishCard(m: Extract<Msg, { kind: "dish" }>) {
    track({ type: "tap", name: "dish_card_order" });
    sourceNext.current = "chat";
    void send({ type: "order_dish", dishId: m.dishId, qty: 1 });
  }
  /** An answer's chip: structured input goes as is (a tap is never re-parsed); "See dish details" opens it. */
  function runReplyAction(a: ReplyAction, echo?: string) {
    track({ type: "tap", name: "reply_action", detail: a.label });
    if (a.open) {
      const c = live?.cards.find((x) => x.dishes.some((d) => d.dishId === a.open!.dishId));
      if (live && c) return openTrust(live.id, c);
      setTrust(null);
      return openExplore({ tab: "browse", restaurantId: a.open.restaurantId }, "answer");
    }
    if (a.input) {
      setTrust(null);
      if (a.input.type === "order_dish") sourceNext.current = "chat";
      // Words a customer would say echo; "Order this" is a control and opens the bill instead.
      void send(a.input, a.input.type === "order_dish" ? undefined : echo);
    }
  }

  // ---------- Round 11: "Not this", a fresh pick in the same slot, and Undo (decision 0007 §2, spec §5) ----------
  async function dismissPick(msgId: string, card: OptionCard, via: DismissVia, wasHero: boolean) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "options" }> => x.id === msgId && x.kind === "options");
    if (!m) return;
    track({ type: "tap", name: "pick_dismissed", detail: `${via} · ${wasHero ? "hero" : "row"}` });
    closeAnswer(`opt:${card.optionId}`);
    const el = document.querySelector<HTMLElement>(`[data-option="${card.optionId}"]`);
    if (el && via !== "swipe") el.dataset.leaving = "";
    const slot = m.cards.findIndex((c) => c.optionId === card.optionId);
    const started = Date.now();
    let r: AgentReply;
    try {
      const res = await api.chat(customerId.current, conversationId.current, { type: "dismiss", optionId: card.optionId }, GIVE_UP_MS);
      conversationId.current = res.conversationId;
      r = res.reply;
    } catch {
      // Nothing changed: the pick comes back where it was.
      if (el) {
        delete el.dataset.leaving;
        const body = el.querySelector<HTMLElement>(".res-hero, .res-row");
        if (body) {
          body.style.transform = "";
          body.style.opacity = "";
        }
      }
      setLiveSaid("Couldn't remove that just now. Try again.");
      return;
    }
    // Let the slide-out finish before the new pick slides into the same slot.
    const wait = 200 - (Date.now() - started);
    if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
    const next = r.options?.[0];
    patch(msgId, "options", (o) => {
      const cards = [...o.cards];
      const i = cards.findIndex((c) => c.optionId === (r.replaces ?? card.optionId));
      if (i < 0) return {};
      if (next) cards[i] = next;
      else cards.splice(i, 1);
      return {
        cards,
        fresh: next?.optionId,
        heroNote: wasHero && (o.sort ?? "best") === "best" ? "Another good fit" : o.heroNote,
        ended: !next || o.ended,
        endActions: !next ? r.actions : o.endActions,
      };
    });
    metric({ type: "dismissed", replaced: !!next });
    if (!next) track({ type: "tap", name: "pool_exhausted" });
    setDismissStreak((n) => n + 1);
    const name = nameOf(card);
    setUndo({ key: Date.now(), msgId, card, replacementId: next?.optionId, heroNote: m.heroNote, text: `Removed ${name}` });
    undoSlot.current = slot;
    setLiveSaid(`Removed ${name}.${next ? ` Showing ${nameOf(next)} instead.` : ""} Undo is available.`);
    if (!next && m.cards.length <= 1) {
      // Every pick refused: the way forward is to say what they'd like (the mic pulses once).
      setMicPulse(true);
      setTimeout(() => setMicPulse(false), 1400);
    }
  }
  const undoSlot = useRef(0);
  async function undoDismiss() {
    const u = undo;
    if (!u) return;
    setUndo(null);
    track({ type: "tap", name: "pick_dismiss_undone" });
    let r: AgentReply;
    try {
      const res = await api.chat(customerId.current, conversationId.current, { type: "undo_dismiss", optionId: u.card.optionId }, GIVE_UP_MS);
      conversationId.current = res.conversationId;
      r = res.reply;
    } catch {
      setLiveSaid("Couldn't undo that just now.");
      return;
    }
    const back = r.options?.[0];
    if (!back) {
      setLiveSaid(r.text);
      return;
    }
    patch(u.msgId, "options", (o) => {
      const cards = o.cards.filter((c) => c.optionId !== back.optionId);
      const gone = r.replaces ?? u.replacementId;
      const i = gone ? cards.findIndex((c) => c.optionId === gone) : -1;
      if (i >= 0) cards[i] = back;
      else cards.splice(Math.min(undoSlot.current, cards.length), 0, back);
      return { cards, fresh: undefined, heroNote: u.heroNote, ended: false, endActions: undefined };
    });
    metric({ type: "undo_dismiss" });
    setDismissStreak((n) => Math.max(0, n - 1));
    setLiveSaid(`${nameOf(back)} is back.`);
  }
  /** "Something else" on the results: a different set under the same rules. */
  function resultsSomethingElse() {
    track({ type: "tap", name: "results_something_else" });
    track({ type: "request", text: "Something else", via: "chip" });
    // Round 12 §3: a button tap is not a user turn (no echo bubble); only typed or said words are.
    void send({ type: "text", text: "Something else" });
  }

  // ---------- Round 13: chips, the close, the anchor and "Start fresh" ----------
  /** A reply chip: words echo as the customer's message (Steve's call 4); controls never do. */
  function tapChip(c: Chip) {
    track({ type: "tap", name: "reply_chip", detail: c.label });
    track({ type: "request", text: c.text ?? c.label, via: "chip" });
    if (c.tweak) {
      metric({ type: "tweak_used", tweak: c.tweak });
      return void send({ type: "tweak", tweak: c.tweak }, c.label);
    }
    if (c.action) return runReplyAction(c.action, c.label);
    void send({ type: "text", text: c.text ?? c.label }, c.label);
  }
  /** "Order · ₹X" on the close: the same dish and quantity; the bill must say the close's number. Never pays. */
  function orderClose(m: Extract<Msg, { kind: "close" }>) {
    track({ type: "tap", name: "close_order" });
    sourceNext.current = "chat";
    expectTotal.current = m.close.totalPaise;
    void send({ type: "order_dish", dishId: m.close.dishId, qty: m.close.qty });
  }
  /** "Show 3 more" under the list: a control, so no bubble (spec §1 rule 5). */
  function showMore() {
    track({ type: "tap", name: "show_more" });
    track({ type: "request", text: "Show me 3 more", via: "card" });
    void send({ type: "text", text: "Show me 3 more" });
  }
  /** ✕ on the anchor: the thread ends here; older turns dim; Undo within 5 s brings it all back. */
  function startFresh() {
    track({ type: "tap", name: "thread_start_fresh" });
    setSheet(null);
    const id = mid();
    setFresh({ key: Date.now(), thread, focus, pastBefore, msgId: id });
    freshPending.current = true;
    clearChips();
    push({
      id,
      kind: "agent",
      text: "Fresh start. What are you hungry for?",
      chips: [
        { label: "The usual", text: "The usual" },
        { label: "Biryani", text: "Biryani" },
        { label: "Something light", text: "Something light" },
      ].filter((c) => c.label !== "The usual" || usuals.length > 0),
    });
    setPastBefore(id);
    setThread(null);
    setFocus({ kind: "none" });
    setLiveSaid("Started fresh.");
  }
  function undoFresh() {
    const f = fresh;
    if (!f) return;
    track({ type: "tap", name: "thread_start_fresh_undone" });
    freshPending.current = false;
    setFresh(null);
    setMsgs((prev) => prev.filter((m) => m.id !== f.msgId));
    setThread(f.thread);
    setFocus(f.focus);
    setPastBefore(f.pastBefore);
    setLiveSaid("Back to where you were.");
  }
  /** "What we're looking for" -> Done: a changed dish is a new request; otherwise the same one, re-run. */
  function editThread(f: TookLine["fields"] & { dish?: string }) {
    setSheet(null);
    track({ type: "tap", name: "thread_edit" });
    const dish = f.dish?.trim();
    if (dish && dish.toLowerCase() !== (thread?.dish ?? "").toLowerCase()) {
      const words = [
        f.diet && f.diet !== "non_veg" ? f.diet : "",
        dish,
        f.budgetPaise ? `under ${rupees(f.budgetPaise)}` : "",
        f.spice ? (f.spice <= 1 ? "mild" : f.spice >= 3 ? "spicy" : "medium spicy") : "",
        f.people && f.people > 1 ? `for ${f.people}` : "",
      ].filter(Boolean).join(" ");
      return void send({ type: "text", text: words });
    }
    const { dish: _d, ...fields } = f;
    void send({ type: "took", fields });
  }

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
    metric({ type: "first_pick_accepted", source: "nudge" });
    void send({ type: "reorder_usual", usualId: n.usualId });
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
    // The agent's best pick (its first option) taken as offered: the "first pick accepted" target.
    if (m && m.cards[0]?.optionId === card.optionId) metric({ type: "first_pick_accepted", source: m.via ?? "chat" });
    if (edits && card.dishes.some((d) => (edits[d.dishId] ?? d.qty) !== d.qty)) {
      // Quantities changed on the card: price this exact cart and open its confirmation card.
      patch(msgId, "options", () => ({ chosenId: card.optionId }));
      const lines = card.dishes.map((d) => ({ dishId: d.dishId, qty: edits[d.dishId] ?? d.qty }));
      const ok = await checkoutLines(card.restaurant.id, lines, "card_edit", { viaVoice });
      if (!ok) patch(msgId, "options", () => ({ chosenId: undefined }));
      else saveTook(m?.took);
      return;
    }
    patch(msgId, "options", () => ({ chosenId: card.optionId }));
    byVoiceNext.current = viaVoice;
    const err = await send({ type: "choose_option", optionId: card.optionId });
    if (err) patch(msgId, "options", () => (err.code === "dish_unavailable" ? { chosenId: undefined, soldOutId: card.optionId } : { chosenId: undefined }));
    else saveTook(m?.took);
  }

  /** One-tap tweak under the picks: re-ranked by the agent with the same safety checks. No typing. */
  function tweak(t: Tweak) {
    track({ type: "tap", name: "tweak", detail: t });
    metric({ type: "tweak_used", tweak: t });
    void send({ type: "tweak", tweak: t });
  }
  /** "I took" Edit -> Done: the agent re-runs the last request with these fields. Nothing is saved. */
  function editTook(msgId: string, fields: TookLine["fields"]) {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "options" }> => x.id === msgId && x.kind === "options");
    setSheet(null);
    track({ type: "tap", name: "took_edit" });
    metric({ type: "tweak_used", tweak: "took_edit" });
    void send({ type: "took", fields });
  }

  /** Customer took one dish off an option card: the agent re-quotes the rest and learns from it. */
  function removeDish(card: OptionCard, dishId: string) {
    const d = card.dishes.find((x) => x.dishId === dishId);
    track({ type: "tap", name: "remove", detail: `${d?.name ?? dishId} (${card.restaurant.name})` });
    void send({ type: "remove_dish", optionId: card.optionId, dishId });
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
    patch(msgId, "confirm", () => ({ expanded: true, requoting: true, dismissed: false }));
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
    push({
      kind: "agent",
      text: "No problem. Nothing was ordered. Pick another, or say what to change.",
      chips: ["Less spicy", "Veg only", "Something light"].map((t) => ({ label: t, text: t })),
    });
  }

  // ---------- Round 3: more things to do (Explore, cart, card edits, orders, feedback) ----------
  function openExplore(v: ExploreView, from: string) {
    setShopError("");
    setExplore(v);
    track({ type: "tap", name: v.tab === "orders" ? "orders_open" : v.restaurantId ? "menu_open" : "explore_open", detail: from });
  }

  /** A hand-built cart (menu, reorder, edited card) -> confirmation card in the conversation. */
  async function checkoutLines(restaurantId: string, lines: CartLine[], source: Source, opts: { viaVoice?: boolean; inExplore?: boolean; echo?: string; comparePaise?: number; previousPaise?: number } = {}): Promise<boolean> {
    setShopBusy(true);
    setShopError("");
    try {
      const { confirmation } = await shopApi.checkout(customerId.current, restaurantId, lines);
      const total = confirmation.bill.grandTotalPaise;
      push({
        kind: "confirm",
        card: confirmation,
        state: "default",
        byVoice: opts.viaVoice,
        source,
        comparePaise: opts.comparePaise,
        // The price on the card that sent them here moved: "Total changed: ₹412 → ₹432".
        previousTotalPaise: opts.previousPaise !== undefined && opts.previousPaise !== total ? opts.previousPaise : undefined,
      });
      track({ type: "order", phase: "bill_opened", source, totalPaise: confirmation.bill.grandTotalPaise, ...orderTimes() });
      metric({ type: "bill_opened", first: !!confirmation.firstBill });
      clearChips();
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
    if (ok) {
      metric({ type: "reorder", via: "orders_list" });
      setExplore(null);
    }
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
        // Time to order: from the first message; a ready reorder or tap-only order has none, so from opening the app.
        const times = orderTimes();
        const firstOrder = res.order.firstOrder === true;
        const fromOpen = firstOrder ? msFromFirstOpen() : undefined;
        metric({
          type: "paid",
          source: cm?.source ?? "chat",
          msFromFirstMessage: times.msSinceFirstRequest ?? times.msSinceOpen,
          totalPaise: res.payment.amountPaise,
          ...(firstOrder && { firstOrder: true }),
          ...(fromOpen !== undefined && { msFromFirstOpen: fromOpen }),
        });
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
  const loadDishIndexRef = useRef(loadDishIndex);
  loadDishIndexRef.current = loadDishIndex;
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
      // One order-status surface per order (Ember): stages update it in place, the live pill carries
      // the minute-by-minute. It is placed once when the order starts, and once more at the end of the
      // conversation when the food arrives, so "How was it?" is the newest thing on screen.
      const surface = { kind: "tracking" as const, orderId: o.id, group, step, status, detail, latest: true };
      if (t.group < 0 || (step === 4 && !t.delivered)) {
        t.group = group;
        setMsgs((prev) => [
          ...prev.filter((m) => !(m.kind === "tracking" && m.orderId === o.id)),
          { id: mid(), at: nowIso(), ...surface },
        ]);
      } else {
        t.group = group;
        setMsgs((prev) =>
          prev.map((m) =>
            m.kind === "tracking" && m.orderId === o.id && m.latest && (m.step !== step || m.status !== status || m.detail !== detail)
              ? { ...m, step, status, detail, ...(m.step !== step ? { at: nowIso() } : {}) }
              : m,
          ),
        );
      }
      if (step === 4) {
        t.delivered = true;
        setActiveOrders((a) => a.filter((x) => x !== o.id));
        onArrivedRef.current(o);
        // The door moment: a calm full screen, over the tracker if it was open.
        if (!o.doorAnswer) {
          setTrackerId((cur) => (cur === o.id ? null : cur));
          setDoor(o.id);
          loadDishIndexRef.current();
        }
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
    // Ready reorder on screen: a yes opens its bill (never pays). It wins over the old nudge.
    if (!list.length && ready && ready !== "loading" && yes) return void orderReady();
    if (!list.length && first && yes) return void acceptFirst();
    if (!list.length && nudge && nudge !== "loading" && yes) return acceptNudge(viaVoice);

    // Round 11: "not this one" / "hatao" refuses the pick in view (the open sheet's, else the best one);
    // "undo" / "wapas" brings the last one back while Undo is on screen.
    const bare = t.toLowerCase().replace(/[.!?।,]/g, "").replace(/\s+/g, " ").trim();
    if (undo && /^(undo|wapas|wapas lao|bring it back|put it back)$/.test(bare)) return void undoDismiss();
    if (live && !explore && /^(no )?(not this( one)?|not that( one)?|hatao( isko| ye| yeh| ise)?|ye nahi|yeh nahi|remove (it|this( one)?))$/.test(bare)) {
      const sheetCard = trust?.msgId === live.id ? live.cards.find((c) => c.optionId === trust.optionId) : undefined;
      const target = sheetCard ?? liveCard;
      if (target) {
        setTrust(null);
        voice.clear();
        return void dismissPick(live.id, target, "voice", target.optionId === liveCard?.optionId);
      }
    }
    // Round 11: a question about a dish on screen is answered next to that dish, not as a new request.
    const homeDish = home ? (firstNow ?? readyNow)?.lines[0]?.dishId : undefined;
    if ((trust || (live && !explore) || homeDish) && looksLikeQuestion(t)) {
      voice.clear();
      const focus: ChatFocus | undefined = trust ? { optionId: trust.optionId } : homeDish ? { dishId: homeDish } : undefined;
      const key = trust ? `sheet:${trust.optionId}` : homeDish ? `first:${homeDish}` : undefined;
      return void askDish(t, { key, focus, viaVoice, via: viaVoice ? "voice" : "typed" });
    }

    if (lastCard?.kind === "confirm" && lastCard.state === "default" && yes) {
      // Spoken yes on the confirmation card: pulse Pay once. Payment is always a tap.
      push({ kind: "you", text: t, state: "sent" });
      if (lastCard.dismissed) {
        // A folded (possibly stale) bill: re-price it before Pay is live, never just pulse it open.
        voice.clear();
        return void reopenBill(lastCard.id);
      }
      patch(lastCard.id, "confirm", (c) => ({ pulse: (c.pulse ?? 0) + 1, dismissed: false }));
      voice.clear();
      return;
    }
    if (lastCard?.kind === "options" && !lastCard.chosenId) {
      // Spec §0: "the second one" opens row 2's sheet (in the order on screen); a yes with a sheet open orders it.
      const shown = sortCards(lastCard.cards, lastCard.sort ?? "best", lastCard.quotes);
      const open = shown.filter((c) => c.optionId !== lastCard.soldOutId);
      const sheetCard = trust?.msgId === lastCard.id ? open.find((c) => c.optionId === trust.optionId) : undefined;
      if (yes && (sheetCard || open.length === 1)) {
        push({ kind: "you", text: t, state: "sent" });
        voice.clear();
        setTrust(null);
        return void choose(lastCard.id, (sheetCard ?? open[0])!, viaVoice);
      }
      const n = ordinal(t);
      // By name only when it clearly means one card on screen and is not a fresh request
      // ("the cauliflower one" opens it; "korean food" or "paneer under 300" asks again).
      const named = isFreshAsk(t) ? [] : open.filter((c) => mentions(t, c));
      const pick = n ? shown[n - 1] : named.length === 1 ? named[0] : undefined;
      if (pick && pick.optionId !== lastCard.soldOutId) {
        push({ kind: "you", text: t, state: "sent" });
        voice.clear();
        return openTrust(lastCard.id, pick);
      }
      if (yes) {
        push({ kind: "you", text: t, state: "sent" }, { kind: "agent", text: "Which one? Say “the first one”, or tap it." });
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
        // A chip is a tap, not words the customer said: no echo bubble (round 12 §3).
        return void send({ type: "text", text: a.text });
      case "explore":
        return openExplore({ tab: "browse" }, "chip");
      case "retry":
        return retry();
      case "pay":
        return void pay(a.msgId);
      case "local":
        // Older saved transcripts may still carry "Good" / "Not great" chips.
        return;
    }
  }


  // ---------- Learned panel ----------
  function openLearned() {
    setSaid("");
    setSheet({ type: "learned" });
    api2030.learned(customerId.current).then((r) => setLearned(r.learned), () => {});
    loadNotes();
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
  // "This one" set is ever live. Round 13: a "more" batch is part of its thread's list, so it never
  // collapses the lists above it.
  const laterCard: boolean[] = [];
  for (let i = msgs.length - 1, seenCard = false; i >= 0; i--) {
    laterCard[i] = seenCard;
    const m = msgs[i]!;
    if ((m.kind === "options" && !m.batch) || m.kind === "confirm") seenCard = true;
  }
  const isCollapsed = (m: Msg, i: number) => (m.kind === "options" || m.kind === "confirm") && !m.expanded && laterCard[i]!;
  // Round 13 §3: after "Start fresh" the older turns stay above, dimmed, and none of their lists is live.
  const pastIdx = pastBefore ? msgs.findIndex((m) => m.id === pastBefore) : -1;
  // The live answer (the thread's newest list, nothing chosen yet), plus every "more" batch under it.
  let liveOptions = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!;
    if (m.kind === "options" && !m.batch) {
      if (i > pastIdx && !laterCard[i] && !m.chosenId && m.cards.some((c) => c.optionId !== m.soldOutId)) liveOptions = i;
      break;
    }
  }
  const live = liveOptions >= 0 ? (msgs[liveOptions] as OptionsMsg) : null;
  const liveIdx = new Set<number>();
  if (live) {
    liveIdx.add(liveOptions);
    for (let i = liveOptions + 1; i < msgs.length; i++) {
      const m = msgs[i]!;
      if (m.kind === "options" && m.batch && !m.chosenId && (!m.threadId || m.threadId === live.threadId)) liveIdx.add(i);
    }
  }
  // The latest mention keeps its ring only while its card (or its close) is the focus.
  let ringMention = -1;
  if (focus?.kind === "card" || focus?.kind === "close")
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if (m.kind === "options" && !m.batch) break;
      if (m.kind === "mention") {
        if (focus.kind === "close" || m.card.optionId === focus.optionId) ringMention = i;
        break;
      }
    }
  // "Ratings are sample data." once per thread's list, under its last batch.
  const sampleAfter = new Set<number>();
  msgs.forEach((m, i) => {
    if (m.kind !== "options") return;
    const group = msgs.filter((x, j): x is OptionsMsg => x.kind === "options" && (j === i || (!!m.threadId && x.threadId === m.threadId && (j > i ? !!x.batch : !!m.batch))));
    const later = msgs.some((x, j) => j > i && x.kind === "options" && x.batch && !!m.threadId && x.threadId === m.threadId);
    if (!later && group.some((x) => x.cards.some((c) => c.social?.rating !== undefined))) sampleAfter.add(i);
  });
  // The latest batch carries the list end ("Show 3 more", "Was this right?").
  const lastBatch = live ? Math.max(...liveIdx) : -1;
  // Round 13 §1 rule 6: the pinned primary always names the card in focus. Never a stale pick: the focus
  // must be in the live thread, or nothing is pinned.
  const focusTarget = ((): { msg: OptionsMsg; card: OptionCard } | undefined => {
    if (!live || focus?.kind === "none" || focus?.kind === "close") return undefined;
    if (focus) {
      const mi = msgs.findIndex((m) => m.id === focus.msgId);
      const m = msgs[mi];
      if (m?.kind === "options" && liveIdx.has(mi)) {
        const card = focus.kind === "card" ? m.cards.find((c) => c.optionId === focus.optionId) : sortCards(m.cards, m.sort ?? "best", m.quotes)[0];
        if (card && m.soldOutId !== card.optionId) return { msg: m, card };
      }
    }
    // The focused card left (Not this, sold out) or an older save: the thread's hero.
    const hero = sortCards(live.cards, live.sort ?? "best", live.quotes)[0];
    return hero ? { msg: live, card: hero } : undefined;
  })();
  const liveCard = focusTarget?.card;
  const focusMsg = focusTarget?.msg;
  const liveQuote = focusMsg && liveCard ? focusMsg.quotes?.[liveCard.optionId] : undefined;
  const liveTotal = liveCard ? (liveQuote?.state === "ok" ? liveQuote.bill.grandTotalPaise : liveCard.bill.grandTotalPaise) : 0;
  // The ring stays while the pointed card (or its close) is the focus; one ringed card at a time.
  const ringOf = (m: OptionsMsg) => (focus?.kind === "card" ? (focus.msgId === m.id ? m.ring : undefined) : focus?.kind === "close" ? m.ring : undefined);
  const liveSoldOut = !!focusMsg && !!liveCard && focusMsg.soldOutId === liveCard.optionId;
  // The live bill is a sheet over the conversation (Ember §8): the newest open, unpaid one.
  let billAt = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!;
    if (m.kind === "confirm" && !isCollapsed(m, i) && !m.dismissed && m.state !== "paid") {
      billAt = i;
      break;
    }
  }
  const bill = billAt >= 0 ? (msgs[billAt] as Extract<Msg, { kind: "confirm" }>) : null;
  // The cart's bill is already on screen: no second "View bill" under it.
  const cartBillOpen = msgs.some((m, i) => m.kind === "confirm" && m.source === "explore" && (m.state === "default" || m.state === "paying") && !isCollapsed(m, i) && !m.dismissed);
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
    // Round 12 §3: "Was this right?" only at the end of a results list, never after an answer or a short reply.
    if (fbAfter >= 0 && msgs[fbAfter]!.kind !== "options") fbAfter = -1;
  }
  // Round 12 §4.4: the agent's line over a results list sits on the list's header row, beside the sort.
  const headlineOf = (i: number): string | undefined => {
    const prev = msgs[i - 1];
    const m = msgs[i]!;
    return m.kind === "options" && !isCollapsed(m, i) && prev?.kind === "agent" && !prev.tone && !prev.action && !prev.replyActions?.length ? prev.text : undefined;
  };
  let lastAgent = -1;
  for (let i = msgs.length - 1; i >= 0; i--)
    if (msgs[i]!.kind === "agent") {
      lastAgent = i;
      break;
    }
  const homeHint = home && !needsSetup;
  // Listening and thinking take the stage: the food recedes, the orb comes forward (§9).
  const onStage = !needsSetup && (voice.listening || (busy && voiceTurn) || !!pending);
  const stageState: VoiceUiState = voice.listening ? "listening" : busy ? "thinking" : "idle";
  // Live order pill: the order on its way (or the one open in the tracker).
  const pillId = trackerId ?? activeOrders[activeOrders.length - 1] ?? null;
  const pillOrder = pillId ? orders[pillId] : undefined;
  const pillP = pillOrder ? progressOf(pillOrder, pillNow, speed === "fast") : null;
  // Round 12 §4.10: the pill is for when the tracker is minimised; the open tracker says it all.
  const showPill = !!pillId && !needsSetup && !trackerId && activeOrders.includes(pillId);
  const inBrowse = !!explore;
  const cartBarInBrowse = !!(explore && cart && explore.tab === "browse");
  // Results screen (spec §1): no dock; the orb moves into the order bar.
  const resultsLive = !!(live && liveCard && !explore && !needsSetup);
  // Round 8: home opens on the ready reorder; its pinned bar replaces the dock (the orb moves into it).
  const readyNow = ready && ready !== "loading" ? ready : null;
  const readyLive = !!(home && readyNow && !explore && !needsSetup);
  // Round 9: a brand-new customer's first plate (ready wins). Its pinned bar replaces the dock too.
  const firstNow = !readyNow ? first : null;
  const firstLive = !!(home && firstNow && !explore && !needsSetup && !confirmNeeded);
  const homeLoading = ready === "loading" || nudge === "loading";
  // A bill closed without paying, still the last thing on screen: never leave a near-empty stage.
  // Pin the way back to it, and "Something else" for fresh picks (same safety checks as always).
  const lastMsg = msgs[msgs.length - 1];
  const closedBill =
    !bill && !explore && !needsSetup && !confirmNeeded && lastMsg?.kind === "confirm" && lastMsg.dismissed && lastMsg.state !== "paid" && !lastMsg.expanded
      ? lastMsg
      : null;
  const closedBillLive = !!closedBill && !resultsLive && !readyLive && !firstLive;
  // Round 12 §4.6: the newest thing on screen is a dish answer's card: Order it is the pinned primary.
  const liveDish = !explore && !needsSetup && !confirmNeeded && !busy && lastMsg?.kind === "dish" && !lastMsg.gone && lastMsg.info ? lastMsg : null;
  const liveDishTotal = liveDish?.quote?.state === "ok" ? liveDish.quote.bill.grandTotalPaise : undefined;
  // Round 13 §6: the confidence close is in focus: Order · ₹ (the quote's total) is the pinned primary.
  const closeAt = focus?.kind === "close" ? msgs.findIndex((m) => m.id === focus.msgId) : -1;
  const closeMsg = closeAt > pastIdx && closeAt >= 0 && !laterCard[closeAt] ? (msgs[closeAt] as Extract<Msg, { kind: "close" }>) : null;
  const closeLive = !!(closeMsg && closeMsg.close.totalPaise !== undefined && !explore && !needsSetup && !confirmNeeded && !bill && !liveDish && !closedBillLive);
  // Nothing in focus (a guiding question, "that's all"): no primary; "Something else" stays, full width.
  const soloLive = !!(thread && !resultsLive && !closeLive && !liveDish && !closedBillLive && !readyLive && !firstLive && !bill && !explore && !needsSetup && !confirmNeeded && msgs.length > 0);
  // Round 11 (spec §3): one rounded composer replaces the dock on every conversational screen.
  const showComposer = !cartBarInBrowse;
  const browseTap = () => {
    if (explore) {
      track({ type: "tap", name: "explore_close" });
      setExplore(null);
    } else openExplore({ tab: "browse" }, "dock");
  };
  const typeTap = () => {
    if (explore) setExplore(null);
    typeInstead();
  };
  const startVoice = (mode: "tap" | "hold") => {
    track({ type: "voice", phase: "start", detail: `${mode} ${lang}` });
    setLangShown(true);
    setPending(null);
    if (explore) setExplore(null);
    if (speaking) window.speechSynthesis?.cancel();
    voice.start(mode);
  };

  // Round 11: what the live results and the home moment can do (quick answers, "Not this").
  // Round 13: every list of the live thread can be asked about and trimmed ("Not this"). Tweaks and the
  // agent's suggestions moved to the reply's chips at the end of the turn (spec §7).
  const liveProps = (lm: OptionsMsg): ResultsLive => ({
    busy,
    tweaks: [],
    onTweak: tweak,
    suggestions: [],
    onSuggest: (t: string) => {
      track({ type: "request", text: t, via: "chip" });
      sendText(t);
    },
    onDismiss: (c: OptionCard, via: DismissVia, wasHero: boolean) => void dismissPick(lm.id, c, via, wasHero),
    onAsk: (c: OptionCard, text: string) => void askDish(text, { key: `opt:${c.optionId}`, focus: { optionId: c.optionId }, via: "chip" }),
    onAnswerClose: (c: OptionCard) => closeAnswer(`opt:${c.optionId}`),
    onAction: runReplyAction,
    answers: Object.fromEntries(lm.cards.map((c) => [c.optionId, answers[`opt:${c.optionId}`]])),
    showReasons: dismissStreak >= 2,
  });
  const choice = customer ? dietChoiceOf(customer.tasteProfile) : "non_veg";
  /** The close's diet check, only when the dish's own diet proves it (decision 0007: never guessed). */
  const closeDietWord = (c: CloseView): string | undefined =>
    choice === "veg" && c.diet === "veg" ? "Veg" : choice === "egg" && c.diet && c.diet !== "non_veg" ? "Veg or egg" : undefined;
  const momentAsk = (dishId: string | undefined): MomentAsk | undefined =>
    dishId
      ? {
          answer: answers[`first:${dishId}`],
          busy,
          onAsk: (text) => void askDish(text, { key: `first:${dishId}`, focus: { dishId }, via: "chip" }),
          onAnswerClose: () => closeAnswer(`first:${dishId}`),
          onAction: runReplyAction,
        }
      : undefined;

  const doorShownOf = (orderId: string): DoorShown | undefined => doorAnswers[orderId] ?? (orders[orderId]?.doorAnswer ? { kind: orders[orderId]!.doorAnswer!.kind } : undefined);

  return (
    <div ref={appRef} className="app" data-home={home || undefined} data-typing={!showBigControl || undefined} data-pick={(live && !explore) || undefined} data-results={resultsLive || readyLive || firstLive || closedBillLive || !!liveDish || closeLive || soloLive || undefined}>
      {!needsSetup && (
        <header className="top">
          {thread && thread.facets.length > 0 && !home ? (
            <ThreadAnchor thread={thread} disabled={busy} onEdit={() => setSheet({ type: "thread" })} onClear={startFresh} />
          ) : (
            <p className="top__brand">
              New World Foods
              <br />
              (placeholder)
            </p>
          )}
          <button type="button" className="btn btn--sm top__you" onClick={openLearned} aria-label="You: your profile, orders and settings" aria-haspopup="dialog">
            You
          </button>
        </header>
      )}

      <main className="stage" ref={stageRef} role="log" aria-label="Your order with New World Foods">
        {home && (
          <div className="home">
            {homeLoading ? (
              nudgeSlow ? (
                <div className="starters">
                  <h2 className="t-display starters__q">What do you feel like?</h2>
                </div>
              ) : (
                <MomentSkeleton />
              )
            ) : readyNow ? (
              <ReadyMoment
                ready={readyNow}
                ask={momentAsk(readyNow.lines[0]?.dishId)}
                area={customer?.address.area}
                onChangeArea={() => setSheet({ type: "area" })}
                facts={Object.keys(dishIndex).length ? factsOf : undefined}
                avoid={customer?.tasteProfile.allergens}
              />
            ) : firstNow ? (
              <FirstPlateMoment
                first={firstNow}
                area={customer?.address.area}
                onChangeArea={() => setSheet({ type: "area" })}
                ask={momentAsk(firstNow.lines[0]?.dishId)}
                facts={Object.keys(dishIndex).length ? factsOf : undefined}
                avoid={customer?.tasteProfile.allergens}
              />
            ) : nudge ? (
              <ProactiveCard nudge={nudge} busy={busy} onYes={() => acceptNudge(false)} onSomethingElse={somethingElse}>
                {customer && <IdeasRail customer={customer} busy={busy} onPick={pickStarter} now={nowParam()} />}
              </ProactiveCard>
            ) : customer && lastOrder !== undefined ? (
              <Starters customer={customer} busy={busy || shopBusy} onPick={pickStarter} again={lastOrder} onAgain={orderAgain} now={nowParam()} />
            ) : (
              <StartersSkeleton />
            )}
            {me?.kind === "demo" && customer && (
              <p className="t-caption ink3 home__who">
                Trying it as {customer.name.replace(/\s*\(demo\)\s*$/i, "")}, a demo customer.{" "}
                <button type="button" className="btn--text btn--inline" onClick={startOver}>
                  Make it yours
                </button>
              </p>
            )}
          </div>
        )}

        {msgs.map((m, i) =>
          m.kind === "tracking" && !m.latest ? null : m.kind === "agent" && i + 1 < msgs.length && headlineOf(i + 1) !== undefined ? (
            // Shown on the results header below; the empty turn keeps the scroll anchor.
            <div key={m.id} className="turn turn--anchor" data-mid={m.id} data-kind={m.kind} />
          ) : (
          <div key={m.id} className="turn" data-mid={m.id} data-kind={m.kind} data-past={i < pastIdx || undefined}>
            <MessageBody
              m={m}
              latest={i === lastAgent}
              isBill={i === billAt}
              collapsed={isCollapsed(m, i) || (m.kind === "confirm" && !!m.dismissed)}
              busy={busy}
              onRetry={retry}
              onAction={run}
              onExpand={() => (m.kind === "confirm" ? void reopenBill(m.id) : patch(m.id, "options", () => ({ expanded: true })))}
              onSort={(k) => {
                track({ type: "tap", name: "sort", detail: k });
                patch(m.id, "options", () => ({ sort: k }));
              }}
              isLastOptions={m.kind === "options" && !laterCard[i]}
              onOpen={(c) => openTrust(m.id, c)}
              creditedPaise={m.kind === "tracking" ? (orders[m.orderId]?.issue?.creditPaise ?? wallet.credits[m.orderId]) : undefined}
              onTrack={m.kind === "tracking" ? () => openTracker(m.orderId) : undefined}
              onReport={reportIssue}
              door={m.kind === "tracking" ? doorShownOf(m.orderId) : undefined}
              punctual={m.kind === "tracking" && orders[m.orderId] ? punctuality(orders[m.orderId]!) : null}
              onDoor={m.kind === "tracking" ? () => openDoor(m.orderId) : undefined}
              onEditTook={() => setSheet({ type: "took", msgId: m.id })}
              resultsLive={liveIdx.has(i) && !explore && m.kind === "options" ? liveProps(m) : undefined}
              ring={m.kind === "options" ? ringOf(m) : m.kind === "mention" && i === ringMention ? m.card.optionId : undefined}
              onMention={(c) => (m.kind === "mention" ? openTrust(m.srcMsgId, c) : undefined)}
              closeDiet={m.kind === "close" ? closeDietWord(m.close) : undefined}
              closeCompact={m.kind === "close" && msgs[i - 1]?.kind === "mention" && (msgs[i - 1] as Extract<Msg, { kind: "mention" }>).card.dishes.some((d) => d.dishId === m.close.dishId)}
              onReplyAction={runReplyAction}
              headline={headlineOf(i)}
              avoid={customer?.tasteProfile.allergens}
              dishCard={
                m.kind === "dish"
                  ? { live: liveDish?.id === m.id, onNotThis: () => otherKitchens(m, "not_this"), onOther: () => otherKitchens(m, "other_kitchens") }
                  : undefined
              }
            />
            {/* Round 13 §7: the reply's chips, under its content. Only the latest reply has them. */}
            {m.chips && m.chips.length > 0 && !busy && <ReplyChips chips={m.chips} busy={busy} onChip={tapChip} label={m.kind === "agent" && /\?\s*$/.test(m.text) ? "Answers" : "Next steps"} />}
            {/* The list end moves: shown once per thread, under the latest batch only (spec §2.5). */}
            {i === lastBatch && msgs.slice(i + 1).every((x) => x.kind === "allergy") && !(m.kind === "options" && m.ended) && !thread?.exhausted && !m.chips?.some((c) => /^show \d+ more$/i.test(c.label)) && (
              <button type="button" className="res-more" disabled={busy} onClick={showMore}>
                Show 3 more
              </button>
            )}
            {i === fbAfter && fbMsg && <FeedbackRow key={fbMsg.rid} value={fbMsg.fb} onRate={(r) => rate(fbMsg.id, r)} />}
            {m.kind === "options" && !isCollapsed(m, i) && sampleAfter.has(i) && <p className="t-caption ink3 res-sample">Ratings are sample data.</p>}
          </div>
          ),
        )}
        {busy && !voiceTurn && (
          <div className="turn thinking" role="status" aria-label="Working on it">
            <Orb state="thinking" size="mini" />
            <p className="thinking__text shimmer">{slow ? "Still looking…" : "Checking what's open near you"}</p>
          </div>
        )}
      </main>

      {fresh && !undo && !explore && (
        <UndoToast key={fresh.key} text="Started fresh" onUndo={undoFresh} onDone={() => setFresh((f) => (f?.key === fresh.key ? null : f))} />
      )}
      {undo && !explore && (
        <UndoToast key={undo.key} text={undo.text} onUndo={() => void undoDismiss()} onDone={() => setUndo((u) => (u?.key === undo.key ? null : u))} />
      )}
      <p className="sr-only" aria-live="polite">
        {liveSaid}
      </p>

      <div ref={aboveRef} className="above glass-fade" data-explore={explore ? "" : undefined}>
        {cart && !explore && !cartBillOpen && <CartBar cart={cart} busy={shopBusy} onView={viewBill} />}
        {readyLive && readyNow && !voice.listening && (
          <ActionRow onElse={readySomethingElse}>
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              disabled={busy || shopBusy || offline}
              onClick={() => void orderReady()}
              aria-label={
                offline
                  ? "Offline, can't order"
                  : `${readyNow.kind === "closed_fallback" ? "Order this" : "Order again"}: ${readyNow.lines.map((l) => l.name).join(" and ")} from ${readyNow.restaurant.name}, ${rupees(readyNow.bill.grandTotalPaise)} all-in. You'll see the bill before paying.`
              }
            >
              {offline ? (
                "Offline"
              ) : shopBusy ? (
                <>
                  <Spinner /> Getting the bill…
                </>
              ) : (
                <FitLabel
                  long={`${readyNow.kind === "closed_fallback" ? "Order this" : "Order again"} · ${rupees(readyNow.bill.grandTotalPaise)}`}
                  short={`Order · ${rupees(readyNow.bill.grandTotalPaise)}`}
                />
              )}
            </button>
          </ActionRow>
        )}
        {firstLive && firstNow && !voice.listening && (
          <ActionRow onElse={firstSomethingElse} elseDisabled={busy}>
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              disabled={busy || shopBusy || offline}
              onClick={() => void acceptFirst()}
              aria-label={
                offline
                  ? "Offline, can't order"
                  : `Yes, this one: ${firstNow.lines.map((l) => l.name).join(" and ")} from ${firstNow.restaurant.name}, ${rupees(firstNow.bill.grandTotalPaise)} all-in. You'll see the bill before paying.`
              }
            >
              {offline ? (
                "Offline"
              ) : shopBusy ? (
                <>
                  <Spinner /> Getting the bill…
                </>
              ) : (
                <FitLabel long={`Yes, this one · ${rupees(firstNow.bill.grandTotalPaise)}`} short={`Yes · ${rupees(firstNow.bill.grandTotalPaise)}`} />
              )}
            </button>
          </ActionRow>
        )}
        {closedBillLive && closedBill && !voice.listening && (
          <ActionRow
            elseDisabled={busy}
            onElse={() => {
              track({ type: "tap", name: "closed_bill_something_else" });
              viaNext.current = "first_picks";
              void send({ type: "first_picks", excludeDishId: closedBill.card.lines[0]?.dishId });
            }}
          >
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              disabled={busy || shopBusy || offline}
              onClick={() => {
                track({ type: "tap", name: "closed_bill_back" });
                void reopenBill(closedBill.id);
              }}
              aria-label={offline ? "Offline, can't order" : `Back to the bill from ${closedBill.card.restaurant.name}, ${rupees(closedBill.card.bill.grandTotalPaise)} all-in. Nothing is paid until you tap Pay.`}
            >
              {offline ? (
                "Offline"
              ) : shopBusy ? (
                <>
                  <Spinner /> Getting the bill…
                </>
              ) : (
                <FitLabel long={`Back to the bill · ${rupees(closedBill.card.bill.grandTotalPaise)}`} short={`Bill · ${rupees(closedBill.card.bill.grandTotalPaise)}`} />
              )}
            </button>
          </ActionRow>
        )}
        {liveDish && !closedBillLive && !voice.listening && (
          <ActionRow onElse={resultsSomethingElse} elseDisabled={busy}>
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              disabled={busy || shopBusy || offline || liveDishTotal === undefined}
              onClick={() => orderDishCard(liveDish)}
              aria-label={offline ? "Offline, can't order" : liveDish.quote?.state === "error" ? "Couldn't get a price, can't order" : liveDishTotal === undefined ? "Getting the price" : `Order ${liveDish.info!.name} from ${liveDish.info!.restaurantName}, ${rupees(liveDishTotal)} all-in. You'll see the bill before paying.`}
            >
              {offline ? (
                "Offline"
              ) : liveDish.quote?.state === "error" ? (
                "No price yet"
              ) : liveDishTotal === undefined ? (
                <>
                  <Spinner /> Pricing it…
                </>
              ) : (
                <FitLabel long={`Order · ${rupees(liveDishTotal)}`} short={`Order · ${rupees(liveDishTotal)}`} />
              )}
            </button>
          </ActionRow>
        )}
        {resultsLive && !liveDish && !closeLive && focusMsg && liveCard && !voice.listening && (
          <ActionRow onElse={resultsSomethingElse} elseDisabled={busy}>
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              data-focus={liveCard.optionId}
              disabled={busy || liveSoldOut || liveQuote?.state === "loading" || liveQuote?.state === "error" || offline}
              onClick={() => choose(focusMsg.id, liveCard)}
              aria-label={offline ? "Offline, can't order" : liveSoldOut ? `${liveCard.headline} sold out just now` : `Order ${liveCard.headline} from ${liveCard.restaurant.name}, ${rupees(liveTotal)} all-in. You'll see the bill before paying.`}
            >
              {offline ? (
                "Offline"
              ) : liveSoldOut ? (
                "Sold out just now"
              ) : liveQuote?.state === "loading" ? (
                <>
                  <Spinner /> Updating…
                </>
              ) : (
                // Round 13: label and ₹ change together with a 160 ms crossfade when the focus moves.
                <span key={liveCard.optionId} className="xfade">
                  <FitLabel long={`Order ${orderWord(liveCard)} · ${rupees(liveTotal)}`} short={`Order · ${rupees(liveTotal)}`} />
                </span>
              )}
            </button>
          </ActionRow>
        )}
        {closeLive && closeMsg && !voice.listening && (
          <ActionRow onElse={resultsSomethingElse} elseDisabled={busy}>
            <button
              type="button"
              className="btn btn--primary actionrow__go"
              data-focus={`close:${closeMsg.close.dishId}`}
              disabled={busy || offline}
              onClick={() => orderClose(closeMsg)}
              aria-label={offline ? "Offline, can't order" : `Order ${closeMsg.close.name ?? "this"}, ${rupees(closeMsg.close.totalPaise!)} all-in. You'll see the bill before paying.`}
            >
              {offline ? (
                "Offline"
              ) : (
                <span key={closeMsg.id} className="xfade">
                  <FitLabel long={`Order · ${rupees(closeMsg.close.totalPaise!)}`} short={`Order · ${rupees(closeMsg.close.totalPaise!)}`} />
                </span>
              )}
            </button>
          </ActionRow>
        )}
        {soloLive && !voice.listening && <ActionRow onElse={resultsSomethingElse} elseDisabled={busy} />}
        {showComposer && !voice.listening && (
          <Composer
            ref={fieldRef}
            value={draft}
            onChange={setDraft}
            onSubmit={submit}
            onKeyDown={onKey}
            onMic={voiceOk ? () => startVoice("tap") : undefined}
            micPulse={micPulse}
            onBrowse={browseTap}
            browseOn={inBrowse}
            placeholder={resultsLive && live && (live.via === "first_picks" || live.ask === "Something else") ? "Say what you'd like" : undefined}
            note={
              voice.support === "denied"
                ? "Mic is off. Type, or allow it in browser settings."
                : voice.support === "unsupported" && homeHint
                  ? typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) && (navigator as unknown as { standalone?: boolean }).standalone === true
                    ? "Voice doesn't work in iPhone home-screen apps yet. Open the link in Safari to talk, or type here."
                    : "Voice isn't available in this browser, so type here."
                  : undefined
            }
          />
        )}
      </div>

      {onStage && (
        <div className="listen" data-state={stageState}>
          <div className="listen__veil" aria-hidden="true" />
          <div className="listen__top">
            {voice.listening || pending ? (
              <button
                type="button"
                className="btn btn--sm btn--glass"
                onClick={() => {
                  voice.cancel();
                  voice.clear();
                  setPending(null);
                }}
              >
                Cancel
              </button>
            ) : (
              <span />
            )}
            {langShown && (
              <button
                type="button"
                className="chip chip--glass chip--btn"
                onClick={() => setLang((l) => (l === "auto" ? "en" : l === "en" ? "hi" : "auto"))}
                aria-label={`Language: ${lang === "auto" ? "automatic" : lang === "en" ? "English" : "Hindi"}. Tap to change.`}
              >
                {lang === "auto" ? "Auto · EN + हि" : LANG_LABEL[lang]}
              </button>
            )}
          </div>
          <button
            ref={stageOrbRef}
            type="button"
            className="listen__orb"
            aria-label={voice.listening ? "Stop listening and send" : "Working on it"}
            onClick={() => voice.listening && voice.stop()}
          >
            <Orb state={stageState} size="stage" />
          </button>
          <div className="listen__words">
            <p className="t-eyebrow ink3">{voice.listening ? "Listening" : pending ? "Check this" : "Thinking"}</p>
            {heard ? (
              <button type="button" className="listen__said t-title" onClick={() => typeInstead(heard)} aria-label={`Heard: ${heard}. Tap to fix it.`}>
                {voice.final || pending?.text}
                {voice.interim && <span className="ink3"> {voice.interim}</span>}
                {voice.listening && <span className="caret" aria-hidden="true" />}
              </button>
            ) : (
              <p className="t-title ink3">{voice.listening ? "Say what you feel like…" : ""}</p>
            )}
            {busy && !pending && <p className="t-label shimmer listen__think">{slow ? "Still looking…" : "Checking what's open near you"}</p>}
            {pending && (
              <div className="listen__pending" role="status">
                <p className="t-label ink2">
                  {pending.why === "offline"
                    ? "No connection. I'll keep this."
                    : pending.tries >= 2
                      ? "It's loud there. Hold the orb close, or type."
                      : "I'm not sure I heard that right."}
                </p>
                <div className="listen__actions">
                  <button type="button" className="btn btn--solid btn--sm" onClick={() => (pending.why === "offline" && !navigator.onLine ? undefined : handleWords(pending.text, true))}>
                    {pending.why === "offline" ? "Retry" : "Send"}
                  </button>
                  <button
                    type="button"
                    className="btn btn--glass btn--sm"
                    onClick={() => {
                      setPending(null);
                      voice.clear();
                      voice.start("tap");
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </div>
          {voice.listening && <p className="t-caption ink3 listen__foot">Tap the orb when you&apos;re done, or just stop talking</p>}
        </div>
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

      {arrived && trackerId !== arrived.orderId && door !== arrived.orderId && (
        <div className="toast glass" role="alert">
          <button type="button" className="toast__open" onClick={() => (openTracker(arrived.orderId), setArrived(null))}>
            <span className="t-label">Your food is at the door.</span>
            <span className="t-caption ink3">{arrived.name}</span>
          </button>
          <button type="button" className="toast__x" aria-label="Dismiss" onClick={() => setArrived(null)}>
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

      {showPill && pillId && (
        <LivePill
          minutes={pillP ? pillP.minutesLeft : null}
          progress={pillP ? (pillP.delivered ? 1 : (Math.min(pillP.step, 2) + (pillP.step >= 2 ? pillP.route * 2 : 0)) / 4) : 0.05}
          delivered={!!pillP?.delivered}
          stage={pillP ? TRACK_STEPS[Math.min(pillP.step, TRACK_STEPS.length - 1)] : undefined}
          expanded={trackerId === pillId}
          onClick={() => {
            if (trackerId) {
              track({ type: "tap", name: "tracker_minimise" });
              setTrackerId(null);
            } else openTracker(pillId);
          }}
        />
      )}

      {door && orders[door] && (
        <DoorMoment
          key={door}
          order={orders[door]!}
          diet={dishIndex[[...orders[door]!.lines].sort((a, b) => b.lineTotalPaise - a.lineTotalPaise)[0]?.dishId ?? ""]?.diet ?? (customer?.tasteProfile.diet === "veg" ? "veg" : undefined)}
          creditedPaise={orders[door]!.issue?.creditPaise ?? wallet.credits[door]}
          onAnswer={(a) => answerDoor(door, a)}
          onReport={reportIssue}
          onQuote={() => quoteAgain(orders[door]!)}
          onOrderAgain={() => void doorOrderAgain(orders[door]!)}
          onClose={() => {
            track({ type: "tap", name: "door_close" });
            setDoor(null);
            if (arrived?.orderId === door) setArrived(null);
          }}
        />
      )}

      {bill && (
        <BillSheet
          card={bill.card}
          state={bill.state}
          previousTotalPaise={bill.previousTotalPaise}
          comparePaise={bill.comparePaise}
          byVoice={bill.byVoice}
          pulse={bill.pulse}
          requoting={bill.requoting}
          dietOf={(id) => dishIndex[id]?.diet}
          onPay={() => pay(bill.id)}
          onChange={() => changeOrder(bill.id)}
          onRefresh={() => sendText(lastRequest.current || "The usual")}
          onChangeArea={bill.card.firstBill ? () => setSheet({ type: "area", billMsgId: bill.id }) : undefined}
          onClose={() => {
            track({ type: "tap", name: "bill_close" });
            patch(bill.id, "confirm", () => ({ dismissed: true, expanded: false }));
          }}
        />
      )}

      {trust && (() => {
        const m = msgs.find((x): x is Extract<Msg, { kind: "options" }> => x.id === trust.msgId && x.kind === "options");
        const card = m?.cards.find((c) => c.optionId === trust.optionId);
        if (!m || !card) return null;
        const soldOut = m.soldOutId === card.optionId;
        return (
          <TrustSheet
            card={card}
            quote={m.quotes?.[card.optionId]}
            qtys={m.qtys?.[card.optionId]}
            restaurant={trust.restaurant}
            budgetPaise={m.budgetPaise}
            ask={m.ask}
            canOrder={!m.chosenId && !soldOut && !offline}
            busy={busy}
            chosen={m.chosenId === card.optionId}
            soldOut={soldOut}
            onQty={(dishId, n) => void cardQty(m.id, card, dishId, n)}
            onRemove={card.dishes.length > 1 ? (dishId) => (setTrust(null), removeDish(card, dishId)) : undefined}
            onMenu={() => {
              setTrust(null);
              openExplore({ tab: "browse", restaurantId: card.restaurant.id }, "option_card");
            }}
            onOrder={() => {
              setTrust(null);
              void choose(m.id, card);
            }}
            onClose={() => setTrust(null)}
            avoid={customer?.tasteProfile.allergens}
            dishAsk={{
              answer: answers[`sheet:${card.optionId}`],
              busy,
              onAsk: (text) => void askDish(text, { key: `sheet:${card.optionId}`, focus: { optionId: card.optionId }, via: "chip" }),
              onMic: voiceOk ? () => startVoice("tap") : undefined,
              onAnswerClose: () => closeAnswer(`sheet:${card.optionId}`),
              onAction: runReplyAction,
            }}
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
          notes={notes}
          dishName={(id) => dishIndex[id]?.name}
          onDeleteNote={deleteNote}
          onOrders={() => {
            setSheet(null);
            openExplore({ tab: "orders" }, "you_panel");
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === "help" && <HelpSheet onClose={() => setSheet(null)} />}
      {sheet?.type === "area" && (
        <AreaSheet current={customer?.address.area} onPick={(a) => changeArea(a, sheet.billMsgId)} onClose={() => setSheet(null)} />
      )}
      {sheet?.type === "took" &&
        customer &&
        (() => {
          const m = msgs.find((x): x is Extract<Msg, { kind: "options" }> => x.id === sheet.msgId && x.kind === "options");
          if (!m?.took) return null;
          return <TookSheet took={m.took} profileDiet={dietChoiceOf(customer.tasteProfile)} onDone={(f) => editTook(m.id, f)} onClose={() => setSheet(null)} />;
        })()}
      {sheet?.type === "thread" && customer && thread && (
        <TookSheet
          took={threadTook(thread, msgs)}
          dish={thread.dish ?? ""}
          profileDiet={dietChoiceOf(customer.tasteProfile)}
          onDone={editThread}
          onFresh={startFresh}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === "profile" && customer && (
        <ProfileSheet initial={inputOf(customer)} onSave={saveProfile} onClose={() => setSheet({ type: "learned" })} />
      )}
      {needsSetup && <FirstRunSetup onDone={finishSetup} />}
      {!needsSetup && confirmNeeded && <FirstRunSetup confirm onDone={confirmAllergies} />}
    </div>
  );
}

// ---------- Round 13 helpers (decision 0010, spec round13) ----------

type OptionsMsg = Extract<Msg, { kind: "options" }>;

/** The card a reply points at, from any list still in the transcript (newest first). */
function findCard(all: Msg[], optionId: string): { msgId: string; card: OptionCard } | undefined {
  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i]!;
    if (m.kind !== "options") continue;
    const card = m.cards.find((c) => c.optionId === optionId);
    if (card) return { msgId: m.id, card };
  }
  return undefined;
}

const MORE_WORDS = /\b(more|aur|else|other options|others)\b/i;

/**
 * A "more" batch appends under the thread's list. The agent says so (`more`, or kind "more"); an older agent
 * that doesn't is read from the words, and only when every card is new to this thread.
 */
function isMoreBatch(r: Reply13, cur: ThreadView | null, all: Msg[], said: string): boolean {
  if (!cur) return false;
  if (r.more || r.kind === "more") return !!r.options?.length;
  if (r.kind) return false;
  if (r.thread && r.thread.dishWord !== cur.dish) return false;
  if (!MORE_WORDS.test(said)) return false;
  const shown = new Set(all.flatMap((m) => (m.kind === "options" && m.threadId === cur.id ? m.cards.map((c) => c.optionId) : [])));
  return shown.size > 0 && (r.options ?? []).every((c) => !shown.has(c.optionId));
}

let threadSeq = 0;
/** The thread after this reply. The agent's `thread` wins; null clears it; a new list starts a new one. */
function threadFrom(r: Reply13, cur: ThreadView | null, list?: AgentReply): ThreadView | null {
  if (r.thread === null) return null;
  const t = r.thread;
  if (t) {
    const facets = t.facets.map(facetLabel).filter(Boolean);
    const dish = t.dishWord;
    // The same dish word is the same thread (a refine narrows it); a new one is a new thread.
    const same = !!cur && (cur.dish ?? "") === (dish ?? "");
    return { id: same ? cur!.id : `t${Date.now().toString(36)}${++threadSeq}`, facets: facets.length ? facets : dish ? [dish] : [], noun: (dish ?? "").toLowerCase(), dish, exhausted: same ? cur!.exhausted : false };
  }
  if (!list) return cur;
  // An older agent: a new list is a new thread; "I took" (first-timers) gives the facets when it is there.
  const took = list.took?.text.split(/\s*·\s*/).filter(Boolean) ?? [];
  return { id: `t${Date.now().toString(36)}${++threadSeq}`, facets: took, noun: "" };
}

/** The facet that changed on this turn (tinted for 1.2 s in the anchor). */
function changedFacet(cur: ThreadView | null, next: ThreadView): string | undefined {
  if (!cur || cur.id !== next.id) return undefined;
  return next.facets.find((f) => !cur.facets.includes(f));
}

/** The reply's chips: the agent's words first, then its actions and tweaks; 2–3 (a question: up to 4). */
function chipsFor(r: Reply13, o: { isAsk: boolean; close: boolean; orderable: boolean; thread: ThreadView | null; more: boolean; exhausted: boolean }): Chip[] {
  const max = o.isAsk ? 4 : 3;
  const list: Chip[] = [];
  const seen = new Set<string>();
  const add = (c: Chip) => {
    const k = c.label.trim().toLowerCase();
    // "Something else" is pinned; ordering is the primary's job, never a chip (spec §7).
    if (!k || seen.has(k) || k === "something else" || /^order\b/.test(k)) return;
    seen.add(k);
    list.push(c);
  };
  for (const t of r.suggestions ?? []) add({ label: t, text: t });
  // An orderable dish answer's actions live on its own card (round 12 §4.6).
  if (!o.orderable) for (const a of r.actions ?? []) if (a.input?.type !== "order_dish" && (a.input || a.open)) add({ label: a.label, action: a });
  for (const t of r.tweaks ?? []) add({ label: TWEAK_WORDS[t], tweak: t });
  if (list.length < 2 && !o.orderable) {
    // No dead ends (spec §1 rule 7): fill from the thread, or the home starters.
    const fill: Chip[] = o.thread && (r.options?.length || o.more || o.close)
      ? [{ label: "Which is best for me?", text: "Which is best for me?" }, o.exhausted ? { label: "Something different", text: "Something different" } : { label: "Show 3 more", text: "Show me 3 more" }]
      : o.thread
        ? [{ label: "Show 3 more", text: "Show me 3 more" }, { label: "Help me choose", text: "Help me choose" }]
        : [{ label: "Biryani", text: "Biryani" }, { label: "Something light", text: "Something light" }, { label: "Help me choose", text: "Help me choose" }];
    for (const c of fill) if (list.length < 2) add(c);
  }
  return list.slice(0, max);
}

/** The edit sheet's starting fields: the thread's newest "I took", else what the anchor says. */
function threadTook(t: ThreadView, all: Msg[]): TookLine {
  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i]!;
    if (m.kind === "options" && m.threadId === t.id && m.took) return m.took;
  }
  const fields: TookLine["fields"] = {};
  for (const f of t.facets) {
    const under = f.match(/under ₹\s?([\d,]+)/i);
    if (under) fields.budgetPaise = Number(under[1]!.replace(/,/g, "")) * 100;
    const n = f.match(/^for (\d+)$/i);
    if (n) fields.people = Number(n[1]);
    if (/^(mild|not spicy)$/i.test(f)) fields.spice = 1;
    else if (/^medium/i.test(f)) fields.spice = 2;
    else if (/^(spicy|hot)$/i.test(f)) fields.spice = 3;
    if (/^veg$/i.test(f)) fields.diet = "veg";
    else if (/^vegan$/i.test(f)) fields.diet = "vegan";
    else if (/^jain$/i.test(f)) fields.diet = "jain";
  }
  return { text: t.facets.join(" · "), fields, save: {} };
}

/** `?now=` (demos, tests): the clock home uses for time-of-day ideas. */
function nowParam(): Date | undefined {
  if (typeof window === "undefined") return undefined;
  const v = new URLSearchParams(window.location.search).get("now");
  const d = v ? new Date(v) : undefined;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
}

/** "Andhra one", "the Meghana's one": a restaurant or dish word, 4+ letters, in a short utterance. */
/** Words that make a typed line a new request rather than a pick from the cards on screen. */
function isFreshAsk(t: string): boolean {
  return /\b(food|something|anything|under|below|budget|for \d|for (two|three|four|five|six)|order|want|need|get me|show me|craving|veg|vegan|jain|spicy|cheap|cheaper|dinner|lunch|breakfast|snack|people|\d{2,})\b|₹/i.test(t);
}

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
 * Review r3 fix 9 / round 7: the agent's first sentence, made short for the results headline.
 * "7 fit for one, light. Best for you: …" -> "7 picks for you: light."
 * "Only one thing fits for one, under ₹400: every fee is included in the total." -> "One fits: under ₹400."
 * "Here's exactly what you asked for: every fee is included…" -> "Here's exactly what you asked for."
 * The results carry the price and what it includes, so the line doesn't repeat them.
 */
function fitsLine(text: string): string | null {
  const clean = (ask: string) => ask.trim().replace(/^for one\b,?\s*/, "").replace(/,\s*$/, "").trim();
  const many = text.match(/^(\d+) fit\b([^.]*)\./);
  if (many) {
    const ask = clean(many[2]!);
    return `${many[1]} picks for you${!ask ? "" : ask.startsWith("for ") ? ` ${ask}` : `: ${ask}`}.`;
  }
  if (/^Here's exactly what you asked for\b/.test(text)) return "Here's exactly what you asked for.";
  const m = text.match(/^(Two good fits|Only one thing fits)\b([^:]*):\s*every fee is included in the total\./);
  if (!m) return null;
  const two = m[1] === "Two good fits";
  const ask = clean(m[2]!);
  const lead = two ? "Two fit" : "One fits";
  return `${lead}${!ask ? "" : ask.startsWith("for ") ? ` ${ask}` : `: ${ask}`}.`;
}


/** "You loved it", "Not for me · too oily", "You reported a problem". */
function doorWords(d: DoorShown): string {
  if (d.kind === "loved") return "You loved it";
  if (d.kind === "not_for_me") return `Not for me${d.reason ? ` · ${reasonWords(d.reason)}` : ""}`;
  return "You reported a problem";
}

function MessageBody({
  m,
  latest,
  isBill,
  collapsed,
  busy,
  onRetry,
  onAction,
  onExpand,
  onSort,
  isLastOptions,
  onOpen,
  creditedPaise,
  onTrack,
  onReport,
  door,
  punctual,
  onDoor,
  onEditTook,
  resultsLive,
  onReplyAction,
  headline,
  avoid,
  dishCard,
  ring,
  onMention,
  closeDiet,
  closeCompact,
}: {
  m: Msg;
  /** Round 12 §4.6: what a dish answer's card can do. */
  dishCard?: { live: boolean; onNotThis: () => void; onOther: () => void };
  /** Round 12: the agent's line, shown on the results header. */
  headline?: string;
  /** The customer's own allergens (the allergy line). */
  avoid?: string[];
  /** Round 11: the live list's quick answers and "Not this". */
  resultsLive?: ResultsLive;
  onReplyAction: (a: ReplyAction) => void;
  /** Round 9: Edit on "I took: …". */
  onEditTook: () => void;
  /** The newest agent line: title size, with the orb as its speaker mark. */
  latest: boolean;
  /** This bill is open as the sheet right now. */
  isBill: boolean;
  collapsed: boolean;
  busy: boolean;
  onRetry: () => void;
  onAction: (a: Action, fromMsgId?: string) => void;
  onExpand: () => void;
  onSort: (k: SortKey) => void;
  isLastOptions: boolean;
  /** Round 13 §4: the card the agent pointed at, ringed in this list. */
  ring?: string;
  /** Round 13 §4: tap the mention: the trust sheet for that card. */
  onMention: (c: OptionCard) => void;
  /** Round 13 §6: the diet the close can say it checked. */
  closeDiet?: string;
  /** Round 13 §6: the mention right above already shows the dish. */
  closeCompact?: boolean;
  /** Tap the hero or a row: its trust sheet. */
  onOpen: (c: OptionCard) => void;
  creditedPaise?: number;
  onTrack?: () => void;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
  /** Round 8: the door-moment answer for a delivered order, when given. */
  door?: DoorShown;
  punctual?: string | null;
  onDoor?: () => void;
}) {
  switch (m.kind) {
    case "you":
      return (
        <div className="you">
          <p>
            &ldquo;{m.text}&rdquo;
            {m.state === "sending" && <span className="sr-only"> (sending)</span>}
          </p>
          {m.state === "failed" && (
            <button type="button" className="chip chip--allergy chip--btn" onClick={onRetry}>
              Not sent. Tap to retry.
            </button>
          )}
        </div>
      );
    case "agent":
      return (
        <div className="say" data-latest={latest || undefined} data-tone={m.tone} role={m.tone === "error" ? "alert" : undefined}>
          <Orb size="mini" state={m.tone === "error" ? "idle" : "speaking"} />
          <div className="say__body">
            <p aria-live={m.tone === "error" ? undefined : "polite"}>{m.text}</p>
            {m.action && (
              <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction(m.action!, m.id)}>
                {m.action.label}
              </button>
            )}
            {m.replyActions && m.replyActions.length > 0 && (
              <div className="say__actions">
                {m.replyActions.map((a) => (
                  <button key={a.label} type="button" className="chip chip--btn" disabled={busy} onClick={() => onReplyAction(a)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    case "allergy":
      return (
        <p className="chipline chipline--allergy">
          <Lock />
          {m.text}
        </p>
      );
    case "options": {
      if (collapsed) {
        const chosen = m.cards.find((c) => c.optionId === m.chosenId);
        return (
          <button type="button" className="folded" onClick={onExpand} aria-label="Show these options again">
            <span className="t-label">Options: {m.cards.map((c) => c.restaurant.name).join(", ")}</span>
            <span className="t-caption ink3">{chosen ? `Chose ${chosen.restaurant.name}` : "Tap to see them again"}</span>
          </button>
        );
      }
      const liveHere = isLastOptions && !m.chosenId;
      return (
        <>
          {m.batch && <BatchDivider label={m.batch} />}
          <ResultsList
            headline={headline}
            avoid={avoid}
            batch={!!m.batch}
            ring={ring}
            ask={m.ask}
            cards={m.cards}
            sort={m.sort ?? "best"}
            onSort={onSort}
            quotes={m.quotes}
            chosenId={m.chosenId}
            soldOutId={m.soldOutId}
            onOpen={onOpen}
            live={liveHere ? resultsLive : undefined}
            fresh={m.fresh}
            flash={m.flash}
            heroNote={m.heroNote}
            ended={m.ended}
            endActions={m.endActions}
          />
        </>
      );
    }
    case "confirm": {
      const total = m.card.bill.grandTotalPaise;
      if (m.state === "paid")
        return (
          <p className="folded folded--paid">
            <span className="t-label num">{total === 0 ? "Paid with your credit" : `Paid ${rupees(total)}`} · {m.card.restaurant.name}</span>
            <span className="t-caption ink3">Test payment · no real money moved</span>
          </p>
        );
      if (isBill)
        return (
          <p className="folded folded--quiet t-caption ink3 num">
            Bill open: {m.card.restaurant.name} · {rupees(total)}
          </p>
        );
      return (
        <button type="button" className="folded" onClick={onExpand} aria-label={`Show the bill from ${m.card.restaurant.name} again`}>
          <span className="t-label num">
            Bill: {m.card.restaurant.name} · {rupees(total)}
          </span>
          <span className="t-caption ink3">{collapsed ? "Tap to open" : ""}</span>
        </button>
      );
    }
    case "mention":
      return <MentionCard card={m.card} ring={!!ring} avoid={avoid} onOpen={() => onMention(m.card)} />;
    case "close":
      return <CloseWell close={m.close} avoid={avoid} dietWord={closeDiet} compact={closeCompact} />;
    case "dish":
      if (m.gone) return null;
      return (
        <DishAnswerCard
          info={m.info}
          quote={m.quote}
          actions={m.actions}
          dishId={m.dishId}
          avoid={avoid}
          live={!!dishCard?.live}
          busy={busy}
          onNotThis={() => dishCard?.onNotThis()}
          onOtherKitchens={() => dishCard?.onOther()}
          onAction={onReplyAction}
        />
      );
    case "tracking":
      return (
        <TrackingView
          status={m.status}
          detail={m.detail}
          step={m.step}
          at={m.at}
          onOpen={m.step < 4 ? onTrack : undefined}
          punctual={punctual}
          answered={door ? doorWords(door) : m.rated ? (m.rated === "good" ? "You liked it" : "Not great") : undefined}
          onDoor={onDoor}
        >
          {m.step >= 4 && <ReportIssue orderId={m.orderId} creditedPaise={creditedPaise} onReport={onReport} />}
        </TrackingView>
      );
  }
}
