"use client";
// The 2030 home. Round 16: an advisor, not a results page. It asks one small thing, recommends one dish with
// reasons you can check, lets you order right where you are looking, and keeps listening until you pause it.
// Every rupee is on the card, and only your Pay tap pays.
// Spec: docs/design/round16-advisor-spec.md · Contract: docs/decisions/0013-advisor.md (and 0002, 0007, 0010)
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AgentReply, CartLine, ChatBillContext, ChatFocus, ChatInput, ConfirmationCard, Customer, OptionCard, Order, Payment, ReplyAction, RestaurantCard, TookLine, Tweak, Usual } from "@newworld/orders/types";
import { api, api2030, ApiFailure, BROWSER_BACKEND, profileApi, shopApi, type DemoCustomer, type LearnedPatch, type LearnedProfile, type PastOrder, type ProfileInput } from "../../lib/api";
import { demoSpeed, loadMe, saveMe, setDemoSpeed, type DemoSpeed, type Me } from "../../lib/me";
import { firstRunSeen, markFirstRunSeen, msFromFirstOpen, orderTimes, track, trackOpen, type ReplyKind } from "../../lib/track";
import { budgetFrom, etaRange, rupees } from "../../lib/format";
import { BillSheet, TrackingView, type CardQuote, type ConfirmState } from "./parts";
import { cartLines, mergeLines } from "./mergelines";
import { nameOf, promiseLine, type DismissVia } from "./results";
import { promiseSaidIn } from "./promise";
import { TrustSheet } from "./trust";
import { inDisplayOrder, isOwnAnswer } from "./display";
import { asksAlready, barePay, hasSentence, looksLikePin, maskPin, offerOnce, payIntent, planAct, selectsCardByName, upiLine, type ActBill, type ActCard, type UpiApp } from "./act";
import { askMoreLabel, otherPicksLabel, showMoreLabel } from "./counts";
import { GREETING_ASK, greeting, greetingHello } from "./greeting";
import { MAX_SHOWN, MORE_TEXT, shownCount, tappedTarget } from "./threecards";
import { RECIPIENT_KEY, answersPayMethod, billAsksPayMethod, billIsLatest, budgetTotal, isConfirmAsk, oneTotal, waitsForCustomer, type Reply31 } from "./round31";
import { fallbackLine, heardMoney, spokenLine, spokenOr } from "./say";
import type { CatalogueRestaurant } from "../../lib/shop";
import { CartBar, Explore, cartCount, loadCatalogue, type Cart, type ExploreView } from "./explore";
import { TRACK_STEPS, Tracker, progressOf, stepOf } from "./tracker";
import { ReportIssue } from "./report";
import { creditsByOrder, support, type IssueKind, type ReportResult } from "./support";
import { HelpSheet, UpiSheet } from "./sheets";
import { LearnedSheet } from "./learned";
import type { DishFacts } from "./home";
import { canBargeIn, isYes, ordinal, speak, stopSpeaking, useVoice, type Lang, type VoiceResult } from "./voice";
import { LOOK_AFTER_MS, againLine, answerToReadback, lookLine, mayReadBack, unclearAsk } from "./voice5.ts";
import { voiceTurnFields } from "../../lib/voice-turn.ts";
import { LivePill, Lock, Orb, useKeyboardInset } from "./orb";
import { Composer, autosize } from "./composer";
import { looksLikeQuestion, UndoToast, type AnswerState } from "./answers";
import { DIET_WORDS, ProfileSheet, dietChoiceOf } from "./setup";
import { profilePatch, saidAllergens } from "./saidprofile";
import { blockOf, humanize, nameTheDish, rulesOf, type Block, type Rules } from "./blocked.ts";
import { compareCards, notAPick } from "./comparecols.ts";
import { CompareView } from "./compare";
import { isPayMoment, isRecapReply } from "./paymoment.ts";
import { TWEAK_WORDS, TookSheet } from "./first";
import { DishAnswerCard, type DishCardInfo, type DishCardQuote } from "./dishanswer";
import { RestaurantList } from "./restaurants";
import { SheetVoice } from "./sheetvoice";
import { VERSION_LABEL } from "../version";
import { DebugPanel, debugFromUrl } from "./debug";
import { markChatStarted } from "../pwa";
import { addTurnedDown, avoidIds, cardAvoided, keepCards, keepRestaurants, readTurnedDown, removeTurnedDown, turnedDownKey, turnedDownOf, withoutTurnedDown, type TurnedDown } from "./turneddown";
import { categoryOf } from "./swatch.ts";
import { AdvisorLine, HeroCard, MoodStart, RunnerRow, VoiceBar, advisorLine, moodsFor, useFocusOnce, type AdvisorLive, type BarState, type Mood } from "./advisor";
import { DoorMoment, punctuality } from "./door";
import { groupOf as cardGroupOf, mealOf, metric, partyLine, r8, reasonWords, type DoorAnswer, type NotForMeReason, type ReadyReorder, type TasteNote } from "./round8";
import type { Allergen, Diet } from "@newworld/orders/types";
import { TestCopy, useTestMode } from "./testmode";
import { CloseWell, MentionCard, ReplyChips, ThreadAnchor, closeOf, facetLabel, plural, type Chip, type CloseView, type Reply13, type ThreadView } from "./thread";

const POLL_MS = 3000;
/** While the live tracker is open, the map follows the order closely (demo speed is fast). */
const POLL_LIVE_MS = 1000;
const SLOW_MS = 8000;
const GIVE_UP_MS = 20000;
const LOW_CONFIDENCE = 0.5;
/** Browser-only build: the transcript survives a reload or the phone killing the app. */
const UI_KEY = "nw.ui.v1";
/** The Explore cart survives a reload (both builds). */
const CART_KEY = "nw.cart.v1";
/** Round 9: the customer whose first food was already counted in the funnel. */
const FIRST_FOOD = "nw.firstfood.v1";

type Action =
  | { label: string; kind: "send"; text: string }
  | { label: string; kind: "retry" }
  | { label: string; kind: "pay"; msgId: string }
  | { label: string; kind: "local"; text: string }
  | { label: string; kind: "explore" };

/** Where a confirmation card came from, for "Change" and for time-to-order in the usage log. */
type Source = "chat" | "nudge" | "explore" | "reorder" | "card_edit" | "ready" | "door" | "first_plate";

/** Round 13: every reply ends with 2–3 chips (a guiding question: up to 4; round 16 moods: up to 6). Cleared when the next turn starts. */
type Msg = { id: string; at: string; chips?: Chip[]; /** Round 16: the chips are the moods (44 high). */ moods?: boolean; /** Round 24 (0019): the offer question, shown above the chips when the line on screen does not already end with it. */ offerQ?: string } & (
  | { kind: "you"; text: string; state: "sending" | "sent" | "failed" }
  | { kind: "agent"; text: string; tone?: "error"; action?: Action; rid?: string; request?: string; replyActions?: ReplyAction[]; /** Round 23: the pre-pay recap (said with a bill or a pay act): shown in full on the bill strip. */ recap?: boolean }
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
      /** Round 16: the agent's hero (always cards[0] when set), a one-pick answer, and the N the customer asked for. */
      pick?: string;
      onePick?: boolean;
      count?: number;
      /** Round 16: how many cards of this answer are on screen (hero + runner-ups); the rest wait for "Show more". */
      shown?: number;
      /** Round 16: "Why this?" opened the hero's reasons in place. */
      whyOpen?: boolean;
      /** Round 16: the assistant line, replaced after "Not this" ("Then try the Paneer Burger."). */
      line?: string;
      /** Round 16: bumped when another card takes the hero slot (cross-fade). */
      heroKey?: string;
      /** Round 16: the agent's question after two "Not this" in a row (Too pricey · Too heavy · …). */
      askChips?: Chip[];
      /** What the customer asked for these options (a group's "Dinner for 4"). */
      ask?: string;
      /** Round 9: one-tap tweaks the agent says can still change something. */
      tweaks?: Tweak[];
      /** Round 9: "I took: …" from the customer's sentence; saved only when a card from here is taken. */
      took?: TookLine;
      /** Round 9 (older saves): these picks came from "Something else" on the first plate. */
      via?: "first_picks";
      /** Round 11: the pick that just took a refused one's slot ("New" for 4s). */
      fresh?: string;
      /** Round 11: the pick a typed or spoken question was about (pink hairline for 2s). */
      flash?: string;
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
      /** Round 23 (decision 0017 §6): these cards side by side, in this column order, under the verdict line. */
      compare?: string[];
      /** Round 24 (0019): the card the live offer ("Would you like to order the X, or shall I suggest something else?") is about: the pink pick state. */
      offerId?: string;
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
      /**
       * Round 31 review (Carmack): the agent asked to confirm a different order ("Swapped… Good to go?"). This bill is
       * over: folded for good, never paid, never re-opened, never the open bill for "pay" or the agent.
       */
      replaced?: boolean;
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
      /** Round 20 (research 0009 item 4): restaurants the customer asked for ("nearest burger place"). */
      kind: "restaurants";
      cards: RestaurantCard[];
    }
  | {
      /** Round 31: a cut form (delivery to someone else). Only in transcripts saved by that build; dropped on restore. */
      kind: "recipient";
      saved?: string;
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
  activeOrders: string[];
  tracked: [string, { group: number; delivered: boolean }][];
}

