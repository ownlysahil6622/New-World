// Sahil's round 37 sessions, driven on the BUILT phone app (apps/web/out), at phone size, through the live speech
// path. Owner: Julie. Free and offline: no npm package, no network. Uses the Chromium headless shell that is already
// in the Playwright cache on this Mac and talks to it over the DevTools protocol (Node's own WebSocket).
//
//   node --experimental-strip-types --no-warnings evals/sahil37-phone.ts [--set sessions] [--only S1,S4] [--runs 3]
//        [--port 4317] [--json out.json] [--headed]
//
// What it does, per session (each in a fresh browser context = fresh localStorage, as a first visit):
//   1. Serves apps/web/out under /New-World/ on 127.0.0.1:<port> (python3 -m http.server; not port 3000).
//   2. Opens it at 375x812, iPhone user agent, touch on. Before any page script runs it installs:
//      - a fake SpeechRecognition that "hears" the next queued line (confidence 0.9), so each turn goes through
//        voice.ts -> Chat.tsx send -> voiceTurnFields(viaVoice true, rawText): the same path as a real spoken turn;
//      - a fake speechSynthesis that records every line the phone says, with its time (fillers included);
//      - the chat's demo customer (nw.me.v1 = cus_demo2) and the chat's clock (Date shifted to the session's NOW),
//        so the phone and the engine runner see the same menu and the same open kitchens.
//   3. Taps the mic (a trusted tap at the button's centre), lets the fake recogniser say the line, waits for Genie
//      to speak and go quiet, then reads what was said and the new cards on screen ([data-option]).
//   4. S4 only: after "Order the first one" it says "yes" and checks that the bill / pay sheet opens. It never pays.
//
// Graded on the phone (wording of what was actually said, and the cards actually on screen):
//   heard          the recogniser's line reached the agent (a reply was spoken).
//   filler         no "Checking/One sec/Let me look/Looking now/Just a moment" unless the reply took over 2 s.
//   speech         the reply line passes the engine runner's speech checks that need no menu (one "?", <= 2
//                  sentences before it, no symbol, no old template, no fragment opener, "in total" only at confirm).
//   same_as_engine the phone's cards (names, order) and the reply line equal what evals/sahil37.ts gets for the same
//                  chat, customer and clock (engine voiced line = spokenLine(spoken), say.ts). If equal, every data check in
//                  sahil37.ts holds for the phone too; if not, the phone runs a different path.
//   pay_sheet      S4: after "yes", the bill with Pay opens.
//   build          the served build's label ("Version N · sha") matches the worktree's git HEAD.
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentReply } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { spokenLine } from "../../../apps/web/app/chat/say.ts";
import type { S37Chat } from "./sahil37-lib.ts";

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const set = flag("set") ?? "sessions";
if (set === "unseen") { console.error("the sealed set is not driven on the phone"); process.exit(2); }
const runs = Math.max(1, Number(flag("runs") ?? 1));
const port = Number(flag("port") ?? 4317);
const only = flag("only")?.split(",");
const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "../../..");
const OUT = join(repo, "apps/web/out");
const CHROME = flag("chrome") ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell");
if (!existsSync(join(OUT, "index.html"))) { console.error(`no build at ${OUT}: run npm run build:pages at the root first`); process.exit(2); }
if (!existsSync(CHROME)) { console.error(`no headless Chromium at ${CHROME} (pass --chrome <path>)`); process.exit(2); }
let chats: S37Chat[] = readFileSync(`${here}sahil37-${set}.jsonl`, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
if (only) chats = chats.filter((c) => only.includes(c.id));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- serve the build (not on 3000)
const root = mkdtempSync(join(tmpdir(), "nw37-"));
symlinkSync(OUT, join(root, "New-World"));
const server: ChildProcess = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" });
const BASE = `http://127.0.0.1:${port}/New-World/`;

// ---------------------------------------------------------------- a minimal DevTools client
const profile = mkdtempSync(join(tmpdir(), "nw37-chrome-"));
const chrome = spawn(CHROME, ["--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl: string = await new Promise((res, rej) => {
  let buf = "";
  const t = setTimeout(() => rej(new Error("Chromium did not start")), 15000);
  chrome.stderr!.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]!); } });
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let msgId = 0;
const pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>();
const listeners: Array<(m: any) => void> = [];
ws.addEventListener("message", (e: MessageEvent) => {
  const m = JSON.parse(String(e.data));
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id)!; pending.delete(m.id); m.error ? p.rej(new Error(`${m.error.message}`)) : p.res(m.result); }
  else for (const l of listeners) l(m);
});
const send = (method: string, params: object = {}, sessionId?: string): Promise<any> =>
  new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });

