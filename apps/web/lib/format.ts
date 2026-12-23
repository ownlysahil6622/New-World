// Money is integer paise everywhere. Display only here.
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** 71000 -> "₹710", 71050 -> "₹710.50". */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  const s = whole ? inr.format(paise / 100) : (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${s}`;
}

export function etaRange(e: { minMinutes: number; maxMinutes: number }): string {
  return `${e.minMinutes}–${e.maxMinutes} min`;
}

export function clock(d: Date | string): string {
  return new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function weekday(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "short" });
}

export const SPICE_LABEL = ["No spice", "Mild", "Medium", "Hot", "Very hot"] as const;

const ALLERGEN_WORD: Record<string, string> = {
  gluten: "gluten", dairy: "dairy", egg: "egg", peanut: "peanuts", tree_nut: "tree nuts", soy: "soy",
  sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};
export function allergenWords(list: string[]): string {
  const w = list.map((a) => ALLERGEN_WORD[a] ?? a);
  if (w.length <= 1) return w.join("");
  return `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;
}

/** Budget the customer typed, in paise: "under ₹800", "below 800", "₹1,000". */
export function budgetFrom(text: string): number | undefined {
  const m = text.match(/(?:under|below|within|less than|upto|up to|max|budget)\s*(?:rs\.?|₹|inr)?\s*([\d,]+)/i) ?? text.match(/₹\s*([\d,]+)/);
  if (!m?.[1]) return undefined;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n * 100 : undefined;
}
