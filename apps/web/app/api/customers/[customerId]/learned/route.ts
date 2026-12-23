// GET   /api/customers/:id/learned  -> { learned }
// PATCH /api/customers/:id/learned  -> { learned, said }   body: LearnedPatch (one change at a time is fine)
import type { SpiceLevel } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, HttpError, readJson } from "../../../../../lib/server/http";
import { learnedProfile, updateLearned, type LearnedPatch, type LearnedResponse } from "../../../../../lib/server/liang-adapter";

export const dynamic = "force-dynamic";

const paise = (v: unknown, name: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > 10_000_000) throw new HttpError("bad_request", `${name} must be whole paise.`);
  return v;
};
const str = (v: unknown, name: string) => {
  if (typeof v !== "string" || !v.trim() || v.length > 60) throw new HttpError("bad_request", `${name} must be a short word.`);
  return v;
};
const bool = (v: unknown, name: string) => {
  if (typeof v !== "boolean") throw new HttpError("bad_request", `${name} must be true or false.`);
  return v;
};

function parse(b: Record<string, unknown>): LearnedPatch {
  const p: LearnedPatch = {};
  if ("spiceLevel" in b) {
    const s = b.spiceLevel;
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 4) throw new HttpError("bad_request", "spiceLevel must be 0 to 4.");
    p.spiceLevel = s as SpiceLevel;
  }
  if ("removeFavourite" in b) p.removeFavourite = str(b.removeFavourite, "removeFavourite");
  if ("addAvoid" in b) p.addAvoid = str(b.addAvoid, "addAvoid");
  if ("removeAvoid" in b) p.removeAvoid = str(b.removeAvoid, "removeAvoid");
  if ("budget" in b) {
    const x = (b.budget ?? {}) as Record<string, unknown>;
    p.budget = { minPaise: paise(x.minPaise, "budget.minPaise"), maxPaise: paise(x.maxPaise, "budget.maxPaise") };
  }
  if ("readTotalsAloud" in b) p.readTotalsAloud = bool(b.readTotalsAloud, "readTotalsAloud");
  if ("learningPaused" in b) p.learningPaused = bool(b.learningPaused, "learningPaused");
  return p;
}

export function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const res: LearnedResponse = { learned: learnedProfile(backend().orders, customerId) };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}

export function PATCH(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const res: LearnedResponse = updateLearned(backend().orders, customerId, parse(await readJson(req)));
    return Response.json(res);
  });
}
