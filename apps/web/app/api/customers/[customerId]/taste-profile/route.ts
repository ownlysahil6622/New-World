import type {
  Allergen,
  Diet,
  SpiceLevel,
  UpdateTasteProfileRequest,
  UpdateTasteProfileResponse,
} from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, HttpError, readJson } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

const DIETS: Diet[] = ["veg", "egg", "non_veg"];
const ALLERGENS: Allergen[] = [
  "gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish",
];

function strings(v: unknown, name: string): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
    throw new HttpError("bad_request", `${name} must be a list of strings.`);
  }
  return v.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function parsePatch(b: Record<string, unknown>): UpdateTasteProfileRequest {
  const p: UpdateTasteProfileRequest = {};
  if ("diet" in b) {
    if (!DIETS.includes(b.diet as Diet)) throw new HttpError("bad_request", "diet must be veg, egg or non_veg.");
    p.diet = b.diet as Diet;
  }
  if ("allergens" in b) {
    const list = strings(b.allergens, "allergens");
    const bad = list.find((a) => !ALLERGENS.includes(a as Allergen));
    if (bad) throw new HttpError("bad_request", `Unknown allergen: ${bad}.`);
    p.allergens = list as Allergen[];
  }
  if ("spiceLevel" in b) {
    const s = b.spiceLevel;
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 4) {
      throw new HttpError("bad_request", "spiceLevel must be 0 to 4.");
    }
    p.spiceLevel = s as SpiceLevel;
  }
  if ("likes" in b) p.likes = strings(b.likes, "likes");
  if ("dislikes" in b) p.dislikes = strings(b.dislikes, "dislikes");
  if ("usualBudgetPerPersonPaise" in b) {
    const n = b.usualBudgetPerPersonPaise;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      throw new HttpError("bad_request", "usualBudgetPerPersonPaise must be whole paise.");
    }
    p.usualBudgetPerPersonPaise = n;
  }
  return p;
}

export function PATCH(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const patch = parsePatch(await readJson(req));
    const res: UpdateTasteProfileResponse = { customer: backend().orders.updateTasteProfile(customerId, patch) };
    return Response.json(res);
  });
}