type SheetState =
  | null
  /** Round 19: `app` said by the customer ("pay with app A"): the sheet opens on that app, at the PIN step. */
  | { type: "upi"; msgId: string; payment: Payment; app?: UpiApp; /** Round 20: opened by words ("let's pay"): the strip stays on the sheet. */ byWords?: boolean }
  | { type: "help" }
  | { type: "learned" }
  | { type: "profile" }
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
type Pending = null | { text: string; why: "low" | "offline"; tries: number; /** Round 34: said back out loud; the next words answer it. */ asked?: boolean };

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
    // Round 21: nobody is asked up front, so an empty list made quietly on the first visit ("setup") is not an
    // answer: the sheet shows no "None" tick for it. A list set in the sheet or said in chat ("profile") is.
    ...(c.allergyCheck && (tp.allergens.length || c.allergyCheck.via === "profile") ? { allergens: tp.allergens } : {}),
    spiceLevel: tp.spiceLevel <= 1 ? 1 : tp.spiceLevel >= 3 ? 3 : 2,
    budgetRupees: tp.usualBudgetPerPersonPaise ? Math.round(tp.usualBudgetPerPersonPaise / 100) : null,
  };
}

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  /** Round 28: ?test=1 (kept for this tab) shows "Copy my chat" in the top bar. */
  const testMode = useTestMode();
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [draft, setDraft] = useState("");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  /** Round 23: allergies said in this chat (questions too: "is it safe for a nut allergy?"). Cards on screen that
   *  conflict are blocked at once, before (and whether or not) the profile save comes back. */
  const [chatAllergies, setChatAllergies] = useState<Allergen[]>([]);
  const chatAllergiesRef = useRef(chatAllergies);
  chatAllergiesRef.current = chatAllergies;
  const [usuals, setUsuals] = useState<Usual[]>([]);
  const [activeOrders, setActiveOrders] = useState<string[]>([]);
  const [learned, setLearned] = useState<LearnedProfile | null>(null);
  const [said, setSaid] = useState("");
  const [typeMode, setTypeMode] = useState(false);
  const [lang, setLang] = useState<Lang>("auto");
  const [pending, setPending] = useState<Pending>(null);
  const [voiceTurn, setVoiceTurn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  /** Round 16 §7: voice conversation mode. On from the first mic tap; Pause/Resume and the keyboard leave it be. */
  const [convo, setConvo] = useState(false);
  const [paused, setPaused] = useState(false);
  /** What the paused bar says ("Paused after a quiet spell"). */
  const [pausedLine, setPausedLine] = useState("");
  /** The sentence it heard (thinking) and the reply it is saying (speaking), for the bar's line. */
  const [heardLine, setHeardLine] = useState("");
  const [sayingLine, setSayingLine] = useState("");
  /** Round 20: when that line was said (epoch ms): is it about the bill now open? */
  const sayingAt = useRef(0);
  /** Round 16 §1: the mood chip tapped on the cold start, while its answer loads. */
  const [moodPicked, setMoodPicked] = useState<string | undefined>(undefined);
  /** Round 18: the big mic breathes until the first tap on it (sending anything leaves the cold start too). */
  const [micTried, setMicTried] = useState(false);
  const [explore, setExplore] = useState<ExploreView | null>(null);
  const [cart, setCartState] = useState<Cart | null>(null);
  const [shopBusy, setShopBusy] = useState(false);
  const [shopError, setShopError] = useState("");
  const [firstRun, setFirstRun] = useState(false);
  /** Who this phone is ordering as; null until known. A new visitor gets a profile quietly (round 21). */
  const [me, setMe] = useState<Me | null>(null);
  /** The quiet first-visit profile could not be made: the home says so, with a retry. */
  const [startFailed, setStartFailed] = useState(false);
  const [speed, setSpeed] = useState<DemoSpeed>("fast");
  // Round 4: live tracking, one-tap fixes, wallet, dish details, order again.
  const [orders, setOrders] = useState<Record<string, Order>>({});
  const [trackerId, setTrackerId] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<"off" | "on" | "blocked" | "unsupported">("off");
  const [arrived, setArrived] = useState<{ orderId: string; name: string } | null>(null);
  const [wallet, setWallet] = useState<{ balancePaise: number; credits: Record<string, number> }>({ balancePaise: 0, credits: {} });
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
  // Round 8: the usual (round 16: the first mood chip, "The usual · ₹324"), the door moment, taste notes.
  const [ready, setReady] = useState<ReadyReorder | null | "loading">("loading");
  const [door, setDoor] = useState<string | null>(null);
  const [doorAnswers, setDoorAnswers] = useState<Record<string, DoorShown>>({});
  const [notes, setNotes] = useState<TasteNote[] | null>(null);
  /** Dish names and diets from the catalogue: names for notes, a safe diet for the door art. */
  const [dishIndex, setDishIndex] = useState<Record<string, { name: string; diet: Diet } & DishFacts>>({});
  const firstMessageSent = useRef(false);
  // Round 11: quick answers (keyed "opt:<optionId>", "sheet:<optionId>", "first:<dishId>"), "Not this" and Undo.
  const [answers, setAnswers] = useState<Record<string, AnswerState | undefined>>({});
  const [undo, setUndo] = useState<null | { key: number; msgId: string; card: OptionCard; replacementId?: string; line?: string; text: string }>(null);
  const [dismissStreak, setDismissStreak] = useState(0);
  // Round 22 (Sahil): dishes this customer turned down, kept on this phone. Never shown again; sent on every text turn.
  const [turnedDown, setTurnedDownState] = useState<TurnedDown[]>([]);
  const turnedDownRef = useRef<TurnedDown[]>([]);
  const avoidSet = new Set(turnedDown.map((e) => e.dishId));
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
  /** Round 23: the customer's hard rules now: saved diet and allergies plus allergies said in this chat. */
  const rules: Rules | undefined = rulesOf(customer ? { allergens: customer.tasteProfile.allergens, diet: dietChoiceOf(customer.tasteProfile) } : undefined, chatAllergies);
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const avoidNow = rules?.allergens as string[] | undefined;
  const stageRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  /** Round 16: what to focus once the next render lands (the new answer's line, the new hero, the first new row). */
  const [focusSel, setFocusSel] = useState<string | null>(null);
  useFocusOnce(focusSel, () => setFocusSel(null));
  /** Round 16: a mood chip's echo waits for its answer, so the cold start stays put while it loads. */
  const lateEcho = useRef<string | undefined>(undefined);
  /** Round 16: "Why this?" is out: its reply's sentence joins the hero instead of a second card. */
  const whyNext = useRef<{ msgId: string; optionId: string } | null>(null);
  /** Round 30: the card of the newest answer the customer tapped (details or made main): "Order this" means it. */
  const tappedRef = useRef<string | null>(null);
  const started = useRef(false);
  const lowTries = useRef(0);
  /** Round 34: the recogniser's confidence for the spoken turn about to be sent (lib/voice-turn.ts). */
  const voiceConf = useRef<number | undefined>(undefined);
  /** Round 36 (0032 #10): the recogniser's raw transcript for that turn, logged by the agent apart from typed text. */
  const voiceRaw = useRef<string | undefined>(undefined);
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
  // Round 37: the debug view (?debug=1, or a tap on the version label).
  const [debugOn, setDebugOn] = useState(false);
  useEffect(() => {
    if (debugFromUrl(window.location.search)) setDebugOn(true);
  }, []);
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
  const onQuietRef = useRef<() => void>(() => {});
  const onBargeInRef = useRef<() => void>(() => {});
  const voice = useVoice({
    lang,
    onResult: (r) => onVoiceResultRef.current(r),
    onQuiet: () => onQuietRef.current(),
    onBargeIn: () => onBargeInRef.current(),
    onLevel: (l) => {
      document.querySelector<HTMLElement>(".vbar__orb")?.style.setProperty("--level", l.toFixed(3));
    },
  });
  const voiceOk = voice.support === "supported" || voice.support === "unknown";

  // ---------- Round 16 §7: voice conversation mode ----------
  // Starts on the first mic tap. After each spoken reply it listens again (300 ms, a 10 ms buzz on phones);
  // Pause stops listening and speaking at once; 20 s of quiet, leaving the tab, or opening another surface pauses.
  // Phones restart recognition per turn (voice.ts); the bar looks the same either way.
  const QUIET_MS = 20_000;
  /** Round 34: the mic opens this long after Genie stops speaking (was 300 ms): the room's echo dies first. */
  const AFTER_SPEECH_MS = 400;
  const LISTEN_MS = 20_000;
  /** When the last words, reply or resume happened: quiet is counted from here. */
  const quietSince = useRef(0);
  const sayRef = useRef<(text: string, filler?: boolean, opts?: { bill?: boolean }) => void>(() => {});
  /** Round 34: each line said gets a number; only the newest one's end clears "speaking" (a queued reply waits). */
  const sayGen = useRef(0);
  // Round 37 (decision 0033 #11): THE one place Genie speaks. Every line goes through spokenLine() (say.ts): never "₹",
  // "$", symbols or lists out loud, prices as "144 rupees", and an empty line is never spoken. The bill line alone
  // ({ bill: true }) keeps its round 31 words byte for byte.
  sayRef.current = (text: string, filler = false, opts: { bill?: boolean } = {}) => {
    const t = spokenLine(text.trim(), opts);
    if (!t) return;
    if (!filler) {
      setSayingLine(t);
      sayingAt.current = Date.now();
    }
    const gen = ++sayGen.current;
    const ok = speak(
      t,
      "en-IN",
      () => {
        if (gen !== sayGen.current) return;
        setSpeaking(false);
        quietSince.current = Date.now();
      },
      { filler },
    );
    if (ok) setSpeaking(true);
  };
  /** Round 34 (Part 5): desktop only. The customer talked over Genie: stop speaking, keep listening to them. */
  onBargeInRef.current = () => {
    track({ type: "tap", name: "voice_interrupt" });
    stopSpeaking();
    setSpeaking(false);
  };
  const pauseConvo = useCallback(
    (line = "Tap Resume or the orb to talk", keepSpeaking = false) => {
      setPaused(true);
      setPausedLine(line);
      voice.cancel();
      voice.clear();
      // Round 19: the UPI sheet stops the mic at once, but lets "Opening UPI app A…" finish.
      if (keepSpeaking) return;
      stopSpeaking();
      setSpeaking(false);
    },
    // voice.cancel / voice.clear are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  /** Listen now (inside a tap where possible: phones need the gesture for the first start). */
  function listenNow() {
    stopSpeaking();
    setSpeaking(false);
    setPaused(false);
    quietSince.current = Date.now();
    if (!voice.listening) voice.start("tap", LISTEN_MS);
  }
  onQuietRef.current = () => {
    if (convo && !paused && Date.now() - quietSince.current >= QUIET_MS) pauseConvo("Paused after a quiet spell");
  };
  // Keep listening: whenever the conversation is on and nothing else is happening, listen again.
  const otherSurface = !!(explore || trackerId || door || sheet);
  // The trust sheet (a dish's details) pauses the conversation when it opens, and never listens again on its
  // own while open; its own mic still asks one question about that dish (round 16 review).
  const trustOpen = !!trust;
  const convoLive = useRef({ convo, paused });
  convoLive.current = { convo, paused };
  useEffect(() => {
    if (trustOpen && convoLive.current.convo && !convoLive.current.paused) pauseConvo();
  }, [trustOpen, pauseConvo]);
  useEffect(() => {
    // Round 34 (Part 5): on desktop the mic stays on while Genie speaks (barge-in; the echo guard drops its own
    // words). On phones it waits until speech ends, plus 400 ms. A spoken readback ("Did you say…?") listens for
    // its answer.
    const speakingBlocks = speaking && !canBargeIn();
    const pendingBlocks = !!pending && !pending.asked;
    if (!convo || paused || voice.listening || busy || speakingBlocks || pendingBlocks || otherSurface || trustOpen || !voiceOk) return;
    const t = setTimeout(() => {
      if (Date.now() - quietSince.current >= QUIET_MS) return pauseConvo("Paused after a quiet spell");
      voice.start("tap", LISTEN_MS);
    }, AFTER_SPEECH_MS);
    return () => clearTimeout(t);
    // voice.start is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convo, paused, voice.listening, busy, speaking, pending, otherSurface, trustOpen, voiceOk, pauseConvo]);
  // Another surface opened (Browse, the tracker, the door, a sheet): pause, so the mic is never on unseen.
  const upiOpen = sheet?.type === "upi";
  useEffect(() => {
    if (convo && !paused && otherSurface) pauseConvo(upiOpen ? "Type your PIN on the keypad" : undefined, upiOpen);
  }, [convo, paused, otherSurface, upiOpen, pauseConvo]);
  // Leaving the tab or locking the phone pauses; Esc pauses (when no dialog is open).
  useEffect(() => {
    if (!convo) return;
    const hide = () => document.visibilityState === "hidden" && pauseConvo();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]')) pauseConvo();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("keydown", esc);
    };
  }, [convo, pauseConvo]);
  // A reply arrived (or failed): the quiet spell starts again from now.
  useEffect(() => {
    if (!busy) quietSince.current = Date.now();
  }, [busy]);
  /** Leave voice: the composer comes back, focused. */
  function leaveVoice() {
    track({ type: "tap", name: "voice_leave" });
    setConvo(false);
    setPaused(false);
    voice.cancel();
    stopSpeaking();
    setSpeaking(false);
    setPending(null);
    typeInstead();
  }

  /**
   * Everything pinned at the bottom (cart bar, composer or voice bar) is measured,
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
    // Round 23: service codes never reach the screen ("contains tree_nut" → "contains tree nuts").
    const items = m.map((x) => ({ id: mid(), at: nowIso(), ...(x.kind === "agent" || x.kind === "allergy" ? { ...x, text: oneTotal(humanize(x.text)) } : x) }) as Msg);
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
    // Round 37 (decision 0033 #9): "Start fresh" is a brand-new Genie conversation: nothing of the old request,
    // filters, exclusions or "more" pages can leak into it. One exception, for safety: allergies said in this chat
    // live only in the agent's conversation, so then the new conversation is opened with start_fresh and carries them
    // (r37 start_fresh `allergens`): a clean request, the same allergies.
    const old = conversationId.current;
    conversationId.current = undefined;
    const allergens = chatAllergiesRef.current;
    if (!allergens.length) return;
    try {
      const res = await api.chat(customerId.current, undefined, { type: "start_fresh", allergens } as ChatInput, GIVE_UP_MS);
      conversationId.current = res.conversationId;
    } catch {
      // Never lose an allergy: without the new conversation, stay on the old one (it still holds them).
      if (conversationId.current === undefined) conversationId.current = old;
    }
  }, []);

  // ---------- Browser-only build: what survives a reload ----------
  // Round 37 (decision 0033 #9): every app session starts a fresh Genie conversation. A reload no longer brings back
  // the transcript, the thread or the conversation id (a chat from an older build could carry state into this one);
  // only orders still on their way come back, so the live pill and the tracker keep working.
  function restoreUi(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(UI_KEY) ?? "null") as SavedUi | null;
      if (!saved || saved.customerId !== customerId.current) return;
      tracked.current = new Map(saved.tracked ?? []);
      setActiveOrders(saved.activeOrders ?? []);
    } catch {
      /* nothing to bring back */
    }
  }
  useEffect(() => {
    if (!BROWSER_BACKEND || !started.current) return;
    // Round 37: only the orders on their way are kept (see restoreUi); the chat itself never outlives the session.
    const saved: SavedUi = { customerId: customerId.current, activeOrders, tracked: [...tracked.current.entries()] };
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(saved));
    } catch {
      /* storage full: the live pill just won't survive a reload */
    }
  }, [msgs, activeOrders]);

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
    void startNew();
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
    if (BROWSER_BACKEND) restoreUi();
    // Round 22: this customer's turned-down dishes (they stay hidden across sessions).
    let td: TurnedDown[] = [];
    try {
      td = readTurnedDown(localStorage.getItem(turnedDownKey(id)));
    } catch {
      /* private mode: nothing saved */
    }
    turnedDownRef.current = td;
    setTurnedDownState(td);
    if (td.length) setMsgs((all) => pruneTurnedDown(all, new Set(td.map((e) => e.dishId))));
    api.customer(id).then(
      ({ customer: c, usuals: u }) => {
        setCustomer(c);
        setUsuals(u);
        // Round 21: no up-front question any more. A profile that was never answered (an old deep link) is
        // recorded as "nothing said" so the agent shows food; allergies come from what the customer says.
        if (!c.allergyCheck) profileApi.update(c.id, { allergens: c.tasteProfile.allergens }).then((r) => setCustomer(r.customer), () => {});
      },
      async (e: unknown) => {
        const saved = loadMe();
        if (!(e instanceof ApiFailure && e.code === "not_found")) return;
        if (!(saved?.kind === "own" && saved.customerId === id)) {
          // A demo (or ?customer=) this phone's saved state doesn't know: ask again, don't hang.
          if (saved?.customerId === id) saveMe(null);
          clearLocal();
          void startNew();
          return;
        }
        try {
          const { customer: c } = await profileApi.create(saved.input);
          saveMe({ ...saved, customerId: c.id });
          window.location.reload();
        } catch {
          void startNew();
        }
      },
    );
    loadReady(id);
    api2030.learned(id).then((r) => setLearned(r.learned), () => {});
    loadWallet();
  }

  /** The usual, freshly quoted: round 16 shows it as the first mood chip ("The usual · ₹324"), never a full screen. */
  function loadReady(id: string) {
    setReady("loading");
    r8.ready(id, new URLSearchParams(window.location.search).get("now") ?? undefined).then(
      (r) => setReady(r.ready),
      () => setReady(null),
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
  // Round 12: the bill's diet marks read the menu.
  const dishIndexWanted = msgs.some((m) => m.kind === "confirm");
  useEffect(() => {
    if (dishIndexWanted && customer && !Object.keys(dishIndex).length) loadDishIndex();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishIndexWanted, customer]);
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
    tappedRef.current = card.optionId;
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
  /**
   * Round 21 (Sahil): a new visitor lands straight on "Good evening, what are you in the mood to eat?".
   * No diet or allergy screen: the profile is made quietly as "nothing said yet", and diet and allergies
   * come from the conversation ("I'm allergic to peanuts") or the profile under You. Nothing claims a
   * check nobody asked for: with no allergy given, the bill says "No allergies mentioned".
   */
  /**
   * Round 22 (Carmack's bug): the in-page backend makes the customer only once the menu has downloaded
   * (1–3 s on 4G). One start at a time; a send made meanwhile waits for it (whenCustomer), never errors.
   */
  const starting = useRef<Promise<boolean> | null>(null);
  const newVisitor = useRef(false);
  const [firstVisit, setFirstVisit] = useState(false);
  // Round 30: the greeting reads the phone's clock after load (the page is built ahead of time, so the server's
  // hour would be wrong and would not match). A blank line holds its place for that first frame.
  const [hello, setHello] = useState<string | null>(null);
  useEffect(() => setHello(greetingHello(nowParam())), []);
  async function startNew(): Promise<boolean> {
    starting.current ??= startNewOnce().finally(() => {
      starting.current = null;
    });
    return starting.current;
  }
  /** Resolves true once this phone has a customer to order as; false if making one failed (the caller offers Retry). */
  async function whenCustomer(): Promise<boolean> {
    if (customerId.current) return true;
    if (starting.current) return (await starting.current) && !!customerId.current;
    // A first visit whose start failed: a tap or Retry tries again.
    if (newVisitor.current) return (await startNew()) && !!customerId.current;
    return false;
  }
  const whenCustomerRef = useRef(whenCustomer);
  whenCustomerRef.current = whenCustomer;
  async function startNewOnce(): Promise<boolean> {
    newVisitor.current = true;
    setFirstVisit(true);
    customerId.current = "";
    setStartFailed(false);
    try {
      const input: ProfileInput = { diet: "non_veg", allergens: [] };
      const { customer: c } = await profileApi.create(input);
      const next: Me = { kind: "own", customerId: c.id, input: { ...input, area: c.address.area } };
      saveMe(next);
      setMe(next);
      track({ type: "tap", name: "new_visitor" });
      // The funnel's first step is now the first open (it also starts "seconds from open to first paid order").
      metric({ type: "setup_shown" });
      clearLocal();
      setCustomer(c);
      boot(c.id);
      return true;
    } catch {
      setStartFailed(true);
      return false;
    }
  }
  /** Per-customer things on this phone: the transcript, the cart, a dismissed nudge. */
  function clearLocal() {
    try {
      localStorage.removeItem(UI_KEY);
      localStorage.removeItem(CART_KEY);
      localStorage.removeItem(RECIPIENT_KEY);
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
    // Round 23: the profile under You is the last word; an allergy removed there no longer blocks cards.
    setChatAllergies((prev) => prev.filter((a) => c.tasteProfile.allergens.includes(a)));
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
  /** Round 16 §1: a mood chip on the cold start. Its words go as the customer's; the echo waits for the answer. */
  function pickMood(m: Mood) {
    track({ type: "tap", name: "mood", detail: m.label });
    track({ type: "request", text: m.text, via: "chip" });
    setMoodPicked(m.label);
    lateEcho.current = m.label;
    void send({ type: "text", text: m.text }).finally(() => setMoodPicked(undefined));
  }

  // First-run note: gone after the first tap anywhere (after that tap lands, so nothing moves under it).
  useEffect(() => {
    if (!firstRun) return;
    const done = () => {
      markFirstRunSeen();
      setFirstRun(false);
    };
    document.addEventListener("click", done, { once: true });
    return () => document.removeEventListener("click", done);
  }, [firstRun]);

  // Mic denied or no support: typing becomes the home input.
  useEffect(() => {
    if (voice.support === "denied" || voice.support === "unsupported") {
      track({ type: "voice", phase: "error", detail: voice.support });
      // §7: mic denied or unsupported: no bar; the composer with today's notes.
      setConvo(false);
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
    const topOf = (node: Element) => el.scrollTop + node.getBoundingClientRect().top - clear;
    let want = topOf(target);
    // Round 18: an answer with cards has landed. Its pick and the next two must be on screen together:
    // keep "your words" on top if everything fits, else the reply line, else the hero itself.
    const answer = fresh.some((m) => m.kind === "options")
      ? ([...el.querySelectorAll(".adv")].pop() as HTMLElement | undefined)
      : fresh.some((m) => m.kind === "restaurants")
        ? ([...el.querySelectorAll(".rlist")].pop() as HTMLElement | undefined)
        : undefined;
    if (answer) {
      const above = (document.querySelector(".above") as HTMLElement | null)?.getBoundingClientRect().top ?? Infinity;
      const floor = Math.min(el.getBoundingClientRect().bottom, above) - 8;
      const rows = answer.querySelectorAll(".adv-row, .rcard");
      const last = rows[Math.min(1, rows.length - 1)] ?? answer.querySelector(".adv-slot") ?? answer;
      const need = el.scrollTop + last.getBoundingClientRect().bottom; // in scroll coordinates
      const room = floor - clear;
      const fits = (top: number) => need - top <= room + 1;
      const candidates = [want, answer.querySelector(".adv-line"), answer.querySelector(".adv-slot")].map((c) => (typeof c === "number" ? c : c ? topOf(c) : NaN)).filter((n) => !Number.isNaN(n));
      want = candidates.find((c) => c >= want - 1 && fits(c)) ?? candidates[candidates.length - 1] ?? want;
    }
    const to = Math.min(want, el.scrollHeight - el.clientHeight);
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

  // ---------- Round 19 (decision 0014): the reply's act, order by conversation up to the PIN ----------
  /** After an act "order", the agent's spoken line waits for the bill, so the total and the next step are said together. */
  const actSay = useRef<string | undefined>(undefined);
  /** Round 24 (0019 #9): an order act that also asked to pay. Consumed by the bill it opens; any other reply clears it. */
  const payNext = useRef<{ app?: UpiApp } | null>(null);
  /** Opens the UPI sheet for a bill just pushed, once it is in the transcript. Stops at the app list or the PIN keypad. */
  const payWhenShown = (msgId: string, app?: UpiApp, tries = 0) => {
    const m = msgsRef.current.find((x) => x.id === msgId && x.kind === "confirm");
    if (m) return void pay(msgId, app, "words");
    if (tries < 40) setTimeout(() => payWhenShown(msgId, app, tries + 1), 50);
  };
  /** Round 31 review: every unpaid bill on screen is over (the agent is confirming a different order). */
  function replaceBills() {
    if (sheet?.type === "upi") return;
    setMsgs((prev) =>
      prev.some((m) => m.kind === "confirm" && m.state !== "paid" && !m.replaced)
        ? prev.map((m) => (m.kind === "confirm" && m.state !== "paid" && !m.replaced ? { ...m, replaced: true, dismissed: true, expanded: false, pulse: undefined, requoting: false } : m))
        : prev,
    );
    msgsRef.current = msgsRef.current.map((m) => (m.kind === "confirm" && m.state !== "paid" ? { ...m, replaced: true, dismissed: true, expanded: false } : m));
  }
  /** The cards and the newest unpaid bill, as the act sees them (fresh from msgsRef, never a stale closure). */
  function actContext(): { cards: ActCard[]; bill: ActBill | null; now: number } {
    const list = msgsRef.current;
    const cards: ActCard[] = [];
    let bill: ActBill | null = null;
    let seenBill = false;
    let later = false;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i]!;
      if (m.kind === "confirm") {
        // Round 31 review: a bill the agent moved on from ("Swapped… Good to go?") is never the open bill.
        if (m.replaced) continue;
        if (!seenBill) {
          seenBill = true;
          if (m.state !== "paid") bill = { id: m.id, state: m.state, open: !m.dismissed && (!!m.expanded || !later), requoting: m.requoting, confirmByMs: Date.parse(m.card.confirmBy) };
        }
        later = true;
      } else if (m.kind === "options") {
        for (const c of [...m.cards].reverse()) cards.unshift({ msgId: m.id, optionId: c.optionId, closed: !!m.chosenId || m.soldOutId === c.optionId });
        if (!m.batch) later = true;
      }
    }
    return { cards, bill, now: Date.now() };
  }
  /** Round 20: the newest unpaid bill as turn context (open on screen, or folded), for the agent. */
  const billContextRef = useRef<() => ChatBillContext | undefined>(() => undefined);
  billContextRef.current = () => {
    const { bill } = actContext();
    if (!bill) return undefined;
    const list = msgsRef.current;
    const at = list.findIndex((x) => x.id === bill.id);
    const m = list[at];
    if (!m || m.kind !== "confirm") return undefined;
    let optionId: string | undefined;
    for (let i = at - 1; i >= 0; i--) {
      const x = list[i]!;
      if (x.kind === "options" && x.chosenId) {
        optionId = x.chosenId;
        break;
      }
    }
    return { open: bill.open, orderId: m.card.orderId, ...(optionId ? { optionId } : {}), totalPaise: m.card.bill.grandTotalPaise };
  };
  /**
   * Do what the act says, exactly as the matching tap would. Runs after the turn that carried it has finished.
   * Returns true when it took over the voice line (it is said when the bill opens, or replaced).
   */
  const actRef = useRef<(reply: AgentReply, viaVoice: boolean) => boolean>(() => false);
  actRef.current = (reply, viaVoice) => {
    const act = reply.act;
    if (!act || reply.confirmation) return false;
    const plan = planAct(act, actContext());
    track({ type: "tap", name: `act_${act.kind}`, detail: plan.do === "nothing" ? plan.why : plan.do });
    if (plan.do === "order") {
      const m = msgsRef.current.find((x): x is OptionsMsg => x.id === plan.msgId && x.kind === "options");
      const card = m?.cards.find((c) => c.optionId === plan.optionId);
      if (!card) return false;
      const payToo = act.kind === "order" ? act.pay : undefined;
      actSay.current = viaVoice ? (payToo ? upiLine(payToo.app) : (reply.spoken ?? "Your bill is open. Say pay, or tap Pay.")) : undefined;
      // Round 24 (0019 #9): "same as last time for 2, pay by UPI": when this bill opens, the UPI sheet follows.
      payNext.current = payToo ?? null;
      setTrust(null);
      setTimeout(() => void choose(plan.msgId, card, viaVoice), 0);
      return viaVoice;
    }
    if (plan.do === "pay") {
      setTimeout(() => void pay(plan.billId, plan.app, "words"), 0);
      return false;
    }
    if (plan.do === "reopen") {
      const line = "Prices can change, so I've priced your bill again. Check the total, then say pay or tap Pay.";
      setTimeout(() => {
        push({ kind: "agent", text: line });
        void reopenBill(plan.billId);
      }, 0);
      if (viaVoice) sayRef.current(line);
      return viaVoice;
    }
    // Nothing to act on (the card is gone, or no bill yet): say so plainly instead of a line that isn't true.
    if (plan.why === "busy") return false;
    const line = plan.why === "no_bill" ? "There's no bill open yet. Tap Order on a dish, or say order this." : "I can't find that one on screen now. Tap Order on the dish you want.";
    setTimeout(() => push({ kind: "agent", text: line }), 0);
    if (viaVoice) sayRef.current(line);
    return true;
  };

  // ---------- Agent turn ----------
  const renderReply = useCallback(
    (reply0: AgentReply, fromText: boolean) => {
      // Round 22: dishes turned down in words ("I don't want the paneer burger") are saved first, then
      // nothing turned down is drawn (the safety net under the agent's own filter). A removed hero promotes the next.
      if (reply0.rejected?.length) turnDownRef.current(reply0.rejected.filter((x): x is string => typeof x === "string").map((dishId) => ({ dishId, ...dishNameFor(dishId, reply0) })));
      const net = withoutTurnedDown(reply0, new Set(turnedDownRef.current.map((e) => e.dishId)));
      const allGone = net.removed > 0 && !net.reply.options?.length;
      const netReply: AgentReply = net.heroGone || allGone ? { ...net.reply, spoken: undefined, ...(allGone ? { text: "Everything that fits is something you turned down. Tell me what you'd like instead, or undo one under You." } : {}) } : net.reply;
      // Round 18 review: the hero is always reply.pick (the card the line names), whatever the wire order.
      const reply = inDisplayOrder(netReply);
      const out: NewMsg[] = [];
      // Round 24: a pending "then pay" belongs only to the bill its order act opens.
      const payThen = reply.confirmation ? (reply.act?.kind === "order" && reply.act.pay ? reply.act.pay : payNext.current) : null;
      // Round 31: the reply is the confirm question ("One Mini Veg Biryani, two thirteen in total, to your home?").
      const r31 = reply as Reply31;
      const confirmAsk = isConfirmAsk(r31);
      payNext.current = null;
      // Round 24 (0019 #1): the one closing question, about a card the customer can see.
      const offer = reply.offer?.kind === "bill" && !reply.confirmation && reply.act?.kind !== "pay" ? reply.offer : undefined;
      // Steve: if the customer spoke, the agent answers out loud (short line only; payment is still a tap).
      const spokeToUs = byVoiceNext.current;
      // Round 37: which line was said last before this reply (sayGen moves only when a line is really spoken).
      const saidBefore = sayGen.current;
      let voiceLater = false;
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
      // Round 16 §4: "Why this?" answers on the hero itself. Its reasons open in place (the agent's fuller list
      // when it sends the same card back) and its one sentence joins the conversation; never a second card.
      const why = whyNext.current;
      whyNext.current = null;
      if (why && !reply.confirmation) {
        const back = reply.options?.length === 1 ? reply.options[0] : undefined;
        const src = msgsRef.current.find((m): m is OptionsMsg => m.id === why.msgId && m.kind === "options");
        const card = src?.cards.find((c) => c.optionId === why.optionId);
        const same = !!back && !!card && (back.optionId === card.optionId || (back.restaurant.id === card.restaurant.id && back.dishes[0]?.dishId === card.dishes[0]?.dishId));
        if (src && card && (!reply.options?.length || same)) {
          patch(why.msgId, "options", (o) => ({
            whyOpen: true,
            cards: back?.reasons?.length ? o.cards.map((c) => (c.optionId === why.optionId ? { ...c, reasons: back.reasons } : c)) : o.cards,
          }));
          const others: Chip[] = src.onePick && (src.shown ?? 1) < 2 ? [SHOW_MORE_CHIP] : [];
          if (words) push({ kind: "agent", text: words, rid, request: requestLabel.current, chips: others.length ? others : undefined });
          if (spokeToUs) sayRef.current(spokenOr(reply.spoken, firstSentence(words, false)) || fallbackLine(words));
          byVoiceNext.current = false;
          return;
        }
      }
      // Round 12 §4.6: an answer about a dish the customer can order shows that dish as a card, with its
      // chips under it and its own Order. "Don't know", blocked or not near them: just the answer.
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
      // Round 16 §1 / 0013 §6: the cold-start ask ("What are you in the mood for?") is a question with mood chips.
      const asked = !hasCards && reply.ask ? reply.ask : undefined;
      const isAsk = !!asked || r13.kind === "ask" || (!hasCards && !pointed && !close && !reply.answer && /\?\s*$/.test(reply.text.trim()) && (reply.suggestions?.length ?? 0) >= 3 && !cur);
      const nextThread = more ? cur : threadFrom(r13, cur, reply.options?.length ? reply : undefined);
      const optsId = reply.options?.length ? mid() : undefined;
      const closeId = close ? (sameWell?.id ?? mid()) : undefined;
      const mentionId = pointed && !sameWell ? mid() : undefined;
      // Round 16 §2: the line over an answer names the pick and its reason, never a count.
      // Round 23: a compare's line is the agent's verdict, word for word; a recap (bill or pay) is never cut short.
      const cmp = more ? null : compareCards(reply);
      const recap = isRecapReply(reply);
      const answerLine = cmp || (reply.answer && reply.options?.length) ? words : reply.options?.length && !more ? advisorLine(net.heroGone ? "" : words, reply.options[0], !!reply.pick) : "";
      const lineText = asked ? asked.question || words : answerLine || (reply.answer || pointed || close || recap ? words : firstSentence(words, hasCards));
      // A "more" batch has no serif line: its rows join the list. Round 19: unless it answers a refusal
      // ("Not the Kanda Bhaji burger, something else"): then the refusal is acknowledged in words first.
      const refusedMore = more && /^(?:It's already gone|No [A-Z])/.test(words.trim());
      if (lineText && !more) out.push({ kind: "agent", text: lineText, rid, request: requestLabel.current, ...(recap ? { recap: true } : {}) });
      else if (refusedMore) out.push({ kind: "agent", text: words.trim(), rid, request: requestLabel.current });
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
      // Round 20: restaurants ("nearest burger place") as restaurant cards under the reply line.
      const places = !hasCards && reply.restaurants?.length ? reply.restaurants : undefined;
      if (places) {
        const placesId = mid();
        out.push({ id: placesId, kind: "restaurants", cards: places });
        setFocusSel(`[data-mid="${placesId}"] .rcard__name`);
      }
      if (reply.answer) metric({ type: "dish_question", kind: reply.answer.kind, resolved: true });
      if (dietNote && words !== said) out.push({ kind: "allergy", text: dietNote.trim() });
      // The answer's own guarantee ("All 3 are fish-free. Checked.") says it for every card on screen.
      // Round 36: every card the agent sent, up to six (hero + five rows).
      const shownNow = shownCount(reply.options?.length ?? 0, { more, count: reply.count });
      if (reply.filtered && hasCards && !(reply.options?.length && promiseLine(reply.options.slice(0, shownNow)))) out.push({ kind: "allergy", text: reply.filtered });
      if (reply.options?.length && optsId) {
        const n = reply.options.length;
        if (!more) tappedRef.current = null;
        out.push({
          id: optsId,
          kind: "options",
          cards: reply.options,
          budgetPaise: fromText ? budgetFrom(lastRequest.current) : undefined,
          ask: lastRequest.current || undefined,
          tweaks: reply.tweaks,
          took: reply.took,
          threadId: nextThread?.id,
          batch: more ? `${n} more ${plural(cur?.noun, n)}` : undefined,
          pick: reply.pick,
          onePick: reply.onePick,
          count: reply.count,
          shown: cmp ? reply.options.length : shownNow,
          ...(cmp ? { compare: cmp.map((c) => c.optionId) } : {}),
        });
        firstFoodShown("chat");
        if (more) setLiveSaid(`${n} more ${plural(cur?.noun, n)} added.`);
        // Focus: a new answer reads from its line; a "more" batch from its first new row (spec §9).
        setFocusSel(more ? `[data-mid="${optsId}"] .adv-row__name` : `[data-mid="${optsId}"] .adv-line__text, [data-mid="${optsId}"] .adv-hero__name`);
      }
      if (reply.confirmation) {
        const total = reply.confirmation.bill.grandTotalPaise;
        const prev = expectTotal.current;
        const confirmId = mid();
        out.push({
          id: confirmId,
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
        const next = payThen ? upiLine(payThen.app) : actSay.current;
        actSay.current = undefined;
        // Round 24 (0019 #9): the whole order in one sentence: the bill, then the UPI sheet. It stops at the PIN.
        if (payThen && total > 0) setTimeout(() => payWhenShown(confirmId, payThen.app), 0);
        if (spokeToUs || learnedRef.current?.readTotalsAloud) {
          // Round 19: opened by words ("help me place this order"): the total, then what's next in the agent's words.
          const say = total === 0 ? "Your credit covers it. Say place the order, or tap it." : next ? `${rupees(total)} in total. ${next}` : `${rupees(total)} in total. Say pay, or tap Pay.`;
          sayRef.current(`${reply.confirmation.restaurant.name.replace(/\.$/, "")}. ${say}`, false, { bill: true });
        }
      } else if (confirmAsk) {
        // Round 31 (spec §3.5): after a yes the agent asks one confirm sentence. Follow it: no bill until the reply
        // that carries it. Said in the agent's words (spoken first).
        // Round 31 review (Carmack): a confirm ask means any bill on screen is no longer the order ("make it the egg
        // biryani instead"). Every unpaid bill folds for good: its Pay is gone, and "pay" cannot reach it.
        replaceBills();
        if (spokeToUs) sayRef.current(spokenOr(reply.spoken, lineText || words));
      } else if (reply.act && actRef.current(reply, spokeToUs)) {
        // Round 19: the act took over the voice line (said when the bill opens, or replaced by the re-price line).
        voiceLater = true;
      } else if (spokeToUs && (reply.spoken || lineText)) {
        // Round 16 §7: the agent's own voice reply (≤ 2 sentences: the pick, one reason, a question). Never a count.
        // Round 30: a line that names the other picks ("Also Y and Z.") is said whole, all three names.
        // Round 31 (0028 #2): the agent's `spoken` line wins when present (it names two at most; the screen keeps three).
        const say = spokenOr(reply.spoken, `${dietNote && words !== said ? dietNote : ""}${lineText}`);
        sayRef.current(offer ? offerOnce(say, offer.question) : say);
      }
      // Round 37 (Sahil: "I asked for a thali" got no audible reply): a spoken turn is never answered in silence. When
      // none of the branches above said anything (an empty spoken line, a line that cleaned up to nothing), the
      // reply's first sentence is said; else a plain pointer to the screen.
      if (spokeToUs && !voiceLater && sayGen.current === saidBefore) sayRef.current(fallbackLine(words || reply.text));
      compareNext.current = undefined;
      expectTotal.current = undefined;
      byVoiceNext.current = false;
      sourceNext.current = "chat";

      // Round 13 §7: every reply ends with chips, in the reply, never pinned. Round 16: an answer's chips are
      // the refines (or "Why this?" · "Show more" on a one-pick); a cold-start ask's are the moods.
      // Round 23 (§7): a pay act is the pay moment: no browse chips.
      if (!reply.confirmation && reply.act?.kind !== "pay") {
        const chips = asked
          ? asked.options.slice(0, 6).map((o) => ({ label: o.label, text: o.text }))
          : reply.options?.length
            ? advisorChips(r13, !!reply.onePick && !more && shownNow < 2)
            : chipsFor(r13, { isAsk, close: !!close, orderable: !!orderable, thread: nextThread, more, exhausted: !!r13.more && r13.more.added < r13.more.requested });
        const host = [...out].reverse().find((x) => x.kind === "agent" || x.kind === "options" || x.kind === "mention" || x.kind === "close" || x.kind === "dish" || x.kind === "restaurants");
        // Round 24 (0019 #7): with an offer on the table, suggestions[0] ("Order this", round 29) leads, filled pink.
        const yes = offer ? reply.suggestions?.[0]?.trim() : undefined;
        const live = yes ? [{ label: yes, text: yes, primary: true }, ...chips.filter((c) => c.label.trim().toLowerCase() !== yes.toLowerCase())].slice(0, asked ? 6 : 3) : chips;
        if (host && live.length) {
          host.chips = live;
          if (asked) host.moods = true;
          // In rules mode the question already ends the line on screen; with the model writing it may not: show it once.
          // Round 37: never a second question under a line that already asks one.
          if (offer?.question && !hasSentence(lineText, offer.question) && !asksAlready(lineText)) host.offerQ = offer.question;
        }
      }
      push(...out);
      // Round 31: "Take your time" (spec §5) waits for the customer; a form to fill waits for their thumbs. The line
      // still finishes; the mic opens again only on a tap.
      if (convoLive.current.convo && !convoLive.current.paused) {
        if (waitsForCustomer(r31)) pauseConvo("Take your time. Tap the orb when you're ready", true);
      }
      // Round 24: the offered card wears the pick state (the newest answer holding it); every other answer drops it.
      setMsgs((prev) => {
        const at = offer ? prev.reduce((hit, m, idx) => (m.kind === "options" && m.cards.some((c) => c.optionId === offer.optionId) ? idx : hit), -1) : -1;
        if (at < 0 && !prev.some((m) => m.kind === "options" && m.offerId)) return prev;
        return prev.map((m, idx) => (m.kind !== "options" ? m : idx === at ? { ...m, offerId: offer!.optionId } : m.offerId ? { ...m, offerId: undefined } : m));
      });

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
        if (!pointed) setLiveSaid(`Your order: ${rupees(close.totalPaise!)} in total.`);
      } else if (pointed) {
        setFocus({ kind: "card", msgId: pointed.msgId, optionId: pointed.card.optionId });
      } else if (reply.options?.length && optsId && !more) {
        setFocus({ kind: "hero", msgId: optsId });
        setMsgs((prev) => (prev.some((m) => m.kind === "options" && m.ring) ? prev.map((m) => (m.kind === "options" && m.ring ? { ...m, ring: undefined } : m)) : prev));
      } else if (isAsk || r13.kind === "fresh" || !nextThread || (cur && nextThread.id !== cur.id && !hasCards)) {
        setFocus({ kind: "none" });
      }
    },
    [customer, push, pauseConvo],
  );

  const send = useCallback(
    async (input0: ChatInput, echo?: string, retryOf?: string): Promise<ApiFailure | null> => {
      // Round 37: a newer build found from now on waits for the next open (a reload would wipe this chat).
      markChatStarted();
      // Round 20: words said while a bill is on screen carry that bill, so the agent reads them against it.
      const billCtx = input0.type === "text" && !input0.bill ? billContextRef.current() : undefined;
      // Round 22: every text turn carries this phone's turned-down dishes (fresh on a retry too).
      const avoid = input0.type === "text" ? avoidIds(turnedDownRef.current) : undefined;
      // Round 34 (item 6): a spoken turn says so, with the recogniser's confidence (names in lib/voice-turn.ts).
      const spoken = input0.type === "text" && byVoiceNext.current ? voiceTurnFields(true, voiceConf.current, voiceRaw.current && !looksLikePin(voiceRaw.current) ? voiceRaw.current : undefined) : {};
      voiceConf.current = undefined;
      voiceRaw.current = undefined;
      const input: ChatInput = input0.type === "text" ? { ...input0, ...(billCtx ? { bill: billCtx } : {}), avoidDishIds: avoid, ...spoken } : input0;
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
      // Round 34 (item 5): a spoken turn whose reply takes over 1 s hears one short line ("Let me look.", "Ek
      // second."), once. The reply waits for it to finish (speech.ts). Typed turns and paused voice: nothing.
      // A 1 s timer covers waits the page is free during (the menu or the reader still loading). The in-page agent's
      // own work holds the page, so no timer can fire then: when the last turn took over 1 s, the line is said at once.
      const heardNow = input.type === "text" ? input.text : "";
      const voiceLive = byVoiceNext.current && convoLive.current.convo && !convoLive.current.paused;
      const sayLook = () => {
        if (convoLive.current.convo && !convoLive.current.paused) sayRef.current(lookLine(heardNow), true);
      };
      // Round 37 (Sahil): only when the wait really passes 2 s (the first turn while the menu loads), never guessed
      // from how long the last turn took: a filler said before a fast reply is a filler for nothing.
      const lookTimer = voiceLive ? setTimeout(sayLook, LOOK_AFTER_MS) : undefined;
      try {
        if (!navigator.onLine) throw new ApiFailure(0, "network", "Offline");
        // Round 22: a first visit's tap can come before its customer exists: think, then send (or offer Retry).
        if (!(await whenCustomerRef.current())) throw new ApiFailure(0, "network", "No customer yet");
        await tellFresh();
        const res = await api.chat(customerId.current, conversationId.current, input, GIVE_UP_MS);
        conversationId.current = res.conversationId;
        if (userMsgId) patch(userMsgId, "you", () => ({ state: "sent" }));
        // Round 16 §1: a mood chip's words echo with their answer, so the cold start held still while it loaded.
        const late = lateEcho.current;
        lateEcho.current = undefined;
        if (late) push({ kind: "you", text: late, state: "sent" });
        lastFailed.current = null;
        renderReply(res.reply, input.type === "text");
        return null;
      } catch (err) {
        const e = err instanceof ApiFailure ? err : new ApiFailure(0, "network", "Failed");
        byVoiceNext.current = false;
        actSay.current = undefined;
        sourceNext.current = "chat";
        whyNext.current = null;
        const late = lateEcho.current;
        lateEcho.current = undefined;
        if (late && !userMsgId) {
          userMsgId = mid();
          push({ id: userMsgId, kind: "you", text: late, state: "sent" });
        }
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
          else if (e.code === "allergen_conflict")
            push({ kind: "agent", tone: "error", text: e.message && /\bcontains\b|\bfit\b|\bnot (?:marked|vegan)\b/.test(e.message) ? `${humanize(e.message).replace(/\.$/, "")}, so I can't order it for you.` : "That has something your profile says to avoid, so I left it out." });
          else push({ kind: "agent", tone: "error", text: "I didn't catch that. Try saying it another way." });
        }
        return e;
      } finally {
        clearTimeout(slowTimer);
        clearTimeout(lookTimer);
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

  // ---------- Round 31 review: delivery to someone else is cut (Steve) ----------
  // Anything the earlier build saved on this phone (it survived reloads) is wiped on open.
  useEffect(() => {
    try {
      localStorage.removeItem(RECIPIENT_KEY);
    } catch {
      /* private mode: nothing saved */
    }
  }, []);

  const retry = useCallback(() => {
    const f = lastFailed.current;
    if (f) void send(f.input, undefined, f.userMsgId);
  }, [send]);

  // ---------- Round 11: quick answers to dish questions (decision 0007 §1, spec §7) ----------
  /** A voice question is answered out loud too: the short first sentence only (decision 0008). */
  function speakAnswer(text: string) {
    const line = text.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || text;
    sayRef.current(line);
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
      const avoid = avoidIds(turnedDownRef.current);
      const input: ChatInput = { type: "text", text, ...(focus && { focus }), ...(avoid && { avoidDishIds: avoid }) };
      if (!(await whenCustomerRef.current())) throw new ApiFailure(0, "network", "No customer yet");
      await tellFresh();
      const res = await api.chat(customerId.current, conversationId.current, input, GIVE_UP_MS);
      conversationId.current = res.conversationId;
      const r0 = res.reply;
      // Round 23 (§4): an answer that also brings cards ("No. It lists tree nuts. Here are 2 similar dishes…")
      // is a conversation turn, so the new cards are seen; its line names the dish instead of "It".
      const withCards = !!r0.answer && !!r0.options?.length;
      const r: AgentReply = withCards && r0.answer ? { ...r0, text: nameTheDish(r0.text, dishNameFor(r0.answer.dishId, r0).name) } : r0;
      const spot = r.answer && !withCards ? answerSpot(r.answer.dishId) : null;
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
      // Not on screen (or not an answer): the conversation, like any other turn. New cards (a search, a why
      // about the sheet's dish) close the sheet so they are seen.
      if (r.options?.length) setTrust(null);
      // Round 18 review: a question that became a conversation turn is now the last request (it used to keep
      // the one before, so "…recommend me more?" made the next search read as a "more" batch).
      lastRequest.current = text;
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
    // Round 22: "Not this" turns down this kitchen's dish; the same dish from other kitchens can still show.
    if (via === "not_this") turnDown([{ dishId: m.dishId, name: m.info?.name, kitchen: m.info?.restaurantName }]);
    const name = m.info?.name;
    void send({ type: "text", text: name ?? "Something else" });
  }
  /** "Order · ₹X" on the answer card: one portion, the same as the quote on screen. Opens the bill, never pays. */
  function orderDishCard(m: Extract<Msg, { kind: "dish" }>) {
    if (m.info && refuseBlocked(m.info.name, blockOf([m.info], rulesRef.current))) return;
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
      return openExplore({ tab: "browse", restaurantId: a.open.restaurantId, dishId: a.open.dishId }, "answer");
    }
    if (a.input) {
      setTrust(null);
      if (a.input.type === "order_dish") sourceNext.current = "chat";
      // Words a customer would say echo; "Order this" is a control and opens the bill instead.
      void send(a.input, a.input.type === "order_dish" ? undefined : echo);
    }
  }

  // ---------- Round 22: turned-down dishes (on this phone only) ----------
  function saveTurnedDown(next: TurnedDown[]) {
    if (next === turnedDownRef.current) return;
    turnedDownRef.current = next;
    setTurnedDownState(next);
    try {
      if (next.length) localStorage.setItem(turnedDownKey(customerId.current), JSON.stringify(next));
      else localStorage.removeItem(turnedDownKey(customerId.current));
    } catch {
      /* private mode: kept for this visit only */
    }
  }
  /** Save dishes as turned down and take every copy of them off the screen (a removed hero promotes the next). */
  function turnDown(add: Array<Omit<TurnedDown, "at">>) {
    const before = turnedDownRef.current;
    const next = addTurnedDown(before, add);
    if (next === before) return;
    saveTurnedDown(next);
    const fresh = new Set(next.filter((e) => !before.some((b) => b.dishId === e.dishId)).map((e) => e.dishId));
    if (fresh.size) setMsgs((all) => pruneTurnedDown(all, fresh));
    // A dish turned down in words may arrive with only its id: its name comes from the menu, for the list under You.
    const unnamed = next.filter((e) => !e.name).map((e) => e.dishId);
    if (unnamed.length)
      loadCatalogue(customerId.current).then(
        (cat) => {
          const names: Array<Omit<TurnedDown, "at">> = [];
          for (const r of cat.restaurants) for (const d of r.dishes) if (unnamed.includes(d.id)) names.push({ dishId: d.id, name: d.name, kitchen: r.name });
          if (names.length) saveTurnedDown(addTurnedDown(turnedDownRef.current, names));
        },
        () => {},
      );
  }
  const turnDownRef = useRef(turnDown);
  turnDownRef.current = turnDown;
  /** A turned-down id's name and kitchen, from a card already on screen or in this reply. */
  function dishNameFor(dishId: string, r?: AgentReply): { name?: string; kitchen?: string } {
    const cards = [...(r?.options ?? []), ...msgsRef.current.flatMap((m) => (m.kind === "options" ? m.cards : m.kind === "mention" ? [m.card] : []))];
    for (const c of cards) {
      const d = c.dishes.find((x) => x.dishId === dishId);
      if (d) return { name: d.name, kitchen: c.restaurant.name };
    }
    for (const m of msgsRef.current) {
      if (m.kind !== "restaurants") continue;
      for (const c of m.cards) {
        const d = c.topDishes.find((x) => x.dishId === dishId);
        if (d) return { name: d.name, kitchen: c.name };
      }
    }
    const known = dishIndex[dishId];
    return known ? { name: known.name } : {};
  }
  function undoTurnedDown(dishId: string) {
    track({ type: "tap", name: "turned_down_undo" });
    saveTurnedDown(removeTurnedDown(turnedDownRef.current, dishId));
  }
  function clearTurnedDown() {
    track({ type: "tap", name: "turned_down_clear" });
    saveTurnedDown([]);
  }
  // "Clear my data" means all of it (feedback.tsx), the turned-down list included.
  useEffect(() => {
    const onClear = () => saveTurnedDown([]);
    window.addEventListener("nw:clear-feedback", onClear);
    return () => window.removeEventListener("nw:clear-feedback", onClear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      // Round 22: nothing turned down (this card's dish included) can take the freed slot.
      const refused = turnedDownOf(card);
      const avoidNow = new Set([...turnedDownRef.current.map((e) => e.dishId), ...(refused ? [refused.dishId] : [])]);
      r = withoutTurnedDown(res.reply, avoidNow).reply;
    } catch {
      // Nothing changed: the pick comes back where it was.
      if (el) {
        delete el.dataset.leaving;
        const body = el.querySelector<HTMLElement>(".adv-hero, .res-hero, .res-row") ?? (el.matches(".adv-row") ? el : null);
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
    let hero: OptionCard | undefined;
    patch(msgId, "options", (o) => {
      // Round 16 §6: the agent sent the whole new answer (a new pick and its runner-ups): it takes the slot.
      if (wasHero && r.pick && r.options && r.options.length > 1) {
        // The wire puts the fresh card first (0007 + 0013); the display order is pick, then runnerUps.
        const shownCards = inDisplayOrder(r).options!;
        hero = shownCards[0];
        return {
          cards: shownCards,
          pick: r.pick,
          shown: Math.min(Math.max(o.shown ?? MAX_SHOWN, 1), r.options.length),
          fresh: undefined,
          heroKey: hero!.optionId,
          whyOpen: false,
          line: advisorLine(r.text, hero, true),
          ended: false,
          askChips: r.ask ? r.ask.options.map((x) => ({ label: x.label, text: x.text })) : o.askChips,
        };
      }
      const cards = o.cards.filter((c) => !next || c.optionId !== next.optionId || c.optionId === card.optionId);
      const i = cards.findIndex((c) => c.optionId === (r.replaces ?? card.optionId));
      if (i < 0) return {};
      if (wasHero) {
        // Runner-up 1 rises into the hero slot; the next option fills the last row on screen.
        cards.splice(i, 1);
        if (next) cards.splice(Math.min(Math.max((o.shown ?? cards.length + 1) - 1, 1), cards.length), 0, next);
      } else if (next) cards[i] = next;
      else cards.splice(i, 1);
      hero = cards[0];
      return {
        cards,
        fresh: next?.optionId,
        heroKey: wasHero ? hero?.optionId : o.heroKey,
        whyOpen: wasHero ? false : o.whyOpen,
        line: wasHero && hero ? `Then try the ${nameOf(hero)}.` : o.line,
        ended: !cards.length || o.ended,
        endActions: !next ? r.actions : o.endActions,
        askChips: r.ask ? r.ask.options.map((x) => ({ label: x.label, text: x.text })) : o.askChips,
      };
    });
    if (wasHero) setFocusSel(`[data-mid="${msgId}"] .adv-hero__name`);
    // The one that rose may also sit in a "more" batch below: show it once.
    if (hero) {
      const up = hero;
      const dup = (c: OptionCard) => c.optionId === up.optionId || (c.restaurant.id === up.restaurant.id && c.dishes[0]?.dishId === up.dishes[0]?.dishId);
      setMsgs((all) => all.map((x) => (x.kind === "options" && x.batch && x.id !== msgId && x.cards.some(dup) ? { ...x, cards: x.cards.filter((c) => !dup(c)) } : x)));
    }
    // Round 22: the refused dish is saved on this phone; any other copy of it on screen goes too.
    const refused = turnedDownOf(card);
    if (refused) turnDown([refused]);
    metric({ type: "dismissed", replaced: !!next });
    if (!next) track({ type: "tap", name: "pool_exhausted" });
    setDismissStreak((n) => n + 1);
    const name = nameOf(card);
    setUndo({ key: Date.now(), msgId, card, replacementId: next?.optionId, line: m.line, text: `Removed ${name}` });
    undoSlot.current = slot;
    setLiveSaid(`Removed ${name}.${wasHero && hero ? ` Then try the ${nameOf(hero)}.` : next ? ` Showing ${nameOf(next)} instead.` : ""} Undo is available.`);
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
    // Round 22: Undo also takes the dish off the turned-down list.
    const refused = turnedDownOf(u.card);
    if (refused) saveTurnedDown(removeTurnedDown(turnedDownRef.current, refused.dishId));
    if (!back) {
      setLiveSaid(r.text);
      return;
    }
    patch(u.msgId, "options", (o) => {
      // The one that took its place steps back out; the undone one returns to its own slot (the hero's, too).
      const gone = r.replaces ?? u.replacementId;
      const cards = o.cards.filter((c) => c.optionId !== back.optionId && c.optionId !== gone);
      cards.splice(Math.min(undoSlot.current, cards.length), 0, back);
      return { cards, fresh: undefined, ended: false, endActions: undefined, ...(undoSlot.current === 0 ? { line: u.line ?? `Try the ${nameOf(back)}.`, heroKey: back.optionId } : {}) };
    });
    metric({ type: "undo_dismiss" });
    setDismissStreak((n) => Math.max(0, n - 1));
    setLiveSaid(`${nameOf(back)} is back.`);
  }
  // ---------- Round 16: the advisor answer (hero swap, Why this?, Show more) ----------
  /** Tap a runner-up row: it swaps into the hero slot; the old hero drops to that row (spec §2.2). */
  function promote(msgId: string, card: OptionCard) {
    track({ type: "tap", name: "runner_up_promoted", detail: card.headline });
    tappedRef.current = card.optionId;
    const mainId = live?.id;
    setMsgs((prev) => {
      const main = prev.find((m): m is OptionsMsg => m.id === (mainId ?? msgId) && m.kind === "options");
      const src = prev.find((m): m is OptionsMsg => m.id === msgId && m.kind === "options");
      if (!main || !src) return prev;
      const oldHero = main.cards[0];
      const i = src.cards.findIndex((c) => c.optionId === card.optionId);
      if (!oldHero || i < 0 || (src.id === main.id && i === 0)) return prev;
      return prev.map((m) => {
        if (m.kind !== "options") return m;
        if (m.id === main.id && m.id === src.id) {
          const cards = [...m.cards];
          [cards[0], cards[i]] = [cards[i]!, cards[0]!];
          return { ...m, cards, heroKey: card.optionId, whyOpen: false, line: `Then try the ${nameOf(card)}.` };
        }
        if (m.id === main.id) return { ...m, cards: [card, ...m.cards.slice(1)], heroKey: card.optionId, whyOpen: false, line: `Then try the ${nameOf(card)}.` };
        if (m.id === src.id) return { ...m, cards: m.cards.map((c, j) => (j === i ? oldHero : c)) };
        return m;
      });
    });
    setLiveSaid(`${nameOf(card)} is now the main pick.`);
  }
  /** "Why this?": the hero's reasons open in place at once; the agent adds its one sentence (spec §4). */
  function whyThis(msgId: string, card: OptionCard) {
    track({ type: "tap", name: "why_this", detail: card.headline });
    patch(msgId, "options", () => ({ whyOpen: true }));
    whyNext.current = { msgId, optionId: card.optionId };
    void send({ type: "text", text: "Why this?", focus: { optionId: card.optionId } }, "Why this?");
  }
  /**
   * Round 36 (0032 #6): "Show more" under a one-pick (it replaced "Show 2 others"; old saved chips land here too):
   * the cards already in hand first, up to six on screen, else Genie is asked for new ones ("more options").
   */
  function showOthers(msgId: string) {
    const m = msgsRef.current.find((x): x is OptionsMsg => x.id === msgId && x.kind === "options");
    if (!m) return;
    track({ type: "tap", name: "show_more_chip" });
    const hidden = m.cards.length - visibleCards(m).length;
    if (hidden > 0) {
      const at = visibleCards(m).length;
      patch(msgId, "options", (o) => ({ shown: Math.min(o.cards.length, MAX_SHOWN, Math.max(o.shown ?? 1, 1) + (MAX_SHOWN - 1)) }));
      const firstNew = m.cards[at];
      if (firstNew) setFocusSel(`[data-option="${firstNew.optionId}"] .adv-row__name`);
      clearChips();
      return;
    }
    void send({ type: "text", text: MORE_TEXT }, "Show more");
  }
  /** "None of these? Tell me what's off": the composer, or listening when the conversation is on (spec §5). */
  function noneOfThese() {
    track({ type: "tap", name: "none_of_these" });
    if (convo && voiceOk) listenNow();
    else typeInstead();
  }

  // ---------- Round 13: chips, the close, the anchor and "Start fresh" ----------
  /** A reply chip: words echo as the customer's message (Steve's call 4); controls never do. */
  function tapChip(c: Chip) {
    track({ type: "tap", name: "reply_chip", detail: c.label });
    if (c.local) {
      const m = live ?? undefined;
      if (!m) return;
      return c.local === "why" ? (m.cards[0] ? whyThis(m.id, m.cards[0]) : undefined) : showOthers(m.id);
    }
    track({ type: "request", text: c.text ?? c.label, via: "chip" });
    if (c.tweak) {
      metric({ type: "tweak_used", tweak: c.tweak });
      return void send({ type: "tweak", tweak: c.tweak }, c.label);
    }
    if (c.action) return runReplyAction(c.action, c.label);
    // Round 30: "Order this" after a card was tapped orders that card, here and now (else the agent's offer).
    if (orderThisChip(c)) return;
    // Round 20: a category chip ("Burgers · 90") echoes its name, not the count.
    void send({ type: "text", text: c.text ?? c.label }, categoryOf(c.label).name);
  }
  /**
   * Round 30 (review): an "Order this" chip after the customer tapped a card of this answer orders that card,
   * exactly as its Order tap. Nothing tapped, or anything since the list (a dish answer, a close, a pointed card,
   * a bill): the agent decides from its offer.
   */
  function orderThisChip(c: Chip): boolean {
    const t = (c.text ?? c.label).toLowerCase().replace(/[.!?।,]/g, "").replace(/\s+/g, " ").trim();
    if (!ORDER_THIS.test(t) || !live || explore || busy || !tappedRef.current) return false;
    const list = msgsRef.current;
    const at = list.findIndex((m) => m.id === live.id);
    if (at < 0 || list.slice(at + 1).some((m) => m.kind === "dish" || m.kind === "close" || m.kind === "mention" || m.kind === "confirm")) return false;
    const lists = liveLists();
    if (lists.some((m) => m.chosenId)) return false;
    const open = lists.flatMap((m) => visibleCards(m).filter((x) => x.optionId !== m.soldOutId).map((x) => ({ m, c: x })));
    const id = tappedTarget(open.map(({ c: x }) => x.optionId), tappedRef.current);
    const hit = open.find(({ c: x }) => x.optionId === id);
    if (!hit) return false;
    setTrust(null);
    // Round 31: the chip says what a yes says, so it goes where a yes goes: the agent confirms first.
    yesToAgent(c.text ?? c.label, hit.c.optionId, false);
    return true;
  }
  /** "Order · ₹X" on the close: the same dish and quantity; the bill must say the close's number. Never pays. */
  function orderClose(m: Extract<Msg, { kind: "close" }>) {
    if (m.close.allergens && refuseBlocked(m.close.name ?? "That dish", blockOf([{ allergens: m.close.allergens, diet: m.close.diet }], rulesRef.current))) return;
    track({ type: "tap", name: "close_order" });
    sourceNext.current = "chat";
    expectTotal.current = m.close.totalPaise;
    void send({ type: "order_dish", dishId: m.close.dishId, qty: m.close.qty });
  }
  /** "Show more" under the list: a control, so no bubble. The answer's own hidden cards first, then Genie's new ones. */
  function showMore(m?: OptionsMsg) {
    track({ type: "tap", name: "show_more" });
    const main = m && !m.batch ? m : undefined;
    const hidden = main ? main.cards.length - visibleCards(main).length : 0;
    if (main && hidden > 0) {
      const at = visibleCards(main).length;
      const add = Math.min(3, hidden);
      patch(main.id, "options", (o) => ({ shown: Math.min(o.cards.length, (o.shown ?? o.cards.length) + add) }));
      const firstNew = main.cards[at];
      if (firstNew) setFocusSel(`[data-option="${firstNew.optionId}"] .adv-row__name`);
      setLiveSaid(`${add} more added.`);
      return;
    }
    track({ type: "request", text: MORE_TEXT, via: "card" });
    void send({ type: "text", text: MORE_TEXT });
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
      // Round 30: the same time-of-day line as on open.
      text: greeting(nowParam()),
      // Round 16 §1: after "Start fresh" the cold start asks again, with the moods.
      chips: moodsFor(customer, ready && ready !== "loading" ? ready : null),
      moods: true,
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

  // ---------- Cards ----------
  /** Round 23: a card the customer's rules now rule out is never ordered (taps, voice and acts all land here). */
  function refuseBlocked(name: string, b: Block | null, viaVoice = false): boolean {
    if (!b) return false;
    const line = b.kind === "allergy" ? `${name} ${b.label.toLowerCase()}, so I won't order it. Want something similar without it?` : `${name} doesn't fit your diet (${b.label.toLowerCase()}), so I won't order it.`;
    track({ type: "tap", name: "order_blocked", detail: b.label });
    push({ kind: "agent", text: line });
    if (viaVoice) sayRef.current(line);
    return true;
  }
  async function choose(msgId: string, card: OptionCard, viaVoice = false) {
    if (refuseBlocked(nameOf(card), blockOf(card.dishes, rulesRef.current), viaVoice)) return;
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "options" }> => x.id === msgId && x.kind === "options");
    const edits = m?.qtys?.[card.optionId];
    track({ type: "tap", name: "choose", detail: `${card.restaurant.name}${edits ? " (quantities changed)" : ""}${viaVoice ? " by voice" : ""}` });
    // The agent's best pick (its first option) taken as offered: the "first pick accepted" target.
    if (m && m.cards[0]?.optionId === card.optionId) metric({ type: "first_pick_accepted", source: m.via ?? "chat" });
    if (edits && mergeLines(card.dishes).some((d) => (edits[d.dishId] ?? d.qty) !== d.qty)) {
      // Quantities changed on the card: price this exact cart and open its confirmation card.
      patch(msgId, "options", () => ({ chosenId: card.optionId }));
      const lines = cartLines(mergeLines(card.dishes).map((d) => ({ dishId: d.dishId, qty: edits[d.dishId] ?? d.qty })));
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

  async function pay(msgId: string, app?: UpiApp, via: "tap" | "words" = "tap") {
    const m = msgsRef.current.find((x): x is Extract<Msg, { kind: "confirm" }> => x.id === msgId && x.kind === "confirm");
    // Round 31 review: a replaced bill is never paid, by tap, words, act or "Try again".
    if (!m || m.replaced) return;
    track({ type: "tap", name: via === "words" ? "pay_by_words" : "pay", detail: `${m.card.restaurant.name} ${rupees(m.card.bill.grandTotalPaise)}${app ? ` app ${app}` : ""}` });
    if (Date.parse(m.card.confirmBy) < Date.now()) return patch(msgId, "confirm", () => ({ state: "expired" }));
    if (m.payment?.status === "pending") {
      patch(msgId, "confirm", () => ({ state: "paying" }));
      if (m.payment.amountPaise === 0) return void settlePayment(msgId, m.payment, "success");
      setSheet({ type: "upi", msgId, payment: m.payment, app, byWords: via === "words" });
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
      setSheet({ type: "upi", msgId, payment, app, byWords: via === "words" });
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
    if (!m || m.replaced) return;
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
                ? humanize(e.message)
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
    const unchanged = mergeLines(card.dishes).every((d) => (q[d.dishId] ?? d.qty) === d.qty);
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
      const r = await shopApi.quote(customerId.current, card.restaurant.id, cartLines(mergeLines(card.dishes).map((d) => ({ dishId: d.dishId, qty: q[d.dishId] ?? d.qty }))));
      if (quoteSeq.current.get(id) !== n) return;
      patch(msgId, "options", (o) => ({ quotes: { ...o.quotes, [id]: { state: "ok", bill: r.bill, eta: r.eta } } }));
    } catch {
      if (quoteSeq.current.get(id) !== n) return;
      patch(msgId, "options", (o) => ({ quotes: { ...o.quotes, [id]: { state: "error" } } }));
    }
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
    // Round 20: the bill's strip says where we are, not the UPI line from a moment ago.
    push({ kind: "agent", text: "Nothing was charged. Say pay when you're ready, or ask me about the bill." });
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
  /**
   * Round 21: "I'm allergic to peanuts" / "I'm vegetarian" said in the chat is saved to the profile, so the
   * service enforces it on every search, cart and bill from now on (the agent already applies it this turn).
   * Allergies only add and a diet only tightens; removing one is done in the profile under You.
   */
  function rememberSaid(t: string) {
    const c = customer;
    if (!c || !customerId.current) return;
    const p = profilePatch(t, { diet: dietChoiceOf(c.tasteProfile), allergens: c.tasteProfile.allergens });
    if (!p) return;
    profileApi.update(customerId.current, p).then(
      ({ customer: next }) => {
        setCustomer(next);
        if (me?.kind === "own") {
          const m: Me = { ...me, input: { ...me.input, ...p } };
          saveMe(m);
          setMe(m);
        }
        track({ type: "tap", name: "profile_said", detail: [p.diet, ...(p.allergens ?? [])].filter(Boolean).join(" · ") });
      },
      () => {},
    );
  }
  function handleWords(text: string, viaVoice: boolean) {
    const t = text.trim();
    if (!t) return;
    // Round 19 (decision 0014): a PIN said or typed in the chat is never used, never shown, never sent, never
    // logged. Checked before track(): the event log keeps only that a PIN was refused, never the digits.
    if (looksLikePin(t) && (sheet?.type === "upi" || !!actContext().bill || /\bpin\b/i.test(t))) {
      track({ type: "request", text: "[pin refused]", via: viaVoice ? "voice" : "typed" });
      setPending(null);
      voice.clear();
      const line = "Type your PIN on the keypad. I never use a PIN said in the chat.";
      push({ kind: "agent", text: line });
      if (viaVoice) sayRef.current(line);
      return;
    }
    track({ type: "request", text: t, via: viaVoice ? "voice" : "typed" });
    rememberSaid(t);
    const heard = saidAllergens(t);
    if (heard.length) setChatAllergies((prev) => (heard.every((a) => prev.includes(a)) ? prev : [...new Set([...prev, ...heard])]));
    setPending(null);
    lowTries.current = 0;
    const list = msgsRef.current;
    let cardAt = list.length - 1;
    // Round 20: restaurant cards stop the search: "the second place" is for the agent, never an older dish card.
    while (cardAt >= 0 && list[cardAt]!.kind !== "options" && list[cardAt]!.kind !== "confirm" && list[cardAt]!.kind !== "restaurants") cardAt--;
    // Review r4: the agent asked something after the cards ("₹99 over your ₹700. Want it anyway?"):
    // a yes answers that question (the agent shows the new card), it never picks an older card.
    const askedSince = list.slice(cardAt + 1).some((m) => m.kind === "agent" && !!m.rid && /\?\s*$/.test(m.text));
    const lastCard = cardAt >= 0 && !askedSince ? list[cardAt] : undefined;
    const yes = isYes(t);

    // Round 19: "pay", "pay with app A", "use B" while a bill is open does what the Pay tap does, at once.
    // A folded or stale bill is priced again first; with no bill at all the words go to the agent.
    const paying = payIntent(t);
    const billNow = actContext().bill;
    // Round 31 review (Carmack): only while the bill is the agent's latest word. After a question or any other
    // answer ("Swapped… Good to go?"), "pay" is the agent's to answer: it knows what is open.
    const billLatest = !!billNow && billIsLatest(list, billNow.id);
    if (paying && billLatest) {
      const plan = planAct({ kind: "pay", app: paying.app }, actContext());
      if (plan.do === "pay" || plan.do === "reopen") {
        push({ kind: "you", text: t, state: "sent" });
        voice.clear();
        setTrust(null);
        if (plan.do === "pay") {
          if (viaVoice) sayRef.current(plan.app ? `Opening UPI app ${plan.app}. Type your PIN on the keypad.` : "Choose your UPI app, then type your PIN.");
          void pay(plan.billId, plan.app, "words");
        } else {
          const line = "Prices can change, so I've priced your bill again. Check the total, then say pay or tap Pay.";
          push({ kind: "agent", text: line });
          if (viaVoice) sayRef.current(line);
          void reopenBill(plan.billId);
        }
        return;
      }
    }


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
    if ((trust || (live && !explore)) && looksLikeQuestion(t) && !isAdvisorAsk(t) && !ORDER_THIS.test(bare)) {
      voice.clear();
      const focus: ChatFocus | undefined = trust ? { optionId: trust.optionId } : undefined;
      const key = trust ? `sheet:${trust.optionId}` : undefined;
      return void askDish(t, { key, focus, viaVoice, via: viaVoice ? "voice" : "typed" });
    }

    // Round 31 review: "yes" / "haan" / "UPI" after the agent's "Pay by UPI?" answers the agent (it sends the UPI
    // request; the PIN is still typed). That line comes just above the bill, so it is read here, not as a card ask.
    if (lastCard?.kind === "confirm" && lastCard.state === "default" && !lastCard.dismissed && !lastCard.replaced && answersPayMethod(t) && billAsksPayMethod(list, lastCard.id)) {
      voice.clear();
      if (viaVoice) setVoiceTurn(true);
      byVoiceNext.current = viaVoice;
      return void sendText(t);
    }
    if (lastCard?.kind === "confirm" && lastCard.state === "default" && !lastCard.replaced && yes) {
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
      // Round 16 §7: "order this" orders the hero; "the second one" opens that card's bill (in the order on
      // screen, hero first, then the runner-ups and any "more" rows). Pay is still a tap.
      const lists = live && (lastCard.id === live.id || lastCard.threadId === live.threadId) ? liveLists() : [lastCard];
      const shown = lists.flatMap((m) => visibleCards(m).map((c) => ({ m, c })));
      const open = shown.filter(({ m, c }) => c.optionId !== m.soldOutId);
      const sheetCard = trust ? open.find(({ m, c }) => m.id === trust.msgId && c.optionId === trust.optionId) : undefined;
      const orderThis = ORDER_THIS.test(bare);
      // Round 19: a dish answer, close or mention since the list is what "this" means: the agent decides (its act).
      const focusSince = list.slice(cardAt + 1).some((m) => m.kind === "dish" || m.kind === "close" || m.kind === "mention");
      // Round 30 (review): a bare yes / "order this" / "haan" orders on the screen only the card the customer is
      // on (its sheet open, or tapped since the answer came), exactly as its Order tap. Otherwise the agent
      // decides from its own offer, so "yes" and the "Order this" chip always open the same dish, and with no
      // offer ("this or that?") a yes is never guessed onto a card.
      const tappedId = focusSince ? undefined : tappedTarget(open.map(({ c }) => c.optionId), tappedRef.current);
      const tappedHit = tappedId ? open.find(({ c }) => c.optionId === tappedId) : undefined;
      // Round 31 (spec §3.5): a yes is the agent's to answer: it confirms dish, total and address in one sentence
      // first, and the bill opens on the reply that carries it. The card the customer is on goes with it (focus).
      // Only a tap on a card's Order opens its bill directly.
      if ((yes || orderThis) && (sheetCard || tappedHit)) {
        const hit = (sheetCard ?? tappedHit)!;
        voice.clear();
        setTrust(null);
        return yesToAgent(t, hit.c.optionId, viaVoice);
      }
      // Round 23: "compare the first two" or "not the first one" is never a pick (it used to open the bill).
      const n = notAPick(t) ? undefined : ordinal(t);
      // Round 31 (Steve): "the second one" is a yes about that card: the agent confirms first, then the bill.
      if (n && shown[n - 1] && shown[n - 1]!.c.optionId !== shown[n - 1]!.m.soldOutId) {
        const hit = shown[n - 1]!;
        voice.clear();
        return yesToAgent(t, hit.c.optionId, viaVoice);
      }
      // By name only when it clearly means one card on screen and is not a fresh request
      // ("the cauliflower one" opens its details; "korean food" or "paneer under 300" asks again).
      // Round 37: only a clear select by name (the whole dish name, or "the <word> one" with a word no other card on
      // screen has). "I asked for a thali" is a correction: it goes to Genie as a turn, never opens a card.
      const named = isFreshAsk(t) ? [] : open.filter(({ c }) => selectsCardByName(t, c.dishes.map((d) => d.name), uniqueWordsOf(c, open.map((x) => x.c))));
      if (named.length === 1) {
        push({ kind: "you", text: t, state: "sent" });
        voice.clear();
        return openTrust(named[0]!.m.id, named[0]!.c);
      }
      // Round 30 (review): with an offer on the table a yes is the agent's (it orders what it offered); with none
      // ("this or that?") it is never guessed onto a card.
      if (yes && !lists.some((m) => m.offerId)) {
        push({ kind: "you", text: t, state: "sent" }, { kind: "agent", text: "Which one? Say “the first one”, or tap Order on it." });
        voice.clear();
        return;
      }
    }
    if (viaVoice) setVoiceTurn(true);
    byVoiceNext.current = viaVoice;
    sendText(t);
  }
  /** Round 31: a yes (or "order this") about one card goes to the agent with that card as the focus. */
  function yesToAgent(t: string, optionId: string, viaVoice: boolean) {
    if (viaVoice) setVoiceTurn(true);
    byVoiceNext.current = viaVoice;
    void send({ type: "text", text: t, focus: { optionId } }, t);
  }

  onVoiceResultRef.current = (r0: VoiceResult) => {
    // Round 37: the recogniser writes a spoken amount as "$200"; here it is rupees ("under ₹200"), on screen, in the
    // readback and for the agent.
    const r: VoiceResult = r0.text ? { ...r0, text: heardMoney(r0.text) } : r0;
    quietSince.current = Date.now();
    // Round 36: a raw transcript belongs to the one turn it was heard for; never carried over to a later turn.
    voiceRaw.current = undefined;
    // Round 19: the UPI sheet is open: voice never hears or sends anything there (the PIN is typed).
    if (sheet?.type === "upi") return void voice.clear();
    // A PIN said out loud is never shown (not even as "heard") and never asked back ("Did you say…?").
    if (looksLikePin(r.text)) return handleWords(r.text, true);
    if (r.text) setHeardLine(r.text);
    if (r.offline) track({ type: "voice", phase: "error", detail: "offline" });
    else track({ type: "voice", phase: "result", confidence: r.confidence });
    if (r.offline && !r.text) {
      push({ kind: "agent", tone: "error", text: "Voice needs a connection. You can type instead." });
      return typeInstead();
    }
    if (r.offline) return setPending({ text: r.text, why: "offline", tries: 0 });
    // Round 30 (Sahil): a short "Pay." often comes back with low confidence. With a bill open it is never asked
    // back ("Did you say…?"): it only opens the UPI sheet, and the PIN is still typed.
    const b = actContext().bill;
    if (barePay(r.text) && b && billIsLatest(msgsRef.current, b.id)) return handleWords(r.text, true);
    // Round 34 (Part 5, item 4): words heard after "Did you say …?". Yes sends what was heard before; a bare no
    // asks again; anything else is the customer's new turn.
    if (pending?.asked && pending.why === "low") {
      const a = answerToReadback(r.text, isYes);
      if (a === "send_heard") {
        const heard = pending.text;
        setPending(null);
        voiceConf.current = undefined;
        voiceRaw.current = heard;
        return handleWords(heard, true);
      }
      if (a === "say_again") {
        setPending(null);
        voice.clear();
        return sayRef.current(againLine(pending.text));
      }
      setPending(null);
    }
    if (r.confidence !== undefined && r.confidence < LOW_CONFIDENCE) {
      lowTries.current += 1;
      // In voice mode it is said back with one question and the mic opens for the answer (never on the UPI sheet,
      // never with a bill open, never a PIN: those returned above). After two tries: "It's loud there", then a tap.
      const sayIt = mayReadBack({ convo, paused, upiOpen: false /* the UPI sheet returned above */, billOpen: !!actContext().bill, pin: looksLikePin(r.text) });
      setPending({ text: r.text, why: "low", tries: lowTries.current, asked: sayIt && lowTries.current <= 2 });
      if (sayIt) {
        voice.clear();
        sayRef.current(unclearAsk(r.text, lowTries.current));
      }
      return;
    }
    voiceConf.current = r.confidence;
    voiceRaw.current = r.text;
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
    saveTurnedDown([]);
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

  // ---------- Render ----------
  const home = msgs.length === 0;
  // Fix 3: a card set or bill collapses once a newer one is below it, so only one answer or bill is ever live.
  // Round 13: a "more" batch is part of its thread's list, so it never collapses the lists above it.
  const laterCard: boolean[] = [];
  for (let i = msgs.length - 1, seenCard = false; i >= 0; i--) {
    laterCard[i] = seenCard;
    const m = msgs[i]!;
    // Round 20: restaurant cards are a newer answer too: the dish list above folds, and "the second" means a place.
    if ((m.kind === "options" && !m.batch) || m.kind === "confirm" || m.kind === "restaurants") seenCard = true;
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
  const liveLists = () => [...liveIdx].sort((a, b) => a - b).map((i) => msgs[i] as OptionsMsg);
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
  // Round 18: "Ratings are sample data." once under each answer (the answer and its "Show more" batches),
  // under the last of them. The reply's own words never say it.
  const sampleAfter = new Set<number>();
  msgs.forEach((m, i) => {
    if (m.kind !== "options") return;
    let start = i;
    if (m.batch) for (let j = i - 1; j >= 0; j--) {
      const x = msgs[j]!;
      if (x.kind !== "options" || (m.threadId && x.threadId !== m.threadId)) continue;
      start = j;
      if (!x.batch) break;
    }
    const nextOwn = msgs.findIndex((x, j) => j > i && x.kind === "options" && (!m.threadId || x.threadId === m.threadId));
    if (nextOwn >= 0 && (msgs[nextOwn] as OptionsMsg).batch) return;
    const block = msgs.slice(start, i + 1).filter((x): x is OptionsMsg => x.kind === "options");
    if (block.some((x) => visibleCards(x).some((c) => c.social?.rating !== undefined))) sampleAfter.add(i);
  });
  // The latest batch carries the list end ("Show 3 more").
  const lastBatch = live ? Math.max(...liveIdx) : -1;
  // The hero of the live answer: what "not this" and "order this" mean when nothing else is open.
  const liveCard = live ? visibleCards(live)[0] : undefined;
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
  // Round 23 (§7): while the bill or UPI sheet is open, no browse chips or "Show more" anywhere.
  const payMoment = isPayMoment({ billOpen: !!bill, upiOpen: sheet?.type === "upi" });
  // The cart's bill is already on screen: no second "View bill" under it.
  const cartBillOpen = msgs.some((m, i) => m.kind === "confirm" && m.source === "explore" && (m.state === "default" || m.state === "paying") && !isCollapsed(m, i) && !m.dismissed);
  // The agent's line over an answer is drawn by the answer itself (round 16 §2).
  const headlineOf = (i: number): string | undefined => {
    const prev = msgs[i - 1];
    const m = msgs[i]!;
    return m.kind === "options" && !m.batch && !isCollapsed(m, i) && prev?.kind === "agent" && !prev.tone && !prev.action && !prev.replyActions?.length ? prev.text : undefined;
  };
  let lastAgent = -1;
  for (let i = msgs.length - 1; i >= 0; i--)
    if (msgs[i]!.kind === "agent") {
      lastAgent = i;
      break;
    }
  const homeHint = home;
  // Live order pill: the order on its way (or the one open in the tracker).
  const pillId = trackerId ?? activeOrders[activeOrders.length - 1] ?? null;
  const pillOrder = pillId ? orders[pillId] : undefined;
  const pillP = pillOrder ? progressOf(pillOrder, pillNow, speed === "fast") : null;
  // Round 12 §4.10: the pill is for when the tracker is minimised; the open tracker says it all.
  const showPill = !!pillId && !trackerId && activeOrders.includes(pillId);
  const inBrowse = !!explore;
  const cartBarInBrowse = !!(explore && cart && explore.tab === "browse");
  const resultsLive = !!(live && liveCard && !explore);
  const readyNow = ready && ready !== "loading" ? ready : null;
  const lastMsg = msgs[msgs.length - 1];
  // Round 12 §4.6: the newest thing on screen is a dish answer's card: its Order is live.
  const liveDish = !explore && !busy && lastMsg?.kind === "dish" && !lastMsg.gone && lastMsg.info ? lastMsg : null;
  // Round 13 §6: the confidence close in focus: its own Order opens the bill at the quote's total.
  const closeAt = focus?.kind === "close" ? msgs.findIndex((m) => m.id === focus.msgId) : -1;
  const closeMsg = closeAt > pastIdx && closeAt >= 0 && !laterCard[closeAt] ? (msgs[closeAt] as Extract<Msg, { kind: "close" }>) : null;
  const closeLive = !!(closeMsg && closeMsg.close.totalPaise !== undefined && !explore && !bill && !liveDish);
  const showComposer = !cartBarInBrowse;
  const browseTap = () => {
    if (explore) {
      track({ type: "tap", name: "explore_close" });
      setExplore(null);
    } else openExplore({ tab: "browse" }, "dock");
  };
  /** Round 16 §7: a mic tap starts the conversation; it keeps listening after each reply until paused. */
  const startVoice = (mode: "tap" | "hold") => {
    track({ type: "voice", phase: "start", detail: `${mode} ${lang}` });
    setPending(null);
    if (explore) setExplore(null);
    setConvo(true);
    setPaused(false);
    quietSince.current = Date.now();
    stopSpeaking();
    setSpeaking(false);
    voice.start(mode, LISTEN_MS);
  };
  // Round 34: on desktop the mic listens while Genie speaks: the bar still says "Speaking" (tap to interrupt).
  const barState: BarState = paused ? "paused" : speaking && !busy ? "speaking" : voice.listening ? "listening" : busy ? "thinking" : speaking ? "speaking" : "listening";
  const voiceBarOn = convo && voiceOk && !explore;
  // Round 20: the line on the bill's voice strip. What it said about this bill, else its newest line,
  // else an invitation (a bill opened by a tap has no line of its own).
  const lastAgentAt = msgs.reduce((at, m, i) => (m.kind === "agent" ? i : at), -1);
  // Round 23: the recap said with the bill (drawn just above it) counts as the bill's own line.
  const recapAbove = billAt > 0 ? msgs.slice(Math.max(0, billAt - 3), billAt).reverse().find((m): m is Extract<Msg, { kind: "agent" }> => m.kind === "agent" && !!m.recap) : undefined;
  const agentLine = lastAgentAt > billAt ? (msgs[lastAgentAt] as Extract<Msg, { kind: "agent" }>) : recapAbove;
  const spokeAboutBill = convo && !!sayingLine && !!bill && sayingAt.current >= Date.parse(bill.at) - 2000;
  // The newer of the two wins: what it last said out loud, or its last line in the conversation.
  const stripLine =
    (spokeAboutBill && (!agentLine || sayingAt.current >= Date.parse(agentLine.at)) ? sayingLine : agentLine?.text) ||
    (spokeAboutBill ? sayingLine : "") ||
    "Here's your bill. Say pay, or ask me anything about it.";
  function onBarOrb() {
    // Round 34: on desktop the mic is already on while Genie speaks; a tap there interrupts, it does not send.
    if (speaking) {
      track({ type: "tap", name: "voice_interrupt" });
      stopSpeaking();
      setSpeaking(false);
      if (!voice.listening) listenNow();
      return;
    }
    if (voice.listening) return voice.stop();
    track({ type: "tap", name: paused ? "voice_resume" : speaking ? "voice_interrupt" : "voice_listen" });
    listenNow();
  }
  function onBarPause() {
    track({ type: "tap", name: paused ? "voice_resume" : "voice_pause" });
    if (paused) listenNow();
    else pauseConvo();
  }

  /** What a live answer can do (the newest list of the thread, nothing chosen yet). */
  const advisorLive = (lm: OptionsMsg): AdvisorLive => ({
    busy,
    offline,
    onOrder: (c) => void choose(lm.id, c),
    onDismiss: (c, via) => void dismissPick(lm.id, c, via, c.optionId === live?.cards[0]?.optionId),
    onPromote: (c) => promote(lm.id, c),
    onDetails: (c) => openTrust(lm.id, c),
    onAnswerClose: (c) => closeAnswer(`opt:${c.optionId}`),
    onAction: runReplyAction,
    answers: Object.fromEntries(lm.cards.map((c) => [c.optionId, answers[`opt:${c.optionId}`]])),
  });
  /** §6: after two "Not this" in a row, one question (the agent's, else these), inline under the line. */
  const DISMISS_ASK: Chip[] = [
    { label: "Too pricey", tweak: "cheaper" },
    { label: "Too heavy", tweak: "lighter" },
    { label: "Wrong cuisine", tweak: "different_cuisine" },
    { label: "Too slow", text: "Under 25 min" },
  ];
  function renderAnswer(m: OptionsMsg, i: number) {
    const isLive = liveIdx.has(i) && !explore;
    const lv = isLive ? advisorLive(live ?? m) : undefined;
    const vis = visibleCards(m);
    const st = (c: OptionCard) => ({ offered: !m.chosenId && m.offerId === c.optionId, chosen: m.chosenId === c.optionId, dimmed: !!m.chosenId && m.chosenId !== c.optionId, soldOut: m.soldOutId === c.optionId, blocked: blockOf(c.dishes, rules) });
    const row = (c: OptionCard) => (
      <RunnerRow key={c.optionId} card={c} quote={m.quotes?.[c.optionId]} live={lv && { ...lv, onPromote: (x) => promote(m.id, x), onOrder: (x) => void choose(m.id, x) }} avoid={avoidNow} answer={lv?.answers[c.optionId] ?? answers[`opt:${c.optionId}`]} onOpen={() => openTrust(m.id, c)} {...st(c)} />
    );
    if (m.batch) return <div className="adv-rows adv-rows--more">{vis.map(row)}</div>;
    // Round 23 (§6): "A or B": the verdict line, then the two side by side, one Order each.
    const cmpCols = m.compare ? m.compare.map((id) => m.cards.find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c) : [];
    if (cmpCols.length >= 2) {
      const vline = m.line ?? headlineOf(i);
      return (
        <div className="adv adv--compare">
          {vline && <AdvisorLine text={vline} />}
          <CompareView
            cards={cmpCols}
            quotes={m.quotes}
            pick={m.pick}
            chosenId={m.chosenId}
            live={!!lv && !lv.offline}
            busy={busy}
            blockOf={(c) => blockOf(c.dishes, rules)}
            onOrder={(c) => void choose(m.id, c)}
            onOpen={(c) => openTrust(m.id, c)}
          />
        </div>
      );
    }
    const hero = vis[0];
    const rows = vis.slice(1);
    const line = m.line ?? headlineOf(i);
    const heroGroup = hero ? cardGroupOf(hero) : undefined;
    // Round 19: every count on the answer covers what is on screen now, its "Show more" rows included.
    const under = batchCardsUnder(i);
    const promised = heroGroup ? partyLine(heroGroup, mealOf(m.ask)) : promiseLine([...vis, ...under]);
    // Round 28: don't repeat what the reply line already says ("These are veg." then "Both are veg. Checked.").
    const guarantee = promised && !(!heroGroup && line && promiseSaidIn(line, promised)) ? promised : null;
    const askChips = isLive ? (m.askChips ?? (dismissStreak >= 2 ? DISMISS_ASK : undefined)) : undefined;
    return (
      <div className="adv">
        {line && <AdvisorLine text={line} />}
        {askChips && askChips.length > 0 && (
          <div className="adv-ask" role="group" aria-label="What's off? Optional">
            {askChips.map((c) => (
              <button key={c.label} type="button" className="chip chip--btn" disabled={busy} onClick={() => tapChip(c)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
        {guarantee && <p className="adv-guarantee">{guarantee}</p>}
        {hero ? (
          <HeroCard
            key={hero.optionId}
            card={hero}
            quote={m.quotes?.[hero.optionId]}
            live={lv}
            whyOpen={m.whyOpen}
            avoid={avoidNow}
            answer={lv?.answers[hero.optionId]}
            fresh={m.heroKey}
            onOpen={() => openTrust(m.id, hero)}
            {...st(hero)}
          />
        ) : (
          <p className="res-none t-voice">None of these. Tell me what you&apos;d like instead.</p>
        )}
        {rows.length > 0 && (
          <>
            {/* Round 19: counts every other pick on screen now, its "Show more" rows included ("2", then "5"). */}
            {/* Round 21 (Sahil): a heading reads as a heading: small grey label with a rule, never tappable. */}
            <h3 className="adv-or">{otherPicksLabel(rows.length + under.length)}</h3>
            <div className="adv-rows">{rows.map(row)}</div>
          </>
        )}
        {isLive && m.ended && hero && (
          <div className="res-end">
            <p className="t-voice-sm ink3">That&apos;s everything that fits right now.</p>
            {m.endActions && m.endActions.length > 0 && (
              <div className="adv-ask">
                {m.endActions.slice(0, 3).map((a) => (
                  <button key={a.label} type="button" className="chip chip--btn" disabled={busy} onClick={() => runReplyAction(a)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  /** Round 19: the cards shown in this answer's "Show more" batches (the rows appended under it). */
  function batchCardsUnder(i: number): OptionCard[] {
    const m = msgs[i] as OptionsMsg;
    const out: OptionCard[] = [];
    for (let j = i + 1; j < msgs.length; j++) {
      const x = msgs[j]!;
      if (x.kind !== "options") continue;
      if (!x.batch) break;
      if (!m.threadId || !x.threadId || x.threadId === m.threadId) out.push(...visibleCards(x));
    }
    return out;
  }
  /** §5: "Show 3 more burgers" from the answer's own hidden cards, else "Show more burgers" (Genie's new ones); after 18 shown it asks what's off. */
  function moreButton(i: number) {
    if (!live || i !== lastBatch || explore) return null;
    if (live.ended || (live.count && live.count !== 3) || (live.onePick && (live.shown ?? 1) < 2)) return null;
    const hidden = live.cards.length - visibleCards(live).length;
    const total = liveLists().reduce((n, x) => n + visibleCards(x).length, 0);
    if (!hidden && thread?.exhausted) return null;
    if (!hidden && total >= MAX_SHOWN * 3)
      return (
        <button type="button" className="adv-more" disabled={busy} onClick={noneOfThese}>
          None of these? Tell me what&apos;s off
          <MoreIcon kind="ask" />
        </button>
      );
    return (
      // Round 21 (Sahil): an action looks tappable: a full-width secondary button in accent ink, with a chevron.
      <button type="button" className="adv-more" disabled={busy} onClick={() => showMore(live)}>
        {hidden ? showMoreLabel(Math.min(MAX_SHOWN - 1, hidden), thread?.noun) : askMoreLabel(thread?.noun)}
        <MoreIcon kind="down" />
      </button>
    );
  }
  const choice = customer ? dietChoiceOf(customer.tasteProfile) : "non_veg";
  /** The close's diet check, only when the dish's own diet proves it (decision 0007: never guessed). */
  const closeDietWord = (c: CloseView): string | undefined =>
    choice === "veg" && c.diet === "veg" ? "Veg" : choice === "egg" && c.diet && c.diet !== "non_veg" ? "Veg or egg" : undefined;

  const doorShownOf = (orderId: string): DoorShown | undefined => doorAnswers[orderId] ?? (orders[orderId]?.doorAnswer ? { kind: orders[orderId]!.doorAnswer!.kind } : undefined);

  return (
    <div ref={appRef} className="app" data-home={home || undefined} data-pick={(live && !explore) || undefined} data-results={resultsLive || !!liveDish || closeLive || undefined}>
      {debugOn && <DebugPanel tick={msgs.length} onClose={() => setDebugOn(false)} />}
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
        {testMode && <TestCopy msgs={msgs} />}
        <button type="button" className="btn btn--sm top__you" onClick={openLearned} aria-label="You: your profile, orders and settings" aria-haspopup="dialog">
          You
        </button>
      </header>

      <main className="stage" ref={stageRef} role="log" aria-label="Your order with New World Foods">
        {home && (
          <div className="home">
            <MoodStart
              greeting={hello ?? "\u00a0"}
              question={GREETING_ASK}
              moods={customer && ready !== "loading" ? moodsFor(customer, readyNow) : !customer && firstVisit ? moodsFor(null, null) : []}
              picked={moodPicked}
              busy={busy || (!customer && !firstVisit)}
              onMood={pickMood}
              onMic={voiceOk ? () => (setMicTried(true), voice.listening ? voice.stop() : startVoice("tap")) : undefined}
              listening={voice.listening}
              invite={!micTried && !moodPicked}
            >
              {startFailed && (
                <p className="note note--warn home__who" role="alert">
                  Couldn&apos;t reach the kitchen list.{" "}
                  <button type="button" className="btn--text btn--inline" onClick={() => void startNew()}>
                    Try again
                  </button>
                </p>
              )}
              {/* Round 21: the prototype notice moved here from the retired setup screen; gone after the first tap. */}
              {firstRun && me?.kind === "own" && customer && <p className="t-caption ink3 home__who">Prototype: we record taps to improve it. Change under You.</p>}
              {me?.kind === "demo" && customer && (
                <p className="t-caption ink3 home__who">
                  Trying it as {customer.name.replace(/\s*\(demo\)\s*$/i, "")}, a demo customer.{" "}
                  <button type="button" className="btn--text btn--inline" onClick={startOver}>
                    Make it yours
                  </button>
                </p>
              )}
              {/* Round 34: which build this is, for the founder's phone tests. Plain text: never focusable. */}
              {/* Round 37: a tap on it opens the debug view (build, menu, reader, last turn). */}
              <p className="t-caption ink3 version" onClick={() => setDebugOn((v) => !v)}>
                {VERSION_LABEL}
              </p>
            </MoodStart>
          </div>
        )}

        {msgs.map((m, i) => {
          if (m.kind === "tracking" && !m.latest) return null;
          // The agent's line over an answer is drawn by the answer; the empty turn keeps the scroll anchor.
          if (m.kind === "agent" && i + 1 < msgs.length && headlineOf(i + 1) !== undefined) return <div key={m.id} className="turn turn--anchor" data-mid={m.id} data-kind={m.kind} />;
          const answerHere = m.kind === "options" && !isCollapsed(m, i);
          const more = answerHere && !payMoment ? moreButton(i) : null;
          const chips = m.chips?.filter((c) => !(more && /^show (\d+ )?more$/i.test(c.label)));
          return (
            <div key={m.id} className="turn" data-mid={m.id} data-kind={m.kind} data-past={i < pastIdx || undefined}>
              {answerHere ? (
                renderAnswer(m as OptionsMsg, i)
              ) : m.kind === "recipient" ? null : m.kind === "restaurants" ? (
                <>
                  <RestaurantList
                    cards={m.cards}
                    busy={busy}
                    onOpen={(c) => openExplore({ tab: "browse", restaurantId: c.restaurantId, fit: c.topDishes.map((d) => d.dishId) }, "restaurant_card")}
                    onDish={(c, dishId) => openExplore({ tab: "browse", restaurantId: c.restaurantId, dishId, fit: c.topDishes.map((d) => d.dishId) }, "restaurant_card_dish")}
                  />
                  {/* Review r20: these are menu prices, never all-in totals; the bill has every fee. */}
                  <p className="t-caption ink3 res-sample">Menu prices; the full total is on the bill.{m.cards.some((c) => c.rating !== undefined) ? " Ratings are sample data." : ""}</p>
                </>
              ) : (
                <MessageBody
                  m={m}
                  latest={i === lastAgent}
                  isBill={i === billAt}
                  collapsed={isCollapsed(m, i) || (m.kind === "confirm" && !!m.dismissed)}
                  busy={busy}
                  onRetry={retry}
                  onAction={run}
                  onExpand={() => (m.kind === "confirm" ? void reopenBill(m.id) : patch(m.id, "options", () => ({ expanded: true })))}
                  creditedPaise={m.kind === "tracking" ? (orders[m.orderId]?.issue?.creditPaise ?? wallet.credits[m.orderId]) : undefined}
                  onTrack={m.kind === "tracking" ? () => openTracker(m.orderId) : undefined}
                  onReport={reportIssue}
                  door={m.kind === "tracking" ? doorShownOf(m.orderId) : undefined}
                  punctual={m.kind === "tracking" && orders[m.orderId] ? punctuality(orders[m.orderId]!) : null}
                  onDoor={m.kind === "tracking" ? () => openDoor(m.orderId) : undefined}
                  ring={m.kind === "mention" && i === ringMention ? m.card.optionId : undefined}
                  onMention={(c) => (m.kind === "mention" ? openTrust(m.srcMsgId, c) : undefined)}
                  closeDiet={m.kind === "close" ? closeDietWord(m.close) : undefined}
                  closeCompact={m.kind === "close" && msgs[i - 1]?.kind === "mention" && (msgs[i - 1] as Extract<Msg, { kind: "mention" }>).card.dishes.some((d) => d.dishId === m.close.dishId)}
                  closeOrder={m.kind === "close" && closeLive && closeMsg?.id === m.id ? () => orderClose(m) : undefined}
                  closeBlocked={m.kind === "close" && m.close.allergens ? blockOf([{ allergens: m.close.allergens, diet: m.close.diet }], rules) : null}
                  onReplyAction={runReplyAction}
                  avoid={avoidNow}
                  dishCard={
                    m.kind === "dish"
                      ? {
                          live: liveDish?.id === m.id,
                          onNotThis: () => otherKitchens(m, "not_this"),
                          onOther: () => otherKitchens(m, "other_kitchens"),
                          onOrder: () => orderDishCard(m),
                          orderDisabled: busy || shopBusy || offline,
                          blocked: m.info ? blockOf([m.info], rules) : null,
                        }
                      : undefined
                  }
                />
              )}
              {more}
              {/* Round 13 §7: the reply's chips, under its content. Only the latest reply has them. */}
              {m.offerQ && chips && chips.length > 0 && !busy && !payMoment && <p className="offer-q">{m.offerQ}</p>}
              {chips && chips.length > 0 && !busy && !payMoment && (
                <ReplyChips chips={chips} busy={busy} onChip={tapChip} moods={m.moods} label={m.moods ? "Moods" : m.kind === "agent" && /\?\s*$/.test(m.text) ? "Answers" : answerHere ? "Refine" : "Next steps"} />
              )}
              {answerHere && sampleAfter.has(i) && <p className="t-caption ink3 res-sample">Ratings are sample data.</p>}
            </div>
          );
        })}
        {busy && !voiceTurn && !(home && moodPicked) && (
          <div className="turn thinking" role="status" aria-label="Working on it">
            <Orb state="thinking" size="mini" />
            <p className="thinking__text shimmer">{slow ? "Still looking…" : "Looking near you…"}</p>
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
        {voiceBarOn ? (
          <VoiceBar
            state={barState}
            heard={maskPin(barState === "thinking" ? heardLine : voice.final)}
            interim={maskPin(voice.interim)}
            line={barState === "speaking" ? sayingLine : pausedLine || "Tap Resume or the orb to talk"}
            onOrb={onBarOrb}
            onPause={onBarPause}
            onType={leaveVoice}
            pending={
              pending
                ? {
                    text: pending.text,
                    note: pending.why === "offline" ? "No connection. I'll keep this." : pending.tries >= 2 ? "It's loud there. Try again, or type." : "I'm not sure I heard that right.",
                    send: pending.why === "offline" ? "Retry" : "Send",
                    onSend: () => (pending.why === "offline" && !navigator.onLine ? undefined : handleWords(pending.text, true)),
                    onRetry: () => {
                      setPending(null);
                      voice.clear();
                      listenNow();
                    },
                  }
                : undefined
            }
          />
        ) : (
          showComposer && (
            <Composer
              ref={fieldRef}
              value={draft}
              onChange={setDraft}
              onSubmit={submit}
              onKeyDown={onKey}
              // §1.6: the cold start's big mic is the one to tap; the composer there has none.
              onMic={voiceOk && !home ? () => startVoice("tap") : undefined}
              micPulse={micPulse}
              onBrowse={browseTap}
              browseOn={inBrowse}
              placeholder={home && voiceOk ? "Or type it" : undefined}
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
          )
        )}
      </div>

      {explore && (
        <Explore
          customerId={customerId.current}
          avoid={avoidSet}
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
          voice={
            <SheetVoice
              state={voiceBarOn ? barState : null}
              line={stripLine}
              recap={!!agentLine?.recap && stripLine === agentLine.text}
              heard={maskPin(barState === "thinking" ? heardLine : [voice.final, voice.interim].filter(Boolean).join(" "))}
              onPause={onBarPause}
              onTalk={voiceOk ? () => startVoice("tap") : undefined}
              onSend={(t) => handleWords(t, false)}
            />
          }
          onPay={() => pay(bill.id)}
          onChange={() => changeOrder(bill.id)}
          onRefresh={() => sendText(lastRequest.current || "The usual")}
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
            canOrder={!m.chosenId && !soldOut && !offline && !blockOf(card.dishes, rules)}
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
            avoid={avoidNow}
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

      {sheet?.type === "upi" && (
        <UpiSheet
          payment={sheet.payment}
          app={sheet.app}
          onCancel={onUpiCancel}
          onResult={onUpiResult}
          voice={
            convo || sheet.byWords ? (
              <SheetVoice locked state="paused" line={sheet.app ? `UPI app ${sheet.app} is open. Type your PIN on the keypad.` : "Choose your UPI app, then type your PIN on the keypad."} />
            ) : undefined
          }
        />
      )}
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
          turnedDown={turnedDown}
          onUndoTurnedDown={undoTurnedDown}
          onClearTurnedDown={clearTurnedDown}
          onOrders={() => {
            setSheet(null);
            openExplore({ tab: "orders" }, "you_panel");
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.type === "help" && <HelpSheet onClose={() => setSheet(null)} />}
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

/**
 * Round 19 (decision 0014): words that order the card in view. "Order this", "I'll take it", "okay, can you help
 * me place the order", "let's go with this". Never pays: it opens the bill, exactly like the card's Order tap.
 */
const ORDER_THIS = /^((ok(ay)? )?(please )?(order|book)( this| it| that)?( one)?( for me)?( please)?|i'?ll (take|have) (this|it|that)( one)?|yes,? order (it|this)|this one|(ok(ay)? )?(can you |could you |please )?(help me )?(place|confirm) (the|this|my) order( for me)?( please)?|let'?s (go with|order) (this|it|that)( one)?|go (with|for|ahead with) (this|it|that)( one)?)$/;

const MORE_WORDS = /\b(more|aur|else|other options|others)\b/i;

/**
 * A "more" batch appends under the thread's list. The agent says so (`more`, or kind "more"); an older agent
 * that doesn't is read from the words, and only when every card is new to this thread.
 */
function isMoreBatch(r: Reply13, cur: ThreadView | null, all: Msg[], said: string): boolean {
  if (!cur) return false;
  if (r.more || r.kind === "more") return !!r.options?.length;
  if (r.kind || isOwnAnswer(r)) return false;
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
    // Round 31 (0028 #1): a budget is the full amount payable: "under ₹200 total".
    const facets = t.facets.map(facetLabel).filter(Boolean).map(budgetTotal);
    const dish = t.dishWord;
    // The same dish word is the same thread (a refine narrows it); a new one is a new thread.
    const same = !!cur && (cur.dish ?? "") === (dish ?? "");
    return { id: same ? cur!.id : `t${Date.now().toString(36)}${++threadSeq}`, facets: facets.length ? facets : dish ? [dish] : [], noun: (dish ?? "").toLowerCase(), dish, exhausted: same ? cur!.exhausted : false };
  }
  if (!list) return cur;
  // An older agent: a new list is a new thread; "I took" (first-timers) gives the facets when it is there.
  const took = list.took?.text.split(/\s*·\s*/).filter(Boolean).map(budgetTotal) ?? [];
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
      ? [{ label: "Which is best for me?", text: "Which is best for me?" }, o.exhausted ? { label: "Something different", text: "Something different" } : { label: "Show more", text: MORE_TEXT }]
      : o.thread
        ? [{ label: "Show more", text: MORE_TEXT }, { label: "Help me choose", text: "Help me choose" }]
        : [{ label: "Biryani", text: "Biryani" }, { label: "Something light", text: "Something light" }, { label: "Help me choose", text: "Help me choose" }];
    for (const c of fill) if (list.length < 2) add(c);
  }
  return list.slice(0, max);
}

/** Round 36 (0032 #6): "Show 2 others" is retired; a one-pick offers "Show more" (the cards in hand, else Genie's new ones). */
const SHOW_MORE_CHIP: Chip = { label: "Show more", local: "others" };

/**
 * Round 16 §2, §4: an answer's chips. A one-pick: exactly "Why this?" · "Show more" (0013 §2; no "Order this":
 * Order is on the card). Otherwise up to three refines: the agent's own first, then Cheaper · Spicier · Faster.
 * "Show more" is the button under the list, never a chip.
 */
function advisorChips(r: Reply13, onePick: boolean): Chip[] {
  if (onePick) return [{ label: "Why this?", local: "why" }, SHOW_MORE_CHIP];
  const list: Chip[] = [];
  const seen = new Set<string>();
  const add = (c: Chip) => {
    const k = c.label.trim().toLowerCase();
    if (!k || seen.has(k) || /^(show (\d+ )?(more|others?)|order\b|something else$|which is best|help me choose)/.test(k)) return;
    seen.add(k);
    list.push(c);
  };
  for (const t of r.suggestions ?? []) add(/^why this\??$/i.test(t) ? { label: "Why this?", local: "why" } : { label: t, text: t });
  for (const t of r.tweaks ?? []) add({ label: TWEAK_WORDS[t], tweak: t });
  for (const c of [{ label: "Cheaper", tweak: "cheaper" as Tweak }, { label: "Spicier", text: "Spicier" }, { label: "Faster", text: "Faster" }]) if (list.length < 3) add(c);
  return list.slice(0, 3);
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

/** Round 16: questions for the advisor itself ("which one should I try?", "why this?"), never a dish question. */
function isAdvisorAsk(t: string): boolean {
  // Round 18 review: why / "any paneer burger?" / "I don't want the X" with a sheet open are routed by the agent
  // (agent/src/index.ts), which keeps the sheet's card for a why and leaves "any nuts in it?" about the dish.
  return /\b(which (one|of these|of them|should|would)|which \w+ should|your pick|you pick|pick one|recommend|just give me one|what'?s (the )?best|best for me|why this|show \d+ (others?|more)|show more)\b/i.test(t);
}

/** Round 16: the cards of one answer that are on screen (hero + runner-ups shown so far; a batch shows all). */
/**
 * Round 22: the transcript without any card or restaurant dish row whose dish was turned down. A list that
 * loses its hero promotes the next card (its line names the new hero); counts follow what is left.
 */
function pruneTurnedDown(all: Msg[], avoid: ReadonlySet<string>): Msg[] {
  if (!avoid.size) return all;
  let changed = false;
  const out = all.map((m): Msg => {
    if (m.kind === "options") {
      const cards = keepCards(m.cards, avoid);
      if (cards === m.cards) return m;
      changed = true;
      const heroGone = !m.batch && !!m.cards[0] && cards[0] !== m.cards[0];
      const hero = cards[0];
      return {
        ...m,
        cards,
        ...(m.pick && !cards.some((c) => c.optionId === m.pick) ? { pick: hero?.optionId } : {}),
        ...(m.count && cards.length < m.count ? { count: undefined } : {}),
        ...(m.ring && !cards.some((c) => c.optionId === m.ring) ? { ring: undefined } : {}),
        ...(heroGone ? { heroKey: hero?.optionId, whyOpen: false, line: hero ? `Then try the ${nameOf(hero)}.` : m.line } : {}),
      };
    }
    if (m.kind === "restaurants") {
      const cards = keepRestaurants(m.cards, avoid);
      if (cards === m.cards) return m;
      changed = true;
      return { ...m, cards };
    }
    return m;
  });
  // A row the agent pointed at ("which is less spicy?") goes with its card.
  const kept = out.filter((m) => !(m.kind === "mention" && cardAvoided(m.card, avoid)));
  return changed || kept.length !== out.length ? kept : all;
}

function visibleCards(m: OptionsMsg): OptionCard[] {
  return m.batch ? m.cards : m.cards.slice(0, Math.max(1, m.shown ?? m.cards.length));
}

/** "Andhra one", "the Meghana's one": a restaurant or dish word, 4+ letters, in a short utterance. */
/** Words that make a typed line a new request rather than a pick from the cards on screen. */
function isFreshAsk(t: string): boolean {
  return /\b(why|kyun|kyon|food|something|anything|under|below|budget|for \d|for (two|three|four|five|six)|order|want|need|get me|show me|give me|craving|veg|vegan|jain|spicy|cheap|cheaper|dinner|lunch|breakfast|snack|people|recommend|suggest|top|list|options|others|another|more|\d+|two|three|four|five|six|seven)\b|₹/i.test(t);
}

/** Name words (4+ letters) of a card. */
function cardWords(c: OptionCard): string[] {
  return [c.restaurant.name, c.restaurant.area, c.headline, ...c.dishes.map((d) => d.name)]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z\u0900-\u097f]+/)
    .filter((w) => w.length >= 4 && !["with", "your", "usual", "from", "for", "two", "kitchen", "house", "room"].includes(w));
}

/** Round 37: the words of this card that no other card on screen has ("cauliflower", "chettinad"). */
function uniqueWordsOf(c: OptionCard, all: OptionCard[]): string[] {
  const others = new Set(all.filter((x) => x.optionId !== c.optionId).flatMap(cardWords));
  return [...new Set(cardWords(c))].filter((w) => !others.has(w));
}

/** Fewer words: above a bill, keep the agent's first sentence only (totals live on the card). */
function firstSentence(text: string, hasCards: boolean): string {
  if (!hasCards) return text;
  const m = text.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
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
  creditedPaise,
  onTrack,
  onReport,
  door,
  punctual,
  onDoor,
  onReplyAction,
  avoid,
  dishCard,
  ring,
  onMention,
  closeDiet,
  closeCompact,
  closeOrder,
  closeBlocked,
}: {
  m: Msg;
  /** Round 12 §4.6: what a dish answer's card can do (round 16: its own Order). */
  dishCard?: { live: boolean; onNotThis: () => void; onOther: () => void; onOrder: () => void; orderDisabled: boolean; blocked?: Block | null };
  /** The customer's own allergens (the allergy line). */
  avoid?: string[];
  onReplyAction: (a: ReplyAction) => void;
  /** The newest agent line: title size, with the orb as its speaker mark. */
  latest: boolean;
  /** This bill is open as the sheet right now. */
  isBill: boolean;
  collapsed: boolean;
  busy: boolean;
  onRetry: () => void;
  onAction: (a: Action, fromMsgId?: string) => void;
  onExpand: () => void;
  /** Round 13 §4: the card the agent pointed at. */
  ring?: string;
  /** Round 13 §4: tap the mention: the trust sheet for that card. */
  onMention: (c: OptionCard) => void;
  /** Round 13 §6: the diet the close can say it checked. */
  closeDiet?: string;
  /** Round 13 §6: the mention right above already shows the dish. */
  closeCompact?: boolean;
  /** Round 16: the close's own Order (opens the bill at the quote's total). */
  closeOrder?: () => void;
  closeBlocked?: Block | null;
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
      // A live or open answer is drawn by Chat (renderAnswer); here only the folded line of an older one.
      const chosen = m.cards.find((c) => c.optionId === m.chosenId);
      return (
        <button type="button" className="folded" onClick={onExpand} aria-label="Show these options again">
          <span className="t-label">Options: {m.cards.slice(0, 3).map((c) => c.restaurant.name).join(", ")}</span>
          <span className="t-caption ink3">{chosen ? `Chose ${chosen.restaurant.name}` : "Tap to see them again"}</span>
        </button>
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
      // Round 31 review: the agent moved on to a different order. A quiet line, never a button: it cannot be paid.
      if (m.replaced)
        return (
          <p className="folded folded--quiet t-caption ink3 num">
            Changed: {m.card.restaurant.name} · {rupees(total)} · not ordered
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
      return <CloseWell close={m.close} avoid={avoid} dietWord={closeDiet} compact={closeCompact} onOrder={closeOrder} orderDisabled={busy} blocked={closeBlocked} />;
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
          onOrder={dishCard?.live ? dishCard.onOrder : undefined}
          orderDisabled={dishCard?.orderDisabled}
          blocked={dishCard?.blocked}
        />
      );
    case "restaurants":
      return null;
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

/** The icon that marks a "more" control as an action: a chevron for "Show N more", an arrow for "Tell me". */
function MoreIcon({ kind }: { kind: "down" | "ask" }) {
  return (
    <svg className="adv-more__icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "down" ? <path d="M3.5 6l4.5 4.5L12.5 6" /> : <path d="M6 3.5L10.5 8 6 12.5" />}
    </svg>
  );
}
