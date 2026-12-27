// Round 28: the customer test in Koramangala. With ?test=1 a tester taps "Copy my chat" and pastes this
// plain-text transcript to the person running the test. Pure, for tests (test/round28.test.ts).
// Nothing here is sent anywhere: the text goes to the clipboard and nowhere else.
// Privacy: no names, no payment details. Anything that looks like a PIN, card, phone or UPI id is masked.

export interface TranscriptCard {
  name: string;
  pricePaise?: number;
  kitchen?: string;
}

export interface TranscriptTurn {
  who: "you" | "app";
  text: string;
  cards?: TranscriptCard[];
  /** For the first app line after a "You": ms from send to that reply on screen. */
  ms?: number;
}

export interface TranscriptEnv {
  /** When the transcript was copied. */
  at: Date;
  userAgent: string;
  /** "375×812 @3x, window 375×664" */
  screen: string;
  /** "4g, ~9.5 Mbps, 100 ms round trip", when the browser tells us. */
  connection?: string;
  /** "loaded in 1840 ms, first read 38 ms", "still loading", "not loaded". */
  reader?: string;
}

const HIDDEN = "[hidden]";

/** Words after "I'm", "main … hoon" or "mera naam" that are not a name ("I'm hungry", "main veg hoon"). */
const STOP = new Set(
  ("hungry starving veg vegetarian vegan jain non nonveg allergic not so very really just also here there home back fine ok okay good done tired " +
    "ordering looking craving thinking trying waiting new alone with from in at on a an the bhookha bhooka bhukha bhuki bhookhi ghar office akela akeli " +
    "thoda bahut abhi bas yahan wahan to toh sure happy sad busy late early sick ill fasting diabetic pregnant lactose gluten allergy kya kuch hai").split(" "),
);

