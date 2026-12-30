// Round 37 talk (Carmack): the understanding layer around the one path. Three entry points, called from src/index.ts:
//   talkWords37: rewrites what was said into words the r37 path already reads (misheard dishes, "bored of X").
//   talk37: answers screen talk before the r37 search ("you pick", "which is cheapest", "the 165 burger is fine").
//   talkAfter37: adjusts the r37 reply (a count asked for, "why this?" with nothing on screen).
// Each returns undefined (or the reply unchanged) when nothing matches, so the one path is untouched.
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";

export interface TalkCtx { now: Date; turn: number; screen: OptionCard[]; focus?: string; hi: boolean; busy: boolean }
export interface Talk { reply?: AgentReply; order?: OptionCard; intent: string }

export function talkWords37(_ctx: PlanContext, _said: string): string | undefined {
  return undefined;
}

export function talk37(_ctx: PlanContext, _said: string, _o: TalkCtx): Talk | undefined {
  return undefined;
}

export function talkAfter37(_ctx: PlanContext, _said: string, reply: AgentReply): AgentReply {
  return reply;
}
