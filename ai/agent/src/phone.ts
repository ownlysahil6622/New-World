// Round 28 (fix 11). Owner: Liang.
// "call me on 98765 43210": a phone number is never a budget, a quantity or a rating. Indian mobile numbers
// (10 digits from 6-9, with or without spaces or hyphens, +91, 91 or a leading 0) are taken out of the words
// before anything reads them. The number itself is not kept or echoed anywhere.

const PHONE = /(?<![\d₹.,])(?:(?:\+\s*91|\b91)[\s-]*|\b0[\s-]*|\b)[6-9]\d(?:[\s-]?\d){8}(?![\d.,]*\d)/g;

/** The text with every phone number removed (a space in its place). */
export function maskPhones(text: string): string {
  if (!/\d{4}/.test(text.replace(/[\s-]/g, ""))) return text;
  return text
    .replace(PHONE, (m, at: number) => {
      // Carmack (round 28): "under 999 999 9999" is a budget, not a number to hide. A money word right before it
      // keeps it, unless a phone word ("call", "number", "whatsapp") is near.
      const before = text.slice(Math.max(0, at - 40), at).toLowerCase();
      const money = /(?:under|below|upto|up to|within|max|maximum|budget|less than|not more than|₹|rs\.?|inr|rupees?)\s*$/.test(before);
      const phoneSaid = /\b(?:call|phone|number|no\.?|mobile|mob|whatsapp|contact|reach|text|sms|ring|ph)\b/.test(before);
      return money && !phoneSaid ? m : " ";
    })
    .replace(/[ \t]{2,}/g, " ");
}