/** A typed address: "flat 4B, 5th cross, 2nd main road, HSR layout". Whole segment up to a comma or full stop. */
const ADDRESS = /\b(?:flat|house|h\.?\s?no\.?|door\s?no\.?|plot|apt\.?|apartment|tower|wing|floor|block)\s*(?:no\.?\s*)?[#\d][^,.;\n]*|\b\d{1,3}\s?(?:st|nd|rd|th)?\s+(?:cross|main)\b(?:\s+road)?|\b[\p{L}]+\s+(?:main road|cross road|layout)\b/giu;

/**
 * Masks what must never reach a transcript: e-mail or UPI ids, card numbers, PINs, phone numbers, and a
 * name the customer gave ("my name is …"). Prices stay: a number right after ₹ (or "Rs") is never masked,
 * and short numbers (1–3 digits: "for 2", "under 400", "42 g") are kept.
 */
export function maskSensitive(text: string): string {
  return (
    text
      // UPI ids and e-mail addresses (name@bank, a@b.com).
      .replace(/[\w.+-]+@[\w.-]+/g, HIDDEN)
      // Any run of 4 or more digits (spaces or dashes between them allowed): PINs, cards, phones, OTPs.
      // Not when it is a price (after ₹ or Rs) or part of a formatted price ("₹1,250").
      .replace(/(₹|\brs\.?)?(\s?)(?<![\d,.])\d(?:[ -]?\d){3,}(?![\d,])/gi, (m, cur: string | undefined) => (cur ? m : m.replace(/\S.*$/, HIDDEN)))
      // A digit or bullet PIN pad echo: "••••" or "* * * *".
      .replace(/(?:[•*●]\s?){4,}/g, HIDDEN)
      // Carmack (round 28): a typed address: flat or house number, "5th cross", "main road", a layout.
      .replace(ADDRESS, "[address]")
      // Carmack (round 28): Hindi and English self-introductions, and a name after a relation ("for my wife Priya").
      .replace(/\b(mera naam|mera nam|meri naam|naam)\s+([\p{L}'-]+)(?:\s+(?!hai\b|he\b|h\b)\p{Lu}[\p{L}'-]*)?/giu, (m, lead: string, w: string) => (STOP.has(w.toLowerCase()) ? m : `${lead} [name]`))
      .replace(/\b(I'm|I am|Im|main|mai|mein)\s+([\p{L}'-]+)(?=(\s+(?:hoon|hun|hu|here|this side|speaking))|[\s,.!]|$)/giu, (m, lead: string, w: string, hoon: string | undefined) =>
        STOP.has(w.toLowerCase()) || (!hoon && !/^\p{Lu}/u.test(w)) || (!hoon && /^(?:main|mai|mein)$/i.test(lead)) ? m : `${lead} [name]`)
      .replace(/\b((?:my|meri|mere|for)\s+(?:wife|husband|hubby|son|daughter|mom|mother|mum|dad|father|friend|sister|brother|boss|colleague|roommate|beta|beti|bhai|didi|maa|papa|mummy|patni|pati|dost))\s+(\p{Lu}[\p{L}'-]+)/gu, (m, lead: string, w: string) => (STOP.has(w.toLowerCase()) ? m : `${lead} [name]`))
      // A name the customer gave.
      .replace(/\b([Mm]y name is|[Mm]y name's|MY NAME IS|[Cc]all me|[Tt]his is)\s+(?:(?!(?:for|from|not|too|so|the|a|an|my|very|veg|on|at|back|later|when|if|now|in|and)\b)[\p{L}'-]+)(?:\s+\p{Lu}[\p{L}'-]*)?/gu,(_m, lead: string) => `${lead} [name]`)
  );
}

const rupeesOf = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

function cardLine(c: TranscriptCard): string {
  return ["  - " + maskSensitive(oneLine(c.name)), c.pricePaise !== undefined ? rupeesOf(c.pricePaise) : undefined, c.kitchen ? maskSensitive(oneLine(c.kitchen)) : undefined]
    .filter(Boolean)
    .join(" · ");
}

/** Digit runs of 4 or more the customer typed (a PIN, a phone): masked wherever the app echoes them back. */
export function secretDigits(turns: TranscriptTurn[]): Set<string> {
  const out = new Set<string>();
  for (const t of turns) {
    if (t.who !== "you") continue;
    for (const m of t.text.matchAll(/\d(?:[ -]?\d)*/g)) {
      const all = m[0].replace(/\D/g, "");
      if (all.length >= 4) out.add(all);
      for (const part of m[0].split(/[ -]/)) if (part.length >= 4) out.add(part);
    }
  }
  return out;
}

/** "₹98,765" in a reply, when 98765 is a number the customer typed: hidden too (the price rule would keep it). */
function maskEchoes(text: string, secrets: Set<string>): string {
  if (!secrets.size) return text;
  return text.replace(/\d[\d, -]*\d/g, (m) => {
    const d = m.replace(/\D/g, "");
    return d.length >= 4 && [...secrets].some((s) => s.includes(d)) ? HIDDEN : m;
  });
}

/** The whole transcript: a short header, then each turn ("You: …" / "App: …"), cards and reply times. */
export function buildTranscript(turns: TranscriptTurn[], env: TranscriptEnv): string {
  const out: string[] = [];
  const secrets = secretDigits(turns);
  const clean = (x: string) => maskEchoes(maskSensitive(oneLine(x)), secrets);
  const replies = turns.filter((t) => t.who === "app" && typeof t.ms === "number").map((t) => t.ms!);
  out.push("New World Foods (placeholder) - test chat");
  out.push(`Copied: ${env.at.toISOString()} (${env.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST)`);
  out.push(`Phone: ${oneLine(env.userAgent)}`);
  out.push(`Screen: ${env.screen}`);
  if (env.connection) out.push(`Connection: ${env.connection}`);
  out.push(`On-phone reader: ${env.reader ?? "not on this build"}`);
  out.push(`Messages sent: ${turns.filter((t) => t.who === "you").length}`);
  if (replies.length) {
    const sorted = [...replies].sort((a, b) => a - b);
    out.push(`Reply time: median ${sorted[sorted.length >> 1]} ms, slowest ${sorted[sorted.length - 1]} ms`);
  }
  out.push("");
  for (const t of turns) {
    if (t.who === "you") {
      out.push("");
      out.push(`You: ${maskSensitive(oneLine(t.text))}`);
      continue;
    }
    const text = clean(t.text);
    out.push(`App: ${text || "(cards)"}${typeof t.ms === "number" ? `  [${Math.round(t.ms)} ms]` : ""}`);
    for (const c of t.cards ?? []) out.push(maskEchoes(cardLine(c), secrets));
  }
  if (!turns.length) out.push("(no chat yet)");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** Reply times: for each "You", the first app turn after it gets ms = its render time minus the send time. */
export function withTimings<T extends { who: "you" | "app" }>(turns: T[], seen: (i: number) => number | undefined): Array<T & { ms?: number }> {
  let sentAt: number | undefined;
  return turns.map((t, i) => {
    if (t.who === "you") {
      sentAt = seen(i);
      return t;
    }
    const at = seen(i);
    if (sentAt === undefined || at === undefined) return t;
    const ms = Math.max(0, at - sentAt);
    sentAt = undefined;
    return { ...t, ms };
  });
}