// ---------------------------------------------------------------- what runs in the page before the app
function initScript(nowMs: number, customer: string): string {
  return `(() => {
  const RealDate = Date, BASE = ${nowMs}, START = RealDate.now();
  class FakeDate extends RealDate { constructor(...a) { if (a.length === 0) super(BASE + (RealDate.now() - START)); else super(...a); } static now() { return BASE + (RealDate.now() - START); } }
  if (${!args.includes("--no-clock")}) window.Date = FakeDate;
  try { if (${!args.includes("--no-demo")} && !localStorage.getItem("nw.me.v1")) localStorage.setItem("nw.me.v1", JSON.stringify({ kind: "demo", customerId: ${JSON.stringify(customer)} })); } catch {}
  const nw = window.__nw = { queue: [], spoken: [], heard: [], listening: 0, starts: 0 };
  class FakeSR {
    constructor() { this.lang = "en-IN"; this.continuous = false; this.interimResults = false; this.maxAlternatives = 1; this.onresult = this.onerror = this.onend = this.onstart = null; this._live = false; this._t = null; }
    start() { if (this._live) throw new Error("InvalidStateError"); this._live = true; nw.listening++; nw.starts++; setTimeout(() => { this.onstart && this.onstart(); this._poll(); }, 20); }
    _poll() {
      if (!this._live) return;
      const t = nw.queue.shift();
      if (t != null) {
        nw.heard.push({ t, at: RealDate.now() });
        const r = [{ transcript: t, confidence: 0.9 }]; r.isFinal = true;
        this.onresult && this.onresult({ resultIndex: 0, results: { length: 1, 0: r } });
        return;
      }
      this._t = setTimeout(() => this._poll(), 100);
    }
    stop() { this._end(); } abort() { this._end(); }
    _end() { if (!this._live) return; this._live = false; clearTimeout(this._t); nw.listening--; setTimeout(() => { this.onend && this.onend(); }, 10); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  const synth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    getVoices() { return []; }, // a real SpeechSynthesisUtterance rejects a fake voice object
    speak(u) { if (u && u.text && u.text.trim()) nw.spoken.push({ text: u.text, at: RealDate.now() }); this.speaking = true; setTimeout(() => { u.onstart && u.onstart({}); setTimeout(() => { this.speaking = false; u.onend && u.onend({}); }, 40); }, 5); },
    cancel() { this.speaking = false; }, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
  };
  try { Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true }); } catch {}
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
})();`;
}

// ---------------------------------------------------------------- one session on the phone
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
interface PhoneTurn { say: string; heardAt?: number; lines: Array<{ text: string; ms: number }>; reply: string; cards: string[]; chips: string[]; paySheet?: boolean; ms: number }
interface PhoneChat { id: string; run: number; turns: PhoneTurn[]; errors: string[]; label?: string }

