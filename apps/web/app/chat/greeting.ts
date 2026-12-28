// Round 30 (Sahil): the first line on open is time-of-day, by the phone's own clock. Pure, unit-tested
// (test/round30.test.ts). Morning 5:00–11:59, afternoon 12:00–16:59, evening 17:00–4:59.

export const GREETING_ASK = "What would you like to order today?";

/** "Good morning!" · "Good afternoon!" · "Good evening!" from the local hour. */
export function greetingHello(now: Date = new Date()): string {
  const h = now.getHours();
  return h >= 5 && h < 12 ? "Good morning!" : h >= 12 && h < 17 ? "Good afternoon!" : "Good evening!";
}

/** The whole first line: "Good morning! What would you like to order today?" */
export function greeting(now: Date = new Date()): string {
  return `${greetingHello(now)} ${GREETING_ASK}`;
}