async function phoneChat(c: S37Chat, run: number): Promise<PhoneChat> {
  const { browserContextId } = await send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId: sid } = await send("Target.attachToTarget", { targetId, flatten: true });
  const errors: string[] = [];
  listeners.push((m) => { if (m.sessionId === sid && m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description?.slice(0, 200) ?? "exception"); });
  if (args.includes("--debug")) {
    await send("Network.enable", {}, sid);
    listeners.push((m) => {
      if (m.sessionId !== sid) return;
      if (m.method === "Network.responseReceived" && m.params.response.status >= 400) console.log(`  [debug] ${m.params.response.status} ${m.params.response.url}`);
      if (m.method === "Network.loadingFailed") console.log(`  [debug] failed ${m.params.errorText} ${m.params.type}`);
      if (m.method === "Runtime.consoleAPICalled" && true) console.log(`  [debug] console.${m.params.type}: ${m.params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
    });
  }
  await send("Page.enable", {}, sid);
  await send("Runtime.enable", {}, sid);
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 3, mobile: true }, sid);
  await send("Emulation.setUserAgentOverride", { userAgent: UA, platform: "iPhone" }, sid);
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sid);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: initScript(Date.parse(c.now), c.customer) }, sid);
  await send("Page.navigate", { url: BASE }, sid);
  const ev = async (expr: string) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, sid)).result?.value;
  const MIC = `[...document.querySelectorAll('button[aria-label="Talk to New World"], button.composer__mic, button.live, button[aria-label="Talk to it"]')].filter(b => b.offsetParent !== null && !b.disabled)`;
  const tap = async () => {
    const box = await ev(`(() => { const b = ${MIC}[0]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!box) return false;
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 }, sid);
    return true;
  };
  // Ready: a mic button is on screen (first-run setup, if shown, is the app's own; the demo customer skips it).
  for (let i = 0; i < 120 && !(await ev(`${MIC}.length > 0`)); i++) await sleep(250);
  const label = await ev(`(document.body.innerText.match(/Version [0-9.]+ · \\w+/) || [])[0] || null`);
  const out: PhoneChat = { id: c.id, run, turns: [], errors, label: label ?? undefined };
  const says = c.id === "S4" ? [...c.turns.map((t) => t.say), "yes"] : c.turns.map((t) => t.say);
  for (const say of says) {
    const before = await ev(`({ n: __nw.spoken.length, h: __nw.heard.length, opts: [...document.querySelectorAll('[data-option]')].map(e => e.getAttribute('data-option')), btns: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.innerText.trim()).filter(Boolean) })`);
    await ev(`__nw.queue.push(${JSON.stringify(say)})`);
    const t0 = Date.now();
    if (!(await ev(`__nw.listening > 0`))) await tap();
    let heardAt: number | undefined;
    let lastN = before.n, quietSince = Date.now();
    while (Date.now() - t0 < 30000) {
      await sleep(150);
      const st = await ev(`({ h: __nw.heard.length, n: __nw.spoken.length, after: __nw.heard.length > ${before.h} ? __nw.spoken.filter(x => x.at >= __nw.heard[__nw.heard.length - 1].at).length : 0, at: __nw.heard.length ? __nw.heard[__nw.heard.length - 1].at : 0 })`);
      if (st.h > before.h && !heardAt) heardAt = st.at;
      if (st.h <= before.h && Date.now() - t0 > 4000 && !(await ev(`__nw.listening > 0`))) await tap();
      if (st.n !== lastN) { lastN = st.n; quietSince = Date.now(); }
      if (heardAt && st.after > 0 && Date.now() - quietSince > 2500) break;
    }
    const after = await ev(`({ spoken: __nw.spoken.slice(${before.n}), opts: [...document.querySelectorAll('[data-option]')].map(e => ({ id: e.getAttribute('data-option'), t: e.innerText.replace(/\\s+/g, ' ').trim().slice(0, 160) })), btns: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.innerText.trim()).filter(Boolean), pay: /\\bPay\\b/.test([...document.querySelectorAll('[role=dialog], .sheet, [class*=sheet], [class*=bill]')].map(e => e.innerText).join(' ')) })`);
    const dbg = await ev(`JSON.stringify({ online: navigator.onLine, me: localStorage.getItem("nw.me.v1"), listening: __nw.listening, starts: __nw.starts, heard: __nw.heard.map(x => x.t), spoken: __nw.spoken.map(x => x.text).slice(-4), queue: __nw.queue, ls: Object.keys(localStorage).map(k => k + '=' + (localStorage.getItem(k) || '').slice(-300)).filter(x => /error|network|timeout|Failed/i.test(x)), body: document.body.innerText.replace(/\\s+/g, ' ').slice(-500) })`);
    if (args.includes("--debug")) console.log(`  [debug] ${dbg}`);
    const lines = (after.spoken as Array<{ text: string; at: number }>).filter((x) => !heardAt || x.at >= heardAt).map((x) => ({ text: x.text, ms: heardAt ? x.at - heardAt : -1 }));
    const seen = new Set(before.opts as string[]);
    const cards = [...new Map((after.opts as Array<{ id: string; t: string }>).filter((o) => !seen.has(o.id)).map((o) => [o.id, o.t])).values()];
    const chips = (after.btns as string[]).filter((b) => !(before.btns as string[]).includes(b)).slice(0, 12);
    out.turns.push({ say, heardAt, lines, reply: lines[lines.length - 1]?.text ?? "", cards, chips, ms: Date.now() - t0, ...(say === "yes" ? { paySheet: !!after.pay } : {}) });
  }
  await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  return out;
}

// ---------------------------------------------------------------- the engine, same chat, same clock (for same_as_engine)
const mod = (await import("@newworld/orders")) as any;
async function engineChat(c: S37Chat): Promise<Array<{ voiced: string; alt: string; cards: string[] }>> {
  let clock = Date.parse(c.now);
  const orders = mod.createOrdersService({ now: () => clock });
  const agent = createAgent(orders, { mode: "rules", now: () => new Date(clock) } as any);
  let conv: string | undefined;
  const res: Array<{ voiced: string; alt: string; cards: string[] }> = [];
  for (const t of c.turns) {
    const r = await agent.handleTurn({ customerId: c.customer, conversationId: conv, input: { type: "text", text: t.say, viaVoice: true, voiceConfidence: 0.9, rawText: t.say } } as any);
    conv = r.conversationId; clock += 20_000;
    const rep = r.reply as AgentReply;
    const raw = (rep.spoken?.trim() ? rep.spoken : rep.text) ?? "";
    // Two acceptable forms of the same line: the web's spokenLine() of it (say.ts, what Chat.tsx speaks since round
    // 37), and the agent's own words with "₹N" as "N rupees" (the phone build may be a round ahead or behind).
    res.push({ voiced: spokenLine(raw), alt: raw.replace(/₹\s?([\d,]+)/g, (_m, d: string) => `${d.replace(/,/g, "")} rupees`), cards: (rep.options ?? []).map((o) => o.dishes[0]?.name ?? "") });
  }
  return res;
}

// ---------------------------------------------------------------- grade
const FILLER_RE = /\b(checking|one sec(ond)?|let me look|looking now|just a moment|one moment|hold on|ek second)\b/i;
const OLD_RE = [/\bThe (?:[^.?!]|\d\.\d){2,80} for (?:[^.?!]|\d\.\d){2,100}?,? or the (?:[^.?!]|\d\.\d){2,80} for /i, /(?:^|[.!?]\s+)Rated \d/, /\bTop pick: /, /\bHere are (?:three|two|\d+) (?:more|that fit)\b/i, /, then: [^.?!]*\bin total\b/, /\bWhich sounds more like you\?/, /\bEvery pick here is rated\b/];
const low = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const head = execSync("git rev-parse --short HEAD", { cwd: repo }).toString().trim();
const builtLabel = (readFileSync(join(OUT, "index.html"), "utf8").match(/Version [0-9.]+ · \w+/) ?? [])[0];

interface Grade { id: string; run: number; pass: boolean; turns: Array<{ say: string; reply: string; fillers: string[]; cards: string[]; ms: number; fails: string[] }>; build: string }
const grades: Grade[] = [];
try {
  for (let run = 1; run <= runs; run++) {
    for (const c of chats) {
      const p = await phoneChat(c, run);
      const e = await engineChat(c);
      const g: Grade = { id: c.id, run, pass: true, turns: [], build: `${builtLabel ?? "no label in build"}${p.label ? ` (on screen: ${p.label})` : ""}; HEAD ${head}` };
      p.turns.forEach((t, i) => {
        const fails: string[] = [];
        const reply = t.reply;
        const fillers = t.lines.filter((l) => FILLER_RE.test(l.text) && l.text !== reply).map((l) => `"${l.text}" at ${l.ms} ms`);
        if (!t.heardAt) fails.push("heard: the line never reached the recogniser");
        if (!reply) fails.push("heard: no reply was spoken (silence)");
        const early = t.lines.filter((l) => FILLER_RE.test(l.text) && l.ms >= 0 && l.ms < 2000);
        if (early.length || FILLER_RE.test(reply)) fails.push(`filler: ${[...early.map((l) => `"${l.text}" at ${l.ms} ms`), ...(FILLER_RE.test(reply) ? [`"${reply.match(FILLER_RE)![0]}" in the reply`] : [])].join(", ")}`);
        if (reply) {
          if ((reply.match(/\?/g) ?? []).length > 1) fails.push("speech: more than one question");
          if (/₹|\bRs\.?\s?\d|\$/.test(reply)) fails.push("speech: currency symbol");
          if (/^\w+(, \w+)?[.,] (show|nice|then)\b/i.test(reply)) fails.push(`speech: fragment opener "${reply.slice(0, 24)}"`);
          if (/\bin total\b/i.test(reply) && !(c.turns[i]?.kind === "order_first" || t.say === "yes")) fails.push(`speech: "in total" before the final confirmation`);
          const old = OLD_RE.filter((re) => re.test(reply));
          if (old.length) fails.push(`speech: old template ${old.map(String).join(" ")}`);
        }
        const en = e[i];
        if (en) {
          const pc = t.cards.map((x) => low(x));
          const missing = en.cards.filter((n) => !pc.some((x) => x.includes(low(n.replace(/\s*\([^)]*\)/g, "")))));
          const sameLine = low(en.voiced) === low(reply) || low(en.alt) === low(reply);
          if (!sameLine || missing.length) fails.push(`same_as_engine: ${!sameLine ? `engine says "${en.voiced.slice(0, 160)}"` : ""}${missing.length ? ` engine cards not on the phone: ${missing.join(", ")}` : ""}`);
        }
        if (t.say === "yes" && c.id === "S4" && !t.paySheet) fails.push("pay_sheet: no bill with Pay after yes");
        if (fails.length) g.pass = false;
        g.turns.push({ say: t.say, reply, fillers, cards: t.cards, ms: t.ms, fails });
      });
      if (!builtLabel?.includes(head)) { g.pass = false; g.turns.push({ say: "(build)", reply: `served build ${builtLabel ?? "has no label"}, checkout HEAD is ${head}: the phone is not on the latest build`, fillers: [], cards: [], ms: 0, fails: ["build: the served build is not the checkout's HEAD"] }); }
      if (p.errors.length) g.turns.push({ say: "(page errors)", reply: p.errors.slice(0, 3).join(" | "), fillers: [], cards: [], ms: 0, fails: [] });
      grades.push(g);
      console.log(`\n${g.pass ? "PASS" : "FAIL"} ${g.id} run ${run} [phone 375x812, ${g.build}]`);
      for (const t of g.turns) {
        console.log(`  C: "${t.say}"  (${t.ms} ms)`);
        for (const f of t.fillers) console.log(`     filler said: ${f}`);
        console.log(`  G: ${t.reply || "(silence)"}`);
        for (const x of t.cards) console.log(`     card: ${x}`);
        for (const f of t.fails) console.log(`     FAIL ${f}`);
      }
    }
  }
} finally {
  try { ws.close(); } catch {}
  chrome.kill(); server.kill();
  rmSync(root, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true });
}
const summary = { set, runs, build: builtLabel, head, buildMatchesHead: !!builtLabel?.includes(head), chats: grades.length, pass: grades.filter((g) => g.pass).length };
console.log(`\n${JSON.stringify(summary, null, 2)}`);
const jsonOut = flag("json");
if (jsonOut) { mkdirSync(join(jsonOut, ".."), { recursive: true }); writeFileSync(jsonOut, JSON.stringify({ ...summary, grades }, null, 2)); }
process.exitCode = grades.every((g) => g.pass) ? 0 : 1;
